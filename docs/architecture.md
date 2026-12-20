## 域名管理面板架构设计

- 状态：Accepted（Phase 0 Mock 实现完成；真实注册商接入待确认）
- 日期：2026-12-13
- 关联决策：[ADR-0001：全 TypeScript 本地域名管理面板技术栈](adr/0001-tech-stack.md)
- 关联调研：[多注册商域名管理面板调研报告](multi-registrar-domain-panel-research.md)
- 工程档位：轻量工具、单人长期自用；按长期应用的最小基线执行，不引入多用户、分布式或 SLO 值班。
- 当前决定：已实现 Phase 0 Mock 面板与 NS 变更闭环；默认仅本机免密，密码模式与局域网访问按需开启；同步任务中心、完整审计页与真实 API 留待后续阶段。

### 目标与非目标

目标：

- 在一个本地 Web 面板中查看五家注册商的域名资产、状态、到期时间与 NS 配置。
- 支持按注册商、账号、标准状态、到期时间、TLD 筛选与统计。
- 支持 NS 查看、批量预览、确认执行、回读校验、审计与恢复。
- 支持上千域名的服务端分页、后台同步与 CSV/XLSX 导出。
- 默认开放写权限；账号可切回只读作为安全阀；写操作仍有预览、确认、逐域名结果与审计记录。

非目标：

- 首版不做注册、续费、转移、删除等涉及真实费用的操作。
- 首版不把 DNS 记录管理混入 NS 委派；DNS 记录放到 P1，并单独建模。
- 不做多用户、团队权限、公网部署、Docker、Redis、消息队列。
- 不做域名抢注、自动续费扣款、自动修复注册局停用状态。
- 不追求完整还原五家注册商后台的所有功能。

### 系统形态

本地单进程：Fastify 同时提供 API 与构建后的 React 单页应用 (SPA, Single Page Application)，数据落在本地 SQLite。默认浏览器只访问 `127.0.0.1:8765`，不经过反向代理；可选局域网模式通过 `0.0.0.0` 绑定，仅用于可信局域网。Windows 还可通过 `apps/desktop` 的 Electron 桌面壳提供独立窗口，由主进程通过 `utilityProcess`（Electron 内置 Node）启动同一服务并加载页面，共用 profile 数据目录与前端构建产物；纯 Web、便携包与源码部署保持独立，见 [Electron Windows 桌面应用设计](design/electron-desktop.md)。

```mermaid
flowchart LR
  B["浏览器<br>React SPA"] --> A["Fastify<br>API + 静态资源"]
  A --> S["领域服务<br>同步 / 统计 / NS 操作"]
  S --> P["注册商适配器<br>Spaceship / 西部 / Hostinger / OpenProvider / Truehost"]
  P --> X["注册商 API"]
  S --> D[("SQLite<br>域名 / 账号 / 审计")]
  S --> J["Croner<br>定时同步"]
```

读法：浏览器只与 Fastify 通信；领域服务持有状态与业务规则；适配器只负责“把某家注册商的 HTTP 行为翻译成统一模型”；SQLite 是唯一本地真源；定时器只触发同步，不直接写数据库。

### 模块划分

| 目录 | 职责 |
|---|---|
| `apps/server` | Fastify 启动、路由、认证、领域服务、注册商适配器、数据库迁移、后台任务 |
| `apps/web` | React 管理面板、表格、表单、NS 变更向导、任务与审计页面 |
| `apps/desktop` | Electron Windows 桌面壳：主进程、preload 桥、`utilityProcess` 服务监管、错误页与本地生命周期 IPC |
| `packages/shared` | Zod 契约、状态枚举、错误码、注册商能力矩阵、前后端共用类型 |
| `docs` | 调研报告、ADR、架构、[Runbook](runbook.md) 与验收记录 |
| `data` | 运行时 SQLite、主密钥、日志与备份；不进入版本库 |

服务端内部按职责分模块，而不是按技术层堆文件：

- `accounts`：账号增删改查、连接测试、只读/可写模式、凭据加解密。
- `providers`：五家适配器与统一接口；每家一个目录，内部可拆分 auth、http、mappers、types。
- `domains`：域名查询、筛选、统计、详情聚合。
- `sync`：列表同步、详情补全、同步任务状态、断点续跑。
- `nameservers`：预览、校验、执行、回读、回滚。
- `operations`：写操作账本、逐域名结果、审计。
- `whois`：RDAP 优先/WHOIS 回退的注册局查询封装、注册局/注册商公开字段映射、IANA Bootstrap 与结果内存缓存、单槽内存批量任务、并发状态（任务创建时读取 `whois.concurrency`）、SQLite 查询历史（`whois_jobs` / `whois_job_items`，保存结构化公开结果但不含 `raw` 与完整联系人）与 CSV 导出；单域名结果与缓存不落库。
- `auth`：免密本地会话与可选密码模式（首次设置、登录、会话、CSRF、登录限流）。
- `jobs`：Croner 调度、进程内任务锁、启动时中断恢复。

### 本地认证边界

默认 `DD_AUTH_MODE=off`：只绑定 `127.0.0.1`，自动建立本地会话，不显示登录或首次设密页；写请求仍校验 CSRF。`DD_AUTH_MODE=password` 恢复首次设密与登录，用于共享机器或用户明确要求。`DD_LAN_ACCESS=1` 绑定 `0.0.0.0`；未显式设置 `DD_AUTH_MODE` 时自动切换密码模式，显式 `off` 会在启动时失败。首次设密只允许从回环地址完成；固定 `HOST` 指向具体非回环接口时不会监听回环，只适用于已设密实例。内置默认与当前部署默认均为仅本机免密；持久切换在停止服务后修改 `.env` 并重启，临时切换使用 `--lan`、`--host`、`--port` 命令行选项，完整模式对照与切换步骤见 [runbook 的运行模式与切换](runbook.md#运行模式与切换)。机制与取舍见[本地认证模式](design/auth-mode.md)与[局域网访问](design/lan-access.md)。

### 数据模型

所有时间以 UTC 存储，展示时转本地时区；所有 ID 使用 UUID 文本；布尔值用整数 0/1；原始响应保留为 JSON 文本，便于回归与排障。

| 表 | 关键字段 | 说明 |
|---|---|---|
| `provider_accounts` | `id`、`provider`、`kind`、`origin`、`label`、`mode`、`credentials_ciphertext`、`capabilities_json`、`status`、`last_checked_at`、`last_list_sync_at`、`last_detail_sync_at` | 一个注册商可有多个账号；`kind` 为 `live` 或 `mock`；`origin` 为 `config` 或 `manual`；`mode` 为 `read_only` 或 `read_write`；凭据只存密文 |
| `domains` | `id`、`account_id`、`name`、`unicode_name`、`tld`、`status_raw`、`status_norm`、`lifecycle`、`expires_at`、`renewal_at`、`auto_renew`、`locked`、`privacy`、`nameservers_json`、`flags_json`、`raw_json`、`last_synced_at`、`detail_synced_at`、`sync_error` | 统一视图 + 原始字段；`detail_synced_at` 为空表示详情待补全 |
| `sync_runs` | `id`、`account_id`、`kind`、`status`、`started_at`、`finished_at`、`counts_json`、`cursor`、`error` | `kind` 为 `list` 或 `detail`；`cursor` 支持断点续跑 |
| `operations` | `id`、`account_id`、`action`、`status`、`before_json`、`after_json`、`idempotency_key`、`request_id`、`created_at`、`finished_at` | 一次批量写操作的账本 |
| `operation_items` | `id`、`operation_id`、`domain_id`、`status`、`before_json`、`after_json`、`error`、`attempts`、`provider_request_id` | 逐域名结果；部分成功必须可见 |
| `sessions` | `id`、`user_id`、`data`、`expires_at` | 会话表；`@fastify/session` 的 SQLite store；退出时删除 |
| `settings` | `key`、`value` | 同步周期、批量上限、通知配置等 |
| `dns_zones` | `id`、`domain_id`、`provider`、`authoritative`、`last_synced_at` | P1；记录当前权威 DNS 托管商 |
| `dns_records` | `id`、`zone_id`、`type`、`name`、`value`、`ttl`、`priority`、`raw_json` | P1；缓存，写操作以 API 为准 |

索引建议：

- `domains(name)` 唯一索引；`domains(account_id, name)` 唯一约束。
- `domains(status_norm)`、`domains(expires_at)`、`domains(provider)`、`domains(tld)` 普通索引。
- `sync_runs(account_id, started_at)`、`operations(created_at)`、`operation_items(operation_id, status)`。
- SQLite 开启 WAL(Write-Ahead Logging, 预写日志) 与 `busy_timeout`；写操作串行化。
- 单域名 WHOIS/RDAP 结果、IANA Bootstrap 与内存结果缓存保存在服务端内存且不创建数据表；批量任务同时写入本地 SQLite `whois_jobs` / `whois_job_items` 查询历史（不保存 `raw` 与完整联系人，不写 `domains` 表），服务重启后历史仍可查看，运行中记录标记为 `interrupted` 并把未完成项记为 `failed(INTERRUPTED)`。设计与状态判定见[域名注册局 WHOIS/RDAP 查询设计](design/whois-lookup.md)、[注册局查询并发状态与查询历史设计](design/whois-history-concurrency.md)与 [API 契约](design/api-contract.md)。

### 状态模型

保留 **原始状态 + 归一化状态 + 来源字段**。原始状态来自注册商，不能丢；归一化状态用于统计与筛选；`unknown` 不并入正常。

| 归一化状态 | 判定建议 | 说明 |
|---|---|---|
| `active` | 未过期、无停用/hold、无待验证阻塞 | 可正常使用 |
| `expiring` | 到期时间在 30/14/7 天内 | 派生状态，不覆盖原始状态 |
| `expired` | 到期时间已过 | 与宽限/赎回可叠加 |
| `grace` | 注册商明确返回宽限期 | Spaceship `grace1/grace2`；Hostinger `is_grace_period`；OpenProvider 隔离期字段 |
| `redemption` | 注册商明确返回赎回期 | Spaceship `redemption`；Hostinger `is_redemption_period`；OpenProvider `restorable_until` |
| `pending_delete` | 注册商返回待删除 | 以原始状态为准 |
| `suspended` | 注册商返回停用/hold | Spaceship `suspensions`；西部 `clienthold`；OpenProvider `is_client_hold_enabled` |
| `pending_verification` | 联系人、实名或邮箱验证未完成 | Spaceship 验证字段；Hostinger 联系人验证；西部实名模板 |
| `transferring` | 转入/转出进行中 | 以原始状态为准 |
| `unknown` | 字段缺失、接口失败、无法判定 | 统计中单列，不伪装成正常 |

各家的状态信号来源：

| 注册商 | 到期时间 | 生命周期/宽限/赎回 | 停用/hold | 自动续费 | 锁/隐私 | NS |
|---|---|---|---|---|---|---|
| Spaceship | `expirationDate` | `lifecycleStatus`（实测枚举，允许未知值） | `suspensions` / `eppStatuses` | `autoRenew` | 隐私与锁字段 | `nameservers.provider/hosts` |
| 西部数码 | `expdate` | 无明确生命周期字段 | `clienthold` | 列表无，需另查 | 锁/隐私 API | `dns1..dns6` |
| Hostinger | `expires_at` | 续费信息接口的 grace/redemption 标志 | `status=suspended` | OpenAPI 未见，需实测 | 详情含 lock/privacy | 详情含 `name_servers` |
| OpenProvider | `expiration_date`、`renewal_date`、`registry_expiration_date` | `soft/hard quarantine`、`restorable_until` | `is_client_hold_enabled` | `autorenew` | `is_locked`、`is_private_whois_enabled` | `name_servers` |
| Truehost | `expires_at` | 以 Reseller 模块文档为准 | 以模块文档为准 | `auto_renew`（示例） | lock/ID protect API | NS API |

统计口径：

- 总数（默认口径由设置 `domains.ignoreAuthFailedAccounts` 解析：开启时为 `active`，只排除账号认证失败账号并计入存活账号下所有域名状态，含被停止解析；关闭时为 `all` 全部本地域名）、正常、即将到期（30/14/7）、已过期、宽限、赎回、被停止解析、待验证、未知。
- 分类计数：`active`（非认证失败账号全部域名，不限域名状态）、`account_blocked`（认证失败账号全部域名，含其中 `suspended`，始终可显式查看）、`stopped`（当前默认口径内 `suspended` 域名，忽略开启时仅非认证失败账号，关闭时为全部账号）与 `total`（全部本地域名）；`active + accountBlocked = total`，`stopped` 是当前口径子集，不直接相加。域名分类与忽略设置见[域名默认统计口径与忽略认证失败账号设置](design/domain-default-scope.md)。
- 状态显示：标准状态来自同步时注册商字段归一化；界面将域名状态与账号状态拆分展示——`DomainSummary` 增量返回 `accountStatus`，账号状态列为正常/认证失败/需要处理/未检查；所属账号认证失败（`accountBlocked = true`）且标准状态为 `active` 时，域名状态列改显中性灰「数据过期」；判断依据与显示规则见[域名状态判定与显示规则](design/domain-status.md)。
- 自动续费关闭数、转移锁关闭数、隐私未开启数。
- 按注册商、账号、TLD 的分布。
- 每个卡片可下钻到筛选后的域名表；页面显示最后同步时间与数据陈旧标记。

### 注册商适配器

适配器是唯一接触注册商 HTTP 细节的模块。它隐藏认证、分页、编码、限流、错误映射与字段归一化；上层只看到统一 DTO。适配器不直接访问数据库，便于用 fixture 测试。

```ts
export interface ProviderAdapter {
  readonly provider: ProviderId;
  readonly capabilities: ProviderCapabilities;

  testConnection(ctx: ProviderContext): Promise<ConnectionResult>;
  listDomains(ctx: ProviderContext, options: ListOptions): AsyncIterable<DomainSummary>;
  getDomain(ctx: ProviderContext, domain: string): Promise<DomainDetail>;

  nameservers?: {
    read(ctx: ProviderContext, domain: string): Promise<NameserverState>;
    update(
      ctx: ProviderContext,
      domain: string,
      target: NameserverTarget
    ): Promise<WriteResult>;
  };

  dns?: {
    read(ctx: ProviderContext, domain: string): Promise<DnsRecord[]>;
    apply(
      ctx: ProviderContext,
      domain: string,
      changes: DnsChange[]
    ): Promise<WriteResult>;
  };
}
```

`ProviderContext` 提供已解密的账号凭据、HTTP 客户端、按账号限流器、结构化日志与取消信号。适配器只返回归一化结果与原始 JSON，不写库。

能力矩阵：

| 注册商 | 列表/状态 | 详情 | NS 读 | NS 写 | DNS 记录 | 续费/注册/转移 | 当前接入顺序 |
|---|---|---|---|---|---|---|---|
| Spaceship | 是 | 是 | 是 | 是 | 是 | 是 | 优先，移植 Python 客户端的 P0 行为 |
| Hostinger | 是 | 是 | 详情接口 | 是 | 是 | 部分 | 其次，OpenAPI 清晰但限流 90 次/分钟 |
| OpenProvider | 是 | 是 | 是 | 是 | 是 | 是 | 第三，有沙箱；只用 `/v1`；token 48h 需缓存 |
| 西部数码 | 代理资格 | 是 | 是 | 是 | 是 | 是 | 有代理资格后再做；GBK 编码 |
| Truehost | 按域名 sync（无全量列表） | 是 | 是 | 是（最多 5） | 是 | 是 | 最后；需外部域名清单；准入条件需确认 |

适配器内部顺序：

- 认证与 token 缓存。
- 分页与游标。
- 字段映射与状态归一化。
- HTTP 错误分类：`auth`、`forbidden`、`not_found`、`rate_limited`、`validation`、`transient`、`unsupported`。
- 写操作结果与回读。
- 原始响应留档（脱敏后）。

Spaceship P0 移植范围：

- `GET /domains` 分页列表；保留 `total` 与游标。
- `GET /domains/{domain}` 详情。
- `PUT /domains/{domain}/nameservers`；区分 `provider=basic` 与自定义 `hosts`。
- `GET /domains?take=1` 作为账号健康探测。
- 多账号隔离、429/`Retry-After`、幂等 GET 重试、POST 不自动重试。
- 状态判定：`suspensions`、`lifecycleStatus`、`expirationDate`、`eppStatuses`。
- 不移植 P2 的注册、续费、转移、联系人、隐私写入等；P1 DNS 另行实现。

### 同步与限流

同步分两层，避免 Hostinger 这类“列表不含 NS，详情要 N+1”的接口拖住页面：

- **列表同步**：拉取账号下全部域名的轻量字段，更新状态、到期时间与基础信息。
- **详情补全**：对缺少 NS、锁、隐私、自动续费的域名逐个请求详情，后台分批执行，记录 `detail_synced_at`。

```mermaid
sequenceDiagram
  actor U as 用户
  participant UI as Web UI
  participant API as Fastify API
  participant SY as SyncService
  participant AD as ProviderAdapter
  participant P as 注册商 API
  U->>UI: 点击同步或等待定时任务
  UI->>API: POST /api/v1/sync
  API->>SY: 创建同步任务
  SY->>AD: listDomains(account)
  AD->>P: 分页请求
  P-->>AD: 域名列表
  AD-->>SY: 统一域名摘要
  SY->>SY: upsert 域名与任务进度
  SY->>AD: getDomain(待补全域名)
  AD->>P: 详情请求
  P-->>AD: 详情
  AD-->>SY: NS/锁/隐私/状态
  SY->>SY: 更新详情与 detail_synced_at
  UI->>API: 轮询任务状态
  API-->>UI: 进度、逐账号结果与错误
```

限流与失败处理：

- 每个账号一个 Bottleneck 限流器；Spaceship 约 300 次/5 分钟，Hostinger 90 次/分钟，其余按保守值，接入时实测校准。
- 遵守 `Retry-After`；只对幂等 GET 自动重试；写操作超时先回读，不盲目重试。
- 单账号失败不影响其他账号；单域名失败不影响整批；批量任务返回逐条结果。
- 同步任务落库；进程重启后把运行中任务标记为中断，按 `cursor` 与 `detail_synced_at` 续跑。
- 上千域名不要在页面请求里同步拉全量；页面只读本地缓存，刷新走后台任务。
- Hostinger 详情补全按 90 次/分钟估算：上千域名至少十几分钟，必须后台执行并显示进度。

### NS 变更流程

```mermaid
sequenceDiagram
  actor U as 用户
  participant UI as Web UI
  participant API as Fastify API
  participant NS as NameserverService
  participant AD as ProviderAdapter
  participant P as 注册商 API
  U->>UI: 选择域名与目标 NS
  UI->>API: POST /api/v1/nameservers/preview
  API->>NS: 校验账号写权限与目标 NS
  NS->>AD: read nameservers
  AD->>P: 查询当前 NS
  P-->>AD: 当前 NS
  AD-->>NS: 当前 NS
  NS-->>UI: diff、风险提示与预览 ID
  U->>UI: 确认执行
  UI->>API: POST /api/v1/nameservers/apply
  API->>NS: 创建操作并逐域名执行
  loop 每个域名
    NS->>AD: update nameservers
    AD->>P: 写入
    P-->>AD: 结果
    NS->>AD: read nameservers
    AD->>P: 回读
    P-->>AD: 新 NS
    NS->>NS: 写入逐域名结果与审计
  end
  NS-->>UI: 成功 / 失败 / 未知
```

流程约束：

- **预览**：读取当前 NS，校验 2–6 个合法 FQDN，去重、小写、不带 IP；展示旧 NS → 新 NS。
- **写权限**：账号必须是 `read_write`；新账号与导入默认可写，可切回 `read_only`；批量操作有数量上限。
- **确认**：批量变更要求用户确认域名数量或输入短语；高风险账号可加二次确认。
- **执行**：按账号限流串行或小并发；保存 before/after、请求 ID、操作者与时间。
- **回读**：写入后重新读取 NS；异步操作轮询到终态；不能只看 HTTP 200。
- **部分失败**：逐域名状态为 `succeeded`、`failed` 或 `unknown`；不把部分成功显示成全部成功。
- **回滚**：用 before 状态创建新的回滚操作，仍需确认；不直接改历史记录。
- **幂等**：客户端提交 `Idempotency-Key`；服务端唯一约束防止重复执行。

Spaceship 特别注意：`provider=basic` 与自定义 `hosts` 是两种模式；只切回 Spaceship 默认 NS 时应使用 `basic`，不要把默认 NS 当自定义 hosts 发送，否则可能 422。

### 本地安全

- 默认只监听 `127.0.0.1` 且免密；仅本机密码、局域网与固定局域网 IP 按需切换，完整模式对照与步骤见 [runbook 的运行模式与切换](runbook.md#运行模式与切换)。`DD_LAN_ACCESS=1` 可选局域网绑定，未显式设置 `DD_AUTH_MODE` 时自动切换密码认证，并把首次设密限制在本机。非回环地址不允许 `DD_AUTH_MODE=off`；固定 `HOST=<局域网 IP>` 只适用于已设密实例；公网部署与 HTTPS 反代不在当前范围。
- 首次启动进入设置页，创建单用户密码；密码用 Node `crypto.scrypt` 加盐哈希，不引入额外原生密码库。
- 登录后使用 HttpOnly、SameSite=Strict 的会话 Cookie；写操作要求 CSRF(Cross-Site Request Forgery, 跨站请求伪造) Token；校验 `Origin`/`Host`，防止 DNS rebinding。
- 登录接口限流，避免本地暴力尝试。
- 凭据用 AES-256-GCM 加密；主密钥放在 `data/master.key`，权限受限并排除出版本库；数据库备份必须同时备份密钥，否则密文无法恢复。
- Pino 脱敏：Authorization、Cookie、API Key、API Secret、token、密码字段不进入日志；前端永远拿不到明文凭据。
- 账号默认 `read_write`；切回 `read_only` 作为安全阀；高风险写操作有审计与回滚数据。
- 审计记录只追加，记录操作者、账号、域名、动作、before/after、请求 ID、结果与耗时。
- SQLite 备份使用一致性快照，不直接复制正在写入的 WAL 文件；恢复流程见 [启动、配置与数据运维](runbook.md)。

### API 契约

统一前缀 `/api/v1`；JSON 请求与响应；错误响应为 `{ "error": { "code", "message", "details?" } }`；列表使用 `page`、`pageSize`、`total`，`pageSize` 最大 200；写操作要求 CSRF Token，批量写要求 `Idempotency-Key`。

| 端点 | 作用 |
|---|---|
| `GET /api/v1/auth/status` | 是否已完成首次设置、当前是否允许设密、当前是否登录 |
| `POST /api/v1/auth/setup` | 首次设置密码并创建会话 |
| `POST /api/v1/auth/login` | 登录 |
| `POST /api/v1/auth/logout` | 退出 |
| `GET /api/v1/auth/me` | 当前用户与 CSRF Token |
| `GET /api/v1/accounts` | 账号列表、模式、连接状态、最后同步时间 |
| `POST /api/v1/accounts` | 新增账号并加密保存凭据 |
| `PATCH /api/v1/accounts/:id` | 修改标签、模式或凭据 |
| `POST /api/v1/accounts/:id/remove` | 移除本地账号与域名缓存；配置来源账号可同时删除 CSV 对应行 |
| `POST /api/v1/accounts/:id/test` | 连接测试 |
| `GET /api/v1/domains` | 域名列表；支持分类、搜索、注册商、账号、标准状态、到期时间、排序、分页 |
| `GET /api/v1/domains/:id` | 域名详情、原始状态、NS、最近操作 |
| `POST /api/v1/whois/lookup` | 工具页任意单域名的 RDAP/WHOIS 注册局数据查询 |
| `POST /api/v1/domains/:id/whois` | 查询详情抽屉当前域名的 RDAP/WHOIS 注册局数据 |
| `POST /api/v1/whois/jobs` | 创建批量查询任务（读取并固化 `whois.concurrency`，写入历史） |
| `GET /api/v1/whois/jobs/current` | 当前运行中或最近一次完成的批量查询内存任务 |
| `GET /api/v1/whois/jobs/:id` | 当前/最近一次内存任务进度与逐项结果（含 `concurrency` 与 `startedAt`） |
| `POST /api/v1/whois/jobs/:id/retry` | 重试批量任务中的失败或超时项（沿用任务并发） |
| `GET /api/v1/whois/jobs/:id/export.csv` | 导出已完成的内存任务结果 CSV |
| `GET /api/v1/whois/history` | 分页查询历史列表（状态筛选、任务 ID/域名搜索） |
| `GET /api/v1/whois/history/:id` | 查询历史任务详情（结构化公开结果，不含 `raw`） |
| `DELETE /api/v1/whois/history/:id` | 删除单条历史（运行中返回 409） |
| `POST /api/v1/whois/history/delete-batch` | 批量删除历史（运行中返回 409） |
| `POST /api/v1/whois/history/clear-all` | 清理全部历史（存在运行中任务返回 409） |
| `GET /api/v1/whois/history/:id/export.csv` | 导出历史任务结果 CSV（运行中返回 409） |
| `GET /api/v1/stats/summary` | 统计卡片与分布；接受与列表相同的筛选参数 |
| `POST /api/v1/sync` | 触发账号或全量同步 |
| `GET /api/v1/sync/runs/:id` | 同步进度与逐账号结果 |
| `POST /api/v1/nameservers/preview` | 生成 NS 变更预览与风险提示 |
| `POST /api/v1/nameservers/apply` | 执行预览对应的变更 |
| `GET /api/v1/operations` | 操作审计列表 |
| `GET /api/v1/operations/:id` | 操作详情与逐域名结果 |
| `POST /api/v1/operations/:id/rollback` | 用 before 状态创建回滚操作 |
| `GET /api/v1/export/domains.csv` | 按筛选条件导出 BOM CSV |
| `POST /api/v1/export/domains.csv` | 按显式域名 ID 导出 CSV |
| `GET /api/v1/export/domains.xlsx` | 按筛选条件导出 XLSX 工作簿 |
| `POST /api/v1/export/domains.xlsx` | 按显式域名 ID 导出 XLSX 工作簿 |
| `GET /api/v1/health` | 进程、数据库、调度器与版本健康检查 |

筛选与排序字段白名单由 `packages/shared` 定义；服务端不直接拼接用户输入到 SQL。

### 前端信息架构

| 页面 | 主任务 | 关键内容 |
|---|---|---|
| 首次设置 / 登录 | 建立本地访问凭据 | 设置密码、登录、错误与限流提示 |
| 仪表盘 | 快速判断组合健康度 | 总数、正常、即将到期、异常、未知、按注册商/TLD 分布、最后同步时间 |
| 域名 | 查找、筛选、批量操作 | 服务端分页表格、筛选条、批量选择、列宽、域名导出（默认 XLSX，可选 CSV）、详情抽屉、行右键上下文菜单、批量条注册局查询入口 |
| 域名详情 | 判断单个域名风险 | 状态原始值、到期/续费、NS、锁、隐私、同步错误、注册局 WHOIS/RDAP 数据（可跳转工具页）、最近操作 |
| 注册局查询 | 单域名深查、批量查询与查询历史 | 批量粘贴、并发状态（并发上限/运行中/排队/当前槽位域名与耗时）、状态筛选、结果表显示选项与详情抽屉、失败/超时重试、CSV 导出、查询历史列表/详情/搜索/导出/回填域名/删除与清理、设置页全局并发数（1–32），单域名完整公开字段/EPP 状态说明/名称服务器与 IP/DNSSEC DS/查询尝试路径/原始响应 |
| NS 变更向导 | 安全地批量改 NS | 选择域名、输入目标 NS、diff、风险提示、确认、进度、逐条结果 |
| 账号 | 管理注册商连接 | 新增/编辑、移除账号（确认本地缓存与可选 CSV 行删除）、同步账号配置（导入行与待移除账号）、连接测试、只读/可写、最后同步、错误 |
| 操作审计 | 追溯写操作 | 时间、账号、动作、结果、before/after、请求 ID、回滚入口 |
| 设置 | 调整同步与安全 | 同步周期、批量上限、日志级别、备份入口、主题 |

表格基线按 `admin-console-design` 的混合方案：Cloudflare 风格视觉几何、sonnet 的列宽与键盘交互、gpt 的导入校验与窄屏增强。首版桌面宽度按 1280 检查，表格在容器内横向滚动，不把整页撑宽；窄屏只保证核心入口与批量操作可达。

### 前端构建与加载预算

- 路由页面默认按需加载：入口只同步加载应用壳、认证状态与公共运行时，各页面通过 `React.lazy` 拆分，`AppShell` 内的 `Suspense` 提供加载态；表格实验页继续作为独立按需路由。
- 共享包同时包含浏览器常量与仅服务端使用的 Zod schema。`packages/shared` 声明 `sideEffects: false`，客户端按值导入常量/纯函数、类型使用 `import type`，避免根入口 barrel 把 Zod 校验代码带入浏览器构建；新增共享导出后需检查生产构建与 sourcemap 组成。
- 预算由 `apps/web/scripts/check-budget.mjs` 在 `vite build` 后自动检查：首屏立即加载的 module script 与 `modulepreload` JS 合计不超过 `400 kB`（minified）和 `130 kB`（gzip）。优化前入口为 `545.15 kB` / gzip `160.55 kB`（含被 barrel 带入的 Zod 与全部路由页面）；2026-12-14 优化后入口 `325.41 kB` / gzip `102.69 kB`，页面 chunk 约 `11–40 kB`，表格实验页约 `196 kB` 按需加载。
- 静态资源由 Fastify 启用 gzip（阈值 `1024 B`），压缩响应带 `Vary: Accept-Encoding`，保留 identity 回退与 ETag/304；当前没有 SSE 长连接路由，后续新增 SSE 时必须显式排除压缩。
- 复审条件：新增路由、共享依赖、图标或 UI 库后执行 `pnpm --filter @domain-dashboard/web build` 或根目录 `pnpm build`，超过预算先看 sourcemap 中按包聚合的字节数再决定拆分，不调高 `chunkSizeWarningLimit` 静音。

关键状态矩阵：

- 空态：还没有账号；有账号但未同步；筛选无结果。
- 加载态：首屏骨架、表格加载、统计加载。
- 错误态：账号鉴权失败、限流、网络错误、数据库错误；错误要可行动，不显示堆栈。
- 陈旧态：最后同步超过阈值；详情待补全；部分账号失败。
- 写保护态：账号只读、全局只读、未登录、CSRF 失效。
- 任务态：待运行、进行中、取消中、完成、部分失败、失败、已中断。
- 操作态：预览、确认、执行中、回读中、成功、失败、未知、已回滚。

### 里程碑

| 阶段 | 范围 | 验收 |
|---|---|---|
| Phase 0 | pnpm workspace、Fastify + React 骨架、SQLite 迁移、认证、健康检查、Mock Provider、`pnpm check` | 一条命令启动；登录后可看到 1000 条 Mock 域名；构建、类型检查、单元测试通过 |
| Phase 1 | Spaceship、Hostinger、OpenProvider 接入；列表同步、详情补全、统计、域名表、CSV、账号管理 | 真实账号能拉全量；统计与注册商后台抽样一致；单账号失败不影响其他账号 |
| Phase 2 | NS 预览/执行/回读/审计/回滚；Spaceship、Hostinger、OpenProvider 先接 | 每家至少一个测试域名完成变更与回读；批量中故意失败一条，逐条结果正确 |
| Phase 3 | 西部数码、Truehost 适配器；DNS 记录 P1；通知；锁/隐私 | 有代理/Reseller 资格时完成真实联调；DNS 记录只在权威 DNS 场景开放 |
| Phase 4 | 续费、注册、转移、删除、成本分析 | 单独评审；金额、期限、幂等、对账与回滚数据齐全后才开放 |

2026-12-14 进展：Spaceship、Hostinger 真实读取与 NS 写入路径已落地；OpenProvider 已完成真实同步（21 个域名），NS 写入已实现但未用真实域名执行；Truehost 已完成 API 文档调研但未接入。Phase 1 尚未整体完成，Phase 2 的真实 NS 变更验证仍待后续。

里程碑不是固定工期；每个阶段以可运行、可验收的纵向切片结束，不一次性写完所有功能再集成。

### 验证与验收

自动化：

- 适配器契约测试：用 fixture 覆盖分页、字段映射、状态归一化、429/5xx、401/403、GBK 解码与错误分类。
- 集成测试：临时 SQLite、迁移、认证、CSRF、同步任务、NS 预览/执行/回读、部分失败。
- 端到端测试：Playwright + Mock Provider，覆盖登录、域名筛选、批量选择、NS 预览/确认、任务状态、审计与回滚。
- 类型与静态检查：`pnpm check` 统一执行 TypeScript、Biome 与测试。
- 依赖与密钥：锁文件提交；`data/`、`.env`、`*.key` 不入库；日志与前端网络面板检查不出现明文密钥。

真实联调：

- 每家注册商用测试账号或测试域名做只读抽样；与注册商后台核对状态、到期时间与 NS。
- NS 写操作只对测试域名执行；记录请求 ID、回读结果与耗时；证据放仓库外的证据目录。
- 西部数码与 Truehost 在拿到代理/Reseller 资格与实际端点前，只做 fixture 与能力占位，不声称已支持。

性能与恢复：

- 目标：1000 个域名的列表与统计接口在本机 SQLite 上 p95 低于 200 ms；同步列表阶段不阻塞页面。
- 目标：进程重启后，运行中的同步任务标记为中断，已完成的详情不重复拉取。
- 目标：数据库备份可在另一台机器恢复；恢复后账号、域名、审计与凭据可用。
- 未实测项在交付说明中标注“未执行”，不写成通过。

### 待确认

- 西部数码是否已有正式代理资格；Truehost 是否已有 Reseller 计划与 WHMCS 许可。若没有，适配器按占位与 fixture 实现，真实联调后置。
- DNS 记录管理是否放入首版；推荐先完成 NS 与状态统计，再把 DNS 记录作为 P1。
- 当前已选择暂不实现；后续恢复 Phase 0 前，需要重新确认是否初始化 Git 仓库、创建骨架与首个提交。
