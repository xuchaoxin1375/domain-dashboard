import {
  ACCOUNT_PASTE_LIMITS,
  type AccountPasteRowResult,
  type AccountPasteTable,
} from "@domain-dashboard/shared";

export const ACCOUNT_PASTE_TEMPLATE_COLUMNS = [
  "provider",
  "account",
  "label",
  "password",
  "api_key",
  "api_secret",
  "api_token",
  "account_id",
  "endpoint",
  "domains",
] as const;

export type AccountPasteField = (typeof ACCOUNT_PASTE_TEMPLATE_COLUMNS)[number];

export const ACCOUNT_PASTE_DEFAULT_GRID_ROWS = 5;

export const ACCOUNT_PASTE_BASE_FIELDS: readonly AccountPasteField[] = [
  "account",
  "password",
  "label",
  "provider",
];

export const ACCOUNT_PASTE_PROVIDER_FIELDS: Record<string, readonly AccountPasteField[]> = {
  spaceship: ["account", "label", "api_key", "api_secret"],
  hostinger: ["account", "label", "api_token"],
  openprovider: ["account", "label", "password", "api_token", "endpoint"],
  namesilo: ["account", "label", "api_key"],
  wix: ["account", "label", "api_key", "account_id", "domains"],
  ultahost: ["account", "label", "api_key"],
  dynadot: ["account", "label", "api_key", "api_secret"],
};

/** “显示全部字段”和补充数据列时的展示优先级：账号 → 凭据 → 可选字段 → 显示名 → 注册商。 */
export const ACCOUNT_PASTE_DISPLAY_ORDER: readonly AccountPasteField[] = [
  "account",
  "api_key",
  "api_secret",
  "api_token",
  "password",
  "account_id",
  "endpoint",
  "domains",
  "label",
  "provider",
];

/**
 * 批量网格可见列按用户关心优先级展示：账号 → 注册商凭据 → 显示名 → 注册商；
 * password 始终作为可填列显示（即使当前注册商不需要，也不隐藏、不阻止录入）；
 * 数据中已出现非空值的字段自动补充；“显示全部字段”返回全部 10 列（按展示优先级）。
 */
export function accountPasteVisibleFields(options: {
  providerDefault: string;
  rows: readonly (readonly string[])[];
  showAllFields: boolean;
}): AccountPasteField[] {
  if (options.showAllFields) return [...ACCOUNT_PASTE_DISPLAY_ORDER];
  const visible = new Set<AccountPasteField>(ACCOUNT_PASTE_BASE_FIELDS);
  const providerFields =
    ACCOUNT_PASTE_PROVIDER_FIELDS[options.providerDefault.trim().toLowerCase()];
  if (providerFields) {
    for (const field of providerFields) visible.add(field);
  }
  options.rows.forEach((row) => {
    ACCOUNT_PASTE_TEMPLATE_COLUMNS.forEach((field, index) => {
      if ((row[index] ?? "").trim() !== "") visible.add(field);
    });
  });

  return ACCOUNT_PASTE_DISPLAY_ORDER.filter((field) => visible.has(field));
}

export const ACCOUNT_PASTE_FIELD_LABELS: Record<AccountPasteField, string> = {
  provider: "注册商",
  account: "账号",
  label: "显示名",
  password: "密码",
  api_key: "API Key",
  api_secret: "API Secret",
  api_token: "API Token",
  account_id: "Account ID",
  endpoint: "Endpoint",
  domains: "Domains",
};

/** 表头中文为主、括号内保留标准字段名，便于同时理解含义和对应 CSV 列名。 */
export function accountPasteFieldHeader(field: AccountPasteField): string {
  return `${ACCOUNT_PASTE_FIELD_LABELS[field]}（${field}）`;
}

/** “字段说明”面板的逐字段含义、必填规则与适用注册商。 */
export const ACCOUNT_PASTE_FIELD_HELP: Record<AccountPasteField, string> = {
  provider: "默认取顶部默认注册商；此列非空时逐行覆盖默认值，留空回退默认值。",
  account: "必填。登录名或账号标识；与注册商共同确定账号身份（忽略首尾空白与大小写）。",
  label:
    "可选。仅作列表显示名，不参与账号身份匹配；省略时已有账号保留原显示名，新账号默认等于账号。",
  password:
    "始终可填写，不会阻止应用。OpenProvider 密码登录方式与 API Token 二选一；其他注册商不要求该字段，留空即可。更新已有账号时，留空会保留本地密码。",
  api_key: "凭据。Spaceship、Dynadot、NameSilo、Ultahost、Wix 使用；Wix 还需填写 Account ID。",
  api_secret: "凭据。Spaceship、Dynadot 与 API Key 配对使用。",
  api_token:
    "凭据。Hostinger 使用；OpenProvider 可与密码二选一；NameSilo 与 Ultahost 也兼容该列名。",
  account_id:
    "Wix 必填的 Account ID；OpenProvider 非空时作为客户 ID 资料。更新已有账号时，留空保留本地值，不会清空。",
  endpoint:
    "仅 OpenProvider 使用；可选 API 地址，只支持官方生产或沙箱主机。更新已有账号时，留空保留本地地址。",
  domains: "仅 Wix 使用；可选域名清单，多个域名用英文逗号分隔。更新时留空保留本地域名清单。",
};

const ACCOUNT_PASTE_COLUMN_HEADER_ALIASES: Record<AccountPasteField, readonly string[]> = {
  provider: ["provider", "registrar", "注册商"],
  account: ["account", "账号"],
  label: ["label", "显示名", "标签"],
  password: ["password", "密码"],
  api_key: ["api_key", "apiKey", "api key", "api-key"],
  api_secret: ["api_secret", "apiSecret", "api secret", "api-secret"],
  api_token: ["api_token", "apiToken", "api token", "api-token"],
  account_id: ["account_id", "accountId", "account id", "account-id"],
  endpoint: ["endpoint", "地址"],
  domains: ["domains", "domain", "域名"],
};

function normalizeHeaderKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** 将粘贴首行的字段名/别名映射到标准字段；无法识别时返回 null。 */
export function accountPasteFieldFromHeader(value: string): AccountPasteField | null {
  const raw = value.trim().toLowerCase();
  if (raw === "") return null;
  const compact = normalizeHeaderKey(raw);
  for (const field of ACCOUNT_PASTE_TEMPLATE_COLUMNS) {
    const matched = ACCOUNT_PASTE_COLUMN_HEADER_ALIASES[field].some((alias) => {
      const aliasRaw = alias.trim().toLowerCase();
      if (raw === aliasRaw) return true;
      const aliasCompact = normalizeHeaderKey(aliasRaw);
      return compact !== "" && compact === aliasCompact;
    });
    if (matched) return field;
  }
  return null;
}

export function createEmptyPasteGridRow(): string[] {
  return ACCOUNT_PASTE_TEMPLATE_COLUMNS.map(() => "");
}

export function createEmptyPasteGridRows(rowCount = ACCOUNT_PASTE_DEFAULT_GRID_ROWS): string[][] {
  const safeCount = Math.max(1, rowCount);
  return Array.from({ length: safeCount }, () => createEmptyPasteGridRow());
}

export function normalizePasteGridRows(
  rows: readonly (readonly string[])[],
  columnCount = ACCOUNT_PASTE_TEMPLATE_COLUMNS.length,
): string[][] {
  return rows.map((row) => Array.from({ length: columnCount }, (_, index) => row[index] ?? ""));
}

export function pasteTableRowCount(rows: readonly (readonly string[])[]): number {
  return rows.filter((row) => row.some((cell) => cell.trim() !== "")).length;
}

type ParsedClipboardRecords = { ok: true; records: string[][] } | { ok: false; error: string };

function containsUnquotedTab(text: string): boolean {
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (!quoted && char === "\t") return true;
  }
  return false;
}

function parseClipboardRecords(text: string, delimiter: "\t" | "," | null): ParsedClipboardRecords {
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let atCellStart = true;

  const finishCell = () => {
    row.push(field);
    field = "";
    atCellStart = true;
  };
  const finishRow = () => {
    finishCell();
    records.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && atCellStart) {
      quoted = true;
      atCellStart = false;
      continue;
    }
    if (delimiter !== null && char === delimiter) {
      finishCell();
      continue;
    }
    if (char === "\n") {
      finishRow();
      continue;
    }
    field += char;
    atCellStart = false;
  }
  if (quoted) {
    return { ok: false, error: "粘贴内容引号未闭合，请检查后重试。" };
  }
  finishRow();
  return { ok: true, records };
}

function detectClipboardDelimiter(text: string): "\t" | "," | null {
  if (containsUnquotedTab(text)) return "\t";
  const newlineIndex = text.indexOf("\n");
  const firstLine = newlineIndex >= 0 ? text.slice(0, newlineIndex) : text;
  if (!firstLine.includes(",")) return null;
  const parsed = parseClipboardRecords(firstLine, ",");
  if (!parsed.ok) return null;
  const cells = (parsed.records[0] ?? []).map((cell) => cell.trim());
  const nonEmpty = cells.filter((cell) => cell !== "");
  if (nonEmpty.length < 2) return null;
  return nonEmpty.every((cell) => accountPasteFieldFromHeader(cell) !== null) ? "," : null;
}

type HeaderInspection =
  | { kind: "none" }
  | { kind: "error"; error: string }
  | { kind: "mapped"; fields: (AccountPasteField | null)[] };

function inspectHeaderCells(cells: readonly string[]): HeaderInspection {
  const trimmed = cells.map((cell) => cell.trim());
  const nonEmpty = trimmed.filter((cell) => cell !== "");
  if (nonEmpty.length === 0) return { kind: "none" };
  const mapped: (AccountPasteField | null)[] = [];
  const unknown: string[] = [];
  const seen = new Map<AccountPasteField, number>();
  let recognized = 0;
  for (let index = 0; index < trimmed.length; index += 1) {
    const cell = trimmed[index] ?? "";
    if (cell === "") {
      mapped.push(null);
      continue;
    }
    const field = accountPasteFieldFromHeader(cell);
    if (!field) {
      unknown.push(cell);
      mapped.push(null);
      continue;
    }
    recognized += 1;
    const firstIndex = seen.get(field);
    if (firstIndex !== undefined) {
      return {
        kind: "error",
        error: `表头第 ${index + 1} 列“${cell}”与第 ${firstIndex + 1} 列重复映射到 ${field}。`,
      };
    }
    seen.set(field, index);
    mapped.push(field);
  }
  if (recognized === 0) return { kind: "none" };
  if (unknown.length > 0) {
    return {
      kind: "error",
      error: `无法识别表头列：${unknown.join("、")}。可用字段：${ACCOUNT_PASTE_TEMPLATE_COLUMNS.join("、")}（也支持常见别名）。`,
    };
  }
  return { kind: "mapped", fields: mapped };
}

export interface PasteGridCell {
  row: number;
  col: number;
}

export interface PasteGridRange {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

export interface AccountPasteGridChangeMeta {
  source: "edit" | "paste";
  notice?: string | null;
}

export type ApplyPastedGridTextResult =
  | {
      ok: true;
      rows: string[][];
      notice: string;
      range: PasteGridRange;
      headerMapped: boolean;
    }
  | { ok: false; error: string };

/**
 * 将剪贴板文本粘贴到固定标准字段网格：
 * - 首行匹配字段名/别名时按表头映射到标准列（忽略选中列，数据从选中行开始）；
 * - 无表头时从选中单元格开始向右/向下填充并按需扩展行；
 * - 单列内容中的逗号按普通字符保留；多列使用 TSV，CSV 仅在首行是已知字段表头时启用；
 * - 保留空行、引号内换行与转义引号；支持 BOM 与 CRLF/LF。
 */
export function applyPastedGridText(options: {
  rows: readonly (readonly string[])[];
  selection: PasteGridCell | null;
  text: string;
}): ApplyPastedGridTextResult {
  const columnCount = ACCOUNT_PASTE_TEMPLATE_COLUMNS.length;
  const raw = options.text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (raw.trim() === "") {
    return { ok: false, error: "剪贴板内容为空，请先复制要粘贴的单元格。" };
  }
  const text = raw.endsWith("\n") ? raw.slice(0, -1) : raw;
  if (text === "") {
    return { ok: false, error: "剪贴板内容为空，请先复制要粘贴的单元格。" };
  }
  const delimiter = detectClipboardDelimiter(text);
  const parsed = parseClipboardRecords(text, delimiter);
  if (!parsed.ok) return parsed;
  const records = parsed.records;
  if (records.length === 0) {
    return { ok: false, error: "粘贴内容为空或无法解析。" };
  }
  const startRow = Math.max(0, options.selection?.row ?? 0);
  const startCol = Math.max(0, options.selection?.col ?? 0);
  const baseRows = normalizePasteGridRows(options.rows, columnCount);
  const header = inspectHeaderCells(records[0] ?? []);
  if (header.kind === "error") {
    return { ok: false, error: header.error };
  }

  if (header.kind === "mapped") {
    const headerLength = records[0]?.length ?? 0;
    const dataRecords = records.slice(1);
    if (dataRecords.length === 0) {
      return { ok: false, error: "粘贴内容只有表头，没有数据行。" };
    }
    if (
      dataRecords.length > ACCOUNT_PASTE_LIMITS.maxRows ||
      startRow + dataRecords.length > ACCOUNT_PASTE_LIMITS.maxRows
    ) {
      return {
        ok: false,
        error: `粘贴表最多支持 ${ACCOUNT_PASTE_LIMITS.maxRows.toLocaleString("zh-CN")} 行数据。`,
      };
    }
    const normalizedData: string[][] = [];
    for (let rowIndex = 0; rowIndex < dataRecords.length; rowIndex += 1) {
      const record = dataRecords[rowIndex] ?? [];
      if (record.length > headerLength) {
        return {
          ok: false,
          error: `第 ${rowIndex + 1} 行数据列数与表头不一致（表头 ${headerLength} 列，本行 ${record.length} 列）。`,
        };
      }
      const values = Array.from({ length: headerLength }, (_, index) => record[index] ?? "");
      for (let colIndex = 0; colIndex < values.length; colIndex += 1) {
        const value = values[colIndex] ?? "";
        if (value.length > ACCOUNT_PASTE_LIMITS.maxCellLength) {
          return {
            ok: false,
            error: `第 ${rowIndex + 1} 行第 ${colIndex + 1} 列超过 ${ACCOUNT_PASTE_LIMITS.maxCellLength.toLocaleString("zh-CN")} 字符。`,
          };
        }
      }
      normalizedData.push(values);
    }
    for (let colIndex = 0; colIndex < header.fields.length; colIndex += 1) {
      if (header.fields[colIndex] !== null) continue;
      const hasData = normalizedData.some((row) => (row[colIndex] ?? "").trim() !== "");
      if (hasData) {
        return {
          ok: false,
          error: `表头第 ${colIndex + 1} 列为空，无法映射该列数据；请补充字段名或删除该列后重试。`,
        };
      }
    }
    const entries = header.fields
      .map((field, colIndex) => (field ? { field, colIndex } : null))
      .filter((entry): entry is { field: AccountPasteField; colIndex: number } => entry !== null);
    if (entries.length === 0) {
      return { ok: false, error: "没有可映射的表头列。" };
    }
    const hasAnyValue = normalizedData.some((row) =>
      entries.some((entry) => (row[entry.colIndex] ?? "").trim() !== ""),
    );
    if (!hasAnyValue) {
      return { ok: false, error: "粘贴内容没有可写入的数据。" };
    }
    const targetRowCount = Math.max(baseRows.length, startRow + normalizedData.length, 1);
    const nextRows = Array.from({ length: targetRowCount }, (_, rowIndex) => {
      const existing = baseRows[rowIndex];
      return existing ? [...existing] : createEmptyPasteGridRow();
    });
    for (let rowOffset = 0; rowOffset < normalizedData.length; rowOffset += 1) {
      const values = normalizedData[rowOffset] ?? [];
      const targetRow = nextRows[startRow + rowOffset];
      if (!targetRow) continue;
      for (const entry of entries) {
        const fieldIndex = ACCOUNT_PASTE_TEMPLATE_COLUMNS.indexOf(entry.field);
        targetRow[fieldIndex] = values[entry.colIndex] ?? "";
      }
    }
    const mappedFields = entries.map((entry) => entry.field);
    const fieldIndexes = mappedFields.map((field) => ACCOUNT_PASTE_TEMPLATE_COLUMNS.indexOf(field));
    const notice = `已识别表头并映射 ${entries.length} 列（${mappedFields.join("、")}），从第 ${startRow + 1} 行开始写入 ${normalizedData.length} 行。`;
    return {
      ok: true,
      rows: nextRows,
      notice,
      headerMapped: true,
      range: {
        minRow: startRow,
        maxRow: startRow + normalizedData.length - 1,
        minCol: Math.min(...fieldIndexes),
        maxCol: Math.max(...fieldIndexes),
      },
    };
  }

  const matrix = records;
  const width = matrix.reduce((max, row) => Math.max(max, row.length), 0);
  if (width === 0) {
    return { ok: false, error: "粘贴内容为空。" };
  }
  if (width > columnCount) {
    return {
      ok: false,
      error: `粘贴区域为 ${width} 列，超过 ${columnCount} 个标准字段列；请检查是否复制了多余列。`,
    };
  }
  if (startCol + width > columnCount) {
    return {
      ok: false,
      error: `从第 ${startCol + 1} 列（${ACCOUNT_PASTE_TEMPLATE_COLUMNS[startCol] ?? "未知列"}）开始粘贴 ${width} 列会超出 ${columnCount} 个标准字段列；请选择更靠左的单元格或裁掉多余列。`,
    };
  }
  const rowsCount = matrix.length;
  if (
    rowsCount > ACCOUNT_PASTE_LIMITS.maxRows ||
    startRow + rowsCount > ACCOUNT_PASTE_LIMITS.maxRows
  ) {
    return {
      ok: false,
      error: `粘贴表最多支持 ${ACCOUNT_PASTE_LIMITS.maxRows.toLocaleString("zh-CN")} 行数据。`,
    };
  }
  for (let rowIndex = 0; rowIndex < matrix.length; rowIndex += 1) {
    const row = matrix[rowIndex] ?? [];
    for (let colIndex = 0; colIndex < row.length; colIndex += 1) {
      const value = row[colIndex] ?? "";
      if (value.length > ACCOUNT_PASTE_LIMITS.maxCellLength) {
        return {
          ok: false,
          error: `第 ${rowIndex + 1} 行第 ${colIndex + 1} 列超过 ${ACCOUNT_PASTE_LIMITS.maxCellLength.toLocaleString("zh-CN")} 字符。`,
        };
      }
    }
  }
  const targetRowCount = Math.max(baseRows.length, startRow + rowsCount, 1);
  const nextRows = Array.from({ length: targetRowCount }, (_, rowIndex) => {
    const existing = baseRows[rowIndex];
    return existing ? [...existing] : createEmptyPasteGridRow();
  });
  for (let rowOffset = 0; rowOffset < matrix.length; rowOffset += 1) {
    const values = matrix[rowOffset] ?? [];
    const targetRow = nextRows[startRow + rowOffset];
    if (!targetRow) continue;
    for (let colOffset = 0; colOffset < values.length; colOffset += 1) {
      targetRow[startCol + colOffset] = values[colOffset] ?? "";
    }
  }
  const notice = `已粘贴 ${rowsCount} 行 × ${width} 列，起始单元格为第 ${startRow + 1} 行 ${ACCOUNT_PASTE_TEMPLATE_COLUMNS[startCol] ?? ""} 列。`;
  return {
    ok: true,
    rows: nextRows,
    notice,
    headerMapped: false,
    range: {
      minRow: startRow,
      maxRow: startRow + rowsCount - 1,
      minCol: startCol,
      maxCol: startCol + width - 1,
    },
  };
}

/** 统计强制保存的缺凭据新建行数量，用于预览摘要与确认页提示。 */
export function countMissingCredentialRows(rows: readonly AccountPasteRowResult[]): number {
  return rows.filter((row) => row.action === "create" && row.missingCredentials === true).length;
}

export type AccountPasteFieldErrors = Partial<Record<AccountPasteField, string>>;

export type BuildPastedAccountTableResult =
  | {
      ok: true;
      table: AccountPasteTable;
      rowCount: number;
    }
  | {
      ok: false;
      error: string;
      fieldErrors: AccountPasteFieldErrors;
    };

/**
 * 将固定标准字段网格组装为 AccountPasteTable：
 * - 全空行忽略；
 * - `provider` 与 `account` 始终输出，其余全空列自动忽略，不进入表头也不写回 CSV；
 * - provider 列非空单元格逐行覆盖顶部默认注册商，空单元格回退默认值；
 * - 个别行缺 provider/account 不阻止整批，交由服务端逐行标记为跳过并显示原因。
 */
export function buildPastedAccountTable(options: {
  providerDefault: string;
  rows: readonly (readonly string[])[];
}): BuildPastedAccountTableResult {
  const columnCount = ACCOUNT_PASTE_TEMPLATE_COLUMNS.length;
  const providerIndex = ACCOUNT_PASTE_TEMPLATE_COLUMNS.indexOf("provider");
  const dataRows = options.rows.filter((row) => row.some((cell) => (cell ?? "").trim() !== ""));
  if (dataRows.length === 0) {
    return {
      ok: false,
      error: "请先在表格中粘贴或输入至少一行账号数据。",
      fieldErrors: {},
    };
  }
  if (dataRows.length > ACCOUNT_PASTE_LIMITS.maxRows) {
    return {
      ok: false,
      error: `粘贴表最多支持 ${ACCOUNT_PASTE_LIMITS.maxRows.toLocaleString("zh-CN")} 行数据。`,
      fieldErrors: {},
    };
  }
  for (let rowIndex = 0; rowIndex < dataRows.length; rowIndex += 1) {
    const row = dataRows[rowIndex] ?? [];
    for (let colIndex = 0; colIndex < columnCount; colIndex += 1) {
      const value = row[colIndex] ?? "";
      if (value.length > ACCOUNT_PASTE_LIMITS.maxCellLength) {
        return {
          ok: false,
          error: `第 ${rowIndex + 1} 行第 ${colIndex + 1} 列超过 ${ACCOUNT_PASTE_LIMITS.maxCellLength.toLocaleString("zh-CN")} 字符。`,
          fieldErrors: {},
        };
      }
    }
  }

  const defaultProvider = options.providerDefault.trim();
  const resolvedProviders = dataRows.map((row) => {
    const pastedProvider = (row[providerIndex] ?? "").trim();
    return pastedProvider !== "" ? pastedProvider : defaultProvider;
  });

  const outputFields = ACCOUNT_PASTE_TEMPLATE_COLUMNS.filter((field, index) => {
    if (field === "provider" || field === "account") return true;
    return dataRows.some((row) => (row[index] ?? "").trim() !== "");
  });
  const rows = dataRows.map((row, rowIndex) =>
    outputFields.map((field) => {
      if (field === "provider") return resolvedProviders[rowIndex] ?? "";
      const index = ACCOUNT_PASTE_TEMPLATE_COLUMNS.indexOf(field);
      return row[index] ?? "";
    }),
  );
  return {
    ok: true,
    table: { columns: [...outputFields], rows },
    rowCount: dataRows.length,
  };
}
