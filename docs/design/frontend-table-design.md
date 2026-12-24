# 前端表格设计与开发规范

- 状态：Accepted，2026-12-15
- 适用范围：本项目所有前台/后台页面中的表格、类表格列表、导入预览、选择器列表与弹窗子表，包括原生 `<table>`、列宽调整、选择与批量、操作列、状态徽标、空态、加载态与错误态。
- 关联：[设计令牌与组件规则](../../DESIGN.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[表格列顺序调整](column-order-drag.md)、[账号配置同步与移除账号设计](account-config-sync.md)

## 基本原则

- **参考实现优先**：新增或修改任何表格/类表格列表前，先在项目内找到最接近的已验收高质量实现，直接以其结构、class、单元格模板、列宽协议与交互为模板复用，再按业务改字段；不只读规则后凭印象重写。
- **先复用，再演进**：同一区域已有可复用表格原语、列模板或单元格模板时不新写近似实现；现有能力确实不足时先补共享层，并同步更新本规范、表格组件 README 与 `DESIGN.md`。
- **局部子表同样适用**：弹窗内、抽屉内或配置区中的小表格也必须使用同一套表格协议，不因“只是一张小表”降低要求。
- **不以测试/构建代替验收**：`pnpm check` 与 `pnpm build` 通过只证明类型、单测与构建；表格视觉与布局必须按本文验收项实际量测并查看截图。

## 项目内参考实现

| 场景 | 参考实现 | 复用的共享能力 |
|---|---|---|
| 主数据列表/账号表 | [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) | `ACCOUNT_TABLE_COLUMNS`（含可选资料列 `loginName`/`email`/`name`/`externalId`，默认显示：160/220/152/140px，最小 140/184/128/120px）、`useAccountTablePrefs`、`ResizableColgroup`(含 44px 前导选择列)、`ColumnResizer`、`useColumnOrderDrag`、填充列、`.col-check`、`.account-name-copy`、`.truncate`、`.mono`、`.subtle`（资料 `config` 来源浅色与来源提示，复用共享工具类，不新增私有样式）、`AccountStatusBadge`、`ProviderBadge`、`.bulk-bar`/`.page-with-bulk`、`.filter-condition-*`/`.chips-row`、工具栏导出 `SplitButton`（默认 XLSX，菜单 CSV，按当前筛选/排序导出全部匹配账号） |
| CSV 原始预览/导入表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `ImportRawTable` | `csvColumns`、`useColumnWidths("account-import-dialog:${file.name}")`、`tableMinWidth`、`.th-label`、`.col-check`/`.col-actions` 粘性列、`.import-cell-text` |
| 弹窗待移除账号子表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `RemovedAccountsTable` | `REMOVED_ACCOUNT_COLUMNS`、`useColumnWidths("account-import-dialog:removed-accounts")`、`.account-name-copy`、`AccountStatusBadge`、`ProviderBadge`、同一套列宽与填充列协议 |
| 同步范围弹层账号表 | [`SyncScopeDialog.tsx`](../../apps/web/src/components/SyncScopeDialog.tsx) | `SYNC_SCOPE_COLUMNS`、`useColumnWidths("sync-scope-dialog:accounts")`、`ResizableColgroup`、`ColumnResizer`、填充列、44px `.col-check` 粘性选择列、`.account-name-copy`、`.expiry-cell`/`.expiry-relative`、`AccountStatusBadge`、`ProviderBadge`、`.th-head`/`.th-sort` 排序表头、`.toolbar/.search-field/.select` 筛选工具条；无操作列与列顺序，窄容器只在 `.table-scroll` 内横向滚动 |
| WHOIS 工具页结果表 | [`WhoisResultTable.tsx`](../../apps/web/src/components/WhoisResultTable.tsx)（页面 [`WhoisToolPage.tsx`](../../apps/web/src/pages/WhoisToolPage.tsx)） | `WHOIS_RESULT_COLUMNS`、`WHOIS_OPTIONAL_COLUMNS`、`useWhoisResultTablePrefs`、`DisplayPanel`、`ResizableColgroup`、`ColumnResizer`、`useColumnOrderDrag`、填充列、`WhoisStatusBadge`、`.import-cell-text`、`.domain-open`/`.domain-name`、无选择列/操作列且支持列显隐/顺序/列宽持久化的页面表格 |
| WHOIS 查询历史列表 | [`WhoisHistoryTable.tsx`](../../apps/web/src/components/WhoisHistoryTable.tsx)（页面 [`WhoisToolPage.tsx`](../../apps/web/src/pages/WhoisToolPage.tsx) 的 [`WhoisHistoryPanel.tsx`](../../apps/web/src/components/WhoisHistoryPanel.tsx)） | `WHOIS_HISTORY_COLUMNS`、`useColumnWidths`、`ResizableColgroup`（44px 前导选择列 + 76px 粘右操作列）、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`、`.col-check`/`.col-actions` 粘性列、`WhoisJobStatusBadge`、`.import-cell-text`；摘要列固定不提供 DisplayPanel，列宽按列 id 持久化 |
| 行/条目右键上下文菜单 | [`RowContextMenu.tsx`](../../apps/web/src/components/table/RowContextMenu.tsx)（域名表 [`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx)、页面 [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)） | `RowContextMenu`、`positionContextMenu`、`.row-context-menu*`、`.is-context-target`；`role="menu"`/`menuitem`/`separator`、键盘 `ContextMenu`/`Shift+F10`、禁用原因、portal 视口内翻转；动作复用既有能力 |
| 域名数据表/选择器 | [`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 与名称服务器向导/批次页面 | `.data-table`、精确列宽、填充列、粘性选择/操作列、`useColumnOrderDrag`、列显隐与列顺序偏好、表格状态组件 |
| 分页与批量条停靠 | [`TablePagination.tsx`](../../apps/web/src/components/table/TablePagination.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) | `pagination.ts` 页码项算法、`.pagination`/`.page-btn`/`.pagination-jump`、`.table-card .bulk-bar` 卡内 sticky、`useStickyFooterHeight` 写入 `--sticky-footer-height`、`.page-with-bulk`；详见 [表格分页与底部批量条停靠设计](table-pagination-bottom-dock.md) |
| 吸底横向滚动条 | [`TableScrollbar.tsx`](../../apps/web/src/components/table/TableScrollbar.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) | `.table-scroll` 的 `scrollRef`、`TableScrollbar`、`.table-footer-main`、吸底表尾顶部滚动条行、`useStickyFooterHeight` 一并计入高度；详见 [表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md) |
| 域名列头多选筛选 | [`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx)（表头）、[`ColumnFilterPopover.tsx`](../../apps/web/src/components/table/ColumnFilterPopover.tsx)、[`FilterOptionList.tsx`](../../apps/web/src/components/table/FilterOptionList.tsx)、[`FilterOptionRow.tsx`](../../apps/web/src/components/table/FilterOptionRow.tsx)、[`FilterPopoverFooter.tsx`](../../apps/web/src/components/table/FilterPopoverFooter.tsx)、[`FilterGroupTabsPanel.tsx`](../../apps/web/src/components/table/FilterGroupTabsPanel.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) | `AnchoredPopover`（列头默认 320px / 窄屏面板默认 520px，可选 `resize` 宽度调整并持久化：列头 280–720px、窄屏 360–760px，`PopoverResizeHandle`/`popover-width.ts`）、统一固定高度 380px（视口不足夹取）、`.popover-panel`/`.popover-body`/`.panel-actions`、`.th-filter` 32px 漏斗按钮、`.filter-option-actions`/`.filter-option-action*` 两列图标化操作栏、`.filter-option-row`/`.filter-option-only` 复选值清单与行内推开计数“仅看此项”（不隐藏计数、reduced-motion 收敛、触屏不常显）、`.filter-group-tabs`/`.filter-group-tabpanel` 字段页签、`.filter-popover-footer` 底栏（左下角清除筛选 + 右侧导出 N/完成）、字段汇总 `.chip`、`aria-pressed`/`aria-expanded` 激活态；通用气泡支持可选导出/重叠说明/宿主宽度配置（`ColumnFilterPopover`/`FilterPopoverFooter`/`FilterGroupTabsPanel`）；即时生效与 `GET /domains/facets` 计数口径见 [域名列表列头多选筛选设计](domain-column-filters.md)、[域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md) 与 [SPEC-0031](../specs/0031-filter-popover-fixed-frame.md) |
| 账号条件筛选（Cloudflare 完整版） | [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`FilterConditionsPanel.tsx`](../../apps/web/src/components/table/FilterConditionsPanel.tsx)、[`FilterConditionChips.tsx`](../../apps/web/src/components/table/FilterConditionChips.tsx)、[`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx) | 复用 `AnchoredPopover`（默认 560px 固定宽三段式：固定标题/AND-OR 切换、唯一滚动 `.popover-body` 条件区、固定 `.panel-actions` 底栏）、`.filter-condition-*`（桌面 `120px 120px minmax(160px,1fr) 32px` 条件行、≤640px 两行网格）、`.filter-condition-chip` chips；草稿/应用分离、枚举显式选择、最多 5 条至少 1 行、chips 编辑/移除/清除全部、URL `condition`/`match` 与旧单值兼容、焦点/Esc/点外/回焦；账号表本体 `.data-table` 与选择/批量/分页协议不改；详见 [账号页 Cloudflare 风格条件筛选设计](account-cloudflare-filters.md) 与 [SPEC-0034](../specs/0034-account-cloudflare-filters.md) |
| 域名双筛选入口（双入口高标准） | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`domain-filters.ts`](../../apps/web/src/lib/domain-filters.ts)、[`FilterConditionsPanel.tsx`](../../apps/web/src/components/table/FilterConditionsPanel.tsx)、[`FilterConditionChips.tsx`](../../apps/web/src/components/table/FilterConditionChips.tsx)、[`ColumnFilterPopover.tsx`](../../apps/web/src/components/table/ColumnFilterPopover.tsx)、[`FilterGroupTabsPanel.tsx`](../../apps/web/src/components/table/FilterGroupTabsPanel.tsx) | 保留 Excel 列头层作为普通标准默认入口；工具栏增加 Cloudflare 条件层（“条件筛选”按钮带计数 + 560px 通用三段式面板 + `.filter-condition-*` 条件行/chips），字段为域名文本/域名状态/账号状态/注册商/账号/到期时间；两层按 AND 叠加、统一 chips/清除与同字段重叠说明（`.filter-layer-note`），URL/API 增加重复 `condition` 与 `match`（严格校验，列表/分面/统计/筛选导出/仅看已选共享）；窄屏“条件筛选”与“列筛选”双入口；通用 `FilterConditionSpec`/共享条件核心由账号与域名共用；详见 [双筛选入口与可复用筛选原语设计](dual-filter-entry.md) 与 [SPEC-0036](../specs/0036-dual-filter-entry.md) |

共享原语正本位于 `apps/web/src/components/table/`，样式基线位于 `apps/web/src/styles.css` 的 `.data-table`、`.col-check`、`.col-actions`、`.col-filler`、`.th-label`、`.col-resizer` 规则；组件用法见 [`apps/web/src/components/table/README.md`](../../apps/web/src/components/table/README.md)。

## 强制复用清单

- 表格主体必须使用 `.data-table` 与 `table-layout: fixed`；表头与表体必须配对使用 `FillerHeaderCell` / `FillerBodyCell`。
- 列宽必须使用 `ResizableColgroup`、`ColumnResizer`、`useColumnWidths`、`tableMinWidth`；列宽按列 id 持久化，不按位置索引保存。
- 列顺序必须使用 `table-prefs` 的 `columnOrder`（全部数据列按列 id 排序）与共享 `useColumnOrderDrag`；表头整格拖动按列 id 更新顺序，不新增自定义拖拽实现或私有状态样式；选择、操作与填充列固定不参与；顺序与列宽、显隐分开重置与持久化。
- 显示选项使用共享 `DisplayPanel`，按“显示列 / 列顺序 / 列宽”三页签分组，默认“显示列”；标题、页签与底栏固定，仅当前页签内容区纵向滚动；气泡通过共享 `AnchoredPopover`（`useAnchoredPopover`）锚定“显示选项”触发按钮并带指向箭头，自动水平限制在视口与推开式抽屉左侧的主内容区内（必要时左移，不覆盖也不被抽屉遮挡）并在下方空间不足时翻到按钮上方；页签专属恢复按钮固定在底栏左侧，恢复全部默认/完成在底栏右侧；不为列显隐、列顺序或恢复默认另写独立入口或弹层，不恢复已移除的密度、表头分隔模式、逐列数值、±8 或自适应列宽。
- 行/条目右键上下文菜单（推荐，采用时统一协议）：使用共享 `RowContextMenu` 与 `positionContextMenu`，在桌面行/条目上右键或聚焦行内控件后按 `ContextMenu`/`Shift+F10` 打开；目标行用 `.is-context-target` 高亮，菜单使用 `.row-context-menu*` 共享样式与 `role="menu"`/`menuitem`/`separator`，动作集、权限与禁用原因（如“只读账号”）复用可见行操作/“更多”入口，不新增仅右键可见的能力；输入框、链接、表单控件与选中文本保留原生菜单，窄屏卡片不启用；关闭/滚动/resize/外部点击关闭并回焦，菜单在视口内翻转夹取且不改变行高/列宽/滚动/勾选。
- 工具栏筛选面板（账号页“筛选”与域名页“条件筛选”的通用 Cloudflare 完整版草稿/应用面板，以及域名 Excel 轻量版列头/窄屏字段页签即时筛选面板）与显示选项共用 `AnchoredPopover` 三段式气泡外壳：条件面板固定 560px、标题“筛选账号”/“条件筛选”（草稿 ≥2 行显示 AND/OR 切换）、唯一滚动 `.popover-body` 条件区、固定 `.panel-actions` 底栏；Excel 列头/分组筛选以图标化操作栏或字段页签替代标题；共享 `.popover-panel`/`.popover-arrow`、几何规则（触发按钮 `ref`+`aria-haspopup="dialog"`、桌面宽度上限：通用条件面板 560px/列头筛选 320px/显示选项 360px/窄屏字段页签 520px、视口与推开式抽屉边界夹取、上下翻转、<=640px 相对工具栏卡片 8px、文档/正文尺寸变化重定位）与关闭规则（点击面板外或按 Esc 关闭；条件层取消/关闭/点外/Esc 丢弃草稿并回焦触发按钮，显示选项与 Excel 列头/窄屏筛选即时生效、保留已生效状态，Esc/完成回焦触发按钮、点外不抢焦点）。条件面板窄屏同一面板条件行两行布局，不使用原生 `<dialog>` 底部抽屉或左滑；参考实现 `FilterConditionsPanel.tsx` / `DisplayPanel.tsx` / `FilterGroupTabsPanel.tsx`，通用规范见 [锚定气泡面板与可复用三段式设计](anchored-popover-panels.md) 与 [SPEC-0017](../specs/0017-anchored-popover-panels.md)，账号筛选见 [SPEC-0034](../specs/0034-account-cloudflare-filters.md)，域名双入口见 [SPEC-0036](../specs/0036-dual-filter-entry.md)。
- 域名列表列头多选筛选复用共享 `ColumnFilterPopover` / `FilterOptionList` / `FilterPopoverFooter` 与 `AnchoredPopover`（列头默认 320px、窄屏字段页签面板默认 520px，支持拖动/键盘调整宽度并持久化 280–720 / 360–760px，统一固定高度 380px 并在视口不足时夹取）：列头漏斗 `.th-filter` 为独立 32px 按钮并设置 `aria-label`/`aria-haspopup="dialog"`/`aria-expanded`/`aria-pressed`，激活时高亮并由工具栏下方字段汇总 chip 显示可读状态；当前提供 4 个字段（域名状态/账号状态/注册商/账号）；到期列无漏斗与分组入口，保留排序及兼容用 `expiry` URL/API 过滤与可移除“到期时间”chip；排序、状态帮助、漏斗与列宽把手互不重叠，`useColumnOrderDrag` 忽略 `.th-filter`；顶部图标化分段操作栏（两列：三态“全选(N)”checkbox、`swap` 反选）、始终显示且清除回焦的值搜索、只作用于当前可见选项的批量动作、行悬停/键盘聚焦在行内展开“仅看此项”并将计数向左推开且保持计数可见（0→58px、6px 间距、180ms ease-out、reduced-motion 收敛、触屏不常显）、唯一滚动复选值清单与出现次数、加载/错误重试/无匹配状态以及固定底栏复用 `.popover-panel` 三段式；底栏左下角“清除筛选”（只清当前字段/窄屏清全部字段，保持面板打开）、右侧带 `fileDown` 图标的“导出 N”（当前筛选结果总数；点击关闭气泡并以筛选范围 + XLSX 打开既有导出范围弹层）与主按钮“完成”，已选摘要仅作 `sr-only` `aria-live` 播报；窄屏顶部为 4 个带已选计数徽标的字段页签（方向键/Home/End，≤360px 2×2 网格），一次只显示当前字段的全选/反选操作栏 + 搜索 + 唯一滚动清单；列头与窄屏面板共用 `FilterOptionList`，批量/清除/“仅看此项”一次规范化写入 URL 并保持面板与焦点；勾选/清除即时写入重复 URL 参数，同字段多选 OR、字段间 AND；计数口径由 `GET /domains/facets` 提供，失败不显示假计数。详见 [域名列表列头多选筛选设计](domain-column-filters.md)、[域名筛选器统一搜索与全选/反选设计](domain-filter-search-bulk.md)、[域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md) 与 [SPEC-0031](../specs/0031-filter-popover-fixed-frame.md)。
- 所有分页列表复用共享 `TablePagination`（[`TablePagination.tsx`](../../apps/web/src/components/table/TablePagination.tsx) + `lib/pagination.ts`）：上一页/下一页、首页与末页始终可点、中间被跳过的页码区间用省略号、当前页附近保留连续页码；提供“跳至 [输入] / 总页数 页 跳转”，非法/空输入恢复当前页不导航，数字越界夹取到首尾页，仅一页时不显示跳页表单；`aria-current="page"` 标记当前页，禁用态统一由 `disabled` 控制；禁止在各页面复制 5 页窗口算法。
- 批量条停靠在吸底分页表尾上方：域名页与账号页的 `.bulk-bar` 位于 `.table-card` 内、`.table-footer` 之前，使用卡内 sticky（`bottom: calc(var(--sticky-footer-height) + 12px)`）；吸底表尾保持 `position: sticky; bottom: 0`，不再因 `.page-with-bulk` 设置更大的 `bottom` 而离开视口底部；`useStickyFooterHeight` 用 `ResizeObserver` + `resize` 测量 sticky 表尾高度并写入页面根 `--sticky-footer-height`（非 sticky 表尾计 0）；表卡片使用 `overflow: clip` 而非会产生滚动容器的 `hidden`；批量条在长表滚动时悬浮于表尾上方，滚动到卡片/页面底部时在流内归位到表尾上方且不遮挡最后一行，短表与窄屏不重叠；无表格状态回退为页面级 fixed 批量条；页面无横向溢出。详见 [表格分页与底部批量条停靠设计](table-pagination-bottom-dock.md)。
- 吸底横向滚动条复用共享 `TableScrollbar`：域名表与账号表有吸底表尾且列数多，将 `<TableScrollbar targetRef={scrollRef} label="..." />` 放到 `.table-footer` 内原底栏内容之前，原内容用 `.table-footer-main` 包裹；仅当 `scrollWidth - clientWidth > 1` 时显示并与 `.table-scroll` 双向同步 `scrollLeft`，≤800px 域名页卡片视图/无溢出自动隐藏且不占高度；只隐藏这两张主表的原生横向条，不改 `.table-scroll` 的 `overflow-x: auto`、`tabIndex={0}` 与键盘/触屏横滚；表尾高度包含滚动条行，批量条与 toast 偏移同步；其他表格与弹窗子表未接入前不默认启用。详见 [表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md)。
- 显示选项的列顺序/列宽说明统一使用 `DisplayPanel` 内的共享“操作说明”信息卡（`info` 图标 + 分点 + 加粗要点标签；快捷键用键帽样式），不与页签同名标题重复；恢复按钮通过说明卡与 `title` 明确仅恢复当前项或全部重置的范围；非模态下支持点击面板外与 Esc 关闭，不新增遮罩或焦点陷阱。
- 选择列固定 44px、粘左（`.col-check`）；操作列固定宽度、粘右（`.col-actions`）；两者背景不透明并跟随 hover/selected。
- 单元格模板优先复用现有 class/组件：身份名称与稳定 ID 用 `.account-name-copy` 并以省略号截断、保留 `title`；被截断的次要文本用 `.import-cell-text` 并保留 `title`；账号状态用 `AccountStatusBadge`，域名状态用 `StatusBadge`，注册商用 `ProviderBadge`。
- 列配置集中维护在 `apps/web/src/lib/table-prefs.ts`（静态列）或 `apps/web/src/lib/csv-columns.ts`（动态 CSV 列）；默认宽度与最小值必须能完整容纳最终渲染的表头文案（含动态后缀）并留出左右内边距、排序/状态帮助/筛选漏斗（32px）命中区与列宽把手安全区；已存列宽低于新最小值时按 `clampColumnWidth` 自动夹取。
- 禁止新增一次性表格 CSS、私有 `min-width` 规则、裸 `<table>` 近似实现或只服务单个弹窗的 `.xxx-table` 样式；需要扩展样式或交互时先扩共享层并更新组件说明。

## 设计与实现步骤

- **动手前先列出参考实现清单**：在计划、设计说明或回复中写明参考实现文件/组件、要复用的共享原语与单元格模板、与参考实现的必要差异及验收项；没有这份清单不进入实现，也不编写新样式。
- **先定数据与交互规格**：在功能设计文档中写清一行代表什么、稳定 ID、主任务、列顺序与固定列、选择范围（当前筛选/全部待移除等）、搜索/筛选/排序/分页与选择保留策略、默认/最小列宽、空态/加载/错误态、行操作与失败重试、确认快照与不可逆后果。
- **列宽与单元格**：
  - 静态列使用 `ColumnWidthSpec`（key/label/width/min/max）并集中声明；默认/最小宽度对齐 `headerFitWidth` 的要求，不靠缩小表头容器硬塞。
  - 身份列可上下显示名称与稳定 ID，其余业务字段一字段一格；不把来源、状态、注册商等多个独立字段混进同一格。
  - 长 ID、连续 URL、长中文、长徽标必须在单元格内容盒内单行省略或换行，完整值通过 `title`、展开或详情入口取得。
- **交互与状态**：行操作常驻，不只 hover 可见；选择用原生 checkbox 与 `indeterminate`；批量/移除操作目标在确认前冻结为快照；部分成功/失败保留可重试状态，错误给出可行动原因；弹窗内确认视图不叠弹窗。
- **窄容器**：表格只在自身 `.table-scroll` 容器内横向滚动，不撑宽页面；容器宽度切换卡片或收纳时保留搜索、选择、排序与行操作的等价入口（按 `adaptive-responsive-guide` 与 `DESIGN.md` 规则执行）。

## 交付验收（必须逐项记录）

- **自动化门禁**：`pnpm check` 通过；`pnpm build` 通过并满足首屏预算（`apps/web/scripts/check-budget.mjs`）。
- **实际入口走查**：在用户实际入口（默认 `http://127.0.0.1:8765/`）加载最新构建，在 1280 与更宽视口检查本次表格所在页面/弹窗；等待弹窗/抽屉过渡动画结束后再量测。
- **列宽与表头**：
  - 直接量 `<th>` 渲染宽度与默认/持久化值一致（误差 ≤1px）；容器更宽时由填充列吸收，不拉伸数据列。
  - 每个可调列表头文案矩形与列宽把手矩形不相交（重叠量为 0），文案不溢出内容盒；表头保留完整 `title`。
  - 拖拽与键盘（方向键 8px、Shift 32px、Home/End、Enter/双击恢复、Esc 取消）只改目标列，其他数据列 delta 为 0；到最小/最大值停止；关闭重开后宽度保持；恢复默认后持久化值回到默认。
- 列顺序：拖动表头整格（横向 ≥5px）只改 `columnOrder`，不误触排序、状态说明与列宽把手；Esc/blur/pointercancel 取消不改顺序；隐藏列保留相对位置；刷新后顺序保持且旧 `optionalOrder` 自动迁移；显示选项“列顺序”页签列出全部数据列，上移/下移、恢复默认列顺序（默认禁用）、焦点保持与 `aria-live` 播报正常，恢复到默认使按钮禁用时焦点转到当前页签；触屏可用显示选项排序。
- **单元格内容边界**：默认与每列最小宽度下，单元格内所有子元素矩形（含名称、稳定 ID、徽标、数值、时间、按钮）都位于所属单元格边界内，不越过单元格、不与相邻列重叠或透字；被截断元素具备 `title` 或其他完整值入口。
- **选择与状态**：选择列与操作列粘性背景不透明；选中/hover 状态不遮挡内容；空态、加载、错误、失败重试、无匹配筛选均可达且文案与计数一致；批量操作与确认目标人数/缓存数一致；勾选后批量条停靠在吸底分页表尾上方、表尾仍贴视口底部且两者不重叠（含长表滚动到底部、短表与 390 窄屏），页面无横向溢出。
- **吸底横向条**：域名表/账号表横向溢出时滚动到表头离开视口仍可见 `.table-scrollbar`，拖动代理条或横滚表格内容双向同步；无溢出、列显隐后不溢出、≤800 域名卡片视图时隐藏且不占位；吸底表尾高度包含滚动条行，批量条和 toast 不重叠。
- **分页**：所有分页表格的首尾页按钮可点、中间被跳过区间显示省略号、当前页 `aria-current="page"`；在跳页输入框输入页码回车或点“跳转”可到指定页，非法/空输入保持当前页，越界数字夹取到首/末页，单页不显示跳页表单，禁用态不触发导航。
- **证据与结论**：在交付说明中记录实际量测值、视口、浏览器控制台错误检查与服务端日志检查；逐项标记通过/失败/未执行/不适用，缺浏览器或未执行项不得写成通过；截图必须实际查看，不能只截图不检查。

## 变更与维护

- 新增表格或扩展共享表格能力时，同步更新本文“项目内参考实现”或强制复用清单，以及 `DESIGN.md`、`apps/web/src/components/table/README.md` 与对应功能设计文档。
- 项目根 [`AGENTS.md`](../../AGENTS.md) 将此规范列为界面/表格改动的入口门禁；代码评审与交付验收按本文清单检查，发现未复用共享原语或未做内容边界量测的表格改动先修复再验收。
