## SPEC-0018 名称服务器批次执行反馈与故障处理改进

- 状态：Accepted(2026-12-20 用户确认按评审清单开始落实)
- 日期：2026-12-20
- 关联：[名称服务器批量执行与服务端批次历史](../design/nameserver-batch-execution.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：缩短限流/认证失败后的等待与无效写入；让用户在等待期间看清当前对象、当前批进度、耗时、预计剩余与数据新鲜度；让暂停、继续与重试的后果没有歧义；让连接中断和长耗时不再表现为"页面卡死"。
- 用户/角色：在本地控制台批量修改名称服务器的单用户；在真实注册商账号上执行长清单时，需要判断任务是否在推进、失败后下一步做什么。
- 成功结果：
  - 当前批遇到首个限流或认证错误即停止后续写入并暂停批次，剩余域名显示为未执行；
  - 执行页显示当前处理域名、当前批已完成数、已用时间、按当前速度估算的剩余时间、上次成功更新时间；
  - 轮询失败显示可见提示与重试入口，不静默展示旧进度；
  - 暂停横幅明确"继续剩余批次"从哪一批开始、未成功项如何重试；`apply_failed` 提供正确动作而非无效的"重试推进"；
  - 批次历史反映当前批的实时进度，并区分"执行中"与"当前批已完成、等待打开详情页继续"。

### 范围

- 包含：名称服务器操作项新增 `skipped` 状态与汇总 `skipped` 计数；`processOperation` 限流/认证提前中止；批次详情与列表 API 增加当前批实时字段；批次详情页、批次历史页与向导的错误文案/反馈/进度展示；相关共享函数、服务端与前端测试。
- 不包含：自动重试限流项；服务端后台自动逐批执行；批次表结构或迁移；注册商写入节流参数调整；新进程/新路由。
- 支持范围：现有浏览器端控制台与 Electron 共用页面；Mock 与 live 账号均适用。

### 约束与正确结果依据

- 状态/数据不变量：
  - `OperationItemStatus` 增加 `skipped`；`OperationSummary` 增加 `skipped`，默认值 0 兼容旧数据；`total` 仍为该 operation 的域名项总数。
  - 批次 `processedDomains` 只统计尝试过的项（`succeeded + failed + unknown`），未执行项计入"未执行"，不虚增进度。
  - 首个 `PROVIDER_RATE_LIMITED` 或 `PROVIDER_AUTH` 后不再调用后续域名写入；剩余 `queued` / `running` 项置为 `skipped`，记录可读错误信息。
  - 批次列表当前批字段 `currentOperationStatus`、`currentSummary` 由服务端从当前 operation 计算；无当前 operation 时为 `null`。
- 错误与恢复：
  - `advance` 返回 `BATCH_APPLY_FAILED` 时前端重新拉取详情并显示暂停横幅与"继续剩余批次"，不显示会再次 409 的"重试推进"。
  - "继续剩余批次"仍从下一批开始；暂停横幅明确未成功项不会随继续自动重试，用户通过"重试未成功项"带入向导补跑。
  - `skipped` 项纳入"重试未成功项"和结果筛选；暂停/终止汇总不把未执行项显示为失败或未知。
- 质量目标：Mock 走查 120 域名 3 批；限流提前中止在单元/集成测试中证明只发起 1 次写入调用；不引入新的轮询频率。
- 正确结果依据：用户评审结论与本规格 AC；注册商错误码沿用现有适配器 `PROVIDER_RATE_LIMITED` / `PROVIDER_AUTH` 契约。

### 验收条件

- AC-01 [MUST] Given 一批 50 个域名执行写入，When 第 1 个域名返回 `PROVIDER_RATE_LIMITED` 或 `PROVIDER_AUTH`，Then 后续域名不再调用注册商写入，operation 立即到终态，第 1 项为 `failed`，其余 49 项为 `skipped`，批次归档后为 `paused` 且 `pauseCode` 正确。
- AC-02 [MUST] Given 批次含 `skipped` 项，When 显示进度、暂停汇总、终止汇总或批次表格，Then 已处理只含尝试项，`skipped` 项计入未执行类展示，不被显示为失败/未知，也不让进度跳到 100%。
- AC-03 [MUST] Given 批次暂停且本批存在失败/未知/未执行项，When 用户查看暂停横幅，Then 明确继续剩余批次从第几批开始、剩余批数，以及未成功项数量与"重试未成功项"入口；认证暂停提供账号页入口。
- AC-04 [MUST] Given 批次为 `paused`（`apply_failed`），When 详情页收到 `409 BATCH_APPLY_FAILED`，Then 重新拉取详情并展示暂停横幅与"继续剩余批次"，不显示重新调用 `advance` 的"重试推进"。
- AC-05 [MUST] Given 批次执行中，When 页面展示执行进度，Then 显示当前处理域名、当前批已完成/总数、已用时间、至少 2 个已尝试项后的预计剩余时间、上次成功更新时间；轮询失败时显示过期警告与重试按钮。
- AC-06 [MUST] Given 批次 `running` 且当前 operation 已完成但尚未归档或尚未创建下一批，When 查看批次历史，Then 行内提示"当前批已完成，等待打开详情页继续"，进度使用当前批实时结果，不显示为持续推进。
- AC-07 [MUST] Given 当前 operation 已运行超过 15 分钟，When 详情页仍活跃，Then 显示"任务可能仍在服务端执行"的提示与刷新入口，不静默冻结。
- AC-08 [MUST] Given 任意批次错误码（英文或中文消息），When 前端展示错误，Then 已知批次错误码显示统一中文可行动文案，不再出现原始英文后台消息。
- AC-09 [MUST] Given 现有测试与新增测试，When 运行 `pnpm check` 与 `pnpm build`，Then 全部通过；界面改动在 127.0.0.1:8765 实际入口走查并记录结果。

### 风险与恢复边界

- 影响面：共享 schema/类型、服务端名称服务器操作与批次服务、批次详情页/历史页/向导、API 契约文档与设计文档。
- 风险等级：L2（核心写入路径与持久化汇总语义变化，但无表结构迁移、可回滚代码）。
- 恢复边界：回滚代码即可；旧 SQLite `summary_json` 缺少 `skipped` 时按 0 处理，不修改既有历史记录。

### 设计说明

见 [名称服务器批量执行与服务端批次历史](../design/nameserver-batch-execution.md) 的"执行反馈改进"章节；参考实现与复用清单：

- 参考实现：`apps/web/src/pages/NameserverBatchPage.tsx` 现有批次/结果表与进度卡、`apps/web/src/pages/NameserverBatchesPage.tsx` 历史表。
- 复用共享原语：`.data-table`、`.progress`、`.callout`、`.alert`、`.inline-error`、`BatchStatusBadge`、`.result-state`、`formatDuration`/`formatDateTime`、`Icon`，不新增表格组件或私有表格样式；`.result-state.skipped` 为共享结果状态的中性变体。
- 差异：结果筛选增加"未执行"；进度卡增加实时活动行与陈旧连接提示；历史表进度改为当前批实时值并增加等待继续提示；未调整列宽持久化协议。

### 任务

- T-01：共享操作项与汇总支持 `skipped`，限流/认证在批次内提前中止并正确归档暂停。
  - AC：AC-01、AC-02
  - 依赖：无
  - 范围：`packages/shared/src/status.ts`、`schemas.ts`、`nameserver-batch.ts`、`apps/server/src/nameservers/service.ts`、`batches.ts` 与对应测试。
  - 完成：服务端集成测试证明只调用一次限流写入；汇总与进度语义正确。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：`pnpm check` 通过；`nameserver-batch-abort.test.ts` 验证限流/认证仅发起 1 次写入并产生 `skipped` 项
  - 状态：IMPLEMENTED
  - 下一步：等待用户验收
  - 阻塞：无
- T-02：批次列表/详情 API 返回当前批实时字段，前端历史页与详情页展示实时进度、等待继续与耗时/预计剩余/更新时间/连接状态。
  - AC：AC-02、AC-05、AC-06、AC-07
  - 依赖：T-01
  - 范围：`apps/server/src/nameservers/batches.ts`、`apps/web/src/lib/nameserver-batches.ts`、批次页与历史页、对应测试与文档。
  - 完成：Mock/单测与页面走查通过。
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：`pnpm check`、`pnpm build` 通过；Mock 临时实例 1280 走查运行中/暂停/等待继续/已完成页面，真实实例批次历史与详情页无控制台错误
  - 状态：IMPLEMENTED
  - 下一步：等待用户验收
  - 阻塞：无
- T-03：错误文案中文化、`apply_failed` 恢复动作与暂停/重试语义澄清。
  - AC：AC-03、AC-04、AC-08
  - 依赖：无
  - 范围：`apps/server/src/nameservers/batches.ts`、`NameserverBatchPage.tsx`、`NameserverWizardPage.tsx`、`NameserverBatchesPage.tsx`、`lib/nameserver-batches.ts`。
  - 完成：已知错误码显示中文，暂停横幅说明清楚。
  - 验证：单测与页面走查
  - 证据：web 单测覆盖错误码中文映射；暂停横幅与未成功项入口在 Mock 实例走查通过；`apply_failed` 恢复路径完成代码实现，未单独浏览器复现 409
  - 状态：IMPLEMENTED
  - 下一步：等待用户验收
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户评审结论与适配器错误码契约 | `shared/src/nameserver-batch.ts`、`server/src/nameservers/service.ts`、`batches.ts` | server 集成测试 | `pnpm check`：`nameserver-batch-abort.test.ts` 通过 | PASS |
| AC-02 | 批次进度与未执行语义 | 共享汇总、批次服务与页面 | shared/web/server 测试 | `pnpm check`：shared/server/web 测试通过；Mock 暂停页进度 51/107、未执行 49 | PASS |
| AC-03 | 评审结论 | `NameserverBatchPage.tsx` | 页面走查 | Mock 实例 1280 截图：暂停横幅显示从第 3 批继续、未成功 50 个与重试入口 | PASS |
| AC-04 | API 契约 `BATCH_APPLY_FAILED` | `NameserverBatchPage.tsx` | 代码走查（未单独 409 浏览器复现） | 未运行 | NOT_RUN |
| AC-05 | 评审结论 | `NameserverBatchPage.tsx`、`lib/nameserver-batches.ts` | web 单测与走查 | `pnpm check`：web 单测通过；Mock 运行中截图显示当前域名、当前批 5/50、已用/更新时间 | PASS |
| AC-06 | 评审结论 | `batches.ts`、`NameserverBatchesPage.tsx` | server/web 测试与走查 | 单测通过；Mock 等待继续历史行显示“待继续”和实时进度 51/107 | PASS |
| AC-07 | 原设计 15 分钟轮询上限 | `NameserverBatchPage.tsx`、`lib/nameserver-batches.ts` | web 单测与代码走查 | web 单测 `isBatchOperationStale` 通过 | PASS |
| AC-08 | 评审结论 | 批次服务错误映射与前端 helper | server/web 测试 | `pnpm check`：错误映射单测通过；真实失败批次结果错误显示中文 | PASS |
| AC-09 | 仓库交付门禁 | 全仓库 | `pnpm check`、`pnpm build`、走查 | 两者通过；真实实例 8765 健康且构建当前，详情/历史页无控制台错误 | PASS |

### 规格变更记录

- 2026-12-20：新建，落实名称服务器批次执行反馈评审中的 P0/P1 清单。
