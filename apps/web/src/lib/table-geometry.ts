export interface ColumnWidthSpec {
  key: string;
  width: number;
  min: number;
  max: number;
}

export function clampColumnWidth(spec: ColumnWidthSpec, value: number): number {
  return Math.min(spec.max, Math.max(spec.min, Math.round(value)));
}

export function defaultColumnWidths<K extends string>(
  specs: Array<ColumnWidthSpec & { key: K }>,
): Record<K, number> {
  return Object.fromEntries(specs.map((spec) => [spec.key, spec.width])) as Record<K, number>;
}

export function sumColumnWidths<K extends string>(
  specs: Array<{ key: K }>,
  widths: Record<K, number>,
): number {
  return specs.reduce((total, spec) => total + widths[spec.key], 0);
}

export function tableMinWidth<K extends string>(
  specs: Array<{ key: K }>,
  widths: Record<K, number>,
  fixedWidth: number,
): number {
  return fixedWidth + sumColumnWidths(specs, widths);
}
