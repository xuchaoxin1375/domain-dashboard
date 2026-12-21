# DNSSEC 控制与 NS 变更防护

- 状态：Accepted（2026-12-21 用户确认按设计实现；已实现并通过自动化、隔离实例浏览器走查与实际入口重启验证；用户已验收通过并提交 `3059701`；真实 OpenProvider 写入待用户授权测试域名验证）
- 日期：2026-12-21
- 关联：[SPEC-0023](../specs/0023-dnssec-control.md)、[OpenProvider 真实接入](openprovider-live.md)、[名称服务器批量执行与服务端批次历史](nameserver-batch-execution.md)、[API 契约](api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[DESIGN.md](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)

## 目标

把域名接入 Cloudflare（新增 Zone 并切换名称服务器）时，如果注册商侧启用了 DNSSEC，注册局仍保留 DS 记录，会导致校验失败与解析中断。本功能在本地控制台补齐最小必要的 DNSSEC 控制：

- 在域名详情展示 DNSSEC 状态（开启 / 关闭 / 未知），并说明数据来源与限制。
- OpenProvider 可写真实账号可在域名详情中单域名关闭 DNSSEC：确认、写入、回读、更新本地缓存并记录操作审计。
- 名称服务器变更预览（详情抽屉与批量向导共用）识别 DNSSEC 风险，展示警告并在提交前要求显式额外确认；服务端校验确认码，不能只靠前端禁用按钮。
- 名称服务器预览对无法通过注册商 API 确认 DNSSEC 状态的域名提示未知风险；对最近 24 小时内通过本面板成功关闭过 DNSSEC 的域名提示 DS 缓存等待风险。

## 非目标

- 不实现重新开启或编辑 DNSSEC（不提交 DNSKEY、不修改 DS 摘要）；不接入 Cloudflare API 获取 DNSSEC 密钥。
- 不接入 OpenProvider 以外的注册商 DNSSEC 读写；其他注册商仅显示“未知”并说明 API 不支持。NameSilo 的 DS 记录 API、Wix 的只读字段本轮不接入。
- 不提供批量关闭 DNSSEC，不把“关闭 DNSSEC”和“切换名称服务器”合并成一个自动操作；关闭后需由用户等待 DS 缓存过期并另行确认 NS 变更。
- 不在域名列表新增 DNSSEC 列，不修改表格列配置、导出列或统计口径；不修改 WHOIS/RDAP 工具页与域名详情中的“注册局数据”区块。
- 不自动轮询注册局 DS 状态或在写入后等待 24 小时；不修改 OpenProvider 现有的 NS 写入、同步任务、账号能力与凭据模型。
- 不新增数据库表或迁移；不实现 DNSSEC 操作历史独立页面，仅在域名详情“最近操作”展示。

## 已确认范围

2026-12-21 用户确认：

- 控制范围：查看 + 关闭 + 警告（不做重新开启）。
- NS 变更门禁：警告并额外确认。
- 注册商范围：仅 OpenProvider。

## 已核对事实与边界

- Cloudflare 要求接入已有域名时先在注册商处关闭 DNSSEC；移除 DS 后需等待父区 DS TTL 过期（常见 24–48 小时，可用 `dig DS <domain>` 确认）再切换 NS，否则递归解析器可能继续返回 SERVFAIL。来源：[Cloudflare DNSSEC 文档](https://developers.cloudflare.com/dns/dnssec/)。
- OpenProvider v1 域名接口：
  - 列表 `GET /v1/domains` 与详情 `GET /v1/domains/{id}` 返回 `is_dnssec_enabled`、`dnssec`（`signedDelegation` / `unsigned`）与 `dnssec_keys[]`（`protocol`、`flags`、`alg`、`pub_key`、`readonly`）。
  - 更新 `PUT /v1/domains/{id}` 接受 `is_dnssec_enabled` 与 `dnssec_keys`。使用自带 NS 时以 DNSKEY（`dnssec_keys`）管理，OpenProvider 负责推导并写入注册局 DS。官方说明关闭 DNSSEC 会自动移除注册局 DNSKEY，并建议切换至非 OpenProvider NS 前等待 24 小时。来源：[OpenProvider DNSSEC 更新与转移](https://openprovider.help/books/dns/page/dnssec-updates-and-transfers)、[第三方 DNS 的 DNSSEC 管理](https://openprovider.help/books/dns/page/how-to-manage-dnssec-for-domains-that-are-pointed-to-third-party-dns)。
- 当前本地库快照（2026-12-21 只读查询）：OpenProvider 共 4 个账号、218 个域名，其中 1 个账号下 9 个域名为 `isDnssecEnabled=true`、`dnssec="signedDelegation"`，其余 209 个为 `unsigned`；现有同步已把 `dnssec_keys` 保存在 `raw_json`，`flags` 已有 `isDnssecEnabled` 与 `dnssec`。
- 其他注册商公开 API 现状：Spaceship 公开 API 无 DNSSEC 端点；Hostinger Domains Portfolio API 无 DNSSEC 端点；NameSilo 有 DS 记录查询/添加/删除但当前同步未读取且需额外逐域名请求；Wix 仅有读取字段且当前访问受 403 阻塞；Ultahost 无 DNSSEC API。因此本轮只有 OpenProvider 能给出确定状态与关闭能力。
- 未验证项：OpenProvider 关闭 DNSSEC 的精确请求体组合（`is_dnssec_enabled: false` 与 `dnssec_keys: []` 同时提交）尚未用真实域名执行；本面板的 NS 写入本身也未用真实域名验证。注册商写入回读只证明 OpenProvider 侧记录，不代表注册局 DS 立即消失。

## 与注册局查询的关系

本功能涉及两套 DNSSEC 数据来源，用途和限制不同，不能互相替代：

| 数据来源 | 所在位置 | 来源与刷新 | 反映内容 | 用途与边界 |
| --- | --- | --- | --- | --- |
| 注册商侧状态 | 域名详情 DNSSEC 区块（`DomainDetail.dnssec`） | 注册商 API 同步缓存；关闭操作实时读取并回读更新 | OpenProvider 侧 `is_dnssec_enabled` / `dnssec` 字段 | 判断能否关闭与是否可写；NS 风险门禁的输入之一 |
| 注册局公开数据 | `/whois` 注册局查询与域名详情“注册局数据”（按需查询） | RDAP(Registration Data Access Protocol, 注册数据访问协议) 优先、WHOIS 回退；单次结果缓存 1 小时，可强制刷新 | 注册局公开的 DNSSEC 启用标记与 DS(Delegation Signer, 委派签名者) 记录（`dsRecords[]`） | 人工核对 DS 是否仍在；不写入本地 `domains` 表 |

- 关闭 DNSSEC 后，注册商回读只证明 OpenProvider 侧记录已关闭，注册局 DS 移除可能存在延迟；可用注册局查询查看 `dnssec` 与 `dsRecords` 是否仍存在，作为等待 DS 缓存过期期间的核对参考，也可用 `dig DS <domain>` 交叉确认。
- 注册局查询的 `dnssec` 为 `null` 或 `dsRecords` 为空表示本次响应未提供或无法解析，不代表一定是未启用；字段可得性取决于 TLD(Top-Level Domain, 顶级域) 的 RDAP/WHOIS 响应与解析结果，界面缺失时显示 `—`，不会误报为未启用。
- NS 风险门禁当前只基于注册商同步状态、最近 24 小时成功关闭记录与账号类型计算，不自动调用注册局查询或 `dig`；`DNSSEC_STATUS_UNKNOWN`、`DNSSEC_RECENTLY_DISABLED` 仍要求用户人工核对后确认，注册局查询结果不参与服务端 `acknowledgedRiskCodes` 校验。
- 注册局查询的字段、接口与界面见 [域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)。

## 关键决策与替代方案

| 决策 | 选择 | 替代方案与取舍 |
| --- | --- | --- |
| 状态展示位置 | 域名详情新增独立 DNSSEC 区块，状态由 `DomainDetail.dnssec` 提供；`supported` 同时要求 provider 支持且账号为 live，Mock 不展示真实 DNSSEC 控制 | 仅前端读 `flags`：耦合注册商字段；域名表加列：需改动表格协议、列宽验收与导出，超出本轮范围 |
| 关闭操作边界 | 仅 OpenProvider 可写 live 账号、单域名、只关闭；请求前实时读取，写入后回读 | 同时支持开启：OpenProvider 要求 DNSKEY 原始公钥，需 Cloudflare 密钥来源与更多校验；批量关闭：风险更高且每个域名需等待 24 小时，先不做 |
| 写入与幂等 | 同步接口 `POST /domains/:id/dnssec/disable`，要求 `Idempotency-Key`；复用 `operations`/`operation_items` 记录；启动恢复把遗留记录标为 `interrupted`/`unknown` | 复用 NS 预览/批次异步流水线：单域名无需批次与 2 秒节流，且现有 `operationSchema` 强绑定 NS 字段；新增独立数据表：本轮不需要 |
| 失败语义 | PUT 被注册商拒绝 → `failed`；回读失败或回读仍为开启 → `unknown` 且不更新本地为关闭；PUT 网络超时/不可用 → `unknown`；读取前已关闭 → `succeeded, changed=false` | 回读失败标 `failed` 会掩盖“写入可能已生效”；把 PUT 超时标 `failed` 会诱导重复写入 |
| NS 风险范围 | 仅 live 账号参与：除已启用 OpenProvider 外，把其他 live 注册商/数据缺失也标为 `DNSSEC_STATUS_UNKNOWN`，与启用风险一样需要额外确认；最近 24 小时成功关闭记录标为 `DNSSEC_RECENTLY_DISABLED`；Mock 账号不产生 DNSSEC 风险 | 仅对 `DNSSEC_ENABLED` 警告：占比最大的 Spaceship 等注册商无法通过 API 查状态，会漏掉用户最担心的隐藏风险；最近关闭不提示：用户关闭后立刻切 NS 仍可能受 DS 缓存影响；Mock 只是本地演示数据，提示真实 DNSSEC 风险没有意义 |
| 确认持久化 | 预览/计划返回风险码；`apply` 与批次创建请求新增 `acknowledgedRiskCodes`，服务端校验必需码，缺失返回 `409 DNSSEC_ACK_REQUIRED`；批次后续批次沿用创建时授权 | 只在前端禁用按钮：可被直接 API 调用绕过；每批执行都重新确认：批次运行中断流且现有批次模型无交互确认位 |
| 界面形态 | 在既有域名详情抽屉的 DNSSEC 区块内联确认，不叠加弹窗；NS 确认处新增必选复选框；确认按钮使用次按钮避免与抽屉底部 NS 主操作争夺主按钮 | 抽屉上叠 `Dialog` 冲突于既有“不叠弹窗”与原生 `<dialog>` 嵌套体验；新增独立页面超出局部操作范围 |

当前仓库没有 Cloudflare 账号/Zone 接入；本设计只处理注册商侧 DNSSEC 状态与控制。

## 机制图

### 关闭 DNSSEC 与回读

```mermaid
sequenceDiagram
  actor U as 用户
  participant W as 域名详情抽屉
  participant A as 服务端 API / DnssecService
  participant OP as OpenProvider API
  participant DB as SQLite

  U->>W: 点击“关闭 DNSSEC…”
  W->>U: 内联确认（影响、DS 等待期、不修改 NS）
  U->>W: 确认关闭
  W->>A: POST /api/v1/domains/{id}/dnssec/disable (Idempotency-Key, confirmed:true)
  A->>DB: 校验幂等键、域名、账号权限与 provider 能力；创建 operation(running)
  A->>OP: GET /v1/domains/{id} 实时读取状态
  alt 实时状态已关闭
    A->>DB: 更新本地 flags/raw 为 disabled；operation succeeded，changed=false
  else 已启用或未知
    A->>OP: PUT /v1/domains/{id} { is_dnssec_enabled:false, dnssec_keys:[] }
    alt PUT 被拒绝（认证/业务/限流）
      A->>DB: operation failed，记录 provider 错误；本地状态不变
    else PUT 成功或网络结果不确定
      A->>OP: GET /v1/domains/{id} 回读
      alt 回读为关闭
        A->>DB: 更新本地 flags/raw；operation succeeded，changed=true
      else 回读失败、仍开启或 PUT 网络不确定
        A->>DB: operation failed + item unknown，记录 READBACK_UNVERIFIED / READBACK_MISMATCH / PROVIDER_UNAVAILABLE；本地不标记关闭
      end
    end
  end
  A-->>W: 200 DnssecDisableResult
  W->>U: 成功并提示等待 DS 过期 / 未确认请后台核对 / 失败可重试
```

### NS 风险生成与确认校验

```mermaid
flowchart TD
  P["POST /nameservers/preview 或 /nameservers/plan 或 /nameservers/batches"] --> B["buildPreview 逐域名计算"]
  B --> M{"是否 live 账号"}
  M -- 否（Mock） --> N["不产生 DNSSEC 风险"]
  M -- 是 --> S{"provider 是否支持 DNSSEC 读取"}
  S -- 否 --> U["DNSSEC_STATUS_UNKNOWN"]
  S -- 是 --> R{"flags 解析状态"}
  R -- enabled --> E["DNSSEC_ENABLED"]
  R -- disabled --> D["无启用风险"]
  R -- 未知或字段冲突 --> U2["DNSSEC_STATUS_UNKNOWN"]
  E --> Q["汇总为 preview.risks 与 item.riskCodes"]
  U --> Q
  U2 --> Q
  D --> Q
  B --> H{"最近 24 小时是否有成功关闭操作且当前非 enabled"}
  H -- 是 --> RD["DNSSEC_RECENTLY_DISABLED"] --> Q
  H -- 否 --> Q
  Q --> V["前端展示风险与额外确认复选框"]
  V --> ACK{"apply / 批次创建是否携带全部必需风险码"}
  ACK -- 否 --> ERR["409 DNSSEC_ACK_REQUIRED + details.riskCodes"]
  ACK -- 是 --> OK["创建 operation / 批次；批次后续批沿用创建时授权"]
```

## 数据模型与 API 契约

共享包新增 `packages/shared/src/dnssec.ts`（由 `index.ts` 导出）：

```ts
export const DOMAIN_DNSSEC_STATUSES = ["enabled", "disabled", "unknown"] as const;
export type DomainDnssecStatus = (typeof DOMAIN_DNSSEC_STATUSES)[number];

export const PROVIDER_DNSSEC_SUPPORTED: Record<ProviderId, boolean> = {
  spaceship: false,
  hostinger: false,
  openprovider: true,
  namesilo: false,
  wix: false,
  ultahost: false,
  westcn: false,
  truehost: false,
};

export const DNSSEC_RISK_CODES = [
  "DNSSEC_ENABLED",
  "DNSSEC_STATUS_UNKNOWN",
  "DNSSEC_RECENTLY_DISABLED",
] as const;
export const DNSSEC_DS_COOLDOWN_MS = 24 * 60 * 60 * 1000;
```

- `resolveDomainDnssecStatus(provider, flags)`：
  - 非支持 provider 返回 `unknown`。
  - OpenProvider：`isDnssecEnabled === true` 或 `dnssec === "signedDelegation"` 返回 `enabled`；`isDnssecEnabled === false` 且 `dnssec` 为 `"unsigned"`、`null` 或缺省返回 `disabled`；字段冲突或缺失返回 `unknown`（冲突时保守地视为 `enabled` 以触发更明确风险）。
- 为兼容缺少字段的数据，OpenProvider 映射器将 `isDnssecEnabled` 改为保留 `boolean | null`，`dnssec` 保留 `string | null`，不再用 `Boolean(undefined)` 伪造关闭。
- `DomainDetail` 新增：

```ts
interface DomainDnssecInfo {
  status: "enabled" | "disabled" | "unknown";
  supported: boolean;   // PROVIDER_DNSSEC_SUPPORTED[provider] && accountKind === "live"
  canDisable: boolean;  // supported && status === "enabled" && accountMode === "read_write"
}
```

- `DomainSummary`、列表、导出与 `flags` 结构保持兼容；`recentOperations[].action` 扩为 `"nameservers.update" | "dnssec.disable"`，`getDomainDetail` 改为读取 `operations.action` 实际值。
- Provider 适配器接口新增可选方法 `readDnssec(ctx, domain)` 与 `disableDnssec(ctx, domain)`；目前仅 `OpenProviderProvider` 实现，其他适配器不实现，服务端通过能力映射与适配器方法共同校验。
- 新端点 `POST /api/v1/domains/:id/dnssec/disable`：
  - 请求头：`Idempotency-Key`（8–120 字符，沿用现有格式）；请求体：`{ confirmed: true }`；遵循 CSRF。
  - 成功响应 200 `DnssecDisableResult`：

```ts
interface DnssecDisableResult {
  operationId: string;
  status: "succeeded" | "unknown" | "failed" | "interrupted";
  changed: boolean;
  beforeStatus: "enabled" | "disabled" | "unknown";
  readbackStatus: "enabled" | "disabled" | "unknown" | null;
  errorCode: string | null;
  errorMessage: string | null;
}
```

  - 请求前置错误：域不存在 `404 NOT_FOUND`；非 OpenProvider 或 Mock `422 DNSSEC_UNSUPPORTED`；只读账号 `409 INELIGIBLE_DOMAIN`；缺少/非法幂等头或非法 body `400 VALIDATION_ERROR`；同一幂等键用于其他域名或其他 action `409 IDEMPOTENCY_CONFLICT`。这些情况不创建 operation，不调用 OpenProvider 写接口。
  - 同一幂等键重复请求（相同域名）返回已记录结果，不重复调用注册商。
  - 幂等键、domainId、before/after/readback 与逐项状态写入现有 `operations` / `operation_items`（`action = "dnssec.disable"`，`beforeJson`/`afterJson`/`readbackJson` 记录 `dnssec` 状态）；不新增表或迁移。
  - `GET /operations/:id` 保持仅用于 `nameservers.update` 操作；`dnssec.disable` 的结果由本端点同步返回。
- OpenProvider 写入：
  - 先解析域名 ID（优先 `flags.providerId`，缺失时按名称分页查找）。
  - 写入请求体固定为 `{ is_dnssec_enabled: false, dnssec_keys: [] }`；真实执行前需用用户授权测试域名验证 OpenProvider 对自定义 NS 域名的接受语义，若官方要求不同组合则调整并记录到 `provider-api-notes.md`。
  - 回读使用 `GET /v1/domains/{id}`；仅当 `is_dnssec_enabled === false` 且 `dnssec !== "signedDelegation"` 视为已关闭。
  - 回读确认关闭后，更新本地 `flagsJson`（`isDnssecEnabled=false`、`dnssec="unsigned"` 或回读原值）、`rawJson`（`dnssec`、`is_dnssec_enabled`、`dnssec_keys`）与 `detailSyncedAt`；不覆盖其他同步字段。
  - 不记录 DNSKEY 公钥全文或任何凭据到日志；错误信息沿用注册商脱敏错误。
- 明确不自动重试写请求；网络层超时/不可用返回 `unknown`，由用户核对后重新操作。
- 启动恢复 `recoverInterruptedOperations` 同时处理 `dnssec.disable` 的 `running`/`queued` 记录：operation → `interrupted`，item → `unknown`（`INTERRUPTED`），不重放写入。
- 新增共享错误码：`DNSSEC_UNSUPPORTED`（422）、`DNSSEC_ACK_REQUIRED`（409），同步更新 `docs/design/api-contract.md` 错误表与 OpenAPI 快照。

### NS 预览风险与确认字段

在 `buildPreview`（被单域名 preview、批次 plan、批次创建与后续批使用）中新增风险码：

| 风险码 | 触发条件 | 文案要点 |
| --- | --- | --- |
| `DNSSEC_ENABLED` | 支持 DNSSEC 的 provider 且状态解析为 `enabled` | 已启用 DNSSEC；先关闭或完成密钥迁移，等待 DS 缓存过期（常见 24–48 小时）再切 NS |
| `DNSSEC_STATUS_UNKNOWN` | live 账号的 provider 不支持读取，或支持但字段缺失/冲突 | 无法通过注册商 API 确认 DNSSEC 状态；先到注册商后台确认已关闭或完成密钥迁移 |
| `DNSSEC_RECENTLY_DISABLED` | 当前非 `enabled`，且该域名在最近 24 小时内有一条成功（`succeeded`）的 `dnssec.disable` 操作 | 最近关闭过 DNSSEC；注册局/解析器可能仍缓存旧 DS，先用 `dig DS` 或注册局查询确认 DS 已移除 |

- 风险写入现有 `items[].riskCodes` 与 `risks[]` 分组结构，`summary.riskCount` 随分组数增加；不改变 `eligible` 判定，只作为警告与额外确认依据。仅 `account.kind === "live"` 的域名参与 DNSSEC 风险计算；Mock 账号不产生 DNSSEC 风险，保持现有演示与测试行为。
- 单域名 `POST /nameservers/apply` 请求体新增可选 `acknowledgedRiskCodes?: string[]`；服务端从已保存预览的 eligible 项计算必需 DNSSEC 风险码集合，未全部覆盖时返回 `409 DNSSEC_ACK_REQUIRED`，`details.riskCodes` 列出缺少的码，不创建 operation、不消耗预览（或按既有顺序在校验后不消耗，实现时保持一致）。
- 批次创建 `POST /nameservers/batches` 请求体新增同样的可选 `acknowledgedRiskCodes`；`createBatchRun` 基于当前重新计算的 plan 对 eligible 项校验必需码，缺失返回 `409 DNSSEC_ACK_REQUIRED`，不创建批次。
- 批次后续批次在 `startNextBatch` 内部创建预览并调用 `applyPreview` 时，传递该预览包含的 DNSSEC 风险码作为创建时授权的延续；批次运行中不再弹确认。
- 旧请求体省略 `acknowledgedRiskCodes` 时：无 DNSSEC 风险的变更保持兼容；存在 DNSSEC 风险时返回 `409 DNSSEC_ACK_REQUIRED`，旧页面刷新后可继续。

## 界面设计

### 域名详情抽屉 DNSSEC 区块

在“关键信息”之后、“名称服务器”之前新增 `drawer-section`，标题“DNSSEC”：

- OpenProvider 真实域名：
  - 显示状态“开启 / 关闭 / 未知”及说明“来自注册商最近同步（最后同步时间随关键信息展示）”；`enabled` 时说明“启用 DNSSEC 时切换名称服务器（例如迁往 Cloudflare）可能导致解析失败”。
  - `canDisable=true` 时显示次按钮“关闭 DNSSEC…”，点击后在区块内展开确认面板（不叠加弹窗）：
    - 警告列表：将向 OpenProvider 提交关闭 DNSSEC 并移除域名 DNSKEY/注册局 DS；不会修改名称服务器；准备切 Cloudflare 应等待 DS 缓存过期（常见 24–48 小时，可用 `dig DS` 或注册局查询确认）；写入后会回读注册商状态，未确认时会提示核对。
    - 按钮：次按钮“确认关闭 DNSSEC”与“取消”，默认焦点在取消；`disabled` 提交中防重入。
  - `enabled` 但只读账号：保留状态与风险说明，显示可见原因“只读账号不能关闭 DNSSEC”，不渲染可点击按钮。
  - Mock 账号：显示“Mock 账号不支持 DNSSEC 状态读取或关闭”，不渲染可点击按钮。
  - `disabled`：显示已关闭；不提供重新开启入口，说明可在注册商/DNS 服务商控制台开启。
  - `unknown`：显示未知并提示重新同步或到 OpenProvider 控制台核对，不提供写入按钮。
- 非 OpenProvider：显示“未知”，说明当前注册商 API 不返回 DNSSEC 状态，本面板无法读取或关闭，请到注册商后台确认；不显示写入按钮。
- 操作状态与反馈：
  - 提交中：区块内 `role="status"`“正在向 OpenProvider 提交并回读…”；防重入；不改变抽屉底部 NS 编辑按钮。
  - 成功（`changed=true`）：绿色提示“DNSSEC 已关闭并回读确认”，并显示等待 DS 过期提示；失效 `["domain", id]`、`["domains"]` 查询。
  - 成功无变更（`changed=false`）：提示“DNSSEC 已是关闭状态，已更新本地状态”并失效查询。
  - 未确认（`unknown`）：警告提示错误信息与“请到 OpenProvider 后台或重新同步核对，确认前不要切换名称服务器”；本地状态保持原状。
  - 失败（`failed`）：红色内联错误与可行动原因，提供“重试”（新确认/新幂等键）。
  - 切换域名或关闭抽屉重置 DNSSEC 确认与结果状态；取消确认不调用 API。
- 幂等键：进入确认时生成；同一确认会话的传输层失败重试沿用该键，已得到明确结果或重新发起确认时生成新键。

### NS 变更额外确认

- 域名详情抽屉“确认执行”步骤：当预览 `riskCodes`/`risks` 含 DNSSEC 风险码时，在风险列表下方显示必选复选框“我已知晓 DNSSEC 可能导致解析中断的风险，并确认已在注册商/DNS 侧完成关闭或密钥迁移准备”；未勾选时“确认执行”禁用；取消返回修改、重新预览或切换域名时清空；提交时把预览中的 DNSSEC 风险码放入 `acknowledgedRiskCodes`。
- 批量向导“确认执行计划”步骤：当 `plan.items` 中存在 eligible 且带 DNSSEC 风险码的域名时，在现有“我已确认将修改…”复选框之外额外显示上述 DNSSEC 复选确认；未勾选时“创建批次并执行”禁用；提交 `acknowledgedRiskCodes`；重新生成计划时重置未勾选；收到 `DNSSEC_ACK_REQUIRED` 时显示可行动错误并提示返回重新生成计划确认。
- 无 DNSSEC 风险时不显示额外复选框，既有确认流程不变。
- 服务端返回的 `DNSSEC_ACK_REQUIRED` 在既有错误文案工具中增加中文映射；不依赖前端禁用作为唯一防线。

### 最近操作

- 域名详情“最近操作”按 `operations.action` 显示标签：“名称服务器变更” / “关闭 DNSSEC”，状态沿用既有 `OperationStatus` 中文标签与日期展示。
- 不新增操作历史页、筛选或导出。

### 参考实现与复用清单

本改动不新增或修改表格、类表格列表或列宽协议。

- 参考实现：
  - `apps/web/src/components/DomainDrawer.tsx`：现有 `drawer-section`、`alert`/`callout`、NS 内联 `view/edit/confirm/running/done` 状态、风险列表与抽屉底部操作的组织方式。
  - `apps/web/src/pages/NameserverWizardPage.tsx`：`risk-list`、`footer-confirm` 复选框与“确认执行计划”步骤。
  - `apps/web/src/api/queries.ts` / `apps/web/src/api/client.ts`：React Query mutation、CSRF、`Idempotency-Key` 与查询失效模式。
- 复用共享原语：`.drawer-section`、`.alert`、`.callout`、`.check-row`、`.inline-error`、`useToast`、`ProviderBadge`/状态徽标样式、`Icon`；不新增一次性 CSS 或近似表格。
- 与参考实现差异：新增 DNSSEC 状态与内联确认面板；确认按钮使用次按钮避免与底部“保存名称服务器”主按钮冲突；无新增弹窗/路由；向导新增第二个按条件显示的复选框。
- 验收项：1280 视口下抽屉与向导无横向溢出；确认/取消/成功/失败/未确认状态文案、焦点与禁用正确；键盘可完成全部操作；未新增表格、列宽或导出变化。

## 失败与恢复

- 读取实时状态失败：在写入前失败按 `failed` 返回 provider 错误，不发出写入；本地状态不变。
- PUT 被拒绝：`failed`，保留注册商脱敏错误与可重试入口；不自动重试。
- PUT 网络超时/不可用或回读失败/回读仍开启：`unknown`，本地不改为关闭，明确提示到 OpenProvider 控制台核对；用户可重新同步或再次确认（服务端会先实时读取，已关闭则无写入 no-op）。
- 服务进程在操作中退出：启动恢复将 `running`/`queued` 的 `dnssec.disable` 记录置为 `interrupted`/`unknown`，不重放写请求；详情显示已中断，用户重新同步核对。
- 注册局传播延迟：即使回读为关闭，也对用户提示等待 DS 缓存过期，并在 24 小时内通过 `DNSSEC_RECENTLY_DISABLED` 在 NS 预览继续警示。
- 回滚：无数据库迁移与新表，回退代码即可恢复既有行为；已写入注册商侧的 DNSSEC 关闭不会自动恢复，需要用户在 OpenProvider 控制台重新启用（本轮不提供恢复入口）。

## 验证计划

- shared 单测：状态解析（enabled/disabled/unknown/冲突/非支持 provider）、风险码常量、schema 与错误码。
- server 单测/fixture：
  - OpenProvider 适配器读取/关闭请求体、`Idempotency-Key`、回读成功、回读失败、回读仍开启、PUT 拒绝、PUT 超时与域名 ID 回退查找。
  - DNSSEC 服务与路由：权限/能力/只读/404/422/400/409 校验、幂等重放与冲突、成功更新本地 flags/raw、unknown 不更新本地、`recentOperations` 记录与启动恢复、敏感信息不入日志/响应。
  - NS 预览风险：OpenProvider 三态、其他注册商未知、24 小时最近关闭窗口与过期边界、服务端 `acknowledgedRiskCodes` 校验（apply 与批次创建）、批次内部后续批沿用授权。
- web 组件测试：DomainDrawer 状态与操作、确认/取消/成功/失败/未确认/幂等键；NS 额外确认复选框显隐与提交；向导额外确认与 `DNSSEC_ACK_REQUIRED` 文案。
- 契约与构建：更新 `docs/design/api-contract.md`、OpenAPI 快照并运行 `pnpm openapi:generate`；`pnpm check`、`pnpm build` 通过。
- 实际入口：在 `http://127.0.0.1:8765/` 加载最新构建，只读查看 OpenProvider 已启用/关闭域名状态、打开确认面板后取消、触发 NS 预览查看风险与复选框（不提交真实写入）；检查控制台与服务端日志无异常。
- 真实写入验证：必须由用户提供并明确授权的测试域名后执行一次关闭并回读；未提供时该项记录 `NOT_RUN`，不以生产域名代替，fixture 测试不冒充真实验证。

## 已知限制

- OpenProvider 关闭 DNSSEC 的真实写路径与请求体语义尚未实测；`dnssec_keys: []` 与 `is_dnssec_enabled: false` 同时提交的接受情况需在真实测试域名验证。
- 仅能反映注册商侧状态；注册局 DS 与解析器缓存的实际消失时间由 TLD 与缓存决定，本面板不自动检测，只提供提示与 24 小时风险窗口。
- 非 OpenProvider 注册商无法读取状态，统一提示未知并在 NS 变更时要求确认；不提供后台链接或自动查询。
- 批次创建时确认一次，批次进行中若外部更改了 DNSSEC 状态不会重新弹确认。
