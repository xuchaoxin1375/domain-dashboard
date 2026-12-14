# 多注册商域名管理面板调研报告

> 调研日期：2026-12-13  
> 目标：判断是否已有可复用的多注册商域名管理 WebUI，并评估 Spaceship、西部数码（West.cn）、Hostinger、OpenProvider、Truehost 五家的 API 接入可行性与优先级。  
> 结论口径：本报告基于公开文档、项目 README 与官方 API 文档；未使用真实账号调用生产 API，涉及“是否可写”“限流”“状态字段”的结论均标注了核验边界。
>
> 2026-12-14 更新：OpenProvider 与 Truehost 的 API 细节按官方当前文档校正，详见 [域名注册商 API 接入状态与限制](provider-api-notes.md)。报告中的“P0 默认只读”是早期建议，账号默认模式后续由 [ADR-0004](adr/0004-default-writable-accounts.md) 调整为可写，`read_only` 保留为安全阀。

## 摘要

- **没有现成开源 WebUI 同时满足“五家注册商 + 批量改 NS + 域名状态统计”**。最接近的工具各缺一块：DomainMOD 统计强但只读，DomBot 可写但只覆盖 Spaceship，Lemon Domains 覆盖 3/5 但只有 Spaceship 可改 NS，WHMCS 模块多但重且 Hostinger/West.cn 有缺口。
- **五家都有可用 API**，但准入与成熟度差异很大：西部数码只对正式代理开放域名管理 API；Truehost 只对 reseller 计划开放，旧文档要求 WHMCS，新 Reseller API 文档称可直接集成（需向官方确认）；OpenProvider 的 `/v1beta` 自 2026-09 起不再接受新接入、2027-06-30 关闭；Hostinger 无沙箱且 token 权限较大；Spaceship API 完整但无沙箱。
- **如果核心诉求是“改 NS + 状态统计”，建议自建一个薄的注册商操作面板**，P0 只做统一资产、状态统计、NS 查看/批量变更、审计与限流；DNS 记录放 P1，并明确区分“注册商 NS 委派”和“权威 DNS 记录”；续费/注册/转移/删除放 P2。
- **如果只需要到期监控**，优先用 DomainMOD、Domain Admin 或 Domain Locker，不必自建；**如果只需要 DNS 记录管理**，优先用 HappyDomain、DNSControl 或 dnsmgr；**如果是 reseller 计费与客户管理**，优先 WHMCS/FOSSBilling，而不是自研计费系统。
- **Lemon Domains 是 SaaS 形态下最接近的现成产品**：覆盖 Spaceship、Hostinger、OpenProvider，支持 Spaceship 改 NS，带状态统计、到期提醒、变更监控与 MCP；但不自托管，西部数码未接入，Truehost 被列为 reseller-only 阻塞。

## 一、需求拆解与优先级

### 核心概念先分清

两个概念经常被混在一起，但技术路径完全不同：

- **注册商 NS 委派（delegation）**：在注册商处把域名的 nameservers 指向某个 DNS 服务商。它决定“谁来回答这个域名的 DNS”。这是本项目的核心操作，五家注册商 API 都支持。
- **权威 DNS 记录（authoritative DNS records）**：在真正托管该域名 DNS 的服务商处增删 A/CNAME/MX/TXT 等记录。只有域名当前 NS 指向该服务商时，改记录才生效。若域名用 Cloudflare，改注册商自带的 DNS 面板通常没有意义。

因此，面板不应把“改 NS”和“改 DNS 记录”做成同一个能力。前者是注册商适配器，后者是 DNS 托管适配器（可能是注册商自带 DNS，也可能是 Cloudflare、DNSPod、Route 53 等）。这决定了数据模型、权限与 UI 的信息架构。

### 优先级建议

| 优先级 | 功能 | 说明 | 验收要点 |
|---|---|---|---|
| P0 | 多注册商/多账号统一域名清单 | 一个表里看全量域名、注册商、账号、到期时间、状态、NS、锁、隐私、自动续费 | 五家账号都能拉全量；分页/限流正确；失败账号可见 |
| P0 | 域名状态统计与筛选 | 总数、正常、即将到期、已过期、宽限/赎回、停用、待验证、自动续费关闭、未知 | 统计口径可解释；未知不并入正常；可按注册商/TLD/账号下钻 |
| P0 | NS 查看与批量变更 | 读当前 NS、预览 diff、校验、确认、执行、回读、审计、可回滚 | 每家至少一个测试域名成功；部分失败逐条可见；不误重试 |
| P0 | 账号与凭据管理 | 多账号、连接测试、健康状态、限流配置、凭据加密 | 密钥不回传前端；日志脱敏；连接失败有可行动错误 |
| P0 | 同步与审计 | 定时同步、手动刷新、操作日志、原始响应留档 | 可看到最后同步时间/数据陈旧标记；每次写操作有 before/after |
| P1 | DNS 记录管理 | 仅在域名当前使用该 DNS 托管商时开放；支持常见记录类型 | 明确提示“当前权威 DNS 不在本面板”；变更前 diff |
| P1 | 到期提醒/通知 | 30/14/7 天、已过期、宽限/赎回、自动续费关闭 | 邮件/Webhook 可配置；去重；可测试发送 |
| P1 | 锁/隐私/联系人 | 转移锁、WHOIS 隐私、联系人读取/更新（能力允许时） | 能力矩阵控制；不支持时明确禁用而非报错 |
| P2 | 续费/注册/转移/删除 | 涉及真实费用与不可逆操作 | 二次确认、金额/期限校验、幂等、审计、失败对账 |
| P2 | 成本与组合分析 | 续费价格、按 TLD/注册商统计、续费日历 | 价格来源可追溯；区分报价与实付 |
| P2 | Marketplace/估值 | Afternic/Sedo/Atom 等 | 非核心，独立模块 |

> 建议先把 P0 做扎实。续费/注册/删除不是“顺便加一个按钮”的功能，而是资金与合规风险最高的部分；在 NS 与状态统计未稳定前不应开放。

## 二、现成工具盘点

### 直接候选

| 工具 | 形态/许可 | 五家覆盖 | NS 写回 | 状态统计 | 适用结论 |
|---|---|---|---|---|---|
| [DomainMOD](https://domainmod.org/features) | 自托管 PHP/MySQL，GPLv3，Docker | 仅 Hostinger（API 导入/刷新）；其余四家可走 RDAP/WHOIS | 否，Live DNS 明确只读 | 强：Dashboard、At-Risk、续费日历、成本、变更历史 | 适合“只做资产与状态”的场景；不能作为 NS 操作面板 |
| [DomBot](https://github.com/aoxborrow/dombot) | Electron 桌面 + Cloudflare 自托管，AGPL-3.0；registrar-client 为 MIT | 仅 Spaceship；无西部/Hostinger/OpenProvider/Truehost | 是，Spaceship 支持 `updateNameservers`/`setDnsRecords` | 有组合表、续费预测、变更历史 | 最接近“可写面板”的架构参考；覆盖与部署形态不匹配 |
| [Lemon Domains](https://lemon.domains) | SaaS，专有，免费个人档 | Spaceship、Hostinger、OpenProvider；西部未接入；Truehost 被列为 reseller-only | 至少 Spaceship 支持改 NS；Hostinger/OpenProvider 页面标注为读取/同步 | 有：状态、到期、变更监控、提醒、MCP | 如果接受 SaaS 且 3/5 够用，这是最快路径；不满足五家/自托管 |
| [WHMCS](https://www.whmcs.com/) | 商业计费/自动化平台，PHP | OpenProvider 官方模块；Spaceship 第三方模块；Truehost 模块；西部仅注册/续费插件；Hostinger 无域名模块 | 取决于模块；OpenProvider/Spaceship/Truehost 通常支持 | 有客户/账单/域名同步，但不是资产分析型统计 | 适合 reseller/客户计费；不适合个人轻量面板 |
| [HappyDomain](https://github.com/happyDomain/happydomain) | 自托管 Go，AGPL-3.0 | Spaceship、OpenProvider 的 DNS zone（经 DNSControl）；其余未覆盖 | 否，做 DNS 记录而非注册商 NS 委派 | 有 DNS 检查与变更历史，无注册商资产统计 | 适合 DNS 记录与 diff/回滚；不能替代注册商面板 |
| [Domain Admin](https://github.com/dromara/domain-admin) | 自托管 Python + Vue3，MIT | 无注册商 API；手工/导入 + WHOIS/RDAP/SSL 探测 | 否 | 强：域名/SSL 到期监控、Dashboard、通知 | 适合到期监控；前端代码获取另有门槛，二次开发前需核实 |
| [Domain Locker](https://github.com/lissy93/domain-locker) | 自托管 Docker，MIT | 无注册商 API（其对比表标注 Registrar API Access: No） | 否 | 强：资产视图、变更历史、统计、告警 | 适合监控与分析；不是操作面板 |

### 相邻工具（能解决一部分，但不是核心）

| 工具 | 作用 | 为什么不是核心 |
|---|---|---|
| [DNSControl](https://docs.dnscontrol.org/provider/index) | DNS as code，支持 Spaceship、OpenProvider 等 DNS 提供商 | 管理 DNS 记录，不管理注册商资产/NS 委派；无 WebUI |
| [dnsmgr（彩虹聚合 DNS）](https://github.com/netcccyun/dnsmgr) | 聚合阿里云、腾讯云、华为云、西部数码、Cloudflare、NameSilo、PowerDNS 等 DNS 解析 | 只做 DNS 记录，不做注册商列表/状态/NS 委派 |
| [Domain Watchdog](https://github.com/maelgangloff/domain-watchdog) | RDAP 监控域名、记录历史、到期抢注提醒 | 只读监控，无注册商写操作 |
| [Domain Punch Pro](https://domainpunch.com/legacy/domainpunch) | Windows 桌面域名组合管理，导入 GoDaddy/ResellerClub/Namecheap/Dynadot | 非 WebUI；不支持五家；商业软件 |
| [FOSSBilling](https://extensions.fossbilling.org/extension/OpenProvider) | 开源计费/客户管理，OpenProvider 模块 | 计费导向；其余四家无现成模块 |
| [getnamingo/domain-manager](https://github.com/getnamingo/domain-manager) | PowerDNS/BIND/云 DNS 的统一 zone 管理 | DNS 托管层，不是注册商层 |

### 关键结论

- **DomainMOD 是“状态统计”最强、最成熟的开源选择**，但它设计上就是只读导入/刷新；要它改 NS 等于逆着架构改，成本不低于做一个薄面板。
- **DomBot 是“可写”能力最完整的开源参考**，但只覆盖 Spaceship 一家目标注册商，且是 Electron/Cloudflare 形态；把它扩成五家需要新增四个适配器，工作量不小。
- **Lemon Domains 证明了“多注册商 + 状态 + 改 NS”的产品形态可行**，但它是 SaaS，且对 Hostinger/OpenProvider 只读；不能作为自托管五家方案。
- **WHMCS 是 reseller 场景的成熟答案**，但它解决的是客户、账单、开通，不是“个人域名资产看板”；用它做轻量面板会引入不必要的复杂度与成本。
- **HappyDomain/DNSControl 是 DNS 记录层的好搭档**，但不要指望它们改注册商 NS 或统计注册商状态。

## 三、五家注册商 API 接入矩阵

### 准入、认证与限制

| 注册商 | 准入条件 | 认证方式 | API 基址 | 沙箱 | 限流/配额 | 文档成熟度 |
|---|---|---|---|---|---|---|
| Spaceship | 普通客户即可，API Manager 创建 key/secret | `X-API-Key` + `X-API-Secret` | `https://spaceship.dev/api/v1` | 本轮未发现官方沙箱 | 本机脚本实测约 300 次/5 分钟/账号 | 高，字段较全 |
| 西部数码 | **仅正式代理合作伙伴**可用域名管理 API | `username` + `time` + `token=md5(username+api_password+timestamp)`，token 10 分钟有效 | `https://api.west.cn/api/v2` | 无独立联调环境；注册可用 `.test` 域名测试 | 官方未公布固定值，强调合理频率，违规可能停用 API | 中；GBK 编码，文档为中文 |
| Hostinger | 任意 hPanel 账号可创建 API token | `Authorization: Bearer <token>` | `https://developers.hostinger.com` | 无沙箱；测试请求会作用于真实账号 | 90 请求/分钟/用户 | 高；OpenAPI 完整 |
| OpenProvider | reseller 账号，API 默认关闭，需为联系人开启 | `POST /v1/auth/login` 换 bearer token，48 小时有效 | `https://api.openprovider.eu/v1` | 有：`api.sandbox.openprovider.nl`（`/v1` 基址存在；旧帮助页仍写 `/v1beta`） | 相同调用 300/300s、登录 30/60s、失败登录 100/3600s 等；按调用模式 | 高；v1 为当前版本 |
| Truehost | 域名 reseller 计划；旧文档要求 WHMCS 许可与模块，新 Reseller API 1.0 称可直接集成 | `username` + 每小时 HMAC-SHA256 token；API key 来自 Reseller Area | `https://{site}/cloud/modules/addons/DomainsReseller/api/index.php`；`api.truehost.com/v1` 只是 sample | 本轮未发现沙箱 | 未公布；官方建议同步分散（如 1 个/秒） | 中；Reseller API v1.0（2026-10）较完整，但无全量域名列表 |

### 能力矩阵

| 注册商 | 域名列表/状态 | NS 变更 | DNS 记录 | 续费/注册/转移 | 主要注意 |
|---|---|---|---|---|---|
| Spaceship | 是 | 是：`PUT` nameservers，`provider=basic` 或自定义 hosts | 是：增删查 DNS 记录 | 是：注册、续费、转移、恢复、锁、隐私、联系人 | `basic` 与自定义 NS 是两种模式，混用会 422；POST 不自动重试；生命周期字段官方未完整公开 |
| 西部数码 | 是（代理） | 是：`/domain/?act=moddns`，`dns1..dns6`；`offline=1` 可批量最多 500 个 | 是：增/改/删/查，类型限 A/CNAME/MX/TXT/AAAA/SRV | 是：续费、模板注册、转入、赎回、锁、隐私、DNSSEC | GBK 编码；实名模板先审后解析；禁止用 API 抢注过期域名；代理资格是硬门槛 |
| Hostinger | 是 | 是：`PUT /api/domains/v1/portfolio/{domain}/nameservers`，`ns1..ns4` | 是：11 个 DNS 端点，类型含 A/AAAA/CNAME/ALIAS/MX/TXT/NS/SOA/SRV/CAA | 是：购买、转移、锁、隐私、续费信息、EPP code | 90 rpm；无沙箱；列表不含 NS/锁/隐私，需逐域名详情（N+1）；OpenAPI 未见 auto-renew 字段；DNS 记录仅在 Hostinger 为权威 DNS 时有效 |
| OpenProvider | 是 | 是：`PUT /v1/domains/{id}` 的 `name_servers` / `ns_group` | 是：zone/record/template/nameserver group | 是：注册、续费、转移、恢复、锁、隐私、联系人 | `v1beta` 自 2026-09 不再接受新接入、2027-06-30 关闭；token 48h 需缓存；官方未描述只读 scope，需面板侧写保护 |
| Truehost | 是（按域名 sync） | 是：`GET/POST /domains/{domain}/nameservers`，最多 5 个 | 是：`GET/POST /domains/{domain}/dns`，POST 全量替换 | 是：注册、续费、转移、锁、ID protect、EPP、删除 | Reseller API v1.0 可直接集成但无全量域名列表；无沙箱；区域 TLD 为主；WHMCS 要求两份文档不一致 |

### 逐家说明

#### Spaceship

- 现有 `spaceship_api.py` 已经覆盖域名列表、DNS、联系人、NS、锁、隐私、续费、注册、转移等；可直接抽成 Python 适配器，不必重写。
- 该脚本对限流、429、`Retry-After`、POST 不重试、多账号隔离、错误分类做了较完整处理，是五家里最成熟的接入基础。
- NS 变更要注意 `provider: basic` 与自定义 hosts 的区别：只传 Spaceship 默认 NS 时应切到 basic 模式，而不是当自定义 NS 发送；否则会 422。
- 官方未公开 `lifecycleStatus` 的完整枚举；现有脚本基于 2026-12 全账号实测归纳出 `registered`、`grace1`、`grace2`、`redemption`，接入时应保留原始值并允许未来新增状态。
- 账号被封/注销通常直接 401（凭证被吊销），不要把它误判为“key 写错”；`403` 更多是 scope 不足或账号级限制。

#### 西部数码（West.cn）

- **最大的前置条件不是技术，而是资格**：官方文档明确“只有西部数码正式代理合作伙伴才能使用 API”。普通客户只能使用按域名授权的 DNS/DDNS 接口，不能拉全量域名列表或批量改 NS。
- 编码是 GBK/GB2312，不是 UTF-8；HTTP 客户端和日志都要显式处理，否则中文错误信息会乱码。
- 认证是 `md5(username + api_password + timestamp)`，token 有效期 10 分钟；不要缓存过久。
- NS 变更接口是 `POST /domain/?act=moddns`，参数 `dns1..dns6`；`offline=1` 时 `domain` 支持逗号分隔最多 500 个域名，适合批量，但必须做逐域名结果对账。
- 域名列表字段有限：`expdate`、`dns1..dns6`、`clienthold`、`registrars` 等；没有 Spaceship 那种生命周期枚举。状态统计需要结合到期时间、`clienthold`、续费接口与 WHOIS。
- 注册流程要求先创建实名模板并提交资料，未通过实名前域名不能解析；这不是“可选配置”，是业务前置。
- 官方明确禁止用 API 抢注过期域名、短时间重复提交注册；接入时不要做高频轮询或自动抢注。

#### Hostinger

- API 文档和 OpenAPI 质量高，域名、DNS、WHOIS、转发、转移、购买都有端点；但 **限流只有 90 请求/分钟**，且没有沙箱。
- 域名列表只返回基础字段（状态、到期、类型、文件夹），**NS、锁、隐私、联系人验证在详情接口**；要展示完整表格，必须对每个域名再请求一次详情，成本是 N+1。500 个域名按 90 rpm 至少需要约 5.5 分钟纯详情请求，必须做缓存、分批与断点续跑。
- 续费信息接口提供 `is_grace_period`、`grace_period_ends_at`、`is_redemption_period`、`redemption_period_ends_at`，适合做生命周期统计；但 OpenAPI 中**未见 auto-renew 字段**，不要假设能读到自动续费状态。
- token 继承创建者权限，可设置过期；官方未说明只读 scope，第三方集成页称“不能限制为只读”。这意味着泄露的 token 可能具备写/消费能力，面板侧必须做写操作门禁，并考虑专用账号、短有效期与网络限制。
- DNS 记录 API 只在 Hostinger 作为权威 DNS 时有意义；如果域名 NS 指向 Cloudflare，改 Hostinger DNS zone 不会生效。

#### OpenProvider

- 当前 API 是 `/v1`；`/v1beta` 自 2026-09 起不再接受新接入，现有集成需在 2027-06-30 前迁完。旧文档、旧 WHMCS 指南里的 `/v1beta` 地址需要替换。
- 沙箱主机 `api.sandbox.openprovider.nl`；新门户称与生产同契约，旧帮助页仍写 `/v1beta/`。先建沙箱账号并验证 `/v1` 登录；生产与沙箱凭证分开。
- 认证是 username/password 换 48 小时 bearer token；应缓存 token，失败再登录。API 按联系人开启，通常还要配置 IP 白名单。
- 限流按调用模式：相同参数 300/300s、登录 30/60s、失败登录 100/3600s 等；不要用高频重复调用轮询。
- 域名对象字段丰富：`status`、`expiration_date`、`renewal_date`、`registry_expiration_date`、`autorenew`、`is_locked`、`is_private_whois_enabled`、`name_servers`、`is_client_hold_enabled`、`restorable_until`、`soft/hard quarantine` 等。**续费判断应优先看 `renewal_date`**，不要只看 `expiration_date`（官方文档特别提示后者不是主要依据）。
- NS 更新可通过域名更新的 `name_servers` 字段，或 `ns_group`；批量时注意每个域名的 `seq_nr` 顺序。
- 官方文档未描述只读 scope，第三方集成页也称没有只读 API key；接入时按 token 可写假设，面板必须在应用层做“只读连接/可写连接”的区分。
- WHMCS/FOSSBilling 都有 OpenProvider 模块，若走 reseller 计费路线可复用。

#### Truehost

- 官方有两套文档：旧版 Reseller API 页面要求有效 WHMCS 许可、模块和 API key；新版 Reseller API 1.0（2026-10）给出直接 REST 端点，并明确说可以在不使用 WHMCS 或 Reseller Panel 的情况下集成。准入条件需要向 Truehost 支持确认，不能只按技术文档判断。
- 实际 API base 是 `https://{site}/cloud/modules/addons/DomainsReseller/api/index.php`；认证用 `username` + 每小时 HMAC-SHA256 token，不是 Bearer API key。`api.truehost.com/v1` 是 sample spec 的示例地址。
- 端点覆盖余额、价格、可用性、注册/转入/续费、按域名 sync、NS、锁、EPP、联系人、隐私、DNS、邮件转发、释放、删除；DNS/邮件转发依赖 add-on 和 Truehost NS；**没有全量域名列表端点**，做面板需先解决域名清单来源。
- 公开“API Reference”页面内嵌的是 **Sample specification**，标题为 `Truehost Domains API (sample)`；不能据此认为生产 OpenAPI 已完整公开。
- 无沙箱；区域化明显（.co.ke、.co.za、.ng、.uk 等）；NS 最多 5 个；没有自动续费字段；如果不做 reseller，接入价值与稳定性都要打问号。
- 第三方目录把 Truehost 标为 “Blocked: API is only for accounts in the domain reseller programme”，与官方 reseller 要求一致。

## 四、自建方案建议

### 架构

```mermaid
flowchart LR
  UI["Web UI (React)"] --> API["FastAPI"]
  API --> SVC["Domain Service"]
  SVC --> ADP["Provider Adapters"]
  ADP --> SP["Spaceship"]
  ADP --> WC["West.cn"]
  ADP --> HG["Hostinger"]
  ADP --> OP["OpenProvider"]
  ADP --> TH["Truehost"]
  SVC --> DB[("SQLite")]
  SVC --> AUDIT["Audit Log"]
  SVC --> RATE["Rate Limiter"]
  SVC --> SCHED["Scheduler"]
```

- **后端**：Python + FastAPI + SQLite（WAL）+ APScheduler。理由：现有 Spaceship 客户端是 Python，可直接复用；五家都是 HTTP/JSON 或表单 API，Python 生态足够；SQLite 对单用户/小团队面板足够，后续可换 PostgreSQL。
- **前端**：React + TypeScript + Vite + Tailwind；按后台控制台设计，表格、筛选、批量操作、diff 预览是主路径。
- **适配器接口**：每个注册商实现统一接口，但通过能力矩阵声明支持项，UI 只展示可用操作。建议接口：
  - `test_connection`
  - `list_domains`
  - `get_domain`
  - `get_nameservers` / `update_nameservers`
  - `get_dns_records` / `apply_dns_records`
  - `set_auto_renew` / `lock` / `privacy`
  - `renew` / `register` / `transfer` / `delete`（P2）
  - `capabilities`（静态 + 账号级）
- **适配器实现顺序**：Spaceship（复用现有客户端）→ Hostinger（OpenAPI 清晰）→ OpenProvider（有沙箱）→ 西部数码（有代理资格再做）→ Truehost（最后，先确认 reseller/WHMCS 实际端点）。
- **明确不做**：不要先做注册/续费/删除；不要把 DNS 记录与 NS 委派混成一个模型；不要为五家写五套 UI。

### 统一状态模型

建议保留“原始状态 + 归一化状态 + 来源字段”，不要只存归一化结果。

| 归一化状态 | 判定建议 | 说明 |
|---|---|---|
| `active` | 未过期、无停用/hold、无待验证阻塞 | 可正常建站访问 |
| `expiring` | 到期时间在 30/14/7 天内 | 派生状态，不覆盖原始状态；可叠加 `active` |
| `expired` | 到期时间已过 | 与宽限/赎回互斥或叠加，按产品口径决定 |
| `grace` | 注册商明确返回宽限期 | Spaceship `grace1/grace2`；Hostinger `is_grace_period`；OpenProvider `soft/hard quarantine` |
| `redemption` | 注册商明确返回赎回期 | Spaceship `redemption`；Hostinger `is_redemption_period`；OpenProvider `restorable_until` |
| `pending_delete` | 注册商返回待删除 | Hostinger `pending_delete`；其他家按原始状态 |
| `suspended` | 注册商返回停用/hold | Spaceship `suspensions`；西部 `clienthold=1`；OpenProvider `is_client_hold_enabled` |
| `pending_verification` | 联系人/实名/邮箱验证未完成 | Spaceship `verificationStatus`；Hostinger `contact_verification`；西部实名模板 |
| `transferring` | 转入/转出进行中 | Hostinger `transferring`；其他家按原始状态 |
| `unknown` | 字段缺失、接口失败、无法判定 | **不要并入 active**；在统计中单列 |

各家的状态信号来源：

| 注册商 | 到期时间 | 生命周期/宽限/赎回 | 停用/hold | 自动续费 | 锁/隐私 | NS |
|---|---|---|---|---|---|---|
| Spaceship | `expirationDate` | `lifecycleStatus`（实测枚举） | `suspensions` / `eppStatuses` | `autoRenew` | `privacyProtection`、锁字段 | `nameservers` |
| 西部数码 | `expdate` | 无明确生命周期字段 | `clienthold` | 列表无，需另查 | 锁/隐私 API | `dns1..dns6` |
| Hostinger | `expires_at` | `renewal` 接口的 grace/redemption 标志 | `status=suspended` | OpenAPI 未见 | 详情含 lock/privacy | 详情含 `name_servers` |
| OpenProvider | `expiration_date`、`renewal_date`、`registry_expiration_date` | `soft/hard quarantine`、`restorable_until` | `is_client_hold_enabled` | `autorenew` | `is_locked`、`is_private_whois_enabled` | `name_servers` |
| Truehost | `expires_at` | 示例仅 active/pending/expired | 示例未列 | `auto_renew`（示例） | lock/ID protect API | NS API |

统计页建议至少提供：

- 总数、正常、即将到期（30/14/7）、已过期、宽限、赎回、停用、待验证、未知。
- 自动续费关闭数、转移锁关闭数、隐私未开启数。
- 按注册商、账号、TLD 的分布与到期金额（P2）。
- 每个卡片都能下钻到筛选后的域名表；表头显示最后同步时间与数据陈旧标记。

### NS 变更流程

```mermaid
sequenceDiagram
  actor U as 用户
  participant UI as Web UI
  participant API as 后端
  participant P as 注册商 API
  U->>UI: 选择域名与目标 NS
  UI->>API: 预览变更
  API->>P: 读取当前 NS/状态
  P-->>API: 当前配置
  API-->>UI: 差异与风险提示
  U->>UI: 确认执行
  UI->>API: 提交变更
  loop 每个域名
    API->>P: 更新 NS
    P-->>API: 结果/异步 ID
    API->>P: 回读校验
  end
  API-->>UI: 逐域名结果
  API->>API: 写入审计日志
```

建议把流程拆成八步：

1. **能力与权限检查**：该账号是否允许写 NS；当前用户是否有操作权限；是否处于只读模式。
2. **读取当前状态**：当前 NS、域名状态、是否待转移、是否欠费、是否处于 clientHold。
3. **校验目标 NS**：2–6 个；合法 FQDN；小写；去重；不带 IP；不混用默认 NS 与自定义 NS（Spaceship 尤其注意）；可选做 NS 解析检查。
4. **Diff 与风险提示**：展示旧 NS → 新 NS；提示“修改后 DNS 托管将切换”“生效可能延迟”“批量 N 个域名”“其中 M 个处于异常状态”。
5. **确认**：单个域名可普通确认；批量建议输入域名数量或指定短语，敏感账号可要求二次验证。
6. **执行**：按账号限流串行/小并发；记录每个域名的请求与响应；遇到未知结果（超时/5xx）先回读，不盲目重试。
7. **回读校验**：重新读取 NS；可选做 `dig NS`/RDAP 校验；异步操作轮询到终态。
8. **审计与回滚数据**：保存 before/after、操作者、时间、request id；提供“恢复为变更前 NS”的入口（仍需确认）。

各家差异：

- **Spaceship**：`provider=basic` 与自定义 hosts 分开；只传默认 NS 时切 basic；混用会 422。
- **西部数码**：`dns1..dns6`；`offline=1` 可批量 500 个，但响应可能只给整体结果，需逐域名回读对账。
- **Hostinger**：`ns1..ns4`，`ns1/ns2` 必填；无批量端点，需逐域名调用并遵守 90 rpm。
- **OpenProvider**：`name_servers` 数组，注意 `seq_nr`；可用 NS group 复用常用组合。
- **Truehost**：`ModifyNameServer`/`SaveNameServers`，实际参数以 reseller 模块文档为准。

### DNS 记录管理

- **先判断权威 DNS 是否在本面板管理范围内**。如果域名 NS 指向 Cloudflare，注册商 DNS API 的记录不会生效；UI 应显示“当前 DNS 托管在 Cloudflare，请到对应面板修改”，而不是让用户白改。
- **变更模型用 diff，而不是整表覆盖**。Hostinger 的 `PUT /dns/v1/zones/{domain}` 带 `overwrite` 语义，误用可能删掉同名同类型记录；应优先用单条 add/update/delete，或在整表替换前展示 diff 并保留回滚。
- **类型与字段差异**：西部限 A/CNAME/MX/TXT/AAAA/SRV，且有 `line`/`level`；Hostinger 支持 ALIAS/NS/SOA/SRV/CAA；Spaceship/OpenProvider/Truehost 以各自文档为准。UI 应按能力矩阵动态渲染表单。
- **DNS 变更与 NS 变更分开审计**。不要把“把 NS 切到 Cloudflare”和“在 Cloudflare 加 A 记录”记成同一条操作。

### 同步、限流与失败处理

- **每账号独立限流**：Spaceship 约 300/5min；Hostinger 90/min；OpenProvider 按等级/Fair Use；西部/Truehost 未公开，按保守值。使用令牌桶 + 抖动，遵守 `Retry-After`。
- **首次全量、之后增量**：首次连接拉全量；之后按日同步；手动刷新按需。缓存原始 JSON，保留 `last_synced_at` 与 `stale` 标记。
- **Hostinger N+1 预算**：列表 1 次 + 每域名详情 1 次；500 域名约 501 次请求，按 90 rpm 至少 5.6 分钟。建议详情按需加载或分批后台刷新，不要在页面请求里同步拉全量。
- **失败隔离**：单账号失败不影响其他账号；单域名失败不影响整批；批量操作返回逐条结果，不把“部分成功”显示成成功。
- **非幂等操作不自动重试**：注册/续费/转移/删除一旦超时，先查状态再决定；NS/DNS 更新可回读后重试，但要避免重复写入。
- **断点续跑**：同步任务记录游标/页码；中断后从断点继续，不从头拉全量。

### 安全与审计

- **凭据加密**：AES-GCM/Fernet；密钥放 OS keychain 或受限 ACL 的本地文件；密钥绝不下发前端；日志只留掩码（如 `***abcd`）。
- **默认只监听 127.0.0.1**；如要局域网/公网访问，必须加认证、CSRF、HTTPS 反代与访问控制。
- **角色与写保护**：只读/可写两种连接；P0 默认只读，NS 写操作需显式开启；批量操作二次确认。
- **token 权限现实**：Hostinger token 可能无法只读；OpenProvider 可能无只读角色；西部代理密码是账号级。不要假设“只读 key”一定存在，应用层必须自己兜底。
- **审计**：记录操作者、账号、域名、动作、before/after、请求 id、结果、耗时；敏感字段脱敏；审计日志只追加。
- **出站限制**：只允许固定注册商域名；如支持代理，代理配置由管理员设置，不接受用户输入任意 URL（避免 SSRF）。
- **数据保留**：联系人/WHOIS 数据属于个人数据；明确保留期与导出/删除入口。

### 数据模型（SQLite 起步）

| 表 | 关键字段 | 说明 |
|---|---|---|
| `provider_accounts` | `id, provider, label, credentials_ciphertext, status, last_checked_at` | 一个注册商可有多个账号 |
| `domains` | `id, account_id, name, unicode_name, status_raw, status_norm, expires_at, renewal_at, auto_renew, locked, privacy, ns_json, raw_json, last_synced_at` | 统一视图 + 原始数据 |
| `dns_zones` | `id, domain_id, provider, authoritative, last_synced_at` | 记录当前权威 DNS 托管商 |
| `dns_records` | `id, zone_id, type, name, value, ttl, priority, raw_json` | 缓存；写操作以 API 为准 |
| `sync_runs` | `id, account_id, started_at, finished_at, counts, errors` | 同步审计 |
| `operations` | `id, account_id, domain, action, before_json, after_json, status, request_id, user, created_at` | NS/DNS/续费等写操作 |
| `settings` | `key, value` | 全局配置 |

能力矩阵建议放在代码里（每个适配器声明），而不是数据库里，避免“账号级能力”与“静态能力”混淆；账号级差异（如西部是否代理、Truehost 是否 reseller）可在 `provider_accounts.capabilities_json` 覆盖。

### MVP 里程碑

| 阶段 | 范围 | 交付 |
|---|---|---|
| Phase 0 | 骨架、登录、SQLite、适配器接口、Mock Provider、审计表 | 可运行的空面板 + 测试 |
| Phase 1 | 五家账号接入（先读）、连接测试、统一域名表、状态统计、筛选、CSV、定时同步 | P0 只读版 |
| Phase 2 | NS 查看/批量变更、diff、确认、回读、审计、回滚数据 | P0 核心操作版 |
| Phase 3 | DNS 记录（仅权威 DNS）、锁/隐私/联系人、通知 | P1 |
| Phase 4 | 续费/注册/转移/删除、成本、对账 | P2，单独评审 |

验收建议：

- 五家各接一个账号；每家抽 10 个域名，与注册商后台核对状态、到期时间、NS。
- 每家至少 1 个测试域名完成 NS 变更与回读；记录审计与耗时。
- 批量 5 个域名中故意让 1 个失败，确认逐条结果与“部分成功”提示。
- 断开一个账号的凭据，确认其他账号同步不受影响，错误可见。
- 500 个域名的 Hostinger 账号做一次同步，确认限流、断点续跑与页面可用性。
- 确认 API 响应与日志中不出现明文密钥；前端网络面板看不到 secret。

## 五、选型建议

| 目标 | 推荐 | 理由 |
|---|---|---|
| 五家都要、要自托管、要改 NS + 状态统计 | **自建薄面板** | 没有现成工具同时满足；自建可复用 Spaceship 客户端，按适配器逐步接入 |
| 接受 SaaS、3/5 够用、想快速上线 | **Lemon Domains** | 96 家集成、状态/提醒/监控、Spaceship 可改 NS；但西部/Truehost 缺口，Hostinger/OpenProvider 只读 |
| 只要到期/SSL 监控 | **DomainMOD / Domain Admin / Domain Locker** | 成熟、免费/开源；不要为监控自建一套 |
| 只要 DNS 记录管理 | **HappyDomain / DNSControl / dnsmgr** | diff、审计、批量、跨 DNS 商；不要把它们当注册商面板 |
| reseller 计费/客户管理 | **WHMCS / FOSSBilling** | 模块生态成熟；但 Hostinger 域名模块缺失、西部仅注册/续费、Truehost 依赖模块 |
| 先验证需求、不想一开始做全 | **只读 MVP + 手工 NS 操作** | 先用 1–2 周做统一资产/状态，确认痛点后再自动化 NS |

**建议的默认路线**：

- 先做 Phase 1（只读资产 + 状态统计），用真实账号验证五家的数据质量与限流。
- 再按“Spaceship → Hostinger → OpenProvider → 西部 → Truehost”的顺序接 NS 写操作；每接一家先跑通一个测试域名。
- DNS 记录与续费/注册不要与 NS 同期做；它们是不同风险等级的功能。
- 如果目标是个人/小团队使用，单用户 + 本地绑定 + SQLite 足够；不要提前做多租户。

## 六、注意事项清单

### 准入与商务

- 西部数码域名管理 API 只对正式代理开放；不是代理就只能做单域名 DNS/DDNS，不能拉全量或批量改 NS。
- Truehost 的 Reseller API 要求有效 WHMCS 许可与模块；如果不做 reseller，不建议把它放进 P0。
- OpenProvider 是 reseller 模式，注册免费但按会员等级定价；确认账号等级与 API 开启状态。
- Hostinger/Spaceship 普通客户即可，但 token/key 的权限与有效期策略不同。
- 五家都可能随时调整 API、限流或字段；适配器要保留原始响应与版本号，方便回归。

### API 行为

- **编码**：西部是 GBK；其余多为 UTF-8。日志、错误信息、CSV 导出都要处理。
- **时间**：到期时间可能是 UTC、带时区或本地时间；统一转 UTC 存储，展示时再转本地时区。
- **状态语义**：不同注册商的 `active/expired/suspended` 不是同一套枚举；必须保留原始状态。
- **默认 NS**：Spaceship 的 basic 与自定义是两种模式；其他家也可能有“恢复默认 NS”的独立操作，不要用“传默认 host”代替。
- **DNS 权威性**：注册商 DNS API 只在它是权威 DNS 时有效；改 NS 后记录可能不再生效。
- **异步操作**：注册/转移/赎回/部分 NS 变更可能是异步的；要轮询到终态，不能只看 HTTP 200。
- **部分失败**：批量 NS 变更可能部分成功；必须逐域名回读，不要用整体响应判断全部成功。
- **非幂等**：注册/续费/删除/转移不要自动重试；超时先查状态。

### 安全

- API key 是高价值资产；加密存储、最小权限、短有效期、日志脱敏、前端不可见。
- Hostinger token 可能无法只读；OpenProvider 可能无只读角色；西部代理密码是账号级。不要假设供应商侧能限制写权限。
- 本地面板默认只监听 `127.0.0.1`；开放到局域网/公网前先加认证、CSRF、HTTPS 与访问控制。
- 写操作要有角色/开关/二次确认；批量操作要有数量上限与速率上限。
- 审计日志要能回答“谁在什么时候把哪个域名的 NS 从什么改成了什么”，并保留请求 id。

### 运营与合规

- 西部明确禁止用 API 抢注过期域名、短时间重复提交注册；不要做自动抢注/高频轮询。
- 联系人/WHOIS 数据涉及个人信息；明确保留期、访问权限与删除/导出路径。
- 续费/注册涉及真实费用；P2 功能必须显示金额、期限、币种与失败对账入口。
- 域名状态异常（clientHold、RAA 验证失败、滥用投诉）可能需要人工申诉；面板只做提示，不要自动“修复”。
- 不同 TLD 的 NS 数量、锁、隐私、实名要求不同；能力矩阵要按 TLD 细化，不能只按注册商。

### 数据质量

- 缺失字段不要默认填 `active`/`false`；用 `unknown` 并在统计中单列。
- Hostinger 列表与详情字段不同；不要把列表缺 NS 当成“没有 NS”。
- OpenProvider 的 `expiration_date` 不是续费判断的主依据，优先 `renewal_date`。
- Spaceship 的 `lifecycleStatus` 官方未完整公开；用实测枚举时要允许未知值。
- Truehost 公开 API Reference 是示例规格；实际字段以账号/模块文档为准。

## 七、资料来源与核验边界

| 来源 | 用途 | 链接 |
|---|---|---|
| DomainMOD Features | 20 个注册商 API、只读导入/刷新、统计与安全能力 | https://domainmod.org/features |
| DomainMOD FAQ | 注册商列表、Freenom 移除、加密与多用户 | https://domainmod.org/docs/userguide/faq |
| DomainMOD Refreshing Domains | Live DNS 只读、刷新字段 | https://domainmod.org/docs/userguide/refreshing-domains/ |
| DomBot README | 支持注册商、NS/DNS 写、部署形态、许可 | https://github.com/aoxborrow/dombot |
| registrar-client README | 18 方法契约、各注册商能力矩阵、Spaceship NS 行为 | https://github.com/aoxborrow/registrar-client |
| Lemon Domains 首页 | 96 家集成、状态/提醒/DNS 编辑、MCP | https://lemon.domains |
| Lemon Domains Spaceship 页 | Spaceship 可改 NS 的说明 | https://lemon.domains/domain-registrars/spaceship |
| Lemon Domains Hostinger 页 | Hostinger 读取/同步与“原站改 NS”的说明 | https://lemon.domains/domain-registrars/hostinger |
| Lemon Domains OpenProvider 页 | OpenProvider 读取/同步与无只读 key 的说明 | https://lemon.domains/domain-registrars/openprovider |
| Lemon Domains Registrar Directory | 西部、Truehost 的 API 状态与阻塞原因 | https://lemon.domains/domain-registrars |
| HappyDomain README | 60+ DNS 提供商、diff/审计、AGPL | https://github.com/happyDomain/happydomain |
| Domain Locker README / 对比页 | 监控能力、无注册商 API | https://github.com/lissy93/domain-locker |
| Domain Admin README | Python + Vue3、到期/SSL 监控、MIT | https://github.com/dromara/domain-admin |
| Domain Punch Pro | Windows 桌面、注册商 API 导入范围 | https://domainpunch.com/legacy/domainpunch |
| WHMCS OpenProvider 模块 | OpenProvider 官方 WHMCS 模块 | https://developer.openprovider.com/whmcs.html |
| Spaceship WHMCS 模块（第三方） | Spaceship 的 WHMCS 注册商模块 | https://github.com/Waqasahmedwaseer/Whmcs-Spaceship-Registrar |
| Truehost Reseller API 文档 | 功能列表、旧版 WHMCS 许可要求 | https://docs.truehost.com/docs/core-services/domains/the-truehost-domain-reseller-api-documentation |
| Truehost Reseller API v1.0 | 直接 REST 端点、HMAC 认证、base URL、按域名 sync | https://docs.truehost.com/docs/help-center/reseller-panel/truehost-domains-reseller-api |
| 西部数码 WHMCS 插件 FAQ | 仅注册/续费，DNS 走 API/面板 | https://faq.west.cn/faqs/detail/700 |
| Hostinger API Tools | Hostinger WHMCS 插件面向 VPS/Cloud | https://docs.hostinger.com/api-reference/tools |
| FOSSBilling OpenProvider 扩展 | OpenProvider 模块 | https://extensions.fossbilling.org/extension/OpenProvider |
| DNSControl Provider Index | Spaceship/OpenProvider 支持，Hostinger/西部/Truehost 未列 | https://docs.dnscontrol.org/provider/index |
| dnsmgr README | 西部、Cloudflare 等 DNS 解析聚合 | https://github.com/netcccyun/dnsmgr |
| Spaceship API 文档 | 官方 API 总入口 | https://docs.spaceship.dev/ |
| 西部数码 API v2 | 代理限制、GBK、token、公共参数 | https://west.cn/CustomerCenter/doc/apiv2.html |
| 西部数码域名 API | 域名列表、NS、DNS、续费、模板 | https://west.cn/CustomerCenter/doc/domain_v2.html |
| Hostinger API Overview | 认证、90 rpm、无沙箱说明 | https://docs.hostinger.com/api-reference/overview |
| Hostinger Domains Portfolio | 域名列表/详情/NS/续费信息 | https://docs.hostinger.com/api-reference/endpoints/domains/portfolio.md |
| OpenProvider Developer Portal | v1、认证、能力 | https://developer.openprovider.com |
| OpenProvider v1beta 停用说明 | 2026-09 起不再接受新接入，2027-06-30 关闭 | https://docs.openprovider.com/ |
| OpenProvider Sandbox | 沙箱环境（旧帮助页仍写 `/v1beta`） | https://openprovider.help/books/api-integrations/page/sandbox-testing-environment |
| OpenProvider API limits | 相同调用、登录、失败登录等限流 | https://openprovider.help/books/api-integrations/page/what-are-openprovider-api-calls-limits |
| Truehost API Reference | 示例 OpenAPI（`Truehost Domains API (sample)`） | https://docs.truehost.com/api-reference/domains |

### 核验边界

- 本轮**没有使用真实账号调用**五家生产 API；限流、字段、错误码以官方文档与现有脚本/第三方集成为依据，接入前需用测试账号复核。
- Hostinger 的 auto-renew 字段未在 OpenAPI 中出现；是否可通过其他端点读取，需实测。
- OpenProvider 的限流来自官方帮助页（不是 Swagger）；“无只读 key”来自官方文档未描述 scope 与第三方集成页，接入时需用真实账号确认。
- Truehost 的公开 API Reference 是示例规格；Reseller API v1.0 的实际请求/响应仍需以测试账号和官方支持确认为准；WHMCS 准入条件在两份官方文档中不一致。
- Lemon Domains 的写能力以 Spaceship 页面明确说明为准；Hostinger/OpenProvider 页面只列读取/同步，未宣称可改 NS。
- DomainMOD、Domain Admin、Domain Locker、DomBot、HappyDomain 的能力来自项目文档，未做五家真实数据规模的压力测试。
- 价格、套餐、限流等时效信息以 2026-12-14 访问到的页面为准；后续可能变化。

## 八、一句话建议

如果“五家 + 改 NS + 状态统计 + 自托管”是硬需求，**不要继续找现成工具，直接自建一个薄的注册商操作面板**；把 DomainMOD/Domain Admin 留给监控、HappyDomain/DNSControl 留给 DNS 记录、WHMCS 留给 reseller 计费，各自做擅长的事。
