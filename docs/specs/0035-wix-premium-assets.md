## SPEC-0035 Wix 账号域名资产自动发现与到期续费接入

- 状态：Implemented（2026-12-24 用户确认并实现；AC-01–AC-07 与 AC-08 的功能/测试/构建/实际入口验收通过；最终全仓 `pnpm check` 受并行任务文件阻塞——未跟踪草稿 `prototype/filter-popover-draft.html` 的 8 个 lint 错误与并行新增 `packages/shared/src/*filter-conditions*.test.ts` 的 typecheck 错误——本规格相关 `pnpm build`、server Wix 测试、Web 测试与实际入口均通过，详见 RTM 与仓库外证据）
- 日期：2026-12-24
- 关联：[设计说明（兼任机制图）](../design/wix-premium-assets.md)、[SPEC-0011（Wix 受限接入，部分边界由本规格取代）](0011-wix-live.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)

### 目标与用户结果

- 目标：在现有 Wix 真实接入基础上，改用官方账号级 Premium Assets V2 API 自动发现 Wix 账号下购买的域名资产，并同步到期日、自动续费、隐私、注册商有效性与资产状态；不再要求用户手工维护 Wix 域名清单，也不再以当前 403 的 `GetRegisteredDomain` 作为读取前置。
- 用户/角色：本地域名控制台管理员，已导入 Wix 账号（Account ID + API Key），希望自动看到该账号下购买的全部 Wix 域名及到期/续费状态。
- 成功结果：Wix 账号连接测试成功，不要求域名清单；同步后账号下 10 个已购域名自动入库并带真实到期日 `2027-12-17`、自动续费开启、隐私未购买、注册商有效等字段；域名列表、详情抽屉与导出可见这些字段，界面不再把自动续费显示为 `—`。

### 范围

- 包含：
  - Wix API 客户端新增 `POST /premium-assets/v2/premium-assets/query` 读取与分页；使用 `Authorization`、`wix-account-id`、`targetAccountId` 头与 `Manage Premium Subscriptions` 权限。
  - 自动发现：从 Premium Assets 响应中提取带 `domainsData.domain` 的域名资产；忽略非域名资产；按状态 `ACTIVE`/`NOT_ACTIVE` 过滤；分页拉全；按域名去重并采用确定性优先级。
  - 字段映射：`expirationDate` → `expiresAt`；`renewalType` → `autoRenew`（按域名判断是否已知）；`privacy` → 隐私及原始枚举；`validInRegistrar`、资产状态、`dnssecSupported`、`insuranceSupported`、`insuranceActivated`、赎回期与可续期区间、账期等进入 flags/raw 白名单。
  - 状态映射：仅按资产状态、`validInRegistrar` 与到期日推导 `active`/`expiring`/`expired`/`unknown`；不猜测生命周期。
  - 连接测试、`listDomains`、`getDomain` 改用 Premium Assets；不再用 `GetRegisteredDomain` 作为连接测试/列表/详情前置。
  - 账号配置与导入：Wix 不再要求 `domains` 清单；`wix.csv` 无 `domains` 列也可导入；已有清单保留兼容但不参与同步；账号页帮助文案同步更新。
  - 自动续费未知语义：支持按域名 `flags.autoRenewKnown` 覆盖 provider 级已知标记，并统一用于列表、详情、统计与导出。
  - 名称服务器在自动发现路径下未知：Wix 域名 `nameservers=[]`、`flags.nameserversKnown=false`、`readNameservers` 能力为 false；NS 预览/统计/导出明确按未知处理；现有 `PATCH` 写入路径保留；2026-12-24 已在 `epicesensfr.com` 真实验证 `PATCH` 生效，`GET` 回读仍 403（见变更记录）。
  - 文档更新：Wix 调研结论、SPEC-0011 的边界说明与 README 的 Wix 能力描述；补充本次 Wix 支持工单证据摘要（不含凭据）。
- 不包含：
  - 修复或绕过 Wix `GetRegisteredDomain` / `UpdateRegisteredDomain` 的 403 权限限制；调用 `manage.wix.com/_api/my-domains` 等仅登录会话可用的内部接口。
  - 读取联系人/TLD 数据、ICANN 验证状态、转移锁、生命周期、注册/续费/转移/删除或真实 NS 写入验证。
  - DNS 记录、DNS 区域预览、DNS 传播状态、外部/未管理域名标记的界面或 API 功能（本轮仅作为调研结论记录）。
  - 修改其他注册商适配器、数据库表结构、表格列宽/列显隐协议或新增表格样式。
  - 认领或修改 Wix 账号配置中的凭据；不把 `wix.csv`、API Key、密码或账号凭据写入仓库。

### 约束与正确结果依据

- 数据不变量：
  - `Premium Assets` 查询结果仅保留 `domainsData.domain` 为合法域名的资产；同一域名多条资产时优先 `ACTIVE`，再按 `updatedDate`/到期日确定性选择一条，不重复入库。
  - `expiresAt` 仅来自合法 `domainsData.expirationDate`；缺失或非法为 `null`，不猜测。`renewalAt` 为 `null`（不把 `subscriptionEndDate` 当作续费日）。
  - `autoRenew`：`AUTO_RENEW_ON` → true；`AUTO_RENEW_OFF`、`MANUAL` → false；`UNKNOWN_RENEWAL_TYPE`/缺失 → false 且 `flags.autoRenewKnown=false`；已知时 `flags.autoRenewKnown=true`，`flags.autoRenewRaw` 保留原枚举。全域开关 `PROVIDER_AUTO_RENEW_KNOWN.wix=true`，但列表/详情/导出/统计必须读取按域名覆盖标记，未知时显示 `—`、导出留空、不计入关闭统计。
  - `locked` 仍未知：`PROVIDER_LOCK_KNOWN.wix=false`，不得显示为未锁或导出布尔值。
  - 状态：到期日早于同步时间为 `expired`；否则仅当资产 `status=ACTIVE` 且 `validInRegistrar=true` 时，剩余 ≤30 天为 `expiring`、否则为 `active`；其余为 `unknown`。不输出被停止解析/宽限期/赎回期等未证实状态；`lifecycle=null`。
  - 名称服务器：`nameservers=[]`、`flags.nameserversKnown=false`，不从 DNS zone 的 `NS` 记录推断注册商委派 NS；`ns_provider` 导出留空；现有 Wix PATCH 写入与回读路径保留，未获真实写入确认前视为未验证。
  - 权限：读取使用 `Manage Premium Subscriptions`（`SCOPE.PREMIUM.MANAGE-SUBSCRIPTIONS`）；`Manage Domains` 不再是读取前置。403/401 仍终止同步并置账号 `error`，不删除旧域名缓存。
  - 脱敏：`raw_json`/`flags_json`/日志/响应/导出只含白名单字段；禁止写入 `wixBillingDetails`、`billingReference`、`accountOwnerId`、`premiumId`、资产 `id`、联系人/TLD、`subscriptionId`、API Key 与 Account ID 以外的凭据。
- 错误与恢复：
  - 401/403/429/5xx/网络错误：同步失败并保留旧缓存；不回显 API Key/Account ID，不自动重试。
  - 分页异常（游标缺失、重复游标、超过 20 页上限，即 >2000 个资产）：返回 `PROVIDER_ERROR` 并终止同步，不部分入库，避免静默漏域名。
  - 域名资产缺失或全部为非域名资产：连接测试仍成功并提示未发现域名；同步写入 0 条并从本地移除该 Wix 账号既有旧缓存（属于账号确实无域名资产的结果）。
  - 回滚：无需数据库迁移；回滚代码后旧清单语义仍可读，但真实读取将回到 403 阻塞，旧缓存不删除。
- 质量目标：分页请求默认 100 条/页；账号 10 个域名单页完成；Wix lane 并发保持 1；不增加前端首屏包体（仅复用现有表格/详情字段与少量 helper）。
- 正确结果依据：Wix 官方 API Reference `QueryPremiumAssets` 与 `Premium Asset V2`（权限 `SCOPE.PREMIUM.MANAGE-SUBSCRIPTIONS`、必须 `targetAccountId` 头、`up to 100`/页、`renewalType`/`privacy`/`validInRegistrar`/`redemptionPeriod` 字段语义）、Wix 官方 `wix-manage` Analyse Domain 技能（分页与 `domainsData` 过滤）、2026-12-24 本机使用 `wix.csv` 中真实账号级 API Key 的只读实测（`/premium-assets/v2/premium-assets/query` 返回 10 条域名资产；`/domains/v1/registered-domains/{domain}` 仍为 403；`dns-zones`/`dns-propagations` 为 200），以及用户 2026-12-24 对“读取 Wix 账号上购买域名名单”的接受。

### 验收条件

- AC-01 [MUST]：Given 已存在的 Wix live 账号（Account ID + API Key）且没有域名清单或清单为空，When 执行连接测试，Then 服务端调用 `POST /premium-assets/v2/premium-assets/query`（带 `Authorization`、`wix-account-id`、`targetAccountId`）并将 `domainsData` 域名资产计数返回为成功提示（本账号为 10 个域名）；不调用 `GetRegisteredDomain`；不要求填写或保留 `domains`。Given API Key 无效或缺少 `Manage Premium Subscriptions`，Then 返回不含凭据的权限失败信息并置账号失败。
- AC-02 [MUST]：Given Wix 账号资产超过一页，When 同步域名，Then 按 `cursorPaging.limit=100` 跟随 `pagingMetadata.hasNext`/`cursors.next` 拉完所有页；忽略非域名资产；同一域名多资产只保留一条；不读取本地域名清单来限制结果；不请求不存在的 `GET /domains/v1/registered-domains`；分页统计反映查询次数；游标异常或超过 20 页时整次同步失败且不入库部分结果。
- AC-03 [MUST]：Given Premium Assets 返回域名资产，When 映射入库，Then `expiresAt` 来自合法 `expirationDate`；`autoRenew` 按 `AUTO_RENEW_ON/OFF/MANUAL/UNKNOWN` 映射并写 `flags.autoRenewKnown`/`autoRenewRaw`；`privacy` 由 `PRIVACY_TURNED_ON` 为 true，其余枚举为 false 且保留 `privacyRaw`；`validInRegistrar`、资产状态、`dnssecSupported`、`insuranceSupported`、`insuranceActivated`、赎回期/可续期区间、账期、资产创建/更新时间进入 flags/raw；`renewalAt=null`、`locked=false` 且锁定未知、`lifecycle=null`；被禁止的账单/联系/ID 字段不出现在数据库、日志、接口响应与导出。
- AC-04 [MUST]：Given 资产 `ACTIVE` + `validInRegistrar=true` 且到期日未来，When 同步，Then 映射 `active`（30 天内为 `expiring`）；到期日早于同步时间为 `expired`；`NOT_ACTIVE`、`validInRegistrar=false` 或缺少有效性时为 `unknown`。不凭枚举之外的信息推断被停止解析、宽限期或赎回期。
- AC-05 [MUST]：Given Wix 域名由 Premium Assets 发现，When 打开域名列表、详情、统计与导出，Then 自动续费在 `autoRenewKnown=true` 时显示开启/关闭并导出布尔值，`autoRenewKnown=false` 时显示 `—`、导出留空且不计入 `autoRenewOff`；转移锁按未知显示 `—`、导出留空且不计入 `lockOff`；到期日/隐私/注册商有效性按真实字段展示；不新增表格结构或私有样式。
- AC-06 [MUST]：Given 自动发现路径不返回名称服务器，When 读取 Wix 域名与进入 NS 变更预览，Then 域名 `nameservers=[]`、`flags.nameserversKnown=false`、`readNameservers` 能力为 false；预览对 Wix 给出 `CURRENT_NAMESERVERS_UNKNOWN` 风险并仍要求恰好 2 个目标 NS；不把 DNS zone 的 NS 当成当前委派 NS；现有 Wix 写入路径不自动重试；验收时未执行真实写入，后续 2026-12-24 已由用户在 `epicesensfr.com` 真实验证 `PATCH` 生效、`GET` 回读仍 403（见变更记录）。
- AC-07 [MUST]：Given 配置目录 `wix.csv` 不含 `domains` 列或 `domains` 为空，When 读取/导入配置，Then 只要 `api_key` 与 `account_id` 合法即可导入为可同步的 Wix 账号；已有带 `domains` 的 `wix.csv` 仍可导入且结果不被清单限制；账号页帮助文案不再要求提供 Wix 域名清单；旧缓存仅在同步成功后按账号真实资产集合更新/删除，认证失败不删除旧缓存。
- AC-08 [MUST]：Given 实现完成，When 执行 `pnpm check`、`pnpm build` 并在当前常驻实例（`lan`、`0.0.0.0:8765`、`password`，运行模式保持不变）加载最新构建后触发 Wix 账号强制同步，Then 实际入口账号状态恢复 `connected`，10 个 Wix 域名入库，列表/详情显示到期日 `2027-12-17`、自动续费开启、隐私关闭，导出包含到期与 `auto_renew`；浏览器控制台与服务端日志无错误且不包含 API Key/密码；证据截图与日志摘要保存仓库外并记录路径。

### 风险与恢复边界

- 影响面：`packages/shared/src/status.ts`（Wix 能力与自动续费已知判定 helper）、`apps/server/src/providers/wix/`（API、映射、适配器）、`apps/server/src/import/account-directory.ts` 与 `account-upload.ts`、`apps/server/src/export/domain-export.ts`、`apps/server/src/domains/query.ts`、`apps/server/src/nameservers/service.ts`、`apps/web/src/components/DomainTable.tsx`/`DomainDrawer.tsx` 及帮助文案、Wix 相关测试与文档；不改数据库表结构。
- 风险等级：L2（外部只读账号资产 API 与现有本地同步/展示链路；无真实写操作；权限依赖 `Manage Premium Subscriptions`；按字段白名单、旧缓存保留、分页上限与 fixture + 真实只读验证收敛）。
- 恢复边界：代码回滚即恢复旧清单语义；无 schema 迁移；已同步的 Wix 域名缓存可手动删除或重新同步；不修改真实域名、DNS、NS、账单与 Wix 账号设置。
- 已确认取舍（2026-12-24 用户确认）：到期 30 天为 `expiring` 窗口；`renewalAt` 留空；自动续费未知按域名覆盖；Wix 名称服务器在自动发现路径下标记未知；本轮不把 DNS zone/传播数据做进界面。

### 设计说明

完整 API 调研结论、字段映射、状态与自动续费已知判定、分页/失败处理、NS 未知处理、机制图与验证方案见 [Wix 账号域名资产自动发现与到期续费接入设计](../design/wix-premium-assets.md)。

### 任务

- T-01：实现 Wix Premium Assets 查询客户端、自动发现同步与字段/状态映射。
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：无
  - 范围：`apps/server/src/providers/wix/`、`packages/shared/src/status.ts`、`apps/server/src/domains/sync.ts` 相关测试与 fixture
  - 完成：连接测试/同步/详情走 Premium Assets；字段映射与失败路径用 fixture 覆盖；真实账号只读探测确认 10 条资产。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm --filter @domain-dashboard/web test`、真实账号只读探测
  - 证据：`C:/Users/Administrator/Desktop/code_demo/wix-evidence-20261224/verification-summary.md`（仓库外）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：接入自动续费已知覆盖、NS 未知语义、导出/统计与导入/文案调整。
  - AC：AC-05、AC-06、AC-07
  - 依赖：T-01
  - 范围：`apps/server/src/export/domain-export.ts`、`apps/server/src/domains/query.ts`、`apps/server/src/nameservers/service.ts`、`apps/server/src/import/account-directory.ts`、`apps/server/src/import/account-upload.ts`、`apps/web/src/components/DomainTable.tsx`、`apps/web/src/components/DomainDrawer.tsx`、`apps/web/src/pages/AccountsPage.tsx`、相关测试
  - 完成：Wix 自动发现字段在列表/详情/导出/统计中按约定显示；无清单 CSV 可导入；NS 预览对 Wix 给出当前 NS 未知风险。
  - 验证：shared/server/web 测试、`pnpm build`、实际入口走查
  - 证据：`C:/Users/Administrator/Desktop/code_demo/wix-evidence-20261224/`（`wix-domains-list.png`、`wix-domain-detail.png`、`biome-own-files.txt` 与本摘要）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档回写、实际入口真实同步验收与证据记录。
  - AC：AC-08
  - 依赖：T-02
  - 范围：`docs/design/wix-premium-assets.md`、`docs/specs/0035-wix-premium-assets.md`、`docs/specs/0011-wix-live.md`、`docs/provider-api-notes.md`、`docs/specs/README.md`、`README.md`
  - 完成：代码、文档与真实数据一致；常驻服务保持原模式并加载新构建；真实 Wix 账号同步 10 个域名并走查列表/详情/导出。
  - 验证：`pnpm build`、`node scripts/ops.mjs status --json`、`pnpm ops restart`（保持 `lan`/`0.0.0.0:8765`/`password`）、浏览器实际入口走查、本规格验证时 `pnpm check` 的 typecheck 与全部测试通过；最终全仓 `pnpm check` 被并行任务文件阻塞（未跟踪草稿 `prototype/filter-popover-draft.html` 的 lint 与并行新增 shared 筛选测试的 typecheck），本次修改的 23 个文件 lint 通过
  - 证据：`C:/Users/Administrator/Desktop/code_demo/wix-evidence-20261224/`（`verification-summary.md`、截图、`server-log-check.txt`、`biome-own-files.txt`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无（本规格范围）；全仓 `pnpm check` 退出码备注见 AC-08 证据与交付说明
- T-04：更新规格与设计状态并记录已验证 AC 与证据。
  - AC：全部
  - 依赖：T-03
  - 状态：VERIFIED

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | Wix QueryPremiumAssets 文档；2026-12-24 真实 Key 只读实测 | `providers/wix/api.ts`、`providers/wix/wix.ts` | server test + 真实入口 | `verification-summary.md`；连接测试自动发现 10 个域名；wix-provider/wix-account 通过 | PASS |
| AC-02 | QueryPremiumAssets 分页/过滤文档；官方 Analyse Domain 技能 | `providers/wix/api.ts`、`providers/wix/wix.ts` | fixture + 真实同步 | `wix-provider.test.ts`（分页/去重/非域名过滤/20 页上限）；实际同步 10 个域名 | PASS |
| AC-03 | Premium Asset V2 字段枚举；2026-12-24 实测 | `providers/wix/map.ts` | server test + 导出检查 | `wix-map.test.ts`、`wix-export.test.ts`；详情无计费/联系人字段；CSV 导出行 | PASS |
| AC-04 | Premium Asset V2 `status`/`validInRegistrar`/`expirationDate` 语义 | `providers/wix/map.ts` | server test | `wix-map.test.ts`（active/expiring/expired/unknown） | PASS |
| AC-05 | 现有列表/详情/导出/统计契约；2026-12-24 实测字段 | `status.ts`、`schemas.ts`、`domain-export.ts`、`query.ts`、`DomainTable.tsx`、`DomainDrawer.tsx` | shared/server/web test + 入口走查 | `wix-account.test.ts`、`wix-export.test.ts`、web tests；截图列表/详情、导出 `auto_renew=true` 与 `expires_at=2027-12-17` | PASS |
| AC-06 | 现有未知 NS 预览语义；DNS zone 与委派差异实测 | `providers/wix/wix.ts`、`nameservers/service.ts`、`DomainDrawer.tsx` | server test + 入口检查 | `wix-account.test.ts`（Wix 风险含 `CURRENT_NAMESERVERS_UNKNOWN`、非 2 个 NS 不可执行）；`readNameservers=false`、NS 未知文案 | PASS |
| AC-07 | 现有配置导入校验与缓存策略 | `account-directory.ts`、`account-upload.ts`、`AccountsPage.tsx` | server/web test + 文案检查 | `wix-import.test.ts`（无 domains 列导入）、`account-config-upload.test.ts`（Wix 无 domains 通过）、账号页帮助文案；旧清单账号同步仅得到资产域名 | PASS |
| AC-08 | 项目交付门禁与用户接受读取 Wix 域名名单 | 全链路 | `pnpm check`、`pnpm build`、实际入口 | 验证时 typecheck/shared 56/server 461 通过+2 跳过/web 104/`pnpm build` 通过；实际入口同步 10 个域名、列表/详情/导出/日志/控制台验收通过；最终全仓 `pnpm check` 阻塞于并行未跟踪草稿 `prototype/filter-popover-draft.html` 8 个 lint 错误与并行新增 shared 筛选测试 typecheck 错误；本次 23 文件 lint 退出 0，wix 测试 28 与 web 104 最终复跑通过 | PASS（全仓门禁受并行任务外部阻塞，详见证据） |

### 规格变更记录

- 2026-12-24：新建 SPEC-0035 草案，记录真实只读探测结论并提出用 Premium Assets V2 取代人工 Wix 域名清单读取；取代 SPEC-0011 中“不自动列出全部域名/不接入到期与自动续费/Premium 接口不可用”的相关边界，其余受限写入与脱敏约束保持有效。
- 2026-12-24：用户确认默认取舍并实现 T-01–T-04：Premium Assets 自动发现、到期/自动续费/隐私/注册商有效性映射、按域名 `autoRenewKnown`、NS 未知语义、无清单导入与实际入口真实同步 10 个域名均已完成并验证；证据见 `C:/Users/Administrator/Desktop/code_demo/wix-evidence-20261224/`。
- 2026-12-24：复核成果、可用能力、文档、NS 写入与兜底策略：确认 Wix 自动发现路径因 `flags.nameserversKnown=false` 已自动继承现有注册局 WHOIS/RDAP 只读参考（服务端现有链路实测 `brithomehardwareuk.com`、`cloudvapetobaccous.com` 返回 `source=rdap` 与 Cloudflare NS）；补充可用接口采用情况、NS 写入权限现状与文档口径修正，无代码/接口/数据库变更。
- 2026-12-24：用户经实际入口对 `epicesensfr.com` 执行真实 NS 变更：`PATCH` 被 Wix 接受并实际生效（`fieldMask: "nameServers"`），`GET` 回读仍 403，操作项 `unknown`/`READBACK_UNVERIFIED`；约 7 分钟后注册局 RDAP 返回目标 NS `alexa.ns.cloudflare.com`、`lou.ns.cloudflare.com`。据此把文档口径由“NS 写入未验证”更正为“`PATCH` 已真实验证生效、回读仍不可用，可用注册局参考人工核对”，无代码变更。
- 2026-12-24：共享 NS 写入语义修订（用户确认）：写入请求未报错但回读为空时操作项与顶层操作状态记 `presumed_success`（推测成功），保留 `errorCode=READBACK_UNVERIFIED`，汇总计入 `succeeded`；回读非空但不一致仍记 `unknown`。Wix `UpdateNameservers` 回读不可用返回 `unverifiedMessage`；共享/服务端/Web/OpenAPI 与测试同步，Wix `wix-account.test.ts` 增加读回 403 → `presumed_success` 用例；迁移 `0011_presumed_success_nameserver_ops.sql` 将历史 `unknown`+`READBACK_UNVERIFIED`+空回读项转换为 `presumed_success` 并重算对应汇总/状态（如 `epicesensfr.com` 操作），不修改表结构与其他操作。
