# 可复用表格组件

这里是表格能力分层的原语层，不是一套“全功能表格”。页面按场景组合：

- `ColumnResizer`：表头分隔线拖动、方向键 8px / Shift 32px、Home/End、Enter/双击恢复、Esc 取消；数据表和表格式选择器共用。
- `useColumnOrderDrag`：表头整格拖动调整数据列顺序（横向移动 ≥5px 触发、忽略 `.col-resizer`/`.th-info`/`.th-filter`/表单控件、拖动结束抑制一次 click、Esc/blur/pointercancel 取消、靠近滚动容器边缘自动横滚、返回表头 `data-column-key`/`data-column-dragging`/`data-column-drop` 属性与 `aria-live` 文案）；三张主数据表与表格式选择器共用，触屏不启用。共享 CSS 状态为 `body.col-reordering`、`th[data-column-dragging="true"]`、`th[data-column-drop="before"|"after"]`。
- `RowContextMenu`（[`RowContextMenu.tsx`](RowContextMenu.tsx) + [`../../lib/context-menu.ts`](../../lib/context-menu.ts)）：行/条目的共享右键上下文菜单 portal 组件；复用 `.row-context-menu*` 与 `.is-context-target` 共享样式，提供 `role="menu"`/`menuitem`/`separator`、portal 视口内翻转夹取（`positionContextMenu`）、焦点进入与回焦、方向键/`Home`/`End`/`Enter`/`Space`/`Esc`、点外部/滚动/`resize` 关闭、禁用项可见原因；动作由页面注入并复用既有能力，不新增仅右键可见的操作。域名表参考实现见 [`DomainTable.tsx`](../../components/DomainTable.tsx) 与 [`DomainsPage.tsx`](../../pages/DomainsPage.tsx)。
- `ResizableColgroup`：数据列精确像素宽度 + 无宽度填充列；必须在表头/表体对应放 `FillerHeaderCell` / `FillerBodyCell`；数据表和表格式选择器共用。
- `FillerHeaderCell` / `FillerBodyCell`：无宽度填充列的成对单元格，与固定宽度列配合吸收容器剩余宽度；数据表和表格式选择器共用。
- `table-geometry.ts`：`clampColumnWidth`、`defaultColumnWidths`、`sumColumnWidths`、`tableMinWidth`、`headerFitWidth`。
- `AnchoredPopover`（[`AnchoredPopover.tsx`](../AnchoredPopover.tsx) + [`useAnchoredPopover.ts`](../useAnchoredPopover.ts) + [`popover-position.ts`](../../lib/popover-position.ts) + 可选 [`PopoverResizeHandle.tsx`](../PopoverResizeHandle.tsx)/[`popover-width.ts`](../../lib/popover-width.ts)）：工具栏/页内非模态气泡的共享外壳、定位与关闭 hook（`.popover-panel`/`.popover-arrow`/`.popover-body`）：锚定触发按钮 `ref`、`aria-haspopup="dialog"`、桌面默认宽度上限、水平视口与推开式抽屉边界夹取（右缘停在抽屉左侧并留 12px 间距，必要时左移或收缩宽度）、下方/上方翻转、`<=640px` 相对工具栏卡片两侧 8px、箭头指向按钮中心；仅当 `offsetParent` 是真实定位祖先（非 `body`/`documentElement` 且计算样式非 `static`）时按容器内绝对坐标定位，否则退化为视口 `fixed` 坐标，避免 `.page` 根级挂载时气泡跑到视口外；可选 `resize` 配置在右缘渲染 2px 拖动把手（`role="separator"`、拖动/方向键 8px/Shift 32px/Home/End/Enter/双击恢复/Esc 取消、localStorage 按 key 保存像素宽度、`<=640px` 隐藏），拖动期间不触发外部点击关闭；尺寸/resize/捕获阶段滚动（表格容器横滚跟随锚点）、`ANCHORED_POPOVER_REFRESH_EVENT`（粘顶表头偏移变化）及 `documentElement`/`body` 尺寸变化（筛选 chips、账号作用域条等布局位移）时重定位并保持气泡在视口内；处理面板外 `pointerdown` 与 `Escape` 关闭并向使用方传递 `outside`/`escape` 原因（`defaultPrevented`、输入法组合与焦点在其他 dialog 内时不重复关闭，触发按钮自身点击不触发外部关闭）。参考规范 [锚定气泡面板与可复用三段式](../../../../../docs/design/anchored-popover-panels.md)。
- `FilterConditionsPanel` / `FilterConditionChips` / `lib/filter-conditions.ts`（位于 `apps/web/src/components/table/FilterConditionsPanel.tsx`、`FilterConditionChips.tsx`、`../../lib/filter-conditions.ts`）：通用 Cloudflare 完整版条件筛选原语，不绑定业务字段；`FilterConditionsPanel` 接收 `spec`（`FilterConditionSpec`：fields / fieldMap / maxConditions / operatorLabels）、受控 `draft`、`focusConditionId`、`onChange` / `onApply` / `onClearAll` / `onClose` 与可选 `notice`；固定 560px 宽 `AnchoredPopover` 三段式（标题 + 草稿 ≥2 行 AND/OR 切换、唯一滚动条件区、固定底栏），支持 `text`/`enum` 控件、枚举显式选择、动态选项字段 `allowUnlistedValues` 与 `maxLength`、字段切换重置操作符与值、最多 5 行至少 1 行、草稿/应用分离、composition/Enter、Esc/关闭/点外丢弃草稿与回焦。`FilterConditionChips` 接收通用 `state`、`spec`、`onEdit` / `onRemove` / `onClearAll` 与可选 `showClearAll`；chip 文本编辑与独立 × 移除是两个可聚焦控件。`Chip`（[`../Chip.tsx`](../Chip.tsx)）为工具栏下方字段汇总/搜索 chip 的共享模板（`label：value` + 独立移除按钮）。账号页、域名页与同步范围弹层条件层共用，账号字段配置与 URL/导出适配由 `apps/web/src/lib/account-filters.ts` 负责，同步范围字段配置与本地匹配由 `apps/web/src/lib/sync-scope.ts` 负责（[SPEC-0006](../../../../../docs/specs/0006-sync-scope-selection.md)）；面板挂载在原生 `<dialog>` 内时由宿主在捕获阶段优先处理 Esc 关闭面板并回焦触发按钮，避免同时关闭外层弹窗。详见 [双筛选入口与可复用筛选原语设计](../../../../../docs/design/dual-filter-entry.md)、[账号列表双筛选入口设计](../../../../../docs/design/account-dual-filter-entry.md)、[SPEC-0036](../../../../../docs/specs/0036-dual-filter-entry.md) 与 [SPEC-0038](../../../../../docs/specs/0038-account-dual-filter-entry.md)。
- `ColumnFilterPopover` / `FilterOptionList` / `FilterOptionRow` / `FilterPopoverFooter`：通用 Excel 轻量版列头值筛气泡与值清单原语（桌面锚定；`narrow` 时切换 `FilterBottomSheet` 单字段底部抽屉）。`ColumnFilterPopover` 接受 `fieldKey`、`narrow`、可选 `resize`（宽度配置，由宿主提供持久化键与范围）、`notice`、`loading`/`error`/`onRetry`、`sortable`/`sortOrder`/`onSortChange`（表格排序条）、`exportCount`、`onExportCounts(payload)`/`onExportResults()`（导出菜单；省略时不渲染导出按钮）与 `entityNoun`；桌面默认 320×380px 固定外框、280–720px 可调宽并沿用 `domain-dashboard.filter-popover-width:column` / `domain-dashboard.account-filter-popover-width:column`。`FilterOptionList` 提供可选表格排序条、搜索行内“原序 / 名称 / 计数”选项排序（默认严格保留传入原序，计数不可用时禁用）、批量行（三态全选(N)、反选、重复项、唯一项、ⓘ说明浮层，均只作用于当前搜索可见且未禁用选项）、加载/错误重试/无匹配状态、唯一滚动复选清单与桌面悬停/键盘聚焦“仅看此项”（`0→58px`、6px 间距、180ms ease-out，计数保持可见，reduced-motion 收敛）；窄屏行高 44px，使用 `useSwipeRevealRow` 左滑 84px 揭示裁剪层与 Tab 聚焦自动展开的可访问等价入口。`FilterOptionRow` 复用同一单元格模板，不把快捷按钮嵌套在 `<label>` 中；`FilterPopoverFooter` 左侧“清除筛选”与“导出 N ▾”菜单按钮、右侧“完成”，导出菜单含“导出计数（CSV）”与“导出筛选结果”，已选摘要为 `sr-only` `aria-live`。域名页传入 `entityNoun="域名"`：计数导出前端生成 CSV，筛选结果导出关闭气泡并打开既有导出范围弹层预选 filtered + XLSX；账号页传入 `entityNoun="账号"`：4 列字段为账号/注册商/连接状态/跳过全量，筛选结果直接导出 XLSX。详见 [列头值筛选弹窗原型对齐设计](../../../../../docs/design/filter-popover-prototype-alignment.md) 与 [SPEC-0039](../../../../../docs/specs/0039-filter-popover-prototype-alignment.md)。
- `FilterGroupTabsPanel`（位于 `apps/web/src/components/table/FilterGroupTabsPanel.tsx`）：通用多字段底部抽屉；使用原生 `<dialog>` 模态外壳 `FilterBottomSheet`（遮罩、拖动条、标题与关闭、焦点圈定/回焦、≤800px 全宽贴底、桌面卡片视图 `>=801px` 为 560px 居中贴底、`height: min(660px, calc(100dvh - 24px))`，不再使用 `AnchoredPopover` 或窄屏宽度持久化）、`.import-tabs`/`.import-tab`、`FilterOptionList` 与 `FilterPopoverFooter`。顶部 4 个字段页签带已选计数徽标、`tablist`/`tab`/`tabpanel`、roving `tabIndex` 与方向键/Home/End，≤360px 为 2×2 网格；一次只显示当前字段的排序条/搜索选项排序/批量行/说明/唯一滚动清单，切换页签保留各字段选择与搜索/选项排序并在切回时回顶、重置滑动行；`FilterGroupTab` 支持 `notice`、`sortable`/`sortOrder`/`onSortChange` 并透传到当前字段；底栏固定左侧跨字段“清除筛选”、右侧“导出 N ▾”菜单与“完成”，已选摘要为 `sr-only` `aria-live`。域名页配置 `label="筛选域名"`、`entityNoun="域名"`；账号页配置 `label="筛选账号"`、`entityNoun="账号"`；均传 `onExportCounts`/`onExportResults`。详见 [列头值筛选弹窗原型对齐设计](../../../../../docs/design/filter-popover-prototype-alignment.md) 与 [SPEC-0039](../../../../../docs/specs/0039-filter-popover-prototype-alignment.md)。
- `FilterBottomSheet` / `useSwipeRevealRow` / `FilterSortBar` / `FilterOptionBulkBar` / `FilterHelpPopover` / `FilterExportMenu` / `useFilterPanelOverlays` / `lib/filter-option-utils.ts` / `lib/filter-export.ts`：列头筛选与底部弹窗共享层。`FilterBottomSheet` 基于原生 `<dialog>` `showModal()`，支持可选 `id`、`className`、`initialFocusRef`（缺省聚焦容器，可指定输入框等首焦目标）、`footer`（固定底栏，头尾不随正文滚动）与 `onEscapeRequest`；打开恢复先前焦点，关闭/Esc/遮罩恢复触发按钮；默认 `height: min(660px, calc(100dvh - 24px))`，`className="toolbar-sheet"` 时改为内容自适应高度 `max-height: min(680px, calc(100dvh - 24px))` 且正文内部滚动。`useSwipeRevealRow` 负责窄屏方向锁定（>6px）、指针捕获、最大 84px、半程或速度 `>=0.35px/ms` 吸合与 click 抑制；`FilterOptionBulkBar`/`FilterOptionList`/`FilterSortBar` 提供排序条与批量行；`FilterHelpPopover`/`FilterExportMenu` 由 `useFilterPanelOverlays` 管理互斥、Esc 层级（菜单 → 说明 → 面板）与点外只关内层；`lib/filter-option-utils.ts` 提供过滤/原序·名称·计数排序/重复唯一选择纯函数；`lib/filter-export.ts` 生成带 UTF-8 BOM、CSV 转义与 `domain-dashboard_<source>_counts_<fieldKey>_<YYYYMMDD-HHmmss>.csv` 文件名的计数 CSV 并在浏览器下载。
- **筛选标准套餐（与 skills `admin-console-design` 的 `filter-presets.md` 对齐）**：普通标准默认用 Excel 轻量版（`ColumnFilterPopover`/`FilterGroupTabsPanel` + `FilterOptionList`/`FilterOptionRow` + `FilterPopoverFooter` + `FilterBottomSheet`，即时生效、字段内 OR/字段间 AND、排序/选项排序/重复唯一/说明/导出菜单按能力启用）；双入口高标准用 Cloudflare 完整版 + Excel 轻量版（`FilterConditionsPanel`/`FilterConditionChips` 与 Excel 原语共用 URL/查询层，两层 AND、统一 chips/清除与同字段重叠说明，当前参考 `DomainsPage`/`domain-filters.ts` 与 `AccountsPage`/`account-filters.ts`）；仅 Cloudflare 完整版用于动态多条件表（表头不叠加列头值筛；账号页已于 SPEC-0038 升级为双入口高标准）。
- `TableFooter`（[`TableFooter.tsx`](TableFooter.tsx)）：分页表配套组件，封装 `.table-footer.table-footer-structured.table-footer-sticky`、顶部可选 `scrollbar` 槽位（通常放 `TableScrollbar`）、左侧 `summary` 范围统计、右侧 `pageSize`（每页条数选择）与 `pagination`（通常放 `TablePagination`），并输出 `.table-footer-main` / `.table-footer-actions` 布局；接收 `footerRef` 供 `useStickyFooterHeight` 测量。表卡片必须使用 `overflow: clip` 避免破坏 sticky；页面级分页表统一使用，不再逐页手写 `.table-footer` 结构。组件在表卡片进入最近的纵向滚动容器（弹窗正文 `.modal-body` 等）或页面视口的可吸底区域（底部预留表尾与表头高度）前保持流内 static，之后才追加 `.table-footer-sticky`，避免卡片整块位于可视区下方时 `sticky bottom` 被夹到卡片顶部；`IntersectionObserver` 以最近滚动容器为 root，弹窗 `open` 变化后重新判定，`useStickyFooterHeight` 通过 `MutationObserver` 感知 class 切换更新高度。同步范围选择弹层在弹窗正文滚动容器内吸底使用该组件（弹窗默认 `sticky` 行为；弹窗内由 `.sync-scope-dialog` 清除正文底部内边距并由 `.form-stack` 保留底部间距）；只需流内表尾的内部滚动区可传 `sticky={false}`，弹窗/向导默认不强制吸底（OpenProvider 账单弹窗与 NS 向导候选选择器保留既有流内表尾，暂未改用共享组件）。
- `TablePagination`（[`TablePagination.tsx`](TablePagination.tsx) + [`../../lib/pagination.ts`](../../lib/pagination.ts)）：所有分页列表共用的分页导航（域名、账号、批次历史、批次详情逐域名结果、NS 候选域名、WHOIS 历史与结果表、同步范围选择弹层、OpenProvider 账单弹窗）；上一页/下一页、首页与末页始终可点、中间缺口显示省略号、当前页 `aria-current="page"`；提供“跳至 [输入] / 总页数 页 跳转”，非法/空输入恢复当前页不导航、越界数字夹取到首尾页、仅一页时不显示跳页表单；`disabled` 统一禁用翻页与跳转（如账单加载中）。`buildPaginationItems` 与 `clampPage` 为纯函数并由 `apps/web/test/pagination.test.ts` 覆盖；页面级表尾通过 `TableFooter` 组合，不单独手写底栏。
- `TableScrollbar`（[`TableScrollbar.tsx`](TableScrollbar.tsx)）：吸底表尾顶部的代理横向滚动条原语，接收 `.table-scroll` 的 `scrollRef` 与可访问名称；用 `ResizeObserver` 观察滚动容器与内部 `<table>` 计算 `scrollWidth/clientWidth`，仅在 `scrollWidth - clientWidth > 1` 时显示，并以 `scrollLeft` 双向同步（差值小于 1px 不写回，避免事件回环）。页面把 `<TableScrollbar targetRef={scrollRef} label="..." />` 传给 `TableFooter` 的 `scrollbar` 槽位；现有 `useStickyFooterHeight` 自动把滚动条行高度计入 `--sticky-footer-height`，批量条继续停靠在表尾上方 12px。域名表与账号表隐藏原生横向条（仅 `.domains-table-card .table-scroll` / `.accounts-table-card .table-scroll`）；域名页仅在表格视图渲染该滚动条，卡片视图不渲染且无表格可测，窄屏表格视图仍按溢出显示；注册局查询结果表（`WhoisResultPanel`）在吸底表尾顶部接入同一代理滚动条；其他表格不默认启用。代理轨 `tabIndex=-1`，不增加额外 Tab 停靠，键盘仍经原 `.table-scroll[tabindex="0"]` 横滚；详见 [表格吸底横向滚动条设计](../../../../../docs/design/table-sticky-horizontal-scrollbar.md)。
- `useStickyFooterHeight`（[`../../lib/use-sticky-footer-height.ts`](../../lib/use-sticky-footer-height.ts)）：测量 `position: sticky` 表尾高度并写入页面根 `--sticky-footer-height`（非 sticky 时返回 0），供卡内 `.bulk-bar` 以 `bottom: calc(var(--sticky-footer-height) + 12px)` 停靠在吸底分页表尾上方；把返回的 ref 传给 `TableFooter` 的 `footerRef`，表尾保持 `bottom: 0`，批量条滚动到底部时在 `.table-card` 流内归位于表尾上方；表尾内 `TableScrollbar` 显隐带来的高度变化同样纳入测量。详见 [表格分页与底部批量条停靠设计](../../../../../docs/design/table-pagination-bottom-dock.md)。
- 选择停靠条（`.bulk-bar`）：存在已选条目时除清除选择与业务批量动作外，提供次按钮“反选当前页（N）”（`Icon name="swap"`，置于清除选择旁）。N 为当前页可选项数；点击只切换当前页可选项的勾选状态，其他页与筛选外已选保持不变，摘要与后续批量动作集合同步更新；当前页无可选项或操作进行中禁用并给出可见原因。共享纯函数 [`invertSelectionIds`](../../lib/selection.ts) 负责集合反选，不新增一次性表格样式。
- `useStickyTableHead`（[`../../lib/use-sticky-table-head.ts`](../../lib/use-sticky-table-head.ts)）：页面级宽表（域名列表、账号列表）吸顶表头与滚动联动；导出纯函数 `computeStickyTableHeadOffset({ stickyTop, scrollTop, scrollBottom, headerHeight })` 计算回退路径的 `translateY` 平移量并在表格末尾夹取（浮点不取整），以及 `supportsSingleAxisScrollContainers(css?)` 检测 Chromium 156+ 单轴滚动容器（`named-feature(single-axis-scroll-container)`，无参调用时追加 `overflow: auto clip` 计算值探针）。支持时为 `.table-scroll` 写 `data-sticky-head="native"`，用 `ResizeObserver`（dock、window resize）更新 `--table-sticky-head-top`，由原生 `position: sticky` 吸顶且不监听 `scroll`；不支持时写 `data-sticky-head="fallback"`，回退监听页面 `scroll`/`resize` 与 `ResizeObserver`（`.table-scroll`、dock、内部 `<table>`、`.page`、`documentElement`），在布局变化时缓存几何、滚动回调只读 `window.scrollY` 并写 `--table-sticky-head-offset`；两种模式在偏移/高度变化时派发 `ANCHORED_POPOVER_REFRESH_EVENT`；保持单一原生 `<table>` 与原生横向滚动，不克隆表头；返回 `stickyDockRef`（挂到 `.table-toolbar-dock`）、`tableScrollRef`（传给 `TableScrollbar` 的 `targetRef`）与 `setTableScrollElement`（传给表格滚动容器的 `ref`）；仅在页面启用条件满足且桌面 ≥801px 时生效（域名页卡片视图与 ≤800px 窄屏表格视图、账号页 ≤800px 横滚表格均不吸顶），禁用时清理 `data-sticky-head`、两种变量与监听。详见 [域名列表吸顶工具栏与表头设计](../../../../../docs/design/domain-list-sticky-header.md)、[账号列表吸顶工具栏与表头设计](../../../../../docs/design/account-list-sticky-header.md)、[SPEC-0040](../../../../../docs/specs/0040-domain-list-sticky-header.md) 与 [SPEC-0042](../../../../../docs/specs/0042-account-list-sticky-header.md)。
- `ViewModeToggle` / `useViewMode` / `view-mode.ts`（[`ViewModeToggle.tsx`](ViewModeToggle.tsx)、[`../../lib/use-view-mode.ts`](../../lib/use-view-mode.ts)、[`../../lib/view-mode.ts`](../../lib/view-mode.ts)）：共享的表格/卡片两态视图切换控件与断点默认 + 手动持久化 hook。`ViewModeToggle` 使用 `fieldset` 分组（可访问名“列表视图”）、两个原生按钮“表格视图/卡片视图”（`table`/`layoutGrid` 图标 + 完整文字，`aria-pressed` 反映当前态，键盘 Tab/Enter/Space 可达），不新增私有选中样式；`resolveListViewMode` 在无合法显式偏好时按断点默认（`≤800px` 卡片、`>800px` 表格），手动选择通过 `writeStoredListViewMode` 写入 `localStorage`（当前域名页键 `domain-dashboard.domains-view-mode.v1`），刷新与跨断点优先于断点，非法值与读写异常回退断点默认、不阻塞页面；`useViewMode` 返回 `viewMode`/`setViewMode`/`isNarrow`/`hasExplicitPreference`。域名页以 `DomainTable` 的 `viewMode` 只挂载一种视图 DOM，卡片视图复用 `.domain-card*` 模板与 `.domain-card-fields` 键值字段，响应式网格、顶部 `.domain-cards-controls` 排序下拉/选择本页全部、列筛选/显示选项等价入口与状态保持见 [域名列表视图切换设计](../../../../../docs/design/domain-view-switch.md) 与 [SPEC-0048](../../../../../docs/specs/0048-domain-view-switch.md)；域名页工具栏全宽度保持紧凑单行（分类下拉 + 搜索 + 右对齐“更多”）：桌面 >800px 保留内联搜索，≤800px 收为 `.search-trigger` 图标按钮并打开 `FilterBottomSheet` 搜索弹窗；条件筛选、列筛选（窄屏或卡片视图可用时）、显示选项、按清单勾选与 `ViewModeToggle` 统一收进 `ToolbarMoreSheet` 弹窗。
- `ToolbarMoreSheet`（[`ToolbarMoreSheet.tsx`](ToolbarMoreSheet.tsx)）：共享的“更多操作”底部弹窗，复用 `FilterBottomSheet`（`className="toolbar-sheet"`，桌面 ≥801px 为 560px 居中贴底，窄屏全宽贴底，内容自适应高度并在超限时正文内滚）。触发按钮 `.toolbar-more-trigger` 常驻单行工具栏并右对齐，`aria-label` 可含生效筛选数，`aria-haspopup="dialog"`/`aria-expanded`/`aria-controls`；弹窗含摘要、可选附加区（如列表视图切换）、`ToolbarMoreSheetItem` 动作列表（图标/标题/描述/计数徽标/可访问名）与关闭按钮；动作项与桌面/既有入口同源，选中后先关闭弹窗再由宿主打开对应面板/抽屉/弹窗（`FilterConditionsPanel` 锚定“更多”按钮、`FilterGroupTabsPanel`、`DisplayPanel`、粘贴/导入弹窗），Esc/遮罩/关闭恢复“更多”按钮焦点。当前域名页用于收纳条件筛选、列筛选、显示选项、按清单勾选与视图切换。
- `DisplayPanel`（位于 `apps/web/src/components/DisplayPanel.tsx`）：三张主表共用的“显示选项”非模态气泡面板；用 `AnchoredPopover`（360px）锚定“显示选项”触发按钮并渲染 `.popover-arrow` 指向箭头；按“显示列 / 列顺序 / 列宽”三页签分组，默认“显示列”；标题、页签与底栏固定，仅当前页签 `.popover-body` 纵向滚动；列顺序/列宽专属恢复按钮固定在底栏左侧（`.display-footer`），右侧为恢复全部默认/完成，窄屏底栏可折行；列顺序/列宽说明使用带 `info` 图标、分点与加粗标签的“操作说明”信息卡（`.display-guide`），快捷键用 `.display-key` 键帽，移除重复的区内标题；恢复类按钮带范围 `title`；点击外部或 Esc 关闭并保留已即时生效的偏好，完成/Esc 关闭后焦点回到触发按钮，点外关闭不抢焦点；偏好读写继续由 `TablePrefsController` 与现有存储键负责。
- `.data-table`：页面表格的统一视觉基线（表头 40px、行 44px、发丝分隔、选中态）；原生数据表和表格式选择器都复用它，不另写一套行列表样式。
- `AccountStatusCell`（[`../AccountStatusCell.tsx`](../AccountStatusCell.tsx)）：账号表连接状态单元格的统一内容模板；静态状态复用 `AccountStatusBadge`，测试中/排队中/同步中复用 `.testing` 与 `syncItemShortLabel`/`syncItemPhaseLabel` 并提供 `title`，不新增样式。账号列表页与同步范围弹层等账号表体共用；账号页排序使用 [`../../lib/account-table-sort.ts`](../../lib/account-table-sort.ts) 的 `resolveAccountRowStatus` / `sortAccountTableRows`，按展示状态及“测试中/同步中 → 排队中 → 正常 → 认证失败 → 需要处理 → 未检查”排序（降序反转），静态展示状态名次来自共享 `ACCOUNT_DISPLAY_STATUS_RANK`。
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
// 批量条放在 .table-card 内、TableFooter 之前；footerRef 交给 useStickyFooterHeight
const [setStickyFooterElement, stickyFooterHeight] = useStickyFooterHeight();
const scrollRef = useRef<HTMLElement>(null);
<div className="page" style={{ "--sticky-footer-height": `${stickyFooterHeight}px` }}>
  <div className="table-card domains-table-card">
    <section className="table-scroll domains-table-scroll" ref={scrollRef} tabIndex={0}>
      ...table...
    </section>
    {bulkBar}
    <TableFooter
      className="domains-table-footer"
      footerRef={setStickyFooterElement}
      scrollbar={<TableScrollbar targetRef={scrollRef} label="横向滚动域名列表" />}
      summary={`第 ${start + 1}–${Math.min(start + pageSize, total)} 条，共 ${total} 条`}
      pageSize={{
        value: pageSize,
        options: LIST_PAGE_SIZE_OPTIONS,
        onChange: (size) => updateParams({ pageSize: String(size), page: "1" }),
      }}
      pagination={
        <TablePagination
          page={page}
          totalPages={totalPages}
          label="分页"
          onPageChange={(next) => updateParams({ page: String(next) })}
        />
      }
    />
  </div>
</div>
```

验收时直接量 `<th>` 宽度：拖某列 +40px，只有该列 +40，其他列 delta 为 0；填充列吸收剩余宽度或表格总宽增加。详细分层与档位见 `admin-console-design` 的 `table-capability-layers.md`。

设计实验页：`/design/table-lab`，对比 Cloudflare Kumo 与当前自研组件，以及基础 / 查找 / 操作 / 工作台四档。

## 新增表格/类表格列表前

- 先读 [前端表格设计与开发规范](../../../../../docs/design/frontend-table-design.md) 与 [DESIGN.md](../../../../../DESIGN.md) 表格章节，按项目根 [AGENTS.md](../../../../../AGENTS.md) 的门禁执行。
- 先选定最接近的已验收实现作为参考模板（如 `AccountsPage.tsx` 的账号表与筛选面板/选择列/底部批量条、`DomainsPage.tsx`/`DomainTable.tsx` 的域名表与视图切换/卡片模板、`AccountImportDialog.tsx` 的 `ImportRawTable`/`RemovedAccountsTable`、`SyncScopeDialog.tsx` 的可排序筛选选择表、`WhoisResultPanel.tsx`/`WhoisResultTable.tsx` 的 Excel 轻量版列头值筛（状态/来源 `ColumnFilterPopover` 与窄屏 `FilterGroupTabsPanel` + chips/清除）、分页表尾、选择批量与列显隐/顺序/列宽持久化页面级结果表、`WhoisHistoryTable.tsx` 的固定摘要列与 44px 选择/76px 操作粘性列历史表），并在计划/回复中列出参考文件、复用原语与差异；复用本文原语和共享单元格 class/组件（`.account-name-copy`、`.import-cell-text`、`.domain-open`/`.domain-name`、`AccountStatusBadge`/`AccountStatusCell`、`StatusBadge`、`ProviderBadge`、`WhoisStatusBadge`、`WhoisJobStatusBadge`），不另写一次性表格样式。
- 页面级分页表统一使用 `TableFooter` 包裹 `TablePagination`、每页条数与范围统计，并保持 `.table-card` 为 `overflow: clip`；不得再新增手写 `.table-footer` 结构的页面。弹窗/向导内部滚动区默认不强制吸底；长表弹窗需要分页常驻时复用同一 `TableFooter`（以内部滚动容器为吸底判定 root，同步范围选择弹层已按该方式接入本地分页），仅需流内表尾的内部滚动区可传 `sticky={false}`。
- 单元格内容同样纳入验收：默认与最小列宽下长 ID/URL/中文/徽标在内容盒内省略或换行，完整值通过 `title`/展开取得；所有子元素不得越过单元格边界或与相邻列重叠。

## 与 Kumo 的关系

新建 Cloudflare 风格页面优先用 Kumo 组件；表格采用 Kumo Table 外壳 + 本目录的 `ColumnResizer` / `ResizableColgroup`，保留常驻分隔线、精确列宽、键盘和持久化。不要直接把 Kumo 默认 `ResizeHandle` 当作完整方案，它只是悬停可见的视觉把手。决策见 [ADR-0003](../../../../../docs/adr/0003-kumo-first.md)。
