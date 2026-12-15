# 可复用表格组件

这里是表格能力分层的原语层，不是一套“全功能表格”。页面按场景组合：

- `ColumnResizer`：表头分隔线拖动、方向键 8px / Shift 32px、Home/End、Enter/双击恢复、Esc 取消；数据表和表格式选择器共用。
- `ResizableColgroup`：数据列精确像素宽度 + 无宽度填充列；必须在表头/表体对应放 `FillerHeaderCell` / `FillerBodyCell`；数据表和表格式选择器共用。
- `FillerHeaderCell` / `FillerBodyCell`：无宽度填充列的成对单元格，与固定宽度列配合吸收容器剩余宽度；数据表和表格式选择器共用。
- `table-geometry.ts`：`clampColumnWidth`、`defaultColumnWidths`、`sumColumnWidths`、`tableMinWidth`、`headerFitWidth`。
- `.data-table`：页面表格的统一视觉基线（表头 40px、行 44px、发丝分隔、选中态）；原生数据表和表格式选择器都复用它，不另写一套行列表样式。
- 动态列宽：默认值与最小值按最终渲染的表头文案（含掩码等动态后缀）通过 `headerFitWidth` 计算并留出左右内边距与列宽把手安全区；`.th-label` 在内容盒内单行省略并保留 `title`，不得让表头文字与列宽把手线重叠。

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

## 与 Kumo 的关系

新建 Cloudflare 风格页面优先用 Kumo 组件；表格采用 Kumo Table 外壳 + 本目录的 `ColumnResizer` / `ResizableColgroup`，保留常驻分隔线、精确列宽、键盘和持久化。不要直接把 Kumo 默认 `ResizeHandle` 当作完整方案，它只是悬停可见的视觉把手。决策见 [ADR-0003](../../../../../docs/adr/0003-kumo-first.md)。
