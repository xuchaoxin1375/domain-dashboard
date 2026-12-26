# 注册商同步节流与并发优化

- 状态：Implemented（2026-12-26 用户确认“全面优化”范围并实现；自动化、构建、实际入口只读全量强制同步验证通过）
- 日期：2026-12-26
- 关联：[SPEC-0045](../specs/0045-sync-rate-limit-optimization.md)、[账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)、[按注册商与指定账号刷新域名设计](sync-scope-selection.md)、[API 接入状态与限制](../provider-api-notes.md)

## 目标与问题

用户可感知的问题是：大多数注册商（例如 Spaceship）同步只需数秒，少数注册商（Ultahost、NameSilo）全量同步要数分钟到十分钟，且慢的注册商会拖住整个同步任务。

2026-12-26 最近一次全量同步（`data/domain-dashboard.sqlite` 的 `last_list_sync_at` 时间戳）实测：

| 注册商 | 账号 / 域名 | 实测耗时 | 当前请求模型 | 主要瓶颈 |
| --- | ---: | ---: | --- | --- |
| Spaceship | 25 / 887 | 约 5.3 秒 | 列表返回完整字段（1 页/账号） | 无（lane 并发 3） |
| OpenProvider | 8 / 425 | 约 24 秒 | 登录/列表/资料刷新，无逐域名详情 | lane 并发 1，账号串行 |
| Hostinger | 1 / 26 | 约 37 秒 | 1 次列表 + 25 个活跃域名详情 | `sleep(800ms)` 后再请求，实际约 1.4 秒/条 |
| NameSilo | 9 / 341 | 约 9 分 15 秒 | 9 次列表 + 341 个详情 = 350 次请求 | `sleep(1000ms)` + 响应耗时叠加，约 1.59 秒/条 |
| Ultahost | 8 / 395 | 约 10 分 18 秒 | 8 次列表 + 395 个详情 + 8 次资料刷新 = 411 次请求 | lane 并发 1、账号串行；`sleep(1000ms)` + 经代理响应耗时约 1.5 秒/条 |
| Wix | 1 / 10 | 约 1 秒 | 1 页列表（10 个域名） | 无 |

整体耗时约 10 分 18 秒，与 Ultahost（10 分 18 秒）和 NameSilo（9 分 15 秒）并行的时间一致。

根因有三类：

- **接口数据模型差异**：Spaceship、OpenProvider、Dynadot、Wix 的列表接口一次返回完整或大部分字段；Hostinger、NameSilo、Ultahost 的列表接口缺少 NS、锁定、隐私、自动续费等字段，必须逐域名拉详情，形成不可避免的 N+1 请求。
- **节流方式重复计入等待与响应耗时**：现有 `await sleep(interval)` 放在每次请求之前（包括第一条），实际请求周期 = 固定间隔 + 响应耗时。NameSilo 350 次请求按 1 秒/次理论只需约 350 秒，当前实测约 555 秒；Hostinger 26 次请求理论约 17–18 秒，当前约 37 秒。
- **并发设置未按限流粒度区分**：`PROVIDER_CONCURRENCY` 除 Spaceship 外全部为 1，且 `MAX_CONCURRENT_ACCOUNTS = 6`。Ultahost 限流是每 API Key 60 次/分钟，不同账号有独立额度却全部串行；OpenProvider 不同账号有独立凭据/token 也全部串行；NameSilo 限流是每 IP 每秒 1 次，是所有账号和账单/写入共享的全局约束，不能通过简单并发突破。

## 官方限流依据（2026-12-26 核对）

- NameSilo：官方说明自动化请求建议每 IP 每秒最多 1 次、同 IP 活跃连接不超过 5；`/apibatch` 只是自动化调用的入口 URI，不是多操作批处理协议，`listDomains` 不返回详情字段，单域名详情仍需逐域名 `getDomainInfo`（<https://www.namesilo.com/blog/en/api/namesilo-api-rate-limiting-avoiding-429-errors>、<https://www.namesilo.com/support/v2/articles/account-options/api-automated-batch>、<https://www.namesilo.com/api-reference>）。
- Ultahost：每个 API Key 每分钟 60 次调用，按 Key 独立计数，超额返回 HTTP 429 与 `retry_after`（<https://api.ultahost.com/>）。
- Hostinger：每用户每分钟 90 次请求，响应带 `RateLimit` / `X-RateLimit-*` 头，超额 429，重复触发 429 可能导致 IP 临时封禁（<https://docs.hostinger.com/api-reference/overview>）。
- Dynadot：Regular 档 1 线程、每秒约 1 次（60 次/分钟），按 API Key 限流（[Dynadot 真实接入](dynadot-live.md)）。
- Spaceship：每账号列表 300 次/300 秒、详情 5 次/120 秒，当前列表已含完整字段，不需要额外详情。

## 非目标

- 不增加 429 自动重试或退避重试；保留“限流/认证失败记录并通知、由用户手动重试”的既有语义，避免触发 NameSilo 批量政策风险、OpenProvider 相同参数封禁或 Hostinger IP 封禁。
- 不改变同步范围、跳过规则、认证失败阻断、强制同步语义与 `SyncRun` 持久化边界。
- 不引入“近期详情跳过/分层刷新”等改变数据新鲜度的策略；NameSilo 每次同步仍刷新全部域名详情。
- 不修改数据库表结构、共享 Zod schema、HTTP API 请求/响应字段或前端页面结构。
- 不新增设置页项或环境变量；保留既有 `HOSTINGER_DETAIL_DELAY_MS`、`NAMESILO_DETAIL_DELAY_MS`、`ULTAHOST_DETAIL_DELAY_MS`、`WIX_DETAIL_DELAY_MS`、`DYNADOT_DETAIL_DELAY_MS` 作为测试/运维覆盖。
- 不改变注册商字段映射、分页停止条件、错误码映射、NS 写入/回读与账号资料刷新范围。

## 关键决策

### 共享节流器（按限流粒度建立 key）

新增服务端进程内限流模块 `apps/server/src/providers/rate-limit.ts`，提供按 key 的串行节流队列：

- 同一 key 的请求按 FIFO 排队并串行执行，不并发跑多个请求。
- 第一条请求不额外等待；之后每条请求最早在“上一条请求开始时间 + 间隔”开始。如果上一条请求耗时超过间隔，则在上一条完成后再开始；如果耗时小于间隔，只补足剩余等待时间。请求开始时间间隔始终不小于配置间隔。
- 队列等待与进行中的请求都接受 `AbortSignal`：排队中取消立即拒绝，进行中的 fetch 由既有复合信号（请求超时 + 同步取消）中止。
- key 由“注册商 + 限流主体指纹”组成，指纹使用 `sha256` 截断，不存明文凭据，不写日志。
- 间隔读取各注册商现有 `*_DETAIL_DELAY_MS` 环境变量（默认值见下表），测试可设 `0`；所有状态只在进程内存，重启后清空。
- 限流器不改变错误处理；`429` 仍按原错误映射返回，不自动重试。

```mermaid
flowchart TB
  Run["SyncRun lane 调度"] --> A["各注册商适配器"]
  A --> Q["共享节流器 key 队列"]
  Q --> W["等待：max(0, 上次开始 + 间隔 - 现在)<br/>可被 AbortSignal 取消"]
  W --> R["发起请求（首个请求立即开始）"]
  R --> N["记录本次开始时间<br/>释放队列给下一个请求"]
  N --> Q
  R --> E["成功 / 429 / 认证 / 网络错误<br/>沿用既有映射，不自动重试"]
```

### 各注册商配置

| 注册商 | lane 并发 | 节流 key | 默认最小开始间隔 | 原因 |
| --- | ---: | --- | ---: | --- |
| Spaceship | 3（不变） | 不限流 | — | 列表已返回完整字段，每账号 1–2 页；当前约 5 秒 |
| Hostinger | 1（不变） | `hostinger:<sha256(token)>` | 700ms | 90 次/分钟/用户，700ms 约 85.7 次/分钟留余量；同用户多个 token 可能共享额度，lane 保持 1 避免叠加 |
| OpenProvider | 4（原 1） | 不限流 | — | 不同账号凭据/token 独立；每账号登录、列表、资料刷新共约 3 次请求；单账号仍串行分页 |
| NameSilo | 1（不变） | `namesilo:ip`（全局共享） | 1000ms | 每 IP 每秒最多 1 次；同步列表/详情、账单查询、NS 写入与回读共用同一队列，跨账号共享限额 |
| Ultahost | 8（原 1） | `ultahost:<sha256(apiKey)>` | 1000ms | 每个 API Key 60 次/分钟；1 秒开始间隔在任意 60 秒窗口内不超过 60 次；不同 Key 账号并行，同 Key 多账号共享队列；列表、详情、资料刷新与写入都纳入节流 |
| Dynadot | 3（原 1） | `dynadot:<sha256(apiKey)>` | 1000ms | 每 Key 约 60 次/分钟、单线程；不同 Key 账号可并行，同 Key 串行 |
| Wix | 1（不变） | `wix:<sha256(apiKey+accountId)>` | 1000ms | 官方未公布限流；分页间按开始时间间隔 1000ms，单页账号不受影响 |

- `MAX_CONCURRENT_ACCOUNTS` 从 6 提高到 24：各 lane 并发上限之和为 3 + 1 + 4 + 1 + 8 + 1 + 3 = 21，避免全局槽位先被快速 lane 占满，导致慢 lane 账号长时间排队。
- Ultahost 的 `get_profile` 资料刷新此前不等待节流，接入统一节流后会计入同一 Key 的 60 次/分钟配额，且排在最后一次详情之后。
- NameSilo 账单模块现有的局部串行队列并入 `namesilo:ip` 共享队列，避免账单查询与同步同时发生时突破每 IP 每秒 1 次。
- 各适配器移除循环内的 `await sleep(delay)`；请求包装层统一经节流器调用。
- 进度 `detail` 文案更新为反映实际节流语义（例如“按 1 秒/次全局节流”“按 API Key 1 秒/次节流”），不再写会造成误解的“每条间隔 … 后再请求”。

### 效果与实测（2026-12-26 实际入口只读强制全量同步）

| 注册商 | 优化前 | 优化后实测 | 说明 |
| --- | ---: | ---: | --- |
| Ultahost | 约 10 分 18 秒 | **52.48 秒** | 8 个账号按各自 API Key 并行；45 域名账号 47.6 秒，50 域名账号约 52.3–52.5 秒 |
| NameSilo | 约 9 分 15 秒 | **6 分 0.6 秒** | 350 次请求 × 1 秒起始间隔接近政策下限（350 秒），剩余为请求响应与写入开销 |
| Hostinger | 约 37 秒 | **21.46 秒** | 26 个详情 + 1 次列表 = 27 次请求，按 700ms 起始间隔节流 |
| OpenProvider | 约 24 秒 | **5.62 秒** | 8 个账号按 4 并发分两批完成 |
| Spaceship | 约 5.3 秒 | **6.48 秒** | 保持 3 并发；与优化前同量级，差异在网络波动内 |
| Wix | 约 1 秒 | **0.83 秒** | 单页列表 |
| 整体全量刷新 | 约 10 分 18 秒 | **6 分 0.6 秒（360.56 秒）** | 52/52 账号成功、刷新 2,084 域名、移除 0、无 warn/error 事件；瓶颈为 NameSilo，未改变数据新鲜度语义 |

完整证据与截图记录在仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/sync-opt-evidence-20261226/evidence.md`（含 `sync-in-progress.png`、`sync-completed.png` 与运行日志副本）。

## 失败与回滚

- 无数据库迁移和接口契约变更；代码回滚即可恢复原节流与并发配置，已同步域名数据不受影响。
- 如果实际运行触达 429 或注册商调整限流规则，可通过现有 `*_DETAIL_DELAY_MS` 环境变量即时调大间隔（不需要改代码），并保留不自动重试的行为。
- 取消同步时，排队中的请求立即拒绝、进行中的请求由既有 `AbortSignal` 中止，不把账号标记为错误；未完成账号保持上次已提交的域名缓存与连接状态。
- 详细字段失败降级、认证失败阻断、单账号失败不影响其他账号等语义保持不变。

## 验证方案

- 限流器单测：首请求无额外等待、串行队列相邻开始间隔不小于间隔（容差）、任务耗时超过间隔时下一请求不早于上一条开始 + 间隔、同 key 共享与不同 key 独立、等待中取消立即拒绝且不执行请求、环境变量为 0 时无等待。
- 各注册商 provider 测试：使用本地 HTTP fixture 记录请求开始时间，验证 Hostinger 700ms 默认/覆盖、NameSilo 共享 `namesilo:ip` 队列（含账单/写入/回读共享）、Ultahost 按 API Key 独立队列（资料刷新也节流）且多账号并行、Dynadot/Wix 页间按开始时间间隔且首页不等待；原字段/错误/分页/NS 回读断言保持通过。
- 同步任务测试：更新 lane 并发期望（OpenProvider 4、Ultahost 8、Dynadot 3、Spaceship 3、Hostinger/NameSilo/Wix 1），验证全局并发上限下 Ultahost 多账号同时运行、取消及时结束、429/认证/详情失败语义不变。
- 实际入口：`pnpm check`、`pnpm build` 通过；重启或确认服务加载新构建后，核对 `ops status` 运行模式未变、同步面板可显示进度文案；在用户现有账号上执行一次只读全量同步并记录各注册商实际耗时（不执行任何注册商写操作）。
