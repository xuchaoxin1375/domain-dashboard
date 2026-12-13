export function ResizableColgroup<K extends string>({
  columns,
  widths,
  leadingWidth,
  trailingWidth,
}: {
  columns: Array<{ key: K }>;
  widths: Record<K, number>;
  leadingWidth?: number;
  trailingWidth?: number;
}) {
  return (
    <colgroup>
      {leadingWidth ? <col style={{ width: leadingWidth }} /> : null}
      {columns.map((column) => (
        <col key={column.key} style={{ width: widths[column.key] }} />
      ))}
      <col />
      {trailingWidth ? <col style={{ width: trailingWidth }} /> : null}
    </colgroup>
  );
}

export function FillerHeaderCell() {
  return <th scope="col" className="col-filler" />;
}

export function FillerBodyCell() {
  return <td className="col-filler" />;
}
