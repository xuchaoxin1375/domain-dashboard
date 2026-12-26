## SPEC-0045 注册商同步节流与并发优化

- 状态：Implemented（2026-12-26 实现并验证：AC-01–AC-08 全部 VERIFIED；实际入口只读强制全量同步 52/52 成功、2,084 域名、6 分 0.6 秒；用户已验收通过并提交）
- 日期：2026-12-26
- 关联：[设计说明](../design/sync-rate-limit-optimization.md)、[账号同步任务与账号域名入口设计](../design/sync-runs-and-account-domains.md)、[API 接入状态与限制](../provider-api-notes.md)

### 目标与用户结果

- 目标：在不改变数据新鲜度语义、不违反注册商限流规则、不引入 429 自动重试的前提下，降低多注册商全量/范围同步的端到端耗时，尤其是 Ultahost、NameSilo、Hostinger 与 OpenProvider。
- 用户/角色：持有多个注册商账号的本地单用户域名管理员，在概览页/账号页选择同步范围并触发同步任务。
- 成功结果：同步进度中 Ultahost 多账号并行、不再因 lane 并发 1 全串行；NameSilo 按每 IP 每秒 1 次共享节流且不再叠加固定等待与响应耗时；Hostinger 按 90 次/分钟额度保守节流；OpenProvider 账号并行；整体全量同步由约 10 分 18 秒降到约 6 分钟（以 2026-12-26 账号/域名规模与实测为准）。

### 范围

- 包含：
  - 新增进程内共享节流模块 `apps/server/src/providers/rate-limit.ts`：按 key 的 FIFO 串行队列、按请求开始时间计算最小间隔、首请求不额外等待、等待与请求支持 `AbortSignal` 取消、凭证 key 仅保存哈希。
  - 名称服务器/同步配置：`PROVIDER_CONCURRENCY` 调整为 Spaceship 3、Hostinger 1、OpenProvider 4、NameSilo 1、Ultahost 8、Wix 1、Dynadot 3；`MAX_CONCURRENT_ACCOUNTS` 提高到 24。
  - Hostinger、NameSilo、Ultahost、Dynadot、Wix 接入共享节流器并移除循环内 sleep；NameSilo 同步/账单/写入/回读共享 `namesilo:ip`；Ultahost 列表/详情/资料刷新/写入按 API Key 共享队列；Hostinger 默认间隔 800ms 调整为 700ms。
  - 同步进度 `detail` 文案与实际节流语义一致。
  - 更新 `docs/provider-api-notes.md`、相关设计文档、`README.md`、Spec 清单与验证证据。
- 不包含：
  - 429 自动重试/退避重试；NameSilo 超过每 IP 每秒 1 次的并发或分层/增量刷新；跳过近期详情等改变新鲜度语义的策略。
  - 数据库迁移、共享 API schema/HTTP 契约字段变更、前端页面结构或设置项变更。
  - 新增环境变量；只保留既有 `*_DETAIL_DELAY_MS` 作为测试/运维覆盖。
  - 修改注册商字段映射、分页停止条件、错误码映射、NS 写入/回读语义或账号资料刷新字段范围。
- 后续阶段：无；NameSilo 若要突破约 5 分 50 秒的政策下限，需另行确认新鲜度折中策略并立新规格。
- 支持范围：现有 Windows 11 + Node 24.x + pnpm 12.x 运行矩阵与全部已接入 live 注册商；Mock 账号行为不变。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 同一节流 key 的请求串行执行；第一条请求不额外等待；相邻请求开始时间间隔不小于配置间隔（默认：Hostinger 700ms、NameSilo 1000ms、Ultahost 1000ms、Dynadot 1000ms、Wix 1000ms）。
  - NameSilo 所有 API 请求（同步列表/详情、账单查询、NS 写入与回读、连接测试）共享进程级 `namesilo:ip` 队列，遵守每 IP 每秒最多 1 次。
  - Ultahost 同一 API Key 的所有请求（列表、详情、`get_profile`、写入）共享队列，不同 API Key 账号可并行，任意 60 秒窗口不超过 60 次。
  - 等待与请求均可被同步取消信号中止；取消不记账号错误、不写 `lastError*`。
  - 429 不自动重试；认证失败、限流、服务端/网络错误、详情降级与 NS 回读语义保持现状。
  - `SyncRun.lanes[].concurrency` 与实际并发配置一致；进度文案不声称不存在的等待。
  - 节流 key 不含明文凭据，不写日志；不新增数据库写入或凭据暴露面。
- 错误与恢复：同步失败保留旧域名缓存并置账号状态，规则与现状一致；取消后未完成账号保持上次已提交数据；环境变量可调大间隔以应对注册商限流变化，回滚代码恢复原配置。
- 质量目标：2026-12-26 本机数据规模下（Spaceship 25/887、OpenProvider 8/425、Hostinger 1/26、NameSilo 9/341、Ultahost 8/395、Wix 1/10）全量强制同步预计约 6 分钟；Ultahost 从约 10 分 18 秒降至约 1 分钟，NameSilo 从约 9 分 15 秒降至约 5 分 50 秒，Hostinger 从约 37 秒降至约 18–19 秒，OpenProvider 从约 24 秒降至约 6–9 秒；以实际入口真实只读同步计时为最终证据。
- 正确结果依据：
  - NameSilo 官方限流指南（<https://www.namesilo.com/blog/en/api/namesilo-api-rate-limiting-avoiding-429-errors>）、自动化批量政策（<https://www.namesilo.com/support/v2/articles/account-options/api-automated-batch>）与 API 参考（<https://www.namesilo.com/api-reference>）。
  - Ultahost 官方 API 文档限流章节（<https://api.ultahost.com/>）：每个 API Key 每分钟 60 次。
  - Hostinger 官方 API 文档（<https://docs.hostinger.com/api-reference/overview>）：每用户 90 次/分钟，响应含 RateLimit 头，重复 429 可能导致 IP 临时封禁。
  - 2026-12-26 本机 `data/domain-dashboard.sqlite` 的 `last_list_sync_at` 实测耗时与代码中的现有 sleep/并发配置。
  - 本规格的并发与节流数值为设计约定，验收通过本地 fixture 记录请求时间戳与真实入口只读同步计时证明。

### 验收条件

- AC-01 [MUST]：Given 共享节流模块与任一受控 key，When 连续排队多个请求且配置间隔为 D，Then 第 1 个请求立即开始，之后每个请求的开始时间不早于上一个请求开始时间 + D；若上一个请求耗时超过 D 则在上一个完成后立即开始；同一 key 内任意时刻最多 1 个请求在执行；不同 key 可并行互不阻塞；D 可被对应 `*_DETAIL_DELAY_MS` 覆盖且设 0 时不等待。
- AC-02 [MUST]：Given 正在排队等待或正在请求的任务，When 触发取消（AbortSignal aborted），Then 排队中的任务立即拒绝且不发出请求，进行中的请求被中止；取消不被记录为账号错误，且不继续发出后续详情请求。
- AC-03 [MUST]：Given 多个 NameSilo 账号参与同步，且同时可能有账单查询或 NS 写入/回读，When 发起任意 NameSilo API 请求，Then 全部经过同一进程级 `namesilo:ip` 串行节流队列，任意相邻请求开始时间间隔不小于 `NAMESILO_DETAIL_DELAY_MS`（默认 1000ms）；首个列表请求无额外 1 秒等待；不出现同一秒多个请求（含资料/账单/回读）；429 仍映射 `PROVIDER_RATE_LIMITED` 且不自动重试。
- AC-04 [MUST]：Given 多个 Ultahost 账号（不同 API Key）与可能共享同一 API Key 的账号，When 运行同步任务，Then Ultahost lane 并发为 8，不同 API Key 账号可同时执行；同一 API Key 的列表、详情、`get_profile`、写入请求共享一个 `ultahost:<sha256(apiKey)>` 队列且相邻开始间隔不小于 `ULTAHOST_DETAIL_DELAY_MS`（默认 1000ms）；列表与详情首请求不额外等待；资料刷新不绕过节流；同一 60 秒窗口内单 Key 请求不超过 60 次；429 不自动重试。
- AC-05 [MUST]：Given Hostinger 同步与 Dynadot/Wix 分页同步，When 发出详情/分页请求，Then Hostinger 请求按 `hostinger:<sha256(token)>` 队列节流且默认 `HOSTINGER_DETAIL_DELAY_MS=700`（约 85.7 次/分钟，低于 90 次/分钟上限），首条详情不额外等待，`detail` 文案反映新节流；Dynadot 按 `dynadot:<sha256(apiKey)>` 队列、Wix 按 `wix:<sha256(apiKey+accountId)>` 队列按开始时间间隔默认 1000ms 节流且首请求不等待；原有字段映射、分页停止条件、错误映射与 NS 回读语义不变。
- AC-06 [MUST]：Given 全部注册商同步任务，When 查看 `PROVIDER_CONCURRENCY`、`MAX_CONCURRENT_ACCOUNTS`、`SyncRun.lanes` 与前端面板，Then Spaceship 3、Hostinger 1、OpenProvider 4、NameSilo 1、Ultahost 8、Wix 1、Dynadot 3 与全局上限 24 生效；`SyncRun.lanes[].concurrency` 与实际一致；OpenProvider 不同账号按 4 并发运行且每账号分页仍串行；进度 `detail` 不含误导性等待描述；不新增或修改数据库表、共享 Zod schema/HTTP API 响应字段与前端页面结构。
- AC-07 [MUST]：Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 类型检查、lint、shared/server/desktop/web/scripts 测试与首屏预算通过（若 `pnpm check` 被仓库既有未跟踪文件阻断，记录真实失败项与本次改动范围的无错误结果，不删除用户文件）；新增/更新测试覆盖共享节流、取消、各注册商请求开始时间、lane 并发与错误语义，既有测试全部通过。
- AC-08 [MUST]：Given 新构建完成，When 在实际入口（保持原运行模式与数据目录）加载最新构建并执行一次只读全量强制同步（不写入任何注册商），Then `ops status` 显示运行模式未变且 `buildChanged=false`，同步面板与接口显示新的 lane 并发与进度文案，实测各注册商耗时较优化前明显下降且无 429/认证/详情失败异常；更新 `docs/provider-api-notes.md`、相关设计文档、README 文档索引与规格清单，使文档的节流/并发描述与实现一致；真实计时与日志证据记录在仓库外证据目录并在 RTM 引用。

### 风险与恢复边界

- 影响面：服务端共享节流模块、全部已接入 live 注册商适配器、`SyncRunManager` 调度与并发配置、同步进度文案、文档与测试；不涉及数据库、权限、前端结构。
- 风险等级：L2（涉及外部 API 限流与并发，但仅调整请求节奏/并发且不新增写操作；通过按官方限流粒度设保守间隔、保留环境变量覆盖、不自动重试与 fixture 时间戳测试收敛；真实同步验证使用只读 GET）。
- 恢复边界：无数据库迁移；回滚代码即可恢复原节流/并发；环境变量可即时调大间隔；进程重启清空队列状态；失败账号保留旧域名缓存与错误语义。

### 设计说明

实现机制、各注册商限流矩阵、Mermaid 机制图、预计效果与验证方案见 [注册商同步节流与并发优化](../design/sync-rate-limit-optimization.md)。

### 任务

- T-01：共享节流模块与单元测试。
  - AC：AC-01、AC-02
  - 依赖：无
  - 范围：`apps/server/src/providers/rate-limit.ts`、`apps/server/test/rate-limit.test.ts`；不碰 provider 业务逻辑
  - 完成：FIFO 按 key 串行、开始时间间隔、首请求立即、不同 key 并行、AbortSignal 取消等待与任务、间隔为 0 无等待的测试通过
  - 验证：`pnpm --filter @domain-dashboard/server test -- rate-limit`
  - 证据：E1（`rate-limit.test.ts` 7 项通过）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：各注册商与同步调度接入新节流/并发策略。
  - AC：AC-02、AC-03、AC-04、AC-05、AC-06
  - 依赖：T-01
  - 范围：`apps/server/src/providers/{hostinger,namesilo,ultahost,dynadot,wix}/`、`apps/server/src/accounts/sync-runs.ts`、相关 provider/sync 测试；不碰账单业务字段与 NS 业务规则
  - 完成：NameSilo 全局共享队列含账单/写入/回读；Ultahost API Key 队列含资料刷新、多账号并行；Hostinger 700ms；Dynadot/Wix 起始间隔；lane 并发与全局上限更新；进度文案更新；相关测试通过
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：E1（provider 节流/并行/默认间隔/共享队列测试与全量 server 测试通过）；E3（实际入口 lane 并发与进度文案）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档、构建、实际入口与真实只读同步计时验证。
  - AC：AC-07、AC-08
  - 依赖：T-02
  - 范围：`docs/provider-api-notes.md`、`docs/design/sync-rate-limit-optimization.md`、相关设计文档、`README.md`、`docs/specs/README.md`、`docs/specs/0045-sync-rate-limit-optimization.md`；实际入口与证据目录
  - 完成：`pnpm check`/`pnpm build` 结果记录、实际入口加载新构建、只读全量同步实测与文档回写
  - 验证：`pnpm check`、`pnpm build`、`pnpm ops status --json`、实际入口同步计时与日志检查
  - 证据：E2（build/首屏预算、typecheck/test）；E3（实际入口、只读同步计时、日志/控制台）；E4（文档回写与 `pnpm check` 既有未跟踪 prototype 文件阻断说明）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：`pnpm check` 的 lint 阶段被既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条错误阻断（非本次改动，不删除用户文件）；typecheck/test/build 与改动文件 Biome 均通过

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 设计说明共享节流器约定；官方限流间隔 | `apps/server/src/providers/rate-limit.ts` | test | E1（`rate-limit.test.ts`：首请求立即、开始间隔、慢任务串行、不同 key 并行、身份哈希、0/非法间隔、默认 700/1000） | PASS |
| AC-02 | 现有同步取消语义；设计说明取消约束 | `rate-limit.ts`、provider 调用、`sync-runs.ts` | test | E1（排队中取消立即拒绝且不执行、运行中取消拒绝并保持队列串行；provider 接收 AbortSignal） | PASS |
| AC-03 | NameSilo 官方每 IP 每秒 1 次与 /apibatch 说明 | `providers/namesilo/api.ts`、`namesilo.ts`、`billing.ts` | test/manual | E1（`namesilo-provider.test.ts` 间隔与同步/账单共享全局队列、`namesilo-billing.test.ts`；全量 server 测试）；E3（NameSilo 实际 350 请求约 360.6 秒，无 429） | PASS |
| AC-04 | Ultahost 官方每 API Key 60 次/分钟 | `providers/ultahost/api.ts`、`ultahost.ts`、`sync-runs.ts` | test/manual | E1（`ultahost-provider.test.ts` 同 Key 间隔与不同 Key 并行）；E3（8 个 Ultahost 账号并行，52.5 秒全部完成，无 429） | PASS |
| AC-05 | Hostinger 90 次/分钟；Dynadot Regular 60 次/分钟；Wix 既有保守间隔 | `providers/hostinger/`、`providers/dynadot/`、`providers/wix/` | test/manual | E1（`hostinger-provider.test.ts` 700ms 默认与间隔；`rate-limit.test.ts` 默认间隔；dynadot/wix 既有测试通过）；E3（Hostinger 21.46 秒，进度文案为“按 700ms 间隔节流”） | PASS |
| AC-06 | 设计说明并发矩阵；现有 SyncRun 契约 | `sync-runs.ts`、各 provider、相关测试 | test/manual | E1（全量 server/desktop/web 测试）；E3（运行中接口 lane 并发为 3/1/4/1/8/1，界面显示 NameSilo 1 并发、Ultahost 8 并发及新进度文案；无 schema/DB/前端结构变更） | PASS |
| AC-07 | 项目交付门禁 | 全量测试与构建 | test/build | E2（`pnpm test` 全通过、`pnpm typecheck` 通过、`pnpm build` 首屏预算通过；`pnpm check` 的 lint 阶段被既有未跟踪 `prototype/filter-popover-draft.html` 8 条错误阻断，改动范围 Biome 无 error）；详见 E4 | PASS（`pnpm check` 外部阻断已记录） |
| AC-08 | 实际入口验证要求；实测基线 | 文档、实际入口与证据目录 | manual | E3（实际入口 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`、`buildChanged=false`；只读强制全量同步 52/52 成功、2,084 域名、6 分 0.6 秒、无事件异常、控制台 0 错误、服务端日志无 warn/error/4xx/5xx；截图与日志副本）；E4（文档回写） | PASS |

### 规格变更记录

- 2026-12-26：新建 SPEC-0045 与设计说明，记录 2026-12-26 全量同步实测基线与“全面优化”确认范围；待规格确认后进入实现。
- 2026-12-26：用户确认“全面优化”并确认规格；实现共享节流器、各注册商接入、并发矩阵与测试/文档；完成自动化、构建与实际入口只读强制全量同步验证（10 分 18 秒 → 6 分 0.6 秒，52/52 成功），状态更新为 Implemented；用户验收通过后按仓库规则提交。

### 验证证据

- E1（自动化，2026-12-26）：`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0（shared 14 文件/77；server 70 文件/513 通过 + 2 跳过；desktop 5/21；web 29/148；ops 30；package-windows 5；package-electron 6）。新增 `rate-limit.test.ts` 7 项；更新 `namesilo-provider.test.ts`（开始间隔、同步/账单共享 `namesilo:ip` 队列）、`hostinger-provider.test.ts`（40ms 间隔与 700ms 默认）、`ultahost-provider.test.ts`（同 Key 间隔、不同 Key 并行）。改动范围 `pnpm exec biome check ... --diagnostic-level=error` 退出 0。
- E2（构建，2026-12-26）：`pnpm build` 退出码 0；首屏预算通过（`assets/index-Dl_WzuLI.js` 372.20 kB minified / 114.58 kB gzip）。
- E3（实际入口，2026-12-26）：`node scripts/ops.mjs status --json` 显示 `running=true`、`status=ok`、`database=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`startedAt=2026-12-26T06:53:04.863Z`、`buildChanged=false`；通过隐藏启动器重启（PID 39300，无可见窗口）。概览页“选择同步范围…”勾选“强制同步所选账号”提交 52 个账号：Run `beae88e6-8a08-4c69-8ce9-9e4fe9340c0c`，`2026-12-26T06:54:36.981Z` 开始、`07:00:37.540Z` 完成，总耗时 **360.559 秒（6 分 0.6 秒）**，`summary.succeeded=52/52`、失败/跳过/取消为 0、刷新 2,084 个域名、移除 0、无 warn/error 事件。各注册商：Hostinger 21.46 秒、NameSilo 360.55 秒、OpenProvider 5.62 秒、Spaceship 6.48 秒、Ultahost 52.48 秒、Wix 0.83 秒。运行中接口 lane 并发为 spaceship 3、hostinger 1、openprovider 4、namesilo 1、ultahost 8、wix 1；DOM 进度文案显示“按 700ms 间隔节流”“全局按 1000ms 间隔节流”“按 API Key 每 1000ms 节流”；完成后 UI 显示“成功 52 · 共 52 个账号 · 成功账号刷新 2,084 个域名 · 耗时 6 分 1 秒”；浏览器控制台捕获 0 条错误/警告，服务端日志无 warn/error 与 4xx/5xx；`ops status` 复核运行模式未变且 `buildChanged=false`，进程无可见控制台窗口。截图与日志副本存于 `C:/Users/Administrator/AppData/Local/Temp/opencode/sync-opt-evidence-20261226/`（`evidence.md`、`sync-in-progress.png`、`sync-completed.png`、`server-sync-run.out.log`、`server-sync-run.err.log`）。
- E4（文档与检查说明，2026-12-26）：已回写 `docs/provider-api-notes.md`、`README.md`、`docs/design/{sync-rate-limit-optimization,hostinger-live,namesilo-live,namesilo-billing,ultahost-live,dynadot-live,sync-runs-and-account-domains,api-contract}.md`、`.env.example`、`docs/specs/{README,0007,0008,0011,0012,0041,0045}.md`。`pnpm check` 在 `biome check .` 阶段退出 1，8 条 error 全部来自既有未跟踪文件 `prototype/filter-popover-draft.html`（7 条 `useValidAnchor`、1 条 `useAriaPropsSupportedByRole`）；本次未删除或修改该用户文件，其余 typecheck/test/build 与改动文件检查均通过。
