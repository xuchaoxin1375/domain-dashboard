# NameSilo 真实接入

- 状态：Accepted（2026-12-17 用户确认完整接入范围：读取、详情同步与 NS 写入）
- 日期：2026-12-17
- 分支：`main`
- 关联：[SPEC-0007](../specs/0007-namesilo-live.md)、[Spaceship 真实接入](spaceship-live.md)、[Hostinger 真实接入](hostinger-live.md)、[OpenProvider 真实接入](openprovider-live.md)、[API 契约](api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)

## 目标

把 NameSilo 从“待接入”升级为真实 API 注册商，复用现有 live 账号、同步、导入与 NS 变更框架：

- 账号页可录入 NameSilo API Key 并测试连接。
- 从配置目录 `namesilo.csv` 导入 `account,password,api_key`，只使用 `api_key` 作为 API 凭据。
- 同步账号下全部域名，并补全状态、到期、名称服务器、锁定、隐私与自动续费。
- 域名列表、概览、详情与导出使用真实数据。
- NS 变更调用 `changeNameServers`，写入后回读 `getDomainInfo`。

## 非目标

- 不实现注册、续费、转移、删除、WHOIS 联系人、DNS 记录或域名转发管理。
- 不调用 `/api` 做自动化同步；按 NameSilo 官方批量政策统一使用 `/apibatch`。
- 不在没有明确测试域名与目标 NS 的情况下对真实域名执行 NS 写入。
- 不修改数据库表结构或现有同步任务模型。

## 凭证与导入

NameSilo 使用单个 API Key，不是 Key/Secret 对。

- `PROVIDER_CREDENTIAL_KIND.namesilo = "token"`：`apiKey` 存 API Key，`apiSecret` 为空字符串；凭据仍用 AES-256-GCM 加密保存。
- `namesilo.csv` 的 `account` 作为账号标签来源，`password` 是登录密码、忽略；`api_key`（也接受 `api_key`/`apiKey`/`key`/`api` 归一列名）写入 `apiKey`。
- 导入预览按敏感列规则掩码 `api_key`；不把 `account`/`password` 写入凭据。
- 账号页对 NameSilo 显示“API Key”，不显示 API Secret 字段。
- API Key 通过查询参数传给 NameSilo，这是对方协议要求；应用日志、错误信息、前端响应和导出不记录 key 或完整请求 URL。

## API 映射

Base URL：`https://www.namesilo.com/apibatch`（自动化批量调用；测试用 `NAMESILO_API_BASE` 覆盖）。

所有请求均为 `GET`，统一带 `version=1&type=json&key=<API_KEY>`。

| 能力 | 操作 | 关键参数 |
|---|---|---|
| 连接测试 / 列表 | `listDomains` | `pageSize=1&page=1` 用于测试；同步用 `pageSize=1000&page=<n>` |
| 域名详情 | `getDomainInfo` | `domain=<name>` |
| 更新名称服务器 | `changeNameServers` | `domain=<name>&ns1=...&ns2=...`，可选 `ns3`–`ns13` |

NameSilo API 的 HTTP 状态与业务码分离：成功业务码为 `300`；错误通常仍返回 HTTP 200 或 401，响应体为 `{ request, reply: { code, detail, ... } }`。客户端必须先解析响应体再判断 HTTP 状态。

## 同步机制

`listDomains` 只返回 `domain`、`created`、`expires`；状态、NS、锁定、隐私、自动续费和流量类型只在 `getDomainInfo`。因此采用“列表分页 + 逐域名详情”：

```mermaid
sequenceDiagram
  participant UI as 账号页/同步任务
  participant Sync as syncAccountDomains
  participant Provider as NamesiloProvider
  participant API as NameSilo /apibatch
  UI->>Sync: POST /accounts/:id/sync 或 POST /sync-runs
  Sync->>Provider: listDomains(ctx)
  loop page=1..N，pageSize=1000
    Provider->>API: GET listDomains?page=...&pageSize=1000
    API-->>Provider: reply.domains[] + reply.pager
  end
  loop 每个域名（间隔 1000ms）
    Provider->>API: GET getDomainInfo?domain=...
    alt 成功
      API-->>Provider: reply(状态/到期/NS/锁定/隐私/auto_renew)
      Provider-->>Sync: ProviderDomain(完整字段)
    else 域名级失败（如 code=200）
      API-->>Provider: reply.code=200
      Provider-->>Sync: ProviderDomain(列表字段 + syncError + flags.detailMissing)
    else 认证/限流/服务不可用
      Provider-->>Sync: 抛出错误，终止本次同步
    end
  end
  Sync->>Sync: 事务 upsert 并删除陈旧域名
  Sync-->>UI: 更新账号状态与统计
```

要点：

- 分页按 `pager.total` 推进，空页停止；列表页与详情请求共用进程级 `namesilo:ip` 节流队列（2026-12-26 起同步/账单/写入/回读也共用同一队列），首个请求不额外等待，之后按请求开始时间默认间隔 1000ms，对应 NameSilo 官方建议“每 IP 每秒最多 1 次请求”；`NAMESILO_DETAIL_DELAY_MS` 可在测试/运维中覆盖。详见 [注册商同步节流与并发优化](sync-rate-limit-optimization.md) 与 [SPEC-0045](../specs/0045-sync-rate-limit-optimization.md)。
- 详情失败时保留列表字段，写入 `syncError` 与 `flags.detailMissing=true`，不阻断其他域名；但 `PROVIDER_AUTH`、`PROVIDER_RATE_LIMITED`、`PROVIDER_UNAVAILABLE`、`PROVIDER_ERROR` 直接终止同步，避免把认证失败伪装成“全部列表-only 成功”。
- 进度事件使用 `stats.pages/listRequests/detailRequests/detailTargets/detailFailures/listOnly`，与现有同步面板字段一致。
- 账号页与全量刷新均按 NameSilo lane 串行（并发 1），且所有 NameSilo 请求受全局每 IP 队列约束；2026-12-26 本机 9 个账号 341 个域名优化前约 9 分 15 秒，优化后实际入口只读同步实测 **6 分 0.6 秒**（350 次请求 × 1 秒的政策下限约 350 秒，其余为响应与写入开销）。

## 字段与状态映射

`getDomainInfo` JSON 实测形态：

- `nameservers` 可能为 `{ nameserver: ["NS1...", "NS2..."] }`，也兼容官方示例的数组/对象形态与单字符串。
- `locked`、`private`、`auto_renew`、`email_verification_required` 为 `Yes`/`No`。
- `created`、`expires` 为 `YYYY-MM-DD` 日期。
- `status` 为原始生命周期状态字符串。

| NameSilo `status` | 本地状态 |
|---|---|
| `Active` + 已过期 | `expired` |
| `Active` + 30 天内到期 | `expiring` |
| `Active` + 未临近到期 | `active` |
| `Expired (grace period)` | `grace` |
| `Expired (restore period)` | `redemption` |
| `Expired (pending delete)` | `pending_delete` |
| `Pending Outbound Transfer` | `transferring` |
| `Suspended (...)`（含无邮箱验证、默认联系人等） | `suspended` |
| `Inactive` | 到期日已过为 `expired`，否则 `unknown` |
| `External Domain` / 未知 | `unknown` |

字段映射：

- `expiresAt` 取 `expires`（UTC 日期零点），`renewalAt` 为空。
- `autoRenew` 取 `auto_renew === "Yes"`；`PROVIDER_AUTO_RENEW_KNOWN.namesilo = true`。
- `locked` 取 `locked === "Yes"`；`privacy` 取 `private === "Yes"`。
- `nameservers` 小写并去尾点，每条带 `provider: "namesilo"`。
- `flags` 保留 `status`、`emailVerificationRequired`、`trafficType`、`portfolio`、`forwardUrl`、`forwardType`、`registrationDate`、`autoRenewRaw`、`lockedRaw`、`privacyRaw`、`detailMissing`；`raw` 保存 `getDomainInfo` 响应与列表项。
- 导出 `registration_date` 取 `flags.registrationDate`，回退 `raw.created`。
- 列表-only 映射时 `statusNorm` 按到期日推算，`autoRenew=false`、`locked=false`、`privacy=false`、NS 为空，并标记 `detailMissing`。

## NS 写入与回读

```mermaid
sequenceDiagram
  participant Op as 名称服务器服务/批次
  participant Provider as NamesiloProvider
  participant API as NameSilo /apibatch
  Op->>Provider: updateNameservers(ctx, domain, target)
  Provider->>API: GET changeNameServers?domain=...&ns1=...&ns2=...
  alt code=300
    Provider->>Provider: 等待 1000ms 节流
    Provider->>API: GET getDomainInfo?domain=...
    API-->>Provider: 当前 nameservers
    Provider-->>Op: ok=true + 回读 NS
  else 业务错误或 HTTP 错误
    API-->>Provider: code!=300 / 429 / 5xx
    Provider-->>Op: ok=false + errorCode/errorMessage
  end
```

- 请求参数按 `ns1..nsN` 展开；应用层输入仍为 2–6 个，NameSilo 支持到 13 个，因此不会超出对方上限。
- 写入成功后等待 `NAMESILO_DETAIL_DELAY_MS`（默认 1000ms）再回读；回读按小写、去尾点的集合比较，不依赖顺序。
- 回读失败返回 `nameservers: []`，由现有操作/批次层标记为 `unknown`，不显示成功。
- `changeNameServers` 返回 `code=300` 视为写入成功；非 300 映射为错误，不自动重试。

## 错误映射

| 现象 | 内部错误码 | 展示/处理 |
|---|---|---|
| 业务码 `110` 或 HTTP 401/403 | `PROVIDER_AUTH` | API Key 无效或已失效；全量刷新可自动跳过 |
| 业务码 `200` | `DOMAIN_NOT_FOUND` | 域名未激活或不属于该账号；同步详情时降级为列表-only |
| 业务码 `108` | `PROVIDER_REJECTED` | 缺少参数或请求被拒绝；透出 `detail` |
| 其他非 `300` 业务码 | `PROVIDER_REJECTED` | 透出 `detail`，不自动重试 |
| HTTP 429 | `PROVIDER_RATE_LIMITED` | 限流，记录失败事件，不自动重试 |
| HTTP 5xx / 网络错误 / 超时 | `PROVIDER_ERROR` / `PROVIDER_UNAVAILABLE` | 同步失败；账号保留为 `error` 可手动重试 |

错误消息只使用业务 `detail` 或固定中文提示，不拼接带 `key` 的 URL；不回显 API Key。

## 其他接入点

- 共享层：`PROVIDERS` 增加 `namesilo`（位于 `openprovider` 之后）；标签 `NameSilo`、徽标短字 `N`、可用/live、凭证类型 `token`、自动续费已知、`NAMESILO_CAPABILITIES`。
- 账号页：现有账号表不新增表格结构、不复用私有样式；复用 `AccountsPage.tsx` 的账号表、`ProviderBadge` 与 `.data-table` 原语。仅增加注册商选项、徽标色 `.provider-namesilo`、列表说明文案与“API Key”字段文案。
- 同步任务：`PROVIDER_CONCURRENCY.namesilo = 1`。
- 账号目录导入：支持 `namesilo` 文件名/`provider` 列；凭据只取 `api_key`。
- 导出：`registration_date` 映射 NameSilo。
- Mock：不新增种子 Mock 账号；显式开启 Mock 时仍走 `MockProvider`，不访问 NameSilo。

## 失败与回滚

- 代码回滚不改变数据库结构；已导入的 NameSilo 账号可保留或通过账号页移除，凭据密文与域名缓存随移除清理。
- 新增 provider 为增量能力，不影响另外三家注册商的适配器、同步 lane 与导入识别。
- 若真实同步出现认证/限流失败，账号状态置为 `error`，不删除旧域名缓存；修复 key 或稍后重试即可。
- 若 `/apibatch` 对某操作出现意外行为，可将 `NAMESILO_API_BASE` 指向测试替身验证，或由用户确认后改回标准 `/api`（会偏离官方批量政策，不默认采用）。

## 验证

- 单元/集成：fixture 覆盖列表分页、详情映射、状态映射、详情降级、认证/限流错误、NS 写入与回读、CSV 导入与导出；`pnpm check` 通过（shared 24、server 271 通过 + 2 跳过、desktop 21、web 15、ops 20、package-windows 5、package-electron 6；Biome 0 error）。
- 真实只读（2026-12-17）：使用配置目录中的 `namesilo.csv` 导入账号，测试连接返回“凭据有效，账号下共 1 个域名”；同步 `agrarhaustierde.com` 耗时约 2 秒，详情显示到期 `2027-12-16`、`Active`、锁定/隐私开启、自动续费关闭、3 个 NS `ns1..ns3.dnsowl.com`、注册日期 `2026-12-15`。
- 实际入口：`pnpm build` 通过（首屏 `index-C3-lkY0m.js` 352.77 kB / 109.19 kB gzip），重启当前服务实例（运行模式 `--lan --host 192.168.1.22 --port 8765`，实际入口 `http://192.168.1.22:8765/`）后完成导入、连接测试、同步、详情与 CSV/XLSX 导出走查；浏览器控制台 0 error，服务端日志无 warn/error 与 4xx/5xx，账号/域名/导出响应与日志均不含 API Key。
- NS 写入：只用 `namesilo-provider.test.ts` fixture 验证请求参数展开、回读、回读失败返回空数组、数量边界与非 300 失败，不对真实域名执行变更；需后续由用户指定测试域名与目标 NS 再验证。
