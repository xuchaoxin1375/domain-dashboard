import { ULTAHOST_CAPABILITIES } from "@domain-dashboard/shared";
import {
  isSyncAbortError,
  type ProviderAdapter,
  type ProviderContext,
  type ProviderDomain,
  SyncAbortError,
  type WriteResult,
} from "../types.js";
import {
  getUltahostDomain,
  getUltahostProfile,
  listUltahostDomains,
  UltahostApiError,
  type UltahostDomainListItem,
  type UltahostNameserversData,
  updateUltahostNameservers,
} from "./api.js";
import { mapUltahostDomain, normalizeUltahostHost, normalizeUltahostStatus } from "./map.js";

const DEFAULT_DETAIL_DELAY_MS = 1000;
const LIST_PAGE_SIZE = 100;
const MIN_NAMESERVERS = 2;
const MAX_NAMESERVERS = 5;
const ACCEPTED_NAMESERVER_MESSAGE =
  "Ultahost API 已接受名称服务器更新请求（响应回显与目标一致），但无回读接口；是否生效需到 Ultahost 控制台核对。";
const MISMATCHED_NAMESERVER_MESSAGE =
  "Ultahost API 返回成功，但响应回显与目标不一致，无法确认是否已提交目标名称服务器；请到 Ultahost 控制台核对。";

function detailDelayMs(): number {
  const value = Number(process.env.ULTAHOST_DETAIL_DELAY_MS ?? DEFAULT_DETAIL_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DETAIL_DELAY_MS;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new SyncAbortError());
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const abort = () => {
      clearTimeout(timer);
      reject(new SyncAbortError());
    };
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

function connectionMessage(error: unknown): string {
  if (error instanceof UltahostApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "Ultahost API Key 无效或无权访问。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "Ultahost API 限流，请稍后重试。";
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "连接测试失败。";
}

function writeFailure(error: unknown): WriteResult {
  if (error instanceof UltahostApiError) {
    return { ok: false, errorCode: error.code, errorMessage: error.message };
  }
  return {
    ok: false,
    errorCode: "PROVIDER_ERROR",
    errorMessage: error instanceof Error ? error.message : "Ultahost 写入失败。",
  };
}

function isFatalDetailError(error: unknown): boolean {
  if (!(error instanceof UltahostApiError)) return true;
  return (
    error.code === "PROVIDER_AUTH" ||
    error.code === "PROVIDER_RATE_LIMITED" ||
    error.code === "PROVIDER_UNAVAILABLE" ||
    error.code === "PROVIDER_ERROR" ||
    error.code === "PROVIDER_EGRESS_BLOCKED"
  );
}

function asPositiveInteger(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function domainIdOf(domain: ProviderDomain): number | null {
  return asPositiveInteger(domain.flags.ultahostDomainId) ?? asPositiveInteger(domain.raw.id);
}

function echoedNameserversMatch(
  data: UltahostNameserversData,
  domainId: number,
  target: string[],
): boolean {
  if (asPositiveInteger(data.domainid) !== domainId) return false;
  const echoed: string[] = [];
  for (let index = 1; index <= MAX_NAMESERVERS; index += 1) {
    const value = data[`ns${index}`];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value !== "string") return false;
    const normalized = normalizeUltahostHost(value);
    if (!normalized) return false;
    echoed.push(normalized);
  }
  if (echoed.length !== target.length) return false;
  const expected = new Set(target);
  return echoed.every((host) => expected.has(host)) && new Set(echoed).size === expected.size;
}

export class UltahostProvider implements ProviderAdapter {
  readonly provider = "ultahost" as const;
  readonly capabilities = ULTAHOST_CAPABILITIES;

  async fetchAccountProfile(ctx: ProviderContext) {
    return getUltahostProfile(ctx.credentials, { signal: ctx.signal });
  }

  async testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }> {
    try {
      const page = await listUltahostDomains(
        ctx.credentials,
        { limit: 1, offset: 0 },
        { signal: ctx.signal },
      );
      const total = page.meta.total_records ?? page.data.length;
      const count = Number.isFinite(total) ? total : 0;
      return {
        ok: true,
        message: `凭据有效，账号下共 ${count.toLocaleString("zh-CN")} 个域名。`,
        total: count,
      };
    } catch (error) {
      return { ok: false, message: connectionMessage(error) };
    }
  }

  async *listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomain> {
    const delay = detailDelayMs();
    const items: UltahostDomainListItem[] = [];
    let offset = 0;
    let pages = 0;
    let listRequests = 0;
    let total: number | null = null;

    ctx.onProgress?.({
      phase: "listing",
      processed: 0,
      total: null,
      current: null,
      detail: "请求 Ultahost 域名列表",
    });

    while (true) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      if (listRequests > 0) await sleep(delay, ctx.signal);
      listRequests += 1;
      pages += 1;
      const page = await listUltahostDomains(
        ctx.credentials,
        { limit: LIST_PAGE_SIZE, offset },
        { signal: ctx.signal },
      );
      const pageItems = page.data;
      items.push(...pageItems);
      const totalRecords = page.meta.total_records;
      if (typeof totalRecords === "number" && Number.isFinite(totalRecords)) {
        total = totalRecords;
      }
      ctx.onProgress?.({
        phase: "listing",
        processed: items.length,
        total,
        current: null,
        detail: `第 ${pages} 页 · 本页 ${pageItems.length} 个 · 累计 ${items.length}${
          total === null ? "" : `/${total}`
        }`,
        stats: {
          pages,
          listRequests,
          detailRequests: 0,
          detailTargets: 0,
          detailFailures: 0,
          listOnly: 0,
        },
      });
      if (pageItems.length === 0) break;
      if (total !== null && items.length >= total) break;
      if (page.meta.has_more === false) break;
      const currentOffset = page.meta.current_offset ?? offset;
      const nextOffset = page.meta.next_offset ?? currentOffset + pageItems.length;
      if (!Number.isFinite(nextOffset) || nextOffset <= offset) break;
      offset = nextOffset;
    }

    if (items.length === 0) return;

    let detailRequests = 0;
    let detailFailures = 0;
    let processed = 0;
    const stats = () => ({
      pages,
      listRequests,
      detailRequests,
      detailTargets: items.length,
      detailFailures,
      listOnly: detailFailures,
    });

    for (const item of items) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      await sleep(delay, ctx.signal);
      detailRequests += 1;
      const domainName = typeof item.domain === "string" ? item.domain : "";
      ctx.onProgress?.({
        phase: "details",
        processed,
        total: items.length,
        current: domainName,
        detail: `读取详情 ${processed + 1}/${items.length} · 每条间隔 ${delay}ms`,
        stats: stats(),
      });
      try {
        const domainId = asPositiveInteger(item.id) ?? undefined;
        const detail = await getUltahostDomain(
          ctx.credentials,
          domainId !== undefined ? { domainId } : { domain: domainName },
          { signal: ctx.signal },
        );
        yield mapUltahostDomain(item, detail, null, ctx.now);
      } catch (error) {
        if (ctx.signal?.aborted) throw error;
        if (isSyncAbortError(error)) throw error;
        if (isFatalDetailError(error)) throw error;
        detailFailures += 1;
        const message = error instanceof Error ? error.message : "域名详情读取失败。";
        ctx.onEvent?.({
          level: "warn",
          message: `详情读取失败：${domainName} · ${message}`,
        });
        yield mapUltahostDomain(item, null, message, ctx.now);
      }
      processed += 1;
      ctx.onProgress?.({
        phase: "details",
        processed,
        total: items.length,
        current: null,
        detail: `已处理 ${processed}/${items.length}`,
        stats: stats(),
      });
    }
  }

  async getDomain(ctx: ProviderContext, name: string): Promise<ProviderDomain> {
    const detail = await getUltahostDomain(
      ctx.credentials,
      { domain: name },
      { signal: ctx.signal },
    );
    return mapUltahostDomain(null, detail, null, ctx.now);
  }

  async readNameservers(domain: ProviderDomain): Promise<string[]> {
    return domain.nameservers.map((record) => record.host);
  }

  async updateNameservers(
    ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult> {
    const normalized = target.map(normalizeUltahostHost).filter((host) => host.length > 0);
    if (normalized.length < MIN_NAMESERVERS) {
      return {
        ok: false,
        errorCode: "TOO_FEW_NAMESERVERS",
        errorMessage: "Ultahost 至少需要 2 个名称服务器。",
      };
    }
    if (normalized.length > MAX_NAMESERVERS) {
      return {
        ok: false,
        errorCode: "TOO_MANY_NAMESERVERS",
        errorMessage: "Ultahost 最多支持 5 个名称服务器。",
      };
    }
    if (new Set(normalized).size !== normalized.length) {
      return {
        ok: false,
        errorCode: "PROVIDER_REJECTED",
        errorMessage: "Ultahost 名称服务器不能重复。",
      };
    }
    const domainId = domainIdOf(domain);
    if (domainId === null) {
      return {
        ok: false,
        errorCode: "PROVIDER_REJECTED",
        errorMessage: "缺少 Ultahost 域名 ID，请先同步账号后再试。",
      };
    }

    let data: UltahostNameserversData;
    try {
      data = await updateUltahostNameservers(ctx.credentials, domainId, normalized, {
        signal: ctx.signal,
      });
    } catch (error) {
      return writeFailure(error);
    }

    // Ultahost Client API 没有读取名称服务器的端点，无法回读验证。
    // 响应回显只用于确认“请求已被接受且回显与目标一致”，不能当作回读结果。
    return {
      ok: true,
      nameservers: [],
      unverifiedMessage: echoedNameserversMatch(data, domainId, normalized)
        ? ACCEPTED_NAMESERVER_MESSAGE
        : MISMATCHED_NAMESERVER_MESSAGE,
    };
  }
}

export { normalizeUltahostStatus };
