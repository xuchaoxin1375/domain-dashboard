# OpenProvider 真实接入

- 状态：Accepted，真实读取；NS 写入已实现但未真实执行；只读账单查询已实现并验证
- 日期：2026-12-14（账单查询 2026-12-17）
- 关联：[Spaceship 真实接入](spaceship-live.md)、[Hostinger 真实接入](hostinger-live.md)、[OpenProvider 账单查询](openprovider-billing.md)、[DNSSEC 控制与 NS 变更防护](dnssec-control.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[API 契约](api-contract.md)

## 目标

把 OpenProvider 从 Mock 升级为真实 API 接入，复用现有 live 账号、同步、列表与导出框架：

- 账号页支持两种凭据：用户名/密码，或 API Token。
- 连接测试、创建账号、手动同步使用真实 API。
- 同步账号下全部域名；列表返回状态、到期、自动续费、锁定、隐私和名称服务器。
- 域名列表、概览、详情、CSV 导出使用真实数据。
- 账号默认 `read_write`；NS 变更通过 `PUT /v1/domains/{id}` 写入，并回读确认。
- 保留 Mock 能力：OpenProvider 转为 live 后，新增账号弹窗增加“创建 Mock 演示账号”开关，继续支持导入 60 个演示域名。

## 非目标

- 基础接入阶段不实现自动续费、转移锁、WHOIS 隐私、联系人等写操作；DNSSEC 状态读取与单域名关闭由 [DNSSEC 控制与 NS 变更防护](dnssec-control.md) 单独扩展（真实写入未验证，不提供重新开启）。
- 不实现注册、购买、转移、续费、删除、DNS 记录管理。
- 不实现定时同步、后台任务中心、断点续跑。
- 不把 48 小时 token 持久化到数据库；token 只做进程内短期缓存。
- 不在本轮验证 OpenProvider 沙箱；生产 token 同步验证 21 个域名，未执行写入。

## 关键决策

### 凭据双模式

OpenProvider 没有长期 API Key，只能用用户名/密码调用 `POST /v1/auth/login` 换 48 小时 token。为了让当前 token 可以立即验证，同时保留长期可维护路径，账号表单支持两种模式：

| 模式 | 表单字段 | 数据库字段 | 行为 |
|---|---|---|---|
| 用户名/密码（推荐） | 用户名、密码 | `apiKey=用户名`、`apiSecret=密码` | 服务端登录换 token，进程内缓存 47 小时；401 时清缓存并重试登录一次 |
| API Token | API Token | `apiKey=token`、`apiSecret=""` | 直接作为 Bearer Token；不自动续期，过期后需要在账号页更新 |

- 两种模式都使用现有 AES-256-GCM 加密保存，前端响应、导出和日志不返回明文。
- `apiSecret` 为空表示 Token 模式；`apiSecret` 非空表示用户名/密码模式。这是服务端内部约定，不新增数据库字段。
- Token 缓存按 `accountId + 用户名哈希` 隔离，避免同一进程内的多个 OpenProvider 账号串用 token。
- 缓存 TTL 固定为 47 小时（48 小时减 1 小时安全边界）；登录响应如果带 `expires_at`，取更早的时间。

### NS 写入边界

- `OPENPROVIDER_CAPABILITIES.updateNameservers=true`，可写账号可以在 NS 向导或域名详情抽屉中编辑 OpenProvider 域名。
- 适配器通过 `PUT /v1/domains/{id}` 发送 `name_servers`；域名当前使用 `ns_group` 时同时发送 `ns_group: ""` 清空分组。
- 写入后调用 `GET /v1/domains/{id}` 回读；回读失败返回空 NS，由上层把该项标记为 `unknown`，不谎报已验证。
- 账号只读/可写模式已移除，所有 OpenProvider 账号统一按可写处理；配置由 CSV 维护并在同步账号配置弹窗编辑。

### 敏感字段

OpenProvider 域名响应包含 `auth_code` 和 `internal_auth_code` 等授权码。适配器在映射时：

- 从入库的 `raw_json` 中剔除 `auth_code`、`internal_auth_code`、`trade_auth_code` 等授权码字段。
- 不把授权码写入 `flags`、日志、前端响应或 CSV。
- `raw_json` 仍保留状态、日期、所有者等非敏感排障字段。

### 自动续费

- `autorenew` 为 `on` 时 `autoRenew=true`，为 `off` 时 `false`。
- `default` 表示继承账号默认值，当前无法解析，按 `false` 保存，并在 `flags.autoRenewRaw` 保留原值；后续如需精确展示，应读取账号级默认值或改为三态字段。
- 当前 21 个实测域名全部为 `off`。

### 到期日期

OpenProvider 官方规范说明 `expiration_date` 不是域名到期判断的主要依据，续费判断应使用 `renewal_date`。因此：

- `expiresAt` 取 `renewal_date`，缺失时回退 `expiration_date`。
- `renewalAt` 同时记录 `renewal_date`，在详情和 CSV 的“续费时间”列展示。
- 原始 `expiration_date`、`registry_expiration_date` 保留在 `flags` 和 `raw_json`。

## API 映射

Base URL：`https://api.openprovider.eu/v1`；测试可用 `OPENPROVIDER_API_BASE` 覆盖。

| 能力 | 方法与路径 |
|---|---|
| 登录换 token | `POST /auth/login`，body `{username, password}` |
| 连接测试 / 列表 | `GET /domains?limit=100&offset=0` |
| 域名详情 | `GET /domains/{id}`（适配器按名称分页查找，当前未使用） |
| 更新名称服务器（未实现） | `PUT /domains/{id}` |

认证：`Authorization: Bearer <token>`。

限流：登录 30 次/60 秒；相同参数调用 300 次/300 秒；`checkDomainRequest` 20 次/300 秒。同步只做列表分页，不需要逐域名详情。

## 同步流程

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant W as 账号页
    participant S as Server
    participant A as OpenProviderAdapter
    participant OP as OpenProvider API
    participant DB as SQLite

    U->>W: 填写用户名/密码或 API Token
    W->>S: POST /accounts/test-connection
    S->>A: testConnection(credentials)
    alt 用户名/密码模式
        A->>OP: POST /auth/login
        OP-->>A: token + reseller_id
        A->>A: 缓存 token（47h）
    else API Token 模式
        A->>A: 直接使用 token
    end
    A->>OP: GET /domains?limit=1&offset=0
    OP-->>A: total + 第一条域名
    A-->>S: ok + total
    S-->>W: 连接正常

    U->>W: 保存账号
    W->>S: POST /accounts
    S->>DB: 保存 AES-256-GCM 密文凭据
    S->>A: listDomains()
    loop offset < total
        A->>OP: GET /domains?limit=100&offset=N
        OP-->>A: results[]
        A->>A: 映射状态/日期/NS/锁定/隐私<br/>剔除授权码
        A-->>S: yield 域名
    end
    S->>DB: upsert 域名、删除陈旧记录
    S-->>W: 账号 + 域名数
```

## 状态映射

| OpenProvider | 本地状态 | 条件 |
|---|---|---|
| `ACT` + 未临近到期 | `active` | `renewal_date` 在 30 天之后 |
| `ACT` + 30 天内到期 | `expiring` | `renewal_date` 在 30 天内 |
| `ACT` + 已过期 | `expired` | `renewal_date` 已过 |
| `ACT` + `is_client_hold_enabled` | `suspended` | 注册商 hold |
| `ACT` + soft quarantine | `grace` | `soft_quarantine_expiry_date` 有效 |
| `ACT` / `RRQ` + hard quarantine / restorable | `redemption` | `hard_quarantine_expiry_date` 或 `restorable_until` 有效 |
| `REQ` + `type=TRANSFER` | `transferring` | 转入请求中 |
| `REQ` / `PEN` / `PRE` | `pending_verification` | 注册或处理请求中 |
| `SCH` | `transferring` | 转移已排期 |
| `DEL` | `pending_delete` | 删除流程 |
| `FAI` / 未知 | `unknown` | 失败或未识别 |

映射保留原始 `status` 到 `statusRaw`，未知状态不强行映射为 `active`。

## 失败与回退

| 现象 | 处理 |
|---|---|
| 401 / 403 / `10005` | 凭据无效、API 未开启或出口 IP 不在白名单；用户名/密码模式清缓存并重试登录一次，仍失败则账号标记 `error` |
| `Calls limit has been reached` / 429 | 等待冷却，不并发重试 |
| Token 模式 401 | token 过期；账号页更新 API Token |
| 分页中断 / `total` 异常 | 以 `results.length` 推进，空页停止；不无限循环 |
| 域名详情失败 | 本轮同步不依赖详情；`getDomain` 按名称分页查找，找不到返回 `DOMAIN_NOT_FOUND` |
| v1beta | 不使用旧地址，只走 `/v1` |
| 写请求被拒绝 | 返回 provider 错误码与描述；不自动重试，避免重复写入 |
| 写后回读失败 | 写入已发出，结果标记 `unknown`，需要在注册商后台或下次同步核对 |

## 验证

- Mock 服务器测试：登录、token 缓存、分页、状态映射、授权码剔除、401 重试、NS 写入请求体、回读、`ns_group` 清空和错误映射；71 个 server 测试通过。
- 真实账号：2026-12-14 用生产 API Token 创建账号，同步 21 个域名；20 个 `ACT`、1 个 `REQ/TRANSFER`。未执行 NS 写入。
- 账号目录导入：用 `openprovider.csv` 可把该账号从 API Token 切换为用户名/密码，保留账号 ID、已有域名和上次同步时间；导入仅在本地更新凭据，测试连接和同步由用户在账号页手动触发。
- `pnpm check`、`pnpm build` 通过。
- 实际入口 `http://127.0.0.1:8765/`：账号页显示 OpenProvider 真实、21 个域名；域名页 20 个正常 + 1 个转移中；账号默认可写，但未执行真实 NS 变更；无浏览器控制台错误，服务端日志无错误。
- 授权码检查：`raw_json` 不含 `auth_code` / `internal_auth_code` / `trade_auth_code`。

## 已知限制

- API Token 模式 48 小时后失效，需要手动更新；推荐用户名/密码模式。
- Token 缓存只在进程内存，重启后用户名/密码模式会自动重新登录，Token 模式直接复用原 token。
- NS 写入已实现，但未用真实域名验证；`ns_group` 清空路径未实测。
- `autorenew=default` 暂按关闭处理，`flags.autoRenewRaw` 保留原值。
- `getDomain(name)` 通过分页列表查找，未使用详情端点；大账号下成本随页数增长。
- 没有沙箱实机验证；生产 token 仅做同步验证，未执行写入。
