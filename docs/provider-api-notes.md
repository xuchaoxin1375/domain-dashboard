## 域名注册商 API 接入状态与限制

这份文档汇总当前已接入注册商 API 的实际能力、验证范围、已知限制和运维注意事项，也记录已调研但未接入平台的契约与阻塞点。它面向后续维护者与代理，重点是“哪些能用、哪些不能假设、失败时怎么判断”，实现细节分别放在各 provider 的设计文档里。

最后更新：2026-12-26。2026-12-26 完成同步节流与并发优化（SPEC-0045）：各注册商按限流粒度接入进程内共享节流队列，首个请求不额外等待、按请求开始时间计算间隔，详见 [注册商同步节流与并发优化](design/sync-rate-limit-optimization.md) 与 [SPEC-0045](specs/0045-sync-rate-limit-optimization.md)。Dynadot 已按官方 RESTful API v2 文档完成只读同步与 NS 写入/回读接入（`GET /accounts/info`、`GET /domains?status=all`、`GET /domains/{domain}`、`PUT /domains/{domain}/nameservers`），**当前无真实账号/沙箱凭据，真实 API 未验证**，仅通过 fixture/单测与构建验收（见 [Dynadot 真实接入](design/dynadot-live.md) 与 [SPEC-0041](specs/0041-dynadot-live.md)）。OpenProvider 已完成真实接入并用生产 token 实测同步，另提供只读账单查询（余额、交易、支付、发票）；NameSilo 已完成真实接入并用配置目录 API Key 只读验证连接、同步 1 个域名，另提供只读账单查询（`getAccountBalance`/`listOrders`/`orderDetails`），两家 NS 写入均已实现但未真实执行；Wix 已升级为 Premium Assets V2 自动发现与到期/续费字段同步（2026-12-24 真实账号同步 10 个域名，见 [Wix 账号域名资产自动发现与到期续费接入](design/wix-premium-assets.md) 与 [SPEC-0035](specs/0035-wix-premium-assets.md)），`registered-domains` 的 `GET` 回读仍因 Wix 平台内部权限返回 403，NS 写入 `PATCH` 已用真实域名验证成功并生效、回读仍不可用（写入未报错而无法回读时按“推测成功”记录）；Ultahost 已完成真实接入（单个 API Key、分页列表 + 逐域名详情、可写 NS 但无回读接口、专用 `ULTAHOST_PROXY` 应对 Cloudflare 挑战），验证结果见下文与 [Ultahost 真实接入](design/ultahost-live.md)；Truehost 部分为官方文档调研，**未接入、未实测**。2026-12-15 新增名称服务器长清单批次执行，live 写入按每域名 2 秒保守节流，**仍未用真实域名验证**（Wix 除外）。

## 当前状态快照

以下数量是 2026-12-18 本机实测快照，不是固定契约；同步、导入或删除账号后都会变化。2026-12-18 已实现 Wix 受限接入，用户已导入 1 个 Wix 账号并触发强制同步，但因 Wix 平台对 `registered-domains` 返回 403 失败（凭据与域名清单已保存，无域名入库），因此下表域名统计未包含 Wix；账号总数含该 Wix 失败账号。同日完成 Ultahost 真实接入：本机 `.env` 配置 `ULTAHOST_PROXY=http://127.0.0.1:7897` 绕过 Cloudflare 挑战后，实际入口导入并同步 1 个 Ultahost 账号/1 个域名（`entryhardware24us.com`）。

| 项目 | 当前值 |
|---|---|
| 账号总数 | 28（Spaceship 23、Hostinger 1、OpenProvider 1、NameSilo 1、Wix 1、Ultahost 1；含 1 个同步 403 的 Wix 账号） |
| live 账号 | 28（Spaceship 23、Hostinger 1、OpenProvider 1、NameSilo 1、Wix 1、Ultahost 1） |
| mock 账号 | 0（2026-12-14 已删除种子 Mock 账号） |
| 域名总数 | 887 |
| live 域名 | 887（Spaceship 785、Hostinger 26、OpenProvider 68、NameSilo 7、Ultahost 1；Wix 0） |
| mock 域名 | 0 |
| `pnpm check` | 通过，0 error；shared 25、server 361 通过 + 2 跳过、desktop 21、web 29、ops 25、windows 5、electron 6；Biome 222 条既有 warning |
| 生产构建与实际入口 | 通过；`pnpm build` 首屏预算通过；实际入口 `http://192.168.1.22:8765/` 已重启加载新构建，页面无控制台错误 |

2026-12-24 更新：Wix 已改为 Premium Assets 自动发现并真实同步 10 个已购域名（到期 2027-12-17、自动续费开启、隐私关闭）；以下数量快照仍为 2026-12-18 口径，实时数量以实际入口为准。

2026-12-14 已删除 3 个种子 Mock 账号（建站项目、投资组合、个人主账号）和 1,000 条演示域名；`mock.seed_version` 保留，现有数据库重启不会重新生成。Mock 账号仍可在账号页手动新增。

所有 live 账号当前默认**可写**；2026-12-14 通过数据库迁移把原有只读账号切换为可写。NS 写入路径已经实现并有 fixture 测试，但**没有对任何真实域名执行写入**。需要只读保护时可在账号编辑中切回只读。

## 平台能力矩阵

| 平台 | 接入状态 | 读取 | NS 写入 | 自动续费 | 单账号同步成本 | 实测范围 |
|---|---|---|---|---|---|---|
| Spaceship | live | 列表 + 详情字段一次返回 | 支持 custom hosts，写入后回读 | API 返回，已入库 | 数百域名约数秒 | 13 个账号、1,212 域名 |
| Hostinger | live | 列表 + 活跃域名详情（按请求开始时间 700ms 间隔节流，约 85.7 次/分 < 90/分钟） | 支持最多 4 个 hosts，写入后回读 | API 不返回，显示 `—` | 1 次列表 + 26 个详情 = 27 次请求实测 **21.46 秒**（优化前约 37 秒） | 1 个账号、26 域名（2026-12-26 优化前后实际入口只读同步） |
| OpenProvider | live | 列表一次返回状态、日期、自动续费、锁定、隐私和 NS；分页 `limit/offset`；详情 `GET /v1/domains/{id}`；只读账单 `GET /v1/resellers?with_settings=true`（余额/预留余额/币种）、`/v1/transactions`、`/v1/payments`、`/v1/invoices`（`limit`/`offset` 分页） | 支持 `PUT /v1/domains/{id}` 的 `name_servers`，写入后回读；使用 `ns_group` 的域名先清空分组，该路径未实测 | API 返回 `autorenew`（on/off/default） | 21 域名一次同步，约数秒；账单摘要与单页列表各 1 次只读请求 | 1 个账号、68 域名；真实只读同步与账单查询（余额/15 支付/73 交易/0 发票），未执行写 |
| NameSilo | live | 分页 `listDomains?pageSize=1000` + 逐域名 `getDomainInfo`（全进程按 `namesilo:ip` 共享 1000ms 请求开始间隔，同步/账单/写入/回读共用），补全状态、到期、NS、锁定、隐私、自动续费与注册日期；只读账单 `getAccountBalance`、`listOrders`、`orderDetails` | 支持 `changeNameServers` 的 `ns1..ns13`（应用层仍限 2–6 个），写入后等待节流并回读 `getDomainInfo` | API 返回 `auto_renew`（Yes/No） | 1 域名约 1 秒（1 次列表 + 1 次详情，首请求立即）；9 个账号 341 域名 350 次请求实测 **6 分 0.6 秒**（350 秒为每 IP 每秒 1 次政策下限）；账单总览至少 1 个间隔 | 1 个账号、1 域名真实只读同步与账单查询；2026-12-26 本机 9 个 NameSilo 账号共 341 域名优化前后只读同步；未执行写 |
| Wix | live（Premium Assets 自动发现；NS 写入已真实验证，回读仍 403） | `POST /premium-assets/v2/premium-assets/query`（`Manage Premium Subscriptions`，`targetAccountId`，每页 100 条，游标分页）自动发现 `domainsData.domain` 资产，读取状态、到期日、`renewalType` 自动续费、隐私、`validInRegistrar`、DNSSEC/保险购买项、赎回期与账期；按域名过滤/去重，不依赖外部清单 | `PATCH /domains/v1/registered-domains/{domain}` 更新恰好 2 个 NS 已真实验证生效（2026-12-24 `epicesensfr.com`）；`GET` 回读仍 403，写入未报错时操作项按 `presumed_success`（推测成功）记录并保留 `READBACK_UNVERIFIED`；不读取当前委派 NS | API 返回 `renewalType`（`AUTO_RENEW_ON`/`AUTO_RENEW_OFF`/`MANUAL`，未知按域名标记未知） | 单页 100 条；10 个域名 1 页约 1 秒内；多页按请求开始时间默认 1000ms 间隔（`WIX_DETAIL_DELAY_MS` 覆盖） | 真实账号 10 个域名只读同步（2026-12-24）；`registered-domains` GET 仍 403；NS 写入真实执行 1 次（2026-12-24，PATCH 生效、回读不可用） |
| Ultahost | live（NS 写后无回读） | 分页 `GET ?action=get_domains&limit=100&offset=N`（按 `meta.has_more`/`next_offset` 推进）+ 逐域名 `GET ?action=get_domain&domainid=<id>`（按 API Key 共享 1000ms 请求开始间隔，列表/详情/资料刷新/写入共用）读取状态、注册/到期/续费日期、`donotrenew` 自动续费、`idprotection` 隐私、`is_premium`、`registrar`；**不返回 NS 与锁定** | `POST {action:"update_nameservers", domainid, ns1..ns5}`，支持 2–5 个 NS；**无当前 NS 读取端点、写后无法回读**，写入请求未报错时操作项标记 `presumed_success`（推测成功，保留 `READBACK_UNVERIFIED`）；HTTP/业务成功校验收货响应 `domainid`/`ns1..ns5` 回显（仅受理确认，非回读） | API 返回 `donotrenew`（0 开启自动续费、1 关闭）；单账号 50 域名 52 次请求约 52 秒；lane 并发 8，不同 API Key 账号并行，**8 账号实测 52.48 秒**（优化前串行约 10 分 18 秒） | 1 个账号、1 域名（`entryhardware24us.com`，id `117404`）早期代理只读验证；2026-12-26 本机 8 个 Ultahost 账号共 395 域名优化前后真实只读同步；NS 写入仅 fixture 验证，未真实执行 |
| Dynadot | live（文档接入，未真实账号验证） | `GET /domains?status=all&page=1&page_size=100` 分页，响应 `data.domain_info_list[]` + `data.pagination_result {page,page_size,total,has_next_page}`，一次返回状态、注册/到期日期、`glue_info` NS、锁定、隐私、自动续费；`GET /domains/{domain}` 单域名详情；`GET /accounts/info` 账号资料（仅取 `username` 与 `account_contact.name/email`）；请求按 API Key 共享 1000ms 请求开始间隔 | `PUT /domains/{domain}/nameservers` body `{nameserver_list}`（应用层 2–6 个），写入后等待间隔并 `GET /domains/{domain}` 回读；匹配→succeeded、非空不一致→unknown、空回读/失败→presumed_success（`READBACK_UNVERIFIED`） | 读取 `renew_option`（`auto`/`auto-renew` → 开启；`donot`/`reset`/`manual` 等 → 关闭；缺失未知）；`PROVIDER_AUTO_RENEW_KNOWN.dynadot=true` | 单页 100 条、无逐域名详情；默认 1000ms 开始间隔、lane 并发 3（不同 API Key 账号可并行，Regular 限流 60 次/分钟/Key） | 无真实账号；官方文档实读（Beta）+ fixture/单测/构建验收；真实连接测试、同步与 NS 写入均未执行 |
| 西部数码 | 未接入 | 无 | 无 | 无 | 无 | 账号页显示待接入 |
| Truehost | 未接入（已调研） | 无全量列表端点；按域名 `POST /domains/{domain}/sync` | 官方文档：`GET/POST /domains/{domain}/nameservers`，最多 5 个 | 文档未提供，不能假设 | 未实测；每域名 sync 1 次，读 NS 再加 1 次 | 无真实账号；官方 Reseller API 文档 |

## 账号与凭证模型

- `provider_accounts.kind` 区分 **live** 与 **mock**。不是“provider 是 Spaceship 就一定走真实 API”，`kind=mock` 的账号仍必须走 MockProvider。
- 适配器选择由 `(provider, kind)` 决定；只按 provider 选择会把 mock 账号误发到真实 API。账号页新增“创建 Mock 演示账号”开关，不再依赖某个注册商是否 live 来创建 mock。
- Spaceship 使用 **API Key + API Secret**，请求头为 `X-Api-Key` / `X-Api-Secret`。
- Hostinger 使用 **单个 Bearer Token**，请求头为 `Authorization: Bearer <token>`。表单只显示 API Token，`apiSecret` 存空字符串。
- OpenProvider 支持两种模式：用户名/密码存 `apiKey` / `apiSecret`，服务端登录换 48 小时 token 并在进程内缓存；API Token 模式把 token 存 `apiKey`，`apiSecret` 为空。表单可切换两种模式。
- NameSilo 使用**单个 API Key**：`apiKey` 存 key，`apiSecret` 为空字符串；请求按协议以查询参数 `key=<API_KEY>` 传递。表单字段显示“API Key”，不要求 API Secret。
- Wix 使用 **Account ID + API Key**：`apiKey` 存 API Key，`accountId` 存 Wix Account ID（GUID），`apiSecret` 为空字符串；请求头为 `Authorization: <API_KEY>`（不加 `Bearer`）与 `wix-account-id: <ACCOUNT_ID>`。Wix API Key 实测长度可超过 500 字符，凭据 schema 上限放宽到 4096。配置只需 Account ID 与 API Key，域名由 Premium Assets 自动发现；`domains` 为可选兼容字段，不要求 API Secret。
- Ultahost 使用**单个 API Key**：`apiKey` 存 key，`apiSecret` 为空字符串；请求头为 `x-api-key: <API_KEY>`（官方文档也接受 `Authorization: Bearer`，本接入使用 `x-api-key`）；`ultahost.csv` 的 `password` 忽略。表单字段显示“API Key”，并提示官方 API 不返回当前 NS/锁定、`ULTAHOST_PROXY` 用途。
- Dynadot 使用 **API Key + API Secret**：`apiKey` 存 API Key，`apiSecret` 存 API Secret；`dynadot.csv` 支持 `account`/`label`、`api_key`、`api_secret`（别名 `apiKey`/`key`、`secret`），缺少任一标记 `missing`，预览掩码；凭据用 AES-256-GCM 加密。官方文档为 Beta，暂无真实账号验证；`GET /accounts/info` 只读刷新 `account_contact.email` 与 `account_contact.name`，地址/电话/余额/花费等不入库、不返回、不记录。
- 凭据用 AES-256-GCM 加密后写入 SQLite；依赖 `data/master.key`。丢失该文件后旧凭据无法解密，需要重新录入；备份数据库时同时备份 `master.key`。
- API Key / Secret / Token 不进入前端响应、导出文件或应用日志。服务端连接测试和同步都使用数据库中的密文。Wix 联系人、TLD 特定税号/证件数据、待验证邮箱与 `subscriptionId` 也不入库、不写日志或不返回前端。Ultahost 的 `userid`/`orderid`/`subscriptionid`/`additionalnotes`/`reminders`、金额/支付方式与代理 URL 凭据也不入库、不写日志或不返回前端。
- 账号资料只落库白名单四字段 `profile.loginName/email/name/externalId`（`loginName` 仅由配置 CSV 提供）及逐字段来源 `profileSources`（`config`/`api`，历史值 `null`）；OpenProvider/Ultahost/Dynadot 在连接测试或同步成功后额外发起一次只读资料请求，API 只写非空字段（同值也把来源更新为 `api`）并保留 `loginName`，失败不改变主结果、不写 `lastError*` 或旧资料，日志不输出资料值。地址、电话、税号、`uuid`/`credit` 等字段不保存、不返回、不导出；CSV 的 `email_password`/`password`/`address`/`phone` 等列也不进入资料。无资料端点的注册商（Spaceship/Hostinger/NameSilo/Wix）可在 `accounts.prefillMissingProfileFromConfig` 开启（默认）时由账号列表/导出读取前按配置 CSV 补全缺失字段，来源记 `config`（见 [SPEC-0033](specs/0033-account-profile-config-prefill.md)）。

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
- 账号默认 `read_write`；要执行 NS 变更仍必须确认 API Key 具备 `domains:write`。切为 `read_only` 后其域名不可选。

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
- 详情及列表请求共用同一 token 的进程内节流队列，默认按请求开始时间间隔 700ms（约 85.7 次/分钟，低于 90 次/分钟上限，留出余量）；首个请求不额外等待。2026-12-26 实测 26 个域名（26 个详情 + 1 次列表 = 27 次请求）：优化前约 37 秒，优化后 **21.46 秒**；实际入口耗时证据见 [SPEC-0045](../specs/0045-sync-rate-limit-optimization.md)。大账号同步仍随 active 域名数线性增长，且当前是在同步任务内执行。
- `pending_verification`、`domain_transfer` 等未注册完成条目的详情接口会返回 404（`Domain is not registered at Hostinger.`）；代码不请求这些详情。
- 列表与详情状态枚举不完全一致；映射表同时覆盖两套枚举。
- 不返回自动续费状态；`autoRenew` 固定为 false，但 `PROVIDER_AUTO_RENEW_KNOWN.hostinger=false`，界面显示 `—`，CSV 留空，不能当成“关闭”。
- NS 最多 4 个；统一 NS 向导允许 2–6 个，选择 5–6 个时 Hostinger 域名会在执行阶段逐项失败，错误信息明确但预览不会提前阻断。
- 没有购买、转移、续费、WHOIS、转发、DNS 记录管理。
- NS 写入没有对真实域名执行过；fixture 覆盖请求体、回读、422 已匹配、超过 4 个和错误映射。
- Excel 测试账号中的 Token 已作为账号导入；Excel 本身不是通用导入源。

### 常见失败

| 现象 | 判断与处理 |
|---|---|
| 401 | Token 无效或过期；重新生成 API Token |
| 429 | 触发 90/min 限流；按 `Retry-After` 等待，不同步并发多个账号 |
| 404 `Domain is not registered at Hostinger` | 该域名仍在 pending/transfer 状态；使用列表字段即可，不重试详情 |
| 同步很慢 | 正常现象：每个 active 域名一次详情请求，按 90 次/分钟额度以 700ms 开始间隔节流 |
| 自动续费显示 `—` | Hostinger 域名 API 不提供该字段，不是“关闭” |
| NS 5–6 个执行失败 | Hostinger 最多 4 个；减少到 4 个以内 |

## OpenProvider API（live，读写 NS、关闭 DNSSEC；只读账单）

2026-12-14 完成真实接入：支持用户名/密码自动登录换 token，也支持直接填 API Token；连接测试、账号创建、手动同步、列表/详情/导出使用真实数据。NS 写入通过 `PUT /v1/domains/{id}` 实现，`OPENPROVIDER_CAPABILITIES.updateNameservers=true`；尚未用真实域名执行写入。2026-12-17 增加只读账单查询（余额、交易、支付、发票）。2026-12-21 增加 DNSSEC 状态读取与单域名关闭（`is_dnssec_enabled=false` + `dnssec_keys=[]`，写入前读取、写入后回读）；fixture 测试通过，**真实写入与请求体接受语义未实测**。OpenProvider 内部转移（`type=INTERNAL_TRANSFER`）会把 NS 重置为默认 NS 组（常见 `dns-openprovider`），域名状态仍可能为 `ACT`；`raw_json` 保留 `type`、`order_date`、`active_date`、`last_changed`、`ns_group`、`reseller_id` 等字段，排查域名无法解析时先比较当前 NS 与 CF 分配 NS，不要只看状态。设计说明见 [OpenProvider 真实接入](design/openprovider-live.md)、[OpenProvider 账单查询](design/openprovider-billing.md) 与 [DNSSEC 控制与 NS 变更防护](design/dnssec-control.md)。

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL | `https://api.openprovider.eu/v1` |
| 沙箱 | 控制面板 `https://cp.sandbox.openprovider.nl`；API 主机 `https://api.sandbox.openprovider.nl`。本轮未用沙箱账号验证 |
| 账号要求 | reseller 账号；API 默认关闭，需在 Account overview → Contact persons → API 为具体联系人开启；部分 TLD 还需先签 registry contracts |
| 认证 | 用户名/密码：`POST /v1/auth/login`，body `{username, password}`，返回 `data.token`；API Token：直接作为 Bearer |
| Token 有效期 | 48 小时；用户名/密码模式在进程内缓存 47 小时，不写数据库；API Token 模式过期后需手动更新 |
| 列表 | `GET /v1/domains?limit=100&offset=0`；响应 `data.results[]` 和 `data.total` |
| 详情 | `GET /v1/domains/{id}`；本轮同步不逐域名请求 |
| 更新域名 / NS | `PUT /v1/domains/{id}`；写 `name_servers`；原域名使用 `ns_group` 时同时发送 `ns_group: ""` 清空分组，再回读详情 |
| DNSSEC 读取 / 关闭 | 列表与详情已返回 `is_dnssec_enabled`、`dnssec`（`signedDelegation` / `unsigned`）与 `dnssec_keys[]`；关闭使用 `PUT /v1/domains/{id}` 提交 `{ is_dnssec_enabled: false, dnssec_keys: [] }` 并 `GET` 回读；超时/回读未确认不更新本地状态 |
| 只读账单（已验证） | `GET /v1/resellers?with_settings=true`（`balance`/`reserved_balance`/`settings.currency`）；`GET /v1/transactions`、`/v1/payments`、`/v1/invoices` + `limit`/`offset` 分页；不发送 `order`/`order_by`（实测 `code=871`），`with_settings` 必须为 `true`（`1` 返回 `code=80`） |
| 只读账号资料（刷新） | 连接测试或域名同步成功后复用同一 `GET /v1/resellers?with_settings=true`，只提取 `id` → `externalId`、`email` → `email`、`name.full_name`（回退 `first_name + last_name`，再回退 `company_name`）→ `name`；地址/电话/locale/settings 等不落库；失败仅记录安全告警，不改变主操作结果 |
| 其他能力 | 注册、转入、续费、删除、DNS zone/record、SSL、billing、customers 等 |

### 限流

OpenProvider 不是单一“每分钟 N 次”的配额，而是按调用模式限制；相同参数的重复调用风险最高。

| 请求类型 | 限制与后果 |
|---|---|
| 相同参数的调用（`identical calls`，不含 `createDomainRequest`、`checkDomainRequest`、`generateTokenAuthRequest`、`createCustomerPhoneVerificationRequest`） | 300 次 / 300 秒；超限返回 `10005 Access denied`，需要到控制台手动移除黑名单 |
| `checkDomainRequest` | 20 次 / 300 秒；部分 TLD 为 60 次 / 60 秒 |
| `createDomainRequest` | 15 次 / 300 秒 |
| 登录 / token 生成 | 30 次 / 60 秒 |
| 失败登录 | 100 次 / 3600 秒；封禁约 20 分钟 |
| `.eu` 无效操作 | 10 次错误 / 1200 秒；需要联系 OpenProvider 支持解除 |

### 同步与字段映射

- 列表分页 `limit=100`，按 `total` 和 `results.length` 推进；空页停止。
- 列表响应已包含同步所需的状态、日期、自动续费、锁定、隐私和 NS，不需要逐域名详情。
- `expiresAt` 取 `renewal_date`，缺失时回退 `expiration_date`；`renewalAt` 同时记录 `renewal_date`。
- 状态映射：
  - `ACT` + 未临近到期 → `active`；30 天内 → `expiring`；已过 → `expired`
  - `ACT` + `is_client_hold_enabled` → `suspended`
  - soft quarantine → `grace`；hard quarantine / `restorable_until` / `RRQ` → `redemption`
  - `REQ` + `type=TRANSFER` → `transferring`；`REQ` / `PEN` / `PRE` → `pending_verification`
  - `SCH` → `transferring`；`DEL` → `pending_delete`；未知 → `unknown`
- `autorenew`：`on` → 开启，`off` → 关闭；`default` 暂按关闭保存，`flags.autoRenewRaw` 保留原值。
- 授权码 `auth_code`、`internal_auth_code`、`trade_auth_code` 在入库前剔除；不在日志、前端或 CSV 中出现。
- 内部转移与 NS 重置：`INTERNAL_TRANSFER` 会把域名 NS 重置为账号默认 NS 组（常见 `dns-openprovider` → `ns1/2/3.openprovider.*`），原自定义 NS 被覆盖；域名状态仍可能是 `ACT`，Cloudflare zone 也可能继续显示 `active`。同步与排查时应以 `nameservers_json` 与公共 DNS/RDAP 为准，恢复需在转移后的账号清空 `ns_group` 并重写该 zone 分配的 NS 后回读。
- 只读账单：`/resellers?with_settings=true` 返回 `balance`、`reserved_balance` 与 `settings.currency`；`transactions` 的 `total` 取 `total.reseller`（回退 `product`）；`payments` 的 `amount` 取 `amount.reseller`（回退 `product`）；`invoices` 当前账号为空，响应仅 `{ total: 0 }`（无 `results`），规范化为空列表；发票 `invoice_url`/`attachment_url` 仅保留 `http(s)` 链接；时间文本保留 `YYYY-MM-DD HH:mm:ss` 原文。账单结果不落库、不写日志值，响应 `Cache-Control: no-store`，不调用任何财务写操作。
- 账号资料刷新：成功连接测试/同步时只发起 1 次只读 `/resellers?with_settings=true`，只把数字/数字字符串 `id`、非空 `email` 与姓名（`full_name` 优先，其次 `first_name + last_name`，最后 `company_name`）合入账号资料并保留 `loginName`；API 响应中的地址、电话、locale、settings 等不写入、不返回、不记录。资料请求失败不使测试/同步失败，不写 `lastError*` 或覆盖旧资料；账单摘要接口保持只返回余额/预留余额/币种/时间，不包含姓名/邮箱。
- 实测 68 个域名：全部按单次分页列表同步；账单摘要 `USD` 余额/预留余额、15 条支付、73 条交易、0 条发票。

### 限制与未覆盖

- **写操作范围**：已实现 NS 写入与单域名关闭 DNSSEC（真实写入均未验证）；自动续费、锁定、隐私、联系人、DNSSEC 重新开启/编辑 DNSKEY 等写操作未实现。
- **DNSSEC 写入未实测与传播延迟**：关闭 DNSSEC 的真实写路径、`is_dnssec_enabled: false` 与 `dnssec_keys: []` 同时提交在自定义 NS 域名上的接受情况尚未用真实域名验证；回读只反映 OpenProvider 侧记录，不等同注册局 DS 已立即移除。官方建议切换至非 OpenProvider NS 前等待 24 小时，Cloudflare 文档提示常见 DS TTL 为 24–48 小时，NS 预览在成功关闭后 24 小时内继续提示风险。
- **没有静态 API key**：认证是 username/password 换 48 小时 bearer token；API Token 模式 48 小时后失效，需要手动更新。
- **官方文档未描述只读 scope**：token 可代表账号执行操作；应用层通过账号 `mode` 和 `updateNameservers` capability 控制写入。
- **IP 白名单**：API 与控制面板分别配置 IP 白名单/黑名单；未授权 IP 会返回 `10005 Access denied`。
- **v1beta 退役**：2026-09 起不再接受新接入，现有集成需在 2027-06-30 前迁到 `/v1`。
- **沙箱未实测**：旧帮助页仍写 `api.sandbox.openprovider.nl/v1beta/`；本轮只验证生产 `/v1` 和生产 token。
- **限流按参数模式判定**：相同参数 300/300 秒；同步只做列表分页，不重复请求同一域名详情。
- **`getDomain(name)` 按名称分页查找**：没有按名称的详情端点，当前实现遍历列表页；大账号成本随页数增长。
- **`autorenew=default` 未解析账号默认值**：当前按关闭处理，详见设计文档。

### 常见失败

| 现象 | 判断与处理 |
|---|---|
| 401 | token 过期或无效；用户名/密码模式自动清缓存并重试登录一次；API Token 模式需要更新 token |
| 403 / `10005 Access denied` | 联系人未开启 API，或当前出口 IP 不在白名单；检查 Contact persons → API 与 IP 列表 |
| `Calls limit has been reached` | 触发相同参数或登录限流；等待冷却，严重时按官方说明等待封禁解除 |
| 续费日期与到期日期不一致 | 以 `renewal_date` 为准；`expiration_date` 不是主要续费依据 |
| NS 更新失败 | 检查 TLD 是否支持直接 `name_servers`；使用 `ns_group` 的域名会先发送 `ns_group: ""`，该路径尚未在本应用真实验证 |
| 域名无法解析或 NS 被重置 | 检查 `raw_json` 的 `type=INTERNAL_TRANSFER`、`ns_group` 与 `nameservers_json`；内部转移后需在转移后的账号清空 `ns_group` 并重写 CF 分配的 NS |
| 沙箱返回版本错误 | 确认使用 `/v1`；旧文档中的 `/v1beta` 只适用于迁移期 |

### 接入结果

- 2026-12-14 使用生产 API Token 创建账号，同步 21 个域名。
- 账号页显示“真实”、域名数 21；列表/详情/导出使用真实数据。
- 未执行 NS 变更或任何写操作。
- 授权码字段已在入库前剔除；抽查 `raw_json` 不含 `auth_code` / `internal_auth_code`。

## NameSilo API（live，读写 NS；只读账单）

2026-12-17 完成真实接入：单个 API Key、`/apibatch` 批量端点；连接测试、`namesilo.csv` 导入与真实只读同步 1 个域名已验证，并提供只读账单查询（余额、订单列表、订单明细），NS 写入通过 fixture 验证，未对真实域名执行。设计说明见 [NameSilo 真实接入](design/namesilo-live.md) 与 [NameSilo 账单查询](design/namesilo-billing.md)。

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL | `https://www.namesilo.com/apibatch`（自动化批量调用；测试用 `NAMESILO_API_BASE` 覆盖） |
| 请求格式 | 全部 `GET`，带 `version=1&type=json&key=<API_KEY>` |
| 认证 | 单个 API Key；`apiSecret` 为空字符串 |
| 列表 | `listDomains`；支持 `pageSize`/`page`，同步固定 `pageSize=1000` |
| 详情 | `getDomainInfo?domain=<name>`；返回状态、日期、NS、锁定、隐私、`auto_renew` 与流量类型 |
| 账单（只读） | `getAccountBalance`、`listOrders`、`orderDetails?order_number=<number>`；与同步/写入/回读共用 `namesilo:ip` 进程级节流队列（默认 1000ms 请求开始间隔），无写操作 |
| NS 写入 | `changeNameServers?domain=<name>&ns1=...&ns2=...`，可选 `ns3`–`ns13`；应用层仍限制 2–6 个 |
| 节流 | 官方建议自动化每 IP 每秒最多 1 次请求；全进程 `namesilo:ip` 共享队列按请求开始时间默认 1000ms 间隔（同步/账单/写入/回读共用），可用 `NAMESILO_DETAIL_DELAY_MS` 覆盖 |
| 批量政策 | 自动化必须使用 `/apibatch`；在 `/api` 执行批量调用违反官方政策 |

### 同步与字段映射

- 先分页 `listDomains`（`pageSize=1000`），再逐域名 `getDomainInfo`；列表只返回 `domain/created/expires`，详情补全状态、NS、锁定、隐私与自动续费。
- 详情请求与列表、账单、写入/回读共用进程级 `namesilo:ip` 队列，按请求开始时间默认 1000ms 间隔；首个请求不额外等待，不再把响应耗时叠加到固定等待上。认证/限流/服务/网络错误终止同步，不降级为列表-only。域名级详情失败（业务码 `200` 或可容忍的 `108`/其他拒绝）保留列表字段，写入 `syncError` 与 `flags.detailMissing=true`，继续其他域名。
- 成功业务码为 `300`；错误可能仍是 HTTP 200 或 401，客户端先解析 `reply.code`，错误消息只用业务 `detail` 或固定文案，不拼接带 key 的 URL。
- 状态映射：`Active` 按到期日 → `active/expiring/expired`；`Expired (grace period)` → `grace`；`Expired (restore period)` → `redemption`；`Expired (pending delete)` → `pending_delete`；`Pending Outbound Transfer` → `transferring`；`Suspended...` → `suspended`；`Inactive` 到期日已过为 `expired`，否则 `unknown`；`External Domain`/未知 → `unknown`。
- `expiresAt` 取 `expires`（UTC 零点），`renewalAt` 为空；`autoRenew` 取 `auto_renew === "Yes"`；`locked`/`privacy` 取 `locked`/`private` 的 `Yes`；`nameservers` 兼容对象/数组/单字符串并小写去尾点。
- `flags` 保留 `status/emailVerificationRequired/trafficType/portfolio/forwardUrl/forwardType/registrationDate/autoRenewRaw/lockedRaw/privacyRaw/detailMissing`；`raw` 保存 `{ list, detail }`；导出 `registration_date` 优先 `flags.registrationDate`，回退 `raw.list.created`/`raw.created`。
- 实测 1 个域名 `agrarhaustierde.com`：`Active`、到期 `2027-12-16`、`locked=Yes`、`private=Yes`、`auto_renew=No`、3 个 NS `ns1..ns3.dnsowl.com`、`registrationDate=2026-12-15`。
- 只读账单：`getAccountBalance` 返回 `code=300` + 十进制余额字符串；`listOrders` 返回 `order` 数组（`order_number`/`order_date`/`method`/`total`），按时间倒序；`orderDetails` 返回订单摘要与 `order_details` 数组（`description`/`years_qty`/`price`/`subtotal`/`status`）；未知订单返回 `code=210`，映射 `422 PROVIDER_REJECTED`。订单号在本地限定 1–20 位数字（上游缺 `order_number` 返回 `code=110`，与认证错误同码，必须先本地校验）。账单只经 GET 查询，响应 `Cache-Control: no-store`，不调用 `addAccountFunds` 等写操作，不落库/日志/浏览器持久化。

### 限制与未覆盖

- NS 写入（`changeNameServers`）与回读仅 fixture 验证；尚未对真实域名执行。
- 不实现注册、续费、转移、删除、WHOIS 联系人、DNS 记录、转发、DNSSEC 或批量写操作。
- 列表分页后逐域名详情是 N+1 模型；受每 IP 每秒 1 次约束，341 个域名至少 350 次请求、约 5 分 50 秒下限；大账号同步耗时随域名数线性增长，后续若需进一步缩短只能另行确认新鲜度折中或异步任务中心。
- 仅使用 `/apibatch`；若该端点异常可用 `NAMESILO_API_BASE` 指测试替身，不默认回退 `/api`。
- 自动续费、锁定、隐私等写操作未实现；刷新只更新本地域名数据。

### 常见失败

| 现象 | 判断与处理 |
|---|---|
| 业务码 `110` 或 HTTP 401/403 | API Key 无效或已失效；账号置 `error`，重新保存 key 后重试 |
| HTTP 429 | 触发限流；记录失败事件，不自动重试，等待后手动重试 |
| 业务码 `200` | 域名未激活或不属于该账号；详情降级为列表字段并标记 `detailMissing` |
| 业务码 `108`/其他非 `300` | 缺少参数或请求被拒绝；透出业务 `detail`，不自动重试 |
| HTTP 5xx/网络错误/超时 | 同步失败，保留旧缓存；检查网络后手动重试 |
| NS 回读失败 | 写入请求已发出，结果返回空数组，上层标记 `unknown`；不自动重试 |

### 接入结果

- 2026-12-17 使用配置目录 `namesilo.csv` 的 API Key 导入账号；账号页显示 `N NameSilo` 徽标，凭据字段显示“API Key”。
- 连接测试返回“凭据有效，账号下共 1 个域名”；手动同步刷新 1 个域名，列表/详情/CSV 与 XLSX 导出使用真实数据。
- 抽查账号/域名/导出响应与服务端日志均不含 API Key；NS 变更未对真实域名执行。

## Wix API（live：Premium Assets 自动发现 + 受限的 NS 写入）

2026-12-24 起 Wix 读取主路径改为官方账号级 Premium Assets V2 API；真实账号实测自动发现 10 个已购域名并同步到期、自动续费、隐私与注册商有效性。实现见 [Wix 账号域名资产自动发现与到期续费接入](design/wix-premium-assets.md) 与 [SPEC-0035](specs/0035-wix-premium-assets.md)；更早的受限清单设计、403 证据与脱敏约束保留在 [Wix 真实接入（受限）](design/wix-live.md) 与 [SPEC-0011](specs/0011-wix-live.md)。

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL | `https://www.wixapis.com`（测试用 `WIX_API_BASE` 覆盖） |
| 认证 | `Authorization: <API_KEY>` + `wix-account-id: <ACCOUNT_ID>`；API Key 不加 `Bearer` |
| 域名资产列表 | `POST /premium-assets/v2/premium-assets/query`，需要 `Manage Premium Subscriptions`（`SCOPE.PREMIUM.MANAGE-SUBSCRIPTIONS`）并带 `targetAccountId: <ACCOUNT_ID>`；每页最多 100 条，后续页只使用 cursor token（不再带 filter/sort） |
| 权限 | 当前账号级 Key 实测 `Manage Premium Subscriptions` 即可读取资产；`registered-domains` 仍要求公开文档与 API Keys Manager 均未列出的内部权限 `premium:domains:v1:registered_domain:get_registered_domain`，全权限 Key 仍 403 |
| 连接测试/列表/详情 | 通过 Premium Assets 查询 `domainsData.domain` 资产并自动发现；不再要求或使用外部 `domains` 清单 |
| 单域名字段补充 | 不再以 `GetRegisteredDomain` 作为读取前置；Registered Domains 仍 403，无联系人/ICANN 验证状态/转移锁/生命周期数据 |
| NS 写入 | `PATCH /domains/v1/registered-domains/{domain}`（恰好 2 个不同 NS）已真实验证成功并生效（2026-12-24 `epicesensfr.com`，`fieldMask: "nameServers"`）；随后 `GET` 回读仍 403，写入未报错而无法回读时操作项按 `presumed_success`（推测成功）/`READBACK_UNVERIFIED` 收尾，可用注册局参考人工核对 |
| 限流 | 官方未公布数值；429 表示被限流，等待约 1 分钟后手动重试；本接入不自动重试 |

### 自动发现与字段映射

- 首页 body：`{ "cursorQuery": { "filter": { "status": { "$in": ["ACTIVE", "NOT_ACTIVE"] } }, "cursorPaging": { "limit": 100 } }, "includePermitted": false }`；后续页只发送 `{ "cursorQuery": { "cursorPaging": { "limit": 100, "cursor": "<next>" } }, "includePermitted": false }`。
- 只保留 `domainsData.domain` 为合法域名的资产；非域名资产直接忽略；同一域名多条资产按 `ACTIVE` 优先、`updatedDate` 较新、`expirationDate` 较晚、输入先后稳定选择；最多 20 页（2000 个资产），游标缺失/重复/超限整次同步失败、不写部分数据。
- 映射：`domainsData.expirationDate` → `expiresAt`；`renewalType` → `autoRenew`（`AUTO_RENEW_ON` true；`AUTO_RENEW_OFF`/`MANUAL` false；`UNKNOWN_RENEWAL_TYPE`/缺失为未知且 `flags.autoRenewKnown=false`）；`privacy` → 隐私（仅 `PRIVACY_TURNED_ON` 为 true，原枚举写入 `flags.privacyRaw`）；`validInRegistrar`、资产 `status`、`dnssecSupported`、`insuranceSupported`/`insuranceActivated`、`redemptionPeriod`、`validExtendPeriod`、`billingCycle`、`createdDate`/`updatedDate` 写入 flags/raw 白名单。
- 状态：到期日早于同步时间为 `expired`；否则 `status=ACTIVE` 且 `validInRegistrar=true` 时，30 天内为 `expiring`，其余 `active`；其余为 `unknown`。`lifecycle`、`renewalAt` 为 null；`locked` 未知；`autoRenew` 的按域名已知标记写入 `DomainSummary.autoRenewKnown`，列表/详情/导出/统计统一使用。
- 脱敏：`raw_json`/`flags_json` 不包含 `wixBillingDetails`、`billingReference`、`accountOwnerId`、`premiumId`、资产 `id`、联系人、TLD 数据或凭据。
- 名称服务器：`nameservers=[]`、`flags.nameserversKnown=false`、`WIX_CAPABILITIES.readNameservers=false`；不从 DNS zone 的 NS 记录推断注册商委派 NS；NS 预览显示 `CURRENT_NAMESERVERS_UNKNOWN` 风险并仍要求恰好 2 个目标 NS。详情抽屉复用注册局 WHOIS/RDAP 只读参考与对比：本地已有 `registry_domain_cache` 快照（或旧缓存部分快照）直接展示、不自动访问注册局，无快照的兜底对象自动查询一次，可手动刷新（`refresh:true`），可能有延迟，不替代回读；详见 [注册局基本信息兜底与对比设计](design/registry-domain-fallback.md)。2026-12-24 实测 `brithomehardwareuk.com`、`cloudvapetobaccous.com` 返回 `source=rdap` 与 `chuck.ns.cloudflare.com`/`cloe.ns.cloudflare.com`。域名列表到期时间、名称服务器、转移锁三列对 API 缺失/未知或账号 API 不可用的兜底对象显示浅色“注册局参考”兜底与上次查询时间（`GET /api/v1/domains` 只读本地快照，当前页无快照兜底对象由 `POST /api/v1/domains/registry-snapshots` 补齐，长期缓存 `registry_domain_cache` 不设 TTL、不自动刷新，手动刷新详情后更新；旧 `registry_nameserver_cache` 保留只读回退为部分快照；详见 [注册局基本信息兜底与对比设计](design/registry-domain-fallback.md) 与 [SPEC-0043](specs/0043-registry-domain-fallback.md)）。
- DNS 只读能力（本轮未接入界面）：`GET /domains/v1/dns-zones/{domain}` 与 `/preview` 返回 Wix DNS 区域/记录；`GET /premium/domains/v1/dns-propagations/{domain}` 返回传播状态与 `dnsResolverIncludesWixNs`。2026-12-24 实测三个域名：`brithomehardwareuk.com`、`cloudvapetobaccous.com` 的 `dnsResolverIncludesWixNs=false`（后台标记 `MANAGED EXTERNALLY`），`cuisineprodirectfr.com` 为 true；不将 zone NS 作为当前委派 NS。
- 配置导入：`wix.csv` 的 `domains` 列可选，`api_key`/`account_id` 必填；带 `domains` 的旧配置仍可导入并保留为兼容字段，但不限制同步结果；账号无域名资产时同步成功写入 0 条并移除陈旧缓存。
- 2026-12-24 真实账号实测：`testConnection` 返回 10 个域名资产；`listDomains` 同步 10 条，全部 `ACTIVE`、到期 `2027-12-17`、`AUTO_RENEW_ON`、`validInRegistrar=true`、隐私 `NOT_PURCHASED`、DNSSEC/保险未购买；实际入口 `http://192.168.1.23:8765/` 的已导入 Wix 账号连接测试成功、同步 10 个域名，域名列表/详情显示到期、自动续费开启、隐私关闭、NS 未知；CSV 导出 `auto_renew=true`、`expires_at=2027-12-17`，`locked`/`registration_date`/`verification_status`/`ns_provider` 为空。

### 限制与未覆盖

- `GetRegisteredDomain`/`UpdateRegisteredDomain` 的 `GET` 仍返回 403，缺少联系人、ICANN 验证状态、转移锁、生命周期与注册商侧 NS；NS 写入 `PATCH` 已真实验证成功并生效（见上），但回读仍受阻，写请求未报错而无法回读时按 `presumed_success`（推测成功）记录，仍需人工核对。
- Premium Assets 不提供当前注册商委派 NS，Wix 域名在控制台显示未知；不把 DNS zone 的 NS 当作委派 NS。
- 购买、续费、自动续费开关、DNS 写入、联系人/转移操作未提供 API 入口；本轮不接入 DNS 记录/传播界面。
- Premium Assets 返回的是订阅/资产视图，字段语义不等同注册商 WHOIS；例如 `status` 是资产状态、`createdDate` 是资产创建时间，不冒充域名注册日期。
- 历史阻塞证据（2026-12-18）：全权限 Key 调 `registered-domains` 返回 403 `DOMAINS_PERMISSION_DENIED`（`premium:domains:v1:registered_domain:get_registered_domain`），同一 Key 调 `dns-zones`/`dns-propagations`/`connected-domains` 均为 200；2026-12-24 已就此向 Wix Support 提交工单。

## Ultahost Client API（live，可写 NS 但无回读）

2026-12-18 完成接入：单个 API Key（`x-api-key`）、分页 `get_domains` + 逐域名 `get_domain`、`update_nameservers` 写入 2–5 个 NS；官方 API 不返回当前名称服务器与转移锁，写入后无法回读，写入请求未报错时操作项按 `presumed_success`（推测成功）收尾（保留 `READBACK_UNVERIFIED`）；HTTP/业务成功时校验响应 `domainid` 与 `ns1..ns5` 回显与目标一致，匹配时提示 API 已接受请求但无回读需控制台核对，回显不作为回读。设计说明见 [Ultahost 真实接入](design/ultahost-live.md) 与 [SPEC-0012](../specs/0012-ultahost-live.md)。

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL | `https://bill.ultahost.com/client-api/v1`（测试用 `ULTAHOST_API_BASE` 覆盖） |
| 认证 | 单个 API Key，请求头 `x-api-key: <API_KEY>`（官方错误提示说明也接受 `Authorization: Bearer`） |
| 请求格式 | 读操作 `GET ?action=...`；写操作 `POST` JSON，`action` 在 body；`update_nameservers` 使用 `domainid` + `ns1..ns5` |
| 列表 | `GET ?action=get_domains&limit=100&offset=0`；响应 `{status,message,meta,data[]}`；`meta.total_records/limit/current_offset/has_more/next_offset/prev_offset/total_pages` |
| 详情 | `GET ?action=get_domain&domainid=<id>`（或 `domain=<name>`）；返回状态、日期、自动续费标记、隐私 addon、premium 等 |
| 账号资料（刷新） | 连接测试或域名同步成功后 `GET ?action=get_profile`，只提取 `email` → `email`、`firstname + lastname`（回退 `companyname`）→ `name`；保留 `loginName` 且不改写 `externalId`；`id`/`uuid`/地址/电话/`tax_id`/币种/`credit` 等不落库 |
| NS 写入 | `POST {action:"update_nameservers", domainid, ns1, ns2, ns3?, ns4?, ns5?}`；2–5 个 NS，`ns1`/`ns2` 必填；**无读取当前 NS 的端点** |
| 锁/自动续费/EPP | `manage_domain_lock` 仅写且无读取字段；`toggle_autorenew` 仅写；`get_epp_code` 返回敏感 EPP 码，本接入均不调用 |
| 限流 | 每个 API Key 60 次/分钟；超额 HTTP 429 + `Retry-After`/`retry_after`；本接入按 API Key 共享队列，默认 1000ms 请求开始间隔（任意 60 秒窗口不超过 60 次），不自动重试 |
| Cloudflare | `bill.ultahost.com` 对非浏览器直连返回 `403 cf-mitigated: challenge` HTML；真实浏览器可过，经 HTTP 代理可 200；本接入读取 `ULTAHOST_PROXY`（回退 `HTTPS_PROXY`/`HTTP_PROXY`）并仅对 Ultahost 请求应用 |

### 同步与字段映射

- 分页按 `meta.has_more` 与 `meta.next_offset` 推进，空页/不前进/达到 `total_records` 停止，防止死循环；列表、详情、资料刷新 `get_profile` 与写入请求共用同一 API Key 的节流队列，按请求开始时间默认间隔 1000ms（`ULTAHOST_DETAIL_DELAY_MS` 可覆盖）。
- 详情级 404/业务拒绝保留列表字段并写入 `syncError`、`flags.detailMissing=true`；认证/限流/Cloudflare 挑战（`PROVIDER_EGRESS_BLOCKED`）/服务/网络错误终止同步并置账号 `error`，Cloudflare 挑战不会被当作 `PROVIDER_AUTH` 自动跳过。
- 状态映射：`Active` 按 30 天窗口/到期日映射 `active/expiring/expired/unknown`；`Pending`/`Pending Registration` → `pending_verification`；`Pending Transfer` → `transferring`；`Grace` → `grace`；`Redemption` → `redemption`；`Expired` → `expired`；`Fraud` → `suspended`；`Cancelled`/`Transferred Away`/未知 → `unknown`。
- 日期：`expirydate` 有效时作为 `expiresAt`，否则回退 `nextduedate`；`nextduedate` 作为 `renewalAt`；`0000-00-00` 视为空；`registrationdate` 写入 `flags.registrationDate`。
- 自动续费：`donotrenew=0` → `autoRenew=true`，`1` → `false`（`PROVIDER_AUTO_RENEW_KNOWN.ultahost=true`，`flags.autoRenewRaw` 保留原值）；WHMCS 语义为“Do Not Renew”，与客户端自动续费开关对应。
- 隐私：`idprotection=1` → `privacy=true`；`0`/缺失 → `false`；`is_premium` 写入 `flags.isPremium` 并导出为 `is_premium`。
- 名称服务器与锁定：`nameservers=[]`、`flags.nameserversKnown=false`、`locked=false` 且 `PROVIDER_LOCK_KNOWN.ultahost=false`；界面显示 `—`/未知说明，统计 `autoRenewOff` 计入、`lockOff` 不计入；导出 `locked`/`nameservers`/`ns_provider` 留空。
- 脱敏：`raw` 仅保存 `id/domain/type/status/registrationdate/expirydate/nextduedate/nextinvoicedate/registrar/registrationperiod/donotrenew/idprotection/dnsmanagement/emailforwarding/is_premium`；`userid/orderid/subscriptionid/additionalnotes/reminders`、金额/支付方式、`created_at/updated_at` 不入库、不返回前端或导出。
- 账号资料刷新：成功连接测试/同步时额外调用 1 次只读 `get_profile`，只提取非空 `email` 与 `firstname + lastname`（回退 `companyname`）合入账号资料；不写入 `externalId`，保留 `loginName`，`id`/`uuid`/地址/城市/邮编/国家/电话/`tax_id`/币种/`credit`/账户状态等不保存、不返回、不记录。API 失败（认证/限流/挑战/畸形响应等）只记录不含资料/凭据的安全告警，不改变主操作成功结果、不写 `lastError*`、不覆盖旧资料；主操作失败或取消时不请求资料端点。
- 2026-12-18 实测（真实 Key、浏览器 / 代理路线）：`get_domains` 返回 1 个域名 `entryhardware24us.com`（id `117404`，`Active`，`registrationdate=2026-12-18`，`expirydate=nextduedate=2027-12-18`，`registrar=gransy`，`donotrenew=0`，`idprotection=0`，`is_premium=0`），`get_domain` 响应不含名称服务器/锁定字段。实际入口 `http://192.168.1.22:8765/` 配置 `ULTAHOST_PROXY=http://127.0.0.1:7897` 后完成连接测试（域名总数 1）、真实同步（写入 1 个域名，约 4 秒）与导出验证；域名表显示自动续费“开启”、NS/锁定 `—`，详情抽屉显示限制信息与 NS 预览未知风险。

### NS 写入与未知结果

- `PROVIDER_NAMESERVER_LIMITS.ultahost = { min: 2, max: 5 }`；预览/计划超过 5 或少于 2 标记 `PROVIDER_NAMESERVER_LIMIT` 不可执行；适配器再次校验 2–5 个不同 FQDN。
- 当前 NS 未知：预览/计划附加风险 `CURRENT_NAMESERVERS_UNKNOWN`（不阻止 2–5 个目标的可写账号执行），`currentNameservers=[]`，无法比较旧值/新值。
- 适配器从 `flags.ultahostDomainId`（回退 `raw.id`）取 `domainid`，缺失时返回 `PROVIDER_REJECTED`；HTTP/业务成功时校验收货响应 `data.domainid` 与 `ns1..ns5` 回显是否与目标一致，随后返回 `{ ok: true, nameservers: [], unverifiedMessage }`。上层把操作项标记为 `presumed_success`（推测成功，`errorCode=READBACK_UNVERIFIED`），不记为已验证成功；回显匹配时消息为“Ultahost API 已接受名称服务器更新请求（响应回显与目标一致），但无回读接口；是否生效需到 Ultahost 控制台核对。”，回显不一致时为“Ultahost API 返回成功，但响应回显与目标不一致，无法确认是否已提交目标名称服务器；请到 Ultahost 控制台核对。”；响应回显仅确认请求已被接受，不写入 `nameservers`、不作为回读验证；写入失败标记 `failed`，不自动重试。
- 写入路径仅 fixture 验证，**尚未对真实 Ultahost 域名执行**；真实写入前需用户指定测试域名、目标 NS 与可写确认，并在 Ultahost 控制台人工核对结果。

### 限制与未覆盖

- 官方 API 不提供读取当前名称服务器、锁定状态的端点；界面与文档明确显示未知，不用猜测补齐。Ultahost 域名详情抽屉复用注册局 WHOIS/RDAP 只读参考与对比（已有长期快照直接展示，无快照的兜底对象自动查询一次，可手动刷新；来源/查询时间/“可能有延迟”说明）；主 NS、导出、统计与写入 `unknown` 语义不变，详见 [注册局基本信息兜底与对比设计](design/registry-domain-fallback.md)。
- 不实现自动续费/锁定/EPP 码/联系人/DNS 记录写操作；不调用 `manage_domain_lock`、`toggle_autorenew`、`get_epp_code`。
- 限流 60 次/分钟按 Key 独立；同步按 API Key 共享 1000ms 请求开始间隔、Ultahost lane 并发 8，不同 Key 的账号并行；同 Key 多账号仍串行共享配额。单账号耗时仍随域名数线性增长（约 52 次请求的 50 域名账号约 52 秒）。
- Cloudflare 挑战无法在服务端直连时自动解决；需配置 `ULTAHOST_PROXY`（或回退 `HTTPS_PROXY`/`HTTP_PROXY`），本机实测 `http://127.0.0.1:7897` 可用；代理 URL 无效时不发请求且不回显代理凭据。

### 常见失败

| 现象 | 判断与处理 |
|---|---|
| HTTP 403 HTML / `cf-mitigated: challenge` | Cloudflare 挑战，错误码 `PROVIDER_EGRESS_BLOCKED`；在 `.env` 配置 `ULTAHOST_PROXY=http://127.0.0.1:<port>` 或改用可访问网络后重试 |
| HTTP 401/403 JSON | API Key 无效、只读 Key 无写权限或无权访问；检查 Key 权限后重试 |
| HTTP 429 / 业务限流 | 每分钟 60 次限制；等待 `retry_after` 秒后手动重试，不并发重试 |
| HTTP 404 / 业务拒绝 | 域名不存在或不属于该账号；详情失败保留列表占位，单域名查询失败 |
| NS 写入后显示“推测成功” | 官方 API 无回读端点，写请求未报错即按推测成功记录（`READBACK_UNVERIFIED`），仍需到 Ultahost 控制台核对实际名称服务器；回显与目标一致仅表示 API 已受理，回显不一致会给出对应安全提示 |
| 转移锁/名称服务器显示 `—` 或未知 | 官方 API 不返回这些字段，不是“未锁/空值”异常 |
| `ULTAHOST_PROXY` 无效 | 配置需为 `http://` 或 `https://` URL；检查 `.env`，错误不回显代理地址凭据 |

## Dynadot API（文档接入，未真实账号验证）

2026-12-25 按 Dynadot 官方 RESTful API v2 文档接入（官方页面带 Beta 提示）；当前无真实账号或沙箱凭据，真实连接测试、同步与 NS 写入均未执行。设计说明见 [Dynadot 真实接入](design/dynadot-live.md) 与 [SPEC-0041](specs/0041-dynadot-live.md)。

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL（生产） | `https://api.dynadot.com/restful/v2`（测试用 `DYNADOT_API_BASE` 覆盖） |
| Base URL（沙箱） | `https://api-sandbox.dynadot.com/restful/v2`（本轮未接入切换 UI/CSV 字段） |
| 认证 | `Authorization: Bearer <API_KEY>` |
| 签名 | `X-Signature: Base64(HMAC-SHA256(API_SECRET, apiKey + "\n" + pathAndQuery + "\n" + X-Request-ID + "\n" + body))`；`pathAndQuery` 含 `/restful/v2` 与查询串，`body` 为实际发送 JSON 文本（空则空串）；`X-Request-ID` 为 UUID |
| 请求头 | `Accept: application/json`、`Content-Type: application/json`；每次请求带 `X-Request-ID` 并纳入签名 |
| 响应信封 | `{ code, message, data?, error? }`；成功 `code=200`；部分业务拒绝可能为 HTTP 200 + `code>=400`；认证失败 HTTP 401 |
| 限流 | Regular 1 线程、60 次/分钟（约 1 次/秒）；Bulk 5 线程、600 次/分钟；Super Bulk 35 线程、6000 次/分钟；同一时间仅处理 1 个请求 |

### 端点与同步映射

| 能力 | 方法与路径 | 说明 |
|---|---|---|
| 连接测试、账号资料 | `GET /accounts/info` | 需要 X-Signature；响应 `data.account_info`；本接入只取 `username`、`account_contact.name`、`account_contact.email` 用于连接测试与资料刷新 |
| 域名列表 | `GET /domains` | 需要 X-Signature；参数 `page`、`page_size`、`sort`、`status`；**`status` 默认 `active`**，同步固定传 `status=all&page_size=100`；响应 `data.domain_info_list[]` 与 `data.pagination_result {page,page_size,total,has_next_page}` |
| 单域名详情 | `GET /domains/{domain_name}` | 需要 X-Signature；响应 `data.domain_info`，字段同列表项 |
| 名称服务器写入 | `PUT /domains/{domain_name}/nameservers` | 需要 X-Signature；body `{ nameserver_list: string[] }`；错误码 400/401/409/429/500；本接入应用层限制 2–6 个名称服务器，写入后等待请求间隔并 `GET /domains/{domain}` 回读 |

- 同步直接使用 `domain_info_list[]`（完整字段，不逐域名请求详情）；页面推进以 `pagination_result.has_next_page`/`total` 为准，空页、无下一页、达到 total、重复页/页面不前进或 500 页上限停止，避免死循环；请求按 API Key 共享队列按开始时间默认 1000ms 间隔（`DYNADOT_DETAIL_DELAY_MS` 可覆盖），lane 并发 3（不同 Key 账号可并行，同 Key 串行）。
- 状态映射：`active` 按 `expiration_date` 与 30 天窗口映射 `active/expiring/expired/unknown`（`disabled` 或 `hold` 为真时 `suspended`）；`deleted grace` → `grace`；`expired`/`expired (pull)`/`expired (auction)`/`expired (closeout)` → `expired`；`transferaway*` → `transferring`；`deleted by *`/`moved (*)`/`tag released`/其他 → `unknown` 并保留原始 `statusRaw`。
- 日期：`expiration_date`、`registration_date` 按官方 Long 毫秒解析（兼容秒级数值与 ISO 字符串并记录单位），无效为空；无续费日期字段，`renewalAt=null`；`expiresAt` 取 `expiration_date`，`registrationDate` 写入 flags/导出。
- 自动续费：`auto`/`auto-renew`/`auto renew` → true；`donot`/`do not renew`/`reset`/`manual`/`manual renewal`/`no renew option` → false；缺失/未知时 `autoRenew=false` 且 `flags.autoRenewKnown=false`。隐私：`full`/`full privacy`/`partial`/`enabled` → true，`off`/`none`/`privacy off`/`disabled` → false，原值保留 `flags.privacyRaw`。锁定：`locked` 布尔或 yes/no/1/0；`PROVIDER_LOCK_KNOWN.dynadot=true`。
- 名称服务器来自 `glue_info.glue_type` 与 `glue_info.nameserver_list[].server_name`（小写、去尾点）；字段缺失时 `nameservers=[]` 且 `flags.nameserversKnown=false`；`raw`/`flags` 仅保留白名单字段，不保存联系人、备注、文件夹、DNS/转发配置、余额/花费等；日志与响应不含 API Key/Secret/签名。
- 错误映射：401/403（非挑战）→ `PROVIDER_AUTH`；429 → `PROVIDER_RATE_LIMITED`；400/404/409 或 HTTP 200 业务 `code>=400` → `PROVIDER_REJECTED`（单域名 404 → `DOMAIN_NOT_FOUND`）；5xx → `PROVIDER_ERROR`；网络/超时 → `PROVIDER_UNAVAILABLE`；Cloudflare 挑战 HTML → `PROVIDER_EGRESS_BLOCKED`；不自动重试。

### 限制与未覆盖

- **未用真实账号/沙箱验证**：签名、分页字段、响应值大小写与错误语义均按官方文档与 fixture 实现；REST 文档标注 Beta，官方可能调整端点、字段或错误码。
- 不实现注册、续费、转入/转出、删除、恢复、联系人、隐私/锁定/自动续费写操作、DNS 记录、邮件/域名转发、DNSSEC 控制、域名估价、订单/余额查询；不接旧版 API3（官方标记 legacy、计划退役）。
- `GET /domains` 的 `status` 默认 `active`，漏传会漏掉非 active 域名；本实现固定 `status=all`。
- `nameserver_list` 最大长度官方文档未给数值（第三方记录为 13）；应用层与预览统一限制 2–6 个，不扩大全局限制。
- 账号资料仅刷新 `email` 与 `name`；`account_contact` 中地址、电话、传真、税号等不保存、不记录、不返回。
- 沙箱切换（`api-sandbox.dynadot.com` 与独立凭据）未做 UI/CSV 字段；本轮只支持通过 `DYNADOT_API_BASE` 指向测试替身。

### 常见失败

| 现象 | 判断与处理 |
|---|---|
| HTTP 401/403 或业务 code 401/403 | API Key/Secret 无效、签名错误或权限不足；核对凭据与系统时钟/请求体序列化后重新保存；401 被标记为 `PROVIDER_AUTH`，全量刷新可按既有规则跳过 |
| HTTP 429 / 业务 429 | 超过 60 次/分钟（Regular 1 线程）限流；等待后手动重试，不并发请求；同 API Key 请求按开始时间默认 1000ms 间隔共享队列 |
| HTTP 400/409 或业务 code 400/404/409 | 参数/域名状态/并发写冲突；读取安全错误描述，不自动重试；单域名详情 404 映射 `DOMAIN_NOT_FOUND` |
| HTTP 5xx / 网络超时 | 服务或网络错误，保留旧缓存并置账号 `error`；稍后手动同步；不自动重试 |
| Cloudflare 挑战 HTML | 错误码 `PROVIDER_EGRESS_BLOCKED`，提示检查网络/代理后重试；不标记为认证失败 |
| NS 写入后状态为 `presumed_success` | 写入请求未报错但回读失败/空回读；按推测成功记录并保留 `READBACK_UNVERIFIED`，需到 Dynadot 控制台核对 |
| 状态显示 `unknown` | 官方返回了终态/未识别状态（如 `moved (*)`、`deleted by *` 等）或到期日期缺失；保留 `statusRaw`，不猜测为正常 |

## Truehost API（未接入）

截至 2026-12-14，Truehost 未接入。Truehost 公开文档有两套，容易混淆，接入前必须先分清：

- **Reseller API（可落地）**：[Truehost Domains Reseller API](https://docs.truehost.com/docs/help-center/reseller-panel/truehost-domains-reseller-api)，版本 1.0（2026-10）。这是直接 REST 风格接口，文档明确说可以在不使用 WHMCS 或 Reseller Panel 的情况下集成；但账号仍需 Truehost reseller 资格。
- **开发者 API Reference（示例）**：[docs.truehost.com/api-reference/domains](https://docs.truehost.com/api-reference/domains) 内嵌的是 `Truehost Domains API (sample)`，描述写明 “Sample specification. Replace ...”，`https://api.truehost.com/v1` 只是示例地址；SDK 页面也标注包名是 placeholder。不要按这份示例写适配器。

### 基础信息

| 项目 | 内容 |
|---|---|
| Base URL | `https://{site}/cloud/modules/addons/DomainsReseller/api/index.php`；`{site}` 是账号所在站点，如 `truehost.cloud`、`truehost.co.ke`、`truehost.com.ng` |
| 站点隔离 | 每个 Truehost 站点有独立账号、API key、余额和价格表；`truehost.co.ke` 的 key 不能用于 `truehost.cloud` |
| 账号要求 | reseller 账号；API username（登录邮箱）、API key（Reseller Area → API settings）、reseller balance；每个订单从余额扣费 |
| 认证 | 每个请求带 `username` 和 `token` 两个 HTTP 头；token = Base64(HMAC-SHA256(message=API key, key=`username:yy-mm-dd HH`))，小时为 UTC、两位年、24 小时制 |
| 时钟要求 | 服务器时钟误差达到 1 小时就会返回 `token is invalid`；需要 NTP |
| 请求格式 | GET 无 body、无 query；POST 使用 `application/x-www-form-urlencoded`，嵌套字段用 PHP bracket notation |
| 响应格式 | JSON；`POST /domains/lookup` 例外，返回 PHP serialization，需要用安全的反序列化方式解析 |
| 超时与重定向 | 订单至少留 60 秒；不要跟随重定向，否则 POST 可能变成 GET |
| 限流 | 文档未公布数值；官方建议同步调用分散（例如每秒 1 个），429 按 `Retry-After` 等待 |
| 沙箱 | 本轮未发现官方沙箱；也没有真实账号可联调 |

### 端点

| 方法与路径 | 用途 |
|---|---|
| `GET /billing/credits` | 查询 reseller 余额；可作为无副作用的连接测试 |
| `GET /tlds/pricing` | 查询各后缀、各币种的价格与 grace/redemption 天数；建议按天缓存 |
| `POST /domains/lookup` | 查询域名可用性；返回 PHP serialization，不是 JSON |
| `POST /order/domains/register` | 注册域名，扣 reseller 余额 |
| `POST /order/domains/transfer` | 转入域名，需要 EPP code |
| `POST /order/domains/renew` | 续费域名 |
| `POST /domains/{domain}/sync` | 读取到期日与 active/expired/transferredAway 状态 |
| `POST /domains/{domain}/transfersync` | 查询转入进度 |
| `GET /domains/{domain}/nameservers` | 读取 ns1–ns5 |
| `POST /domains/{domain}/nameservers` | 替换全部 NS，最多 5 个，至少 2 个 |
| `GET /domains/{domain}/lock` | 读取转移锁 |
| `POST /domains/{domain}/lock` | 设置 `locked` / `unlocked` |
| `GET /domains/{domain}/eppcode` | 获取 EPP code；敏感信息，不能写日志 |
| `GET/POST /domains/{domain}/contact` | 读取/修改 WHOIS 联系人；修改时要回传全部角色和字段 |
| `POST /domains/{domain}/protectid` | 开启/关闭 WHOIS 隐私，`status=1/0` |
| `GET/POST /domains/{domain}/dns` | 读取/保存 DNS 记录；POST 会替换全部记录 |
| `GET/POST /domains/{domain}/email` | 读取/保存邮件转发；POST 会替换全部转发 |
| `POST /domains/{domain}/release` | 通过 transfer tag 释放域名（.uk 等） |
| `POST /domains/{domain}/delete` | 请求删除域名，不可逆 |

### 已确认能力

- 单个域名的 `sync` 返回 `active`、`expired`、`transferredAway` 和 `expirydate`，可用于按域名刷新状态与到期。
- NS 可读可写，字段为 `ns1`–`ns5`；至少 2 个，最多 5 个。
- 支持转移锁、EPP code、联系人、WHOIS 隐私、DNS 记录、邮件转发、释放和删除。
- 余额与价格表可查，适合做下单前校验和成本展示。
- 官方推荐流程包含“注册后 sync 确认、再读 NS、必要时补写 NS”，说明订单返回成功不等于域名已可用。

### 限制与未覆盖

- **没有“列出全部域名”的端点**：端点摘要里没有 `GET /domains` 之类的全量列表。要做资产面板，必须先有域名清单来源（Reseller Panel、WHMCS、导出或订单记录），再对每个域名调用 `sync` 和 `nameservers`。这是接入当前面板的结构性阻塞，不是字段补齐能解决的。
- **没有自动续费字段**：文档未提供 `autoRenew`；不能把“没有返回”当成“关闭”。
- **没有按域名的 grace/redemption 状态**：`sync` 只返回 active/expired/transferredAway 和到期日；价格表有 grace/redemption 天数，但不是域名当前生命周期状态。
- **NS 上限是 5**：当前 NS 向导允许 2–6 个；Truehost 域名在选择 6 个时会在执行阶段失败，接入时应在预览按 provider 阻断。
- **DNS 与邮件转发都是全量替换**：POST 前必须先 GET，改完再整体写回；并发写入会互相覆盖。
- **DNS/邮件转发依赖 add-on 和 Truehost NS**：官方说明相关接口只在域名具有 `dnsmanagement` / `emailforwarding` add-on 且使用 Truehost nameservers 时有效。
- **`domains/lookup` 是 PHP 序列化**：不能当 JSON 解析；需要 PHP serialization 解析器，并禁用对象反序列化。
- **准入条件存在文档冲突**：旧版 Reseller API 页面要求“有效 WHMCS 许可 + 下载模块”，新版 1.0 参考文档说可以直接集成、不需要 WHMCS 或 Reseller Panel。接入前必须向 Truehost 支持确认当前商业准入条件，不能只按技术文档判断。
- **无沙箱、无限流数值、无真实账号**：本轮只核对了官方文档，没有实际调用；订单、余额、错误码和区域 TLD 行为都未验证。
- **区域化明显**：支持 `.com`、`.net`、`.org`、`.co.ke`、`.co.za`、`.ng`、`.uk`、`.in`、`.ph` 等，但不同站点的价格、币种和可用后缀不同。
- **删除/释放不可逆**：`delete` 和 `release` 必须放在应用层二次确认之后，不能做批量自动重试。

### 常见失败

| 现象 | 判断与处理 |
|---|---|
| `token is invalid` | API key 错误、key 来自其他站点，或服务器 UTC 时钟偏差 ≥1 小时；先校时再重试 |
| `username is invalid` | 账号在另一个 Truehost 站点；改用该站点的 base URL |
| 返回 HTML 而不是 JSON | base URL 错误，或代理/服务器错误；确认包含 `/cloud/modules/addons/DomainsReseller/api/index.php` |
| `Action not found` | 路径或方法错误；对照端点摘要 |
| `lookup` 结果无法解析 | 返回的是 PHP serialization；使用专用解析器，不要按 JSON 处理 |
| 余额或 credit 错误 | reseller 余额不足；先充值，再重试订单 |
| `not been found in reseller account` | 域名不在该 reseller 账号；先注册/转入/导入，不能靠重试解决 |
| POST 表现像 GET | HTTP 客户端跟随了重定向；关闭 redirect 并直接调用 base URL |
| 注册成功但域名缺失 | 先调用 `sync` 确认，再检查余额；不要重复下单 |

### 对当前面板的影响

Truehost 不适合直接套用现有“列表同步”模型：没有全量域名列表，必须额外解决域名清单来源；同时还要确认 reseller 准入、WHMCS 条款、余额和站点选择。若未来接入，建议先做“外部清单 + 逐域名 sync/NS 只读”的小范围验证，再考虑订单、DNS 和删除等写操作。

## Mock 能力与未接入平台

- OpenProvider 已接真实同步，同时保留 Mock 能力：显式设置 `DD_ENABLE_MOCK=1` 后，新增账号时可勾选“创建 Mock 演示账号”并导入 60 个演示域名；Mock 账号的连接测试不访问网络，NS 变更只更新本地 SQLite。默认配置、正式启动与 Electron 桌面应用不开启 Mock，也不会自动写入种子 Mock 账号或演示域名；Mock 关闭时 API 返回 `MOCK_DISABLED`。
- Mock 账号使用 `kind=mock`，即使 `provider=spaceship/hostinger` 也必须走 MockProvider；当前数据库没有种子 Mock 账号。已有 Mock 数据可用 `pnpm ops cleanup-mock` 预览，再用 `--apply --backup-out <仓库外目录>` 备份后清理。
- Truehost 在 `PROVIDER_AVAILABILITY` 中不可用，账号页显示待接入；它的 Reseller API 文档已核对，但没有真实账号、没有沙箱，也没有全量域名列表端点。
- 西部数码仍不可用；需要正式代理资格后才能评估域名管理 API。
- Mock 数据适合界面和流程验收，不适合判断真实注册商状态、到期或 NS。

## 跨平台行为与实现约束

- **首次同步在账号创建请求内执行**：先测试连接，再写账号，再同步域名。同步失败时账号保留为 `error`，可手动重试；不会自动回滚已创建账号。
- **同步会删除陈旧域名**：重新同步时删除该账号下已不在注册商列表中的域名；同时清理同名的 Mock 域名，避免真实/演示重复。
- **域名唯一性**：已删除全局 `domains_name_unique`，保留 `(account_id, name)` 唯一约束；跨账号同名域名允许存在。
- **域名 ID 稳定**：同步使用 `ON CONFLICT(account_id, name) DO UPDATE`，已有域名保留原 ID，操作记录不会因重新同步丢失关联。
- **NS 写入安全链**：预览只读、确认后执行、`Idempotency-Key`、逐域名结果、写入后回读、回读失败标记 `unknown`、部分成功不汇总成成功。单域名抽屉编辑与批量向导共用同一条链路。
- **长清单按批执行**：向导单次最多选择 500 个域名，确认后创建服务端批次，按每批 50 个推进；每批仍单独走“预览 → apply → 回读”，子批次 apply 使用确定性幂等键。批次进度、暂停原因和逐域名结果保存在服务端，关闭页面后当前批继续、未开始的批次停在待继续。同一时间只允许一个 `pending` / `running` 批次。
- **写入节流**：live 账号按每域名 2 秒串行写入并回读，Mock 为 15ms。2 秒是保守估计，不是注册商承诺的配额；触发限流、认证失败或服务重启时批次置为 `paused`，等待或修复后从详情页继续，不自动重试。
- **默认可写**：新账号和目录导入默认 `read_write`；需要保护时切回 `read_only`。只读账号的域名在列表中禁用选择。2026-12-14 的迁移已把原有 live 只读账号改为可写。
- **自动续费与转移锁**：`PROVIDER_AUTO_RENEW_KNOWN` 与 `PROVIDER_LOCK_KNOWN` 决定是否展示；Hostinger 自动续费与 Wix 自动续费/转移锁未知显示 `—`，CSV 留空；Ultahost 自动续费按 `donotrenew` 映射、转移锁未知显示 `—`，CSV `locked` 留空、`auto_renew` 输出布尔；Spaceship 与 NameSilo 使用 API 值；OpenProvider 的 `on/off` 直接映射，`default` 暂按关闭并保留 `flags.autoRenewRaw`；Truehost 文档未提供该字段，接入时按未知处理；统计 `autoRenewOff`/`lockOff` 不计入未知字段的域名。
- **连接测试必须用保存的密文**：`POST /accounts/:id/test` 解密数据库凭据；不要退回空凭据测试，否则真实账号会误报失败。
- **IPv6 优先导致超时**：部分 Windows 网络会返回不可达 IPv6 地址，Node/undici 默认按系统顺序连接会超时；服务端入口统一设置 `dns.setDefaultResultOrder("ipv4first")`，有 A 记录时优先 IPv4，只有 AAAA 时仍回退 IPv6。
- **Mock 账号同步**：`POST /accounts/:id/sync` 对 `kind=mock` 返回 `SYNC_NOT_SUPPORTED`，不重新生成域名。
- **目录导入**：默认读取 `~/Desktop/deploy_configs/domain_accounts` 下的 `*.csv`，可用 `DD_ACCOUNTS_DIR` 覆盖默认目录，也可在导入弹窗“更改目录”中由用户指定并持久化覆盖；按文件名或 `provider` 列识别注册商，支持 Spaceship、Hostinger、OpenProvider、NameSilo、Wix、Ultahost、Dynadot。账号凭据目录是唯一配置真源，不提供单文件或内置凭据配置入口。导入仅本地保存或更新账号与凭据，不调用注册商接口、不测试、不同步；缺少 `label` 列时以 `account` 隐式生成账号标签，不同注册商允许同名标签（按注册商 + 标签区分），同注册商同名 live 账号更新凭据后标记为未测试并保留已有域名与上次同步时间，后续由用户在账号页手动测试或同步；同注册商同名 Mock 或重复标签标记冲突。CSV 附加资料列只按白名单解析：`loginName` 取 `account`/`username`/`user`/`login`/`email` 首个匹配、`email` 只取显式 `email`、`name` 取 `name`、`externalId` 取 `account_id`；空白归一 `null` 并截断 320 字符，缺失列保留旧值；`email_password`/`password`/`address`/`phone` 等不进入资料。仅资料变化仍为 `update`，应用时只更新资料并保留连接状态、同步时间与错误记录。

## 导入与运维注意事项

- **默认配置目录**
  - 目录：`~/Desktop/deploy_configs/domain_accounts`，读取其中的 `*.csv`。
  - Spaceship：`account`、`api_key`、`api_secret`；`spaceship.csv` 的附加邮箱/电话列忽略。
  - Hostinger：`account` 或 `label`、`api_token`；文件名 `hostiginer.csv` 也可识别；`password` 是登录密码，不使用。
  - OpenProvider：`account`（登录邮箱）、`password`、可选 `endpoint`；`endpoint` 只允许 `api.openprovider.eu` / `api.sandbox.openprovider.nl`，归一为 `https://<host>/v1`。
  - NameSilo：`account` 或 `label`、`api_key`（也接受 `apiKey`/`key`/`api`）；`password` 是登录密码，不进入凭据；`account` 作为标签来源。
  - Wix：`account` 或 `label`、`api_key`、`account_id`，可选 `domains`；`password` 是登录密码，不进入凭据；`domains` 存在时支持 `;`、`,`、`|` 或空白分隔，规范化去重后保存到 `domain_inventory_json`，不参与自动发现同步；缺少 `api_key`/`account_id` 或存在无效/超过 1000 个域名时该行标记 `missing`。
  - Ultahost：`account`、`password`、`api_key`；只取 `api_key` 作为单个 API Key，`password` 是登录密码，不进入凭据；`account` 作为标签来源；缺少 `api_key` 时标记 `missing`。
  - Dynadot：`account` 或 `label`、`api_key`、`api_secret`；两者都必需，缺少任一标记 `missing`；预览掩码；`provider` 列/`dynadot.csv` 识别；不要求额外账号 ID 或 endpoint 字段。
  - 同名 live 账号仅本地更新凭据并标记未测试，保留已有域名与上次同步时间；导入不测试、不同步；OpenProvider、NameSilo 与 Ultahost 支持可写与只读模式。
  - 该目录是账号凭据的唯一配置真源，不再保留单文件或内置账号配置副本。
- **环境变量**
  - `DD_ACCOUNTS_DIR`：覆盖账号凭据目录默认值（默认 `~/Desktop/deploy_configs/domain_accounts`）；导入弹窗中保存的目录优先。
  - `SPACESHIP_API_BASE`：测试用，覆盖 Spaceship API 基址。
  - `HOSTINGER_API_BASE`：测试用，覆盖 Hostinger API 基址。
  - `HOSTINGER_DETAIL_DELAY_MS`：测试/运维覆盖 Hostinger 请求开始间隔，默认 700ms。
  - `OPENPROVIDER_API_BASE`：测试用，覆盖 OpenProvider API 基址。
  - `NAMESILO_API_BASE`：测试用，覆盖 NameSilo `/apibatch` 基址。
  - `NAMESILO_DETAIL_DELAY_MS`：测试/运维覆盖 NameSilo 全局 `namesilo:ip` 队列的开始间隔（同步列表/详情、账单、写入与回读共用），默认 1000ms。
  - `WIX_API_BASE`：测试用，覆盖 Wix API 基址（默认 `https://www.wixapis.com`）。
  - `WIX_DETAIL_DELAY_MS`：测试/运维覆盖 Wix 多页查询的请求开始间隔，默认 1000ms。
  - `ULTAHOST_PROXY`：Ultahost 专用 HTTP(S) 代理（可选）；仅应用于 Ultahost 请求，未设置时回退 `HTTPS_PROXY`/`HTTP_PROXY`；本机配置示例 `http://127.0.0.1:7897`。
  - `ULTAHOST_API_BASE`：测试用，覆盖 Ultahost Client API 基址（默认 `https://bill.ultahost.com/client-api/v1`）。
  - `ULTAHOST_DETAIL_DELAY_MS`：测试/运维覆盖 Ultahost 按 API Key 队列的开始间隔（列表/详情/资料刷新/写入共用），默认 1000ms。
  - `DYNADOT_API_BASE`：测试用，覆盖 Dynadot RESTful v2 基址（默认 `https://api.dynadot.com/restful/v2`）。
  - `DYNADOT_DETAIL_DELAY_MS`：测试/运维覆盖 Dynadot 按 API Key 队列的开始间隔（列表分页、写入回读、资料刷新共用），默认 1000ms。
- **凭据安全**：不要把 CSV/Excel/Token 提交到仓库；`data/` 已被 `.gitignore` 排除。日志只记录账号 ID、行号、结果，不记录 Token 或授权码。
- **备份**：备份 `data/domain-dashboard.sqlite` 时同时备份 `data/master.key`，否则恢复后无法解密旧凭据。
- **限流**：Spaceship 列表 300/300s、Hostinger 90/min（每用户）、OpenProvider 登录 30/60s 与相同参数 300/300s、NameSilo 自动化建议每 IP 每秒最多 1 次请求（全进程 `namesilo:ip` 共享队列，默认 1000ms 请求开始间隔）、Wix 未公布数值（多页默认 1000ms 开始间隔，429 表示限流，等待约 1 分钟后手动重试）、Ultahost 每个 API Key 60 次/分钟（按 API Key 共享队列默认 1000ms 开始间隔）、Dynadot Regular 1 线程 60 次/分钟（按 API Key 共享队列默认 1000ms 开始间隔）。服务端同步任务按注册商分独立 lane：Spaceship 3、Hostinger 1、OpenProvider 4、NameSilo 1、Wix 1、Ultahost 8、Dynadot 3，整体安全上限 24 个账号；Hostinger 默认 700ms 开始间隔（约 85.7 次/分钟 < 90/分钟），其余受控注册商首次请求立即、后续按开始时间间隔。429 不自动重试，只记录失败事件；不要绕过应用另行并发放大请求。
- **同步耗时**：2026-12-26 本机数据规模（Spaceship 25 账号/887 域名、OpenProvider 8/425、Hostinger 1/26、NameSilo 9/341、Ultahost 8/395、Wix 1/10，共 52 账号/2,084 域名）实际入口只读强制全量同步：优化前约 10 分 18 秒，优化后 **6 分 0.6 秒（360.56 秒）**，52/52 成功、2,084 域名刷新、0 失败/跳过、无 warn/error 事件。优化后各注册商：Ultahost 52.48 秒（原约 10 分 18 秒）、NameSilo 6 分 0.6 秒（原约 9 分 15 秒，350 次请求/1 秒间隔为政策下限）、Hostinger 21.46 秒（原约 37 秒）、OpenProvider 5.62 秒（原约 24 秒）、Spaceship 6.48 秒（原约 5.3 秒，同量级波动）、Wix 0.83 秒。详见 [SPEC-0045](specs/0045-sync-rate-limit-optimization.md) 与 `C:/Users/Administrator/AppData/Local/Temp/opencode/sync-opt-evidence-20261226/evidence.md`。
- **同步全部**：概览页“全量刷新”与账号页“全量刷新/同步”走服务端同步任务，provider lane、分页/详情/失败统计与事件、耗时、取消、失败重试均可见，并可在离开后恢复；全量刷新支持 `skipFreshMinutes` 新鲜度阈值、账号级“跳过全量”与 401/403 自动跳过，显式账号同步与重试强制执行。2026-12-15 走查：5 个 lane 槽位同时启动，全量 15 个账号（13 成功、2 个 Spaceship 认证失败，移除 69 条陈旧记录）约 34 秒；设置 60 分钟阈值后不足 1 秒跳过 15 个账号；实现见 [账号同步任务与账号域名入口设计](design/sync-runs-and-account-domains.md)。
- **失败重试**：账号状态为 `error` 时先看账号页提示或日志，再点“同步”；凭据错误需要编辑账号重新测试，限流/网络错误可直接稍后重试。
- **服务验证**：生产构建后从实际入口 `http://127.0.0.1:8765/` 走查；健康检查为 `/api/v1/health`。只在临时端口通过不算完成。

## 已知缺口与后续验证

- **真实 NS 写入验证**：Spaceship、Hostinger、OpenProvider、NameSilo、Dynadot 的 NS 写入需要明确测试域名、目标 NS、可写账号和相应权限，当前只做了 fixture 测试（OpenProvider 还需验证 `ns_group` 清空路径；Dynadot 尚无真实账号，签名/字段与写入均未实测）。Wix 已于 2026-12-24 用真实域名 `epicesensfr.com` 验证一次恰好 2 个 NS 的 `PATCH` 写入成功并生效（`fieldMask: "nameServers"`），但 `GET` 回读仍 403；2026-12-24 该次实测产生于语义修订前（历史记录为 `unknown`/`READBACK_UNVERIFIED`），现行规则为写入未报错而无法回读时记 `presumed_success`（推测成功）/`READBACK_UNVERIFIED`；约 7 分钟后注册局 RDAP 返回目标 NS。批次执行同样只用 Mock 和 fixture 验证。
- **批次后台推进**：关闭页面后当前 operation 继续，但不会自动开始下一批；需要回到批次详情页继续。500 个域名按 2 秒/域名串行写入约需 17 分钟，真实长清单的耗时与限流表现尚未实测。
- **Hostinger 大账号同步**：详情请求受 90 次/分钟额度限制仍逐域名串行节流（默认 700ms 开始间隔，约 85.7 次/分钟）；账号规模增大后需要异步任务中心、断点续跑或详情懒加载。
- **Hostinger 列表分页**：当前实测为数组；如果官方后续加分页，需要更新同步循环并补 fixture。
- **Hostinger 自动续费**：域名 API 不返回；如需该字段，需要评估 billing subscription 接口及其字段语义，不能猜。
- **Spaceship 续费日期**：API 不返回，界面保持 `—`。
- **Hostinger 5–6 个 NS**：预览阶段不会提前阻断，只在执行阶段逐项失败；如经常使用，应在预览中按 provider 增加限制风险。
- **Excel 批量导入**：当前只读取账号凭据目录中的 CSV；Hostinger Excel 需要单独的解析与凭证映射设计，不应把 Excel 路径硬编码进通用导入。
- **OpenProvider**：NS 写入与单域名关闭 DNSSEC 已实现并通过 fixture 测试，均未用真实域名验证；使用 `ns_group` 的域名需要清空分组，该路径未实测；DNSSEC 关闭请求体与回读语义待真实测试域名验证，重新开启/编辑未实现。API Token 模式 48 小时后失效，推荐用户名/密码模式；`autorenew=default` 的账号默认值尚未解析；`/v1beta` 必须在 2027-06-30 前迁完。只读账单查询已实现并真实只读验证（余额、交易、支付、发票空态），不调用财务写操作，不提供 PDF 下载代理或账单导出；有效账单链接仅以新标签页打开。
- **NameSilo**：NS 写入（`changeNameServers`）与回读已实现并通过 fixture 测试，未用真实域名验证；同步/账单/写入/回读共用每 IP 默认 1000ms 请求开始间隔，341 个域名至少约 5 分 50 秒，大账号耗时线性增长；不返回续费日期，自动续费/锁定/隐私等写操作未实现；只读账单查询已实现并仅调用 GET，未提供充值/下单/续费等写操作；自动化必须使用 `/apibatch`，不回退 `/api`。
- **Wix**：读取使用账号级 Premium Assets V2（`POST /premium-assets/v2/premium-assets/query`，`Manage Premium Subscriptions` + `targetAccountId`，每页 100 条），自动发现域名并同步到期、自动续费、隐私、注册商有效性、DNSSEC/保险购买项、赎回期与账期；不依赖外部域名清单，`wix.csv` 的 `domains` 为可选兼容字段。2026-12-24 真实账号已同步 10 个域名并通过实际入口列表/详情/导出走查；`wix.csv` 的 10 个已购域名全部可发现。`registered-domains` 仍因缺少 Wix 内部权限返回 403，无联系人/ICANN 验证状态/转移锁/生命周期与注册商侧当前委派 NS（NS 显示未知，不从 DNS zone 的 NS 推断）；NS 写入 `PATCH` 恰好 2 个 NS 已用真实域名验证成功并实际生效（2026-12-24 `epicesensfr.com` → `alexa.ns.cloudflare.com`/`lou.ns.cloudflare.com`，`fieldMask: "nameServers"`），随后 `GET` 回读仍 403，写入未报错而无法回读时操作项按 `presumed_success`（推测成功）/`READBACK_UNVERIFIED` 记录（实测时历史记录为 `unknown`）；约 7 分钟后注册局 RDAP 返回相同目标 NS，可用详情注册局参考人工核对；不接入 DNS 记录/传播界面，不调用 `manage.wix.com/_api/my-domains` 等仅登录会话接口。Wix 域名详情已自动继承注册局 WHOIS/RDAP 只读“注册局参考”与对比，列表到期时间、名称服务器、转移锁三列也按 [SPEC-0043](specs/0043-registry-domain-fallback.md) 显示浅色注册局兜底与上次查询时间（`nameserversKnown=false`，不改变主 NS/导出/写入回读语义）。详见 [Wix 账号域名资产自动发现与到期续费接入](design/wix-premium-assets.md) 与 [SPEC-0035](specs/0035-wix-premium-assets.md)。
- **Ultahost**：官方 API 不返回当前名称服务器与转移锁，无读取 NS/锁定端点；NS 写入（`update_nameservers`，2–5 个）仅 fixture 验证，未用真实域名执行，写后无法回读，写入请求未报错时操作项固定为 `presumed_success`（推测成功）/`READBACK_UNVERIFIED`；HTTP/业务成功时校验响应 `domainid` 与 `ns1..ns5` 回显是否与目标一致，回显只用于确认 API 已受理，不作为回读结果，匹配/不一致均记为 `presumed_success` 并给出对应安全提示；不实现自动续费/锁定/EPP/联系人/DNS 写操作；直连被 Cloudflare 挑战时需要配置 `ULTAHOST_PROXY`；`donotrenew` 按 WHMCS Do Not Renew 语义映射自动续费（0 开启/1 关闭），未通过真实账号双状态样本核对；`idprotection` 映射隐私；`get_domains` 实测 limit=1000 可用但同步固定 limit=100 分页；同步按 API Key 共享队列（列表/详情/资料刷新/写入），lane 并发 8，大账号仍随域名数线性增长。
- **Dynadot**：按官方 RESTful v2 文档接入并开放为可用，但无真实账号，真实连接测试、同步与 NS 写入均未执行（`NOT_RUN`）；官方文档标注 Beta，真实响应字段大小写、错误描述与签名校验需有账号后补验；`GET /domains` 默认 `status=active`，本接入固定传 `status=all`；应用层仍限制 NS 2–6 个（官方文档未给最大长度数值，第三方记录为 13）；不接旧版 API3、不接沙箱切换 UI；`GET /domains` 列表已含完整字段，不逐域名拉详情；请求按 API Key 共享队列（默认 1000ms 开始间隔），lane 并发 3。
- **Truehost**：未接入；没有全量域名列表端点、无沙箱、自动续费未知、NS 最多 5 个，且 WHMCS 准入条件在两份官方文档中不一致。接入前先解决域名清单来源与 reseller 资格。
- **西部数码**：仍待接入；需要正式代理资格后才能评估域名管理 API。
- **功能面**：独立同步任务中心/历史任务页、完整审计页、深色模式、DNS 记录、通知、续费/注册/转移/删除仍未实现；设置页当前提供同步跳过阈值，当前/最近一次账号同步进度与取消已提供。
- **Kumo 迁移**：ADR-0003 的正式页迁移已暂缓；当前页面继续使用自研组件，恢复条件见 ADR。

## 验证与复现

```shell
pnpm check
pnpm build
pnpm start
```

打开 `http://127.0.0.1:8765/`，重点走查：

- 账号页：live 账号显示“真实”、域名数和“同步”；live NameSilo 与 live OpenProvider 行额外显示“账单”只读查询入口；mock 账号显示“Mock”；OpenProvider 表单可在用户名/密码与 API Token 之间切换；NameSilo 配置使用 `api_key`，不要求 API Secret；Wix 配置使用 `account_id` 与 `api_key`（`domains` 为可选兼容字段，无需域名清单），不要求 API Secret；Ultahost 使用 `api_key`，不要求 API Secret；Dynadot 使用 `api_key` 与 `api_secret`（RESTful v2 签名认证，基于官方文档接入、未用真实账号验证）。
- 域名页：按账号筛选；Hostinger 自动续费列显示 `—`；Wix 自动续费列按 `renewalType` 显示开启/关闭/`—`，转移锁列显示 `—`；Ultahost 与 Wix 名称服务器列在 API 不返回 NS 时显示 `—`（悬停提示 API 原因），若已有注册局名称服务器长期缓存则改以浅色显示注册局参考 host 与上次查询时间（非 API 返回，点击行可在详情查看来源并手动刷新）；pending 域名显示“待验证”且无到期/NS；OpenProvider `REQ/TRANSFER` 显示“转移中”；NameSilo 与 Ultahost 导出 `registration_date` 取注册日期；Wix 的 `registration_date`/`verification_status`/`ns_provider`/`locked`/`nameservers` 留空（Premium Assets 不提供注册日期，锁定不可得，Registered Domains 仍 403），`auto_renew` 按已知输出布尔值、`expires_at` 取资产到期日。
- 域名详情：真实账号显示 NS、锁定、隐私；只读账号的 NS 变更按钮禁用，OpenProvider/NameSilo 可写账号可用；Ultahost 与 Wix 详情显示 API 限制说明，缺少注册商 NS 时 NS 区块显示只读“注册局参考”（已有长期缓存时直接展示上次查询的来源、时间、host 与延迟说明且不自动访问注册局，无缓存时自动查询一次；点击“刷新参考”才强制刷新，确定性结果同步更新长期缓存并使详情与列表重新读取缓存）；Wix 的 NS 写入仅支持恰好 2 个，`PATCH` 已真实验证生效但 `GET` 回读仍 403，写入请求未报错而无法回读时结果按“推测成功”记录，可用注册局参考核对。
- Mock：新增账号时勾选“创建 Mock 演示账号”，保存后导入 60 个演示域名，不访问真实 API。
- 账号配置文件导入：打开“账号配置”，确认目录路径与原始 CSV 预览，使用行内“导入”或“导入全部/导入所选”直接导入；弹窗无测试入口与测试状态列，导入仅写本地凭据，不触发注册商请求或同步。CSV 中已不存在的配置来源账号在“待移除账号”标签页列出，确认后调用 `POST /accounts/:id/remove` 移除本地账号与域名缓存；面板移除配置来源账号时可同时删除对应 CSV 行。
- 客户端导入账号配置：在“账号配置”弹窗路径行点击“导入账号配置…”，选择多个 CSV、文件夹或 ZIP 包；服务端校验通过后以确认视图展示源文件、注册商、覆盖/新建目标、行数、预测备份名与字段列表，确认“覆盖并导入（N 个文件）”后旧 CSV 同目录生成 `<原文件名>.<YYYY-MM-DD>.bak` 并按日期递增；成功后刷新预览并提示尚未应用到本地账号，仍需手动点击“应用配置变更”或“全新导入”。
- 健康接口：`/api/v1/health` 返回 `status: ok`。

## 参考来源与核验状态

以下信息在 2026-12-14 通过官方文档、官方 OpenAPI/Swagger 规范和公开帮助页核对；NameSilo 于 2026-12-17 核对官方 API Reference、自动化批量政策与真实只读响应。OpenProvider 已用生产 API Token 完成真实列表验证，NameSilo 已用配置目录 API Key 完成只读连接与同步；**Truehost 没有使用真实账号调用生产 API**。

| 平台 | 来源 | 用途 |
|---|---|---|
| OpenProvider | [Developer Portal：Get started](https://developer.openprovider.com/get-started.html)、[Authentication](https://developer.openprovider.com/api-keys.html)、[REST API documentation](https://developer.openprovider.com/rest-api-documentation.html) | 认证、base URL、token 模型、API 开启方式 |
| OpenProvider | [官方 Swagger 规范](https://developer.openprovider.com/data/swagger.spec.js)（`window.OP_API_SPEC`，路径 `/v1`） | 域名列表/详情/更新、NS 字段、状态与到期字段、分页 |
| OpenProvider | [Billing API 文档](https://developer.openprovider.com/reference.html?group=Billing)、同一官方 Swagger 规范 | `/v1/resellers`、`/v1/invoices`、`/v1/payments`、`/v1/transactions` 字段与 `limit`/`offset` 分页；2026-12-17 真实只读探测 |
| OpenProvider | [API calls limits](https://openprovider.help/books/api-integrations/page/what-are-openprovider-api-calls-limits) | 相同调用、登录、失败登录等限流 |
| OpenProvider | [Token validity](https://openprovider.help/books/api-integrations/page/how-long-api-bearer-auth-token-is-valid-for) | 48 小时 token 有效期 |
| OpenProvider | [Sandbox environment](https://openprovider.help/books/api-integrations/page/sandbox-testing-environment) | 沙箱控制面板、API 主机、`/v1beta` 旧地址 |
| OpenProvider | [Domain status](https://openprovider.help/books/domains/page/what-is-the-status-of-my-domain-request)、[API format：domain status](https://doc.openprovider.eu/API_Format_Domain_status) | `ACT/REQ/SCH/FAI/DEL/PEN/RRQ` 等状态含义 |
| NameSilo | [API Reference](https://www.namesilo.com/api-reference) | 请求格式、`listDomains`、`getDomainInfo`、`changeNameServers`、响应码 |
| NameSilo | [API Automated Batch Processing](https://www.namesilo.com/support/v2/articles/account-options/api-automated-batch) | 自动化必须使用 `/apibatch`，批量调用 `/api` 违反服务条款 |
| NameSilo | [NameSilo API Rate Limiting](https://www.namesilo.com/blog/en/api/namesilo-api-rate-limiting-avoiding-429-errors) | 自动化请求频率建议与 429 处理 |
| Wix | [About the Registered Domains API](https://dev.wix.com/docs/api-reference/account-level/domains/registered-domains/registered-domain-v1/introduction.md)、[Get Registered Domain](https://dev.wix.com/docs/api-reference/account-level/domains/registered-domains/registered-domain-v1/get-registered-domain.md)、[Update Registered Domain](https://dev.wix.com/docs/api-reference/account-level/domains/registered-domains/registered-domain-v1/update-registered-domain.md) | Account ID 头、端点、字段、恰好 2 个 NS、无列表端点 |
| Wix | [Authentication Methods](https://dev.wix.com/docs/overview/auth-permissions/authentication-methods.md)、[Make REST API Calls with an API Key](https://dev.wix.com/docs/go-headless/authentication/admin/make-rest-api-calls-with-an-api-key.md)、[About Admin Operations](https://dev.wix.com/docs/go-headless/authentication/admin/about-admin-operations.md) | API Key 认证头与 Account ID、Manage Domains 权限；账号级操作与外部集成应使用 API key，OAuth 客户端凭据仅覆盖项目自己的站点 |
| Wix | [Change Domain Nameservers](https://dev.wix.com/docs/api-reference/account-level/domains/skills/change-domain-nameservers.md)、[Analyse Domain](https://dev.wix.com/docs/api-reference/account-level/domains/skills/analyse-domain.md)、[Update Domain Contact](https://dev.wix.com/docs/api-reference/account-level/domains/skills/update-domain-contact.md) | Domains skills 文档声明调用运行在用户上下文（不可用 API key/集成 token）、403 语义、PATCH `fieldMask` 使用 `{ paths: ["name_servers"] }` 的文档差异 |
| Wix | `@wix/domains` 与 `@wix/auto_sdk_domains_registered-domains@1.0.36` npm 类型定义 | 确认 Registered Domains SDK 无 list 方法 |
| Ultahost | [Ultahost Client API](https://api.ultahost.com/)、[Changelog](https://api.ultahost.com/changelog) | Base URL、`x-api-key`、`get_domains`/`get_domain`/`update_nameservers`/`manage_domain_lock`/`toggle_autorenew`/`get_epp_code`、错误码、60 次/分钟限流；2026-12-18 真实 Key 与浏览器/代理只读验证 |
| Truehost | [Truehost Domains Reseller API v1.0](https://docs.truehost.com/docs/help-center/reseller-panel/truehost-domains-reseller-api) | base URL、HMAC 认证、端点、NS/DNS/联系人/订单行为 |
| Truehost | [API Reference index](https://docs.truehost.com/docs/developers/api)、[Authentication](https://docs.truehost.com/docs/developers/api/authentication)、[Errors](https://docs.truehost.com/docs/developers/api/errors) | API key/Bearer 示例、错误格式、文档结构 |
| Truehost | [API Reference：Domains](https://docs.truehost.com/api-reference/domains) | 确认内嵌规范标题为 `Truehost Domains API (sample)`，不是生产契约 |
| 本仓库 | [多注册商域名管理面板调研](multi-registrar-domain-panel-research.md) | 早期选型、能力矩阵与准入条件背景 |

需要注意的证据边界：

- OpenProvider 的限流口径来自官方帮助页，不在 Swagger 规范里；相同参数调用的封禁可能需要手动解除。
- OpenProvider 生产 `/v1` 的 `GET /domains` 已用 API Token 实测返回 21 个域名；用户名/密码登录路径由 fixture 覆盖，未用真实账号密码联调。2026-12-17 用配置目录用户名/密码只读探测账单接口：`with_settings=true` 返回余额/预留余额/USD，`payments` 15 条、`transactions` 73 条、`invoices` 0 条（无 `results`）；`with_settings=1` 返回 `code=80`，`order_by=creation_date` 返回 `code=871`。
- OpenProvider 沙箱的 `GET /v1/domains` 返回 401，说明 `/v1` 基址存在；旧帮助页仍写 `/v1beta`。沙箱登录未验证。
- NameSilo 生产 `/apibatch` 已用配置目录 API Key 实测：`getAccountBalance`、`listDomains`、`getDomainInfo` 成功；无效 key 返回 HTTP 401 + 业务码 `110`；非本人域名返回业务码 `200`。`changeNameServers` 仅 fixture 验证，未对真实域名执行。
- Truehost 没有公布数值限流，也没有沙箱；订单、余额、区域 TLD 和错误码均未实测。
- Truehost 的 WHMCS 准入要求在两份官方文档中不一致：旧版 Reseller API 页面要求 WHMCS 许可与模块，新版 1.0 参考文档说可以直接集成。接入前必须向官方确认。

## 相关文档

- [Spaceship 真实接入](design/spaceship-live.md)
- [Hostinger 真实接入](design/hostinger-live.md)
- [NameSilo 真实接入](design/namesilo-live.md)
- [NameSilo 账单查询](design/namesilo-billing.md)
- [Wix 真实接入（受限）](design/wix-live.md)
- [Wix 真实接入（受限）（SPEC-0011）](../specs/0011-wix-live.md)
- [Wix 账号域名资产自动发现与到期续费接入](design/wix-premium-assets.md)
- [Wix 账号域名资产自动发现与到期续费接入（SPEC-0035）](../specs/0035-wix-premium-assets.md)
- [Ultahost 真实接入](design/ultahost-live.md)
- [Ultahost 真实接入（SPEC-0012）](../specs/0012-ultahost-live.md)
- [OpenProvider 账单查询](design/openprovider-billing.md)
- [名称服务器批量执行与服务端批次历史](design/nameserver-batch-execution.md)
- [API 契约](design/api-contract.md)
- [架构设计](architecture.md)
- [README](../README.md)
