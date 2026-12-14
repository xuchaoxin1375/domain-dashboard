import { useEffect, useState } from "react";
import { type ColumnWidthSpec, clampColumnWidth, defaultColumnWidths } from "./table-geometry.js";

function loadWidths<K extends string>(
  storageKey: string,
  columns: Array<ColumnWidthSpec & { key: K }>,
): Record<K, number> {
  const widths = defaultColumnWidths(columns);
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Record<
      string,
      unknown
    > | null;
    if (!parsed) return widths;
    for (const column of columns) {
      const value = parsed[column.key];
      if (typeof value === "number" && Number.isFinite(value)) {
        widths[column.key] = clampColumnWidth(column, value);
      }
    }
  } catch {
    /* ignore storage errors */
  }
  return widths;
}

export function useColumnWidths<K extends string>(
  storageKey: string,
  columns: Array<ColumnWidthSpec & { key: K }>,
) {
  const [widths, setWidths] = useState<Record<K, number>>(() => loadWidths(storageKey, columns));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(widths));
    } catch {
      /* ignore storage errors */
    }
  }, [storageKey, widths]);

  return {
    widths,
    setWidth(key: K, value: number) {
      const column = columns.find((item) => item.key === key);
      if (!column) return;
      setWidths((current) => ({
        ...current,
        [key]: clampColumnWidth(column, value),
      }));
    },
    resetWidths() {
      setWidths(defaultColumnWidths(columns));
    },
  };
}
