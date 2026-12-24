# 可复用表格组件

这里是表格能力分层的原语层，不是一套“全功能表格”。页面按场景组合：

- `ColumnResizer`：表头分隔线拖动、方向键 8px / Shift 32px、Home/End、Enter/双击恢复、Esc 取消；数据表和表格式选择器共用。
- `useColumnOrderDrag`：表头整格拖动调整数据列顺序（横向移动 ≥5px 触发、忽略 `.col-resizer`/`.th-info`/`.th-filter`/表单控件、拖动结束抑制一次 click、Esc/blur/pointercancel 取消、靠近滚动容器边缘自动横滚、返回表头 `data-column-key`/`data-column-dragging`/`data-column-drop` 属性与 `aria-live` 文案）；三张主数据表与表格式选择器共用，触屏不启用。共享 CSS 状态为 `body.col-reordering`、`th[data-column-dragging="true"]`、`th[data-column-drop="before"|"after"]`。
- `RowContextMenu`（[`RowContextMenu.tsx`](RowContextMenu.tsx) + [`../../lib/context-menu.ts`](../../lib/context-menu.ts)）：行/条目的共享右键上下文菜单 portal 组件；复用 `.row-context-menu*` 与 `.is-context-target` 共享样式，提供 `role="menu"`/`menuitem`/`separator`、portal 视口内翻转夹取（`positionContextMenu`）、焦点进入与回焦、方向键/`Home`/`End`/`Enter`/`Space`/`Esc`、点外部/滚动/`resize` 关闭、禁用项可见原因；动作由页面注入并复用既有能力，不新增仅右键可见的操作。域名表参考实现见 [`DomainTable.tsx`](../../components/DomainTable.tsx) 与 [`DomainsPage.tsx`](../../pages/DomainsPage.tsx)。
- `ResizableColgroup`：数据列精确像素宽度 + 无宽度填充列；必须在表头/表体对应放 `FillerHeaderCell` / `FillerBodyCell`；数据表和表格式选择器共用。
- `FillerHeaderCell` / `FillerBodyCell`：无宽度填充列的成对单元格，与固定宽度列配合吸收容器剩余宽度；数据表和表格式选择器共用。
- `table-geometry.ts`：`clampColumnWidth`、`defaultColumnWidths`、`sumColumnWidths`、`tableMinWidth`、`headerFitWidth`。
- `AnchoredPopover`（[`AnchoredPopover.tsx`](../AnchoredPopover.tsx) + [`useAnchoredPopover.ts`](../useAnchoredPopover.ts) + [`popover-position.ts`](../../lib/popover-position.ts) + 可选 [`PopoverResizeHandle.tsx`](../PopoverResizeHandle.tsx)/[`popover-width.ts`](../../lib/popover-width.ts)）：工具栏/页内非模态气泡的共享外壳、定位与关闭 hook（`.popover-panel`/`.popover-arrow`/`.popover-body`）：锚定触发按钮 `ref`、`aria-haspopup="dialog"`、桌面默认宽度上限、水平视口与推开式抽屉边界夹取（右缘停在抽屉左侧并留 12px 间距，必要时左移或收缩宽度）、下方/上方翻转、`<=640px` 相对工具栏卡片两侧 8px、箭头指向按钮中心；可选 `resize` 配置在右缘渲染 2px 拖动把手（`role="separator"`、拖动/方向键 8px/Shift 32px/Home/End/Enter/双击恢复/Esc 取消、localStorage 按 key 保存像素宽度、`<=640px` 隐藏），拖动期间不触发外部点击关闭；尺寸/resize/捕获阶段滚动（表格容器横滚跟随锚点）及 `documentElement`/`body` 尺寸变化（筛选 chips、账号作用域条等布局位移）时重定位并保持气泡在视口内；处理面板外 `pointerdown` 与 `Escape` 关闭并向使用方传递 `outside`/`escape` 原因（`defaultPrevented`、输入法组合与焦点在其他 dialog 内时不重复关闭，触发按钮自身点击不触发外部关闭）。参考规范 [锚定气泡面板与可复用三段式](../../../../../docs/design/anchored-popover-panels.md)。
- `FilterConditionsPanel` / `FilterConditionChips`（位于 `apps/web/src/components/table/FilterConditionsPanel.tsx`、`FilterConditionChips.tsx`）：账号页 Cloudflare 完整版条件筛选的共享组合原语；`AnchoredPopover`（默认 560px 固定宽，不可调整）三段式固定标题（“筛选账号”+ 草稿 ≥2 行时 AND/OR 切换）/唯一滚动条件区/固定底栏（添加条件、清除全部、应用筛选），条件行为字段/操作符/值/移除（桌面 `120px 120px minmax(160px, 1fr) 32px`，≤640px 两行网格），枚举显式选择、切换字段重置操作符与值、最多 5 行至少 1 行。草稿/应用分离，Apply 才写 URL；Esc/关闭/点外丢弃草稿（Esc/关闭/Apply 回焦触发按钮、点外不抢焦点）；chips 文本编辑聚焦对应行、独立 × 立即移除、清除全部只清条件不清搜索。字段为账号文本(contains/equals/startsWith/endsWith 匹配标签或 ID)/注册商 equals/连接状态 equals(含 attention)/全量刷新 equals(fresh 遵循阈值并显示说明)，不提供账号类型/Mock 入口；URL/API 使用重复 `condition=field:operator:value` 与必要 `match=any`，兼容旧单值 `provider/status/sync`。详见 [账号页 Cloudflare 风格条件筛选设计](../../../../../docs/design/account-cloudflare-filters.md) 与 [SPEC-0034](../../../../../docs/specs/0034-account-cloudflare-filters.md)。
- `ColumnFilterPopover` / `FilterOptionList` / `FilterOptionRow`（位于 `apps/web/src/components/table/ColumnFilterPopover.tsx`、`FilterOptionList.tsx`、`FilterOptionRow.tsx`、`FilterPopoverFooter.tsx`）：域名表列头筛选气泡与窄屏字段筛选共用的值清单原语（域名列筛选字段为域名状态/账号状态/注册商/账号，到期列不再提供漏斗入口）；`AnchoredPopover`（默认 320px，可调 280–720px 并持久化，存储键 `domain-dashboard.filter-popover-width:column`，`<=640px` 隐藏把手）锚定表头 32px `.th-filter` 漏斗按钮，固定高 380px（视口不足时夹取）且不显示重复标题。`FilterOptionList` 由固定两列图标化操作栏（三态全选 + 可见项计数、`swap` 图标反选，仅作用于当前搜索过滤后可见且未禁用的选项，`onSelectionChange` 一次提交）、始终显示且搜索变化时让列表回顶的搜索框（清除按钮回焦输入）、加载/错误重试/无匹配状态与唯一滚动 `.filter-option-body` 复选清单组成；单元格模板由 `FilterOptionRow` 复用：普通模式每行悬停或键盘 `:focus-visible` 在行内展开蓝色“仅看此项”（`width: 0 → 58px`、`margin-left: 0 → 6px`、约 180ms ease-out），按钮占用行内空间将计数向左推开且保持计数可见，不覆盖或隐藏计数/标签；按钮不嵌套在 `<label>` 中，触屏不常显，`prefers-reduced-motion` 下过渡收敛；点击仅保留该字段该值；支持 `option.disabled`/`disabledReason`（禁用行灰显、禁用“仅看此项”并保留可读原因）。底栏 `FilterPopoverFooter` 固定单行：左侧幽灵按钮“清除筛选”（`trash` 图标，无已选禁用，清空当前字段并保持面板打开），右侧“导出 N”（`fileDown` 图标，N 为当前筛选结果总数，0 时禁用；点击关闭气泡并打开既有导出范围弹层预选当前筛选 + XLSX）与主按钮“完成”（`check` 图标）；已选摘要保留为 `sr-only` `aria-live` 播报。勾选/清空/批量/“仅看此项”即时生效且面板保持打开，关闭不回滚选择，Esc/完成回焦漏斗、点外不抢焦点。首次加载操作栏显示 `全选(…)` 并禁用，错误保留兜底清单与重试；后台刷新保留上一份计数（`useDomainFacets` 的 `placeholderData`），搜索框始终存在、不随候选数量或刷新插入/移除。`.th-filter` 激活态用 `aria-pressed` + 高亮 + 可访问名计数，与排序/状态帮助/列宽把手命中区独立。详见 [域名筛选器固定外框与图标化操作布局设计](../../../../../docs/design/filter-popover-fixed-frame.md)。
- `DomainFilterPanel`（位于 `apps/web/src/components/DomainFilterPanel.tsx`）：域名页 ≤800px 卡片视图的工具栏筛选面板；复用 `AnchoredPopover`（默认 520px，可调 360–760px 并持久化，存储键 `domain-dashboard.filter-popover-width:group`，`<=640px` 隐藏把手）、`.import-tabs`/`.import-tab`、`FilterOptionList` 与 `FilterPopoverFooter`，固定高 380px（视口不足时夹取）且无标题。顶部 4 个字段页签（域名状态/账号状态/注册商/账号）替代标题，带已选计数徽标、`tablist`/`tab`/`tabpanel`、roving `tabIndex` 与方向键/Home/End，≤360px 切换为 2×2 网格；一次只显示当前字段页签面板（其余 `hidden` 隐藏），每个面板复用同一两列操作栏（全选/反选）+ 搜索 + 唯一滚动值清单，切换页签保留各字段选择与搜索词；底栏固定单行：左下角跨字段“清除筛选”（清所有字段并保持面板打开、无已选禁用）、右侧“导出 N”（当前筛选结果总数；点击打开既有导出范围弹层预选筛选 + XLSX）与主按钮“完成”；已选摘要保留为 `sr-only` `aria-live` 播报。“到期”不在面板内，概览跳转的 `expiry` 条件仅以可移除 chip 显示。详见 [域名筛选器固定外框与图标化操作布局设计](../../../../../docs/design/filter-popover-fixed-frame.md)。
- `TablePagination`（[`TablePagination.tsx`](TablePagination.tsx) + [`../../lib/pagination.ts`](../../lib/pagination.ts)）：所有分页列表共用的分页导航（域名、账号、批次历史、批次详情逐域名结果、NS 候选域名、WHOIS 历史、OpenProvider 账单弹窗）；上一页/下一页、首页与末页始终可点、中间缺口显示省略号、当前页 `aria-current="page"`；提供“跳至 [输入] / 总页数 页 跳转”，非法/空输入恢复当前页不导航、越界数字夹取到首尾页、仅一页时不显示跳页表单；`disabled` 统一禁用翻页与跳转（如账单加载中）。`buildPaginationItems` 与 `clampPage` 为纯函数并由 `apps/web/test/pagination.test.ts` 覆盖。
- `TableScrollbar`（[`TableScrollbar.tsx`](TableScrollbar.tsx)）：吸底表尾顶部的代理横向滚动条原语，接收 `.table-scroll` 的 `scrollRef` 与可访问名称；用 `ResizeObserver` 观察滚动容器与内部 `<table>` 计算 `scrollWidth/clientWidth`，仅在 `scrollWidth - clientWidth > 1` 时显示，并以 `scrollLeft` 双向同步（差值小于 1px 不写回，避免事件回环）。页面把 `<TableScrollbar targetRef={scrollRef} label="..." />` 放在吸底 `.table-footer` 内、原底栏内容 `.table-footer-main` 之前；现有 `useStickyFooterHeight` 自动把滚动条行高度计入 `--sticky-footer-height`，批量条继续停靠在表尾上方 12px。域名表与账号表隐藏原生横向条（仅 `.domains-table-card .table-scroll` / `.accounts-table-card .table-scroll`），≤800px 域名页卡片视图无表格时自动隐藏；其他表格不默认启用。代理轨 `tabIndex=-1`，不增加额外 Tab 停靠，键盘仍经原 `.table-scroll[tabindex="0"]` 横滚；详见 [表格吸底横向滚动条设计](../../../../../docs/design/table-sticky-horizontal-scrollbar.md)。
- `useStickyFooterHeight`（[`../../lib/use-sticky-footer-height.ts`](../../lib/use-sticky-footer-height.ts)）：测量 `position: sticky` 表尾高度并写入页面根 `--sticky-footer-height`（非 sticky 时返回 0），供卡内 `.bulk-bar` 以 `bottom: calc(var(--sticky-footer-height) + 12px)` 停靠在吸底分页表尾上方；表尾保持 `bottom: 0`，批量条滚动到底部时在 `.table-card` 流内归位于表尾上方；表尾内 `TableScrollbar` 显隐带来的高度变化同样纳入测量。详见 [表格分页与底部批量条停靠设计](../../../../../docs/design/table-pagination-bottom-dock.md)。
- `DisplayPanel`（位于 `apps/web/src/components/DisplayPanel.tsx`）：三张主表共用的“显示选项”非模态气泡面板；用 `AnchoredPopover`（360px）锚定“显示选项”触发按钮并渲染 `.popover-arrow` 指向箭头；按“显示列 / 列顺序 / 列宽”三页签分组，默认“显示列”；标题、页签与底栏固定，仅当前页签 `.popover-body` 纵向滚动；列顺序/列宽专属恢复按钮固定在底栏左侧（`.display-footer`），右侧为恢复全部默认/完成，窄屏底栏可折行；列顺序/列宽说明使用带 `info` 图标、分点与加粗标签的“操作说明”信息卡（`.display-guide`），快捷键用 `.display-key` 键帽，移除重复的区内标题；恢复类按钮带范围 `title`；点击外部或 Esc 关闭并保留已即时生效的偏好，完成/Esc 关闭后焦点回到触发按钮，点外关闭不抢焦点；偏好读写继续由 `TablePrefsController` 与现有存储键负责。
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

分页与批量条停靠示例：

```tsx
<TablePagination
  page={page}
  totalPages={totalPages}
  label="分页"
  onPageChange={(next) => updateParams({ page: String(next) })}
/>

// 批量条放在 .table-card 内、分页表尾之前；表尾 ref 交给 useStickyFooterHeight
const [setStickyFooterElement, stickyFooterHeight] = useStickyFooterHeight();
const scrollRef = useRef<HTMLElement>(null);
<div className="page" style={{ "--sticky-footer-height": `${stickyFooterHeight}px` }}>
  <div className="table-card domains-table-card">
    <section className="table-scroll domains-table-scroll" ref={scrollRef} tabIndex={0}>
      ...table...
    </section>
    {bulkBar}
    <div className="table-footer domains-table-footer" ref={setStickyFooterElement}>
      <TableScrollbar targetRef={scrollRef} label="横向滚动域名列表" />
      <div className="table-footer-main">...pagination...</div>
    </div>
  </div>
</div>
```

验收时直接量 `<th>` 宽度：拖某列 +40px，只有该列 +40，其他列 delta 为 0；填充列吸收剩余宽度或表格总宽增加。详细分层与档位见 `admin-console-design` 的 `table-capability-layers.md`。

设计实验页：`/design/table-lab`，对比 Cloudflare Kumo 与当前自研组件，以及基础 / 查找 / 操作 / 工作台四档。

## 新增表格/类表格列表前

- 先读 [前端表格设计与开发规范](../../../../../docs/design/frontend-table-design.md) 与 [DESIGN.md](../../../../../DESIGN.md) 表格章节，按项目根 [AGENTS.md](../../../../../AGENTS.md) 的门禁执行。
- 先选定最接近的已验收实现作为参考模板（如 `AccountsPage.tsx` 的账号表与筛选面板/选择列/底部批量条、`AccountImportDialog.tsx` 的 `ImportRawTable`/`RemovedAccountsTable`、`SyncScopeDialog.tsx` 的可排序筛选选择表、`WhoisResultTable.tsx` 页面级结果表与 `WhoisToolPage.tsx` 的显示选项/列宽持久化写法、`WhoisHistoryTable.tsx` 的固定摘要列与 44px 选择/76px 操作粘性列历史表），并在计划/回复中列出参考文件、复用原语与差异；复用本文原语和共享单元格 class（`.account-name-copy`、`.import-cell-text`、`.domain-open`/`.domain-name`、`AccountStatusBadge`、`StatusBadge`、`ProviderBadge`、`WhoisStatusBadge`、`WhoisJobStatusBadge`），不另写一次性表格样式。
- 单元格内容同样纳入验收：默认与最小列宽下长 ID/URL/中文/徽标在内容盒内省略或换行，完整值通过 `title`/展开取得；所有子元素不得越过单元格边界或与相邻列重叠。

## 与 Kumo 的关系

新建 Cloudflare 风格页面优先用 Kumo 组件；表格采用 Kumo Table 外壳 + 本目录的 `ColumnResizer` / `ResizableColgroup`，保留常驻分隔线、精确列宽、键盘和持久化。不要直接把 Kumo 默认 `ResizeHandle` 当作完整方案，它只是悬停可见的视觉把手。决策见 [ADR-0003](../../../../../docs/adr/0003-kumo-first.md)。
