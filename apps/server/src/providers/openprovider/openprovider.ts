import { OPENPROVIDER_CAPABILITIES } from "@domain-dashboard/shared";
import type { ProviderAdapter, ProviderContext, ProviderDomain, WriteResult } from "../types.js";
import {
  OpenProviderApiError,
  type OpenProviderDomainListData,
  openProviderRequest,
} from "./api.js";
import { mapOpenProviderDomain } from "./map.js";

const PAGE_SIZE = 100;

function connectionMessage(error: unknown): string {
  if (error instanceof OpenProviderApiError) {
    if (error.code === "PROVIDER_AUTH") {
      return "用户名/密码或 API Token 无效，或 API / IP 白名单未开启。";
    }
    if (error.code === "PROVIDER_RATE_LIMITED") {
      return "OpenProvider API 限流，请稍后重试。";
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "连接测试失败。";
}

export class OpenProviderProvider implements ProviderAdapter {
  readonly provider = "openprovider" as const;
  readonly capabilities = OPENPROVIDER_CAPABILITIES;

  async testConnection(
    ctx: ProviderContext,
  ): Promise<{ ok: boolean; message: string | null; total?: number }> {
    try {
      const data = await openProviderRequest<OpenProviderDomainListData>(
        ctx.credentials,
        ctx.accountId,
        "/domains?limit=1&offset=0",
      );
      const total = typeof data.total === "number" ? data.total : (data.results?.length ?? 0);
      return {
        ok: true,
        message: `凭据有效，账号下共 ${total.toLocaleString("zh-CN")} 个域名。`,
        total,
      };
    } catch (error) {
      return { ok: false, message: connectionMessage(error) };
    }
  }

  async *listDomains(ctx: ProviderContext): AsyncIterable<ProviderDomain> {
    let offset = 0;
    let total = Number.POSITIVE_INFINITY;
    while (offset < total) {
      const data = await openProviderRequest<OpenProviderDomainListData>(
        ctx.credentials,
        ctx.accountId,
        `/domains?limit=${PAGE_SIZE}&offset=${offset}`,
      );
      const results = data.results ?? [];
      if (results.length === 0) break;
      for (const item of results) {
        if (!item.domain?.name || !item.domain?.extension) continue;
        yield mapOpenProviderDomain(item, ctx.now);
      }
      offset += results.length;
      total = typeof data.total === "number" ? data.total : offset;
    }
  }

  async getDomain(ctx: ProviderContext, name: string): Promise<ProviderDomain> {
    const wanted = name.toLowerCase();
    let offset = 0;
    let total = Number.POSITIVE_INFINITY;
    while (offset < total) {
      const data = await openProviderRequest<OpenProviderDomainListData>(
        ctx.credentials,
        ctx.accountId,
        `/domains?limit=${PAGE_SIZE}&offset=${offset}`,
      );
      const results = data.results ?? [];
      const match = results.find((item) => {
        const candidate =
          `${item.domain?.name ?? ""}.${item.domain?.extension ?? ""}`.toLowerCase();
        return candidate === wanted;
      });
      if (match) return mapOpenProviderDomain(match, ctx.now);
      if (results.length === 0) break;
      offset += results.length;
      total = typeof data.total === "number" ? data.total : offset;
    }
    throw new OpenProviderApiError(404, "DOMAIN_NOT_FOUND", "域名不在该 OpenProvider 账号中。");
  }

  async readNameservers(domain: ProviderDomain): Promise<string[]> {
    return domain.nameservers.map((record) => record.host);
  }

  async updateNameservers(
    _ctx: ProviderContext,
    _domain: ProviderDomain,
    _target: string[],
  ): Promise<WriteResult> {
    return {
      ok: false,
      errorCode: "PROVIDER_READ_ONLY",
      errorMessage: "OpenProvider 本轮只接入了只读同步，NS 变更尚未开放。",
    };
  }
}
