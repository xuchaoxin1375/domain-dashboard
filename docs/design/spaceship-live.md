# Spaceship 真实接入（纵向切片）

- 状态：Accepted，Spaceship 只读已实测；NS 写入已实现但未用真实域名执行
- 日期：2026-12-14
- 分支：`main`
- 关联：[架构设计](../architecture.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)

## 目标

把 Spaceship 从 Mock 适配器升级为真实 API 接入，先完成一条可用链路：

- 在账号页填写 Spaceship API Key / Secret，测试连接。
- 保存后同步账号下全部域名到本地 SQLite。
- 域名列表、概览、详情、CSV 导出使用真实数据。
- NS 变更执行时调用 Spaceship API，并在写入后回读。

其他注册商暂时保持 Mock，不改变现有演示能力。

## 非目标

- 本轮不接 Hostinger、OpenProvider、西部数码、Truehost 的真实 API。
- 不做后台同步任务中心、定时同步、断点续跑和队列。
- 不做单域名详情刷新、DNS 记录、续费、转移、注册、删除。
- 不在没有明确测试域名和目标 NS 的情况下对真实域名执行 NS 写入。

## 关键决策

### 账号区分 live 与 mock

`provider_accounts` 增加 `kind` 列，取值 `live` 或 `mock`，默认 `mock`。历史种子账号自动保持 Mock；新建 Spaceship 账号写入 `live`。前端只有在 `kind=live` 时显示“同步”入口。

### 首次同步同步执行

账号创建时先校验凭据，再写入账号并同步域名。同步在 HTTP 请求内完成，原因：

- 当前规模是数百到数千域名，Spaceship 列表接口每页 100 条，通常 5–50 个请求即可完成。
- 不引入任务表、轮询和后台进程，先保证纵向链路可用。
- 同步失败时账号保留为 `error` 状态，用户可以在账号页点“同步”重试，不需要重新输入凭据。

后续域名规模扩大或需要定时同步时，再引入同步任务中心。

### 配置文件导入

账号页提供“从配置文件导入”，默认读取 `~/Desktop/deploy_configs/spaceship_config.csv`，可用 `DD_SPACESHIP_CONFIG` 覆盖。CSV 需要 `account`、`api_key`、`api_secret` 三列。

- 服务端读取文件，只向前端返回行号、账号标签、是否已导入和是否具备凭据；API Key / Secret 不进入响应。
- 列表加载后逐个检测连接，前端按行更新“检测中 / 可导入 / 连接失败”，不阻塞整个页面。
- 用户可勾选单个账号、全选可导入账号，或直接“导入全部”。导入按行顺序执行，每行创建可写账号并同步域名；已有同标签 live 账号按跳过处理。
- 导入失败的行保留在弹窗中，可重试；不会部分覆盖已成功的账号。

### 域名唯一性

删除 `domains_name_unique` 全局唯一索引，只保留 `(account_id, name)` 唯一约束。原因：

- 同一域名可能短暂出现在两个账号下，或 Mock 数据与真实数据重名；全局唯一会让真实同步失败。
- 同步 live 账号时，先删除同名的 Mock 域名，避免列表出现重复项。

### 状态映射

Spaceship 列表接口已返回生命周期、验证、EPP 状态、隐私、NS 和到期时间，列表同步不需要逐域名调用详情接口。

| Spaceship 字段 | 本地状态 |
|---|---|
| `suspensions` 非空，或 EPP 含 `clientHold` / `serverHold` | `suspended` |
| EPP 含 `pendingDelete` | `pending_delete` |
| EPP 含 `pendingTransfer` | `transferring` |
| `lifecycleStatus=redemption` | `redemption` |
| `lifecycleStatus=grace1/grace2` | `grace` |
| `verificationStatus=verification/failed` | `pending_verification` |
| `lifecycleStatus=registered` 且已过期 | `expired` |
| `lifecycleStatus=registered` 且 30 天内到期 | `expiring` |
| `lifecycleStatus=registered` 且未临近到期 | `active` |
| 其他 | `unknown` |

锁定状态取 `clientTransferProhibited` / `serverTransferProhibited`；隐私取 `privacyProtection.level=high`。

## 链路

```mermaid
sequenceDiagram
  actor U as 用户
  participant UI as 账号页
  participant API as Fastify API
  participant SY as 域名同步服务
  participant AD as SpaceshipAdapter
  participant SP as Spaceship API
  participant DB as SQLite

  U->>UI: 填写 API Key / Secret
  UI->>API: POST /accounts/test-connection
  API->>AD: GET /domains?take=1
  AD->>SP: 校验凭据
  SP-->>AD: total
  AD-->>UI: ok + 延迟
  U->>UI: 保存账号
  UI->>API: POST /accounts
  API->>AD: 再次测试连接
  API->>DB: 写入 kind=live 账号
  API->>SY: syncAccountDomains
  SY->>AD: listDomains()
  AD->>SP: GET /domains 分页
  SP-->>SY: 域名列表
  SY->>DB: 批量 upsert + 清理 Mock 重名
  API-->>UI: 账号摘要 + 域名数
  U->>UI: 点“同步”
  UI->>API: POST /accounts/:id/sync
  API->>SY: 重新同步
```

## 安全

- API Key / Secret 只通过请求体进入服务端，AES-256-GCM 加密后写入 SQLite；任何列表、详情、导出和日志都不返回凭据。
- 连接测试和同步都在服务端重新读取密文，不使用前端回传的凭据。
- Spaceship API Key 至少需要 `domains:read`；NS 变更需要 `domains:write`。权限不足时返回可行动的 401/403 错误。
- 真实凭据不进入仓库、测试 fixture 或日志；本轮联调凭据从仓库外 CSV 读取，仅在运行时使用。

## 失败处理

- 凭据无效：保存前测试失败，账号不创建。
- 同步失败：账号保留，状态置为 `error`，域名保持上一次成功同步的结果；用户可点“同步”重试。
- 限流 429：同步中止并返回错误，不自动无限重试；下一次手动同步重新拉取。
- 写入后回读失败：操作项标记为 `unknown`，不显示成功。
- Mock 账号调用同步：返回 400，提示 Mock 账号不需要同步。

## 验证

- `pnpm check` 通过。
- 使用真实 Spaceship 只读凭据完成：连接测试 → 创建账号 → 域名入库 → 列表/概览/详情/导出一致。
- 域名总数与 Spaceship 返回的 `total` 一致；抽样域名的到期时间、NS、锁定和状态与 API 响应一致。
- NS 写入路径用 fixture 或测试域名验证；没有明确测试域名前不执行真实写入，并在交付说明中标注未实测。
