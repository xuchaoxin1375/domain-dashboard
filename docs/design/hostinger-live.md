# Hostinger 真实接入

- 状态：Accepted，Hostinger 只读已实测；NS 写入已实现但未用真实域名执行
- 日期：2026-12-14
- 分支：`main`
- 关联：[Spaceship 真实接入](spaceship-live.md)、[架构设计](../architecture.md)、[API 契约](api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)

## 目标

把 Hostinger 从 Mock 升级为真实 API 接入，复用现有 live 账号、同步和 NS 变更框架：

- 账号页填写 Hostinger API Token，测试连接。
- 同步账号下全部域名；活跃已注册域名补全名称服务器、锁定、隐私和到期信息。
- 域名列表、概览、详情、CSV 导出使用真实数据。
- NS 变更调用 Hostinger API，并在写入后回读。

## 非目标

- 不实现注册、购买、转移、续费、WHOIS、转发、DNS 记录管理。
- 不实现定时同步、后台任务中心、断点续跑。
- 不在没有测试域名和目标 NS 的情况下执行真实写入。

## 凭证

Hostinger 使用单个 Bearer Token，不是 Key/Secret 对。

- UI 对 Hostinger 只显示「API Token」字段，API Secret 留空。
- 数据库仍复用 `credentials` 结构：Token 存 `apiKey`，`apiSecret` 为空字符串。
- 服务端按 `PROVIDER_CREDENTIAL_KIND` 校验：Spaceship 需要 Key + Secret，Hostinger 只需要 Token。
- Token 与 Spaceship 凭据一样用 AES-256-GCM 加密，前端响应和日志不返回明文。

## API 映射

Base URL：`https://developers.hostinger.com`

| 能力 | 方法与路径 |
|---|---|
| 连接测试 / 列表 | `GET /api/domains/v1/portfolio` |
| 域名详情 | `GET /api/domains/v1/portfolio/{domain}` |
| 更新名称服务器 | `PUT /api/domains/v1/portfolio/{domain}/nameservers` |

认证：`Authorization: Bearer <token>`。限流 90 请求/分钟。

## 同步策略

列表接口只返回 `domain`、`type`、`status`、`created_at`、`expires_at`、`verification`、`folders`；名称服务器、锁定、隐私只在详情接口。

- 列表请求一次，得到全部域名。
- 仅对 `status=active` 且 `type=domain` 的域名逐个请求详情。
- `pending_verification`、`domain_transfer` 等未注册完成的条目只使用列表字段，不请求详情，避免 404。
- 列表与详情请求共用同一 token 的进程内共享节流队列，首个请求不额外等待，之后按请求开始时间间隔默认 700ms（约 85.7 次/分钟，低于 90 次/分钟/用户上限并留余量）；`HOSTINGER_DETAIL_DELAY_MS` 可覆盖。2026-12-26 起替代原先每条先 sleep 800ms 的实现，详见 [注册商同步节流与并发优化](sync-rate-limit-optimization.md) 与 [SPEC-0045](../specs/0045-sync-rate-limit-optimization.md)。
- 详情失败时保留列表数据，写入 `syncError`，不阻断其他域名。
- 历史测试账号 35 个域名（25 个 active 详情 + 1 次列表）在旧 800ms+sleep 实现下同步约 35 秒；2026-12-26 本机 26 个域名（26 个详情 + 1 次列表）优化前实测约 37 秒，优化后实际入口实测 **21.46 秒**。

## 状态映射

| Hostinger 状态 | 本地状态 |
|---|---|
| `active` + 已过期 | `expired` |
| `active` + 30 天内到期 | `expiring` |
| `active` + 未临近到期 | `active` |
| `pending_verification` / `pending_setup` | `pending_verification` |
| `suspended` / `deleted` | `suspended` |
| `pending_delete` | `pending_delete` |
| `restoring` | `grace` |
| `transferring` | `transferring` |
| `requested` / `failed` / `unknown` | `unknown` |

`is_locked`、`is_privacy_protected`、`name_servers.ns1…ns4` 来自详情；列表-only 域名保持 `locked=false`、`privacy=false`、NS 为空，并通过 `flags.detailMissing` 标记。

Hostinger 不返回自动续费状态，`autoRenew` 固定为 `false`，但 `PROVIDER_AUTO_RENEW_KNOWN.hostinger=false`，列表、详情和 CSV 显示 `—`/空，而不是“关闭”。

## NS 写入

请求体固定为 `{ns1, ns2, ns3?, ns4?}`，Hostinger 最多支持 4 个名称服务器。

- 超过 4 个时适配器直接返回 `TOO_MANY_NAMESERVERS`，不发送请求。
- 写入成功后调用详情接口回读 `name_servers`，按集合比较，不依赖顺序。
- 写入返回 422 时先回读；如果当前 NS 已与目标一致，视为成功。
- 回读失败时返回空数组，操作项标记 `unknown`，不显示成功。

## 验证

- 使用 Excel 测试账号的 Hostinger Token 完成：连接测试 → 创建账号 → 同步 35 个域名。
- 同步结果：25 个 `active`、10 个 `pending_verification`；25 个 active 有名称服务器、锁定和隐私信息。
- 账号级“同步”按钮实测成功；页面无控制台错误。
- `pnpm check`、生产构建通过。
- NS 写入仅由 fixture 覆盖，未对真实域名执行。
