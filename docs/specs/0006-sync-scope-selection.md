## SPEC-0006 按注册商与指定账号刷新域名

- 状态：Implemented（2026-12-16 表格化视图与四类筛选修订已实现并验证；AC-01 至 AC-09 通过；2026-12-19 跳过原因筛选、表头排序、仅看已选与强制风险分类计数由 [SPEC-0015](0015-account-sync-filters-bulk.md) 扩展，冲突处以 SPEC-0015 为准；2026-12-25 按用户确认将范围弹层改为“筛选即收窄范围”：搜索/条件生效时操作范围与默认选择直接收窄为当前筛选结果，筛选外账号不参与提交，清除筛选恢复默认全选，摘要/主按钮/跳过提示/请求统一口径并移除“仅保留当前筛选结果”与跨筛选保留；2026-12-25 将范围弹层三枚固定下拉筛选重构为 Cloudflare 完整版条件筛选，新增 AC-11 并更新 AC-09；2026-12-25 新增 AC-12：表格底部分页在弹窗正文滚动容器内吸底（`TableFooter` + `TablePagination`），默认每页条数跟随设置，表头 checkbox 仅当前页；2026-12-25 弹层摘要新增“同步新账号（N）”直启按钮，详见 [SPEC-0025](0025-initial-sync-shortcut.md)）
- 日期：2026-12-16（2026-12-25 更新）
- 关联：[设计说明](../design/sync-scope-selection.md)、[SPEC-0015](0015-account-sync-filters-bulk.md)、[账号同步任务与账号域名入口设计](../design/sync-runs-and-account-domains.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)
- 范围：概览页与账号页共用的同步范围入口、可筛选表格化范围选择弹层、`POST /api/v1/sync-runs` 的注册商/账号范围与强制同步参数、同步结果面板的跳过规则说明；不改变注册商 lane 并发、单账号同步、失败重试、数据库结构与域名数据口径

### 目标与用户结果

- 目标：通过“选择同步范围…”统一入口支持全量刷新（弹层默认全选所有 live 账号）以及按一个或多个注册商、按指定账号或混合选择账号范围来刷新域名列表，不必每次同步全部 live 账号；范围弹层使用可筛选表格提升多账号查找与批量选择效率。
- 用户/角色：使用本机或局域网面板的单用户管理员，在账号数量较多、只想刷新某家注册商或少数账号时使用。
- 成功结果：概览页与账号页提供同一入口；用户打开“选择同步范围”后在一张可按账号标签/ID、注册商、账号状态、跳过预览筛选的 live 账号表格中勾选范围，搜索或条件生效时操作范围直接收窄为当前筛选结果、筛选外账号不参与提交，清除筛选恢复默认全选；默认沿用现有跳过规则，也可显式强制同步；存在从未同步账号时提供“同步新账号（N）”直启入口；任务面板只显示实际选择的账号，跳过、失败、取消与重试语义与现有同步任务一致。

### 范围

#### 包含

- 概览页与账号页页头提供同一套“选择同步范围…”按钮，打开范围弹层；弹层默认全选所有 live 账号，直接确认即全量刷新，不单独设置“全量刷新”按钮。
- 范围选择弹层：基于共享 `.data-table` 的 live 账号表格（选择列、账号、注册商、账号状态、本地域名、上次同步、跳过预览）、表头三态选择（当前页）、逐行复选框、粘顶的摘要与筛选区（工具栏搜索 + Cloudflare 完整版“条件筛选”触发与 560px 锚定条件面板 + 生效 chips）、筛选生效时自动将默认选择/提交范围收窄为当前筛选结果、全选当前结果（仅未全选时）与清空已选、已选账号与本地域名计数、存在未同步账号时的“同步新账号（N）”直启、弹窗底栏左下角强制同步开关，以及表格底部在弹窗正文滚动容器内吸底的分页（`TableFooter` + `TablePagination`，默认每页条数跟随设置，弹层内可切 `10/20/50/100` 并回到第 1 页）；桌面且表格未横向溢出时摘要、筛选工具栏与表头吸顶，≤640px 或表格需要横向滚动时关闭顶部吸顶。
- 服务端 `POST /api/v1/sync-runs` 新增可选 `providerIds`、`accountIds` 与 `force` 语义；服务端负责把注册商范围解析为 live 账号并与显式账号合并去重。
- `SyncRun` 增加 `force` 字段；同步面板根据本次是否强制同步显示跳过规则说明；失败重试与“刷新跳过项”继续强制。
- 共享 Zod schema、API client、前端纯函数与测试、服务端同步任务集成测试、实际入口走查与文档同步。

#### 不包含

- 不做定时同步、同步任务历史页、独立任务中心、跨重启恢复或同步范围偏好持久化。
- 不在账号表新增选择列或底部批量条；范围选择只在弹层内完成。
- 不做弹层内的列显隐/列顺序持久化，不保留旧的分组卡片列表或双视图切换；筛选只覆盖账号标签/ID、注册商、账号状态与跳过预览；分页不写入 URL、不修改服务端设置。
- 不改变 `POST /accounts/:id/sync`、失败重试、刷新跳过项的强制同步语义；不改变注册商 lane 并发、Hostinger 详情间隔、429 不自动重试策略。
- 不新增数据库迁移；不持久化上次选择、强制开关或弹层筛选。
- 不改变域名列表、导出、统计、WHOIS、NS 变更、账号导入与设置页的现有行为。

#### 支持范围

- 浏览器 WebUI（本机回环与局域网）与 Electron 桌面端共用同一前端入口。
- 仅 `kind=live` 账号参与范围同步；Mock 账号不出现在表格中，显式请求 Mock 账号仍按现有接口返回 `400 SYNC_NOT_SUPPORTED`。
- 沿用现有认证、CSRF、错误码与单任务单飞约束。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 一次范围同步仍只创建一个 `SyncRun`；同一时间只允许一个运行中任务。
  - 服务端必须校验范围解析结果；显式不存在的账号返回 `404 NOT_FOUND`，显式 Mock 账号返回 `400 SYNC_NOT_SUPPORTED`，最终没有可同步 live 账号返回 `422 NO_SYNCABLE_ACCOUNTS`。
  - `providerIds` 与 `accountIds` 同时出现时按并集处理并去重；重复账号只同步一次。
  - 未传 `force` 时保持既有兼容语义：仅显式 `accountIds` 的请求强制同步；带 `providerIds` 的请求默认沿用跳过规则。
  - `force=true` 时有效 `skipFreshMinutes=0`，忽略手动跳过、认证失败阻断与新鲜度阈值；`force=false` 时沿用现有跳过资格判断。
  - 运行中的任务快照必须包含本次实际 `force` 值；任务启动后修改设置不影响当前任务。
- 错误与恢复：
  - 启动失败时弹层保持打开，保留已选范围与强制开关，并显示可行动错误；已有运行中任务返回 `409 SYNC_RUN_ACTIVE` 并保留当前任务。
  - 任务开始后关闭弹层不取消任务；任务面板继续显示进度、跳过原因、失败与取消入口。
  - 服务重启仍按现有语义丢弃内存中的未完成任务；已写入的域名数据保持上次完整事务结果。
- 质量目标：
  - 1280 宽度为主验收视口，390 宽度检查弹层与页头无页面级横向溢出；弹层正文独立滚动、底部操作常驻。
  - 表格默认每页条数跟随 `lists.defaultPageSize`（缺失/异常回退 50），单页只渲染当前页行（不超过每页条数）；排序、仅看已选、每页条数与翻页仅影响展示，不改变当前已选范围；筛选变化直接收窄范围并重置默认选择为当前筛选结果，清除筛选恢复默认全选。
  - 键盘可完成搜索、四类筛选、全选当前结果、单账号选择、清空已选、新账号快捷同步、强制开关、取消与提交；焦点可见，关闭后回到触发按钮。
- 正确结果依据：
  - 用户已确认的范围层级（注册商 + 指定账号）与跳过规则（默认沿用，另加强制开关）。
  - 现有 [账号同步任务与账号域名入口设计](../design/sync-runs-and-account-domains.md) 的 lane、跳过资格、单任务与失败语义。
  - 现有 [API 契约](../design/api-contract.md) 的 `POST /sync-runs`、错误码与 `SyncRun` 字段口径。
  - 项目 [DESIGN.md](../../DESIGN.md) 的弹窗、表单、按钮、无障碍与响应式规则。

### 验收条件

- **AC-01 [MUST]**：Given 用户在概览页或账号页且存在 live 账号，When 查看页头同步入口，Then 两个页面显示同一套单一“选择同步范围…”按钮，点击打开范围弹层；弹层默认全选所有 live 账号（直接确认即全量刷新并沿用跳过规则），也可收窄范围；无 live 账号、任务运行中或启动中时按钮禁用并说明原因。
- **AC-02 [MUST]**：Given 用户打开范围弹层，When 查看账号列表，Then 仅显示 live 账号并使用共享表格协议（`.data-table`、粘性 44px 选择列、列宽把手、填充列、底部吸底 `TableFooter`）展示账号（标签+ID）、注册商、账号状态、本地域名、上次同步与跳过预览列；无筛选时默认全选所有 live 账号，筛选生效时默认全选当前筛选结果；表头 checkbox 为当前页三态并支持当前页全选/取消，行内 checkbox 切换单账号，摘要“全选当前结果（N）”仅在当前结果未全选时显示并只作用于当前筛选结果（跨页），“清空已选”清空当前范围；账号加载失败时弹层显示可重试错误，不展示空表格。表格列宽拖动/键盘/恢复默认/刷新持久化只影响目标列，默认与最小列宽下表头文案不与把手重叠、单元格子元素不越界且长值省略可通过 `title` 获取。
- **AC-03 [MUST]**：Given 用户只按注册商选择（例如仅 Spaceship 与 OpenProvider），When 提交刷新且强制开关关闭，Then 请求携带对应 `providerIds` 与 `force=false`，服务端只解析这些注册商下的 live 账号并执行；其他注册商账号不进入任务、不被同步，任务面板只显示所选账号。
- **AC-04 [MUST]**：Given 用户混合选择“某注册商全部账号 + 另一注册商的部分账号”，When 提交刷新，Then 完整选中的注册商以 `providerIds` 发送，部分选中的账号以 `accountIds` 发送；服务端按并集去重，只同步选中的账号，重复账号只出现一次；不存在的显式账号、Mock 账号或最终无可同步账号按契约返回错误。
- **AC-05 [MUST]**：Given 强制开关关闭，When 所选账号中存在手动跳过、认证失败阻断或新鲜度阈值内已同步的账号，Then 这些账号按现有规则进入 `skipped` 并保留原因；Given 强制开关开启，When 提交同一范围，Then `force=true`、有效 `skipFreshMinutes=0`，所选账号全部进入尝试同步，不再因跳过规则被跳过；`SyncRun.force` 与面板规则说明正确反映本次行为；既有仅传 `accountIds` 且未传 `force` 的调用仍保持强制语义。
- **AC-06 [MUST]**：Given 弹层中没有选中账号，When 查看主操作，Then 主按钮禁用并显示需要选择账号的原因；Given 启动同步失败（运行中任务冲突、网络或服务端校验错误），Then 弹层保持打开、已选范围与强制开关不丢失、显示可行动错误；Given 用户取消或按 Esc 关闭，Then 不发送同步请求；Given 任务已启动，Then 关闭弹层不取消任务，任务面板可继续查看与取消。
- **AC-07 [MUST]**：Given 范围弹层在 1280 与 390 宽度下使用，When 进行键盘、焦点与布局检查，Then 弹层无页面级横向溢出，表格只在自身 `.table-scroll` 内横向滚动，正文可滚动且底部操作常驻；工具栏搜索、条件筛选触发与锚定条件面板、生效 chips、表头/行 checkbox、列宽把手、清除/重置、空态与强制开关均有可访问名称、键盘可达且焦点可见；条件面板打开时 Esc 只关闭面板并回焦触发按钮，再按 Esc 关闭弹层并回焦入口；不出现嵌套弹窗；表格复用共享 `.data-table` 与共享单元格类，不新增近似表格或一次性表格样式。
- **AC-08 [MUST]**：Given 实现与文档更新完成，When 运行 `pnpm check` 与 `pnpm build`，并在实际入口 `http://127.0.0.1:8765/` 重启加载最新构建，Then 类型检查、lint、shared/server/web 测试与首屏预算通过；概览页与账号页的范围入口、表格筛选、按注册商刷新、指定账号刷新、强制开关、跳过与失败路径均实际走查；浏览器控制台与服务端日志无新增错误；`README.md`、`DESIGN.md`、`docs/design/api-contract.md`、同步任务设计、本规格与设计说明同步更新。AC-10 修复验证还须记录实际请求体/任务项范围与界面摘要一致；若既有未跟踪用户文件阻断全量 lint，记录阻断来源并单独运行受影响范围检查。
- **AC-09 [MUST]**：Given 弹层表格存在 live 账号，When 使用筛选，Then 工具栏搜索按账号标签或 ID 忽略大小写过滤并与条件层按 AND 叠加；条件层提供账号（文本 `contains`/`equals`/`startsWith`/`endsWith`，忽略大小写命中标签或 ID）、注册商、账号状态（正常/认证失败/需要处理/未检查，`accountDisplayStatus` 口径）与跳过预览（不会跳过/手动跳过/认证失败阻断/近期已同步，`accountSkipPreview` 原始判定且与强制开关无关）四字段，枚举必须显式选择，最多 5 条至少 1 行并支持 `match=all`(AND)/`match=any`(OR，仅 ≥2 条有效条件时生效)；阈值 0 时 `skip=fresh` 不匹配任何账号且在面板显示可见提示；顶部计数、chips 与表格结果一致；搜索或条件生效时操作范围直接收窄为当前筛选结果并默认全选该结果、筛选外账号不参与提交，清除全部筛选恢复默认全选；无匹配结果时显示空态与“清除全部筛选”，已选为空时主操作禁用并说明当前筛选结果为空。
- **AC-10 [MUST]**：Given 范围弹层默认全选所有 live 账号，When 输入搜索或应用/移除条件后查看表格、摘要、跳过提示与操作区，Then 同步范围直接收窄为当前筛选结果并默认全选这些账号（可按行取消），筛选外账号不保留已选、不进入摘要域名数、跳过统计或提交请求；摘要显示 `已选 X / Y 个账号`、本地域名数与 `当前筛选范围 N 个（已选 M 个）`；主按钮显示“刷新/强制同步筛选出的 M 个账号”（无筛选时为“刷新/强制同步 M 个账号”，M=0 时禁用并说明）；“仅看已选（M）/显示全部”仅在已选非空时可用且叠加当前筛选；“全选当前结果（N）”仅在当前结果未全选时显示；清除搜索与条件后恢复默认全选所有 live 账号；筛选内取消勾选、翻页/排序/强制开关与仅看已选切换保留当前筛选结果内的选择；提交请求只包含当前已选范围（完整注册商 → `providerIds`，部分账号 → `accountIds`，始终显式 `force`），筛选结果为空时主操作禁用并提示当前筛选结果为空；无筛选时保持默认全选直接确认全量刷新；启动失败保留筛选、选择与强制开关。
- **AC-11 [MUST]**：Given 范围弹层打开且存在 live 账号，When 使用 Cloudflare 完整版条件筛选，Then 工具栏只保留快速搜索、单一“条件筛选”触发按钮（生效条件数徽标、可访问说明与 `aria-haspopup="dialog"`/`aria-expanded`/`aria-controls`）与筛选计数，不再平铺注册商/账号状态/跳过预览固定下拉框；点击打开共享 `FilterConditionsPanel`（`AnchoredPopover` 560px 三段式：固定标题及草稿 ≥2 行时的匹配方式切换、唯一滚动条件区、固定底栏“添加条件/清除全部/应用筛选”），面板带箭头锚定触发按钮、视口夹取/上下翻转并在原生弹层内完整可见不被裁切；打开时焦点进入第一行字段；条件行为字段/操作符/值/移除网格，切换字段重置操作符并清空值，枚举操作符禁用且值显式选择，达到 5 条禁用添加并显示“最多 5 条条件”，仅 1 行禁用移除并显示“至少保留 1 条条件”，无有效条件禁用应用并显示原因，文本框非 composition Enter 应用；草稿状态不改变表格/chips/计数，应用、关闭按钮、Esc、点击外部按草稿/应用/关闭契约生效或丢弃并回焦（关闭/应用/Esc 回焦触发按钮，点外不抢焦点）；生效 chips 显示条件摘要（≥2 条先显示全部满足/任一满足），chip 文本点击打开面板并聚焦对应行、独立 × 移除立即更新，工具栏“清除全部”清空搜索与条件并保留已选与焦点到搜索框，面板“清除全部”只清条件并保持面板打开、保留搜索，空态“清除全部筛选”清空搜索与条件；搜索非空且账号条件生效/草稿包含账号条件时显示重叠说明，阈值 0 且包含 `skip=fresh` 时显示新鲜度提示；≤640px 同一面板条件行切换为两行网格（值控件横跨整行）、底栏可换行且无页面/弹层横向溢出；复用共享条件面板/芯片/样式与 `SYNC_SCOPE_FILTER_SPEC`，不新增近似表格或一次性表格样式。
- **AC-12 [MUST]**：Given 范围弹层显示 live 账号表（筛选、搜索、仅看已选与排序后的结果可能跨多页），When 查看并使用底部分页，Then 表格复用共享 `TableFooter`（默认吸底，以弹窗正文 `.modal-body` 内部滚动容器为吸底判定 root）与 `TablePagination`，包含“第 X–Y 条，共 N 个账号”范围统计、每页条数选择与分页器；表卡片进入弹窗可视区后表尾吸附在弹窗正文底部、固定操作栏上方（`position: sticky; bottom: 0`、不透明背景），滚动表格时保持可见，滚到表格末尾归位且不遮挡最后一行与弹窗底栏；强制同步开关位于弹窗底栏左下角始终可见且不被表尾遮挡；表卡片整块位于弹窗可视区下方或表尾吸附会遮挡表头时保持流内 static，不出现卡片顶部夹取遮挡表头；关闭弹窗后移除 sticky 类并恢复 Toast 偏移；默认每页条数等于设置 `lists.defaultPageSize`（缺失/失败回退 50），当次可切 `10/20/50/100` 且切换后回到第 1 页、不调用 `PATCH /settings`、关闭重开恢复默认；搜索输入、条件应用/清除/移除、排序、仅看已选切换、每页条数变化均回到第 1 页；筛选或仅看已选结果变少时当前页夹取到合法页且不出现空页；每页只渲染不超过 `pageSize` 行，范围文案与总页数和筛选结果一致；翻页只改变当前页展示行，不改变筛选计数、已选集合、摘要与请求范围，跨页保留当前筛选结果内已选；表头三态 checkbox 只全选/取消当前页，摘要“全选当前结果（N）”仅在未全选时显示并按当前筛选结果跨页生效，筛选变化按 AC-10 收窄范围；关闭重开恢复默认页码与每页条数；1280 与 390 宽度下分页控件可键盘操作、表尾控件均在表尾内、弹层与页面无横向溢出，复用共享 `.table-footer*`/`.page-size`/`.pagination*` 样式且不新增一次性表尾样式。
- **AC-13 [MUST]**：Given 范围弹层显示 live 账号表并使用强制同步，When 在桌面宽度（>640px）与 390 宽度下滚动正文、切换搜索/条件 chips、过滤到空结果再恢复、缩放窗口到表格需要横向滚动再恢复，或关闭重开弹层，Then 桌面且表格无需横向滚动时 `is-table-fit` 生效：选择摘要与筛选工具栏（含生效 chips、搜索与条件筛选触发、计数）作为 `.sync-scope-sticky-head` 整体吸在 `.modal-body` 顶部并用不透明背景覆盖滚动内容，表头 `thead th` 紧贴粘顶区下方且无重叠或明显缝隙，chips 出现/消失与列宽变化后 `--sync-scope-sticky-head-height` 与实际高度同步且表头仍贴合；锚定条件面板从粘顶触发按钮打开时仍锚定在弹层内且 Esc 只关闭面板并回焦触发按钮；表格需要横向滚动（容器不足或列宽超出）或视口 ≤640px 时 `is-table-fit` 移除，摘要/工具栏/表头不吸顶，表格只在 `.table-scroll` 内横向滚动（选择列粘左），表尾仍吸附 `.modal-body` 底部并在末尾归位；强制同步开关位于弹窗底栏左下角（“强制同步所选账号”+“忽略跳过规则与新鲜度阈值”），滚动时保持可见，开启后正文出现完整风险 `.callout` 与原跳过规则计数、主按钮与行内跳过预览同步切换，关闭重开恢复默认且正文滚动位置回到顶部；1280 与 390 无页面或弹层横向溢出，窄屏底栏开关/提示与按钮分两行且不溢出。

### 风险与恢复边界

- 影响面：`packages/shared` 的同步请求与 `SyncRun` schema；`apps/server` 的同步任务账号解析与快照；`apps/web` 的同步入口、范围弹层、同步面板与纯函数；API 契约、同步设计与页面规范文档。
- 风险等级：L2。跨前后端接口与两个页面入口，并会触发真实注册商读取请求；但不新增数据库迁移、不执行 NS 或域名写操作，强制同步有显式开关与风险说明。
- 恢复边界：回退前端范围入口与 `providerIds`/`force` 参数后，既有 `accountIds` 与全量刷新语义保持可用；服务端新增字段为增量，旧调用不受影响；不持久化范围选择，无需数据恢复。运行中的任务仍按当前实现完成或取消，已写入的域名数据保持正常事务结果。

### 设计说明

范围解析、接口字段、跳过规则、可筛选表格交互、复用清单、机制图、状态矩阵与失败恢复见 [按注册商与指定账号刷新域名设计](../design/sync-scope-selection.md)。

### 任务

- T-01：扩展共享同步请求与 `SyncRun` schema，服务端支持注册商范围、账号范围并集与强制开关，并补服务端集成测试。
  - AC：AC-03、AC-04、AC-05、AC-06
  - 依赖：无
  - 范围：`packages/shared/src/sync-runs.ts`、`packages/shared/src/settings.test.ts`、`apps/server/src/accounts/sync-runs.ts`、`apps/server/src/routes/sync-runs.ts`、`apps/server/test/sync-runs.test.ts`
  - 完成：请求校验、范围解析、去重、跳过规则、`force` 快照与错误码按契约工作
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm typecheck`
  - 证据：E1；shared 7 文件/24 测试、server 32 文件/255 通过 + 2 跳过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现前端范围请求构造、跳过原因预览、显示状态/跳过筛选与表格选择状态纯函数，并补单元测试。
  - AC：AC-02、AC-03、AC-04、AC-05、AC-09
  - 依赖：T-01
  - 范围：`apps/web/src/lib/sync-scope.ts`、`apps/web/test/sync-scope.test.ts`、`apps/web/src/api/client.ts`、`apps/web/src/components/SyncRunProvider.tsx`
  - 完成：完整/部分注册商选择能生成正确的 `providerIds`/`accountIds`/`force` 请求；`filterSyncScopeAccounts` 支持工具栏搜索与 `SYNC_SCOPE_FILTER_SPEC` 条件层（账号文本操作符/枚举/AND-OR/显示状态/跳过预览/阈值 0/无效条件归一化）与 `toggleSyncScopeSelection`（仅当前结果）；条件草稿/移除/fresh 检测与跳过预览、三态计算有测试
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm typecheck`
  - 证据：E1；web 3 文件/15 测试通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：实现共享同步入口、可筛选表格型范围选择弹层与同步面板规则说明，并接入概览页和账号页。
  - AC：AC-01、AC-02、AC-05、AC-06、AC-07、AC-09
  - 依赖：T-02
  - 范围：`apps/web/src/components/SyncActions.tsx`、`apps/web/src/components/SyncScopeDialog.tsx`、`apps/web/src/lib/table-prefs.ts`、`apps/web/src/components/SyncRunPanel.tsx`、`apps/web/src/pages/DashboardPage.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/styles.css`、`apps/web/src/components/Dialog.tsx`
  - 完成：两个页面共用同一入口；范围弹层替换为共享 `.data-table` 表格（`SYNC_SCOPE_COLUMNS`、`useColumnWidths("sync-scope-dialog:accounts")`、`ResizableColgroup`、`ColumnResizer`、填充列、44px 粘性选择列），工具栏搜索 + 单一“条件筛选”触发与共享 `FilterConditionsPanel`/`FilterConditionChips`/`Chip` 条件筛选区、跨筛选保留已选、表头三态选择与全选/取消当前结果/清空已选、空态清除、1040px 弹层与 ≤640 全屏、错误保留；移除旧分组卡片样式与固定下拉筛选；面板显示本次强制或跳过规则
  - 验证：实际入口 1280 与 390 表格走查、列宽/筛选/选择量测、键盘与焦点检查、`pnpm build`
  - 证据：E3、E4、截图与量测记录
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：同步文档、执行完整检查与实际入口验收并回写规格状态/证据。
  - AC：AC-08
  - 依赖：T-01、T-02、T-03
  - 范围：`README.md`、`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/api-contract.md`、`docs/design/sync-runs-and-account-domains.md`、`docs/specs/README.md`、本规格与设计说明
  - 完成：`pnpm check`、`pnpm build` 通过；8765 实际入口走查通过（表格/四类筛选/列宽/提交/390）；隔离环境在当前构建重验强制失败、重试与 409 保留筛选/选择/开关；文档与 RTM 更新
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E1、E2、E3、E4、E5
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：将同步范围弹层筛选重构为 Cloudflare 完整版条件筛选并补充验证
  - AC：AC-09、AC-10、AC-11
  - 依赖：T-02、T-03
  - 范围：`apps/web/src/lib/sync-scope.ts`、`apps/web/src/components/SyncScopeDialog.tsx`、`apps/web/src/styles.css`、`apps/web/test/sync-scope.test.ts`、设计/规格与规范文档、skills `admin-console-design` / `frontend-design` 对应筛选与渐进披露规则
  - 完成：工具栏移除固定下拉，保留快速搜索并新增“条件筛选”触发、条件面板与生效 chips；`SYNC_SCOPE_FILTER_SPEC` 与 `filterSyncScopeAccounts` 支持四字段/文本操作符/枚举/AND-OR/阈值 0 提示与无效条件归一化；草稿/应用/Esc/点外/回焦/chips 编辑移除/清除全部按共享条件面板契约；保持筛选/选择/作用域语义与请求构造不变；补单测与设计/规格/规范/skill 说明
  - 验证：web 单测、类型检查、Biome、构建预算、实际入口 1280 与 390 条件面板/筛选/请求拦截/请求体一致性走查、控制台与服务端日志
  - 证据：E7
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-06：为同步范围弹层表格增加底部分页并补充验证
  - AC：AC-02、AC-07、AC-12
  - 依赖：T-03、T-05
  - 范围：`apps/web/src/components/SyncScopeDialog.tsx`、`apps/web/src/lib/sync-scope.ts`、`apps/web/test/sync-scope.test.ts`、`apps/web/src/pages/SettingsPage.tsx`、`DESIGN.md`、`docs/design/sync-scope-selection.md`、`docs/design/frontend-table-design.md`、`docs/design/table-pagination-bottom-dock.md`、`docs/design/settings-page.md`、`apps/web/src/components/table/README.md`、`docs/specs/0006-sync-scope-selection.md`、`docs/specs/0015-account-sync-filters-bulk.md`、`docs/specs/0020-default-list-page-size.md`
  - 完成：弹层表格底部复用 `TableFooter`（弹窗正文滚动容器内吸底）+ `TablePagination` + `paginateSyncScopeAccounts`；`TableFooter` 吸底判定支持最近内部滚动容器并在弹窗打开/关闭后重算；默认每页条数跟随 `lists.defaultPageSize`，弹层内四档切换仅覆盖本次会话并回第 1 页；搜索/筛选/排序/仅看已选/每页变化回第 1 页并夹取越界页码；表头 checkbox 改为当前页、摘要与请求保持当前筛选结果跨页语义；同步设置页说明、表格规范与规格文档
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、实际入口 1280×900 与 390×844 弹窗内吸底/归位/可视区外守卫/分页/选择/筛选/关闭重开/控制台与服务端日志
  - 证据：E8
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-07：将范围弹层强制开关移到弹窗底栏左下角，并为桌面摘要/筛选工具栏/表头增加吸顶与窄屏/横滚回退
  - AC：AC-07、AC-12、AC-13
  - 依赖：T-06
  - 范围：`apps/web/src/components/SyncScopeDialog.tsx`、`apps/web/src/styles.css`、`DESIGN.md`、`docs/design/sync-scope-selection.md`、`docs/design/frontend-table-design.md`、`docs/design/table-pagination-bottom-dock.md`、`docs/design/account-sync-filters-bulk.md`、`docs/specs/0006-sync-scope-selection.md`
  - 完成：强制开关从正文底部移到 `.modal-footer` 左侧 `.sync-scope-footer-leading`（标签“强制同步所选账号”+简短提示，开启后正文继续显示完整风险说明）；桌面且表格无需横向滚动时 `.sync-scope-sticky-head`（摘要+筛选工具栏含 chips）与 `thead th` 吸顶，表头偏移按粘顶区实际 border-box 高度测量；≤640px 或表格需要横向滚动时移除 `is-table-fit` 关闭顶部吸顶，`.table-scroll` 恢复内部横滚与粘左选择列、表尾继续吸底；筛选条件面板移到粘顶容器外保持锚定与 Esc 层级；弹窗关闭重开滚动回顶；同步设计/规范/规格文档
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、实际入口 1280×900（吸顶/对齐/chips/筛选面板/底栏强制/关闭重开/分页与选择回归）、900×820 横滚回退、390×844 与 390×520 窄屏、控制台与服务端日志
  - 证据：E9
  - 状态：VERIFIED
  - 下一步：等待用户验收
  - 阻塞：无

- T-08：范围弹层改为“筛选即收窄范围”并增加新账号直启入口（2026-12-25 用户确认）。
  - AC：AC-09、AC-10、AC-12（新账号入口同时登记于 [SPEC-0025](0025-initial-sync-shortcut.md) AC-08）
  - 依赖：T-05、T-06
  - 范围：`apps/web/src/lib/sync-scope.ts`、`apps/web/src/components/SyncScopeDialog.tsx`、`apps/web/src/components/PendingInitialSyncBanner.tsx`、`apps/web/src/pages/DashboardPage.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/test/sync-scope.test.ts` 与相关设计/规范文档。
  - 完成：搜索/条件生效时操作范围与默认选择直接收窄为当前筛选结果、筛选外不保留且不参与提交，清除筛选恢复默认全选；移除“仅保留当前筛选结果”与“取消当前结果”固定切换，仅在未全选时显示“全选当前结果（N）”；摘要/主按钮/跳过提示/请求统一口径；摘要存在未同步账号时显示“同步新账号（N）”直启并复用概览/账号页 `PendingInitialSyncBanner`。
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome 检查、实际入口 8765 的 1280/390 交互与请求拦截走查。
  - 证据：E10
  - 状态：VERIFIED（待用户验收）
  - 下一步：等待用户验收
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认入口范围；现有页头同步入口 | `SyncActions`、概览页、账号页 | manual/test | E3：8765 两页入口、菜单与弹窗打开/关闭，禁用原因/运行中状态沿用 | PASS |
| AC-02 | 设计说明表格视图、选择与状态矩阵 | `SyncScopeDialog`、`SyncScopeColumnConfig`、`SYNC_SCOPE_COLUMNS`、选择/筛选纯函数 | test/manual/量测 | E1（选择/筛选/三态纯函数）、E3（共享表格、默认/最小列宽、拖动/键盘/恢复/持久化、默认全选、表头三态、清空、禁用提示）、E8（表头当前页三态、跨页摘要选择、关闭重开恢复）、E10（筛选生效默认全选当前结果、清除筛选恢复默认 52/52、表头三态与“全选当前结果”仅在未全选时显示） | PASS |
| AC-03 | 用户确认按注册商范围；API 契约 | 共享 schema、`SyncRunManager`、API client | server test/manual | E1（服务端范围/强制测试）、E3（`providerIds:["hostinger"]` 请求与仅 1 项结果） | PASS |
| AC-04 | 用户确认注册商 + 指定账号 | `SyncRunManager.resolveAccounts`、范围请求构造 | server test/web test | E1（并集去重、错误码）、E3（部分选择发送 `accountIds`） | PASS |
| AC-05 | 用户确认默认沿用规则 + 强制开关 | `SyncRunManager`、`SyncRunPanel`、范围弹层 | server test/manual | E1、E3（1440 阈值表格预览、跳过及强制标签/风险说明）、E4（当前构建强制失败、重试成功、冲突保留） | PASS |
| AC-06 | 现有错误码与单任务单飞约束 | 弹层错误处理、`SyncRunProvider`、路由 | test/manual | E1（错误码）、E3（无选择禁用/Esc 回焦）、E4（409 保留搜索筛选、选择与开关） | PASS |
| AC-07 | `DESIGN.md` 弹窗、表格与无障碍规则 | `SyncScopeDialog`、`Dialog`、`styles.css`、`table-prefs.ts`、实际入口 | manual/量测 | E3：1280/390 无页面横向溢出、表格内部滚动、正文独立滚动、底部常驻、筛选/列宽/选择控件可访问、焦点可见与回焦、无新增近似表格/一次性表格样式；E8：分页表尾控件在表尾内且 1280/390 无横向溢出；E9：桌面吸顶与横滚回退后 1280/900/390 无弹层横向溢出、强制开关在底栏左下角可键盘焦点操作 | PASS |
| AC-08 | 项目交付门禁 | 全量检查、文档、实际入口 | test/build/manual | E1、E2、E3、E4、E5、E8、E9（本轮 typecheck/test/build 通过，全量 lint 仍受既有未跟踪原型文件阻断） | PASS |
| AC-09 | 用户确认四类筛选与 Cloudflare 完整版条件筛选字段/操作符/值口径；筛选即收窄范围 | `SYNC_SCOPE_FILTER_SPEC`、`filterSyncScopeAccounts`、`syncScopeFilterStateMatchesAccount`、`resolveSyncScopeSelectionIds`、`FilterConditionsPanel`、`FilterConditionChips` | test/manual | E7（四种账号文本操作符、枚举显式选择、AND/OR、阈值 0、无效条件归一化与草稿隔离单测；实际入口条件面板、chips、清除、空态与计数）、E10（`syncScopeFiltersActive` 单测；实际入口筛选默认全选当前结果、筛选外不参与、清除恢复、空结果禁用与提示） | PASS |
| AC-10 | 用户 2026-12-25 反馈筛选状态仍混用口径，确认采用“筛选即收窄范围” | `resolveSyncScopeSelectionIds`、`syncScopeFiltersActive`、`SyncScopeDialog` 摘要/主按钮/跳过提示、`buildSyncScopeRequest` | test/manual/请求体验证 | E10（`resolveSyncScopeSelectionIds` 与 `syncScopeFiltersActive` 单测；实际入口筛选后默认全选 3/52、取消勾选后范围/主按钮/跳过提示同步、提交请求体仅含当前 3 个筛选账号、清除筛选恢复 52/52、409 保留状态；旧 E6/E7 已被本轮口径取代） | PASS |
| AC-11 | `admin-console-design` Cloudflare 筛选器标准与渐进披露原则；共享 `FilterConditionsPanel`/`FilterConditionChips`/`AnchoredPopover` | `SyncScopeDialog.tsx`、`sync-scope.ts`、`styles.css` | test/manual/量测 | E7（1280 与 390 面板几何/两行布局、字段联动与上下限、草稿/应用/Esc/点外/回焦、chips 编辑/移除/清除、新鲜度与重叠提示、无页面溢出与无一次性样式） | PASS |
| AC-12 | 用户 2026-12-25 要求的底部分页与弹窗内吸底；`TableFooter`/`TablePagination` 与 `lists.defaultPageSize` 契约 | `SyncScopeDialog.tsx`、`TableFooter.tsx`、`sync-scope.ts`、`sync-scope.test.ts`、`styles.css`、`SettingsPage.tsx` | test/manual/量测 | E8（分页切片与范围单测；实际入口 1280/390 弹窗正文内吸底/归位/可视区外守卫、默认 50/切换 10/20、页码夹取、搜索/排序/筛选/清除/仅看已选回第 1 页、跳页、关闭重开恢复与关闭移除 sticky、跨页表头/摘要作用域、无设置 PATCH、控制台与服务端日志）、E9（顶部吸顶/横滚回退下 1280 与 390 表尾仍吸底/归位、关闭移除 sticky）、E10（筛选变化回第 1 页后默认选中当前结果、清除筛选恢复 50 行/52 已选、390 无溢出） | PASS |
| AC-13 | 用户 2026-12-25 要求将强制同步移到底栏左下角并考虑表头与表操作配套吸顶；`DESIGN.md` 弹窗/表格规范与 sticky 约束 | `SyncScopeDialog.tsx`、`styles.css`、设计/规范文档 | manual/量测 | E9（桌面 `is-table-fit` 粘顶摘要/工具栏/表头对齐与 chips 高度同步、筛选面板锚定/Esc 回焦、900 横滚与 390 窄屏关闭顶部吸顶、底栏左下强制开关与风险说明/主按钮同步、关闭重开滚动回顶、390×520 表尾守卫、无横向溢出、控制台与服务端日志） | PASS |

#### 验证证据

- E1：`pnpm check` 退出码 0。shared 7/7 文件、24/24 测试；server 32/32 文件、255 通过 + 2 跳过；desktop 5/5 文件、21/21；web 3/3 文件、15/15（新增筛选/选择纯函数测试）；ops 18、package-windows 5、package-electron 6；Biome 0 error（213 条存量 warning）。
- E2：`pnpm build` 退出码 0。首屏预算检查通过：`index-CVoRxQEM.js` 352.77 kB minified / 109.20 kB gzip；CSS `index-BBLjFg8U.css` 110.50 kB。
- E3：实际入口 `http://127.0.0.1:8765/`（服务 PID 16272，健康 200，最终静态资源 `index-CVoRxQEM.js` + `index-BBLjFg8U.css`）：
  - 1280×900（过渡结束后）：概览页与账号页均显示共享同步入口（2026-12-20 收口为单一“选择同步范围…”按钮，默认全选所有 live 账号）；弹层 1040×760（x=115,y=70），页面 scrollWidth=1270；正文独立滚动、页脚可见；25 行 live 账号（Mock 未出现），`table-scroll` clientW=scrollW=994。
  - 表格列宽：默认 `44 + 200/130/120/100/196/180 + filler 24`，各 `th` 实测等于默认值（误差 ≤1px），表头 `.th-label` 与 `.col-resizer` 重叠量均为 0；所有单元格后代元素矩形均在所属 `<td>` 内容边界内（issues=[]），长账号标签/ID 省略并保留 `title`，上次同步列显示相对+精确时间并保留完整 `title`。
  - 最小列宽（Resizer Home）：`180/130/108/96/140/160`，表头与把手仍无重叠、无单元格越界；最坏徽标实测 `OpenProvider` 103px ≤ 内容宽 106px、认证失败状态 72px ≤ 84px、“将跳过 · 认证失败阻断” 119px ≤ 136px。
  - 列宽交互：键盘 ArrowRight 调整账号列 200→208 仅该列变化；拖动注册商把手 +40px 后 130→170 仅该列变化、填充列吸收；`localStorage["sync-scope-dialog:accounts"]` 持久化；Enter 逐列恢复默认并保存默认值；重开保持。
  - 筛选与选择：搜索 `qinsh` 得 13/25 且已选仍 25；清空已选后点击“全选当前结果（13）”得 13/25，按钮变“取消当前结果（13）”；注册商=Spaceship、跳过预览=预计跳过得 13+23 组合结果（AND）；强制开关开启时跳过预览筛选项显示“将强制”，23 个“将强制”标签、风险 `.callout` 出现且预计跳过说明隐藏；仅当前筛选结果被表头 checkbox 移除时已选从 23 降到 10，重置筛选后恢复 25 行且摘要仍 10/25、表头 `indeterminate=true`；账号状态=认证失败时出现空态“没有符合筛选条件的账号”+“重置筛选”，已选保留且提交仍可用；清空后无选择主操作禁用并提示“请选择至少一个账号。”
  - 实际提交（阈值临时 1440 后已恢复为 5）：注册商筛选 Hostinger + 全选当前结果发送 `{"providerIds":["hostinger"],"force":false}`，202 `force:false, skipFreshMinutes:1440, total:1, skipped:1 (fresh)`；搜索 Ab002 + 全选当前结果发送 `{"accountIds":["7af73d14-da15-40da-a902-cf1446b1aa66"],"force":false}`，202 同规则仅 1 项 skipped fresh；面板按注册商/账号与规则说明一致。
  - 1280 与 390 无害路径（threshold 5）确认默认表格与筛选正常；390×844：弹层全屏，筛选工具条换行（搜索整行、两列下拉+跳过预览整行、标签完整），摘要/操作换行，表格仅在 `.table-scroll` 内横向滚动（clientW=356 / scrollW=970，滚动到 260 生效），页面 scrollWidth=390，页脚可见；Esc 关闭后焦点回到 `.split-btn-toggle`（“更多同步方式”）。
  - 控制台 0 错误；服务端 `server-reconcile.err.log` 0 字节，实际入口日志无 4xx/5xx 与 level 50/60；设置恢复 `sync.skipFreshMinutes=5`。（上述 2026-12-16 走查记录中的“关闭后焦点回到 `.split-btn-toggle`”已在 2026-12-20 整改后改为回到单一“选择同步范围…”按钮。）
  - 截图：`C:\Users\Administrator\AppData\Local\Temp\opencode\sync-scope-verify\` 下 `table-dialog-final-1280.png`、`table-fresh-1280.png`、`table-force-1280.png`、`table-filter-1280.png`、`table-empty-filter-1280.png`、`table-dialog-390.png`、`table-dialog-390-scroll.png`、`table-dialog-390-bottom.png`。
- E4：隔离环境 `http://127.0.0.1:8799/`（临时数据目录 + 本地 Spaceship 桩，不访问真实注册商、不触碰实际数据；在当前表格构建重验）：
  - 强制失败与重试：搜索 Iso Two + 全选当前结果 + 强制开启后提交 `{"accountIds":["d3f10fc5-1c3b-423c-943c-dc2e15c646fc"],"force":true}`；桩 key2 返回 401，面板“强制同步失败 成功 0 · 失败 1 · 共 1 个账号”，toast“强制同步失败…”，保留“重试失败项（1）”；清除桩失败后点击重试发送同一 `accountIds`/`force:true`，面板“强制同步完成 成功 1 · 共 1 个账号”。
  - 冲突保留：搜索 Iso One + 已选 1/2 + 强制勾选，后台任务运行时提交返回 409，弹层保持打开且搜索值仍为 `Iso One`、筛选 1/2、已选 1/2、强制勾选保持，显示“无法开始同步 已有同步任务正在进行，请等待完成或先取消。”；取消后台任务后表格弹层关闭，后台任务面板显示“强制同步已取消 已取消 2 个账号”。
  - 强制标签/选项：当前表格阈值 1440 预览 2 项“将跳过 · 近期已同步”；强制开启后行内“将强制”、筛选选项“将强制”、风险说明与按钮“强制同步 1 个账号”一致。
- E5：完整走查记录与命令结果见 `C:\Users\Administrator\AppData\Local\Temp\opencode\sync-scope-verify\verification-summary.md`；文档同步更新 `README.md`、`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/api-contract.md`、`docs/design/sync-runs-and-account-domains.md`、`docs/specs/README.md`、本规格与 [设计说明](../design/sync-scope-selection.md)。
- E6（2026-12-25 作用域修复）：`summarizeSyncScopeFilteredSelection` 单测与 `pnpm --filter @domain-dashboard/web test` 通过（124 测试）；实际入口 `http://127.0.0.1:8765/`（构建 `my29zy0n-138afnl9`，mode=lan/port=8765/authMode=password）验证：Hostinger 筛选 1/47 时摘要显示筛选内 1/筛选外 46 与“仅保留当前筛选结果（1）”；点击后已选 1/47、主按钮“刷新筛选出的 1 个账号”、焦点到主按钮；强制开启后主按钮“强制同步筛选出的 1 个账号”；主世界拦截请求体为 `{"providerIds":["hostinger"],"force":false}` 与 `{"providerIds":["hostinger"],"force":true}`，409 保持弹层与选择；收窄后只读同步任务 `6b841e51-7f5c-4ed2-8970-1706b082f0bd` 仅含 1 个 Hostinger 账号 `Chenzhan1111` 并成功刷新 26 个域名；390 宽度操作按钮换行且无页面横向溢出；控制台 0 错误。完整记录与截图：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-fix/verification-summary.md`、`08-dialog-filtered-1280.png`、`09-dialog-narrowed-1280.png`、`07-dialog-390-filtered.png`、`03-result-scoped-1280.png`。
- E7（2026-12-25 Cloudflare 条件筛选重构）：
  - 自动化：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 13 文件/72 测试；server 64 文件/471 通过 + 2 跳过；desktop 5 文件/21 测试；web 26 文件/127 测试，其中 `sync-scope.test.ts` 覆盖 `SYNC_SCOPE_FILTER_SPEC` 字段/操作符/枚举选项、搜索与账号文本四操作符、AND/OR 多条件、显示状态、跳过预览与阈值 0、无效条件归一化、草稿/生效隔离、移除与 fresh 辅助；ops 30、package-windows 5、package-electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-B2jwTYgD.js` 371.97 kB minified / 114.55 kB gzip）；修改的 3 个源码/测试文件与 `styles.css` Biome 检查通过。全量 `pnpm check` 在 lint 阶段被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个 a11y 错误阻断（未修改该文件；`pnpm typecheck` 与 `pnpm test` 已分别通过）。
  - 实际入口：`http://127.0.0.1:8765/accounts` 加载最新构建 `my2b1ff2-mxsz2new`（`ops status`：`running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`；服务 PID 22024 与启动器 PID 40932 均 `MainWindowHandle=0`）。
  - 1280×900：工具栏为搜索框 + 单一“条件筛选”按钮 + 计数（无下拉框）；点击打开 560px 三段式面板，锚定触发按钮下方（面板 rect `[638,289,1192,450]` 旧 1710 视口/1280 下 `[420,285,980,624]` 5 行），带箭头、不裁切；打开焦点进入第一行字段；字段切到注册商后操作符重置为 `equals` 且禁用、值控件切为显式下拉；填入 Hostinger 前 Apply 禁用并说明“请填写至少一条完整条件”，填写后可应用；草稿编辑时表格/chips/计数不变；2 行出现匹配方式按钮并在 AND/OR 间切换且 `aria-label` 同步；5 行时“添加条件”禁用并显示“最多 5 条条件”，1 行时移除禁用并显示“至少保留 1 条条件”；应用后 chips 显示 `注册商 等于 Hostinger`/`任一满足 (OR)` 等摘要，徽标与计数一致；Esc 只关闭条件面板并回焦触发按钮（主世界焦点日志验证），关闭按钮回焦、点击外部丢弃草稿且不关闭弹层、不抢焦点，再从 chip 编辑打开时聚焦对应条件行；chips × 移除后更新计数并回焦（最后一项回触发按钮）；面板“清除全部”只清条件并保持面板打开、保留搜索并回焦第一行字段，chips 行“清除全部”清空搜索与条件并保留已选、焦点到搜索框，空态“清除全部筛选”恢复 50/50 并焦点到搜索框；搜索与账号条件重叠提示渲染正常（`工具栏搜索与“账号”条件同时生效，结果需同时满足两者。`）；另通过主世界临时拦截 `GET /api/v1/settings` 将 `sync.skipFreshMinutes` 模拟为 0（不修改真实设置、SPA 切换页面后恢复真实值），草稿选择 `skip=fresh` 时面板显示“未启用全量刷新新鲜度阈值，因此“近期已同步”不会匹配任何账号。”，应用后计数 `0 / 50`、表格空态且摘要保留 50/50 选择。
  - 作用域与请求体：条件筛选 Hostinger 后点击“仅保留当前筛选结果（1）”得已选 1/50、摘要“当前筛选出 1 个（筛选内已选 1 个，筛选外已选 0 个）· 同步范围已收窄为当前筛选结果”、主按钮“刷新筛选出的 1 个账号”且焦点在主按钮；主世界拦截 `POST /api/v1/sync-runs` 验证非强制/强制请求体为 `{"providerIds":["hostinger"],"force":false}` 与 `{"providerIds":["hostinger"],"force":true}`，合成 409 时弹层、chips、筛选结果与选择保留并显示可理解错误；未触发真实同步。
  - 390×844：弹层全屏 `[0,0,390,844]`，页面无横向溢出（`documentElement.scrollWidth=clientWidth=380`），条件面板 `[8,300,382,539]` 宽 374px 完整在视口内，条件行切换为两行网格（字段/操作符/移除 `148/148/32`，值控件横跨整行 `336px` 高 36），底栏动作换行，无水平越界元素；表格仅在 `.table-scroll` 内横向滚动（client 346 / scroll 986）。
  - 截图（已实际查看）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-cf/01-panel-open-1710.png`、`02-applied-provider.png`、`03-narrowed-hostinger-1280.png`、`04-panel-390.png`、`05-panel-5rows-1280.png`；完整记录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-cf/verification-summary.md`。
  - 服务端/控制台：`data/server-live-20261225-sync-scope-cf.err.log` 仅 ops 启停记录无异常；服务日志无 5xx、无 level 50/60、验证期间无新增同步 POST（观察到其他 LAN 客户端 192.168.1.20 请求旧构建 chunk 名产生 5 条 404，非本次验证产生）；浏览器控制台带捕获最终冒烟 0 错误。
- E8（2026-12-25 底部分页与弹窗内吸底）：
  - 自动化：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 13 文件/72 测试；server 64 文件/471 通过 + 2 跳过；desktop 5 文件/21 测试；web 27 文件/130 测试，其中 `sync-scope.test.ts` 覆盖分页切片/页码夹取/空列表/1-based 范围；ops 30、package-windows 5、package-electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-DjMMf7wC.js` 371.92 kB minified / 114.51 kB gzip，预算 400/130）；改动 6 个源码/测试/样式文件 Biome 无 error（仅既有 warning 与 `sync-scope.ts` 既有未使用变量 warning）。全量 `pnpm check` 在 lint 阶段被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个错误阻断（`noImportantStyles`/`useValidAnchor`/`useAriaPropsSupportedByRole`，未修改该文件；`pnpm typecheck` 与 `pnpm test` 已分别通过）。
  - 实际入口：`http://127.0.0.1:8765/` 保模式重启（`running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`；监听进程 50900 与启动器 43240 均 `MainWindowHandle=0`，健康接口 200）。
  - 1280×900 弹窗内吸底：表尾 `.table-footer.table-footer-structured.table-footer-sticky` 计算样式 `position=sticky`、`bottom=0px`、白色不透明背景，footer 高 49px、y=724..773；`.modal-body` 底部 773，吸附距 0px，位于固定操作栏 `.modal-footer`（top 773）上方且无重叠；默认每页 50、单页，范围“第 1–50 条，共 50 个账号”；切每页 20 得 3 页、20 行、范围“第 1–20 条，共 50 个账号”，表尾保持吸底；第 2 页范围“第 21–40 条，共 50 个账号”，表头仍按当前页三态；滚动到底部表尾在表卡片末尾归位（y=636..685），不遮挡强制开关与弹窗底栏；关闭弹窗后移除 `.table-footer-sticky` 并恢复 Toast 偏移（84px→18px）；`documentElement` 宽 1270/1270 无横向溢出。
  - 交互回归：切换每页 20→10 回第 1 页（5 页）；第 2 页搜索 `qinsh` 得“筛选出 15 / 50 个账号”并回第 1 页（第 1–10 条，共 15 个账号）；第 2 页点击表头排序回第 1 页；第 2 页清除搜索回第 1 页（50 条）；跳转输入 4 回车后显示第 4 页、范围 31–40；第 4 页应用“注册商 等于 Hostinger”条件后回第 1 页并显示“筛选出 1 / 50 个账号”“第 1–1 条，共 1 个账号”；第 2 页取消一行后已选 49/50、表头 `indeterminate=true`，返回第 1 页表头仍为当前页全选 `checked=true`，摘要“全选当前结果（50）”跨页补回；仅看已选 15 条第 2 页逐条取消至 10 条时页码自动夹取回第 1 页（1–10，共 10 个账号）；关闭重开恢复默认每页 50、第 1 页、全选与空筛选。
  - 390×844 弹窗内吸底：弹层全屏，每页 10 时表尾 `.table-footer-sticky` 高 151–152px，吸附在 `.modal-body` 底部（y=635..785，gap 0）且位于固定操作栏上方，范围/每页/分页/跳转全部控件在表尾内，`footer.scrollWidth=clientWidth=346`，`docWidths=380/380` 无页面或弹层横向溢出；滚动到底部表尾在卡片末尾归位（y=533..684），末行底 523 ≤ 表尾顶 533，强制开关在表尾下方（y=698..769）不被遮挡；第 2 页摘要“第 11–20 条，共 50 个账号”且表尾保持吸底；390×520 短视口强验守卫：顶部件卡片位于弹窗可视区下方（card top 327 > 可吸底上限 267）时表尾保持流内 static、不遮挡表头，滚动至 120 后进入可吸底区域才切换 sticky（footer y=307..459、thead 底 248 在表尾上方），滚到底部归位；关闭弹窗后 sticky 类移除、Toast 偏移恢复。
  - 页面级回归：`/accounts` 1280×900 表尾仍为 `table-footer-sticky`，滚动中贴视口底部（bottom=900），滚到底部归位（y=754..821），说明内部滚动容器判定未破坏页面级吸底。
  - 副作用与日志：切换每页/筛选/排序/翻页/吸底验证无 `PATCH /api/v1/settings`（服务日志计数 0），`GET /api/v1/settings` 返回 `lists.defaultPageSize=50`；2026-12-25 首次分页验证期间一次提交拦截未生效曾实际启动 1 个 Hostinger 账号 `Chenzhan1111` 的只读域名同步（`force=false`，仅拉取域名列表，不修改 DNS/NS），任务 `943dbb3a-e6e8-41a3-bc80-f1e014ad7708` 完成：成功 1、失败 0、跳过 0、刷新 26 个域名，与主按钮收窄范围一致；后续吸底复验无新增 `POST /api/v1/sync-runs`；服务日志无 5xx/level 50/60，除该同步刷新本地域名缓存外无其他业务写入；最终浏览器控制台带捕获 1 条非错误记录、0 error。
  - 截图（已实际查看）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-pagination/03-1280-dialog-sticky-top.png`、`06-390-dialog-sticky-p10-final.png`（另有 `01-1280-dialog-pagination.png`、`02-390-dialog-pagination.png`、`05-390-dialog-sticky-top-p10.png` 记录流内与吸底过程）。
- E9（2026-12-25 顶部吸顶与底栏强制开关）：
  - 自动化：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 13 文件/72 测试；server 64 文件/471 通过 + 2 跳过；desktop 5 文件/21 测试；web 27 文件/130 测试；ops 30、package-windows 5、package-electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-BLJ2WaEt.js` 371.92 kB minified / 114.51 kB gzip，预算 400/130；`index-DLiDz_UP.css` 153.60 kB）；改动 `SyncScopeDialog.tsx`/`styles.css` Biome 0 error（仅既有 warning）；全量 `pnpm check` 仍被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个 lint 错误阻断（未修改该文件，`pnpm typecheck` 与 `pnpm test` 已分别通过）。
  - 实际入口：`http://127.0.0.1:8765/` 保模式重启（`running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`；服务 PID 25804 与启动器 PID 20392 均 `MainWindowHandle=0`，健康接口 200）。
  - 1280×900：弹层 1040×760（x=115,y=70），`.modal-body` 1038×623.22（y=146.78..770）；默认每页 50、单页，`is-table-fit` 生效；`.sync-scope-sticky-head`（摘要 + 筛选工具栏）border-box 高 134px、`--sync-scope-sticky-head-height=134px`，初始 head y=150.78、摘要 y=162.78、表头 th y=291.77（静止 7px 间距），表尾 `position=sticky` 贴正文底（y=721..770，gap=0）；强制开关位于 `.modal-footer` 内左下角（y=790.59..811.39，x=132，距弹层左缘 17px），与取消/主按钮同栏不遮挡，文本“强制同步所选账号 忽略跳过规则与新鲜度阈值”，弹层底栏高 61px。滚动 `scrollTop=300` 后 head y=146.78（与正文顶 gap=0，覆盖顶部滚动内容）、head 底 280.77 与 th 顶 280.78（gap=0.02），`th` 计算样式 `position=sticky; top=134px`，表尾 gap=0；`documentElement` 宽 1270/1270 无横向溢出；已查看截图 `final-1280-scrolled300.png`、`final-1280-top.png`、`final-1280-force-on-top.png`。
  - 交互回归：滚动中勾选底栏强制开关后正文出现完整风险 `.callout`（“强制同步已开启 … 所选账号均不会触发跳过规则”）、主按钮变“强制同步 50 个账号”，滚动锚定 300→394 且 head/表头/底栏保持对齐（gap 0 / 0.02 / 0），开关保持在底栏左下角；取消勾选恢复“刷新 50 个账号”。滚动后点击粘顶触发按钮打开条件面板：面板 554×161（x=423..977,y=278..439）、触发按钮 x=420..519，位于弹层 115..1155×70..830 内（z-index 30、offsetParent 为 dialog、head 仍 sticky），截图 `final-1280-filter-panel-scrolled.png`；Esc 只关闭面板并回焦 `.filter-trigger`，弹层保持打开。搜索 `chen`：chips `搜索：chen`、计数“筛选出 11 / 50 个账号”、11 行、表尾“第 1–11 条，共 11 个账号”；粘顶区高 185px（`--sync-scope-sticky-head-height=185px`、th top=185px、gap=0.02），清除搜索后恢复 50 行与 134px/0.02，截图 `final-1280-filtered-chips.png`。分页切 10 并进入第 2 页得 10 行/“第 11–20 条，共 50 个账号”，表尾 sticky、粘顶区与表头对齐；关闭后移除 `is-table-fit`/`table-footer-sticky`（head static、表尾基础结构类），重开恢复默认每页 50、第 1 页、50 行、强制关闭且 `scrollTop=0`，并重新进入 `is-table-fit`（134px/对齐）。
  - 900×820（表格需要横向滚动）：`is-table-fit` 移除；粘顶区 `position=static`、高 114px（无粘顶内边距/负边距），数据列 `th` 为 `position=relative; top=0px`；`.table-scroll` 为 `overflow:auto`（clientWidth 822 / scrollWidth 986），`scrollLeft=164` 可横滚且选择列粘左；正文 `scrollTop=300` 时粘顶区/表头随正文滚出（head y=-179，表头 y=-50），表尾仍贴正文底（y=679..728，gap=0），强制开关仍在底栏；`documentElement` 宽 890/890 无横向溢出；恢复 1280 后重新 `is-table-fit`（head sticky、th sticky top=134px、var=134px、gap=0/0.02）；已查看截图 `final-900-overflow-scrolled.png`。
  - 390×844（≤640 全屏，重新加载）：`is-table-fit` 不生效，弹层全屏 390×844；粘顶区 static 高 221px（摘要 104px 换行、筛选区自然换行），`.table-scroll` `overflow:auto`（clientWidth 356 / scrollWidth 986），数据列 `th` `position=relative; top=0px`，表尾 sticky 贴正文底（y=674..754 h=80，gap=0），底栏高 90px（y=754..844），强制开关在底栏第一行（y=767..788、宽 280 不溢出），取消/主按钮在第二行右对齐（x=16..68 / x=76..374），表尾控件 356/356、底栏 390/390、页面 `documentElement` 宽 390/390 无横向溢出；切每页 10 得 5 页、表尾 sticky 高 152px（y=602..754，控件 346/346），滚到底部时表尾在表尾卡片末尾归位（y=585..737，gap=17.1），最后一行底 575 ≤ 表尾顶 585 不被遮挡且头部不吸顶；底部勾选强制后风险说明出现、主按钮“强制同步 50 个账号”、强制开关仍在底栏且无溢出；已查看截图 `final-390-initial.png`、`final-390-p10-scrolled.png`、`final-390-p10-bottom.png`、`final-390-force-on-bottom.png`。
  - 390×520 短视口守卫：初始表卡片位于正文可视区下方（card top 327，表尾 static y=2578，不遮挡表头）；正文滚动 250 后表卡片进入可吸底区域才切换 sticky（表尾 y=350..430、gap=0，表头底 118 在表尾上方不重叠）；滚到底部表尾在卡片末尾归位（y=333..413，gap=17.1），底栏强制开关始终可见；页面无横向溢出。
  - 控制台与日志：最终构建浏览器控制台仅 1 条 Edge 扩展 LanguageDetector info，0 error；本轮服务进程日志 359 行，无 5xx/level≥50、无 `PATCH`、无新增 `POST /api/v1/sync-runs`，`data/server-live-20261225-table-footer.err.log` 仅 ops 启停记录；验证未触发同步或设置修改。截图与记录目录：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-sticky-top/`。

- E10（2026-12-25 筛选即收窄范围与同步新账号入口）：
  - 自动化：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 13 文件/72、server 69 文件/497 通过 + 2 跳过、desktop 5 文件/21、web 28 文件/136、ops 30、windows 5、electron 6，其中 `sync-scope.test.ts` 新增 `resolveSyncScopeSelectionIds` 与 `syncScopeFiltersActive` 覆盖；`initial-sync.test.ts` 保持 3 项）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-BkkVJO5H.js` 371.99 kB minified / 114.54 kB gzip，预算 400/130）；改动 6 个源码/测试文件 Biome 0 error（仅既有 `SYNC_SCOPE_FILTER_DEFAULT_FIELD` warning）；全量 `pnpm check` 的 typecheck/test 段通过，lint 被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个 a11y 错误阻断（未修改该文件）。
  - 实际入口：`http://127.0.0.1:8765/` 保持原模式重启（`running=true`、`status=ok`、`database=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`；server PID 18780 与隐藏启动器均 `MainWindowHandle=0`）。重启前检测到 1 个名称服务器批次 `running`（其 50/50 子操作已成功、无在途写请求），按用户确认先调用既有 `advance` 将批次收尾为 `completed` 后普通重启；未强制中断任何任务。
  - 交互与作用域验收（Playwright + 实际入口会话，路由拦截仅替换 accounts 中 1 个账号为从未同步/未检查并令筛选内 1 个账号近期已同步；`POST /api/v1/sync-runs` 用合成 409/成功响应拦截，未触发真实同步、未修改真实账号数据；48/48 检查通过）：
    - 概览页显示“有 1 个账号尚未同步域名 / 同步新增账号域名（1）”，关闭后隐藏、重新加载重现；点击按钮捕获 `{"accountIds":[<待同步账号>],"force":false}`，409 时保留提示条与就地错误。
    - 范围弹层默认 52/52 已选、主按钮“刷新 52 个账号”、无“仅保留当前筛选结果”且全选时隐藏“全选当前结果”；存在待同步账号时摘要显示“同步新账号（1）”。
    - 搜索 `GarfieldEbert119@hotmail.com` 得 3/52：默认 3 行全选、表头已勾选、摘要“当前筛选范围 3 个（已选 3 个）”、主按钮“刷新筛选出的 3 个账号”；跳过提示“已选账号中预计跳过 1 个账号：1 个近期已同步”与表格行“将跳过 · 近期已同步”一致；仅看已选计数为 3。
    - 取消勾选该近期已同步行：已选 2/52、主按钮“刷新筛选出的 2 个账号”、跳过提示消失、表头 `indeterminate=true`、“全选当前结果（3）”出现、仅看已选计数变为 2；点击“全选当前结果（3）”恢复 3/52 且按钮隐藏；开启强制后主按钮“强制同步筛选出的 3 个账号”、风险说明“所选账号中 1 个原本会跳过：1 个近期已同步”、行变为“将强制 · 近期已同步”。
    - 提交拦截捕获请求体仅含 3 个筛选账号的 `accountIds`（无 `providerIds`、`force:false`）；合成 409 后弹层保持打开、搜索值/筛选/选择/主按钮保持；清除全部筛选恢复 52/52 与 50 行默认页；搜索无结果得 0/52、主按钮禁用并提示“当前筛选结果为空，请调整筛选或清除筛选。”，空态清除后恢复 52/52；筛选下点击“同步新账号（1）”捕获 `{"accountIds":[<待同步账号>],"force":false}` 并关闭弹层；390×844 无页面/弹层横向溢出，摘要操作按钮全部在视口内。控制台除预期合成 409 资源记录外 0 error，服务日志 565 条无 4xx/5xx/level≥50（`data/server-live-20261225-sync-scope-v2.out.log`），`.err.log` 仅 ops 启停记录。
  - 截图（已实际查看）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-v2/01-overview-notice-1280.png`、`02-dialog-filtered-narrowed-1280.png`、`03-dialog-unchecked-1280.png`、`04-dialog-force-1280.png`、`05-dialog-empty-1280.png`、`06-dialog-390.png`；完整结果 `verification-results.json` 与脚本 `verify.py`。

### 规格变更记录

- 2026-12-16：创建规格。用户确认范围层级为“注册商 + 指定账号”，入口同时覆盖概览页与账号页；跳过规则默认沿用，并提供强制同步开关。同日用户确认按设计进入实现。
- 2026-12-16：实现完成并验证；`Dialog` 宽度样式调整为 CSS 变量以便窄屏全屏规则生效；记录 E1–E5 证据并标记 AC-01 至 AC-08 通过。
- 2026-12-16：用户反馈分组列表查找效率不足，确认将弹层替换为可筛选表格（搜索账号标签/ID、注册商、账号状态、跳过预览四类 AND 筛选；不保留双视图），跨筛选保留已选；新增 AC-09，更新 AC-02/AC-07/AC-08、T-02/T-03/T-04 与 E1–E5；当前构建重走查后标记 AC-01 至 AC-09 通过。
- 2026-12-19：用户确认由 [SPEC-0015](0015-account-sync-filters-bulk.md) 增强范围弹层；原跳过预览的“预计跳过/不会跳过”二选一筛选改为按原跳过原因(不会跳过/手动跳过/认证失败阻断/近期已同步)筛选，强制模式显示 `将强制 · 原因` 并增加原跳过规则分类计数，新增六列表头排序与仅看已选/筛选外已选计数；`POST /sync-runs` 请求构造、默认全选、跨筛选保留选择与提交语义保持不变，AC-09 中与上述冲突的筛选/强制显示约定以 SPEC-0015 为准。
- 2026-12-20：按设计规则调整页头同步入口：由单选项 Split Button 最终收口为单一“选择同步范围…”按钮（弹层默认全选所有 live 账号，直接确认即全量刷新，不再单独提供“全量刷新”按钮）；AC-01 与用户入口描述同步更新，接口与弹层行为不变。
- 2026-12-25：用户反馈范围弹层“筛选要拉取的账号名单后仍显示同步所有账号”。根因是筛选只影响可见行、默认全选仍覆盖全部，且原 AC/验证把“筛选后仍 25/25”记 PASS；按新作用域门禁新增 AC-10 并修复：筛选时摘要显示筛选内/筛选外已选数量与“仅保留当前筛选结果（N）”，点击收窄选择、更新主按钮并聚焦，收窄后请求只包含筛选结果并保留默认全选直接全量刷新与跨筛选已选语义。证据见 E6。
- 2026-12-25：用户要求将同步范围弹层的筛选器按 Cloudflare 标准重构，并补充 skills 中渐进披露与下拉框堆叠规则；按共享条件面板重构：`FilterConditionsPanel` + `FilterConditionChips` + `AnchoredPopover`，工具栏保留快速搜索、移除三枚固定下拉框，新增单一“条件筛选”触发与 560px 锚定三段式条件面板（字段/操作符/值、AND/OR、草稿/应用、chips）；新增 `SYNC_SCOPE_FILTER_SPEC` 与 `filterSyncScopeAccounts` 条件层匹配，阈值 0/搜索重叠显示可见提示；AC-09 重写、新增 AC-11 与 T-05，AC-10 继续沿用并复验请求体与焦点；选择/作用域/接口契约保持不变。证据见 E7。
- 2026-12-25：用户要求为“选择同步范围”的表提供底部分页并遵循一贯规范，随后验收反馈弹窗内分页需 sticky 避免滚出视野；新增 AC-12 与 T-06，弹层内复用 `TableFooter`（默认吸底，`IntersectionObserver` 以最近内部滚动容器 `.modal-body` 为 root，弹窗 open 变化重算，卡片位于可视区外保持流内）+ `TablePagination` + `paginateSyncScopeAccounts`，默认每页条数跟随设置并支持当次四档切换、搜索/筛选/排序/仅看已选/每页变化回第 1 页及越界夹取；表头三态 checkbox 按当前页、摘要选择按钮与请求保持当前筛选结果跨页语义；同步 AC-02/AC-07 与 SPEC-0015、SPEC-0020、设计规范、设置页说明及 skills 表格规范；证据见 E8。
- 2026-12-25：用户反馈“强制同步所选账号”在正文底部易被埋没，并建议表头与表操作配套吸顶；新增 AC-13 与 T-07，强制开关移到弹窗底栏左下角（保留简短提示、开启后正文继续显示完整风险 `.callout` 与原跳过规则计数），桌面且表格无需横向滚动时 `.sync-scope-sticky-head`（摘要 + 筛选工具栏含 chips）与 `thead th` 吸顶并按实际高度同步偏移，≤640px 或表格需要横向滚动时移除 `is-table-fit` 关闭顶部吸顶、表格只保留 `.table-scroll` 内横滚与表尾吸底；筛选面板移出粘顶容器保持锚定定位，关闭重开滚动回顶；同步设计/表格规范与 `DESIGN.md`，更新 AC-07/AC-12 与 RTM；证据见 E9。
- 2026-12-25：用户反馈截图中的筛选/选择状态仍混用全局已选、筛选结果与可见已选三种口径，确认改为“筛选即收窄范围”并要求针对从未同步的新账号提供“同步新账号”便捷入口（弹层直启 + 概览页提示条）；新增 T-08，改写 AC-09/AC-10 并同步 AC-02/AC-12、设计说明/`DESIGN.md`/README/`frontend-table-design.md` 与 SPEC-0015/0025；证据见 E10。
