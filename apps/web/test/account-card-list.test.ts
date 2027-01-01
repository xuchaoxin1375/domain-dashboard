import type { AccountSummary } from "@domain-dashboard/shared";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AccountCardList } from "../src/components/AccountCardList.js";
import type { CardDisplayMode } from "../src/lib/card-display-mode.js";
import {
  ACCOUNT_OPTIONAL_COLUMNS,
  ACCOUNT_TABLE_COLUMNS,
  type AccountColumnKey,
  type AccountTablePrefsController,
} from "../src/lib/table-prefs.js";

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

function makePrefs(hidden: readonly string[] = []): AccountTablePrefsController {
  const columns = Object.fromEntries(
    ACCOUNT_OPTIONAL_COLUMNS.map((key) => [key, !hidden.includes(key)]),
  ) as Record<(typeof ACCOUNT_OPTIONAL_COLUMNS)[number], boolean>;
  const visibleColumns = ACCOUNT_TABLE_COLUMNS.filter(
    (column) => column.required || columns[column.key as (typeof ACCOUNT_OPTIONAL_COLUMNS)[number]],
  );
  return {
    prefs: {
      columns,
      columnOrder: ACCOUNT_TABLE_COLUMNS.map((column) => column.key),
      widths: Object.fromEntries(
        ACCOUNT_TABLE_COLUMNS.map((column) => [column.key, column.width]),
      ) as Record<AccountColumnKey, number>,
    },
    defaults: {
      columns: Object.fromEntries(ACCOUNT_OPTIONAL_COLUMNS.map((key) => [key, true])) as Record<
        (typeof ACCOUNT_OPTIONAL_COLUMNS)[number],
        boolean
      >,
      columnOrder: ACCOUNT_TABLE_COLUMNS.map((column) => column.key),
      widths: Object.fromEntries(
        ACCOUNT_TABLE_COLUMNS.map((column) => [column.key, column.width]),
      ) as Record<AccountColumnKey, number>,
    },
    visibleColumns,
    setWidth: () => undefined,
    setVisible: () => undefined,
    moveColumn: () => undefined,
    moveColumnTo: () => undefined,
    resetColumns: () => undefined,
    resetWidths: () => undefined,
    resetOrder: () => undefined,
    reset: () => undefined,
  };
}

function renderCards(
  prefs = makePrefs(),
  cardDisplayMode: CardDisplayMode = "compact",
  items: AccountSummary[] = [account()],
): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(AccountCardList, {
        items,
        selectedIds: new Set<string>(),
        visibleColumns: prefs.visibleColumns,
        cardDisplayMode,
        runItemByAccount: new Map(),
        testingAccountId: null,
        syncBusy: false,
        pausePending: false,
        skipPendingAccountIds: new Set<string>(),
        onToggleSelect: vi.fn(),
        onSync: vi.fn(),
        onTest: vi.fn(),
        onEdit: vi.fn(),
        onRemove: vi.fn(),
        onBilling: vi.fn(),
        onToggleSkip: vi.fn(),
        onCopyId: vi.fn(),
      }),
    ),
  );
}

function fieldLabels(html: string): string[] {
  return [...html.matchAll(/<dt>([^<]+)<\/dt>/g)].map((match) => match[1] ?? "");
}

describe("AccountCardList", () => {
  it("renders compact summary cards without inline details and exposes row actions", () => {
    const html = renderCards();
    expect(html).toContain('class="data-cards"');
    expect(html).toContain('data-display-mode="compact"');
    expect(html).toContain("Spaceship 主账号");
    expect(html).toContain("acc-1");
    expect(html).toContain("账号：");
    expect(html).toContain("data-card-expand");
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("data-card-details");
    expect(fieldLabels(html)).toEqual(["注册商", "域名数", "最后同步"]);
    expect(html).toContain("provider-spaceship");
    expect(html).toContain("Spaceship");
    expect(html).toContain("测试连接");
    expect(html).toContain("跳过全量");
    expect(html).toContain("编辑 Spaceship 主账号");
    expect(html).toContain("移除 Spaceship 主账号");
    expect(html).not.toContain("卡片显示模式");
    expect(html).not.toContain('aria-label="排序"');
    expect(html).not.toContain("选择本页全部账号");
  });

  it("shows every business field in detailed mode even when display columns are hidden", () => {
    const html = renderCards(
      makePrefs(["loginName", "email", "name", "externalId", "skipSync"]),
      "detailed",
    );
    expect(html).toContain('data-display-mode="detailed"');
    expect(html).toContain("data-card-details");
    expect(html).not.toContain("data-card-expand");
    expect(fieldLabels(html)).toEqual([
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
    expect(html).toContain("owner@example.com");
    expect(html).toContain("connected");
    expect(html).toContain("编辑账号配置");
    expect(html).toContain("复制账号 ID");
  });

  it("omits hidden optional summary fields in compact mode", () => {
    const html = renderCards(makePrefs(["domainCount", "lastSync"]));
    expect(fieldLabels(html)).toEqual(["注册商"]);
  });

  it("renders multiple cards in one grid and keeps Mock accounts without sync action", () => {
    const html = renderCards(makePrefs(), "compact", [
      account(),
      account({ id: "acc-2", kind: "mock", label: "Mock 账号", provider: "hostinger" }),
    ]);
    expect(html.match(/class="data-card"/g)).toHaveLength(2);
    expect(html).toContain("Mock 账号");
    expect(html).toContain("Mock");
    expect(html.match(/>同步</g)).toHaveLength(1);
  });
});
