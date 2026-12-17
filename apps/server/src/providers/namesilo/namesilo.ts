import { NAMESILO_CAPABILITIES } from "@domain-dashboard/shared";
import {
  isSyncAbortError,
  type ProviderAdapter,
  type ProviderContext,
  type ProviderDomain,
  SyncAbortError,
  type WriteResult,
} from "../types.js";
import {
  NamesiloApiError,
  type NamesiloDomainInfoReply,
  type NamesiloDomainListItem,
  type NamesiloDomainListReply,
  type NamesiloReply,
  namesiloRequest,
} from "./api.js";
import { mapNamesiloDomain, namesiloNameservers } from "./map.js";

const DEFAULT_DETAIL_DELAY_MS = 1000;
const LIST_PAGE_SIZE = 1000;
const MAX_NAMESERVERS = 13;

function detailDelayMs(): number {
  const value = Number(process.env.NAMESILO_DETAIL_DELAY_MS ?? DEFAULT_DETAIL_DELAY_MS);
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
  if (error instanceof NamesiloApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "NameSilo API Key 无效或已失效。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "NameSilo API 限流，请稍后重试。";
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "连接测试失败。";
}

function writeFailure(error: unknown): WriteResult {
  if (error instanceof NamesiloApiError) {
    return { ok: false, errorCode: error.code, errorMessage: error.message };
  }
  return {
    ok: false,
    errorCode: "PROVIDER_ERROR",
    errorMessage: error instanceof Error ? error.message : "NameSilo 写入失败。",
  };
}

function isFatalDetailError(error: unknown): boolean {
  if (!(error instanceof NamesiloApiError)) return true;
  return (
    error.code === "PROVIDER_AUTH" ||
    error.code === "PROVIDER_RATE_LIMITED" ||
    error.code === "PROVIDER_UNAVAILABLE" ||
    error.code === "PROVIDER_ERROR"
  );
}

export class NamesiloProvider implements ProviderAdapter {
  readonly provider = "namesilo" as const;
  readonly capabilities = NAMESILO_CAPABILITIES;

  async testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }> {
    try {
      const reply = await namesiloRequest<NamesiloDomainListReply>(
        ctx.credentials,
        "listDomains",
        { pageSize: 1, page: 1 },
        { signal: ctx.signal },
      );
      const total = Number(reply.pager?.total ?? reply.domains?.length ?? 0);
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
    const items: NamesiloDomainListItem[] = [];
    let page = 1;
    let total: number | null = null;
    let listRequests = 0;

    ctx.onProgress?.({
      phase: "listing",
      processed: 0,
      total: null,
      current: null,
      detail: "请求域名列表",
    });

    while (true) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      if (listRequests > 0) await sleep(delay, ctx.signal);
      listRequests += 1;
      const reply = await namesiloRequest<NamesiloDomainListReply>(
        ctx.credentials,
        "listDomains",
        { pageSize: LIST_PAGE_SIZE, page },
        { signal: ctx.signal },
      );
      const pageItems = reply.domains ?? [];
      const pageTotal = Number(reply.pager?.total ?? Number.NaN);
      if (Number.isFinite(pageTotal)) total = pageTotal;
      items.push(...pageItems);
      ctx.onProgress?.({
        phase: "listing",
        processed: items.length,
        total,
        current: null,
        detail: `第 ${page} 页 · 本页 ${pageItems.length} 个 · 累计 ${items.length}${
          total === null ? "" : `/${total}`
        }`,
        stats: {
          pages: page,
          listRequests,
          detailRequests: 0,
          detailTargets: 0,
          detailFailures: 0,
          listOnly: 0,
        },
      });
      if (pageItems.length === 0) break;
      if (total !== null && items.length >= total) break;
      page += 1;
    }

    if (items.length === 0) return;

    let detailRequests = 0;
    let detailFailures = 0;
    let processed = 0;
    const stats = () => ({
      pages: page,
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
      ctx.onProgress?.({
        phase: "details",
        processed,
        total: items.length,
        current: item.domain,
        detail: `读取详情 ${processed + 1}/${items.length} · 每条间隔 ${delay}ms`,
        stats: stats(),
      });
      try {
        const detail = await namesiloRequest<NamesiloDomainInfoReply>(
          ctx.credentials,
          "getDomainInfo",
          { domain: item.domain },
          { signal: ctx.signal },
        );
        yield mapNamesiloDomain(item, detail, null, ctx.now);
      } catch (error) {
        if (ctx.signal?.aborted) throw error;
        if (isFatalDetailError(error)) throw error;
        detailFailures += 1;
        const message = error instanceof Error ? error.message : "域名详情读取失败。";
        ctx.onEvent?.({
          level: "warn",
          message: `详情读取失败：${item.domain} · ${message}`,
        });
        yield mapNamesiloDomain(item, null, message, ctx.now);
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
    const detail = await namesiloRequest<NamesiloDomainInfoReply>(
      ctx.credentials,
      "getDomainInfo",
      { domain: name },
      { signal: ctx.signal },
    );
    const item: NamesiloDomainListItem = {
      domain: name,
      created: detail.created,
      expires: detail.expires,
    };
    return mapNamesiloDomain(item, detail, null, ctx.now);
  }

  async readNameservers(domain: ProviderDomain): Promise<string[]> {
    return domain.nameservers.map((record) => record.host);
  }

  async updateNameservers(
    ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult> {
    if (target.length < 2) {
      return {
        ok: false,
        errorCode: "TOO_FEW_NAMESERVERS",
        errorMessage: "NameSilo 至少需要 2 个名称服务器。",
      };
    }
    if (target.length > MAX_NAMESERVERS) {
      return {
        ok: false,
        errorCode: "TOO_MANY_NAMESERVERS",
        errorMessage: `NameSilo 最多支持 ${MAX_NAMESERVERS} 个名称服务器。`,
      };
    }

    const params: Record<string, string> = { domain: domain.name };
    target.forEach((host, index) => {
      params[`ns${index + 1}`] = host;
    });

    try {
      await namesiloRequest<NamesiloReply>(ctx.credentials, "changeNameServers", params, {
        signal: ctx.signal,
      });
    } catch (error) {
      return writeFailure(error);
    }

    await sleep(detailDelayMs(), ctx.signal);
    const readback = await this.readback(ctx, domain.name);
    return { ok: true, nameservers: readback ?? [] };
  }

  private async readback(ctx: ProviderContext, name: string): Promise<string[] | null> {
    try {
      const detail = await namesiloRequest<NamesiloDomainInfoReply>(
        ctx.credentials,
        "getDomainInfo",
        { domain: name },
        { signal: ctx.signal },
      );
      return namesiloNameservers(detail).map((record) => record.host);
    } catch (error) {
      if (isSyncAbortError(error)) throw error;
      return null;
    }
  }
}
