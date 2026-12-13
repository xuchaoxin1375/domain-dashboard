# 可复用表格组件

这里是表格能力分层的原语层，不是一套“全功能表格”。页面按场景组合：

- `ColumnResizer`：表头分隔线拖动、方向键 8px / Shift 32px、Home/End、Enter/双击恢复、Esc 取消。
- `ResizableColgroup`：数据列精确像素宽度 + 无宽度填充列；必须在表头/表体对应放 `FillerHeaderCell` / `FillerBodyCell`。
- `table-geometry.ts`：`clampColumnWidth`、`defaultColumnWidths`、`sumColumnWidths`、`tableMinWidth`。

## 用法

```tsx
<ResizableColgroup
  columns={columns}
  widths={widths}
  leadingWidth={44}
  trailingWidth={76}
/>

<table className="data-table" style={{ minWidth: tableMinWidth(columns, widths, 120) }}>
  ...
  <FillerHeaderCell />
  ...
  <FillerBodyCell />
</table>
```

验收时直接量 `<th>` 宽度：拖某列 +40px，只有该列 +40，其他列 delta 为 0；填充列吸收剩余宽度或表格总宽增加。详细分层与档位见 `admin-console-design` 的 `table-capability-layers.md`。

设计实验页：`/design/table-lab`，对比 Cloudflare Kumo 与当前自研组件，以及基础 / 查找 / 操作 / 工作台四档。
