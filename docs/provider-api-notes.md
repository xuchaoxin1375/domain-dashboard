## 域名注册商 API 接入状态与限制

这份文档汇总当前已接入注册商 API 的实际能力、验证范围、已知限制和运维注意事项。它面向后续维护者与代理，重点是“哪些能用、哪些不能假设、失败时怎么判断”，实现细节分别放在各 provider 的设计文档里。

最后更新：2026-12-14。相关功能提交：`f6f873b`（Spaceship 与配置导入）、`22b06ad`（Hostinger）。

## 当前状态快照

以下数量是 2026-12-14 本机实测快照，不是固定契约；同步、导入或删除账号后都会变化。

| 项目 | 当前值 |
|---|---|
| 账号总数 | 17 |
| live 账号 | 14（Spaceship 13、Hostinger 1） |
| mock 账号 | 3（Spaceship、Hostinger、OpenProvider 各 1 个种子账号） |
| 域名总数 | 2,247 |
| live 域名 | 1,247（Spaceship 1,212、Hostinger 35） |
| mock 域名 | 1,000 |
| `pnpm check` | 通过，0 error；既有 Biome warning 仍在 |
| 生产构建与实际入口 | 通过；页面无控制台错误 |

所有 live 账号当前都是**只读**。NS 写入路径已经实现并有 fixture 测试，但**没有对任何真实域名执行写入**。

## 平台能力矩阵

| 平台 | 接入状态 | 读取 | NS 写入 | 自动续费 | 单账号同步成本 | 实测范围 |
|---|---|---|---|---|---|---|
| Spaceship | live | 列表 + 详情字段一次返回 | 支持 custom hosts，写入后回读 | API 返回，已入库 | 数百域名约数秒 | 13 个账号、1,212 域名 |
| Hostinger | live | 列表 + 活跃域名详情 | 支持最多 4 个 hosts，写入后回读 | API 不返回，显示 `—` | 35 域名约 35 秒 | 1 个账号、35 域名 |
| OpenProvider | mock | Mock 数据 | Mock 写入 | Mock 数据 | 新账号导入 60 个演示域名 | 仅本地演示 |
| 西部数码 | 未接入 | 无 | 无 | 无 | 无 | 账号页显示待接入 |
| Truehost | 未接入 | 无 | 无 | 无 | 无 | 账号页显示待接入 |

## 账号与凭证模型

- `provider_accounts.kind` 区分 **live** 与 **mock**。不是“provider 是 Spaceship 就一定走真实 API”，种子 mock 账号仍必须走 MockProvider。
- 适配器选择由 `(provider, kind)` 决定；只按 provider 选择会把 mock Spaceship/Hostinger 账号误发到真实 API。这是本轮修复过的高风险点。
- Spaceship 使用 **API Key + API Secret**，请求头为 `X-Api-Key` / `X-Api-Secret`。
- Hostinger 使用 **单个 Bearer Token**，请求头为 `Authorization: Bearer <token>`。表单只显示 API Token，`apiSecret` 存空字符串。
- 凭据用 AES-256-GCM 加密后写入 SQLite；依赖 `data/master.key`。丢失该文件后旧凭据无法解密，需要重新录入；备份数据库时同时备份 `master.key`。
- API Key / Secret / Token 不进入前端响应、导出文件或应用日志。服务端连接测试和同步都使用数据库中的密文。

## Spaceship API

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL | `https://spaceship.dev/api/v1` |
| 认证 | `X-Api-Key` + `X-Api-Secret` |
| 权限 | 读取需要 `domains:read`；NS 写入需要 `domains:write` |
| 列表 | `GET /v1/domains?take=100&skip=0&orderBy=name` |
| 详情 | `GET /v1/domains/{domain}` |
| NS 写入 | `PUT /v1/domains/{domain}/nameservers`，body 使用 `provider: "custom"` + `hosts` |
| 列表限流 | 300 请求 / 300 秒 / 用户 |
| 详情限流 | 5 请求 / 300 秒 / 域名 |
| NS 写入限流 | 5 请求 / 300 秒 / 域名 |

### 已实现并验证

- 分页拉取全部域名，`take` 最大 100；13 个账号共 1,212 个域名全部入库。
- 列表响应已包含状态、到期、自动续费、EPP、暂停、隐私和 NS，不需要逐域名补详情。
- 状态映射覆盖 `registered / grace1 / grace2 / redemption`、验证状态、暂停、`pendingDelete`、`pendingTransfer` 和 30 天到期窗口。
- NS 更新使用 custom hosts，写入后调用详情接口回读，并按集合比较，不依赖返回顺序。
- 首个 402 域名账号实测：全部 `registered`；13 个 `clientHold` 映射为停用；13 个 `clientTransferProhibited` 映射为锁定；无 30 天内到期项。
- 数百域名首次同步约 6 秒；实测 406 域名账号 5.9 秒。

### 限制与未覆盖

- 不返回续费日期；本地 `renewalAt` 为空，界面显示 `—`。
- 应用层 NS 输入限制为 2–6 个；Spaceship API 支持 2–12 个。没有暴露 `provider: "basic"` 的“恢复 Spaceship 默认 NS”操作。
- 没有注册、购买、转移、续费、删除、DNS 记录管理。
- 域名详情页读取本地 SQLite，不会按单域名实时刷新；只提供账号级手动同步。
- NS 写入没有对真实域名执行过；fixture 覆盖了请求体、回读、422 已匹配和错误映射。
- 只读账号默认不可选域名；要执行 NS 变更必须切为可写，并确认 API Key 具备 `domains:write`。

### 常见失败

| 现象 | 判断与处理 |
|---|---|
| 401 / 403 | API Key/Secret 无效或缺少 scope；检查 `domains:read` / `domains:write` |
| 429 | 触发限流；等待后重试，不并发重试 |
| 422 “already set” | 先回读当前 NS；如果已等于目标，按成功处理 |
| 同步失败 | 账号保留为 `error`；在账号页点“同步”重试，不需要重新输入凭据 |
| 详情与列表不一致 | 以最新同步结果为准；域名详情页不会实时调用注册商 |

## Hostinger API

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL | `https://developers.hostinger.com` |
| 认证 | `Authorization: Bearer <API Token>` |
| 限流 | 官方文档 90 请求 / 分钟 |
| 列表 | `GET /api/domains/v1/portfolio` |
| 详情 | `GET /api/domains/v1/portfolio/{domain}` |
| NS 写入 | `PUT /api/domains/v1/portfolio/{domain}/nameservers`，body 为 `ns1`、`ns2`、可选 `ns3`、`ns4` |

### 已实现并验证

- 单 Token 连接测试；服务端调用列表接口校验 Token。
- 列表返回全部域名；实测为普通 JSON 数组，不是分页对象。
- 仅对 `status=active` 且 `type=domain` 的域名逐个请求详情；`pending_verification`、`domain_transfer` 等未注册完成条目只使用列表字段。
- 详情映射名称服务器、锁定、隐私、到期和状态；列表-only 条目通过 `flags.detailMissing` 标记。
- 单个测试账号实测 35 个域名：25 个 `active`，10 个 `pending_verification`；25 个 active 均有 NS、锁定和隐私信息。
- 账号级“同步”按钮实测成功，35 个域名约 35 秒，页面无控制台错误。
- NS 写入最多 4 个 hosts；超过 4 个直接返回 `TOO_MANY_NAMESERVERS`，不发请求。写入后回读详情并按集合比较。

### 限制与未覆盖

- 列表接口实测返回数组；OpenAPI 该路径未列出分页参数，代码按单次全量处理。若后续账号规模很大或官方增加分页，需要重新核对。
- 列表不含 NS、锁定、隐私；这些字段只能从详情接口获取，因此同步成本随 active 域名数量增长。
- 详情请求间隔 800ms，控制在 90 请求/分钟内；35 个域名约 35 秒。大账号同步会明显变慢，且当前是创建/同步请求内同步执行。
- `pending_verification`、`domain_transfer` 等未注册完成条目的详情接口会返回 404（`Domain is not registered at Hostinger.`）；代码不请求这些详情。
- 列表与详情状态枚举不完全一致；映射表同时覆盖两套枚举。
- 不返回自动续费状态；`autoRenew` 固定为 false，但 `PROVIDER_AUTO_RENEW_KNOWN.hostinger=false`，界面显示 `—`，CSV 留空，不能当成“关闭”。
- NS 最多 4 个；统一 NS 向导允许 2–6 个，选择 5–6 个时 Hostinger 域名会在执行阶段逐项失败，错误信息明确但预览不会提前阻断。
- 没有购买、转移、续费、WHOIS、转发、DNS 记录管理。
- NS 写入没有对真实域名执行过；fixture 覆盖请求体、回读、422 已匹配、超过 4 个和错误映射。
- Excel 测试账号中的 Token 已作为只读账号导入；Excel 本身不是通用导入源。

### 常见失败

| 现象 | 判断与处理 |
|---|---|
| 401 | Token 无效或过期；重新生成 API Token |
| 429 | 触发 90/min 限流；按 `Retry-After` 等待，不同步并发多个账号 |
| 404 `Domain is not registered at Hostinger` | 该域名仍在 pending/transfer 状态；使用列表字段即可，不重试详情 |
| 同步很慢 | 正常现象：每个 active 域名一次详情请求，且按 800ms 节流 |
| 自动续费显示 `—` | Hostinger 域名 API 不提供该字段，不是“关闭” |
| NS 5–6 个执行失败 | Hostinger 最多 4 个；减少到 4 个以内 |

## Mock 与未接入平台

- OpenProvider 当前是 **Mock**：连接测试不访问网络，新增账号导入 60 个演示域名；NS 变更只更新本地 SQLite。
- 种子 mock 账号使用 `kind=mock`，即使 `provider=spaceship/hostinger` 也必须走 MockProvider。
- 西部数码、Truehost 在 `PROVIDER_AVAILABILITY` 中不可用，账号页显示待接入；不要用 mock 能力冒充真实接入。
- Mock 数据适合界面和流程验收，不适合判断真实注册商状态、到期或 NS。

## 跨平台行为与实现约束

- **首次同步在账号创建请求内执行**：先测试连接，再写账号，再同步域名。同步失败时账号保留为 `error`，可手动重试；不会自动回滚已创建账号。
- **同步会删除陈旧域名**：重新同步时删除该账号下已不在注册商列表中的域名；同时清理同名的 Mock 域名，避免真实/演示重复。
- **域名唯一性**：已删除全局 `domains_name_unique`，保留 `(account_id, name)` 唯一约束；跨账号同名域名允许存在。
- **域名 ID 稳定**：同步使用 `ON CONFLICT(account_id, name) DO UPDATE`，已有域名保留原 ID，操作记录不会因重新同步丢失关联。
- **NS 写入安全链**：预览只读、确认后执行、`Idempotency-Key`、逐域名结果、写入后回读、回读失败标记 `unknown`、部分成功不汇总成成功。
- **只读默认**：新账号默认 `read_only`；切换可写必须显式确认。只读账号的域名在列表中禁用选择。
- **自动续费**：`PROVIDER_AUTO_RENEW_KNOWN` 决定是否展示；Hostinger 未知显示 `—`，CSV 留空；Spaceship 使用 API 值。
- **连接测试必须用保存的密文**：`POST /accounts/:id/test` 解密数据库凭据；不要退回空凭据测试，否则真实账号会误报失败。
- **Mock 账号同步**：`POST /accounts/:id/sync` 对 `kind=mock` 返回 `SYNC_NOT_SUPPORTED`，不重新生成域名。
- **导入**：Spaceship CSV 默认 `~/Desktop/deploy_configs/spaceship_config.csv`，可用 `DD_SPACESHIP_CONFIG` 覆盖；导入弹窗逐行检测、可导入所选或全部，已存在标签跳过。Hostinger Excel 目前是人工/一次性来源，不是通用导入功能。

## 导入与运维注意事项

- **默认配置文件**
  - Spaceship：`~/Desktop/deploy_configs/spaceship_config.csv`，需要 `account`、`api_key`、`api_secret` 列。
  - Hostinger：本轮测试使用 `~/Desktop/deploy_configs/新域名商-测试账号.xlsx` 的 `Sheet1!G2`；这是本机验证记录，不是运行时默认导入源。
- **环境变量**
  - `DD_SPACESHIP_CONFIG`：覆盖 Spaceship CSV 路径。
  - `SPACESHIP_API_BASE`：测试用，覆盖 Spaceship API 基址。
  - `HOSTINGER_API_BASE`：测试用，覆盖 Hostinger API 基址。
  - `HOSTINGER_DETAIL_DELAY_MS`：测试用，覆盖详情请求间隔，默认 800ms。
- **凭据安全**：不要把 CSV/Excel/Token 提交到仓库；`data/` 已被 `.gitignore` 排除。日志只记录账号 ID、行号、结果，不记录 Token。
- **备份**：备份 `data/domain-dashboard.sqlite` 时同时备份 `data/master.key`，否则恢复后无法解密旧凭据。
- **限流**：Spaceship 列表 300/300s、Hostinger 90/min。不要并发同步多个大账号；失败后等待再重试，不用并发重试绕过限流。
- **同步耗时**：Spaceship 数百域名约数秒；Hostinger 按 active 域名逐个详情，35 个约 35 秒。同步期间页面保持“同步中”，不要重复点击。
- **失败重试**：账号状态为 `error` 时先看账号页提示或日志，再点“同步”；凭据错误需要编辑账号重新测试，限流/网络错误可直接稍后重试。
- **服务验证**：生产构建后从实际入口 `http://127.0.0.1:8765/` 走查；健康检查为 `/api/v1/health`。只在临时端口通过不算完成。

## 已知缺口与后续验证

- **真实 NS 写入验证**：Spaceship 和 Hostinger 都需要一个明确测试域名、目标 NS、可写账号和相应权限；当前只做了 fixture 测试。
- **Hostinger 大账号同步**：详情请求是串行且节流的；账号规模增大后需要异步任务中心、断点续跑或详情懒加载。
- **Hostinger 列表分页**：当前实测为数组；如果官方后续加分页，需要更新同步循环并补 fixture。
- **Hostinger 自动续费**：域名 API 不返回；如需该字段，需要评估 billing subscription 接口及其字段语义，不能猜。
- **Spaceship 续费日期**：API 不返回，界面保持 `—`。
- **Hostinger 5–6 个 NS**：预览阶段不会提前阻断，只在执行阶段逐项失败；如经常使用，应在预览中按 provider 增加限制风险。
- **Excel 批量导入**：当前只有 Spaceship CSV 导入；Hostinger Excel 需要单独的解析与凭证映射设计，不应把 Excel 路径硬编码进通用导入。
- **其他平台**：OpenProvider 仍为 Mock；西部数码、Truehost 未接入。真实接入前先做只读抽样和字段对照。
- **功能面**：同步任务中心、完整审计页、设置页、深色模式、DNS 记录、通知、续费/注册/转移/删除仍未实现。
- **Kumo 迁移**：ADR-0003 的正式页迁移已暂缓；当前页面继续使用自研组件，恢复条件见 ADR。

## 验证与复现

```shell
pnpm check
pnpm build
pnpm start
```

打开 `http://127.0.0.1:8765/`，重点走查：

- 账号页：live 账号显示“真实”、域名数和“同步”；mock 账号显示“Mock”。
- 域名页：按账号筛选；Hostinger 自动续费列显示 `—`；pending 域名显示“待验证”且无到期/NS。
- 域名详情：真实账号显示 NS、锁定、隐私；只读账号的 NS 变更按钮禁用。
- Spaceship 导入：打开“从配置文件导入”，确认路径、逐行检测、已存在跳过和“导入全部”。
- 健康接口：`/api/v1/health` 返回 `status: ok`。

## 相关文档

- [Spaceship 真实接入](design/spaceship-live.md)
- [Hostinger 真实接入](design/hostinger-live.md)
- [API 契约](design/api-contract.md)
- [架构设计](architecture.md)
- [README](../README.md)
