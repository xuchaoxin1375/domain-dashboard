## SPEC-0068 批量粘贴只更新明确填写字段

- 状态：Implemented（2027-01-01 已按用户确认规则完成实现，定向服务端/web 测试、构建、隔离实例 E2E 与实际入口只读走查通过；2027-01-01 用户验收通过）
- 日期：2027-01-01
- 关联：[批量粘贴只更新明确填写字段设计](../design/account-paste-provided-fields.md)、[账号批量粘贴导入与筛选勾选作用域设计](../design/account-batch-paste-import.md)、[SPEC-0064](0064-account-batch-paste-import.md)、[SPEC-0066](0066-account-paste-skip-and-grid.md)、[SPEC-0067](0067-account-paste-smart-columns.md)

### 目标与用户结果

- 目标：修正批量粘贴把“留空/未提供字段”误判为更新并整行覆盖的问题；只把明确填写的非空字段算作新信息，未提供字段保留本地已有值。
- 用户/角色：在账号配置弹窗批量模式中粘贴 OpenProvider 等注册商账号的用户。
- 成功结果：只重复账号或最少字段的行显示“未变化”而不是“更新”；只有明确值与本地不同才显示“更新”；应用后本地邮箱、客户 ID、endpoint、显示名、凭据等未被粘贴覆盖，账号 ID/域名缓存/同步时间保留。

### 范围

- 包含：
  - 批量粘贴校验的资料解析、更新判定与凭据补齐（`apps/server/src/import/account-paste.ts`、`apps/server/src/import/account-directory.ts`）。
  - 更新行 CSV 写回只覆盖明确字段，未提供/留空列保留旧值；OpenProvider 密码/Token 切换时清空冲突旧凭据列。
  - 批量预览说明与字段说明文案同步。
  - 服务端定向测试、web 回归、构建、隔离实例 E2E 与实际入口只读走查。
- 不包含：
  - 不改变账号身份规则、`AccountPasteAction` 枚举、API 请求/响应形状、OpenAPI 与数据库结构。
  - 不改变文件导入、逐行 CSV 编辑的“空单元格即清空”语义。
  - 不新增“补充”等新状态，不改变勾选/确认/回滚流程与作用域。
  - 不自动清空用户未在批量粘贴中提到的旧列（OpenProvider 冲突凭据列除外）。
- 后续阶段：无。
- 支持范围：Web 桌面为主；批量粘贴单行/多行走同一校验与应用路径；不要求窄屏新增布局。

### 约束与正确结果依据

- 状态/数据不变量：账号身份仍为“注册商 + 规范化 `account`”；`label` 只作显示名；未明确提供的资料/凭据字段不得覆盖本地值；CSV 与数据库更新必须一致。
- 错误与恢复：显式非法凭据仍 `invalid` 且不写入；CSV 写入沿用 `.bak` 备份与原子替换；文件/数据库失败整体回滚；不新增迁移。
- 质量目标：现有 10,000 行上限与请求体积边界不变；判定比较为线性遍历，不新增外部请求；不泄漏凭据到响应、日志或预览。
- 正确结果依据：用户 2027-01-01 确认的规则——“只比较明确填写的非空字段、空值保留旧值、大小写差异不算资料变化；明确填写的密码/Token/endpoint 差异视为有意更新”；本地 OpenProvider 账号存在 API 同步的邮箱/客户 ID，而配置文件只有 `account/password/endpoint` 的事实样例。

### 验收条件

- AC-01 [MUST] Given 本地存在 OpenProvider live 账号（含 API 同步的 `email`/`externalId`），When 批量粘贴只重复账号（可带相同密码、不带或留空其他字段）并校验，Then 该行为 `unchanged`（不是 `update`），摘要更新数为 0，默认不勾选。
- AC-02 [MUST] Given 粘贴表包含 `account_id` 列但某行该单元格留空，或整列未提供，When 校验并应用该账号的更新行，Then 留空值不参与比较；本地 `externalId`、CSV 中已有 `account_id`/`email` 等旧字段保留，不被写空；只有非空明确值才改变对应字段。
- AC-03 [MUST] Given 粘贴账号仅与本地账号大小写不同（含 OpenProvider 用户名/密码登录），When 校验，Then 该行为 `unchanged`；登录名/用户名大小写差异不算资料或凭据变化，Token 仍按原值比较。
- AC-04 [MUST] Given 更新行明确填写了与本地不同的显示名、`account_id` 或凭据，When 应用，Then 只写这些明确字段；CSV 与数据库旧邮箱、endpoint、未提供资料、账号 ID、域名缓存与上次同步时间保留；仅资料/显示名变化时保留连接状态与错误记录。
- AC-05 [MUST] Given 更新行只填写一个凭据字段或整列未提供另一凭据字段，When 校验并应用，Then 缺失字段按本地凭据补齐，最终凭据通过注册商规则校验；OpenProvider 密码与 Token 切换时以明确填写的一方为准，CSV 清空冲突旧凭据列并保留 endpoint；显式非法 endpoint 或缺失配对 Secret 仍 `invalid` 且不写入。
- AC-06 [MUST] Given 新建行或文件导入/逐行 CSV 编辑，When 使用对应入口，Then 行为不变：新建只写提供值；文件导入与行编辑仍以空单元格表示清空；API 形状、动作枚举与回滚边界不变。
- AC-07 [MUST] Given 批量预览与应用完成，When 查看摘要、行徽标、说明与字段说明，Then “更新/未变化”与实际判定一致，自动勾选只包含可应用行；说明明确“更新只覆盖明确填写的非空字段，留空/未提供字段保留本地值”；字段说明不再引用已移除的工具栏总说明。
- AC-08 [MUST] Given 实现完成，When 运行服务端定向测试、web 测试/类型检查/构建、隔离实例 E2E 与实际入口只读走查，Then 证据可追踪；日志无 error/凭据，常驻服务保持原运行模式。

### 风险与恢复边界

- 影响面：批量粘贴校验/应用服务、CSV 合并写回、OpenProvider 凭据比较、预览说明文案与测试文档；不改 shared 契约、OpenAPI 形状、数据库或迁移。
- 风险等级：T2/L2（涉及凭据沿用与配置 CSV 写回，但复用既有备份/回滚，不新增动作类型或数据迁移）。
- 恢复边界：回退相关服务端与前端文案即可恢复旧行为；已写入配置可从 `.bak` 恢复；无 schema 变更。

### 设计说明

见 [批量粘贴只更新明确填写字段设计](../design/account-paste-provided-fields.md)，含判定表、机制图、实现要点、替代方案与验证计划。

### 任务

- T-01：服务端判定与资料比较
  - AC：AC-01、AC-02、AC-03
  - 依赖：无
  - 范围：`apps/server/src/import/account-paste.ts`、`apps/server/src/import/account-directory.ts`
  - 完成：非空资料才参与比较；登录名/邮箱及 OpenProvider 密码登录用户名忽略大小写；最少字段行展示未变化
  - 验证：服务端定向测试 + 临时库复现
  - 证据：`apps/server/test/account-paste.test.ts` 18 项通过（含 OpenProvider 留空 `account_id`、仅大小写差异、显式 `account_id` 更新与保留旧列）；server 全量 73 文件 / 545 通过 + 2 skipped；临时库复现显示最少字段行为 `unchanged`
  - 状态：DONE
  - 下一步：待用户验收
  - 阻塞：无
- T-02：更新写回与凭据补齐
  - AC：AC-04、AC-05
  - 依赖：T-01
  - 范围：`apps/server/src/import/account-paste.ts`
  - 完成：更新只覆盖明确字段；未提供/留空列保留旧值；缺列凭据从本地补齐；OpenProvider 冲突凭据列清空；显式非法仍无效
  - 验证：服务端应用测试（CSV/DB/凭据/账号 ID/同步时间）
  - 证据：新增 5 项应用测试通过：显式 `account_id` 更新时 CSV 邮箱/endpoint/标签保留；仅显示名更新时本地 `externalId` 与 CSV `account_id` 保留；缺列凭据从本地补齐并写回；OpenProvider 密码→Token 清空冲突旧密码列；NameSilo 旧替代 Token 列清理；显式非法 endpoint 既有用例仍 `invalid`
  - 状态：DONE
  - 下一步：待用户验收
  - 阻塞：无
- T-03：前端说明、文档与验证
  - AC：AC-06、AC-07、AC-08
  - 依赖：T-01、T-02
  - 范围：`apps/web/src/lib/account-paste.ts`、`apps/web/src/components/AccountImportDialog.tsx`、设计/规格文档、测试与证据
  - 完成：预览/字段说明准确；文档同步；定向测试、构建、隔离实例与实际入口走查完成
  - 验证：web 测试、typecheck、`pnpm build`、隔离 E2E、实际入口只读走查
  - 证据：`pnpm check` 通过（typecheck、Biome、UI 一致性、shared 83、server 545+2 skipped、desktop 21、web 318、ops 30、windows 5、electron 6）；web 全量 59 文件 / 318 项通过；web/server typecheck 通过；`pnpm build` 通过（395.65 kB min / 122.02 kB gzip）；隔离实例 E2E 4 项通过（留空 `account_id` 未变化+说明、大小写未变化、仅显示名更新保留 CSV/DB 旧值、控制台 0 错误），隔离日志无 error/凭据；实际入口构建 `mycg0mfy-pq3oa5kx` 只读预览 2 个真实 OpenProvider 账号（含一空一非空 `account_id`）显示“0 个更新 / 2 个未变化”，说明文案正确、控制台错误 0、未点击应用；截图 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-add-config-e2e/evidence/actual-provided-fields-final-1280.png`；常驻服务 `running=true`/`ok`/`lan`/`0.0.0.0:8765`/`password`/`buildChanged=false`，PID 19000 `MainWindowHandle=0`
  - 状态：DONE
  - 下一步：待用户验收
  - 阻塞：无；当前模型无法读取图片，截图为用户查看留档，未做像素级视觉复核（本次改动仅文案与数据判定，无布局/样式变更）

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认规则；本地 OpenProvider API 资料样例 | `account-paste.ts` 的 `parseProvidedProfileFields`、`pasteProfileDiffers` | test + 临时库复现 | `account-paste.test.ts` 两账号最少字段（含留空 `account_id`）均 `unchanged`；实际入口 2 个真实账号 0 更新/2 未变化 | PASS |
| AC-02 | 用户确认“空值保留旧值” | `account-paste.ts`、`replacementValues` | test（CSV/DB） | 留空 `account_id` 行不参与比较；仅显示名更新测试断言 CSV `email`/`account_id`/`endpoint`/`password` 与 DB `profile_email`/`external_id` 保留 | PASS |
| AC-03 | 用户确认“大小写差异不算资料变化” | `account-paste.ts`、`account-directory.ts` 的 `credentialKey` | test | `OP@Example.com` 与本地 `op@example.com` 同密码/endpoint 判 `unchanged`；`credentialKey` 对 OpenProvider 密码登录 `apiKey` 忽略大小写 | PASS |
| AC-04 | 用户确认“只更新明确字段” | `replacementValues`、`applyParsedImportRow` 复用 | test（CSV/DB/状态） | 显式 `account_id` 更新仅改该列；仅显示名更新保留 CSV 邮箱/endpoint/密码与 DB 邮箱/客户 ID；账号 ID/域名缓存/同步时间沿用既有事务逻辑 | PASS |
| AC-05 | 用户确认“显式凭据差异视为有意更新”；既有凭据校验 | `mergeExistingCredentialValues`、`credentialColumnKeysFor` | test | 仅填 `api_key` 时从本地补齐 `api_secret` 并写回；OpenProvider 密码→Token 清空旧密码列；NameSilo 旧替代 Token 列清空；非法 endpoint 既有用例仍 `invalid` | PASS |
| AC-06 | 既有 SPEC-0064/0066/0067 边界 | 未改 shared/DB/API；既有回归 | test | server 全量 545+2 skipped、web 318、既有 create/CSV 行编辑/文件导入/回滚用例通过；未新增动作枚举或迁移 | PASS |
| AC-07 | 用户反馈“预览大量误报更新” | `AccountImportDialog.tsx`、`account-paste.ts` 说明 | 实际入口只读走查 | 批量真实账号预览 0 更新/2 未变化；未变化行不可勾选；说明含“更新只覆盖明确填写的非空字段…保留本地已有值”；字段说明含“留空保留本地值，不会清空”（隔离 E2E 断言） | PASS |
| AC-08 | 仓库验证门禁 | 测试/构建/E2E/运维状态 | 命令与截图 | `pnpm check` 通过（shared 83、server 545+2 skipped、desktop 21、web 318、ops 30、windows 5、electron 6；UI 一致性通过）；`pnpm build` 395.65 kB/122.02 kB gzip；隔离 E2E 4 项；实际入口构建 `mycg0mfy-pq3oa5kx` 控制台 0 错误；服务 `lan/password/0.0.0.0:8765`/`buildChanged=false`/PID 19000 `MainWindowHandle=0` | PASS |

### 规格变更记录

- 2027-01-01：建立规格并按用户确认规则实现；修订 SPEC-0064 “更新整行替换”的写回语义为“只覆盖明确字段、未提供列保留旧值”；新增 AC-01~AC-08，旧证据不适用于本规格。
- 2027-01-01：完成 T-01–T-03 并验证（server 545+2 skipped、web 318、typecheck、`pnpm build` 395.65 kB/122.02 kB gzip、隔离 E2E 4 项、实际入口构建 `mycg0mfy-pq3oa5kx` 只读 0 更新/2 未变化），状态改为 Implemented（待用户验收）；截图存档但当前模型无法读取图片，未做像素级视觉复核（本次仅文案与数据判定变更）。
- 2027-01-01：用户验收通过，状态改为 Implemented；按仓库规范提交并同步。
