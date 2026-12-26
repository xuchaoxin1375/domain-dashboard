# Ultahost 真实接入

- 状态：Accepted（2026-12-18 用户确认并实现；fixture/集成、`pnpm check`/`pnpm build` 与实际入口真实只读同步验证通过；真实 NS 写入未执行；2026-12-24 NS 写入结果语义修订为写入未报错但无法回读时记 `presumed_success`（推测成功））
- 日期：2026-12-18
- 分支：`main`
- 关联：[SPEC-0012](../specs/0012-ultahost-live.md)、[API 契约](api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[账号目录导入与批量同步](account-directory-import.md)

> 2026-12-24 语义修订：NS 写入请求未报错但注册商未返回回读结果时，操作项与操作顶层状态按 `presumed_success`（推测成功）记录，保留 `errorCode = READBACK_UNVERIFIED`，不记为已验证成功；文末 2026-12-18 验证记录中的 `unknown/未确认` 为修订前旧语义。

## 目标

把 Ultahost 作为可写 live 注册商并入现有账号、同步、导出与名称服务器变更框架：

- 账号页可录入 Ultahost API Key（`x-api-key`），支持测试连接与手动/全量同步。
- 从 `ultahost.csv` 导入 `account`、`password`、`api_key`；`password` 忽略，`api_key` 作为唯一凭据。
- 分页读取 `get_domains`，逐域名读取 `get_domain` 补全状态、注册日期、到期/续费日期、自动续费、隐私等字段。
- 域名列表、概览、详情与导出使用真实字段；API 不返回的字段按未知/空处理，不猜测。
- 名称服务器变更通过 `update_nameservers` 提交（2–5 个 NS）；因官方 API 不提供回读接口，写入请求未报错时操作项以 `presumed_success`（推测成功，保留 `READBACK_UNVERIFIED`）收尾并在界面与文档中说明；HTTP/业务成功时校验响应 `domainid` 与 `ns1..ns5` 回显是否与目标一致，回显只作为 API 受理确认，不作为回读。
- 通过 `ULTAHOST_PROXY`（回退 `HTTPS_PROXY` / `HTTP_PROXY`）解决 Cloudflare 挑战导致的直连失败；其他注册商请求不受影响。

## 非目标

- 不实现注册、续费、转移、删除、DNS 记录、联系人、EPP 码或自动续费/转移锁写操作；`toggle_autorenew`、`manage_domain_lock`、`get_epp_code` 不调用。
- 不读取或展示 EPP 码、联系人、支付金额/方式、内部用户/订单/订阅 ID、附加备注与提醒；这些字段不进入 SQLite、日志或前端响应。
- 不实现自动续费/锁定写入，也不把未知锁定状态显示为“未锁”。
- 不新增数据库迁移；不修改其他注册商适配器行为或表格/列宽协议。
- 不在没有用户测试域名与确认的情况下对真实 Ultahost 域名执行 NS 写入。
- 不通过运行时浏览器/CDP 代替服务端 HTTP 调用；浏览器只用于本次调研与真实入口走查。

## Ultahost Client API 调研结论

Base URL：`https://bill.ultahost.com/client-api/v1`（测试用 `ULTAHOST_API_BASE` 覆盖）。

认证：单个 API Key，请求头 `x-api-key: <API_KEY>`；`Authorization: Bearer` 也可用，但本接入按官方文档使用 `x-api-key`。读取操作使用 `GET ?action=...` 查询参数；写入操作使用 `POST` JSON body，`action` 在 body 中。

| 能力 | Ultahost 端点 | 结论 |
|---|---|---|
| 连接测试/域名列表 | `GET ?action=get_domains&limit=100&offset=0` | 返回 `{status, message, meta, data[]}`；`meta.total_records/limit/current_offset/has_more/next_offset/prev_offset/total_pages`；支持按 `status` 过滤，本接入不过滤并遍历全部 |
| 域名详情 | `GET ?action=get_domain&domainid=<id>` 或 `domain=<name>` | 返回 `data`：`id/domain/status/registrationdate/expirydate/nextduedate/nextinvoicedate/registrar/registrationperiod/type/donotrenew/idprotection/dnsmanagement/emailforwarding/is_premium` 等 |
| 更新名称服务器 | `POST` body `{action:"update_nameservers", domainid, ns1, ns2, ns3?, ns4?, ns5?}` | 支持 2–5 个 NS（`ns1`、`ns2` 必填）；成功后返回 `data.domainid/ns1..`，**无读取 NS 的端点**；返回值仅作受理回显校验，不回填为当前 NS |
| 管理转移锁 | `POST {action:"manage_domain_lock", domainid, lockstatus}` | 仅写；**无读取锁状态字段/端点**，本接入不调用 |
| 自动续费 | `POST {action:"toggle_autorenew", domainid, autorenew}` | 仅写；读侧以 `get_domain.donotrenew` 推导，本接入不调用写 |
| EPP 码 | `GET ?action=get_epp_code&domainid=<id>` | 敏感信息；本接入不调用 |
| 限流 | 每个 API Key 60 次/分钟，超额返回 HTTP 429 与 `Retry-After`/`retry_after` | 不自动重试；同步串行请求默认 1000ms 间隔 |

已核对来源：Ultahost 官方文档 `https://api.ultahost.com/`（版本 v1.4，Domains、Errors、Rate limits、Changelog 页）与 2026-12-18 本机真实 Key 读取（`get_domains`、`get_domain`、`get_profile`）。

### 网络与 Cloudflare 限制

- 2026-12-18 实测：本机 Node、curl 直连 `https://bill.ultahost.com/client-api/v1` 返回 Cloudflare 挑战页（HTTP 403、`Content-Type: text/html`、`CF-Mitigated: challenge`，标题 `Just a moment...`），带浏览器 UA 仍被挑战；真实浏览器（browse MCP 的 Edge 会话）与经本机代理 `http://127.0.0.1:7897` 的请求均返回 200 JSON。
- 运行时采用 Ultahost 专用可配置代理：读取 `ULTAHOST_PROXY`，未设置时回退 `HTTPS_PROXY`（或小写 `https_proxy`）、再回退 `HTTP_PROXY`（或 `http_proxy`）。仅 Ultahost API 请求使用该代理；未配置时直接请求。
- 代理通过 `undici` 的 `ProxyAgent` 应用到 `undici.fetch`；代理 URL 无效、协议不支持或认证头等细节不写入错误消息、日志与响应。代理凭据不回显。
- 检测到 Cloudflare 挑战页时返回专用错误码 `PROVIDER_EGRESS_BLOCKED`，消息提示“Ultahost API 被 Cloudflare 挑战拦截；请配置 ULTAHOST_PROXY 或改用可访问该 API 的网络后重试。”账号置 `error`，但不标记为 `PROVIDER_AUTH`，因此不会被全量刷新当作认证失败跳过。每次请求按当前环境变量解析代理，不自动重试。

## 凭据与账号配置

- `ProviderId` 增加 `ultahost`，位置在 `wix` 之后、`westcn` 之前；标签 `Ultahost`，短字 `U`，`available=true`，`integration="live"`。
- `PROVIDER_CREDENTIAL_KIND.ultahost = "token"`；表单仅显示一个“API Key”字段，不显示 API Secret。凭据存 `{ apiKey, apiSecret: "" }`，整体沿用 AES-256-GCM 加密。
- `ultahost.csv` 列：`account`、`password`、`api_key`（`api_key` 也接受 `apiKey`/`key`/`api`，`api_token`/`token` 兼容）。`account` 作为标签来源，`password` 忽略；`api_key` 与 `password` 在预览中掩码。缺少 `api_key` 时该行标记 `missing`，消息“缺少 api_key。”。
- `PROVIDER_ALIASES` 增加 `ultahost`；无 `provider` 列时按文件名 `ultahost.csv` 识别。
- 账号页添加/编辑表单按现有弹窗字段布局增加 Ultahost 选项与 API Key 字段；在字段下方显示说明：单个 API Key（`x-api-key`），无需 API Secret；官方 API 不返回当前名称服务器和转移锁；如服务端直连被 Cloudflare 挑战，请在 `.env` 配置 `ULTAHOST_PROXY`。说明只作为信息文案，不改变其他注册商字段。
- 连接测试调用 `GET get_domains?limit=1&offset=0`，返回“凭据有效，账号下共 N 个域名。”；认证、限流、Cloudflare 挑战分别返回对应安全提示。
- 首次同步在创建账号请求内执行；同步失败账号保留 `error`，可手动重试。

## API 客户端与错误映射

- 请求统一由 `apps/server/src/providers/ultahost/api.ts` 发出：`x-api-key`、`Accept: application/json`、`User-Agent: domain-dashboard/<version>`；POST 额外设置 `Content-Type: application/json`。超时 20 秒；不自动重试；不打印请求头、代理 URL 或响应正文。
- 错误响应先识别 Cloudflare 挑战（HTTP 403/503 且 `cf-mitigated: challenge`，或 HTML 含 `Just a moment...` / `challenges.cloudflare.com`），再解析 JSON。

| 现象 | 内部错误码 | 行为 |
|---|---|---|
| Cloudflare 挑战 HTML | `PROVIDER_EGRESS_BLOCKED` | 提示配置 `ULTAHOST_PROXY` 或可访问网络；同步终止，账号置 `error`，不计入认证失败 |
| HTTP 401/403（非挑战页） | `PROVIDER_AUTH` | 同步终止，账号置 `error`，全量刷新按既有规则自动跳过；写操作返回失败 |
| HTTP 404 或业务消息表明域名不存在 | `DOMAIN_NOT_FOUND` | 详情读取失败时降级为列表字段占位；单域名查询直接失败 |
| HTTP 400/409/422 或其他业务拒绝 | `PROVIDER_REJECTED` | 写入/读取失败，保留截断后的安全消息，不自动重试 |
| HTTP 429 | `PROVIDER_RATE_LIMITED` | 终止当前同步/写入失败，不自动重试；消息提示等待 |
| HTTP 5xx | `PROVIDER_ERROR` | 终止当前同步/写入失败 |
| 网络错误/超时 | `PROVIDER_UNAVAILABLE` | 终止当前同步/写入失败 |
| 非 JSON（非挑战页）或缺少 `data`/`meta` | `PROVIDER_ERROR` | 固定解析失败文案 |
| `ULTAHOST_PROXY` 无效（非 http/https URL） | `PROVIDER_EGRESS_BLOCKED` 或 `PROVIDER_ERROR` | 明确提示代理配置无效，不发起请求，不回显代理 URL |

## 同步机制

```mermaid
sequenceDiagram
  participant UI as 账号页/同步任务
  participant Sync as syncAccountDomains
  participant Provider as UltahostProvider
  participant API as Ultahost Client API
  UI->>Sync: POST /accounts/:id/sync 或 POST /sync-runs
  Sync->>Provider: listDomains(ctx)
  loop 分页读取 get_domains（offset 由 meta.next_offset/has_more 推进）
    Provider->>API: GET ?action=get_domains&limit=100&offset=N
    API-->>Provider: meta + data[]（按请求默认/代理路线）
    Provider->>Provider: 收集列表项并推进分页
  end
  loop 每个域名（串行，默认间隔 ULTAHOST_DETAIL_DELAY_MS=1000ms）
    Provider->>API: GET ?action=get_domain&domainid=<id>
    alt 200
      API-->>Provider: data（域名详情）
      Provider-->>Sync: ProviderDomain（完整已知字段，NS 为空、锁定未知）
    else 域名级 404/拒绝
      API-->>Provider: DOMAIN_NOT_FOUND / PROVIDER_REJECTED
      Provider-->>Sync: 占位 ProviderDomain（list 字段 + syncError + flags.detailMissing）
    else 401/403/429/5xx/网络/Cloudflare 挑战
      Provider-->>Sync: 抛出错误，终止本次同步
    end
  end
  Sync->>Sync: 事务 upsert 并删除账号下陈旧域名
  Sync-->>UI: 更新账号状态、统计与进度
```

- 分页边界：首次 `limit=100`、`offset=0`；以 `meta.has_more` 为继续条件，优先取 `meta.next_offset`，缺失时用 `current_offset + data.length`；若下一页 offset 不前进、`data.length === 0` 或累计达到 `meta.total_records` 则停止，避免死循环。
- 列表、详情、资料刷新 `get_profile` 与写入请求共用同一 API Key 的进程内节流队列，首个请求不额外等待，之后按请求开始时间默认间隔 1000ms（任意 60 秒窗口不超过 60 次）；`ULTAHOST_DETAIL_DELAY_MS` 可覆盖（测试设 `0`）；429 不自动重试。详见 [注册商同步节流与并发优化](sync-rate-limit-optimization.md) 与 [SPEC-0045](../specs/0045-sync-rate-limit-optimization.md)。
- 进度统计：`listRequests` 为列表请求数、`pages` 为列表页数、`detailRequests/detailTargets/detailFailures/listOnly` 反映详情读取；写入后同步任务沿用现有 `SyncRun` 进度。
- 域名级 404/拒绝：使用列表字段生成占位记录，`detailSyncedAt=null`、`flags.detailMissing=true`、`syncError` 为安全中文消息；其他域名继续。认证/限流/Cloudflare/服务/网络错误终止同步，保留旧域名缓存并置账号 `error`。
- 同步 lane：`PROVIDER_CONCURRENCY.ultahost = 8`（2026-12-26 起；原为 1）。Ultahost 限流按 API Key 独立，不同 Key 的账号可并行；同 Key 多账号仍共享同一节流队列。2026-12-26 本机 8 个账号 395 个域名优化前串行约 10 分 18 秒，优化后实际入口只读同步实测 **52.48 秒**（8 账号并行，50 域名账号约 52.3–52.5 秒，45 域名账号 47.6 秒）。

## 字段与状态映射

`get_domain` 响应 `data` 与 `get_domains` 列表项（列表项缺少 `expirydate`、`donotrenew`、`idprotection` 等字段）：

| Ultahost 字段 | 本地字段 | 说明 |
|---|---|---|
| `id` | `flags.ultahostDomainId` / `raw.id` | 整数域名 ID，写 NS 时作为 `domainid`；详情缺失时保留列表 ID |
| `domain`（回退列表域名） | `name` / `tld` | 小写、去尾点；`tld` 取最后一个点后的部分 |
| `status` | `statusRaw` / `statusNorm` / `lifecycle` | 映射见下表；`lifecycle` 保存原始状态文本 |
| `registrationdate` | `flags.registrationDate` | `YYYY-MM-DD` 转 UTC ISO；`0000-00-00` 或无效为空 |
| `expirydate`（回退 `nextduedate`） | `expiresAt` | 有效日期转 ISO；`0000-00-00` 视为缺失；列表-only 占位使用 `nextduedate` |
| `nextduedate` | `renewalAt` | 有效日期转 ISO |
| `registrationperiod` | `flags.registrationPeriod` | 数字或空 |
| `registrar` | `flags.registrarName` | 字符串；如 `gransy` |
| `type` | `flags.ultahostType` | 如 `Register` |
| `donotrenew` | `autoRenew` / `flags.autoRenewRaw` | `0`（非 Do Not Renew）→ `autoRenew=true`；`1` → `false`；`PROVIDER_AUTO_RENEW_KNOWN.ultahost = true` |
| `idprotection` | `privacy` / `flags.idProtection` | `1` → `true`；`0`/缺失 → `false` |
| `dnsmanagement` / `emailforwarding` | `flags.dnsManagement` / `flags.emailForwarding` | 0/1 原值 |
| `is_premium` | `flags.isPremium` | 0/1，导出 `is_premium` 布尔 |
| 无对应字段 | `locked` / `nameservers` / `unicodeName` | `locked=false` + `PROVIDER_LOCK_KNOWN.ultahost=false`；`nameservers=[]` + `flags.nameserversKnown=false`；不猜测 |
| 未返回字段 | `flags.detailMissing` | 详情成功 `false`，占位 `true` |

状态归一化（`status` 去首尾空白并转小写匹配）：

| Ultahost `status` | 归一化状态 | 说明 |
|---|---|---|
| `Active` | `active` / `expiring` / `expired` / `unknown` | 按 `expiresAt` 与当前时间：≤现在为 `expired`，≤30 天为 `expiring`，>30 天为 `active`；无有效到期日期为 `unknown` |
| `Pending`、`Pending Registration` | `pending_verification` | 等待注册/验证完成 |
| `Pending Transfer` | `transferring` | 转入/转出处理中 |
| `Grace` | `grace` | 宽限期 |
| `Redemption` | `redemption` | 赎回期 |
| `Expired` | `expired` | 已过期 |
| `Fraud` | `suspended` | 注册商欺诈/停用标记，需要关注 |
| `Cancelled`、`Transferred Away` 或未知 | `unknown` | 不推断为正常；保留原始状态 |

脱敏与安全：

- `raw` 只保存安全快照：`id`、`domain`、`type`、`status`、`registrationdate`、`expirydate`、`nextduedate`、`nextinvoicedate`、`registrar`、`registrationperiod`、`donotrenew`、`idprotection`、`dnsmanagement`、`emailforwarding`、`is_premium`。
- 明确不保存 `userid`、`orderid`、`subscriptionid`、`additionalnotes`、`reminders`、`firstpaymentamount`、`recurringamount`、`promoid`、`paymentmethod`、`synced`、`created_at`、`updated_at`；不调用 `get_epp_code`。
- 日志与错误只记录账号 ID、域名、错误码与耗时，不记录请求头、API Key、代理 URL 用户信息或响应正文。

展示、统计与导出：

- 界面自动续费显示 `开启/关闭`（`PROVIDER_AUTO_RENEW_KNOWN.ultahost=true`）；转移锁显示 `—`（`PROVIDER_LOCK_KNOWN.ultahost=false`）；统计 `autoRenewOff` 计入 Ultahost，`lockOff` 不计入。
- 名称服务器列与详情显示 `—` / 空列表，并带说明“Ultahost API 不返回当前名称服务器”；`nameservers` 导出列与 `ns_provider` 留空。
- 导出：`registration_date` 取 `flags.registrationDate`；`auto_renew` 输出布尔；`locked` 留空；`privacy` 输出布尔；`is_premium` 取 `flags.isPremium`；`renewal_at` 取 `nextduedate`；其余不支持字段（停用原因、EPP 状态、验证状态、隐私级别、NS 提供商）留空。
- 概览与筛选口径沿用现有 provider 元数据，不新增特殊统计分支。

## 名称服务器写入与未知结果

```mermaid
sequenceDiagram
  participant UI as 详情抽屉/NS 向导/批次
  participant Svc as nameserver 服务
  participant Provider as UltahostProvider
  participant API as Ultahost Client API
  UI->>Svc: 预览/计划（目标 2–5 个 NS）
  Svc->>Svc: 按 PROVIDER_NAMESERVER_LIMITS.ultahost={min:2,max:5} 校验；当前 NS 为空标记未知风险
  UI->>Svc: 确认 apply（仅 read_write 账号）
  Svc->>Provider: updateNameservers(ctx, domain, target)
  Provider->>Provider: 校验 2–5 个不同 FQDN、domainid 存在
  Provider->>API: POST {action:"update_nameservers", domainid, ns1..ns5}
  alt HTTP 200 且业务 status=200
    API-->>Provider: {data:{domainid, ns1..}}
    Provider->>Provider: 校验 data.domainid 与 ns1..ns5 回显是否与目标一致（仅受理确认，不作回读）
    Provider-->>Svc: ok=true，nameservers=[]，unverifiedMessage（已受理 / 回显不一致）
    Svc->>Svc: 标记操作项 presumed_success（推测成功，保留 READBACK_UNVERIFIED），清空当前 NS 缓存；不把响应回显当回读
  else 4xx/429/5xx/挑战/网络错误
    API-->>Provider: 错误
    Provider-->>Svc: ok=false + 错误码与安全消息（操作项 failed）
  end
```

- `PROVIDER_NAMESERVER_LIMITS.ultahost = { min: 2, max: 5 }`；预览/计划阶段超过 5 个或少于 2 个目标 NS 标记不可执行（风险码 `PROVIDER_NAMESERVER_LIMIT`，文案改为按注册商说明通用限制）；适配器层再次校验，返回 `TOO_FEW_NAMESERVERS` / `TOO_MANY_NAMESERVERS`。
- 官方 API 没有读取当前 NS 的端点：同步后所有 Ultahost 域名 `nameservers=[]` 且 `flags.nameserversKnown=false`；预览无法比较旧值/新值（`currentNameservers=[]`、`changes.added` 等于目标数、`removed=0`、`unchanged=0`），不显示 `ALREADY_MATCHING`，额外增加风险码 `CURRENT_NAMESERVERS_UNKNOWN` 提示“当前名称服务器未知：注册商 API 不返回当前 NS，无法比较差异；写入请求未报错但无法回读时结果按“推测成功”记录，仍需人工核对。”该风险不阻止可写账号在 2–5 个 NS 范围内执行。
- 适配器从 `domain.flags.ultahostDomainId`（回退 `raw.id`）取 `domainid`；缺失时返回 `PROVIDER_REJECTED` 并要求先同步。
- 写入成功后调用方无法回读：适配器校验收货响应 `domainid` 与 `ns1..ns5` 回显与目标一致后返回 `{ ok: true, nameservers: [], unverifiedMessage }`；服务优先采用 `unverifiedMessage`，因回读为空且写请求未报错，将操作项标记为 `status="presumed_success"`（推测成功）、`errorCode="READBACK_UNVERIFIED"`，不记为已验证成功；同时把域名 `nameserversJson` 更新为空（保持未知）。回显匹配时消息为“Ultahost API 已接受名称服务器更新请求（响应回显与目标一致），但无回读接口；是否生效需到 Ultahost 控制台核对。”；回显不一致时消息为“Ultahost API 返回成功，但响应回显与目标不一致，无法确认是否已提交目标名称服务器；请到 Ultahost 控制台核对。”。响应回显只确认请求已受理及回显一致，不写入 `nameservers`，也不参与回读验证。
- 写操作沿用每域名 2 秒串行间隔、`Idempotency-Key`、批次暂停/恢复和逐项结果；4xx/429/5xx 不自动重试。
- 单域名详情抽屉编辑态 `maxNameservers` 改为读取 `PROVIDER_NAMESERVER_LIMITS[provider].max`（回退 6），并在 Ultahost 域名抽屉显示说明；NS 向导说明文案补充 Hostinger ≤4、Ultahost ≤5、Wix 恰好 2 的限制。

## 界面信息文案

- 账号页顶部与表单说明更新为包含 Ultahost；选择 Ultahost 时凭据字段标签为“API Key”，下方帮助文字说明“Ultahost 使用单个 API Key（`x-api-key`）；官方 API 不返回当前名称服务器与转移锁；如直连被 Cloudflare 挑战，请在 `.env` 配置 `ULTAHOST_PROXY`（例如本机代理 `http://127.0.0.1:7897`）后重试。”
- 域名表名称服务器单元格：Ultahost 域名无 NS 时 `title` 提示“Ultahost API 不返回当前名称服务器”；单元格仍显示 `—`。转移锁列按未知显示 `—`。
- 域名详情抽屉：Ultahost 域名的“名称服务器”区块显示信息提示：“Ultahost 官方 API 不返回当前名称服务器与转移锁；NS 预览无法比较旧值，提交后也无法回读验证；写入请求未报错时结果按“推测成功”记录，仍需人工核对。最多支持 5 个名称服务器。”空列表文案显示“当前名称服务器未知（Ultahost API 不返回）”；转移锁显示 `—`。打开详情时复用现有单域名 WHOIS/RDAP 查询并自动查询一次，在 NS 区块显示只读“注册局参考”（来源、查询时间、host 列表、复制与手动刷新，标注“可能有延迟，不能替代注册商回读或作为写入确认依据”）；主 NS、编辑输入、列表、导出、统计与写入结果仍按未知语义，详见 [注册局名称服务器参考](registry-ns-reference.md)。
- NS 向导与批次页限制说明：统一写“Hostinger 最多 4 个，Ultahost 最多 5 个，Wix 仅支持恰好 2 个”；预览风险列表显示通用数量限制与 Ultahost 未知结果提示。
- 权限与只读：Ultahost 账号默认 `read_write`，可切回 `read_only`；只读账号不执行 NS 写入（沿用现有拦截）。

## 其他接入点

- 共享层：`PROVIDERS`、`PROVIDER_LABELS`、`PROVIDER_SHORT`、`PROVIDER_AVAILABILITY`、`PROVIDER_INTEGRATIONS`、`PROVIDER_CREDENTIAL_KIND`、`PROVIDER_AUTO_RENEW_KNOWN`、`PROVIDER_LOCK_KNOWN`、`PROVIDER_NAMESERVER_LIMITS`、`ULTAHOST_CAPABILITIES`（`listDomains/getDomain/updateNameservers=true`、`readNameservers=false`、`dnsRecords/renew=false`）。
- 适配器：`apps/server/src/providers/ultahost/{api,map,ultahost}.ts`；`providers/index.ts` 注册 live 适配器与能力。
- 同步任务：`PROVIDER_CONCURRENCY.ultahost = 8`（2026-12-26 前为 1，见 SPEC-0045）；跳过规则、认证失败阻断、范围选择沿用现有实现。
- 账号目录导入：`SUPPORTED_PROVIDERS`、`PROVIDER_ALIASES`、`credentialsFor` 增加 Ultahost；`ultahost.csv` 列映射如上；预览掩码 `password`、`api_key`；配置同步比较 API Key 变化；更新账号保留已有域名缓存与上次同步时间。
- 账号路由：`credentialMessage` 对 token 类型中的 NameSilo/Ultahost 都提示“需要 API Key”；创建/测试/更新沿用 token 凭据校验（只要求 `apiKey` 非空）。
- 导出：`registrationDateValue`、`premiumFlag` 增加 Ultahost 映射；未知 `locked` 已按 `PROVIDER_LOCK_KNOWN` 留空。
- UI：`AccountsPage.tsx` 凭据标签/帮助文案/空态与概览介绍更新；`.provider-ultahost .provider-mark` 增加颜色；`DomainDrawer.tsx`、`DomainTable.tsx`、`NameserverWizardPage.tsx` 信息文案与 NS 上限读取；不新增表格结构或私有表格样式。
- 测试：新增 `ultahost-map.test.ts`、`ultahost-provider.test.ts`、`ultahost-import.test.ts`、`ultahost-export.test.ts`、`ultahost-account.test.ts`，覆盖分页、详情占位、错误映射、Cloudflare 挑战、代理环境解析、CSV 导入、导出、统计、NS 预览与写入未知结果。

## 失败与回滚

- 无数据库迁移，仅新增 provider 枚举值、适配器与前端文案；代码回滚不影响既有账号与域名数据。
- 同步失败保留旧域名缓存并置账号 `error`；修复网络/代理或凭据后手动同步即可恢复。Cloudflare 挑战错误码为 `PROVIDER_EGRESS_BLOCKED`，不会触发认证失败自动跳过。
- 代理配置无效时不发起外部请求，错误提示明确且不回显代理地址中的凭据；可移除 `ULTAHOST_PROXY` 回退直连或修复 URL。
- NS 写入失败标记 `failed`；HTTP/业务成功但无法回读标记 `presumed_success`（推测成功），回显匹配只表示 API 已受理请求，不记为已验证成功；回显不一致同样保持 `presumed_success` 并提示控制台核对；最终均需在 Ultahost 控制台人工核对。
- 真实 NS 写入只在用户指定测试域名、目标 NS 与可写确认后执行；未验证前只做 fixture 测试并在文档中标注。

## 验证结果

- 单元/集成（2026-12-18）：`pnpm check` 退出码 0（shared 7 文件/25 测试；server 48 文件/361 通过 + 2 跳过；desktop 21；web 29；ops 25；package-windows 5；package-electron 6；Biome 0 error，222 条既有 warning）。新增 `ultahost-map.test.ts`（状态/日期/字段/脱敏/占位）、`ultahost-provider.test.ts`（连接、分页 + 详情串行、详情占位与致命错误、401/429/Cloudflare 挑战、非 JSON、x-api-key、NS 2–5 校验与无回读、代理优先级与无效 URL 不泄露）、`ultahost-import.test.ts`（`account,password,api_key` 解析、掩码、缺失、更新/改名）、`ultahost-export.test.ts`（locked/nameservers/ns_provider 留空、registration_date/is_premium/auto_renew 映射）、`ultahost-account.test.ts`（建号同步、字段/脱敏、统计不计未知锁定、导出、6 个 NS 拒绝、2 个 NS 预览风险与 apply 后 `unknown/READBACK_UNVERIFIED`、Cloudflare 同步失败为 `PROVIDER_EGRESS_BLOCKED` 并可恢复、只读阻断）；同时更新 `account-directory.test.ts` 覆盖“不同注册商同名标签允许、同注册商 Mock/重复标签冲突”与同一邮箱在 `wix.csv`/`ultahost.csv` 无 `label` 列并存；`status.test.ts` 覆盖 Ultahost 元数据；修复 `nameservers/service.ts` 通用限制文案与空回读中文提示。
- 写入回执优化（2026-12-18）：`apps/server/src/providers/types.ts` 的 `WriteResult` 增加 `unverifiedMessage`；`ultahost.ts` 校验收货响应 `domainid` 与 `ns1..ns5` 回显是否与目标一致，匹配/不一致均保持 `ok: true`、`nameservers: []` 并给出对应安全消息；`nameservers/service.ts` 优先使用该消息但仍以空回读标记 `unknown`/`READBACK_UNVERIFIED`；`ultahost-provider.test.ts` 新增回显不一致用例，`ultahost-account.test.ts` 更新回显 fixture 与期望消息。`pnpm check` 退出码 0（server 48 文件/362 通过 + 2 跳过；其余同前）；`pnpm build` 退出码 0（首屏预算同前）。
- 构建：`pnpm build` 退出码 0；首屏预算通过（`assets/index-6-39XXK2.js`：357.13 kB minified / 110.30 kB gzip；total 357.13 kB / 110.30 kB gzip；2026-12-18 写入回执优化后为 `assets/index-BRyamv25.js` 357.13 kB / 110.30 kB gzip）。
- 实际入口（2026-12-18，`http://192.168.1.22:8765/`）：
  - 本机创建 `.env` 写入 `ULTAHOST_PROXY=http://127.0.0.1:7897` 后执行 `pnpm ops restart --lan --host 192.168.1.22 --port 8765`；`pnpm ops status --json` 显示 `running: true`、`status: ok`、`mode: lan`、`authMode: password`、`startedAt: 2026-12-18T10:15:47.342Z`、`buildChanged: false`，健康接口 200。
  - 账号页更新文案显示六家 provider；添加账号选择 Ultahost 时仅显示“API Key”字段与“Ultahost 接入说明”callout，无 API Secret；取消未保存后通过配置导入完成真实账号创建（`ultahost.csv` 原表头 `account,password,api_key`，`password`/`api_key` 掩码；在 `account` 隐式生成标签与“注册商 + 标签”身份规则下，同邮箱不同注册商的 Wix 与 Ultahost 不冲突，预览显示“未变化”，无待移除账号）。账号总数 28、域名总数 887；Ultahost 行显示 `U Ultahost` 徽标、真实、可写、正常、1 个域名。
  - 实际入口点击“测试连接”返回 toast“连接正常 / 凭据有效，账号下共 1 个域名。”（直连被 Cloudflare 挑战，经 `.env` 的 `ULTAHOST_PROXY` 代理请求成功）；点击“同步”显示“强制同步完成：成功 1 · 共 1 个账号 · 成功账号刷新 1 个域名 · 耗时 4 秒”。
  - 域名页按账号筛选显示 `entryhardware24us.com`：域名状态正常、账号状态正常、到期 `2027-12-18`（365 天后）、`U Ultahost`、账号 `Ultahost`、名称服务器 `—`（title 提示 API 不返回当前名称服务器）、自动续费“开启”、锁定 `—`、最后同步 2026-12-18 18:16。
  - 域名详情抽屉显示“Ultahost API 限制”信息条、自动续费开启、转移锁 `—`、生命周期 `Active`；NS 编辑态最多 5 个，提示“Ultahost 不提供回读接口，结果会标记为‘未确认’”；用 `ns1.example.net`/`ns2.example.net` 生成预览后显示“当前名称服务器未知（Ultahost API 不返回）”与 `CURRENT_NAMESERVERS_UNKNOWN` 风险说明，未点击“确认执行”，未对真实域名写入。
  - 同源调用 CSV 导出验证：`provider=ultahost`、`name=entryhardware24us.com`、`status=active`、`expires_at=2027-12-18`、`renewal_at=2027-12-18`、`auto_renew=true`、`locked` 为空、`privacy=false`、`registration_date=2026-12-18`、`is_premium=false`、`nameservers` 为空、`ns_provider` 为空，响应 HTTP 200、1 行数据。
  - 1280 视口账号页：`clientWidth=1270`、`scrollWidth=1270` 无页面横向溢出；账号表头宽度与样式一致（200/130/90/120/100/196/112/0/280），Ultahost 行所有单元格 `scrollWidth <= clientWidth`，无内容越界。浏览器控制台 0 条错误；服务端日志未发现 warn/error/4xx/5xx 或 API Key 字样。
- 未执行项：真实 NS 写入（需用户指定测试域名、目标 NS 并确认可写；当前仅 fixture 覆盖并验证预览/未知结果链路）；真实账号下未出现 `donotrenew=1` 或 `idprotection=1` 的第二样本，映射以官方字段/文档与 fixture 为准。
