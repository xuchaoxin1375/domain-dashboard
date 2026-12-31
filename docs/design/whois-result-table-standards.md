# 注册局查询结果表规范升级设计

- 状态：Accepted(2026-12-27 用户确认，作为实现约束；同日按用户纠正修订：筛选采用项目 Excel 轻量版列头值筛规范，取消工具栏状态/来源常驻下拉，并同步用户要求的 skills 反平铺/空间控制指导；2026-12-29 选择作用域按 [SPEC-0056](../specs/0056-table-selection-scope.md) 修订：工具栏以共享“选择范围”菜单入口提供全选/取消当前筛选结果、反选本页、反选当前筛选结果与仅选当前筛选结果（存在筛选外已选时），未选中也可主动打开，批量条不再放置选择范围入口，表头与批量条摘要文案同步)
- 日期：2026-12-27
- 关联：[SPEC-0047](../specs/0047-whois-result-table-standards.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[表格筛选与批量操作差距清单与方案](table-filter-bulk-gap-inventory.md)、[域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[注册局查询并发状态与查询历史设计](whois-history-concurrency.md)、[API 契约](api-contract.md)、[表格分页与底部批量条停靠设计](table-pagination-bottom-dock.md)、[表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md)

## 目标与非目标

- 目标：把 `/whois` 结果表升级为规范化的“查找 + 操作表”，复用既有共享表格/分页/选择/批量条原语，补齐分页、Excel 轻量版列头筛选（状态/来源）与搜索、跨页选择作用域、所选重试与所选导出；批量查询任务视图与历史详情共用同一实现。
- 非目标：
  - 不接入吸顶工具栏/表头（用户确认不吸顶）。
  - 不接入 Cloudflare 条件面板/双入口高标准、URL 筛选同步或行右键菜单；不新增固定字段平铺/常驻下拉筛选变体。
  - 不改服务端完整 items 返回契约与历史列表；不新增历史任务重试、批量删除结果或数据库迁移。
  - 不改 CSV 列、BOM、公式注入防护与文件名规则（列头筛选的计数 CSV 复用前端共享导出文件名规则 `domain-dashboard_whois_counts_<fieldKey>_<stamp>.csv`）；不改任务并发、缓存与注册局网络查询行为。
  - 不修改 skills 真源中除用户要求的反平铺/空间控制指导之外的其他规则；skills 真源改动按 skill-authoring-sync 展示 diff 并另行确认提交。

## 参考实现与复用清单（动手门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`WhoisResultTable.tsx`](../../apps/web/src/components/WhoisResultTable.tsx) 与页面 [`WhoisToolPage.tsx`](../../apps/web/src/pages/WhoisToolPage.tsx)、[`WhoisHistoryPanel.tsx`](../../apps/web/src/components/WhoisHistoryPanel.tsx) 的既有结果表/详情；Excel 列头值筛复用 [`ColumnFilterPopover.tsx`](../../apps/web/src/components/table/ColumnFilterPopover.tsx)、[`FilterOptionList.tsx`](../../apps/web/src/components/table/FilterOptionList.tsx)、[`FilterOptionRow.tsx`](../../apps/web/src/components/table/FilterOptionRow.tsx)、[`FilterPopoverFooter.tsx`](../../apps/web/src/components/table/FilterPopoverFooter.tsx)、[`FilterGroupTabsPanel.tsx`](../../apps/web/src/components/table/FilterGroupTabsPanel.tsx) 与 [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的列头接线、`filterAnchorsRef`/`activeFilterAnchorRef`、chips 与计数导出写法；[`WhoisHistoryTable.tsx`](../../apps/web/src/components/WhoisHistoryTable.tsx) 的 44px `.col-check` 选择列与分页表尾接线；[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的卡内批量条停靠与 `TableFooter`/`TableScrollbar`/`useStickyFooterHeight` 接线；[`NameserverBatchPage.tsx`](../../apps/web/src/pages/NameserverBatchPage.tsx) 的本地分页与 `TableFooter` 范围统计；[`SyncScopeDialog.tsx`](../../apps/web/src/components/SyncScopeDialog.tsx) 的默认每页条数跟随设置与筛选后一步选择当前结果路径 |
| 复用原语 | `.data-table`、`table-layout: fixed`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnOrderDrag`（忽略 `.th-filter`）、`DisplayPanel` + `useWhoisResultTablePrefs`、`TableFooter`、`TablePagination`、`TableScrollbar`、`useStickyFooterHeight`、`.col-check`/`.page-check`/`.row-check`、`.bulk-bar`/`.bulk-count`/`.bulk-actions`、`.table-card .bulk-bar`、`.search-field`/`.search-clear`、`.toolbar-card`/`.toolbar`/`.toolbar-count`、`.th-head`/`.th-filter`/`.th-label`、`.chips-row`/`.chip`/`Chip`、`ColumnFilterPopover`、`FilterOptionList`、`FilterOptionRow`、`FilterPopoverFooter`、`FilterExportMenu`、`FilterGroupTabsPanel`、`FilterBottomSheet`、`AnchoredPopover`、`useMediaQuery`、`toggleOrderedFilterValue`/`normalizeOrderedFilterValues`/`summarizeFilterValues`、`downloadFilterCountsCsv`/`FilterCountsExportPayload`、`.import-empty`、`.import-cell-text`、`.domain-open`/`.domain-name`、`WhoisStatusBadge`、`Icon`、`Dialog`、`ToastProvider`、`resolveDefaultListPageSize`/`parseListPageSize`/`LIST_PAGE_SIZE_OPTIONS` |
| 新增共享/抽取 | 前端纯函数与作用域辅助 `apps/web/src/lib/whois-result.ts`（多选列筛选、状态/来源面计数、分页切片/夹取、已选内/外统计、可重试所选筛选）；共用结果面板 `apps/web/src/components/WhoisResultPanel.tsx`（工具栏搜索/窄屏列筛选触发/计数/共享“选择范围”菜单入口/显示选项 + `WhoisResultTable` + 列头漏斗接线 + 卡内批量条 + `TableFooter`/`TableScrollbar` + chips/清除 + 空态），供批量任务与历史详情共同使用；`FilterCountsExportSource` 增加 `"whois"` 复用共享计数导出；`WHOIS_RESULT_COLUMNS` 状态/来源列宽调整为容纳 32px 漏斗（状态 112/104、来源 100/92，旧默认/最小 104/96、84/76）；服务端 `whoisJobCsv` 可选域名子集过滤与 `WhoisJobManager.retry(id, domains?)` 可选子集；共享 schema `whoisJobRetryRequestSchema`、`whoisExportQuerySchema` |
| 与参考实现的差异 | 结果表原有列显隐/顺序/列宽与行详情保持不变；新增 44px 粘左选择列但无粘右操作列（行点击与域名按钮打开详情）；筛选采用 Excel 轻量版列头值筛（状态/来源漏斗 + 共享锚定气泡/窄屏底部抽屉 + chips），不含 Cloudflare 条件层/双入口/URL 同步；本表不支持排序，因此列头气泡不显示排序条与排序选项，选项排序仍提供“原序/名称/计数”；本地模型分页而非服务端分页；批量条新增在结果卡内、停靠共享吸底表尾上方；历史详情复用同一面板但不提供重试动作，导出支持所选子集；不新增任何 `.xxx-table`、近似筛选弹窗或一次性表格 CSS |

## 数据与交互规格

### 结果行与稳定标识

- 一行代表批量任务中的一个输入域名项（`WhoisBatchItem`），稳定标识为 `item.domain`（任务创建时已归一化并去重，最多 500 项）。
- 行主操作：点击行或域名字段按钮打开现有 `WhoisDetailDrawer`；选择 checkbox、工具栏控件与批量条按钮不触发行打开；空白处点击行为保持既有逻辑。
- 列模型复用 `WHOIS_RESULT_COLUMNS` / `WHOIS_OPTIONAL_COLUMNS` / `useWhoisResultTablePrefs`；状态列宽/最小宽调整为 `112/104`、来源列 `100/92`，确保 32px `.th-filter` 漏斗与表头文案、列宽把手互不重叠（已存旧宽度按 `clampColumnWidth` 自动夹取）；选择列固定 44px，不进入 DisplayPanel 的显示列/列顺序/列宽配置。

### 筛选与查找（Excel 轻量版，禁止平铺）

- 工具栏常驻只保留：搜索框、窄屏（≤800px）单一“列筛选”触发按钮（带已选值总数徽标）、计数说明、共享“选择范围”菜单入口与显示选项按钮；**不再渲染状态/来源等常驻下拉或字段条**。选择范围菜单与显示选项的行为同既有设计（未选中时也可打开选择范围菜单）。
  - 搜索框：`type="search"` + 搜索图标 + 清空按钮（`aria-label="清除搜索"`），占位“搜索域名或注册商”；匹配 `domain` 与 `registrar`（大小写不敏感）；输入法组合期间不更新生效筛选，`compositionend` 后一次更新；清空恢复搜索为空并回第 1 页。
  - 计数说明：未筛选 `共 N 条`；有筛选 `共 N 条，当前筛选 M 条`（N=任务总数，M=筛选结果总数），与表尾范围统计一致；另设 `sr-only role=status aria-live=polite` 播报已应用筛选与结果数。
- 列头漏斗与共享气泡/抽屉：
  - 状态、来源列头用 `.th-head` 包裹 `.th-label` + 32px `.th-filter` 按钮（`aria-label` 含已选计数、`aria-haspopup="dialog"`、`aria-expanded`、`aria-pressed`、`title`、`data-filter-key`）；点击阻止排序/拖动/行点击；`useColumnOrderDrag` 忽略 `.th-filter`；`ColumnResizer` 仍位于列右缘，文案、漏斗与把手命中区互不重叠。
  - 桌面点击列头漏斗打开共享 `ColumnFilterPopover`（`AnchoredPopover` 三段式，默认 320×380px，视口不足夹取，宽度可在 280–720px 拖动或键盘调整并按 `domain-dashboard.whois-result-filter-popover-width:column` 持久化，`<=640px` 隐藏把手）；`columnLabel`/`fieldKey` 为“状态/来源”，`entityNoun="域名"`，`resize` 使用独立配置；传 `onExportCounts` 与（任务已完成且非导出中时）`onExportResults`。不传 `sortable`/`onSortChange`，因此不显示排序条；`FilterOptionList` 仍提供搜索、原序/名称/计数选项排序、全选/反选/重复项/唯一项/说明、唯一滚动值清单与桌面“仅看此项”悬停/键盘入口及窄屏左滑/Tab 等价入口。
  - 选项与计数：状态固定顺序 `queued, running, registered, not_registered, invalid, timeout, failed`（标签复用 `WHOIS_STATUS_LABELS`），来源固定顺序 `rdap, whois, none`（标签 RDAP/WHOIS/未返回）；每项 `count` 为排除当前字段自身后的分面计数（状态选项在 `query + 已选来源` 结果上统计，来源选项在 `query + 已选状态` 结果上统计）；隐藏 `count=0` 且未选中的选项，已选值即使计数为 0 仍保留可见并可取消；字段内多选 OR、字段间 AND、与搜索 AND。筛选即时生效、关闭/点外/Esc 不回滚；打开状态/来源气泡与显示选项、窄屏抽屉互斥。
  - 底栏清理与导出：`ColumnFilterPopover`/`FilterGroupTabsPanel` 的底栏“清除筛选”列头只清当前字段并保持面板打开、窄屏分组清全部字段并保持抽屉打开；`onExportCounts` 复用 `downloadFilterCountsCsv({ source: "whois", ...payload })` 生成 `domain-dashboard_whois_counts_<fieldKey>_<YYYYMMDD-HHmmss>.csv`（UTF-8 BOM/CRLF/value,count/原序/转义）并用 toast 提示；`onExportResults` 关闭筛选浮层后对当前筛选结果域名调用既有 `onExportSelected`（任务运行中/导出中不提供该菜单项，只保留计数导出）。
  - 关闭与焦点：列头气泡完成/Esc/再点触发按钮关闭并回焦对应漏斗；点外部不抢焦点且保留已生效选择；窄屏 `ColumnFilterPopover(narrow)` 使用原生 `<dialog>` `FilterBottomSheet` 单字段底部抽屉；工具栏“列筛选”打开 `FilterGroupTabsPanel` 多字段底部抽屉（状态/来源页签带已选计数、方向键/Home/End、一次一字段），关闭/遮罩/Esc/完成回焦“列筛选”触发按钮；桌面隐藏状态/来源列或打开显示选项时关闭对应气泡，但已生效筛选、chips 与计数保留；列恢复显示后漏斗显示激活态。
- 生效 chips 与清除：
  - 工具栏下方 `.chips-row` 在存在搜索或列头筛选时显示：搜索 chip（移除清搜索）、状态 chip（label“状态”，值用 `summarizeFilterValues` 汇总已选标签，`title` 保留完整值）、来源 chip（label“来源”）、以及“清除全部”次按钮；移除单个 chip 只清对应条件并回第 1 页；清除全部清空搜索与状态/来源列筛选、回第 1 页并关闭筛选浮层，保留分页每页/选择/列偏好。
- 无匹配时在 `.table-card` 内显示 `.import-empty`（“当前筛选没有域名记录。”）与“清除筛选”按钮（执行与清除全部相同动作）；若仍有已选项，批量条仍显示并可清除/导出/重试。
- 隐藏列/移除条件后选项计数与空态即时重算；任务运行中 items 轮询变化时计数与筛选结果同步更新，当前页越界夹取。

### 分页与表尾

- 本地分页状态：`page`、`pageSizeOverride`；`defaultListPageSize = resolveDefaultListPageSize(useSettings().data)`（读取失败回退 50），`pageSize = pageSizeOverride ?? defaultListPageSize`；每页选项 `LIST_PAGE_SIZE_OPTIONS`（10/20/50/100），切换只设置本次视图覆盖并回第 1 页。
- 派生：`totalPages = max(1, ceil(filtered.length / pageSize))`；`safePage = clampPage(page, totalPages)`；`pageItems = filtered.slice((safePage-1)*pageSize, safePage*pageSize)`；当数据变化导致 `page > totalPages` 时渲染使用夹取后的页码（状态可由 effect 同步回 `safePage` 或直接使用 safePage 派生）。
- 表尾：使用共享 `TableFooter` 作为 `.table-card` 最后一个直接子元素，`summary` 为 `第 start–end 条，共 filteredTotal 条`（0 条时“共 0 条”），`pageSize` 传入当前值/选项/回调，`pagination` 传入 `TablePagination`（`label="注册局查询结果分页"`，批量与历史详情分别提供可访问名称），保留 `TableFooter` 默认吸底（`table-footer-sticky`），表尾位于独立滚动区之外（视口足够时落在卡片底部不遮挡滚动条，视口过矮页面滚动时仍吸在视口底部）；`footerRef={setStickyFooterElement}` 交给 `useStickyFooterHeight`，把 `--sticky-footer-height` 写到结果卡片容器（或 `.table-card` 的 style）供卡内批量条停靠。
- 表卡片 `.table-card.whois-result-card.table-viewport-card` 使用 `overflow: clip` 并作为独立滚动视口：`.table-scroll-frame` 包裹 `.table-scroll`，`.table-scroll` 为 `overflow: auto` + `max-height: var(--table-scroll-max-height)`（`TableOverlayScrollbars` 按视口计算写入）并隐藏原生滚动条，`thead th` 在滚动区内 `position: sticky` 吸顶；右沿纵向 + 底沿横向为自定义覆盖式滑块（按溢出显隐、`tabIndex={-1}`）；表尾保留默认吸底并位于滚动区下方（视口足够时落在卡片底部不遮挡滚动条，视口过矮页面滚动时仍吸在视口底部）；不启用页面吸顶表头/工具栏；键盘与触控板/触屏滚动仍走 `.table-scroll[tabindex="0"]`。
- 空筛选结果不渲染分页表尾（无假分页/假表尾）；任务运行中 items 持续轮询更新，筛选与分页保持响应，若某状态项被重试/完成改变导致结果数减少，页码夹取到末页。

### 选择与作用域

- 选择状态：`selectedDomains: Set<string>`，默认空；键为 `item.domain`；同一任务/历史详情生命周期内跨页、跨筛选保留；任务切换或历史详情切换（组件 `key={job.id}` 或 effect 重置）时重置筛选、页码与选择。
- 表头 checkbox（`.page-check`）：仅管理当前页 `pageItems`；全部当前页已选则 checked，部分已选则 `indeterminate`，文案/可访问名含“本页”与当前页数量（`选择本页全部 N 个结果`/`取消本页已选 N 个结果`）；无当前页行时禁用。
- 行 checkbox（`.row-check`，位于 `.col-check` 粘左单元格）：点击阻止行点击；`aria-label="选择结果 <domain>"`；行选中态使用既有 `.is-selected`。
- 选择列粘左 44px 背景不透明并跟随 hover/selected（共享 `.col-check` 规则），`ResizableColgroup leadingWidth={44}`，`min-width = tableMinWidth(columns, widths, 44)`。
- 选择范围入口（工具栏，靠近计数/显示选项，按 SPEC-0056 验收后调整）：
  - 工具栏以共享 `SelectionScopeTrigger`“选择范围”按钮替换原直接切换按钮，锚定展开共享 `SelectionScopeMenu`（portal、`role="menu"`）；未选中条目也可主动打开，菜单项包含“全选当前筛选结果（M）/取消当前筛选已选（M）”切换（未全选时加入全部当前筛选结果域名并保留筛选外已选，已全选时移除当前筛选结果内已选并保留筛选外已选）、反选本页（N）、反选当前筛选结果（M），存在筛选外已选（Z>0）时提供“仅选当前筛选结果（M）”替换已选为当前筛选结果并移除筛选外已选；M=0、操作进行中或列表不可用时菜单内动作禁用并显示可读原因；Esc/动作后回焦触发按钮，窄屏沿用工具栏换行。
  - 批量条（仅 `selectedDomains.size > 0` 时渲染在 `.table-card` 内、`.table-footer` 之前，使用 `.bulk-bar` 共享卡内 sticky 样式，停靠在吸底表尾上方 12px）：
  - `role="status"`，`.bulk-count` 显示：无筛选外已选且未启用筛选时 `已选 X 条`；否则 `已选 X 条（当前筛选内 A 条 · 筛选外 B 条）`；批量任务视图追加 `，可重试 N 条`（N=已选中状态为 `failed`/`timeout` 的数量，说明仅失败/超时可重试）。
  - 操作区放置“清除选择”与批量动作（不再放置“选择范围”菜单）；批量任务视图主按钮“重试所选（N）”（`title` 在 N=0 时说明“所选记录中没有失败或超时项”；运行中/重试中禁用并说明原因），次按钮“导出所选 CSV（X）”；历史详情仅“导出所选 CSV（X）”主按钮。导出按钮在任务运行中/导出中禁用并说明原因。
  - 动作作用域为全部已选集合（跨筛选）；可见摘要同时给出筛选内/外数量，用户可通过工具栏“选择范围”菜单的“仅选当前筛选结果（M）”一步收窄；结果为空但仍有已选时批量条仍可清除/导出（导出/重试仍作用于已选集合）。
- 作用域矩阵：

| 用户动作 | 可见结果 | 选择/动作范围 | 摘要与按钮 | 实际请求/结果 |
| --- | --- | --- | --- | --- |
| 输入搜索/列头勾选/清除状态或来源 | 仅缩小可见列表并回第 1 页 | 不改变已选；筛选外已选保留 | 计数显示总数/筛选数；chips 与字段漏斗激活态同步；批量条显示筛选内/外数量 | 无请求（本地过滤，即时生效） |
| 勾选当前页表头 checkbox | 当前页可见行 | 仅当前页行加入/移出已选 | 行 checkbox、批量条计数同步；半选为 indeterminate | 无请求，仅本地状态 |
| 点击工具栏“选择范围”菜单的“反选本页（N）” | 当前筛选页 | 仅切换当前页可选项；其他页与筛选外已选保留 | 菜单显示当前页可选数；批量条计数与筛选内/外摘要同步；整页取消且无页外已选时批量条收起 | 无请求，仅本地状态 |
| 点击工具栏“选择范围”菜单的“全选当前筛选结果（M）/取消当前筛选已选（M）”或“反选当前筛选结果（M）” | 当前筛选全部结果（跨页） | 全选加入 F、取消移除 F、反选对 F 逐一取反；筛选外已选保留 | 菜单与批量条摘要显示筛选内/外数量，标签随全选状态切换 | 后续动作请求/导出仅包含该集合 |
| 点击工具栏“选择范围”菜单的“仅选当前筛选结果（M）”（Z>0 时显示） | 当前筛选全部结果（跨页） | 替换已选为当前筛选全部结果，移除筛选外已选 | 批量条摘要显示筛选内 M、筛选外 0 | 后续动作请求/导出仅包含该集合 |
| 点击“导出所选 CSV（X）” | 当前筛选/页 | 全部已选域名 | 按钮与 toast 显示所选数量 | 两种任务导出接口带重复 `domain` 参数；CSV 数据行恰为已选域名（任务原顺序） |
| 点击“重试所选（N）” | 当前筛选/页 | 已选中且状态为 `failed`/`timeout` 的域名 | 按钮显示 N；N=0 禁用并说明 | `POST /whois/jobs/:id/retry` 请求体 `{ domains: [...] }` 恰为该集合；成功清空选择并刷新 |
| 点击“导出全部 CSV” | 全部结果 | 整任务全部域名 | 按钮文案明确“导出全部 CSV”，禁用时说明运行中原因 | 原导出接口无 `domain` 参数，保持导出全部与既有文件 |

### 批量动作与失败反馈

- 批量任务视图：
  - 工具栏保留“重试失败项（N）”全量动作（`retry(id)` 无请求体），但仅在未选中时或始终存在？推荐：保留工具栏“重试失败项（N）”用于全部失败/超时项（文案明确“重试失败项”，与批量条“重试所选”区分）；批量条“重试所选（N）”只在有可重试已选项时可点。两者共用同一 `useRetryWhoisJob` mutation；进行中禁用。
  - 工具栏导出按钮文案改为“导出全部 CSV”（图标/加载态沿用）；批量条“导出所选 CSV（X）”调用 `exportWhoisJobCsv(id, domains)`；成功 toast 沿用“已导出注册局查询结果”及文件名，失败沿用“导出失败”并保留状态；导出成功保留已选。
  - 重试所选成功后清空已选（避免已变 queued/running 的行仍被视为可重试），更新查询缓存并沿用现有通知/错误提示；失败保留已选并刷新任务。
- 历史详情：
  - 工具栏导出按钮文案改为“导出全部 CSV”；批量条“导出所选 CSV（X）”调用 `exportWhoisHistoryCsv(id, domains)`；历史详情不提供重试。
- 任务运行中：导出全部/所选、重试全部/所选禁用并保留 `title`/可见说明；服务端继续以 `409 WHOIS_JOB_RUNNING` 最终保护。

### API 契约扩展

- 共享 schema（`packages/shared/src/whois.ts`）：
  - `whoisJobRetryRequestSchema`：严格对象，`domains?: string[]`（1–500 项，每项 `trim().min(1).max(300)`，去重可在服务端处理或校验前 `refine` 不重复域名？选择：服务端按规范化后域名去重/匹配，但 schema 限制长度与数量；重复项允许并不改变语义，或拒绝重复；为清晰让服务端按集合处理，重复项视为同一域不重复重试）。
  - `whoisExportQuerySchema`：严格对象，`domain?: repeatable(trim().min(1).max(300))`（复用/内联重复 query 解析，过滤空项并去重，单值兼容）。
- 服务端：
  - `WhoisJobManager.retry(id, domains?)`：运行中 409 保持；未提供 `domains` 走原有全部失败/超时逻辑；提供时先按任务域名解析（大小写/精确匹配：任务域已归一化，按 `item.domain` 精确匹配，兼容前端原样发送）：任一域不存在抛 `400 VALIDATION_ERROR`（消息“所选重试范围包含不属于当前任务的域名。”）；任一存在但状态非 `failed`/`timeout` 抛 `409 NO_RETRYABLE_ITEMS`（消息“仅失败或超时的域名可以重试。”）且不修改；全部合法则仅将这些项重置并强制刷新、沿用并发与持久化逻辑；成功返回 202 快照。
  - `POST /whois/jobs/:id/retry` 路由增加 `body: optionalJsonBody(whoisJobRetryRequestSchema)`，将 `request.body.domains` 传给 `retry`；无 body/`{}` 兼容。
  - `whoisJobCsv(job, options?: { domains?: readonly string[] })`：提供域名列表时按任务原始顺序过滤 items；路由解析 `whoisExportQuerySchema`，任一域不在任务中抛 `400 VALIDATION_ERROR`（消息“导出范围包含不属于该任务的域名。”）；省略/空列表导出全部；两条导出路由共用同一 helper/校验；运行中保护不变。
- 前端 API：
  - `retryWhoisJob(id, domains?)`、`exportWhoisJobCsv(id, domains?)`、`exportWhoisHistoryCsv(id, domains?)`；导出 URL 用 `URLSearchParams` 重复追加 `domain`；`useRetryWhoisJob` / `useExportWhoisJob` / `useExportWhoisHistory` mutation 变量调整并更新调用点。
- OpenAPI 快照：`pnpm openapi:generate` 更新 `docs/design/openapi.json`；`docs/design/api-contract.md` 补充 retry body 与 export `domain` 参数语义、错误码与兼容说明。

### 共用组件划分

- `apps/web/src/lib/whois-result.ts`：纯函数（无 React）：多选筛选模型 `{ query, statuses[], sources[] }`、固定选项顺序、`filterWhoisResultItems`、`countWhoisResultStatuses`、`countWhoisResultSources`、`isWhoisResultFiltered`/`hasWhoisColumnFilters`、`paginateWhoisResultItems`、`countSelectedWhoisInFilter`、`retryableWhoisSelectedDomains`、`selectedWhoisDomainsInTaskOrder`；供结果面板与单测使用。
- `apps/web/src/components/WhoisResultTable.tsx`：保持纯表格呈现与既有 `whoisRowMessage`；增加选择 props、`scrollRef`、`cardStyle`、`bulkBar`、`footer`、`emptyState`、`label` 及列头筛选 props（`activeColumnFilter`、`columnFilterCounts`、`onToggleColumnFilter`、`onFilterButtonRef`）；状态/来源表头渲染 `.th-head` + `.th-filter`（图标 `filter`），其余列沿用 `.th-label`；表卡内顺序固定为 `.table-scroll` → `bulkBar`（可选）→ `footer`（空态时为 `emptyState` → `bulkBar`）；保持 `.data-table`、共享列宽/顺序/拖拽/填充列/单元格模板。
- `apps/web/src/components/WhoisResultPanel.tsx`：props 包含 `jobKey`、`items`、`prefs`、`activeDomain`、`onOpen`、`onRetrySelected?`、`onExportSelected`、`retrying`/`exporting`/`running`、`label`；内部管理 `filters`（query/statuses/sources）、查询输入草稿与 composition、列头筛选当前字段/锚点 ref、窄屏分组抽屉、分页与每页、已选集合、`useSettings` 默认每页条数、显示选项、选择范围菜单开合；渲染工具栏（搜索/窄屏列筛选/计数/共享“选择范围”菜单入口/显示选项）、chips 与清除、可访问播报、`ColumnFilterPopover`/`FilterGroupTabsPanel`、表格（含列头漏斗 props）、空态、卡内批量条与共享 `TableFooter`/`TableScrollbar`/`TablePagination`；计数导出用 `downloadFilterCountsCsv` + toast，筛选结果导出复用 `onExportSelected`。批量查询与历史详情只传自己的导出/重试回调与标签，不复制筛选/选择/分页逻辑。
- 样式：只复用共享 class 与既有变量；不新增一次性表格/筛选样式；`WhoisResultPanel` 外层仅用 `display:grid; grid-template-columns:minmax(0,1fr); gap:12px; min-width:0` 防止宽表把 grid 项撑出页面；空态 `.import-empty` 在卡片内仅去掉重复边框（最小内联）；无需其他 CSS。

## 机制图

筛选、分页、选择作用域与批量动作数据流：

```mermaid
flowchart TB
  A["任务/历史 items<br/>WhoisBatchItem[]（最多 500）"] --> B["共用结果面板<br/>工具栏轻量搜索 + Excel 列头筛选<br/>状态/来源字段内 OR、字段间 AND、与搜索 AND"]
  B --> CF["列头漏斗 → ColumnFilterPopover 320×380<br/>窄屏 FilterGroupTabsPanel 底部抽屉<br/>即时生效 + 生效 chips + 清除"]
  CF --> B
  B --> C["filterWhoisResultItems<br/>仅缩小可见集合；已选保留"]
  C --> D["本地分页<br/>pageSize 默认设置 / 当次覆盖<br/>筛选或每页变化回第 1 页"]
  D --> E["WhoisResultTable 当前页<br/>44px 粘左选择列 + 共享列宽/顺序"]
  E --> OV["TableOverlayScrollbars<br/>底沿横向 + 右沿纵向覆盖式滑块"]
  D --> F["TableFooter（sticky=false）<br/>范围统计 + 每页 + TablePagination"]
  E --> G["选择状态 Set&lt;domain&gt;<br/>当前页表头三态 / 行勾选 / 跨页保留"]
  C --> H["工具栏“选择范围”菜单<br/>全选/取消/反选/仅选当前筛选结果（M）"]
  H --> G
  G --> I["卡内 .bulk-bar（表尾上方）<br/>已选 X（筛选内 A / 筛选外 B / 可重试 N）"]
  I --> J["导出所选 CSV（X）"]
  I --> K["重试所选（N）<br/>仅 failed/timeout 已选项"]
  J --> L["GET .../export.csv?domain=...<br/>服务端校验 + 按任务顺序过滤 + CSV"]
  K --> M["POST /whois/jobs/:id/retry<br/>{ domains: [...] } 严格校验"]
  M --> N["仅重置所选失败/超时为 queued<br/>强制刷新 + 同步历史 + 清空已选"]
  L --> O["toast 文件名/失败原因"]
```

### 选择与动作时序（自然路径）

```mermaid
sequenceDiagram
  actor U as 用户
  participant P as 共用结果面板
  participant T as WhoisResultTable
  participant API as Whois API
  U->>P: 状态列头漏斗打开值筛气泡，勾选“查询失败”（跨多页）
  P->>P: 本地过滤并回第 1 页；已选保留
  U->>P: 打开工具栏“选择范围”菜单并点击“全选当前筛选结果（M）”
  P->>P: selected = selected ∪ 当前筛选全部域名（跨页；Z>0 时菜单另提供“仅选当前筛选结果（M）”）
  P->>T: 行 checkbox 与当前页表头三态同步
  P-->>U: 批量条显示“已选 M 条（当前筛选内 M、筛选外 0），可重试 N 条”
  alt 重试所选
    U->>P: 点击“重试所选（N）”
    P->>API: POST /whois/jobs/:id/retry { domains: [可重试已选] }
    API-->>P: 202 WhoisJob（选中项变为 queued/running）
    P->>P: 清空已选并刷新任务视图
  else 导出所选
    U->>P: 点击“导出所选 CSV（X）”
    P->>API: GET .../export.csv?domain=a&domain=b...
    API-->>P: CSV（仅所选域名，任务原顺序）
    P-->>U: toast 成功文件名 / 失败原因（保留选择）
  end
```

## 失败与恢复

- 搜索/筛选无结果：保留筛选条件与已选；空态提供“清除筛选”，清除后回第 1 页；批量条在仍有已选时保持可见可清除/导出（导出仍导出已选集合，摘要显示筛选外数量）。
- 分页越界：筛选/数据变化导致页码超过末页时夹取到末页；跳页非法输入由 `TablePagination` 恢复当前页，越界夹取首尾页。
- 重试失败：不修改本地已选与筛选；沿用现有 toast 错误与 `jobQuery.refetch()` 恢复真实任务状态；`WHOIS_JOB_ACTIVE`/`NOT_FOUND` 等既有错误处理不变。
- 导出失败：保留筛选、页码与已选；toast 显示 `ApiError.message`；运行中被服务端拒绝时刷新任务状态并保留提示。
- 任务运行中：轮询更新 items，禁用重试/导出并显示原因；服务端 `409 WHOIS_JOB_RUNNING` 最终保护；若任务被替换/失效，沿用既有任务失效回输入视图提示。
- 设置读取失败：默认每页条数回退 50，不阻塞结果表展示与筛选/选择。
- 回滚：前端/接口改动独立于数据库；回退代码即可恢复原行为，无数据迁移与持久化格式变化（列偏好存储键不变）。

## 验证计划

- 自动化：
  - `packages/shared/src/whois.test.ts`：重试请求体 schema（缺省、`{}`、合法数组、空数组/超限/未知字段/超长）、导出 query schema（单值/重复/空/去重/非法）。
  - 服务端：`whois-jobs.test.ts`（按所选子集重试、未知域 400、含不可重试项 409 且不改项、缺省重试全部）、`whois-routes.test.ts` / `whois-history-routes.test.ts`（retry body、export `domain` 子集顺序/全部兼容/未知域 400/运行中 409）、`whois-csv.test.ts`（子集 CSV 保留表头/BOM/公式防护）。
  - 前端：`apps/web/test/whois-result.test.ts` 覆盖筛选（域名/注册商、大小写、状态、来源、AND、空结果）、状态计数（含 queued/running）、分页切片/夹取、已选筛选内/外与可重试集合、选择替换作用域语义。
  - `pnpm openapi:generate` 与 `pnpm check`、`pnpm build`（含首屏预算）。
- 实际入口走查（1280 及更宽视口，保持服务运行模式不变）：
  - 批量任务与历史详情分别验证分页、每页切换默认值、范围统计、吸底表尾、代理横滚条与同步、表尾不遮最后一行、卡内批量条停靠表尾上方。
  - Excel 轻量版筛选：工具栏只有搜索框/窄屏列筛选/计数/选择范围菜单/显示选项，无状态/来源常驻下拉；状态/来源列头漏斗与文案/列宽把手重叠 0；气泡固定 320×380、宽度拖动/键盘/持久化、搜索+原序/名称/计数排序、全选/反选/重复项/唯一项/说明、行悬停/键盘“仅看此项”、清除保持打开、完成/Esc/点外回焦与不回滚；分面计数排除当前字段；chips/清除全部/空态清除一致；导出计数 CSV 与导出筛选结果（请求 range 与摘要一致）；窄屏真实视口底部抽屉（状态/来源页签、44px 行、左滑与 Tab 等价入口、关闭回焦）；隐藏列保留筛选与 chips；筛选变化回第 1 页且已选保留。
  - 自然路径：筛选失败项跨页 → 一步选择当前筛选结果 → 批量条筛选内/外计数与可重试数 → 重试所选请求体/导出所选查询参数/CSV 行集合与摘要一致；另验证选择含筛选外项时数量显示与一步收窄；清除选择与运行中禁用原因。
  - 列宽默认/最小宽度与 `<th>` 渲染、表头文案与列宽把手重叠 0、单元格子元素越界 0、长值 `title`、拖拽/键盘/恢复/刷新持久化；行详情抽屉正常；控制台与服务端日志无新增异常。
- 证据产物放仓库外证据目录，RTM 记录实际命令退出码、量测值与截图查看结论；未执行项如实标记。

## 交付验收清单

| 项 | 状态 |
| --- | --- |
| 参考实现/复用原语/差异清单先行列出 | 已完成（本文档） |
| `pnpm check` | 通过 typecheck 与全部测试；Biome 全仓仅因既有未跟踪用户文件 `prototype/filter-popover-draft.html` 8 个错误失败，本次改动文件 `pnpm exec biome check` 退出 0 |
| `pnpm build`（含首屏预算） | 通过（首屏 372.82 kB minified / 114.70 kB gzip，预算内） |
| `pnpm openapi:generate` 与快照一致 | 通过（已重新生成 `docs/design/openapi.json`） |
| 实际入口 1280 走查：分页/吸底表尾/代理横滚/批量条 | 通过：12 条结果每页 10 第 2 页 2 条、切 20 回第 1 页 12 条；表尾吸底、代理横滚可见同步；批量条停靠表尾上方 |
| 实际入口：Excel 列头气泡/排序选项/批量/清除/chips/导出计数/窄屏底部抽屉/空态 | 通过：列头 32px 漏斗打开 320×380 气泡，选项排序/全选/清除/导出计数 CSV（已注册 1/无效域名 25）/导出筛选结果 CSV 25 行、搜索/chips/清除全部/空态、390 宽状态/来源分组底部抽屉（44px 行、底栏在抽屉内、关闭回焦）均通过 |
| 实际入口：选择作用域/重试所选/导出所选内容核对 | 部分通过：跨页全选 10 后筛选 3 条显示“当前筛选内 3、筛选外 9”，一步收窄为 3/0；导出所选请求与 CSV 内容一致；重试所选按钮因临时任务无失败/超时项未在界面点击，已由前端纯函数与服务端路由/任务测试覆盖 |
| 列宽/把手/单元格边界与列偏好持久化 | 通过：默认 112/100 与最小 104/92 下表头文案/漏斗/把手重叠 0、表头不溢出、单元格子元素越界 0；Home/Enter 恢复默认与刷新持久化通过 |
| 控制台与服务端日志 | 通过：实际入口重载后控制台 0 错误、服务端日志无应用异常（手动测试脚本一次 403/误轮询与重启瞬态旧标签页请求旧 chunk 的 404 已确认非应用问题） |
