## 账号同步任务与账号域名入口设计

- 状态：Accepted，2026-12-15 已实现并在实际入口走查；同日扩展 provider lanes、执行明细、全量刷新阈值与账号级跳过/认证阻断；2026-12-16 扩展按注册商与指定账号范围、`force` 快照、范围弹层与面板规则说明，详见 [按注册商与指定账号刷新域名设计](sync-scope-selection.md)
- 日期：2026-12-15
- 关联：[API 契约](api-contract.md)、[重设计规格](console-redesign.md)、[设计令牌与组件规则](../../DESIGN.md)

### 背景与问题

- 概览页“刷新本地数据”原先只重取本地 SQLite，点击后没有 loading、禁用防重入、完成或失败反馈，看起来像按钮失效，也无法让用户了解注册商侧最新数据。
- 账号页“同步全部”原先由前端串行调用 `POST /accounts/:id/sync`，只显示顶部按钮里的 `done/total`：看不到当前账号、阶段、域名级进度、耗时和失败原因，离开页面进度消失，也无法取消。
- 15 个 live 账号串行全量同步约 1–2 分钟；其中 Hostinger 账号按域名逐个拉详情，单账号约 18–26 秒。
- 账号列表没有进入该账号域名列表的入口；域名页已支持 `accountId` 查询参数，但“是否存在筛选”的判断漏掉了 `accountId`，单独按账号筛选时 chip、清除入口和空态都出错。
- 不同注册商限流策略不同，原调度只有一个全局槽位池，虽然限制了 provider 并发，但不是独立队列，也看不到分页、详情失败与节流细节；认证失败的账号每次全量刷新重复请求，手动跳过与近期已同步跳过都没有入口。

### 目标

- 概览页“全量刷新”与账号页“全量刷新/同步”使用同一个服务端同步任务，拉取所有真实账号的最新域名列表；概览与账号页都显示同步进度/结果面板并自动刷新本地统计与列表。
- 明确区分本地读取与注册商同步：页面不再以只重读本地数据的按钮冒充刷新；本地数据在同步任务完成项到达、路由进入及写操作后自动更新。
- 账号同步改为服务端轻量同步任务：provider lane 独立队列与有界并发、逐账号状态、可获得的域名级真实进度、耗时、取消、失败重试；离开页面或刷新浏览器后可以恢复当前任务。
- 按注册商披露执行细节：分页进度、请求统计、详情目标/失败数、最近事件与可展开账号明细；只展示实际拿到的数据，不伪造耗时或限流头。
- 全量刷新支持新鲜度阈值、账号级“跳过全量”与 401/403 认证失败自动阻断；单账号同步与失败重试始终强制执行。
- 账号表“域名数”列提供域名列表下钻链接，域名页提供账号作用域上下文与面包屑，保留服务端分页筛选与 URL 状态。

### 非目标

- 不做独立同步任务中心页面、定时同步或历史任务列表；只暴露当前/最近一次同步任务。
- 不把全量刷新拆成多个独立 `SyncRun`；provider lane 只存在于单个任务内部，保持一份结果、取消与重试语义。
- 不自动重试 429/限流：本轮只把失败与认证阻断作为事件/状态展示，保留手动重试；避免 OpenProvider 相同参数调用超限封禁风险。
- 不改变既有 `POST /accounts/:id/sync`、`POST /sync-runs` 与创建账号时同步的同步接口语义；它们均为强制同步。导入只保存本地凭据，不测试也不同步，由用户手动触发。
- 不持久化同步任务到 SQLite；进程重启后未完成任务丢弃，已写入的域名数据保持一致，不出现半事务账号。
- 不做账号详情页；账号域名列表复用 `/domains?accountId=<id>`。
- 不伪造进度：无法计算总量时显示不确定进度与已获取数量，不生成假百分比；不展示未测量的请求耗时或 ETA。

### 关键决策

#### 同步任务模型

- 服务端进程内单飞任务：同一时间只运行一个同步任务；重复启动返回 `409 SYNC_RUN_ACTIVE` 并带当前任务 ID。
- 任务项按账号创建，异步执行；接口 `POST /api/v1/sync-runs` 立即返回 `202` 与任务快照。
- Provider lane：run 内部按 provider 分独立队列，各自维护并发；2026-12-26 起为 Spaceship 3、Hostinger 1、OpenProvider 4、NameSilo 1、Wix 1、Ultahost 8、Dynadot 3，lane 独立调度，整体安全上限 24 个账号并发（原为 Spaceship 3、其余 1、整体上限 6）。单 run 单飞保持不变，不把全量刷新拆成多个独立 run；各注册商请求按限流粒度经共享节流队列，详见 [注册商同步节流与并发优化](sync-rate-limit-optimization.md)。
- 进度与统计：
  - `Spaceship`：分页列表，首屏获得总数后按已处理域名数上报；`detail` 显示第几页/本页数量/累计，`stats` 记录页数与列表请求数。
  - `Hostinger`：先取全量列表，再逐个读取活跃域名详情；上报当前域名、`detail`（详情 x/y、按请求开始时间 700ms 节流）、`stats`（详情请求/目标/失败、仅列表数）；单个详情失败通过 `events` 警告披露，账号仍按既有逻辑成功。
  - `OpenProvider`：分页列表，获得总数后按已处理域名数上报；`detail` 显示分页与累计，`stats` 记录页数与列表请求数。
  - 所有 provider 完成后进入 `saving` 阶段，写入本地 SQLite；写入结果写入事件。
- 取消：`POST /api/v1/sync-runs/:id/cancel` 设置取消标记并中止信号；任务停止调度排队项，正在运行的 provider 循环与请求协作式停止；被取消的账号不标记为连接错误。
- 恢复：`GET /api/v1/sync-runs/current` 返回运行中任务或最近一次已结束任务；前端每 1 秒轮询运行中任务，终态停止轮询。页面刷新、路由切换后重新拉取即可恢复显示。
- 前端全局 `SyncRunProvider` 管理当前任务查询、启动/取消、条项完成时局部失效 `accounts/domains/stats`，终态时保留失败明细并给出汇总 toast；顶栏在任务运行时显示紧凑进度入口。
- 注册商请求接受取消信号：`AbortSignal` 与单次请求超时合并，取消时在分页循环、Hostinger 详情节流等待和进行中的 fetch 处协作式停止；取消不把账号标记为错误，也不覆盖上次连接状态。

#### Provider lanes 与执行明细

```mermaid
flowchart TB
  Run["一次全量刷新 = 单个 SyncRun"] --> S["Spaceship lane<br/>并发 3"]
  Run --> H["Hostinger lane<br/>并发 1 · 700ms 开始间隔"]
  Run --> O["OpenProvider lane<br/>并发 4"]
  S --> SP["分页进度 / 列表统计"]
  H --> HP["详情进度 / 当前域名 / 失败事件"]
  O --> OP["分页进度 / 列表统计"]
  SP --> UI["统一进度与结果面板"]
  HP --> UI
  OP --> UI
  UI --> D["按注册商分组 + 可展开账号明细"]
```

- `SyncRun.lanes` 汇总每个 provider 的并发与 queued/running/succeeded/failed/cancelled/skipped 数量；运行中按 lane 分组显示，完成结果保留按注册商汇总。
- `SyncRunItem.stats` 固定包含 `pages`、`listRequests`、`detailRequests`、`detailTargets`、`detailFailures`、`listOnly`，初始为 0，只由 provider 实际上报累加。
- `SyncRunItem.events` 为有界队列（最多 12 条），记录开始、取消、写入结果、同步完成/失败，以及 Hostinger 详情失败等 provider 警告；不记录凭据、授权码或完整请求体。
- `progress.detail` 只放当前步骤描述；不确定总量时仍不显示百分比。
- 429/限流不做自动重试；失败作为事件和错误保留，用户可以单账号重试或下一轮全量刷新再次尝试（认证失败除外，见下节）。

#### 全量刷新跳过资格

按规则刷新（`force=false`，包括全量刷新、仅 `providerIds` 范围与范围弹层强制关闭）按以下顺序判断是否跳过；`force=true`、仅显式 `accountIds` 的兼容调用、单账号同步、失败重试与“刷新跳过项”均强制忽略这些规则：

```mermaid
flowchart TB
  F["全量刷新"] --> P{"syncPaused？"}
  P -- 是 --> SP["skipped: paused"]
  P -- 否 --> A{"lastErrorCode = PROVIDER_AUTH？"}
  A -- 是 --> SA["skipped: auth_blocked"]
  A -- 否 --> T{"lastListSyncAt 在 skipFreshMinutes 内<br/>且账号不是 error？"}
  T -- 是 --> SF["skipped: fresh"]
  T -- 否 --> RUN["进入 provider lane"]
```

- 手动跳过：账号级持久字段 `provider_accounts.sync_paused`，账号表“跳过全量”复选框直接切换；单账号同步仍可强制执行。
- 认证阻断：同步失败时保存 `last_error_code` / `last_error_message` / `last_error_at`；`PROVIDER_AUTH` 对应 401/403，下一次全量刷新自动跳过。更新凭据、连接测试成功、成功同步或取消“跳过全量”会清空阻断。
- 新鲜度阈值：以最近一次成功列表同步 `lastListSyncAt` 判断；仅对非 `error` 账号生效，状态为 `error` 的账号即使最近同步过也强制重试。2026-12-15 起阈值保存在服务端 `settings` 的 `sync.skipFreshMinutes`（0–1440，默认 0），设置页与概览/账号页页头快捷输入共用同一份服务端设置；`PATCH /api/v1/settings` 保存后全设备生效。
- 按规则刷新请求省略 `skipFreshMinutes` 时由服务端读取已保存阈值；显式传 `skipFreshMinutes` 仍覆盖本次任务；`force=true` 时有效阈值固定为 `0`。有效阈值与 `force` 在任务启动时捕获并分别在 `SyncRun.skipFreshMinutes`、`SyncRun.force` 中回显；详见 [设置页面与全量刷新跳过阈值设计](settings-page.md) 与 [按注册商与指定账号刷新域名设计](sync-scope-selection.md)。
- 账号表“最后同步”显示 `lastListSyncAt` 相对时间，悬停显示精确同步/检查时间；域名表“最后同步”列显示 `lastSyncedAt` 相对时间与精确同步时间，悬停显示完整同步时间，可按最后同步排序；同步面板和账号展开明细保留 `lastListSyncAt` 与跳过原因。
- 跳过条项保留在结果内；全部跳过时任务仍以 `completed` 结束，面板显示“全部账号已跳过”，对 `paused` 以外的跳过项提供“刷新跳过项”按钮。

#### 概览全量刷新

- 概览页与账号页页头共用单一“选择同步范围…”按钮，打开范围弹层并调用与本页账号同步任务相同的 `start()`；弹层默认全选所有 live 账号，直接确认即全量刷新，也可按注册商分组或指定账号混合刷新，并显式选择是否强制同步；不再直接调用只重读本地数据的刷新，也不单独设置“全量刷新”按钮。
- 运行中按钮显示“刷新中 x/N”并禁用，页面下方复用 `SyncRunPanel` 显示 provider lane、阶段、域名级进度、耗时与取消；顶栏显示全局进度入口。
- 页头“跳过 N 分钟内已同步”输入框与账号页、设置页共用服务端设置；0 表示不跳过，单账号与重试强制同步。
- `SyncRunProvider` 在条项完成与任务终态时失效 `accounts/domains/stats`，概览统计、需要关注列表与“最后同步”自动更新，并保留已完成/部分失败/失败/已取消/全部跳过结果、失败重试与跳过项强制刷新入口。

#### 账号进入域名列表

- 账号表“域名数”列渲染为链接：数字 + 箭头，主色与可见 hover/focus，点击跳到 `/domains?accountId=<id>`；不增加操作列按钮。
- 域名页：
  - 修复 `hasFilters` 包含 `accountId`，确保 chip、清除全部与空态正确。
  - 当 `accountId` 存在时，在工具栏上方显示账号作用域条：账号标签、注册商、模式、连接状态、域名数与“返回账号列表 / 查看全部域名”入口。
  - 面包屑在该状态下显示“控制台 / 账号 / 账号名”，上级可点，当前页为账号域名列表。
  - 作用域通过 URL 保持，刷新与浏览器后退可恢复；账号筛选仍由服务端 `accountId` 条件处理。

### 同步任务状态与流程

任务终态由取消标记与条项结果决定：

| 条件 | 任务状态 |
| --- | --- |
| 存在运行中或排队项 | `running` |
| 取消标记为真且所有运行项结束 | `cancelled` |
| 无取消，全部条项成功 | `completed` |
| 无取消，部分失败且部分成功 | `partial` |
| 无取消，全部失败 | `failed` |

```mermaid
sequenceDiagram
  actor U as 用户
  participant UI as 账号页/全局状态
  participant API as SyncRun API
  participant M as SyncRunManager
  participant P as Provider
  U->>UI: 点击“同步全部”或单账号“同步”
  UI->>API: POST /sync-runs { accountIds? }
  API->>M: start()
  M-->>API: 运行中任务快照
  API-->>UI: 202 SyncRun
  loop 每秒轮询直到终态
    UI->>API: GET /sync-runs/current
    API-->>UI: 当前账号进度/已结束条项
  end
  M->>P: 按 provider lane 并发调用 listDomains/onProgress/onEvent
  P-->>M: 阶段、已处理/总数、当前域名、detail、stats、事件
  M->>M: 写入域名数据并更新条项状态
  U->>UI: 取消同步
  UI->>API: POST /sync-runs/:id/cancel
  API->>M: cancel()
  M->>P: abort signal
  UI->>UI: 终态刷新列表并提示成功/部分失败/失败/已取消/全部跳过
```

```mermaid
flowchart LR
  A["账号页域名数"] --> B["/domains?accountId=id"]
  B --> C["账号作用域条与面包屑"]
  C --> D["服务端分页筛选域名"]
  D --> E["清除筛选回到全部域名"]
  B --> F["返回账号列表"]
```

### API 契约补充

- `POST /api/v1/sync-runs`：请求 `{ "providerIds"?: ProviderId[], "accountIds"?: string[], "force"?: boolean, "skipFreshMinutes"?: number }`；范围都省略表示全部 live 账号并应用跳过资格（概览与账号页“全量刷新”）；`providerIds` 按注册商解析 live 账号，`accountIds` 显式指定账号，同时出现按并集去重；`force=true` 忽略跳过规则且有效阈值为 0，未传 `force` 时仅显式 `accountIds` 且无 `providerIds` 保持强制兼容语义；返回 `202` 与 `SyncRun`。
- `GET /api/v1/sync-runs/current`：返回 `{ "run": SyncRun | null }`；运行中或最近一次任务。
- `GET /api/v1/sync-runs/:id`：返回指定任务快照，不存在返回 `404 NOT_FOUND`。
- `POST /api/v1/sync-runs/:id/cancel`：请求取消任务，返回任务快照；不存在返回 `404 NOT_FOUND`。
- `SyncRun` 包含 `id`、`status`、`createdAt`、`startedAt`、`finishedAt`、`cancelRequested`、`force`、`skipFreshMinutes`、`summary`（含 `skipped`）、`lanes`、`items`。
- `SyncRunItem` 包含 `accountId`、`accountLabel`、`provider`、`status`、`skipReason`、`progress`（含 `detail`）、`stats`、`events`、`domainCount`、`removed`、`error`、`lastListSyncAt`、`startedAt`、`finishedAt`。
- `PATCH /api/v1/accounts/:id` 支持 `syncPaused`；`Account` 增加 `syncPaused`、`lastErrorCode`、`lastErrorMessage`、`lastErrorAt`。
- 错误码：`SYNC_RUN_ACTIVE` 409，`NO_SYNCABLE_ACCOUNTS` 422，`VALIDATION_ERROR` 400，`NOT_FOUND` 404。
- 进度阶段：`listing`、`details`、`saving`；`total` 未知时为 `null`，前端显示不确定进度与已处理数量。
- 跳过关系统：`paused`（手动跳过）、`auth_blocked`（401/403 认证失败）、`fresh`（新鲜度阈值内）；`force=true`、仅显式 `accountIds` 的兼容调用与单账号同步/重试强制忽略跳过资格。同步面板按 `run.force` 显示规则说明；范围弹层在强制关闭时预览跳过原因，开启时展示风险说明与原跳过规则分类计数；2026-12-19 起跳过原因筛选/排序/仅看已选由 [SPEC-0015](../specs/0015-account-sync-filters-bulk.md) 扩展。

### 失败与回退

- 单账号失败不影响其他账号；失败项保存错误消息，账号状态置为 `error`，并记录 `lastErrorCode` / `lastErrorMessage` / `lastErrorAt`；`PROVIDER_AUTH` 使后续全量刷新自动跳过，更新凭据、连接测试成功、取消跳过或成功同步可恢复。
- 服务重启丢失内存任务：前端重新进入时 `run` 为 `null`，不阻塞列表；域名数据保持上次已提交的完整事务结果。账号跳过、认证阻断和最后同步时间持久化在 SQLite，不随重启丢失。
- 取消中的条项不记为账号错误，不触发失败 toast 的“账号失败”语义。
- 数据库迁移：`0004_account_sync_eligibility.sql` 新增 `sync_paused`、`last_error_code`、`last_error_message`、`last_error_at`，均为增量可空/默认值列；旧数据库启动自动应用。
- 回退：前端停止调用同步任务 API 即可退回既有 `POST /accounts/:id/sync`；新增接口与共享 schema 均为增量，不修改既有同步接口响应。若回退代码，迁移列保留不影响旧版本读取。

### 验证结果

- 自动化：`pnpm check`、`pnpm build`、`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test` 通过；服务端同步任务集成测试覆盖 provider lane 并发（3 个 Spaceship + 1 个 Hostinger 同时运行）、阶段/明细进度、Hostinger 详情失败事件、新鲜度阈值全跳过与显式强制、手动暂停、401 自动阻断与恢复、取消、重复启动冲突、无效账号与不存在任务。
- 实际入口（`http://127.0.0.1:8765/`，密码与局域网模式）走查：
  - 升级后首次全量刷新：5 个 provider lane 槽位同时启动（Hostinger 1、OpenProvider 1、Spaceship 3），面板分组显示并发/运行/等待、Hostinger “读取详情 x/25 · 每条间隔 800ms · 当前域名”与统计；约 34 秒完成，13 成功、2 个 Spaceship 账号认证失败；成功账号刷新 661 个域名、移除 69 条陈旧记录，本地总数从 1,488 变为 1,469；结果面板保留按注册商汇总、失败事件与重试入口。
  - 展开账号明细：Hostinger 显示 1 页/1 次列表请求、25/25 详情、1 个仅列表、耗时 34 秒及“写入 26 条 / 同步完成”事件；失败账号显示开始同步与失败事件。
  - 设置“跳过最近 60 分钟内已同步”后再次全量刷新：不足 1 秒全部跳过，面板显示“全部账号已跳过”，跳过明细为 2 个认证失败自动跳过 + 13 个近期已同步；提供“刷新跳过项（15）”。
  - 账号表：CSNLIN、WLL077 状态显示“认证失败”，跳过全量复选框自动勾选并带“认证失败”标记；摘要条显示“2 跳过全量”；最后同步改为 `lastListSyncAt` 相对时间，悬停显示精确同步/检查时间。
  - 手动勾选 Ab002“跳过全量”后全量刷新：跳过明细为 1 个手动跳过 + 2 个认证失败自动跳过 + 12 个近期已同步，“刷新跳过项”只包含非手动跳过的 14 个；随后对 Ab002 点击单账号“同步”仍强制成功（51 个域名，约 1 秒），手动跳过状态保持；走查后已取消勾选并将阈值恢复为 0。
  - 基线功能回归：账号域名下钻、域名页账号作用域条/面包屑/chip/清除、顶栏同步进度与离开恢复仍可用。
- 已知边界：同步任务仍只保存在内存，重启丢失未完成任务；429 不自动重试；Hostinger 逐域名详情、NameSilo 每 IP 每秒 1 次与 Ultahost 每 API Key 每分钟 60 次仍是各注册商自身耗时下限（2026-12-26 优化后 Hostinger 默认 700ms 开始间隔、NameSilo 全局共享 1000ms 开始间隔、Ultahost 按 Key 1000ms 开始间隔且 lane 并发 8）；2026-12-26 实际入口只读强制全量同步实测 52/52 账号、2,084 域名、6 分 0.6 秒（优化前 10 分 18 秒）；移动端仅做结构适配，未逐步验收窄屏全状态。

