import { describe, expect, it } from "vitest";
import {
  ACCOUNT_PASTE_DEFAULT_GRID_ROWS,
  ACCOUNT_PASTE_DISPLAY_ORDER,
  ACCOUNT_PASTE_FIELD_HELP,
  ACCOUNT_PASTE_FIELD_LABELS,
  ACCOUNT_PASTE_TEMPLATE_COLUMNS,
  accountPasteFieldFromHeader,
  accountPasteFieldHeader,
  accountPasteVisibleFields,
  applyPastedGridText,
  buildPastedAccountTable,
  createEmptyPasteGridRows,
  normalizePasteGridRows,
  pasteTableRowCount,
} from "../src/lib/account-paste.js";

type Field = (typeof ACCOUNT_PASTE_TEMPLATE_COLUMNS)[number];

function fieldIndex(field: Field): number {
  return ACCOUNT_PASTE_TEMPLATE_COLUMNS.indexOf(field);
}

describe("account paste grid helpers", () => {
  it("creates default empty standard-field rows and normalizes row widths", () => {
    const rows = createEmptyPasteGridRows();
    expect(rows).toHaveLength(ACCOUNT_PASTE_DEFAULT_GRID_ROWS);
    for (const row of rows) {
      expect(row).toEqual(ACCOUNT_PASTE_TEMPLATE_COLUMNS.map(() => ""));
    }
    expect(rows[0]).not.toBe(rows[1]);
    expect(createEmptyPasteGridRows(0)).toHaveLength(1);
    expect(normalizePasteGridRows([["a"], ["x", "y"]])).toEqual([
      ["a", "", "", "", "", "", "", "", "", ""],
      ["x", "y", "", "", "", "", "", "", "", ""],
    ]);
    expect(
      pasteTableRowCount([
        ["", " "],
        ["", "alice"],
        ["", ""],
      ]),
    ).toBe(1);
  });

  it("maps field names and common aliases to standard columns", () => {
    expect(accountPasteFieldFromHeader("provider")).toBe("provider");
    expect(accountPasteFieldFromHeader(" registrar ")).toBe("provider");
    expect(accountPasteFieldFromHeader("注册商")).toBe("provider");
    expect(accountPasteFieldFromHeader("account")).toBe("account");
    expect(accountPasteFieldFromHeader("apiKey")).toBe("api_key");
    expect(accountPasteFieldFromHeader("API key")).toBe("api_key");
    expect(accountPasteFieldFromHeader("api-key")).toBe("api_key");
    expect(accountPasteFieldFromHeader("accountId")).toBe("account_id");
    expect(accountPasteFieldFromHeader("apiSecret")).toBe("api_secret");
    expect(accountPasteFieldFromHeader("unknown")).toBeNull();
    expect(accountPasteFieldFromHeader("")).toBeNull();
  });
});

describe("applyPastedGridText", () => {
  it("pastes a single column without header at the selected cell and extends rows", () => {
    const base = createEmptyPasteGridRows(2);
    const result = applyPastedGridText({
      rows: base,
      selection: { row: 1, col: fieldIndex("account") },
      text: "alice\nbob\ncarol",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.headerMapped).toBe(false);
    expect(result.rows).toHaveLength(4);
    expect(result.rows[0]?.[fieldIndex("account")]).toBe("");
    expect(result.rows[1]?.[fieldIndex("account")]).toBe("alice");
    expect(result.rows[2]?.[fieldIndex("account")]).toBe("bob");
    expect(result.rows[3]?.[fieldIndex("account")]).toBe("carol");
    expect(result.rows[1]?.[fieldIndex("provider")]).toBe("");
    expect(result.notice).toContain("已粘贴 3 行 × 1 列");
    expect(result.range).toEqual({ minRow: 1, maxRow: 3, minCol: 1, maxCol: 1 });
  });

  it("keeps commas inside single-column values instead of splitting CSV", () => {
    const headerResult = applyPastedGridText({
      rows: createEmptyPasteGridRows(2),
      selection: { row: 0, col: fieldIndex("domains") },
      text: "domains\na.com,b.com\nc.com",
    });
    expect(headerResult.ok).toBe(true);
    if (!headerResult.ok) return;
    expect(headerResult.headerMapped).toBe(true);
    expect(headerResult.rows[0]?.[fieldIndex("domains")]).toBe("a.com,b.com");
    expect(headerResult.rows[1]?.[fieldIndex("domains")]).toBe("c.com");

    const plainResult = applyPastedGridText({
      rows: createEmptyPasteGridRows(2),
      selection: { row: 0, col: fieldIndex("domains") },
      text: "a.com,b.com",
    });
    expect(plainResult.ok).toBe(true);
    if (!plainResult.ok) return;
    expect(plainResult.rows[0]?.[fieldIndex("domains")]).toBe("a.com,b.com");
    expect(plainResult.notice).toContain("1 行 × 1 列");
  });

  it("maps a single-column header alias to its standard column regardless of selection", () => {
    const base = createEmptyPasteGridRows(4);
    base[1] = ["", "", "", "keep-password", "", "", "", "", "", ""];
    const result = applyPastedGridText({
      rows: base,
      selection: { row: 1, col: fieldIndex("password") },
      text: "account\nalice\nbob",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.headerMapped).toBe(true);
    expect(result.rows[1]?.[fieldIndex("account")]).toBe("alice");
    expect(result.rows[2]?.[fieldIndex("account")]).toBe("bob");
    expect(result.rows[1]?.[fieldIndex("password")]).toBe("keep-password");
    expect(result.rows[0]?.[fieldIndex("account")]).toBe("");
    expect(result.notice).toContain("account");
    expect(result.range.minCol).toBe(fieldIndex("account"));
    expect(result.range.maxCol).toBe(fieldIndex("account"));

    const alias = applyPastedGridText({
      rows: createEmptyPasteGridRows(1),
      selection: null,
      text: "apiKey\nkey-1\nkey-2",
    });
    expect(alias.ok).toBe(true);
    if (!alias.ok) return;
    expect(alias.rows[0]?.[fieldIndex("api_key")]).toBe("key-1");
    expect(alias.rows[1]?.[fieldIndex("api_key")]).toBe("key-2");
  });

  it("pastes a multi-column TSV block without header at the selected cell", () => {
    const base = createEmptyPasteGridRows(2);
    const result = applyPastedGridText({
      rows: base,
      selection: { row: 1, col: fieldIndex("provider") },
      text: "spaceship\talice\tAlice\nnamesilo\tbob\tBob",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.headerMapped).toBe(false);
    expect(result.rows).toHaveLength(3);
    expect(result.rows[1]?.slice(0, 3)).toEqual(["spaceship", "alice", "Alice"]);
    expect(result.rows[2]?.slice(0, 3)).toEqual(["namesilo", "bob", "Bob"]);
    expect(result.notice).toContain("已粘贴 2 行 × 3 列");
  });

  it("maps multi-column TSV headers with aliases, BOM, CRLF, quoted newline and blank row", () => {
    const base = createEmptyPasteGridRows(5);
    base[1] = ["", "old-account", "", "", "", "", "", "", "", ""];
    const text =
      "\uFEFFregistrar\taccount\tlabel\tapiKey\r\n" +
      'spaceship\talice\t"Alice\nSmith"\tkey-a\r\n' +
      "\r\n" +
      "namesilo\tbob\tBob\tkey-b\r\n";
    const result = applyPastedGridText({
      rows: base,
      selection: { row: 0, col: fieldIndex("password") },
      text,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.headerMapped).toBe(true);
    expect(result.rows[0]?.[fieldIndex("provider")]).toBe("spaceship");
    expect(result.rows[0]?.[fieldIndex("account")]).toBe("alice");
    expect(result.rows[0]?.[fieldIndex("label")]).toBe("Alice\nSmith");
    expect(result.rows[0]?.[fieldIndex("api_key")]).toBe("key-a");
    expect(result.rows[1]?.[fieldIndex("account")]).toBe("");
    expect(result.rows[2]?.[fieldIndex("provider")]).toBe("namesilo");
    expect(result.rows[2]?.[fieldIndex("account")]).toBe("bob");
    expect(result.rows[2]?.[fieldIndex("label")]).toBe("Bob");
    expect(result.rows[2]?.[fieldIndex("api_key")]).toBe("key-b");
    expect(result.notice).toContain("写入 3 行");
  });

  it("maps CSV with quoted commas and escaped quotes when the first row is a known header", () => {
    const result = applyPastedGridText({
      rows: createEmptyPasteGridRows(1),
      selection: null,
      text: 'provider,account,label,password,api_key\r\nnamesilo,"alice,one","Say ""Hi""",pass,key\r\n',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows[0]?.[fieldIndex("provider")]).toBe("namesilo");
    expect(result.rows[0]?.[fieldIndex("account")]).toBe("alice,one");
    expect(result.rows[0]?.[fieldIndex("label")]).toBe('Say "Hi"');
    expect(result.rows[0]?.[fieldIndex("password")]).toBe("pass");
    expect(result.rows[0]?.[fieldIndex("api_key")]).toBe("key");

    const plain = applyPastedGridText({
      rows: createEmptyPasteGridRows(1),
      selection: { row: 0, col: fieldIndex("provider") },
      text: "alice,pass",
    });
    expect(plain.ok).toBe(true);
    if (!plain.ok) return;
    expect(plain.headerMapped).toBe(false);
    expect(plain.rows[0]?.[fieldIndex("provider")]).toBe("alice,pass");
  });

  it("reports readable errors for invalid headers, quotes and out-of-bounds paste", () => {
    const base = createEmptyPasteGridRows(2);
    const unknown = applyPastedGridText({
      rows: base,
      selection: null,
      text: "account\tbogus\nalice\tx",
    });
    expect(unknown).toEqual({
      ok: false,
      error:
        "无法识别表头列：bogus。可用字段：provider、account、label、password、api_key、api_secret、api_token、account_id、endpoint、domains（也支持常见别名）。",
    });

    const duplicate = applyPastedGridText({
      rows: base,
      selection: null,
      text: "provider\tregistrar\nspaceship\tnamesilo",
    });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.error).toContain("重复映射到 provider");

    const headerOnly = applyPastedGridText({
      rows: base,
      selection: null,
      text: "provider\taccount",
    });
    expect(headerOnly).toEqual({ ok: false, error: "粘贴内容只有表头，没有数据行。" });

    const emptyHeaderColumn = applyPastedGridText({
      rows: base,
      selection: null,
      text: "provider\t\taccount\nspaceship\tx\talice",
    });
    expect(emptyHeaderColumn.ok).toBe(false);
    if (!emptyHeaderColumn.ok) expect(emptyHeaderColumn.error).toContain("表头第 2 列为空");

    const ignoredEmptyHeaderColumn = applyPastedGridText({
      rows: base,
      selection: null,
      text: "provider\t\taccount\nspaceship\t\talice",
    });
    expect(ignoredEmptyHeaderColumn.ok).toBe(true);
    if (ignoredEmptyHeaderColumn.ok) {
      expect(ignoredEmptyHeaderColumn.rows[0]?.[fieldIndex("provider")]).toBe("spaceship");
      expect(ignoredEmptyHeaderColumn.rows[0]?.[fieldIndex("account")]).toBe("alice");
    }

    const raggedLong = applyPastedGridText({
      rows: base,
      selection: null,
      text: "provider\taccount\nspaceship\talice\textra",
    });
    expect(raggedLong.ok).toBe(false);
    if (!raggedLong.ok) expect(raggedLong.error).toContain("列数与表头不一致");

    const raggedShort = applyPastedGridText({
      rows: base,
      selection: null,
      text: "provider\taccount\tlabel\nspaceship\talice",
    });
    expect(raggedShort.ok).toBe(true);
    if (raggedShort.ok) {
      expect(raggedShort.rows[0]?.[fieldIndex("provider")]).toBe("spaceship");
      expect(raggedShort.rows[0]?.[fieldIndex("account")]).toBe("alice");
      expect(raggedShort.rows[0]?.[fieldIndex("label")]).toBe("");
    }

    const noValues = applyPastedGridText({
      rows: base,
      selection: null,
      text: "provider\taccount\n\t",
    });
    expect(noValues).toEqual({ ok: false, error: "粘贴内容没有可写入的数据。" });

    const tooWide = applyPastedGridText({
      rows: base,
      selection: { row: 0, col: 0 },
      text: Array.from({ length: 11 }, () => "x").join("\t"),
    });
    expect(tooWide.ok).toBe(false);
    if (!tooWide.ok) expect(tooWide.error).toContain("超过 10 个标准字段列");

    const overflowStart = applyPastedGridText({
      rows: base,
      selection: { row: 0, col: fieldIndex("endpoint") },
      text: "a\tb\tc",
    });
    expect(overflowStart.ok).toBe(false);
    if (!overflowStart.ok) expect(overflowStart.error).toContain("会超出 10 个标准字段列");

    const unclosed = applyPastedGridText({
      rows: base,
      selection: null,
      text: '"alice',
    });
    expect(unclosed).toEqual({ ok: false, error: "粘贴内容引号未闭合，请检查后重试。" });

    const empty = applyPastedGridText({ rows: base, selection: null, text: "   " });
    expect(empty).toEqual({ ok: false, error: "剪贴板内容为空，请先复制要粘贴的单元格。" });

    const tooLong = applyPastedGridText({
      rows: base,
      selection: { row: 0, col: fieldIndex("account") },
      text: "a".repeat(65_536),
    });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error).toContain("超过 65,535 字符");
  });
});

describe("accountPasteFieldHeader", () => {
  it("builds Chinese-primary headers with standard field keys and documents every field", () => {
    for (const field of ACCOUNT_PASTE_TEMPLATE_COLUMNS) {
      expect(accountPasteFieldHeader(field)).toBe(
        `${ACCOUNT_PASTE_FIELD_LABELS[field]}（${field}）`,
      );
      expect(ACCOUNT_PASTE_FIELD_HELP[field].trim().length).toBeGreaterThan(0);
    }
    expect(accountPasteFieldHeader("label")).toBe("显示名（label）");
    expect(accountPasteFieldHeader("api_key")).toBe("API Key（api_key）");
    expect(ACCOUNT_PASTE_FIELD_HELP.label).toContain("不参与账号身份匹配");
    expect(ACCOUNT_PASTE_FIELD_HELP.password).toContain("OpenProvider");
    expect(ACCOUNT_PASTE_FIELD_HELP.password).toContain("不会阻止应用");
    expect(ACCOUNT_PASTE_DISPLAY_ORDER[0]).toBe("account");
    expect(ACCOUNT_PASTE_DISPLAY_ORDER.slice(-2)).toEqual(["label", "provider"]);
  });
});

describe("accountPasteVisibleFields", () => {
  it("shows provider-specific fields, auto-adds fields with data and supports showing all fields", () => {
    const emptyRows = createEmptyPasteGridRows(1);
    expect(
      accountPasteVisibleFields({
        providerDefault: "hostinger",
        rows: emptyRows,
        showAllFields: false,
      }),
    ).toEqual(["account", "api_token", "password", "label", "provider"]);
    expect(
      accountPasteVisibleFields({
        providerDefault: "namesilo",
        rows: emptyRows,
        showAllFields: false,
      }),
    ).toEqual(["account", "api_key", "password", "label", "provider"]);
    expect(
      accountPasteVisibleFields({
        providerDefault: "spaceship",
        rows: emptyRows,
        showAllFields: false,
      }),
    ).toEqual(["account", "api_key", "api_secret", "password", "label", "provider"]);
    expect(
      accountPasteVisibleFields({
        providerDefault: "wix",
        rows: emptyRows,
        showAllFields: false,
      }),
    ).toEqual(["account", "api_key", "password", "account_id", "domains", "label", "provider"]);
    expect(
      accountPasteVisibleFields({
        providerDefault: "openprovider",
        rows: emptyRows,
        showAllFields: false,
      }),
    ).toEqual(["account", "api_token", "password", "endpoint", "label", "provider"]);
    expect(
      accountPasteVisibleFields({
        providerDefault: "",
        rows: emptyRows,
        showAllFields: false,
      }),
    ).toEqual(["account", "password", "label", "provider"]);

    const withData = [["", "alice", "", "", "key-1", "", "", "", "", ""]];
    expect(
      accountPasteVisibleFields({
        providerDefault: "hostinger",
        rows: withData,
        showAllFields: false,
      }),
    ).toEqual(["account", "api_key", "api_token", "password", "label", "provider"]);
    expect(
      accountPasteVisibleFields({
        providerDefault: "hostinger",
        rows: withData,
        showAllFields: true,
      }),
    ).toEqual([...ACCOUNT_PASTE_DISPLAY_ORDER]);
  });
});

describe("buildPastedAccountTable", () => {
  it("ignores empty rows and columns, applies default provider and per-row overrides", () => {
    const rows = createEmptyPasteGridRows(5);
    rows[0] = ["", "alice", "", "", "key-a", "", "", "", "", "a.com,b.com"];
    rows[1] = ["namesilo", "bob", "Bob", "pw", "", "", "", "", "", ""];
    rows[3] = ["", "", "orphan", "", "", "", "", "", "", ""];
    const result = buildPastedAccountTable({ providerDefault: "spaceship", rows });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rowCount).toBe(3);
    expect(result.table.columns).toEqual([
      "provider",
      "account",
      "label",
      "password",
      "api_key",
      "domains",
    ]);
    expect(result.table.rows).toEqual([
      ["spaceship", "alice", "", "", "key-a", "a.com,b.com"],
      ["namesilo", "bob", "Bob", "pw", "", ""],
      ["spaceship", "", "orphan", "", "", ""],
    ]);
  });

  it("keeps incomplete rows for server-side skipping and always emits provider/account columns", () => {
    const empty = buildPastedAccountTable({
      providerDefault: "",
      rows: createEmptyPasteGridRows(2),
    });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain("至少一行账号数据");

    const missingAccount = buildPastedAccountTable({
      providerDefault: "spaceship",
      rows: [["spaceship", "", "only-label", "", "", "", "", "", "", ""]],
    });
    expect(missingAccount.ok).toBe(true);
    if (missingAccount.ok) {
      expect(missingAccount.table.columns).toEqual(["provider", "account", "label"]);
      expect(missingAccount.table.rows).toEqual([["spaceship", "", "only-label"]]);
    }

    const missingProvider = buildPastedAccountTable({
      providerDefault: "",
      rows: [
        ["", "alice", "", "", "", "", "", "", "", ""],
        ["namesilo", "bob", "", "", "", "", "", "", "", ""],
        ["", "carol", "", "", "", "", "", "", "", ""],
      ],
    });
    expect(missingProvider.ok).toBe(true);
    if (missingProvider.ok) {
      expect(missingProvider.table.columns).toEqual(["provider", "account"]);
      expect(missingProvider.table.rows).toEqual([
        ["", "alice"],
        ["namesilo", "bob"],
        ["", "carol"],
      ]);
    }

    const filledDefault = buildPastedAccountTable({
      providerDefault: "hostinger",
      rows: [
        ["", "alice", "", "", "", "", "", "", "", ""],
        ["namesilo", "bob", "", "", "", "", "", "", "", ""],
      ],
    });
    expect(filledDefault.ok).toBe(true);
    if (filledDefault.ok) {
      expect(filledDefault.table.rows).toEqual([
        ["hostinger", "alice"],
        ["namesilo", "bob"],
      ]);
    }
  });

  it("emits only non-empty columns besides provider and validates cell length", () => {
    const minimal = buildPastedAccountTable({
      providerDefault: "spaceship",
      rows: [["", "alice", "", "", "", "", "", "", "", ""]],
    });
    expect(minimal.ok).toBe(true);
    if (minimal.ok) {
      expect(minimal.table.columns).toEqual(["provider", "account"]);
      expect(minimal.table.rows).toEqual([["spaceship", "alice"]]);
    }

    const tooLong = buildPastedAccountTable({
      providerDefault: "spaceship",
      rows: [["", "alice", "", "", "a".repeat(65_536), "", "", "", "", ""]],
    });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error).toContain("超过 65,535 字符");
  });
});
