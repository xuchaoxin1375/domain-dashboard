import { DYNADOT_CAPABILITIES } from "@domain-dashboard/shared";
import {
  isSyncAbortError,
  type ProviderAccountProfile,
  type ProviderAdapter,
  type ProviderContext,
  type ProviderDomain,
  SyncAbortError,
  type WriteResult,
} from "../types.js";
import {
  DynadotApiError,
  getDynadotAccountInfo,
  getDynadotDomain,
  listDynadotDomainsPage,
  updateDynadotNameservers,
} from "./api.js";
import { mapDynadotDomain, mapDynadotProfile, normalizeDynadotHost } from "./map.js";

const DEFAULT_DELAY_MS = 1000;
const LIST_PAGE_SIZE = 100;
const MAX_PAGES = 500;
const MIN_NAMESERVERS = 2;
const MAX_NAMESERVERS = 6;
const UNVERIFIED_READBACK_MESSAGE =
  "Dynadot 写入请求未报错，但回读失败或未返回名称服务器；按推测成功处理，请到 Dynadot 控制台核对。";
const FQDN_PATTERN = /^(?=.{1,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function detailDelayMs(): number {
  const value = Number(process.env.DYNADOT_DETAIL_DELAY_MS ?? DEFAULT_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DELAY_MS;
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
  if (error instanceof DynadotApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "Dynadot API Key 或 Secret 无效，或签名校验失败。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "Dynadot API 限流，请稍后重试。";
    }
    if (error.code === "PROVIDER_EGRESS_BLOCKED") {
      return error.message;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "连接测试失败。";
}

function writeFailure(error: unknown): WriteResult {
  if (error instanceof DynadotApiError) {
    return { ok: false, errorCode: error.code, errorMessage: error.message };
  }
  return {
    ok: false,
    errorCode: "PROVIDER_ERROR",
    errorMessage: error instanceof Error ? error.message : "Dynadot 写入失败。",
  };
}

function normalizeDomainName(value: string): string {
  return value.trim().toLowerCase().replace(/\.$/, "");
}

export class DynadotProvider implements ProviderAdapter {
  readonly provider = "dynadot" as const;
  readonly capabilities = DYNADOT_CAPABILITIES;
  private accountProfileCache: ProviderAccountProfile | null = null;

  async testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }> {
    try {
      const info = await getDynadotAccountInfo(ctx.credentials, { signal: ctx.signal });
      this.accountProfileCache = mapDynadotProfile(info);
      return { ok: true, message: "凭据有效（Dynadot API v2 签名校验通过）。" };
    } catch (error) {
      return { ok: false, message: connectionMessage(error) };
    }
  }

  async fetchAccountProfile(ctx: ProviderContext): Promise<ProviderAccountProfile> {
    if (this.accountProfileCache) return this.accountProfileCache;
    await sleep(detailDelayMs(), ctx.signal);
    const info = await getDynadotAccountInfo(ctx.credentials, { signal: ctx.signal });
    this.accountProfileCache = mapDynadotProfile(info);
    return this.accountProfileCache;
  }

  async *listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomain> {
    const delay = detailDelayMs();
    let page = 1;
    let pages = 0;
    let listRequests = 0;
    let total: number | null = null;
    const seenNames = new Set<string>();

    ctx.onProgress?.({
      phase: "listing",
      processed: 0,
      total: null,
      current: null,
      detail: "请求 Dynadot 域名列表",
    });

    while (true) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      if (listRequests > 0) await sleep(delay, ctx.signal);
      if (page > MAX_PAGES) {
        throw new DynadotApiError(
          "PROVIDER_ERROR",
          `Dynadot 域名列表超过 ${MAX_PAGES} 页上限，已停止同步。`,
        );
      }
      listRequests += 1;
      pages += 1;

      const result = await listDynadotDomainsPage(
        ctx.credentials,
        { page, pageSize: LIST_PAGE_SIZE },
        { signal: ctx.signal },
      );
      if (result.pagination?.total !== null && result.pagination?.total !== undefined) {
        total = result.pagination.total;
      }

      const pageDomains: ProviderDomain[] = [];
      let addedNew = 0;
      for (const item of result.items) {
        const mapped = mapDynadotDomain(item, ctx.now);
        if (!mapped) {
          const rawName = typeof item.domain_name === "string" ? item.domain_name.trim() : "";
          if (rawName) {
            ctx.onEvent?.({
              level: "warn",
              message: `跳过无法识别的 Dynadot 域名：${rawName.slice(0, 100)}`,
            });
          }
          continue;
        }
        if (seenNames.has(mapped.name)) continue;
        seenNames.add(mapped.name);
        addedNew += 1;
        pageDomains.push(mapped);
      }

      ctx.onProgress?.({
        phase: "listing",
        processed: seenNames.size,
        total,
        current: null,
        detail: `第 ${page} 页 · 本页 ${result.items.length} 个 · 累计 ${seenNames.size}${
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

      for (const domain of pageDomains) {
        yield domain;
      }

      if (result.items.length === 0) break;
      if (result.pagination?.hasNextPage === false) break;
      if (total !== null && seenNames.size >= total) break;
      const hasNextPage = result.pagination?.hasNextPage;
      if (
        (hasNextPage === null || hasNextPage === undefined) &&
        result.items.length < LIST_PAGE_SIZE
      ) {
        break;
      }
      if (addedNew === 0) {
        if (hasNextPage === true) {
          throw new DynadotApiError("PROVIDER_ERROR", "Dynadot 域名列表分页未前进。");
        }
        break;
      }
      page += 1;
    }
  }

  async getDomain(ctx: ProviderContext, name: string): Promise<ProviderDomain> {
    const normalizedName = normalizeDomainName(name);
    if (!normalizedName) {
      throw new DynadotApiError("PROVIDER_REJECTED", "Dynadot 域名不能为空。");
    }
    const record = await getDynadotDomain(ctx.credentials, normalizedName, {
      signal: ctx.signal,
    });
    const mapped = mapDynadotDomain(record, ctx.now);
    if (!mapped) {
      throw new DynadotApiError("PROVIDER_ERROR", "Dynadot API 返回了无法解析的域名详情。");
    }
    return mapped;
  }

  async readNameservers(domain: ProviderDomain): Promise<string[]> {
    return domain.nameservers.map((record) => record.host);
  }

  async updateNameservers(
    ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult> {
    const normalized: string[] = [];
    const seen = new Set<string>();
    for (const raw of target) {
      const host = normalizeDynadotHost(raw);
      if (!FQDN_PATTERN.test(host)) {
        return {
          ok: false,
          errorCode: "PROVIDER_REJECTED",
          errorMessage: "Dynadot 名称服务器必须是合法 FQDN。",
        };
      }
      if (seen.has(host)) {
        return {
          ok: false,
          errorCode: "PROVIDER_REJECTED",
          errorMessage: "Dynadot 名称服务器不能重复。",
        };
      }
      seen.add(host);
      normalized.push(host);
    }

    if (normalized.length < MIN_NAMESERVERS) {
      return {
        ok: false,
        errorCode: "TOO_FEW_NAMESERVERS",
        errorMessage: "Dynadot 至少需要 2 个名称服务器。",
      };
    }
    if (normalized.length > MAX_NAMESERVERS) {
      return {
        ok: false,
        errorCode: "TOO_MANY_NAMESERVERS",
        errorMessage: `Dynadot 最多支持 ${MAX_NAMESERVERS} 个名称服务器。`,
      };
    }

    try {
      await updateDynadotNameservers(ctx.credentials, domain.name, normalized, {
        signal: ctx.signal,
      });
    } catch (error) {
      return writeFailure(error);
    }

    try {
      await sleep(detailDelayMs(), ctx.signal);
      const record = await getDynadotDomain(ctx.credentials, domain.name, {
        signal: ctx.signal,
      });
      const mapped = mapDynadotDomain(record, ctx.now);
      if (!mapped || mapped.flags.nameserversKnown === false) {
        return {
          ok: true,
          nameservers: [],
          unverifiedMessage: UNVERIFIED_READBACK_MESSAGE,
        };
      }
      return {
        ok: true,
        nameservers: mapped.nameservers.map((item) => item.host),
      };
    } catch (error) {
      if (isSyncAbortError(error)) throw error;
      if (ctx.signal?.aborted) throw error;
      return {
        ok: true,
        nameservers: [],
        unverifiedMessage: UNVERIFIED_READBACK_MESSAGE,
      };
    }
  }
}
