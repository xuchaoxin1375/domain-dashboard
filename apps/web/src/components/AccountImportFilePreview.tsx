import type {
  AccountImportFile,
  AccountImportList,
  AccountImportRow,
} from "@domain-dashboard/shared";
import { useEffect, useMemo, useState } from "react";
import { csvColumns } from "../lib/csv-columns.js";
import { Icon } from "../lib/icons.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

function fileSummary(rows: AccountImportRow[]) {
  const counts = { updates: 0, creates: 0, unchanged: 0, conflicts: 0, missing: 0 };
  for (const row of rows) {
    if (row.action === "update") counts.updates += 1;
    else if (row.action === "create") counts.creates += 1;
    else if (row.action === "unchanged") counts.unchanged += 1;
    else if (row.action === "conflict") counts.conflicts += 1;
    else counts.missing += 1;
  }
  return counts;
}

function CsvPreviewTable({ file }: { file: AccountImportFile }) {
  const columns = useMemo(() => csvColumns(file.preview), [file.preview]);
  const rows = useMemo(
    () =>
      file.preview.rows.map((values, index) => ({
        key: `${file.name}#row-${index + 1}`,
        values,
      })),
    [file],
  );
  const { widths, setWidth } = useColumnWidths(`account-import-preview:${file.name}`, columns);
  const minWidth = tableMinWidth(columns, widths, 0);

  return (
    <div className="table-card import-preview-card">
      <section
        className="table-scroll import-preview-scroll"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
        tabIndex={0}
        aria-label={`${file.name} CSV 预览，可横向滚动`}
      >
        <table className="data-table" style={{ minWidth }}>
          <caption className="sr-only">{file.name} CSV 原始内容预览，凭据列已掩码</caption>
          <ResizableColgroup columns={columns} widths={widths} />
          <thead>
            <tr>
              {columns.map((column, index) => {
                const width = widths[column.key] ?? column.width;
                return (
                  <th key={column.key} scope="col" className="data-col" style={{ width }}>
                    <span className="th-label" title={column.label}>
                      {column.label}
                    </span>
                    <ColumnResizer
                      label={column.label}
                      width={width}
                      min={column.min}
                      max={column.max}
                      defaultWidth={column.width}
                      onChange={(value) => setWidth(column.key, value)}
                      isLast={index === columns.length - 1}
                    />
                  </th>
                );
              })}
              <FillerHeaderCell />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                {columns.map((column) => {
                  const value = row.values[column.csvIndex] ?? "";
                  return (
                    <td key={column.key} title={value}>
                      <span className="import-cell-text">{value === "" ? "—" : value}</span>
                    </td>
                  );
                })}
                <FillerBodyCell />
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export function AccountImportFilePreview({ data }: { data: AccountImportList }) {
  const [activeFile, setActiveFile] = useState("");
  const selected = data.files.find((file) => file.name === activeFile) ?? data.files[0];

  useEffect(() => {
    if (!data.files.some((file) => file.name === activeFile)) {
      setActiveFile(data.files[0]?.name ?? "");
    }
  }, [data.files, activeFile]);

  if (!selected) return <p className="field-help">目录中没有 CSV 文件。</p>;

  const counts = fileSummary(selected.rows);
  return (
    <div className="import-preview">
      <div className="import-tabs" role="tablist" aria-label="配置文件列表">
        {data.files.map((file) => (
          <button
            key={file.name}
            className="import-tab"
            type="button"
            role="tab"
            aria-selected={file.name === selected.name}
            onClick={() => setActiveFile(file.name)}
          >
            <Icon name="fileDown" size={14} />
            <span className="import-tab-name">{file.name}</span>
            <span className="import-tab-count">{file.rows.length}</span>
            {file.error ? <Icon name="alertCircle" size={13} /> : null}
          </button>
        ))}
      </div>

      <div className="import-preview-head">
        <span className="import-file-name">
          <Icon name="fileDown" size={14} />
          {selected.name}
        </span>
        {selected.provider ? <ProviderBadge provider={selected.provider} /> : null}
        <span className="import-preview-meta">
          {selected.rows.length} 行 · {counts.updates} 更新 · {counts.creates} 新建
          {counts.unchanged > 0 ? ` · ${counts.unchanged} 未变化` : ""}
          {counts.conflicts > 0 ? ` · ${counts.conflicts} 冲突` : ""}
          {counts.missing > 0 ? ` · ${counts.missing} 缺少凭据` : ""}
          {selected.preview.maskedColumns.length > 0 ? " · 凭据列已掩码" : ""}
        </span>
      </div>

      {selected.error ? (
        <div className="inline-error">
          <Icon name="alert" size={14} />
          <span>{selected.error}</span>
        </div>
      ) : null}
      {selected.preview.columns.length === 0 ? (
        <p className="field-help">该文件没有可预览的 CSV 内容。</p>
      ) : selected.preview.rows.length === 0 ? (
        <p className="field-help">该文件只有表头，没有数据行。</p>
      ) : (
        <CsvPreviewTable key={selected.name} file={selected} />
      )}
    </div>
  );
}
