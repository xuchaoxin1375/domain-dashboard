# 域名列表视图切换设计（卡片视图 / 表格视图）

- 状态：Accepted（2026-12-27 用户确认并实现；自动化/构建/实际入口走查完成，待用户验收与 skills diff 确认后提交）
- 日期：2026-12-27
- 关联：[SPEC-0048](../specs/0048-domain-view-switch.md)、[SPEC-0049](../specs/0049-domain-card-display-mode.md)、[SPEC-0050](../specs/0050-domain-toolbar-adaptive.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[域名卡片显示模式设计](domain-card-display-mode.md)、[域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md)、[域名列表吸顶工具栏与表头设计](domain-list-sticky-header.md)、[表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md)、[表格分页与底部批量条停靠设计](table-pagination-bottom-dock.md)、[域名列表列头多选筛选设计](domain-column-filters.md)、[域名列表双筛选入口与可复用筛选原语设计](dual-filter-entry.md)
> 类名迁移说明（2026-12-27 后续）：共享卡片与详情面板已统一为 `.data-cards`/`.data-card*`/`CardDetailPanel`（域名侧 `DomainCardMorePanel` 薄封装）`.card-detail-panel`/`.card-detail-push`/`body.card-detail-pushed`/`--card-detail-drawer-width`；本文中的旧 `.domain-card*`/`domain-card-more-*` 类名指向对应共享类名，行为与验收不变，详见 [SPEC-0051](../specs/0051-account-list-card-view.md)。

## 目标与非目标

- 目标：为域名列表提供用户可主动切换的“表格视图 / 卡片视图”；未手动选择时按断点自动采用窄屏卡片、桌面表格，手动选择写入本地持久化并在刷新与跨断点后保持；卡片视图在窄屏更易阅读，桌面宽屏以响应式多列网格排布。
- 用户/角色：在桌面与手机/Wi-Fi 窄屏访问本地域名管理面板的本地管理员；在窄屏逐条查看与操作域名，也可主动选择完整列对比的表格视图。
- 非目标：
  - 不为账号页、WHOIS 查询结果/历史、同步范围弹层、NS 向导等其他表格新增卡片模板或视图切换。
  - 不改变服务端分页、筛选/排序/搜索、导出、注册局查询、批量动作或任何 API/数据库契约。
  - 不改变域名卡片已有字段集合、展开内容、行操作与兜底说明；不新增全量数据铺开展示。
  - 不新增“自动”第三态按钮；未手动选择前自动跟随断点，手动选择后由用户选择持续覆盖。不新增恢复默认视图的独立入口（清除本地存储键即回到断点默认，属开发/排障入口）。
  - 不改变既有窄屏筛选底部抽屉、吸底表尾、批量条停靠、显示选项与行右键菜单协议。

## 参考实现与复用清单（动手门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的工具栏、`isNarrow` 布局分支、筛选抽屉/显示选项/分页接线；[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 的现有卡片模板（`.domain-cards`、`.domain-card`、`.domain-card-head`、`.domain-card-main`、`.domain-card-badges`、`.domain-card-fields`、`.domain-card-expand`、`.domain-card-details`、`.detail-pairs`）与表格分支；[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 的窄屏“列筛选”与表头漏斗并存接线；[`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx)、[`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx)、[`SplitButton.tsx`](../../apps/web/src/components/SplitButton.tsx)、[`TableFooter.tsx`](../../apps/web/src/components/table/TableFooter.tsx)、[`TableScrollbar.tsx`](../../apps/web/src/components/table/TableScrollbar.tsx)、[`FilterGroupTabsPanel.tsx`](../../apps/web/src/components/table/FilterGroupTabsPanel.tsx) 的既有复用方式 |
| 复用原语 | `.data-table`、`ResizableColgroup`/`ColumnResizer`/`FillerHeaderCell`/`FillerBodyCell`、`useColumnOrderDrag`、`DisplayPanel`/`useTablePrefs`、`AnchoredPopover`、`TableFooter`/`TablePagination`/`TableScrollbar`/`useStickyFooterHeight`、`useStickyTableHead`、`ColumnFilterPopover`/`FilterGroupTabsPanel`、`.col-check`/`.row-check`/`.page-check`、`.bulk-bar`、`.toolbar-card`/`.toolbar`/`.toolbar-count`、`.search-field`/`.search-clear`、`.split-btn-menu*`、`.domain-card*`/`.detail-pairs`/`.domain-card-fields`、`StatusBadge`/`AccountStatusBadge`/`ProviderBadge`、`Icon`、`useMediaQuery` |
| 新增共享 | `apps/web/src/lib/view-mode.ts`：`ListViewMode`、`resolveListViewMode`、`readStoredListViewMode`/`writeStoredListViewMode` 纯函数（存储读取/写入异常与非法值回退）；`apps/web/src/lib/use-view-mode.ts`：`useViewMode` 读取断点默认、保存用户显式选择并桥接 `useMediaQuery`；`apps/web/src/components/table/ViewModeToggle.tsx`：两态视图切换控件（`fieldset` 分组、按钮 `aria-pressed`、`table`/`layoutGrid` 图标 + 完整文字）；`apps/web/src/components/table/ToolbarMoreSheet.tsx`：全宽度单行工具栏的“更多操作”底部弹窗（复用 `FilterBottomSheet`，承载视图切换与次要动作，`aria-haspopup="dialog"`、摘要/计数徽标/关闭与回焦）；`FilterBottomSheet` 增加可选 `id`/`className`/`initialFocusRef`/`footer` 与 `toolbar-sheet` 内容自适应高度；`apps/web/src/components/table/` README 与相关规范同步登记 |
| 与参考实现的差异 | 现有卡片仅在 `isNarrow` 时由 `DomainTable` 渲染，且卡片样式全部包在 `@media (max-width: 800px)` 内；新实现按 `viewMode` 渲染单一形态，卡片样式移出媒体查询并改为响应式多列网格；新增视图切换控件与本地存储偏好；域名单行工具栏按 [域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md) 分档露出常用操作；卡片视图不显示顶部状态说明行或控制条，排序、选择本页全部、简洁/详细切换、查看判断标准与列筛选/显示选项等统一收进所有宽度的“更多操作”弹窗；桌面卡片视图有响应式多列；切换视图不新增一次性表格或卡片近似样式，只扩展现有共享层与域名卡片模板 |

## 关键决策

### 视图解析与持久化

- `ListViewMode = "table" | "card"`；存储键 `domain-dashboard.domains-view-mode.v1`，值直接为 `"table"` 或 `"card"`。
- 解析顺序：
  1. 存在合法显式选择（`localStorage` 值为 `"table"`/`"card"`）→ 直接采用该选择，刷新、重新打开和跨断点均保持。
  2. 无显式选择或值非法 → 按视口断点：`(max-width: 800px)` 为卡片视图，`>800px` 为表格视图；无手动选择时窗口缩放跨过 800px 会自动切换。
  3. `localStorage` 读取/写入被禁用或抛错 → 本次会话保留内存态选择，读取失败按断点默认，不阻塞渲染。
- 只要用户点击视图切换按钮（包括点击当前已激活的视图），即写入对应显式选择；之后断点变化不再覆盖用户选择。不增加 URL 参数与第三个“自动”选项。
- 不新增 API；视图模式只决定前端渲染分支，不请求新数据、不重置 URL 查询与页面状态。

### 切换控件

- 视图切换复用共享 `ViewModeToggle`（`fieldset` 分组 + `aria-label="列表视图"` 含 `sr-only` legend，两个原生按钮“表格视图”“卡片视图”带图标与 `aria-pressed`、完整文字，不做仅图标或缩略省略）：工具栏容器宽 `≥920px` 时直接常驻工具栏行内（`.toolbar-inline-view-switch`），紧凑/中档或视口 `≤800px` 时位于“更多操作”弹窗的“列表视图”区；具体分档见 [域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md) 与 [SPEC-0050](../specs/0050-domain-toolbar-adaptive.md)。行内切换直接写本地存储、关闭已打开面板并保持按钮焦点；弹窗内选择后关闭弹窗并回焦“更多”按钮。
- 键盘 Tab 可达，Enter/Space 切换；选择视图后关闭“更多操作”弹窗并回焦触发按钮，视图随之切换；不触发页面刷新。
- 切换时若当前打开了列头锚定筛选气泡（桌面表格表头触发），因锚点随表格卸载而关闭该气泡并保留已生效筛选；切回桌面表格视图且“列筛选”入口不可用时关闭多字段抽屉；其余已生效筛选、chips 与 URL 参数保持。

### 单行自适应工具栏与“更多操作”弹窗（所有宽度）

- 参考 `adaptive-responsive-guide` 的“按容器宽度自适应/简化模式”与 `frontend-design` 渐进披露：工具栏始终保持单行；紧凑档（`.toolbar.clientWidth < 740px` 或视口 `≤800px`）主操作常驻、次要动作与视图切换统一收进原生 `<dialog>` 底部“更多操作”弹窗；`740–919px` 行内直接显示“条件筛选”“显示选项”，弹窗保留列筛选/按清单勾选/全选当前筛选结果/列表视图区；`≥920px` 再行内显示 `ViewModeToggle`，表格视图“更多”保留列筛选（卡片视图可用时）/按清单勾选/全选当前筛选结果（当前筛选有结果时）并因多动作保留“更多”（仅结果为空只剩按清单勾选时回放行内并隐藏“更多”）；动作不丢失、不重复。详见 [域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md)。
- 工具栏在所有宽度默认单行（`.toolbar.toolbar-compact`，`flex-wrap: nowrap`）：
  - 分类下拉（≤800px `.toolbar-narrow` 占满剩余宽度，`min-width: 0`；320px 下收紧内边距并在 ≤360px 隐藏“更多”按钮图标仅保留文字，保证当前分类文案完整）。
  - 搜索：`>800px` 保留内联搜索框与清空按钮；`≤800px` 收为 `.search-trigger` 图标触发按钮（`aria-label="搜索域名"`，存在搜索词时为“搜索域名，已有搜索条件”并带激活态 `data-active="true"`）。
  - 右对齐“更多”按钮（`.toolbar-more-trigger`，`ToolbarMoreSheet`）：`aria-haspopup="dialog"`/`aria-expanded`/`aria-controls`，有生效筛选时显示计数徽标并更新可访问名。计数不再占用工具栏行，改由页头 meta 与弹窗摘要展示。
- “更多操作”弹窗（`ToolbarMoreSheet` 复用 `FilterBottomSheet`，`className="toolbar-sheet"`，`<dialog>` 模态、遮罩、拖动条、标题“更多操作”、右上关闭）：≤800px 全宽贴底，`>800px` 为 560px 居中贴底；高度随内容自适应、最高 `min(680px, calc(100dvh - 24px))`，超限时仅正文内滚；头部显示域名/已选计数摘要。内部依次为：
  - 卡片视图附加区（`DomainCardListOptions`，仅 `viewMode=card` 时渲染）：位于动作列表之前的分区依次为“排序”（`select.toolbar-sheet-select`，与表头排序共用 `filters.sort`/`filters.order` 并写入同一 URL 参数）与“卡片显示”（`CardDisplayModeToggle`，默认简洁，写入 `localStorage` 键 `domain-dashboard.domains-card-display-mode.v1`）；选择排序或显示模式后关闭弹窗并回焦“更多”按钮。弹窗内“列表视图”区在卡片视图同样保留（宽档行内视图切换已显示时不重复渲染）。
  - 动作列表（`ToolbarMoreSheetItem`，整行按钮最小高度 56px、图标 + 标题 + 说明 + 可选计数徽标 + 右箭头）：条件筛选（带生效条件数）、列筛选（`fallbackColumnFilterAvailable` 时显示，即 ≤800px 或卡片视图；带已选值计数）、显示选项、按清单勾选、全选当前筛选结果（M）/取消当前筛选已选（M）（当前筛选有结果时；选择范围菜单与表头/卡片本页动作按 SPEC-0056）；卡片视图另追加“选择本页全部 N 个域名/取消本页已选 N 个域名”（当前页有域名时显示，与表头全选共用 `togglePage`，说明当前页数量且不影响其他页已选）与“查看判断标准”（说明“域名状态 · 账号状态”，打开既有状态判断标准弹窗）。动作与既有入口同源；选中后先关闭弹窗，再由宿主在下一帧打开对应面板/抽屉/弹窗：
    - 条件筛选 → `FilterConditionsPanel` 锚定“更多”按钮，保留草稿/应用、两行窄屏布局；关闭/Esc 回焦“更多”按钮，点外不抢焦点。
    - 列筛选 → `FilterGroupTabsPanel`（窄屏全宽贴底、桌面卡片视图 560px 居中贴底）；关闭/Esc/遮罩/完成回焦“更多”按钮。
    - 显示选项 → `DisplayPanel` 锚定“更多”按钮，完成/Esc 回焦“更多”按钮。
    - 按清单勾选 → 既有粘贴/导入 `Dialog`；关闭/Esc 回焦“更多”按钮。
    - 选择本页全部/取消本页已选 → 立即切换当前页勾选并关闭弹窗，回焦“更多”按钮。
    - 查看判断标准 → 关闭弹窗后在下一帧打开 `StatusHelpDialog`，关闭/Esc/遮罩后回焦“更多”按钮。
  - Esc、遮罩点击、关闭按钮均关闭弹窗并由 `FilterBottomSheet` 恢复“更多”按钮焦点；弹窗不产生页面横向溢出。
  - 过渡衔接：弹窗打开 280ms 上滑淡入，摘要/分区/动作依次轻微上移淡入；关闭或选择进入功能时先显示 160ms 下滑淡出（`data-state="closing"` 保留 DOM 与布局、`pointer-events: none`），退出完成后卸载并回焦“更多”按钮，随后目标锚定气泡（200ms `popover-in`）/底部抽屉（280ms 上滑）/模态（200ms `modal-in` + 遮罩淡入）进入；详情见 [域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md) 的“过渡与功能衔接”。
- 搜索弹窗（`≤800px`，`FilterBottomSheet`，`id="domain-search-panel"`、`className="toolbar-sheet search-sheet"`、标题“搜索域名”）：默认全宽贴底、内容自适应高度；打开通过 `initialFocusRef` 聚焦搜索输入框（`id="domain-search-input"`、占位与桌面一致），提示“输入域名或 Unicode 名称，结果会随输入即时更新并保留为搜索条件。”；输入清空按钮位于输入框内；固定底栏左侧“清除搜索”（无搜索词禁用，清空后聚焦输入）、右侧“完成”。输入仍按既有 250ms 防抖写入 `q` 并回第 1 页，弹窗遮罩下列表实时更新并显示搜索 chip；Enter/完成/Esc/关闭/遮罩关闭后恢复搜索触发按钮焦点；切回桌面宽度自动关闭并恢复内联搜索框；有搜索词时触发按钮保持激活态与可访问名提示，chip 保留“搜索：值”及移除入口。
- 卡片视图不渲染顶部状态说明行或控制条（无 `.domain-cards-toolbar`/`.domain-cards-controls`）：移除独立排序下拉、选择本页全部按钮、“查看判断标准”行与简洁/详细切换行，排序、全选、卡片显示模式与查看判断标准统一放入所有宽度的工具栏“更多操作”弹窗（见上节卡片视图附加区与动作项）；卡片网格直接从工具栏下方开始，不再保留 `.mobile-sort`/`.mobile-select-all`。窄屏表格视图使用表头已有的排序/全选与列头筛选，“更多操作”不渲染卡片专属分区与动作。

### 卡片视图布局与等价入口

- 卡片视图在所有宽度按 `grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr))` 排布：窄屏/390/320 为单列，桌面宽屏自动多列；间距与内边距沿用现有卡片 8px 间距，不撑宽页面。桌面卡片视图的“列筛选”仍复用原生模态底部抽屉 `FilterGroupTabsPanel`，`>=801px` 时由共享样式约束为 560px 居中贴底（≤800px 保持全宽贴底），不改变窄屏抽屉的既有宽度与交互。
- 卡片 DOM 与样式协议保持既有模板并扩展显示模式：身份/域名打开按钮、行 checkbox、域名/账号状态徽标、到期、注册商、账号、编辑按钮、“更多字段与操作/原始状态与操作”触发按钮、查看详情/复制域名按钮及注册局兜底文案/`title` 均保留；简洁模式不再挂载卡片内联展开区，改为打开 `DomainCardMorePanel`（桌面 >800px 推开式右侧抽屉、窄屏 ≤800px 模态全宽底部弹窗，标题 `${domain.name} · 更多字段`，不改变卡片自身高度；桌面主内容收缩让位不分层），详见 [域名卡片显示模式设计](domain-card-display-mode.md) 与 [SPEC-0049](../specs/0049-domain-card-display-mode.md)。
- 卡片字段采用结构化键值展示，避免省略字段名只剩裸值造成困惑：状态徽标保留范围前缀（`域名：正常` / `账号：正常`）；简洁模式摘要字段用 `<dl>` 的 `dt/dd` 成对展示（到期/注册商/账号，账号按列显隐），更多字段面板按列显隐展示可选字段与原始状态；详细模式（“更多操作”弹窗“卡片显示”区的 `CardDisplayModeToggle`，默认简洁、`domain-dashboard.domains-card-display-mode.v1` 持久化）固定展示全部 12 项业务字段与原始状态（9 组 `dt/dd` 含名称服务器/自动续费/转移锁/隐私保护/最后同步/原始状态），忽略列显隐且不渲染展开按钮。身份主值（域名标题与稳定 ID）保持标题层级，不再重复字段名。
- 卡片视图在任意宽度提供等价入口：
  - 排序：在“更多操作”弹窗“排序”区显示排序下拉（`DomainCardListOptions` / `select.toolbar-sheet-select`），与表头排序共用 `filters.sort`/`filters.order` 并写入同一 URL 参数；选择后关闭弹窗并回焦“更多”按钮。
  - 全选当前页：在“更多操作”弹窗动作列表显示“选择本页全部域名/取消本页已选”动作项，与表头三态全选共用 `togglePage`；当前页无域名时不渲染该项，执行后关闭弹窗并回焦“更多”按钮。
  - 查看判断标准：在“更多操作”弹窗动作列表显示“查看判断标准”（说明“域名状态 · 账号状态”），选择后关闭弹窗并打开既有 `StatusHelpDialog`，关闭后回焦“更多”按钮。
  - 列头筛选：工具栏“更多操作”弹窗内显示“列筛选”动作（`isNarrow || viewMode === "card"` 时），打开既有 `FilterGroupTabsPanel` 多字段底部抽屉；表头漏斗仅在表格视图存在；`facets` 启用条件与抽屉关闭条件随之调整。
  - 显示选项：继续可用（紧凑档位于“更多操作”弹窗，中/宽档在工具栏行内直接显示）；卡片读取 `prefs.prefs.columnOrder` 与可选列显隐，隐藏/恢复字段在简洁卡片与“更多字段”面板同步反映；详细模式固定展示全部业务字段，不受列显隐影响。
  - 分页/选择/批量/详情/导出：继续共用 `TableFooter`、`TablePagination`、批量条、`DomainDrawer` 与导出流程；卡片无表头全选时用工具栏按钮。
- 表格视图在窄屏（用户主动选表格）保持单一原生 `<table>` 与 `.table-scroll` 内部横向滚动；不吸顶表头，页面本身不横向溢出；分页表尾沿用既有窄屏静态规则，横向溢出时表尾顶部代理滚动条仍可用。
- 桌面表格视图保持吸顶工具栏/表头、代理横向滚动条与行右键菜单；卡片视图不启用 `useStickyTableHead`、不渲染 `TableScrollbar`、不启用行右键菜单（卡片显式操作入口保持可用）。

### 只用一份视图 DOM

- `DomainTable` 根据 `viewMode` 只渲染表格或卡片之一，不同时挂载两套等价 DOM 后用 CSS 隐藏；筛选/排序/分页/选择/显示选项状态都已在 `DomainsPage` 共同宿主层。
- 卡片样式从 `@media (max-width: 800px)` 移出，改为卡片视图专属基础规则；删除“≤800 强制隐藏 `.domains-table-scroll`/显示卡片”的 CSS 媒体规则。`.domains-table-footer` 在 ≤800 的静态规则保留。

## 机制图

```mermaid
flowchart TD
  A["进入域名列表页"] --> B{"localStorage 存在合法显式选择?"}
  B -- "是（table/card）" --> C["采用已保存视图"]
  B -- "否 / 非法 / 存储不可用" --> D{"视口宽度 ≤ 800px?"}
  D -- "是" --> E["默认卡片视图"]
  D -- "否" --> F["默认表格视图"]
  C --> G["按 viewMode 仅渲染一种 DOM<br/>表格或卡片"]
  E --> G
  F --> G
  G --> H["单行自适应工具栏：宽档行内 / 窄中档更多操作弹窗 → 表格视图 / 卡片视图"]
  H --> I["点击切换：写入 localStorage 显式选择"]
  I --> G
  G --> J{"渲染形态"}
  J -- "卡片" --> K["响应式网格<br/>排序 / 选择本页 / 简洁-详细 / 查看判断标准 / 列筛选均在更多弹窗<br/>不吸顶 / 无代理滚动条 / 无右键菜单"]
  J -- "表格" --> L["原生 data-table + 横滚容器<br/>桌面吸顶与代理滚动条；窄屏仅容器内横滚"]
  G --> M["共同宿主状态保持不变<br/>筛选 / 排序 / 分页 / 选择 / 显示选项 / URL"]
```

### 状态保持与切换时序

```mermaid
sequenceDiagram
  actor U as 用户
  participant P as DomainsPage
  participant V as useViewMode
  participant S as localStorage
  participant T as DomainTable
  U->>P: 在宽档行内或“更多操作”弹窗点击“卡片视图”或“表格视图”
  P->>V: setViewMode(mode)
  V->>S: 写入 domain-dashboard.domains-view-mode.v1
  V-->>P: 更新 viewMode（断点不再覆盖）
  P->>P: 关闭依赖被卸载表头的列头筛选气泡 / 不可用抽屉
  P->>T: 以新 viewMode 重渲染，单形态 DOM
  Note over P: 筛选/排序/页码/每页/已选/显示选项/URL 参数保持不变
```

## 失败与恢复边界

- 存储不可用/损坏：读取失败或值非法按断点默认；写入失败仅本次会话生效并保留内存态，不影响列表功能。
- 状态恢复：视图切换不写 URL、不改服务端数据；刷新后若已有显式选择则恢复；异常时清空存储键即回到断点默认。
- 回滚：本次只涉及前端视图层与文档；回退相关提交即可恢复原 ≤800 自动卡片行为，不涉及数据库迁移或用户数据清理。

## 验证计划

- 单元测试：`apps/web/test/view-mode.test.ts` 覆盖断点默认、非法/空存储回退、显式选择覆盖断点、存储异常（读写抛错）、`ViewModeToggle` 渲染/`aria-pressed` 与点击回调（如测试栈支持）。
- 实际入口 `http://127.0.0.1:8765/domains?pageSize=10`：
  - 无存储时 1280 表格 → 390 卡片；375/390 卡片单列无页面横滚；1280 主动切卡片为多列网格。
  - 带筛选/搜索/排序/分页/跨页选择切换视图，确认 URL、页码、已选计数与 chips 不变。
  - 窄屏手动切表格：表格仅在 `.table-scroll` 内横滚、页面溢出 0；卡片视图“列筛选”打开底部抽屉，排序、“选择本页全部域名”、简洁/详细与“查看判断标准”均在“更多操作”弹窗可用且卡片顶部无控制条；桌面卡片模式“列筛选”、排序、显示模式与显示选项可用。
  - 单行工具栏与弹窗：320/390/801/1280/1594/1920 默认工具栏单行（高度 36px）：分类 + 搜索（≤800 图标按钮；>800 内联输入）+ 右对齐“更多”；计数由页头 meta 与弹窗摘要呈现；320 分类文案完整且 ≤360 隐藏“更多”图标；390/320 搜索触发按钮打开底部搜索弹窗（输入聚焦、输入防抖写 `q`/chips、触发按钮激活态与可访问名、清除聚焦输入、Enter/完成/Esc 回焦、视口内无横向溢出）；“更多”弹窗在 320/390 全宽贴底、1280 为 560px 居中贴底且视口内，含摘要、列表视图切换与条件筛选/列筛选/显示选项/按清单勾选动作，卡片视图另含排序/卡片显示分区及选择本页全部/查看判断标准动作；选中动作后关闭弹窗并打开对应面板/抽屉/弹窗，关闭后回焦“更多”按钮；卡片视图无顶部控制条，窄屏表格使用表头排序/全选；所有宽度页面横向溢出 0。
  - 刷新与跨断点保持显式选择；清空存储键后恢复断点默认。
  - 关闭/重开页面、卡片多项展开、详情抽屉、批量条与表尾不重叠；控制台错误 0、服务端日志无异常。
- 自动化：`pnpm typecheck`、`pnpm test`、`pnpm build`（首屏预算）、改动文件 Biome 检查；`pnpm check` 全仓 lint 若仍被既有未跟踪 `prototype/filter-popover-draft.html` 阻塞，记录为既有阻塞且本次文件 0 error。
- Skills 真源：`skills-for-developer` 中扩展 `adaptive-responsive-guide` 与 `admin-console-design` 的视图切换规范及 `table-workbench` 参考示例；运行示例 `pnpm test`/`pnpm build`、`python scripts/check-skills.py --no-harness --strict`、`python scripts/check-links.py`、`scripts/link-skills.ps1 -Harness all -VerifyOnly`；按 skill 规则展示 diff 并经用户确认后单独提交推送。
