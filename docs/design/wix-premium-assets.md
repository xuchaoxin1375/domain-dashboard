## Wix 账号域名资产自动发现与到期续费接入

- 状态：Implemented（2026-12-24 已实现并完成实际入口验收；与 [SPEC-0035](../specs/0035-wix-premium-assets.md) 配套）
- 日期：2026-12-24
- 关联：[SPEC-0035](../specs/0035-wix-premium-assets.md)、[Wix 真实接入（受限）](wix-live.md)、[Wix 真实接入规格](../specs/0011-wix-live.md)、[API 接入状态与限制](../provider-api-notes.md)

### 目标

把 Wix 接入从“外部域名清单 + 按域名 `GetRegisteredDomain`（当前 403）”升级为“官方账号级 Premium Assets V2 自动发现域名资产 + 到期/续费/隐私/注册商有效性读取”：

- 不再要求 `wix.csv` 的 `domains` 列或账号页手工域名清单；同步时直接列出账号购买的域名。
- 使用同一把账号级 API Key，通过 `POST https://www.wixapis.com/premium-assets/v2/premium-assets/query` 读取域名资产。
- 域名列表、详情、统计与导出显示真实到期日、自动续费、隐私、资产状态与注册商有效性。
- Registered Domains API（`registered-domains`）当前仍为 403 的部分不阻塞只读同步；NS 写入路径保留原实现，真实写入继续视为未验证。

### 2026-12-24 实测结论

使用 `wix.csv` 中的账号级 API Key（对应 Wix 后台 `1218all` 条目；All sites，含 `Manage Domains`、`Manage Premium Subscriptions` 等全部单项权限）与账号 ID `24db35a2-25b0-4445-80cb-df801c3a3540` 只读探测：

| 调用 | HTTP | 结果 |
| --- | --- | --- |
| `GET /domains/v1/registered-domains/brithomehardwareuk.com` | 403 | `DOMAINS_PERMISSION_DENIED`，`Permission denied 'premium:domains:v1:registered_domain:get_registered_domain'`；第二个域名同样 403 |
| `POST /premium-assets/v2/premium-assets/query`（`targetAccountId` 头） | 200 | 返回 10 条域名资产；全部 `status=ACTIVE`、`expirationDate=2027-12-17`、`renewalType=AUTO_RENEW_ON`、`validInRegistrar=true`、`privacy=NOT_PURCHASED`、`dnssecSupported=false`、`insuranceSupported=false`、`insuranceActivated=false`；账期 1 年循环；赎回期 `2028-01-26` 至 `2028-02-25` |
| `GET /domains/v1/dns-zones/brithomehardwareuk.com` 与 `/preview` | 200 | Wix DNS 区域可读：A `185.230.63.107`、NS `ns8/ns9.wixdns.net`、CNAME `www → pointing.wixdns.net`、SOA |
| `GET /premium/domains/v1/dns-propagations/{domain}` | 200 | `SUCCEEDED`；`dnsResolverIncludesWixNs` 对 `brithomehardwareuk.com`/`cloudvapetobaccous.com` 为 false（后台标记 `MANAGED EXTERNALLY`），对 `cuisineprodirectfr.com` 为 true |
| `GET /domains/v1/connected-domains` | 200 | 0 条 |
| `GET /domains/v1/domain-assignments/{domain}` | 404 | `DOMAIN_ASSIGNMENT_NOT_FOUND`（已授权，域名未绑定站点） |
| `GET /domain-search/v2/check-domain-availability?domain=example.com` | 200 | 可用性查询可用 |
| `POST /site-list/v2/sites/query` | 200 | 0 个站点 |

补充事实：

- Wix 后台 My Domains 页显示 10 个未分配域名、续费日 `2027-12-17`；账号当前 0 个站点。
- 官方 API Reference 说明 `QueryPremiumAssets` 需要 `Manage Premium Subscriptions`（`SCOPE.PREMIUM.MANAGE-SUBSCRIPTIONS`）、必须带 `targetAccountId` 头、每页最多 100 条、默认 50 条；`renewalType` 枚举为 `AUTO_RENEW_ON`、`AUTO_RENEW_OFF`、`MANUAL`、`UNKNOWN_RENEWAL_TYPE`；`subscriptionEndDate` 仅 `AUTO_RENEW_OFF` 时表示资产到期；`domainsData` 含 `domain`、`privacy`、`expirationDate`、`validInRegistrar`、`redemptionPeriod`、`dnssecSupported`、`insuranceSupported`、`insuranceActivated`、`validExtendPeriod`。
- 官方 `wix-manage` 的 `Analyse Domain` 技能同样通过 `premium-assets/v2/premium-assets/query` 分页读取资产，并过滤 `domainsData.domain`；本次结论与官方实现路径一致。
- 已向 Wix Support 提交工单（2026-12-24，草稿见本机外部目录 `wix-support-ticket.md`，不在仓库内保存凭据）；工单结论不阻塞本规格实现。
- 尚未实测：Registered Domains `GET` 读取（仍 403）、真实登录会话 MCP 路径、Premium Assets 在 `AUTO_RENEW_OFF`/`MANUAL` 账户上的返回形态（fixture 覆盖）。DNS 记录/传播本轮只记录调研结论，不做界面与 API 功能。
- 真实 NS 写入（2026-12-24，用户经实际入口触发）：`epicesensfr.com`（Wix）目标 `alexa.ns.cloudflare.com`、`lou.ns.cloudflare.com`，预览风险为 `CURRENT_NAMESERVERS_UNKNOWN`、`DNSSEC_STATUS_UNKNOWN`；提交后 `PATCH /domains/v1/registered-domains/epicesensfr.com` 被接受，随后回读 `GET` 仍 403，操作项为 `unknown`/`READBACK_UNVERIFIED`（操作汇总 `failed`，明细“未确认”）；约 7 分钟后注册局 RDAP 查询返回的委派 NS 正是上述两个目标 NS（`fetchedAt=2026-12-24T08:52:09.719Z`）。结论：`PATCH` 与 `fieldMask: "nameServers"` 在该域名上实际生效；回读仍受 Registered Domains `GET` 403 限制，可用详情“注册局参考”人工核对（可能延迟，非注册商回读）。该次操作产生于“推测成功”语义修订前，因此历史记录为 `unknown`；修订后写入未报错但回读为空时，操作项与顶层操作状态记 `presumed_success`（推测成功），保留 `errorCode=READBACK_UNVERIFIED`，仍不是已验证成功。

#### 可用能力采用情况

| 能力或数据 | 当前状态 | 采用情况 |
| --- | --- | --- |
| Premium Assets V2 `POST /premium-assets/v2/premium-assets/query` | 可用（真实账号 10 条域名资产） | 已接入连接测试、`listDomains`、`getDomain`；到期日、自动续费、隐私、资产状态与注册商有效性用于展示、状态推导、统计和导出 |
| Premium Assets 附加字段（DNSSEC/保险购买项、赎回期、可续期区间、账期、资产创建/更新时间） | 可用 | 已按白名单写入 `flags_json`/`raw_json`；未展示或导出，DNSSEC 购买项不等同已启用 |
| Registered Domains `GET /domains/v1/registered-domains/{domain}` | 403（缺少 Wix 内部权限） | 未接入；联系人、ICANN 验证状态、转移锁、生命周期与注册商委派 NS 不可得 |
| Registered Domains `PATCH /domains/v1/registered-domains/{domain}`（NS 写入） | 已真实执行一次并生效 | 2026-12-24 实际入口对 `epicesensfr.com` 提交恰好 2 个 NS：`PATCH` 被接受并生效，`GET` 回读仍 403；现行规则为写请求未报错但回读为空时记 `presumed_success`（推测成功）+ `READBACK_UNVERIFIED`（该次操作在修订前，历史记录仍为 `unknown`）；约 7 分钟后注册局 RDAP 返回相同 NS，证明 `fieldMask: "nameServers"` 生效；当前无法用注册商 API 自动回读确认 |
| DNS zone / DNS propagation 只读接口 | 200 | 按用户确认不接入界面；DNS zone 的 NS 记录不代表注册商委派 NS，不能用于当前 NS 或回读 |
| `connected-domains`、`domain-assignments`、`site-list`、`domain-search` | 可读（当前账号 0 个站点） | 不接入：属于站点绑定或域名可用性信息，不直接服务账号域名资产、到期与续费管理 |
| 注册局 WHOIS/RDAP 只读参考 | 复用既有 `/api/v1/domains/:id/whois` | 已自动继承（`nameserversKnown=false`）：详情抽屉查询一次并标注来源、查询时间与延迟说明，不改变主 NS、导出、统计或写入回读语义 |

### 非目标

- 不实现自动续费/锁定/联系人/TLD/ICANN 验证状态/转移/续费/删除；不调用 `GetRegisteredDomain` 作为读取前置。
- 不做 DNS 记录列表、DNS 传播状态展示或 DNS 写入；不将 DNS zone 的 `NS` 记录当作注册商当前委派 NS。
- 不改变数据库表结构；不新增前端表格/弹窗/列模板。
- 实现阶段不自动执行真实域名 NS 写入或任何 Wix 账号设置修改；真实写入仅由用户在界面确认后执行（2026-12-24 首次真实验证见上）。

### 架构与数据流

新增/调整集中在服务端 Wix 适配器：`api.ts` 增加 Premium Assets 查询；`map.ts` 增加资产到 `ProviderDomain` 的映射；`wix.ts` 的连接测试、`listDomains`、`getDomain` 改用资产接口。`domains/sync.ts` 的通用 upsert 流程不变。

```mermaid
sequenceDiagram
  participant UI as "账号页/同步任务"
  participant Sync as "syncAccountDomains"
  participant Provider as "WixProvider"
  participant Assets as "Wix Premium Assets API"
  UI->>Sync: 全量刷新 / 选择同步范围 / 单账号同步
  Sync->>Provider: listDomains(ctx)
  loop 每页最多 100 条资产
    Provider->>Assets: "POST /premium-assets/v2/premium-assets/query"
    Note over Provider,Assets: "Authorization + wix-account-id + targetAccountId"
    Assets-->>Provider: "premiumAssets[] + pagingMetadata"
    Provider->>Provider: "过滤 domainsData.domain 并按域名去重"
  end
  Provider-->>Sync: "ProviderDomain（含 expiresAt/autoRenew/flags）"
  Sync->>Sync: "事务 upsert 当前资产域名并删除不在结果中的旧域名"
  Sync-->>UI: "更新账号状态、统计与进度"
```

#### Premium Assets 请求

- URL：`POST {WIX_API_BASE}/premium-assets/v2/premium-assets/query`
- 头：`Authorization: <API_KEY>`、`wix-account-id: <ACCOUNT_ID>`、`targetAccountId: <ACCOUNT_ID>`、`Content-Type: application/json`、`Accept: application/json`。
- 首页 body：

```json
{
  "cursorQuery": {
    "filter": { "status": { "$in": ["ACTIVE", "NOT_ACTIVE"] } },
    "cursorPaging": { "limit": 100 }
  },
  "includePermitted": false
}
```

- 后续页 body 仅发送 `{ "cursorQuery": { "cursorPaging": { "limit": 100, "cursor": "<next>" } }, "includePermitted": false }`；按 Wix Query 约定，后续请求使用 cursor token，不再携带 `filter`/`sort`。
- 停止条件：`pagingMetadata.hasNext !== true` 或 `cursors.next` 缺失/重复；最多 20 页（2000 条资产）。超过上限或游标异常抛出 `WixApiError("PROVIDER_ERROR", ...)`，整次同步失败、不写部分数据。
- 响应白名单：仅读取 `premiumAssets[].domainsData`、`premiumAssets[].status`、`renewalType`、`billingCycle`、`subscriptionEndDate`、`createdDate`、`updatedDate`、`productData.productTypeName`；不读取或持久化 `wixBillingDetails`、`billingReference`、`accountOwnerId`、`premiumId`、资产 `id`、`siteData` 等计费/内部字段。

#### 自动发现与去重

- 只保留 `domainsData.domain` 为非空字符串且通过主机名规范化的资产；非域名资产（套餐、邮箱、数字商品）直接忽略。
- 域名规范化：trim、小写、去尾点；同一域名多条资产时按以下优先级稳定选择，不重复产出：
  - `status === "ACTIVE"` 优先；
  - 其次 `updatedDate` 较新优先；
  - 再次 `expirationDate` 较晚优先；
  - 仍相同则保留先出现的资产。
- `getDomain(ctx, name)` 通过同一查询在所有页中查找匹配域名；找不到返回 `WixApiError("DOMAIN_NOT_FOUND", 404, ...)`，不调用 Registered Domains API。

#### 字段与状态映射

| Premium Assets 字段 | 本地字段 / flags | 规则 |
| --- | --- | --- |
| `domainsData.domain` | `name` / `tld` | 小写去尾点；`tld` 取最后一段 |
| `domainsData.expirationDate` | `expiresAt` | 仅合法 ISO 时间；否则 `null` |
| `renewalType` | `autoRenew` / `flags.autoRenewKnown` / `flags.autoRenewRaw` | `AUTO_RENEW_ON` → true，`AUTO_RENEW_OFF`/`MANUAL` → false 且 known=true；`UNKNOWN_RENEWAL_TYPE`/缺失 → false 且 known=false；保留原始枚举 |
| `domainsData.privacy` | `privacy` / `flags.privacyRaw` / `flags.privacyEnabled` | `PRIVACY_TURNED_ON` → true；其余（`NOT_PURCHASED`、`PRIVACY_TURNED_OFF`、`UNKNOWN_PRIVACY`、缺失）→ false |
| `status` | `statusRaw` / `flags.assetStatus` | 原样保留 `ACTIVE`/`NOT_ACTIVE`/其他；不直接当作域名生命周期 |
| `domainsData.validInRegistrar` | `flags.validInRegistrar` | 布尔值，缺失为 null；不猜测 |
| `domainsData.dnssecSupported` | `flags.dnssecPurchased` | 表示是否购买 DNSSEC，不等同已启用；不写 `dnssecEnabled` |
| `domainsData.insuranceSupported` / `insuranceActivated` | `flags.insuranceSupported` / `flags.insuranceActivated` | 布尔值或 null |
| `domainsData.redemptionPeriod` | `flags.redemptionPeriod` | 仅保留 `{startTime,endTime}` 字符串或 null；不据此推断状态为赎回期 |
| `domainsData.validExtendPeriod` | `flags.validExtendPeriod` | 仅保留 `{startTime,endTime}` 字符串或 null |
| `billingCycle` | `flags.billingCycle` | 仅保留 `{cycleType, cycleDuration:{unit,count} \| null}`；不保留金额/发票 |
| `createdDate` / `updatedDate` | `flags.assetCreatedDate` / `flags.assetUpdatedDate` | 合法 ISO 或 null；不冒充域名注册日期 |
| `expirationDate` 推算 | `statusNorm` | 见下；`lifecycle` 始终 `null`，`renewalAt` 始终 `null`，`locked=false` 且未知 |
| 无（不可得） | `nameservers=[]`、`flags.nameserversKnown=false`、`flags.icannVerificationStatus=null`、`flags.registrationDate=null` | 不从其他接口补猜 |

状态推导（同步时刻 `now`）：

- `expiresAt` 存在且早于 `now` → `statusNorm="expired"`、`statusRaw="EXPIRED"`。
- 否则 `assetStatus === "ACTIVE"` 且 `validInRegistrar === true`：剩余 ≤30 天 → `expiring`，其余 → `active`；`statusRaw` 保留资产状态值（`ACTIVE`）或 `EXPIRING` 由实现统一常量测试锁定。
- 其余（`NOT_ACTIVE`、`validInRegistrar` 非 true、缺失）→ `unknown`。
- 30 天 `expiring` 窗口与 Hostinger 适配器保持一致；不输出 `suspended`/`grace`/`redemption` 等未证实状态。

脱敏后的 `raw` 仅保存：`domain`、`assetStatus`、`renewalType`、`privacy`、`expirationDate`、`validInRegistrar`、`redemptionPeriod`、`validExtendPeriod`、`dnssecSupported`、`insuranceSupported`、`insuranceActivated`、`billingCycle`、`assetCreatedDate`、`assetUpdatedDate`。不写入计费详情、付款方式、发票、联系人、TLD 数据、内部 ID 或凭据。

#### 自动续费按域名已知

现有展示/导出/统计只看 `PROVIDER_AUTO_RENEW_KNOWN[provider]`。Wix 现在可提供自动续费，但个别资产可能是未知枚举，设计如下：

- `packages/shared/src/status.ts` 新增 helper（例如 `isAutoRenewKnown(provider, flags)`，供服务端与前端共用）：`flags.autoRenewKnown` 为布尔值时优先；否则回退 `PROVIDER_AUTO_RENEW_KNOWN[provider]`（兼容既有注册商）。
- Wix 映射：已知写 `flags.autoRenewKnown=true`；未知写 `flags.autoRenewKnown=false` 且 `autoRenew=false`。`PROVIDER_AUTO_RENEW_KNOWN.wix=true`。
- `DomainTable.tsx`、`DomainDrawer.tsx` 使用 helper 决定显示 `开启/关闭` 或 `—`；`domain-export.ts` 的 `auto_renew` 列使用 helper，未知留空；`domains/query.ts` 的 `autoRenewOff` 统计使用 helper，仅已知且关闭才计数。
- `locked` 保持 `PROVIDER_LOCK_KNOWN.wix=false`；不新增按域名锁定标志。

#### NS 与 DNSSEC 边界

- 自动发现路径下没有注册商委派 NS；`nameservers=[]`、`flags.nameserversKnown=false`、`WIX_CAPABILITIES.readNameservers=false`。DNS zone 的 `NS` 记录是 Wix DNS 区域内容，不代表注册商当前委派（实测两个 `MANAGED EXTERNALLY` 域名与解析器不一致），不采用。
- `updateNameservers` 使用现有 `PATCH /domains/v1/registered-domains/{domain}` + `GetRegisteredDomain` 回读；`PATCH` 已用真实域名验证可执行并生效（2026-12-24 `epicesensfr.com`，`fieldMask: "nameServers"` 实际生效），但回读 `GET` 仍因 403 失败；写请求未报错而回读为空时，操作项与顶层操作状态按 `presumed_success`（推测成功）记录并保留 `READBACK_UNVERIFIED`（见共享 NS 写入规则；`epicesensfr.com` 实测产生于修订前，历史记录为 `unknown`），不自动重试；写前预览按 `CURRENT_NAMESERVERS_UNKNOWN` 风险处理并仍强制恰好 2 个不同目标 NS。
- 详情抽屉兜底：Wix 自动发现路径写入 `flags.nameserversKnown=false`，复用现有注册局 WHOIS/RDAP 只读“注册局参考”（打开详情查询一次，命中 1 小时内存缓存，可手动刷新，标注来源、查询时间与可能有延迟）；它只作人工核对线索，不写入主 NS、不参与导出/统计或回读判定。2026-12-24 用服务端现有 WHOIS 链路实测 `brithomehardwareuk.com`、`cloudvapetobaccous.com` 返回 `source=rdap` 与 `chuck.ns.cloudflare.com`、`cloe.ns.cloudflare.com`（两个域名在 DNS propagation 中标记 `MANAGED EXTERNALLY`）；同日 `epicesensfr.com` 真实 NS 写入后以同一注册局查询核对，RDAP 返回目标 `alexa.ns.cloudflare.com`、`lou.ns.cloudflare.com`（作为不替代回读的人工核验示例）。详见 [注册局名称服务器参考](registry-ns-reference.md)。
- 历史数据兼容：迁移 `apps/server/drizzle/0011_presumed_success_nameserver_ops.sql` 仅将历史 `nameservers.update` 操作中 `status=unknown`、`errorCode=READBACK_UNVERIFIED` 且回读为空（`readback_json.verified=false`、`nameservers=[]`）的项转换为 `presumed_success`，并重算受影响 operation 的 `summary_json`（计入 `succeeded`）与顶层状态；不修改其他操作或表结构，回滚代码前需备份数据库。
- `nameservers/service.ts` 的 `CURRENT_NAMESERVERS_UNKNOWN` 风险文案不再只写 Ultahost：按存在该风险的域名 provider 动态生成（至少覆盖 Ultahost 与 Wix）；写入未报错但回读为空时统一记 `presumed_success`（推测成功）并保留 `READBACK_UNVERIFIED`，回读非空但不一致仍记 `unknown`。
- DNSSEC 仍保持不支持（`dnssecSupported` 是购买项，不是启用状态）。

#### 配置导入与兼容

- `account-directory.ts` 的 Wix 分支：`domains` 列变为可选；`api_key` 与 `account_id` 仍必填；存在 `domains` 时按原有规则校验（非法/超过 1000 仍报错）并保存到既有 `domain_inventory_json`，但同步不使用；为空时写入 `[]`。
- `account-upload.ts` 的 Wix 校验：不再要求 `domains` 列；可选列出现时仍校验值。
- `routes/accounts.ts` 的连接测试：仍接受可选 `domainInventory` 覆盖，但适配器测试不再依赖它；不传时传账号已有清单。
- 现有数据库无需迁移；`WixProvider` 不再调用 `normalizeDomainInventory` 决定同步范围。`domain_inventory_json` 作为兼容字段保留。
- `AccountsPage.tsx` 帮助说明改为“Wix 使用 Account ID + API Key，通过 Premium Assets 自动同步账号下购买的域名，无需域名清单”，不再承诺旧限制；不新增表单字段或弹窗。
- 失败/恢复：认证/权限/限流/分页异常均终止同步并保留旧缓存；无资产时成功同步 0 条并清理陈旧缓存；回滚代码保留表结构。

#### 界面改动参考实现

- 参考实现：`apps/web/src/components/DomainTable.tsx` 现有 `autoRenew`/`locked` 单元格模板与移动卡片详情字段；`apps/web/src/components/DomainDrawer.tsx` 现有“关键信息”`.fact-grid` 与名称服务器区块；`apps/web/src/pages/AccountsPage.tsx` 现有顶部说明条。
- 复用共享原语：`.data-table`/`.fact-grid`/`.bool-cell` 既有样式、`ProviderBadge`、`StatusBadge`、`PROVIDER_LABELS`、`DomainSummary.autoRenewKnown`、`CURRENT_NAMESERVERS_UNKNOWN` 风险机制；不新增表格、列、弹窗或私有样式。
- 与参考实现的差异：自动续费判定从 provider 级常量改为 `DomainSummary.autoRenewKnown`（服务端按 `flags.autoRenewKnown` 派生，并随 OpenAPI 契约输出）；Wix 名称服务器未知提示与信息条补充 Wix 文案；其余布局、列宽协议和交互不变。
- 验收项：沿用现有表格/抽屉结构，在 1280 与更宽视口走查 Wix 域名的自动续费、到期、隐私、NS 未知提示与导出；确认无控制台错误、页面无横向溢出、未新增近似表格或私有 CSS。

#### 验证方案

- 单元/fixture：
  - `wix-map.test.ts`：10 条资产样例映射；`AUTO_RENEW_ON`/`OFF`/`MANUAL`/`UNKNOWN`；`PRIVACY_*`；`ACTIVE`/`NOT_ACTIVE`/`validInRegistrar`/到期边界（30 天）；脱敏字段不在 `raw`；重复域名优先规则。
  - `wix-provider.test.ts`：Premium Assets 请求头（含 `targetAccountId`）、分页跟随、20 页上限、游标异常、过滤非域名资产、连接测试不调用 Registered Domains、getDomain 命中/未命中、NS 未知与恰好 2 个限制、错误映射不含凭据；`WIX_DETAIL_DELAY_MS` 等既有测试按行为调整。
  - `wix-account.test.ts` / `wix-import.test.ts` / `wix-export.test.ts` / shared `status.test.ts`：无清单连接测试与同步、导入无 domains 列、自动续费按域名已知、导出/统计 unknown 不计关闭、NS 预览风险。
- 回归：`pnpm check`、`pnpm build`；`node scripts/ops.mjs status --json` 确认当前 `lan`/`0.0.0.0:8765`/`password` 模式。
- 实际入口：保持现有运行模式重启加载最新构建，强制同步当前 Wix 账号，核验 10 个域名、到期/续费/隐私/NS 未知展示、导出、控制台无错误、服务端日志无 warn/error/4xx/5xx 且不含凭据；证据（截图、导出样例、日志摘要）保存仓库外目录。

#### 已确认取舍

- 2026-12-24 用户确认：到期前 30 天内显示 `expiring`；`renewalAt=null`；Wix 自动发现路径下 `nameserversKnown=false`、`readNameservers=false`，保留 NS 写入路径（2026-12-24 真实写入已验证 `PATCH` 生效，回读仍 403）；本轮不把 DNS zone / DNS 传播状态做进界面（仅作为调研记录和后续候选）。
