import { OPENPROVIDER_CAPABILITIES } from "@domain-dashboard/shared";
import {
  type ProviderAdapter,
  type ProviderContext,
  type ProviderDnssecSnapshot,
  type ProviderDnssecWriteResult,
  type ProviderDomain,
  SyncAbortError,
  type WriteResult,
} from "../types.js";
import {
  OpenProviderApiError,
  type OpenProviderDomainItem,
  type OpenProviderDomainListData,
  type OpenProviderUpdateDomainData,
  openProviderRequest,
} from "./api.js";
import { mapOpenProviderDnssecSnapshot, mapOpenProviderDomain } from "./map.js";
import { getOpenProviderProfile } from "./profile.js";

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

function writeFailure(error: unknown): WriteResult {
  if (error instanceof OpenProviderApiError) {
    return { ok: false, errorCode: error.code, errorMessage: error.message };
  }
  return {
    ok: false,
    errorCode: "PROVIDER_ERROR",
    errorMessage: error instanceof Error ? error.message : "OpenProvider 写入失败。",
  };
}

function providerDomainId(domain: ProviderDomain): string | null {
  const value = domain.flags.providerId;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  return null;
}

export class OpenProviderProvider implements ProviderAdapter {
  readonly provider = "openprovider" as const;
  readonly capabilities = OPENPROVIDER_CAPABILITIES;

  async fetchAccountProfile(ctx: ProviderContext) {
    return getOpenProviderProfile(ctx.credentials, ctx.accountId, { signal: ctx.signal });
  }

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
    let pages = 0;
    ctx.onProgress?.({
      phase: "listing",
      processed: 0,
      total: null,
      current: null,
      detail: "请求域名列表（每页 100）",
    });
    while (offset < total) {
      if (ctx.signal?.aborted) throw new SyncAbortError();
      pages += 1;
      const data = await openProviderRequest<OpenProviderDomainListData>(
        ctx.credentials,
        ctx.accountId,
        `/domains?limit=${PAGE_SIZE}&offset=${offset}`,
        { signal: ctx.signal },
      );
      const results = data.results ?? [];
      if (results.length === 0) break;
      for (const item of results) {
        if (ctx.signal?.aborted) throw new SyncAbortError();
        if (!item.domain?.name || !item.domain?.extension) continue;
        yield mapOpenProviderDomain(item, ctx.now);
      }
      offset += results.length;
      total = typeof data.total === "number" ? data.total : offset;
      const progressTotal = Number.isFinite(total) ? total : null;
      const processed = progressTotal === null ? offset : Math.min(offset, progressTotal);
      ctx.onProgress?.({
        phase: "listing",
        processed,
        total: progressTotal,
        current: null,
        detail:
          progressTotal === null
            ? `第 ${pages} 页 · 本页 ${results.length} 个 · 累计 ${processed}`
            : `第 ${pages} 页 · 本页 ${results.length} 个 · 累计 ${processed}/${progressTotal}`,
        stats: { pages, listRequests: pages },
      });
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

  private async resolveDomainId(ctx: ProviderContext, domain: ProviderDomain): Promise<string> {
    let id = providerDomainId(domain);
    if (!id) {
      id = providerDomainId(await this.getDomain(ctx, domain.name));
    }
    if (!id) {
      throw new OpenProviderApiError(
        404,
        "DOMAIN_NOT_FOUND",
        "缺少 OpenProvider 域名 ID，请先同步该账号。",
      );
    }
    return id;
  }

  async updateNameservers(
    ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult> {
    let id: string;
    try {
      id = await this.resolveDomainId(ctx, domain);
    } catch (error) {
      return writeFailure(error);
    }

    const body: {
      name_servers: Array<{ name: string; seq_nr: number }>;
      ns_group?: string;
    } = {
      name_servers: target.map((name, index) => ({ name, seq_nr: index + 1 })),
    };
    // 使用 ns_group 的域名会忽略 name_servers；先清空分组，再写入自定义 NS。
    if (typeof domain.flags.nsGroup === "string" && domain.flags.nsGroup.trim() !== "") {
      body.ns_group = "";
    }

    try {
      await openProviderRequest<OpenProviderUpdateDomainData>(
        ctx.credentials,
        ctx.accountId,
        `/domains/${encodeURIComponent(id)}`,
        { method: "PUT", body: JSON.stringify(body) },
      );
    } catch (error) {
      return writeFailure(error);
    }

    try {
      const detail = await openProviderRequest<OpenProviderDomainItem>(
        ctx.credentials,
        ctx.accountId,
        `/domains/${encodeURIComponent(id)}`,
      );
      return {
        ok: true,
        nameservers: mapOpenProviderDomain(detail, ctx.now).nameservers.map((ns) => ns.host),
      };
    } catch {
      // 写入请求已发出；回读失败时返回空结果，由上层标记为 unknown。
      return { ok: true, nameservers: [] };
    }
  }

  async readDnssec(ctx: ProviderContext, domain: ProviderDomain): Promise<ProviderDnssecSnapshot> {
    const id = await this.resolveDomainId(ctx, domain);
    const detail = await openProviderRequest<OpenProviderDomainItem>(
      ctx.credentials,
      ctx.accountId,
      `/domains/${encodeURIComponent(id)}`,
    );
    return mapOpenProviderDnssecSnapshot(detail);
  }

  async disableDnssec(
    ctx: ProviderContext,
    domain: ProviderDomain,
  ): Promise<ProviderDnssecWriteResult> {
    let id: string;
    try {
      id = await this.resolveDomainId(ctx, domain);
    } catch (error) {
      return writeFailure(error);
    }

    try {
      await openProviderRequest<OpenProviderUpdateDomainData>(
        ctx.credentials,
        ctx.accountId,
        `/domains/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          // OpenProvider 接收 DNSKEY/keyData；空数组与关闭标志同时提交以清空自定义 NS 密钥。
          body: JSON.stringify({ is_dnssec_enabled: false, dnssec_keys: [] }),
        },
      );
    } catch (error) {
      return writeFailure(error);
    }

    try {
      const detail = await openProviderRequest<OpenProviderDomainItem>(
        ctx.credentials,
        ctx.accountId,
        `/domains/${encodeURIComponent(id)}`,
      );
      return { ok: true, readback: mapOpenProviderDnssecSnapshot(detail) };
    } catch {
      return { ok: true, readback: null };
    }
  }
}
