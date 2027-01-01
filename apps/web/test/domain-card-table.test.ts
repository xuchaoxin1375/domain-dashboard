import type { DomainListItem } from "@domain-dashboard/shared";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DomainTable } from "../src/components/DomainTable.js";
import type { RowContextMenuEntry } from "../src/components/table/RowContextMenu.js";
import type { CardDisplayMode } from "../src/lib/card-display-mode.js";
import {
  type ColumnKey,
  type OptionalColumnKey,
  TABLE_COLUMNS,
  type TablePrefsController,
} from "../src/lib/table-prefs.js";

vi.mock("../src/components/StatusHelpButton.js", () => ({
  StatusHelpButton: () => null,
}));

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

function makePrefs(
  visible: Partial<Record<OptionalColumnKey, boolean>> = {},
): TablePrefsController {
  const columns: Record<OptionalColumnKey, boolean> = {
    account: false,
    nameservers: false,
    autoRenew: false,
    locked: false,
    privacy: false,
    lastSync: false,
    ...visible,
  };
  return {
    prefs: {
      columns,
      columnOrder: TABLE_COLUMNS.map((column) => column.key),
      widths: Object.fromEntries(
        TABLE_COLUMNS.map((column) => [column.key, column.width]),
      ) as Record<ColumnKey, number>,
    },
    defaults: {
      columns: {
        account: false,
        nameservers: false,
        autoRenew: false,
        locked: false,
        privacy: false,
        lastSync: false,
      },
      columnOrder: TABLE_COLUMNS.map((column) => column.key),
      widths: Object.fromEntries(
        TABLE_COLUMNS.map((column) => [column.key, column.width]),
      ) as Record<ColumnKey, number>,
    },
    visibleColumns: TABLE_COLUMNS.filter(
      (column) => column.required || columns[column.key as OptionalColumnKey],
    ),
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

function renderCardTable(
  prefs = makePrefs(),
  cardDisplayMode: CardDisplayMode = "compact",
  item: DomainListItem = domain(),
): string {
  return renderToStaticMarkup(
    createElement(DomainTable, {
      items: [item],
      selected: new Set<string>(),
      prefs,
      sort: "name",
      order: "asc",
      onSort: () => undefined,
      onOpen: () => undefined,
      onToggleSelect: () => undefined,
      onTogglePage: () => undefined,
      onCopy: () => undefined,
      viewMode: "card",
      cardDisplayMode,
      rowActions: domainActions(),
    }),
  );
}

function domainActions(): (domain: DomainListItem) => RowContextMenuEntry[] {
  return (domain) => [
    {
      kind: "item",
      id: "copy",
      label: "复制域名",
      icon: "copy",
      onSelect: () => undefined,
    },
    {
      kind: "item",
      id: "website",
      label: "打开网站",
      icon: "externalLink",
      href: `https://${domain.name}/`,
      external: true,
    },
    {
      kind: "item",
      id: "edit",
      label: "编辑名称服务器",
      icon: "pencil",
      onSelect: () => undefined,
    },
    {
      kind: "item",
      id: "registry",
      label: "注册局查询",
      icon: "search",
      onSelect: () => undefined,
    },
    {
      kind: "item",
      id: "select",
      label: "勾选此域名",
      icon: "square",
      onSelect: () => undefined,
    },
  ];
}

function renderTableView(prefs = makePrefs(), item: DomainListItem = domain()): string {
  return renderToStaticMarkup(
    createElement(DomainTable, {
      items: [item],
      selected: new Set<string>(),
      prefs,
      sort: "name",
      order: "asc",
      onSort: () => undefined,
      onOpen: () => undefined,
      onToggleSelect: () => undefined,
      onTogglePage: () => undefined,
      onCopy: () => undefined,
      viewMode: "table",
      cardDisplayMode: "compact",
      rowActions: domainActions(),
    }),
  );
}

function fieldLabels(html: string): string[] {
  return [...html.matchAll(/<dt>([^<]+)<\/dt>/g)].map((match) => match[1] ?? "");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DomainTable card display mode", () => {
  it("renders compact summary cards without the former top controls and opens more fields from a dialog trigger", () => {
    const html = renderCardTable();
    expect(html).toContain('data-display-mode="compact"');
    expect(html).toContain("data-card-expand");
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("domain-cards-toolbar");
    expect(html).not.toContain("domain-cards-controls");
    expect(html).not.toContain('aria-label="卡片显示模式"');
    expect(html).not.toContain('aria-label="排序"');
    expect(html).not.toContain("选择本页全部域名");
    expect(html).not.toContain("查看判断标准");
    expect(html).not.toContain("data-card-details");
    expect(fieldLabels(html)).toEqual(["到期", "注册商"]);
    expect(html).not.toContain("ns1.api.example");
    expect(html).not.toContain("Spaceship Demo");
  });

  it("renders every business field in detailed mode even when display columns are hidden", () => {
    const html = renderCardTable(makePrefs(), "detailed");
    expect(html).toContain('data-display-mode="detailed"');
    expect(html).toContain("data-card-details");
    expect(html).not.toContain("data-card-expand");
    expect(fieldLabels(html)).toEqual([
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
    expect(html).toContain("Spaceship Demo");
    expect(html).toContain("ns1.api.example, ns2.api.example");
    expect(html).toContain("ACTIVE");
    expect(html).toContain("查看详情");
    expect(html).toContain("复制域名");
    expect(html).toContain('aria-label="打开网站 example.com"');
    const detailActions = html.match(/<div class="data-card-detail-actions">.*?<\/div>/s)?.[0];
    expect(detailActions).toContain("查看详情");
    expect(detailActions).toContain("复制域名");
    expect(detailActions).toContain("打开网站");
    expect(detailActions).toContain('href="https://example.com/"');
    expect(detailActions).toContain('target="_blank"');
    expect(detailActions).toContain('rel="noopener noreferrer"');
  });

  it("renders a single row action menu trigger in the compact actions column", () => {
    const html = renderTableView();
    expect(html).toContain('class="col-actions" style="width:76px"');
    expect(html).toContain(">操作</th>");
    expect(html).toContain('aria-label="操作 example.com"');
    expect(html).toContain('title="操作"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('aria-label="复制域名 example.com"');
    expect(html).not.toContain('aria-label="打开网站 example.com"');
    expect(html).not.toContain('aria-label="编辑 example.com"');
    expect(html).not.toContain('href="https://example.com/"');
    expect(html).toContain("min-width:");
    expect(html).not.toContain('role="tooltip"');
  });

  it("renders the same three head actions on compact cards and disables invalid website hosts", () => {
    const compact = renderCardTable();
    expect(compact).toContain('aria-label="复制域名 example.com"');
    expect(compact).toContain('aria-label="打开网站 example.com"');
    expect(compact).toContain('aria-label="编辑 example.com"');
    expect(compact).toContain('href="https://example.com/"');
    expect(compact).toContain('class="domain-open"');

    const invalid = renderCardTable(makePrefs(), "compact", domain({ name: "localhost" }));
    expect(invalid).toContain('aria-label="打开网站 localhost"');
    expect(invalid).toContain('disabled=""');
    expect(invalid).toContain('title="域名格式无效，无法打开网站"');
    expect(invalid).not.toContain('href="https://localhost/"');
  });
});
