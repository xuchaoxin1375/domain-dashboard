## SPEC-0033 账号资料配置预填充与来源标记

- 状态：Implemented（2026-12-23 用户确认“确认，按规格实现”并验收界面/开关；T-01–T-04 实现、自动化门禁与实际入口 31/31 项走查完成）
- 日期：2026-12-23
- 关联：[设计说明（账号资料配置预填充与来源标记设计）](../design/account-profile-config-prefill.md)、[账号资料字段、列表列与导出（SPEC-0032）](0032-account-profile-and-export.md)、[账号目录导入与批量同步](../design/account-directory-import.md)、[设置页面设计](../design/settings-page.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：在保留现有配置 CSV 与 OpenProvider/Ultahost API 资料刷新机制的基础上，新增可关闭的“读取时从配置补全缺失资料”能力，并按字段记录来源以区分配置文件预填充与 API 返回。
- 用户/角色：本地单用户域名管理员；在账号页查看/导出账号时，未经过 API 刷新的账号能从配置 CSV 立即显示登录名、邮箱、名称或外部 ID，且能看出该值是配置文件预填充而非 API 拉取。
- 成功结果：
  - 设置 → 账号配置提供“自动从配置文件预填充缺失资料”开关，默认开启，可保存/撤销并持久化。
  - 开启开关时，打开账号页、账号导出或域名导出前，按配置目录 CSV 匹配账号补全仍缺失的四个资料字段并落库；已有非空值不被覆盖。
  - 来自配置 CSV 的资料字段在账号表中以浅色字体显示并可识别来源；API 刷新写入的字段正常色，API 覆盖预填充后恢复正常色。
  - 关闭开关后不再尝试读取配置补全，已落库资料保留；导出文件继续按既有 16 列/30 列契约输出值。

### 范围

- 包含：
  - 共享 `AccountProfileSource` / `AccountProfileSources` schema、`AccountSummary.profileSources` 与设置项 `accounts.prefillMissingProfileFromConfig`（默认 `true`）。
  - SQLite 迁移 `0010_account_profile_sources.sql` 与 Drizzle 四列来源字段、仓库读取与写入。
  - 配置预填充模块：按配置目录 CSV 的 provider+标签匹配、白名单元数据解析、仅补 `null` 字段、来源 `config`、失败安全降级。
  - `GET /api/v1/accounts`、账号导出与域名导出入口在开关开启时触发预填充；账号导出/域名导出值包含预填充结果。
  - CSV 导入/仅资料更新写入来源 `config`，OpenProvider/Ultahost API 资料刷新写入来源 `api`（含同值刷新来源）。
  - 设置页复选框、账号表四列来源浅色样式与来源可访问提示。
  - OpenAPI 快照、API 契约、设置/账号资料/导入设计文档、README、SPEC 索引、测试与实际入口验收。
- 不包含：
  - 新增或修改注册商 API 资料端点；新增 CSV 列或修改白名单字段映射；自动账号/凭据导入或配置同步。
  - 不监听配置目录、不做后台定时预填充、不新增手动“预填充”按钮或账号资料编辑表单。
  - 不覆盖本地已有非空资料；不清空已有资料或来源；不在导出文件增加来源列/样式；不修改 CSV 文件。
  - 不改变凭据、账号状态、同步时间、错误记录、域名清单、同步任务、名称服务器或 DNSSEC 行为。
- 支持范围：当前本地 Web/局域网/Electron 共用的 Fastify + SQLite + React/Vite 服务；Mock 账号不参与预填充；配置目录以设置 `accounts.directory` 为准。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `AccountSummary.profileSources` 始终包含 `loginName`/`email`/`name`/`externalId` 四个键，值为 `"config"`、`"api"` 或 `null`；资料缺失或无来源（历史值）为 `null`，不臆造来源。
  - 迁移只新增可空来源列，不回填、不删除或修改已有资料；历史非空资料保持来源 `null` 并按正常色显示。
  - 预填充只对 `kind='live'` 账号生效，且只写入本地为 `null`、CSV 匹配行白名单列非空白的字段；写入字段来源为 `config`、更新 `updatedAt`，其他账号列与 CSV 文件不变；Mock 不预填充。
  - 预填充匹配沿用账号目录导入语义（`*.csv`、provider 列或文件名/别名、标签解析、重复 provider+标签冲突跳过）；只使用 `account`/`username`/`user`/`login`/`email`（登录名）、显式 `email`、`name`、`account_id` 白名单映射；`email_password`/`password`/`address`/`phone`/凭据列绝不进入资料或日志。
  - 配置目录不存在、不可读、无 CSV、文件解析失败或字段空白时预填充降级跳过，不改变账号列表/导出结果状态，不写 `lastError*`、不输出资料值或凭据。
  - 关闭 `accounts.prefillMissingProfileFromConfig` 后，`GET /accounts` 与各导出入口不读取配置目录、不写入资料；已落库资料与来源保留。重新开启后下一次读取仅补仍为 `null` 的字段。
  - CSV 导入（新建/更新/仅资料更新/行保存/全新导入）写入本行存在字段的来源：非空为 `config`，空白清为 `null` 且来源 `null`，缺列保留旧值与旧来源。
  - OpenProvider/Ultahost API 刷新只写非空字段并置来源 `api`；字段值与现值相同但来源不是 `api` 时仍更新来源为 `api`；保留 `loginName` 及其来源；API 失败或空字段保留旧值与旧来源；账单摘要与日志不新增资料值。
- 错误与恢复：
  - 配置预填充异常不得导致 `/accounts` 或导出接口 5xx；失败仅安全告警/跳过。
  - 设置读取损坏值回退默认 `true`；`PATCH /settings` 对非布尔值/未知字段返回 `400 VALIDATION_ERROR`。
  - 回滚代码保留新增列与设置键且不影响旧代码；关闭开关或回退前端展示不会删除已有资料。
- 质量目标：账号列表/导出预填充为一次同步目录读取与本地写入，数百账号规模无明显卡顿；所有现有表格布局、列宽、粘性列与导出文件契约不回归。
- 正确结果依据：用户确认的开关位置与默认值、触发时机（打开账号页/导出时按需落库）与逐字段来源浅色展示；SPEC-0032 的 CSV 白名单与 API 刷新语义；当前配置目录实况（`spaceship.csv` 含 `email`/`name`、`namesilo.csv` 含邮箱形态 `account` 等）；现有设置页/账号表参考实现与设计令牌。

### 验收条件

- AC-01 [MUST] Given 旧库升级并启动，When 运行 `0010_account_profile_sources.sql` 并读取 `GET /api/v1/accounts`，Then 新增四个可空来源列已创建且已有资料值/状态/同步信息不变；每个账号含 `profileSources` 四键，历史非空资料与缺失字段来源为 `null`，响应仍不含凭据。
- AC-02 [MUST] Given 设置缺失或损坏，When 请求 `GET /api/v1/settings`，Then `accounts.prefillMissingProfileFromConfig` 返回 `true`；`PATCH` 可保存 `true`/`false` 并持久化，非布尔值或未知字段返回 `400 VALIDATION_ERROR`。
- AC-03 [MUST] Given 开关开启且存在缺失资料字段的 live 账号与配置目录 CSV 匹配行，When 请求 `GET /api/v1/accounts`，Then 仅补本地为 `null` 且 CSV 对应白名单列非空白的字段并写入 `config` 来源与 `updatedAt`；已有非空值与来源不变；Mock/敏感列/空白值/未匹配账号不写；状态、错误记录、同步时间、凭据与域名清单不变；再次请求幂等。
- AC-04 [MUST] Given 开关关闭，When 请求账号列表或账号/域名导出，Then 不读取配置目录、不写入任何资料或来源，已落库资料与来源保留；Given 开关开启，When 请求账号导出或域名导出，Then 导出前完成预填充且导出值包含预填充结果，导出列仍为既有 16 列/30 列且不增加来源列或样式。
- AC-05 [MUST] Given 配置目录不存在、不可读、无 CSV、文件损坏或包含无法识别注册商，When 请求账号列表/导出，Then 预填充安全跳过，接口仍按本地数据成功返回，不写 `lastError*`，日志/响应不含资料值与凭据。
- AC-06 [MUST] Given CSV 导入/仅资料更新/行保存/全新导入写入资料，When 保存或清空白名单字段，Then 非空字段来源为 `config`；存在但空白字段值为 `null` 且来源为 `null`；缺列保留旧值与旧来源；仅资料变化仍只更新资料/来源与 `updatedAt` 并保留状态/错误/同步时间/凭据/域名清单。
- AC-07 [MUST] Given OpenProvider 或 Ultahost 连接测试/同步成功，When API 资料刷新返回非空字段，Then 这些字段来源更新为 `api`（即使值与现值相同），`loginName` 及其来源保持不变；API 失败/返回空字段保留旧值与旧来源且不影响主操作结果。
- AC-08 [MUST] Given 账号表含来源为 `config`、`api`、`null` 的资料字段，When 在桌面与窄屏查看账号页，Then `config` 来源资料以语义浅色显示且提供可访问来源提示（不只靠颜色），`api`/`null` 维持正常色，缺失继续显示 `—`；列显隐/排序/搜索/列宽/导出与表格几何验收不回归。
- AC-09 [MUST] Given 设置页打开，When 查看/切换/保存/撤销“自动从配置文件预填充缺失资料”，Then 默认勾选且显示当前保存值，脏状态与保存/撤销/失败提示符合既有设置页行为；保存成功刷新设置查询并影响后续账号读取，不要求重启服务。
- AC-10 [MUST] Given 实现与文档完成，When 运行 OpenAPI 生成、`pnpm check`、`pnpm build` 并按原运行模式重启实际入口，Then 契约快照与测试/构建通过，实际入口 `http://127.0.0.1:8765/` 加载最新构建后设置开关、资料预填充浅色展示、来源提示、开关关闭行为与导出值核验通过，浏览器控制台与服务端日志无异常且无资料值/凭据泄漏。

### 风险与恢复边界

- 影响面：SQLite 新增来源列、共享账号/设置 schema、设置读写、账号/导出读取路径（触发配置读取与资料写入）、CSV 导入与 API 资料刷新来源写入、设置页与账号表呈现、OpenAPI 快照及文档。
- 风险等级：L3（新增数据库迁移与 API 契约字段、设置项，且读取/导出路径会产生资料写入；不涉及注册商写操作、凭据或删除）。
- 恢复边界：代码回滚保留新增列/设置键，旧代码忽略且数据可读；关闭开关立即停止配置读取，已落库资料不丢失；不修改配置目录 CSV 与域名/凭据数据，无强制备份需求（涉及生产数据仍建议常规备份）。

### 设计说明

设置项、来源模型、预填充触发机制图、失败降级、UI 复用参考与验证见 [账号资料配置预填充与来源标记设计](../design/account-profile-config-prefill.md)。表格改动沿用 `AccountsPage.tsx` 现有资料列模板；设置项复用 `SettingsPage.tsx` 现有复选框与 `SettingsRow`；实现前按项目表格门禁复核 `DESIGN.md`、`docs/design/frontend-table-design.md` 与表格组件 README。

### 任务

- T-01：来源数据模型、设置项与契约。
  - AC：AC-01、AC-02
  - 依赖：无
  - 范围：`packages/shared/src/{schemas,settings}.ts` 与测试、`apps/server/drizzle/0010_account_profile_sources.sql`、`apps/server/src/db/schema.ts`、`apps/server/src/accounts/{repository,profile,profile-refresh}.ts`、`apps/server/src/settings/service.ts`、相关 server 测试
  - 完成：迁移与 `profileSources` 生效；设置默认/校验/持久化通过；历史值来源 `null`
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：`E1`（`pnpm check` 退出 0：shared 10 文件/48 测试、server 62 文件/454 通过+2 skipped、desktop 21、web 23 文件/99、ops 30、windows 5、electron 6；含 `account-profile-prefill.test.ts` 5 项、`account-profile.test.ts` 迁移与来源断言、`settings.test.ts` 默认/非法/持久化/损坏回退）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-02：配置预填充与读写来源联动。
  - AC：AC-03、AC-04、AC-05、AC-06、AC-07
  - 依赖：T-01
  - 范围：`apps/server/src/accounts/profile-prefill.ts`（新增）、`apps/server/src/import/{account-directory,row-save,reset}.ts`、`apps/server/src/accounts/{profile-refresh,live}.ts`、`apps/server/src/routes/{accounts,export}.ts`、相关测试
  - 完成：账号列表/账号导出/域名导出按开关预填充；CSV 导入与 API 刷新来源正确；失败安全降级与幂等
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：`E1`（`account-profile-prefill.test.ts` 通过：仅补 null/保留非空与来源/保留状态凭据域名清单/开关关闭不读取不清理/导出前预填充/目录缺失与非法 CSV 安全降级/Mock 不参与；`account-profile-refresh.test.ts` 验证 API 同值也更新来源为 `api` 且保留 `loginName`/`externalId`；`account-profile.test.ts` 验证 CSV 来源 `config` 与空白清空来源；`server` 454 通过）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-03：设置开关与账号表来源展示。
  - AC：AC-08、AC-09
  - 依赖：T-01
  - 范围：`apps/web/src/pages/{SettingsPage,AccountsPage}.tsx`、`apps/web/src/api/queries.ts`、`apps/web/src/styles.css`、相关 web 测试
  - 完成：设置页复选框与保存/撤销/刷新联动；资料四列按来源浅色/正常色与来源提示；现有表格行为不回归
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm --filter @domain-dashboard/web build`
  - 证据：`E1`/`E3`（`account-profile-display.test.ts` 2 项覆盖 config/api/历史 null/缺失展示；实际入口设置页复选框默认开启、草稿/保存/重载持久化与关闭/恢复通过；账号表 config 来源浅色 `rgb(98,104,114)`、正常色 `rgb(74,79,87)`、`title`/`aria-label` 含“来自配置文件预填充”，见 `results.json` 与截图）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-04：契约、文档、全量验证与实际入口验收。
  - AC：AC-10
  - 依赖：T-01、T-02、T-03
  - 范围：`docs/design/{openapi.json,api-contract.md,settings-page.md,account-profile-and-export.md,account-directory-import.md,account-profile-config-prefill.md}`、`docs/provider-api-notes.md`、`README.md`、`docs/specs/README.md`、本规格
  - 完成：OpenAPI 快照同步、`pnpm check`/`pnpm build` 通过、实际入口保持原模式重启验证与证据记录
  - 验证：`pnpm openapi:generate`、`pnpm check`、`pnpm build`、实际入口走查
  - 证据：`E1`/`E2`/`E3`/`E4`（`pnpm openapi:generate` 更新快照、`pnpm check` 退出 0、`pnpm build` 退出 0 且首屏预算 `index-DxoFgnW0.js` 371.30 kB / 114.31 kB gzip 通过；实际入口 `http://127.0.0.1:8765/` 保持 `lan`/`0.0.0.0`/`8765`/`password` 重启，独立复核 `running=true,status=ok,buildChanged=false`；Playwright 31/31 项通过，实际 43 live 账号写入 51 个 `config` 来源字段、121 个仍为缺失/历史正常来源字段；设置开关关闭保存/刷新保持且资料保留、恢复开启保存成功；账号 CSV 16 列 43 行、域名 CSV 30 列均含预填充值且无来源列；mock 数据验证 config 浅色+来源提示、api/历史 null 正常色；浏览器控制台错误 0/失败请求 0，服务端 error-level 0/5xx 0；证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-profile-prefill-evidence`；临时验证会话已删除、设置键已恢复测试前未保存状态，账号资料预填充结果保留）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 迁移与 SPEC-0032 资料契约、用户确认逐字段来源 | `apps/server/drizzle/0010_account_profile_sources.sql`、`apps/server/src/accounts/repository.ts`、`packages/shared/src/schemas.ts` | test | E1：迁移仅增可空列、历史值来源 null；`profileSources` 四键全 null/来源校验通过；实际 43 账号响应齐全 | PASS |
| AC-02 | 设置页既有设置模型与用户确认默认开启/可关闭 | `packages/shared/src/settings.ts`、`apps/server/src/settings/service.ts`、`apps/server/test/settings.test.ts` | test | E1：默认 true、PATCH false/true 持久化、跨重启读取、损坏值回退 true、非法非布尔/未知字段 400 | PASS |
| AC-03 | 用户确认打开账号页按需落库与仅补缺失；SPEC-0032 CSV 白名单 | `apps/server/src/accounts/profile-prefill.ts`、`apps/server/src/routes/accounts.ts` | test/manual | E1/E3：仅补 null/config、保留非空与来源/状态/错误/同步时间/凭据/域名清单、幂等、Mock 不参与；实际入口 43 账号写入 51 个 config 字段 | PASS |
| AC-04 | 用户确认导出含预填充值、不改导出列；SPEC-0032 导出契约 | `apps/server/src/routes/export.ts`、`apps/server/src/accounts/profile-prefill.ts` | test/manual | E1/E3：开关关闭时列表/导出不预填充且保留旧值；开启时账号导出与域名导出前预填充，CSV 16/30 列含值且无来源列 | PASS |
| AC-05 | 现有配置读取降级与非致命刷新约束 | `apps/server/src/accounts/profile-prefill.ts` | test | E1：目录不存在/无法识别 CSV/混有非法文件均 200 安全跳过，不写 lastError、不含资料/凭据；实际日志无错误 | PASS |
| AC-06 | SPEC-0032 CSV 导入与仅资料更新语义 | `apps/server/src/import/account-directory.ts`、`apps/server/src/import/row-save.ts`、`apps/server/src/accounts/live.ts` | test | E1：新建/更新/仅资料更新/行保存/全新导入写入来源 config，空白清 null 与来源 null，缺列保留旧值与来源，保留状态等 | PASS |
| AC-07 | SPEC-0032 OpenProvider/Ultahost 刷新白名单与非致命约束 | `apps/server/src/accounts/profile-refresh.ts`、`apps/server/test/account-profile-refresh.test.ts` | test | E1：测试/同步 API 字段来源更新为 api（同值也更新），保留 loginName/externalId 及其来源；API 失败/空值保留旧值与来源且主操作成功 | PASS |
| AC-08 | 用户确认来源浅色展示；`DESIGN.md` 与表格规范 | `apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/lib/account-profile-display.ts`、`apps/web/src/styles.css` | test/manual | E1/E3：`account-profile-display.test.ts` 覆盖 config/api/历史 null/缺失；实际入口 config 浅色 `#626872` 与提示 `title`/`aria-label`，api/历史 null 正常色；1280/1440 无横向溢出、表头与把手重叠 0、单元格子元素不越界 | PASS |
| AC-09 | 设置页现有复选框/草稿/保存撤销交互 | `apps/web/src/pages/SettingsPage.tsx`、`apps/web/src/api/queries.ts` | test/manual | E3：实际入口默认勾选与帮助文案、修改标记/保存按钮、关闭保存后刷新保持、重新开启保存成功、查询缓存联动；控制台 0 错误 | PASS |
| AC-10 | 项目交付门禁、OpenAPI 工具链与实际入口验收规则 | 全部改动文件、文档与 `docs/design/openapi.json` | test/build/manual | E1/E2/E4：OpenAPI 快照同步、`pnpm check`/`pnpm build` 通过、实际入口保模式重启核验与日志 0 错误；用户已验收通过 | PASS |

### 规格变更记录

- 2026-12-23：创建 Draft；记录用户确认的开关位置（设置→账号配置）、默认开启、打开账号页/导出时按需落库、按字段记录配置/API 来源与浅色字体提示。
- 2026-12-23：用户确认“确认，按规格实现”，状态改为 Accepted，进入实现与验证。
- 2026-12-23：完成 T-01–T-04 实现、OpenAPI 快照与文档同步、`pnpm check`/`pnpm build` 门禁（shared 48、server 454 通过+2 skipped、desktop 21、web 99、ops 30、windows 5、electron 6）及实际入口最新构建 31/31 项走查。
- 2026-12-23：用户通过 question 选择“验收通过，提交”，状态改为 Implemented，按仓库规范提交。
