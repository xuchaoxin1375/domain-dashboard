## SPEC-0041：Dynadot 真实接入

- 状态：Accepted（2026-12-25 用户确认规格并实现；AC-01–AC-08 VERIFIED；AC-09 中 typecheck/test/build/实际入口已通过，但 `pnpm check` 被既有未跟踪文件 `prototype/filter-popover-draft.html` 的 lint 错误阻断，待清理/忽略后复跑；真实 Dynadot API 未实测，相关项为 NOT_RUN）
- 日期：2026-12-25
- 关联：[设计说明（兼任机制图）](../design/dynadot-live.md)、[API 契约](../design/api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[账号目录导入与批量同步](../design/account-directory-import.md)

### 目标与用户结果

- 目标：基于 Dynadot 官方 RESTful API v2 文档，把 Dynadot 作为可读写的 live 注册商接入现有账号、同步、导出与名称服务器变更框架；本轮无真实账号，使用 fixture/单测与构建验收，明确标注真实 API 未实测。
- 用户/角色：持有 Dynadot API Key + API Secret 的本地单用户域名管理员，通过 `dynadot.csv` 或账号配置弹窗维护账号。
- 成功结果：账号配置可导入/保存 Dynadot 凭据并在账号页看到 `D Dynadot`；域名同步读取全部状态域名（`status=all`）的完整字段；列表/详情/导出显示状态、注册/到期日期、自动续费、转移锁、隐私与名称服务器；可预览并提交通用 2–6 个名称服务器写入，写后回读确认；界面与文档明确说明接口基于官方 Beta 文档、尚未用真实账号验证。

### 范围

- 包含：
  - 共享 provider 元数据：`PROVIDERS`/标签 `Dynadot`/短字 `D`/`available=true`/`integration=live`/凭据种类 `key-secret`/能力矩阵/自动续费与锁定已知/NS 上限 2–6/DNSSEC 不支持。
  - 服务端 Dynadot RESTful v2 客户端：Bearer + `X-Signature` HMAC-SHA256 签名、`X-Request-ID`、超时、无自动重试、错误映射、`DYNADOT_API_BASE` 与 `DYNADOT_DETAIL_DELAY_MS` 测试覆盖。
  - 连接测试与账号资料刷新（`GET /accounts/info`）；分页域名列表同步（`GET /domains?status=all&page=&page_size=100`，不逐域名请求详情）；单域名详情（`GET /domains/{domain}`）；名称服务器更新（`PUT /domains/{domain}/nameservers` + 回读）。
  - 字段/状态映射、脱敏、导出 `registration_date` 等映射。
  - 账号配置 CSV 导入、客户端 CSV 上传、账号页文案、ProviderBadge 颜色与文档更新。
  - fixture/单测覆盖签名、分页、字段映射、导入、导出、账号流程与 NS 写入/回读。
- 不包含：
  - Dynadot API3（`/api3.json`/`.xml`）；注册、续费、转移、删除、联系人、隐私/锁定/自动续费写入、DNS 记录、邮件/域名转发、DNSSEC、订单/余额查询。
  - 沙箱环境切换 UI/CSV 字段；真实账号或沙箱联调。
  - 数据库迁移、既有注册商行为变更、表格结构或列宽协议变更。
  - 未经用户确认对真实域名执行写入。
- 支持范围：现有 Windows 11 + Node 24.x + pnpm 12.x 运行矩阵；默认生产地址 `https://api.dynadot.com/restful/v2`。

### 约束与正确结果依据

- 数据与安全不变量：
  - 凭据为 `{ apiKey, apiSecret }`，仅 AES-256-GCM 密文入库；`api_secret`/`apiSecret` 不在预览、响应、日志、导出或文档示例中出现明文；测试断言响应/错误消息不含 key/secret。
  - 请求签名必须为 `Base64(HMAC-SHA256(apiSecret, apiKey + "\n" + pathAndQuery + "\n" + requestId + "\n" + body))`，其中 `pathAndQuery` 含 `/restful/v2` 前缀与查询串，`body` 与实际发送字节一致；`Authorization: Bearer <apiKey>`、`X-Request-ID` 为非空 UUID、`X-Signature` 使用该签名。
  - 域名同步必须带 `status=all`，否则默认 `active` 会漏掉过期/宽限/其他状态；`page_size=100`（文档允许）并以 `pagination_result.has_next_page` 推进；空页、无下一页、达到 total、重复/不前进页或 500 页上限停止，不无限循环。
  - 同步列表响应中的 `domain_info_list` 直接提供完整字段；不得每域名额外调用详情接口。请求间隔默认 1000ms（`DYNADOT_DETAIL_DELAY_MS` 可覆盖），sync lane 并发 1（2026-12-26 起由 [SPEC-0045](0045-sync-rate-limit-optimization.md) 调整为并发 3，按 API Key 共享 1000ms 请求开始间隔队列）。
  - 账号资料仅允许刷新 `email`/`name`（取 `account_contact.email` / `account_contact.name`），保留 `loginName` 和配置来源资料；地址/电话/传真/余额/花费/币种等不保存、不返回、不记录；资料失败不改变测试/同步结果。
  - `raw`/`flags` 仅存白名单字段；不保存联系人、备注、文件夹、DNS/转发配置、余额等；`nameserversKnown=false` 时 NS 为空且不得当作“无 NS”。
  - 状态映射：`active` 按到期日与 30 天窗口映射 `active/expiring/expired/unknown`（`disabled`/`hold` 为真时 `suspended`）；`deleted grace`→`grace`；`expired*`→`expired`；`transferaway*`→`transferring`；其他终态/未知→`unknown` 并保留 `statusRaw`。
  - 自动续费：`auto`/`auto-renew`/`auto renew`→true；`donot`/`do not renew`/`reset`/`manual`/`manual renewal`/`no renew option`→false；缺失/未知时 `flags.autoRenewKnown=false`；`PROVIDER_AUTO_RENEW_KNOWN.dynadot=true`。锁定：布尔/yes/no/1/0 解析，`PROVIDER_LOCK_KNOWN.dynadot=true`。隐私：`full`/`full privacy`/`partial`/`enabled`→true，`off`/`none`/`privacy off`/`disabled`→false，保留 `privacyRaw`。
  - 时间：`expiration_date`/`registration_date` 按 Long 毫秒解析（兼容秒与 ISO 并在 flags 记录单位），无效为 null；`renewalAt=null`；导出 `registration_date` 取 `flags.registrationDate`。
  - NS：`PROVIDER_NAMESERVER_LIMITS.dynadot={min:2,max:6}`；适配器校验 2–6 个不同合法 FQDN（小写去尾点）后才发请求；写入成功后等待间隔再 `GET /domains/{domain}` 回读，回读匹配→`succeeded`，非空不一致→`unknown`，空回读/回读失败→`presumed_success` + `READBACK_UNVERIFIED`；写失败不自动重试。
  - 401/403（非挑战）→`PROVIDER_AUTH`；429→`PROVIDER_RATE_LIMITED`；400/404/409 或 HTTP 200 业务 `code>=400`→`PROVIDER_REJECTED`（单域名 404→`DOMAIN_NOT_FOUND`）；5xx→`PROVIDER_ERROR`；网络/超时→`PROVIDER_UNAVAILABLE`；Cloudflare 挑战 HTML→`PROVIDER_EGRESS_BLOCKED`；不自动重试。
- 正确结果依据：
  - 2026-12-25 通过真实浏览器读取的 Dynadot 官方 RESTful API 文档：`GET /accounts/info`、`GET /domains`、`GET /domains/{domain_name}`、`PUT /domains/{domain_name}/nameservers` 的参数、响应字段、签名构造、错误码、Rate Limiting 与 Sandbox 说明。
  - `docs/design/dynadot-live.md` 的字段映射表与机制图；现有仓库注册商接入约定（`docs/provider-api-notes.md`、`docs/design/ultahost-live.md`、`docs/design/namesilo-live.md`）。
  - 由于无真实账号，真实服务端行为（签名是否被生产/沙箱接受、字段读取值）不在本轮已证范围内，测试只能证明按官方文档契约实现。

### 验收条件

- AC-01 [MUST]：Given 打开账号页与导出/筛选界面，When 查看可用注册商，Then Dynadot 进入 provider 元数据：标签 `Dynadot`、短字 `D`、`available=true`、`integration=live`、`credentialKind=key-secret`；账号页说明包含 Dynadot 的 API Key + API Secret 与“基于官方文档、未用真实账号验证”提示；`ProviderBadge` 显示 `D Dynadot` 且 `.provider-dynadot .provider-mark` 有独立颜色；不新增近似表格或私有表格样式。
- AC-02 [MUST]：Given 配置目录存在 `dynadot.csv`（`account`/`label`、`api_key`、`api_secret`），When 导入预览/应用，Then 识别为 `dynadot`，凭据为 `{apiKey, apiSecret}`；字段别名按设计解析；缺少任一凭据时该行标记 `missing` 并提示“缺少 api_key 或 api_secret。”；`api_key`/`api_secret` 在预览掩码；凭据变化识别 `update`/`unchanged`，仅资料变化保留连接状态与同步时间；客户端 CSV 上传接受 `dynadot` 并目标为 `dynadot.csv`，缺少 `api_key`/`api_secret` 列报行级/文件级错误。
- AC-03 [MUST]：Given 任意 Dynadot API 请求，When 客户端发出请求，Then 携带 `Authorization: Bearer <apiKey>`、非空 UUID `X-Request-ID`、`X-Signature`（按 `apiKey + "\n" + pathAndQuery + "\n" + requestId + "\n" + body` HMAC-SHA256 后 Base64）、`Accept: application/json`、`Content-Type: application/json`；查询串参与签名；默认基址 `https://api.dynadot.com/restful/v2`，`DYNADOT_API_BASE` 可覆盖；超时 20s、不自动重试；请求头/错误消息/日志不含 secret 或签名。
- AC-04 [MUST]：Given 合法/非法 Dynadot 凭据与各类失败响应，When 调用连接测试 `POST /accounts/:id/test`，Then 成功调用 `GET /accounts/info` 并返回成功消息；401/403→认证失败提示；429→限流提示；400/404/409 或 HTTP 200 业务 `code>=400`→拒绝类安全消息；5xx→服务错误；网络/超时→不可用；Cloudflare 挑战 HTML→`PROVIDER_EGRESS_BLOCKED` 且不标记为认证失败；测试成功后复用同次 `account_info` 刷新账号资料（`email`/`name`，不重复请求），资料失败不改变测试结果，不保存地址/电话/余额等字段。
- AC-05 [MUST]：Given 账号下有多个域名（含非 active 状态），When 同步，Then 调用 `GET /domains?status=all&page=1&page_size=100` 并按 `pagination_result.has_next_page`/`page`/`total` 分页，请求按 API Key 共享队列以 `DYNADOT_DETAIL_DELAY_MS`（默认 1000ms）开始间隔节流（首请求不等待）；空页/无下一页/达到 total/重复页/不前进/500 页上限安全停止；同步不逐域名请求详情；认证/限流/5xx/网络/挑战/解析错误终止并置账号 `error`；陈旧域名被删除；`PROVIDER_CONCURRENCY.dynadot=3`（SPEC-0045 起，原为 1）；进度统计 `listRequests/pages` 正确。
- AC-06 [MUST]：Given `domain_info_list[]` 或 `GET /domains/{domain}` 响应，When 映射并入库，Then 字段按设计表映射：状态（含 `active` 到期窗口、`disabled`/`hold`、`deleted grace`、`expired*`、`transferaway*`、其他 unknown）、`registration_date`/`expiration_date`（毫秒/兼容秒/ISO）、`renew_option` 自动续费与 `autoRenewKnown`、`locked`、`privacy` 与 `privacyRaw`、`glue_info` 的 `glue_type`/`nameserver_list` 与 `nameserversKnown`；`renewalAt=null`；`raw`/`flags` 仅含白名单字段，不含联系人/备注/文件夹/DNS/转发/余额等；响应与日志不含凭据；单域名 404 映射 `DOMAIN_NOT_FOUND`。
- AC-07 [MUST]：Given Dynadot 域名出现在域名列表、筛选、统计、详情抽屉与 XLSX/CSV 导出，When 展示/导出，Then 自动续费与转移锁按真实布尔值展示并进入既有统计口径；名称服务器显示解析出的主机名（缺失显示 `—` 且标记未知）；导出 `registration_date` 取 `flags.registrationDate`、`auto_renew`/`locked`/`privacy` 输出布尔、`nameservers` 以分号连接、`renewal_at` 为空、`ns_provider` 输出 `dynadot`；`PROVIDER_DNSSEC_SUPPORTED.dynadot=false`，NS 预览沿用未知风险；不新增表格结构或私有样式。
- AC-08 [MUST]：Given Dynadot 可写账号域名与目标 NS，When 预览/计划并 apply，Then 目标 2–6 个合法唯一 FQDN 可执行，越界标记 `PROVIDER_NAMESERVER_LIMIT`/`TOO_FEW_NAMESERVERS`/`TOO_MANY_NAMESERVERS`；适配器校验后发出 `PUT /domains/{domain}/nameservers`，body 为 `{ nameserver_list: [...] }`；成功后等待 `DYNADOT_DETAIL_DELAY_MS` 再 `GET /domains/{domain}` 回读：匹配→`succeeded` 并更新本地 NS；非空不一致→`unknown` 并保留回读；空回读/回读失败→`presumed_success` + `READBACK_UNVERIFIED` 且提供安全核对提示；4xx/409/429/5xx/网络/挑战返回 `ok=false` 且不自动重试；回读后失败不把旧值写成新值。
- AC-09 [MUST]：Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 类型检查、lint、shared/server/desktop/web/scripts 测试与首屏预算通过；实际入口加载最新构建后，账号页帮助文案、配置导入预览、ProviderBadge、域名空态/无数据场景与导出/NS 文案无控制台错误且无凭据泄露；`.env.example`、`docs/provider-api-notes.md`、README 与 OpenAPI 快照与实现一致；真实连接测试/同步/NS 写入按“未执行（无真实账号）”记录，不以 fixture 通过冒充真实 API 验证。

### 风险与恢复边界

- 影响面：共享 provider 元数据与能力/限制/DNSSEC 映射；服务端新增 Dynadot API 客户端、映射、适配器、同步并发与导入/导出分支；账号页帮助文案与徽标样式；文档、环境变量与 OpenAPI 快照。
- 风险等级：L3（新增外部 API 凭据、签名认证与写路径；官方文档标注 Beta 且无真实账号验证，字段/错误语义可能变化；通过文档实读、严格签名、白名单脱敏、回读校验、清晰未知/失败语义和 fixture 测试收敛；真实写入默认不执行）。
- 恢复边界：无数据库迁移；回滚代码即可移除 Dynadot provider/适配器与文案，已导入账号/域名可在界面移除；同步失败保留旧缓存并置 `error`；`DYNADOT_API_BASE` 可指向本地替身；NS 写入无法回读时以 Dynadot 控制台为准，不自动重试。

### 设计说明

实现方案、官方文档实查结论、端点与字段映射、签名机制、同步/NS 写入 Mermaid 机制图、脱敏与失败回滚见 [Dynadot 真实接入](../design/dynadot-live.md)。

### 任务

- T-01：共享元数据与 Dynadot API 客户端/映射/适配器。
  - AC：AC-01、AC-03、AC-04、AC-05、AC-06、AC-08
  - 依赖：无
  - 范围：`packages/shared/src/status.ts`、`packages/shared/src/dnssec.ts`、`apps/server/src/providers/dynadot/`、`apps/server/src/providers/index.ts`、`apps/server/src/accounts/sync-runs.ts`、相关测试
  - 完成：签名/请求头/fixture 错误映射/连接测试/资料刷新/分页同步/映射/单域名/NS 写入回读单测通过
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：E1（shared 72；server 497 通过 + 2 跳过；新增 5 个 Dynadot 测试文件并通过）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：接入账号配置导入、导出、界面文案与 NS 预览/执行链路。
  - AC：AC-01、AC-02、AC-07、AC-08
  - 依赖：T-01
  - 范围：`apps/server/src/import/account-directory.ts`、`apps/server/src/import/account-upload.ts`、`apps/server/src/export/domain-export.ts`、`apps/server/src/routes/accounts.ts`（如凭据校验需要）、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/styles.css`、相关测试
  - 完成：`dynadot.csv` 导入/上传/掩码/缺失/更新、导出映射、账号页文案与徽标颜色、NS 2–6 预览/apply/回读结果测试通过
  - 验证：`pnpm test`、`pnpm build`
  - 证据：E1（`dynadot-import.test.ts`、`dynadot-export.test.ts`、`dynadot-account.test.ts`、`account-config-upload.test.ts` 更新）；E2（`pnpm build` 首屏预算通过，`assets/index-BkkVJO5H.js` 371.99 kB/114.54 kB gzip）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档、契约快照与验证证据回写。
  - AC：AC-09
  - 依赖：T-02
  - 范围：`docs/provider-api-notes.md`、`README.md`、`.env.example`、`docs/design/openapi.json`、`docs/specs/README.md`、`docs/specs/0041-dynadot-live.md`、`docs/design/dynadot-live.md`、实际入口走查
  - 完成：文档/环境变量/OpenAPI 与实现一致；typecheck/test/build/实际入口通过；真实 API 项目标注 `NOT_RUN` 与原因；`pnpm check` 待清理既有未跟踪 prototype 文件后复跑
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、实际入口走查、`pnpm check`
  - 证据：E1/E2/E3；`pnpm check` 因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 lint 错误未通过（非本次改动，详见 E3）
  - 状态：IN_PROGRESS
  - 下一步：清理或忽略 `prototype/filter-popover-draft.html` 后复跑 `pnpm check` 收口
  - 阻塞：既有未跟踪 prototype 文件 lint 错误（需文件所有者处理，不擅自删除）

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 共享 provider 元数据约定；现有账号页 UI | `packages/shared/src/status.ts`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/styles.css`、`ProviderBadge` | test/manual | E1/E3（status.test、实际入口账号页 Dynadot 文案、构建 CSS 含 `.provider-dynadot`、控制台 0 错误） | PASS |
| AC-02 | `dynadot.csv` 列约定；现有账号导入规则 | `apps/server/src/import/account-directory.ts`、`apps/server/src/import/account-upload.ts` | test | E1（`dynadot-import.test.ts` 与 `account-config-upload.test.ts` 覆盖解析/别名/掩码/缺失/更新/上传校验） | PASS |
| AC-03 | Dynadot 官方文档：Bearer、X-Signature、X-Request-ID、URL 与错误格式 | `apps/server/src/providers/dynadot/api.ts` | test | E1（`dynadot-provider.test.ts` 校验 HMAC 签名/请求头/查询串/请求体/超时错误映射/无凭据泄露） | PASS |
| AC-04 | Dynadot GET_INFO/错误码/限流/沙箱文档；现有资料刷新约束 | `apps/server/src/providers/dynadot/{api,dynadot}.ts`、`apps/server/src/routes/accounts.ts` | test | E1（`dynadot-provider.test.ts` 连接成功/401/429/500/挑战/资料缓存；`dynadot-account.test.ts` 账号测试只刷新 email/name 且不泄露敏感字段） | PASS |
| AC-05 | Dynadot DOMAIN_LIST 文档（status 默认 active、pagination_result、page_size） | `apps/server/src/providers/dynadot/{api,dynadot,map}.ts`、`apps/server/src/accounts/sync-runs.ts` | test | E1（`dynadot-provider.test.ts` 分页 `status=all&page_size=100`/不逐域名详情/空数据/重复页；`dynadot-account.test.ts` 同步与挑战失败恢复；lane 并发 1） | PASS |
| AC-06 | Dynadot DOMAIN_LIST/DOMAIN_INFO 字段定义；脱敏约束 | `apps/server/src/providers/dynadot/{map,dynadot}.ts`、`apps/server/src/domains/sync.ts` | test | E1（`dynadot-map.test.ts` 状态/日期/隐私/续费/锁/NS/脱敏；`dynadot-account.test.ts` 详情字段与敏感字段剔除） | PASS |
| AC-07 | 现有导出/统计/表格契约；Dynadot 字段映射 | `apps/server/src/export/domain-export.ts`、`packages/shared/src/status.ts` | test | E1（`dynadot-export.test.ts`、`dynadot-account.test.ts` 验证导出 locked/auto_renew/privacy/nameservers/ns_provider/registration_date 与统计） | PASS |
| AC-08 | Dynadot SET_NAMESERVER 文档（PUT/nameserver_list/错误码）；现有 NS 回读语义 | `apps/server/src/providers/dynadot/{api,map,dynadot}.ts`、`apps/server/src/nameservers/service.ts` | test | E1（`dynadot-provider.test.ts` 2–6 校验/未发请求、PUT body 与签名、回读、回读失败 presumed_success、写失败；`dynadot-account.test.ts` 预览/apply 成功与回读不一致 unknown） | PASS |
| AC-09 | 项目交付门禁；现有入口与文档一致性规则 | 全量文件、文档、环境变量、实际入口 | test/build/manual | E1/E2/E3：typecheck/test/openapi/build/实际入口通过；`pnpm check` 因既有未跟踪 `prototype/filter-popover-draft.html` 的 lint 错误未通过；真实 API 项 `NOT_RUN`（无真实账号） | PARTIAL |

### 规格变更记录

- 2026-12-25：新建 SPEC-0041（Dynadot 真实接入）与设计说明；确认范围为只读完整接入 + NS 写入、RESTful v2、仅生产地址（`DYNADOT_API_BASE` 测试覆盖）、直接开放为可用；无真实账号，真实 API 验证待后续补做。
- 2026-12-25：实现并验证；实测官方文档 `DOMAIN_LIST` 返回完整 `domain_info_list` 与 `pagination_result`（不逐域名详情），`status` 默认 `active` 故同步固定传 `status=all`；`GET /accounts/info` 刷新 `account_contact.email/name`；NS 写入应用层 2–6 个并回读。`pnpm typecheck`/`pnpm test`/`pnpm build`/OpenAPI 快照/实际入口通过；`pnpm check` 受既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 lint 错误阻断（非本次改动）。真实 API 项目 `NOT_RUN`。
- 2026-12-26：按 [SPEC-0045](0045-sync-rate-limit-optimization.md) 调整同步节流与并发：`PROVIDER_CONCURRENCY.dynadot` 从 1 提高到 3，不同 API Key 账号可并行；请求共用 API Key 级 1000ms 请求开始间隔队列（首请求立即），写入回读仍保留显式间隔等待。原 AC-05 中 lane 并发 1 与旧 E1 证据由本变更更新；无真实账号状态不变。

### 验证证据

- E1（测试与类型检查，2026-12-25）：`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0（shared 13 文件/72 通过；server 69 文件/497 通过 + 2 跳过；desktop 5 文件/21；web 28 文件/136；ops 30；package-windows 5；package-electron 6）。`pnpm exec biome check apps packages scripts --diagnostic-level=error` 无错误（仅既有 warning）。`pnpm check` 在 `biome check .` 阶段因 `prototype/filter-popover-draft.html`（未跟踪的既有文件）8 条 lint 错误退出 1；本次改动文件不在错误列表中。新增测试：`dynadot-map.test.ts`、`dynadot-provider.test.ts`、`dynadot-import.test.ts`、`dynadot-export.test.ts`、`dynadot-account.test.ts`；更新 `status.test.ts`、`account-config-upload.test.ts`。
- E2（构建与契约，2026-12-25）：`pnpm openapi:generate` 更新 `docs/design/openapi.json`（provider 枚举加入 `dynadot`）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-BkkVJO5H.js` 371.99 kB minified / 114.54 kB gzip）。
- E3（实际入口，2026-12-25）：`pnpm ops status --json`：`running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`（`startedAt=2026-12-25T10:18:27.242Z`，`webBuildId=my2ty1ji-9unsipi6`）；健康接口 200。真实浏览器访问 `http://192.168.1.23:8765/accounts`：标题正常、无登录页、页面显示 Dynadot 说明与“基于官方文档接入，尚未用真实账号验证；NS 变更支持 2–6 个并回读确认”，控制台 0 错误；现有 52 个账号无 Dynadot 账号（未真实接入测试）；服务端日志无错误。真实 Dynadot 连接测试、同步与 NS 写入均未执行（`NOT_RUN`，无账号）。
