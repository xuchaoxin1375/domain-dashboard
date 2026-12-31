# Wix 真实接入（受限）

- 状态：Accepted（2026-12-18 用户确认受限范围并开始实现；fixture、构建与界面已实现；真实 Wix 只读验证被 Wix 平台 API Key 权限映射阻塞：`wix.csv` 已补齐 `domains` 与权限，`registered-domains` 仍返回 403，详见验证结果）
- 日期：2026-12-18
- 分支：`main`
- 关联：[SPEC-0011](../specs/0011-wix-live.md)、[API 契约](api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[账号目录导入与批量同步](account-directory-import.md)

> 2026-12-24 演进：自动发现、到期/自动续费/隐私读取已由 [Wix 账号域名资产自动发现与到期续费接入](wix-premium-assets.md)（[SPEC-0035](../specs/0035-wix-premium-assets.md)）实现；NS 写入 `PATCH` 已于 2026-12-24 在 `epicesensfr.com` 真实验证生效、`GET` 回读仍 403（见该设计文档）；本文保留原始受限接入设计与当时 403/NS 限制背景。

## 目标

把 Wix 作为“受限真实接入”的 live 注册商并入现有账号、同步、导出与名称服务器变更框架：

- 账号页可录入 Wix `Account ID` 与 `API Key`，并维护用于同步的**域名清单**。
- 从配置目录 `wix.csv` 导入 `account`、`api_key`、`account_id`、`domains`；`password` 忽略。
- 按域名调用 `GetRegisteredDomain`，同步名称服务器、ICANN 验证状态、隐私/DNSSEC/保险 addons 与创建/更新时间。
- 域名列表、概览、详情与导出使用真实 Wix 字段；缺失字段显示为空或未知，不用默认值伪装。
- NS 变更通过 `PATCH /domains/v1/registered-domains/{domain}` 写入，写入后回读。

## 非目标

- 不实现“自动列出全部已注册域名”。Wix 公开 REST API 与 `@wix/domains` SDK 均没有已注册域名列表端点，`GET /domains/v1/registered-domains` 返回 404。
- 不调用或依赖 `manage.wix.com/_api/my-domains`、`premium-assets` 等网页/CLI 内部接口；官方 Skill 文档明确这些接口只用于已登录用户上下文，不能使用 API key。
- 不获取到期日、续费日、自动续费、转移锁或生命周期状态：公开 `RegisteredDomain` 对象不含这些字段，不通过猜测或 Premium 接口补齐。
- 不实现注册、续费、转移、删除、DNS 记录、联系人/TLD 数据更新、转移审批或 ICANN 验证邮件。
- 不把注册人/管理/技术联系人、TLD 特定税务或证件数据写入 SQLite、日志、前端响应或导出。
- 不在没有明确测试域名、目标 NS 与可写账号确认时对真实域名执行 NS 写入。
- 不修改既有四家适配器行为、账号表/域名表/同步范围弹窗的表格结构与列宽协议。

## Wix API 调研结论

Base URL：`https://www.wixapis.com`（测试用 `WIX_API_BASE` 覆盖）。

认证：API key 直接放入 `Authorization` 头（不加 `Bearer`），每次请求必须带 `wix-account-id`。账号级 API Key 在 Wix API Keys Manager 生成，按官方 API Reference 需要 **Manage Domains**（`SCOPE.ACC-DC-PREMIUM.MANAGE-DOMAINS`）权限；读取 connected domains 的权限（`DOMAINS.READ_CONNECTED_DOMAINS`）与本接入无关。2026-12-18 实测发现：API Keys Manager 勾选全部 139 项权限（含 Manage Domains、Manage Premium Subscriptions）后，`registered-domains` 仍返回 403，要求公开文档与权限列表中均不存在的内部权限 `premium:domains:v1:registered_domain:get_registered_domain`；同一 Key 调 `dns-zones`、`dns-propagations`、`connected-domains` 均为 200，详见验证结果。

| 能力 | Wix 端点 | 结论 |
|---|---|---|
| 连接测试/单域名读取 | `GET /domains/v1/registered-domains/{domain}` | 返回 `registeredDomain`；需要 Manage Domains 权限；域名不存在返回 404 `DOMAINS_NOT_FOUND` |
| 列出全部已注册域名 | 无 | 公开 API 不存在；只能使用外部提供的域名清单逐域名读取 |
| 更新名称服务器 | `PATCH /domains/v1/registered-domains/{domain}` | `registeredDomain.nameServers` + `fieldMask=nameServers`；**恰好 2 个不同 NS**；停放、停用、过期或转移中的域名会被拒绝 |
| 到期/自动续费/转移锁/生命周期 | 无 | `GetRegisteredDomain` 不返回；不能从 ICANN 验证状态推断到期或锁定 |
| 限流 | 未公布数值 | 429 表示被限流，官方建议等待约 1 分钟后重试；本接入不自动重试 |

已核对来源：Wix 官方 API Reference（Registered Domains、Domains skills、Authentication、API Keys）、`@wix/domains` 与 `@wix/auto_sdk_domains_registered-domains@1.0.36` 类型定义（只有 get/update/transfer/setPrivacy 等方法，无 list）、2026-12-18 本机只读探测与用户已登录 Wix 后台核对。官方 Domains skills 文档（`analyse-domain`、`change-domain-nameservers`、`update-domain-contact` 等）明确写这些调用运行在已登录用户上下文，“never as an app, and never with an API key or an integration token”。

## 凭据与账号配置

Wix 凭据由 `Account ID`（GUID，非密钥）与 `API Key`（密钥）组成，另需域名清单：

- `Credentials` 扩展可选字段 `accountId`；Wix 存 `{ apiKey, apiSecret: "", accountId }`，仍整体用 AES-256-GCM 加密保存。
- `PROVIDER_CREDENTIAL_KIND.wix = "account-id-token"`；账号页对 Wix 显示“Account ID”“API Key”与“域名清单”三个字段，不显示 API Secret。
- `wix.csv` 列：`account`（标签来源）、`password`（忽略）、`api_key`（API Key）、`account_id`（Wix Account ID）、`domains`（可选分隔符 `;`、`,`、`|` 或空白；CSV 内逗号需加引号）。`api_key` 与 `password` 在预览中掩码；`account_id` 与 `domains` 明文展示。缺少 `api_key`、`account_id` 或至少一个合法域名时该行标记为 `missing` 并给出明确原因。
- 域名清单规范化：去首尾空白、转小写、去尾点、去重并保留顺序；校验为合法主机名；单账号上限 1000 个。不自动去掉 `www.` 或猜测后缀。
- 存储：`provider_accounts` 新增 `domain_inventory_json TEXT NOT NULL DEFAULT '[]'`（新增迁移 `0006_account_domain_inventory.sql`）；`AccountSummary` 暴露 `domainInventory: string[]`（其他注册商为空数组）。
- 手动新增/编辑：新增时必须测试连接成功后才能保存；编辑时凭据留空表示不修改，域名清单可单独修改并重新测试（`POST /accounts/:id/test` 支持传入新的 `domainInventory` 覆盖清单测试已保存凭据），PATCH 保存前服务端仍会再校验一次；凭据或清单变化后触发同步。
- 导入：`createImportedLiveAccount` 保存清单；配置同步把 `account_id`/`api_key`/清单纳入一致性与更新判断；更新账号保留已有域名缓存与上次同步时间，仍不测试、不同步。2026-12-31 起（[SPEC-0064](../specs/0064-account-batch-paste-import.md)）账号身份统一为“注册商 + 规范化 `account`”，`label` 仅作显示名；`account_id` 继续作为 Wix 凭据字段，不同注册商相同 `account` 允许，同身份 live 更新/显示名变化与 Mock 冲突规则按新身份执行。

配置目录已补 `account_id` 与 `domains` 列，并已填入 `brithomehardwareuk.com`；账号级 API Key 经 Wix 后台核对为 139 项权限全选（含 Manage Domains），但仍无法调用 `registered-domains`（403，缺 Wix 内部权限），详见验证结果。

## API 客户端与错误映射

- 请求统一由 `apps/server/src/providers/wix/api.ts` 发出：`Authorization: <apiKey>`、`wix-account-id: <accountId>`、`Accept: application/json`、`User-Agent`；超时 20 秒；不自动重试；不打印请求头或响应正文。
- 域名放入路径前按 URL path segment 编码（`encodeURIComponent`）。
- 错误响应解析 `{ message, details: { applicationError: { code, description } } }`，但只输出固定中文文案或截断后的安全 `message`，不拼接联系方式/TLD 数据，不回显凭据。

| 现象 | 内部错误码 | 行为 |
|---|---|---|
| HTTP 401/403，或 `DOMAINS_PERMISSION_DENIED` / `DOMAIN_PERMISSION_DENIED` | `PROVIDER_AUTH` | 提示 API Key 无效或缺少 Manage Domains 权限；同步终止，账号置 `error`，全量刷新自动跳过 |
| HTTP 404 或 `DOMAINS_NOT_FOUND` | `DOMAIN_NOT_FOUND` | 单域名读取失败；同步时降级为占位记录，不终止其他域名 |
| HTTP 400/409/422 或其他业务拒绝 | `PROVIDER_REJECTED` | 写入/读取失败；保留上游安全消息，不自动重试 |
| HTTP 429 | `PROVIDER_RATE_LIMITED` | 终止当前同步/写入失败，不自动重试 |
| HTTP 5xx | `PROVIDER_ERROR` | 终止当前同步/写入失败 |
| 网络错误/超时 | `PROVIDER_UNAVAILABLE` | 终止当前同步/写入失败 |
| 响应非 JSON 或缺少 `registeredDomain` | `PROVIDER_ERROR` | 固定解析失败文案 |

2026-12-18 实测：Wix 平台对已勾选全部权限的账号级 API Key 仍返回 403 `DOMAINS_PERMISSION_DENIED`（要求内部权限 `premium:domains:v1:registered_domain:get_registered_domain`），应用按 `PROVIDER_AUTH` 处理并终止同步。

## 同步机制

Wix 没有列表端点，域名清单是本地权威输入；每次同步按清单顺序逐域名请求详情：

```mermaid
sequenceDiagram
  participant UI as 账号页/同步任务
  participant Sync as syncAccountDomains
  participant Provider as WixProvider
  participant API as Wix Registered Domains API
  UI->>Sync: POST /accounts/:id/sync 或 POST /sync-runs
  Sync->>Provider: listDomains(ctx)（ctx.domainInventory）
  loop 清单中的每个域名（串行，间隔 WIX_DETAIL_DELAY_MS）
    Provider->>API: GET /domains/v1/registered-domains/{domain}
    alt 200
      API-->>Provider: registeredDomain（不含联系人入库）
      Provider-->>Sync: ProviderDomain（完整已知字段）
    else 404/域名级拒绝
      API-->>Provider: DOMAINS_NOT_FOUND 等
      Provider-->>Sync: 占位 ProviderDomain（syncError + flags.detailMissing）
    else 401/403/429/5xx/网络错误
      Provider-->>Sync: 抛出错误，终止本次同步
    end
  end
  Sync->>Sync: 事务 upsert 并按清单删除陈旧域名
  Sync-->>UI: 更新账号状态、统计与进度
```

- 详情请求默认间隔 1000ms（`WIX_DETAIL_DELAY_MS` 覆盖，测试可设 0）；429 不自动重试。
- 进度事件使用现有字段：`listRequests=0`、`detailRequests`、`detailTargets=清单数量`、`detailFailures`、`listOnly=detailFailures`；`pages` 固定 0。
- 域名级失败保留占位记录，域名清单不变；认证/限流/服务/网络错误直接终止同步，不降级为“全部占位成功”。
- 重新同步会删除清单中已移除的本地旧域名，保持现有同步“删除陈旧域名”语义；清单更新后触发重同步。
- 同步 lane：`PROVIDER_CONCURRENCY.wix = 1`，避免多账号并发放大请求。

## 字段与状态映射

`GetRegisteredDomain` 响应取 `registeredDomain`：

| Wix 字段 | 本地字段 | 说明 |
|---|---|---|
| `domain`（回退请求域名） | `name` / `tld` | 小写；`tld` 取最后一个点后的部分 |
| `nameServers[]` | `nameservers` | 小写、去尾点、去空值，`provider: "wix"` |
| `createdDate` | `flags.registrationDate` | 兼容 ISO 字符串与 `{seconds,nanos}`；导出转日期 |
| `updatedDate` | `flags.updatedDate` | 原样保留 |
| `icannVerification.status` | `statusNorm` / `statusRaw` / `flags.icannVerificationStatus` | `PENDING` → `pending_verification`；`DEACTIVATED` → `suspended`；`VERIFIED` 或缺失 → `unknown`；不推断为 `active` |
| `addons.privacy.enabled` | `privacy` / `flags.privacyEnabled` | 布尔值，缺失按 `false` |
| `addons.dnssec.enabled` | `flags.dnssecEnabled` | 布尔值 |
| `addons.insurance.enabled` / `activated` | `flags.insuranceEnabled` / `flags.insuranceActivated` | 布尔值 |
| `tldData.tldType` | `flags.tldType` | 只存枚举，不存具体证件/税务数据 |
| `expiresAt` / `renewalAt` | `null` | API 不返回 |
| `autoRenew` | `false` + `PROVIDER_AUTO_RENEW_KNOWN.wix=false` | 未知，不当作关闭 |
| `locked` | `false` + `PROVIDER_LOCK_KNOWN.wix=false` | 未知，不当作未锁 |
| `lifecycle` | `null` | API 不返回生命周期 |

安全与隐私：

- `raw` 仅保存脱敏快照：`domain`、`createdDate`、`updatedDate`、`nameServers`、`icannVerification.status`、`addons`。
- 明确剔除 `registrantContact`、`adminContact`、`techContact`、`tldData`（可能含税号/证件号）、`icannVerification.pending.pendingEmails`、`unverifiedEmails` 与 `subscriptionId`；不进入 SQLite `raw_json`/`flags_json`、日志、前端响应或导出。
- 日志与错误只记录账号 ID、域名、错误码与耗时，不记录请求头、API Key、Account ID 之外的凭据或响应正文。

缺失字段展示与导出：

- 新增 `PROVIDER_LOCK_KNOWN` 映射；`DomainTable`、移动卡片、`DomainDrawer` 对未知锁定显示 `—`，不再显示“未锁”。
- 导出 `auto_renew` 与 `locked` 对未知注册商输出空值；`registration_date` 取 `flags.registrationDate`（回退 `raw.createdDate`）并格式化为日期；`verification_status` 对 Wix 输出 `flags.icannVerificationStatus`；`ns_provider` 输出 `wix`。
- 统计 `autoRenewOff` 与 `lockOff` 只统计对应字段已知的注册商，不把 Wix（以及既有自动续费未知的 Hostinger）算作“关闭/未锁”。

## NS 写入与回读

```mermaid
sequenceDiagram
  participant Op as 名称服务器服务/批次/抽屉
  participant Provider as WixProvider
  participant API as Wix Registered Domains API
  Op->>Op: 预览/计划校验 NS 数量（Wix 必须恰好 2 个）
  Op->>Provider: updateNameservers(ctx, domain, target)
  Provider->>Provider: 校验 target 恰好 2 个且互不相同
  Provider->>API: PATCH /domains/v1/registered-domains/{domain}
  Note over Provider,API: body: registeredDomain{domain,nameServers[2]} + fieldMask:"nameServers"
  alt 200
    Provider->>API: GET /domains/v1/registered-domains/{domain}（回读）
    API-->>Provider: 当前 nameServers
    Provider-->>Op: ok=true + 回读 NS（回读失败返回空数组由上层标 unknown）
  else 400/403/404/422/429/5xx
    API-->>Provider: 错误
    Provider-->>Op: ok=false + 错误码与安全消息
  end
```

- 预览/计划阶段：Wix 域名在目标 NS 数量不等于 2 时标记为不可执行（风险码 `PROVIDER_NAMESERVER_LIMIT`，消息“Wix 仅支持恰好 2 个名称服务器”），`applyPreview` 对不可执行项返回 409 `INELIGIBLE_DOMAIN`；批量计划复用同一规则。单域名抽屉与批量向导的请求 schema 仍保持 2–6 个，由服务端按 provider 限制拦截。
- 适配器层再次校验 `target.length === 2` 且去重后长度仍为 2；<2 返回 `TOO_FEW_NAMESERVERS`，>2 返回 `TOO_MANY_NAMESERVERS`。
- PATCH 请求体：`{ "registeredDomain": { "domain": "<domain>", "nameServers": ["ns1","ns2"] }, "fieldMask": "nameServers" }`；不携带联系人、TLD 数据或 revision。
- 文档差异待写时核对：Wix API Reference 的 Update Registered Domain 示例使用 `fieldMask: "nameServers"`，而 Wix 官方 Domains skills 文档 `change-domain-nameservers` 使用 `{ "paths": ["name_servers"] }`（snake_case）并称否则请求可能返回成功但不改动。当前实现按 API Reference；获得写权限后必须先用测试域名核对实际字段掩码再执行真实 NS 写入。
- 写入成功后立即调用 `GetRegisteredDomain` 回读并按小写去尾点集合比较；回读失败返回 `nameservers: []`，由现有操作/批次层标记 `unknown`，不显示成功。
- 写操作沿用服务端每域名 2 秒串行间隔；不自动重试；4xx/429/5xx 返回失败，不伪报成功。

## 其他接入点

- 共享层：`PROVIDERS` 增加 `wix`（位于 `namesilo` 之后）；标签 `Wix`、短字 `W`、`available=true`、`integration="live"`、`PROVIDER_CREDENTIAL_KIND.wix="account-id-token"`、`PROVIDER_AUTO_RENEW_KNOWN.wix=false`、`PROVIDER_LOCK_KNOWN.wix=false`、`WIX_CAPABILITIES`（`listDomains/getDomain/readNameservers/updateNameservers=true`，`dnsRecords/renew=false`）。
- 账号页：复用 `AccountsPage.tsx` 现有账号表、`ProviderBadge` 与弹窗表单字段布局；仅增加 Wix 注册商选项、徽标色 `.provider-wix`、字段文案与域名清单文本域，不新增表格结构或私有表格样式。参考实现即现有账号弹窗与账号表。
- 同步任务：`PROVIDER_CONCURRENCY.wix = 1`；全量刷新跳过规则、认证失败阻断、范围选择沿用现有实现。
- 账号目录导入：识别文件名/`provider` 列 `wix`；`wix.csv` 列映射如上；预览掩码 `password`、`api_key`；更新时识别凭据/`account_id`/清单变化。
- 导出：`registration_date`、`verification_status`、`auto_renew`、`locked`、`ns_provider` 按上节映射，其余不支持字段留空。
- Mock：不新增种子 Mock 账号；显式开启 Mock 时仍走 `MockProvider`，不访问 Wix。

## 失败与回滚

- 数据库迁移仅新增可空默认列 `provider_accounts.domain_inventory_json`，对既有账号无破坏；代码回滚可保留该列。
- 新增 provider 为增量能力，不影响其他注册商适配器、同步 lane 与配置导入。
- Wix 真实同步因权限/限流/服务错误失败时账号置 `error` 并保留旧域名缓存；修复凭据或权限后手动同步即可恢复。
- `WIX_API_BASE` 可指向测试替身验证错误与写入路径；`WIX_DETAIL_DELAY_MS` 可调低用于测试。
- NS 写入只在用户指定测试域名与目标 NS 后真实验证；未验证前只做 fixture 测试并在文档中明确标注。

## 验证结果

- 单元/集成（2026-12-18）：`pnpm check` 退出码 0（shared 25 测试、server 333 通过 + 2 跳过、desktop 21、web 29、ops 25、package-windows 5、package-electron 6；Biome 0 error）。新增 `wix-map.test.ts`（字段/状态/时间戳/脱敏/占位）、`wix-provider.test.ts`（Headers、清单串行读取、域名级占位与致命错误、NS 恰好 2 个的校验、PATCH body 与回读、错误映射）、`wix-import.test.ts`（`account_id`/`domains` 解析、掩码、缺失原因、更新与改名）、`wix-export.test.ts`（未知 autoRenew/locked 留空、注册日期与验证状态映射）、`wix-account.test.ts`（连接测试、建号同步、清单 PATCH 重测重同步、统计不计未知、NS 预览不可执行与 apply 拒绝）。
- 构建：`pnpm build` 退出码 0；首屏预算通过（`assets/index-oSxFaGRE.js` 357.13 kB minified / 110.31 kB gzip；CSS 116.25 kB）。
- 实际入口（2026-12-18，`http://192.168.1.22:8765/`，`pnpm ops restart --lan --host 192.168.1.22 --port 8765` 加载最新构建，健康接口 200）：
  - 账号页“添加账号”选择 Wix 后显示“Account ID”“API Key”“域名清单”字段与 Manage Domains/未知字段说明；未填写时不再提前显示红色错误，保存按钮禁用并提示原因；弹窗在 1280 宽度无横向溢出。
  - “账号配置”打开 `wix.csv` 标签页：`domains` 为空时预览列为 `account / password（掩码）/ api_key（掩码）/ account_id / domains`，行标记缺少凭据（悬停 title 给出“缺少 domains（Wix 需至少一个域名清单）”）；补齐 `domains=brithomehardwareuk.com` 并导入后再次打开，同一行显示 `account_id`、`domains` 明文，`password`/`api_key` 为掩码，操作状态为“未变化”。
  - 用户已在实际入口导入 Wix 账号并触发强制同步：账号总数变为 27，Wix 账号行显示 `W Wix` 徽标与失败状态；同步面板显示“Wix API Key 缺少 Domains（Manage Domains）权限，或无权访问该账号。”，耗时不足 1 秒，无域名入库；浏览器控制台无条目，服务端日志无 warn/error/4xx/5xx，日志不包含 API Key。
  - 账号表在 1280 视口无页面横向溢出（clientWidth=scrollWidth=1270），可见数据列渲染宽度与 `style.width` 一致（账号 200、注册商 130、模式 90、连接状态 120、域名数 100、最后同步 196、跳过全量 112）。
- 真实 Wix 只读验证（BLOCKED，Wix 平台 API Key 权限映射）：
  - Wix 后台核对（用户已登录浏览器）：`wix.csv` 使用的账号级 API Key 与 `1218all` 条目一致，All sites、139 项权限全部勾选（含 Manage Domains 与 Manage Premium Subscriptions），`Save & Close` 为禁用状态；账号 ID 与 `wix-account-id` 一致。Domains 页显示 `brithomehardwareuk.com` 在此账号的未分配域名列表中（Wix 注册，续费日 2027-12-17）。
  - 直接调用同一 Key：`/domains/v1/dns-zones/brithomehardwareuk.com`、`/premium/domains/v1/dns-propagations/brithomehardwareuk.com`、`/domains/v1/connected-domains` 均 HTTP 200；`GET /domains/v1/registered-domains/brithomehardwareuk.com` 返回 HTTP 403 `DOMAINS_PERMISSION_DENIED`，描述为 `Permission denied 'premium:domains:v1:registered_domain:get_registered_domain'`。用户另试的第二个全权限 Key 结果相同；等待约 35 分钟后重试仍为 403。
  - 文档核对：API Reference 的 Get/Update Registered Domain 只列 `Manage Domains: SCOPE.ACC-DC-PREMIUM.MANAGE-DOMAINS`；API Keys Manager 的 139 项权限列表中没有 `premium:domains:v1:registered_domain:get_registered_domain`，无法单独勾选。Wix 官方 API Reference 的 Domains skills 文档（`analyse-domain`、`analyse-domain-dns`、`change-domain-nameservers`、`update-domain-dns`、`update-domain-contact`）明确写这些调用运行在用户上下文，“never as an app, and never with an API key or an integration token”，并把 403 解释为无法用当前账号读取域名。另据 Wix 官方 Authentication/Admin Operations 文档，账号级操作与外部集成应使用 API key；OAuth 客户端凭据只覆盖项目自己的站点，REST 也不支持以 Wix 用户身份认证（用户上下文仅限 dashboard/editor SDK 或 Wix 自带 AI 工具）。因此判断为 Wix 平台侧权限映射不一致或 Registered Domains API 尚未向 API Key 开放，应用侧与配置文件无法修复；OAuth App 或用户上下文也不是该账号级接口的等价替代方案。
  - 未执行项：由于上述 403，真实 Wix 域名列表/详情/导出、连接测试成功路径与 NS 写入均未执行；已导入的 Wix 账号没有域名入库。真实 NS 写入还需用户给出测试域名、目标 NS 与可写确认，并先核对 `fieldMask` 文档差异（见 NS 写入章节）。
