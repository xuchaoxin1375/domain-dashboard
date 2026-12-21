> 2026-12-21 更新：本文中 `origin=config` 限制、手动账号不进入待移除推断与 `origin=config` 返回字段已由 [SPEC-0027](0027-account-config-direct-import.md) 取代；现在所有本地 live 账号统一按 CSV 匹配，未匹配行进入待移除账号，响应不再返回 `origin`。

## SPEC-0005：账号配置对齐闭环与全新导入

- 状态：Implemented(2026-12-16 用户通过交互确认完整闭环与识别标签改名候选方案；同日补充全新导入模式与未变化行识别；必需 AC 已全部 VERIFIED)
- 日期：2026-12-16
- 关联：[设计说明（账号配置同步与移除账号）](../design/account-config-sync.md)、[账号目录导入与批量同步](../design/account-directory-import.md)、[API 契约](../design/api-contract.md)、[账号配置文件目录选择与实时校验](0004-account-directory-picker.md)

### 目标与用户结果

- 目标：把账号配置文件作为配置真源的对齐流程补齐为一个可预览、可确认的闭环：识别新增、更新、标签改名与待移除账号；一次确认按顺序应用导入与移除；服务端在真正删除前重新核对配置；同时提供“全新导入”模式，允许清空全部本地账号与域名缓存后按当前配置重新创建账号。
- 用户/角色：在账号页打开“账号配置”弹窗、维护配置目录 CSV 的本地单用户管理员。
- 成功结果：CSV 中删除账号后打开弹窗能立即在差异总览看到待移除账号，确认应用变更后对应本地账号、凭据与域名缓存被清理；CSV 中新增/修改/仅修改标签的账号能被正确识别（改名保留原账号 ID、域名缓存与上次同步）；需要彻底重来时切换到“全新导入”模式，一次确认清空旧账号数据并按配置重建；失败或配置变化时不会误删，界面提示并重新读取最新配置。

### 范围

- 包含：
  - 导入行识别标签改名候选：同注册商、凭据一致、唯一配对时把新标签行识别为原配置来源账号的更新，保留账号 ID、本地域名缓存、模式与上次同步时间。
  - “账号配置”弹窗差异总览与“应用配置变更”确认视图：同一次确认先导入新增/更新，再移除待移除账号；导入失败或配置文件变化时中止移除并重读。
  - 待移除账号移除请求支持 `verifyConfigAbsent`（服务端移除前重新读取配置目录核对）；该字段与 `removeConfigRow` 互斥。
  - “账号配置”弹窗增加“配置同步 / 全新导入”模式切换与全新导入确认视图；新增 `POST /api/v1/import/accounts/reset` 清空账号与域名缓存并全新导入。
  - 共享 schema、API client、服务端单元/集成测试、前端类型检查与构建、实际入口走查与文档更新。
- 不包含：
  - 不监听配置文件变化、不自动导入、不自动删除；所有写入与删除仍由用户显式触发并确认。
  - 不把标签、mode、凭据修改写回 CSV；仅保留账号移除时按行删除 CSV 的既有能力。
  - 全新导入不清空设置、名称服务器操作审计与批次历史；不调用注册商 API、不测试连接、不同步域名、不修改注册商后台。
  - 不改变逐行导入、导入全部、待移除标签页单独移除或账号行移除的既有入口与语义。
  - 不支持凭据同时变化时的改名识别（按新增 + 待移除处理），不做模糊匹配或启发式匹配。
- 支持范围：浏览器 WebUI 与 Electron 桌面端共用的“账号配置”弹窗；本地与局域网认证模式沿用现有 `/api/v1` 认证、 CSRF 与限流。

### 约束与正确结果依据

- 数据不变量：
  - 标签改名候选必须同时满足：行动作为 `create` 且凭据有效；目标账号为本地 `kind=live`、`origin=config` 且未被任何现有 CSV 行匹配；注册商与规范化凭据完全一致；同一“注册商 + 凭据”指纹下仅存在一个候选行与一个候选账号。存在多组匹配歧义时不识别改名，仍按新增 + 待移除处理。
  - 改名行在导入后保留原账号 ID、本地域名、上次同步时间与既有 mode（CSV 未显式指定 mode 时）；状态重置为未检查，与既有更新语义一致。
  - CSV 行的凭据（按注册商规范化比较）、标签与生效 mode 均与既有 live 账号一致时行动作为 `unchanged`；该行不可导入、不进入统一应用范围，也不重置账号状态、上次检查时间或错误记录。既有账号凭据无法解密时不判定为未变化，保留 `update`。
  - `verifyConfigAbsent=true` 仅接受配置来源 live 账号；服务端在删除前重新读取当前配置目录并完整解析，存在解析错误、目录没有 CSV 文件或账号重新被任意行匹配时必须拒绝删除且不修改数据。
  - 全新导入必须先通过配置目录读取与解析、配置指纹校验、存在至少一个有效可导入行、无运行中同步任务或排队/运行中的名称服务器操作与批次；随后在同一 SQLite 事务中清空全部 `provider_accounts`（级联删除全部域名缓存）并创建配置来源 live 账号；任一步失败整体回滚。
  - 全新导入指纹由配置目录解析结果生成：文件增删、内容变化或解析状态变化都会改变指纹；请求指纹不一致返回 `409 CONFIG_CHANGED` 且不清空本地数据。
  - 全新导入跳过缺少凭据、冲突/重复标签等不可导入行，不因跳过行失败；有效行全部创建为 `origin=config`、`status=unknown`，不测试、不同步。
- 错误与恢复：
  - 统一应用确认在导入阶段出现任意失败或 `CONFIG_CHANGED` 时，不执行任何移除；保留已成功导入的结果与失败行状态，重新读取最新配置与待移除列表。
  - 统一应用移除阶段若遇到配置变化/无法核对（`CONFIG_CHANGED`、`CONFIG_UNVERIFIED`）或配置目录不可用，中止剩余移除并重读；单账号占用 `ACCOUNT_BUSY` 记为失败并保留可重试，不阻塞其他账号。
  - 全新导入成功后界面回到配置同步模式并重新读取最新目录；`CONFIG_CHANGED` 时退出确认视图并刷新；其他错误保留确认视图就地展示原因。
  - 移除接口既有 `removeConfigRow` 路径、手动/Mock 账号校验与 `ACCOUNT_BUSY` 行为保持不变。
- 正确结果依据：既有 [账号配置同步与移除账号设计](../design/account-config-sync.md) 与 [账号目录导入与批量同步](../design/account-directory-import.md) 的数据边界；用户确认的完整闭环、识别改名候选与全新导入模式；项目 [DESIGN.md](../../DESIGN.md) 的确认视图与弹窗规则。

### 验收条件

- AC-01 [MUST]：Given 同一注册商下本地存在一个 `origin=config` 的 live 账号且 CSV 中该账号的标签被修改为另一个未冲突标签且凭据不变，When 读取导入列表，Then 该行动作为 `update`、`existingAccountId` 指向原账号并带改名说明；导入后账号 ID、本地域名缓存、上次同步时间保留，标签更新为新标签，既有 mode 在 CSV 未显式指定时保留；When 该行凭据同时变化或存在多个同凭据候选导致歧义，Then 不识别改名，仍按新增与待移除处理。
- AC-02 [MUST]：Given 导入弹窗存在可导入行与/或待移除账号，When 查看弹窗，Then 能看到新建、更新（含改名）、冲突/缺少凭据与待移除的差异总览；点击“应用配置变更”在同一弹窗内切换到确认视图，列出将导入的配置行与待移除账号及其本地域名缓存数量，冻结点击时快照；确认后按先导入后移除顺序执行，只有全部导入成功才执行移除；导入失败或配置变化时中止全部移除、重新读取并保留失败/待处理状态；逐行导入、导入全部、待移除页签的单独移除入口保持可用。
- AC-03 [MUST]：Given 待移除账号移除请求携带 `verifyConfigAbsent=true`，When 服务端处理移除请求，Then 删除前重新读取并解析配置目录：若账号重新出现在 CSV、目录没有 CSV 文件、任一 CSV 解析失败或目录不可用，则拒绝删除并返回可读错误，账号与域名缓存保持不变；若账号仍不存在且无其他阻断，则正常删除本地账号、凭据与级联域名缓存并保留名称服务器审计；非配置来源或非 live 账号返回 `422 INVALID_ACCOUNT`；`verifyConfigAbsent` 与 `removeConfigRow` 同时为真返回 `400 VALIDATION_ERROR`；未携带该字段的既有移除请求行为不变。
- AC-04 [MUST]：Given 用户在“账号配置”弹窗切换到“全新导入”模式，When 查看影响摘要并点击全新导入，Then 在同一弹窗内进入确认视图，展示将清空的本地账号数量与来源分布（配置来源/手动/Mock）、本地域名缓存数量、将新建的账号数量与跳过行数；确认后调用 `POST /api/v1/import/accounts/reset` 并携带当前配置指纹，服务端校验指纹、配置有效性（无解析错误、存在至少一个有效可导入行）与无活动同步/名称服务器工作后，在单个事务中清空全部本地账号与域名缓存并按配置新建账号；成功后账号列表、域名、统计与导入列表刷新，提示导入数量与被清空数量并回到配置同步模式；失败时本地数据不变并就地显示原因；配置指纹变化返回 `409 CONFIG_CHANGED` 并刷新最新预览。
- AC-05 [MUST]：Given 配置目录为空、存在无法解析的 CSV、只有无效/冲突/缺少凭据行，或存在运行中的同步任务/排队或运行的名称服务器操作或批次，When 请求全新导入，Then 返回 `4xx` 可读错误且不清空任何账号或域名缓存；无效配置不创建新账号。
- AC-06 [MUST]：Given 全新导入包含手动添加账号、Mock 账号与配置来源账号及其域名缓存、已有名称服务器操作审计与设置，When 全新导入成功，Then 全部旧账号（含手动与 Mock）、凭据密文与域名缓存被删除；按配置重建的账号均为 `origin=config`、`kind=live`、`status=unknown`、未同步且不调用注册商接口；名称服务器操作审计保留（`domain_id` 置空、域名名称与结果保留）、设置保持不变、活动操作已在执行前被阻止。
- AC-07 [MUST]：Given 实现与文档更新完成，When 运行 `pnpm check` 与 `pnpm build` 并在实际入口 `http://127.0.0.1:8765/` 重启加载最新构建，Then 类型检查、lint、单测与首屏预算通过；实际入口打开账号配置弹窗查看差异总览、改名说明/待移除页签与全新导入模式及确认视图（不执行真实删除，破坏性流程在隔离实例验证），1280 与窄屏无横向溢出，浏览器控制台与服务端日志无新增错误且不输出凭据；共享 schema、设计说明、API 契约、README 与 DESIGN.md 同步更新。
- AC-08 [MUST]：Given 本地既有 live 账号的凭据、标签与生效 mode 与 CSV 行一致（或 CSV 未显式指定 mode 且沿用既有 mode），When 读取导入列表，Then 该行动作为 `unchanged`、不可导入且不进入选择与统一应用；若凭据、标签改名或显式 mode 有任一变化则仍识别为 `update`/改名，既有账号凭据无法解密时保留 `update`；差异总览显示未变化数量，全部一致且无待移除时“应用配置变更”禁用并提示已对齐。

### 风险与恢复边界

- 影响面：服务端导入解析与轮询删除校验、账号移除接口、账号导入重置接口与事务删除、共享 Zod schema、前端“账号配置”弹窗交互与 API client；不修改数据库表结构。
- 风险等级：L3(涉及跨接口数据契约与批量不可逆删除本地账号/域名缓存；通过显式确认、服务端复核、指纹校验、活动任务阻断与事务回滚收敛)。
- 恢复边界：新增接口与请求/响应字段为增量，旧客户端不传新字段保持原行为；全新导入与移除均依赖既有备份恢复方式（运行时 `data/` 目录备份，详见 `docs/runbook.md`）；代码回退不改变数据格式。

### 设计说明

实现方案、接口契约、状态流转与机制图见 [账号配置同步与移除账号设计](../design/account-config-sync.md) 的“标签改名识别”“配置对齐统一应用”“移除前配置复核”“全新导入模式”章节。

### 任务

- T-01：实现服务端改名识别、未变化行识别、移除前配置复核、全新导入接口与共享 schema。
  - AC：AC-01、AC-03、AC-04、AC-05、AC-06、AC-08
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts`、`apps/server/src/import/`、`apps/server/src/accounts/`、`apps/server/src/routes/import.ts`、`apps/server/src/routes/accounts.ts` 及测试
  - 完成：解析、改名、校验、重置服务与接口按契约工作，测试覆盖正常、边界与失败路径
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：`pnpm check` 退出码 0；shared 24 项、server 255 项通过（2 项既有跳过）；新增 `account-directory.test.ts` 未变化/改名/歧义/指纹用例、`account-reconcile.test.ts` 改名保留 ID/域名/同步时间与移除前复核用例、`account-reset.test.ts` 指纹/活动任务/无效配置/事务重置与审计保留用例；日志与截图保存在仓库外证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：在“账号配置”弹窗接入差异总览、统一应用确认视图、移除服务端复核参数与全新导入模式。
  - AC：AC-02、AC-04、AC-07、AC-08
  - 依赖：T-01
  - 范围：`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/components/AccountImportDialog.tsx`、`apps/web/src/styles.css`
  - 完成：确认视图与模式交互完整，复用既有弹窗与列表基线，失败/重载状态符合验收
  - 验证：`pnpm check`、`pnpm build`、实际入口与隔离实例走查
  - 证据：`pnpm check`/`pnpm build` 退出码 0（首屏预算 352.72 kB minified / 109.16 kB gzip）；实际入口 `http://127.0.0.1:8765/accounts` 1280 视口打开账号配置弹窗（3 文件 25 行 0 更新 0 新建 25 未变化，当前配置与本地账号已对齐）与全新导入模式（25 个账号 / 879 个域名缓存，重建 24 个账号，跳过 1 行），控制台 0 错误；隔离实例端到端验证应用配置变更（改名 Alpha→Alpine 保留原账号 ID、Gamma 新建、Beta 移除，Mock 保留）、应用后行状态回到“未变化”、全新导入清空全部账号（含 Mock 60 个域名）并重建配置账号、toast 与列表刷新；截图 `dd-final-sync-1280.png`、`dd-verify-clean-mode.png`、`dd-verify-clean-confirm.png`、`dd-iso-apply-rename-remove-confirm.png`、`dd-iso-clean-confirm.png`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：同步文档、执行完整检查与实际入口验收并回写证据。
  - AC：AC-07
  - 依赖：T-01、T-02
  - 范围：`docs/design/account-config-sync.md`、`docs/design/account-directory-import.md`、`docs/design/api-contract.md`、`DESIGN.md`、`README.md`、`docs/specs/README.md`
  - 完成：文档与实现一致，证据完整，未执行项明确标注
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：`pnpm check` 退出码 0（shared 24、server 255+2 skipped、desktop 21、web 13、ops 18、windows 5、electron 6）；`pnpm build` 退出码 0 且首屏预算通过；实际入口 8765 重启加载最新构建后只读走查，服务端 `data/server-reconcile.err.log` 为 0 字节、日志无凭据匹配，`docs/specs/README.md`、设计说明、API 契约、DESIGN.md 与 README 已同步
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认改名候选规则 | `account-directory.ts` 改名识别、`live.ts` 标签更新、弹窗改名提示 | test/manual | `account-directory.test.ts`、`account-reconcile.test.ts`；隔离实例 Alpha→Alpine 保留账号 ID | VERIFIED |
| AC-02 | 用户确认完整闭环交互 | `AccountImportDialog.tsx` 差异总览与确认视图、`confirmApply` | test/manual | 隔离实例确认视图与执行结果、应用后 3 行未变化、控制台 0 错误 | VERIFIED |
| AC-03 | 配置真源与删除前复核不变量 | `accounts/remove.ts` `verifyConfigAbsent`、`schemas.ts` 互斥校验 | test | `account-reconcile.test.ts` 覆盖重新出现/解析失败/目录缺失/互斥/成功移除 | VERIFIED |
| AC-04 | 全新导入模式与指纹校验 | `import/reset.ts`、`routes/import.ts`、弹窗全新导入模式 | test/manual | `account-reset.test.ts` 覆盖过期指纹/成功重置；隔离实例全新导入清空 3 账号与 60 域名并重建 2 账号 | VERIFIED |
| AC-05 | 活动任务阻断与无效配置保护 | `reset.ts` 前置校验 | test | `account-reset.test.ts` 覆盖运行中操作、待处理批次、运行中同步、解析错误、无可导入行、空目录均不清空 | VERIFIED |
| AC-06 | 清空范围与保留范围 | `reset.ts` 单事务清空与重建 | test | `account-reset.test.ts` 验证 Mock/配置账号与域名清零、审计置空保留、设置保留、新账号 origin/status 正确 | VERIFIED |
| AC-07 | 项目交付门禁 | 全量检查、文档与入口走查 | test/build/manual | `pnpm check`、`pnpm build` 通过；实际入口 8765 重启后只读走查 1280 量测无溢出、控制台 0 错误、日志无异常/凭据 | VERIFIED |
| AC-08 | 配置与本地账号一致时不重复导入 | `account-directory.ts` `unchanged`、弹窗总览与应用过滤 | test/manual | `account-directory.test.ts`；实际入口 25 行全部未变化；隔离实例应用后重载显示未变化 | VERIFIED |

### 规格变更记录

- 2026-12-16：创建规格并确认完整闭环、识别标签改名候选与全新导入模式方案；实现时补充未变化行识别（AC-08），避免配置一致时重复导入重置账号状态。
