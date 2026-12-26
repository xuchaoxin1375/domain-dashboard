# Dynadot 真实接入（基于官方文档，未用真实账号验证）

- 状态：Accepted（2026-12-25 用户确认 SPEC-0041 并批准实现；实现与 fixture/构建/实际入口验证已记录于验证证据；真实 API 未实测）
- 日期：2026-12-25
- 分支：`main`
- 关联：[SPEC-0041](../specs/0041-dynadot-live.md)、[API 契约](api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[账号目录导入与批量同步](account-directory-import.md)

> 本轮没有 Dynadot 真实账号或沙箱凭据，所有契约来自 2026-12-25 通过真实浏览器读取的 Dynadot 官方 RESTful API 文档（`https://www.dynadot.com/domain/api-document`）。官方页面标注 Beta，端点、字段与错误码可能变化；实现按文档与 fixture 完成，真实连接与写入验证标记为未执行。

## 目标

把 Dynadot 作为可读写的 live 注册商并入现有账号、同步、导出与名称服务器变更框架：

- 账号配置支持 Dynadot API Key + API Secret（`dynadot.csv` 与配置导入），凭据沿用 AES-256-GCM 加密保存。
- 账号页、配置导入与域名列表显示 Dynadot 注册商选项与 `D Dynadot` 徽标；界面与文档明确说明“基于官方文档接入，未用真实账号验证”。
- 连接测试使用 `GET /accounts/info`；同步使用分页 `GET /domains?status=all`，直接读取完整域名字段，不逐域名请求详情。
- 域名列表、详情、导出与统计显示真实状态、注册/到期日期、自动续费、转移锁、隐私与名称服务器。
- 名称服务器变更通过 `PUT /domains/{domain}/nameservers` 提交 `nameserver_list`，写入后通过 `GET /domains/{domain}` 回读比对；不支持/未确认字段按未知或空处理。
- 仅接生产地址 `https://api.dynadot.com`；测试用 `DYNADOT_API_BASE` 覆盖基址、`DYNADOT_DETAIL_DELAY_MS` 覆盖请求间隔。

## 非目标

- 不实现注册、续费、转入/转出、删除、恢复、联系人、WHOIS 隐私/锁定/自动续费写操作、DNS 记录、邮件转发、域名转发、DNSSEC 控制、域名估价、订单或余额查询。
- 不实现 Dynadot 旧版 API3（`/api3.json`/`.xml`）；官方已标记为 legacy、计划退役。
- 本轮不做沙箱切换 UI/CSV 字段；沙箱主机 `api-sandbox.dynadot.com` 仅作为后续扩展线索记录，测试使用本地 HTTP fixture 与 `DYNADOT_API_BASE`。
- 不读取、保存、记录或返回联系人地址、电话、传真、税号、账单/余额/订单详情、DNSSEC/DS 记录或付款信息；仅账号资料刷新允许保存 `account_contact.email` 与 `account_contact.name`。
- 不修改数据库结构；不改变既有注册商行为、表格结构、列宽协议或名称服务器批量执行模型。
- 不在没有真实账号/沙箱凭据与用户确认的情况下对真实 Dynadot 域名执行 NS 写入。

## 官方文档调研结论

来源：Dynadot 官方 RESTful API 文档（2026-12-25 浏览器实读；页面标注 Beta）。此前尝试的内置抓取被 Cloudflare 挑战拦截，已改用真实浏览器读取并核对以下字段。

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL（生产） | `https://api.dynadot.com/restful/v2` |
| Base URL（沙箱，接口相同） | `https://api-sandbox.dynadot.com/restful/v2` |
| 版本 | v2.0.0（URL 只写主版本 v2；官方文档带 Beta 提示） |
| 认证 | `Authorization: Bearer <API_KEY>` |
| 签名 | `X-Signature: Base64(HMAC-SHA256(secret, apiKey + "\n" + fullPathAndQuery + "\n" + xRequestId + "\n" + body))`；`fullPathAndQuery` 含 `/restful/v2/...` 与查询串；`body` 为实际发送的 JSON 文本（无 body 则为空串） |
| 请求 ID | `X-Request-ID` 可选 UUID；本接入每次请求生成 UUID 并纳入签名 |
| 内容类型 | `Content-Type: application/json`、`Accept: application/json` |
| 响应信封 | `{ code, message, data?, error? }`；成功 `code=200`；部分错误可能以 HTTP 200 + 业务 `code>=400` 返回；认证失败为 HTTP 401 |
| 限流 | Regular：1 线程、60 次/分钟（约 1 次/秒）；Bulk：5 线程、600 次/分钟；Super Bulk：35 线程、6000 次/分钟；同一时间仅处理 1 个请求 |

### 使用的端点

| 能力 | 方法与路径 | 签名 | 请求参数 / 响应要点 |
|---|---|---|---|
| 连接测试、账号资料 | `GET /accounts/info` | 需要 | 响应 `data.account_info`：`username`、`account_contact.{name,email,...}`、账单等；本接入仅取 username、`account_contact.name/email` |
| 域名列表 | `GET /domains` | 需要 | 查询 `page`、`page_size`、`sort`、`status`；**`status` 默认 `active`**，同步必须显式传 `status=all`；响应 `data.domain_info_list[]` 与 `data.pagination_result {page, page_size, total, has_next_page}` |
| 单域名详情 | `GET /domains/{domain_name}` | 需要 | 响应 `data.domain_info`，字段同列表项 |
| 名称服务器读取（可选） | `GET /domains/{domain_name}/nameservers` | 文档未标需要 | 响应 `data.nameserver_list[]`、`glue_type`；本接入主要从 `domain_info.glue_info` 读取 |
| 名称服务器写入 | `PUT /domains/{domain_name}/nameservers` | 需要 | body `{ nameserver_list: string[] }`；成功 HTTP 200；400 非法/缺参数/未注册 NS/重复，401 认证失败，409 冲突，429 限流，500 服务错误 |

`domain_info_list[]` / `domain_info` 字段（官方文档）：

- `domain_name`、`expiration_date`（Long，毫秒时间戳）、`registration_date`（Long，毫秒时间戳）
- `glue_info`: `glue_type`（`none`、`registrar_parking`、`dns`、`name_servers`、`registrar_forwarding` 等）、`nameserver_list[]`（每项 `{ server_name, ip_list }`）以及其他转发/DNS 字段（本接入不保存）
- `locked`、`disabled`、`udrp_locked`、`registrant_unverified`、`hold`（Boolean）
- `privacy`（字符串；写入取值为 `off`、`partial`、`full`；读取按同值与文档示例兼容解析）
- `renew_option`（写入取值为 `reset`、`auto`、`donot`；读取兼容显示文案）
- `status`（字符串，官方示例：`active`、`deleted grace`、`transferaway`、`expired`、`moved (pull)`、`deleted by cust`、`deleted by admin`、`moved (push)`、`tag released`、`moved (expired auction)`、`moved (sold)`、`deleted by registry`、`moved (user auction)`、`transferaway (expired auction)`、`transferaway (user auction)`、`transferaway (listing)`、`moved (last chance auction)`、`expired (pull)`、`installment (...)`、`moved (...)`、`expired (auction)` 等）
- `transfer_lock_end_date`（Long，可选）

### 未实测与待验证假设

- 未使用任何真实 API Key/Secret 调用生产或沙箱端点；签名算法与请求头按官方文档实现，并由本地 fixture 验证字符串构造与重放校验。
- `privacy` 的读取返回可能是 `full/partial/off`，也可能返回展示文案（如 `Full Privacy`/`Privacy Off`，第三方实现记录）；映射同时兼容大小写与两种形式，原始值保留在 `flags.privacyRaw`。
- `renew_option` 读取值按 `auto`/`donot`/`reset` 与展示文案 `auto-renew`/`do not renew`/`manual renewal` 兼容解析；`reset` 表示跟随账号默认/手动续费，按“非自动续费”处理并保留原始值。
- 官方文档未给出 `nameserver_list` 最大长度数值；第三方实现报告最多 13 个。本接入沿用应用层全局 2–6 个限制（与现有界面/批量校验一致），不扩大应用层上限。
- 时间戳按官方 Long 毫秒解析；为容忍可能的秒级返回，数值小于 `100_000_000_000` 时按秒处理，并在 `flags.expirationDateUnit` / `flags.registrationDateUnit` 记录来源单位（`ms`/`s`/`iso`/`null`）。
- `GET /accounts/info` 返回的 `account_contact` 仅用于刷新 `email`/`name`；其他字段（地址、电话、传真、税号、余额、花费等）一律丢弃，不写入 SQLite、日志、响应或导出。

## 凭据与账号配置

- 共享元数据：`PROVIDERS` 新增 `dynadot`（位于 `ultahost` 之后、`westcn` 之前）；标签 `Dynadot`，短字 `D`，`available=true`，`PROVIDER_INTEGRATIONS.dynadot="live"`，`PROVIDER_CREDENTIAL_KIND.dynadot="key-secret"`。
- 凭据存 `{ apiKey, apiSecret }`；`apiKey` 为 API Key，`apiSecret` 为 API Secret；不增加额外凭据字段，不存 endpoint/沙箱标识。沿用现有 AES-256-GCM 加密。
- `dynadot.csv` 列：`account`（或 `label`）、`api_key`、`api_secret`（别名沿用 Spaceship 规则：`apiKey`/`key`，`apiSecret`/`secret`）；缺少任一凭据时该行标记 `missing` 并提示“缺少 api_key 或 api_secret。”；预览中 `api_key`、`api_secret` 均掩码。
- 账号目录导入与客户端 CSV 上传均识别 `dynadot` 文件名/`provider` 列；`account-upload` 目标文件为 `dynadot.csv`；缺少必需列时提示 `api_key` / `api_secret`。
- 资料列仍沿用 `account`/`email`/`name`/`account_id` 白名单；API 刷新只写 `email`、`name`，保留 `loginName` 与配置提供的其他资料。
- 连接测试成功后刷新资料：同一适配器实例在 `testConnection` 中已读取 `/accounts/info` 时直接复用结果，不重复发请求；同步结束后若需刷新资料且无缓存，先等待请求间隔再调用 `/accounts/info`。资料请求失败不改变测试/同步结果，不写 `lastError*`。
- 环境变量（仅测试/运维覆盖）：
  - `DYNADOT_API_BASE`：覆盖 API 基址（默认 `https://api.dynadot.com/restful/v2`）。
  - `DYNADOT_DETAIL_DELAY_MS`：覆盖请求间隔（默认 `1000`；`0` 可用于测试）。

## API 客户端与错误映射

- 客户端位于 `apps/server/src/providers/dynadot/api.ts`；使用 `node:crypto` 计算 HMAC-SHA256，UUID 通过 `randomUUID()` 生成。
- 所有请求统一带 `Authorization: Bearer <apiKey>`、`X-Request-ID`、`X-Signature`、`Accept: application/json`、`Content-Type: application/json`、`User-Agent: domain-dashboard/<version>`；请求体使用紧凑 JSON（签名与发送使用同一字符串）。
- 超时 20 秒；不自动重试；不跟随跨主机重定向（或拒绝非预期 origin）；日志与错误消息不包含 API Key、API Secret、签名、完整 URL 查询或响应敏感字段。
- 响应解析先识别 HTML Cloudflare 挑战特征（`cf-mitigated: challenge`、`Just a moment...`/本地化挑战标题、`challenges.cloudflare.com`），再解析 JSON。

| 现象 | 内部错误码 | 行为 |
|---|---|---|
| 网络错误/超时 | `PROVIDER_UNAVAILABLE` | 同步终止、账号置 `error`；写操作返回失败 |
| HTTP 401/403（非挑战页），或错误消息明确表示无效 Key/签名 | `PROVIDER_AUTH` | 同步终止、账号置 `error`，全量刷新按既有规则自动跳过 |
| HTTP 429 | `PROVIDER_RATE_LIMITED` | 终止当前同步/写入失败，不自动重试 |
| HTTP 5xx | `PROVIDER_ERROR` | 终止当前同步/写入失败 |
| HTTP 400/404/409、或 HTTP 2xx 但信封 `code>=400` | `PROVIDER_REJECTED`（单域名查询 404 为 `DOMAIN_NOT_FOUND`） | 安全消息取 `error.description` / `message` 截断，不自动重试 |
| HTML 挑战页 | `PROVIDER_EGRESS_BLOCKED` | 提示检查网络/代理后重试；不标记为认证失败 |
| 非 JSON 或缺少必要 `data` 的成功响应 | `PROVIDER_ERROR` | 固定解析失败文案，不按成功处理 |
| 业务成功但未提供 `data`（如部分写入响应无 data） | 仅写入允许按 `code=200` 确认受理，随后必须回读 | 回读失败按 `presumed_success` 语义处理 |

## 同步机制

```mermaid
sequenceDiagram
  participant UI as 账号页/同步任务
  participant Sync as syncAccountDomains
  participant Provider as DynadotProvider
  participant API as Dynadot REST v2
  UI->>Sync: POST /accounts/:id/sync 或 POST /sync-runs
  Sync->>Provider: listDomains(ctx)
  loop 分页 GET /domains?status=all&page=N&page_size=100（第 2 页起默认间隔 1000ms）
    Provider->>API: GET /domains?status=all&page=N&page_size=100（Bearer + X-Signature）
    API-->>Provider: { code, data: { domain_info_list[], pagination_result } }
    Provider->>Provider: 映射并 yield 每个域名
  end
  Sync->>Sync: 事务 upsert 并删除账号下陈旧域名
  Sync->>Provider: fetchAccountProfile(ctx)（可选，失败仅告警）
  Provider->>API: GET /accounts/info（有缓存则跳过；无缓存先等待间隔）
  Sync-->>UI: 更新账号状态、统计与进度
```

- 首页 `page=1&page_size=100&status=all`；后续按 `pagination_result.has_next_page` 与 `page` 递增推进。遇到空页、`has_next_page=false`、累计数达到 `pagination_result.total`、重复页/页面不前进或超过 500 页（约 50,000 域名）即停止；仍声称有下一页但无法前进时抛出 `PROVIDER_ERROR`，避免死循环。
- 列表响应已返回 `domain_name`、状态、日期、`glue_info`、`locked`、`privacy`、`renew_option` 等完整字段，同步不逐域名调用详情接口；统计 `listRequests` 为列表请求数、`pages` 为页数，`detailRequests/detailTargets/detailFailures/listOnly` 为 0。
- 请求按 API Key 共享进程内节流队列，首个请求立即开始，之后按请求开始时间间隔默认 `DYNADOT_DETAIL_DELAY_MS`（1000ms），写入回读前仍保留显式等待，支持 `AbortSignal` 取消。2026-12-26 起替代原先页间 sleep，详见 [注册商同步节流与并发优化](sync-rate-limit-optimization.md) 与 [SPEC-0045](../specs/0045-sync-rate-limit-optimization.md)。
- `PROVIDER_CONCURRENCY.dynadot = 3`（原为 1）：不同 API Key 的账号可并行，同 Key 账号共享队列串行；Regular 60 次/分钟/Key 仍由节流队列保证。
- 认证/限流/5xx/网络/挑战/解析错误终止同步并保留旧域名缓存；域名条目名称缺失或不可解析时跳过该条并发出安全 warn 事件，不写入空域名。
- `getDomain(ctx, name)` 调用 `GET /domains/{domain}`，返回同一映射；404 抛出 `DOMAIN_NOT_FOUND`。

## 字段与状态映射

| Dynadot 字段 | 本地字段 | 说明 |
|---|---|---|
| `domain_name` | `name` / `tld` | 小写、去首尾空白；TLD 为最后一个点后的部分；非法空名跳过 |
| `status` | `statusRaw` / `lifecycle` / `statusNorm` | 保留原始文本；按下方规则归一化 |
| `expiration_date` | `expiresAt` | 毫秒时间戳（兼容秒与 ISO），无效为空 |
| `registration_date` | `flags.registrationDate` | 毫秒时间戳（兼容秒与 ISO）；导出 `registration_date` 优先取此值 |
| 无续费日期字段 | `renewalAt = null` | 不猜测 |
| `renew_option` | `autoRenew` / `flags.autoRenewRaw` | `auto`/`auto-renew`/`auto renew` → `true`；`donot`/`do not renew`/`reset`/`manual`/`manual renewal`/`no renew option` → `false`；缺失或未知时 `autoRenew=false` 且 `flags.autoRenewKnown=false`；`PROVIDER_AUTO_RENEW_KNOWN.dynadot=true` |
| `locked` | `locked` / `flags.lockedRaw` | Boolean；兼容 `yes/no` 文本与 `1/0`；`PROVIDER_LOCK_KNOWN.dynadot=true` |
| `privacy` | `privacy` / `flags.privacyRaw` | `full`/`full privacy`/`partial`/`enabled`/`yes`/`true` → `true`；`off`/`none`/`privacy off`/`disabled`/`no`/`false` → `false`；缺失按 `false` 保留原始值 |
| `glue_info.glue_type` | `flags.glueType` | 原值保留 |
| `glue_info.nameserver_list[].server_name` | `nameservers[]` | 小写、去尾点、过滤空值；`provider="dynadot"`；字段缺失时 `nameservers=[]` 且 `flags.nameserversKnown=false` |
| `disabled` / `hold` | `flags.disabled` / `flags.hold` | 布尔；`active` 但 `disabled` 或 `hold` 为真时 `statusNorm="suspended"` |
| `udrp_locked` / `registrant_unverified` / `transfer_lock_end_date` | flags 白名单 | 仅保留安全原始值，不导出额外列 |

状态归一化（`status` 去首尾空白、转小写匹配）：

| Dynadot `status` | 归一化 | 说明 |
|---|---|---|
| `active` | `active` / `expiring` / `expired` / `unknown` | 按 `expiresAt` 与当前时间：无有效到期日 `unknown`；已过期 `expired`；≤30 天 `expiring`；否则 `active`；若 `disabled`/`hold` 为真则 `suspended` |
| `deleted grace` | `grace` | 宽限期 |
| `expired`、`expired (pull)`、`expired (auction)`、`expired (closeout)` | `expired` | 已过期 |
| `transferaway`、`transferaway (expired auction)`、`transferaway (user auction)`、`transferaway (listing)` | `transferring` | 转出处理中/转出状态 |
| `deleted by cust`、`deleted by admin`、`deleted by registry`、`moved (...)`、`tag released`、`installment (...)`、`remote out` 或其他 | `unknown` | 终态/不可用/未识别状态，保留原始 `statusRaw` |

脱敏与安全：

- `raw` 仅保存白名单：`domain_name`、`expiration_date`、`registration_date`、`status`、`locked`、`disabled`、`hold`、`privacy`、`renew_option`、`glue_info` 中的 `glue_type` 与 `nameserver_list[].server_name`、`transfer_lock_end_date`。
- 明确不保存：联系人 ID/地址/电话/邮箱、`note`、`folder_*`、DNS 记录、邮件/域名转发配置、`account_balance`、`total_spending`、`balance_list`、`price_level` 及任何凭据/签名。
- 日志只记录账号 ID、域名（如需要）、错误码与耗时；不记录请求头、API Key、Secret、签名或完整响应正文。

展示、统计与导出：

- 自动续费与转移锁显示真实布尔值并计入/不计入现有统计口径；`PROVIDER_LOCK_KNOWN.dynadot=true`、`PROVIDER_AUTO_RENEW_KNOWN.dynadot=true`（单条缺失时由 `flags.autoRenewKnown=false` 覆盖）。
- 名称服务器列显示 `glue_info.nameserver_list` 中的主机名；缺失时显示 `—` 并标记 `flags.nameserversKnown=false`，预览把它视为未知当前 NS（复用 `CURRENT_NAMESERVERS_UNKNOWN` 风险）。
- 导出 `registration_date` 取 `flags.registrationDate`；`auto_renew` 输出布尔；`locked` 输出布尔；`privacy` 输出布尔；`nameservers` 输出主机名分号连接；`renewal_at` 为空；停用原因/EPP 状态/验证状态/隐私级别留空；`ns_provider` 由 `nameservers[].provider` 生成 `dynadot`。
- DNSSEC：`PROVIDER_DNSSEC_SUPPORTED.dynadot=false`（本轮不接 DNSSEC 状态读取/写入）；NS 预览沿用未知风险提示。

## 名称服务器写入与回读

```mermaid
sequenceDiagram
  participant UI as 详情抽屉/NS 向导/批次
  participant Svc as nameserver 服务
  participant Provider as DynadotProvider
  participant API as Dynadot REST v2
  UI->>Svc: 预览/计划（目标 2–6 个 NS）
  Svc->>Svc: 校验 PROVIDER_NAMESERVER_LIMITS.dynadot={min:2,max:6} 与现有风险规则
  UI->>Svc: 确认 apply
  Svc->>Provider: updateNameservers(ctx, domain, target)
  Provider->>Provider: 校验 2–6 个不同 FQDN、小写去尾点
  Provider->>API: PUT /domains/{domain}/nameservers {nameserver_list}
  alt 成功（HTTP 200 且 code=200）
    Provider->>Provider: 等待请求间隔（默认 1000ms）
    Provider->>API: GET /domains/{domain}（回读）
    API-->>Provider: data.domain_info.glue_info.nameserver_list
    Provider-->>Svc: ok=true + 回读 NS（或无法回读时 nameservers=[]）
    Svc->>Svc: 回读匹配→succeeded；非空不一致→unknown；空回读→presumed_success/READBACK_UNVERIFIED
  else 4xx/409/429/5xx/网络/挑战
    API-->>Provider: 错误
    Provider-->>Svc: ok=false + 错误码与安全消息（failed）
  end
```

- `PROVIDER_NAMESERVER_LIMITS.dynadot = { min: 2, max: 6 }`（与现有应用层 `normalizeTargetNameservers` 的 2–6 限制一致；官方/第三方提到的更大上限不在本轮扩大）。
- 适配器再次校验：2–6 个、去重、合法 FQDN（小写、去尾点），不满足返回 `TOO_FEW_NAMESERVERS` / `TOO_MANY_NAMESERVERS` / `PROVIDER_REJECTED`，不发请求。
- 写入成功后等待 `DYNADOT_DETAIL_DELAY_MS` 再调用 `GET /domains/{domain}` 回读，从 `data.domain_info.glue_info.nameserver_list` 提取主机名返回；上层按现有集合比较逻辑判定成功/不一致/未知。
- 回读请求失败或没有可解析 NS：返回 `{ ok: true, nameservers: [], unverifiedMessage: "Dynadot 写入请求未报错，但回读失败或未返回名称服务器；按推测成功处理，请到 Dynadot 控制台核对。" }`，上层记为 `presumed_success` 并保留 `READBACK_UNVERIFIED`。
- 写前无需额外读取：当前 NS 已来自同步/详情；若 `flags.nameserversKnown=false`，预览显示未知风险（不阻止写入）。
- 写失败不自动重试；429/认证失败沿用批次暂停/终止规则；只读保护沿用应用层统一约束（当前所有 live 账号统一 read_write，不再有账号模式分支）。

## 界面信息文案

- 账号页页头/说明更新为包含 Dynadot：使用“API Key + API Secret”，通过 RESTful v2（Bearer + X-Signature）访问；标注“基于官方文档接入，尚未用真实账号验证”。不新增账号表单字段（账号配置由 CSV/配置弹窗管理）。
- `ProviderBadge` 复用现有组件；`apps/web/src/styles.css` 新增 `.provider-dynadot .provider-mark` 颜色（与现有注册商区分）。
- 域名表/详情/NS 向导/批次说明沿用现有通用组件与 provider 限制读取，不新增近似表格、单元格样式或私有布局。
- 域名详情抽屉不新增特殊限制信息条；若 `nameserversKnown=false` 显示现有未知说明，否则正常显示 NS 与编辑入口。
- 域名筛选/排序/导出沿用共享 provider 元数据。

## 其他接入点

- 共享层：`packages/shared/src/status.ts`（`PROVIDERS`、`PROVIDER_LABELS`、`PROVIDER_SHORT`、`PROVIDER_AVAILABILITY`、`PROVIDER_INTEGRATIONS`、`PROVIDER_CREDENTIAL_KIND`、`PROVIDER_AUTO_RENEW_KNOWN`、`PROVIDER_LOCK_KNOWN`、`PROVIDER_NAMESERVER_LIMITS`、`DYNADOT_CAPABILITIES`）、`packages/shared/src/dnssec.ts`。
- 适配器：`apps/server/src/providers/dynadot/{api,map,dynadot}.ts`；`apps/server/src/providers/index.ts` 注册 live 适配器与能力；`apps/server/src/accounts/sync-runs.ts` 增加 `PROVIDER_CONCURRENCY.dynadot = 3`（2026-12-26 前为 1，见 SPEC-0045）。
- 导入：`apps/server/src/import/account-directory.ts`（`SUPPORTED_PROVIDERS`、`PROVIDER_ALIASES`、`credentialsFor`、错误文案）与 `apps/server/src/import/account-upload.ts`（`TARGET_FILE_BY_PROVIDER`、`missingRequiredColumns`、provider 列表文案）。
- 导出：`apps/server/src/export/domain-export.ts` 的 `registrationDateValue` 增加 Dynadot 分支；其余字段复用通用列。
- 文档与配置：`.env.example` 增加 `DYNADOT_API_BASE` / `DYNADOT_DETAIL_DELAY_MS`（测试覆盖，默认注释）；`docs/design/openapi.json` 若 provider 枚举导出变化则用 `pnpm openapi:generate` 更新；`docs/provider-api-notes.md` 增加 Dynadot 调研/接入状态与限制；README 更新注册商清单与文档索引。
- 测试：新增 `dynadot-provider.test.ts`（签名、请求头、分页/停止条件、错误映射、NS 写入/回读）、`dynadot-map.test.ts`（状态/日期/隐私/续费/锁/NS/脱敏）、`dynadot-import.test.ts`（CSV/配置/上传）、`dynadot-export.test.ts`、`dynadot-account.test.ts`（账号流程、测试连接、同步、NS 预览/apply）；更新 `status.test.ts`、`account-directory.test.ts` 及相关既有测试期望。

## 失败与回滚

- 无数据库迁移；仅新增 provider 枚举、适配器、导入/导出映射与界面文案。回滚代码即可撤回 provider，不影响其他注册商与已有数据。
- 同步失败保留旧缓存并置账号 `error`；修复凭据/网络后手动重试。认证失败按现有规则自动跳过全量刷新，其他错误不误标为认证失败。
- NS 写入失败标记 `failed`；无法回读按 `presumed_success`（保留 `READBACK_UNVERIFIED`）处理并提示人工核对，不自动重试。真实写入需等有真实账号/沙箱验证并在用户确认后执行。
- 本轮不调用任何外部真实 API；所有验证使用本地 fixture 与 UI 构建/入口走查。

## 验证结果

- 单元/集成（2026-12-25）：`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0（shared 13 文件/72 通过；server 69 文件/497 通过 + 2 跳过；desktop 21；web 136；ops 30；package-windows 5；package-electron 6）。新增 `dynadot-map.test.ts`、`dynadot-provider.test.ts`、`dynadot-import.test.ts`、`dynadot-export.test.ts`、`dynadot-account.test.ts`；更新 `status.test.ts`、`account-config-upload.test.ts`。覆盖签名/请求头、连接与资料刷新、分页 `status=all` 与停止条件、状态/日期/隐私/续费/锁/NS 映射、脱敏、导入/上传校验、导出、NS 预览/apply/回读匹配与不一致。
- 构建（2026-12-25）：`pnpm build` 退出码 0；首屏预算通过（`assets/index-BkkVJO5H.js` 371.99 kB minified / 114.54 kB gzip）；`pnpm openapi:generate` 更新 `docs/design/openapi.json`（provider 枚举加入 `dynadot`），契约快照测试通过。
- 实际入口（2026-12-25）：`pnpm ops status --json` 显示 `running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`（`webBuildId=my2ty1ji-9unsipi6`）；真实浏览器访问 `http://192.168.1.23:8765/accounts` 返回 200，页面显示 Dynadot 说明与“基于官方文档接入，尚未用真实账号验证；NS 变更支持 2–6 个并回读确认”，控制台 0 条错误；未创建 Dynadot 账号、未执行任何真实 Dynadot API 调用。
- 门禁例外：`pnpm check` 的 `biome check .` 因既有未跟踪文件 `prototype/filter-popover-draft.html` 的 8 条 lint 错误未通过（非本次改动）；本次涉及的源码目录 `pnpm exec biome check apps packages scripts --diagnostic-level=error` 无错误。该文件清理或忽略后复跑 `pnpm check` 即可收口。
- 未执行项（`NOT_RUN`，无真实账号）：真实连接测试、真实域名同步、真实 NS 写入与回读；`DYNADOT_API_BASE`/`DYNADOT_DETAIL_DELAY_MS` 仅用于本地 fixture。
