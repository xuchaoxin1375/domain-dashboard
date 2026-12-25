## 按注册商与指定账号刷新域名设计

- 状态：Implemented（2026-12-16 已实现可筛选表格视图并完成实际入口与隔离环境验证；2026-12-19 按 SPEC-0015 扩展跳过原因筛选、表头排序、仅看已选与强制风险分类计数；2026-12-20 将页头同步入口收口为单一“选择同步范围…”按钮，弹层默认全选所有 live 账号，确认即全量刷新；2026-12-25 按 Cloudflare 完整版重构范围弹层筛选：保留工具栏快速搜索，移除三枚固定下拉框，改为单一“条件筛选”触发 + 560px 锚定三段式条件面板（字段/操作符/值条件行、AND/OR、草稿/应用）+ 生效 chips；2026-12-25 表格新增底部分页：复用弹窗正文滚动容器内吸底的 `TableFooter` + `TablePagination`，默认每页条数跟随设置，筛选/排序/仅看已选/每页条数变化回第 1 页，表头 checkbox 按当前页；2026-12-25 顶部吸顶与底栏强制开关：桌面且表格未横向溢出时选择摘要、筛选工具栏与表头吸顶，强制同步开关移到弹窗底栏左下角并保留正文完整风险说明，窄屏与表格横向滚动时关闭顶部吸顶并保留表尾吸底；2026-12-25 按用户确认改为“筛选即收窄范围”：搜索/条件生效时选择与提交范围直接收窄为当前筛选结果，筛选外账号不参与提交，清除筛选恢复默认全选，并在弹层摘要提供“同步新账号（N）”直启入口）
- 日期：2026-12-16（2026-12-19 更新；2026-12-20 收口为单一同步入口）
- 关联：[SPEC-0006](../specs/0006-sync-scope-selection.md)、[SPEC-0015](../specs/0015-account-sync-filters-bulk.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)
- 范围：概览页与账号页共用的同步范围入口、可筛选表格型范围选择弹层、`POST /api/v1/sync-runs` 的 `providerIds`/`accountIds`/`force` 扩展、同步面板跳过规则说明；不改变注册商 lane、单账号同步、失败重试与数据库结构

### 背景与问题

- 现有同步入口只有两个粒度：页头“全量刷新”同步全部 live 账号；账号行“同步”强制同步单个账号。`POST /sync-runs` 已支持 `accountIds`/`providerIds`/`force`，但范围弹层首版用按注册商分组的长列表，账号较多时只能滚动查找，无法快速按标签/ID、注册商、状态或跳过预览筛选。
- 用户确认将范围弹层替换为可筛选表格视图（不保留分组卡片列表）：效率优先、不维护两套视图。表格必须遵循项目共享表格协议，不新写近似表格或一次性样式。

### 目标

- 概览页与账号页提供同一套同步入口：页头提供单一“选择同步范围…”按钮打开范围弹层；弹层默认全选所有 live 账号，直接确认即全量刷新，不单独设置“全量刷新”按钮。
- 范围弹层使用共享 `.data-table` 表格展示 live 账号；工具栏保留搜索账号标签/ID，注册商、账号状态与跳过预览收进单一“条件筛选”触发与 Cloudflare 完整版条件面板（字段/操作符/值条件行、AND/OR、草稿/应用、最多 5 条），生效条件以 chips 展示并可编辑/移除/清除全部；筛选生效时直接收窄操作范围：默认选中当前筛选结果、可逐行取消，筛选外账号不参与提交，清除筛选恢复默认全选；摘要与主按钮按同一筛选范围统计，并在存在从未同步的新账号时提供“同步新账号（N）”直启按钮。
- 默认沿用现有跳过规则；弹层提供显式“强制同步”开关，开启后忽略手动跳过、认证失败阻断与新鲜度阈值。
- 服务端负责范围解析、去重、跳过资格和 `force` 快照；前端不自行拼接受限账号集合。
- 同步面板继续展示所选账号的 lane、进度、跳过原因、失败、取消与重试，并明确本次是否为强制同步。

### 非目标

- 不做定时同步、任务历史页、独立任务中心、跨重启恢复或同步范围偏好持久化。
- 不在账号表新增选择列或底部批量条(2026-12-19 已由 [SPEC-0015](../specs/0015-account-sync-filters-bulk.md) 重新评估并纳入账号页批量同步操作；范围弹层仍不提供列显隐或列顺序持久化，列宽沿用共享 `useColumnWidths` 持久化；2026-12-25 按用户要求新增底部分页，规则见下)。
- 不改变 `POST /accounts/:id/sync`、失败重试、刷新跳过项的强制语义。
- 不改变注册商 lane 并发、Hostinger 详情间隔、429 不自动重试策略。
- 不新增数据库迁移，不改变域名数据、导出、统计、WHOIS、NS 变更与账号导入。
- 不把范围选择拆成多个 `SyncRun`；一次提交仍是一个任务。

### 用户路径

- 用户在概览页或账号页点击页头“选择同步范围…”按钮打开范围弹层（默认全选所有 live 账号，直接确认即全量刷新）。
- 弹层默认全选所有 live 账号；工具条可按账号标签/ID 快速搜索，并通过“条件筛选”打开 Cloudflare 完整版条件面板构造“字段/操作符/值”条件（账号/注册商/账号状态/跳过预览，AND/OR 组合）；搜索或条件生效后，操作范围直接收窄为当前筛选结果并默认全选该结果，筛选外账号不参与提交；顶部摘要显示已选数量、本地域名数与当前筛选范围。
- 用户可在筛选结果内逐行勾选或通过表头三态 checkbox 全选/取消当前页，通过摘要按钮“全选当前结果”补选全部筛选结果或“清空已选”清空；筛选变化会按新筛选结果重置默认选择，清除筛选恢复全部 live 账号；存在从未同步的新账号时可直接点击“同步新账号（N）”启动这些账号的同步。
- 弹窗底栏左下角的“强制同步所选账号”开关默认关闭；开启后正文滚动区保留完整风险说明与原跳过规则分类计数；提交时完整选中的注册商进入 `providerIds`，部分选中的账号进入 `accountIds`。
- 提交后弹层关闭并显示同步面板；启动失败时弹层保持打开，保留筛选、选择与强制开关并显示可行动错误；任务开始后关闭弹层不取消任务。

### 关键决策

#### 一个共享入口，不复制页面逻辑

- `SyncActions` 只渲染一个“选择同步范围…”按钮：点击直接打开 `SyncScopeDialog`；弹层默认全选所有 live 账号，直接确认即全量刷新；不再单独提供“全量刷新”按钮，也不使用单选项 Split Button 下拉菜单(2026-12-20 按 [设计令牌与组件规则](../../DESIGN.md) 的“拆分按钮”规则收口)。
- 概览页与账号页渲染同一个 `SyncActions`，只通过 `buttonClassName` 区分按钮样式。
- 同步任务运行中或启动中时按钮禁用并显示“刷新中 x/N”/“启动中…”，没有 live 账号时禁用；按钮 `title` 说明原因；范围弹层关闭后焦点回到该按钮。

#### 服务端范围解析

`POST /api/v1/sync-runs` 扩展为：

```ts
interface SyncRunCreateRequest {
  providerIds?: ProviderId[];
  accountIds?: string[];
  force?: boolean;
  skipFreshMinutes?: number;
}
```

- `providerIds` 出现时为 1–5 个合法注册商，重复值由服务端去重；只解析 live 账号。
- `accountIds` 出现时为 1–200 个账号 ID，重复值由服务端去重；显式账号仍校验存在且为 live。
- 两者都可省略：都省略时同步全部 live 账号；同时出现按并集去重（先按注册商取 live 账号，再追加显式账号）。
- 完整选中的注册商由前端放入 `providerIds`；部分选中的账号放入 `accountIds`。新增账号会随注册商范围自动纳入。
- `force=true`：忽略 `syncPaused`、`lastErrorCode=PROVIDER_AUTH` 与新鲜度阈值，有效 `skipFreshMinutes=0`。
- `force=false`：沿用跳过资格；有效阈值读取请求 `skipFreshMinutes` 或服务端保存值。
- `force` 省略兼容：仅显式 `accountIds` 且无 `providerIds` 视为 `true`；其余视为 `false`。前端弹层始终显式发送 `force`。
- `SyncRun.force` 为必需布尔快照字段，启动时捕获。

```mermaid
flowchart TB
  R["POST /sync-runs"] --> S{"providerIds 或 accountIds？"}
  S -- 否 --> A["全部 live 账号"]
  S -- 是 --> P["解析 providerIds 下的 live 账号"]
  S -- 是 --> E["解析显式 accountIds"]
  P --> U["并集去重"]
  E --> U
  A --> F{"force？"}
  U --> F
  F -- 是 --> X["关闭跳过资格<br/>有效 skipFreshMinutes = 0"]
  F -- 否 --> K["应用手动跳过 / 认证失败 / 新鲜度阈值"]
  X --> L["按 provider lane 执行"]
  K --> L
```

#### 表格视图、筛选与请求构造

- 弹层宽度 1040px（`min(1040px, calc(100vw - 32px))`）；`≤640px` 仍按原生 dialog 规则全屏。正文独立滚动、筛选区（搜索 + 条件筛选 + 生效 chips）在表格上方，底部操作常驻。
- 表格只展示 `kind=live` 账号；Mock 不出现。列顺序固定（与 `RemovedAccountsTable` 一样不提供列顺序/显隐）：
  - 选择列 44px 粘左（`.col-check`）：表头三态 checkbox 只全选/取消当前页账号，行内 checkbox 切换单账号。
  - 账号（`.account-name-copy`，标签 + 稳定 ID，省略并保留 `title`）。
  - 注册商（`ProviderBadge`）。
  - 账号状态（`AccountStatusBadge`，口径 `resolveDomainAccountDisplayStatus(status, lastErrorCode === "PROVIDER_AUTH")`）。
  - 本地域名（`domainCount`，`mono`）。
  - 上次同步（相对时间 + 精确时间，沿用账号表 `.expiry-cell truncate` / `.expiry-relative`，`title` 完整时间）。
  - 跳过预览（强制关闭：`将跳过 · 原因` 或“不会跳过”；强制开启：有预览原因的项显示 `将强制 · 原因`，其余“不会跳过”；2026-12-19 起由 SPEC-0015 增强，原“仅显示将强制”已修订）。
- 分页（2026-12-25 新增）：
  - 弹层内对筛选、搜索、仅看已选与排序后的结果做客户端分页，不新增接口或 URL 参数；默认每页条数读取设置 `lists.defaultPageSize`（缺失/异常回退 50），弹层内“每页”选择 `10/20/50/100` 四档，仅覆盖当次弹层会话，不写回设置，关闭重开后恢复默认。
  - 底部复用共享 `TableFooter`（默认吸底，以弹窗正文 `.modal-body` 内部滚动容器为吸底判定 root，吸附在正文底部、固定操作栏上方；表卡片进入弹窗可视区域后启用 sticky，滚到表格末尾（`.form-stack` 底部 16px 安全距上方）归位；表卡片整块位于弹窗可视区下方时保持流内 static，避免遮挡表头）组合范围统计“第 X–Y 条，共 N 个账号”、每页条数与 `TablePagination`（标签“同步范围账号分页”）；`.sync-scope-dialog` 将 `.modal-body` 上下内边距归零并在 `.form-stack` 保留顶部与底部 16px 间距，避免表尾吸附时下方透出正文滚动内容；不手写 `.table-footer` 结构、不新增一次性表格/底栏样式、不启用 `TableScrollbar` 槽位（保留原生表内横向滚动）。
  - 搜索输入、条件应用/清除/移除、排序、仅看已选切换、每页条数变化都回到第 1 页；筛选结果变少导致当前页越界时自动夹取到合法页（至少第 1 页）。翻页只改变当前页展示行（每页行数 ≤ `pageSize`），不改变筛选计数、已选集合、摘要与请求范围。
- 顶部吸顶与底栏强制开关（2026-12-25）：
  - 桌面宽度（>640px）且表格无需横向滚动时，在 `.sync-scope-dialog` 上标记 `is-table-fit`：选择摘要与筛选工具栏（含生效 chips）包在 `.sync-scope-sticky-head` 内整体吸顶（`position: sticky; top: 0; z-index: 8`，不透明背景覆盖滚动内容），表头 `thead th` 以 `--sync-scope-sticky-head-height`（由 `.sync-scope-sticky-head` 的 border-box 高度实时测量）紧贴其下；`.sync-scope-dialog .modal-body` 仍是唯一纵向滚动容器（`padding-top: 0; padding-bottom: 0`，`.form-stack` 保留顶部/底部 16px 间距），`.table-card` 的 `overflow: clip` 不创建滚动容器，吸顶表头相对 `.modal-body` 粘附；表格适配时 `.table-scroll` 使用 `overflow: visible` 避免成为粘性滚动容器。
  - 当表格需要横向滚动（容器宽度不足或列宽总和超出可用宽度）或视口 ≤640px 时移除 `is-table-fit`：关闭摘要/工具栏/表头吸顶，`.table-scroll` 恢复 `overflow-x: auto` 与粘左选择列，表尾仍按 `.modal-body` 内部滚动容器吸底；避免顶部粘顶区域挤压可用行高，也避免横向滚动时表头与表体错位。
  - 强制同步开关从正文底部移到弹窗底栏左下角（`.sync-scope-footer-leading` 内的 `.check-row.sync-scope-force-option`），可见文本为“强制同步所选账号”与简短提示“忽略跳过规则与新鲜度阈值”；开启后正文滚动区的 `.sync-scope-risk` 仍展示完整风险说明与所选账号原跳过规则计数，主按钮与行内跳过预览同步切换；窄屏底栏第一行放开关与提示，第二行右对齐取消/主按钮。
  - 筛选条件面板 `FilterConditionsPanel` 移出粘顶容器，作为正文同级浮层渲染，保持锚定定位、视口夹取与 Esc 仅关闭面板并回焦触发按钮；弹窗关闭重开恢复默认选择、分页、筛选、强制开关并将正文滚动位置重置到顶部。
- 选择与分页：
  - 关闭重开不记忆上次选择，筛选、分页与排序恢复默认；无筛选时默认全选所有 live 账号。
  - 筛选即收窄范围：搜索输入或条件应用/移除/清除后，选中集合按新范围重置（有筛选时为当前筛选结果全部选中，无筛选时为全部 live 账号全部选中），筛选外账号不保留已选、不参与请求；筛选结果内可继续逐行取消/勾选，表头三态 checkbox 仅管理当前页。
  - 摘要显示 `已选 X / Y 个账号`、本地域名数与（筛选生效时）`当前筛选范围 N 个（已选 M 个）`；主按钮按当前范围显示“刷新/强制同步筛选出的 M 个账号”（无筛选时为“刷新/强制同步 M 个账号”），跳过提示、表格“跳过预览”列与请求使用同一已选范围，筛选外账号不会出现在跳过统计中。
  - 摘要操作区：存在从未同步的 live 账号时显示“同步新账号（N）”次按钮（N 为 `selectAccountsPendingInitialSync` 结果，点击直接以 `accountIds` + `force:false` 启动并关闭弹层，不受当前筛选影响，沿用既有 `POST /sync-runs`）；“仅看已选（X）/显示全部”叠加当前筛选且只在已选非空时可用；“全选当前结果（N）”仅在当前视图结果非空且未全选时显示；“清空已选”清空当前范围选择。
  - “仅看已选”开启时只显示当前筛选结果中仍勾选的账号；翻页只改变当前页展示行，不改变已选集合与请求范围，跨页保留当前筛选结果内的已选；筛选结果为空时表格区域显示“没有符合筛选条件的账号”+“清除全部筛选”，摘要保留已选状态（此时已选为空），主操作禁用并说明“当前筛选结果为空，请调整筛选或清除筛选。”
  - 筛选条件应用/移除/清除、搜索输入与清除、仅看已选切换、排序、每页条数变化均回到第 1 页。
- 筛选区复用 `.toolbar`、`.search-field`、`.search-clear`、`.toolbar-spacer`、`.toolbar-count` 与共享 Cloudflare 完整版原语：
  - 工具栏快速搜索：按账号标签或 ID 忽略大小写过滤，输入框带清空按钮；独立于条件层，与条件层按 AND 叠加。
  - “条件筛选”触发按钮：`btn btn-secondary filter-trigger`，`aria-haspopup="dialog"`、`aria-expanded`、`aria-controls`；生效条件数 >0 时显示 `.filter-trigger-count` 徽标与可访问说明（“条件筛选，N 条条件已生效”）。
  - 条件面板复用共享 `FilterConditionsPanel` + `AnchoredPopover`：桌面默认宽 560px 三段式（固定标题/AND-OR 切换、唯一滚动 `.popover-body` 条件区、固定底栏），锚定触发按钮并带箭头、视口夹取与上下翻转；字段由 `SYNC_SCOPE_FILTER_SPEC` 配置（`createFilterConditionSpec` 复用 shared 条件核心），最多 5 条至少 1 行。
  - 字段与语义：
    - `account` 账号（text）：操作符 `contains`(默认)/`equals`/`startsWith`/`endsWith`，忽略大小写，命中账号标签或 ID 任一即可；占位“账号名称或 ID”。
    - `provider` 注册商（enum，固定 `equals`，必须显式选择）：选项为 `PROVIDERS` 与 `PROVIDER_LABELS`。
    - `status` 账号状态（enum，固定 `equals`）：`normal`/`auth_failed`/`error`/`unknown`，与账号展示状态 `accountDisplayStatus` 口径一致。
    - `skip` 跳过预览（enum，固定 `equals`）：`none` 不会跳过、`paused` 手动跳过、`auth_blocked` 认证失败阻断、`fresh` 近期已同步；按 `accountSkipPreview` 原始判定筛选，与强制开关无关。
  - 草稿/应用分离：打开面板从生效条件深拷贝草稿（无生效条件时一行默认 `account contains` 空行）；修改字段/操作符/值、加删行、切换 AND/OR 只改草稿，不改表格与 chips；`应用筛选` 或文本框非中文输入法 Enter 才应用、关闭面板并回焦触发按钮；关闭按钮/Esc/点外丢弃草稿，Esc/关闭/应用回焦触发按钮，点外不抢焦点。面板内 Esc 由弹层宿主捕获优先关闭条件面板，不关闭范围弹层。
  - 字段切换重置操作符为默认值并清空值；枚举使用原生选择并显式选择；最多 5 条时禁用“添加条件”并说明“最多 5 条条件”，仅 1 条时禁用移除并说明“至少保留 1 条条件”；无有效条件时禁用“应用筛选”并显示“请填写至少一条完整条件”。
  - 生效条件在工具栏下方 `.chips-row` 中显示：`.filter-condition-chip` 文本按钮可点击打开面板并聚焦对应条件行，旁边独立 × 移除；条件 ≥2 条时先显示匹配方式（`全部满足 (AND)` / `任一满足 (OR)`）；搜索生效时显示 `Chip`（`搜索：…`）；末尾“清除全部”清空搜索与条件层并关闭仅看已选、保留已选账号与焦点到搜索框。面板底栏“清除全部”只清条件层并重置草稿、保持面板打开、保留搜索。
  - 阈值 `sync.skipFreshMinutes <= 0` 且草稿或生效条件包含 `skip = fresh` 时，面板内显示可见提示“未启用全量刷新新鲜度阈值，因此“近期已同步”不会匹配任何账号。”；选项仍可编辑，不静默改值。快速搜索非空且账号条件生效或草稿包含账号条件时，显示重叠提示“工具栏搜索与“账号”条件同时生效，结果需同时满足两者。”
  - 摘要操作区提供“仅看已选（N）/显示全部”切换按钮，与搜索及条件筛选叠加（仅在已选非空时可用）；摘要按当前筛选范围显示已选数量，不再保留筛选外已选。
  - 条件内多条按 `match=all`(AND) 或 `match=any`(OR，仅在 ≥2 条有效条件时)求值，与搜索按 AND 叠加；工具条计数显示“筛选出 X / Y 个账号”；`role=status` 播报。
  - 窄屏 ≤640px：条件面板同一外壳与两行条件行布局（第一行字段/操作符/移除，第二行值控件跨整行），底栏可换行且页面无横向溢出；不切换底部抽屉/左滑，不把条件行压成单行。
- 排序：2026-12-19 起六列(账号/注册商/账号状态/本地域名/上次同步/跳过预览)支持表头排序，默认注册商升序(与历史服务端顺序一致)，使用 `.th-head`/`.th-sort`/`.sort-icon` 与 `aria-sort`，排序不改变已选、筛选或提交请求；排序变化回第 1 页，关闭重开恢复默认。
- 请求构造：完整选中的注册商加入 `providerIds`，其余选中账号加入 `accountIds`，始终发送 `force`；没有任何已选时不发请求。

分页与选择作用域机制：

```mermaid
flowchart TB
  A["搜索 / 条件应用·清除·移除 / 排序 / 仅看已选 / 每页条数变化"] --> B["弹层页码回到第 1 页"]
  C["live 账号"] --> D["搜索 + 条件筛选 + 仅看已选 + 排序"]
  D --> E["paginateSyncScopeAccounts<br/>当前页切片 / 总页数 / 范围"]
  E --> F["表格仅渲染当前页行"]
  E --> G["TableFooter：弹窗正文内吸底<br/>范围统计 / 每页条数 / 分页跳转"]
  F --> H["表头三态 checkbox：当前页"]
  D --> I["摘要按钮：当前筛选结果跨页选择"]
  H --> J["请求构造：providerIds / accountIds / force"]
  I --> J
```

#### 跳过预览

- 强制开关关闭时，表格“跳过预览”列与摘要说明显示“预计跳过”信息，规则顺序：
  - `syncPaused`：手动跳过。
  - `lastErrorCode=PROVIDER_AUTH`：认证失败阻断。
  - `skipFreshMinutes > 0`、账号非 `error`、`lastListSyncAt` 在阈值内：近期已同步。
- 预览使用当前账号数据与服务端设置；服务端仍是最终判断。
- 强制开启时，有预览原因的账号显示 `将强制 · 原因`，顶部风险 `.callout` 说明忽略跳过规则并直接请求注册商、认证失败账号可能再次失败，并列出所选账号原本会跳过的分类计数(手动跳过/认证失败阻断/近期已同步)；`summarizeSyncScope` 无论是否强制均计算 `skipCounts`。

#### 弹层结构

- 使用现有 `Dialog`，标题“选择同步范围”，副标题“只刷新所选账号的域名列表，不修改 DNS 或名称服务器。”，宽 1040px。
- 正文顺序：
  - 粘顶区 `.sync-scope-sticky-head`：摘要行（已选账号数、本地域名数、筛选生效时的当前筛选范围与已选数量，以及“同步新账号（N）”“仅看已选/显示全部”“全选当前结果（N）”“清空已选”等操作，其中同步新账号仅在存在从未同步账号时出现）与筛选区（工具栏快速搜索 + “条件筛选”触发（计数徽标）+ 筛选计数；生效条件 chips 与“清除全部”）；桌面且表格适配时整体吸顶，窄屏或表格横滚时保持流内。
  - 锚定条件面板 `FilterConditionsPanel`：展开时在正文同级渲染，编辑字段/操作符/值草稿并应用；不在粘顶容器内。
  - 错误/跳过说明/强制风险 `.alert`/`.callout`：随正文滚动，`force=true` 时完整风险说明（含原跳过规则分类计数）始终出现在风险区。
  - `.table-card` + `.table-scroll[tabindex=0]` + `.data-table` live 账号表 + `TableFooter`（弹窗正文滚动容器内吸底，底部固定操作栏上方，表格末尾归位；范围统计、每页条数、分页器和跳转）；桌面且表格适配时表头吸在粘顶区下方；窄容器只在表格滚动区横向滚动，页面不横向溢出；表卡片整块位于可视区下方时表尾保持流内 static。
- 底部操作栏：左侧 `.sync-scope-footer-leading` 放强制开关 `.check-row.sync-scope-force-option`（“强制同步所选账号”+ 简短提示“忽略跳过规则与新鲜度阈值”）与可选状态提示（如“请选择至少一个账号。”）；右侧取消与主操作；主操作文案为“刷新 N 个账号”“强制同步 N 个账号”，启动中“启动中…”，无选择时禁用并说明。窄屏底栏自动换行，开关与提示在第一行，按钮在第二行右对齐。
- 正文可滚动且 `.modal-body` 是唯一纵向滚动容器，底部操作栏常驻；不嵌套弹窗。

#### 同步面板

- `PolicyNote` 按 `run.force` 显示：强制同步说明已忽略跳过规则；非强制说明会跳过手动跳过与认证失败阻断，阈值 >0 时补充最近 N 分钟内已同步跳过。
- 终态 toast 在强制时使用“强制同步完成 / 部分完成 / 失败 / 已取消”文案。
- “刷新跳过项”“重试失败项”与单账号“同步”继续显式发送 `{ accountIds, force: true }`。
- `SyncRunPanel` 规则说明与跳过来源与范围弹层一致，服务端为最终结果。

#### 复用与表格门禁

- 入口复用共享 `.btn` 按钮样式与 `Icon`（单一按钮，窄屏占满可用宽度）；弹层复用 `Dialog`；表格复用共享协议与组件：
  - 参考实现，筛选层：`apps/web/src/pages/AccountsPage.tsx` 的 Cloudflare 完整版条件层（`FilterConditionsPanel`、`FilterConditionChips`、`Chip`、`AnchoredPopover` 与 `.filter-condition-*` / `.chips-row` / `.filter-trigger` 样式及 `account-filters.ts` 共享条件模型），直接复用同一套面板/芯片/样式与共享 `createFilterConditionSpec`/`normalizeFilterConditionState`/`filterConditionStateMatches`。
  - 新增局部适配：`apps/web/src/lib/sync-scope.ts` 声明 `SYNC_SCOPE_FILTER_SPEC`（四字段、最多 5 条）、`matchesSyncScopeFilterCondition`/`syncScopeFilterStateMatchesAccount`、`filterSyncScopeAccounts`、`createSyncScopeFilterDraft`/`draftToSyncScopeFilterState`/`removeSyncScopeFilterCondition` 与 fresh 检测辅助，以及本地分页切片 `paginateSyncScopeAccounts`；状态为弹层本地会话，不写 URL/API、不持久化；分页重置仅作用于弹层本地页码。
  - 与参考实现的差异：范围弹层保留快速搜索但不提供列头筛选层/导出菜单/排序条；条件字段为账号/注册商/账号状态/跳过预览，注册商选项为全部 `PROVIDERS` 稳定配置，跳过预览和账号状态复用现有口径；条件面板挂载在原生 `<dialog>` 内，需由宿主捕获 Esc 优先关闭面板而非弹层，且锚定外壳在弹窗内仍需贴合触发按钮并保持在视口/弹层内；筛选状态不写 URL/API；分页为客户端切片并在弹窗正文滚动容器内吸底。
  - 表格层参考 `RemovedAccountsTable`、`AccountsPage` 账号表与 `OpenproviderBillingDialog` 弹窗表尾：`SYNC_SCOPE_COLUMNS`、`useColumnWidths`、`ResizableColgroup`、`ColumnResizer`、填充列、`.col-check`、`.account-name-copy`、`.expiry-cell`/`.expiry-relative`、`AccountStatusBadge`、`ProviderBadge`、`TableFooter`（弹窗正文内吸底）、`TablePagination`、`paginateSyncScopeAccounts`、`LIST_PAGE_SIZE_OPTIONS`、`resolveDefaultListPageSize`。
- 在 `apps/web/src/lib/table-prefs.ts` 集中声明 `SYNC_SCOPE_COLUMNS`（账号/注册商/账号状态/本地域名/上次同步/跳过预览及默认/最小/最大宽度）；持久化使用 `useColumnWidths("sync-scope-dialog:accounts", SYNC_SCOPE_COLUMNS)`，列宽按列 id 持久化。
- 表格必须有 `<caption class="sr-only">`、`ResizableColgroup`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`；无操作列，末列保留列宽把手；`ColumnResizer` 支持拖动、键盘与恢复默认。表尾复用共享 `TableFooter`/`TablePagination` 与 `.table-footer*`/`.page-size`/`.pagination*` 样式，`SyncScopeDialog` 不新增 `.xxx-table` CSS；只保留范围弹层自身已有分组布局的清理与极少筛选/空态布局样式，视觉全部走既有 `.data-table` 与共享表尾令牌。
- 与 `RemovedAccountsTable` 的差异：增加搜索与 Cloudflare 条件筛选区、粘性选择列（表头按当前页、摘要按当前筛选结果跨页）、跳过预览徽标列、宽度 1040px；提供弹层内底部分页并在弹窗正文滚动容器内吸底；不提供行内操作列/滚动加载分页；表格在窄屏保留内部横向滚动（与 `RemovedAccountsTable` 一致），页面不横向溢出。
- 分页验收清单：默认每页条数等于设置值（默认/回退 50）；底部 `TableFooter` 在弹窗正文 `.modal-body` 可视区内计算样式为 `sticky`、`bottom: 0`、背景不透明并贴正文底部（底部固定操作栏上方），滚动表格时保持可见；表卡片进入可视区前/整块位于可视区下方时保持流内 static，不夹到卡片顶部遮挡表头；滚到表格末尾归位，最后一行位于表尾上方、弹窗底栏不被遮挡，关闭弹窗后移除 sticky 类与 Toast 偏移；包含范围统计、每页条数四档与 `TablePagination`；切换每页回到第 1 页且不修改服务端设置；搜索/条件应用·清除·移除/排序/仅看已选变化回第 1 页；筛选或仅看已选导致结果变少时当前页夹取到合法页，无空页；翻页后每页行数、范围文案、总页数与筛选计数一致；跨页保留当前筛选结果内已选，表头 checkbox 仅影响当前页、摘要“全选当前结果”仅在未全选时显示并作用于当前筛选结果跨页；筛选变化重置默认选择为当前筛选结果，清除筛选恢复默认全选，请求体只包含当前已选范围；关闭重开恢复默认排序/筛选/选择/页码/每页条数与滚动顶部；1280 与 390 无页面或弹层横向溢出。
- 顶部吸顶与底栏强制开关验收清单：桌面（>640px）且表格无需横向滚动时 `is-table-fit` 生效，滚动正文后摘要、筛选工具栏与生效 chips 吸在 `.modal-body` 顶部（`position: sticky; top: 0`，背景不透明覆盖下方行/提示），表头吸在粘顶区下方且两者边缘无缝隙/重叠；chips 出现或消失、窗口缩放后 `--sync-scope-sticky-head-height` 与粘顶区实际高度同步且表头仍贴合；表格需要横向滚动（容器变窄或列宽超出）或视口 ≤640px 时 `is-table-fit` 移除，摘要/工具栏/表头不吸顶，`.table-scroll` 内部横滚（粘左选择列保留）且表尾仍吸底；强制开关位于底栏左下角且始终可见，开启后正文出现完整风险 `.callout`、主按钮与行内跳过预览同步切换，勾选状态不因滚动丢失，关闭重开恢复默认并回到顶部；窄屏底栏开关/提示与按钮分两行且无横向溢出。
- 筛选验收清单：工具栏无固定下拉框，仅搜索 + 单一“条件筛选”按钮 + 计数；触发按钮 `aria-haspopup/expanded/controls` 与计数徽标；面板宽 560px、固定标题/唯一滚动条件区/固定底栏、带箭头贴合按钮、方向/夹取正确；条件行字段/操作符/值/移除布局，枚举操作符禁用并显式选择，字段切换重置操作符与值；AND/OR 仅在草稿 ≥2 行时显示并同步可访问说明；空值/无有效条件 Apply 禁用并显示原因；5 行上限与 1 行下限禁用并说明；草稿编辑不改表格/chips/计数；应用/关闭/Esc/点外/回焦与 chips 编辑/移除/清除全部一致；阈值 0 fresh 与搜索重叠可见提示；≤640 两行条件布局、底栏换行无横向溢出；弹层内锚定面板不被裁切、不关闭弹层；滚动后从粘顶触发按钮打开面板仍锚定且位于弹层内，Esc 只关闭条件面板并回焦触发按钮；请求与作用域语义保持上一节规则。

### 接口契约

请求示例：

```json
{
  "providerIds": ["spaceship", "openprovider"],
  "accountIds": ["a1b2…"],
  "force": false,
  "skipFreshMinutes": 30
}
```

- `providerIds`：可选，合法 `ProviderId` 数组，1–5 项；只解析 live 账号。
- `accountIds`：可选，1–200 项；不存在返回 `404 NOT_FOUND`，Mock 账号返回 `400 SYNC_NOT_SUPPORTED`。
- `force`：可选布尔值；有效值规则见上节。
- `skipFreshMinutes`：可选 0–1440 整数；仅 `force=false` 时生效，`force=true` 时有效值为 0。
- 两者都省略时同步全部 live 账号；解析后没有可同步账号返回 `422 NO_SYNCABLE_ACCOUNTS`。
- 运行中任务返回 `409 SYNC_RUN_ACTIVE`，`details.runId` 为当前任务 ID。
- 响应 `202` 的 `SyncRun` 增加 `force` 字段，其余字段与现有契约一致。

### 状态矩阵

| 场景 | 弹层与入口行为 |
| --- | --- |
| 账号加载中 | 页面显示加载态，入口不提前展示空表格；弹层保持加载态，主操作禁用 |
| 账号加载失败 | 页面显示错误与重试；弹层显示可重试错误，不展示空表；主操作禁用 |
| 没有 live 账号 | 页头入口禁用并说明原因；不打开弹层 |
| 默认打开 | 表格全量展示 live 账号并全选，强制开关关闭，筛选为空 |
| 无匹配筛选结果 | 表格区域显示空态与“清除全部筛选”；摘要保留已选/域名；若已选为空则主操作禁用 |
| 部分筛选结果 | 表头 checkbox 反映当前页全选/部分/未选；摘要“全选当前结果（N）”只在未全选时显示并补选当前筛选结果（跨页）；翻页与“仅看已选”保留当前筛选结果内已选；筛选变化改为默认选中新筛选结果，清除筛选恢复默认全选 |
| 条件面板打开/编辑草稿 | 表格、摘要、计数与 chips 不随草稿变化；字段/操作符/值、加删行、AND/OR 仅改草稿；应用/关闭/Esc/点外按契约生效或丢弃并回焦 |
| 未选择账号 | 主操作禁用，显示“请选择至少一个账号” |
| 强制关闭且有跳过项 | 跳过预览列显示原因、摘要显示“预计跳过”；仍允许提交，服务端最终判断 |
| 强制开启 | 风险说明显示；有预览原因的行显示“将强制”；筛选条件按原跳过原因不变；主操作/风险计数按强制语义显示 |
| 启动中 | 主操作禁用并显示“启动中…”；重复点击不重复提交 |
| 启动失败 | 弹层保持打开，保留筛选、选择与强制开关，显示错误 |
| 已有运行中任务 | 入口禁用；若从其他入口触发返回 `409` 并保留当前任务 |
| 提交成功 | 关闭弹层，显示同步面板与顶栏进度 |
| 关闭弹层 | 不发送请求；任务已启动时关闭不取消任务 |

### 失败与恢复

- 启动失败、运行中任务冲突或账号在弹层打开后被删除：弹层保持打开，显示错误；账号查询失效后重选，筛选结果随新账号列表更新。
- 范围解析后没有可同步账号：返回 `422`，弹层保留选择与筛选；若账号列表已过期，提示刷新账号列表。
- 任务执行中单账号失败不影响其他账号；失败项保留在面板中可继续重试，重试仍强制。
- 任务取消沿用现有协作式中止；取消中的账号不标记为认证失败。
- 服务重启丢弃未完成任务；域名数据保持上次已提交的完整事务结果。
- 回退：移除范围入口与 `providerIds`/`force` 参数后，既有全量刷新、`accountIds` 强制同步、单账号同步与重试继续可用；无数据库迁移，无持久化范围数据需要恢复。

### 替代方案

| 方案 | 结论 | 原因 |
| --- | --- | --- |
| 保留分组卡片列表 | 不采用 | 账号较多时只能滚动查找，效率不足 |
| 表格 + 分组视图切换 | 不采用 | 需维护两套 DOM/状态/窄屏布局，复杂度高于收益 |
| 仅加搜索框不改表格 | 不采用 | 多字段筛选与排序/计数仍弱，无法按状态/跳过预览快速定位 |
| 前端把注册商解析成 `accountIds` | 不采用 | 会绕过跳过规则；账号列表变化时可能漏掉新增账号；服务端无法区分“按注册商刷新”与“强制这些账号” |
| 账号表增加选择列与批量条 | 不采用 | 需要跨分页保留选择、改列宽与粘性列，改动面明显大于当前范围弹层 |
| 强制开关默认开启 | 不采用 | 认证失败账号会被重复请求，注册商限流与封禁风险更高；默认沿用现有安全规则更符合现状 |
| 新增 `scope` 对象而不是平铺字段 | 暂不采用 | 平铺 `providerIds`/`accountIds`/`force` 与现有请求结构兼容，迁移成本更低 |

### 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant UI as 概览页/账号页
  participant D as 范围弹层（筛选表格）
  participant API as SyncRun API
  participant M as SyncRunManager
  participant P as Provider
  U->>UI: 点击“选择同步范围…”
  UI->>D: 打开弹层并载入 live 账号
  loop 筛选与选择
    U->>D: 工具栏搜索 / 打开条件面板编辑草稿并应用（字段/操作符/值，AND/OR）
    D-->>U: 过滤表格；保留已选；显示筛选/已选计数与生效 chips
    U->>D: 勾选账号或全选当前结果
  end
  U->>D: 选择是否强制并提交
  D->>API: POST /sync-runs { providerIds?, accountIds?, force }
  API->>M: start(request)
  M->>M: 解析范围、并集去重、计算跳过资格
  M-->>API: 202 SyncRun（含 force）
  API-->>D: 任务快照
  D-->>UI: 成功后关闭弹层
  loop 轮询直到终态
    UI->>API: GET /sync-runs/current
  end
  M->>P: 按 provider lane 同步所选账号
  P-->>M: 进度、统计与结果
  M-->>UI: 终态快照
```

### 验证计划

- shared：`syncRunCreateRequestSchema` 接受 `providerIds`/`accountIds`/`force`，拒绝非法注册商、空数组、超限与非法 `skipFreshMinutes`；`SyncRun.force` 为必需布尔值。
- server：按注册商范围只同步目标账号；注册商 + 指定账号并集去重；强制关闭时手动跳过/认证阻断/新鲜度阈值生效；强制开启时全部尝试且有效阈值为 0；仅 `accountIds` 未传 `force` 仍强制；Mock、无效账号、空范围与运行中冲突返回正确错误码；快照回显 `force`。
- web：范围筛选与选择纯函数覆盖 `SYNC_SCOPE_FILTER_SPEC` 字段/操作符/枚举、搜索与账号文本四操作符、AND/OR 多条件、显示状态口径、跳过预览与阈值 0、无效条件归一化、草稿/生效隔离、条件移除、筛选生效时默认选择收窄为筛选结果/清除筛选恢复全部、分页与请求构造；表格量测覆盖默认/最小列宽下表头、单元格边界与省略、列宽拖动/键盘/恢复/刷新持久化；弹层覆盖加载、错误、无匹配空态、启动失败。
- 实际入口：`http://127.0.0.1:8765/` 重启加载最新构建，概览页与账号页分别打开弹层，验证表格、工具栏搜索与条件面板（字段/操作符/值、AND/OR、最多/至少行、字段重置、草稿/应用、Esc/关闭/点外、chips 编辑/移除/清除全部、fresh/搜索重叠提示）、筛选后直接提交的请求体与实际范围、筛选内取消勾选、清除筛选恢复全选、强制开关、跳过项、取消与失败保留；存在从未同步账号时验证“同步新账号（N）”直启与概览/账号页提示条；1280 与 390 宽度检查页面无横向溢出、弹层内锚定面板不被裁切、表格在滚动容器内滚动、底部操作可见、键盘与焦点正常；控制台与服务端日志无新增错误。
- 文档：同步更新 `README.md`、`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/sync-runs-and-account-domains.md`、`docs/design/frontend-table-design.md`（如需登记参考实现）、`docs/specs/README.md` 与本规格/设计说明。

### 实现与验证结果

- 表格：`SyncScopeDialog` 已移除分组卡片列表与旧样式，改为共享 `.data-table` 表格；列配置集中在 `apps/web/src/lib/table-prefs.ts` 的 `SYNC_SCOPE_COLUMNS`（账号/注册商/账号状态/本地域名/上次同步/跳过预览；默认 200/130/120/100/196/180，最小 180/130/108/96/140/160），通过 `useColumnWidths("sync-scope-dialog:accounts")` 按列 id 持久化；`.col-check` 44px 粘左，填充列吸收剩余宽度，无操作列与列顺序。
- 筛选：`apps/web/src/lib/sync-scope.ts` 声明 `SYNC_SCOPE_FILTER_SPEC`（`account` text 四操作符 / `provider`、`status`、`skip` enum equals，最多 5 条）、`filterSyncScopeAccounts`（搜索 AND 条件层，条件层支持 AND/OR、显示状态与 `accountSkipPreview` 原始判定，无效条件归一化忽略）及草稿/移除/fresh 检测辅助；弹层复用共享 `FilterConditionsPanel`（560px 锚定三段式、字段/操作符/值行、草稿/应用、AND/OR、行数上下限）、`FilterConditionChips`、`Chip`、`.filter-trigger`/`.filter-trigger-count`、`.chips-row` 与 `.filter-condition-*`；工具栏保留快速搜索，移除旧的三枚固定下拉框与“重置筛选”按钮，改由单一“条件筛选”触发、生效 chips 与“清除全部”承担；阈值 0 fresh 与搜索/账号条件重叠显示可见提示。
- 选择：筛选即收窄范围，搜索或条件生效时默认选中当前筛选结果并可逐行取消，筛选外账号不保留已选、不参与提交；清除筛选恢复默认全选；主按钮按当前范围显示“刷新/强制同步筛选出的 N 个账号”（无筛选时为“刷新/强制同步 N 个账号”），请求体与实际任务只包含当前已选范围（完整注册商 → `providerIds`，部分账号 → `accountIds`，始终显式 `force`）；表头三态 checkbox 仅作用于当前页，“全选当前结果（N）”仅在未全选时显示并作用于当前筛选结果（跨页），“清空已选”清空当前范围；跳过提示与表格预览使用同一已选范围；存在从未同步的 live 账号时摘要提供“同步新账号（N）”直启按钮。
- 分页（2026-12-25）：底部复用共享 `TableFooter`（默认吸底，按弹窗正文 `.modal-body` 内部滚动容器判定）+ `TablePagination` + `paginateSyncScopeAccounts`；默认每页条数跟随设置 `lists.defaultPageSize`（缺失/回退 50），当次可切 `10/20/50/100`，关闭重开恢复默认；搜索、条件应用/清除/移除、排序、仅看已选、每页条数变化回第 1 页，结果减少时页码夹取合法页；每页仅渲染当前页行，范围统计、总页数与筛选结果一致，跨页选择与请求范围不变。
- 宽度与窄屏：范围弹层宽 1040px；`Dialog` 宽度使用 CSS 变量以保留 `≤640px` 全屏规则；390px 下工具栏搜索独占一行、条件按钮与计数、chips 自然换行，条件面板宽 374px 位于视口内且条件行切换为两行网格（值控件跨整行），表格只在 `.table-scroll` 内横向滚动（`tabIndex=0` 可键盘滚动），页面无横向溢出。
- 注册商列最小宽度调整为 130px（最坏 `OpenProvider` 徽标 103px < 内容宽 106px），跳过预览列最小 160px 并使用短原因标签“手动跳过 / 认证失败阻断 / 近期已同步”。
- 验证：`pnpm check`（web 15 测试）与 `pnpm build` 通过；1280/390 实际入口表格、列宽拖动/键盘/恢复/持久化、四类筛选、跨筛选保留、空态、强制切换与跳过提交均已量测，详见 [SPEC-0006 验证证据](../specs/0006-sync-scope-selection.md#验证证据) 与 `C:\Users\Administrator\AppData\Local\Temp\opencode\sync-scope-verify\verification-summary.md`；当前构建在隔离 8799 环境重验了强制失败/重试、筛选/选择/开关在 409 下的保留。
- 2026-12-25 作用域修复验证：`summarizeSyncScopeFilteredSelection` 单测与 `pnpm test` 通过；实际入口 `http://127.0.0.1:8765/` 验证 Hostinger 筛选 1/47 时摘要显示筛选内 1/筛选外 46 与“仅保留当前筛选结果（1）”，点击后变为已选 1/47、主按钮“刷新筛选出的 1 个账号”且焦点在主按钮；主世界请求拦截确认非强制/强制请求体分别为 `{"providerIds":["hostinger"],"force":false}` 与 `{"providerIds":["hostinger"],"force":true}`，409 保留筛选与选择；收窄后实际只读同步任务仅含 1 个 Hostinger 账号并成功刷新 26 个域名；390 宽度新按钮按两列换行且无页面横向溢出；截图与完整记录见 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-fix\verification-summary.md`。
- 2026-12-25 Cloudflare 条件筛选重构验证：`pnpm typecheck`、`pnpm test`（web 127 项）与 `pnpm build`（首屏预算通过，构建 `my2b1ff2-mxsz2new`）及修改文件 Biome 检查通过；实际入口 `http://127.0.0.1:8765/` 1280×900 验证工具栏无下拉框、单一“条件筛选”按钮带计数徽标、560px 三段式面板锚定并完整落在弹层内（5 行条件仍不裁切）、字段切换重置操作符/值、AND/OR 切换与 2 条条件应用（26/50）、5 行上限/1 行下限禁用原因、草稿不改变表格/chips/计数、应用/关闭/Esc（只关面板）/点外丢弃/回焦触发按钮/chip 编辑聚焦对应行/chip 移除与清除全部、搜索与账号条件重叠提示、面板清除只清条件保留搜索、空态“清除全部筛选”；通过主世界拦截 `GET /api/v1/settings` 将阈值模拟为 0 验证新鲜度提示与 `skip=fresh` 匹配空结果（未修改真实设置）；Hostinger 条件筛选后点击“仅保留当前筛选结果（1）”得已选 1/50 与主按钮“刷新筛选出的 1 个账号”，主世界拦截请求体为 `{"providerIds":["hostinger"],"force":false}` / `{"force":true,"providerIds":["hostinger"]}`，409 保留筛选/chips/选择；390×844 验证弹层全屏、无页面横向溢出、条件行两行网格与底栏换行；浏览器控制台带捕获 0 错误，服务日志无 5xx/level 50/60 与验证同步请求（其他 LAN 客户端旧 chunk 404 另记）。截图与记录见 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-cf/`。
- 2026-12-25 底部分页与弹窗内吸底验证：`pnpm typecheck`、`pnpm test`（shared 72、server 471+2 skipped、desktop 21、web 27 文件/130 项、ops 30、windows 5、electron 6）与 `pnpm build`（首屏 371.92 kB minified / 114.51 kB gzip，预算通过）通过；`sync-scope.test.ts` 覆盖分页切片、页码夹取、空列表与 1-based 范围；改动文件 Biome 无 error（仅既有 warning）。实际入口 `http://127.0.0.1:8765/` 保模式重启（`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，进程 `MainWindowHandle=0`）验证：1280×900 下弹窗表尾 `position=sticky`、`bottom=0px`、白色不透明背景并吸附 `.modal-body` 底部（y=724..773，gap=0，固定底栏上方无重叠），默认每页 50、切换 20/10 回第 1 页并分别 3/5 页，第 2 页搜索/排序/清除搜索/应用 Hostinger 条件均回第 1 页，跳页 4 显示范围 31–40，关闭重开恢复默认；滚动到底部表尾在卡片末尾归位（y=636..685），不遮挡强制开关与底栏；关闭后移除 sticky 类、Toast 偏移恢复（84px→18px）；`docWidths=1270/1270`。390×844 弹层全屏，每页 10 时表尾 `sticky` 高 151–152px 换行展示范围/每页/分页/跳转并贴 `.modal-body` 底部（gap=0），控件均在表尾内、`footer` 346/346、`docWidths=380/380`，滚动到底部归位且末行底 523 ≤ 表尾顶 533、强制开关下方可见无重叠；390×520 短视口验证卡片位于弹窗可视区下方时保持流内 static 不遮挡表头，滚动进入可吸底区后才 sticky；页面级 `/accounts` 表尾仍吸底无回归。切换每页/筛选/排序/翻页/吸底过程无 `PATCH /api/v1/settings`，无新增 `POST /api/v1/sync-runs`；服务日志无 5xx/level 50/60；浏览器控制台最终冒烟 0 error。验证期间一次提交拦截未生效，实际启动 1 个 Hostinger 账号 `Chenzhan1111` 的只读域名同步（`force=false`，仅拉取域名列表，不修改 DNS/NS），任务 `943dbb3a-e6e8-41a3-bc80-f1e014ad7708` 完成（成功 1、失败 0、跳过 0、刷新 26 个域名），与收窄后“刷新筛选出的 1 个账号”范围一致；除该同步刷新本地域名缓存外无其他业务写入。截图与记录：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-pagination/`（`03-1280-dialog-sticky-top.png`、`06-390-dialog-sticky-p10-final.png`、`verification-summary.md`）。
- 2026-12-25 筛选即收窄范围与新账号入口验证：`resolveSyncScopeSelectionIds`/`syncScopeFiltersActive` 单测与 `pnpm test`（web 28 文件/136 项）通过；`pnpm build` 首屏预算通过（`assets/index-BkkVJO5H.js` 371.99 kB minified / 114.54 kB gzip）；实际入口 `http://127.0.0.1:8765/`（保 `lan`/`password` 模式重启，`buildChanged=false`）Playwright 48/48 检查通过：搜索筛选 3/52 后默认全选 3 个、摘要“当前筛选范围 3 个（已选 3 个）”、主按钮“刷新筛选出的 3 个账号”，跳过提示与可见行一致；取消一行后范围/主按钮/跳过提示/表头半选/全选当前结果同步变化；提交拦截仅含当前 3 个筛选账号的 `accountIds` 与 `force:false`，合成 409 保留筛选与选择；清除筛选恢复 52/52，空结果 0/52 禁用并说明；筛选下“同步新账号（1）”直启仅发送待同步账号 `accountIds` + `force:false` 并关闭弹层；390×844 无横向溢出；控制台除预期合成 409 外 0 error，服务日志无 4xx/5xx/level≥50；未触发真实同步。截图与记录：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-v2/`（`01`–`06` 截图、`verification-results.json`）。
- 2026-12-25 顶部吸顶与底栏强制开关验证：`pnpm typecheck`、`pnpm test`（shared 72、server 471+2 skipped、desktop 21、web 27 文件/130 项、ops 30、windows 5、electron 6）与 `pnpm build`（首屏 `index-BLJ2WaEt.js` 371.92 kB minified / 114.51 kB gzip，预算通过）通过，改动文件 Biome 无 error（仅既有 warning）；实际入口 `http://127.0.0.1:8765/` 保模式重启（`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，服务 PID 25804 与启动器 20392 均 `MainWindowHandle=0`）验证：1280×900 桌面且表格适配时 `is-table-fit` 生效，摘要 + 筛选工具栏粘顶区（134px）与表头吸顶对齐（滚动后 head 顶=正文顶、表头 gap=0.02，`--sync-scope-sticky-head-height` 随 chips 185px↔134px 同步），筛选面板从粘顶触发打开仍位于弹层内且 Esc 只关面板回焦，表尾继续吸底；900×820 表格需要横向滚动时移除 `is-table-fit`、顶部不吸顶（数据列 `th` relative）、`.table-scroll` 内横滚（822/986）且表尾吸底；390×844 全屏无顶部吸顶、表尾 sticky（每页 10 高 152px、底部归位且末行不被遮挡）、底栏强制开关与按钮分两行无横向溢出，390×520 可视区外守卫保持；强制同步移到弹窗底栏左下角，开启后正文完整风险说明与主按钮同步、开关始终可见；关闭重开恢复默认并滚动回顶；浏览器控制台 0 error（仅 Edge 扩展 info），本轮服务日志无 5xx/level≥50、无 `PATCH`、无新增 `POST /api/v1/sync-runs`。截图与记录见 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-sticky-top/`（`final-1280-scrolled300.png`、`final-1280-force-on-top.png`、`final-1280-filter-panel-scrolled.png`、`final-1280-filtered-chips.png`、`final-900-overflow-scrolled.png`、`final-390-initial.png`、`final-390-p10-scrolled.png`、`final-390-p10-bottom.png`、`final-390-force-on-bottom.png`）。

### 风险与回滚

- 影响面：同步请求 schema、`SyncRunManager` 范围解析、共享 `SyncRun` 快照、两个页面页头、范围弹层（表格与筛选）、`table-prefs.ts` 列配置、同步面板与 API 文档。
- 风险等级：L2。跨前后端接口并触发真实注册商读取；不涉及数据库迁移、NS 写入或域名删除。强制同步可能对认证失败账号重复请求，因此默认关闭并显示风险说明。
- 回滚：前端移除范围入口即可恢复原有全量刷新与单账号同步；服务端新增字段为增量，旧请求继续工作；`SyncRun.force` 回退后可移除，已结束任务不持久化。表格列宽本地持久化键 `sync-scope-dialog:accounts` 仅影响新弹层。
