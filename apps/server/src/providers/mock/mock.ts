import { MOCK_CAPABILITIES, type ProviderId } from "@domain-dashboard/shared";
import type { ProviderAdapter, ProviderContext, ProviderDomain, WriteResult } from "../types.js";

const ABNORMAL_STATUSES = new Set(["suspended", "pending_verification", "grace", "redemption"]);

export class MockProvider implements ProviderAdapter {
  readonly capabilities = MOCK_CAPABILITIES;

  constructor(readonly provider: ProviderId) {}

  async testConnection(_ctx: ProviderContext): Promise<{ ok: boolean; message: string | null }> {
    return { ok: true, message: null };
  }

  async *listDomains(_ctx: ProviderContext): AsyncIterable<ProviderDomain> {
    // Seeding and account creation use the deterministic generator directly.
  }

  async getDomain(_ctx: ProviderContext, name: string): Promise<ProviderDomain> {
    throw new Error(`Mock domain not found: ${name}`);
  }

  async readNameservers(domain: ProviderDomain): Promise<string[]> {
    return domain.nameservers.map((record) => record.host);
  }

  async updateNameservers(
    _ctx: ProviderContext,
    domain: ProviderDomain,
    target: string[],
  ): Promise<WriteResult> {
    if (ABNORMAL_STATUSES.has(domain.statusNorm)) {
      return {
        ok: false,
        errorCode: "PROVIDER_ERROR",
        errorMessage: "域名处于被停止解析、待验证、宽限或赎回状态，注册商拒绝修改名称服务器。",
      };
    }
    return { ok: true, nameservers: target, providerRequestId: `mock-${Date.now()}` };
  }
}
