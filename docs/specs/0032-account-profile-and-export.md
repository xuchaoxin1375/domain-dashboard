## SPEC-0032 账号资料字段、列表列与导出

- 状态：Implemented（2026-12-23 用户确认“确认，按规格实现”并验收界面/导出；T-01–T-05 实现、自动化门禁、实际入口最新构建 133/133 项走查与导出文件核对已完成）
- 日期：2026-12-23
- 关联：[设计说明（账号资料字段与账号列表/导出设计）](../design/account-profile-and-export.md)、[账号目录导入与批量同步](../design/account-directory-import.md)、[账号 CSV 配置编辑与移除读写模式设计](../design/account-csv-config-editing.md)、[账号配置移除未纳入 CSV 与行保存直接导入设计](../design/account-config-direct-import.md)、[API 契约](../design/api-contract.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0002](0002-domain-export-formats.md)、[SPEC-0003](0003-domain-export-detail-fields.md)、[SPEC-0012](0012-ultahost-live.md)、[SPEC-0024](0024-account-csv-config-editing.md)、[SPEC-0027](0027-account-config-direct-import.md)

### 目标与用户结果

- 目标：补全账号身份资料（登录名、注册邮箱、账号名称、外部 ID），来源为配置 CSV 附加列与 OpenProvider/Ultahost 只读 API；在账号列表以独立可选列展示，并在域名导出与新增账号列表导出中输出。
- 用户/角色：本地单用户域名管理员，使用配置目录 CSV 管理多注册商账号，需要核对登录用户名与注册邮箱不同的账号、OpenProvider Reseller ID 与 Wix Account ID。
- 成功结果：
  - 账号表新增“登录名 / 注册邮箱 / 账号名称 / 外部 ID”四个可选列，可显隐、调宽、拖动排序、排序、搜索并持久化；缺失值显示 `—`，长值省略且可看完整值。
  - 导入/保存 CSV 后资料落库；已有账号通过“账号配置”的仅资料更新补全资料且不重置连接状态、同步时间或错误记录。
  - OpenProvider 与 Ultahost 在成功的连接测试或域名同步后自动刷新资料；资料请求失败不影响主操作结果。
  - 域名 CSV/XLSX 导出在 `account` 后包含 `account_login`、`account_email`、`account_name`、`account_external_id`（共 30 列）。
  - 账号页可导出当前筛选/排序的全部账号 XLSX 或 CSV，含资料、状态、域名数与同步时间，不含凭据、地址、电话、税号或内部用户/订单/订阅 ID。

### 范围

- 包含：
  - 共享 `AccountProfile` schema、`AccountSummary.profile`、账号导出查询 schema 与账号列表筛选/排序纯函数（必要时下沉共享包供页面与导出复用）。
  - SQLite 可空资料列迁移、Drizzle schema、仓库读取、账号创建/更新/仅资料更新与资料刷新写入。
  - CSV 白名单资料列解析、既有导入预览/保存/统一应用/全新导入行为同步；CSV 原始预览列与敏感列掩码保持不变。
  - OpenProvider `GET /v1/resellers?with_settings=true` 与 Ultahost `GET ?action=get_profile` 的白名单资料读取、适配器可选能力、连接测试与域名同步后的非致命刷新、脱敏日志。
  - 账号页四个可选列、排序/搜索、显示选项/列宽/顺序持久化、工具栏导出 Split Button（默认 XLSX，菜单 CSV）。
  - 域名导出新增 4 个资料列与新增账号导出路由（`GET /api/v1/export/accounts.xlsx`、`.csv`）及 CSV/XLSX 渲染。
  - 自动化测试、OpenAPI 快照、API 契约、账号导入/CSV/注册商能力文档、README/规格索引与实际入口验收记录。
- 不包含：
  - 地址、城市、邮编、国家、电话、税号、币种、额度、账户状态、创建/更新时间、Ultahost `id`/`uuid` 等字段的保存、展示或导出；注册商凭据、授权码、Wix 联系人/TLD 字段。
  - 新账号资料编辑表单、独立资料弹窗或“刷新资料”按钮；Spaceship/Hostinger/NameSilo/Wix 的账号资料 API 请求（这些注册商公开 API 无对应端点）。
  - 新增账号列表筛选字段、账号详情面板、已选账号导出、账号导出范围弹层、自选列导出、定时/后台资料刷新、CSV 文件监听。
  - 修改凭据模型、域名同步字段/统计/名称服务器/DNSSEC、Mock 种子与清理策略、其他表格结构或 WHOIS 导出。
- 支持范围：当前本地 Web/局域网/Electron 共用的 Fastify + SQLite + React/Vite 服务；内容以配置目录 `*.csv`（UTF-8/UTF-8 BOM）与实际已接入的 OpenProvider/Ultahost live 账号为准；Mock 账号资料为空。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `AccountSummary.profile` 始终存在四个键（`loginName/email/name/externalId`），缺失为 `null`；文本 trim 后为空归一为 `null`，最大 320 字符。
  - 数据库迁移只新增可空列，不回填、不删除其他数据；旧数据读取为 `profile` 全 `null`。启用后不自动修改任何已有账号或配置目录文件。
  - CSV 只映射白名单列：`loginName` 取 `account`/`username`/`user`/`login`/`email` 首个匹配，`email` 取显式 `email`，`name` 取 `name`，`externalId` 取 `account_id`；`email_password`、`password`、`address`、`phone` 及凭据列绝不进入资料字段。仅本行存在的列参与比较与写入，列缺失时保留本地旧值；存在但空白写 `null`。
  - 凭据、标签、Wix 域名清单与既有 live 账号一致且仅资料列不同 → 仍为可应用的 `update`（内部 `profileOnly`），应用时只更新资料列与 `updatedAt`，保留 `status`、`lastCheckedAt`、`lastErrorCode`、`lastErrorMessage`、`lastErrorAt`、`lastListSyncAt`、标签、凭据与域名清单；资料一致才保持 `unchanged`。
  - OpenProvider 资料仅从 `id`/`email`/`name.full_name`/`name.first_name`/`name.last_name`/`company_name` 提取；账单摘要响应保持不含姓名/邮箱。Ultahost 资料仅从 `email`/`firstname`/`lastname`/`companyname` 提取，不保存/导出 `id`、`uuid`、地址、电话、`tax_id`、`credit` 等。API 刷新只写入非空字段并保留 `loginName`。
  - 资料刷新是辅助步骤：仅在连接测试或域名同步主操作成功且未取消时请求；资料请求失败不改变主操作成功结果、不写账号错误状态、不丢失旧资料。每次成功测试/同步最多新增 1 次只读资料请求，不新增重试。
  - 导出不包含任何凭据密文、密钥、API Token、密码、地址、电话、税号、内部用户/订单/订阅 ID；账号导出与资料刷新日志不输出资料值或注册商响应正文。
- 错误与恢复：
  - 资料刷新遇到认证、限流、网络、HTML/Cloudflare、畸形响应时按适配器既有错误分类抛出，由调用方吞掉并记录安全告警；后续重新测试/同步可恢复。
  - 账号导出查询非法枚举/排序返回 `400 VALIDATION_ERROR`；无匹配账号仍返回仅表头的 200 文件。CSV 文件哈希、行校验、保存失败回滚、目录不可用等既有错误行为不变。
  - OpenAPI 快照与文档漂移由 `pnpm check` 阻断；已保存资料不因回滚代码被删除。
- 质量目标：`pnpm check`、`pnpm build` 通过（含首屏预算）；账号表在 1280/1440/1700 视口无页面横向溢出，表头文案与列宽把手重叠为 0，表体子元素不越界；账号导出在数百账号规模下为一次同步查询与内存过滤/渲染，与大账号列表规模一致、无明显卡顿；资料刷新失败不增加失败测试/同步的重试或延迟。
- 正确结果依据：
  - 用户确认的范围：CSV + 可拉 API、四个资料字段、新增独立可选列、域名导出加账号列 + 新增账号列表导出。
  - 2026-12-23 本机只读核对：`spaceship.csv` 的 `account` 为登录名、`email` 为注册邮箱；`openprovider.csv` 的 `account` 为登录邮箱；本地 OpenProvider `POST /v1/auth/login` + `GET /v1/resellers?with_settings=true` 返回 `id`、`name.full_name`、`email`、`company_name`；本地 Ultahost `GET ?action=get_profile` 返回 `id/uuid/firstname/lastname/companyname/email/address/phone/tax_id/credit...`，本设计只取 `email/firstname/lastname/companyname`。
  - 官方 API 文档核对：Spaceship API 无账号资料端点；NameSilo API 无账号资料端点；Hostinger API 端点清单无账号资料端点；Wix 公开 API 无账号资料端点；OpenProvider `/v1/resellers?with_settings=true` 与 Ultahost `get_profile` 为只读端点。
  - 现有表格与导出契约：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/specs/0002-domain-export-formats.md`、`docs/specs/0003-domain-export-detail-fields.md` 与 `apps/server/src/export/xlsx.ts`。

### 验收条件

- AC-01 [MUST] Given 旧版数据库升级并启动服务，When 运行迁移并请求 `GET /api/v1/accounts`，Then 新增四个可空资料列已创建且不改动既有数据；每个账号响应包含 `profile` 对象及 `loginName`/`email`/`name`/`externalId` 四个键（旧账号/Mock 为 `null`），响应不含任何凭据字段，移除账号仍按既有级联/审计语义工作。
- AC-02 [MUST] Given 配置目录 CSV 含 `account`/`email`/`name`/`account_id` 及 `email_password`/`password`/`address`/`phone` 等列，When 读取导入预览并应用新建/常规更新/全新导入/逐行保存，Then `loginName` 取 `account`/`username`/`user`/`login`/`email` 首个非空匹配，`email` 只取显式 `email`，`name` 取 `name`，`externalId` 取 `account_id`；空白归一为 `null`、超长按 320 截断；其他列不进入资料；新建与正常更新写入资料，列不存在时保留旧值；公开预览 schema 与掩码行为不变且不返回内部 `profile`/`profileOnly` 字段。
- AC-03 [MUST] Given 既有 live 账号凭据、标签与 Wix 域名清单与 CSV 行一致，但本地资料为 `null` 或与本行存在的资料列不同，When 读取账号配置列表并应用（逐行/导入全部/导入所选/统一应用），Then 该行显示可应用的更新与“仅账号资料变化”说明，应用后只更新对应资料列与 `updatedAt`，保留 `status`、`lastCheckedAt`、`lastErrorCode`、`lastErrorMessage`、`lastErrorAt`、`lastListSyncAt`、标签、凭据密文与域名清单；再次读取变为 `unchanged`。凭据/标签变化或改名行仍走常规更新/改名路径并写入资料。
- AC-04 [MUST] Given live OpenProvider 账号，When 连接测试成功或域名同步成功，Then 适配器额外调用一次只读 `GET /resellers?with_settings=true`，把正整数/数字字符串 `id` 写为 `externalId`、非空 `email` 写为 `email`、`name.full_name`（回退 `first_name + last_name`，再回退 `company_name`）写为 `name`，保留 `loginName`；账单摘要接口与响应仍只含余额/预留余额/币种/时间且不含姓名/邮箱；地址、电话、locale、settings 等不落库、不写日志、不返回。
- AC-05 [MUST] Given live Ultahost 账号，When 连接测试成功或域名同步成功，Then 适配器额外调用一次只读 `GET ?action=get_profile`，把非空 `email` 写为 `email`、`firstname + lastname`（回退 `companyname`）写为 `name`，保留 `loginName` 且不改写 `externalId`；不保存或导出 `id`、`uuid`、地址、电话、`tax_id`、`currency`/`credit` 等字段；复用限定代理/Cloudflare/错误映射；日志与错误不输出 API Key 或资料值。
- AC-06 [MUST] Given 连接测试或域名同步主操作成功，但资料端点返回 401/403、429、5xx、网络错误、挑战页或畸形 JSON，Then 主操作仍按成功完成（账号 `connected`、同步域名正常落库），不写入/保留账号 `error` 状态或 `lastError*`，不丢失旧资料；仅记录不含资料/凭据的安全告警；再次成功测试/同步可刷新资料。Given 主操作失败或取消，Then 不请求资料端点。Mock 与无资料能力的注册商不发起资料请求。
- AC-07 [MUST] Given 账号页存在含资料与缺失资料的账号，When 查看默认与最小列宽、显示选项、排序、搜索、列宽拖拽/方向键/恢复/刷新，Then 账号表包含登录名/注册邮箱/账号名称/外部 ID 四个可选列，默认显示并可显隐、拖动排序、按列宽持久化；点击表头可按资料字段升降序排序，搜索匹配账号标签/ID/注册商/资料字段；缺失显示 `—`、长值省略并有 `title`；1280/1440/1700 视口下无页面横向溢出，表头文案与列宽把手重叠为 0，表体子元素不越单元格边界，粘性选择/操作列背景不透明，填充列与吸底横向滚动条正常。
- AC-08 [MUST] Given `GET /api/v1/export/accounts.xlsx` 或 `.csv`，When 传入与账号页一致的 `q`/`provider`/`kind`/`status`/`sync`/`sort`/`order`，Then 导出全部匹配账号（忽略分页，默认 `provider asc`），筛选/排序口径与账号页相同（含 `skipFreshMinutes` 的 `sync` 计算）；CSV 为 UTF-8 BOM 与 16 列，XLSX 工作表 `accounts`、冻结加粗表头、自动筛选与正确单元格类型，列顺序为 `id,account,login_name,email,name,external_id,provider,kind,status,account_blocked,sync_paused,domain_count,last_checked_at,last_list_sync_at,last_error_code,exported_at`；`exported_at` 同行一致；空结果仅表头 200；非法枚举/排序返回 `400 VALIDATION_ERROR`；`Content-Type`、文件名与 `Cache-Control: no-store` 正确；输出不含凭据、地址、电话、税号或内部 ID。
- AC-09 [MUST] Given 账号页已有搜索/筛选/排序结果，When 点击工具栏“导出账号 XLSX”或箭头菜单“导出账号 CSV”，Then 浏览器下载对应格式且范围等于当前 `filteredAccounts`（全部匹配项，不受分页/已选/隐藏列影响），请求参数正确；导出中按钮禁用防重入；成功后关闭菜单并 toast 文件名与账号数，失败显示可读错误并保留页面状态；筛选账号数为 0 时按钮禁用并说明原因；SplitButton 键盘/焦点行为符合既有组件，窄屏工具栏无横向溢出。
- AC-10 [MUST] Given 域名导出 CSV/XLSX（筛选与已选路径），When 导出，Then 列头共 30 列且在 `account` 后依次插入 `account_login`、`account_email`、`account_name`、`account_external_id`，其值与账号 `profile` 对应，空值为空字段/空单元格；其余 26 列名称、值口径、类型、顺序（除整体后移）与原有导出兼容；XLSX `autoFilter` 覆盖 30 列（空结果 `A1:AD1`）；导出不含凭据、联系人属性、授权码、地址/电话/税号或内部 ID。
- AC-11 [MUST] Given 实现与文档完成，When 运行 `pnpm openapi:generate`、`pnpm check`、`pnpm build` 并重启实际入口加载最新构建，Then OpenAPI 快照与路由/schema 一致，类型检查、lint、shared/server/desktop/web/脚本测试与首屏预算通过；实际入口 `http://127.0.0.1:8765/`（保持原运行模式/端口/认证）实际查看账号页新列、显示选项/排序/搜索/列宽量测与两种导出文件（用标准 OOXML/CSV 读取核验），浏览器控制台与服务端日志无异常且无凭据/资料值泄漏；文档同步更新 README、API 契约、provider-api-notes、账号导入/CSV 设计与 SPEC-0032 索引。

### 风险与恢复边界

- 影响面：SQLite 迁移与 `providerAccounts` schema、共享 `AccountSummary` 契约、CSV 导入解析与仅资料更新、OpenProvider/Ultahost 适配器与账号测试/同步路由、账号/域名导出查询与渲染、账号页表格列与导出 UI、OpenAPI 快照与相关文档/测试。
- 风险等级：L3（新增数据库列、第三方只读账号资料请求、对外 CSV/XLSX 列契约变更与账号页交互扩展；不涉及注册商写操作、凭据变更、财务操作或数据删除；资料刷新失败非致命，迁移只增可空列）。
- 恢复边界：代码可整体回退，新增列可保留且旧代码忽略；资料请求停止即无外部请求；导出列变化可通过回退渲染器/路由恢复旧 26 列与移除账号导出；配置目录 CSV 不被新功能自动修改或删除；OAuth/密钥/目录数据无需迁移。回滚前无强制数据库备份需求，但涉及生产数据建议常规备份。

### 设计说明

字段模型、数据来源映射、导入/仅资料更新、API 刷新机制图、表格复用清单与导出列/接口设计见 [账号资料字段与账号列表/导出设计](../design/account-profile-and-export.md)。本规格已引用该设计中的参考实现与复用原语清单，实施前需按项目表格门禁再次核对 `DESIGN.md`、`docs/design/frontend-table-design.md` 与 `apps/web/src/components/table/README.md`。

### 任务

- T-01：数据模型、共享契约与 CSV 资料导入/仅资料更新。
  - AC：AC-01、AC-02、AC-03
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts`、`apps/server/drizzle/0009_account_profile.sql`、`apps/server/src/db/schema.ts`、`apps/server/src/accounts/{repository,live}.ts`、`apps/server/src/import/{account-directory,row-save,reset}.ts`、相关 shared/server 测试
  - 完成：迁移与 AccountSummary.profile 生效；CSV 白名单解析/新建/常规更新/仅资料更新/全新导入/行保存/预览脱敏通过；旧账号首次应用资料不重置状态
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm --filter @domain-dashboard/web test`
  - 证据：`E1`（`pnpm check` 退出 0：shared 10 文件/48 测试、server 61 文件/448 通过+2 skipped、desktop 21、web 22 文件/97、ops 30、windows 5、electron 6；含 `account-profile.test.ts` 5 项、`account-directory.test.ts` 资料解析与仅资料更新路径；证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-account-profile-evidence`）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-02：OpenProvider 与 Ultahost 资料刷新及非致命集成。
  - AC：AC-04、AC-05、AC-06
  - 依赖：T-01
  - 范围：`apps/server/src/providers/types.ts`、`apps/server/src/providers/openprovider/{api,provider}.ts`（及必要资料读取函数）、`apps/server/src/providers/ultahost/{api,ultahost}.ts`、`apps/server/src/domains/sync.ts`、`apps/server/src/routes/accounts.ts`、账号测试/同步任务与 provider 测试
  - 完成：测试连接成功与同步成功后只读刷新白名单资料；失败不改变主结果且不写入错误状态/日志敏感值；OpenProvider 账单摘要与既有测试不回归
  - 验证：`pnpm --filter @domain-dashboard/server test`（含新增 provider/账户/路由/同步测试）
  - 证据：`E2`（`account-profile-refresh.test.ts` 通过：OpenProvider/Ultahost 测试与同步成功刷新白名单字段、保留 loginName/externalId、失败/限流/畸形/挑战响应不影响主结果并保留旧资料、主失败/取消不请求资料、账单摘要不含资料、无能力注册商不请求；`pnpm --filter @domain-dashboard/server test` 448 passed + 2 skipped）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-03：导出服务（账号导出路由、域名导出资料列与共享筛选复用）。
  - AC：AC-08、AC-10（及 AC-11 的契约部分）
  - 依赖：T-01
  - 范围：`packages/shared/src/schemas.ts`、账号列表筛选/排序共享纯函数与 web 引用、`apps/server/src/export/{account-export,domain-export}.ts`、`apps/server/src/domains/query.ts`、`apps/server/src/routes/export.ts`、server/shared/web 测试
  - 完成：账号 XLSX/CSV 导出与筛选/排序/空结果/校验/脱敏通过；域名导出 30 列与 `autoFilter`/类型/兼容测试通过；账号页筛选与导出口径共享测试通过
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm --filter @domain-dashboard/web test`
  - 证据：`E3`（`account-export.test.ts`、`domain-export.test.ts`、`domain-export`/`api` 路由与 shared `accounts.test.ts` 通过；CSV/XLSX 16 列、布尔/数值单元格、`A1:P{last}`/`A1:P1`、筛选排序与 `skipFreshMinutes` 共享语义、非法参数 400；域名导出 30 列与 `A1:AD` 断言通过）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-04：账号页资料列与导出 Split Button。
  - AC：AC-07、AC-09
  - 依赖：T-03（前端可先用 fixture 类型）
  - 范围：`apps/web/src/lib/table-prefs.ts`、`apps/web/src/lib/account-filters.ts`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/api/{client,queries}.ts`、必要 web 测试与样式（仅复用既有类，不新增表格样式）
  - 完成：四列默认/最小列宽量测、排序/搜索/显示选项/持久化/填充列/横向滚动通过；工具栏导出 Split Button 默认 XLSX/菜单 CSV、禁用/toast/键盘/窄屏通过
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm build`、隔离实例与实际入口走查
  - 证据：`E4`（Playwright 实际入口 `http://127.0.0.1:8765/accounts` 133/133 检查通过；截图/结果在 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-account-profile-evidence`：`actual-accounts-1280.png`、`actual-accounts-1440.png`、`actual-accounts-1700.png`、`actual-accounts-390-toolbar.png`、`mock-profiles-1440.png`、`mock-profiles-390.png`、`results.json`；真实 43 账号数据验证列显隐/排序/搜索/列宽方向键与 Enter 恢复/刷新持久化，mock API 数据验证长值省略+title、缺失 `—`、资料搜索与四列排序）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-05：文档、OpenAPI 与交付验收。
  - AC：AC-11
  - 依赖：T-01–T-04
  - 范围：`docs/design/account-profile-and-export.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/provider-api-notes.md`、`docs/design/{account-directory-import,account-csv-config-editing,account-config-sync,frontend-table-design}.md`、相关 spec、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md`
  - 完成：`pnpm openapi:generate` 后 `pnpm check`、`pnpm build` 通过；实际入口加载最新构建完成 AC-07/09/11 走查与导出文件核对；文档与实现一致；记录用户验收
  - 验证：`pnpm openapi:generate`、`pnpm check`、`pnpm build`、实际入口 `http://127.0.0.1:8765/` 走查与 CSV/XLSX 解析核对
  - 证据：`E5`（`pnpm openapi:generate` 更新快照、`pnpm check` 退出 0、`pnpm build` 退出 0 且首屏预算通过；`pnpm ops restart` 保持 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`，独立复核 `running=true,status=ok,buildChanged=false`；实际入口真实数据下载 XLSX（`accounts` 工作表 44 行×16 列、`A1:P44`、加粗冻结、布尔/数值类型、无公式）与 CSV（UTF-8 BOM、16 列、43 数据行、同行 `exported_at`）经 openpyxl/CSV 解析核对；筛选导出 `provider=openprovider&sort=loginName&order=desc` 得 5 行且请求参数无分页；0 账号搜索禁用按钮并在主/箭头按钮给出原因；导出中主/箭头禁用并显示“正在导出…”；390 视口页面与工具栏无横向溢出（390/390、340/340）；浏览器控制台错误 0、失败请求 0；服务端日志 error-level 0、5xx 0；临时本地验证会话已清理，实际入口保持运行）
  - 状态：DONE（用户已验收通过并按仓库规范提交）
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 本机旧库/probe 与共享 schema 契约；用户确认字段范围 | `apps/server/drizzle/0009_account_profile.sql`、`apps/server/src/db/schema.ts`、`apps/server/src/accounts/repository.ts`、`packages/shared/src/schemas.ts` | test/manual | E1/E5：迁移 SQL 可空列保留旧行；API `profile` 全 null、无凭据字段 | PASS |
| AC-02 | 配置目录实况（`spaceship.csv` 等）与现有导入/CSV 规范；用户确认 CSV + API | `packages/shared/src/schemas.ts`、`apps/server/src/import/{account-directory,row-save,reset}.ts`、`apps/server/src/accounts/live.ts` | test | E1：白名单映射/trim/320 截断/空白 null/缺列/预览剥离；新建、常规更新、全新导入、行保存通过 | PASS |
| AC-03 | 现有 `unchanged`/`update` 语义与用户确认的资料补全需求 | `apps/server/src/import/account-directory.ts`、`apps/server/src/import/row-save.ts`、`apps/server/src/accounts/live.ts` | test/manual | E1/E4：仅资料变化 action=update+提示，应用保留状态/错误/同步时间/凭据/域名清单，再次读取 unchanged；实际入口/row-save 行为验证 | PASS |
| AC-04 | OpenProvider 官方 `/v1/resellers?with_settings=true` 与 2026-12-23 本机只读 probe（id/name/email） | `apps/server/src/providers/openprovider/*`、`apps/server/src/routes/accounts.ts`、`apps/server/src/domains/sync.ts` | test | E2：测试/同步后刷新、字段映射与回退、保留 loginName、地址/电话/settings 不泄漏、账单摘要不含资料 | PASS |
| AC-05 | Ultahost 官方 `get_profile` 与 2026-12-23 本机只读 probe 字段清单 | `apps/server/src/providers/ultahost/*`、`apps/server/src/routes/accounts.ts`、`apps/server/src/domains/sync.ts` | test | E2：测试/同步后刷新 email/name、company 回退、保留 loginName/externalId、不保存 id/uuid/地址/电话/tax_id/credit 等 | PASS |
| AC-06 | 既有 provider 错误映射/代理/限流契约；资料非致命约束 | `apps/server/src/routes/accounts.ts`、`apps/server/src/domains/sync.ts`、`apps/server/src/providers/*` | test | E2：401/429/5xx/畸形/挑战/主失败/取消/无能力注册商不破坏主结果且保留旧资料，不写 lastError* | PASS |
| AC-07 | `DESIGN.md`、`docs/design/frontend-table-design.md`、表格组件 README 与现有账号表 | `apps/web/src/lib/table-prefs.ts`、`apps/web/src/lib/account-filters.ts`、`apps/web/src/pages/AccountsPage.tsx` | test/manual | E4/E5：默认/最小/最大宽度、显隐、顺序、方向键/Enter/刷新持久化、排序/搜索/长值 title/缺失 `—`、几何与粘性背景量测通过 | PASS |
| AC-08 | 现有 XLSX/CSV 导出契约（SPEC-0002/0003）、账号页筛选排序语义 | `packages/shared/src/schemas.ts`、`apps/server/src/export/account-export.ts`、`apps/server/src/routes/export.ts` | test | E3/E5：16 列契约、筛选/排序/搜索/skipFreshMinutes、空结果 200 仅表头、非法参数 400、CSV BOM 与 XLSX 类型/自动筛选通过 | PASS |
| AC-09 | 现有 `SplitButton` 与域名页导出交互；用户确认新增账号列表导出 | `apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/api/{client,queries}.ts` | test/manual | E4/E5：主按钮 XLSX/菜单 CSV 实际下载、当前筛选全部账号（5/5）、toast、0 结果禁用与原因、导出中禁用防重入、390 工具栏无溢出 | PASS |
| AC-10 | SPEC-0002/0003 导出格式/列规则与用户确认域名导出加账号列 | `apps/server/src/domains/query.ts`、`apps/server/src/export/domain-export.ts`、`apps/server/test/domain-export.test.ts` | test | E3：域名导出 30 列顺序、空资料留空、原 26 列后移兼容、XLSX `A1:AD`/类型/空结果断言通过 | PASS |
| AC-11 | 项目交付门禁、OpenAPI 契约工具链与实际入口验收规则 | 全部改动文件、文档与 `docs/design/openapi.json` | test/build/manual | E5：OpenAPI 快照同步、`pnpm check`/`pnpm build` 通过、实际入口最新构建走查/导出核对与日志 0 错误；用户已验收通过 | PASS |

### 规格变更记录

- 2026-12-23：创建 Draft，用户通过 question 选择“确认，按规格实现”；状态改为 Accepted，完成 T-01–T-05 实现、测试、构建、实际入口 133/133 项走查与导出文件解析核对；界面验收后提交。
- 2026-12-23：证据补充说明：实际入口使用本机已有真实数据库与临时本地会话（仅用于走查，已清理，不改账号/设置/认证模式）；长值省略/title、缺失值、资料搜索与四列排序在 Playwright 中以 mock `/accounts` 响应补充验证，实际入口真实账号数据（profile 均为 null）验证了默认列、布局/持久化、禁用与真实 CSV/XLSX 导出。
