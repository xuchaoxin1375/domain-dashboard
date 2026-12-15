## 账号同步任务与账号域名入口设计

- 状态：Accepted，2026-12-15 已实现并在实际入口走查
- 日期：2026-12-15
- 关联：[API 契约](api-contract.md)、[重设计规格](console-redesign.md)、[设计令牌与组件规则](../../DESIGN.md)

### 背景与问题

- 概览页“刷新本地数据”原先只重取本地 SQLite，点击后没有 loading、禁用防重入、完成或失败反馈，看起来像按钮失效，也无法让用户了解注册商侧最新数据。
- 账号页“同步全部”原先由前端串行调用 `POST /accounts/:id/sync`，只显示顶部按钮里的 `done/total`：看不到当前账号、阶段、域名级进度、耗时和失败原因，离开页面进度消失，也无法取消。
- 15 个 live 账号串行全量同步约 1–2 分钟；其中 Hostinger 账号按域名逐个拉详情，单账号约 18–26 秒。
- 账号列表没有进入该账号域名列表的入口；域名页已支持 `accountId` 查询参数，但“是否存在筛选”的判断漏掉了 `accountId`，单独按账号筛选时 chip、清除入口和空态都出错。

### 目标

- 概览页“全量刷新”与账号页“全量刷新/同步”使用同一个服务端同步任务，拉取所有真实账号的最新域名列表；概览与账号页都显示同步进度/结果面板并自动刷新本地统计与列表。
- 明确区分本地读取与注册商同步：页面不再以只重读本地数据的按钮冒充刷新；本地数据在同步任务完成项到达、路由进入及写操作后自动更新。
- 账号同步改为服务端轻量同步任务：账号级有界并发、逐账号状态、可获得的域名级真实进度、耗时、取消、失败重试；离开页面或刷新浏览器后可以恢复当前任务。
- 账号表“域名数”列提供域名列表下钻链接，域名页提供账号作用域上下文与面包屑，保留服务端分页筛选与 URL 状态。

### 非目标

- 不做独立同步任务中心页面、定时同步或历史任务列表；只暴露当前/最近一次同步任务。
- 不改变既有 `POST /accounts/:id/sync`、创建账号时同步、导入时同步的同步接口语义。
- 不持久化同步任务到 SQLite；进程重启后未完成任务丢弃，已写入的域名数据保持一致，不出现半事务账号。
- 不做账号详情页；账号域名列表复用 `/domains?accountId=<id>`。
- 不伪造进度：无法计算总量时显示不确定进度与已获取数量，不生成假百分比。

### 关键决策

#### 同步任务模型

- 服务端进程内单飞任务：同一时间只运行一个同步任务；重复启动返回 `409 SYNC_RUN_ACTIVE` 并带当前任务 ID。
- 任务项按账号创建，异步执行；接口 `POST /api/v1/sync-runs` 立即返回 `202` 与任务快照。
- 并发上限：整体 3 个账号并发；按注册商隔离限流，Hostinger 与 OpenProvider 各最多 1 个并发，Spaceship 最多 3 个并发，避免同一 Hostinger 用户多个 Token 共享 90 次/分钟限制被叠加打满。
- 进度来源：
  - `Spaceship`：分页列表，首屏获得总数后按已处理域名数上报。
  - `Hostinger`：先取全量列表，再逐个读取活跃域名详情；上报当前域名与 `processed/total`。
  - `OpenProvider`：分页列表，获得总数后按已处理域名数上报。
  - 所有 provider 完成后进入 `saving` 阶段，写入本地 SQLite。
- 取消：`POST /api/v1/sync-runs/:id/cancel` 设置取消标记并中止信号；任务停止调度排队项，正在运行的 provider 循环与请求协作式停止；被取消的账号不标记为连接错误。
- 恢复：`GET /api/v1/sync-runs/current` 返回运行中任务或最近一次已结束任务；前端每 1 秒轮询运行中任务，终态停止轮询。页面刷新、路由切换后重新拉取即可恢复显示。
- 前端全局 `SyncRunProvider` 管理当前任务查询、启动/取消、条项完成时局部失效 `accounts/domains/stats`，终态时保留失败明细并给出汇总 toast；顶栏在任务运行时显示紧凑进度入口。
- 注册商请求接受取消信号：`AbortSignal` 与单次请求超时合并，取消时在分页循环、Hostinger 详情节流等待和进行中的 fetch 处协作式停止；取消不把账号标记为错误，也不覆盖上次连接状态。

#### 概览全量刷新

- 概览页主按钮“全量刷新”调用与本页账号同步任务相同的 `start()`（省略 `accountIds` 即全部 live 账号），不再直接调用只重读本地数据的刷新。
- 运行中按钮显示“刷新中 x/N”并禁用，页面下方复用 `SyncRunPanel` 显示当前账号、阶段、域名级进度、耗时与取消；顶栏显示全局进度入口。
- `SyncRunProvider` 在条项完成与任务终态时失效 `accounts/domains/stats`，概览统计、需要关注列表与“最后检查”自动更新，并保留已完成/部分失败/失败/已取消结果与重试失败项入口。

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
  M->>P: 有界并发调用 listDomains/onProgress
  P-->>M: 阶段、已处理/总数、当前域名
  M->>M: 写入域名数据并更新条项状态
  U->>UI: 取消同步
  UI->>API: POST /sync-runs/:id/cancel
  API->>M: cancel()
  M->>P: abort signal
  UI->>UI: 终态刷新列表并提示成功/部分失败/失败/已取消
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

- `POST /api/v1/sync-runs`：请求 `{ "accountIds"?: string[] }`；省略表示同步全部 live 账号（概览与账号页“全量刷新”使用此方式）；返回 `202` 与 `SyncRun`。
- `GET /api/v1/sync-runs/current`：返回 `{ "run": SyncRun | null }`；运行中或最近一次任务。
- `GET /api/v1/sync-runs/:id`：返回指定任务快照，不存在返回 `404 NOT_FOUND`。
- `POST /api/v1/sync-runs/:id/cancel`：请求取消任务，返回任务快照；不存在返回 `404 NOT_FOUND`。
- `SyncRun` 包含 `id`、`status`、`createdAt`、`startedAt`、`finishedAt`、`cancelRequested`、`summary`、`items`。
- `SyncRunItem` 包含 `accountId`、`accountLabel`、`provider`、`status`、`progress`、`domainCount`、`removed`、`error`、`startedAt`、`finishedAt`。
- 错误码：`SYNC_RUN_ACTIVE` 409，`NO_SYNCABLE_ACCOUNTS` 422，`VALIDATION_ERROR` 400，`NOT_FOUND` 404。
- 进度阶段：`listing`、`details`、`saving`；`total` 未知时为 `null`，前端显示不确定进度与已处理数量。

### 失败与回退

- 单账号失败不影响其他账号；失败项保存错误消息，账号状态由既有同步逻辑置为 `error`。
- 服务重启丢失内存任务：前端重新进入时 `run` 为 `null`，不阻塞列表；域名数据保持上次已提交的完整事务结果。
- 取消中的条项不记为账号错误，不触发失败 toast 的“账号失败”语义。
- 回退：前端停止调用同步任务 API 即可退回既有 `POST /accounts/:id/sync`；新增接口与共享 schema 均为增量，不修改既有同步接口响应。

### 验证结果

- 自动化：`pnpm build`、`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test` 通过；服务端新增同步任务集成测试覆盖全量启动、进度、部分失败、全部失败、取消、重复启动冲突、无效账号与不存在任务。
- 实际入口（`http://127.0.0.1:8765/`，密码与局域网模式）走查：概览“全量刷新”实际拉取全部 15 个 live 账号，3 个账号并发启动；20 秒时 14 个账号已结束（12 成功、2 个 Spaceship 账号因凭据/权限被拒绝），Hostinger 继续显示“读取域名详情 x/26 · 当前域名”，约 36 秒后完成；概览总域名由 1,464 更新为 1,488，账号与统计自动刷新，结果面板显示“部分完成”并保留失败项与重试入口。账号表域名数列链接、域名页账号作用域条/面包屑/chip/清除全部/0 域名空态；单账号 Hostinger 同步显示域名级进度并可取消，取消后账号保持正常；Spaceship 单账号同步完成出现结果面板与 toast；离开到概览时顶栏持续显示“同步中 x/N”并可恢复面板。
- 真实全量 15 账号本轮实测约 36 秒完成（含 2 个账号认证失败）；移动端仅做结构适配，未逐步验收窄屏全状态。

