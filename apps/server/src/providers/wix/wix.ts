import { normalizeDomainInventory, WIX_CAPABILITIES } from "@domain-dashboard/shared";
import {
  isSyncAbortError,
  type ProviderAdapter,
  type ProviderContext,
  type ProviderDomain,
  SyncAbortError,
  type WriteResult,
} from "../types.js";
import { getWixRegisteredDomain, updateWixNameservers, WixApiError } from "./api.js";
import { mapWixPlaceholder, mapWixRegisteredDomain, normalizeWixHost } from "./map.js";

const DEFAULT_DETAIL_DELAY_MS = 1000;

function detailDelayMs(): number {
  const value = Number(process.env.WIX_DETAIL_DELAY_MS ?? DEFAULT_DETAIL_DELAY_MS);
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

function connectionMessage(error: unknown, probe: string): string {
  if (error instanceof WixApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "Wix API Key 无效，或缺少 Domains（Manage Domains）权限。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "Wix API 限流，请稍后重试。";
    }
    if (error.code === "DOMAIN_NOT_FOUND") {
      return `清单中的域名 ${probe} 不存在或不属于该 Wix 账号，无法验证连接。`;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "连接测试失败。";
}

function writeFailure(error: unknown): WriteResult {
  if (error instanceof WixApiError) {
    return { ok: false, errorCode: error.code, errorMessage: error.message };
  }
  return {
    ok: false,
    errorCode: "PROVIDER_ERROR",
    errorMessage: error instanceof Error ? error.message : "Wix 写入失败。",
  };
}

function isFatalDetailError(error: unknown): boolean {
  if (!(error instanceof WixApiError)) return true;
  return (
    error.code === "PROVIDER_AUTH" ||
    error.code === "PROVIDER_RATE_LIMITED" ||
    error.code === "PROVIDER_UNAVAILABLE" ||
    error.code === "PROVIDER_ERROR"
  );
}

export class WixProvider implements ProviderAdapter {
  readonly provider = "wix" as const;
  readonly capabilities = WIX_CAPABILITIES;

  async testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }> {
    const inventory = normalizeDomainInventory(ctx.domainInventory ?? []).domains;
    const probe = inventory[0];
    if (!probe) {
      return {
        ok: false,
        message: "Wix 不提供全量域名列表；请至少填写一个域名作为同步清单后再测试连接。",
      };
    }
    try {
      await getWixRegisteredDomain(ctx.credentials, probe, { signal: ctx.signal });
      return {
        ok: true,
        message: `凭据有效，已通过 ${probe} 验证；域名清单共 ${inventory.length} 个域名。`,
        total: inventory.length,
      };
    } catch (error) {
      return { ok: false, message: connectionMessage(error, probe) };
    }
  }

  async *listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomain> {
    const inventory = normalizeDomainInventory(ctx.domainInventory ?? []).domains;
    if (inventory.length === 0) {
      throw new WixApiError(
        "PROVIDER_REJECTED",
        0,
        "Wix 域名清单为空，请先配置至少一个域名后再同步。",
      );
    }

    const delay = detailDelayMs();
    let detailRequests = 0;
    let detailFailures = 0;
    let processed = 0;
    const stats = () => ({
      pages: 0,
      listRequests: 0,
      detailRequests,
      detailTargets: inventory.length,
      detailFailures,
      listOnly: detailFailures,
    });

    ctx.onProgress?.({
      phase: "listing",
      processed: 0,
      total: inventory.length,
      current: null,
      detail: `按域名清单读取 ${inventory.length} 个域名`,
      stats: stats(),
    });

    for (const [index, domain] of inventory.entries()) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      if (index > 0) await sleep(delay, ctx.signal);
      detailRequests += 1;
      ctx.onProgress?.({
        phase: "details",
        processed,
        total: inventory.length,
        current: domain,
        detail: `读取详情 ${processed + 1}/${inventory.length} · 每条间隔 ${delay}ms`,
        stats: stats(),
      });
      try {
        const detail = await getWixRegisteredDomain(ctx.credentials, domain, {
          signal: ctx.signal,
        });
        yield mapWixRegisteredDomain(domain, detail, ctx.now);
      } catch (error) {
        if (ctx.signal?.aborted) throw error;
        if (isSyncAbortError(error)) throw error;
        if (isFatalDetailError(error)) throw error;
        detailFailures += 1;
        const message = error instanceof Error ? error.message : "域名详情读取失败。";
        ctx.onEvent?.({
          level: "warn",
          message: `详情读取失败：${domain} · ${message}`,
        });
        yield mapWixPlaceholder(domain, message, ctx.now);
      }
      processed += 1;
      ctx.onProgress?.({
        phase: "details",
        processed,
        total: inventory.length,
        current: null,
        detail: `已处理 ${processed}/${inventory.length}`,
        stats: stats(),
      });
    }
  }

  async getDomain(ctx: ProviderContext, name: string): Promise<ProviderDomain> {
    const detail = await getWixRegisteredDomain(ctx.credentials, name, { signal: ctx.signal });
    return mapWixRegisteredDomain(name, detail, ctx.now);
  }

  async readNameservers(domain: ProviderDomain): Promise<string[]> {
    return domain.nameservers.map((record) => record.host);
  }

  async updateNameservers(
    ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult> {
    const normalized = target.map(normalizeWixHost).filter((host) => host.length > 0);
    if (normalized.length < 2) {
      return {
        ok: false,
        errorCode: "TOO_FEW_NAMESERVERS",
        errorMessage: "Wix 至少需要 2 个名称服务器。",
      };
    }
    if (normalized.length > 2) {
      return {
        ok: false,
        errorCode: "TOO_MANY_NAMESERVERS",
        errorMessage: "Wix 仅支持恰好 2 个名称服务器。",
      };
    }
    if (new Set(normalized).size !== 2) {
      return {
        ok: false,
        errorCode: "PROVIDER_REJECTED",
        errorMessage: "Wix 需要 2 个不同的名称服务器。",
      };
    }

    try {
      await updateWixNameservers(ctx.credentials, domain.name, normalized, {
        signal: ctx.signal,
      });
    } catch (error) {
      return writeFailure(error);
    }

    const readback = await this.readback(ctx, domain.name);
    return { ok: true, nameservers: readback ?? [] };
  }

  private async readback(ctx: ProviderContext, name: string): Promise<string[] | null> {
    try {
      const detail = await getWixRegisteredDomain(ctx.credentials, name, { signal: ctx.signal });
      return (detail.nameServers ?? [])
        .filter((host): host is string => typeof host === "string")
        .map(normalizeWixHost)
        .filter((host) => host.length > 0);
    } catch (error) {
      if (isSyncAbortError(error)) throw error;
      return null;
    }
  }
}
