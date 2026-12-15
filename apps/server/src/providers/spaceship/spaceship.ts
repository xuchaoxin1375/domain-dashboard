import { SPACESHIP_CAPABILITIES } from "@domain-dashboard/shared";
import {
  type ProviderAdapter,
  type ProviderContext,
  type ProviderDomain,
  SyncAbortError,
  type WriteResult,
} from "../types.js";
import {
  SpaceshipApiError,
  type SpaceshipDomainItem,
  type SpaceshipDomainList,
  spaceshipRequest,
} from "./api.js";
import { mapSpaceshipDomain } from "./map.js";

function connectionMessage(error: unknown): string {
  if (error instanceof SpaceshipApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "API Key 或 API Secret 无效，或缺少 domains:read 权限。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "Spaceship API 限流，请稍后重试。";
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "连接测试失败。";
}

function writeFailure(error: unknown): WriteResult {
  if (error instanceof SpaceshipApiError) {
    return {
      ok: false,
      errorCode: error.code,
      errorMessage: error.message,
    };
  }
  return {
    ok: false,
    errorCode: "PROVIDER_ERROR",
    errorMessage: error instanceof Error ? error.message : "Spaceship 写入失败。",
  };
}

function sameNameservers(left: string[], right: string[]): boolean {
  const a = new Set(left.map((host) => host.toLowerCase()));
  const b = new Set(right.map((host) => host.toLowerCase()));
  return a.size === b.size && [...a].every((host) => b.has(host));
}

export class SpaceshipProvider implements ProviderAdapter {
  readonly provider = "spaceship" as const;
  readonly capabilities = SPACESHIP_CAPABILITIES;

  async testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }> {
    try {
      const page = await spaceshipRequest<SpaceshipDomainList>(
        ctx.credentials,
        "/domains?take=1&skip=0&orderBy=name",
      );
      return {
        ok: true,
        message: `凭据有效，账号下共 ${page.total.toLocaleString("zh-CN")} 个域名。`,
        total: page.total,
      };
    } catch (error) {
      return { ok: false, message: connectionMessage(error) };
    }
  }

  async *listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomain> {
    const take = 100;
    let skip = 0;
    let pages = 0;
    ctx.onProgress?.({
      phase: "listing",
      processed: 0,
      total: null,
      current: null,
      detail: "请求域名列表",
    });
    while (true) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      pages += 1;
      const page = await spaceshipRequest<SpaceshipDomainList>(
        ctx.credentials,
        `/domains?take=${take}&skip=${skip}&orderBy=name`,
        { signal: ctx.signal },
      );
      const items = page.items ?? [];
      if (items.length === 0) return;
      for (const item of items) {
        if (ctx.signal?.aborted) throw new SyncAbortError();
        yield mapSpaceshipDomain(item, ctx.now);
      }
      skip += items.length;
      ctx.onProgress?.({
        phase: "listing",
        processed: Math.min(skip, page.total),
        total: page.total,
        current: null,
        detail: `第 ${pages} 页 · 本页 ${items.length} 个 · 累计 ${Math.min(skip, page.total)}/${page.total}`,
        stats: { pages, listRequests: pages },
      });
      if (skip >= page.total) return;
    }
  }

  async getDomain(ctx: ProviderContext, name: string): Promise<ProviderDomain> {
    const item = await spaceshipRequest<SpaceshipDomainItem>(
      ctx.credentials,
      `/domains/${encodeURIComponent(name)}`,
    );
    return mapSpaceshipDomain(item, ctx.now);
  }

  async readNameservers(domain: ProviderDomain): Promise<string[]> {
    return domain.nameservers.map((record) => record.host);
  }

  async updateNameservers(
    ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult> {
    const path = `/domains/${encodeURIComponent(domain.name)}/nameservers`;
    try {
      await spaceshipRequest<unknown>(ctx.credentials, path, {
        method: "PUT",
        body: JSON.stringify({ provider: "custom", hosts: target }),
      });
    } catch (error) {
      if (error instanceof SpaceshipApiError && error.status === 422) {
        const readback = await this.readback(ctx, domain.name);
        if (readback && sameNameservers(readback, target)) {
          return { ok: true, nameservers: readback };
        }
      }
      return writeFailure(error);
    }

    const readback = await this.readback(ctx, domain.name);
    if (!readback) {
      return { ok: true, nameservers: [] };
    }
    return { ok: true, nameservers: readback };
  }

  private async readback(ctx: ProviderContext, name: string): Promise<string[] | null> {
    try {
      const item = await spaceshipRequest<SpaceshipDomainItem>(
        ctx.credentials,
        `/domains/${encodeURIComponent(name)}`,
      );
      return (item.nameservers?.hosts ?? []).map((host) => host.toLowerCase());
    } catch {
      return null;
    }
  }
}
