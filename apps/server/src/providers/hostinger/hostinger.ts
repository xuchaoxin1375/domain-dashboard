import { HOSTINGER_CAPABILITIES } from "@domain-dashboard/shared";
import {
  type ProviderAdapter,
  type ProviderContext,
  type ProviderDomain,
  SyncAbortError,
  type WriteResult,
} from "../types.js";
import {
  HostingerApiError,
  type HostingerDomainDetail,
  type HostingerDomainListItem,
  hostingerRequest,
} from "./api.js";
import { hostingerNameservers, mapHostingerDomain } from "./map.js";

const DEFAULT_DETAIL_DELAY_MS = 800;

function detailDelayMs(): number {
  return Number(process.env.HOSTINGER_DETAIL_DELAY_MS ?? DEFAULT_DETAIL_DELAY_MS);
}

function sleep(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.reject(new SyncAbortError());
  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const abort = () => {
      clearTimeout(timer);
      reject(new SyncAbortError());
    };
    timer = setTimeout(
      () => {
        signal?.removeEventListener("abort", abort);
        resolve();
      },
      Math.max(0, ms),
    );
    signal?.addEventListener("abort", abort, { once: true });
  });
}

function connectionMessage(error: unknown): string {
  if (error instanceof HostingerApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "API Token 无效，或缺少 Domains 权限。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "Hostinger API 限流，请稍后重试。";
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "连接测试失败。";
}

function writeFailure(error: unknown): WriteResult {
  if (error instanceof HostingerApiError) {
    return { ok: false, errorCode: error.code, errorMessage: error.message };
  }
  return {
    ok: false,
    errorCode: "PROVIDER_ERROR",
    errorMessage: error instanceof Error ? error.message : "Hostinger 写入失败。",
  };
}

function sameNameservers(left: string[], right: string[]): boolean {
  const a = new Set(left.map((host) => host.toLowerCase()));
  const b = new Set(right.map((host) => host.toLowerCase()));
  return a.size === b.size && [...a].every((host) => b.has(host));
}

export class HostingerProvider implements ProviderAdapter {
  readonly provider = "hostinger" as const;
  readonly capabilities = HOSTINGER_CAPABILITIES;

  async testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }> {
    try {
      const items = await hostingerRequest<HostingerDomainListItem[]>(
        ctx.credentials,
        "/api/domains/v1/portfolio",
      );
      return {
        ok: true,
        message: `凭据有效，账号下共 ${items.length.toLocaleString("zh-CN")} 个域名。`,
        total: items.length,
      };
    } catch (error) {
      return { ok: false, message: connectionMessage(error) };
    }
  }

  async *listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomain> {
    const delay = detailDelayMs();
    ctx.onProgress?.({
      phase: "listing",
      processed: 0,
      total: null,
      current: null,
      detail: "请求域名组合（单次全量）",
    });
    const items = await hostingerRequest<HostingerDomainListItem[]>(
      ctx.credentials,
      "/api/domains/v1/portfolio",
      { signal: ctx.signal },
    );
    if (ctx.signal?.aborted) throw new SyncAbortError();
    const domainItems = items.filter((item) => Boolean(item.domain));
    const total = domainItems.length;
    const detailTargets = domainItems.filter(
      (item) => item.status === "active" && item.type === "domain",
    ).length;
    const listOnly = total - detailTargets;
    let processed = 0;
    let detailProcessed = 0;
    let detailRequests = 0;
    let detailFailures = 0;
    const stats = () => ({
      pages: 1,
      listRequests: 1,
      detailRequests,
      detailTargets,
      detailFailures,
      listOnly,
    });
    ctx.onProgress?.({
      phase: "details",
      processed,
      total,
      current: null,
      detail: `列表返回 ${total} 个域名：${detailTargets} 个读取详情，${listOnly} 个仅列表`,
      stats: stats(),
    });
    for (const item of domainItems) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      const needsDetail = item.status === "active" && item.type === "domain";
      if (!needsDetail) {
        yield mapHostingerDomain(item, null, null, ctx.now);
        processed += 1;
        ctx.onProgress?.({
          phase: "details",
          processed,
          total,
          current: null,
          detail: `仅列表 · 已处理 ${processed}/${total}`,
          stats: stats(),
        });
        continue;
      }
      detailRequests += 1;
      ctx.onProgress?.({
        phase: "details",
        processed,
        total,
        current: item.domain,
        detail: `读取详情 ${detailProcessed + 1}/${detailTargets} · 每条间隔 ${delay}ms`,
        stats: stats(),
      });
      await sleep(delay, ctx.signal);
      if (ctx.signal?.aborted) throw new SyncAbortError();
      try {
        const detail = await hostingerRequest<HostingerDomainDetail>(
          ctx.credentials,
          `/api/domains/v1/portfolio/${encodeURIComponent(item.domain ?? "")}`,
          { signal: ctx.signal },
        );
        yield mapHostingerDomain(item, detail, null, ctx.now);
      } catch (error) {
        if (ctx.signal?.aborted) throw error;
        detailFailures += 1;
        const message = error instanceof Error ? error.message : "域名详情读取失败。";
        ctx.onEvent?.({
          level: "warn",
          message: `详情读取失败：${item.domain ?? "未知域名"} · ${message}`,
        });
        yield mapHostingerDomain(item, null, message, ctx.now);
      }
      detailProcessed += 1;
      processed += 1;
      ctx.onProgress?.({
        phase: "details",
        processed,
        total,
        current: null,
        detail: `详情 ${detailProcessed}/${detailTargets} · 已处理 ${processed}/${total}`,
        stats: stats(),
      });
    }
  }

  async getDomain(ctx: ProviderContext, name: string): Promise<ProviderDomain> {
    const detail = await hostingerRequest<HostingerDomainDetail>(
      ctx.credentials,
      `/api/domains/v1/portfolio/${encodeURIComponent(name)}`,
    );
    const item: HostingerDomainListItem = {
      id: 0,
      domain: detail.domain,
      type: "domain",
      status: "active",
      created_at: detail.created_at,
      expires_at: detail.expires_at,
      verification: null,
      folders: [],
    };
    return mapHostingerDomain(item, detail, null, ctx.now);
  }

  async readNameservers(domain: ProviderDomain): Promise<string[]> {
    return domain.nameservers.map((record) => record.host);
  }

  async updateNameservers(
    ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult> {
    if (target.length > 4) {
      return {
        ok: false,
        errorCode: "TOO_MANY_NAMESERVERS",
        errorMessage: "Hostinger 最多支持 4 个名称服务器。",
      };
    }
    const path = `/api/domains/v1/portfolio/${encodeURIComponent(domain.name)}/nameservers`;
    const body = {
      ns1: target[0],
      ns2: target[1],
      ...(target[2] ? { ns3: target[2] } : {}),
      ...(target[3] ? { ns4: target[3] } : {}),
    };
    try {
      await hostingerRequest<unknown>(ctx.credentials, path, {
        method: "PUT",
        body: JSON.stringify(body),
      });
    } catch (error) {
      if (error instanceof HostingerApiError && error.status === 422) {
        const readback = await this.readback(ctx, domain.name);
        if (readback && sameNameservers(readback, target)) {
          return { ok: true, nameservers: readback };
        }
      }
      return writeFailure(error);
    }

    const readback = await this.readback(ctx, domain.name);
    if (!readback) return { ok: true, nameservers: [] };
    return { ok: true, nameservers: readback };
  }

  private async readback(ctx: ProviderContext, name: string): Promise<string[] | null> {
    try {
      const detail = await hostingerRequest<HostingerDomainDetail>(
        ctx.credentials,
        `/api/domains/v1/portfolio/${encodeURIComponent(name)}`,
      );
      return hostingerNameservers(detail);
    } catch {
      return null;
    }
  }
}
