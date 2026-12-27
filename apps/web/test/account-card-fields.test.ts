import type { AccountSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  accountCardMoreKeys,
  accountCardSummaryKeys,
  buildAccountCardFields,
  buildAccountCardSortOptions,
  DETAILED_ACCOUNT_CARD_FIELD_KEYS,
} from "../src/lib/account-card-fields.js";
import { ACCOUNT_OPTIONAL_COLUMNS, ACCOUNT_TABLE_COLUMNS } from "../src/lib/table-prefs.js";

function account(overrides: Partial<AccountSummary> = {}): AccountSummary {
  return {
    id: "acc-1",
    provider: "spaceship",
    kind: "live",
    label: "Spaceship 主账号",
    profile: {
      loginName: "owner@example.com",
      email: "billing@example.com",
      name: "主账号",
      externalId: "ext-42",
    },
    profileSources: {
      loginName: "config",
      email: "api",
      name: null,
      externalId: null,
    },
    status: "connected",
    capabilities: {
      listDomains: true,
      getDomain: true,
      readNameservers: true,
      updateNameservers: true,
      dnsRecords: false,
      renew: false,
    },
    domainCount: 12,
    domainInventory: ["example.com"],
    syncPaused: false,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastErrorAt: null,
    lastCheckedAt: "2026-12-25T10:00:00.000Z",
    lastListSyncAt: "2026-12-25T09:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-12-25T10:00:00.000Z",
    ...overrides,
  };
}

describe("buildAccountCardFields", () => {
  it("builds every detailed field in fixed order with full values", () => {
    const fields = buildAccountCardFields(account(), DETAILED_ACCOUNT_CARD_FIELD_KEYS);
    expect(fields.map((field) => field.label)).toEqual([
      "注册商",
      "域名数",
      "最后同步",
      "上次检查",
      "跳过全量",
      "账号类型",
      "登录名",
      "注册邮箱",
      "账号名称",
      "外部 ID",
      "原始状态",
      "最近错误",
    ]);
    expect(fields.find((field) => field.key === "provider")).toMatchObject({
      value: "spaceship",
      kind: "provider",
    });
    expect(fields.find((field) => field.key === "domainCount")).toMatchObject({
      value: "12",
      kind: "domainCount",
    });
    expect(fields.find((field) => field.key === "lastSync")?.value).toContain("2026年12月25日");
    expect(fields.find((field) => field.key === "lastChecked")?.value).toContain("2026年12月25日");
    expect(fields.find((field) => field.key === "skipSync")?.value).toBe("参与全量刷新");
    expect(fields.find((field) => field.key === "kind")?.value).toBe("真实账号");
    expect(fields.find((field) => field.key === "loginName")).toMatchObject({
      value: "owner@example.com",
      className: "subtle",
      title: "owner@example.com（来自配置文件预填充）",
    });
    expect(fields.find((field) => field.key === "externalId")).toMatchObject({
      value: "ext-42",
      className: "mono",
    });
    expect(fields.find((field) => field.key === "rawStatus")).toMatchObject({
      value: "connected",
      className: "mono",
    });
    expect(fields.find((field) => field.key === "lastError")?.value).toBe("—");
  });

  it("explains skip states and recent errors without inventing values", () => {
    const authBlocked = buildAccountCardFields(
      account({
        status: "error",
        lastErrorCode: "PROVIDER_AUTH",
        lastErrorMessage: "认证失败",
        lastErrorAt: "2026-12-26T03:00:00.000Z",
      }),
      ["skipSync", "rawStatus", "lastError", "loginName"],
    );
    expect(authBlocked.find((field) => field.key === "skipSync")?.value).toBe(
      "认证失败，已自动跳过",
    );
    expect(authBlocked.find((field) => field.key === "rawStatus")?.value).toBe("error");
    expect(authBlocked.find((field) => field.key === "lastError")?.value).toContain(
      "PROVIDER_AUTH",
    );
    expect(authBlocked.find((field) => field.key === "lastError")?.value).toContain("认证失败");

    const paused = buildAccountCardFields(account({ syncPaused: true }), ["skipSync", "lastError"]);
    expect(paused.find((field) => field.key === "skipSync")?.value).toBe("已手动跳过");
    expect(paused.find((field) => field.key === "lastError")?.value).toBe("—");

    const mock = buildAccountCardFields(
      account({
        kind: "mock",
        label: "Mock 账号",
        lastListSyncAt: null,
        lastCheckedAt: null,
        profile: { loginName: null, email: null, name: null, externalId: null },
      }),
      ["kind", "lastSync", "lastChecked", "email"],
    );
    expect(mock.find((field) => field.key === "kind")?.value).toBe("Mock 账号");
    expect(mock.find((field) => field.key === "lastSync")?.value).toBe("从未同步");
    expect(mock.find((field) => field.key === "lastChecked")?.value).toBe("未检查");
    expect(mock.find((field) => field.key === "email")?.value).toBe("—");
  });

  it("derives summary/more keys from display options without duplicating summary fields", () => {
    expect(accountCardSummaryKeys(() => true)).toEqual(["provider", "domainCount", "lastSync"]);
    expect(accountCardSummaryKeys((key) => key === "provider")).toEqual(["provider"]);
    const moreKeys = accountCardMoreKeys([
      "loginName",
      "email",
      "name",
      "externalId",
      "domainCount",
      "lastSync",
      "skipSync",
    ]);
    expect(moreKeys).toEqual([
      "loginName",
      "email",
      "name",
      "externalId",
      "skipSync",
      "lastChecked",
      "lastError",
      "rawStatus",
    ]);
  });
});

describe("buildAccountCardSortOptions", () => {
  it("offers asc/desc for each visible column including status", () => {
    const options = buildAccountCardSortOptions(ACCOUNT_TABLE_COLUMNS);
    expect(options.find((option) => option.value === "account:asc")?.label).toBe("账号 A→Z");
    expect(options.find((option) => option.value === "status:desc")?.label).toBe(
      "连接状态（降序）",
    );
    expect(options.find((option) => option.value === "domainCount:desc")?.label).toBe(
      "域名数（多→少）",
    );
    expect(options.find((option) => option.value === "lastSync:desc")?.label).toBe(
      "最后同步（最近优先）",
    );
    expect(options).toHaveLength(ACCOUNT_TABLE_COLUMNS.length * 2);
  });

  it("omits hidden optional columns from card sort options", () => {
    const visible = ACCOUNT_TABLE_COLUMNS.filter(
      (column) => column.required || !ACCOUNT_OPTIONAL_COLUMNS.includes(column.key as never),
    );
    const options = buildAccountCardSortOptions(visible);
    expect(options.some((option) => option.value.startsWith("email:"))).toBe(false);
    expect(options.some((option) => option.value.startsWith("provider:"))).toBe(true);
  });
});
