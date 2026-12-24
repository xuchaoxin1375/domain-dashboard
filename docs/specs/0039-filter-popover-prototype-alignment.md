## SPEC-0039 列头值筛选弹窗原型对齐与窄屏底部抽屉

- 状态：Implemented（2026-12-24 用户确认设计说明与规格；T-01..T-04 实现、自动化门禁、隔离走查、生产 `8765` 同模式隐藏重启与实际入口核验、用户验收均通过；待提交同步）
- 日期：2026-12-24
- 关联：[设计说明（列头值筛选弹窗原型对齐设计）](../design/filter-popover-prototype-alignment.md)、[域名筛选器固定外框与图标化操作布局设计](../design/filter-popover-fixed-frame.md)、[域名列表双筛选入口与可复用筛选原语设计](../design/dual-filter-entry.md)、[账号列表双筛选入口设计](../design/account-dual-filter-entry.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[SPEC-0031](0031-filter-popover-fixed-frame.md)、[SPEC-0036](0036-dual-filter-entry.md)、[SPEC-0038](0038-account-dual-filter-entry.md)

### 目标与用户结果

- 目标：按用户确认的方向，将 `prototype/filter-popover-draft.html`（设计稿 v4）与 `http://127.0.0.1:8772/` 的纯 React 参考原型能力落到账号页与域名页共用的列头值筛选弹窗：桌面补齐表格排序条、选项名称/计数排序、重复项/唯一项与说明、导出菜单（计数 CSV / 筛选结果）；窄屏升级为真实底部抽屉与左滑“仅看此项”（含键盘/读屏等价入口），同时保持即时生效、选项默认字段原顺序与既有双入口/URL/API/导出语义。
- 用户/角色：在桌面与窄屏浏览器管理多注册商账号与域名的本地管理员；需要在可见列值清单中快速排序、批量按出现次数选择、导出计数，并在窄屏用触控或键盘完成同一筛选任务。
- 成功结果：
  - 桌面列头筛选气泡保持 320×380px 锚定外框与宽度持久化，新增可排序字段的升序/降序条、搜索行内“原序 / 名称 / 计数”排序、批量行“全选(N) / 反选 / 重复项 / 唯一项 / ⓘ说明”、导出菜单（CSV 计数与筛选结果）与既有行悬停“仅看此项”。
  - 账号页与域名页桌面行为一致但字段能力按真实可排序列差异化：账号 4 个列头字段均可排序；域名仅域名状态/注册商排序，账号状态/账号不显示排序条。
  - 窄屏 `<=800px` 工具栏“列筛选”打开 4 字段页签底部抽屉，账号表头漏斗打开单字段底部抽屉；具有遮罩、拖动条、标题关闭、字段页签、固定外框与底栏、44px 行高、左滑 84px 揭示“仅看此项”且无蓝色透色；键盘 Tab 可聚焦并展开操作，关闭/遮罩/Esc 回焦触发入口。
  - 选项默认顺序与现有实现完全一致；导出计数 CSV 由前端按当前字段全部选项原序生成（BOM、转义、带来源与时间文件名）且不关闭面板；导出筛选结果复用各页既有流程。
  - URL/API、两层 AND、chips、清除范围、同字段重叠说明、`fresh` 阈值 0 说明、分面/内存计数、列宽/排序/分页/选择/批量条/吸底横向滚动条与既有回归全部保持；无新增后端接口或数据迁移。

### 范围

- 包含：
  - 共享筛选组件：`apps/web/src/components/table/ColumnFilterPopover.tsx`、`FilterOptionList.tsx`、`FilterOptionRow.tsx`、`FilterPopoverFooter.tsx`、`FilterGroupTabsPanel.tsx`；新增 `FilterBottomSheet.tsx`、`useSwipeRevealRow.ts` 与筛选子弹组件（排序条、搜索行、批量行、说明浮层、导出菜单）。
  - 纯函数与工具：`apps/web/src/lib/filter-selection.ts`、新增 `filter-option-utils.ts`、`filter-export.ts`、`apps/web/src/lib/icons.tsx` 补充 `sortAsc`/`sortDesc`/`listCount`/`filterX` 图标与 web 单测。
  - 页面接线：`apps/web/src/pages/AccountsPage.tsx`、`DomainsPage.tsx` 传入可排序列元数据/排序回调、`narrow` 与导出菜单回调；窄屏 `FilterGroupTabsPanel` 切换为底部抽屉（移除锚定与宽度配置传参）；账号窄屏表头漏斗使用单字段底部抽屉。
  - 共享样式：`apps/web/src/styles.css` 中 `.filter-option-*` / `.column-filter-*` / `.filter-popover-footer` / `.filter-group-*` 的扩展与清理，新增底部抽屉、排序条、批量行、说明浮层、导出菜单、左滑裁剪层样式；只使用 `DESIGN.md` 语义令牌。
  - 文档：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、[filter-popover-fixed-frame.md](../design/filter-popover-fixed-frame.md)、[dual-filter-entry.md](../design/dual-filter-entry.md)、[account-dual-filter-entry.md](../design/account-dual-filter-entry.md)、[anchored-popover-panels.md](../design/anchored-popover-panels.md) 中列头筛选/窄屏面板/底栏/宽度相关现状同步，以及本文、设计说明与索引。
- 不包含：
  - 不实现原型中的草稿/取消/确认模式；保持即时生效、无草稿层。
  - 不改变 Cloudflare 条件层、字段/操作符/草稿应用、URL `condition`/`match`、Excel 列头字段集合与字段内 OR/字段间 AND、计数口径。
  - 不改变 URL/导出 API/服务端 schema/导出列/格式/服务端文件名；不新增 facets/导出/排序接口、数据库迁移或 `openapi.json` 变化。
  - 不实现颜色排序、按条件筛选、协作可见性、会员导出等电子表格专有能力；不修改 `prototype/filter-popover-draft.html`、`docs/references/` 或其他并行文件。
  - 不改变表格列宽拖拽/列顺序/显示选项/分页/选择/批量条/吸底横向滚动条/域名卡片视图/账号表窄屏横向滚动结构；不改变生产运行模式。
- 支持范围：项目现有桌面与窄屏 Chromium 验收（Windows PowerShell）；本地单用户控制台；隔离实例与生产 `8765` 按常驻服务门禁验证。

### 约束与正确结果依据

- 即时生效与 URL 契约：列头/分组/单字段窄屏抽屉的勾选、取消、全选、反选、重复项、唯一项、仅看此项、清除与排序均即时生效；选择写重复列参数并 `page=1`（保留 `q`/`condition`/`match`/排序/`pageSize`）；排序写 `sort`/`order` 并 `page=1` 且保持面板打开；关闭不回滚；无新增 URL 参数或状态副本。
- 排序语义：表格排序条仅当字段真实可排序时显示；账号 `account/provider/status/skipSync` 均可排序（`sortAccounts` 支持）；域名 `status`/`provider` 可排序，`accountStatus`/`account` 不可排序不显示；高亮由当前 `sort`/`order` 决定，表头排序状态同步。
- 选项排序语义：默认严格保持 props 传入的原顺序；`名称` 升序/降序按标签本地化比较（并列按 id），`计数` 降序/升序按出现次数（并列按标签/id）；再次点击当前激活项反转方向；`原序` 恢复传入顺序；计数不可用（加载/错误/缺计数）时禁用计数排序并说明；排序仅影响当前字段可见清单，不改变选中/URL/计数。
- 批量语义：所有批量动作仅作用于当前搜索后可见且未禁用选项；全选/反选保留搜索外已选；重复项把当前字段选择替换为可见 `count > 1` 项，唯一项替换为可见 `count === 1` 项；无匹配、加载中、计数不可用时禁用并说明。说明浮层解释桌面悬停/键盘聚焦与窄屏左滑/键盘 Tab 等价入口。
- 导出一致性：导出菜单提供 `导出计数`（CSV）与 `导出筛选结果`；计数回调传入当前字段 key、标签与全部 `options`（原顺序，不受搜索/排序影响）；CSV 为 UTF-8 BOM + CRLF + 表头 `value,count` + 每行 `escapeCsv(label),count`，正确转义逗号/引号/换行；文件名遵循 `domain-dashboard_accounts_counts_<fieldKey>_<YYYYMMDD-HHmmss>.csv` / `domain-dashboard_domains_counts_<fieldKey>_<YYYYMMDD-HHmmss>.csv`；结果数 0 时导出按钮/导出结果禁用并说明；无选项或计数不可用时导出计数禁用并说明；导出计数不关闭面板；导出筛选结果复用既有账号直接 XLSX 与域名导出范围弹层流程。
- 窄屏抽屉与可访问性：真实 `<=800px` 视口使用原生 `<dialog>` `showModal()` 顶部层；高度 `min(660px, calc(100dvh - 24px))` 且不越出视口；遮罩、拖动条、标题、关闭、多字段页签、固定底栏、唯一滚动清单；初始焦点容器/标题，背景 inert，Tab 焦点圈定；关闭/遮罩/Esc/完成回焦触发入口；`Esc` 先关导出菜单/说明再关抽屉；行高 >=44px、底栏按钮高 36px 且 393px 单行可点、320px 可换行不横向溢出；页签支持点击与方向键/Home/End，`<=360px` 2×2 网格。
- 左滑与防漏色：行容器裁剪，内容宽度 `calc(100% - offset)`，右侧揭示裁剪层宽 `offset`（`overflow: hidden`，内含固定 84px 按钮靠右），统一 `--filter-swipe-offset` 驱动；任意行、字段、滚动位置、拖动中、拖回中、松开关闭后蓝色像素只出现在揭示裁剪层，关闭后为 0；方向锁定 >6px、最大 84px、半程/速度 >=0.35px/ms 吸合、一次只开一行、抑制拖动后 click、`pointercancel` 恢复、过渡约 150ms 且 reduced-motion 收敛。
- 可访问等价入口：窄屏揭示层按钮保留在 DOM 与 Tab 顺序，聚焦时自动展开该行并可激活，带完整 `aria-label`；操作后回焦该行复选框；列表上方显示可见左滑提示，说明浮层包含键盘/读屏等价说明；不使用纯隐藏手势作为唯一入口。
- 正确结果依据：用户 2026-12-24 确认（账号页+域名页共享升级、全部对齐原型增强、保持即时生效、选项默认保留字段原顺序）；`prototype/filter-popover-draft.html` 设计稿 v4 与 8772 纯 React 参考原型；skills `admin-console-design/references/filter-option-popover.md`、`filter-presets.md`、`table-operation-styles.md`；项目既有 SPEC-0031/0036/0038 与 `DESIGN.md`/表格规范/常驻服务规则。
- 质量目标：`pnpm typecheck`、全量 `pnpm test`、改动文件 Biome、`pnpm build`（首屏预算）通过；无 API 变更（确认 `openapi:generate` 无 diff）；`pnpm check` 如有既有 lint 阻塞如实记录；隔离浏览器桌面与窄屏走查、左滑像素/几何/焦点/键盘/CSV 下载与回归证据齐全，控制台与服务端日志无异常；生产 `8765` 同模式隐藏重启后实际入口验证通过并经用户验收。

### 验收条件

- AC-01 [MUST] Given 桌面账号页与域名页：When 打开 4 个列头筛选字段的锚定气泡，Then 保持无重复标题、320×380px 固定外框（视口不足夹取）、列头宽度 280–720px 可拖动/键盘/Esc/Enter/双击按既有存储键持久化、唯一滚动值与固定底栏；加载/错误/空/无匹配时外框不跳动且不伪造计数；勾选/取消/全选/反选/仅看此项/清除即时写入 URL 与 chips、重置 `page=1`、保持面板打开与焦点；行悬停/键盘聚焦“仅看此项”推进计数并保持计数可见、标签省略且有完整 title；清除/完成/Esc/点外关闭与回焦语义保持不变；无草稿/取消/确认模式，表格列宽/列顺序/排序/分页/选择/批量条/吸底横向滚动条不因新控件受阻。
- AC-02 [MUST] Given 桌面列头气泡且字段可排序：When 查看顶部排序条或点击升序/降序，Then 账号 4 个列头字段（`account/provider/status/skipSync`）与域名 `status`/`provider` 显示排序条并按 URL `sort`/`order` 高亮当前项；域名 `accountStatus`/`account` 不显示排序条；点击升序/降序分别写入 `sort=<字段>`、`order=asc|desc`、`page=1`（保留 `q`、列筛选、条件层、chips 与 `pageSize`），不关闭气泡/其他面板，表头排序高亮与数据顺序同步；当前按其他列排序时两按钮均不高亮；按钮具备 `aria-pressed` 与含字段名的可访问名。
- AC-03 [MUST] Given 桌面或窄屏列头值清单：When 输入/清除搜索、点击“原序/名称/计数”排序或重复点击激活项，Then 默认原序与传入 `options` 顺序完全一致；名称按标签本地化升/降序、计数按出现次数降/升序（并列按标签/id），`原序` 恢复原顺序；搜索按标签或 ID 忽略大小写过滤，清空回焦输入框并回顶，搜索外已选保持；计数不可用（加载/错误/缺计数）时禁用计数排序并说明原因；选项排序只改变当前字段可见清单，不改变选择/URL/计数；切换字段页签保留当前面板打开期间各字段搜索词与选项排序，关闭重开回到原序/空搜索。
- AC-04 [MUST] Given 桌面或窄屏列头值清单：When 使用批量行 `全选(N) / 反选 / 重复项 / 唯一项` 或 `ⓘ` 说明，Then `全选` 三态正确且 N 为当前搜索可见可选值数；全选/反选只作用于当前可见可选值并保留搜索外已选；重复项/唯一项把当前字段选择替换为当前可见 `count>1`/`count===1` 项；加载中、无可见可选项、计数不可用或无匹配时对应按钮禁用并具备可读 title 原因；操作即时写 URL、保持面板与焦点；`ⓘ` 打开 `role="dialog"` 操作说明（含桌面悬停/键盘与窄屏左滑/键盘 Tab 等价说明），`aria-expanded` 更新，关闭/Esc/点外只关说明并回焦 `ⓘ`，不关闭面板；打开说明与导出菜单互斥，Esc 先关内层；说明浮层在 320px 与抽屉内不溢出。
- AC-05 [MUST] Given 桌面或窄屏列头气泡/抽屉：When 点击“导出 N ▾”打开菜单并选择导出计数或导出筛选结果，Then 底栏左侧为清除筛选与导出菜单按钮、右侧为完成，菜单 `role="menu"` 含“导出计数（CSV）”与“导出筛选结果”，结果数 0 或导出不可用时按钮禁用并说明；无可用选项或计数不可用时计数项禁用并说明；菜单面板内展开不越出面板/视口（320px 含抽屉内）；键盘打开聚焦首个可用项、方向键/Home/End 移动、Enter/Space 触发、Esc 只关菜单并回焦导出按钮、点外只关菜单、打开菜单收起说明；导出计数调用宿主回调传入当前字段 key/标签与全部原序 options，浏览器下载带 UTF-8 BOM/CRLF/`value,count` 表头/正确 CSV 转义的计数文件，文件名符合 `domain-dashboard_accounts_counts_<fieldKey>_<YYYYMMDD-HHmmss>.csv` 或 `domain-dashboard_domains_counts_<fieldKey>_<YYYYMMDD-HHmmss>.csv`，面板保持打开并给出成功 toast；导出筛选结果调用各页既有流程（账号关闭气泡导出 XLSX；域名关闭气泡打开预选 filtered + XLSX 的导出弹层）；不新增服务端接口或改变导出结果文件。
- AC-06 [MUST] Given 窄屏视口 `<=800px`（393×852、320×720）：When 点击工具栏“列筛选”（两页）或账号表头漏斗，Then 使用原生 `<dialog>` 模态底部抽屉：全宽贴底、高度 `min(660px, calc(100dvh - 24px))`、遮罩、拖动条、标题与关闭、账号表头单字段无页签/工具栏 4 字段页签（已选计数徽标、方向键/Home/End、`<=360px` 2×2）、排序条（按字段可排序）、搜索+选项排序、批量行+说明、固定底栏、唯一滚动清单；393px 底栏单行可点、320px 可换行且页面与抽屉无横向溢出；行高 >=44px；打开初始焦点在容器/标题而非关闭按钮；背景 inert、Tab 焦点圈定；关闭按钮/完成/Esc/遮罩关闭后回焦对应触发入口；窄屏单字段抽屉与工具栏抽屉/条件筛选互斥；表头漏斗仍可用；不再使用锚定式分组面板或窄屏面板宽度持久化。
- AC-07 [MUST] Given 窄屏底部抽屉中的值清单：When 查看提示、左滑任意行、拖回/轻扫/取消、点击或键盘 Tab 聚焦“仅看此项”，Then 列表上方显示左滑提示；行结构以 `--filter-swipe-offset` 同时控制内容宽度与右侧揭示裁剪层宽度（操作按钮固定 84px 在裁剪层内）；方向锁定 >6px、最大 84px、半程或速度 `>=0.35px/ms` 吸合、一次仅一行展开、拖动已展开另一行时旧行收起、松手/取消抑制误 click、过渡约 150ms 且 reduced-motion 收敛；逐字段/逐行/不同滚动位置与拖动中/拖回中/关闭后蓝色像素只在揭示裁剪层内且关闭后为 0，内容区无蓝色/白色透色线；揭示按钮保留在 Tab 顺序，Tab 聚焦自动展开并可见，Enter/Space 触发“仅看此项”后回焦该行复选框，带“仅看<字段>：<值>”可访问名；触屏点击/勾选/标签不受手势阻断。
- AC-08 [MUST] Given 两页既有功能与本次增强叠加：When 在账号页与域名页执行筛选/排序/批量/仅看此项/清除/chips/搜索/刷新分享/导出与表格回归，Then 既有重复 URL 参数（`accountId/provider/status/sync` 与域名 `status/accountDisplayStatus/provider/accountId`）与 `condition`/`match` 两层 AND、旧单值链接、严格导出 API、客户端内存计数与域名 facets 加载/错误/重试、同字段重叠说明与 `fresh` 阈值 0 说明、各层清除与 chips 保持；排序与筛选互不覆盖；域名页窄屏仍为卡片视图、账号页窄屏仍保留横向滚动表格与表头漏斗/工具栏双入口；表格默认/最小列宽下表头文案、排序图标、漏斗与列宽把手重叠为 0，单元格不越界；控制台错误 0、服务端错误日志 0 行；证据存仓库外。
- AC-09 [MUST] Given 实现与验证完成：When 同步文档并运行 `pnpm typecheck`、全量 `pnpm test`、改动文件 Biome、`pnpm build`（含首屏预算）、`pnpm check`（如实记录既有阻塞）、隔离实例桌面/窄屏/左滑像素/键盘/焦点/CSV 下载/回归走查，Then 文档（`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、相关既有设计文档、本文、设计说明与索引）与实现一致；确认无 API/OpenAPI 变化；经用户确认后按原模式隐藏窗口重启生产 `8765` 并独立复核 `status --json`（`running=true`、`status=ok`、`mode`/`bindHost`/`port`/`authMode` 与预期一致、`buildChanged=false`）及实际入口 `/accounts`、`/domains` 加载最新构建、控制台/日志无异常；保留 `prototype/filter-popover-draft.html` 与 `docs/references/` 并行未跟踪文件，用户验收通过后再提交与同步。

### 风险与恢复边界

- 影响面：账号页与域名页共享的列头筛选组件与样式、两页排序/导出接线、新增纯函数与图标、相关设计文档；无服务端/API/schema/数据库改动。
- 风险等级：L2（跨两页共享交互层、原生模态与触控/键盘可访问性、左滑像素结构与 CSV 下载；通过纯函数单测、隔离浏览器多视口/手势/键盘/像素与几何走查、生产实际入口验证收敛）。
- 恢复边界：无数据库迁移与数据写入、无外部 API 调用；纯前端改动可整体回退到 `b392ff4`，筛选状态/URL/API 与导出结果文件不受破坏；桌面列头宽度存储键保持不变，旧窄屏分组宽度键仅不再读取。
- 并行改动保护：保留未跟踪 `prototype/filter-popover-draft.html` 与 `docs/references/`，不修改不暂存；实现前检查工作区并行改动并只暂存本次 hunk。

### 设计说明

参考实现/复用清单（表格门禁）、组件边界、桌面与窄屏布局规格、排序/批量/导出/左滑/可访问规则、页面接线、机制图、关键决策、失败回滚与验证计划见 [列头值筛选弹窗原型对齐设计](../design/filter-popover-prototype-alignment.md)。确认本规格与设计后开始实现。

### 任务

- T-01：桌面排序条与选项排序（账号页 + 域名页）
  - AC：AC-01、AC-02、AC-03
  - 依赖：无
  - 范围：`FilterOptionList`/`ColumnFilterPopover`/`FilterGroupTabsPanel` 排序接口与渲染、`lib/filter-option-utils.ts`、两页排序回调接线、共享样式与图标、相关 web 单测。
  - 完成：桌面列头气泡按字段显示/隐藏排序条并写回 URL 且保持面板打开；选项默认原序，名称/计数排序可切换/反转/恢复原序，计数不可用禁用说明；搜索/清空/回焦/滚动与加载/错误/空/无匹配及 380px 外框回归通过。
  - 验证：web 单测、`pnpm typecheck`、目标文件 Biome、隔离桌面交互走查。
  - 证据：新增 `filter-option-utils.test.ts`（6 项）覆盖过滤、原序保留、名称/计数排序与反转/并列、计数可用性、禁用项排除、重复/唯一选择；`pnpm typecheck` 通过；隔离实例 `walkthrough-desktop.json` 中排序条字段可见性（账号 4 字段/域名仅 status+provider）、URL/表头同步、面板保持打开、原序默认与名称/计数排序反转、搜索/清空/回焦全通过（证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-filter-popover-alignment-evidence/`，截图 `accounts-provider-desktop.png`、`domains-provider-desktop.png`、`desktop-accounts-selected.png`）。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无。
- T-02：桌面批量行、说明浮层、导出菜单与计数 CSV（账号页 + 域名页）
  - AC：AC-01、AC-04、AC-05、AC-08
  - 依赖：T-01
  - 范围：`FilterOptionList` 批量行与说明、`FilterPopoverFooter`/`FilterExportMenu`/`lib/filter-export.ts`、两页导出回调与 toast、共享样式/图标与 web 单测。
  - 完成：全选(N)/反选/重复项/唯一项只作用于可见可选值并即时写 URL；说明浮层与 Esc/点外/回焦/互斥正确；导出菜单键盘/禁用/320px 不溢出；计数 CSV 内容/转义/BOM/文件名/下载/toast 与面板保持打开正确；导出筛选结果复用既有流程；相关回归无异常。
  - 验证：web 单测、`pnpm typecheck`、目标文件 Biome、隔离桌面导出下载检查与回归走查。
  - 证据：新增 `filter-export.test.ts`（3 项）覆盖转义/BOM/CRLF/表头/原序/文件名；`walkthrough-desktop.json` 验证批量行重复项/唯一项/全选保留搜索外已选/反选、说明浮层与导出菜单互斥/Esc 层级/点外只关内层/键盘箭头、计数 CSV 下载（BOM、表头、顺序、文件名、toast、面板保持打开）与筛选结果导出（账号 XLSX/域名导出弹层）；`walkthrough-extra.json` 验证点外菜单关闭、无匹配禁用、重叠说明与 320 菜单/抽屉边界；`walkthrough-states.json` 验证加载/错误态禁用计数类操作与导出计数禁用原因、重试恢复；截图 `desktop-accounts-selected.png`、`desktop-domains-help.png`、`desktop-domains-export-menu.png`、`narrow-accounts-drawer.png`。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无。
- T-03：窄屏底部抽屉、左滑揭示与可访问等价入口（账号页 + 域名页）
  - AC：AC-01、AC-03、AC-04、AC-05、AC-06、AC-07、AC-08
  - 依赖：T-01、T-02
  - 范围：`FilterBottomSheet.tsx`、`useSwipeRevealRow.ts`、`ColumnFilterPopover` 的 `narrow` 分支、`FilterGroupTabsPanel` 底部抽屉化、`FilterOptionRow` 窄屏裁剪结构与可聚焦等价入口、两页窄屏接线与样式、相关单测。
  - 完成：393×852、320×720 底部抽屉单字段/多字段/页签/排序/搜索/批量/导出/说明/关闭/遮罩/Esc/回焦/焦点圈定/无横向溢出；左滑几何与防漏色在多样本/中间态像素检查为 0 漏色，一次一行且拖动后不误触；键盘 Tab 自动展开并可激活；44px 行高与底栏布局符合规格。
  - 验证：web 单测、`pnpm typecheck`、目标文件 Biome、隔离窄屏浏览器手势/像素/键盘/几何走查与截图。
  - 证据：隔离 393×852 与 320×720 走查：`walkthrough-narrow.json` 53/53 通过（原生 dialog 几何/标题/初始焦点/焦点圈定/遮罩/Esc 分层/回焦、4 页签方向键/Home/End 与 320 2×2、切换页签保留搜索、44px 行高、底栏 393 单行/320 无溢出、左滑 84px 裁剪揭示/中拖与多样本蓝色像素只在裁剪层、关闭/拖回无蓝、一次一行、click 抑制、Tab 聚焦自动展开并激活/回焦 checkbox、账号表头漏斗单字段抽屉、域名 results 导出、帮助/导出菜单位于抽屉内）；`walkthrough-extra.json` 验证帮助/导出互斥、Esc 分层、pointercancel 恢复且不选择、320 单字段抽屉、零结果导出禁用；`walkthrough-narrow.json` 与 `walkthrough-extra.json` 正常流程控制台 0 错误、异常响应 0；截图 `narrow-accounts-swiped.png`、`narrow-accounts-mid-drag.png`、`narrow-accounts-account-last-swiped.png`、`narrow-accounts-help.png`、`narrow-accounts-single-field-sheet.png`、`narrow-domains-swiped.png`、`narrow-320-accounts-drawer.png`、`narrow-320-accounts-export-menu.png`、`narrow-320-domains-drawer.png`、`narrow-320-single-field.png`。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无。
- T-04：文档同步、最终门禁、隔离/生产验证与用户验收
  - AC：AC-08、AC-09
  - 依赖：T-03
  - 范围：项目文档与索引、`SPEC-0039` 状态/证据、全量门禁、隔离实例完整走查与证据归档、生产 `8765` 同模式隐藏重启（获用户确认后）、验收与提交同步。
  - 完成：文档与实现一致；`pnpm typecheck`、全量 `pnpm test`、改动文件 Biome、`pnpm build`（首屏预算）、`pnpm check`/OpenAPI 核对如实记录；隔离证据覆盖 AC-01–AC-08 且控制台/日志无异常；生产实际入口验证通过；用户验收通过后提交并推送本次 hunk（不含并行未跟踪文件）。
  - 验证：上述命令、隔离浏览器脚本、`node scripts/ops.mjs status --json`、实际入口走查、`git status`/diff 复核。
  - 证据：文档同步完成（`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、相关既有设计文档状态修订、`README.md`/`docs/specs/README.md` 索引、本文与设计说明）。门禁结果：`pnpm typecheck` 通过；全量 `pnpm test` 退出 0（shared 13 文件/72 项，server 64 文件/471 passed + 2 skipped，desktop 5 文件/21 项，web 26 文件/123 项含新增 9 项滤镜单测，ops 30、windows 5、electron 6）；`pnpm build` 通过（首屏 `index-CMqwOxJ_.js` 371.87 kB minified / 114.48 kB gzip，预算通过）；`pnpm openapi:generate` 完成且 `docs/design/openapi.json`/`api-contract.md` 无 diff（无 API 变更）；改动 21 个文件 Biome `--diagnostic-level=error` 0 error；全仓 `pnpm lint`/`pnpm check` 退出 1，8 条 error 全部来自未跟踪并行草稿 `prototype/filter-popover-draft.html`（`useValidAnchor` ×7、`useAriaPropsSupportedByRole` ×1），本次改动文件无错误；日志 `pnpm-test.log`/`pnpm-lint.log`/`pnpm-lint-errors.log`/`pnpm-check.log`/`openapi.log` 在证据目录。隔离验证汇总：desktop 52/52、narrow 53/53、states 9/9、extra 22/22、geometry 12/12，共 148/148（states 的 console error 为故意 abort facets 请求产生的预期 `ERR_FAILED`，其余正常流程控制台 0 错误、异常响应 0、服务端错误日志无异常；geometry 发现既有 `td.ns-cell` `.subtle +1` 越界 1 处，属未改动列并在证据中记录，新增/筛选列 0 越界）；隔离实例 `8791` + 复制数据目录已停止并删除，生产数据未修改；生产 `8765` 已经用户确认后同模式隐藏窗口重启（旧 PID 26828 → 新 PID 16028，`MainWindowHandle=0`，直接 `node apps/server/dist/index.js --lan --port 8765`，无可见控制台），独立调用复核 `ops status --json`：`running=true,status=ok,database=ok,mode=lan,bindHost=0.0.0.0,port=8765,authMode=password,buildChanged=false`，端口监听 `0.0.0.0:8765` 属于 PID 16028；实际入口 `/accounts` 与 `/domains` 返回 200、`webBuildId` meta 与健康接口一致（`my1jdebh-l2vx23dy`）、未登录显示登录页、控制台 0 错误、无 ≥400 响应，服务端错误日志为空（`prod-entry-probe.json`、`prod-entry-accounts.png`、`prod-entry-domains.png`）；用户于 2026-12-24 在实际入口登录验收通过。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无。

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 既有 SPEC-0031/0036/0038 固定外框与即时语义 + 用户确认 | T-01/T-02/T-03 共享组件与两页接线 | web 单测 + 隔离桌面/窄屏回归走查 | `walkthrough-desktop.json` 52/52、`walkthrough-narrow.json` 53/53、`walkthrough-extra.json` 22/22（固定 380px、320×393 底部抽屉、即时 URL/chips/清除/加载错误/重叠说明与既有回归通过；`walkthrough-extra.py` 5 个字段/页面场景） | VERIFIED |
| AC-02 | 用户确认完整对齐原型 + 现有表头排序能力 | T-01 排序条与两页排序回调 | web 单测 + 隔离桌面 URL/表头联动走查 | `walkthrough-desktop.json`：账号 4 字段排序条存在、域名仅 status/provider 显示、升降序写 URL/表头 `aria-sort` 同步、面板保持打开、无其他排序列时不高亮 | VERIFIED |
| AC-03 | 用户确认保留字段原顺序 + 原型的名称/计数排序 | T-01 纯函数/搜索行/共享状态 | web 单测 + 隔离桌面/抽屉交互走查 | `filter-option-utils.test.ts` 6 项；`walkthrough-desktop.json` 与 `walkthrough-narrow.json` 验证原序默认、名称/计数排序与反转、原序恢复、搜索/清空/回焦、页签保留搜索；`walkthrough-states.json` 验证计数不可用禁用以及加载/错误/恢复 | VERIFIED |
| AC-04 | 原型与 filter-option-popover 标准批量/说明 | T-02 批量行/说明浮层 | web 单测 + 隔离交互/键盘走查 | `walkthrough-desktop.json`/`walkthrough-extra.json` 验证全选/反选保留搜索外已选、重复项/唯一项选择规则、搜索无匹配/加载/错误禁用、说明浮层互斥/Esc/点外/回焦与 `aria-expanded`；`walkthrough-narrow.json` 验证抽屉内说明与边界 | VERIFIED |
| AC-05 | 用户确认完整对齐原型导出菜单 + 项目导出文件名偏好 | T-02 导出菜单/CSV/宿主回调 | web 单测 + 隔离下载/内容/键盘走查 | `filter-export.test.ts` 3 项；`walkthrough-desktop.json` 验证菜单键盘/Esc/箭头/点外、计数 CSV 内容/BOM/表头/文件名/面板保持打开与筛选结果导出（账号 XLSX、域名导出弹层）；`walkthrough-extra.json` 零结果禁用、重叠/状态导出禁用原因；`accounts_counts_provider.csv`、`domains_counts_provider.csv` | VERIFIED |
| AC-06 | 用户确认完整对齐原型窄屏底部抽屉 + 项目 800px 断点 | T-03 FilterBottomSheet/分组抽屉/页面接线 | 隔离 393/320 浏览器走查 + 截图/几何量测 | `walkthrough-narrow.json` 53/53、`walkthrough-extra.json` 22/22：原生 dialog 顶部层/模态/初始焦点/焦点圈定、393×852 与 320×720 贴底与无横向溢出、4 字段页签键盘与 2×2、账号表头单字段抽屉、关闭/遮罩/Esc 回焦、导出/帮助菜单边界；截图见 T-03 证据 | VERIFIED |
| AC-07 | filter-option-popover 左滑防漏色与可访问等价要求 | T-03 行结构/Hook/可聚焦入口 | 隔离多行多字段像素/手势/键盘走查 | `walkthrough-narrow.json` 中拖/展开/关闭/跨行/跨页签/滚动最后一行严格蓝色像素仅裁剪层且内容 0 蓝（`narrow-accounts-mid-drag.png`、`narrow-accounts-swiped.png`、`narrow-accounts-account-last-swiped.png`、`narrow-domains-swiped.png`）；`walkthrough-extra.json` pointercancel 恢复不选择；Tab 聚焦自动展开/Enter 激活/回焦 checkbox | VERIFIED |
| AC-08 | 既有双入口/表格/导出/计数回归基线 | T-01/T-02/T-03 接线与回归 | 全量单测 + 隔离回归走查 + 几何量测 | 全量 `pnpm test` 通过（web 123 含新增 9 项）；`walkthrough-desktop.json`/`walkthrough-narrow.json`/`walkthrough-extra.json` URL/导出 API/旧链接/facets 加载错误/重叠/清除/chips 回归；`geometry.json` 12/12（两页默认/最小列宽表头文案/漏斗/列宽把手 0 重叠、筛选列单元格 0 越界；既有 `ns-cell` 1 处越界记录为未改动列既有观察） | VERIFIED |
| AC-09 | 项目文档与常驻服务门禁 | T-04 文档/门禁/生产/验收 | 文档审查、typecheck/test/biome/build/check、ops/实际入口、用户验收 | 文档与门禁完成（typecheck/test/build/openapi 通过、改动文件 Biome 0 error、全仓 lint/check 仅未跟踪原型 8 错误）；生产 8765 同模式隐藏重启 PID 16028、`buildChanged=false`、`/accounts` 与 `/domains` 返回 200 且 `webBuildId` 与健康接口一致、控制台 0 错误、错误日志为空（`prod-entry-probe.json`）；用户 2026-12-24 登录验收通过 | VERIFIED |

### 规格变更记录

- 2026-12-24：新建 SPEC-0039，记录用户确认的“账号页 + 域名页共享升级、全部对齐原型增强、保持即时生效、选项默认保留字段原顺序”方向；状态 Draft，待用户确认规格与设计后开始实现。实现后将取代 SPEC-0031/0036/0038 中关于列头筛选不提供排序/重复唯一/说明/导出菜单、窄屏使用锚定分组面板与宽度持久化的现状描述并同步回写相关文档。
- 2026-12-24：用户确认设计说明与规格；状态改为 Accepted，开始实现 T-01..T-04。
- 2026-12-24：T-01..T-03 完成并通过隔离桌面/窄屏/状态/额外/几何走查与全量门禁；T-04 完成文档同步与门禁，生产 8765 同模式重启与实际入口验证待用户确认后执行，用户验收通过后提交同步；状态保持 Accepted。
- 2026-12-24：生产 8765 经用户确认按原模式隐藏重启（PID 16028），独立复核与实际入口验证通过；用户登录验收通过，T-04 与 AC-09 `VERIFIED`，状态更新为 Implemented。
