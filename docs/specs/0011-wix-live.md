## SPEC-0011：Wix 真实接入（受限）

- 状态：Accepted（2026-12-18 用户确认受限范围并开始实现；AC-01–AC-07 已实现并通过 fixture/集成测试，AC-08 的 E1/E2 通过；E3 真实 Wix 只读验证因 Wix 平台 API Key 权限映射阻塞：`wix.csv` 已补齐 `domains` 与权限，`registered-domains` 仍返回 403）；2026-12-24 起自动发现与到期/续费读取由 [SPEC-0035](0035-wix-premium-assets.md) 取代，本文保留其持久化、脱敏与 NS 写入边界
- 日期：2026-12-18
- 关联：[设计说明（兼任机制图）](../design/wix-live.md)、[API 契约](../design/api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[账号目录导入与批量同步](../design/account-directory-import.md)

### 目标与用户结果

- 目标：把 Wix 以“外部域名清单 + 按域名读取/写入”的受限方式接入现有真实注册商框架，让账号页可配置 Wix `Account ID`、`API Key` 与域名清单，`wix.csv` 可导入，按清单同步名称服务器、ICANN 验证状态与 addons，并支持恰好 2 个 NS 的变更与回读。
- 用户/角色：在本地控制台维护多家注册商域名的单用户管理员，明确知道 Wix 公开 API 没有全量域名列表与到期/续费/锁定字段。
- 成功结果：账号页出现 Wix 选项与字段；`wix.csv` 可导入并保存清单；按清单同步成功时列表/详情/导出显示真实 NS、隐私/DNSSEC/保险与注册日期；缺失字段显示未知/空；Wix 域名可通过预览/执行链路变更为 2 个 NS 并回读。

### 范围

- 包含：
  - 共享 provider 元数据：`PROVIDERS` 增加 `wix`、标签/短字、可用性与 live 集成、凭据种类 `account-id-token`、能力矩阵、`PROVIDER_AUTO_RENEW_KNOWN.wix=false`、新增 `PROVIDER_LOCK_KNOWN.wix=false`。
  - 服务端 Wix 适配器：`GET/PATCH /domains/v1/registered-domains/{domain}` 客户端、清单驱动同步、字段映射、脱敏、错误映射、连接测试、NS 写入与回读。
  - 账号域名清单：新迁移为 `provider_accounts` 增加 `domain_inventory_json`；账号创建/更新/测试与 `AccountSummary` 支持 `domainInventory`；编辑保存前校验；清单变化后触发同步。
  - 配置目录导入：识别 `wix` 文件名/`provider` 列；解析 `account_id`、`domains`，忽略 `password`；更新判断纳入 `account_id` 与清单；预览掩码敏感列。
  - 账号页：复用现有账号表与弹窗字段布局，增加 Wix 选项、徽标、Account ID/API Key/域名清单字段与提示，不新增表格结构。
  - 未知字段展示与导出：自动续费/转移锁未知时界面显示 `—`、导出留空；注册日期与验证状态导出映射；统计不把未知字段计入关闭/未锁。
  - NS 预览/计划/执行：Wix 目标 NS 数量不等于 2 时不可执行；适配器再次校验；写入后回读。
  - 测试、文档、待权限就绪后的实际入口只读验证；真实 NS 写入仅在用户指定测试域名与目标 NS 后验证。
- 不包含：
  - 自动发现 Wix 全部已注册域名；调用 `manage.wix.com/_api/my-domains` 或 Premium 内部接口。
  - 到期日、续费日、自动续费、转移锁、生命周期状态、注册/续费/转移/删除、DNS 记录、联系人/TLD 数据或 ICANN 邮件操作。
  - 存储或导出联系人、邮箱验证地址、税号/证件号等敏感数据。
  - 修改数据库表结构以外的破坏性迁移、改变其他注册商既有行为（统计口径对既有自动续费未知注册商的修正除外）、新增表格或列宽协议。
  - 未经确认的真实 NS 写入。

### 约束与正确结果依据

- 数据不变量：
  - Wix 凭据为 `apiKey` + `accountId`（`apiSecret=""`）；账号缺少 `account_id`、`api_key` 或至少一个合法域名时不得测试成功/导入/同步。
  - Wix 没有列表端点；同步只能遍历本地规范化、去重后的域名清单（上限 1000），不得请求不存在的 `GET /domains/v1/registered-domains`。
  - 认证/权限/限流/服务/网络错误必须终止同步并置账号 `error`；域名级 404/拒绝可降级占位并继续，占位必须带 `syncError` 与 `flags.detailMissing=true`。
  - 任何持久化 `raw_json`、`flags_json`、日志、前端响应或导出都不得包含 `registrantContact`、`adminContact`、`techContact`、`tldData`、`pendingEmails`、`unverifiedEmails`、`subscriptionId`、API Key。
  - `expiresAt`/`renewalAt` 为 `null`；`autoRenew` 与 `locked` 为未知，不得显示为关闭/未锁或导出为布尔值。
  - 仅 `icannVerification.status` 可用时按 `PENDING → pending_verification`、`DEACTIVATED → suspended`、`VERIFIED`/缺失 → `unknown` 映射，不推断 `active`。
  - NS 写入要求目标恰好 2 个不同主机名；写入成功后必须回读；回读失败返回空数组并由上层标记 `unknown`。
- 错误与恢复：
  - `PROVIDER_AUTH`：账号置 `error`，全量刷新按既有规则自动跳过；提示检查 API Key 与 Manage Domains 权限，不回显凭据。
  - `PROVIDER_RATE_LIMITED`：不自动重试；等待后手动重试。
  - 单域名 `DOMAIN_NOT_FOUND` 或可容忍业务拒绝：占位保留，其他域名继续同步。
  - 同步失败不删除旧域名缓存；清单更新后重新同步按新清单删除陈旧域名；迁移失败可回滚代码并保留新增列。
- 质量目标：清单 100 个域名按默认 1000ms 间隔串行读取；测试可通过 `WIX_DETAIL_DELAY_MS=0` 关闭等待；同步 lane 并发 1；不引入首屏包体变化（仅服务端逻辑与少量表单文案）。
- 正确结果依据：Wix 官方 API Reference（Registered Domains 的 Get/Update 对象、Domains skills、认证与权限、错误说明）、`@wix/domains` / `@wix/auto_sdk_domains_registered-domains@1.0.36` 类型定义（无 list 方法）、Wix 官方 API Keys 与限流文档，以及 2026-12-18 本机只读探测、Wix 后台核对与官方文档核对结果（Registered Domains API 对全权限 API Key 仍返回 403，要求未公开的内部权限；账号级操作按官方文档应使用 API key）。

### 验收条件

- AC-01 [MUST]：Given 打开账号页新增/编辑弹窗，When 选择 Wix，Then 注册商选项显示“Wix（真实 API）”，显示“Account ID”“API Key”“域名清单”字段且不要求 API Secret；账号表使用现有共享表格结构与 `ProviderBadge` 显示 `W Wix` 徽标；不新增近似表格或一次性表格样式。
- AC-02 [MUST]：Given 配置目录存在 `wix.csv`（表头 `account,password,api_key,account_id,domains`），When 读取导入列表，Then 文件识别为 `wix`；行凭据为 `{ apiKey, apiSecret: "", accountId }`，`domains` 规范化为去重域名数组，`password` 不进入凭据且与 `api_key` 在预览中掩码；缺少 `api_key`/`account_id`/合法域名时该行标记 `missing` 并显示可读原因；`account_id` 或清单变化会被识别为 `update`，导入后保留原域名缓存与上次同步时间。
- AC-03 [MUST]：Given 填写合法 Account ID、API Key 与至少一个域名，When 测试连接，Then 调用 `GET /domains/v1/registered-domains/{首个域名}` 并返回成功与清单域名数；Given 返回 403/权限错误，Then 返回提示 API Key 无效或缺少 Manage Domains 权限的失败信息且不回显 API Key/Account ID；Given 未填域名，Then 返回需要至少一个域名的明确错误。
- AC-04 [MUST]：Given 账号清单包含多个域名，When 同步账号，Then 按清单顺序串行调用 `GetRegisteredDomain`（默认 1000ms 间隔，可被 `WIX_DETAIL_DELAY_MS` 覆盖），不请求不存在的集合端点；进度统计正确记录 `detailRequests/detailTargets/detailFailures/listOnly`；域名级 404/拒绝生成带 `syncError` 与 `detailMissing` 的占位记录并继续；401/403/429/5xx/网络错误终止同步并把账号置 `error`；清单移除的域名在下次同步后被删除；Wix lane 并发为 1。
- AC-05 [MUST]：Given `GetRegisteredDomain` 返回域名对象，When 映射并入库，Then `domain/tld/nameServers/createdDate/updatedDate/addons/icannVerification.status` 按设计表映射；`nameServers` 小写去尾点且 `provider="wix"`；`PENDING/DEACTIVATED/VERIFIED/缺失` 分别映射为 `pending_verification/suspended/unknown/unknown`；`expiresAt/renewalAt` 为 `null`；`autoRenew`/`locked` 标记未知；联系人、TLD 数据、待验证邮箱与 `subscriptionId` 不出现在 SQLite `raw_json`/`flags_json`、日志、前端响应或导出中。
- AC-06 [MUST]：Given Wix 域名展示在域名表、移动卡片、详情抽屉与导出中，When 读取自动续费与转移锁，Then 界面显示 `—`，导出 `auto_renew` 与 `locked` 为空；`registration_date` 使用 `createdDate` 并格式化为日期，`verification_status` 使用 ICANN 验证状态，`ns_provider` 为 `wix`，其余不支持字段为空；统计 `autoRenewOff` 与 `lockOff` 不把未知字段的域名计入关闭/未锁。
- AC-07 [MUST]：Given 可写 Wix 账号域名与目标 NS，When 目标 NS 数量不是 2，Then 预览/计划将该项标记为不可执行（风险码 `PROVIDER_NAMESERVER_LIMIT`）且 `applyPreview` 拒绝执行；When 目标为 2 个不同 NS，Then 调用 `PATCH /domains/v1/registered-domains/{domain}`，body 为 `registeredDomain{domain,nameServers[2]}` 与 `fieldMask:"nameServers"`，成功后回读 `GetRegisteredDomain` 并返回回读 NS；回读失败返回空数组交由上层标 `unknown`；4xx/429/5xx 返回失败且不自动重试。
- AC-08 [MUST]：Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 类型检查、lint、shared/server/desktop/web 测试与首屏预算通过；实际入口重启加载最新构建后，待用户为 API Key 勾选 Manage Domains 权限并在 `wix.csv` 补齐至少一个已注册域名后，完成配置导入、连接测试、真实只读同步与页面/导出走查；浏览器控制台与服务端日志无错误且不含 API Key、Account ID 以外凭据与联系人数据；真实 NS 写入仅在用户给出测试域名、目标 NS 与可写确认后执行，否则只做 fixture 验证并明确标注未执行。

### 风险与恢复边界

- 影响面：共享 provider 元数据与能力/未知字段映射、账号摘要 DTO 与账号输入/测试接口、数据库新增 `domain_inventory_json` 迁移、Wix 适配器与同步 lane、账号目录导入、账号页字段与帮助文案、导出/统计、文档与测试；不修改其他注册商 API 路径。
- 风险等级：L3（新增外部 API 凭据与写入路径；公开 API 能力不完整且 Wix 平台对 Registered Domains API 的 API Key 权限映射不一致，全权限账号级 Key 仍返回 403 缺内部权限；通过清单约束、固定错误映射、敏感字段剔除、写入前校验和回读、fixture 测试收敛；真实读取与写入待 Wix 侧修复/开放权限后验证，真实写入默认不执行）。
- 恢复边界：迁移仅新增列；代码回滚不影响既有账号；已导入 Wix 账号可在账号页移除并清理凭据/清单/域名缓存；`WIX_API_BASE` 可指向测试替身；测试域名与权限调整由用户在 Wix 控制台完成。

### 设计说明

实现方案、API 映射、机制图、字段脱敏、状态与错误映射、失败与回滚见 [Wix 真实接入（受限）](../design/wix-live.md)。

### 任务

- T-01：实现共享 provider 元数据、账号清单迁移/API 与 Wix API 客户端/映射/适配器。
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-06
  - 依赖：无
  - 范围：`packages/shared/src/status.ts`、`packages/shared/src/schemas.ts`、`apps/server/drizzle/0006_account_domain_inventory.sql`、`apps/server/src/db/schema.ts`、`apps/server/src/accounts/`、`apps/server/src/providers/wix/`、`apps/server/src/providers/index.ts`、`apps/server/src/routes/accounts.ts`、`apps/server/src/export/domain-export.ts`、`apps/server/src/domains/query.ts` 及测试
  - 完成：适配器、清单存储、未知字段展示/导出与统计按契约工作，fixture 覆盖正常/边界/失败路径
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、Web 测试
  - 证据：E1（`pnpm check`：shared 25、server 333 通过 + 2 跳过、desktop 21、web 29、ops 25、windows 5、electron 6，Biome 0 error；Wix 相关测试文件见设计文档）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无（真实读取受 Wix 平台 API Key 权限映射阻塞，不影响 fixture 验证，见 AC-08）
- T-02：接入账号目录导入、账号页字段/徽标与 NS 预览限制。
  - AC：AC-01、AC-02、AC-06、AC-07
  - 依赖：T-01
  - 范围：`apps/server/src/import/account-directory.ts`、`apps/server/src/routes/import.ts`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/components/DomainTable.tsx`、`apps/web/src/components/DomainDrawer.tsx`、`apps/server/src/nameservers/service.ts`、`apps/server/src/nameservers/batches.ts`、`apps/web/src/styles.css` 及测试
  - 完成：导入识别、掩码、更新语义、账号页字段、未知字段展示与 NS 限制生效
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E2（`pnpm check`/`pnpm build`；实际入口 `http://192.168.1.22:8765/` 走查：Wix 添加弹窗字段、`wix.csv` 预览掩码/缺少凭据提示、1280 账号表无横向溢出、控制台与服务端日志无错误）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无（未创建真实 Wix 账号，Wix 行视觉与徽标未在真实入口直接观察）
- T-03：同步文档、执行完整检查与实际入口验证并回写证据。
  - AC：AC-08
  - 依赖：T-02
  - 范围：`docs/design/wix-live.md`、`docs/specs/0011-wix-live.md`、`docs/provider-api-notes.md`、`docs/design/api-contract.md`、`docs/design/account-directory-import.md`、`docs/specs/README.md`、`README.md`
  - 完成：文档与实现一致；真实只读验证未完成并已记录 Wix 平台阻塞证据，未执行项明确标注
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E1、E2；E3 BLOCKED（Wix 平台 API Key 权限限制：同一全权限 Key 其他 Domains 端点 200，`registered-domains` 403 缺内部权限 `premium:domains:v1:registered_domain:get_registered_domain`）
  - 状态：BLOCKED
  - 下一步：等待 Wix 支持修复/开放 API Key 的 Registered Domains 权限（或确认受支持的认证方式）后，执行真实只读配置导入、连接测试、同步、页面/详情/导出走查；真实 NS 写入另需测试域名、目标 NS、可写确认并核对 `fieldMask` 文档差异
  - 阻塞：`wix.csv` 的 `domains` 已填 `brithomehardwareuk.com`，API Key 经 Wix 后台核对为 139 项权限全选（含 Manage Domains）且账号/域名匹配，但 `GET /domains/v1/registered-domains/{domain}` 仍返回 403 `DOMAINS_PERMISSION_DENIED`，要求公开文档与 API Keys Manager 均未列出的内部权限 `premium:domains:v1:registered_domain:get_registered_domain`；用户另试的第二个全权限 Key 同样失败；真实 NS 写入还需测试域名、目标 NS 与可写确认

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | Wix 官方 API Key/权限文档；现有账号页 UI 规则 | `status.ts`、`AccountsPage.tsx`、`ProviderBadge`、`styles.css` | test/manual | E2（Wix 选项、Account ID/API Key/域名清单字段、说明与保存禁用通过；用户已导入 Wix 账号，实际入口账号表显示 `W Wix` 徽标与失败状态） | PASS |
| AC-02 | 配置目录 CSV 现状；现有导入规则 | `import/account-directory.ts`、`accounts/live.ts`、`db/schema.ts` | test/manual | E1（wix-import 用例）、E2（wix.csv 预览列/掩码/缺少凭据提示；补齐 domains 并导入后显示 domains=brithomehardwareuk.com 与“未变化”） | PASS |
| AC-03 | Wix Registered Domains Get 文档；2026-12-18 只读探测与后台核对 | `providers/wix/api.ts`、`providers/wix/wix.ts` | test + 真实读取（被 Wix 平台 403 阻塞） | E1（200/403/404/缺域名、错误不含凭据）；E3 实测全权限 API Key 仍 403，真实成功路径未执行 | PASS（fixture；真实读取并入 AC-08 BLOCKED） |
| AC-04 | Wix 公开 API 无列表端点；现有同步任务模型 | `providers/wix/wix.ts`、`accounts/sync-runs.ts` | test | E1（wix-provider/wix-account：清单串行、占位、致命错误终止、lane=1、清单 PATCH 重同步） | PASS |
| AC-05 | Wix Registered Domain 对象 Schema；隐私最小化约束 | `providers/wix/map.ts` | test | E1（wix-map/wix-account：状态、时间戳、addons、联系人/TLD/邮箱/subscriptionId 剔除） | PASS |
| AC-06 | 未知字段不猜测约束；现有导出/统计契约 | `status.ts`、`DomainTable.tsx`、`DomainDrawer.tsx`、`domain-export.ts`、`domains/query.ts` | test | E1（wix-export、wix-account 统计 autoRenewOff=0/lockOff=0；DomainTable/DomainDrawer 使用已知映射显示 `—`；真实 Wix 行视觉未直接观察） | PASS |
| AC-07 | Wix Update Registered Domain 文档（恰好 2 个 NS、限制状态）；现有回读协议 | `providers/wix/wix.ts`、`nameservers/service.ts`、`nameservers/batches.ts` | test | E1（wix-provider PATCH body/回读/失败映射；wix-account 预览不可执行与 apply 409；未对真实域名写入） | PASS |
| AC-08 | 项目交付门禁 | 全量检查、实际入口、文档 | test/build/manual | E1、E2；E3 因 Wix 平台 API Key 权限映射阻塞未执行（`domains` 与权限已补齐，两枚全权限 Key 均 403 缺内部权限 `premium:domains:v1:registered_domain:get_registered_domain`） | BLOCKED |

### 验证证据

- E1：`pnpm check` 退出码 0（2026-12-18）。shared 7 文件/25 测试；server 43 文件/333 通过 + 2 跳过；desktop 21；web 29；ops 25；package-windows 5；package-electron 6；Biome 0 error（221 条既有 warning）。新增 Wix 测试：`wix-map.test.ts`、`wix-provider.test.ts`、`wix-import.test.ts`、`wix-export.test.ts`、`wix-account.test.ts` 与 shared `domains.test.ts`/`status.test.ts`。
- E2：`pnpm build` 退出码 0（2026-12-18），首屏预算通过（`index-oSxFaGRE.js` 357.13 kB / 110.31 kB gzip）。实际入口 `http://192.168.1.22:8765/`（`pnpm ops restart --lan --host 192.168.1.22 --port 8765`，健康接口 200，startedAt `2026-12-18T07:23:02.199Z`）走查：Wix 添加弹窗字段与说明正常且无提前报错；`wix.csv` 预览为 `account/password(掩码)/api_key(掩码)/account_id/domains`，domains 为空时显示缺少凭据提示，补齐 `brithomehardwareuk.com` 并导入后显示 domains 明文与“未变化”；用户导入 Wix 账号并触发强制同步后，账号总数 27、Wix 账号行显示 `W Wix` 徽标与失败状态，错误为“Wix API Key 缺少 Domains（Manage Domains）权限，或无权访问该账号。”，无域名入库；1280 视口无页面横向溢出，账号表表头宽度与样式一致（200/130/90/120/100/196/112），控制台 0 条，服务端日志无 warn/error/4xx/5xx 且不含 API Key。
- E3：BLOCKED（Wix 平台 API Key 权限映射）。Wix 后台核对：`wix.csv` 使用的账号级 API Key 139 项权限全部勾选（All sites，含 Manage Domains、Manage Premium Subscriptions），`Save & Close` 为禁用状态，账号 ID 与 `wix-account-id` 一致；`brithomehardwareuk.com` 在该账号 Domains 页的未分配域名列表中（Wix 注册，续费日 2027-12-17）。直接调用同一 Key：`/domains/v1/dns-zones/brithomehardwareuk.com`、`/premium/domains/v1/dns-propagations/brithomehardwareuk.com`、`/domains/v1/connected-domains` 均 HTTP 200；`GET /domains/v1/registered-domains/brithomehardwareuk.com` 返回 403 `DOMAINS_PERMISSION_DENIED`，描述 `Permission denied 'premium:domains:v1:registered_domain:get_registered_domain'`；用户另试的第二个全权限 Key 同样失败，等待约 35 分钟重试仍为 403。文档核对：API Reference 的 Get/Update Registered Domain 仅列 `Manage Domains: SCOPE.ACC-DC-PREMIUM.MANAGE-DOMAINS`；API Keys Manager 139 项权限中无该内部 scope；Wix 官方 Domains skills 文档声明这些调用运行在用户上下文、“never as an app, and never with an API key or an integration token”，并把 403 解释为无法用当前账号读取域名；Wix Authentication/Admin Operations 文档说明账号级操作与外部集成应使用 API key，OAuth 客户端凭据只覆盖项目自己的站点，REST 不支持以 Wix 用户身份认证。结论：Wix 平台侧权限映射不一致或 Registered Domains API 尚未向 API Key 开放，需 Wix 支持修复/确认后才能执行真实只读同步、页面/详情/导出走查与真实 NS 写入；真实 NS 写入另需测试域名、目标 NS、可写确认，并需注意 `fieldMask` 文档差异（API Reference `"nameServers"` vs Domains skills `{ "paths": ["name_servers"] }`）。

### 规格变更记录

- 2026-12-18：新建 SPEC-0011（受限 Wix 真实接入）与设计说明；记录公开 API 无全量列表、缺到期/续费/锁/生命周期字段、NS 恰好 2 个、当前 Key 缺 Manage Domains 权限与 `wix.csv` 字段补齐情况。
- 2026-12-18：补充 E3 阻塞证据：`wix.csv` 已填 `brithomehardwareuk.com`，API Key 经 Wix 后台核对为 139 项权限全选，但 `registered-domains` 仍 403 缺内部权限 `premium:domains:v1:registered_domain:get_registered_domain`；同一 Key 的 `dns-zones`/`dns-propagations`/`connected-domains` 为 200；用户导入 Wix 账号并强制同步失败（账号行显示失败，无域名入库）；Wix Domains skills 文档声明用户上下文且不可用 API key，Authentication/Admin Operations 文档说明账号级操作应使用 API key、OAuth 客户端凭据仅覆盖项目自己的站点；AC-08/T-03 保持 BLOCKED；记录 PATCH `fieldMask` 文档差异。
- 2026-12-24：新增 [SPEC-0035](0035-wix-premium-assets.md)，通过官方 Premium Assets V2 自动发现账号域名并同步到期/自动续费/隐私/注册商有效性；原“不自动发现/不获取到期与自动续费/Premium 接口不可用”等非目标由 SPEC-0035 取代，真实账号 10 个域名已通过实际入口同步；原 `registered-domains` 403 与 NS 写入未验证结论仍成立。
- 2026-12-24：补充真实 NS 写入结果：`PATCH /domains/v1/registered-domains/epicesensfr.com`（目标 `alexa.ns.cloudflare.com`/`lou.ns.cloudflare.com`）经实际入口提交后生效，`GET` 回读仍 403，操作项 `unknown`/`READBACK_UNVERIFIED`，注册局 RDAP 随后返回目标 NS；原“真实 NS 写入未验证”结论由 [SPEC-0035](0035-wix-premium-assets.md) 变更记录更新。
- 2026-12-26：Premium Assets 分页同步按 [SPEC-0045](0045-sync-rate-limit-optimization.md) 改用账号凭据级 1000ms 请求开始间隔队列（首请求立即）；Wix lane 并发保持 1，写入/回读语义不变。
