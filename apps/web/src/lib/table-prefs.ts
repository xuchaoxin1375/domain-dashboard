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
  | "privacy";

export type OptionalColumnKey = "account" | "nameservers" | "autoRenew" | "locked" | "privacy";

export interface BaseColumnConfig<K extends string = string> {
  key: K;
  label: string;
  width: number;
  min: number;
  max: number;
  required?: boolean;
}

export interface ColumnConfig extends BaseColumnConfig<ColumnKey> {
  sortKey?: "name" | "status" | "expiresAt" | "provider";
}

export const TABLE_COLUMNS: ColumnConfig[] = [
  { key: "domain", label: "域名", width: 230, min: 160, max: 420, sortKey: "name", required: true },
  {
    key: "status",
    label: "域名状态",
    width: 148,
    min: 140,
    max: 180,
    sortKey: "status",
    required: true,
  },
  {
    key: "accountStatus",
    label: "账号状态",
    width: 108,
    min: 100,
    max: 140,
    required: true,
  },
  {
    key: "expiry",
    label: "到期",
    width: 116,
    min: 100,
    max: 180,
    sortKey: "expiresAt",
    required: true,
  },
  {
    key: "provider",
    label: "注册商",
    width: 112,
    min: 100,
    max: 180,
    sortKey: "provider",
    required: true,
  },
  { key: "account", label: "账号", width: 140, min: 110, max: 240 },
  { key: "nameservers", label: "名称服务器", width: 180, min: 140, max: 320 },
  { key: "autoRenew", label: "自动续费", width: 88, min: 76, max: 120 },
  { key: "locked", label: "锁定", width: 78, min: 70, max: 110 },
  { key: "privacy", label: "隐私", width: 78, min: 70, max: 110 },
];

export const OPTIONAL_COLUMNS: OptionalColumnKey[] = [
  "account",
  "nameservers",
  "autoRenew",
  "locked",
  "privacy",
];

export type AccountColumnKey =
  "account" | "provider" | "mode" | "status" | "domainCount" | "lastSync" | "skipSync";

export type AccountOptionalColumnKey = "domainCount" | "lastSync" | "skipSync";

export interface AccountColumnConfig extends BaseColumnConfig<AccountColumnKey> {}

export const ACCOUNT_TABLE_COLUMNS: AccountColumnConfig[] = [
  { key: "account", label: "账号", width: 200, min: 180, max: 360, required: true },
  { key: "provider", label: "注册商", width: 130, min: 120, max: 220, required: true },
  { key: "mode", label: "模式", width: 90, min: 84, max: 140, required: true },
  { key: "status", label: "连接状态", width: 120, min: 108, max: 180, required: true },
  { key: "domainCount", label: "域名数", width: 100, min: 96, max: 140 },
  { key: "lastSync", label: "最后同步", width: 196, min: 112, max: 260 },
  { key: "skipSync", label: "跳过全量", width: 112, min: 108, max: 140 },
];

export const ACCOUNT_OPTIONAL_COLUMNS: AccountOptionalColumnKey[] = [
  "domainCount",
  "lastSync",
  "skipSync",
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
  { key: "status", label: "状态", width: 104, min: 96, max: 140, required: true },
  { key: "registrar", label: "注册商", width: 200, min: 140, max: 320, required: true },
  { key: "expiresAt", label: "到期时间", width: 110, min: 104, max: 160, required: true },
  { key: "source", label: "来源", width: 84, min: 76, max: 120, required: true },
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

export interface TablePrefsState<K extends string, O extends string> {
  columns: Record<O, boolean>;
  optionalOrder: O[];
  widths: Record<K, number>;
}

export type TablePrefs = TablePrefsState<ColumnKey, OptionalColumnKey>;
export type AccountTablePrefs = TablePrefsState<AccountColumnKey, AccountOptionalColumnKey>;

export interface TablePrefsController<
  C extends BaseColumnConfig<string> = ColumnConfig,
  O extends string = OptionalColumnKey,
> {
  prefs: TablePrefsState<C["key"], O>;
  visibleColumns: C[];
  setWidth(key: C["key"], value: number): void;
  setVisible(key: O, visible: boolean): void;
  moveOptional(key: O, direction: -1 | 1): void;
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
    optionalOrder: [...options.optionalColumns],
    widths: defaultColumnWidths([...options.columns]) as Record<C["key"], number>,
  };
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
    if (Array.isArray(parsed.optionalOrder)) {
      const valid = parsed.optionalOrder.filter((key): key is O =>
        options.optionalColumns.includes(key as O),
      );
      fallback.optionalOrder = [
        ...valid,
        ...options.optionalColumns.filter((key) => !valid.includes(key)),
      ];
    }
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
  const { storageKey, columns, optionalColumns } = options;
  const [prefs, setPrefs] = useState(() => loadPrefs(options));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(prefs));
    } catch {
      /* ignore storage errors */
    }
  }, [prefs, storageKey]);

  const visibleColumns = useMemo(() => {
    const fixed = columns.filter((column) => column.required);
    const optional = prefs.optionalOrder
      .map((key) => columns.find((column) => column.key === key))
      .filter((column): column is C => column !== undefined && prefs.columns[column.key as O]);
    return [...fixed, ...optional];
  }, [prefs, columns]);

  return {
    prefs,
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
    moveOptional(key: O, direction: -1 | 1) {
      setPrefs((current) => {
        const index = current.optionalOrder.indexOf(key);
        const nextIndex = index + direction;
        if (index < 0 || nextIndex < 0 || nextIndex >= current.optionalOrder.length) return current;
        const next = [...current.optionalOrder];
        const currentKey = next[index];
        const targetKey = next[nextIndex];
        if (currentKey === undefined || targetKey === undefined) return current;
        next[index] = targetKey;
        next[nextIndex] = currentKey;
        return { ...current, optionalOrder: next };
      });
    },
    resetWidths() {
      setPrefs((current) => ({ ...current, widths: defaultPrefs(options).widths }));
    },
    resetOrder() {
      setPrefs((current) => ({ ...current, optionalOrder: [...optionalColumns] }));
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
