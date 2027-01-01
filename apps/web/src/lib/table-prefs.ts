import type { AccountSort } from "@domain-dashboard/shared";
import { useEffect, useMemo, useState } from "react";
import { clampColumnWidth, defaultColumnWidths } from "./table-geometry.js";

export type ColumnKey =
  | "domain"
  | "status"
  | "accountStatus"
  | "expiry"
  | "provider"
  | "account"
  | "nameservers"
  | "autoRenew"
  | "locked"
  | "privacy"
  | "lastSync";

export type OptionalColumnKey =
  "account" | "nameservers" | "autoRenew" | "locked" | "privacy" | "lastSync";

export interface BaseColumnConfig<K extends string = string> {
  key: K;
  label: string;
  width: number;
  min: number;
  max: number;
  required?: boolean;
}

export interface ColumnConfig extends BaseColumnConfig<ColumnKey> {
  sortKey?: "name" | "status" | "expiresAt" | "provider" | "updatedAt";
}

export const TABLE_COLUMNS: ColumnConfig[] = [
  { key: "domain", label: "域名", width: 230, min: 160, max: 420, sortKey: "name", required: true },
  {
    key: "status",
    label: "域名状态",
    width: 196,
    min: 184,
    max: 220,
    sortKey: "status",
    required: true,
  },
  {
    key: "accountStatus",
    label: "账号状态",
    width: 132,
    min: 124,
    max: 160,
    required: true,
  },
  {
    key: "expiry",
    label: "到期",
    width: 132,
    min: 120,
    max: 180,
    sortKey: "expiresAt",
    required: true,
  },
  {
    key: "provider",
    label: "注册商",
    width: 140,
    min: 132,
    max: 180,
    sortKey: "provider",
    required: true,
  },
  { key: "account", label: "账号", width: 140, min: 110, max: 240 },
  { key: "nameservers", label: "名称服务器", width: 180, min: 140, max: 320 },
  { key: "autoRenew", label: "自动续费", width: 88, min: 84, max: 120 },
  { key: "locked", label: "锁定", width: 78, min: 70, max: 110 },
  { key: "privacy", label: "隐私", width: 78, min: 70, max: 110 },
  {
    key: "lastSync",
    label: "最后同步",
    width: 196,
    min: 112,
    max: 260,
    sortKey: "updatedAt",
  },
];

export const OPTIONAL_COLUMNS: OptionalColumnKey[] = [
  "account",
  "nameservers",
  "autoRenew",
  "locked",
  "privacy",
  "lastSync",
];

export type AccountColumnKey = AccountSort;

export type AccountOptionalColumnKey =
  "loginName" | "email" | "name" | "externalId" | "domainCount" | "lastSync" | "skipSync";

export interface AccountColumnConfig extends BaseColumnConfig<AccountColumnKey> {}

export const ACCOUNT_TABLE_COLUMNS: AccountColumnConfig[] = [
  { key: "account", label: "账号", width: 200, min: 180, max: 360, required: true },
  { key: "loginName", label: "登录名", width: 160, min: 140, max: 260 },
  { key: "email", label: "注册邮箱", width: 220, min: 184, max: 320 },
  { key: "name", label: "账号名称", width: 152, min: 128, max: 260 },
  { key: "externalId", label: "外部 ID", width: 140, min: 120, max: 260 },
  { key: "provider", label: "注册商", width: 148, min: 140, max: 220, required: true },
  { key: "status", label: "连接状态", width: 156, min: 148, max: 200, required: true },
  { key: "domainCount", label: "域名数", width: 100, min: 96, max: 140 },
  { key: "lastSync", label: "最后同步", width: 196, min: 112, max: 260 },
  { key: "skipSync", label: "跳过全量", width: 156, min: 148, max: 180 },
];

export const ACCOUNT_OPTIONAL_COLUMNS: AccountOptionalColumnKey[] = [
  "loginName",
  "email",
  "name",
  "externalId",
  "domainCount",
  "lastSync",
  "skipSync",
];

export type RemovedAccountColumnKey =
  "account" | "provider" | "status" | "domainCount" | "lastSync";

export interface RemovedAccountColumnConfig extends BaseColumnConfig<RemovedAccountColumnKey> {}

/** 账号配置弹窗的待移除账号表：复用账号表列宽基线，与导入预览表共用表格协议。 */
export const REMOVED_ACCOUNT_COLUMNS: RemovedAccountColumnConfig[] = [
  { key: "account", label: "账号", width: 200, min: 180, max: 360 },
  { key: "provider", label: "注册商", width: 130, min: 120, max: 220 },
  { key: "status", label: "账号状态", width: 120, min: 108, max: 180 },
  { key: "domainCount", label: "本地域名缓存", width: 140, min: 124, max: 200 },
  { key: "lastSync", label: "上次同步", width: 196, min: 112, max: 260 },
];

export type AccountPasteColumnKey =
  "select" | "row" | "provider" | "account" | "label" | "action" | "targetFile" | "message";

export type AccountPasteDataColumnKey = Exclude<AccountPasteColumnKey, "select">;

export interface AccountPasteColumnConfig extends BaseColumnConfig<AccountPasteColumnKey> {}

export interface AccountPasteDataColumnConfig extends BaseColumnConfig<AccountPasteDataColumnKey> {}

const ACCOUNT_PASTE_SELECT_COLUMN: AccountPasteColumnConfig = {
  key: "select",
  label: "选择",
  width: 44,
  min: 44,
  max: 44,
  required: true,
};

/** 粘贴校验结果预览表数据列：选择列由 44px 粘左 `.col-check` 承担，其余列复用共享表格协议。 */
export const ACCOUNT_PASTE_TABLE_COLUMNS: AccountPasteDataColumnConfig[] = [
  { key: "row", label: "行号", width: 68, min: 68, max: 100, required: true },
  { key: "provider", label: "注册商", width: 140, min: 140, max: 220, required: true },
  { key: "account", label: "账号", width: 200, min: 180, max: 340, required: true },
  { key: "label", label: "显示名", width: 160, min: 150, max: 300, required: true },
  { key: "action", label: "结果", width: 100, min: 96, max: 150, required: true },
  { key: "targetFile", label: "目标文件", width: 160, min: 150, max: 300, required: true },
  { key: "message", label: "说明", width: 240, min: 200, max: 500, required: true },
];

export const ACCOUNT_PASTE_COLUMNS: AccountPasteColumnConfig[] = [
  ACCOUNT_PASTE_SELECT_COLUMN,
  ...ACCOUNT_PASTE_TABLE_COLUMNS,
];

export type SyncScopeColumnKey =
  "account" | "provider" | "status" | "domainCount" | "lastSync" | "skipPreview";

export interface SyncScopeColumnConfig extends BaseColumnConfig<SyncScopeColumnKey> {}

/** 同步范围弹层 live 账号表：复用待移除账号表的列宽基线并追加跳过预览列。 */
export const SYNC_SCOPE_COLUMNS: SyncScopeColumnConfig[] = [
  { key: "account", label: "账号", width: 200, min: 180, max: 360 },
  { key: "provider", label: "注册商", width: 130, min: 130, max: 220 },
  { key: "status", label: "账号状态", width: 120, min: 108, max: 180 },
  { key: "domainCount", label: "本地域名", width: 124, min: 116, max: 140 },
  { key: "lastSync", label: "上次同步", width: 196, min: 140, max: 260 },
  { key: "skipPreview", label: "跳过预览", width: 180, min: 160, max: 240 },
];

export type NamesiloOrderColumnKey = "orderNumber" | "orderDate" | "method" | "total";

export interface NamesiloOrderColumnConfig extends BaseColumnConfig<NamesiloOrderColumnKey> {}

/** NameSilo 账单弹窗订单表：复用共享表格协议，无选择列；操作列固定 76px。 */
export const NAMESILO_ORDER_COLUMNS: NamesiloOrderColumnConfig[] = [
  { key: "orderNumber", label: "订单号", width: 116, min: 104, max: 200, required: true },
  { key: "orderDate", label: "下单时间", width: 172, min: 152, max: 240, required: true },
  { key: "method", label: "支付方式", width: 124, min: 112, max: 220, required: true },
  { key: "total", label: "金额（USD）", width: 124, min: 116, max: 180, required: true },
];

export type OpenproviderTransactionColumnKey =
  "creationDate" | "action" | "objectType" | "subject" | "quantity" | "total";

export interface OpenproviderTransactionColumnConfig
  extends BaseColumnConfig<OpenproviderTransactionColumnKey> {}

/** OpenProvider 账单弹窗交易记录表：复用共享表格协议，无选择列与操作列。 */
export const OPENPROVIDER_TRANSACTION_COLUMNS: OpenproviderTransactionColumnConfig[] = [
  { key: "creationDate", label: "时间", width: 172, min: 152, max: 240, required: true },
  { key: "action", label: "动作", width: 100, min: 92, max: 160, required: true },
  { key: "objectType", label: "对象类型", width: 200, min: 152, max: 260, required: true },
  { key: "subject", label: "说明", width: 256, min: 180, max: 420, required: true },
  { key: "quantity", label: "数量", width: 72, min: 72, max: 120, required: true },
  { key: "total", label: "金额", width: 128, min: 112, max: 200, required: true },
];

export type OpenproviderPaymentColumnKey = "id" | "creationDate" | "method" | "amount" | "status";

export interface OpenproviderPaymentColumnConfig
  extends BaseColumnConfig<OpenproviderPaymentColumnKey> {}

/** OpenProvider 账单弹窗支付记录表：复用共享表格协议，无选择列与操作列。 */
export const OPENPROVIDER_PAYMENT_COLUMNS: OpenproviderPaymentColumnConfig[] = [
  { key: "id", label: "编号", width: 104, min: 88, max: 180, required: true },
  { key: "creationDate", label: "创建时间", width: 172, min: 152, max: 240, required: true },
  { key: "method", label: "方式", width: 116, min: 104, max: 180, required: true },
  { key: "amount", label: "金额", width: 128, min: 112, max: 200, required: true },
  { key: "status", label: "状态", width: 112, min: 104, max: 160, required: true },
];

export type OpenproviderInvoiceColumnKey = "invoiceNumber" | "creationDate" | "amount";

export interface OpenproviderInvoiceColumnConfig
  extends BaseColumnConfig<OpenproviderInvoiceColumnKey> {}

/** OpenProvider 账单弹窗发票表：复用共享表格协议，操作列固定 76px。 */
export const OPENPROVIDER_INVOICE_COLUMNS: OpenproviderInvoiceColumnConfig[] = [
  { key: "invoiceNumber", label: "发票号", width: 148, min: 116, max: 240, required: true },
  { key: "creationDate", label: "创建时间", width: 172, min: 152, max: 240, required: true },
  { key: "amount", label: "金额", width: 128, min: 112, max: 200, required: true },
];

export type WhoisRequiredColumnKey =
  "domain" | "status" | "registrar" | "expiresAt" | "source" | "message";

export type WhoisOptionalColumnKey =
  | "registry"
  | "createdAt"
  | "updatedAt"
  | "nameservers"
  | "statuses"
  | "abuseEmail"
  | "dnssec"
  | "whoisServer"
  | "fetchedAt"
  | "durationMs";

export type WhoisResultColumnKey = WhoisRequiredColumnKey | WhoisOptionalColumnKey;

export interface WhoisResultColumnConfig extends BaseColumnConfig<WhoisResultColumnKey> {}

/** WHOIS 工具页查询结果表：无选择列/操作列，由填充列吸收剩余宽度；新增字段列可由显示选项控制。 */
export const WHOIS_RESULT_COLUMNS: WhoisResultColumnConfig[] = [
  { key: "domain", label: "域名", width: 220, min: 160, max: 360, required: true },
  { key: "status", label: "状态", width: 112, min: 104, max: 140, required: true },
  { key: "registrar", label: "注册商", width: 200, min: 140, max: 320, required: true },
  { key: "expiresAt", label: "到期时间", width: 110, min: 104, max: 160, required: true },
  { key: "source", label: "来源", width: 100, min: 92, max: 120, required: true },
  { key: "message", label: "说明", width: 240, min: 180, max: 420, required: true },
  { key: "registry", label: "注册局", width: 180, min: 140, max: 320 },
  { key: "createdAt", label: "注册时间", width: 110, min: 104, max: 160 },
  { key: "updatedAt", label: "更新时间", width: 110, min: 104, max: 160 },
  { key: "nameservers", label: "名称服务器", width: 230, min: 160, max: 380 },
  { key: "statuses", label: "域名状态", width: 200, min: 160, max: 380 },
  { key: "abuseEmail", label: "滥用邮箱", width: 200, min: 160, max: 320 },
  { key: "dnssec", label: "DNSSEC", width: 92, min: 84, max: 120 },
  { key: "whoisServer", label: "WHOIS 服务器", width: 180, min: 140, max: 300 },
  { key: "fetchedAt", label: "查询时间", width: 160, min: 140, max: 220 },
  { key: "durationMs", label: "耗时", width: 92, min: 84, max: 120 },
];

export const WHOIS_OPTIONAL_COLUMNS: WhoisOptionalColumnKey[] = [
  "registry",
  "createdAt",
  "updatedAt",
  "nameservers",
  "statuses",
  "abuseEmail",
  "dnssec",
  "whoisServer",
  "fetchedAt",
  "durationMs",
];

export type WhoisHistoryColumnKey =
  | "createdAt"
  | "status"
  | "total"
  | "registered"
  | "notRegistered"
  | "timeout"
  | "failed"
  | "invalid"
  | "concurrency"
  | "duration";

export interface WhoisHistoryColumnConfig extends BaseColumnConfig<WhoisHistoryColumnKey> {}

/** 注册局查询历史表：摘要列固定，仅提供列宽拖拽与持久化。 */
export const WHOIS_HISTORY_COLUMNS: WhoisHistoryColumnConfig[] = [
  { key: "createdAt", label: "查询时间", width: 168, min: 144, max: 240 },
  { key: "status", label: "状态", width: 96, min: 88, max: 130 },
  { key: "total", label: "域名数", width: 84, min: 76, max: 120 },
  { key: "registered", label: "已注册", width: 84, min: 76, max: 120 },
  { key: "notRegistered", label: "未注册", width: 84, min: 76, max: 120 },
  { key: "timeout", label: "超时", width: 76, min: 68, max: 110 },
  { key: "failed", label: "失败", width: 76, min: 68, max: 110 },
  { key: "invalid", label: "无效", width: 76, min: 68, max: 110 },
  { key: "concurrency", label: "并发", width: 76, min: 68, max: 110 },
  { key: "duration", label: "耗时", width: 100, min: 88, max: 140 },
];

export type NameserverBatchResultColumnKey =
  "serial" | "domain" | "batch" | "status" | "readback" | "error";

export interface NameserverBatchResultColumnConfig
  extends BaseColumnConfig<NameserverBatchResultColumnKey> {}

/** 名称服务器批次详情逐域名处理明细：固定摘要列，仅提供列宽拖拽与持久化。 */
export const NAMESERVER_BATCH_RESULT_COLUMNS: NameserverBatchResultColumnConfig[] = [
  { key: "serial", label: "序号", width: 68, min: 68, max: 100, required: true },
  { key: "domain", label: "域名", width: 200, min: 160, max: 420, required: true },
  { key: "batch", label: "批次", width: 88, min: 80, max: 130, required: true },
  { key: "status", label: "状态", width: 108, min: 100, max: 160, required: true },
  { key: "readback", label: "读回 NS", width: 210, min: 140, max: 420, required: true },
  { key: "error", label: "错误说明", width: 280, min: 180, max: 520, required: true },
];

export interface TablePrefsState<K extends string, O extends string> {
  columns: Record<O, boolean>;
  columnOrder: K[];
  widths: Record<K, number>;
}

export type TablePrefs = TablePrefsState<ColumnKey, OptionalColumnKey>;
export type AccountTablePrefs = TablePrefsState<AccountColumnKey, AccountOptionalColumnKey>;

export interface TablePrefsController<
  C extends BaseColumnConfig<string> = ColumnConfig,
  O extends string = OptionalColumnKey,
> {
  prefs: TablePrefsState<C["key"], O>;
  defaults: TablePrefsState<C["key"], O>;
  visibleColumns: C[];
  setWidth(key: C["key"], value: number): void;
  setVisible(key: O, visible: boolean): void;
  moveColumn(key: C["key"], direction: -1 | 1): void;
  moveColumnTo(key: C["key"], targetKey: C["key"], edge: "before" | "after"): void;
  resetColumns(): void;
  resetWidths(): void;
  resetOrder(): void;
  reset(): void;
}

interface TablePrefsOptions<C extends BaseColumnConfig<string>, O extends string> {
  storageKey: string;
  columns: readonly C[];
  optionalColumns: readonly O[];
  defaultVisible: Partial<Record<O, boolean>>;
}

function defaultPrefs<C extends BaseColumnConfig<string>, O extends string>(
  options: TablePrefsOptions<C, O>,
): TablePrefsState<C["key"], O> {
  const columns = {} as Record<O, boolean>;
  for (const key of options.optionalColumns) {
    columns[key] = options.defaultVisible[key] ?? true;
  }
  return {
    columns,
    columnOrder: options.columns.map((column) => column.key),
    widths: defaultColumnWidths([...options.columns]) as Record<C["key"], number>,
  };
}

function dedupeKeys<K extends string>(keys: K[]): K[] {
  const seen = new Set<K>();
  const result: K[] = [];
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

function loadColumnOrder<C extends BaseColumnConfig<string>, O extends string>(
  options: TablePrefsOptions<C, O>,
  parsed: { columnOrder?: unknown[]; optionalOrder?: unknown[] },
): C["key"][] {
  const defaults = options.columns.map((column) => column.key);
  const validKeys = new Set(defaults);
  if (Array.isArray(parsed.columnOrder)) {
    const stored = dedupeKeys(
      parsed.columnOrder.filter(
        (key): key is C["key"] => typeof key === "string" && validKeys.has(key as C["key"]),
      ),
    );
    return [...stored, ...defaults.filter((key) => !stored.includes(key))];
  }
  if (Array.isArray(parsed.optionalOrder)) {
    // 旧偏好只保存可选列顺序；迁移为“必显列 + 可选列顺序”，隐藏列仍保留相对位置。
    const required = options.columns
      .filter((column) => column.required)
      .map((column) => column.key);
    const validOptional = dedupeKeys(
      parsed.optionalOrder.filter(
        (key): key is C["key"] =>
          typeof key === "string" && options.optionalColumns.includes(key as O),
      ),
    );
    const missingOptional = options.optionalColumns
      .map((key) => key as unknown as C["key"])
      .filter((key) => !validOptional.includes(key));
    const migrated = [...required, ...validOptional, ...missingOptional];
    return [...migrated, ...defaults.filter((key) => !migrated.includes(key))];
  }
  return defaults;
}

function clampWidth<C extends BaseColumnConfig<string>, O extends string>(
  options: TablePrefsOptions<C, O>,
  key: string,
  value: number,
): number {
  const column = options.columns.find((item) => item.key === key);
  return column ? clampColumnWidth(column, value) : value;
}

function loadPrefs<C extends BaseColumnConfig<string>, O extends string>(
  options: TablePrefsOptions<C, O>,
): TablePrefsState<C["key"], O> {
  const fallback = defaultPrefs(options);
  try {
    const parsed = JSON.parse(localStorage.getItem(options.storageKey) ?? "null") as {
      columns?: Partial<Record<O, boolean>>;
      columnOrder?: unknown[];
      optionalOrder?: unknown[];
      widths?: Record<string, number>;
    } | null;
    if (!parsed) return fallback;
    if (parsed.columns) {
      for (const key of options.optionalColumns) {
        const visible = parsed.columns[key];
        if (typeof visible === "boolean") fallback.columns[key] = visible;
      }
    }
    fallback.columnOrder = loadColumnOrder(options, parsed);
    if (parsed.widths) {
      const widths = fallback.widths as Record<string, number>;
      for (const column of options.columns) {
        const value = parsed.widths[column.key];
        if (typeof value === "number") {
          widths[column.key] = clampWidth(options, column.key, value);
        }
      }
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function usePrefsController<C extends BaseColumnConfig<string>, O extends string>(
  options: TablePrefsOptions<C, O>,
): TablePrefsController<C, O> {
  const { storageKey, columns } = options;
  const [prefs, setPrefs] = useState(() => loadPrefs(options));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(prefs));
    } catch {
      /* ignore storage errors */
    }
  }, [prefs, storageKey]);

  const visibleColumns = useMemo(
    () =>
      prefs.columnOrder
        .map((key) => columns.find((column) => column.key === key))
        .filter(
          (column): column is C =>
            column !== undefined && (column.required === true || prefs.columns[column.key as O]),
        ),
    [prefs, columns],
  );

  return {
    prefs,
    defaults: defaultPrefs(options),
    visibleColumns,
    setWidth(key: C["key"], value: number) {
      setPrefs((current) => ({
        ...current,
        widths: { ...current.widths, [key]: clampWidth(options, key, value) },
      }));
    },
    setVisible(key: O, visible: boolean) {
      setPrefs((current) => ({ ...current, columns: { ...current.columns, [key]: visible } }));
    },
    moveColumn(key: C["key"], direction: -1 | 1) {
      setPrefs((current) => {
        const index = current.columnOrder.indexOf(key);
        const nextIndex = index + direction;
        if (index < 0 || nextIndex < 0 || nextIndex >= current.columnOrder.length) return current;
        const next = [...current.columnOrder];
        const currentKey = next[index];
        const targetKey = next[nextIndex];
        if (currentKey === undefined || targetKey === undefined) return current;
        next[index] = targetKey;
        next[nextIndex] = currentKey;
        return { ...current, columnOrder: next };
      });
    },
    moveColumnTo(key: C["key"], targetKey: C["key"], edge: "before" | "after") {
      setPrefs((current) => {
        if (key === targetKey) return current;
        const next = current.columnOrder.filter((item) => item !== key);
        const targetIndex = next.indexOf(targetKey);
        if (targetIndex < 0) return current;
        next.splice(edge === "before" ? targetIndex : targetIndex + 1, 0, key);
        const unchanged =
          next.length === current.columnOrder.length &&
          next.every((item, index) => item === current.columnOrder[index]);
        return unchanged ? current : { ...current, columnOrder: next };
      });
    },
    resetColumns() {
      setPrefs((current) => ({ ...current, columns: defaultPrefs(options).columns }));
    },
    resetWidths() {
      setPrefs((current) => ({ ...current, widths: defaultPrefs(options).widths }));
    },
    resetOrder() {
      setPrefs((current) => ({ ...current, columnOrder: defaultPrefs(options).columnOrder }));
    },
    reset() {
      setPrefs(defaultPrefs(options));
    },
  };
}

const DOMAIN_PREFS_OPTIONS: TablePrefsOptions<ColumnConfig, OptionalColumnKey> = {
  storageKey: "domain-dashboard.table-prefs.v1",
  columns: TABLE_COLUMNS,
  optionalColumns: OPTIONAL_COLUMNS,
  defaultVisible: { privacy: false },
};

const ACCOUNT_PREFS_OPTIONS: TablePrefsOptions<AccountColumnConfig, AccountOptionalColumnKey> = {
  storageKey: "domain-dashboard.account-table-prefs.v1",
  columns: ACCOUNT_TABLE_COLUMNS,
  optionalColumns: ACCOUNT_OPTIONAL_COLUMNS,
  defaultVisible: {},
};

export function useTablePrefs(): TablePrefsController {
  return usePrefsController(DOMAIN_PREFS_OPTIONS);
}

export function useAccountTablePrefs(): TablePrefsController<
  AccountColumnConfig,
  AccountOptionalColumnKey
> {
  return usePrefsController(ACCOUNT_PREFS_OPTIONS);
}

const WHOIS_RESULT_PREFS_OPTIONS: TablePrefsOptions<
  WhoisResultColumnConfig,
  WhoisOptionalColumnKey
> = {
  storageKey: "domain-dashboard.whois-result-table.v1",
  columns: WHOIS_RESULT_COLUMNS,
  optionalColumns: WHOIS_OPTIONAL_COLUMNS,
  defaultVisible: { whoisServer: false },
};

export function useWhoisResultTablePrefs(): TablePrefsController<
  WhoisResultColumnConfig,
  WhoisOptionalColumnKey
> {
  return usePrefsController(WHOIS_RESULT_PREFS_OPTIONS);
}

export type AccountTablePrefsController = TablePrefsController<
  AccountColumnConfig,
  AccountOptionalColumnKey
>;
