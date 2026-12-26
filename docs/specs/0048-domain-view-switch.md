## SPEC-0048 域名列表卡片视图与表格视图切换

- 状态：Accepted（2026-12-27 用户确认后按 Draft 实现；自动化/构建/实际入口走查完成，AC-01–AC-06/AC-08 VERIFIED，AC-07 自动校验完成；待用户验收与 skills diff 确认后提交推送）
- 日期：2026-12-27
- 关联：[设计说明](../design/domain-view-switch.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0040](0040-domain-list-sticky-header.md)、[SPEC-0029](0029-table-sticky-horizontal-scrollbar.md)、[SPEC-0039](0039-filter-popover-prototype-alignment.md)

### 目标与用户结果

- 目标：为 `/domains` 域名列表提供用户可主动切换的“表格视图 / 卡片视图”，并保留合理的响应式默认：未手动选择时窄屏（≤800px）默认卡片、桌面默认表格；手动选择写入本地存储并在刷新与跨断点后保持。
- 用户/角色：在桌面和窄屏设备上查看、筛选、选择与操作域名的本地管理员。
- 成功结果：
  - 工具栏提供可见的“表格视图 / 卡片视图”切换控件，任意宽度都能主动切换。
  - 卡片视图在窄屏为单列易读卡片，桌面宽屏为响应式多列网格；身份、状态、到期、注册商、账号、展开详情、编辑/复制等既有卡片内容不丢失。
  - 表格视图保留完整列对比、排序、列头筛选、吸顶表头（桌面）与行右键菜单；窄屏主动选表格时只在表格容器内横向滚动，页面不横向溢出。
  - 切换视图不丢失当前搜索、筛选、排序、页码、每页条数、跨页选择、仅看已选与显示选项；刷新/重新打开/改变窗口宽度时显式选择保持。
  - 卡片视图不显示顶部状态说明行或控制条，所有宽度在工具栏“更多操作”弹窗内具备排序、选择本页全部、列筛选抽屉、显示选项、简洁/详细切换与查看判断标准等价入口，另有分页与批量操作。

### 范围

- 包含：
  - 共享视图模式纯函数与 hook：`apps/web/src/lib/view-mode.ts`、`apps/web/src/lib/use-view-mode.ts`（断点默认、localStorage 持久化、非法/异常回退）。
  - 共享视图切换控件：`apps/web/src/components/table/ViewModeToggle.tsx`（`fieldset` 分组语义、两个原生按钮、图标+文字、`aria-pressed`、键盘可达）。
  - 单行工具栏与“更多操作”弹窗（2026-12-27 用户最终确认“默认控制在一行内，用户自行展开弹窗找更多操作”）：工具栏所有宽度默认单行（分类下拉 + 搜索 + 右对齐“更多”），共享 `ToolbarMoreSheet` 复用 `FilterBottomSheet` 原生模态底部弹窗承载视图切换与条件筛选/列筛选/显示选项/按清单勾选；≤800px 搜索收为图标触发按钮 + `FilterBottomSheet` 搜索弹窗，>800px 保留内联搜索；卡片视图不显示顶部控制条，排序、选择本页全部、简洁/详细切换与查看判断标准统一收进所有宽度的“更多操作”弹窗；计数由页头 meta 与弹窗摘要展示。
  - 域名页与域名表接入：`DomainsPage.tsx`、`DomainTable.tsx`、`styles.css`（卡片样式移出 ≤800 媒体查询并改为响应式网格；移除 ≤800 强制切换 DOM 的隐藏规则；按视图切换吸顶表头/代理滚动条/列筛选入口/排序与全选控件）。
  - 自动化测试（视图解析/持久化/存储异常/控件渲染）与实际入口 8765 走查（1280、801、800、390/320 视口，刷新/跨断点/筛选排序选择保持）。
  - 文档同步：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/domain-view-switch.md` 及受影响的域名列表既有设计说明（吸顶、吸底横滚条、筛选入口、批量条停靠等）中关于“≤800 自动卡片”的表述；根 README 文档索引与规格索引。
  - Skills 真源同步：扩展 `adaptive-responsive-guide`（表格转卡片/页面模式/验收等）与 `admin-console-design`（表格规范、基线、能力分层与参考示例 `table-workbench`）的视图切换规范与参考实现；skills 改动按全局规则展示 diff、经用户确认后单独提交推送。
- 不包含：
  - 账号页、WHOIS 查询结果/历史、同步范围弹层、NS 向导等其他表格新增卡片模板或视图切换。
  - 不修改任何 API、数据库、同步/导出/注册局查询业务逻辑；不改变域名卡片已有字段与兜底规则。
  - 不新增“自动”第三态、URL 参数或恢复默认视图的界面入口；不实现跨标签页实时同步本地存储。
  - 不改变域名页既有筛选（Excel 列头 + Cloudflare 条件层）、显示选项三页签、分页表尾/批量条停靠与右鍵菜单协议。
- 后续阶段：无；其他列表如需卡片视图按独立需求另行立项并复用本次共享 `ViewModeToggle`/`useViewMode` 与卡片模板规范。
- 支持范围：现有 Windows/Linux/macOS Web 与 Electron 共用前端；现代桌面与窄屏浏览器；断点沿用项目 `(max-width: 800px)`。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `ListViewMode = "table" | "card"`；存储键 `domain-dashboard.domains-view-mode.v1`，仅保存 `"table"` 或 `"card"`。非法值、空值与存储不可用按断点默认（≤800 卡片、>800 表格）处理。
  - 存在合法显式选择时始终优先于断点；无显式选择时断点变化自动切换视图。点击任一视图按钮即写入显式选择（含点击当前激活项）。
  - 视图切换不写 URL、不重新请求数据、不重置搜索/筛选/排序/页码/每页条数/仅看已选/已选集合/列偏好；切换后仅渲染一种视图 DOM。
  - 卡片视图在所有宽度通过工具栏“更多操作”弹窗提供：排序下拉（`DomainCardListOptions`，与表头排序共用参数）、选择本页全部（动作项，与表头全选共用 `togglePage`）、简洁/详细切换（`CardDisplayModeToggle`，见 SPEC-0049）、查看判断标准（`StatusHelpDialog`）、列筛选触发与 `FilterGroupTabsPanel`（桌面卡片视图同样可达）、显示选项，另有分页与批量条；卡片内容与既有 `.domain-card*` 模板一致，顶部不渲染状态说明行或控制条。
  - 表格视图在窄屏保持原生 `<table>` + `.table-scroll` 容器内横滚，页面无横向溢出；桌面表格视图保持吸顶工具栏/表头、代理横向滚动条与行右键菜单。卡片视图不启用吸顶表头、不渲染代理滚动条、不启用行右键菜单；≤800 分页表尾静态规则保持。
  - 切换视图卸载表头时关闭已打开的列头筛选锚定气泡但保留已生效筛选；切回桌面表格视图导致工具栏“列筛选”入口不可用时关闭多字段抽屉。
  - 卡片网格使用 `repeat(auto-fill, minmax(min(100%, 320px), 1fr))`：窄屏单列，桌面宽屏多列；不撑宽页面。
  - 工具栏所有宽度默认单行（`.toolbar.toolbar-compact`，`flex-wrap: nowrap`）：分类下拉 + 搜索（>800px 内联输入框；≤800px 收为 `.search-trigger` 图标触发按钮，`aria-label="搜索域名"`，有搜索词时为“搜索域名，已有搜索条件”并带激活态 `data-active="true"`）+ 右对齐“更多”按钮（`.toolbar-more-trigger`，`aria-haspopup="dialog"`/`aria-expanded`/`aria-controls`，有生效筛选时计数徽标与可访问名说明）；计数不占工具栏行，由页头 meta 与弹窗摘要展示；≤800px 分类下拉占据剩余宽度且 320px 文案完整（≤360px 隐藏“更多”按钮图标仅保留文字）；不再保留 `.mobile-sort`/`.mobile-select-all` 工具栏控件。
  - “更多操作”弹窗（`ToolbarMoreSheet` 复用 `FilterBottomSheet`，`<dialog>` 模态、遮罩、拖动条、标题“更多操作”与关闭；≤800px 全宽贴底、>800px 560px 居中贴底；高度自适应最高 `min(680px, calc(100dvh - 24px))`，超限仅正文内滚）：显示域名/已选摘要、“列表视图”区 `ViewModeToggle`（表格视图/卡片视图完整文字、`aria-pressed`；选择后写本地存储并关闭回焦）与动作行（条件筛选带条件数、列筛选在 `isNarrow || viewMode === "card"` 时带已选值数、显示选项、按清单勾选；图标/说明/计数徽标/可访问名，整行最小高度 56px）。动作与既有入口同源：点击先关闭弹窗，再打开 `FilterConditionsPanel`（锚定“更多”按钮）、`FilterGroupTabsPanel`、`DisplayPanel`（锚定“更多”按钮）或既有粘贴/导入 `Dialog`；关闭/取消/Esc/遮罩/完成/Apply 后回焦“更多”按钮，点外不抢焦点；弹窗关闭/Esc/遮罩本身由 `FilterBottomSheet` 回焦“更多”按钮。
  - 搜索弹窗（≤800px，`FilterBottomSheet`，`id="domain-search-panel"`、标题“搜索域名”、`className="toolbar-sheet search-sheet"`、初始焦点在 `#domain-search-input`，含输入清空按钮与固定底栏“清除搜索”（无搜索词禁用）、“完成”）：输入按既有 250ms 防抖写 `q` 与搜索 chip，结果列表在遮罩下实时更新；Enter/完成/Esc/关闭/遮罩关闭并回焦搜索触发按钮；清除搜索清空并聚焦输入；切回 >800px 自动关闭并恢复内联搜索框；有搜索词时触发按钮保持激活态与可访问名提示，chip 保留“搜索：值”及移除入口。
  - 卡片视图不再渲染 `.domain-cards-toolbar`/`.domain-cards-controls`：排序下拉在“更多操作”弹窗“排序”区，“选择本页全部域名/取消本页已选”与“查看判断标准”在动作列表，简洁/详细在“卡片显示”区；所有宽度一致。表格视图的“更多操作”不渲染这些卡片专属分区与动作，窄屏表格视图使用表头排序/全选与列头筛选等价入口且不重复显示。
- 错误与恢复：
  - `localStorage` 读写抛错不阻塞页面；读取错误回退断点默认，写入错误保留本次会话内存态。
  - 列表加载/失败/空态、仅看已选空态行为与现状一致；视图切换不改变其状态。
  - 移除存储键或回退代码可恢复原行为，不涉及数据库/数据迁移。
- 质量目标：切换视图无整页刷新与额外网络请求；390/320 页面无横向溢出；1280 卡片网格多列；卡片与表格的筛选、分页、选择、显示选项和批量条交互不回退。
- 正确结果依据：
  - 2026-12-27 用户确认：仅域名页；断点默认 + 手动持久化（刷新与跨断点共享）；桌面卡片使用响应式网格；扩展 skills 规范并同步 `table-workbench` 参考示例。
  - 项目 [前端表格设计与开发规范](../design/frontend-table-design.md)、[DESIGN.md](../../DESIGN.md)、skills `adaptive-responsive-guide` 的表格转卡片策略与 `admin-console-design` 的表格规范。
  - 作用域/状态核对样例：在 1280 域名页设置筛选、搜索、排序、页码 2、每页 10 并跨页勾选 2 个域名 → 点击“卡片视图”后 URL 查询参数、已选 2、筛选 chips、页码 2、每页 10 不变，卡片仅显示当前页且可继续勾选/展开/打开详情；刷新后仍为卡片视图（写入了显式选择）；缩放至 390 仍为卡片单列；点击“表格视图”后窄屏表格只在 `.table-scroll` 内横滚、页面宽度不超出视口。

### 验收条件

- AC-01 [MUST]：Given 浏览器无 `domain-dashboard.domains-view-mode.v1` 存储，When 打开 `/domains`，Then 视口 `>800px` 显示表格视图、`≤800px` 显示卡片视图；无显式选择时缩放跨过 800px 自动切换对应默认视图；存储值为非法内容或读取抛错时按同一断点默认回退且页面正常渲染。
- AC-02 [MUST]：Given 域名页工具栏，When 在任意宽度点击“更多”打开“更多操作”弹窗并操作“列表视图”，Then 控件以 `fieldset` 分组（可访问名“列表视图”）、含“表格视图”“卡片视图”两个带图标与完整文字的原生按钮、`aria-pressed` 反映当前视图、键盘 Tab/Enter/Space 可切换；点击任一按钮后关闭弹窗、回焦“更多”按钮并仅挂载目标视图 DOM（不同时存在表格与卡片等价 DOM），写入 `"table"`/`"card"` 到存储键；刷新、重新打开及缩放跨断点后保持该显式选择（不再被断点覆盖）；写入抛错时本次会话仍切换。
- AC-03 [MUST]：Given 已设置搜索、Excel 列头筛选、Cloudflare 条件、排序、页码、每页条数、仅看已选与跨页选择，When 在表格与卡片视图间切换，Then URL 参数、chips、结果计数、页码、每页条数、已选总数与筛选内外摘要全部保持，不发起额外数据请求，不把页码重置为 1；若切换前打开了列头筛选锚定气泡，则其随表头卸载关闭且已生效筛选保留；切回桌面表格视图且“列筛选”入口隐藏时关闭多字段抽屉。
- AC-04 [MUST]：Given 进入卡片视图，When 在 1280 宽屏与 390/320 窄屏查看并操作，Then 1280 下卡片按响应式网格多列排布、≤800 窄屏为单列且页面无横向溢出；每张卡片保留域名、状态/账号徽标（带“域名：/账号：”范围前缀）、到期、注册商、账号（按显示列偏好）等字段，并以可见键值结构展示（`dt/dd` 或等价标签-值对，不出现省略字段名只有裸值导致无法辨认字段的情况；窄屏不越界）、选择 checkbox、编辑、展开“更多字段与操作”、查看详情与复制域名及注册局兜底说明；卡片视图不显示顶部状态说明行或控制条，在任意宽度通过“更多操作”弹窗提供排序下拉、“选择本页全部域名/取消本页已选”、简洁/详细切换、查看判断标准、“列筛选”动作（带已选计数徽标）与“显示选项”动作；排序/全选/显示模式/查看判断标准/列筛选抽屉/显示选项/分页/批量条停靠/详情抽屉均可用且操作后关闭弹窗回焦“更多”按钮；卡片不启用吸顶表头、代理横向滚动条与行右键菜单，桌面卡片视图表尾与批量条不重叠且最后一张卡片可完整访问。
- AC-05 [MUST]：Given 在窄屏（≤800）主动选择表格视图或桌面选择表格视图，When 查看表格与滚动，Then 表格仅在 `.table-scroll` 内横向滚动，页面宽度不超出视口；≤800 表格视图不吸顶表头且表尾静态，桌面表格视图保持吸顶工具栏/表头、表头列对齐、代理横向滚动条双向同步与行右键菜单；卡片视图下代理滚动条隐藏、表头吸顶属性清理，≤800 与桌面切换后行选择/排序/筛选/分页/导出行为不回退。
- AC-06 [MUST]：Given 实现与文档完成，When 运行 `pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算）与改动文件 Biome 检查，并在实际入口 `http://127.0.0.1:8765/domains` 加载最新构建走查 1280/801/800/390/320、刷新与跨断点显式选择、筛选/排序/选择保持、卡片网格与窄屏表格、列筛选抽屉、显示选项、批量条与表尾、详情抽屉，Then 命令退出码为 0（全仓 `pnpm check` 的 lint 若仍仅被既有未跟踪 `prototype/filter-popover-draft.html` 阻塞则如实记录且本次改动文件 0 error）；文档与实现及组件 README 同步、规格与设计说明索引登记；实际入口无横向溢出、控制台错误 0、服务端日志无本次引入异常；服务保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password` 与 `buildChanged=false`，未触碰用户未跟踪文件 `prototype/filter-popover-draft.html` 与 `docs/references/`。
- AC-07 [MUST]：Given skills 真源 `skills-for-developer`，When 扩展视图切换与单行工具栏/更多弹窗规范与参考示例后验证，Then `adaptive-responsive-guide` 的 `table-to-card.md`/`page-patterns.md`/`patterns.md`/`SKILL.md`/`acceptance.md` 与 `admin-console-design` 的 `SKILL.md`/`tables.md`/`table-baseline.md`/`table-capability-layers.md`/`table-standards-map.md` 记录“断点默认 + 手动持久化”的优先级、默认矩阵、单行工具栏 + 更多操作弹窗、搜索弹窗、卡片网格与键值字段、等价入口、切换状态保持与验收；`table-workbench` 示例提供可运行视图切换与卡片视图、纯函数/控件测试及 README 记录；示例 `pnpm test`/`pnpm build`、`check-skills.py --no-harness --strict`、`check-links.py` 与链接校验通过；skills 改动与项目改动分开，按全局规则在用户确认 diff 后提交推送。
- AC-08 [MUST]：Given 域名页任意宽度（重点 320/390/801/1280/1594/1920），When 查看并操作单行工具栏与弹窗，Then 默认工具栏单行（分类下拉 + 搜索 + 右对齐“更多”，高度 36px 且无换行/无横向溢出/页面横向溢出 0；320 分类文案完整且 ≤360px “更多”按钮隐藏图标仅保留文字；计数由页头 meta 与弹窗摘要展示）；>800px 搜索为内联输入框且不渲染搜索触发按钮，≤800px 无内联输入框，点击搜索触发按钮（`aria-haspopup="dialog"`/`aria-expanded`/`aria-controls`）打开底部搜索弹窗（标题“搜索域名”、输入自动聚焦、视口内；输入关键词按既有防抖更新 URL `q`/列表/chips，触发按钮呈激活态并更新可访问名；Enter/完成/Esc/关闭/遮罩关闭并回焦触发按钮；清除搜索恢复空并聚焦输入；切回桌面自动关闭）；点击“更多”按钮打开 `ToolbarMoreSheet` 弹窗（≤800px 全宽贴底、>800px 560px 居中贴底、高度自适应或正文内滚、在视口内）：含摘要、列表视图切换（选择后写存储、关闭并回焦）与条件筛选/列筛选（≤800px 或卡片视图）/显示选项/按清单勾选动作（计数徽标与可访问名），选中后关闭弹窗并打开对应条件面板/列筛选抽屉/显示选项面板/粘贴弹窗，关闭或取消后回焦“更多”按钮；弹窗 Esc/遮罩/关闭按钮回焦“更多”按钮；卡片视图所有宽度在弹窗内提供“排序”“卡片显示”分区与“选择本页全部域名/取消本页已选”“查看判断标准”动作项（顶部无控制条），表格视图不渲染这些卡片专属内容，窄屏表格视图使用表头等价入口且不重复显示。

### 风险与恢复边界

- 影响面：域名页前端视图层与共享表格组件说明/样式；新增 `apps/web/src/lib/view-mode.ts`、`use-view-mode.ts`、`apps/web/src/components/table/ViewModeToggle.tsx` 及测试；修改 `DomainsPage.tsx`、`DomainTable.tsx`、`styles.css`；不改服务端、共享包 API、数据库或其他页面。
- 风险等级：L1（纯前端展示与本地偏好变更；不改变数据、权限或外部接口；失败可回退代码或清空本地存储键恢复断点默认）。
- 恢复边界：改动可按文件回退；不迁移/删除任何已有本地偏好键与数据库数据；浏览器控制台与日志异常可直接通过回退视图渲染与存储键清理止损。

### 设计说明

见 [域名列表视图切换设计](../design/domain-view-switch.md)（包含参考实现/复用清单、关键决策、视图解析机制图、切换时序、失败/回滚与验证计划）。

### 任务

- T-01：共享视图模式与切换控件：实现 `view-mode.ts`、`use-view-mode.ts`、`ViewModeToggle.tsx` 与单元测试（断点默认、显式持久化覆盖、非法值与存储异常回退、按钮语义与切换回调）
  - AC：AC-01、AC-02
  - 依赖：无
  - 范围：`apps/web/src/lib/view-mode.ts`、`apps/web/src/lib/use-view-mode.ts`、`apps/web/src/components/table/ViewModeToggle.tsx`、`apps/web/src/lib/icons.tsx`（如需新增 table/cards 图标）、`apps/web/test/view-mode.test.ts`
  - 完成：纯函数与控件单测通过；断点/持久化/异常路径覆盖
  - 验证：`pnpm --filter @domain-dashboard/web test`
  - 证据：E1：`apps/web/test/view-mode.test.ts` 7 项通过（断点默认、显式覆盖、非法值回退、存储读写与异常、`ViewModeToggle` 语义/回调）；`pnpm --filter @domain-dashboard/web typecheck` 通过；全量 `pnpm test` 中 web 33 文件/169 项通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：域名页与域名表接入视图切换与单行工具栏收纳：工具栏控件、按视图渲染单一 DOM、卡片样式移出媒体查询并改响应式网格、窄屏表格横滚、排序/全选/列筛选/显示选项/吸顶/代理滚动条/批量条与状态保持；全宽度单行工具栏、“更多操作”底部弹窗、搜索弹窗与卡片视图列表头能力收进“更多操作”弹窗
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-08
  - 依赖：T-01
  - 范围：`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/components/DomainTable.tsx`、`apps/web/src/styles.css`、`apps/web/src/components/table/ToolbarMoreSheet.tsx`、`apps/web/src/components/table/FilterBottomSheet.tsx`
  - 完成：1280/801/800/390/320 与 1594/1920 下默认与手动切换、刷新/跨断点持久化、单行工具栏、搜索/更多弹窗与等价入口均通过
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、实际入口 8765 走查
  - 证据：E2：`DomainsPage`/`DomainTable`/`styles.css` 接入 `ViewModeToggle`/`useViewMode`；卡片字段改为 `detail-pairs domain-card-fields` 键值对（到期/注册商/账号，状态徽标保留范围前缀）；卡片样式移出媒体查询并改为响应式网格；桌面卡片列筛选抽屉 `>=801px` 为 560px 居中贴底；`FilterBottomSheet` 支持 `id`/`className`/`initialFocusRef`/`footer` 与 `toolbar-sheet` 自适应高度；`ToolbarMoreSheet` 统一承载视图切换与条件筛选/列筛选/显示选项/按清单勾选动作。E5：`toolbar-more-sheet.test.ts` 3 项通过（web 34 文件/172 项），`pnpm typecheck`、`pnpm test`、`pnpm build`（首屏预算 373.16 kB minified / 114.78 kB gzip）通过，改动文件 Biome 0 error；实际入口 8765 走查 320/390/801/1280/1594/1920 工具栏均单行（36px），320 分类文案完整、≤360 隐藏“更多”图标，390/320 搜索弹窗输入聚焦/防抖写 `q`/激活态/清除聚焦/Enter/Esc 回焦，1280/390 “更多操作”弹窗摘要/视图切换/动作打开条件面板、列筛选抽屉、显示选项、粘贴弹窗并回焦“更多”按钮，弹窗在 1280 为 560px 居中贴底且不越出视口，页面横向溢出 0；已实际查看截图 `domains-compact-320.png`、`domains-compact-320-more.png`、`domains-compact-390.png`、`domains-compact-390-search.png`、`domains-compact-1280-desktop.png`、`domains-compact-1280-more.png`、`domains-compact-1280-card.png`、`domains-compact-1280-column.png`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：项目文档同步与实际入口交付验收：更新 `DESIGN.md`、`frontend-table-design.md`、表格组件 README、域名列表相关设计说明与索引；完成 8765 走查、截图查看、日志与控制台检查、服务模式复核
  - AC：AC-06
  - 依赖：T-02
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/domain-list-sticky-header.md`、`docs/design/table-sticky-horizontal-scrollbar.md`、`docs/design/domain-column-filters.md`、`docs/design/dual-filter-entry.md`、`docs/design/domain-row-context-menu.md`、`docs/design/table-pagination-bottom-dock.md`、`docs/design/domain-view-switch.md`、`docs/specs/0048-domain-view-switch.md`、`docs/specs/README.md`、`README.md`
  - 完成：文档与实现一致；实际入口证据完整；WP1–WP5 无未解决阻断
  - 验证：`pnpm check`（记录既有未跟踪文件 lint 阻塞）、`pnpm build`、改动文件 Biome、实际入口走查
  - 证据：E3：文档同步完成；常驻服务以隐藏窗口（`MainWindowHandle=0`）保模式重启（`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，`ops status` 为 `running=true/status=ok`）；实际入口 `http://127.0.0.1:8765/domains?pageSize=10` 走查（证据在仓库外 `view-switch-evidence/`）：无偏好 1280 表格/800 卡片/801 表格/390 卡片且缩放自动跟随、存储为 `null`；桌面切卡片写入 `card`，刷新/跨断点保持；页面 2 + `sort=provider&order=asc` + 已选 1 条切换卡片后 URL/页码/排序/已选/批量条摘要不变，卡片 10 张、子元素越界 0，字段键 `到期/注册商/账号` 与值成对、状态徽标含 `域名：/账号：` 范围前缀、旧 `.domain-card-meta` 不存在；1280 卡片 2 列、1594 卡片 3 列、390/320 单列且页面横向溢出 0；卡片视图排序下拉（`provider:asc`）、选择本页全部、“列筛选”（1280 卡片视图打开 560px 居中底部抽屉，`left=355/right=915` 于 1280 视口）、显示选项、分页、批量条可用；桌面卡片不渲染代理横向滚动条且清理 `data-sticky-head`；390 主动切表格写入 `table`，表格仅在 `.domains-table-scroll` 内横滚（`scrollWidth-clientWidth=1412`）、页面溢出 0、表尾 `static`、代理横向滚动条可见、无吸顶属性，刷新保持表格；1280 表格 `data-sticky-head="native"`、`th position=sticky`、代理条可见；清空存储后恢复断点默认；浏览器控制台错误 0；服务端日志 `bad=0`/`err_size=0`；已实际查看截图 `domains-card-1280.png`、`domains-card-390.png`、`domains-card-320.png`、`domains-table-390.png`；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 个 Biome a11y 错误（typecheck 与测试已分别通过）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：skills 真源扩展（规范 + `table-workbench` 参考示例）：更新 `adaptive-responsive-guide` 与 `admin-console-design` 规范，示例增加视图切换、响应式卡片与测试，运行校验脚本，展示 diff 并待用户确认后提交推送
  - AC：AC-07
  - 依赖：无（可与 T-01–T-03 并行设计与实现）
  - 范围：`C:/repos/skills-for-developer/skills/adaptive-responsive-guide/`、`C:/repos/skills-for-developer/skills/admin-console-design/`、`C:/repos/skills-for-developer/README.md`
  - 完成：规范与示例通过测试/构建/校验；diff 经用户确认后提交并推送 `origin`/`github`/`gitee`
  - 验证：示例 `pnpm test`/`pnpm build`；`python scripts/check-skills.py --no-harness --strict`、`python scripts/check-links.py`、`powershell -ExecutionPolicy Bypass -File scripts/link-skills.ps1 -Harness all -VerifyOnly`
  - 证据：E4：skills 真源规范更新（`adaptive-responsive-guide` 的三机制/优先级/卡片键值/验收；`admin-console-design` 的表格、基线、能力分层、标准索引与 `table-workbench` README/示例）；`table-workbench` 新增 `view-mode.ts`/`use-view-mode.ts`/`ViewModeToggle.tsx`/`DemoCards.tsx` 与 `tests/view-mode.test.ts` 7 项；示例 `pnpm test` 10 文件/36 项通过、`pnpm build` 通过；`check-skills.py --no-harness --strict`（58 skills）通过、`check-links.py`（1784 链接/0 问题）通过、`link-skills.ps1 -Harness all -VerifyOnly` 全部通过；skills 改动待用户确认 diff 后单独提交推送
  - 状态：IMPLEMENTED
  - 下一步：展示 skills diff 并待用户确认后提交推送
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认断点默认 800；`view-mode.ts` 解析顺序 | `lib/view-mode.ts`、`use-view-mode.ts`、`DomainsPage.tsx` | 单测 + 浏览器 1280/801/800/390 | E1/E2/E3 | PASS |
| AC-02 | 用户确认手动持久化；共享控件契约；“更多操作”弹窗内视图切换 | `ViewModeToggle.tsx`、`ToolbarMoreSheet.tsx`、`use-view-mode.ts`、`DomainsPage.tsx` | 单测 + 浏览器刷新/跨断点/弹窗切换 | E1/E2/E5 | PASS |
| AC-03 | 既有筛选/分页/选择状态与自然路径 | `DomainsPage.tsx`、`DomainTable.tsx` | 单测/组件 + 浏览器走查第 2 页排序选择 | E2/E3 | PASS |
| AC-04 | 用户确认宽屏响应式网格；卡片模板/键值字段与等价入口 | `DomainTable.tsx`、`styles.css`、`DomainsPage.tsx` | 浏览器量测/截图 1280/1594/390/320 | E2/E3 | PASS |
| AC-05 | 既有吸顶/横滚/右键/表尾协议 | `DomainTable.tsx`、`styles.css`、`useStickyTableHead` 接线 | 浏览器走查 1280/390 | E2/E3 | PASS |
| AC-06 | 项目交付门禁、文档与常驻服务验证 | 上述文件 + 文档 | `pnpm typecheck`/`test`/`build`/Biome/浏览器/日志/ops status | E3 | PASS |
| AC-07 | 用户确认扩展 skills 规范与参考示例 | skills 真源文件与 `table-workbench` | 示例 test/build + skill 校验脚本 | E4 | PASS |
| AC-08 | 用户确认“默认控制在一行内，用户自行展开弹窗找更多操作”与搜索弹窗 | `ToolbarMoreSheet.tsx`、`FilterBottomSheet.tsx`、`DomainsPage.tsx`、`DomainTable.tsx`、`styles.css` | 单测 + 浏览器 320/390/801/1280/1594/1920 走查 | E5 | PASS |

### 规格变更记录

- 2026-12-27：新建 Draft，记录用户确认的范围（仅域名页）、默认/持久化策略（断点默认 + 手动持久化）、宽屏卡片响应式网格、skills 规范与参考示例同步。
- 2026-12-27：用户补充要求卡片视图结构化展示字段、保留键名/标签（状态徽标范围前缀、到期/注册商/账号等 `dt/dd` 键值对），已同步项目实现、设计/规格/文档与 skills 规范/示例并重验；同日完成实现、自动化与 8765 实际入口走查，记录 E1–E4 与 RTM；待用户验收与 skills diff 确认后提交。
- 2026-12-27：用户追问窄屏按钮收纳并选定方案 A（主操作 + 更多菜单），随后进一步要求搜索框收纳到面板/弹窗内；最终明确“默认控制在一行内，用户自行展开弹窗找更多操作”。实现改为所有宽度单行工具栏（分类 + 搜索 + 右对齐“更多”），`ToolbarMoreSheet` 底部弹窗承载列表视图切换与条件筛选/列筛选/显示选项/按清单勾选动作；≤800px 搜索改为 `FilterBottomSheet` 底部搜索弹窗（桌面保留内联搜索）；排序/选择本页位于卡片控制条，窄屏表格使用表头等价入口；移除旧 `ToolbarMoreMenu`、`.mobile-sort`/`.mobile-select-all` 与工具栏计数行；同步设计/规格/文档/skills 与 `table-workbench` 规范，新增并验证 AC-08（E5）。
- 2026-12-27：后续需求变更由 [SPEC-0049](0049-domain-card-display-mode.md) 与 [SPEC-0050](0050-domain-toolbar-adaptive.md) 承接：卡片新增简洁/详细显示模式与简洁“更多字段与操作”推开式右侧抽屉/底部弹窗；宽屏工具栏改为按容器宽度三档自适应，中/宽档行内直接露出条件筛选/显示选项/视图切换，不再全部收纳进“更多操作”弹窗；本节此前关于“所有宽度全部收进更多操作弹窗”和卡片内联展开的描述作为历史记录保留。
- 2026-12-27：用户补充确认“卡片视图下，列表头的功能也收纳到更多，不必摆出来，尤其是手机端”，并选择所有宽度收进更多；卡片视图移除顶部状态说明行与控制条（不再使用 `.domain-cards-controls`/`.domain-cards-toolbar`），排序、选择本页全部、简洁/详细切换与查看判断标准统一放入所有宽度的“更多操作”弹窗，表格视图不出现卡片专属内容；AC-04/AC-08 与相关设计文档同步更新，实测/自动化证据见 [SPEC-0049](0049-domain-card-display-mode.md) E2/E4 与 [SPEC-0050](0050-domain-toolbar-adaptive.md) E2/E4。
