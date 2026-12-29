## SPEC-0056：表格选择作用域与当前筛选结果跨页选择

- 状态：Implemented（2026-12-29 用户验收通过；用户确认显式作用域 + 跨页动作、精确选择与两个只读接口，并反馈移除域名导出已选 1,000 条人工上限；验收后按用户反馈将“选择范围”入口从批量条移到工具栏/更多操作且未选中可主动打开，不保存默认偏好；该调整已通过用户验收并提交同步；验收后选择范围菜单补充结果说明及第 4 项“全部反选（M-Y）”的调整已通过用户验收并提交同步）
- 日期：2026-12-29
- 关联：[设计说明（表格选择作用域与当前筛选结果跨页选择）](../design/table-selection-scope.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[API 契约](../design/api-contract.md)

### 目标与用户结果

- 目标：消除分页表格中“全选/反选”作用域歧义；表头复选框与卡片本页动作始终明确为当前页，当前筛选结果（全部页）作为显式跨页动作提供，并统一四张主数据表（域名列表、账号列表、注册局查询结果、注册局查询历史）与域名/账号卡片视图入口的文案、计数、已选集合与动作范围。
- 用户/角色：使用本地域名管理控制台进行筛选、批量导出、批量变更名称服务器、注册局查询、账号批量同步/跳过、历史批量删除的单用户。
- 成功结果：用户在任何分页表格都能一眼分辨并主动选择“本页”或“当前筛选结果（跨页）”；筛选内/筛选外已选数量同屏可见；需要只处理当前筛选结果时可一步“仅选当前筛选结果（M）”；摘要、主按钮、确认框与最终请求/实际对象始终一致；服务端分页表跨页选择不逐条加载详情、失败或超限时不静默截断。

### 范围

- 包含：
  - `apps/web/src/lib/selection.ts` 共享选择纯函数（切换、反选、仅选、当前筛选内/外计数）及测试；共享工具栏“选择范围”入口/菜单与各表当前筛选切换入口。
  - 域名列表（表格与卡片视图，“更多操作”与批量条）、账号列表（表格与卡片视图，“更多操作”与批量条）、注册局查询结果工具栏/批量条、注册局查询历史工具栏/批量条。
  - 新增只读接口 `GET /api/v1/domains/selection`（含共享响应 schema、客户端调用）与 `GET /api/v1/whois/history/selection`（含共享 schema、客户端调用）及服务端测试。
  - 标题文案/可访问名/摘要统一、当前页动作与跨页动作明确区分；超出现有批量动作上限时的禁用与可读原因；四张表相关的错误、加载、忙态与回焦处理；移除域名导出已选 1,000 条人工上限（2026-12-29 用户反馈其为无依据的保守限制，沿用服务端 1 MiB JSON 请求体技术边界）。
  - 同步更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、根 `README.md` 文档索引与规格清单。
  - 相关页面级规格/设计说明中与表头“反选当前页”直接按钮、注册局结果替换式全选相关的行为描述同步更新（以本规格为准）。
- 不包含：
  - 新增设置页“批量选择”项或修改 `GET/PATCH /api/v1/settings`、共享设置 schema、SQLite 设置键。
  - 修改同步范围弹层（`SyncScopeDialog`）的“筛选即收窄范围”、默认全选当前筛选结果、表头当前页与“全选当前结果”语义。
  - 修改列头筛选值清单 `FilterOptionList` 的当前可见选项全选/反选（SPEC-0030）、按清单勾选弹窗、导出弹窗语义、同步范围/账号批量/名称服务器/WHOIS 等批量动作的既有请求体与业务限制。
  - 选择持久化（URL/localStorage/服务端）、新增分享选择链接、修改数据库 schema、放宽或收紧其余批量动作上限（注册局查询/变更名称服务器 500、账号批量 200、历史删除 500）、改造 `TableLabPage`；域名导出已选不设额外条数上限，仅保留服务端 JSON 请求体 1 MiB 技术边界。
- 后续阶段：无。
- 支持范围：本地 Web 控制台（Chromium/Electron 与既有支持浏览器）；验证视口 1280 与 390（320 回流抽查）；不涉及移动端专门实现。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 作用域定义以设计说明为准：当前页集合 P，当前筛选结果集合 F（当前搜索、条件筛选、列头筛选、域名分类/默认统计口径、注册局历史状态筛选等全部生效条件的跨页结果，不受当前页、每页条数、排序与“仅看已选”视图影响），已选集合 S 跨页跨筛选保留；`X=|S|`、`Y=|S∩F|`、`Z=|S\F|`。
  - 表头复选框只切换 P；`checked` 仅在 P 全部选中时为真，`indeterminate` 表达 P 部分选中；跨页动作永不改变表头复选框的本页作用域。
  - 当前筛选结果动作的集合语义：未全选 F 时“全选当前筛选结果”执行 `S∪F`；“取消当前筛选已选”执行 `S\F`；反选执行 F 内逐项取反且保留其余已选；仅选执行 `S=F` 并移除筛选外已选；以上除“仅选”外保留筛选外已选。筛选/排序/分页/每页条数/视图变化不改变 S。
  - 摘要、动作按钮、确认框、最终请求体/任务项/导出内容/删除对象使用同一集合 S；当前筛选内 Y 与筛选外 Z 同屏显示（存在生效筛选或 Z>0 时），不得把“不在当前页”计为“不在当前结果”。
  - 选择保持精确（F 全部条目/ID，不截断）。超过批量动作现有上限时选择保留、对应动作禁用并显示可读原因，不发送必然失败的请求；上限沿用 `MAX_WHOIS_BATCH=500`、`MAX_NAMESERVER_SELECTION=500`、账号批量 `accountIds≤200`、`MAX_WHOIS_HISTORY_DELETE=500`。域名导出已选移除原 1,000 条人工上限，`exportSelectedRequestSchema.ids` 仅要求至少 1 项，受服务端 1 MiB JSON 请求体边界约束。
  - 新增接口只读、不修改数据库、不触发同步或外部注册局网络请求；参数校验、认证、缓存头与既有列表路由一致；`total` 与返回条目/ID 数量一致且与列表同筛选口径一致。
  - 同步范围弹层、列头筛选值清单、按清单勾选、导出弹窗保持原语义；不新增设置项或数据库迁移。
- 错误与恢复：
  - 服务端选择请求失败或返回前筛选条件已变化时，原 S、筛选、分页保持不变，不应用部分/过期结果；显示错误与可重试入口（再次触发动作即可重试）。
  - 结果为空、加载中、动作进行中、超过动作上限时相关入口禁用并显示可读原因；批量动作失败保留选择与筛选（沿用现有行为）。
  - 批量条/菜单在窄屏、卡片视图下不遮挡分页表尾、最后一行与 Toast，页面无横向溢出；键盘可完成打开菜单、移动、选择、取消并回焦触发按钮。
- 质量目标：本机约 2000+ 条域名数据时，跨页全选发起一次选择请求且不产生逐条 `GET /api/v1/domains/:id` 请求，完成后摘要/计数/`selectedDetails` 与所选条目一致；四张表在 1280 与 390 视口无页面级横向溢出；服务端选择接口响应时间与载荷在本地实例实测记录。现有表格列宽、排序、筛选、分页、粘性表尾、列宽持久化与卡片协议不回归。
- 正确结果依据：2026-12-29 用户确认的方向（显式作用域 + 跨页动作）、口径（当前筛选结果的全部页）与覆盖范围（四张主数据表 + 卡片入口）；项目 `AGENTS.md` 筛选/选择/动作范围门禁、`DESIGN.md` 与前端表格设计规范中“摘要、主按钮、确认框与实际请求一致”“禁用须有可读原因”“复用共享原语”的要求；现有批量动作接口上限与既有规格（SPEC-0006、SPEC-0015、SPEC-0030、SPEC-0055）。

### 验收条件

- AC-01 [MUST] Given 四张主数据表在含多页的分页结果中渲染（域名/账号卡片视图含等价入口），When 查看并操作表头复选框或卡片“更多操作”的本页选择动作，Then 可访问名/可见文案明确含“本页”与当前页数量 N（全选态为“取消本页已选 N 个{对象}”，非全选态为“选择本页全部 N 个{对象}”），点击仅切换当前页 P 内全部可选项，其他页与筛选外已选保持；表头 `checked` 仅在 P 全选时为真、`indeterminate` 表达部分选中；P 为空或动作进行中禁用并说明原因；跨页动作不会改变表头复选框的本页作用域。
- AC-02 [MUST] Given 任一表加载完成且有当前筛选结果 F（M 条，跨页；无搜索/筛选时为当前列表范围内全部结果，域名页含当前分类/默认统计口径），When 查看各入口，Then 表头/卡片本页入口之外提供共享 `SelectionScopeTrigger`/`SelectionScopeMenu`“选择范围”工具栏入口（未选中条目时也可主动打开）：域名/账号页与“显示选项”同档，中/宽档行内显示、紧凑/窄屏在“更多操作”弹窗提供并在退出后锚定“更多”按钮打开同一菜单；注册局查询结果与注册局查询历史工具栏行内提供；域名页中/宽档“更多操作”可保留直接“全选当前筛选结果（M）/取消当前筛选已选（M）”快捷动作，账号页行内化后不保留重复动作；菜单含“反选本页（N）”“反选当前筛选结果（M）”“全部反选（M-Y）”（数量为筛选内未选数，行为同反选当前筛选结果）及按状态切换的筛选全选/取消，Z>0 时含“仅选当前筛选结果（M）”；标签与可访问名包含作用域与数量并随 F 全选状态切换；除“全部反选（M-Y）”显示筛选内未选数外，括号数量保持作用域总数，菜单项副文案显示当前已选与操作结果说明（全选显示筛选内已选与新增选中数、全选态显示全部取消、反选本页/当前筛选结果显示取消与选中其余数、全部反选显示扣除已选与选中其余数、仅选显示移除筛选外已选 Z 条）；M=0、加载中、失败或动作进行中时菜单内相应动作禁用并显示可读原因（替代结果说明位置）；F 的定义不受当前页、每页条数、排序与“仅看已选”视图影响；批量条不再放置“选择范围”入口。
- AC-03 [MUST] Given 已选集合 S（当前筛选内 Y、筛选外 Z）与当前筛选结果 F（M），When 分别执行“全选当前筛选结果”“取消当前筛选已选”“反选当前筛选结果”“全部反选”“仅选当前筛选结果”及本页全选/反选，Then 集合严格满足：全选 `S∪F`，取消 `S\F`，反选与全部反选均对 F 内条目逐一取反且 F 外不变（全部反选括号数量为 `M-Y`，即筛选内未选数/反选后筛选内选中数），仅选 `S=F`（移除筛选外已选），本页动作只切换 P 且其他页与筛选外保持；筛选、排序、分页、每页条数、视图切换不改变 S；自然路径（先筛选 → 通过选择范围动作选出集合 → 直接执行批量动作，不借助清空/反选绕路）下的最终请求体/任务项/导出内容/删除对象与摘要、按钮数量完全一致。
- AC-04 [MUST] Given 存在已选条目且存在生效搜索/筛选或 Z>0，When 查看批量条/选择摘要，Then 同屏显示 `已选 X{对象}（当前筛选内 Y{对象} · 筛选外 Z{对象}）`；无筛选且 Z=0 时可简写 `已选 X{对象}`；域名页等其他页已选的当前筛选内条目计入“当前筛选内”，不得再标为“不在当前结果”；批量动作主按钮/确认文案中的数量与 S 一致，筛选变化后 Y/Z 与可用动作即时同步。
- AC-05 [MUST] Given 账号列表（表格与卡片视图）或注册局查询结果表处于任意筛选/分页/选择状态，When 使用选择范围与批量动作，Then 账号页工具栏/更多操作“选择范围”菜单、卡片入口与批量条联动同一 S，保留筛选外已选并显示 Y/Z，仅当 Z>0 显示“仅选当前筛选结果（M）”；注册局查询结果工具栏“选择范围”菜单提供“全选当前筛选结果（M）/取消当前筛选已选（M）”切换（保留筛选外已选，不再隐式替换已选），Z>0 时同一菜单“仅选当前筛选结果（M）”可一步替换并移除筛选外已选；账号批量同步/强制刷新/跳过/恢复与注册局重试/导出使用精确 S（如账号批量接口 `accountIds`、注册局重试/导出域名集合与摘要一致）；账号可操作 live 账号数超过 200 时相关批量按钮禁用并显示原因。
- AC-06 [MUST] Given 域名列表服务端分页下当前查询命中 M 个域名（跨页；查询含搜索、条件、列头筛选、分类与 `domains.ignoreAuthFailedAccounts` 口径），When 触发“全选当前筛选结果/取消当前筛选已选/反选当前筛选结果/仅选当前筛选结果/反选本页”或卡片“更多操作”等价动作，Then 前端按点击时筛选条件调用 `GET /api/v1/domains/selection`（仅筛选参数，不带 `page`/`pageSize`/`sort`/`order`），响应 `{ items: DomainListItem[], total }` 中 `total===items.length` 且与列表同筛选口径，按动作语义原子更新 `selected` 与 `selectedDetails`（含 `registryDomain` 摘要）；“仅看已选”视图可展示全部新选中域名的完整行且跨页选择不产生逐条 `GET /api/v1/domains/:id` 请求；请求期间防重复并显示忙态，失败或筛选已变化时保留原 S、不应用过期/部分结果并提示可重试；超限时注册局查询（>500）禁用并显示可读原因，变更名称服务器保留既有 500 阻断与理由；导出已选不设人工条数上限，超过 1,000 个已选域名仍可导出（仅受服务端 1 MiB JSON 请求体边界约束）；接口非法参数返回 400 且只读、不访问注册局、认证与其他 GET 路由一致。
- AC-07 [MUST] Given 注册局查询历史在服务端分页及搜索/状态筛选下命中 M 条记录（跨页），When 触发“全选当前筛选结果/取消当前筛选已选/反选当前筛选结果/仅选当前筛选结果/反选本页”，Then 前端按点击时 `q`/`status` 调用 `GET /api/v1/whois/history/selection`（不接受分页参数，strict 校验拒绝未知字段），返回 `{ ids, total }` 包含全部匹配任务 ID 且 `total===ids.length`、与列表同筛选和排序口径；按动作语义更新 S，摘要与按钮数量一致；失败或筛选已变化时保留原 S 并提示可重试，请求期间防重复；已选超过 500 条时“删除所选”禁用并显示可读原因，≤500 条时确认框冻结精确 ID 且 `POST /api/v1/whois/history/delete-batch` 请求体 `ids` 与已选集合完全一致；列表刷新、搜索、状态筛选、打开详情与清理全部保持既有行为。
- AC-08 [MUST] Given 四张表处于空结果、首次加载/刷新、选择请求失败/进行中、批量动作进行中或超过动作上限状态，When 仅用键盘或在 1280/390/320 视口操作，Then 所有禁用的选择/批量入口都有可读原因（不仅靠颜色或仅 hover 提示）；工具栏“选择范围”触发按钮可 Tab 聚焦、Enter/Space 打开菜单，菜单打开聚焦首个可用项，菜单项副文案随当前已选数显示操作结果说明且禁用时显示禁用原因（不并存重复），方向键/Home/End 移动（含可聚焦的禁用项以读取原因），Enter/Space 选择，Esc/点外关闭；Esc 与选择动作后回焦触发按钮（从“更多操作”打开时回焦“更多”按钮），Tab/焦点移出菜单时自然关闭不抢焦点；菜单、工具栏、更多操作弹窗与批量条不相互遮挡或遮挡分页表尾、最后一行与 Toast，页面无横向溢出，卡片与表格视图切换保留同一 S；控制台无意外错误。
- AC-09 [MUST] Given 实现完成后回归现有边界，When 走查同步范围弹层、列头筛选值清单、按清单勾选、导出弹窗、表格列宽/排序/筛选/分页/粘性表尾/卡片详情与 TableLab，Then 上述范围与既有规格语义不变（同步范围保持“筛选即收窄范围”与默认全选当前结果；筛选值清单全选/反选仍仅作用于当前搜索可见选项）；未新增设置项、设置接口变更、数据库迁移或一次性表格/私有样式，复用共享选择纯函数、菜单与现有表格原语；既有选择跨页/跨筛选保留与刷新/回读行为不回归。
- AC-10 [MUST] Given 交付验收，When 运行门禁并完成实际入口验证，Then `pnpm check` 与 `pnpm build`（含首屏预算检查）通过；新增/更新 shared、server、web 测试覆盖纯函数、两个只读选择接口与入口状态；`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/api-contract.md`、`docs/design/openapi.json` 与 `README.md` 索引/规格清单已同步；在用户实际入口（默认 `http://127.0.0.1:8765/`，保持原运行与认证模式）加载最新构建，在 1280 与 390 使用代表性数据（域名 2000+ 条、账号多页、注册局结果与多页历史）实际走查本次主路径与失败/超限/空态/窄屏状态，截获最终请求/任务项/导出/删除集合并断言与可见摘要和按钮一致，实际查看截图且浏览器控制台与服务端日志无意外错误；证据记录在仓库外并在本规格记录命令结果与证据位置。

### 风险与恢复边界

- 影响面：前端四张主数据表及共享选择/批量条/工具栏组件、共享选择纯函数、`packages/shared` 两个新增响应/查询 schema、服务端两个新增只读路由、OpenAPI/设计/表格文档。同步范围弹层与筛选值清单不改。
- 风险等级：L2。新增只读接口与交互作用域调整，不改数据库结构、设置契约或批量动作请求体/上限；服务端分页跨页选择引入一次性全量筛选结果载荷，需要以 2000+ 域名/多页历史验证载荷、耗时与不产生 N+1 请求，并通过筛选条件签名防止过期响应；失败保留原选择、回滚可撤回前端与新增只读路由。
- 恢复边界：无数据迁移；新增接口为增量只读能力，旧客户端不调用即保持原行为；回滚前端改动不影响已保存数据、设置或既有批量任务；批量动作仍以既有接口与已有错误处理为准。

### 设计说明

详见 [表格选择作用域与当前筛选结果跨页选择设计](../design/table-selection-scope.md)（兼任交互机制图、作用域模型、接口契约、动作上限与错误处理）。设计文档末尾“确认结论”记录了用户确认：共享“选择范围”入口常驻工具栏（域名/账号与“显示选项”同档，紧凑/窄屏经“更多操作”；注册局结果/历史工具栏行内），批量条移除该入口，不保存默认偏好；选择保持精确并由超限动作禁用而非预截断；服务端选择接口路径/响应与“当前筛选结果”口径。

### 任务

- T-01：shared 选择纯函数 + 共享“选择范围”菜单 + 账号列表与注册局查询结果表显式作用域动作（含卡片入口、摘要计数与超限提示）
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-08、AC-09
  - 依赖：无
  - 范围：`apps/web/src/lib/selection.ts`、`apps/web/src/lib/sync-scope.ts`（复用/迁移切换函数）、新增共享菜单组件与共享样式、`AccountsPage.tsx`、`AccountCardList.tsx`/`AccountsPage` More 项、`WhoisResultPanel.tsx`/`WhoisResultTable.tsx`、`WhoisResultPanel` 工具栏与 `whois-result.ts`（如需要）、相关单元测试与文档；不修改设置、同步范围弹层、筛选值清单与 `TableLabPage`
  - 完成：账号页（表格+卡片）与注册局结果表的表头/卡片本页文案、批量条 Y/Z 摘要、共享选择范围菜单、工具栏/更多操作的筛选切换动作按 AC 工作；账号 >200 超限禁用有可读原因；单测覆盖纯函数与计数；旧替换式全选不再隐式发生
  - 验证：共享纯函数与页面计数单测；`pnpm typecheck`/`pnpm test`；在隔离或实际入口走查账号/注册局结果表筛选→选择→批量请求断言
  - 证据：E1（shared 83、web 230 测试通过，含 `selection.test.ts` 全选/反选/仅选/摘要计数、`sync-scope` 委托、账号/结果页文案与菜单）；E2（实际入口 `http://127.0.0.1:8765/accounts`：表头“选择本页全部 50 个账号/取消本页已选 50 个账号”、选择范围菜单 3 项、全选筛选 60、搜索 Garfield 后摘要“当前筛选内 3 · 筛选外 57”与“仅选当前筛选结果（3）”、仅选后 3/3、390 卡片视图更多操作含“全选当前筛选结果（60）”与“选择本页全部 50 个账号”且菜单无溢出；注册局结果面板工具栏切换“取消当前筛选已选（1）”、无匹配时摘要 0/1 且入口禁用“选择当前筛选结果（0）”；截图 `accounts-initial.png`；账号 >200 超限禁用分支未用真实 200+ live 账号触发，标 NOT_RUN，代码路径与文案已检查）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无（账号 >200 真实数据分支未触发，不影响其余 AC 证据）
- T-02：域名列表跨页选择（只读选择接口、筛选参数快照、selectedDetails/仅看已选与动作上限门禁）
  - AC：AC-01、AC-02、AC-03、AC-04、AC-06、AC-08、AC-09
  - 依赖：T-01（共享纯函数与菜单组件）
  - 范围：`packages/shared` 域名选择响应 schema、`apps/server/src/routes/domains.ts`、`apps/server/src/domains/query.ts`（复用 `domainWhere`/`listAllDomains`/注册局摘要）、`apps/web/src/api/client.ts`、`DomainsPage.tsx`、`DomainTable.tsx`（表头/卡片入口文案与 selectAll 标签透传）、`DomainListPasteDialog` 不改变语义、相关测试与文档；不改设置与导出/名称服务器接口契约
  - 完成：`GET /api/v1/domains/selection` 与前端 `getDomainSelection` 按当前筛选返回全部条目且无注册局网络请求/无逐条详情请求；域名页/卡片“更多操作”与批量条动作、Y/Z 摘要、过期响应/失败/忙态/上限禁用按 AC 工作；宽档工具栏因新增动作保留“更多操作”并更新对应测试/说明
  - 验证：server 路由测试与 web 纯函数/接口测试；`pnpm typecheck`/`pnpm test`/`pnpm build`；实际入口域名 2,135 条筛选→全选当前筛选结果→导出/名称服务器/注册局查询/仅看已选走查与请求断言
  - 证据：E1（server 72 文件/526 通过 + 2 skipped，含 `GET /api/v1/domains/selection` 与 `POST /export/domains.csv` 1,001 个 ID 接受并导出 1,000 行；web 230 项）；E2（实际入口 `http://127.0.0.1:8765/domains?pageSize=10`：共 2,135 域名，跨页全选后批量条摘要“已选 2135 个域名 · 一次最多查询 500 个域名，请缩小选择范围”，导出已选 XLSX 按钮可用且无 1,000 条提示；仅发起 1 次 `/api/v1/domains/selection`，无逐条 `/domains/:id`；“仅看已选”显示 2,135 已选/10 行每页；搜索 abrasive 摘要 1/9，仅选后 1/0；离线失败保留 10 已选并显示“读取当前筛选结果失败，请重试”+Toast，恢复后重试成功 2,135；变更名称服务器 >500 弹窗阻断“一次最多选择 500 个域名”且“生成执行计划”禁用；导出已选 CSV 请求体 `{"ids":["93b18c98-dafc-4339-b97e-c3760db7efa4"]}` 与所选 `abrasiveandmotionus.com` 一致；移除 1,000 条上限后以 2,135 个已选分别导出：`POST /api/v1/export/domains.csv` 与 `POST /api/v1/export/domains.xlsx` 均 200，请求体 83,274 字节、`ids` 2,135 个，Toast 分别“已导出 2135 个已选域名（CSV）”与“…（XLSX）”；无匹配筛选时选择范围菜单四项禁用并显示原因；截图 `domains-2135-export-enabled.png`、`domains-1280-menu.png`、`domains-390-menu-v2.png`、`domains-390-initial.png`；证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：注册局查询历史跨页选择（只读选择接口、工具栏切换、摘要/删除上限与确认快照）
  - AC：AC-01、AC-02、AC-03、AC-04、AC-07、AC-08、AC-09
  - 依赖：T-01（共享纯函数与菜单组件）
  - 范围：`packages/shared/src/whois.ts` 历史选择查询/响应 schema、`apps/server/src/whois/history.ts`（复用列表筛选条件与排序）、`apps/server/src/routes/whois.ts`、`apps/web/src/api/client.ts`、`WhoisHistoryPanel.tsx`、`WhoisHistoryTable.tsx`、相关测试与文档；不改历史删除/清理接口与运行中任务保护
  - 完成：`GET /api/v1/whois/history/selection` 返回全部匹配 ID 且与列表同筛选/排序口径；历史工具栏切换动作、批量条菜单、Y/Z 摘要、失败/过期/忙态与 >500 删除禁用原因按 AC 工作；≤500 删除确认冻结精确 ID 且请求体一致
  - 验证：server 路由测试与 web 测试；`pnpm typecheck`/`pnpm test`；实际入口多页历史筛选→跨页选择→删除确认/请求体断言与空/错误/超限状态
  - 证据：E1（server `whois-history`/`whois-history-routes` 新增选测通过，覆盖 q/status、跨页、稳定排序、strict 参数、认证；web 230 项）；E2（实际入口注册局历史 16 条：工具栏“全选当前筛选结果（16）”→16 已选，搜索 `cb0c` 后摘要 1/15 且菜单含“仅选当前筛选结果（1）”，仅选后 1/0，网络请求 `/api/v1/whois/history/selection?q=cb0c`；历史详情结果面板工具栏切换与无匹配禁用见 T-01 证据；历史 >500 条删除禁用分支未用真实 >500 条数据触发，标 NOT_RUN，代码路径与文案已检查）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无（历史 >500 真实数据分支未触发，不影响其余 AC 证据）
- T-04：跨表一致性、文档/契约同步与整体验收
  - AC：AC-08、AC-09、AC-10
  - 依赖：T-01、T-02、T-03
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`README.md` 索引、相关旧规格链接/变更记录、跨表回归与验收证据；不扩大功能范围
  - 完成：所有文档与实现一致；四张表与卡片入口跨表回归、键盘/窄屏/错误/超限状态完整走查；`pnpm check`、`pnpm build` 通过；实际入口最新构建 1280/390 走查与请求断言证据记录，保持原服务运行模式
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、`pnpm check`（若被既有未跟踪文件阻断则如实记录）；实际入口按 AC-10 走查并实际查看截图、检查控制台与服务端日志；汇总 RTM 证据
  - 证据：E1（`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0：shared 14/83、server 72/526 通过 + 2 skipped、desktop 5/21、web 46/230、ops 30/30、windows 5/5、electron 6/6；`pnpm build` 退出码 0，首屏预算通过：`assets/index-BDf3aVIv.js` 373.36 kB minified / 114.83 kB gzip（验收后调整最终构建）；验收后调整 5 个 TS/TSX 文件 Biome check 0 error；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error（7 条 `useValidAnchor` + 1 条 `useAriaPropsSupportedByRole`），check 内 typecheck 已通过；`pnpm openapi:generate` 已更新 `docs/design/openapi.json`）；E2（实际入口 1280/390/320 走查：账号/域名/注册局结果/历史四表与账号、域名卡片入口，选择范围菜单无页面横向溢出且菜单与批量条重叠 0，Esc 回焦触发按钮，选择归零卸载批量条后回焦可见 `.table-scroll`；导出请求体断言与摘要一致；验收后调整复验：批量条无 500 常驻提示、2,135 已选导出 XLSX 200、点击注册局查询才显示锚定原因气泡（1280/390 与批量条重叠 0）、超限按钮原生 `title` 为 `null` 且仅 1 个自定义气泡（无重复提示）、辅助文字对比度 12.46:1、选择范围禁用项 8.24:1；控制台仅有离线测试刻意产生的 `net::ERR_INTERNET_DISCONNECTED`，服务端 `data/server-current.err.log` 无 error；截图 `accounts-initial.png`、`domains-1280-menu.png`、`domains-390-menu-v2.png`、`domains-390-initial.png`、`domains-2135-export-enabled.png`、`domains-2135-clean-bulk.png`、`domains-1280-query-limit-tooltip-v2.png`、`domains-1280-query-limit-tooltip-v3.png`、`domains-390-query-limit-tooltip-v2.png`、`domains-bulk-sub-selected.png`、`domains-menu-disabled-contrast.png`，证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）；E3（`DESIGN.md`、`README.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/design/anchored-popover-panels.md`、相关页面设计说明与规格索引已同步；未新增设置项或数据库迁移）；E4（实际入口 `http://127.0.0.1:8765/` 保模式重启加载最新构建：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，服务端 PID 24688 `MainWindowHandle=0`，独立复核 health `ok`、数据库 `ok`、页面 HTTP 200；未修改既有未跟踪 `docs/references/` 与 `prototype/filter-popover-draft.html`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：全仓 `pnpm check` 仍被既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 阻断；本次改动文件 Biome/typecheck/test/build 与实际入口验收均通过
- T-05：验收后调整：将共享“选择范围”入口从批量条移到工具栏/更多操作（未选中可主动打开，不保存默认偏好）
  - AC：AC-02、AC-05、AC-08、AC-10
  - 依赖：T-01、T-02、T-03、T-04
  - 范围：`apps/web/src/components/table/SelectionScopeMenu.tsx`（`SelectionScopeTrigger` + 受控 `AnchoredPopover` 菜单）、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/components/WhoisResultPanel.tsx`、`apps/web/src/components/WhoisHistoryPanel.tsx`、`apps/web/src/styles.css`、新增 `apps/web/test/selection-scope-menu.test.ts` 与相关设计/规格/README 文档；不改接口/schema、数据库、设置、选择集合语义与批量条动作
  - 完成：四张表工具栏提供共享“选择范围”入口；域名/账号页与“显示选项”同档（中/宽档行内、紧凑/窄屏经“更多操作”锚定同一菜单），宽/中档域名页保留原直接筛选切换快捷动作、账号页行内化后不重复；注册局结果/历史工具栏替换原直接按钮；批量条移除该入口；未选中时可主动打开菜单，禁用项原因可读，Esc/动作回焦触发按钮，从“更多操作”打开回焦“更多”
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome；实际入口 1280 与 390 走查四张表/卡片/更多操作/空结果禁用原因/键盘回焦/页面溢出，控制台与服务端日志检查
  - 证据：E1（`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0：shared 83、server 526 通过 + 2 skipped、desktop 21、web 232（新增 `selection-scope-menu.test.ts` 2 项）、ops 30、windows 5、electron 6；`pnpm build` 退出码 0，首屏 `assets/index-CFHutC79.js` 373.36 kB minified / 114.83 kB gzip；改动 6 个 TS/TSX 文件 Biome check 0 error；`pnpm check` 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 失败，check 内 typecheck 通过）；E2（实际入口 `http://127.0.0.1:8765/` 1280/390 走查：域名工具栏 932px 单行 36px、行内“选择范围”90px、搜索 177px、无横向溢出，未选中菜单 3 项且首项聚焦、全选 2,135 后批量条无选择范围入口、Esc 回焦触发按钮、无匹配搜索 3 项禁用并显示原因；账号 1280 表格视图行内入口替代原直接按钮且无“更多”、卡片视图入口与更多并存且弹窗不重复、Hostinger 筛选菜单含“仅选当前筛选结果（1）”；注册局历史 16 条与历史详情结果 2 条工具栏入口替换原直接按钮，cb0c 搜索后菜单 4 项、仅选 1/0；390 域名/账号“更多操作”含选择范围且退出后菜单锚定“更多”、Esc 回焦“更多”，注册局结果/历史入口可达且菜单不越出视口，四表页面横向溢出 0；截图见设计说明验证记录，证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）；E3（`DESIGN.md`、`README.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/anchored-popover-panels.md`、`docs/design/table-selection-scope.md`、`docs/design/domain-toolbar-adaptive.md`、`docs/design/account-list-card-view.md`、`docs/design/whois-result-table-standards.md` 已同步；未新增设置项或数据库迁移）；E4（实际入口保模式重启加载最新构建：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，服务端 PID 42260 `MainWindowHandle=0`，浏览器控制台错误 0、服务端日志无 error；未修改既有未跟踪 `docs/references/` 与 `prototype/filter-popover-draft.html`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：全仓 `pnpm check` 仍被既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 阻断；本次改动文件 Biome/typecheck/test/build 与实际入口自验均通过
- T-06：验收后调整：选择范围菜单补充结果说明（保持括号范围总数）
  - AC：AC-02、AC-08
  - 依赖：T-05
  - 范围：`apps/web/src/components/table/SelectionScopeMenu.tsx`、`apps/web/src/lib/selection.ts`、`DomainsPage.tsx`、`AccountsPage.tsx`、`WhoisResultPanel.tsx`、`WhoisHistoryPanel.tsx`、新增/更新 web 测试与相关设计/规格/README 文档；不改接口、schema、数据库、设置、集合语义、菜单入口与批量条
  - 完成：菜单项在括号作用域总数下显示由当前已选数派生的结果副文案（全选新增选中数、全选态全部取消、反选取消与选中其余数、仅选移除筛选外已选 Z 条）；禁用时副文案位置显示禁用原因；四张表传入本页已选数 `selectedOnPage`，切换筛选/选择后说明即时更新
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动 8 个 TS/TSX 文件 Biome；实际入口 1280/390/320 走查四表部分选中/全选态/筛选外已选/禁用原因与布局、截图、控制台与服务端日志
  - 证据：E1（`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0：shared 83、server 526 通过 + 2 skipped、desktop 21、web 235（新增 `describeSelectionScopeEffects` 3 项等）、ops 30、windows 5、electron 6；`pnpm build` 退出码 0，首屏 `assets/index-DB69wuXB.js` 373.36 kB minified / 114.83 kB gzip；改动 8 个 TS/TSX 文件 Biome check 0 error；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error，check 内 typecheck 通过）；E2（实际入口 1280/390/320：域名已选 3 显示 `全选当前筛选结果（2082）` + `筛选内已选 3 条，将新增选中 2079 条`、`反选本页（10）` + `本页已选 3 条：取消 3 条，选中其余 7 条`、`反选当前筛选结果（2082）` + `筛选内已选 3 条：取消 3 条，选中其余 2079 条`；筛选 abrasive 后 `仅选当前筛选结果（1）` + `将移除筛选外已选 2 条`；账号已选 2 显示新增 58、取消 2 选中其余 48、取消 2 选中其余 58；注册局历史 17 条已选 2 显示新增 15、取消 2 选中其余 15；历史结果全选态显示 `取消当前筛选已选（1）`/全部取消；390 经更多操作菜单 320px 位于 48–368、bottom 538.5 不越出视口且 Esc 回焦“更多操作”；320 菜单 286px 位于 12–298、bottom 610.9、页面横向溢出 0；说明文字 12px `rgb(74,79,87)` 对白底 8.24:1；控制台错误 0、服务端日志无 error；截图见设计说明验证记录，目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）；E3（`DESIGN.md`、`docs/design/table-selection-scope.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/specs/0056-table-selection-scope.md` 已同步；未新增设置项或数据库迁移）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：全仓 `pnpm check` 仍被既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 阻断；本次改动文件 Biome/typecheck/test/build 与实际入口自验均通过
- T-07：验收后补充：选择范围菜单新增第 4 项“全部反选（M-Y）”
  - AC：AC-02、AC-03、AC-08
  - 依赖：T-06
  - 范围：`apps/web/src/lib/selection.ts`（`remainingSelectionCount`、`describeSelectionScopeEffects.invertAll`）、`apps/web/src/components/table/SelectionScopeMenu.tsx`、web 测试与设计/规格/README 文档；不改接口、集合语义、入口分档与批量条
  - 完成：菜单新增第 4 项 `全部反选（M-Y）`（M 为当前筛选结果总数，Y 为筛选内已选数，M-Y 为筛选内未选数/反选后筛选内选中数），副说明 `扣除已选 Y 条，选中其余 M-Y 条`；行为复用反选当前筛选结果（取消已选 10 条并选中其余 2072 条，保留筛选外已选）；筛选外已选 Z>0 时“仅选当前筛选结果（M）”顺延为第 5 项
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动 8 个 TS/TSX 文件 Biome；实际入口 1280/320 勾选 10 条显示第 4 项并点击确认结果 2072 条、菜单不越出视口、截图、控制台与服务端日志
  - 证据：E1（`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0：shared 83、server 526 通过 + 2 skipped、desktop 21、web 235、ops 30、windows 5、electron 6；`pnpm build` 退出码 0，首屏 `assets/index-C4WQCXVQ.js` 373.36 kB minified / 114.83 kB gzip；改动 8 个 TS/TSX 文件 Biome check 0 error；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error）；E2（实际入口 1280：域名勾选本页 10 条后菜单 4 项显示 `全选当前筛选结果（2082）`、`反选本页（10）`、`反选当前筛选结果（2082）`、`全部反选（2072）` + `扣除已选 10 条，选中其余 2072 条`；点击第 4 项后批量条 `已选 2072 个域名`、摘要 `已选 2072 · 当前筛选内 2072 · 筛选外 0`，再次打开显示 `全部反选（10）` + `扣除已选 2072 条，选中其余 10 条`；1280 菜单 320×272.1 位于视口内；320 菜单 286×272.1 位于 12–298、bottom 628.3、页面横向溢出 0；控制台错误 0、服务端日志无 error；截图 `scope-copy-domains-1280-four-items.png`、`scope-copy-domains-320-four-items.png`，目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）；E3（`DESIGN.md`、`docs/design/table-selection-scope.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/specs/0056-table-selection-scope.md` 已同步；未新增设置项或数据库迁移）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：全仓 `pnpm check` 仍被既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 阻断；本次改动文件 Biome/typecheck/test/build 与实际入口自验均通过

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认显式作用域；现有表头页选择语义 | 四张表表头/卡片入口、`DomainTable.tsx`、`WhoisResultTable.tsx`、`WhoisHistoryTable.tsx`、`AccountsPage.tsx`、卡片列表 | web 单测 + 实际入口量测 | E1（`selection.test.ts`、`domain-filters.test.ts`）；E2（账号表头“选择本页全部 50 个账号/取消本页已选 50 个账号”、域名表头“选择本页全部 10 个域名”、卡片更多操作文案；截图 `accounts-initial.png`、`domains-390-initial.png`） | PASS |
| AC-02 | 用户确认跨页口径为当前筛选结果全部页与四张表覆盖；验收后确认工具栏常驻入口；验收后调整为范围总数 + 已选/结果副文案并新增全部反选（M-Y）第 4 项 | `SelectionScopeTrigger`/`SelectionScopeMenu`、各表工具栏/更多操作（域名/账号中宽档行内、紧凑/窄屏更多；Whois 结果/历史工具栏），批量条不放入口 | web 单测 + 实际入口 | E1（`selection.test.ts` 的 `describeSelectionScopeEffects`/`remainingSelectionCount`、`selection-scope-menu.test.ts`）；E2（四表工具栏/更多入口、未选中打开菜单、仅选条件显示、括号范围总数 + 当前已选结果说明、全部反选（M-Y）第 4 项及 1280/390/320 布局；截图 `scope-domains-1280-menu-before-select.png`、`scope-domains-390-menu.png`、`scope-accounts-1280-menu.png`、`scope-whois-history-1280-menu.png`、`scope-whois-result-1280-menu.png`、`scope-copy-domains-1280-partial.png`、`scope-copy-domains-1280-outside.png`、`scope-copy-accounts-1280-partial.png`、`scope-copy-whois-history-1280-partial.png`、`scope-copy-whois-result-1280-partial.png`、`scope-copy-domains-390-partial.png`、`scope-copy-domains-320-outside.png`、`scope-copy-domains-1280-four-items.png`、`scope-copy-domains-320-four-items.png`） | PASS |
| AC-03 | 集合语义与项目筛选/选择门禁 | `selection.ts`、`AccountsPage.tsx`、`WhoisResultPanel.tsx`、`DomainsPage.tsx`、`WhoisHistoryPanel.tsx` | 纯函数单测 + 请求体/任务项/导出/删除断言 | E1（纯函数与页面测试）；E2（域名自然路径筛选 abrasive→仅选→导出 CSV 请求体只含所选 ID，2,135 已选导出 CSV/XLSX 请求体 `ids` 2,135 个且与摘要一致；账号/结果/历史批量请求构造由单测覆盖） | PASS |
| AC-04 | 项目“摘要、主按钮、确认框与请求一致”门禁 | 各表批量条摘要与计数、`DomainsPage.tsx` hiddenSelectedCount 修复 | 页面测试 + 实际入口量测 | E1（web 230 项）；E2（账号 Garfield“当前筛选内 3 · 筛选外 57”、域名 abrasive“当前筛选内 1 个 · 筛选外 0 个”、历史 cb0c“1/15”与无匹配“0/1”摘要即时一致） | PASS |
| AC-05 | 账号页/注册局结果既有选择与上限契约 | `AccountsPage.tsx`、`WhoisResultPanel.tsx`、`whois-result.ts`、账号/注册局工具栏与更多项 | web 单测 + 请求体断言 | E1（web 232 项）；E2（账号/卡片工具栏“选择范围”、Hostinger 筛选仅选 1/0、注册局结果工具栏菜单替代原直接切换、摘要与保留筛选外已选；>200 真实数据分支未触发：实际仅 60 账号，标 NOT_RUN，代码路径与禁用原因已检查） | PASS |
| AC-06 | 用户确认当前筛选结果跨页；域名列表/设置口径与动作上限 | `schemas.ts`、`routes/domains.ts`、`domains/query.ts`、`client.ts`、`DomainsPage.tsx`、`DomainTable.tsx` | server 路由测试 + 实际入口 2000+ 条/请求断言 | E1（server 72/526，新增 selection 路由与 1,001-ID 导出测试）；E2（2,135 域名跨页选择仅 1 次 selection 请求、失败保留可重试、>500 名称服务器阻断、2,135 已选 CSV/XLSX 直接导出 200、无 1,000 条人工上限；截图 `domains-2135-export-enabled.png`） | PASS |
| AC-07 | 用户确认当前筛选结果跨页；历史删除上限与确认快照 | `whois.ts`、`whois/history.ts`、`routes/whois.ts`、`client.ts`、`WhoisHistoryPanel.tsx`、`WhoisHistoryTable.tsx` | server 路由测试 + 实际入口多页历史删除请求断言 | E1（server 历史选择路由与 store 测试）；E2（历史 16 条跨页全选、搜索 cb0c 摘要 1/15、仅选 1/0、selection 请求；>500 删除禁用分支未用 >500 真实数据触发（实际 16 条），标 NOT_RUN，代码路径与原因已检查；历史删除请求体构造由 web 单测覆盖） | PASS |
| AC-08 | 项目无障碍、禁用原因与响应式门禁 | 共享 `SelectionScopeTrigger`/`SelectionScopeMenu` 与样式、四张表工具栏/更多/卡片入口、`ActionLimitButton`、`AnchoredPopover` | 键盘与 1280/390/320 实际走查 + 截图 + 对比度实测 | E2（四个表 1280/390 无页面横向溢出；打开菜单首项聚焦、方向键/Home/End、禁用项可读原因且 `aria-disabled`；Esc/动作回焦触发按钮、从更多打开回焦“更多”；无匹配搜索菜单 3 项禁用原因可见；验收后超限原因仅在悬停/聚焦/点击显示锚定气泡；批量条辅助文字 12.46:1、选择范围禁用项与结果副文案 8.24:1；选择范围菜单副文案 12px 且禁用时被禁用原因替代，390/320 菜单不越出视口；截图 `scope-domains-1280-empty-reasons.png`、`scope-domains-1280-menu-before-select.png`、`scope-domains-390-menu.png`、`scope-accounts-390-menu-scrolled.png`、`scope-whois-result-390-menu.png`、`scope-whois-history-390-menu.png`、`domains-2135-clean-bulk.png`、`domains-1280-query-limit-tooltip-v2.png`、`domains-390-query-limit-tooltip-v2.png`、`domains-bulk-sub-selected.png`、`domains-menu-disabled-contrast.png`、`scope-copy-domains-1280-partial.png`、`scope-copy-domains-1280-outside.png`、`scope-copy-accounts-1280-partial.png`、`scope-copy-whois-history-1280-partial.png`、`scope-copy-whois-result-1280-partial.png`、`scope-copy-domains-390-partial.png`、`scope-copy-domains-320-outside.png`）；离线测试唯一 console error 为预期 `ERR_INTERNET_DISCONNECTED` | PASS |
| AC-09 | 既有规格边界与共享原语复用门禁 | 现有 `SyncScopeDialog`/`FilterOptionList`/表格原语与文档同步项 | 回归检查 + 实际走查 | E1（`sync-scope` 委托共享选择函数、`domain-filters.test.ts` 工具栏分档与 web 全量测试）；E3（文档同步清单；未新增设置项、数据库迁移或一次性表格样式，未修改同步范围弹层/筛选值清单/按清单勾选/导出弹窗语义） | PASS |
| AC-10 | 项目交付验收门禁 | 测试、文档、实际入口与证据记录 | `pnpm check`/typecheck/test/build、改动文件 Biome、实际入口 1280/390 走查与日志检查 | E1/E3/E4（验收后工具栏入口调整重跑 `pnpm typecheck`/`pnpm test`（web 232）/`pnpm build`（首屏 `assets/index-CFHutC79.js` 373.36 kB / 114.83 kB gzip）与改动 6 个 TS/TSX 文件 Biome 通过；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 8 条 Biome error；实际入口保模式加载最新构建、状态 `running=true/status=ok/mode=lan/0.0.0.0:8765/authMode=password/buildChanged=false`，服务端 PID 42260 `MainWindowHandle=0`，浏览器控制台错误 0、服务端日志无 error） | PASS（`pnpm check` 受既有未跟踪文件阻断，其余门禁与人工走查通过） |

### 规格变更记录

- 2026-12-29：新建 SPEC-0056（Draft）。用户已确认采用显式作用域 + 跨页动作、跨页口径为当前筛选结果的全部页、覆盖四张主数据表与卡片入口；设计文档待确认项（批量条选择范围菜单替换直接“反选当前页”按钮、精确选择 + 超限动作禁用、接口与当前筛选结果口径）待确认后更新状态并进入实现。
- 2026-12-29：用户确认方向、批量条“选择范围”菜单、精确选择与只读选择接口后进入实现（Accepted）。
- 2026-12-29：用户反馈“不需要加特别保守的限制，限制需有合理依据且约束值不能随便定”，明确指出导出已选 1000 个域名是自添堵；本规格移除 `exportSelectedRequestSchema` 的 1,000 条上限、前端对应禁用/回退与原因文案，保留服务端 1 MiB JSON 请求体技术边界，并补充 >1,000 已选导出测试与实际入口走查；其余既有批量上限本次不变。
- 2026-12-29（验收）：用户确认验收通过，按仓库规范提交并同步推送；相关限制偏好已写入 skills 真源并随用户确认提交推送。
- 2026-12-29（验收后调整）：用户反馈批量条提示时机不合理（导出全部域名时不需要看到“一次最多查询 500 个域名”）及若干对比度问题。调整：批量条摘要仅保留已选/筛选内·外计数与加载/选择错误，移除常驻动作上限提示；新增共享 `ActionLimitButton`（`AnchoredPopover` 可选 `portal`/`role="tooltip"`），域名注册局查询、账号批量同步/跳过/恢复、注册局历史删除超限时仅在悬停/聚焦/点击对应按钮时显示锚定原因气泡并保持 `aria-disabled`，超限时不保留原生 `title` 以避免重复提示；批量条辅助文字提升为 12px/不透明度 0.86（实测 12.46:1），深色条文本选中态改为主色底白字；选择范围菜单与共享右键菜单禁用项移除整体透明度（选择范围禁用项实测 8.24:1）。实际入口 1280/390 复验：批量条无 500 提示、导出已选 2,135 域名 XLSX 200、点击查询才显示原因气泡且不遮挡批量条、资源无溢出；更新设计/表格/锚定气泡文档与截图证据。用户随后指出原生 `title` 与自定义气泡重复提示，超限时已移除原生 `title` 并复验仅 1 个自定义气泡（`title=null`）。用户已验收通过并提交同步。
- 2026-12-29（验收后调整）：用户要求把“选择范围”入口从批量条移到类似“显示选项”或“更多”的位置，便于未选中时主动设置。确认采用工具栏常驻动作入口且不保存默认偏好：新增共享 `SelectionScopeTrigger` 与受控 `AnchoredPopover` 菜单 `SelectionScopeMenu`；域名/账号页与“显示选项”同档（中/宽档行内、紧凑/窄屏在“更多操作”弹窗，退出后锚定“更多”按钮打开同一菜单）；注册局查询结果/历史工具栏以“选择范围”替换原直接切换按钮（窄屏沿用工具栏换行）；域名页中/宽档保留直接筛选切换快捷动作，账号页行内化后不重复；批量条移除该入口。菜单支持未选中打开、禁用原因可见、Esc/动作回焦触发按钮、点外/Tab 失焦关闭；未改接口/schema/设置/选择集合语义。已通过 typecheck、test（web 232）、build、改动文件 Biome，并在实际入口 1280/390 走查四表与卡片/更多路径，控制台与服务端日志无异常；证据见 T-05。用户已验收通过并提交同步。
- 2026-12-29（验收后调整）：用户反馈勾选部分条目后“反选当前筛选结果（M）”与“全选当前筛选结果（M）”括号数字一致，确认保持括号作用域总数并增加当前已选与操作结果副文案。扩展 `SelectionScopeMenu` 与 `selection.ts` 共享纯函数 `describeSelectionScopeEffects`，四张表传入 `selectedOnPage`：全选显示筛选内已选与新增选中数、全选态显示全部取消、反选显示取消与选中其余数、仅选显示移除筛选外已选 Z 条，禁用时副文案位置显示禁用原因；同步 `DESIGN.md`、设计/表格/组件 README 文档与单测。通过 `pnpm typecheck`、`pnpm test`（web 235）、`pnpm build`、改动文件 Biome，并在实际入口 1280/390/320 走查四表部分选中/全选态/筛选外已选/禁用原因与布局，控制台与服务端日志无异常；证据见 T-06。用户已验收通过并提交同步。
- 2026-12-29（验收后补充）：用户要求新增第 4 项“全部反选（扣除已被勾选的部分，将其余反选）”，例如已选 10/总 2082 时显示剩余 2072。新增 `remainingSelectionCount` 与菜单项 `全部反选（M-Y）`，副说明 `扣除已选 Y 条，选中其余 M-Y 条`，行为复用反选当前筛选结果（取消已选 10 条并选中其余 2072 条），筛选外已选时“仅选当前筛选结果（M）”顺延为第 5 项；同步设计/规格/README 文档与单测。通过 `pnpm typecheck`、`pnpm test`（web 235）、`pnpm build`、改动文件 Biome，实际入口 1280/320 验证第 4 项显示与点击后结果 2072 条、布局与日志无异常；证据见 T-07。用户已验收通过并提交同步。
