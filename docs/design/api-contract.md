# 域名控制台 API 契约

- 状态：Accepted，已用于 Phase 0 与 Spaceship/Hostinger 真实接入；2026-12-21 接入 OpenAPI 生成、路由级 Zod 契约与错误码门禁；2026-12-23 补充域名列表多值筛选与 `/domains/facets`；2026-12-24 补充域名双筛选入口：重复 `condition` / 可选 `match` 条件层（与列头 Excel 值筛层按 AND 叠加）及 `/domains`、`/domains/facets`、`/stats/summary`、`/export/domains.*` 共享语义；2026-12-24 补充域名列表注册局名称服务器长期缓存与 `/domains/registry-nameservers` 补齐接口（2026-12-26 由 SPEC-0043 的 `registryDomain` 与 `/domains/registry-snapshots` 取代，旧缓存表保留只读回退）；2026-12-26 补充注册局基本信息长期快照、批量补齐与详情对比契约（SPEC-0043）；2026-12-24 账号导出升级为双筛选入口：重复 `provider`/`status`/`sync`/`accountId` 列头层与 `condition`/`match` 条件层按 AND 叠加，旧单值参数由列头层承接；2026-12-29 新增只读跨页选择快照 `GET /domains/selection` 与 `GET /whois/history/selection`（SPEC-0056）；2026-12-30 新增只读选择恢复校验接口 `POST /domains/selection/resolve` 与 `POST /whois/history/selection/resolve`（SPEC-0059）；2026-12-31 新增账号批量粘贴校验/应用接口 `POST /import/accounts/paste/validate`、`POST /import/accounts/paste/apply`，账号身份统一为“注册商 + 规范化 `account`”（`label` 仅显示名），详见 [SPEC-0064](../specs/0064-account-batch-paste-import.md) 与[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)
- 版本：`v1`
- 日期：2026-12-21
- 关联：[重设计规格](console-redesign.md)、[名称服务器批量执行与服务端批次历史](nameserver-batch-execution.md)、[NameSilo 账单查询](namesilo-billing.md)、[OpenProvider 账单查询](openprovider-billing.md)、[域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[注册局查询并发状态与查询历史设计](whois-history-concurrency.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[API 契约工具链与文档一致性治理（SPEC-0022）](../specs/0022-api-contract-tooling.md)
- 契约真源：`packages/shared` 中的 Zod schema 与共享错误码；服务端路由通过 `@fastify/type-provider-zod` 绑定请求/响应 schema，`@fastify/swagger` 生成 OpenAPI 3.1 文档。本文是人可读的通用约定、业务约束与示例，端点级字段与枚举以 schema 与 OpenAPI 为准，不单独维护第二套字段。
- 机器可读契约：`GET /api/v1/openapi.json`（认证规则与其余 API 相同；免密模式自动建立本地会话）；仓库快照为 `docs/design/openapi.json`，通过根目录 `pnpm openapi:generate` 重新生成，`pnpm check` 校对路由覆盖、快照与错误码表一致性。

## 总则

- 基础路径：`/api/v1`
- 传输：JSON UTF-8；CSV 导出使用 `text/csv; charset=utf-8`；XLSX 导出使用 `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
- 时间：ISO 8601 UTC 字符串，例如 `2026-12-13T08:30:00.000Z`；展示时转本地时区
- ID：UUID 字符串；域名 ID 与注册商侧 ID 不混用
- 布尔：JSON `true/false`；数据库内用 0/1
- 空值：允许为空的字段显式返回 `null`，不省略字段
- 分页：`page` 从 1 开始，`pageSize` 1–200，默认 25；响应包含 `items`、`page`、`pageSize`、`total`
- 排序：字段白名单由服务端定义；不把用户输入直接拼进 SQL
- 认证：默认 `DD_AUTH_MODE=off` 为本地免密模式，除公开路径外的 API 自动建立本地会话；`DD_AUTH_MODE=password` 时，除 `/health`、`/auth/status`、`/auth/setup`、`/auth/login` 外均要求登录会话。`POST /system/ops/shutdown` 仅由本机运维令牌与同机来源校验保护，不接受浏览器会话作为替代凭据
- 写保护：`POST/PUT/PATCH/DELETE` 要求 `X-CSRF-Token`；批量写要求 `Idempotency-Key`；免密模式同样保留 CSRF 校验
- 本地边界：默认只监听 `127.0.0.1`；可选局域网模式（`DD_LAN_ACCESS=1`）在未显式设置认证模式时自动切换密码，并限制首次设密在服务器本机完成；固定 `HOST=<局域网 IP>` 只适用于已设密实例；不提供公网部署模式
- 日志：Authorization、Cookie、API Key、Secret、密码、CSRF Token、`X-Ops-Token` 与本机运维令牌不得进入日志

## 错误模型

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "One or more fields are invalid.",
    "details": [
      { "path": "targetNameservers[1]", "message": "Must be a valid FQDN." }
    ]
  }
}
```

错误码集中在共享包 `packages/shared/src/errors.ts` 的 `ERROR_CODES` / `ApiErrorCode`，服务端 `HttpError`、`sendError`、`errorBody` 与账号导入错误都使用该联合类型；新增或删除错误码时同步更新下表，契约测试会核对两处一致。

| HTTP | `code` | 含义 |
|---|---|---|
| 400 | `VALIDATION_ERROR` | 请求体、查询参数或字段校验失败（请求的 provider 不可用时也可能为 422） |
| 400 | `INVALID_NAMESERVER` | 目标 NS 不是合法 FQDN、数量不在 2–6 或重复 |
| 400 | `CREDENTIALS_REQUIRED` | 保留错误码（旧手动创建/更新入口已移除；导入缺凭据以行 `missing` 表示） |
| 400 | `SYNC_NOT_SUPPORTED` | Mock 账号不支持手动同步或显式触发同步 |
| 400 / 422 | `INVALID_ACCOUNT` | 账号类型不符合当前操作（非 live 账号等） |
| 401 | `AUTH_REQUIRED` | 未登录或会话过期 |
| 401 | `INVALID_CREDENTIALS` | 密码错误 |
| 401 | `OPS_AUTH_REQUIRED` | 本机运维关闭缺少或携带无效 `X-Ops-Token` |
| 403 | `CSRF_INVALID` | CSRF Token 缺失或不匹配 |
| 403 | `OPS_LOCAL_ONLY` | 本机运维关闭请求不是同机来源或 `Host` 不匹配本机地址 |
| 403 | `MOCK_DISABLED` | Mock 模式未开启或该运行形态不支持 Mock |
| 403 | `SETUP_LOCAL_ONLY` | 首次设密请求不是来自服务器本机 |
| 403 | `LIFECYCLE_DISABLED` | 生命周期控制未开启或该动作不受支持 |
| 403 | `LIFECYCLE_LOCAL_ONLY` | 生命周期请求非回环来源、`Host` 非回环主机名或处于局域网模式 |
| 404 | `NOT_FOUND` | 资源不存在 |
| 404 | `CONFIG_NOT_FOUND` | 账号配置目录不存在、不是目录或不可读 |
| 404 | `IMPORT_FILE_NOT_FOUND` | 配置目录中找不到请求的 CSV 文件 |
| 409 | `AUTH_DISABLED` | `DD_AUTH_MODE=off` 下调用设密或登录接口 |
| 409 | `SETUP_ALREADY_COMPLETED` | 已完成首次设置 |
| 409 | `PREVIEW_EXPIRED` | NS 预览已过期，需要重新预览 |
| 409 | `PREVIEW_CONSUMED` | 预览已被使用 |
| 409 | `INELIGIBLE_DOMAIN` | 预览中有域名不再满足写入条件 |
| 409 | `DNSSEC_ACK_REQUIRED` | NS apply 或批次创建缺少必需的风险确认码，`details.riskCodes` 列出缺少的码 |
| 409 | `BATCH_TOO_LARGE` | 超过单次选择或单批上限 |
| 409 | `BATCH_RUN_ACTIVE` | 已有 `pending` / `running` 批次 |
| 409 | `BATCH_NOT_RESUMABLE` | 当前批次状态不允许继续 |
| 409 | `BATCH_NOT_ADVANCEABLE` | 已暂停或已结束，需先继续或新建 |
| 409 | `BATCH_APPLY_FAILED` | 创建或提交下一批失败，批次已暂停 |
| 409 | `NO_ELIGIBLE_DOMAINS` | 没有可执行域名 |
| 409 | `SYNC_RUN_ACTIVE` | 已有同步任务进行中，`details.runId` 为当前任务 ID |
| 409 | `WHOIS_JOB_ACTIVE` | 已有 WHOIS 批量任务运行中，`details.jobId` 为当前任务 ID |
| 409 | `WHOIS_JOB_RUNNING` | WHOIS 任务仍在运行，不能重试、导出、删除历史记录或清理全部历史；`details.jobId` 为阻塞任务 ID |
| 409 | `NO_RETRYABLE_ITEMS` | WHOIS 任务没有失败或超时项可重试 |
| 409 | `IDEMPOTENCY_CONFLICT` | 同一幂等键对应不同请求 |
| 409 | `LIFECYCLE_RESTART_UNSUPPORTED` | 未启用 `managed` 生命周期模式时请求重启 |
| 409 | `LIFECYCLE_BUSY` | 存在运行中任务且未显式 `force`，`details` 为任务计数 |
| 409 | `LIFECYCLE_IN_PROGRESS` | 实例已接受停止/重启请求，正在关闭 |
| 409 | `OPS_BUSY` | 本机运维关闭存在运行中任务且未显式 `force`，`details` 为任务计数 |
| 409 | `OPS_IN_PROGRESS` | 实例已接受运维关闭请求，正在关闭 |
| 409 | `ACCOUNT_BUSY` | 账号或其域名正在同步、NS 操作或批次中，不能移除或全新导入 |
| 409 | `CONFIG_CHANGED` | 配置文件在读取后发生变化 |
| 409 | `CONFIG_UNVERIFIED` | 配置目录无法解析或没有 CSV，无法确认账号已移除 |
| 422 | `CONFIG_INVALID` | CSV 文件无法解析或配置内容无效 |
| 404 | `IMPORT_ROW_NOT_FOUND` | 配置文件中找不到指定行 |
| 422 | `IMPORT_ROW_NOT_IMPORTABLE` | 该行不可导入（未变化、冲突或缺少凭据） |
| 422 | `IMPORT_EMPTY` | 配置中没有可导入的有效行 |
| 422 | `CREDENTIALS_INVALID` | 保存的凭据无法解密，需要重新填写 |
| 422 | `CREDENTIALS_MISSING` | 账号缺少测试、同步或外部操作所需的凭据，需先在账号配置中补齐并保存 |
| 422 | `DNSSEC_UNSUPPORTED` | 当前注册商、账号类型或适配器不支持关闭 DNSSEC |
| 422 | `BILLING_UNSUPPORTED` | 仅指定注册商的真实账号支持账单查询 |
| 422 | `NO_SYNCABLE_ACCOUNTS` | 没有可同步的 live 账号 |
| 422 | `PROVIDER_AUTH` | 注册商认证失败 |
| 422 | `PROVIDER_RATE_LIMITED` | 注册商限流 |
| 422 | `PROVIDER_REJECTED` | 注册商业务拒绝（如订单不存在或参数被拒） |
| 429 | `RATE_LIMITED` | 登录或接口限流 |
| 500 | `INTERNAL` | 未预期错误或服务端响应不符合契约 |
| 500 | `CONFIG_WRITE_FAILED` | 写回账号配置文件失败（保存配置行或移除账号为 500） |
| 502 | `PROVIDER_ERROR` | 注册商返回不可分类错误或畸形响应 |
| 502 | `PROVIDER_UNAVAILABLE` | 注册商网络或超时不可用 |
| 502 | `SYNC_FAILED` | 账号同步失败，账号状态置为 `error` |

错误响应不返回堆栈、SQL、凭据或注册商原始敏感字段。`details` 只放可行动信息。`PROVIDER_EGRESS_BLOCKED` 等注册商细分错误码用于账号同步状态、`lastErrorCode` 或名称服务器逐项结果，不作为统一 HTTP 错误信封码；NS 预览的 `riskCodes` 是风险提示而非 HTTP 错误，见名称服务器章节。

## 枚举

```ts
export const PROVIDERS = [
  "spaceship", "hostinger", "openprovider", "namesilo", "wix", "ultahost", "westcn", "truehost",
] as const;

type ProviderId = "spaceship" | "hostinger" | "openprovider" | "namesilo" | "wix" | "ultahost" | "westcn" | "truehost";

type AccountStatus = "connected" | "error" | "unknown";

type NormalizedStatus =
  | "active"
  | "expiring"
  | "expired"
  | "grace"
  | "redemption"
  | "pending_delete"
  | "suspended"
  | "pending_verification"
  | "transferring"
  | "unknown";

type DomainBucket = "active" | "account_blocked" | "stopped";

type DomainBucketFilter = DomainBucket | "all";

type OperationStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "presumed_success"
  | "partial"
  | "failed"
  | "interrupted";

type OperationItemStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "presumed_success"
  | "failed"
  | "unknown"
  | "skipped";

type NameserverBatchStatus =
  | "pending"
  | "running"
  | "paused"
  | "stopped"
  | "completed"
  | "partial"
  | "failed";

type NameserverBatchPauseCode =
  | "rate_limited"
  | "auth"
  | "interrupted"
  | "apply_failed";
```

`unknown` 永远不并入 `active`。`expiring` 是派生状态，不覆盖注册商原始状态；`statusRaw` 始终保留。

名称服务器写入补充规则：写请求成功（适配器返回 `ok=true`）但注册商未返回回读结果（`nameservers` 为空）时，操作项状态为 `presumed_success`（推测成功），保留 `errorCode=READBACK_UNVERIFIED` 与可读说明；不得记为已验证的 `succeeded`。`OperationSummary.succeeded` 计入 `presumed_success`；操作顶层的最终状态在全部项为成功类（`succeeded`/`presumed_success`）且至少一项为 `presumed_success` 时为 `presumed_success`，全部为 `succeeded` 时为 `succeeded`，存在成功类与失败/未知/跳过混合时为 `partial`，无成功类时为 `failed`。回读返回非空但与目标不一致时仍为 `unknown`（`errorCode=READBACK_UNVERIFIED`）。

域名分类过滤 `bucket` 由派生标记 `accountBlocked`、`stopped` 与设置 `domains.ignoreAuthFailedAccounts` 计算，不落库；省略 `bucket` 时按默认口径解析(忽略开启为 `active`，关闭为 `all`)，显式传值时覆盖默认口径：

- `active`：所属账号非认证失败(`accountBlocked=false`)的全部域名，不限域名状态(包含 `suspended`、`expired`、`grace`、`redemption` 等)；界面分类称“活跃账号”。
- `account_blocked`：所属账号 `status=error` 且 `lastErrorCode=PROVIDER_AUTH` 的全部域名，包含其中 `suspended` 的域名；界面分类称“账号认证失败”，始终可显式查询。
- `stopped`：`statusNorm=suspended` 且在默认口径范围内的域名(忽略开启时仅非认证失败账号；关闭时为全部账号)；界面分类与标准状态文案均称“被停止解析”。
- `all`：不按分类过滤，始终返回全部本地域名；界面分类称“全部域名”。

账号维度满足 `active + accountBlocked = all`；`stopped` 是当前默认口径的子集，不能与前两项直接相加。认证失败账号内的 `suspended` 域名需通过 `account_blocked` 或 `all` 查看(关闭忽略时 `stopped` 也包含)。

界面文案区分：分类 `account_blocked` 称“账号认证失败”；域名状态显示中 `data_stale` 仅用于 `accountBlocked=true && statusNorm=active`，文案为“数据过期”（中性灰），不包含其中 `suspended` 等异常状态；账号状态由 `accountStatus` 与 `accountBlocked` 派生为正常 / 认证失败 / 需要处理 / 未检查。标准状态 `suspended` 文案为“被停止解析”。

## 通用对象

### ProviderCapabilities

```ts
interface ProviderCapabilities {
  listDomains: boolean;
  getDomain: boolean;
  readNameservers: boolean;
  updateNameservers: boolean;
  dnsRecords: boolean;
  renew: boolean;
}
```

### Account

```ts
interface Account {
  id: string;
  provider: ProviderId;
  kind: "live" | "mock";
  label: string;
  profile: {
    loginName: string | null;
    email: string | null;
    name: string | null;
    externalId: string | null;
  };
  profileSources: {
    loginName: "config" | "api" | null;
    email: "config" | "api" | null;
    name: "config" | "api" | null;
    externalId: "config" | "api" | null;
  };
  status: AccountStatus;
  capabilities: ProviderCapabilities;
  domainCount: number;
  domainInventory: string[];
  syncPaused: boolean;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastErrorAt: string | null;
  lastCheckedAt: string | null;
  lastListSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
}
```

凭据、密文、密钥 ID 永远不出现在响应中。

- `profile`：账号身份资料，四个键始终存在，缺失为 `null`；文本去除首尾空白、空串归一为 `null` 并截断到 320 字符，`email` 不做格式校验。资料来自配置目录 CSV 白名单列（`loginName` 取 `account`/`username`/`user`/`login`/`email` 首个匹配，`email` 仅取显式 `email`，`name` 取 `name`，`externalId` 取 `account_id`）、读取/导出前按开关从配置 CSV 预填充缺失字段，以及 OpenProvider/Ultahost/Dynadot 成功连接测试或同步后的只读 API 刷新（API 只写非空字段且不改 `loginName`）；地址、电话、税号、凭据与其他列不进入资料。[账号资料字段与账号列表/导出设计](account-profile-and-export.md)、[账号资料配置预填充与来源标记设计](account-profile-config-prefill.md)
- `profileSources`：四个资料字段的来源，四个键始终存在；`"config"` 表示来自配置 CSV 导入或自动预填充（账号表以浅色显示），`"api"` 表示由 OpenProvider/Ultahost/Dynadot API 刷新写入（正常色），`null` 表示缺失或历史数据（按正常色）。API 非空返回即使值与现值相同也会把来源更新为 `"api"`；`loginName` 始终保留其来源。来源不进入导出文件。
- `domainInventory`：外部提供的域名清单（规范化、去重后）；当前仅 Wix 旧清单兼容字段使用，其他注册商与 Mock 账号为空数组。当前 Wix 同步通过 Premium Assets V2 自动发现域名资产，不按该清单逐域名读取。
- `syncPaused`：用户勾选的“跳过全量刷新”；不影响单账号同步。
- 账号来源与读写模式不再对外返回：本地 live 账号统一按 CSV 作为唯一配置源匹配，未匹配任何 CSV 行的 live 账号进入待移除账号，Mock 账号不参与 CSV 匹配与待移除推断；SQLite `origin` 与 `mode` 仅作为遗留列保留，业务逻辑不读取，所有账号统一按可写处理。
- `lastErrorCode` / `lastErrorMessage` / `lastErrorAt`：最近一次同步失败信息；`PROVIDER_AUTH`（401/403）会让账号在下一次全量刷新时自动标记为 `auth_blocked` 跳过。更新凭据、连接测试成功、取消跳过或成功同步后清空。

### Nameserver

```ts
interface Nameserver {
  host: string;
  provider?: string;
}
```

### DomainSummary

```ts
interface DomainSummary {
  id: string;
  accountId: string;
  accountLabel: string;
  accountKind: "mock" | "live";
  accountStatus: AccountStatus;
  accountBlocked: boolean;
  stopped: boolean;
  provider: ProviderId;
  name: string;
  unicodeName: string | null;
  tld: string;
  statusRaw: string;
  statusNorm: NormalizedStatus;
  lifecycle: string | null;
  expiresAt: string | null;
  renewalAt: string | null;
  autoRenew: boolean;
  locked: boolean;
  privacy: boolean;
  nameservers: Nameserver[];
  nameserversKnown: boolean; // flags.nameserversKnown !== false；false 表示 NS 回读受限（Wix/Ultahost）
  lastSyncedAt: string;
  detailSyncedAt: string | null;
  syncError: string | null;
}
```

### RegistryDomainSnapshot、RegistryDomainSummary 与 DomainListItem

```ts
type RegistryDomainSnapshotStatus = "registered" | "not_registered";
type WhoisSource = "rdap" | "whois";

interface RegistryDomainSnapshot {
  domain: string;
  status: RegistryDomainSnapshotStatus;
  source: WhoisSource | null;
  fetchedAt: string;
  durationMs: number | null;
  partial: boolean; // 仅旧 registry_nameserver_cache 转换的部分快照为 true
  tld: string | null;
  unicodeName: string | null;
  punycodeName: string | null;
  registry: string | null;
  reseller: string | null;
  registrar: string | null;
  registrarIanaId: string | null;
  registrarUrl: string | null;
  registrarEmail: string | null;
  registrarPhone: string | null;
  registrarAddress: string | null;
  statuses: string[];
  holdStatuses: string[];
  eppStatuses: Array<{ status: string; description: string; severity: "ok" | "info" | "warning" }>;
  expiresAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  deletionDate: string | null;
  transferLock: boolean | null;
  nameservers: string[];
  dnssec: boolean | null;
  dsRecords: string[];
  privacyEnabled: boolean | null;
  abuseEmail: string | null;
  whoisServer: string | null;
  rdapServer: string | null;
  warnings: string[];
  attempts: Array<{
    phase: string;
    server: string | null;
    ok: boolean;
    durationMs: number;
    errorCode: string | null;
    error: string | null;
    stage: string | null;
    partial: boolean;
  }>;
}

interface RegistryDomainSummary {
  status: RegistryDomainSnapshotStatus;
  source: WhoisSource | null;
  fetchedAt: string;
  partial: boolean;
  registrar: string | null;
  registry: string | null;
  expiresAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  deletionDate: string | null;
  transferLock: boolean | null;
  dnssec: boolean | null;
  privacyEnabled: boolean | null;
  nameservers: string[];
  statuses: string[];
}

interface DomainListItem extends DomainSummary {
  registryDomain: RegistryDomainSummary | null;
}
```

`registryDomain` 保存注册局 WHOIS/RDAP 的公开、确定性结论，长期缓存在 SQLite `registry_domain_cache`，不设过期时间、不自动刷新；快照不保存 `raw` 原始响应、`cached` 或完整联系人对象，`status` 仅允许 `registered` / `not_registered`。读取时先查 `registry_domain_cache`，无快照时回退只读既有 `registry_nameserver_cache` 并转换为 `partial: true` 部分快照（仅名称服务器信息）。超时、失败、限流或无效结果不写入也不覆盖旧快照。`GET /domains` 的 `items` 为 `DomainListItem[]`，`GET /domains/:id`（`DomainDetail`）返回同一快照的完整形态；`POST /domains/match`、统计与导出仍使用 `DomainSummary` 形态，不把注册局参考写入 `nameservers` 或任何写入回读字段。详见 [注册局基本信息兜底与对比设计](registry-domain-fallback.md)。

### DomainDetail

```ts
interface DomainDetail extends DomainSummary {
  flags: Record<string, unknown>;
  rawStatus: string;
  recentOperations: Array<{
    id: string;
    action: "nameservers.update" | "dnssec.disable";
    status: OperationStatus;
    createdAt: string;
  }>;
  dnssec: {
    status: "enabled" | "disabled" | "unknown";
    supported: boolean;   // provider 支持 DNSSEC 读取且账号为 live
    canDisable: boolean;  // supported && status === "enabled"
  };
  registryDomain: RegistryDomainSnapshot | null; // 本地长期快照，无缓存为 null；不在这里访问注册局
}
```

`dnssec` 为服务端基于 `flags` 派生的只读视图：非支持 provider 与 Mock 账号为 `unknown/false/false`；OpenProvider 以 `isDnssecEnabled`/`dnssec` 判断，字段缺失或冲突返回 `unknown`（冲突按启用处理）。详情不暴露完整原始响应，`recentOperations` 同时包含名称服务器与 DNSSEC 关闭操作。

界面“域名状态”徽标由 `resolveDomainDisplayStatus(statusNorm, accountBlocked)` 派生：仅当 `accountBlocked = true` 且 `statusNorm = active` 时显示 `data_stale`（中性灰“数据过期”），其他情况显示原标准状态；界面“账号状态”徽标由 `resolveDomainAccountDisplayStatus(accountStatus, accountBlocked)` 派生为 `正常 / 认证失败 / 需要处理 / 未检查`，独立展示。API 返回 `statusNorm`、`accountStatus` 与 `accountBlocked`，不返回派生显示字段；CSV 列保持不变。完整判定规则见[域名状态判定与显示规则](domain-status.md)。

```ts
// 仅为展示层派生说明，不是 API 返回字段
type DomainDisplayStatus = NormalizedStatus | "data_stale";
type DomainAccountDisplayStatus = "normal" | "auth_failed" | "error" | "unknown";
```

`flags` 是脱敏后的注册商补充字段；原始响应只存服务端，不整包下发。

### StatsSummary

```ts
interface StatsSummary {
  total: number;
  active: number;
  expiring7: number;
  expiring14: number;
  expiring30: number;
  expired: number;
  grace: number;
  redemption: number;
  suspended: number;
  pendingVerification: number;
  transferring: number;
  unknown: number;
  autoRenewOff: number;
  lockOff: number;
  privacyOff: number;
  buckets: {
    active: number;
    accountBlocked: number;
    stopped: number;
    total: number;
  };
  duplicateDomains: number;
  duplicateAccountIds: string[];
  byProvider: Array<{ provider: ProviderId; count: number }>;
  byAccount: Array<{ accountId: string; label: string; count: number }>;
  byTld: Array<{ tld: string; count: number }>;
  expiringBuckets: {
    expired: number;
    within7: number;
    within14: number;
    within30: number;
    within90: number;
    beyond90: number;
    unknown: number;
  };
  latestSyncedAt: string | null;
  generatedAt: string;
}
```

统计接受与域名列表相同的筛选参数，`bucket` 省略时按设置 `domains.ignoreAuthFailedAccounts` 解析默认口径(开启为 `active`，关闭为 `all`)，显式传值时按该分类过滤。`total`、状态计数、到期分布、注册商/账号/TLD 分布与最近同步时间等按有效口径与筛选条件计算；2026-12-26 起（SPEC-0046）顶层统计在匹配记录内按 `lower(trim(name))` 去重，再按代表记录规则（非认证失败账号 → 账号连接状态 `connected`/`error`/`unknown` → 域名 `lastSyncedAt` 最新 → 账号标签 `localeCompare("zh-CN")` → 账号 ID → 记录 ID）计算唯一域名，`latestSyncedAt` 仍取匹配原始记录的最大 `lastSyncedAt`；域名列表、`/domains/facets`、域名导出、域名匹配与 NS 候选仍保持账号域名记录口径，不因统计去重而改变。`buckets` 始终为全库唯一域名口径，不随筛选或 `bucket` 变化：`active` 为全局代表记录属于非认证失败账号的唯一域名数、`accountBlocked` 为全局代表记录属于认证失败账号的唯一域名数、`total` 为全库唯一域名数；`active + accountBlocked = total`；`stopped` 为全局代表记录 `suspended` 的唯一域名数(忽略开启时仅非认证失败账号，关闭时为全部账号)，是当前口径子集，不能与前两项直接相加。`duplicateDomains` 为全库去重键对应账号域名记录数 ≥2 的唯一域名数，`duplicateAccountIds` 为至少拥有一条重复分组记录的本地账号 ID 去重升序数组；二者同为全库口径，不随查询筛选、`bucket` 或忽略设置变化。账号表 `domainCount` 与账号下钻亦保持各账号记录数。详见 [域名去重统计与重复域名 KPI 设计](domain-dedup-stats.md)。

## 认证

认证模式由启动环境变量 `DD_AUTH_MODE` 决定：

| 值 | 行为 |
| --- | --- |
| `off`（默认） | 本地免密免登录；自动建立会话并返回 CSRF Token；只允许绑定回环地址 |
| `password` | 首次设置密码后登录；保留 scrypt 哈希、会话 Cookie、登录限流 |

`DD_LAN_ACCESS=1` 会绑定 `0.0.0.0`；未显式设置 `DD_AUTH_MODE` 时启用 `password` 模式，显式 `off` 会在启动时失败。首次设密只允许从回环地址完成。无论哪种模式，写请求都要求 CSRF Token。`off` 模式不能用于公网或共享接口；启动时若发现非回环 `HOST` 会直接拒绝。

### `GET /auth/status`

无需登录。用于首屏判断认证模式、是否已完成设置、是否已登录，并在已登录或免密模式下返回 CSRF Token。

响应：

```json
{
  "authMode": "off",
  "lanAccess": false,
  "setupRequired": false,
  "setupAllowed": false,
  "authenticated": true,
  "user": { "id": "local", "label": "本地管理员" },
  "csrfToken": "…",
  "runtime": {
    "host": "browser",
    "actions": {
      "stopService": false,
      "restartService": false
    }
  }
}
```

`lanAccess` 表示服务是否绑定到非回环地址（局域网模式），与当前请求来自本机还是局域网无关。`password` 模式下未登录时 `user` 为 `null`，不返回 `csrfToken`。`setupRequired` 表示是否仍需首次设置；`setupAllowed` 表示当前请求是否允许完成首次设置。局域网模式下只有回环请求为 `true`。

`runtime` 返回当前宿主注入的运行形态与 HTTP 生命周期能力：`host` 为 `browser`、`webui` 或 `electron`；`actions.stopService` 与 `actions.restartService` 是否可用由 `DD_APP_SHELL`、`DD_LIFECYCLE_CONTROL` 与宿主处理器决定。普通浏览器与局域网模式默认全部为 `false`。

### `POST /auth/setup`

仅在 `DD_AUTH_MODE=password` 时可用；只能调用一次。`off` 模式返回 `409 AUTH_DISABLED`。在 `DD_LAN_ACCESS=1` 下，非回环请求返回 `403 SETUP_LOCAL_ONLY`，必须在服务器本机完成首次设置。

请求：

```json
{ "password": "非空字符串，最长 200 个字符" }
```

响应 `201`：

```json
{
  "user": { "id": "local", "label": "本地管理员" },
  "csrfToken": "…"
}
```

同时建立会话 Cookie。密码使用 Node `crypto.scrypt` 加盐哈希，不引入原生密码库。

### `POST /auth/login`

仅在 `DD_AUTH_MODE=password` 时可用；`off` 模式返回 `409 AUTH_DISABLED`。

请求：

```json
{ "password": "…" }
```

响应：

```json
{
  "user": { "id": "local", "label": "本地管理员" },
  "csrfToken": "…"
}
```

失败统一返回 `401 INVALID_CREDENTIALS`；连续失败触发 `429 RATE_LIMITED`，并返回可读的等待时间。

### `POST /auth/logout`

要求 CSRF。响应 `204`，删除会话。

### `GET /auth/me`

`password` 模式要求登录；`off` 模式返回当前本地会话。响应：

```json
{
  "user": { "id": "local", "label": "本地管理员" },
  "csrfToken": "…"
}
```

## 元信息

### `GET /meta`

要求登录。返回可用 provider、批量上限、状态枚举与版本。用于 UI 渲染可用选项与禁用原因。

```json
{
  "version": "0.2.1",
  "mockMode": true,
  "maxNameserverBatch": 50,
  "maxNameserverSelection": 500,
  "providers": [
    {
      "id": "spaceship",
      "label": "Spaceship",
      "available": true,
      "reason": null,
      "capabilities": { "listDomains": true, "getDomain": true, "readNameservers": true, "updateNameservers": true, "dnsRecords": false, "renew": false }
    },
    {
      "id": "westcn",
      "label": "西部数码",
      "available": false,
      "reason": "需要正式代理资格；本轮未接入。",
      "capabilities": { "listDomains": false, "getDomain": false, "readNameservers": false, "updateNameservers": false, "dnsRecords": false, "renew": false }
    }
  ],
  "statuses": [
    { "id": "active", "label": "正常" },
    { "id": "expiring", "label": "即将到期" }
  ]
}
```

## 账号

### `GET /accounts`

响应：

```json
{
  "items": [
    {
      "id": "a1b2…",
      "provider": "spaceship",
      "kind": "live",
      "label": "个人主账号",
      "profile": {
        "loginName": "dezhe",
        "email": "owner@example.com",
        "name": "Example Studio",
        "externalId": null
      },
      "profileSources": {
        "loginName": "config",
        "email": "api",
        "name": "config",
        "externalId": null
      },
      "status": "connected",
      "capabilities": { "listDomains": true, "getDomain": true, "readNameservers": true, "updateNameservers": true, "dnsRecords": false, "renew": false },
      "domainCount": 420,
      "domainInventory": [],
      "syncPaused": false,
      "lastErrorCode": null,
      "lastErrorMessage": null,
      "lastErrorAt": null,
      "lastCheckedAt": "2026-12-13T08:30:00.000Z",
      "lastListSyncAt": "2026-12-13T08:30:00.000Z",
      "createdAt": "2026-12-01T02:00:00.000Z",
      "updatedAt": "2026-12-13T08:30:00.000Z"
    }
  ]
}
```

- 读取前预填充：当设置 `accounts.prefillMissingProfileFromConfig` 为 `true`（默认）时，`GET /accounts` 与账号/域名导出入口会在读取数据前尝试按配置目录 CSV 匹配 live 账号（沿用导入的 provider + 标签与白名单列语义），仅补本地为 `null` 的非空白资料字段并把来源记为 `config`、更新 `updatedAt`；不覆盖已有非空值，不改变凭据、状态、错误记录、同步时间、域名清单或 CSV 文件，Mock 不参与。开关关闭时跳过读取与写入；配置目录不存在/不可读或 CSV 解析失败时安全跳过，不使接口失败、不写 `lastError*`。

### 已移除的手动新建/编辑账号接口

`POST /accounts`、`PATCH /accounts/:id` 与 `POST /accounts/test-connection` 已移除；不再支持从面板手动新建、编辑账号或预保存测试凭据。账号凭据与域名清单统一在配置目录 CSV 中维护，通过“账号配置”弹窗编辑/新增（保存并导入）或应用配置（见[账号目录导入](#账号目录导入)），连接测试保留为 `POST /accounts/:id/test`。

### `POST /accounts/sync-paused`

批量设置或恢复真实账号的全量刷新跳过状态；单次请求在一个事务内校验并更新。

请求：

```json
{
  "accountIds": ["a1b2…", "c3d4…"],
  "paused": true
}
```

- `accountIds`：必填，1–200 个非空账号 ID；重复 ID 按首次出现去重；空数组、超过 200、非字符串或空字符串返回 `400 VALIDATION_ERROR`。
- `paused`：必填布尔值；缺失或非布尔返回 `400 VALIDATION_ERROR`。
- 任一 ID 不存在返回 `404 NOT_FOUND`(details.missingIds)；任一账号不是 `live` 返回 `422 INVALID_ACCOUNT`(details.accountIds)；两类错误均不修改任何账号。
- `paused=true` 设置 `syncPaused=true` 与 `updatedAt`，不清除既有错误字段；`paused=false` 设置 `syncPaused=false` 并清空 `lastErrorCode`、`lastErrorMessage`、`lastErrorAt`、更新 `updatedAt`，不改变 `status`、`lastCheckedAt`、凭据、域名或配置 CSV。
- 响应 `200` 的 `updated` 为按去重后请求顺序返回的完整 `AccountSummary` 列表，不含凭据；接口幂等。认证、会话与 CSRF 要求与现有写接口一致；日志只记录账号数量与 `paused`。
- 批量刷新仍使用 `POST /sync-runs`：账号页“刷新所选”遵守跳过规则(`force=false`)，“强制刷新所选…”确认后以冻结目标快照的 `accountIds` 与 `force=true` 发送。

### `POST /accounts/:id/test`

请求 body 可选。Wix 可传 `{ "domainInventory": ["example.com"] }` 使用已保存凭据测试新清单；其他 provider 忽略。不传时使用账号已保存清单。

响应：

```json
{
  "ok": true,
  "status": "connected",
  "latencyMs": 128,
  "checkedAt": "2026-12-13T08:31:00.000Z",
  "message": null
}
```

失败：

```json
{
  "ok": false,
  "status": "error",
  "latencyMs": 960,
  "checkedAt": "2026-12-13T08:31:00.000Z",
  "message": "注册商返回 401：凭据无效或已吊销。"
}
```

测试连接更新账号的 `status`、`lastCheckedAt`，不修改域名。`POST /accounts/:id/test` 使用已保存的密文凭据，不接受请求体中的凭据。测试成功时，OpenProvider 与 Ultahost 账号额外发起一次只读资料刷新，只合并 API 返回的非空白名单字段并保留 `loginName`；资料请求失败不改变连接测试成功结果、不写入 `lastError*`，也不丢失旧资料；测试失败或 Mock/无资料能力的注册商不请求资料端点。

### `POST /accounts/:id/sync`

重新拉取该账号的全部域名并 upsert 到本地 SQLite。仅 `kind=live` 的账号可用。

- 成功返回更新后的 `Account`，`domainCount` 为本次拉取数量。
- 同步会删除该账号下已不在注册商列表中的域名，并清理同名的 Mock 域名，避免重复。
- Mock 账号返回 `400 SYNC_NOT_SUPPORTED`。
- 注册商失败或限流返回 `502 SYNC_FAILED`，账号状态置为 `error`。
- 同步成功时，OpenProvider 与 Ultahost 账号额外发起一次只读资料刷新，只合并非空白名单字段并保留 `loginName`；资料刷新失败不影响同步成功结果、不写入 `lastError*` 或旧资料，仅记录不含资料/凭据的安全告警。同步失败或取消时不请求资料端点。
- 执行 NS 变更不需要先同步；同步只刷新域名基础字段。

### `POST /accounts/:id/remove`

移除本地账号；可选同时删除配置目录中对应 CSV 行。仅删除本地数据与缓存，不影响注册商后台的域名，也不执行 NS 变更。

请求（body 可省略或为空对象；`removeConfigRow` 与 `verifyConfigAbsent` 互斥，同时为真返回 `400 VALIDATION_ERROR`）：

```json
{ "removeConfigRow": true }
```

```json
{ "verifyConfigAbsent": true }
```

约束：

- 删除账号记录、密文凭据及该账号下全部本地域名缓存（外键级联）；既有名称服务器操作审计保留，`operation_items.domain_id` 置空并保留域名名称与结果。
- `removeConfigRow=true` 仅允许 `kind=live` 的账号；Mock 账号返回 `422 INVALID_ACCOUNT`，不修改任何数据。
- `verifyConfigAbsent=true` 也仅允许 `kind=live` 的账号，用于从“待移除账号”确认的移除：删除前重新读取并解析当前配置目录，若账号重新被任意 CSV 行匹配返回 `409 CONFIG_CHANGED`，若目录没有 CSV 文件或任一文件无法解析返回 `409 CONFIG_UNVERIFIED`，若目录不可用返回 `404 CONFIG_NOT_FOUND`；以上情况都不删除本地账号。
- 写回时按当前配置目录解析结果定位 `existingAccountId` 与账号注册商均匹配的 CSV 行并删除该记录，保留表头、其他行、BOM 与原有换行；写回前再次校验文件内容未变化。目录不存在或不是目录返回 `404 CONFIG_NOT_FOUND`；读取/解析失败返回 `422`；文件已变化返回 `409 CONFIG_CHANGED`；写入失败返回 `500 CONFIG_WRITE_FAILED`；以上情况都不删除本地账号。
- 请求写回但对应行已不存在（例如已手动从 CSV 删除）时不报错：跳过 CSV 删除，继续删除本地账号并返回 `configRow.removed=false`。
- 账号在当前同步任务中处于 `queued` 或 `running`，或其域名被运行中/排队中的名称服务器操作或批次引用时返回 `409 ACCOUNT_BUSY`，不修改数据。
- 账号不存在返回 `404 NOT_FOUND`。

响应（不含凭据）：

```json
{
  "accountId": "…",
  "label": "CSNLIN",
  "provider": "spaceship",
  "domainCount": 406,
  "configRow": { "removed": true, "file": "spaceship.csv", "row": 12 }
}
```

### NameSilo 账单（只读）

仅 `kind=live` 且 `provider=namesilo` 的账号可用；两个接口为只读 `GET`，响应带 `Cache-Control: no-store`，不改账号状态、域名缓存、同步任务或数据库，也不返回 API Key。请求不设请求体，不需要 CSRF Token。

```ts
interface NamesiloOrderSummary {
  orderNumber: string;
  orderDate: string; // NameSilo 原始文本 YYYY-MM-DD HH:mm:ss，不做时区换算
  method: string;
  total: string; // 十进制字符串，USD
}

interface NamesiloBillingOverview {
  accountId: string;
  provider: "namesilo";
  currency: "USD";
  balance: string;
  fetchedAt: string;
  orders: NamesiloOrderSummary[];
}

interface NamesiloOrderLine {
  description: string;
  yearsQty: number | null;
  price: string | null;
  subtotal: string | null;
  status: string;
}

interface NamesiloOrderDetail {
  accountId: string;
  provider: "namesilo";
  currency: "USD";
  orderNumber: string;
  orderDate: string;
  method: string;
  total: string;
  items: NamesiloOrderLine[];
  fetchedAt: string;
}
```

### `GET /accounts/:id/billing`

依次调用 NameSilo `getAccountBalance` 与 `listOrders`（与同步、写入/回读共用进程级 `namesilo:ip` 队列，按请求开始时间间隔不少于 `NAMESILO_DETAIL_DELAY_MS`，默认 1000ms；不自动重试），返回 `NamesiloBillingOverview`。`orders` 按下单时间倒序、时间相同按订单号倒序；空订单返回 `[]`，余额为 0 返回 `"0"`。

- 账号不存在：`404 NOT_FOUND`。
- `kind=mock` 或非 NameSilo 账号：`422 BILLING_UNSUPPORTED`。
- NameSilo 认证失败：`422 PROVIDER_AUTH`；限流：`422 PROVIDER_RATE_LIMITED`；其他业务拒绝：`422 PROVIDER_REJECTED`。
- 上游 5xx/畸形响应：`502 PROVIDER_ERROR`；网络或超时：`502 PROVIDER_UNAVAILABLE`。
- 业务成功码 `300`；字段规范化与错误映射详见 [NameSilo 账单查询](namesilo-billing.md)。

### `GET /accounts/:id/billing/orders/:orderNumber`

校验账号资格后调用 NameSilo `orderDetails?order_number=<orderNumber>`，返回 `NamesiloOrderDetail`。`orderNumber` 必须为 1–20 位数字，否则本地返回 `400 VALIDATION_ERROR` 且不请求上游；上游 `code=210` 映射为 `422 PROVIDER_REJECTED`，消息“订单不存在，或不属于当前 NameSilo 账号。”。其余账号资格、节流、错误分类与 `no-store` 规则同上。

### OpenProvider 账单（只读）

仅 `kind=live` 且 `provider=openprovider` 的账号可用；四个接口均为只读 `GET`，响应带 `Cache-Control: no-store`，不改账号状态、域名缓存、同步任务或数据库，也不返回用户名、密码或 API Token。上游除复用既有登录换 token 的 `POST /auth/login` 外只发送 GET；请求不设请求体，不需要 CSRF Token。

```ts
interface OpenproviderBillingSummary {
  accountId: string;
  provider: "openprovider";
  currency: string; // 3 位大写币种，来自 settings.currency
  balance: string;
  reservedBalance: string;
  fetchedAt: string;
}

interface OpenproviderTransaction {
  referenceId: number;
  creationDate: string; // YYYY-MM-DD HH:mm:ss，不做时区换算
  action: string;
  subject: string;
  objectType: string;
  quantity: number | null;
  total: string;
  currency: string;
}

interface OpenproviderPayment {
  id: number;
  creationDate: string;
  method: string;
  status: string;
  amount: string;
  currency: string;
}

interface OpenproviderInvoice {
  id: number;
  invoiceNumber: string;
  creationDate: string;
  amount: string;
  currency: string;
  invoiceUrl: string | null; // 仅 http(s)，其他为 null
  attachmentUrl: string | null;
}

interface OpenproviderBillingList<T> {
  accountId: string;
  provider: "openprovider";
  resource: "transactions" | "payments" | "invoices";
  items: T[];
  total: number;
  limit: number; // 1..100
  offset: number; // 0..1000000
  fetchedAt: string;
}
```

### `GET /accounts/:id/billing/openprovider`

调用 `GET /resellers?with_settings=true`，返回 `OpenproviderBillingSummary`；不返回名称、地址、联系方式等账户资料；账号资料刷新走独立只读步骤，只写入 `AccountSummary.profile` 白名单字段。

- 账号不存在：`404 NOT_FOUND`。
- `kind=mock` 或非 OpenProvider 账号：`422 BILLING_UNSUPPORTED`。
- OpenProvider 认证失败（HTTP 401/403 或 `code=10005`）：`422 PROVIDER_AUTH`；限流（HTTP 429 或描述含 `limit`）：`422 PROVIDER_RATE_LIMITED`；HTTP 422：`422 PROVIDER_REJECTED`。
- 上游 5xx/畸形响应：`502 PROVIDER_ERROR`；网络或超时：`502 PROVIDER_UNAVAILABLE`。错误不回显凭据。

### `GET /accounts/:id/billing/openprovider/{transactions|payments|invoices}`

校验账号资格后调用对应只读列表接口，查询参数 `limit`（默认 10，整数 1–100）与 `offset`（默认 0，整数 0–1000000）；非法值返回 `400 VALIDATION_ERROR` 且不请求上游。不发送 `order`/`order_by`，列表按上游返回顺序展示。

- 返回 `OpenproviderBillingList<OpenproviderTransaction | OpenproviderPayment | OpenproviderInvoice>`。
- 金额与币种优先取 `*.reseller`，缺失或无效回退 `*.product`；`results` 缺失且 `total=0` 视为空列表，`total>0` 却缺失或 `results` 非数组视为畸形响应 `502 PROVIDER_ERROR`。
- 发票 URL 仅接受 `http:`/`https:` 且长度 ≤ 2048，其余为 `null`。
- 错误分类、账号资格与 `no-store` 规则同上；`transactions`/`payments`/`invoices` 三个路由均不写日志账单值且不修改本地数据。

字段规范化、机制图与表格/交互约定详见 [OpenProvider 账单查询](openprovider-billing.md)。

## 应用设置

设置保存在服务端 SQLite `settings` 表，对所有设备和后续任务生效。接口只读写白名单字段，不接受任意 key/value，也不暴露认证密码哈希等内部键；所有 `/api/v1/settings` 请求沿用认证与写请求 CSRF 校验。

### `GET /settings`

返回完整设置对象：

```json
{
  "sync": {
    "skipFreshMinutes": 0
  },
  "domains": {
    "ignoreAuthFailedAccounts": true
  },
  "lists": {
    "defaultPageSize": 50
  },
  "whois": {
    "concurrency": 2
  },
  "accounts": {
    "directory": "C:/Users/…/deploy_configs/domain_accounts",
    "prefillMissingProfileFromConfig": true
  }
}
```

- `sync.skipFreshMinutes`：全量刷新跳过最近 N 分钟内已成功同步账号的阈值，`0–1440` 的整数，默认 `0`（不跳过）。
- `domains.ignoreAuthFailedAccounts`：是否在默认口径中忽略账号认证失败(`PROVIDER_AUTH`)账号及其全部域名，布尔值，默认 `true`（忽略）。开启时省略 `bucket` 的列表/统计/导出默认使用 `active` 口径；关闭后默认口径为 `all`(全部本地域名)。显式传入 `bucket` 时始终覆盖默认口径。
- `lists.defaultPageSize`：WebUI 所有分页列表的默认每页条数，仅接受整数 `10`、`20`、`50`、`100`，默认 `50`。作用于域名、账号、批次历史、批次逐域名结果、NS 候选域名、注册局查询历史与注册局查询结果表（批量查询与历史详情本地分页）、OpenProvider 账单弹窗；单次在列表底部切换“每页”或 URL 显式 `pageSize` 只覆盖当次查看，不修改该设置。直接调用列表 API 且完全省略 `pageSize` 时的默认值仍按各接口契约执行（如 `GET /domains` 默认 25、最大 200；批次历史与注册局查询历史默认 20、最大 100）。
- `whois.concurrency`：注册局批量查询全局并发数，仅接受 `1–32` 的整数，默认 `2`。新建批量查询任务时读取一次并固化到任务快照 `WhoisJob.concurrency`；运行中任务、重试与历史记录沿用任务创建时的并发数，之后修改设置只影响新建任务。
- `accounts.directory`：账号凭据配置文件目录，字符串（1–4096 字符）。未保存时返回 `DD_ACCOUNTS_DIR` 或默认目录；保存值优先，相对路径按仓库根目录解析，支持 `~` 展开。
- `accounts.prefillMissingProfileFromConfig`：读取账号列表、账号导出或域名导出前是否尝试从配置目录 CSV 补全缺失（`null`）的资料字段，布尔值，默认 `true`。关闭后不再读取配置补全，已保存资料与来源保留；重新开启后下一次读取补全仍缺失字段。详见[账号资料配置预填充与来源标记设计](account-profile-config-prefill.md)。
- 未保存过对应键时返回默认值，不写库；已存储值损坏时 `sync`/`domains`/`lists`/`whois` 与 `accounts.prefillMissingProfileFromConfig` 回退默认值（`lists` 回退 `50`、`whois.concurrency` 回退 `2`、预填充回退 `true`），`accounts.directory` 为空时回退默认目录并在下次保存覆盖为合法值。
- 持久化键为 `sync.skipFreshMinutes`、`domains.ignoreAuthFailedAccounts`、`lists.defaultPageSize`、`whois.concurrency`、`accounts.directory` 与 `accounts.prefillMissingProfileFromConfig`，与 `auth.password_hash` 等内部键隔离。

### `POST /settings/accounts-directory/validate`

实时校验账号配置文件目录，不写入设置。请求：

```json
{ "directory": "~/Desktop/deploy_configs/domain_accounts" }
```

目录无效时也返回 `200`，通过 `valid` 与 `status` 区分；响应：

```json
{
  "valid": true,
  "status": "ok",
  "input": "~/Desktop/deploy_configs/domain_accounts",
  "directory": "C:/Users/…/Desktop/deploy_configs/domain_accounts",
  "message": "目录可用",
  "csvFileCount": 3
}
```

- `directory` 为 1–4096 字符字符串，沿用保存时的规范化规则(绝对路径、相对仓库根目录路径与 `~` 展开)；响应中的 `directory` 始终是规范化后的绝对路径。
- `status` 取值：`ok`、`not_found`、`not_directory`、`unreadable`；`valid` 仅在 `ok` 时为 `true`。
- `message` 为中文结果说明(如 `目录不存在：…`、`路径不是目录：…`、`无法读取目录（权限不足或不可访问）：…`)；`csvFileCount` 为当前目录直属 `*.csv` 文件数量(不区分大小写)，仅在 `ok` 时为数字，否则为 `null`。
- 请求体格式错误(空路径、超过 4096 字符、非字符串、多余字段等)返回 `400 VALIDATION_ERROR`；未认证返回 `401`，缺少 CSRF 返回 `403`；响应使用 `Cache-Control: no-store`。
- 不提供目录列表接口。Electron 桌面端通过受信任的 `dd:selectDirectory` IPC 调用系统文件夹对话框(`dialog.showOpenDialog`，`properties: ["openDirectory"]`)取得真实路径并回填草稿；浏览器端不提供选择按钮，保留手动输入与实时校验；两种方式都不自动保存，且选择/输入后仍调用本接口校验。

### `PATCH /settings`

请求体为任意已知分组的部分更新，至少包含一个字段；未传字段保持原值：

```json
{
  "sync": {
    "skipFreshMinutes": 60
  },
  "domains": {
    "ignoreAuthFailedAccounts": false
  },
  "lists": {
    "defaultPageSize": 20
  },
  "whois": {
    "concurrency": 4
  },
  "accounts": {
    "directory": "D:/deploy_configs/domain_accounts",
    "prefillMissingProfileFromConfig": false
  }
}
```

- `sync`、`domains`、`lists`、`whois` 与 `accounts` 可同时或单独更新，至少包含一个已定义字段；未传字段保持原值。
- 成功返回 `200` 与完整设置对象。
- `lists.defaultPageSize` 仅接受整数 `10`、`20`、`50`、`100`；其他整数（如 `25`、`200`）、小数、字符串数字返回 `400 VALIDATION_ERROR`。
- `whois.concurrency` 仅接受 `1–32` 的整数；`0`、负数、超过 `32`、小数、字符串数字、空 `whois` 分组或未知字段返回 `400 VALIDATION_ERROR`。
- `accounts.directory` 保存前校验必须为存在且可读取的目录，否则返回 `404 CONFIG_NOT_FOUND`（`账号配置目录不存在：…`、`账号配置路径不是目录：…` 或 `账号配置目录无法读取（权限不足或不可访问）：…`）且不覆盖已保存目录；合法路径规范化后返回绝对路径。
- `accounts.prefillMissingProfileFromConfig` 仅接受布尔值；缺失、非布尔或与未知字段并存返回 `400 VALIDATION_ERROR`。
- 非整数、负数、超过 `1440`、非允许的列表每页条数、非 `1–32` 的并发数、字符串数字、非布尔值、空目录字符串、超长路径、空分组、空更新、未知分组或未知字段返回 `400 VALIDATION_ERROR`，不静默截断或取整。
- 保存后对本实例所有设备生效；运行中的 `SyncRun` 保持启动时捕获的阈值，下一次全量刷新使用新值；`domains.ignoreAuthFailedAccounts` 对后续列表、统计、默认导出与 NS 候选查询立即生效；`lists.defaultPageSize` 对无显式每页覆盖的后续列表查询与分页展示立即生效；`whois.concurrency` 对后续新建批量查询任务生效，运行中任务与重试沿用任务创建值；`accounts.directory` 对导入弹窗与设置页 CSV 预览立即生效；`accounts.prefillMissingProfileFromConfig` 对后续账号列表与导出读取预填充立即生效；修改这些设置的保存操作本身不修改已保存的账号或域名数据。

## 账号同步任务

账号页“全量刷新/同步”使用服务端进程内单飞任务；概览页“全量刷新”复用同一任务（省略 `providerIds` 与 `accountIds` 即全部 live 账号并沿用跳过规则）。概览页与账号页页头“选择同步范围…”按钮通过同一接口按注册商或指定账号刷新，并可显式开启 `force`；单账号“同步”、失败重试与“刷新跳过项”始终强制。同一时间只允许一个 `running` 任务；任务状态与进度只保存在内存，服务重启后丢弃未完成任务，不提供历史任务页。既有 `POST /accounts/:id/sync` 保持同步语义不变。

### `POST /sync-runs`

请求：

```json
{
  "providerIds": ["spaceship", "openprovider"],
  "accountIds": ["a1b2…"],
  "force": false,
  "skipFreshMinutes": 30
}
```

- `providerIds` 可省略；出现时为 1–6 个合法 `ProviderId`，重复值自动去重，只解析所选注册商下的 live 账号。
- `accountIds` 可省略；出现时为 1–200 个账号 ID，重复 ID 自动去重。不存在账号返回 `404 NOT_FOUND`；显式请求 Mock 账号返回 `400 SYNC_NOT_SUPPORTED`。
- 范围解析：`providerIds` 与 `accountIds` 都省略时取全部 live 账号；出现任一时按并集解析并去重（先按 `providerIds` 取 live 账号，再追加尚未包含的显式账号）。解析后没有可同步账号返回 `422 NO_SYNCABLE_ACCOUNTS`。
- `force` 可省略：显式布尔值决定本次是否强制同步；未传时仅显式传 `accountIds` 且未传 `providerIds` 视为 `true`（保持既有单账号/重试强制语义），其余视为 `false`。范围弹层始终显式发送 `force`。
- `force=true`：忽略手动跳过、认证失败阻断与新鲜度阈值，有效 `skipFreshMinutes=0`，所选账号全部进入尝试同步。`force=false`：启用跳过资格；有效阈值取请求 `skipFreshMinutes` 或 `GET /settings` 的 `sync.skipFreshMinutes`（缺失或非法回退 `0`）。
- `skipFreshMinutes`：可选的 `0–1440` 整数，仅 `force=false` 时生效；显式传入时覆盖已保存设置，省略时读取服务端设置。`SyncRun.skipFreshMinutes` 回显本次任务实际使用的有效阈值。
- 已有运行中任务返回 `409 SYNC_RUN_ACTIVE`，`details.runId` 为当前任务 ID。
- 注册商 lane 与并发：Spaceship 3、Hostinger 1、OpenProvider 4、NameSilo 1、Wix 1、Ultahost 8、Dynadot 3；lane 独立排队，整体安全上限 24 个账号并发。Hostinger、NameSilo、Ultahost、Dynadot、Wix 使用进程内共享节流队列，首个请求不额外等待，相邻请求按开始时间间隔节流：Hostinger 默认 700ms/请求（按 token 共享）、NameSilo 默认 1000ms/请求（全局 `namesilo:ip`，同步/账单/写入/回读共享）、Ultahost 默认 1000ms/请求（按 API Key 共享，列表/详情/资料刷新/写入共用）、Dynadot 默认 1000ms/请求（按 API Key 共享）、Wix 多页默认 1000ms/请求（按账号凭据共享）；对应 `*_DETAIL_DELAY_MS` 可覆盖。429 不自动重试。
- 跳过资格仅在 `force=false` 时按顺序判断：账号 `syncPaused` → `paused`；`lastErrorCode=PROVIDER_AUTH`（401/403）→ `auth_blocked`；`lastListSyncAt` 在阈值内且账号非 `error` → `fresh`。被跳过的条项不访问注册商，状态为 `skipped` 并保留 `skipReason`。
- 响应 `202`：`SyncRun`。全部账号被跳过时任务立即以 `completed` 结束，`summary.skipped=total`。

### `GET /sync-runs/current`

返回 `{ "run": SyncRun | null }`：当前运行中任务或最近一次已结束任务；尚无任务时为 `null`。

### `GET /sync-runs/:id`

返回指定 `SyncRun`；不存在返回 `404 NOT_FOUND`。

### `POST /sync-runs/:id/cancel`

请求取消运行中任务，返回任务快照；不存在返回 `404 NOT_FOUND`。排队项立即标记为 `cancelled`，正在运行的请求通过中止信号协作停止，被取消账号不标记为 `error`。

### `SyncRun`

```json
{
  "id": "r1b2…",
  "status": "running",
  "createdAt": "2026-12-15T02:00:00.000Z",
  "startedAt": "2026-12-15T02:00:00.000Z",
  "finishedAt": null,
  "cancelRequested": false,
  "force": false,
  "skipFreshMinutes": 30,
  "summary": {
    "total": 4,
    "queued": 1,
    "running": 2,
    "succeeded": 0,
    "failed": 0,
    "cancelled": 0,
    "skipped": 1
  },
  "lanes": [
    {
      "provider": "spaceship",
      "concurrency": 3,
      "total": 3,
      "queued": 1,
      "running": 2,
      "succeeded": 0,
      "failed": 0,
      "cancelled": 0,
      "skipped": 0
    }
  ],
  "items": [
    {
      "accountId": "a1b2…",
      "accountLabel": "Hostinger 主账号",
      "provider": "hostinger",
      "status": "running",
      "skipReason": null,
      "progress": {
        "phase": "details",
        "processed": 12,
        "total": 26,
        "current": "example.com",
        "detail": "读取详情 12/25 · 按 700ms 间隔节流"
      },
      "stats": {
        "pages": 1,
        "listRequests": 1,
        "detailRequests": 12,
        "detailTargets": 25,
        "detailFailures": 0,
        "listOnly": 1
      },
      "events": [
        {
          "at": "2026-12-15T02:00:00.000Z",
          "level": "warn",
          "message": "详情读取失败：example.com · Domain detail unavailable."
        }
      ],
      "domainCount": null,
      "removed": null,
      "error": null,
      "lastListSyncAt": "2026-12-15T01:30:00.000Z",
      "startedAt": "2026-12-15T02:00:00.000Z",
      "finishedAt": null
    }
  ]
}
```

- 任务状态：`running`、`completed`、`partial`、`failed`、`cancelled`。
- `force`：本次任务实际是否强制同步，启动时捕获并在快照中回显；任务启动后修改设置不影响当前任务。
- 条项状态：`queued`、`running`、`succeeded`、`failed`、`cancelled`、`skipped`。
- 跳过原因：`paused`、`auth_blocked`、`fresh`；仅 `skipped` 条项有值。
- 进度阶段：`listing`、`details`、`saving`；`total` 未知时为 `null`，不伪造百分比；`detail` 为当前步骤的可读细节。
- `stats` 为累计执行统计：`pages`、`listRequests`、`detailRequests`、`detailTargets`、`detailFailures`、`listOnly`；只记录实际发生的计数。
- `events` 最多保留最近 12 条，记录开始/取消/写入/失败与 provider 警告；不把凭据或授权码写入事件。
- 任务终态：存在取消条项为 `cancelled`；无取消且所有尝试项失败为 `failed`；部分尝试项失败为 `partial`；其余（含全部跳过）为 `completed`。
- 单账号失败不影响其他账号；失败条项保存 `error`，账号状态置为 `error` 并记录 `lastErrorCode` / `lastErrorMessage` / `lastErrorAt`；`PROVIDER_AUTH` 会让下次全量刷新默认跳过该账号。

## 账号目录导入

账号凭据目录是唯一配置真源：默认读取 `~/Desktop/deploy_configs/domain_accounts` 下的 `*.csv`，可用 `DD_ACCOUNTS_DIR` 覆盖；不再提供单文件 Spaceship 配置导入端点或导入行测试端点。按文件名或 `provider` 列识别 Spaceship、Hostinger、OpenProvider、NameSilo、Wix、Ultahost、Dynadot；账号唯一身份为“注册商 + 规范化 `account`”（去首尾空白、忽略大小写），`label` 仅作显示名；列映射见[账号目录导入与批量同步](account-directory-import.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号配置移除未纳入 CSV 与行保存直接导入设计](account-config-direct-import.md)与[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)。导入仅在本地保存或更新账号、清单与凭据，不调用注册商 API、不测试连接、不同步域名；编辑/新增配置行（`POST/PATCH /import/accounts/rows`）保存时原子写回 CSV 并立即导入该行，失败回滚 CSV；文件配置行仅保留逐行“导入”与“应用所选（Y）”，待移除页签仅保留逐行“移除”与“移除所选（Y）”，批量动作只作用于当前文件/当前搜索内已勾选对象。客户端可上传 CSV、文件夹或 ZIP 包校验并覆盖配置目录对应 CSV，覆盖前按日期自动备份，详见[账号配置更名与客户端导入覆盖设计](account-config-upload.md)与下文 `POST /import/accounts/upload/validate`、`POST /import/accounts/upload/apply`。账号配置弹窗内“批量粘贴…”可在同一弹窗粘贴含表头表格、校验预览并仅应用勾选行，确认后合并写回 CSV（覆盖前备份）并更新本地 live 账号，Mock 完全忽略，详见下文粘贴接口。

### `GET /import/accounts`

响应包含文件名、注册商、解析动作、原始 CSV 预览、冲突信息、配置指纹、全新导入预览、本地账号统计，以及配置中已消失的待移除账号；原始预览保留 CSV 列结构与单元格值，但 `api_key`、`api_secret`、`password`、`token` 等凭据列统一替换为 `••••••`，不返回密码或 Token 明文。

解析动作 `action` 取值：`create`（新建）、`update`（更新凭据、显示名或仅账号资料变化）、`unchanged`（凭据、显示名与既有 live 账号的 CSV 资料列均一致）、`conflict`（同注册商同身份 Mock、同注册商重复 `account`、缺少 `account` 或本地存在多个同身份 live 账号）、`missing`（缺少凭据或 endpoint 非法）；CSV 中的 `mode` 列被忽略，所有账号统一按可写处理。账号身份键为 `provider + normalizeAccount(account)`，`account` 取 `account`/`username`/`user`/`login`/`email` 首个匹配列并必填（1–320 字符）；本地 live 通过 `profile.loginName` 匹配，历史缺少 `loginName` 时以 `label` 兜底；`label` 仅作显示名（可选，≤80 字符），省略时已有账号保留原显示名、新账号默认使用 `account`。账号资料白名单列映射：`loginName` 取 `account`/`username`/`user`/`login`/`email` 首个匹配列，`email` 只取显式 `email` 列，`name` 取 `name`，`externalId` 取 `account_id`；只比较/写入本行存在的列，空值写 `null`，列缺失保留本地值，`email_password`/`password`/`address`/`phone` 等不进入资料。公开预览响应不新增内部 `profile`/`profileOnly` 字段；仅资料或显示名变化仍返回 `action=update`，`message` 提示“仅账号资料变化”或“仅账号显示名变化”并保留连接状态、同步时间与错误记录。不同注册商相同 `account` 不冲突；同一批配置目录导入中同注册商同 `account` 重复时先出现行匹配/保留，后续行返回 `conflict`。仅 `create`/`update` 可导入；`unchanged` 行不可导入且不会重置账号状态。`renamedFrom` 兼容保留但始终为 `null`；不再通过同凭据配对识别改名，`account` 变化按新账号 + 旧账号待移除处理。

`removedAccounts` 包含本地所有 `kind=live` 且在所有已解析 CSV 中都没有“同注册商且匹配该账号”的行的账号（无论历史 `origin` 列值）；Mock 账号不参与匹配也不出现在待移除列表。不再返回 `unmanagedAccounts` 字段。每个文件项返回 `fileHash`（原 `contentHash`）。任一 CSV 解析出错或目录中没有 CSV 文件时，本轮不推断待移除账号，返回空数组并在 `removalBlockedReason` 说明原因。只有表头、没有数据行的可识别 CSV 视为该文件没有账号，不报错。`fingerprint` 由配置目录解析结果生成，文件增删或内容变化都会变化；`resetPreview` 返回按当前配置全部重建时的可导入/跳过行数与阻断原因；`localSummary` 返回本地账号总数、`configAccounts`（全部 live 账号数）、`mockAccounts` 与本地域名缓存总数。每次读取都对应磁盘最新内容并使用 `Cache-Control: no-store`。

```json
{
  "directory": "C:/Users/…/domain_accounts",
  "files": [
    {
      "name": "openprovider.csv",
      "fileHash": "a1b2c3d4e5f60718",
      "provider": "openprovider",
      "error": null,
      "preview": {
        "columns": ["label", "account", "password"],
        "rows": [["OpenProvider", "user@example.com", "••••••"]],
        "maskedColumns": [2]
      },
      "rows": [
        {
          "file": "openprovider.csv",
          "fileHash": "a1b2c3d4e5f60718",
          "row": 1,
          "provider": "openprovider",
          "label": "OpenProvider",
          "action": "update",
          "existingAccountId": "…",
          "renamedFrom": null,
          "hasCredentials": true,
          "credentialKind": "username-password",
          "message": null
        }
      ]
    }
  ],
  "removedAccounts": [
    {
      "accountId": "…",
      "provider": "spaceship",
      "label": "CSNLIN",
      "status": "error",
      "accountBlocked": true,
      "domainCount": 406,
      "lastListSyncAt": "2026-12-14T00:00:00.000Z"
    }
  ],
  "removalBlockedReason": null,
  "fingerprint": "a1b2c3d4e5f60718",
  "resetPreview": {
    "importableCount": 3,
    "skippedCount": 1,
    "blockedReason": null
  },
  "localSummary": {
    "accounts": 4,
    "configAccounts": 3,
    "mockAccounts": 1,
    "domains": 128
  }
}
```

目录不存在返回 `404 CONFIG_NOT_FOUND`。

### `PATCH /import/accounts/directory`

用户在设置页“账号配置”或导入弹窗中指定账号配置文件目录，持久化到服务端 `settings` 表键 `accounts.directory`（与 `PATCH /settings` 的 `accounts.directory` 等价，覆盖环境变量默认目录）；相对路径按仓库根目录解析，支持 `~` 展开。请求：

```json
{ "directory": "D:/deploy_configs/domain_accounts" }
```

成功返回与 `GET /import/accounts` 相同的最新目录、文件与待移除账号；目录不存在、不是目录或无法读取返回 `404 CONFIG_NOT_FOUND`，且不覆盖已保存目录。保存前校验与 `POST /settings/accounts-directory/validate` 共用同一检查规则。

### `POST /import/accounts/rows` 与 `PATCH /import/accounts/rows`

编辑或新增配置目录 CSV 行并在保存后立即导入本地账号：`POST /import/accounts/rows` 追加新行，`PATCH /import/accounts/rows` 替换指定数据行；成功返回 `AccountImportRowSaveResult`（200）：`{ list: AccountImportList, saved: { file, row, action: "created" | "updated" | "unchanged", accountId: string | null } }`。两接口不调用注册商 API、不测试连接、不同步域名；`created` 创建新 live 账号，`updated` 更新凭据/显示名或资料并保留账号 ID、域名缓存与上次同步时间（仅资料/显示名变化时保留连接状态），`unchanged` 保留 CSV 且不写数据库。

请求：

```json
{ "file": "namesilo.csv", "fileHash": "a1b2c3d4e5f60718", "values": ["Alpha", "", "key-new"] }
```

```json
{ "file": "namesilo.csv", "fileHash": "a1b2c3d4e5f60718", "row": 1, "values": ["Alpha", "", "key-new"] }
```

- `file` 仅允许目录内 basename；文件不存在返回 `404 IMPORT_FILE_NOT_FOUND`，目录不可用返回 `404 CONFIG_NOT_FOUND`。
- `fileHash` 与当前磁盘文件不一致返回 `409 CONFIG_CHANGED`，不写文件；配置目录不存在或文件不可读同理不写文件。
- `values` 长度必须等于表头列数；全空行、缺少 `account`（或超过 320 字符）、显示名 `label` 超过 80 字符、无法识别注册商、缺少/非法凭据、非法 endpoint 或非法 Wix 清单返回 `422 VALIDATION_ERROR`；编辑时 `row` 不存在返回 `404 IMPORT_ROW_NOT_FOUND`。校验失败不改文件。
- 编辑时敏感列（`api_key`、`api_secret`、`password`、`token`、`credential` 等掩码列）传入空字符串表示保留原字段值；非敏感列空字符串清空该字段。新增行直接使用传入值。
- 写回保留 BOM、表头、未涉及行、原有换行风格与引号；写入使用临时文件 + 原文复核后的原子替换，失败返回 `500 CONFIG_WRITE_FAILED`，原文件不变。
- 保存后重新解析目录定位该行：解析为 `conflict`、`missing` 或缺少凭据时回滚 CSV 并返回 `422 IMPORT_ROW_NOT_IMPORTABLE`；数据库写入失败时尝试回滚 CSV，回滚前校验当前文件仍等于写入后文本，回滚失败仅记录文件、行号与错误日志；以上失败均保持本地账号不变。
- 响应与日志不返回凭据明文；日志只记录文件、行号、动作与账号 ID，不记录行值。

### `POST /import/accounts/upload/validate`

只读校验客户端上传的 CSV / ZIP 包，不写文件、不生成备份、不修改本地账号。该路由 `bodyLimit` 为 8 MiB（其余路由沿用默认 1 MiB）。日志只记录上传数量、文件数量与是否有效，不记录 CSV 内容或凭据。

请求（`uploads` 至少 1 项；每项 `name` 为 `.csv` 或 `.zip` 文件名，可带文件夹相对路径；`contentBase64` 为标准 Base64）：

```json
{
  "uploads": [
    { "name": "spaceship.csv", "contentBase64": "YWNjb3VudCxhcGlfa2V5LGFwaV9zZWNyZXQK..." },
    { "name": "bundle.zip", "contentBase64": "UEsDB..." }
  ]
}
```

- 限制：单批最多 50 个 CSV，单个 CSV 解码后 ≤1 MiB，整批 CSV 解码后合计 ≤4 MiB，ZIP 包文件 ≤4 MiB；ZIP 包内忽略目录、非 CSV、`__MACOSX/` 与 `._*` 资源文件，拒绝加密、分卷、ZIP64、损坏、超限与超过 200 个条目。同一批 CSV（含 ZIP 解包结果）的 basename 忽略大小写不得重复。
- 校验：严格 UTF-8 解码（允许 BOM，拒绝非法 UTF-8 与 NUL 字节）；按文件名或 `provider`/`registrar` 列识别唯一受支持注册商（混合、冲突或无法识别拒绝）；表头非空、列名非空、归一列名不重复、对应注册商必需字段存在（允许既有附加/忽略列），所有注册商均要求存在 `account` 列（`account`/`username`/`user`/`login`/`email` 别名），不再允许仅以 `label` 代替；逐行校验列数与表头一致、凭据有效、OpenProvider endpoint 仅官方主机、Wix `account_id` 必填、`domains` 可选且存在时每项有效且 ≤1000、`account` 非空 ≤320 且同文件按规范化 `account` 不重复、显示名 `label` 存在时 ≤80；仅表头零数据行合法。错误只含行号与原因，不返回单元格凭据值；每文件最多返回前 20 条行级错误并在文案中注明其余数量。
- 目标解析：该注册商已有唯一可解析且 `provider` 匹配的 CSV 时覆盖并保留原文件名（如 `hostiginer.csv`）；无对应文件时新建规范 `<provider>.csv`；存在多个候选、包含该注册商行的混合/损坏文件、属于该注册商但无法解析的文件、规范名被占用或同批重复目标时整批拒绝。

响应（200，`Cache-Control: no-store`）：

```json
{
  "directory": "C:/Users/…/domain_accounts",
  "valid": true,
  "files": [
    {
      "sourceName": "spaceship.csv",
      "provider": "spaceship",
      "targetFile": "spaceship.csv",
      "targetExists": true,
      "targetFileHash": "a1b2c3d4e5f60718",
      "backupFile": "spaceship.csv.2026-12-21.bak",
      "rowCount": 1,
      "columns": ["account", "api_key", "api_secret"],
      "valid": true,
      "errors": []
    }
  ],
  "errors": []
}
```

- `files[*].errors[*]` 为 `{ row, message }`；文件级/目标级错误的 `row` 为 `null`，行级错误 `row` 从 1 开始（跳过全空行）。
- `backupFile` 为按当前目录预测的备份文件名（不存在旧文件时为 `null`）；`targetFileHash` 为当前目标文件 `fileHash`（新建时为 `null`）。任一文件或批次错误时 `valid=false`，`errors` 为批次级错误（如 `多个上传文件指向同一目标文件…`）。
- 目录不存在/不可读返回 `404 CONFIG_NOT_FOUND`；Base64/扩展名/格式/大小/解包/数量/重复 basename 错误返回 `422 CONFIG_INVALID`；请求体 schema 错误返回 `400 VALIDATION_ERROR`。

### `POST /import/accounts/upload/apply`

请求在 `uploads` 基础上增加 `expectedTargets`（来自校验响应的目标集合与 `fileHash`，新建目标为 `null`；不允许重复文件）：

```json
{
  "uploads": [ … ],
  "expectedTargets": [{ "file": "spaceship.csv", "fileHash": "a1b2c3d4e5f60718" }]
}
```

- 服务端重新解包并完整校验；内容校验失败返回 `422 VALIDATION_ERROR`，目标冲突或重复目标返回 `422 CONFIG_INVALID`，均不写文件。随后重新解析目标并复核 `expectedTargets` 与当前目标哈希/存在性；任何不一致返回 `409 CONFIG_CHANGED`，不备份也不写文件。
- 通过后按目标文件名排序写入：覆盖已有目标前，在同目录写入旧文件原始字节精确副本 `<原文件名>.<YYYY-MM-DD>.bak`（服务端本地日期；同日重复按 `-2`、`-3` 递增，权限尽量保留），再以临时文件原子替换目标；新建目标不产生备份。备份失败不覆盖目标；任一写入失败时用本批备份恢复已覆盖目标、删除本批新建文件；回滚失败写服务端错误日志（仅目标名、备份名与错误，不含凭据）并保留备份供手工恢复，返回 `500 CONFIG_WRITE_FAILED` 或原错误。
- 成功返回 200（`Cache-Control: no-store`）：`applied` 列出每个文件的 `sourceName/provider/targetFile/backupFile/rows/created`，`list` 为覆盖后的最新 `AccountImportList`。只写配置文件，不修改数据库、本地账号、凭据密文或域名缓存；`.bak` 不参与 `*.csv` 解析、预览与目录 CSV 计数；不自动清理备份。日志只记录源文件名、目标文件名、注册商、行数、备份文件名与动作。

```json
{
  "applied": [
    {
      "sourceName": "spaceship.csv",
      "provider": "spaceship",
      "targetFile": "spaceship.csv",
      "backupFile": "spaceship.csv.2026-12-21.bak",
      "rows": 1,
      "created": false
    }
  ],
  "list": { "directory": "…", "files": [], "removedAccounts": [], "removalBlockedReason": null, "fingerprint": "…", "resetPreview": { "importableCount": 0, "skippedCount": 0, "blockedReason": null }, "localSummary": { "accounts": 0, "configAccounts": 0, "mockAccounts": 0, "domains": 0 } }
}
```

### `POST /import/accounts/paste/validate`

只读校验粘贴表并返回逐行结果、目标文件与预测备份；不写文件、不生成备份、不修改本地账号。该路由 `bodyLimit` 为 8 MiB，响应 `Cache-Control: no-store`；请求与响应不返回或记录任何单元格凭据值。

请求（`table.columns` 1–100 列，`table.rows` 最多 10000 行，单格最多 65535 字符）：

```json
{
  "table": {
    "columns": ["provider", "account", "label", "password", "api_key", "api_secret", "api_token"],
    "rows": [
      ["spaceship", "alice", "Alice", "", "key-1", "secret-1", ""],
      ["namesilo", "bob", "Bob", "pass", "key-2", "", ""]
    ]
  }
}
```

- 表头去首尾空白后非空、归一后不重复；必须包含 `provider`（接受 `provider`/`registrar` 别名与注册商别名归一）与 `account`（账号标识）列；`label` 可选（显示名 ≤80）；列数须与表头一致，全空行忽略。
- 逐行校验注册商、`account`（1–320 字符）、显示名、各注册商凭据（OpenProvider endpoint 仅官方主机、Wix `account_id` 必填、`domains` 可选且有效 ≤1000）。无效行标 `invalid` 且不参与去重/覆盖。
- 有效行按“注册商 + 规范化 `account`”分组，仅最后出现的有效行保留；更早的有效重复行标 `deduped`（消息“与第 N 行重复，已由较新的第 N 行替代”），不可勾选。后出现的无效行不替代前面的有效行。
- 只读取本地 `kind=live` 账号；Mock 完全忽略，不出现在结果、计数、冲突或错误中，也不会被修改。与唯一同身份 live 账号凭据/资料（本行存在的列）/显示名完全一致标 `unchanged`（不可选）；有差异标 `update`（保留账号 ID、域名缓存与上次同步时间，仅资料/显示名变化保留状态）；本地存在多个同身份 live 账号标 `invalid`；无同身份 live 账号标 `create`。
- 目标文件解析复用上传目标规则（唯一已有 CSV 保留原名；否则新建规范 `<provider>.csv`；多候选/混合/损坏/规范名被占用时对应注册商行标 `invalid` 并计入批次错误，不猜测写入）。目标 CSV 已有文件表头保留，粘贴表中缺失的列按粘贴顺序追加到表头末尾；粘贴表内未出现的已有列在替换行中写空；`label` 省略时目标有 `label` 列则写回保留的显示名，否则不新增该列。
- 响应：`{ directory, valid, columns, rows: AccountPasteRowResult[], targets: AccountPasteTarget[], summary: { create, update, unchanged, deduped, invalid }, errors: string[] }`。`AccountPasteRowResult` 含 `row`（1-based 数据行号）、`provider`（无法识别时为 `null`）、`account`、`label`、`action`（`create|update|unchanged|deduped|invalid`）、`existingAccountId`、`targetFile`、`backupFile`（预测备份名）、`message`；`AccountPasteTarget` 含 `provider/file/exists/fileHash/backupFile/pendingRows`。`valid` 表示无批次级错误（表头/超限/目标解析冲突等），逐行 `invalid` 仍可进入预览且不影响其他行选择。
- 目录不存在返回 `404 CONFIG_NOT_FOUND`；请求体 schema 错误返回 `400 VALIDATION_ERROR`。

### `POST /import/accounts/paste/apply`

按选中行一次性合并写回目标 CSV 并在数据库事务中更新本地 live 账号；`bodyLimit` 8 MiB、`Cache-Control: no-store`。请求在 `table` 基础上增加 `selectedRows`（1-based 数据行号，至少 1 项且不重复）与 `expectedTargets`（必须与选中行推导出的目标文件集合及当前存在性/哈希完全一致）：

```json
{
  "table": { "columns": ["provider", "account", "api_key", "api_secret"], "rows": [["spaceship", "alice", "key-1", "secret-1"]] },
  "selectedRows": [1],
  "expectedTargets": [{ "file": "spaceship.csv", "fileHash": "a1b2c3d4e5f60718" }]
}
```

- 服务端重新校验全部行并确认所有 `selectedRows` 仍为 `create`/`update`（含 `deduped`/`unchanged`/`invalid`/不存在行返回 `422 IMPORT_ROW_NOT_IMPORTABLE`），且 `expectedTargets` 与选中行目标集合、当前文件哈希/存在性一致；不一致返回 `409 CONFIG_CHANGED`，不备份、不写文件、不改数据库。
- 仅写入选中行对应的目标文件：已有目标保留原文件名，合并规则为同身份旧行（含重复行）删除并在首次出现位置写一条完整替换行、新身份追加到末尾、未触及行保留原始文本、保留 BOM/换行风格、粘贴新增列追加表头；新建目标使用粘贴表头。覆盖已有目标前在同目录生成 `<原文件名>.<YYYY-MM-DD>.bak`（同日 `-2`、`-3` 递增）；新建目标不备份；备份失败不覆盖。
- 写文件与数据库更新全有或全无：任一文件写入失败时用本批备份恢复已覆盖文件并删除新建文件、不更新数据库；数据库事务失败时回滚事务并用本批备份恢复文件/删除新建文件；回滚失败写服务端错误日志（仅目标/备份名与错误，不含凭据）。
- 数据库更新复用单行导入语义：新建 `kind=live`、状态 `unknown`、未同步；更新保留账号 ID、本地域名与域名缓存、`lastListSyncAt`，凭据变化时置 `unknown` 并清空上次检查/错误；仅资料/显示名变化时只更新资料/显示名与 `updatedAt` 并保留连接状态/错误/同步时间。
- 成功返回 200：`{ applied: { files: [{ provider, targetFile, backupFile, rows, created, updated }], created, updated }, list: AccountImportList }`；`files` 按目标文件名排序，`created`/`updated` 为对应选中行数量（文件级与顶层同义汇总）；响应与日志只含行/注册商/账号/显示名/文件名/备份名/数量，不含凭据值。

### `POST /import/accounts/apply`

请求：

```json
{ "file": "openprovider.csv", "fileHash": "a1b2c3d4e5f60718", "row": 1 }
```

服务端重新读取文件并校验哈希后，仅在本地保存或更新 live 账号与凭据，不调用注册商 API、不测试连接、不同步域名。同注册商同规范化 `account` 的 live 账号更新密文、域名清单与资料列，`label` 变化时更新显示名并保留原账号 ID、已有域名与 `lastListSyncAt`；凭据变化时状态标记为 `unknown`、清空 `lastCheckedAt` 与上次错误，返回 `action=updated`；仅账号资料列或显示名变化时仍返回 `action=updated`，但只更新本行存在的资料列/显示名与 `updatedAt`，保留凭据密文、域名清单、`status`、`lastCheckedAt`、`lastErrorCode`/`lastErrorMessage`/`lastErrorAt` 与 `lastListSyncAt`；没有同身份账号时创建 live 账号并写入本行资料列，状态为 `unknown`，`lastCheckedAt`/`lastListSyncAt` 为 `null`，返回 `action=created`。`unchanged` 行不可导入，提交返回 `422 IMPORT_ROW_NOT_IMPORTABLE`。

```json
{
  "account": {
    "id": "…",
    "kind": "live",
    "status": "unknown",
    "lastCheckedAt": null,
    "lastListSyncAt": null,
    "domainCount": 0,
    "…": "…"
  },
  "action": "updated"
}
```

文件已变化返回 `409 CONFIG_CHANGED`；同注册商同身份 Mock 账号、同注册商重复 `account`、未变化的行或冲突/缺少凭据返回 `422 IMPORT_ROW_NOT_IMPORTABLE`，不覆盖现有账号；不同注册商相同 `account` 允许导入。测试连接与域名同步由用户在账号页手动触发（`POST /accounts/:id/test`、`POST /accounts/:id/sync` 或 `POST /sync-runs`）。

### `POST /import/accounts/reset`

“全新导入”模式使用：清空全部本地账号（含配置来源与 Mock）、凭据密文与域名缓存，再按当前配置目录创建 live 账号；不调用注册商 API、不测试连接、不同步域名，不清空设置、名称服务器操作审计与批次历史。

请求：

```json
{ "fingerprint": "a1b2c3d4e5f60718" }
```

前置校验与错误：

- 存在运行中的同步任务，或排队/运行中的名称服务器操作或批次时返回 `409 ACCOUNT_BUSY`，不清空数据。
- 当前配置指纹与请求不一致（文件增删或内容变化）返回 `409 CONFIG_CHANGED`，不清空数据。
- 目录不存在返回 `404 CONFIG_NOT_FOUND`；目录没有 CSV 文件或任一文件无法解析返回 `422 CONFIG_INVALID`；配置中没有可导入的有效行返回 `422 IMPORT_EMPTY`；以上情况都不清空数据。
- 清空全部旧账号与按配置创建新账号在同一个 SQLite 事务内完成，任一步失败整体回滚；跳过冲突、重复或缺少凭据行，不因跳过行失败。

响应（不含凭据）：

```json
{
  "importedCount": 3,
  "skippedCount": 2,
  "clearedAccounts": 4,
  "clearedDomains": 128
}
```

## 域名

### `GET /domains`

查询参数：

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `q` | string | — | 域名或 Unicode 名称搜索，最长 200 |
| `match` | `all\|any` | `all` | Cloudflare 条件层匹配方式；有效条件不超过 1 条时归一为 `all`；仅 `any` 且有效条件 ≥2 时生效 |
| `condition` | `field:operator:value` 或数组（最多 5 条） | — | Cloudflare 条件层：`domain` 文本支持 `contains\|equals\|startsWith\|endsWith`（忽略大小写匹配 `name` 或 `unicodeName`，值 trim、最长 200）；`status`（`NORMALIZED_STATUSES`）、`accountStatus`（`DOMAIN_ACCOUNT_DISPLAY_STATUSES`）、`provider`（`PROVIDERS`）、`account`（非空账号 ID，≤80，未知 ID 匹配 0 条）、`expiry`（`DOMAIN_EXPIRY_FILTERS`）仅 `equals`；与列头多选参数按 AND 叠加；非法格式/字段/操作符/枚举/空值/超长/超 5 条/非法 `match` 返回 `400 VALIDATION_ERROR` |
| `provider` | ProviderId 或 ProviderId[] | — | 注册商；单值兼容，重复键多选（字段内 OR） |
| `accountId` | string 或 string[] | — | 账号；单值兼容，重复键多选（字段内 OR） |
| `accountDisplayStatus` | `normal\|auth_failed\|error\|unknown` 或数组 | — | 账号状态筛选（界面展示口径）：正常（账号 connected）/ 认证失败（error + `PROVIDER_AUTH`）/ 需要处理（其他 error）/ 未检查（unknown）；多值字段内 OR、与其他筛选按交集执行 |
| `status` | NormalizedStatus 或数组 | — | 标准状态（归一化状态）；界面筛选器按此维度筛选，不按域名状态显示提示或账号状态；多值字段内 OR |
| `expiry` | `expired\|7d\|14d\|30d\|grace\|redemption` 或数组 | — | 到期窗口；单值兼容，重复键多选（字段内 OR）；`all` 兼容忽略；界面提供 `expired/7d/14d/30d/grace/redemption` |
| `attention` | `true\|1` | — | 只看需要关注的异常/临期状态 |
| `bucket` | `active\|account_blocked\|stopped\|all` | 由设置解析：`active`(忽略开启)或 `all`(忽略关闭) | 域名分类；`active`（活跃账号）为非认证失败账号全部域名(含被停止解析等所有状态)；`account_blocked`（账号认证失败）为认证失败账号全部域名(含其中 `suspended`)，始终显式可查；`stopped`（被停止解析）为默认口径内 `suspended` 域名；`all` 为全部本地域名，始终显式可查；与其他筛选按交集执行 |
| `sort` | `name\|expiresAt\|status\|provider\|updatedAt` | `name` | 排序字段 |
| `order` | `asc\|desc` | `asc` | 排序方向 |
| `page` | integer | 1 | 页码 |
| `pageSize` | integer | 25 | 1–200 |

多值筛选参数（`provider`、`accountId`、`accountDisplayStatus`、`status`、`expiry`）同时接受旧单值与重复 query 键（如 `status=active&status=expiring`）；同一字段内多值按 OR 匹配，不同字段之间以及搜索、分类、`attention`、忽略认证失败账号口径与 Cloudflare 条件层之间按 AND 组合；重复值与空值去重，未知/无效枚举返回 `400 VALIDATION_ERROR`。Cloudflare 条件层 `condition`/`match` 独立于列头多选参数（同字段可同时约束，结果取交集），仅 `match=any` 输出，`all` 可省略；URL 客户端宽松忽略非法项，列表/facets/stats/导出 API 严格校验返回 `400 VALIDATION_ERROR`。`GET /stats/summary` 与 `GET /export/domains.csv|xlsx?scope=filtered` 使用同一多值解析与条件层过滤语义；`scope=selected` 仍只按显式 `ids` 导出。

响应：

```json
{
  "items": [
    {
      "id": "d1b2…",
      "accountId": "a1b2…",
      "accountLabel": "个人主账号",
      "accountKind": "live",
      "accountBlocked": false,
      "stopped": false,
      "provider": "spaceship",
      "name": "atlas-cloud.com",
      "unicodeName": null,
      "tld": "com",
      "statusRaw": "registered",
      "statusNorm": "active",
      "lifecycle": null,
      "expiresAt": "2027-03-25T00:00:00.000Z",
      "renewalAt": "2026-12-25T00:00:00.000Z",
      "autoRenew": true,
      "autoRenewKnown": true,
      "locked": true,
      "privacy": true,
      "nameservers": [
        { "host": "ns1.edgehost.net", "provider": "mock" },
        { "host": "ns2.edgehost.net", "provider": "mock" }
      ],
      "nameserversKnown": true,
      "registryDomain": null,
      "lastSyncedAt": "2026-12-13T08:30:00.000Z",
      "detailSyncedAt": "2026-12-13T08:30:00.000Z",
      "syncError": null
    }
  ],
  "page": 1,
  "pageSize": 25,
  "total": 1000
}
```

响应项为 `DomainListItem`。任意域名都可能带非空 `registryDomain` 摘要（来自本地长期快照或旧名称服务器缓存转换的部分快照）；列表请求只读 SQLite，不在请求内访问注册局，也不因缓存时间推移自动刷新。无缓存项返回 `registryDomain: null`，仅当前页的兜底对象且无快照时由前端调用 `POST /domains/registry-snapshots` 补齐。

### `POST /domains/registry-snapshots`

为当前页无快照的兜底对象批量补齐注册局摘要。兜底对象判定为 `accountStatus=error`、`accountBlocked=true`、`expiresAt=null`、`nameserversKnown=false`、`nameservers` 为空或 `PROVIDER_LOCK_KNOWN[provider]=false` 任一成立（共享函数 `isRegistryFallbackCandidate`）。请求体：

```json
{ "domainIds": ["d1b2…"] }
```

- `domainIds` 为 1–200 个去重域名 ID；未知 ID 与非兜底对象直接忽略，不产生结果项；重复 ID 去重；空数组、非字符串或超过 200 个返回 `400 VALIDATION_ERROR`。
- 已有快照（含旧缓存部分快照）的域名直接返回摘要，不访问注册局；仅无快照且不在冷却中的兜底对象调用现有 `WhoisService.lookup()`（RDAP 优先、WHOIS 回退），同域名 in-flight 去重，实际外部查询并发不超过 2。
- 确定性结果 `registered` / `not_registered` 写入/覆盖 `registry_domain_cache` 完整快照（不含 `raw`、`cached` 与完整联系人），长期有效，不设 TTL；超时、限流、网络失败或无效结果不写快照、不覆盖旧快照与 `fetched_at`，只记录 `last_attempt_at` 与 `last_error_code`，对应项返回 `errorCode`，整批仍返回 `200`。
- 冷却：同一无成功快照域名最近一次自动尝试失败后 30 分钟内再次自动补齐返回 `errorCode: "REGISTRY_AUTO_COOLDOWN"` 且不访问注册局；手动刷新忽略冷却。
- 响应头 `Cache-Control: no-store`，响应：

```json
{
  "items": [
    {
      "domainId": "d1b2…",
      "registryDomain": {
        "status": "registered",
        "source": "rdap",
        "fetchedAt": "2026-12-26T09:00:00.000Z",
        "partial": false,
        "registrar": "Example Registrar",
        "registry": "Example Registry",
        "expiresAt": "2027-01-01T00:00:00.000Z",
        "createdAt": "2020-01-01T00:00:00.000Z",
        "updatedAt": "2026-01-01T00:00:00.000Z",
        "deletionDate": null,
        "transferLock": true,
        "dnssec": true,
        "privacyEnabled": false,
        "nameservers": ["ns1.example.net", "ns2.example.net"],
        "statuses": ["clientTransferProhibited"]
      },
      "errorCode": null
    }
  ]
}
```

- 已有快照只有在用户详情手动刷新（`POST /domains/:id/whois`，`refresh: true`）或详情对无快照兜底对象自动查询得到确定性新结果时才被更新；详情手动查询对任意本地域名写入/更新完整快照。

### `GET /domains/facets`

域名列头多选筛选的出现次数。查询参数与 `GET /domains` 的筛选字段相同（`q`、`match`、`condition`、`provider`、`accountId`、`accountDisplayStatus`、`status`、`expiry`、`attention`、`bucket`；忽略分页/排序），支持重复键多选。每个字段的计数在当前其他条件（`q`、`bucket`、`attention`、忽略认证失败账号设置、**其他**列头筛选字段及完整 Cloudflare 条件层）下统计，并排除该列头字段自身的 Excel 已选值（条件层始终保留，即使条件层也过滤该字段），便于在同一字段继续追加/取消选项；仅返回 `count > 0` 的选项，不返回伪造计数。`expiry` 窗口存在重叠（7 天包含于 14/30 天），各窗口按自身定义独立计数，列表/导出结果为所选窗口并集。

响应 `DomainFacetsResponse`：

```json
{
  "provider": [{ "value": "spaceship", "count": 12 }],
  "accountId": [{ "value": "a1b2…", "count": 8 }],
  "accountDisplayStatus": [{ "value": "normal", "count": 20 }],
  "status": [{ "value": "active", "count": 18 }],
  "expiry": [{ "value": "7d", "count": 2 }]
}
```

### `GET /domains/selection`

按当前筛选条件返回全部匹配域名的跨页选择快照（只读本地数据与注册局缓存，不访问注册局、不触发同步）。查询参数为 `domainFilterQuerySchema` 的筛选字段（`q`、`match`、`condition`、`provider`、`accountId`、`accountDisplayStatus`、`status`、`expiry`、`attention`、`bucket`；忽略分页/排序，传入 `page`/`pageSize`/`sort`/`order` 等未知字段按既有查询校验忽略/拒绝规则处理）；筛选语义、有效 `bucket` 与 `domains.ignoreAuthFailedAccounts` 默认口径与 `GET /domains` 一致。按 `name` 升序返回全部匹配项（不受 `GET /domains` 每页最多 200 条限制），每项为 `DomainListItem`（附带本地 `registryDomain` 摘要，缺失为 `null`）。响应 `{ "items": DomainListItem[], "total": number }`（`total === items.length`），`Cache-Control: no-store`。非法筛选参数返回 `400 VALIDATION_ERROR`；认证与其他 `GET` 路由一致。

```json
{
  "items": [
    {
      "id": "d1b2…",
      "name": "example.com",
      "accountId": "a1b2…",
      "registryDomain": null
    }
  ],
  "total": 1
}
```

### `POST /domains/selection/resolve`

按当前标签页已存的选择 ID 解析仍存在的域名，用于刷新后的选择恢复校验与详情补齐（只读本地 SQLite 与本地注册局缓存，不访问注册局、不触发同步、不修改数据）。需要 `X-CSRF-Token`；请求体为严格对象 `{ "ids": string[] }`（`ids` 至少 1 项，ID 复用共享 `id` 规则，不设人工条数上限，受服务端 1 MiB JSON 请求体边界约束；重复 ID 去重）：

```json
{ "ids": ["d1b2…", "missing-id"] }
```

响应复用 `DomainSelectionResponse`：`{ "items": DomainListItem[], "total": number }`；仅返回本地存在的域名，按 `name` 升序（同 `GET /domains/selection` 口径并分批 `IN` 查询避免 SQLite 绑定变量上限），每项附带本地 `registryDomain` 摘要（缺失为 `null`），`total === items.length`，全部 ID 不存在时返回 `{ "items": [], "total": 0 }`；响应带 `Cache-Control: no-store`；未知字段、空数组或非法 ID 返回 `400 VALIDATION_ERROR`；未认证返回 `401`，缺少/非法 CSRF 返回 `403 CSRF_INVALID`。

### `GET /domains/:id`

响应：`DomainDetail`。不存在返回 `404 NOT_FOUND`。附带本地 `registryDomain: RegistryDomainSnapshot | null`（新表快照优先，无快照时回退旧表转换为 `partial: true` 部分快照，两者皆无返回 `null`），供详情抽屉直接展示与对比并判断是否需要自动查询；该端点只读本地快照，不触发注册局访问。

### `POST /domains/:id/dnssec/disable`

仅支持 OpenProvider live 账号单域名关闭 DNSSEC，响应 `Cache-Control: no-store`。

请求头：`X-CSRF-Token`、`Idempotency-Key`（8–120 字符）。请求体：

```json
{ "confirmed": true }
```

约束与结果：

- 校验通过后创建 `operations`（`action = "dnssec.disable"`）与单条 `operation_items` 记录；先实时读取 OpenProvider 详情，已关闭时不发 PUT，返回 `200` 且 `status = "succeeded"`、`changed = false`。
- 否则 `PUT /v1/domains/{id}` 提交 `{ "is_dnssec_enabled": false, "dnssec_keys": [] }`，再 `GET` 回读；仅当回读明确关闭才返回 `succeeded`、`changed = true` 并更新本地 `flagsJson`/`rawJson`/`detailSyncedAt`。
- 回读失败返回 `status = "unknown"`、`errorCode = "READBACK_UNVERIFIED"`；回读仍开启/未知返回 `unknown` + `READBACK_MISMATCH`；PUT 被拒返回 `failed`；PUT 网络超时/不可用返回 `unknown` + `PROVIDER_UNAVAILABLE`。`failed`/`unknown` 不更新本地为关闭、不自动重试。
- `beforeStatus`/`readbackStatus` 使用 `enabled | disabled | unknown`；`readbackStatus` 可为 `null`。响应 schema：`DnssecDisableResult`。
- 同一 `Idempotency-Key` 同域名重复请求返回首次记录结果且不重复调用上游；同一键用于其他域名或操作返回 `409 IDEMPOTENCY_CONFLICT`。
- 账号只读/可写模式已移除，不再有只读阻断；非 OpenProvider/Mock 返回 `422 DNSSEC_UNSUPPORTED`；域名不存在 `404 NOT_FOUND`；缺少/非法幂等头或 `confirmed !== true` 返回 `400 VALIDATION_ERROR`；这些前置错误不创建 operation、不调用注册商写接口。
- `GET /operations/:id` 仅返回 `nameservers.update` 操作；`dnssec.disable` 的详情在域名 `recentOperations` 中体现，结果由本端点同步返回。

### `POST /domains/match`

按粘贴或导入的域名清单做精确匹配，始终在本地全库中匹配，不受列表当前分类、搜索或筛选影响，也不接受筛选参数。单次最多 500 个名称；`normalize` 默认 `true`，服务端会统一小写、去掉首尾空白、协议、开头 `www.`、路径、端口和末尾点，并去重。`normalize: false` 时按原始输入精确匹配存储名称，不自动处理大小写、协议、`www.` 或路径。

域名页应用匹配结果时会清除当前分类、搜索与筛选并切到 `bucket=all`，进入“仅看已选”视图，保证命中并勾选的域名全部可见；NS 变更向导同一入口也保持全库匹配。

请求：

```json
{
  "names": ["example.com", "例子.测试"],
  "normalize": true
}
```

响应：

```json
{
  "items": [
    {
      "id": "d1b2…",
      "name": "example.com"
    }
  ],
  "missing": ["missing.example"]
}
```

- `items` 为完整 `DomainSummary`（含 `accountStatus`、`accountBlocked`、`statusNorm` 等字段）；不再包含账号只读/可写字段，所有命中的账号域名都可参与后续操作。
- `missing` 按规范化后的输入顺序返回未命中项。
- 超过 500 个名称返回 `400 VALIDATION_ERROR`。

### `GET /stats/summary`

接受与 `GET /domains` 相同的筛选参数（含多值重复键与 `condition`/`match`；忽略分页与排序）。响应：`StatsSummary`。顶层统计与 `buckets`/`duplicateDomains`/`duplicateAccountIds` 的去重口径见上方 `StatsSummary` 说明；域名列表与导出仍按账号域名记录返回。

### `GET /export/domains.csv`

查询参数：

| 参数 | 类型 | 说明 |
|---|---|---|
| `scope` | `filtered\|selected` | 默认 `filtered` |
| `ids` | string | `scope=selected` 时必填，逗号分隔，字符串最长 20,000 字符；大量 ID 请改用 `POST /export/domains.csv`，避免 URL 超过请求头上限 |
| 其余 | 同 `GET /domains`（含 `match`、重复 `condition` 与列头多选参数） | 仅 `filtered` 时生效；`scope=selected` 时忽略，避免把已选范围再次收窄 |

响应：

- `200`，`Content-Type: text/csv; charset=utf-8`
- `Content-Disposition: attachment; filename="domain-dashboard_domains_2026-12-13_1130.csv"`
- UTF-8 BOM 开头，Excel 直接打开不乱码
- 列（共 30 列）：`name,unicode_name,provider,account,account_login,account_email,account_name,account_external_id,account_blocked,stopped,status,status_raw,expires_at,renewal_at,auto_renew,locked,privacy,nameservers,last_synced_at,suspension_reasons,epp_statuses,verification_status,registration_date,is_premium,privacy_level,ns_provider,is_expired,days_until_expiry,problems,exported_at`。在 `account` 后插入 4 个账号资料文本列（对应账号 `profile.loginName/email/name/externalId`，空资料留空）；原 26 列名称、值口径与类型保持兼容，位置自 `account_blocked` 起整体后移 4 列
- 设置 `accounts.prefillMissingProfileFromConfig` 开启时，查询前先尝试从配置目录补全缺失资料字段并落库；导出只输出资料值，不包含来源列
- `account_blocked`、`stopped`、`locked`、`privacy`、`is_expired` 为 `true`/`false`；`is_premium` 仅注册商支持时输出 `true`/`false`，否则留空；筛选导出省略 `bucket` 时按设置 `domains.ignoreAuthFailedAccounts` 解析默认口径(开启为 `active`，关闭为 `all`)；需要导出全部域名时显式传 `bucket=all`；`bucket=account_blocked` 包含其中 `stopped=true` 的域名；`scope=selected` 仅按 ID 导出，不受 `bucket` 影响
- `registration_date` 为 `yyyy-mm-dd`，空值留空；`days_until_expiry` 为整数或留空；`suspension_reasons`、`epp_statuses`、`ns_provider` 去重保序用 `;` 连接；`problems` 按 `suspended`、`expired` 顺序用 `;` 连接，无则留空；`exported_at` 为同一次导出共用的 ISO 8601 UTC 完整时间；字段来源、可用性矩阵与派生规则见 [SPEC-0003](../specs/0003-domain-export-detail-fields.md)
- 字段按 RFC 4180 转义；既有 `nameservers` 仍用 `; ` 连接
- 空结果也返回表头与 200，不返回 404

### `POST /export/domains.csv`

用于已选域名导出，避免长 ID 列表进入查询字符串（GET 在 500 个 UUID 时会超过 Node 默认请求头上限）。

请求：

```json
{
  "ids": ["d1b2…", "d3c4…"]
}
```

- `ids` 至少 1 个，去重后按 ID 读取；忽略列表搜索与筛选，不设额外条数上限，受服务端 JSON 请求体上限（1 MiB）约束。
- 响应与 `GET /export/domains.csv?scope=selected` 相同。
- `ids` 为空返回 `400 VALIDATION_ERROR`。

### `GET /export/domains.xlsx`

查询参数与 `GET /export/domains.csv` 相同：`scope`、`ids` 与其余列表筛选参数按同一规则解析；`scope=filtered` 省略 `bucket` 时仍按 `domains.ignoreAuthFailedAccounts` 设置解析默认口径，`scope=selected` 仅按 ID 导出。

响应：

- `200`，`Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
- `Content-Disposition: attachment; filename="domain-dashboard_domains_2026-12-13_1130.xlsx"`
- 工作簿包含单个工作表 `domains`，列头与 CSV 相同的 30 列（`account` 后依次插入 `account_login,account_email,account_name,account_external_id`，其余 26 列顺序整体后移）：`name,unicode_name,provider,account,account_login,account_email,account_name,account_external_id,account_blocked,stopped,status,status_raw,expires_at,renewal_at,auto_renew,locked,privacy,nameservers,last_synced_at,suspension_reasons,epp_statuses,verification_status,registration_date,is_premium,privacy_level,ns_provider,is_expired,days_until_expiry,problems,exported_at`
- `account_blocked`、`stopped`、`locked`、`privacy`、`is_expired` 为布尔单元格；`auto_renew` 在注册商支持该字段时为布尔，否则留空；`is_premium` 在支持注册商有值时布尔，否则为空单元格；`expires_at`、`renewal_at`、`registration_date` 为日期单元格（`yyyy-mm-dd`），空值留空；`days_until_expiry` 为数值单元格，空值留空；`nameservers` 用 `; ` 连接，`suspension_reasons`、`epp_statuses`、`ns_provider` 用 `;` 连接；`last_synced_at` 与 `exported_at` 保留完整 ISO 时间文本
- 文本单元格使用内联字符串而非公式；表头加粗并浅灰填充，冻结首行，启用覆盖完整数据区域（到 `AD` 列）的自动筛选，按内容设置列宽；字段来源与派生口径见 [SPEC-0003](../specs/0003-domain-export-detail-fields.md) 与 [SPEC-0032](../specs/0032-account-profile-and-export.md)
- 空结果返回只含 30 列表头的 `200` 工作簿（`autoFilter` 为 `A1:AD1`），不返回 404
- `scope=selected` 缺少 `ids` 返回 `400 VALIDATION_ERROR`

### `POST /export/domains.xlsx`

用于已选域名导出 XLSX，请求体、`ids`（至少 1 个，受 1 MiB JSON 请求体上限约束，不设额外条数上限）、CSRF 与错误规则与 `POST /export/domains.csv` 相同；响应与 `GET /export/domains.xlsx?scope=selected` 相同。

## 账号导出

### `GET /export/accounts.csv` 与 `GET /export/accounts.xlsx`

按账号页当前筛选与排序导出全部匹配账号（忽略分页、已选账号与表格列显隐），不调用注册商 API。设置 `accounts.prefillMissingProfileFromConfig` 开启时，查询前先尝试从配置目录补全缺失资料字段并落库；导出只输出资料值，不包含来源列。

| 参数 | 类型 | 说明 |
|---|---|---|
| `q` | string | 关键词，匹配账号标签/ID/注册商及四个资料字段 |
| `match` | `all\|any` | 条件匹配方式，默认 `all`；合法值仅 `all`/`any`；有效条件不超过 1 条时归一为 `all` |
| `condition` | `field:operator:value`，可重复（最多 5 条） | Cloudflare 条件筛选：`field` 为 `account\|provider\|status\|sync`；`account` 支持 `contains\|equals\|startsWith\|endsWith`（值首尾去空白、保留内部冒号，最长 200 字符）；`provider` 仅 `equals` 且值为 `ProviderId`；`status` 仅 `equals` 且值为 `normal\|auth_failed\|error\|unknown\|attention`；`sync` 仅 `equals` 且值为 `participating\|paused\|auth_blocked\|fresh`；`sync=fresh` 按 `sync.skipFreshMinutes` 计算，阈值为 0 时不匹配任何账号 |
| `accountId` | string 或 string[] | Excel 列头层账号筛选：重复键多选（字段内 OR），单值兼容；账号 ID 非空、≤80，未知 ID 匹配 0 条；空值忽略 |
| `provider` | `ProviderId` 或 `ProviderId[]` | Excel 列头层注册商筛选：重复键多选（字段内 OR），单值兼容；空值忽略；与 `condition`/`match` 条件层按 AND 叠加 |
| `status` | `normal\|auth_failed\|error\|unknown\|attention` 或数组 | Excel 列头层连接状态筛选：重复键多选（字段内 OR），单值兼容；`attention` 命中认证失败或需要处理；空值忽略 |
| `sync` | `participating\|paused\|auth_blocked\|fresh` 或数组 | Excel 列头层全量刷新筛选：重复键多选（字段内 OR），单值兼容；按 `sync.skipFreshMinutes` 判定，阈值为 0 时 `fresh` 不匹配任何账号；空值忽略 |
| `sort` | `AccountSort` | 排序键（同账号表列 key），默认 `provider` |
| `order` | `asc\|desc` | 默认 `asc` |

- 响应 `200`：CSV 为 `Content-Type: text/csv; charset=utf-8`、UTF-8 BOM；XLSX 为 `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`；两者均为 `Cache-Control: no-store`，`Content-Disposition: attachment; filename="domain-dashboard_accounts_YYYY-MM-DD_HHmm.csv|xlsx"`。
- 列（共 16 列）：`id,account,login_name,email,name,external_id,provider,kind,status,account_blocked,sync_paused,domain_count,last_checked_at,last_list_sync_at,last_error_code,exported_at`；`account_blocked` 为 `status=error && lastErrorCode=PROVIDER_AUTH`，`sync_paused` 与 `account_blocked` 为布尔、`domain_count` 为数值，其余为文本/空值；`exported_at` 为同一次导出共用的 ISO 8601 UTC 时间。不导出凭据、地址、电话、税号、内部用户/订单/订阅 ID 或 `lastErrorMessage` 自由文本。
- XLSX 工作表名 `accounts`，首行加粗冻结，`autoFilter` 覆盖 `A1:P{最后一行}`（空结果 `A1:P1`），文本不写公式；空结果 CSV/XLSX 均返回仅表头 `200`。
- 校验与兼容：列头层重复参数（`accountId`/`provider`/`status`/`sync`）字段内多选 OR、字段间 AND，并与 `q`、`condition`/`match` 条件层按 AND 叠加；`condition` 存在时列头参数继续生效，不再被忽略；旧单值 `provider/status/sync` 链接由列头层承接、筛选结果与旧映射等价，旧 `kind` 忽略；空字符串参数忽略。非法枚举、超长/非法 `accountId`、非法 `condition` 格式/未知字段/不支持操作符/非法枚举值/空值/超长值/超过 5 条或非法 `match` 返回 `400 VALIDATION_ERROR`。筛选/排序复用共享 `filterAccounts`/`sortAccounts`，与账号页两层筛选和排序结果一致（详见 [账号列表双筛选入口设计](account-dual-filter-entry.md)、[账号页 Cloudflare 风格条件筛选设计](account-cloudflare-filters.md) 与 [账号资料字段与账号列表/导出设计](account-profile-and-export.md)）。`sort=status` 按展示状态名次（`normal` → `auth_failed` → `error` → `unknown`，`PROVIDER_AUTH` 归入 `auth_failed`）排序并用账号标签/ID 稳定兜底；同步/测试进行中的页面瞬时状态不参与导出排序。

## 名称服务器变更

### `POST /nameservers/plan`

请求体与 `POST /nameservers/preview` 相同，但 `domainIds` 最多 500 个。只读取域名、账号与目标 NS，返回 `targetNameservers`、`summary`、`items`、`risks`，不写 `nameserver_previews`，也不产生可执行凭证。

响应 `200`：与 preview 响应相同，但没有 `id` 和 `expiresAt`。超过 500 个返回 `400 VALIDATION_ERROR`。

### `POST /nameservers/preview`

请求：

```json
{
  "domainIds": ["d1b2…", "d3c4…"],
  "targetNameservers": ["ns1.edgehost.net", "ns2.edgehost.net"]
}
```

约束：

- `domainIds` 1–50，去重；不存在返回 `404 NOT_FOUND`。
- 目标 NS 2–6 个；合法 FQDN；小写；去重；不接受 IP。
- 读取每个域名的当前 NS 与账号模式；生成风险与资格。
- 预览有效期 10 分钟；服务端保存 `nameserver_previews`。
- 预览不写注册商，不改变域名。

响应 `201`：

```json
{
  "id": "p1b2…",
  "expiresAt": "2026-12-13T08:41:00.000Z",
  "targetNameservers": ["ns1.edgehost.net", "ns2.edgehost.net"],
  "summary": {
    "requested": 12,
    "eligible": 10,
    "ineligible": 2,
    "alreadyMatching": 1,
    "riskCount": 3
  },
  "items": [
    {
      "domainId": "d1b2…",
      "name": "atlas-cloud.com",
      "accountId": "a1b2…",
      "accountLabel": "个人主账号",
      "provider": "spaceship",
      "accountStatus": "connected",
      "accountBlocked": false,
      "statusNorm": "active",
      "currentNameservers": ["ns1.olddns.net", "ns2.olddns.net"],
      "targetNameservers": ["ns1.edgehost.net", "ns2.edgehost.net"],
      "changes": { "added": 2, "removed": 2, "unchanged": 0 },
      "eligible": true,
      "riskCodes": []
    }
  ],
  "risks": []
}
```

风险码：

| code | 含义 |
|---|---|
| `ABNORMAL_STATUS` | 域名处于被停止解析、待验证、宽限或赎回等异常状态 |
| `ALREADY_MATCHING` | 当前 NS 与目标一致 |
| `NS_GROUP_RESET` | OpenProvider 域名使用 NS 分组，切换会解除分组；该路径尚未真实验证 |
| `CURRENT_NAMESERVERS_UNKNOWN` | Ultahost、Wix 等接口不返回当前 NS，无法比较差异；写请求未报错但无法回读时结果按 `presumed_success`（推测成功）记录，需人工核对 |
| `PROVIDER_NAMESERVER_LIMIT` | 目标 NS 数量不满足该注册商限制（如 Wix 仅支持 2 个） |
| `DNSSEC_ENABLED` | live 域名（当前为 OpenProvider）已启用 DNSSEC；切 NS 可能导致解析失败 |
| `DNSSEC_STATUS_UNKNOWN` | live 域名所属注册商 API 不返回 DNSSEC 状态，或字段缺失/冲突；切 NS 前需人工确认 |
| `DNSSEC_RECENTLY_DISABLED` | 最近 24 小时内通过本面板成功关闭过 DNSSEC 且当前非启用；旧 DS 可能仍在缓存 |

DNSSEC 风险仅对 live 账号域名计算，Mock 账号不产生；最近关闭窗口为 24 小时（`DNSSEC_DS_COOLDOWN_MS`）。风险提示不改变 `eligible` 判定。

### `POST /nameservers/apply`

请求头：

- `X-CSRF-Token`
- `Idempotency-Key`：UUID，客户端生成

请求：

```json
{
  "previewId": "p1b2…",
  "confirmed": true,
  "acknowledgedRiskCodes": ["DNSSEC_ENABLED"]
}
```

约束：

- 预览必须存在、未过期、未消费。
- `confirmed` 必须为 `true`。
- 若已保存预览的 eligible 项包含 DNSSEC 风险码，`acknowledgedRiskCodes` 必须覆盖全部必需码，否则返回 `409 DNSSEC_ACK_REQUIRED`，`details.riskCodes` 列出缺少的码；无 DNSSEC 风险时可省略该字段。
- 重新校验所有域名资格；有不合格项返回 `409 INELIGIBLE_DOMAIN`，`details` 列出域名与原因，不静默跳过。
- 同一 `Idempotency-Key` 重复提交返回同一 operation，不重复写入。
- 创建 operation，状态 `queued`，返回 `202`；后台逐域名执行。

响应 `202`：

```json
{
  "operationId": "o1b2…",
  "status": "queued"
}
```

### `GET /operations/:id`

响应：

```json
{
  "id": "o1b2…",
  "action": "nameservers.update",
  "status": "partial",
  "createdAt": "2026-12-13T08:35:00.000Z",
  "startedAt": "2026-12-13T08:35:01.000Z",
  "finishedAt": "2026-12-13T08:35:12.000Z",
  "summary": { "total": 12, "succeeded": 10, "failed": 1, "unknown": 1 },
  "items": [
    {
      "id": "oi1…",
      "domainId": "d1b2…",
      "domainName": "atlas-cloud.com",
      "status": "succeeded",
      "before": { "nameservers": ["ns1.olddns.net", "ns2.olddns.net"] },
      "after": { "nameservers": ["ns1.edgehost.net", "ns2.edgehost.net"] },
      "readback": {
        "verified": true,
        "nameservers": ["ns1.edgehost.net", "ns2.edgehost.net"]
      },
      "errorCode": null,
      "errorMessage": null,
      "attempts": 1
    },
    {
      "id": "oi2…",
      "domainId": "d3c4…",
      "domainName": "atlas-suspended.com",
      "status": "failed",
      "before": { "nameservers": ["ns1.olddns.net", "ns2.olddns.net"] },
      "after": null,
      "readback": null,
      "errorCode": "PROVIDER_ERROR",
      "errorMessage": "域名处于 clientHold，注册商拒绝修改 NS。",
      "attempts": 1
    }
  ]
}
```

轮询建议：客户端每 1 秒拉取一次，终态为 `succeeded`、`presumed_success`、`partial`、`failed`、`interrupted`；页面离开后任务继续，返回时按 `operationId` 恢复。

## 名称服务器批次

批次把长清单拆成每批 50 个域名执行，并把进度保存在服务端。同一时间只允许一个 `pending` / `running` 批次。

```ts
interface NameserverBatchCore {
  id: string;
  status: NameserverBatchStatus;
  targetNameservers: string[];
  totalDomains: number;
  /** 已尝试的域名数（成功含推测成功 + 失败 + 未知），不含 skipped。 */
  processedDomains: number;
  batchSize: number;
  totalBatches: number;
  nextBatchIndex: number;
  currentBatchIndex: number | null;
  currentOperationId: string | null;
  currentOperationStatus: OperationStatus | null;
  currentSummary: OperationSummary | null;
  pauseCode: NameserverBatchPauseCode | null;
  pauseMessage: string | null;
  stopRequested: boolean;
  summary: OperationSummary;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

interface OperationSummary {
  total: number;
  /** 已验证成功与推测成功（presumed_success）的合计。 */
  succeeded: number;
  failed: number;
  unknown: number;
  /** 因限流或认证失败提前停止而未执行的域名数；旧数据缺少该字段时按 0 处理。 */
  skipped: number;
}
```

| 状态 | 含义 |
|---|---|
| `pending` | 已创建，尚未开始第一批 |
| `running` | 有批次在推进，或等待下一次 `advance` |
| `paused` | 因限流、认证失败、服务中断或提交失败暂停 |
| `stopped` | 用户停止后续批次，当前批可能仍在服务端执行 |
| `completed` | 所有子批次成功（含推测成功） |
| `partial` | 部分子批次或逐域名失败/未知 |
| `failed` | 没有任何成功项（含推测成功） |

### `POST /nameservers/batches`

请求头：`X-CSRF-Token`、`Idempotency-Key`。

请求：

```json
{
  "domainIds": ["d1b2…", "d3c4…"],
  "targetNameservers": ["ns1.edgehost.net", "ns2.edgehost.net"],
  "acknowledgedRiskCodes": ["DNSSEC_STATUS_UNKNOWN"]
}
```

约束：

- `domainIds` 1–500；服务端重新计算可执行域名，排除不可变更项后写入批次清单。
- 若重新计算的计划中 eligible 项包含 DNSSEC 风险码，`acknowledgedRiskCodes` 必须覆盖全部必需码，否则返回 `409 DNSSEC_ACK_REQUIRED`，`details.riskCodes` 列出缺少的码，不创建批次；无 DNSSEC 风险时可省略该字段。批次后续批内部预览与 apply 沿用创建时授权，不要求前端再次提供确认码。
- 没有可执行域名返回 `409 NO_ELIGIBLE_DOMAINS`；已有 `pending` / `running` 批次返回 `409 BATCH_RUN_ACTIVE`。
- 同一 `Idempotency-Key` 重复提交返回同一批次，不重复创建。
- 单批大小固定 50；`totalBatches = ceil(eligible / 50)`。
- 创建后状态为 `pending`；不会自动创建 operation，由详情页调用 `advance`。

响应 `201`：`NameserverBatchCore`。

### `POST /nameservers/batches/:id/advance`

浏览器驱动入口，服务端同步处理但不等待注册商写入。

- 没有当前 operation：创建下一批 preview，使用确定性幂等键 `ns-batch:<batchId>:<batchIndex>` 调用 apply，记录 `currentOperationId` / `currentBatchIndex`，返回 `202`。
- 当前 operation 未到终态：返回 `202` 和同一 operation，客户端继续轮询。
- 当前 operation 已到终态：归档子批次、汇总结果、推进 `nextBatchIndex`；按暂停码置为 `paused`，按 `stopRequested` 置为 `stopped`，没有下一批时置为终态。
- operation 内遇到首个 `PROVIDER_RATE_LIMITED` 或 `PROVIDER_AUTH` 时立即停止后续写入：当前项记为 `failed`，其余未开始项记为 `skipped`（错误码 `SKIPPED_AFTER_RATE_LIMITED` / `SKIPPED_AFTER_AUTH`）。
- 重复调用或响应丢失后重试不会重复创建 operation。

响应 `202`：`NameserverBatchCore` 加 `operationStatus: OperationStatus | null`。

状态不允许推进时返回 `409 BATCH_NOT_ADVANCEABLE`；下一批 preview/apply 失败返回 `409 BATCH_APPLY_FAILED`，批次置为 `paused`（`apply_failed`）。

### `POST /nameservers/batches/:id/resume`

仅允许 `paused` / `stopped`；清除暂停码与 `stop_requested`，状态置为 `running`，不直接创建 operation。其他活动批次存在时返回 `409 BATCH_RUN_ACTIVE`；状态不允许时返回 `409 BATCH_NOT_RESUMABLE`。

响应：`NameserverBatchCore`。

### `POST /nameservers/batches/:id/stop`

- 没有当前 operation：立即置为 `stopped`。
- 有当前 operation：设置 `stopRequested=true`，当前批继续；下次 `advance` 归档本批后置为 `stopped`。

响应：`NameserverBatchCore`。

### `GET /nameservers/batches`

查询参数：`status`（批次状态）、`page`（默认 1）、`pageSize`（1–100，默认 20）。按创建时间倒序返回历史摘要。

响应：

```json
{
  "items": [
    {
      "id": "b1b2…",
      "status": "paused",
      "targetNameservers": ["ns1.edgehost.net", "ns2.edgehost.net"],
      "totalDomains": 120,
      "processedDomains": 50,
      "batchSize": 50,
      "totalBatches": 3,
      "nextBatchIndex": 1,
      "currentBatchIndex": 0,
      "currentOperationId": null,
      "currentOperationStatus": null,
      "currentSummary": null,
      "pauseCode": "rate_limited",
      "pauseMessage": "注册商触发限流，已提前停止当前批。请等待几分钟后继续剩余批次；本批未成功项可用“重试未成功项”补跑。",
      "stopRequested": false,
      "summary": { "total": 50, "succeeded": 50, "failed": 0, "unknown": 0 },
      "createdAt": "2026-12-15T08:00:00.000Z",
      "startedAt": "2026-12-15T08:00:01.000Z",
      "finishedAt": null
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 1
}
```

### `GET /nameservers/batches/:id`

返回 `NameserverBatchCore` 加：

```ts
interface NameserverBatchDetail extends NameserverBatchCore {
  batches: Array<{
    index: number;
    operationId: string;
    status: OperationStatus;
    summary: OperationSummary;
    operation: Operation | null;
  }>;
  currentOperation: Operation | null;
}
```

- `batches` 为已归档子批次，按 `index` 升序；`operation` 提供逐域名结果。
- `currentOperation` 为尚未归档的当前批；未开始的批次不返回 operation，用 `totalBatches` 推算。
- `currentOperationStatus` 与 `currentSummary` 始终反映 `currentOperationId` 指向的当前批实时状态；没有当前 operation 时为 `null`。列表接口使用这两个字段展示当前批实时进度。
- 批次不存在返回 `404 NOT_FOUND`。

### 执行与恢复约定

- live 注册商写入按每域名 2 秒保守节流，Mock 为 15ms；间隔不是注册商承诺的配额。
- 限流或认证失败在首个错误域名后立即停止当前批，剩余未执行域名标记为 `skipped`；批次归档后暂停，`继续剩余批次` 从下一批开始，未成功项通过新批次重试。
- 关闭页面后当前 operation 继续在服务端执行，但不会自动开始下一批；剩余批次需回到详情页调用 `advance`。当前 operation 已终态但未 `advance` 时，批次仍为 `running`，列表通过 `currentOperationStatus` 表明它正在等待打开详情页继续。
- 进程重启时先恢复中断的 operation，再把对应 `running` 批次归档并置为 `paused`（`interrupted`）。
- 批次历史默认保留，不自动清理。

## 注册局 WHOIS/RDAP 查询

完整设计与判定规则见 [域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[注册局查询并发状态与查询历史设计](whois-history-concurrency.md)与 [注册局基本信息兜底与对比设计](registry-domain-fallback.md)。所有端点沿用全局认证与 CSRF 校验；`POST` 与 `DELETE` 需要 `X-CSRF-Token`。单域名完整查询结果与 1 小时结果缓存只保存在服务端内存；域名详情路由另将任意本地域名的确定性结果以完整归一化公开快照写入 SQLite `registry_domain_cache`（不含 `raw`、`cached` 或完整联系人，`status` 仅 `registered` / `not_registered`；旧 `registry_nameserver_cache` 仅保留只读回退）；批量任务同时写入内存当前槽位与本地 SQLite 查询历史（`whois_jobs` / `whois_job_items`），服务重启后内存任务丢失但历史可查；历史、内存批量任务项与注册局快照均不保存 `raw` 原始响应和完整联系人对象。工具页 `POST /whois/lookup` 不写入域名快照。

### `POST /whois/lookup`

工具页任意单域名查询。请求体 `{ "domain": "example.com", "refresh": false }`，`domain` 为 1–300 字符字符串、`refresh` 可省略并默认 `false`，请求体严格校验；缺失或空白 `domain` 返回 `400 VALIDATION_ERROR`。非空无效域名返回 `200` 与 `status: "invalid"` 且不发起网络查询；成功结果包含完整公开字段、`attempts` 与 `raw`，`refresh: true` 绕过内存缓存强制联网。单域名查询不写入查询历史。

### `POST /domains/:id/whois`

同步查询域名详情抽屉当前域名，请求体可选 `{ "refresh": false }`；`refresh: true` 绕过内存缓存强制联网并忽略自动补齐冷却。域名不存在返回 `404 NOT_FOUND`；其余查询结果(包括失败、超时和无效)返回 `200` `WhoisLookupResult`，由 `status` 表达结论，包含 `raw` 原始响应对象或 `null`。对任意本地域名，当结果为确定性结论（`registered` 或 `not_registered`）时，服务端同步写入/覆盖完整公开快照 `registry_domain_cache` 并去掉 `raw`/`cached`（详情响应仍保留实时 `raw`）；失败/超时/无效不覆盖旧快照，仅记录尝试时间与错误码，快照写入失败只记录服务端警告、不影响本次 WHOIS 响应返回。

### `POST /whois/jobs`

请求体 `{ "domains": ["example.com", "https://www.example.org/path"] }`，1–500 个字符串条目；服务端忽略空白行、归一化为可注册域名并去重，无效非空行保留为 `invalid` 项。全部为空白或超过上限返回 `400 VALIDATION_ERROR`；已有运行中任务返回 `409 WHOIS_JOB_ACTIVE` 且 `details.jobId` 为当前任务 ID；成功返回 `202 WhoisJob`（`concurrency` 为创建时读取的 `whois.concurrency`）并替换内存中的最近一次已完成任务，同时写入历史记录。任务运行中修改设置不影响当前任务。

### `GET /whois/jobs/current`

返回 `{ "job": WhoisJob | null }`：运行中任务或最近一次已完成任务；进程重启后为 `null`（历史仍通过 `/whois/history` 查询）。

### `GET /whois/jobs/:id`

返回当前或最近一次内存任务快照；不存在、已被替换或服务重启丢失时返回 `404 NOT_FOUND`。历史记录使用 `GET /whois/history/:id`。

### `POST /whois/jobs/:id/retry`

请求体可省略、为 `{}` 或 `{ "domains": [...] }`（1–500 个去重/非空字符串，每项 1–300 字符，trim 后严格校验）；省略 `domains` 时仅将全部 `failed` 与 `timeout` 项重置为 `queued`、清空其 `startedAt` 并绕过缓存重新查询。提供 `domains` 时只处理所列域名：任一域不属于当前任务返回 `400 VALIDATION_ERROR`；任一域存在但不是 `failed`/`timeout` 返回 `409 NO_RETRYABLE_ITEMS`（“仅失败或超时的域名可以重试。”）且不修改任何项；全部合法时仅重置这些项并返回 `202 WhoisJob`。所有成功重试沿用任务创建时的 `concurrency`，任务运行中返回 `409 WHOIS_JOB_RUNNING`，没有可重试项返回 `409 NO_RETRYABLE_ITEMS`，并同步更新历史记录。

### `GET /whois/jobs/:id/export.csv`

可选重复查询参数 `domain`（`?domain=a.com&domain=b.com`，1–500 个 trim 后 1–300 字符，空项/重复项归一，严格拒绝未知查询参数）；提供时任一域不属于当前任务返回 `400 VALIDATION_ERROR`，合法时仅导出所列域名并按任务 `items` 原始顺序输出；省略或归一为空时导出全部任务结果。任务运行中返回 `409 WHOIS_JOB_RUNNING`；完成后导出 `text/csv; charset=utf-8`(带 UTF-8 BOM)，文件名 `domain-dashboard_whois_YYYY-MM-DD_HHmm.csv`。列含域名、状态、来源、顶级域、注册局、经销商、注册商、IANA ID、注册商网站/邮箱/电话/地址、状态码与状态说明、注册/更新/到期/删除时间、转移锁、名称服务器与 IP、DNSSEC 与 DS 记录、隐私、滥用邮箱、WHOIS 服务器、RDAP 服务器、查询尝试路径摘要、错误码、错误说明、警告、查询时间、耗时与缓存标记，不含原始响应；外部文本做 CSV 转义与公式注入防护。

### `GET /whois/history`

分页查询历史摘要。查询参数：`page`（整数 `>= 1`，默认 `1`）、`pageSize`（整数 `1–100`，默认 `20`）、`status`（可选：`running` / `completed` / `interrupted`）、`q`（可选字符串，最长 200，匹配任务 ID 或任一域名，大小写不敏感且 `%`、`_`、`\` 按字面量处理）。按 `createdAt DESC, id DESC` 排序，返回 `WhoisHistoryListResponse`：

```json
{
  "items": [
    {
      "id": "uuid",
      "status": "completed",
      "concurrency": 4,
      "createdAt": "2026-12-20T08:00:00.000Z",
      "startedAt": "2026-12-20T08:00:00.000Z",
      "finishedAt": "2026-12-20T08:00:12.000Z",
      "summary": {
        "total": 12,
        "completed": 12,
        "queued": 0,
        "running": 0,
        "registered": 10,
        "notRegistered": 0,
        "invalid": 1,
        "timeout": 1,
        "failed": 0,
        "cached": 0
      }
    }
  ],
  "page": 1,
  "pageSize": 50,
  "total": 1
}
```

非法 `page`、`pageSize`、`status`、`q` 或未知查询参数返回 `400 VALIDATION_ERROR`；响应带 `Cache-Control: no-store`。

### `GET /whois/history/selection`

按当前搜索/状态筛选返回全部匹配历史任务 ID 的跨页选择快照（只读，不接受分页参数）。查询参数为严格对象：`q`（可选，trim 后最长 200，匹配任务 ID 或任一域名，大小写不敏感且 `%`、`_`、`\` 按字面量处理）、`status`（可选：`running` / `completed` / `interrupted`）；与 `GET /whois/history` 同筛选语义与 `createdAt DESC, id DESC` 排序。响应 `{ "ids": string[], "total": number }`（`total === ids.length`，不受每页最多 100 条限制），`Cache-Control: no-store`。传入 `page`、`pageSize` 或其他未知字段、非法 `status`/`q` 返回 `400 VALIDATION_ERROR`；认证与其他 `GET` 路由一致。

```json
{
  "ids": ["uuid-1", "uuid-2"],
  "total": 2
}
```

### `POST /whois/history/selection/resolve`

按当前标签页已存的历史任务 ID 解析仍存在的记录，用于刷新后的选择恢复校验（只读本地历史，不修改记录、不删除运行中任务、不访问网络）。需要 `X-CSRF-Token`；请求体为严格对象 `{ "ids": string[] }`（每项 trim 后 1–80 字符、至少 1 项，不设人工条数上限，受服务端 1 MiB JSON 请求体边界约束；重复 ID 去重）：

```json
{ "ids": ["uuid-1", "missing-id", "uuid-1"] }
```

响应复用 `WhoisHistorySelectionResponse`：`{ "ids": string[], "total": number }`；仅返回本地存在的任务 ID，保留去重后的请求顺序并跳过缺失项，`total === ids.length`，全部缺失时返回 `{ "ids": [], "total": 0 }`；响应带 `Cache-Control: no-store`；未知字段、空数组或非法 ID 返回 `400 VALIDATION_ERROR`；未认证返回 `401`，缺少/非法 CSRF 返回 `403 CSRF_INVALID`。

### `GET /whois/history/:id`

返回历史任务 `WhoisJob`（`items` 按输入顺序，含 `startedAt` 与结构化公开字段，不含 `raw`）；`status` 可为 `running`、`completed` 或 `interrupted`。不存在或已删除返回 `404 NOT_FOUND`；响应带 `Cache-Control: no-store`。

### `DELETE /whois/history/:id`

删除单条历史任务与逐域名明细，返回 `200 { "deleted": 1 }`；记录不存在返回 `404 NOT_FOUND`；记录仍为 `running` 返回 `409 WHOIS_JOB_RUNNING`（`details.jobId`）。

### `POST /whois/history/delete-batch`

请求体 `{ "ids": ["uuid", "..."] }`，1–500 个非空字符串 ID；存在任一 `running` 记录返回 `409 WHOIS_JOB_RUNNING` 且不删除任何记录；成功返回 `{ "deleted": N }`，不存在的 ID 忽略并按实际删除条数计数；非法请求体返回 `400 VALIDATION_ERROR`。

### `POST /whois/history/clear-all`

请求体可省略或为 `{}`；存在任一 `running` 记录返回 `409 WHOIS_JOB_RUNNING`（`details.jobId`）且不删除任何记录；成功删除全部历史任务与明细并返回 `{ "deleted": N }`；非空对象或未知字段返回 `400 VALIDATION_ERROR`。

### `GET /whois/history/:id/export.csv`

支持与 `/whois/jobs/:id/export.csv` 相同的可选重复 `domain` 查询参数（提供时按任务原始顺序导出所选子集，缺省或空导出全部，未知域 `400 VALIDATION_ERROR`，未知查询参数 `400 VALIDATION_ERROR`）；列、UTF-8 BOM、公式注入防护、`Content-Type` 与文件名 `domain-dashboard_whois_YYYY-MM-DD_HHmm.csv` 与 `/whois/jobs/:id/export.csv` 一致；不存在返回 `404 NOT_FOUND`；任务仍为 `running` 返回 `409 WHOIS_JOB_RUNNING`。

### `WhoisLookupResult` 与 `WhoisBatchItem`

```ts
type WhoisTerminalStatus = "registered" | "not_registered" | "invalid" | "timeout" | "failed";
type WhoisItemStatus = "queued" | "running" | WhoisTerminalStatus;
type WhoisSource = "rdap" | "whois";
type WhoisHoldStatus = "clientHold" | "serverHold";

interface WhoisStatusDetail {
  status: string;
  description: string | null;
  raw: string | null;
}

interface WhoisDsRecord {
  keyTag: number | null;
  algorithm: number | null;
  digestType: number | null;
  digest: string | null;
}

interface WhoisNameserverDetail {
  host: string;
  ipv4: string[];
  ipv6: string[];
}

interface WhoisAttempt {
  phase: "rdap_bootstrap" | "rdap" | "rdap_link" | "iana" | "whois";
  server: string;
  ok: boolean;
  durationMs: number;
  errorCode: string | null;
  error: string | null;
  stage: "connect" | "read" | null;
  partial: boolean;
}

interface WhoisLookupResult {
  domain: string;
  status: WhoisTerminalStatus;
  source: WhoisSource | null;
  tld: string | null;
  unicodeName: string | null;
  punycodeName: string | null;
  registry: string | null;
  reseller: string | null;
  registrar: string | null;
  registrarIanaId: string | null;
  registrarUrl: string | null;
  registrarEmail: string | null;
  registrarPhone: string | null;
  registrarAddress: string | null;
  statuses: string[];
  statusDetails: WhoisStatusDetail[];
  holdStatuses: WhoisHoldStatus[];
  createdAt: string | null;
  updatedAt: string | null;
  expiresAt: string | null;
  deletionDate: string | null;
  transferLock: boolean | null;
  nameservers: string[];
  nameserverDetails: WhoisNameserverDetail[];
  dnssec: boolean | null;
  dsRecords: WhoisDsRecord[];
  privacyEnabled: boolean | null;
  abuseEmail: string | null;
  whoisServer: string | null;
  rdapServers: string[];
  attempts: WhoisAttempt[];
  errorCode: string | null;
  errorMessage: string | null;
  warnings: string[];
  fetchedAt: string;
  durationMs: number;
  cached: boolean;
  raw: { format: "rdap_json" | "whois_text"; text: string } | null;
}

type WhoisJobStatus = "running" | "completed" | "interrupted";

interface WhoisBatchItem extends Omit<WhoisLookupResult, "status" | "raw"> {
  status: WhoisItemStatus;
  startedAt: string | null;
  raw?: never;
}

interface WhoisJob {
  id: string;
  status: WhoisJobStatus;
  concurrency: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  summary: {
    total: number;
    completed: number;
    queued: number;
    running: number;
    registered: number;
    notRegistered: number;
    invalid: number;
    timeout: number;
    failed: number;
    cached: number;
  };
  items: WhoisBatchItem[];
}

interface WhoisHistorySummary {
  id: string;
  status: WhoisJobStatus;
  concurrency: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  summary: WhoisJob["summary"];
}

interface WhoisHistoryListResponse {
  items: WhoisHistorySummary[];
  page: number;
  pageSize: number;
  total: number;
}
```

- `WhoisBatchItem` 只包含查询字段（`raw` 被剥离），`status` 扩展为 `WhoisItemStatus`；`startedAt` 在项进入 `running` 时写入，排队与无效项为 `null`，`fetchedAt` 在排队或查询中为 `null`。在线内存任务与历史记录项都返回该结构。
- 历史记录保存于 `whois_jobs` 与 `whois_job_items` 两张表：创建任务时写入全部项，项进入 `running` 与终态时逐项更新并同步任务汇总，任务完成时更新 `status = completed` 与 `finishedAt`；任务运行中修改 `whois.concurrency` 不影响当前任务或重试。
- 服务启动时把遗留 `status = running` 的历史任务置为 `interrupted` 并写入 `finishedAt`，其中未完成项（`queued` / `running`）改为 `failed`、`errorCode = "INTERRUPTED"`、`errorMessage = "服务重启导致任务中断，未完成该域名查询。"`、`fetchedAt = null`，已完成项与结果保持不变；汇总按恢复后的项重新计算。
- 只有 `registered` 与 `not_registered` 会进入 1 小时内存缓存(最多 1000 条，LRU 淘汰)；`invalid`、`timeout`、`failed` 不缓存。历史记录不作为查询缓存来源（重启后不回填缓存）。
- 仅当查询返回 `ok: true` 且 `isRegistered: false` 时判定 `not_registered`；超时、限流、拒绝访问、无可用服务、空响应或无法解析均归为 `failed` 或 `timeout`。
- 不返回完整联系人对象或 RDAP 脱敏明细；`abuseEmail` 仅取滥用联系人或注册商邮箱回退，注册商网站/邮箱/电话/地址属于注册商公开信息。历史记录同样不保存 `raw` 原始响应。

## 系统生命周期

### `POST /system/lifecycle`

要求登录会话与 `X-CSRF-Token`。仅在宿主开启生命周期控制、服务仅监听回环地址且当前请求来自回环地址、`Host` 头部为回环主机名时可用；局域网或非回环请求返回 `403 LIFECYCLE_LOCAL_ONLY`。完整设计见 [应用运行形态与生命周期控制](app-lifecycle.md)。

请求：

```json
{
  "action": "stop",
  "force": false
}
```

- `action`：`stop` 或 `restart`；`restart` 需要 `DD_LIFECYCLE_CONTROL=managed`，否则返回 `409 LIFECYCLE_RESTART_UNSUPPORTED`。
- `force`：可选布尔值。存在 `running` 同步任务、`pending`/`running` 名称服务器批次或 `queued`/`running` 的 `nameservers.update` 操作时，未传 `force: true` 返回 `409 LIFECYCLE_BUSY`，`details` 为 `{ activeSyncRun, activeBatches, runningOperations }`；显式强制后继续关闭。
- 未知字段返回 `400 VALIDATION_ERROR`；已接受停止/重启后再次请求返回 `409 LIFECYCLE_IN_PROGRESS`。

成功响应 `202`，带 `Connection: close`，在响应完成后调度优雅关闭：

```json
{
  "accepted": true,
  "action": "stop"
}
```

正常停止退出码为 `0`；`action=restart` 清理运行记录与实例锁后退出码为 `75`，由宿主 supervisor 识别并重新拉起。关闭超时为 5 秒；超时后仍执行清理并退出。Electron 主进程通过 Node IPC 控制消息请求服务关闭，不开放 HTTP 生命周期接口。

### `POST /system/ops/shutdown`

供 `pnpm ops stop/restart` 在当前机器上安全停止服务，独立于 `DD_LIFECYCLE_CONTROL` 与 `DD_APP_SHELL`，不提供浏览器/局域网入口，也不返回任何令牌。服务监听成功后生成随机令牌并与 PID 写入数据目录 `ops-control.json`（权限 0600，正常退出清理）；`ops` 从该文件读取令牌后调用本接口。

请求头必须携带 `X-Ops-Token`（与进程内令牌常量时间比较），且请求必须来自本机：远端地址为回环地址或等于连接本地地址，`Host` 主机名为回环或连接本地地址；不要求浏览器会话与 CSRF，不开放 CORS。请求体严格为：

```json
{
  "force": false
}
```

- `force` 可选布尔值；存在运行中任务时未传 `force: true` 返回 `409 OPS_BUSY`，`details` 与 `LifecycleBusyDetails` 相同（`{ activeSyncRun, activeBatches, runningOperations }`）；带 `force: true` 时记录警告后继续关闭。
- 缺少或无效令牌返回 `401 OPS_AUTH_REQUIRED`；非本机来源或 `Host` 不匹配返回 `403 OPS_LOCAL_ONLY`；非法请求体返回 `400 VALIDATION_ERROR`；重复关闭返回 `409 OPS_IN_PROGRESS`。所有响应带 `Cache-Control: no-store`。
- 成功响应 `202`、`Connection: close`，响应完成后触发与 `SIGINT`/`SIGTERM` 共用的幂等优雅关闭（关闭 Fastify 与 SQLite 后以退出码 `0` 退出）：

```json
{
  "accepted": true
}
```

本地控制令牌会进入请求头，但不会出现在日志、健康接口、状态输出或错误响应中。实现细节与旧版本回退边界见 [本地 WebUI 运维体验与命令行控制](local-ops-experience.md)。

## 健康检查

### `GET /health`

无需登录。响应：

```json
{
  "status": "ok",
  "service": "domain-dashboard",
  "version": "0.2.1",
  "database": "ok",
  "uptimeSeconds": 1234,
  "startedAt": "2026-12-17T10:00:00.000Z",
  "buildChanged": false,
  "webBuildId": "m5x8k2-a1b2c3d4"
}
```

`service` 固定为 `domain-dashboard`。`startedAt` 是服务启动 ISO 时间，与数据目录 `runtime-port.json` 的 `startedAt` 一致；`buildChanged` 在 `apps/server/dist` 下任一构建文件 mtime 晚于 `startedAt` 时为 `true`，只表示构建产物已更新、当前进程仍运行旧代码，不包含 IP、路径、令牌或配置细节。`webBuildId` 是当前 `staticRoot/index.html` 中 `<meta name="web-build-id">` 的不透明构建标识；文件缺失或旧构建没有该 meta 时为 `null`，用于页面判断自身是否落后于服务器当前前端构建，不包含 IP、路径、令牌或配置细节。`pnpm ops` 与 Windows 启动器只有在校验到 `service` 标识且 `status`、`database` 均为 `ok` 时，才把该地址视为本服务实例；其他项目占用首选端口时不会被误判为“服务已运行”，而是按端口自动退避启动。

## 幂等与并发

- `Idempotency-Key` 与 `operations.idempotency_key` 唯一约束绑定；重复键返回原 operation。
- 同一预览只能消费一次；重复 apply 返回 `409 PREVIEW_CONSUMED`，除非是同一幂等键重放。
- 写操作串行化到账号级；Mock Provider 串行执行，真实接入按账号限流。
- 进程重启时，`running` 的 operation 标记为 `interrupted`；已完成的 item 不重复执行。
- 客户端防重入，但服务端不能依赖客户端。

## 契约冻结与变更

- 本契约冻结后，前端与后端分别实现；字段或状态变更必须同步更新 Zod schema、本文、OpenAPI 和测试。
- 新增字段优先保持兼容；删除或改义需要版本升级或迁移说明。
- Mock Provider 的行为必须符合契约，不得用前端特判掩盖后端差异。
- 未执行的真实注册商行为（限流、错误码、字段）在接入时补充 fixture 与契约测试，不把 Mock 通过写成真实通过。
