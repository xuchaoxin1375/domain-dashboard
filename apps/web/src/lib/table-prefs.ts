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

export interface ColumnConfig {
  key: ColumnKey;
  label: string;
  width: number;
  min: number;
  max: number;
  sortKey?: "name" | "status" | "expiresAt" | "provider";
  required?: boolean;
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

export interface TablePrefs {
  columns: Record<OptionalColumnKey, boolean>;
  optionalOrder: OptionalColumnKey[];
  widths: Record<ColumnKey, number>;
}

const STORAGE_KEY = "domain-dashboard.table-prefs.v1";

function defaultPrefs(): TablePrefs {
  return {
    columns: {
      account: true,
      nameservers: true,
      autoRenew: true,
      locked: true,
      privacy: false,
    },
    optionalOrder: [...OPTIONAL_COLUMNS],
    widths: defaultColumnWidths(TABLE_COLUMNS),
  };
}

function clampWidth(key: ColumnKey, value: number): number {
  const column = TABLE_COLUMNS.find((item) => item.key === key);
  if (!column) return value;
  return clampColumnWidth(column, value);
}

function loadPrefs(): TablePrefs {
  const fallback = defaultPrefs();
  try {
    const parsed = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null",
    ) as Partial<TablePrefs> | null;
    if (!parsed) return fallback;
    if (parsed.columns) {
      for (const key of OPTIONAL_COLUMNS) {
        if (typeof parsed.columns[key] === "boolean") fallback.columns[key] = parsed.columns[key];
      }
    }
    if (Array.isArray(parsed.optionalOrder)) {
      const valid = parsed.optionalOrder.filter((key): key is OptionalColumnKey =>
        OPTIONAL_COLUMNS.includes(key as OptionalColumnKey),
      );
      fallback.optionalOrder = [
        ...valid,
        ...OPTIONAL_COLUMNS.filter((key) => !valid.includes(key)),
      ];
    }
    if (parsed.widths) {
      for (const column of TABLE_COLUMNS) {
        const value = parsed.widths[column.key];
        if (typeof value === "number") fallback.widths[column.key] = clampWidth(column.key, value);
      }
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function useTablePrefs() {
  const [prefs, setPrefs] = useState<TablePrefs>(loadPrefs);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore storage errors */
    }
  }, [prefs]);

  const visibleColumns = useMemo(() => {
    const fixed = TABLE_COLUMNS.filter((column) => column.required);
    const optional = prefs.optionalOrder
      .map((key) => TABLE_COLUMNS.find((column) => column.key === key))
      .filter(
        (column): column is ColumnConfig =>
          Boolean(column) && prefs.columns[column!.key as OptionalColumnKey],
      );
    return [...fixed, ...optional];
  }, [prefs]);

  return {
    prefs,
    visibleColumns,
    setWidth(key: ColumnKey, value: number) {
      setPrefs((current) => ({
        ...current,
        widths: { ...current.widths, [key]: clampWidth(key, value) },
      }));
    },
    setVisible(key: OptionalColumnKey, visible: boolean) {
      setPrefs((current) => ({ ...current, columns: { ...current.columns, [key]: visible } }));
    },
    moveOptional(key: OptionalColumnKey, direction: -1 | 1) {
      setPrefs((current) => {
        const index = current.optionalOrder.indexOf(key);
        const nextIndex = index + direction;
        if (index < 0 || nextIndex < 0 || nextIndex >= current.optionalOrder.length) return current;
        const next = [...current.optionalOrder];
        [next[index], next[nextIndex]] = [next[nextIndex]!, next[index]!];
        return { ...current, optionalOrder: next };
      });
    },
    resetWidths() {
      setPrefs((current) => ({ ...current, widths: defaultPrefs().widths }));
    },
    resetOrder() {
      setPrefs((current) => ({ ...current, optionalOrder: [...OPTIONAL_COLUMNS] }));
    },
    reset() {
      setPrefs(defaultPrefs());
    },
  };
}

export type TablePrefsController = ReturnType<typeof useTablePrefs>;
