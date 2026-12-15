import type { AccountImportPreview } from "@domain-dashboard/shared";
import { type ColumnWidthSpec, headerFitWidth } from "./table-geometry.js";

export interface CsvColumnSpec extends ColumnWidthSpec {
  key: string;
  label: string;
  csvIndex: number;
  masked: boolean;
}

function defaultWidth(label: string): number {
  const normalized = label.trim().toLowerCase();
  if (/(account|label|name|账号|标签)/.test(normalized)) return 180;
  if (/(email|phone|address|邮箱|电话|地址)/.test(normalized)) return 200;
  if (/(key|secret|password|token|密码|密钥|令牌)/.test(normalized)) return 120;
  return 160;
}

export function csvColumns(
  preview: AccountImportPreview,
  options: { includeMaskedSuffix?: boolean } = {},
): CsvColumnSpec[] {
  return preview.columns.map((raw, index) => {
    const rawLabel = raw.trim() || `列 ${index + 1}`;
    const masked = preview.maskedColumns.includes(index);
    const label = options.includeMaskedSuffix && masked ? `${rawLabel}（掩码）` : rawLabel;
    const fitWidth = headerFitWidth(label);
    const max = 420;
    const min = Math.min(max, Math.max(72, fitWidth));
    const width = Math.min(max, Math.max(defaultWidth(rawLabel), fitWidth));
    return {
      key: `col-${index}`,
      label,
      csvIndex: index,
      masked,
      width,
      min,
      max,
    };
  });
}
