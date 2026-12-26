## SPEC-0012：Ultahost 真实接入

- 状态：Implemented（2026-12-18 用户确认规格并实现；AC-01–AC-09 已实现并验证，真实只读同步经过实际入口与 `ULTAHOST_PROXY` 验证通过；后续补充 HTTP/业务成功回显校验与“API 已受理/待确认”操作项消息；真实 NS 写入未执行，按 AC-09 条件仅 fixture 验证）
- 日期：2026-12-18
- 关联：[设计说明（兼任机制图）](../design/ultahost-live.md)、[API 契约](../design/api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[账号目录导入与批量同步](../design/account-directory-import.md)

### 目标与用户结果

- 目标：把 Ultahost 以 live 可写注册商接入既有账号、同步、导出与名称服务器变更框架；支持单个 API Key 凭据、`ultahost.csv` 导入、分页列表 + 逐域名详情同步；允许通过 `update_nameservers` 提交 2–5 个 NS（无法回读验证，结果明确标记未知）；通过 Ultahost 专用可配置代理解决 Cloudflare 挑战。
- 用户/角色：本地单用户域名管理员，持有 Ultahost Client API Key，并通过 `ultahost.csv` 或账号弹窗维护该账号。
- 成功结果：账号页显示 Ultahost 选项与 API Key 字段；`ultahost.csv` 可导入；同步后列表/详情/导出显示真实域名、状态、到期/续费、自动续费与隐私；名称服务器与转移锁明确显示未知；可提交 2–5 个 NS 并在结果中看到“未知/未回读”；直连被 Cloudflare 挑战时配置 `ULTAHOST_PROXY` 后可完成真实同步；界面与文档清楚说明全部限制。

### 范围

- 包含：
  - 共享 provider 元数据：`PROVIDERS`/标签/短字/可用性/live 集成/凭据种类 `token`/能力矩阵/自动续费已知/锁定未知/NS 上限 2–5。
  - 服务端 Ultahost 适配器：`get_domains` 分页、`get_domain` 详情、`update_nameservers` 写入、字段映射、状态映射、脱敏、错误映射、连接测试。
  - Ultahost 专用代理配置 `ULTAHOST_PROXY`（回退 `HTTPS_PROXY`/`HTTP_PROXY`）与 Cloudflare 挑战检测；其他注册商请求不受影响。
  - 账号目录导入：识别 `ultahost` 文件名/`provider` 列；解析 `account`、`password`（忽略）、`api_key`；预览掩码敏感列；更新判断纳入 API Key。
  - 账号页：复用现有弹窗/表格结构，增加 Ultahost 选项、徽标颜色、API Key 字段与限制说明文案。
  - NS 预览/计划/执行：2–5 个上限；Ultahost 当前 NS 未知风险提示；写入成功但无回读时操作项标记 `unknown`；写入失败标记 `failed`。
  - 域名列表/详情/详情抽屉/导出/统计：未知锁定显示 `—` 且不进 `lockOff`；自动续费按 `donotrenew` 映射；注册日期与 `is_premium` 导出映射；名称服务器为空并显示说明。
  - 文档更新：provider API 状态、账号目录导入、API 契约、README 索引与本机真实验证记录；测试与 fixture 覆盖。
- 不包含：
  - 自动续费、锁定、EPP 码、联系人、DNS 记录、注册/续费/转移/删除写操作；不调用 `manage_domain_lock`、`toggle_autorenew`、`get_epp_code`。
  - 通过 RDAP/WHOIS 或浏览器自动化回读 NS/lock；运行时浏览器调用。
  - 新增数据库迁移、修改既有注册商行为、新增表格结构/列宽协议。
  - 未经用户确认对真实 Ultahost 域名执行 NS 写入。
- 支持范围：Windows 11 + Node 24.x + pnpm 12.x（既有支持矩阵）；浏览器/Electron 共用服务端代理逻辑；本机实测代理 `http://127.0.0.1:7897`。

### 约束与正确结果依据

- 数据不变量：
  - Ultahost 凭据仅使用 `apiKey`（`x-api-key`），`apiSecret` 为空；`ultahost.csv` 的 `password` 不进入凭据、SQLite、日志或响应。
  - 同步仅调用 `get_domains` 与 `get_domain`；不调用 `get_epp_code` 或任何写接口。
  - `get_domain`/`get_domains` 不返回名称服务器与锁定状态：所有 Ultahost 域名 `nameservers=[]`、`flags.nameserversKnown=false`、`locked=false` 且 `PROVIDER_LOCK_KNOWN.ultahost=false`；不得从其他字段猜测。
  - `raw_json`、`flags_json`、日志、前端响应和导出不得包含 API Key、`userid`、`orderid`、`subscriptionid`、`additionalnotes`、`reminders`、金额字段、`paymentmethod`。
  - 状态映射：`Active` 按 `expiresAt` 与 30 天窗口映射 `active/expiring/expired/unknown`；`Pending`/`Pending Registration` → `pending_verification`；`Pending Transfer` → `transferring`；`Grace` → `grace`；`Redemption` → `redemption`；`Expired` → `expired`；`Fraud` → `suspended`；其余/未知 → `unknown`。
  - 自动续费：`donotrenew === 0` → `true`，`1` → `false`，`PROVIDER_AUTO_RENEW_KNOWN.ultahost=true`；隐私：`idprotection === 1` → `true`，否则 `false`；`expiresAt` 取有效 `expirydate` 回退 `nextduedate`，`renewalAt` 取有效 `nextduedate`。
  - NS 写入只接受 2–5 个去重合法 FQDN；预览/计划与适配器双重校验；缺失 `ultahostDomainId` 不发起请求。
  - 无回读接口：写入成功返回 `ok=true` 且 `nameservers=[]`，上层必须把操作项记为 `unknown`（`READBACK_UNVERIFIED`），不得记为 `succeeded`；写入失败记为 `failed`。HTTP/业务成功需校验收货响应 `data.domainid` 与 `ns1..ns5` 回显是否与目标一致，响应回显只用于确认请求已受理/回显，不得作为回读或写入 `nameservers`；回显匹配时操作项消息说明“API 已接受请求（回显一致）但无回读需控制台核对”，不一致时说明“API 返回成功但回显与目标不一致”，两者状态均保持 `unknown`。
  - Cloudflare 挑战必须映射为 `PROVIDER_EGRESS_BLOCKED`，不得映射为 `PROVIDER_AUTH`（避免被全量刷新当认证失败跳过）；挑战时不自动重试。
- 错误与恢复：
  - 401/403（非挑战页）→ `PROVIDER_AUTH`；429 → `PROVIDER_RATE_LIMITED` 且不自动重试；5xx → `PROVIDER_ERROR`；网络/超时 → `PROVIDER_UNAVAILABLE`；400/业务拒绝 → `PROVIDER_REJECTED`；无效 JSON → `PROVIDER_ERROR`。
  - 详情级 404/业务拒绝保留列表字段占位并继续；认证/限流/Cloudflare/服务/网络错误终止同步并保留旧缓存。
  - 代理配置无效时不发请求、提示配置无效且不回显代理 URL 凭据；未配置代理时可直连，失败时给出 `ULTAHOST_PROXY` 提示。
  - 同步失败账号置 `error`，修复后手动同步恢复；无数据库迁移，代码回滚不破坏数据。
- 质量目标：默认请求间隔 1000ms（60 次/分钟限流以内），`ULTAHOST_DETAIL_DELAY_MS=0` 可用于测试；sync lane 并发 1（2026-12-26 起由 [SPEC-0045](0045-sync-rate-limit-optimization.md) 调整为 8 且按 API Key 共享节流队列）；不引入首屏包体变化（仅服务端逻辑与少量表单/提示文案）；不新增前端重型依赖。
- 正确结果依据：Ultahost 官方 Client API 文档（`https://api.ultahost.com/` v1.4 Domains/Errors/Rate limits/Changelog）、2026-12-18 本机真实 Key 只读验证（`get_domains` 1 个域名 `entryhardware24us.com`、`get_domain` 字段、`get_profile`）、Cloudflare 挑战与浏览器/代理实测结果、WHMCS `donotrenew`/`idprotection` 字段语义。

### 验收条件

- AC-01 [MUST]：Given 打开账号页新增/编辑弹窗，When 选择 Ultahost，Then 显示“API Key”字段且不要求 API Secret；账号表复用现有共享表格结构与 `ProviderBadge` 显示 `U Ultahost` 徽标；弹窗与页头说明包含 Ultahost 凭据、API 限制与 `ULTAHOST_PROXY` 提示；不新增近似表格或一次性样式。
- AC-02 [MUST]：Given 配置目录存在 `ultahost.csv`（`account,password,api_key`），When 读取导入列表，Then 识别为 `ultahost`；凭据为 `{ apiKey, apiSecret: "" }`，`password` 忽略且与 `api_key` 在预览掩码；缺少 `api_key` 标记 `missing` 并提示原因；API Key 变化识别为 `update`/`unchanged`；导入后保留已有域名缓存与上次同步时间。
- AC-03 [MUST]：Given 合法 Ultahost API Key，When 测试连接，Then 调用 `GET get_domains?limit=1&offset=0` 并返回域名总数；Given 401/403 JSON、429 或 Cloudflare 挑战 HTML，Then 分别返回认证失败、限流、代理配置提示，且不回显 API Key 或代理 URL 凭据。
- AC-04 [MUST]：Given 账号下有多个域名，When 同步，Then `get_domains` 按 `meta.has_more`/`next_offset` 分页读取且不重复/死循环，随后按顺序串行调用 `get_domain`（默认 1000ms 间隔，可被 `ULTAHOST_DETAIL_DELAY_MS` 覆盖）；进度统计正确；详情级 404/拒绝生成带 `syncError` 与 `detailMissing` 的列表占位并继续；认证/限流/Cloudflare/5xx/网络错误终止并置账号 `error`；陈旧域名被删除；同步 lane 并发为 1。（2026-12-26 起同步 lane 并发由 [SPEC-0045](0045-sync-rate-limit-optimization.md) 调整为 8，列表/详情/资料刷新/写入按 API Key 共享节流队列，单账号内请求仍串行。）
- AC-05 [MUST]：Given `get_domain` 返回域名对象，When 映射并入库，Then 状态、日期、自动续费、隐私、注册日期、premium 按设计表映射；`nameservers=[]`、`nameserversKnown=false`、`locked=false` 且锁定未知；`raw_json`/`flags_json` 不含禁止字段；日志与响应不含 API Key；`registration_date`、`auto_renew`、`privacy`、`expires_at`、`renewal_at`、`is_premium` 等字段在原/导出中符合设计。
- AC-06 [MUST]：Given Ultahost 域名出现在域名表、移动卡片、详情抽屉与导出中，When 展示自动续费、转移锁、隐私与名称服务器，Then 自动续费显示开启/关闭并计入统计，转移锁显示 `—` 且不计入 `lockOff`，名称服务器显示 `—`/空列表并带“API 不返回当前名称服务器”说明，导出 `locked`/`nameservers`/`ns_provider` 留空；详情抽屉显示限制说明。
- AC-07 [MUST]：Given 可写 Ultahost 账号域名与目标 NS，When 预览/计划，Then 2–5 个合法 NS 可执行，<2 或 >5 标记 `PROVIDER_NAMESERVER_LIMIT` 不可执行；预览显示当前 NS 未知风险（`CURRENT_NAMESERVERS_UNKNOWN`）且不标记 `ALREADY_MATCHING`；When 执行 apply，Then 适配器校验后 POST `update_nameservers` body 含 `domainid` 与 `ns1..ns5`；HTTP/业务成功时校验响应 `domainid` 与 `ns1..ns5` 回显与目标一致，匹配时返回 `ok=true`、`nameservers=[]` 与“API 已接受请求但无回读需控制台核对”消息，不一致时返回 `ok=true`、`nameservers=[]` 与“响应回显与目标不一致”消息；两种情况下操作项状态均为 `unknown` 且 `errorCode=READBACK_UNVERIFIED`，不显示成功、不把回显作为回读；4xx/429/5xx/挑战/缺 domainid 返回失败且不自动重试；只读账号不可执行。
- AC-08 [MUST]：Given 设置 `ULTAHOST_PROXY`（或回退 `HTTPS_PROXY`/`HTTP_PROXY`）指向可用 HTTP(S) 代理，When 同步 Ultahost，Then 仅 Ultahost 请求经代理成功返回 JSON；Given 未设置代理且返回 Cloudflare 挑战，Then 错误码 `PROVIDER_EGRESS_BLOCKED` 且账号不标记为认证失败；代理 URL 无效时不发请求并返回安全错误；其他注册商请求不使用该代理。
- AC-09 [MUST]：Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 类型检查、lint、shared/server/desktop/web/脚本测试与首屏预算通过；实际入口重启加载最新构建并配置代理后，完成配置导入、连接测试、真实只读同步（1 个域名）、页面/导出走查；浏览器控制台与服务端日志无错误且不含 API Key/代理凭据/禁止字段；真实 NS 写入仅在用户指定测试域名、目标 NS 与确认后执行，否则只做 fixture 验证并明确标注未执行。

### 风险与恢复边界

- 影响面：共享 provider 元数据与能力/未知字段/NS 上限映射；服务端新增 Ultahost API 客户端/映射/适配器与 `undici` 依赖；账号/同步任务/名称服务器服务与批次/导出/统计/导入；账号页、域名表/抽屉、NS 向导文案与 provider 徽标样式；文档与测试。不改数据库结构与既有注册商接口路径。
- 风险等级：L3（新增外部 API 凭据与写路径；无 NS/锁读取、写后不可回读，且 API 受 Cloudflare 挑战需代理；通过固定错误映射、代理可选配置、双端 NS 校验、未知结果标记、敏感字段剔除与 fixture 测试收敛；真实写入默认不执行）。
- 恢复边界：无迁移；回滚代码即可移除 provider（已导入账号/域名可在界面移除）；同步失败保留旧缓存；`ULTAHOST_API_BASE` 可指向测试替身；`ULTAHOST_PROXY` 可随时移除回退直连；NS 写入未知时以 Ultahost 控制台为准。

### 设计说明

实现方案、API 映射、机制图、代理与 Cloudflare 策略、字段脱敏、NS 未知结果、界面文案、失败与回滚见 [Ultahost 真实接入](../design/ultahost-live.md)。

### 任务

- T-01：实现共享 provider 元数据、Ultahost API 客户端/映射/适配器与代理支持。
  - AC：AC-01、AC-03、AC-04、AC-05、AC-08
  - 依赖：无
  - 范围：`packages/shared/src/status.ts`、`apps/server/src/providers/ultahost/`、`apps/server/src/providers/index.ts`、`apps/server/src/accounts/sync-runs.ts`、`apps/server/package.json` 及测试
  - 完成：连接测试、分页+详情同步、字段/状态映射、脱敏、错误/挑战/代理行为与 fixture 测试通过
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：E1（`pnpm check` 退出码 0：shared 25；server 361 通过 + 2 跳过；Biome 0 error；新增 5 个 Ultahost 测试文件与共享 status 测试通过）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：接入账号导入、账号页字段/文案、导出/统计与 NS 预览/写入未知结果。
  - AC：AC-01、AC-02、AC-06、AC-07
  - 依赖：T-01
  - 范围：`apps/server/src/import/account-directory.ts`、`apps/server/src/routes/accounts.ts`、`apps/server/src/export/domain-export.ts`、`apps/server/src/nameservers/service.ts`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/pages/NameserverWizardPage.tsx`、`apps/web/src/components/DomainTable.tsx`、`apps/web/src/components/DomainDrawer.tsx`、`apps/web/src/styles.css` 及测试
  - 完成：导入解析/掩码、账号表单与徽标、导出/统计、NS 2–5 限制/未知风险/unknown 结果与信息文案生效
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E1、E2、E4（`pnpm check`/`pnpm build` 通过，首屏预算通过；实际入口账号页 28 账号/887 域名、Ultahost 连接测试与真实同步成功、域名表/抽屉/导出演示与 1280 表格量测通过；写入回执校验与消息由 E4 fixture 覆盖）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：更新文档、执行完整检查与实际入口/真实只读验证并回写证据。
  - AC：AC-09
  - 依赖：T-02
  - 范围：`docs/design/ultahost-live.md`、`docs/specs/0012-ultahost-live.md`、`docs/provider-api-notes.md`、`docs/design/api-contract.md`、`docs/design/account-directory-import.md`、`docs/specs/README.md`、`README.md`、`.env.example` 及真实入口走查
  - 完成：文档与实现一致；实际入口重启加载最新构建并验证真实只读同步、导出、页面文案与日志；真实 NS 写入未执行项明确标注
  - 验证：`pnpm check`、`pnpm build`、浏览器实际入口走查
  - 证据：E1、E2、E3、E4（实际入口 `http://192.168.1.22:8765/` 经 `.env` 的 `ULTAHOST_PROXY` 完成真实只读同步 `entryhardware24us.com`，连接测试、列表、抽屉限制文案、NS 预览未知风险、CSV 导出、1280 表格量测、控制台与服务端日志检查通过；写入回执优化由 server 362 测试通过覆盖；未执行真实 NS 写入）
  - 状态：VERIFIED
  - 下一步：如需真实验证 NS 写入，请提供 Ultahost 测试域名、目标 NS 与可写确认
  - 阻塞：无（真实 NS 写入需用户确认测试域名与目标 NS）

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | Ultahost API 文档；现有账号页 UI 规则 | `status.ts`、`AccountsPage.tsx`、`ProviderBadge`、`styles.css` | test/manual | E2（实际入口 Ultahost 表单仅显示 API Key 与接入说明 callout；账号表 `U Ultahost` 徽标、真实/可写/正常行通过；1280 无横向溢出） | PASS |
| AC-02 | `ultahost.csv` 现状；现有导入规则 | `import/account-directory.ts`、`accounts/live.ts` | test/manual | E1（`ultahost-import.test.ts`、`account-directory.test.ts` 覆盖无 label 隐式标签、同邮箱跨注册商并存、掩码、缺失、更新/改名）；E2（实际 `ultahost.csv` 预览掩码与“未变化”，无待移除） | PASS |
| AC-03 | Ultahost Errors/Rate limits/Cloudflare 实测 | `providers/ultahost/api.ts`、`providers/ultahost/ultahost.ts` | test + real | E1（401/403 JSON、429、挑战 HTML、非 JSON 与不泄露 key）；E2（实际入口连接测试成功：`凭据有效，账号下共 1 个域名。`） | PASS |
| AC-04 | Ultahost get_domains/get_domain 文档 | `providers/ultahost/ultahost.ts`、`accounts/sync-runs.ts` | test | E1（分页 offset、详情串行、404 占位、429 终止、lane=1）；E2（真实同步 4 秒写入 1 个域名） | PASS |
| AC-05 | Ultahost Domain 对象 Schema；脱敏约束 | `providers/ultahost/map.ts`、`export/domain-export.ts` | test | E1（`ultahost-map.test.ts`、`ultahost-account.test.ts` 覆盖状态/日期/自动续费/隐私/脱敏/占位/导出）；E2（真实域名详情与原始字段不含禁止字段） | PASS |
| AC-06 | 未知字段不猜测约束；现有列表/导出/统计契约 | `status.ts`、`DomainTable.tsx`、`DomainDrawer.tsx`、`domain-export.ts`、`domains/query.ts` | test/manual | E1（`ultahost-export.test.ts`、`ultahost-account.test.ts` 验证 locked/nameservers/ns_provider 留空、autoRenewOff 计入、lockOff=0）；E2（实际列表 NS/锁定 `—`、自动续费开启、详情限制信息条、CSV 导出字段通过） | PASS |
| AC-07 | Ultahost update_nameservers 文档（2–5 NS、无读接口、成功响应回显 domainid/ns1..） | `providers/ultahost/ultahost.ts`、`providers/types.ts`、`nameservers/service.ts`、`DomainDrawer.tsx` | test/manual | E1（6 个 NS 预览不可执行/apply 409；POST body ns1..ns3、2–5 校验、无 domainid 拒绝、成功后 `unknown/READBACK_UNVERIFIED`、空回读不改写主 NS；只读账号阻断）；E2（抽屉预览显示当前 NS 未知与风险说明，未执行真实写入）；E4（回显匹配返回 API 已受理待确认消息，domainid/NS 回显不一致返回对应核对消息且仍为 `ok=true`/`nameservers=[]`，apply 操作项状态 `unknown`） | PASS |
| AC-08 | Cloudflare 挑战与代理实测；Node/undici 代理能力 | `providers/ultahost/api.ts`、`.env.example`、文档 | test + real | E1（代理优先级/无效 URL 不泄露、挑战错误码 `PROVIDER_EGRESS_BLOCKED`、同步失败不标认证失败并可恢复）；E2（本机直连 403 challenge；`.env` 的 `ULTAHOST_PROXY=http://127.0.0.1:7897` 下实际入口真实只读同步成功） | PASS |
| AC-09 | 项目交付门禁 | 全量检查、实际入口、文档 | test/build/manual | E1（`pnpm check` 退出码 0，shared 25、server 361+2 skip、desktop 21、web 29、ops 25、windows 5、electron 6；Biome 0 error）；E2（`pnpm build` 退出码 0，首屏预算通过；实际入口 `http://192.168.1.22:8765/` 重启后走查通过，控制台/服务端日志无错误与凭据）；真实 NS 写入未执行（按条件仅 fixture） | PASS |

### 规格变更记录

- 2026-12-18：新建 SPEC-0012（Ultahost 真实接入）；确认范围为同步并允许写 NS（写后无法回读、结果标记未知）、Ultahost 专用可配置代理、以界面信息文案与文档说明厂商限制。
- 2026-12-18：实现并验证；补充 `ultahost.csv` 无 `label` 列场景：账号身份改为按“注册商 + 标签”区分，同一邮箱跨注册商不冲突（通过配置文件/`provider` 区分，导入时隐式生成账号标签）；E1/E2/E3 记录见设计文档。
- 2026-12-18：证据回写：E1 `pnpm check` 退出码 0（共享 25、server 361 通过 + 2 跳过、desktop 21、web 29、ops 25、windows 5、electron 6，Biome 0 error）；E2 `pnpm build` 退出码 0（`assets/index-6-39XXK2.js` 357.13 kB minified / 110.30 kB gzip）；E3 实际入口 `http://192.168.1.22:8765/` 经 `.env` 的 `ULTAHOST_PROXY=http://127.0.0.1:7897` 完成真实只读同步、连接测试、页面/详情/导出/1280 量测与日志检查；真实 NS 写入未执行。
- 2026-12-18：写入回执优化：保持操作项 `unknown`/`READBACK_UNVERIFIED`，增加 HTTP/业务成功响应的 `domainid`/`ns1..ns5` 回显校验与 `unverifiedMessage`，明确“API 已接受请求 / 回显不一致，需控制台核对”提示；回显仅作受理确认，不作回读，不改变 `nameservers=[]` 与未执行真实写入边界；E4 记录回显匹配/不一致、apply 消息测试通过。
- 2026-12-24：共享 NS 写入语义修订：写入请求未报错（适配器 `ok=true`）但回读为空时，操作项与顶层操作状态记 `presumed_success`（推测成功），保留 `errorCode=READBACK_UNVERIFIED`，汇总计入 `succeeded`，不记为已验证成功；回读非空但不一致仍记 `unknown`。Ultahost 回显匹配与不一致两种成功响应均按 `presumed_success` 记录并保留对应核对提示，`ultahost-account.test.ts` 已按新语义更新；本文历史验证记录中的 `unknown` 为修订前旧语义。
- 2026-12-26：按 [SPEC-0045](0045-sync-rate-limit-optimization.md) 调整同步节流与并发：`PROVIDER_CONCURRENCY.ultahost` 从 1 提高到 8，列表/详情/资料刷新/写入共用 API Key 级 1000ms 请求开始间隔队列（首请求立即、不再 sleep+响应双算）；原 AC-04 的“lane 并发为 1”由本变更取代，历史 E1 中 lane=1 证据仅对应旧实现。

### 验证证据

- E1（测试与检查）：`pnpm check` 退出码 0（2026-12-18）。shared 7 文件/25 测试；server 48 文件/361 通过 + 2 跳过；desktop 21；web 29；ops 25；package-windows 5；package-electron 6；Biome 0 error（222 条既有 warning）。新增测试文件：`ultahost-map.test.ts`、`ultahost-provider.test.ts`、`ultahost-import.test.ts`、`ultahost-export.test.ts`、`ultahost-account.test.ts`；更新 `status.test.ts` 与 `account-directory.test.ts`（不同注册商同名标签允许、同注册商 Mock/重复标签冲突、同邮箱无 label 列并存）。
- E2（构建）：`pnpm build` 退出码 0（2026-12-18），首屏预算通过：`assets/index-6-39XXK2.js` 为 357.13 kB minified / 110.30 kB gzip。
- E3（实际入口与真实只读验证）：`http://192.168.1.22:8765/`（`pnpm ops restart --lan --host 192.168.1.22 --port 8765`，`startedAt=2026-12-18T10:15:47.342Z`，健康 200，`buildChanged=false`）。本机 `.env` 配置 `ULTAHOST_PROXY=http://127.0.0.1:7897`；直连 Node/curl 被 Cloudflare `403 cf-mitigated: challenge` 拦截，经代理返回 200。账号页 28 账号/887 域名；实际入口 `ultahost.csv` 预览（原表头 `account,password,api_key`，无 `label`）显示掩码与“未变化”，无待移除账号；Ultahost 账号 `Ultahost` 连接测试 toast“连接正常 / 凭据有效，账号下共 1 个域名。”；同步结果“强制同步完成：成功 1 · 共 1 个账号 · 成功账号刷新 1 个域名 · 耗时 4 秒”；域名页 `entryhardware24us.com` 显示正常/正常、到期 2027-12-18（365 天后）、`U Ultahost`、自动续费开启、锁定 `—`、NS `—`；详情抽屉显示 Ultahost API 限制信息与“未确认”提示，预览 `ns1.example.net`/`ns2.example.net` 得到 `CURRENT_NAMESERVERS_UNKNOWN` 风险且未执行写入；CSV 导出字段验证（`auto_renew=true`、`locked` 空、`privacy=false`、`registration_date=2026-12-18`、`is_premium=false`、`nameservers` 空、`ns_provider` 空）；1280 视口 `clientWidth=scrollWidth=1270`，表头宽度 200/130/90/120/100/196/112/0/280 且无单元格溢出；浏览器控制台 0 错误；服务端日志无 warn/error/4xx/5xx 且无 API Key。真实 NS 写入未执行（需用户提供 Ultahost 测试域名、目标 NS 与可写确认）。
- E4（写入回执优化验证）：`pnpm check` 退出码 0（2026-12-18；shared 25、server 362 通过 + 2 跳过、desktop 21、web 34、ops 25、windows 5、electron 6，Biome 0 error/222 warning）；`pnpm build` 退出码 0（首屏预算 `assets/index-BRyamv25.js` 357.13 kB/110.30 kB gzip）。`ultahost-provider.test.ts` 覆盖完整 NS 回显返回 `ok=true`、`nameservers=[]` 与受理确认消息，以及 `ns` 不一致、`domainid` 不一致时仍返回 `ok=true`/空回读但提示回显不一致且不自动重试；`ultahost-account.test.ts` 通过 fake server 回显全部提交 NS，验证 apply 操作项仍为 `unknown`/`READBACK_UNVERIFIED`、消息为“Ultahost API 已接受名称服务器更新请求（响应回显与目标一致），但无回读接口；是否生效需到 Ultahost 控制台核对。”、域名 NS 缓存保持为空。未执行真实 NS 写入；实际入口重启加载最新构建并验证健康/页面仍正常（见 SPEC-0013 E3 验证阶段）。
