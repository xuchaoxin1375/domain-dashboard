import { WIX_CAPABILITIES } from "@domain-dashboard/shared";
import {
  isSyncAbortError,
  type ProviderAdapter,
  type ProviderContext,
  type ProviderDomain,
  SyncAbortError,
  type WriteResult,
} from "../types.js";
import {
  fetchWixPremiumAssetsPage,
  getWixRegisteredDomain,
  updateWixNameservers,
  WixApiError,
  type WixPremiumAsset,
} from "./api.js";
import {
  mapWixPremiumAsset,
  normalizeWixHost,
  normalizeWixPremiumAsset,
  selectWixPremiumAsset,
} from "./map.js";

const DEFAULT_PAGE_DELAY_MS = 1000;
const MAX_ASSET_PAGES = 20;

function pageDelayMs(): number {
  const value = Number(process.env.WIX_DETAIL_DELAY_MS ?? DEFAULT_PAGE_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_PAGE_DELAY_MS;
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
  if (error instanceof WixApiError) {
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "Wix API 限流，请稍后重试。";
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

interface WixAssetScan {
  assets: Map<string, WixPremiumAsset>;
  pages: number;
  listRequests: number;
}

interface WixAssetScanProgress {
  pages: number;
  listRequests: number;
  discovered: number;
}

async function scanWixPremiumAssets(
  ctx: ProviderContext,
  onPage?: (progress: WixAssetScanProgress) => void,
): Promise<WixAssetScan> {
  const assets = new Map<string, WixPremiumAsset>();
  const seenCursors = new Set<string>();
  const delay = pageDelayMs();
  let cursor: string | null = null;
  let pages = 0;

  while (true) {
    if (ctx.signal?.aborted) throw new SyncAbortError();
    if (pages > 0) await sleep(delay, ctx.signal);
    pages += 1;
    const page = await fetchWixPremiumAssetsPage(ctx.credentials, cursor, {
      signal: ctx.signal,
    });
    for (const rawAsset of page.assets) {
      const normalized = normalizeWixPremiumAsset(rawAsset);
      if (!normalized) continue;
      assets.set(
        normalized.domain,
        selectWixPremiumAsset(assets.get(normalized.domain), normalized.asset),
      );
    }
    onPage?.({ pages, listRequests: pages, discovered: assets.size });
    if (!page.hasNext) break;
    if (!page.nextCursor || seenCursors.has(page.nextCursor)) {
      throw new WixApiError(
        "PROVIDER_ERROR",
        200,
        "Wix 域名资产分页游标缺失或重复，无法完整读取域名。",
      );
    }
    if (pages >= MAX_ASSET_PAGES) {
      throw new WixApiError(
        "PROVIDER_ERROR",
        200,
        `Wix 域名资产超过 ${MAX_ASSET_PAGES * 100} 条上限，无法完整读取域名。`,
      );
    }
    seenCursors.add(page.nextCursor);
    cursor = page.nextCursor;
  }

  return { assets, pages, listRequests: pages };
}

export class WixProvider implements ProviderAdapter {
  readonly provider = "wix" as const;
  readonly capabilities = WIX_CAPABILITIES;

  async testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }> {
    try {
      const scan = await scanWixPremiumAssets(ctx);
      const total = scan.assets.size;
      return {
        ok: true,
        message:
          total > 0
            ? `凭据有效，已自动发现 ${total} 个 Wix 域名资产。`
            : "凭据有效，但该 Wix 账号未发现域名资产。",
        total,
      };
    } catch (error) {
      return { ok: false, message: connectionMessage(error) };
    }
  }

  async *listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomain> {
    const stats = (pages: number, listRequests: number) => ({
      pages,
      listRequests,
      detailRequests: 0,
      detailTargets: 0,
      detailFailures: 0,
      listOnly: 0,
    });

    ctx.onProgress?.({
      phase: "listing",
      processed: 0,
      total: 0,
      current: null,
      detail: "正在读取 Wix 账号的域名资产",
      stats: stats(0, 0),
    });

    const scan = await scanWixPremiumAssets(ctx, (progress) => {
      ctx.onProgress?.({
        phase: "listing",
        processed: progress.discovered,
        total: progress.discovered,
        current: null,
        detail: `已读取 ${progress.pages} 页，发现 ${progress.discovered} 个域名资产`,
        stats: stats(progress.pages, progress.listRequests),
      });
    });

    let processed = 0;
    for (const [domain, asset] of scan.assets) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      yield mapWixPremiumAsset(domain, asset, ctx.now);
      processed += 1;
      ctx.onProgress?.({
        phase: "details",
        processed,
        total: scan.assets.size,
        current: null,
        detail: `已整理 ${processed}/${scan.assets.size} 个 Wix 域名资产`,
        stats: stats(scan.pages, scan.listRequests),
      });
    }
  }

  async getDomain(ctx: ProviderContext, name: string): Promise<ProviderDomain> {
    const domain = normalizeWixHost(name);
    const scan = await scanWixPremiumAssets(ctx);
    const asset = scan.assets.get(domain);
    if (!asset) {
      throw new WixApiError("DOMAIN_NOT_FOUND", 404, "未在 Wix 账号资产中找到该域名。");
    }
    return mapWixPremiumAsset(domain, asset, ctx.now);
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
    if (readback === null) {
      return {
        ok: true,
        nameservers: [],
        unverifiedMessage:
          "Wix API 已接受名称服务器更新请求（未报错），但注册商回读接口当前不可用；按推测成功处理，请用详情“注册局参考”或到 Wix 后台核对。",
      };
    }
    return { ok: true, nameservers: readback };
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
