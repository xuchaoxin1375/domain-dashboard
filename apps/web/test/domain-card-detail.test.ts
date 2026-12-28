import type { DomainListItem } from "@domain-dashboard/shared";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DomainCardMorePanel } from "../src/components/DomainCardMorePanel.js";
import {
  buildDomainCardFields,
  DETAILED_DOMAIN_CARD_FIELD_KEYS,
} from "../src/lib/domain-card-fields.js";

function domain(overrides: Partial<DomainListItem> = {}): DomainListItem {
  return {
    id: "d-1",
    accountId: "a-1",
    accountLabel: "Spaceship Demo",
    accountKind: "live",
    accountStatus: "connected",
    accountBlocked: false,
    stopped: false,
    provider: "spaceship",
    name: "example.com",
    unicodeName: null,
    tld: "com",
    statusRaw: "ACTIVE",
    statusNorm: "active",
    lifecycle: null,
    expiresAt: "2027-01-01T00:00:00.000Z",
    renewalAt: null,
    autoRenew: true,
    autoRenewKnown: true,
    locked: true,
    privacy: false,
    nameservers: [{ host: "ns1.api.example" }, { host: "ns2.api.example" }],
    nameserversKnown: true,
    lastSyncedAt: "2026-12-25T10:00:00.000Z",
    detailSyncedAt: null,
    syncError: null,
    registryDomain: null,
    ...overrides,
  };
}

describe("buildDomainCardFields", () => {
  it("builds all detailed fields in fixed order with their full values", () => {
    const fields = buildDomainCardFields(domain(), DETAILED_DOMAIN_CARD_FIELD_KEYS);
    expect(fields.map((field) => field.label)).toEqual([
      "到期",
      "注册商",
      "账号",
      "名称服务器",
      "自动续费",
      "转移锁",
      "隐私保护",
      "最后同步",
      "原始状态",
    ]);
    expect(fields.find((field) => field.key === "provider")).toMatchObject({
      value: "spaceship",
      kind: "provider",
    });
    expect(fields.find((field) => field.key === "account")?.value).toBe("Spaceship Demo");
    expect(fields.find((field) => field.key === "nameservers")?.value).toBe(
      "ns1.api.example, ns2.api.example",
    );
    expect(fields.find((field) => field.key === "autoRenew")?.value).toBe("开启");
    expect(fields.find((field) => field.key === "locked")?.value).toBe("已锁");
    expect(fields.find((field) => field.key === "privacy")?.value).toBe("关闭");
    expect(fields.find((field) => field.key === "lastSync")?.value).toContain("2026年12月25日");
    expect(fields.find((field) => field.key === "rawStatus")).toMatchObject({
      value: "ACTIVE",
      className: "mono",
    });
  });

  it("uses the registry fallback card text and marks it when API data is unavailable", () => {
    const fields = buildDomainCardFields(
      domain({
        expiresAt: null,
        nameservers: [],
        nameserversKnown: false,
        locked: false,
        provider: "wix",
        registryDomain: {
          status: "registered",
          source: "rdap",
          fetchedAt: "2026-12-25T10:00:00.000Z",
          partial: false,
          registrar: "Registry Registrar",
          registry: "Verisign",
          expiresAt: "2028-02-03T00:00:00.000Z",
          createdAt: null,
          updatedAt: null,
          deletionDate: null,
          transferLock: true,
          dnssec: null,
          privacyEnabled: null,
          nameservers: ["ns1.registry.example"],
          statuses: ["clientTransferProhibited"],
        },
      }),
      ["expiry", "nameservers", "locked"],
    );
    expect(fields.find((field) => field.key === "expiry")).toMatchObject({
      value: expect.stringContaining("注册局参考"),
      className: "registry-fallback-text",
    });
    expect(fields.find((field) => field.key === "nameservers")).toMatchObject({
      value: "ns1.registry.example（注册局参考）",
      className: "mono registry-fallback-text",
    });
    expect(fields.find((field) => field.key === "locked")).toMatchObject({
      value: "已锁（注册局参考）",
      className: "registry-fallback-text",
    });
  });

  it("handles unknown provider fields without inventing values", () => {
    const fields = buildDomainCardFields(
      domain({
        provider: "wix",
        autoRenewKnown: false,
        locked: true,
        nameservers: [],
        nameserversKnown: false,
      }),
      ["nameservers", "autoRenew", "locked"],
    );
    expect(fields.find((field) => field.key === "nameservers")?.value).toBe(
      "未知（Wix 账号资产不返回当前名称服务器）",
    );
    expect(fields.find((field) => field.key === "autoRenew")?.value).toBe("—");
    expect(fields.find((field) => field.key === "locked")?.value).toBe("—");
  });
});

describe("DomainCardMorePanel", () => {
  it("renders more fields and actions inside a modal dialog", () => {
    const target = domain();
    const html = renderToStaticMarkup(
      createElement(DomainCardMorePanel, {
        domain: target,
        fields: buildDomainCardFields(target, ["nameservers", "autoRenew", "locked", "rawStatus"]),
        onClose: vi.fn(),
        onOpen: vi.fn(),
        onCopy: vi.fn(),
      }),
    );
    expect(html).toContain('class="filter-sheet toolbar-sheet card-detail-panel"');
    expect(html).toContain('data-state="open"');
    expect(html).toContain("example.com · 更多字段");
    expect(html).toContain('aria-label="关闭更多字段"');
    expect(html).toContain("域名：");
    expect(html).toContain("账号：");
    expect(html).toContain("名称服务器");
    expect(html).toContain("ns1.api.example, ns2.api.example");
    expect(html).toContain("自动续费");
    expect(html).toContain("转移锁");
    expect(html).toContain("原始状态");
    expect(html).toContain("ACTIVE");
    expect(html).toContain("复制域名");
    expect(html).toContain("查看详情");
    expect(html).toContain("打开网站");
    expect(html).toContain('href="https://example.com/"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});
