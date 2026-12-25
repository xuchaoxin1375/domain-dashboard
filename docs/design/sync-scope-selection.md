## 按注册商与指定账号刷新域名设计

- 状态：Implemented（2026-12-16 已实现可筛选表格视图并完成实际入口与隔离环境验证；2026-12-19 按 SPEC-0015 扩展跳过原因筛选、表头排序、仅看已选、筛选外已选计数与强制风险分类计数；2026-12-20 将页头同步入口收口为单一“选择同步范围…”按钮，弹层默认全选所有 live 账号，确认即全量刷新；2026-12-25 修复筛选作用域：摘要显示筛选内/筛选外已选数量并提供“仅保留当前筛选结果（N）”，点击后选择集合收窄为当前筛选结果，主按钮与请求范围同步收窄）
- 日期：2026-12-16（2026-12-19 更新；2026-12-20 收口为单一同步入口）
- 关联：[SPEC-0006](../specs/0006-sync-scope-selection.md)、[SPEC-0015](../specs/0015-account-sync-filters-bulk.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)
- 范围：概览页与账号页共用的同步范围入口、可筛选表格型范围选择弹层、`POST /api/v1/sync-runs` 的 `providerIds`/`accountIds`/`force` 扩展、同步面板跳过规则说明；不改变注册商 lane、单账号同步、失败重试与数据库结构

### 背景与问题

- 现有同步入口只有两个粒度：页头“全量刷新”同步全部 live 账号；账号行“同步”强制同步单个账号。`POST /sync-runs` 已支持 `accountIds`/`providerIds`/`force`，但范围弹层首版用按注册商分组的长列表，账号较多时只能滚动查找，无法快速按标签/ID、注册商、状态或跳过预览筛选。
- 用户确认将范围弹层替换为可筛选表格视图（不保留分组卡片列表）：效率优先、不维护两套视图。表格必须遵循项目共享表格协议，不新写近似表格或一次性样式。

### 目标

- 概览页与账号页提供同一套同步入口：页头提供单一“选择同步范围…”按钮打开范围弹层；弹层默认全选所有 live 账号，直接确认即全量刷新，不单独设置“全量刷新”按钮。
- 范围弹层使用共享 `.data-table` 表格展示 live 账号，支持搜索账号标签/ID、注册商、账号状态与跳过预览四类筛选（AND 组合）；筛选只影响可见行与筛选计数，不自动改变已选；摘要显示筛选内/筛选外已选数量与“仅保留当前筛选结果（N）”一步收窄入口；仍保留跨筛选已选与“全选/取消当前结果”“清空已选”。
- 默认沿用现有跳过规则；弹层提供显式“强制同步”开关，开启后忽略手动跳过、认证失败阻断与新鲜度阈值。
- 服务端负责范围解析、去重、跳过资格和 `force` 快照；前端不自行拼接受限账号集合。
- 同步面板继续展示所选账号的 lane、进度、跳过原因、失败、取消与重试，并明确本次是否为强制同步。

### 非目标

- 不做定时同步、任务历史页、独立任务中心、跨重启恢复或同步范围偏好持久化。
- 不在账号表新增选择列或底部批量条(2026-12-19 已由 [SPEC-0015](../specs/0015-account-sync-filters-bulk.md) 重新评估并纳入账号页批量同步操作；范围弹层仍不提供分页、列显隐或列顺序持久化，列宽沿用共享 `useColumnWidths` 持久化)。
- 不改变 `POST /accounts/:id/sync`、失败重试、刷新跳过项的强制语义。
- 不改变注册商 lane 并发、Hostinger 详情间隔、429 不自动重试策略。
- 不新增数据库迁移，不改变域名数据、导出、统计、WHOIS、NS 变更与账号导入。
- 不把范围选择拆成多个 `SyncRun`；一次提交仍是一个任务。

### 用户路径

- 用户在概览页或账号页点击页头“选择同步范围…”按钮打开范围弹层（默认全选所有 live 账号，直接确认即全量刷新）。
- 弹层默认全选所有 live 账号；工具条可按标签/ID 搜索，按注册商、账号状态、跳过预览筛选；顶部摘要显示已选数量与本地域名数，表格显示筛选结果数量。
- 用户可逐行勾选、勾选表头全选/取消当前筛选结果，或通过摘要按钮全选/取消当前结果、清空已选；筛选变化不清空已选。
- 底部“强制同步所选账号”默认关闭；提交时完整选中的注册商进入 `providerIds`，部分选中的账号进入 `accountIds`。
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

- 弹层宽度 1040px（`min(1040px, calc(100vw - 32px))`）；`≤640px` 仍按原生 dialog 规则全屏。正文独立滚动、筛选工具条在表格上方，底部操作常驻。
- 表格只展示 `kind=live` 账号；Mock 不出现。列顺序固定（与 `RemovedAccountsTable` 一样不提供列顺序/显隐）：
  - 选择列 44px 粘左（`.col-check`）：表头三态 checkbox 全选/取消当前筛选结果，行内 checkbox 切换单账号。
  - 账号（`.account-name-copy`，标签 + 稳定 ID，省略并保留 `title`）。
  - 注册商（`ProviderBadge`）。
  - 账号状态（`AccountStatusBadge`，口径 `resolveDomainAccountDisplayStatus(status, lastErrorCode === "PROVIDER_AUTH")`）。
  - 本地域名（`domainCount`，`mono`）。
  - 上次同步（相对时间 + 精确时间，沿用账号表 `.expiry-cell truncate` / `.expiry-relative`，`title` 完整时间）。
  - 跳过预览（强制关闭：`将跳过 · 原因` 或“不会跳过”；强制开启：有预览原因的项显示 `将强制 · 原因`，其余“不会跳过”；2026-12-19 起由 SPEC-0015 增强，原“仅显示将强制”已修订）。
- 筛选工具条复用 `.toolbar`、`.search-field`、`.search-clear`、`.select`、`.toolbar-spacer`、`.toolbar-count`、按钮原语：
  - 搜索：账号标签或 ID，忽略大小写；输入框带清空按钮。
  - 注册商：`全部注册商` + 有 live 账号的注册商（按 `PROVIDERS` 顺序）。
  - 账号状态：`全部状态 / 正常 / 认证失败 / 需要处理 / 未检查`。
  - 跳过规则：`全部跳过规则 / 不会跳过 / 手动跳过 / 认证失败阻断 / 近期已同步`(阈值 0 时“近期已同步”禁用并说明)；按 `accountSkipPreview` 原始判定筛选，与强制开关无关。2026-12-19 起替代原“跳过预览”的预计跳过/不会跳过二选一。
  - 摘要操作区提供“仅看已选（N）/显示全部”切换按钮，与搜索及其他筛选叠加；重置筛选同时关闭仅看已选并保留已选账号；摘要显示当前筛选外已选数量。
  - 多个筛选按 AND 组合；有筛选时显示“重置筛选”按钮；工具条计数显示“筛选出 X / 共 Y 个账号”；`role=status` 播报。
- 排序：2026-12-19 起六列(账号/注册商/账号状态/本地域名/上次同步/跳过预览)支持表头排序，默认注册商升序(与历史服务端顺序一致)，使用 `.th-head`/`.th-sort`/`.sort-icon` 与 `aria-sort`，排序不改变已选、筛选或提交请求，关闭重开恢复默认。
- 选择规则：
  - 默认全选所有 live 账号；关闭重开不记忆上次选择，筛选与选择恢复默认。
  - 筛选只缩小可见行，不自动改变已选；摘要同步显示“当前筛选出 N 个（筛选内已选 A 个，筛选外已选 B 个）”。当筛选生效、当前筛选结果非空且选择集合不等于当前筛选结果时，摘要操作区提供“仅保留当前筛选结果（N）”；点击后已选集合替换为当前筛选结果，焦点移到主按钮，主按钮文案变为“刷新/强制同步筛选出的 N 个账号”，摘要显示“同步范围已收窄为当前筛选结果”。
  - 表头 checkbox 与摘要“全选/取消当前结果”对“当前筛选结果”执行全选或取消（三态/`indeterminate`），摘要“清空已选”清空全部；筛选变化不清空已选，跨筛选保留已选。
  - 请求按全部 live 账号计算每个注册商是否完整选中；未收窄时筛选隐藏的已选账号仍保留并参与请求，收窄后请求只包含当前筛选结果中的账号。
  - 无匹配筛选结果时表格区域显示“没有符合筛选条件的账号”+“重置筛选”，摘要仍保留已选与提交能力。
- 请求构造：完整选中的注册商加入 `providerIds`，其余选中账号加入 `accountIds`，始终发送 `force`；没有任何已选时不发请求。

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
  - 摘要行：已选账号数、本地域名数、筛选内/筛选外已选数量（筛选生效时）、筛选生效且选择不等于筛选结果时的“仅保留当前筛选结果（N）”、“全选/取消当前结果（N）”、“清空已选”。
  - 筛选工具条：搜索 + 注册商 + 账号状态 + 跳过预览 + 重置筛选 + 筛选计数。
  - 错误/跳过说明/强制风险 `.alert`/`.callout`。
  - `.table-card` + `.table-scroll[tabindex=0]` + `.data-table` live 账号表；窄容器只在表格滚动区横向滚动，页面不横向溢出。
  - 底部强制开关 `.sync-scope-force` + `.check-row`。
- 底部操作栏：状态提示（如“请选择至少一个账号。”）、取消与主操作；主操作文案为“刷新 N 个账号”“强制同步 N 个账号”，启动中“启动中…”，无选择时禁用并说明。
- 正文可滚动，底部操作栏常驻；不嵌套弹窗。

#### 同步面板

- `PolicyNote` 按 `run.force` 显示：强制同步说明已忽略跳过规则；非强制说明会跳过手动跳过与认证失败阻断，阈值 >0 时补充最近 N 分钟内已同步跳过。
- 终态 toast 在强制时使用“强制同步完成 / 部分完成 / 失败 / 已取消”文案。
- “刷新跳过项”“重试失败项”与单账号“同步”继续显式发送 `{ accountIds, force: true }`。
- `SyncRunPanel` 规则说明与跳过来源与范围弹层一致，服务端为最终结果。

#### 复用与表格门禁

- 入口复用共享 `.btn` 按钮样式与 `Icon`（单一按钮，窄屏占满可用宽度）；弹层复用 `Dialog`；表格复用共享协议与组件：
  - 参考实现：`apps/web/src/components/AccountImportDialog.tsx` 的 `RemovedAccountsTable`（弹窗内选择表：`REMOVED_ACCOUNT_COLUMNS` 列配置、`useColumnWidths`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`.col-check` 粘性选择列、`.account-name-copy`、`AccountStatusBadge`、`ProviderBadge`、`.table-card`/`.table-scroll`/`.data-table`）。
  - 单元格模板参考 `apps/web/src/pages/AccountsPage.tsx` 账号表（`.account-name-copy`、`.expiry-cell`/`.expiry-relative`、`ProviderBadge`、`AccountStatusBadge`）。
  - 工具条参考 `AccountsPage.tsx`（`.toolbar`、`.search-field`、`.search-clear`、`.select`、`.toolbar-count`、筛选清空按钮）与 `WhoisToolPage.tsx` 的下拉筛选写法。
- 在 `apps/web/src/lib/table-prefs.ts` 集中声明 `SYNC_SCOPE_COLUMNS`（账号/注册商/账号状态/本地域名/上次同步/跳过预览及默认/最小/最大宽度）；持久化使用 `useColumnWidths("sync-scope-dialog:accounts", SYNC_SCOPE_COLUMNS)`，列宽按列 id 持久化。
- 表格必须有 `<caption class="sr-only">`、`ResizableColgroup`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`；无操作列，末列保留列宽把手；`ColumnResizer` 支持拖动、键盘与恢复默认。`SyncScopeDialog` 不新增 `.xxx-table` CSS；只保留范围弹层自身已有分组布局的清理与极少筛选/空态布局样式，视觉全部走现有 `.data-table` 令牌。
- 与 `RemovedAccountsTable` 的差异：增加筛选工具条、粘性选择列全选当前筛选结果、跳过预览徽标列、宽度 1040px；不提供行内操作列/滚动加载分页；表格在窄屏保留内部横向滚动（与 `RemovedAccountsTable` 一致），页面不横向溢出。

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
| 无匹配筛选结果 | 表格区域显示空态与“重置筛选”；摘要保留已选/域名；若已选为空则主操作禁用 |
| 部分筛选结果 | 表头 checkbox 反映当前结果全选/部分/未选；摘要“全选/取消当前结果（N）”只影响当前筛选结果；跨筛选保留已选 |
| 未选择账号 | 主操作禁用，显示“请选择至少一个账号” |
| 强制关闭且有跳过项 | 跳过预览列显示原因、摘要显示“预计跳过”；仍允许提交，服务端最终判断 |
| 强制开启 | 风险说明显示；有预览原因的行显示“将强制”；筛选选项/主操作改为“强制同步 N 个账号” |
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
    U->>D: 搜索/按注册商/状态/跳过预览筛选
    D-->>U: 过滤表格；保留已选；显示筛选/已选计数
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
- web：范围筛选与选择纯函数覆盖四类筛选 AND 组合、显示状态口径、跳过预览、全选/取消当前筛选结果、跨筛选保留、请求构造；表格量测覆盖默认/最小列宽下表头、单元格边界与省略、列宽拖动/键盘/恢复/刷新持久化；弹层覆盖加载、错误、空筛选、启动失败、关闭回焦。
- 实际入口：`http://127.0.0.1:8765/` 重启加载最新构建，概览页与账号页分别打开弹层，验证表格、四类筛选、跨筛选选择、按注册商/账号混合提交、强制开关、跳过项、取消与失败保留；1280 与 390 宽度检查页面无横向溢出、表格在滚动容器内滚动、底部操作可见、键盘与焦点正常；控制台与服务端日志无新增错误。
- 文档：同步更新 `README.md`、`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/sync-runs-and-account-domains.md`、`docs/design/frontend-table-design.md`（如需登记参考实现）、`docs/specs/README.md` 与本规格/设计说明。

### 实现与验证结果

- 表格：`SyncScopeDialog` 已移除分组卡片列表与旧样式，改为共享 `.data-table` 表格；列配置集中在 `apps/web/src/lib/table-prefs.ts` 的 `SYNC_SCOPE_COLUMNS`（账号/注册商/账号状态/本地域名/上次同步/跳过预览；默认 200/130/120/100/196/180，最小 180/130/108/96/140/160），通过 `useColumnWidths("sync-scope-dialog:accounts")` 按列 id 持久化；`.col-check` 44px 粘左，填充列吸收剩余宽度，无操作列与列顺序。
- 筛选：`apps/web/src/lib/sync-scope.ts` 新增 `availableScopeProviders`、`accountDisplayStatus`、`filterSyncScopeAccounts`（搜索标签/ID + 注册商 + 账号状态 + 跳过预览 AND，跳过预览按强制状态显示“预计跳过/将强制”或“不会跳过”）、`summarizeSyncScopeFilteredSelection` 与 `toggleSyncScopeSelection`；弹层复用 `.toolbar`/`.search-field`/`.select`/`.search-clear` 工具条并带 `role=status` 筛选计数、空态与“重置筛选”。
- 选择：筛选变化保留已选；摘要显示当前筛选内/筛选外已选数量，筛选生效时提供“仅保留当前筛选结果（N）”一步收窄并把焦点移到主按钮；收窄后“刷新/强制同步筛选出的 N 个账号”请求只包含筛选结果（完整注册商 → `providerIds`，部分账号 → `accountIds`，始终显式 `force`）；表头三态 checkbox 与摘要“全选/取消当前结果（N）”仅作用于当前筛选结果，“清空已选”清空全部。
- 宽度与窄屏：范围弹层宽 1040px；`Dialog` 宽度使用 CSS 变量以保留 `≤640px` 全屏规则；390px 下筛选工具条自然换行、表格只在 `.table-scroll` 内横向滚动（`tabIndex=0` 可键盘滚动），页面无横向溢出。
- 注册商列最小宽度调整为 130px（最坏 `OpenProvider` 徽标 103px < 内容宽 106px），跳过预览列最小 160px 并使用短原因标签“手动跳过 / 认证失败阻断 / 近期已同步”。
- 验证：`pnpm check`（web 15 测试）与 `pnpm build` 通过；1280/390 实际入口表格、列宽拖动/键盘/恢复/持久化、四类筛选、跨筛选保留、空态、强制切换与跳过提交均已量测，详见 [SPEC-0006 验证证据](../specs/0006-sync-scope-selection.md#验证证据) 与 `C:\Users\Administrator\AppData\Local\Temp\opencode\sync-scope-verify\verification-summary.md`；当前构建在隔离 8799 环境重验了强制失败/重试、筛选/选择/开关在 409 下的保留。
- 2026-12-25 作用域修复验证：`summarizeSyncScopeFilteredSelection` 单测与 `pnpm test` 通过；实际入口 `http://127.0.0.1:8765/` 验证 Hostinger 筛选 1/47 时摘要显示筛选内 1/筛选外 46 与“仅保留当前筛选结果（1）”，点击后变为已选 1/47、主按钮“刷新筛选出的 1 个账号”且焦点在主按钮；主世界请求拦截确认非强制/强制请求体分别为 `{"providerIds":["hostinger"],"force":false}` 与 `{"providerIds":["hostinger"],"force":true}`，409 保留筛选与选择；收窄后实际只读同步任务仅含 1 个 Hostinger 账号并成功刷新 26 个域名；390 宽度新按钮按两列换行且无页面横向溢出；截图与完整记录见 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-fix\verification-summary.md`。

### 风险与回滚

- 影响面：同步请求 schema、`SyncRunManager` 范围解析、共享 `SyncRun` 快照、两个页面页头、范围弹层（表格与筛选）、`table-prefs.ts` 列配置、同步面板与 API 文档。
- 风险等级：L2。跨前后端接口并触发真实注册商读取；不涉及数据库迁移、NS 写入或域名删除。强制同步可能对认证失败账号重复请求，因此默认关闭并显示风险说明。
- 回滚：前端移除范围入口即可恢复原有全量刷新与单账号同步；服务端新增字段为增量，旧请求继续工作；`SyncRun.force` 回退后可移除，已结束任务不持久化。表格列宽本地持久化键 `sync-scope-dialog:accounts` 仅影响新弹层。
