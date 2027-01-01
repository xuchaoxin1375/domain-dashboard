## domain-dashboard

本地单用户域名控制台，用 Cloudflare-inspired 面板统一管理多家注册商的域名资产、状态与 **NS(Name Server, 域名服务器) 委派变更**。

当前版本已完成 Phase 0 的本地可验收链路，并接入 **Spaceship、Hostinger、OpenProvider、NameSilo、Ultahost、Dynadot 真实 API** 与 **Wix 真实接入**：Spaceship、Hostinger、OpenProvider、NameSilo、Ultahost 账号测试、域名同步、列表/详情/导出使用真实数据；Ultahost 官方 API 不返回当前名称服务器与转移锁、NS 写后无法回读，且直连可能触发 Cloudflare 挑战（需配置 `ULTAHOST_PROXY`），界面与文档明确提示未知结果与限制（详见 [SPEC-0012](docs/specs/0012-ultahost-live.md) 与 [API 接入状态](docs/provider-api-notes.md)）。Dynadot 已按官方 RESTful v2 文档完成只读同步与 NS 写入/回读接入（API Key + API Secret、Bearer + X-Signature、`status=all` 分页列表、写后回读）；**当前无真实账号，未做真实 API 验证**（详见 [SPEC-0041](docs/specs/0041-dynadot-live.md)）。Wix 已通过账号级 Premium Assets V2 自动发现账号下购买的域名并同步到期、自动续费、隐私与注册商有效性（实测 10 个已购域名，详见 [SPEC-0035](docs/specs/0035-wix-premium-assets.md)）；`registered-domains` 的 `GET` 回读仍因 Wix 平台权限映射返回 403，NS 写入 `PATCH` 已用真实域名验证成功并生效、回读仍不可用（写入请求未报错而无法回读时按“推测成功”记录，可用详情注册局参考核对；见 [SPEC-0011](docs/specs/0011-wix-live.md)、[SPEC-0035](docs/specs/0035-wix-premium-assets.md) 与 [API 接入状态](docs/provider-api-notes.md)）。七家注册商的 NS 变更走同一适配器；账号配置统一由配置目录 CSV 管理并在“账号配置”弹窗编辑，所有账号按可写处理；真实注册商写入路径已实现，但尚未用真实域名做变更测试（Wix 除外）。

### 开发指导

- 项目入口与硬门禁：[AGENTS.md](AGENTS.md)（开工必读、高频一致性红线、参考实现地图、修改前/交付前检查）
- 设计令牌、组件与交互偏好：[DESIGN.md](DESIGN.md)
- 表格设计与组件复用：[前端表格设计与开发规范](docs/design/frontend-table-design.md)、[可复用表格组件](apps/web/src/components/table/README.md)
- 架构、规格与运维：[架构设计](docs/architecture.md)、[Spec 开发规范](docs/specs/README.md)、[运行手册](docs/runbook.md)
- 路线图与阶段待办：[路线图](docs/roadmap.md)

### 快速开始

前提：Node.js `24.x`、pnpm `12.x`（仓库固定 `pnpm@12.4.1`）；命令都在仓库根目录执行。用 `node -v` 与 `pnpm -v` 确认版本；未安装 pnpm 时先执行 `npm i -g pnpm@12`。Windows 11 + PowerShell 已实测，macOS/Linux 预期可用但尚未实测。SQLite 随依赖内置，Windows/macOS/Linux 的 x64/arm64 使用预编译产物，不需要单独安装数据库或 Docker；完整依赖、端口与网络要求见 [前提与依赖](docs/runbook.md#前提与依赖)。

```shell
pnpm install
pnpm start
```

打开 <http://127.0.0.1:8765/>。默认 `DD_AUTH_MODE=off`，只监听回环地址，打开即进入，不需要创建密码；需要密码登录时在 `.env` 或环境变量中设置 `DD_AUTH_MODE=password`，局域网等其他运行模式见[运行模式与切换](#运行模式与切换)。开发模式使用 `pnpm dev`（前端 watch + 服务端 watch，页面同样在 `8765`），完整检查使用 `pnpm check`；按 `Ctrl+C` 停止。

跨平台部署与运维（预检、安装构建、启动、备份恢复、更新）可用 `pnpm ops --help`，说明见 [部署与运维脚本](docs/runbook.md#部署与运维脚本)。Windows 普通用户便携包可用 `pnpm package:windows` 生成（内置 Node 运行时）；目标机器已有 Node 24.x 时用 `node scripts/package-windows.mjs --runtime system` 生成精简版，说明与验收范围见 [Windows 普通用户分发包设计](docs/design/windows-package.md)。Windows 独立桌面窗口应用可用 `pnpm package:electron` 生成 NSIS 每用户安装器（单个 `setup.exe`，共用 `%LOCALAPPDATA%\domain-dashboard` 数据与配置；首次需先执行 `node apps/desktop/node_modules/electron/install.js` 下载 Electron 运行时，镜像变量见 runbook），说明见 [Electron Windows 桌面应用设计](docs/design/electron-desktop.md)。

默认端口 `8765` 被占用时会自动尝试后续端口（最多 20 个），实际端口记录在 `data/runtime-port.json` 并通过日志与 `pnpm ops status` 显示；设置 `DD_PORT_AUTO=0` 可禁用自动退避。详见 [端口自动退避与单实例运行控制](docs/design/port-auto-fallback.md)。

运行时数据写入根目录 `data/`（不进入版本库）。配置示例见 [.env.example](.env.example)；启动、配置、备份与排障见 [启动、配置与数据运维](docs/runbook.md)。

### 运行模式与切换

应用内置默认与当前部署默认都是**仅本机免密**（`127.0.0.1:8765`、`DD_AUTH_MODE=off`）；局域网与密码登录按需开启。持久切换在停止服务后修改仓库根 `.env`，再用 `pnpm start` 或 `pnpm ops start` 重启；临时切换使用命令行选项，不改写 `.env`。优先级为命令行 > 进程环境变量 > `.env`。

| 运行模式 | `.env` 关键配置 | 监听地址 | 认证 |
| --- | --- | --- | --- |
| 仅本机免密（默认） | `HOST=127.0.0.1`、`DD_AUTH_MODE=off`（两者均可省略），不设置 `DD_LAN_ACCESS` | `127.0.0.1` | 免密 |
| 仅本机密码 | `HOST=127.0.0.1`、`DD_AUTH_MODE=password`，不设置 `DD_LAN_ACCESS` | `127.0.0.1` | 首次设密或登录 |
| 局域网 | `DD_LAN_ACCESS=1`，不设置回环 `HOST` 与 `DD_AUTH_MODE=off` | `0.0.0.0` | 自动 `password`，首次设密仅限服务器本机 |
| 固定局域网 IP | `HOST=<局域网 IP>`、`DD_AUTH_MODE=password`，不设置 `DD_LAN_ACCESS` | 仅该 IP（必须属于本机当前接口） | `password`，仅适用于已设密且地址稳定的实例 |

- 恢复仅本机时同时移除 `DD_LAN_ACCESS` 并设置 `HOST=127.0.0.1`，需要免密再加 `DD_AUTH_MODE=off` 或删除该行；只改其中一项会启动失败。
- 仅本机密码与免密之间只切换 `DD_AUTH_MODE`；密码哈希跨模式保留。
- 已有实例需要直接替换时用 `pnpm ops restart --lan --port 8765`：先校验运行记录、健康身份与实例锁一致，再停止当前实例并按本次选项前台启动；不传选项时保持当前实例的监听地址、端口与认证模式。长期局域网访问优先用 `--lan` / `DD_LAN_ACCESS=1` 绑定 `0.0.0.0`；固定 `--host` / `HOST` 必须属于本机当前接口，只用于地址稳定的实例，内网 IP 变更后旧地址不可用，需要按 [SPEC-0014](docs/design/lan-host-stability.md) 的恢复流程重启。
- 完整切换步骤、固定 IP 前置条件、冲突规则与排障见 [runbook 的运行模式与切换](docs/runbook.md#运行模式与切换) 与 [局域网访问](docs/runbook.md#局域网访问)。

### 局域网访问

默认只监听 `127.0.0.1`。需要从同一局域网的手机或电脑访问时，有两种方式：只想本次启动生效可用下面的命令行选项；长期启用推荐用根目录 `.env` 持久化（模式对照见上一节）。

临时用命令行选项启动（不改写 `.env`）：

```shell
pnpm start -- --lan
```

```shell
pnpm ops start --lan --port 9000
```

已有实例需要直接切换时，用 `pnpm ops restart` 一条命令完成校验、停止与重启：

```shell
pnpm ops restart --lan --port 8765
```

优先级为命令行 > 进程环境变量 > `.env`：`--lan` 覆盖 `.env`/环境变量中的 `HOST=127.0.0.1` 与 `DD_AUTH_MODE=off`，绑定 `0.0.0.0` 并强制 `password` 认证；`--host <地址>` 指定监听地址，非回环地址同样强制 `password`；`--port <端口>` 指定首选端口（`1-65535` 整数）。用 `node apps/server/dist/index.js --help`（或 `pnpm run start -- --help`）或 `pnpm ops --help` 查看选项；冲突或非法参数以用法错误退出 `2`。

用 `.env` 持久化配置：

1. 停止已有实例。
2. 如果还没有 `.env`，复制模板：PowerShell 执行 `Copy-Item .env.example .env`，bash/zsh 执行 `cp .env.example .env`；已有则直接编辑。
3. 注释掉 `HOST=127.0.0.1`，取消注释 `DD_LAN_ACCESS=1`，并确保没有设置 `DD_AUTH_MODE=off`。
4. 执行 `pnpm start`。
5. 在**服务器本机**打开 <http://127.0.0.1:8765/> 完成首次设密（已设过密码则登录）；其他设备打开 `http://<服务器局域网 IP>:8765/`。

不想创建 `.env` 时，也可以只为当前终端会话设置环境变量。PowerShell：

```powershell
Remove-Item Env:DD_AUTH_MODE -ErrorAction SilentlyContinue
$env:DD_LAN_ACCESS = "1"
pnpm start
```

bash/zsh：

```bash
unset DD_AUTH_MODE
export DD_LAN_ACCESS=1
pnpm start
```

`DD_LAN_ACCESS=1` 会绑定 `0.0.0.0`；只有未显式设置 `DD_AUTH_MODE` 时才自动切换到密码模式，显式设置 `off` 会导致启动失败。首次设密只允许从回环地址完成；不要用固定 `HOST=<局域网 IP>` 或 `--host <局域网 IP>` 做首次启动，该用法只适用于已经设置密码且地址稳定的实例。固定 IP 不属于本机当前接口时启动/预检会直接失败并列出当前本机 IPv4；内网 IP 意外变更后，旧实例由 `pnpm ops status` 报 `host_changed`，确认无运行中任务后用 `pnpm ops restart --lan --force` 恢复为 `0.0.0.0`。其他成员访问地址稳定建议在路由器配置 DHCP 保留或使用主机名，详见 [SPEC-0014](docs/design/lan-host-stability.md)。

- 其他设备连不上时，先确认防火墙允许 TCP 8765 且只限本地子网；完整规则和排障步骤见 [runbook 的故障排查](docs/runbook.md#故障排查)。
- 局域网模式使用 HTTP，密码和会话在传输中不加密。只在可信局域网使用，不要做端口转发或暴露到公网。
- 恢复仅本机：停止服务，注释或删除 `DD_LAN_ACCESS` 并设置 `HOST=127.0.0.1` 后重启（需要免密时把 `DD_AUTH_MODE` 设为 `off` 或删除该行）；命令行启动时去掉 `--lan` 与非回环 `--host`。

### 已实现

- 默认免密本地访问；可选密码模式（scrypt 哈希、HttpOnly 会话 Cookie、登录限流）与局域网访问（`DD_LAN_ACCESS=1`，或本次启动的 `--lan`/`--host`/`--port` 命令行覆盖，优先级命令行 > 环境变量 > `.env`；未显式设置认证模式时自动切换密码，首次设密限本机）。两种模式都保留 CSRF 校验。
- Mock 数据默认关闭：正式启动不再自动写入种子 Mock 账号或演示域名；Electron 强制关闭 Mock。账号页不再提供手动创建/测试 Mock 账号的入口，已有 Mock 数据保留展示与移除能力，并可用 `pnpm ops cleanup-mock` 预览并备份后清理。凭据 AES-256-GCM 加密保存，前端不可见。
- Spaceship 真实接入：API Key/Secret 连接测试、分页同步全部域名、账号级手动同步、状态/到期/NS/锁定/隐私映射。
- Hostinger 真实接入：单个 API Token、域名列表 + 活跃域名详情同步、状态/到期/NS/锁定/隐私映射；NS 写入最多 4 个。
- OpenProvider 真实接入：用户名/密码或 API Token 两种凭据；用户名/密码自动换 48 小时 token 并在进程内缓存；同步全部域名、状态/到期/自动续费/NS/锁定/隐私；NS 变更通过 `PUT /v1/domains/{id}` 写入 `name_servers`，写入后回读；授权码不入库、不展示。
- NameSilo 真实接入：单个 API Key（`apibatch` 批次端点、GET 查询参数）；分页拉取列表并逐域名补全详情，状态/到期/NS/锁定/隐私/自动续费/注册日期映射完整；全部 NameSilo 请求（同步列表/详情、账单、写入与回读）共用进程级 `namesilo:ip` 队列，首个请求不额外等待，之后按请求开始时间默认 1000ms 间隔节流（每 IP 每秒最多 1 次，`NAMESILO_DETAIL_DELAY_MS` 可覆盖）；NS 变更通过 `changeNameServers` 写入 `ns1..ns13`（应用层仍限制 2–6 个），写入后回读。
- NameSilo 账单查询（只读）：live NameSilo 账号行提供“账单”入口，弹窗显示 USD 余额、历史订单列表与选中订单明细；服务端只调用 `/apibatch` 的 `getAccountBalance`、`listOrders`、`orderDetails`，与同步/写入共用进程级每 IP 节流且不自动重试，响应 `Cache-Control: no-store`，账单结果不写 SQLite、日志或浏览器持久化存储；详见 [NameSilo 账单查询设计](docs/design/namesilo-billing.md)。
- Wix 真实接入：账号级 API Key 通过 Premium Assets V2 自动发现账号下购买的域名，分页读取并同步到期日、自动续费（按域名判断是否已知）、隐私、注册商有效性、DNSSEC/保险购买项、赎回期/可续期区间与账期；`wix.csv` 不再要求 `domains` 列（存量清单保留但不参与同步）；当前不返回注册商委派 NS 与转移锁（显示未知），NS 变更仅支持恰好 2 个，`PATCH` 已用真实域名验证成功并生效但 `GET` 回读仍因 Wix 平台内部权限返回 403（写入请求未报错而无法回读时按“推测成功”记录，可用详情注册局参考核对）；真实只读同步以 Premium Assets 为准；本轮不接入 DNS 记录/传播界面（详见 [Wix 账号域名资产自动发现与到期续费接入](docs/design/wix-premium-assets.md) 与 [SPEC-0035](docs/specs/0035-wix-premium-assets.md)）。
- Ultahost 真实接入：账号页以单个 API Key（`x-api-key`）连接，`ultahost.csv` 支持 `account,password,api_key`（`password` 忽略，预览掩码）；分页 `get_domains` + 逐域名 `get_domain`（列表/详情/资料刷新/写入按 API Key 共享 1000ms 请求开始间隔）同步状态、注册/到期/续费日期、自动续费（`donotrenew`）与隐私（`idprotection`），列表/详情/导出使用真实字段；官方 API 不返回当前名称服务器与转移锁，界面显示未知/`—` 并带限制说明，`locked`/`nameservers`/`ns_provider` 导出留空，统计不把未知锁定计入未锁；NS 变更支持 2–5 个，预览提示当前 NS 未知，写入请求未报错但因无回读接口时将操作项标记为“推测成功”（`presumed_success`，保留 `errorCode=READBACK_UNVERIFIED`）；HTTP/业务成功时校验响应 `domainid` 与 `ns1..ns5` 回显与目标一致，匹配时提示 API 已接受请求但无回读、需到 Ultahost 控制台核对（回显不作为回读），不一致时同样按“推测成功”记录并提示核对；Cloudflare 挑战通过 `ULTAHOST_PROXY`（回退 `HTTPS_PROXY`/`HTTP_PROXY`）专用代理解决，挑战错误码 `PROVIDER_EGRESS_BLOCKED` 不当作认证失败；详见 [Ultahost 真实接入](docs/design/ultahost-live.md) 与 [SPEC-0012](docs/specs/0012-ultahost-live.md)。
- Dynadot 文档接入（未用真实账号验证）：使用 API Key + API Secret（`dynadot.csv` 的 `account`/`label`、`api_key`、`api_secret`，预览掩码），RESTful v2 `Authorization: Bearer` + `X-Signature` HMAC-SHA256 签名；`GET /accounts/info` 做连接测试并只刷新 `email`/`name`；`GET /domains?status=all&page_size=100` 分页直接读取完整域名字段（不逐域名拉详情），映射状态、注册/到期日期、自动续费、隐私、转移锁与 `glue_info.nameserver_list`，按 API Key 共享 1000ms 请求开始间隔、同步 lane 并发 3；NS 变更通过 `PUT /domains/{domain}/nameservers`（应用层 2–6 个）写入后 `GET /domains/{domain}` 回读，匹配成功、非空不一致 `unknown`、空回读/回读失败按 `presumed_success`（`READBACK_UNVERIFIED`）记录；界面与文档明确提示“基于官方 Beta 文档接入，尚未用真实账号验证”，真实连接/同步/写入均未执行；详见 [Dynadot 真实接入](docs/design/dynadot-live.md) 与 [SPEC-0041](docs/specs/0041-dynadot-live.md)。
- OpenProvider 账单查询（只读）：live OpenProvider 账号行提供“账单”入口，弹窗显示按账户币种格式化的余额与预留余额，并在“交易记录 / 支付记录 / 发票”三个视图间切换分页列表（10/20/50/100，未手动切换的视图跟随设置页“列表显示”的默认列表项目数，首次默认 50）；服务端只调用 `/resellers?with_settings=true`、`/transactions`、`/payments`、`/invoices` 只读 GET（登录 token 复用既有认证），响应 `Cache-Control: no-store`，不自动重试，不调用财务写操作，账单结果不写 SQLite、日志值或浏览器持久化存储；详见 [OpenProvider 账单查询设计](docs/design/openprovider-billing.md) 与 [SPEC-0020](docs/specs/0020-default-list-page-size.md)。
- 账号资料与导出：账号表新增可选“登录名 / 注册邮箱 / 账号名称 / 外部 ID”四列（默认显示，可显隐、拖动排序、排序、搜索、调宽并持久化；空值 `—`、长值省略并保留 `title`），资料来自配置目录 CSV 白名单列（`account`/`username`/`user`/`login`/`email` 首个匹配为登录名，显式 `email`、`name`、`account_id` 分别为邮箱、名称、外部 ID；`email_password`/`password`/`address`/`phone` 等不入库）与 OpenProvider/Ultahost/Dynadot 在成功连接测试或域名同步后的只读 API 刷新（失败不影响主操作；不保存地址、电话、税号或 `uuid`/`credit` 等）；仅资料变化的 CSV 行只更新资料并保留连接状态、同步时间与错误记录；设置 → 账号配置提供默认开启的“自动从配置文件预填充缺失资料”开关，打开账号页、账号导出或域名导出前按配置 CSV 匹配补全仍为空的资料字段并记来源 `config`（浅色显示，API 刷新写入 `api` 恢复常规色；关闭后不清理已保存资料；详见 [账号资料配置预填充与来源标记设计](docs/design/account-profile-config-prefill.md) 与 [SPEC-0033](docs/specs/0033-account-profile-config-prefill.md)）；账号页工具栏提供“导出账号 XLSX”Split Button（菜单可选 CSV），导出当前筛选/排序的全部匹配账号（16 列，不受分页/已选/隐藏列影响），域名导出在 `account` 后增加 4 个账号资料列共 30 列；详见 [账号资料字段与账号列表/导出设计](docs/design/account-profile-and-export.md) 与 [SPEC-0032](docs/specs/0032-account-profile-and-export.md)。
- 2026-12-15 域名默认统计口径：默认分类“活跃账号”只排除账号认证失败（`PROVIDER_AUTH`）账号，计入非认证失败账号下的所有域名状态（含被停止解析、已过期、宽限/赎回等）；设置页“域名统计”分组提供“忽略认证失败账号”开关，默认开启，关闭后默认口径改为全部本地域名。域名页工具栏提供“活跃账号 / 账号认证失败 / 被停止解析 / 全部域名”分类下拉与全库计数；显式“账号认证失败”或“全部域名”始终可查看与导出被忽略账号；概览默认统计、侧栏域名徽标、域名列表、账号页摘要、默认导出与 NS 候选共用同一默认口径，详见 [域名默认统计口径与忽略认证失败账号设置](docs/design/domain-default-scope.md)。域名表拆分为“域名状态”与独立的“账号状态”两列：账号认证失败时，原标准状态为 `active` 的域名在域名状态列改显中性灰“数据过期”，账号状态列独立显示“认证失败”（其余为正常/需要处理/未检查）；域名状态表头 info 可查看判断标准；列表头支持“域名状态 / 账号状态 / 注册商 / 账号”多选筛选（简化 Excel 轻量版：漏斗 + 默认 320px×380px 固定高度气泡，宽度可调 280–720px 并持久化，顶部图标化操作栏为全选 + 计数/反选，下方固定搜索框与唯一滚动值清单，底栏左下角“清除筛选”、右侧“导出 N”（打开既有导出范围弹层）与“完成”；行悬停或键盘聚焦显示“仅看此项”，全选/反选只作用于当前可见选项并保留搜索外已选，勾选与批量动作即时生效，字段汇总 chips，重复 URL 参数兼容旧单值；到期列保留排序与兼容用 `expiry` URL/API 过滤、无界面筛选入口；详见 [域名列表列头多选筛选设计](docs/design/domain-column-filters.md)、[域名筛选器统一搜索与全选/反选设计](docs/design/domain-filter-search-bulk.md)、[域名筛选器固定外框与图标化操作布局设计](docs/design/filter-popover-fixed-frame.md) 与 [SPEC-0028](docs/specs/0028-domain-column-filters.md)、[SPEC-0030](docs/specs/0030-domain-filter-bulk-actions.md)、[SPEC-0031](docs/specs/0031-filter-popover-fixed-frame.md)），口径详见 [域名状态判定与显示规则](docs/design/domain-status.md)。
- 概览：五格指标带（活跃账号域名 / 被停止解析 / 账号认证失败 / 全部域名 / 静态“重复域名”KPI），KPI 与状态/到期/注册商分布按唯一域名去重统计（代表记录按非认证失败账号 → 连接正常 → 最近同步 → 账号标签/ID 稳定优先；`buckets` 全库唯一域名口径），并新增 `duplicateDomains`/`duplicateAccountIds` 全库 KPI；存在重复域名时概览与账号页同区显示可关闭的持久警告提示条（列出涉及账号与认证失败提醒），点击“更新相关账号（N）”打开同步范围弹层并仅预选相关 live 账号，不自动同步；域名列表、筛选、导出、明细、需要关注列表与账号表行内域名数保持账号域名记录口径，存在重复时域名页分类计数与列表总数可能不同并带口径说明；状态指标、需要关注、到期与注册商分布、账号健康；账号健康位于最底部，默认只显示有问题（认证失败/需要处理）或最近 7 天添加的账号且最多 6 个；顶部“正常 / 需要处理 / 未检查”三段摘要可点击按对应状态筛选全部账号，再次点击返回重点账号视图；“显示全部账号 / 收起全部账号”以带动画的下拉区域展开剩余账号并与状态筛选互斥；“查看需要处理”跳转账号页 `status=attention` 聚合筛选；存在从未同步域名的 live 账号时显示“有 N 个账号尚未同步域名”提示条与“同步新增账号域名（N）”按钮；页头“选择同步范围…”打开范围弹层（默认全选所有 live 账号，直接确认即全量刷新；搜索/条件生效时操作范围直接收窄为当前筛选结果），触发服务端同步任务并展示进度，完成后自动重读本地数据；不修改 DNS 或名称服务器；详见 [域名去重统计与重复域名 KPI 设计](docs/design/domain-dedup-stats.md) 与 [SPEC-0046](docs/specs/0046-domain-dedup-stats.md)。
- 账号：新增视图切换（卡片视图 / 表格视图）与卡片显示模式：无显式偏好时 ≤800px 默认卡片、>800px 默认表格，存储键 `domain-dashboard.accounts-view-mode.v1`；卡片密度存储键 `domain-dashboard.accounts-card-display-mode.v1`（默认简洁，详细固定 12 项业务字段并忽略列显隐）；卡片视图无顶部控制条，所有宽度通过“更多操作”弹窗的 `CardListOptions` 提供排序（按可见列生成）与卡片显示，并提供选择本页全部账号与列筛选（中/宽档行内“选择范围”菜单承载全选/取消当前筛选结果等动作，紧凑/窄屏经“更多操作”打开同一菜单）；简洁卡片“更多字段与操作”打开共享 `CardDetailPanel`（其余可见可选列 + 上次检查/最近错误/原始状态；桌面 >800px 推开式右侧抽屉、窄屏 ≤800px 模态全宽底部弹窗，底栏“复制账号 ID/编辑账号配置”，编辑先退出再打开账号配置弹窗定位账号）；卡片操作行含同步（live）、测试连接、账单（支持时）、跳过全量、编辑与移除；工具栏单行按容器宽度分档（<740px 或 ≤800px 视口仅搜索 + 更多，窄屏搜索为图标按钮 + 底部搜索弹窗，更多含条件筛选/列筛选/显示选项/选择范围/导出/视图切换区/卡片分区；740–919px 行内条件筛选/显示选项/选择范围/导出；≥920px 再加表格/卡片视图切换，宽档表格视图无“更多”、卡片视图保留“更多”），行内与更多弹窗动作互补不重复；域名与账号卡片共用 `.data-cards`/`.data-card*` 与 `.card-detail-panel`/`body.card-detail-pushed` 共享协议，`useToolbarTier` 支持阈值覆盖。2026-12-29 按 [SPEC-0057](docs/specs/0057-toolbar-more-popover.md) 更新：“更多操作”在桌面 >800px 为 360px 锚定气泡（悬停约 120ms 展开/移出约 200ms 收起、点击切换、Esc/关闭/选择回焦“更多”），≤800px 保持底部抽屉，内容/动作/分区不变。详见 [账号列表卡片视图、卡片详情与工具栏自适应设计](docs/design/account-list-card-view.md) 与 [SPEC-0051](docs/specs/0051-account-list-card-view.md)。
- 域名：新增视图切换（卡片视图 / 表格视图）：无显式偏好时 ≤800px 默认卡片、>800px 默认表格，“更多操作”弹窗内的 `ViewModeToggle` 写入 `localStorage` 键 `domain-dashboard.domains-view-mode.v1`，手动选择刷新/跨断点保持并优先于断点；卡片视图复用 `.data-card*` 模板与 `dt/dd` 键值字段（状态徽标带范围前缀，窄屏单列/宽屏响应式多列），卡片视图不显示顶部控制条，所有宽度通过工具栏“更多操作”弹窗提供排序、选择本页全部、全选当前筛选结果、简洁/详细切换、查看判断标准、列筛选抽屉（桌面宽屏 560px 居中贴底）与显示选项，分页与批量条保持；表格视图窄屏仅在 `.table-scroll` 内横滚、不吸顶，桌面表格吸顶/代理横向滚动条/右键菜单保持；切换不重置 URL 查询/筛选/排序/页码/每页/选择/显示选项且只挂载一种视图；工具栏全宽度默认单行并按 `.toolbar` 实际宽度自适应（`useToolbarTier`）：容器 `<740px` 或视口 `≤800px` 仅分类 + 搜索（>800px 内联；≤800px 搜索图标触发按钮 + `FilterBottomSheet` 搜索弹窗，自动聚焦、输入防抖更新 `q`/搜索 chip、清除聚焦输入、激活态与可访问名、Enter/完成/Esc/遮罩关闭回焦）+ 右对齐“更多”，条件筛选/列筛选（可用时）/显示选项/选择范围/按清单勾选/列表视图切换在“更多操作”弹窗；`740–919px` 行内直接显示条件筛选（带计数徽标）、显示选项与选择范围，弹窗保留列筛选/按清单勾选/列表视图区；`≥920px` 再行内显示表格视图/卡片视图切换；宽档表格视图“更多操作”保留列筛选（卡片视图可用时）/按清单勾选/直接“全选当前筛选结果（有当前筛选结果时）”快捷动作并因多动作保留“更多”（仅结果为空只剩按清单勾选时回放行内并隐藏“更多”），卡片视图保留“更多”（列筛选/排序/卡片显示/选择本页/直接筛选切换/查看判断标准/按清单勾选）；行内面板锚定并回焦对应行内按钮，浮层（`ToolbarMoreSheet`：≤800px `FilterBottomSheet` 全宽底部抽屉；>800px 360px 锚定气泡，支持悬停约 120ms 展开/移出约 200ms 收起与点击切换，Esc/关闭/选择回焦“更多”，高度自适应/超限正文内滚）与行内入口互补不重复，选中后关闭弹窗再打开对应面板/抽屉/弹窗并回焦“更多”按钮；计数在页头 meta 与弹窗摘要展示；卡片视图不显示顶部状态说明行或控制条，排序/选择本页全部/卡片简洁-详细切换/查看判断标准统一收进所有宽度的“更多操作”弹窗（窄屏表格视图使用表头入口，表格视图不出现卡片专属分区与动作）；卡片显示模式默认简洁，可切详细（写入 `localStorage` 键 `domain-dashboard.domains-card-display-mode.v1`，详细模式固定展示全部 12 项业务字段与原始状态且不受显示选项列显隐影响）；简洁卡片“更多字段与操作”打开 `CardDetailPanel`（沿用 `.filter-sheet`/`.toolbar-sheet` 样式：桌面 >800px 为非模态推开式右侧抽屉，`body.card-detail-pushed` 让 `.main` 收缩让位、无遮罩不分层且与抽屉相邻不重叠；≤800px 为模态全宽底部弹窗；不改变卡片自身高度，关闭/Esc/遮罩回焦触发按钮，“查看详情”关闭面板后打开详情抽屉）；详见 [域名列表视图切换设计](docs/design/domain-view-switch.md)、[域名卡片显示模式设计](docs/design/domain-card-display-mode.md)、[域名列表工具栏自适应露出常用操作设计](docs/design/domain-toolbar-adaptive.md) 与 [SPEC-0048](docs/specs/0048-domain-view-switch.md)/[SPEC-0049](docs/specs/0049-domain-card-display-mode.md)/[SPEC-0050](docs/specs/0050-domain-toolbar-adaptive.md)。域名页头在导出前提供贴合式账号入口组（`fieldset.split-btn` 语义分组；主按钮“账号”进入 `/accounts`，图标次按钮“账号配置”直接打开现有账号配置弹窗；无选择的“变更名称服务器”主按钮已移除，批量变更入口统一在域名列表批量条），单账号作用域条与详情抽屉账号区提供“编辑账号配置”并定位当前账号，配置变更后停留域名页并刷新账号/域名/分面/统计/详情/导入列表查询；详见 [域名列表页账号入口与上下文配置快捷设计](docs/design/domain-account-entry.md) 与 [SPEC-0052](docs/specs/0052-domain-account-entry.md)。服务端分页/筛选/排序（域名状态/账号状态/注册商/账号列表头多选筛选即时生效，到期列无界面筛选入口并保留排序与兼容 `expiry` 过滤；顶部保留全局搜索/分类/显示选项/排序与字段汇总 chips，≤800px 卡片工具栏保留字段页签筛选入口（固定高度 380px，宽度可调并持久化，页签一次只显示一个字段，底栏左下角清除筛选与右侧导出计数/完成），新增 `GET /api/v1/domains/facets` 按其他条件计数并排除当前字段）、停靠在吸底分页表尾上方的卡内批量条、详情抽屉（单击行或行内编辑按钮打开）、域名导出 Split Button（页头默认导出 XLSX，箭头菜单可选 CSV 并进入范围弹层；批量条默认导出已选 XLSX，菜单可直接导出已选 CSV）；2026-12-24 双筛选入口高标准：域名页保留 Excel 列头值筛为普通标准默认层，工具栏新增“条件筛选”（560px 通用 Cloudflare 条件面板，6 字段：域名文本/域名状态/账号状态/注册商/账号/到期时间，草稿/应用分离、AND/OR、最多 5 条至少 1 行）；两层按 AND 叠加，统一 chips/清除与同字段重叠说明；URL/API 增加重复 `condition=field:operator:value` 与可选 `match=any`，列表/分面/统计/筛选导出/仅看已选共享两层语义；域名页“更多操作”弹窗内提供“条件筛选”与“列筛选”两个互斥入口（≤800px 或卡片视图）；通用条件模型与组件由账号页与域名页共用，三档标准套餐见 skills，详见 [域名列表双筛选入口与可复用筛选原语设计](docs/design/dual-filter-entry.md) 与 [SPEC-0036](docs/specs/0036-dual-filter-entry.md)。到期时间、名称服务器、转移锁三列对 API 缺失、未知或账号 API 不可用的兜底对象显示浅色注册局参考兜底（`--c-text-3` 区分非 API 返回，`title`/可访问名与窄屏卡片注明“注册局参考”、来源及上次查询时间；点击行进入详情对比并手动刷新）；`GET /api/v1/domains` 只读 SQLite 长期快照（`registry_domain_cache`，旧 `registry_nameserver_cache` 回退为部分快照），当前页无快照的兜底对象由 `POST /api/v1/domains/registry-snapshots` 按需补齐一次，缓存不设 TTL、不自动刷新，详见 [注册局基本信息兜底与对比设计](docs/design/registry-domain-fallback.md) 与 [SPEC-0043](docs/specs/0043-registry-domain-fallback.md)。支持按清单勾选（粘贴或导入 .txt/.csv/.tsv/.conf 等文本文件，不限制后缀；文件按首列提取，默认清理并可预览清理前后）始终匹配本地全部域名，不受当前分类、搜索或筛选影响；应用后清除当前分类/搜索/筛选并切到“全部域名”进入「仅看已选」，跨页查看全部已选项并直接导出已选 XLSX/CSV。域名表勾选范围包含全部账号域名，可参与注册局查询、导出与批量名称服务器变更。域名表“最后同步”列显示相对时间与精确同步时间（悬停显示完整时间），支持按最后同步排序并在显示选项中隐藏或调整顺序。XLSX 使用日期/布尔/数值原生单元格、加粗冻结表头与自动筛选；CSV/XLSX 固定 30 列，在 `account` 后依次插入账号资料列 `account_login`、`account_email`、`account_name`、`account_external_id`，并保留停用原因、EPP 状态、验证状态、注册日期、是否溢价、隐私级别、NS 提供商与 `is_expired`、`days_until_expiry`、`problems`、`exported_at` 派生字段，不支持的注册商/空资料留空；导出接口与验收见 [SPEC-0002](docs/specs/0002-domain-export-formats.md)、[SPEC-0003](docs/specs/0003-domain-export-detail-fields.md) 与 [SPEC-0032](docs/specs/0032-account-profile-and-export.md)。
- 注册局查询：侧边栏“操作 → 注册局查询”打开独立工具页 `/whois`（RDAP 优先、WHOIS 回退），提供单域名深查、批量查询与查询历史；界面名称由“WHOIS 查询”调整为“注册局查询”，路由与导出文件名前缀保持兼容。单域名查询展示注册局、经销商、注册商联系方式、注册/更新/到期/删除时间、转移锁、EPP 状态及说明、名称服务器与 IP、DNSSEC 状态与 DS 记录、WHOIS/RDAP 服务器、查询尝试路径与原始响应折叠；批量查询支持域名页勾选预填或多行粘贴（最多 500 个）、进度与并发状态（并发上限、运行中/排队数量、当前查询域名与各自已用时间、空闲槽位、整体进度与总耗时）、结果表 Excel 轻量版筛选（工具栏域名/注册商搜索 + 状态/来源列头漏斗/锚定值筛气泡/窄屏底部抽屉/生效 chips/清除，字段内 OR/字段间 AND/与搜索 AND，含 7 状态与来源计数，不在工具栏平铺状态/来源下拉）、本地分页与共享吸底表尾/表尾顶部代理横向滚动条（隐藏原生横滚条）、行选择与卡内批量条（工具栏“选择范围”菜单的全选/取消当前筛选结果、反选本页/反选当前筛选结果/仅选当前筛选结果，批量条显示筛选内/外与可重试数量）、显示选项（列显隐/顺序/列宽）、行详情抽屉、失败/超时全量或重试所选、导出全部 CSV 或导出所选 CSV。并发数在设置页“注册局查询”分组全局配置（`whois.concurrency`，`1–32`，默认 2），新建批量任务时读取并固化，运行中任务与重试沿用创建时的并发数。查询历史保存在本地 SQLite（结构化公开结果与尝试路径，不含原始响应与完整联系人），支持分页列表、任务 ID/域名搜索、状态筛选、跨页选择当前筛选结果（工具栏“选择范围”菜单，>500 条禁用删除所选并显示原因）、详情（复用结果面板/显示选项/行详情抽屉，支持导出所选 CSV）、历史全部/所选 CSV 导出、回填域名到批量查询、删除单条/所选/清理全部；服务重启后历史保留，运行中任务标记为“已中断”并为未完成项写明原因，查询历史默认保留不自动清理。域名详情抽屉内仍可按需查询当前域名并支持手动刷新，也可跳转工具页；详情抽屉展示 API 与注册局逐字段对比和完整公开字段，兜底对象无本地快照时自动查询一次，已有长期快照（`registry_domain_cache`，含旧 `registry_nameserver_cache` 部分快照）直接展示并跳过自动查询，手动“刷新注册局数据”才强制刷新（确定性结果写入完整公开快照，不含 `raw`、失败不覆盖旧值并短冷却）；列表到期、名称服务器、转移锁三列按快照浅色兜底。结果标明 RDAP 优先或 WHOIS 回退来源，仅将明确的注册局未注册结论显示为“未注册”，空响应、超时与 TLD 无服务不会误报为未注册。单域名查询结果与服务端结果缓存（1 小时、最多 1000 条）与当前/最近一次内存任务仍在内存，查询历史持久化到 `whois_jobs` / `whois_job_items`，工具页查询不写域名快照；结果表筛选、分页、选择作用域与所选重试/导出契约详见 [注册局查询结果表规范升级设计](docs/design/whois-result-table-standards.md) 与 [SPEC-0047](docs/specs/0047-whois-result-table-standards.md)；详见 [域名注册局 WHOIS/RDAP 查询设计](docs/design/whois-lookup.md)、[注册局查询并发状态与查询历史设计](docs/design/whois-history-concurrency.md) 与 [注册局基本信息兜底与对比设计](docs/design/registry-domain-fallback.md)。
- 本地未收录域名的注册局参考：域名页主列表搜索结果为 0 且已应用搜索词像单个域名时，空态说明“本地未收录不代表域名未注册”，先按本地 `POST /api/v1/domains/match` 核对：本地已收录（被当前搜索/分类/筛选隐藏）只提示并打开既有本地详情，本地未收录或核对失败才提供按需“查询注册局参考”。仅用户点击后调用 `POST /api/v1/whois/lookup`（复用进程内 1 小时缓存，“重新查询”传 `refresh:true`），结果卡复用公开字段但不内联 `raw`，只有明确 `not_registered` 显示“注册局返回未注册”，失败/超时/无效不误报；不写 `domains`、快照、查询历史或任何数据库表，结果只在本页展示，可跳转 `/whois?domain=...` 预填单查且不自动查询。详见 [本地未收录域名的注册局参考设计](docs/design/unlisted-domain-registry-reference.md) 与 [SPEC-0044](docs/specs/0044-unlisted-domain-registry-reference.md)。
- 域名列表快捷操作与搜索规范化：域名表每行操作列保持共享 76px 粘右与可见表头“操作”，每行仅保留单个 32px“⋯”操作按钮（`aria-label="操作 {域名}"`、`title="操作"`、`aria-haspopup="menu"`）；悬停或键盘聚焦域名文字时，在域名右侧弹出 248px 经典毛玻璃圆角带箭头纵向气泡（材质按 SPEC-0061，顶部提示“点击打开详情，编辑名称服务器”，下方按“复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名”五项图标文字操作（仅在提示行与操作列表之间保留一条分隔线，操作行之间不画分隔线，按钮不加边框），右侧放不下翻到左侧，两侧均不足回退下方/上方并夹取视口），纯悬停/临时展示（移出、失焦、点外、Esc 或选择后关闭，单击域名仍打开详情抽屉）；操作按钮悬停不自动展开，点击、键盘聚焦/Enter/Space、方向键或触屏点按临时展开同一气泡；卡片头部保留“复制域名、打开网站、编辑”三个直接图标，详细/简洁卡片面板、右键菜单（共用同一五项动作、顺序与禁用原因）与详情抽屉标题栏同步打开网站；打开网站固定 `https://<域名>/` 并在新标签/Electron 系统浏览器打开，非法域名禁用并说明原因；复制统一使用共享剪贴板工具（Clipboard API 优先，非安全上下文的局域网 HTTP 回退 `execCommand`）并保留“已复制/复制失败”Toast；不改变点击行/域名打开详情抽屉与列宽偏好。顶层搜索 `q` 与条件筛选 `domain` 文本共用共享规范化（`https://www.baidu.com/path` → `baidu.com`，普通关键词、`www.com`、大小写与非法输入按既有含义处理），服务端同时匹配 `name`/`unicodeName` 且 `%`/`_` 按字面处理，列表/分面/统计/筛选导出/仅看已选一致；URL 保留原始输入，搜索 chips、窄屏搜索预览、空态、条件行提示与条件 chips 清晰展示有效词与来源。详见 [域名列表快捷操作与悬停气泡设计](docs/design/domain-quick-actions.md)、[SPEC-0053](docs/specs/0053-domain-quick-actions.md)、[域名搜索词与条件筛选输入规范化设计](docs/design/domain-search-normalization.md) 与 [SPEC-0054](docs/specs/0054-domain-search-normalization.md)。
- 域名列表批量变更名称服务器：移除独立页面 `/nameservers/change`、侧栏“名称服务器变更”入口与域名页头“变更名称服务器”主按钮，旧地址重定向 `/domains`；在域名列表通过复选框、本页全选、工具栏“选择范围”菜单（反选本页/反选当前筛选结果/全选或仅选当前筛选结果）、按清单勾选或行右键/悬停气泡勾选域名后，从批量条“变更名称服务器”打开共享 `Dialog` 两步弹窗（目标名称服务器 → 确认执行计划）。动作范围恒为全部已选域名（含跨页/筛选外，批量条显示当前筛选内/外已选数量），计划与创建批次请求使用同一 `domainIds`；超过 500 个显示阻断并禁用生成计划；缺失详情按需查询补齐。目标 NS 校验、仅全 Mock 显示的示例预设、live 说明、风险与 DNSSEC 额外必选确认、对比表、确认勾选、幂等创建与批次详情跳转沿用既有逻辑；桌面头尾固定正文滚动，`<=640px` 全屏并让底部按钮纵向铺满不截断，关闭后保留列表选择并回焦批量条按钮。批次历史/详情“新建变更/发起新的变更”跳 `/domains`；“重试未成功项（N）”按失败/未知/未执行顺序取前 500 个 ID 通过一次性路由 state 预选并自动打开弹窗，消费后清空，刷新不重复触发。详见 [域名列表批量变更名称服务器弹窗设计](docs/design/domain-bulk-nameserver-change.md) 与 [SPEC-0055](docs/specs/0055-domain-bulk-nameserver-change.md)。
- 表格选择作用域与当前筛选结果跨页选择（2026-12-29，[SPEC-0056](docs/specs/0056-table-selection-scope.md)）：四张主数据表与域名/账号卡片入口采用显式作用域——表头与卡片本页动作只切换当前页并带数量文案；当前筛选结果（当前搜索/筛选/分类与默认统计口径下的全部页，不受分页、排序与“仅看已选”视图影响）通过工具栏常驻共享“选择范围”菜单主动选择（未选中条目也可打开；域名/账号页与“显示选项”同档，中/宽档行内、紧凑/窄屏在“更多操作”，注册局结果/历史工具栏行内；含全选/取消当前筛选结果、反选本页、反选当前筛选结果，存在筛选外已选时提供“仅选当前筛选结果（M）”）；批量条摘要显示当前筛选内/外已选数量，服务端分页表通过只读 `GET /api/v1/domains/selection` 与 `GET /api/v1/whois/history/selection` 获取快照（失败或筛选变化时保留原选择并丢弃过期响应），选择保持精确、超限动作禁用并显示原因（域名注册局查询/变更名称服务器 500、账号批量 200、注册局历史删除 500；导出已选不设额外条数上限）；不新增设置项，不改变同步范围弹层、列头筛选值清单、按清单勾选与导出弹窗语义。详见 [表格选择作用域与当前筛选结果跨页选择设计](docs/design/table-selection-scope.md)。
- 表格批量勾选在当前标签页持久化（2026-12-30，[SPEC-0059](docs/specs/0059-table-selection-persistence.md)）：四张主表（域名、账号、注册局查询结果、注册局查询历史）与域名/账号卡片视图仅将稳定 ID 以版本化键写入当前标签页 `sessionStorage`（域名 `domain-dashboard.domains-selection.v1`、账号 `domain-dashboard.accounts-selection.v1`、历史 `domain-dashboard.whois-history-selection.v1`、查询结果按 `jobKey` 隔离 `domain-dashboard.whois-result-selection.v1:<jobKey>`），刷新、前进后退或同标签页切页再回来恢复已选，关闭标签页清空；不写 `localStorage`、URL 或服务端，不持久化“仅看已选”与弹窗内临时选择。恢复时账号列表在加载成功后按完整账号列表裁剪、查询结果在任务非运行中按全部结果裁剪，域名与查询历史通过只读 `POST /api/v1/domains/selection/resolve`（返回存在域名条目与本地注册局摘要并一次补齐已选详情，2000+ 已选不产生逐条详情请求）与 `POST /api/v1/whois/history/selection/resolve` 裁剪确认不存在的对象，全部失效自动清空并移除键；解析失败保留选择并显示可重试状态与禁用原因。选择作用域、筛选内/外计数、动作上限与既有成功清空规则不变。详见 [表格批量勾选在当前标签页持久化设计](docs/design/table-selection-persistence.md)。
- 手机端批量操作浮条紧凑化与按需动作菜单（2026-12-30，[SPEC-0060](docs/specs/0060-mobile-bulk-action-dock.md)）：视口 ≤800px 时域名、账号、注册局查询结果与注册局查询历史四条批量浮条（含域名/账号卡片视图）默认收起为紧凑摘要（已选计数与筛选内外/恢复/忙碌状态可换行、不截断省略）和单个 44px“操作”按钮，不再多行铺开全部动作按钮，不默认展开抽屉或弹窗；点击“操作”通过共享 `AnchoredPopover` 在浮条上方按需展开非模态动作菜单（顶部摘要 + 当前表全部动作，域名导出 XLSX/CSV 与账号刷新/强制刷新拆为独立项），禁用与超限项保留可聚焦与可见原因且点击不执行，支持方向键/Home/End、Esc/点外/失焦关闭、选择后回焦并执行原动作、弹窗类动作关闭菜单后再打开既有弹窗；跨 800px 断点或浮条卸载自动关闭。桌面 >800px 保持横向按钮/拆分按钮与 `ActionLimitButton` 气泡不变；历史页补齐吸底表尾高度测量使页面级批量条停在表尾上方；动作集合、数量、选择作用域、上限与成功清空规则及表尾/Toast 避让不变。详见 [手机端批量操作浮条紧凑化与按需动作菜单设计](docs/design/mobile-bulk-action-dock.md)。
- 二级菜单与锚定浮层毛玻璃（2026-12-30，[SPEC-0061](docs/specs/0061-secondary-popup-glass.md)）：把批量浮条的经典四层毛玻璃扩展到全部非模态二级菜单/锚定浮层，并统一为**唯一玻璃拟态（Glassmorphism）定义**——`.glass-panel, .glass-panel-arrow, .glass-dock` 共用同一配方：透明底色叠加 58%→36%→24% 主题 `surface` 渐变填充、顶部径向高光 `radial-gradient(70% 50% at 12% 0%, rgba(255,255,255,0.55) 0%, transparent 70%)` 与底部白色高光、`backdrop-filter: blur(16px) saturate(160%)`、1px 白色亮边 `rgba(255,255,255,0.533)`（深色主题 0.18）与双层柔影 `0 26px 52px -24px rgba(5,10,20,0.55), 0 3px 10px rgba(5,10,20,0.18)`，无颗粒、无主题色 tint，不按浮条/菜单/区域分档；按用户要求面板与批量浮条采用一致样式。`.popover-panel` 与 `.popover-arrow`（批量操作菜单、选择范围菜单、行快捷操作气泡、禁用原因气泡、工具栏“更多操作”、显示选项/条件筛选/列头筛选气泡）、`.row-context-menu`、`.split-btn-menu` 与 `.row-menu-panel` 只挂 `.glass-panel`/`.glass-panel-arrow`，不再各自写背景/边框/阴影/模糊；全仓移除预设外模糊（`.dev-panel` 的 `blur(8px)` 已删除）。**可读性最终解释权归用户**：agent/skills 仅做初步检查并记录对比度/截图风险，最终以用户验收为准，不反复用保守不透明度覆盖用户决定；无 `backdrop-filter`、`prefers-reduced-transparency: reduce` 或 `prefers-contrast: more` 时由预设类统一回退不透明实色并移除模糊/背景图（高对比加强边框）；模态弹窗、抽屉、底部抽屉与 Toast 保持实色；`SplitButton` 菜单与列头筛选导出/操作说明桌面 portal 到 `body` 挂 `.glass-panel`（窄屏留在底部抽屉内），避免嵌套模糊失效；定位/翻转/焦点/键盘/关闭与动作语义不变。详见 [二级菜单与锚定浮层毛玻璃材质设计](docs/design/glass-secondary-popups.md)。
- 面板主题切换（2026-12-30，[SPEC-0062](docs/specs/0062-theme-switching.md)、[SPEC-0063](docs/specs/0063-theme-switch-reveal.md)）：顶栏右侧新增主题图标按钮，点击通过共享 `AnchoredPopover` 展开 `role="menu"`“外观主题”菜单，提供“跟随系统 / 浅色 / 深色”三个 `menuitemradio`（当前项勾选 + `aria-checked`、菜单头显示当前生效色、方向键/Home/End、Esc 与选择回焦触发按钮、点外/失焦不抢焦点）。未选择时默认 `system` 跟随 `prefers-color-scheme` 实时切换，手动选择写入本机 `localStorage` 键 `domain-dashboard.theme.v1` 并跨标签页同步；非法/存储异常回退 `system`，写入失败当前会话仍生效；`main.tsx` 在渲染前应用 `html[data-theme]` 与 `color-scheme`，覆盖登录/加载/错误页。`styles.css` 以 `:root` 浅色基线与 `:root[data-theme="dark"]` 成对令牌覆盖支撑全站（按钮前景 `--c-on-primary`/`--c-on-danger`、告警/状态徽标/表格行状态/到期分布图/代码块/阴影/下拉箭头），浅色保持原视觉；窄屏 `≤768px` 收起实例文案、`≤480px` 隐藏顶栏胶囊，确保 390/320 主题入口与用户菜单可见无横向溢出；仅调整 Electron 主窗口初始底色跟随系统，不改后端/设置/API。菜单选择会改变生效主题时，以触发按钮中心为圆心用 View Transitions + WAAPI `clip-path: circle()` 做 800ms 圆形扩散揭示（旧快照静态、新快照在上，时长/缓动读 `--dur-theme-reveal`/`--ease-emphasized`）；同生效色、初始加载、系统变化与跨标签页同步不播放，减少动效/无 API/失败时瞬时切换并清理，不新增存储键或设置。详见 [面板主题切换设计](docs/design/theme-switching.md)。
- 表格列宽自适应与批量操作浮条材质（2026-12-29，[SPEC-0058](docs/specs/0058-table-column-fit-bulk-dock.md)）：域名、账号、注册局查询结果三张带显示选项的主表在“显示选项 → 列宽”提供顶部“全部自适应”与每列“最适合”，双击列宽分隔线自适应当前列，按表头与当前页已渲染数据行自然宽度取最大值、向上取整并夹取列 `min/max` 后写入现有 `widths` 偏好；隐藏列标注“（隐藏）”且该列按钮禁用，“全部自适应”只改可见列；卡片视图、加载中（如“正在读取域名，加载完成后可用”）与无表格数据时全部自适应入口禁用并在面板内显示可见原因，`aria-live` 播报结果；`Enter` 与底栏恢复动作仍恢复默认列宽，未接入自适应的其他可调列表格保持双击恢复默认。四条 `.bulk-bar`（域名、账号、注册局查询结果、注册局查询历史）按 2027-01-01 用户选择改用共享 Glassmorphism 玻璃拟态 Dock（透明底色叠加 58%→36%→24% 主题 `surface` 渐变填充、顶部径向高光 `radial-gradient(70% 50% at 12% 0%, rgba(255,255,255,0.55) 0%, transparent 70%)` 与底部白色高光、`backdrop-filter: blur(16px) saturate(160%)`、1px 白色亮边 `rgba(255,255,255,0.533)`（深色主题 0.18）与双层柔影 `0 26px 52px -24px rgba(5,10,20,0.55), 0 3px 10px rgba(5,10,20,0.18)`，`role="toolbar"`），无 `backdrop-filter`、`prefers-reduced-transparency: reduce` 或 `prefers-contrast: more` 回退不透明实色；文本/按钮对比度按浅色页面承载面实测满足正文 ≥4.5:1（已选计数 15.10:1、辅助文字 13.84:1、禁用 5.23:1、主按钮 7.08:1、次按钮 16.5:1）；不以玻璃底色与白底的对比度阈值判断磨砂可见性，动作、选择作用域、停靠与 Toast 不变。详见 [表格列宽自适应与批量操作浮条主题材质设计](docs/design/table-column-fit-bulk-dock.md)。
- 更多操作桌面锚定气泡（2026-12-29，[SPEC-0057](docs/specs/0057-toolbar-more-popover.md)）：共享 `ToolbarMoreSheet` 在桌面 `>800px`（域名页与账号页，表格/卡片视图与各工具栏档位）改为复用 `AnchoredPopover` 的 360px 锚定气泡（portal、`role="dialog"`、带箭头、标题/摘要/关闭按钮/分区/动作模板不变），鼠标悬停约 120ms 展开（不抢焦点）、移入保持、移出按钮与气泡约 200ms 收起，悬停预览点击“更多”转为固定展开，固定展开时再次点击收起；点击/键盘打开焦点进入面板，Esc/关闭/选择动作回焦“更多”，点外与失焦关闭不抢焦点，选择动作关闭气泡后按既有逻辑交接条件筛选/列筛选/显示选项/选择范围/按清单勾选/查看判断标准等目标并继续锚定“更多”。≤800px 保持原生 `<dialog>` 模态底部抽屉（无悬停自动展开、退出过渡与回焦不变）；`AnchoredPopover` 外层补 `tabIndex={-1}`；不改动作/筛选/选择/导出/接口/设置语义。详见 [更多操作桌面锚定气泡与悬停触发设计](docs/design/toolbar-more-popover.md)。
- 域名行右键菜单：桌面域名表行支持右键上下文菜单（复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名，与域名悬停/操作气泡共用同一动作源、顺序与“域名格式无效”禁用原因；右键打开时关闭当前操作气泡）；单个域名名称服务器仍通过详情抽屉编辑，菜单不提供“变更名称服务器”或批量变更弹窗入口；目标行高亮，支持聚焦行内控件后按 `Shift+F10` 或 `ContextMenu` 打开，方向键、`Home`/`End`、`Enter`/`Space`、`Esc` 与回焦完整；不新增仅右键可见动作或后端接口，输入框、链接、表单控件与选中文本保留原生菜单，卡片视图继续使用显式操作入口（表格视图启用右键菜单）；详见 [域名列表行右键上下文菜单设计](docs/design/domain-row-context-menu.md)。
- 表格独立滚动视口（仿 WPS/飞书在线表格）：域名表、账号表、注册局查询结果表与批次历史、逐域名处理明细、注册局查询历史（页面级分页表）改为卡片内独立滚动——表格滚动区同时承担纵向与横向滚动，表头在滚动区内吸顶；右沿纵向滚动条与横向滚动条各有独立区域（纵向槽占滚动区右侧 16px 列；横向槽由 `TableOverlayScrollbars` portal 到 `TableFooter` 顶部 `.table-footer-scrollbar` 槽位，无表尾时回退滚动区下方一行；槽内为两端 14px 步进箭头与 6px 圆角滑块，白底细边，悬停/拖动加深，无溢出时满轨淡显且箭头禁用）；横向槽随吸底表尾常驻可见，纵向槽底边动态收口到吸顶表尾/批量条上方；槽位按测量避让冻结常驻区域：纵向从表头下缘开始，横向位于粘左选择列与粘右操作列之间；拖动/点击轨道与箭头步进直接写 `scrollLeft`/`scrollTop`、rAF 同步；表尾位于滚动区之外并保留原有吸底行为（高度含 16px 横向槽，批量条按其上方停靠），不遮挡横向滚动条；滚动区高度按“视口 - 顶栏 - 表尾 - 卡片下方页脚说明小尾巴（≤96px）- 吸顶工具栏及其下间距（仅 sticky 时）- 底部留白”自动计算（最小 180px，内容不足按自然高度），表格上方页面内容仍随页面滚动，页面滚到底时表格区停在吸顶工具栏下方、表格吸顶表头与纵向滚动条顶部不被工具栏遮挡；域名卡片视图不渲染滚动条槽；弹窗子表与无分页的批次子任务列表保持原有滚动方式；页面级纵向滚动条 `PageScrollbar` 保留给仍会滚动的页面；详见 [表格吸底横向滚动条设计](docs/design/table-sticky-horizontal-scrollbar.md) 与 [SPEC-0029](docs/specs/0029-table-sticky-horizontal-scrollbar.md)。
- 表格：所有分页表格统一复用 `TablePagination`（上一页/下一页、首页与末页始终可点、中间缺口用省略号、当前页附近连续页码，“跳至 N / 总页数 页”输入跳转；非法输入恢复当前页、越界夹取、单页不显示跳页）；域名/账号表的批量条位于 `.table-card` 内分页表尾之前并 sticky 停靠在表尾上方，不顶离吸底表尾，长表滚动到底部、短表与窄屏卡片均与表尾不重叠；精确列宽（拖动/键盘/Enter 恢复默认/双击最适合列宽/持久化）、填充列吸收剩余宽度、拖动只改被拖列、常驻短分隔线、列显隐与列顺序（拖动表头整格或显示选项“列顺序”页签上移/下移、恢复默认列顺序，按列 id 持久化并兼容旧偏好）；三张主表共用“显示选项”三页签非模态气泡面板，锚定“显示选项”按钮并带指向箭头，标题/页签/底栏固定、仅当前内容区滚动，列顺序/列宽恢复按钮固定在底栏左侧，列顺序/列宽说明以分点“操作说明”信息卡与按键样式呈现，完成/Esc 关闭回焦；通用 Cloudflare 完整版条件面板（`FilterConditionsPanel`/`FilterConditionChips`）用于账号页“条件筛选”和域名页“条件筛选”：工具栏按钮带生效条件数徽标，锚定 560px 三段式气泡（固定标题与 AND/OR 切换、唯一滚动条件区、固定底栏），条件行按“字段/操作符/值”构造，草稿/应用分离，生效条件 chips 可编辑/独立移除/清除全部，窄屏同一面板两行布局；账号页字段为账号文本/注册商/连接状态/全量刷新，并按 [账号列表双筛选入口设计](docs/design/account-dual-filter-entry.md) 与 [SPEC-0038](docs/specs/0038-account-dual-filter-entry.md) 补齐 4 列表头漏斗层（账号/注册商/连接状态/跳过全量，重复 `accountId`/`provider`/`status`/`sync` + `condition`/`match`，两层 AND、统一 chips/清除/重叠说明、窄屏“条件筛选/列筛选”双入口、气泡/分组底栏直接导出 XLSX），见 [账号页 Cloudflare 风格条件筛选设计](docs/design/account-cloudflare-filters.md) 与 [SPEC-0034](docs/specs/0034-account-cloudflare-filters.md)；域名页按 [双筛选入口设计](docs/design/dual-filter-entry.md) 叠加独立 Cloudflare 条件层（Excel 列头层保持默认，两层 AND、统一摘要/清除与重叠说明、condition/match 严格校验），窄屏/分组 Excel 面板使用 `FilterGroupTabsPanel`。账号页与域名页列头筛选共享 `ColumnFilterPopover`/`FilterOptionList`/`FilterOptionRow`/`FilterPopoverFooter`/`FilterBottomSheet`/`FilterGroupTabsPanel`/`useSwipeRevealRow`：桌面列头默认 320×380px、宽度可调 280–720px 并持久化（`<=640px` 隐藏把手），提供可排序列升序/降序条、搜索+原序/名称/计数选项排序（默认原序）、批量行全选(N)/反选/重复项/唯一项/ⓘ说明（仅作用于当前搜索可见且未禁用选项，重复项=出现次数>1、唯一项=出现次数=1）、唯一滚动复选值清单与行悬停/键盘“仅看此项”推开计数且计数保持可见（0→58px、6px 间距、180ms ease-out，reduced-motion 收敛）、底栏 `filterX` 清除筛选 +“导出 N ▾”菜单（导出计数 CSV 保持面板打开下载；导出筛选结果复用各页既有流程）+ 完成；窄屏 `<=800px` 工具栏“列筛选”打开原生 `<dialog>` 模态底部抽屉（全宽贴底、`height: min(660px, calc(100dvh - 24px))`、4 字段页签、44px 行高、左滑 84px 裁剪揭示“仅看此项”且保留 Tab 聚焦自动展开的可访问等价入口、底栏固定，不再使用锚定分组面板或窄屏宽度持久化），账号表头漏斗打开单字段底部抽屉；点选/清空/批量/仅看此项/清除/排序即时生效并写重复 URL 或排序参数，桌面气泡关闭不回滚选择、Esc 层级为导出菜单→说明→面板、点外不抢焦点，窄屏抽屉关闭/遮罩/Esc/完成回焦触发入口。详见 [列头值筛选弹窗原型对齐设计](docs/design/filter-popover-prototype-alignment.md) 与 [SPEC-0039](docs/specs/0039-filter-popover-prototype-alignment.md)。全部共享气泡支持点击面板外与 Esc 关闭（账号页筛选丢弃未应用草稿、显示选项与域名即时筛选保留已生效状态，点外不抢焦点），推开式域名详情抽屉打开时气泡避让到抽屉左侧主内容区，不覆盖也不被抽屉遮挡。
- 账号域名下钻：账号表“域名数”列链接到 `/domains?accountId=<id>`；域名页保留账号作用域条、可回退面包屑与服务端分页筛选，可返回账号列表或查看全部域名；恰选一个账号时显示单账号作用域条，多账号筛选不显示单账号作用域条并保留字段汇总 chip。
- 外壳：展开 248/图标轨 56，本地实例与实例地址显示在顶栏状态区，悬停/聚焦 peek 只覆盖内容不推挤；底部固定/收起按钮与 `[` 快捷键，Esc 收起；收起态仅在分组之间显示分隔线（第一组不画线）。
- 应用生命周期：宿主可通过 `DD_APP_SHELL`、`DD_LIFECYCLE_CONTROL` 或 Electron preload 桥 `window.ddDesktop` 注入能力；顶栏本地管理员菜单按能力显示退出应用、停止服务与重启服务，默认普通浏览器与局域网全部隐藏。停止/重启接口仅限回环地址，沿用认证、CSRF 与回环 `Host` 校验；存在运行中任务时二次确认 `force`；重启由宿主 supervisor 消费退出码 `75`，服务进程不自重启；详见 [应用运行形态与生命周期控制](docs/design/app-lifecycle.md)。
- 本地运维命令与待重启提示：`pnpm ops stop` 校验运行记录、健康身份、实例锁与本机运维令牌后优雅停止，存在运行中任务时默认拒绝、`--force` 才继续；`pnpm ops restart` 复用同一停止流程并保持或显式覆盖监听模式（新增 `--no-lan` 临时强制仅回环）；`pnpm ops status --json` 输出模式、入口、认证、启动时间与构建状态，并区分未运行/记录过期/损坏/不可达/不可验证；健康接口新增 `startedAt` 与 `buildChanged`，构建产物更新后 WebUI 在顶栏下方显示待重启通知条，具备重启能力时提供“重启服务”按钮，否则提示运行 `pnpm ops restart`；详见 [本地 WebUI 运维体验与命令行控制](docs/design/local-ops-experience.md) 与 [SPEC-0010](docs/specs/0010-local-ops-completion.md)。固定监听地址预检、`host_changed` 诊断与失效实例 `--force` 回收见 [SPEC-0014](docs/design/lan-host-stability.md)。
- Electron Windows 桌面应用：独立桌面窗口通过 `utilityProcess` 使用 Electron 内置 Node（45.7.0 内置 Node 24.23.0）运行同一 Fastify 服务，复用现有前端、SQLite 与 `%LOCALAPPDATA%\domain-dashboard\{data,logs,.env}`；`pnpm package:electron` 生成单个 NSIS 每用户安装器 `domain-dashboard-<version>-win-x64-setup.exe`（无需管理员，安装到 `%LOCALAPPDATA%\Programs\domain-dashboard`，开始菜单/桌面快捷方式与卸载器，卸载保留数据）。发布升级时递增根 `package.json` 版本并重新生成安装器，用户关闭应用后运行新安装器即可同目录覆盖升级并保留数据，卸载登记只保留一项，不会并列安装；首版不含自动更新。顶栏管理员菜单显示“退出应用”“重启服务”（首版不暴露“停止服务”），运行中任务展示计数并二次确认，重启返回实际地址后自动刷新；关闭窗口走优雅停止，启动失败或服务异常退出显示本地错误页并可重新启动或退出；前端/主进程提供单实例锁与同数据目录已有外部服务提示，图标复用现有品牌标记；详见 [Electron Windows 桌面应用设计](docs/design/electron-desktop.md)。
- 前端构建版本检测与资源加载失败恢复：前端构建在 `index.html` 注入 `web-build-id` meta，健康接口返回当前 `webBuildId`；页面发现自身构建落后时在顶栏下方显示“页面已有新版本”与“刷新页面”按钮，不因空闲自动刷新；旧标签页点击路由触发旧 chunk 404 时在 10 秒冷却内自动刷新一次，冷却中或存储不可用时由根级/路由级 ErrorBoundary 显示可操作错误页而非白屏，SPA 回退 `index.html` 使用 `Cache-Control: no-store`；详见 [前端构建版本检测与资源加载失败恢复设计](docs/design/frontend-build-recovery.md) 与 [SPEC-0019](docs/specs/0019-frontend-build-recovery.md)。
- 账号：以配置目录 CSV 为唯一账号配置源（默认 `~/Desktop/deploy_configs/domain_accounts`），不再提供“添加账号”按钮与独立新增/编辑弹窗，也不再有只读/可写模式；账号页行内编辑按钮打开“账号配置”弹窗并定位对应 CSV 行，移除账号仍需确认本地域名缓存删除影响（配置来源账号可同时删除对应 CSV 行），连接测试保留为行内可选操作，支持 Spaceship/Hostinger/OpenProvider/NameSilo/Wix/Ultahost 真实同步。账号配置弹窗支持按原始 CSV 列编辑现有行，各注册商文件页签工具栏的“新增账号配置”在同一弹窗内打开“单个账号添加 / 批量模式”双页签视图（单个账号添加使用标准字段表单，保存并导入复用粘贴校验/应用写回 CSV 与本地账号；批量模式复用批量粘贴并支持按“账号 → 凭据 → 显示名 → 注册商”优先级动态显示当前注册商字段列（`password` 始终可填不阻止录入；表头以中文含义为主并标注标准字段名，每个可见列表头标题单元格内有 ⓘ 按钮（桌面悬停预览、点击固定，触屏/键盘点击打开），按需浮层查看该字段含义/必填/适用注册商；工具栏“显示全部字段”可展开全部）、网格高度随视口滚动到底部、缺字段行按默认注册商/已有账号原凭据补齐、仍缺必填显示“已跳过”且不阻断其他完整行、校验后自动勾选全部新建与更新行；详见 [账号配置“新增账号配置”入口与单账号/批量双页签设计](docs/design/account-config-add-flow.md) 与 [SPEC-0065](docs/specs/0065-account-config-add-flow.md)）：凭据列掩码显示且编辑时留空保持原值，点击“保存并导入”会在服务端原子写回 CSV 并立即更新本地账号（不测试连接、不同步域名，失败时回滚 CSV；保存结果区分新建、更新与未变化，新建后沿用“同步新增账号域名”提示）；其余逐行/批量导入、待移除确认、全新导入与客户端上传覆盖仍通过“应用配置变更/全新导入”更新本地账号，上传成功后仅刷新预览并提示尚未应用到本地账号。差异总览区分新建、更新（含标签改名并保留原账号与域名缓存）、未变化、冲突/缺少凭据与待移除账号；所有未匹配 CSV 行的本地 live 账号统一在“待移除账号”标签页列出，不再提供“未纳入 CSV”特殊状态或写入 CSV 流程；“全新导入”模式确认后清空全部本地账号与域名缓存并按当前配置重建，不影响注册商后台、设置与名称服务器操作审计。弹窗路径行提供“导入账号配置…”：在同一弹窗内支持选择多个 CSV、文件夹或 ZIP 包，上传服务端校验注册商字段与逐行凭据后覆盖配置目录对应 CSV（已有唯一可解析文件保留原名如 `hostiginer.csv`，无则新建 `<provider>.csv`；多候选、混合/损坏文件、规范名被占用或同批重复目标整批拒绝）；覆盖前同目录自动生成 `<原文件名>.<YYYY-MM-DD>.bak`（同日 `-2/-3`，不自动清理），成功后仅刷新弹窗预览并提示尚未应用到本地账号，仍需手动点击“应用配置变更”或“全新导入”，不修改数据库，详见 [账号配置更名与客户端导入覆盖设计](docs/design/account-config-upload.md) 与 [SPEC-0026](docs/specs/0026-account-config-upload.md)。新增账号快速同步：应用配置变更、逐行导入或全新导入新建账号后，弹窗内显示“同步新增账号域名（N）”；概览页与账号页对尚未同步域名的 live 账号（`lastListSyncAt=null` 且非失败/认证失败/手动跳过）显示持久提示条与同一按钮；同步范围弹层摘要在存在此类账号时提供“同步新账号（N）”直启按钮（不受当前筛选影响）；均以 `accountIds` + `force:false` 直接启动同步任务并由同步面板展示进度、取消与失败重试，详见 [新增账号快速同步域名设计](docs/design/initial-sync-shortcut.md) 与 [SPEC-0025](docs/specs/0025-initial-sync-shortcut.md)。账号页提供双入口高标准筛选（保留 Cloudflare 风格条件层：工具栏“条件筛选”按钮带计数徽标 + 560px 锚定三段式面板、字段为账号文本/注册商/连接状态/全量刷新、草稿/应用分离、AND/OR 切换、条件 chips 编辑/移除；另补齐 Excel 列头漏斗层：账号/注册商/连接状态/跳过全量 4 列 32px 漏斗 + 320×380px 值筛气泡、宽度可调并按账号页独立键持久化、客户端内存计数排除当前字段、重复 URL/导出参数 `accountId`/`provider`/`status`/`sync` 且旧单值由列头层承接；两层与搜索按 AND 叠加、统一 chips/各层清除/同字段重叠说明，窄屏“条件筛选/列筛选”双入口（列筛选为原生模态底部抽屉，表头漏斗打开单字段底部抽屉），列头气泡/抽屉支持排序、选项排序、重复项/唯一项说明、左滑揭示与 Tab 等价入口，导出菜单支持导出计数 CSV 与直接导出当前筛选 XLSX；工具栏/导出 API 共用两层严格校验；详见 [账号列表双筛选入口设计](docs/design/account-dual-filter-entry.md)、[账号页 Cloudflare 风格条件筛选设计](docs/design/account-cloudflare-filters.md)、[SPEC-0038](docs/specs/0038-account-dual-filter-entry.md) 与 [SPEC-0034](docs/specs/0034-account-cloudflare-filters.md)）；账号页不显示 Mock/真实种类徽标、Mock 批量提示与账号类型筛选入口，默认呈现真实数据、状态列 `AccountStatusBadge` 口径对齐、44px 粘性选择列与当前页三态全选、工具栏“选择范围”菜单入口（中/宽档行内、紧凑/窄屏经“更多操作”，含全选/取消当前筛选结果、反选本页/反选当前筛选结果与仅选当前筛选结果）、跨页/跨筛选选择与当前筛选内/外已选提示，以及底部批量条“刷新所选(遵守跳过规则)”主按钮与贴合警示图标次按钮“强制刷新所选…(直接打开确认弹窗并冻结目标快照)”，另有“跳过全量刷新/恢复全量刷新/清除选择”；批量跳过/恢复通过 `POST /api/v1/accounts/sync-paused` 原子更新，详见 [账号 CSV 配置编辑与移除读写模式设计](docs/design/account-csv-config-editing.md)、[SPEC-0024](docs/specs/0024-account-csv-config-editing.md) 与 [SPEC-0015](docs/specs/0015-account-sync-filters-bulk.md)。
- 批量刷新：概览页“全量刷新”与账号页“全量刷新/同步”共用服务端同步任务；按注册商分独立队列（Spaceship 3、Hostinger 1、OpenProvider 4、NameSilo 1、Wix 1、Ultahost 8、Dynadot 3 并发，整体上限 24 个账号；各注册商按限流粒度经进程内共享节流队列，首个请求不额外等待，按请求开始时间间隔节流：Hostinger 700ms、NameSilo 全进程每 IP 1000ms、Ultahost/Dynadot 按 API Key 1000ms、Wix 多页 1000ms，均不自动重试 429），面板按注册商分组显示阶段、分页/详情进度、当前域名、耗时、取消、失败重试与最近结果，账号可展开查看统计和事件；顶栏显示进度，离开页面或刷新后可恢复；概览数据随完成项自动刷新。两页页头提供单一“选择同步范围…”按钮打开范围弹层（弹层默认全选所有 live 账号，直接确认即全量刷新，不再单独提供全量刷新按钮），使用共享表格展示 live 账号（账号/注册商/账号状态/本地域名/上次同步/跳过预览）；工具栏保留搜索账号标签/ID + 单一“条件筛选”按钮打开共享 Cloudflare 完整版条件面板（账号/注册商/账号状态/跳过预览，字段/操作符/值、AND/OR、草稿/应用、最多 5 条、生效 chips 可编辑/移除/清除），阈值 0 时近期已同步显示可见提示；筛选即收窄范围：搜索/条件生效时操作范围与默认选择直接收窄为当前筛选结果，筛选外账号不参与提交，清除筛选恢复默认全选，摘要/主按钮（“刷新/强制同步筛选出的 M 个账号”）/跳过提示与请求统一口径；支持表头排序、“仅看已选/显示全部”、“全选当前结果（仅未全选时显示）”与“清空已选”，表头三态选择仅当前页；存在从未同步账号时摘要提供“同步新账号（N）”直启；默认全选并沿用跳过规则（表格预览跳过原因与预计跳过摘要），可显式开启“强制同步”忽略手动跳过、认证失败阻断与新鲜度阈值并显示原跳过规则分类计数；`POST /sync-runs` 支持 `providerIds`/`accountIds`/`force` 并回显 `force`；同步结果面板的账号明细支持标签/ID/注册商搜索与执行状态筛选(带计数)；2026-12-26 优化后在实际入口对本机 52 个账号/2,084 个域名执行只读强制全量同步实测 **6 分 1 秒**（优化前约 10 分 18 秒），52/52 成功：Ultahost 52.48 秒、NameSilo 6 分 0.6 秒、Hostinger 21.46 秒、OpenProvider 5.62 秒、Spaceship 6.48 秒、Wix 0.83 秒；详见 [SPEC-0006](docs/specs/0006-sync-scope-selection.md)、[SPEC-0015](docs/specs/0015-account-sync-filters-bulk.md) 与 [注册商同步节流与并发优化（SPEC-0045）](docs/specs/0045-sync-rate-limit-optimization.md)。
- 跳过与阈值：“系统 → 设置”页面（`/settings`）左侧分组导航包含“同步”“域名统计”“列表显示”“注册局查询”“账号配置”五组：“同步”提供“全量刷新跳过最近 N 分钟内已同步的账号（0–1440 分钟）”，“域名统计”提供默认开启的“忽略认证失败账号”开关，“列表显示”提供“默认列表项目数”下拉（10/20/50/100 条，首次默认 50），“注册局查询”提供“批量查询并发数”数值输入（1–32，首次默认 2；新建批量任务读取并固化，运行中与重试沿用任务值），“账号配置”提供配置文件目录与 CSV 预览；设置保存在服务端 SQLite，对所有设备生效；概览与账号页页头快捷输入与设置页共用同一份同步阈值，不再使用 `localStorage`。按规则刷新（全量或范围弹层强制关闭）生效；范围弹层开启“强制同步”时忽略这些规则且有效阈值为 0；账号表“跳过全量”可持久标记账号，401/403 认证失败会在下次按规则刷新自动跳过；跳过项保留在结果中并显示原因与上次同步时间，单账号同步/重试/刷新跳过项始终强制执行。账号表“最后同步”显示相对时间与精确时间 tooltip。修改域名统计开关后概览、侧栏、域名页与账号页查询自动刷新。默认列表项目数作用于域名、账号、批次历史、批次逐域名结果、NS 候选域名、注册局查询历史与结果表（批量查询与历史详情本地分页）与 OpenProvider 账单弹窗；各列表底部“每页”选择器与 URL 显式 `pageSize`（域名/账号/批次历史）仅覆盖当次查看，选项统一为 10/20/50/100，不修改已保存默认值；详见 [SPEC-0020](docs/specs/0020-default-list-page-size.md)。
- 账号域名：账号表“域名数”列带箭头直链到 `/domains?accountId=<id>`；域名页恰选一个账号时显示账号作用域条与可回退面包屑，多账号筛选保留字段汇总 chip 与清除入口但不显示单账号作用域条。
- NS 变更：域名详情抽屉打开即进入 NS 编辑态，保存前展示一次确认与风险；批量仍走三步向导，选择域名支持注册商/账号/状态筛选与清单选择（粘贴或文件导入，可切换清理）。两种入口都复用预览 diff、幂等键、逐域名回读、部分失败与重试入口；Spaceship、Hostinger、OpenProvider、NameSilo 与 Dynadot 写入后都调用详情接口回读。OpenProvider 使用 NS 分组的域名会先清空分组再写入自定义 NS。
- DNSSEC 控制与 NS 变更防护：域名详情新增 DNSSEC 区块，基于同步字段展示开启 / 关闭 / 未知（仅 live OpenProvider 提供真实控制，Mock 与其他注册商显示不支持或未知）；OpenProvider live 账号支持单域名关闭 DNSSEC（`POST /api/v1/domains/:id/dnssec/disable`，需确认与 `Idempotency-Key`，写入前后读取并回读，成功才更新本地状态，回读未确认/失败不标记关闭且不自动重试，操作记录进入“最近操作”并支持启动中断恢复）。名称服务器预览对 OpenProvider 已启用、live 未知状态及最近 24 小时成功关闭过 DNSSEC 的域名显示 `DNSSEC_*` 风险；详情抽屉与批量变更弹窗要求额外勾选确认，服务端校验 `acknowledgedRiskCodes`，缺失返回 `409 DNSSEC_ACK_REQUIRED`（批次后续批沿用创建时确认）；不自动组合关闭 DNSSEC 与切换 NS，关闭后需等待 DS 缓存过期（常见 24–48 小时）；详见 [DNSSEC 控制与 NS 变更防护设计](docs/design/dnssec-control.md) 与 [SPEC-0023](docs/specs/0023-dnssec-control.md)。
- 长清单批次：向导单次最多选择 500 个域名，确认后按每 50 个一批自动推进；每批仍走“预览 → apply → 回读”，限流、认证失败或服务重启会暂停，剩余批次可继续。批次清单、目标 NS、进度、暂停原因和逐批结果保存在服务端，关闭页面后当前批继续、未开始的批次停在待继续。
- 批次历史：侧栏“批次历史”与 `/nameservers/batches` 可查看任意设备的批次记录、逐域名结果和继续/停止入口；同一时间只允许一个 `pending`/`running` 批次。
- 窄屏与视图切换：侧栏抽屉；域名列表提供“表格视图 / 卡片视图”切换，无显式偏好时 ≤800px 默认卡片、>800px 默认表格，手动选择写入本地存储并在刷新与跨断点优先于断点；卡片视图宽屏响应式多列、窄屏单列，字段以 `dt/dd` 键值成对/范围前缀徽标结构化展示，卡片视图不显示顶部状态说明行与控制条，排序、选择本页全部、简洁/详细切换与查看判断标准统一收进所有宽度的“更多操作”入口（桌面 >800px 为锚定气泡、≤800px 为底部抽屉，见 SPEC-0057）（详细模式固定展示全部业务字段与原始状态且不受显示选项列显隐影响；简洁模式“更多字段与操作”打开桌面 >800px 推开式右侧抽屉/≤800px 模态底部弹窗，桌面主内容收缩让位不分层、不改变卡片自身高度）；任意宽度保留列筛选/显示选项、分页与批量条等价入口；工具栏按 `.toolbar` 实际宽度自适应单行（固定阈值 740/920px：窄档全部在“更多操作”弹窗；中档行内显示条件筛选/显示选项；宽档再行内显示视图切换；≤800px 搜索收进底部搜索弹窗，窄屏表格用表头排序/全选，计数在页头与弹窗摘要）；窄屏主动表格视图仅在容器内横滚且页面无横向溢出。

### 本轮边界

- Spaceship、Hostinger、OpenProvider、NameSilo 已接真实读取并验证；Ultahost 已接真实读取并完成真实只读验证，官方 API 不返回当前名称服务器与转移锁、NS 写入 2–5 个且写后无法回读（写入请求未报错时结果按“推测成功”记录），直连被 Cloudflare 挑战时需配置 `ULTAHOST_PROXY`，NS 写入尚未用真实域名验证；Wix 通过 Premium Assets V2 自动发现并同步域名资产（到期/自动续费/隐私/注册商有效性），`registered-domains` 的 `GET` 回读仍因 Wix 平台内部权限映射返回 403，NS 仅支持恰好 2 个，`PATCH` 已实测成功生效但回读仍不可用（请求未报错而无法回读时按“推测成功”记录，可用注册局参考核对），DNS 记录/传播未接入界面；本机 Wix 账号已真实同步 10 个域名并完成实际入口列表/详情/导出走查（详见 [SPEC-0035](docs/specs/0035-wix-premium-assets.md) 与 [API 接入状态](docs/provider-api-notes.md)）；六家 NS 写入路径已实现并有 fixture 测试；目前仅 Wix 用真实域名执行过一次变更（`PATCH` 生效、`GET` 回读仍 403），其余注册商尚未用真实域名验证，Ultahost 与 Wix 无注册商回读接口。OpenProvider 的 `ns_group` 清空路径同样未实测。
- OpenProvider 已接真实同步（2026-12-14 实测 21 个域名，当前账号 68 个域名）与只读账单查询（余额、预留余额、交易记录、支付记录、发票空态）；NameSilo 已接真实同步（2026-12-17 只读验证连接与 1 个域名同步）与只读账单查询（余额、订单列表、订单明细）；NS 写入与 OpenProvider 关闭 DNSSEC 已实现并有 fixture 测试，但**尚未用真实域名执行真实写入**（OpenProvider 关闭请求体 `{ is_dnssec_enabled: false, dnssec_keys: [] }` 的接受语义也待真实测试域名验证）；自动续费/锁定/隐私等写操作、DNSSEC 重新开启、其他注册商 DNSSEC 控制未实现，不提供充值、下单或续费入口。西部数码、Truehost 未接入。各注册商的 API 调研与阻塞点见 [域名注册商 API 接入状态与限制](docs/provider-api-notes.md)。
- 2026-12-21 起只读/可写模式已彻底移除，所有账号统一按可写处理；配置目录 CSV 中旧 `mode` 列被忽略，SQLite `mode` 仅作为遗留列保留并统一规范为 `read_write`。账号配置通过“账号配置”弹窗编辑现有配置行或通过各文件页签工具栏的“新增账号配置”（单个账号添加/批量模式）新增账号（保存并导入时同步写回 CSV 与本地账号），或从客户端导入 CSV 覆盖旧配置并应用，保存或覆盖 CSV 不触发连接测试或域名同步；SQLite `origin` 同样仅作为遗留列保留，业务统一按 CSV 与 `kind=live` 管理。
- 域名详情抽屉已支持直接编辑 NS 与 DNSSEC 状态查看 / OpenProvider 关闭；DNS 记录（A/AAAA/CNAME/MX/TXT 等）仍未实现，记为后续缺口；DNSSEC 仅支持查看与关闭，不支持编辑 DNSKEY 或重新开启；非 OpenProvider 注册商无 DNSSEC 状态读取/写入 API，界面显示未知并在 NS 变更时要求人工确认。
- 批次执行不启动服务端后台自动推进：关闭页面后当前批继续执行，但不会自动开始下一批；需回到批次详情页继续。批次历史默认保留，暂不自动清理。
- live 注册商写入按每域名 2 秒保守节流，Mock 为 15ms；该间隔是保守估计，不是注册商承诺的配额。目前仅 Wix 用真实域名验证过一次 NS 写入（`PATCH` 生效、回读仍 403），其余注册商仍未用真实域名验证。
- 同步任务仅保存在服务端内存：同一时间只运行一个任务，提供当前/最近一次进度、取消与重试；服务重启后丢弃未完成任务，不提供独立同步任务中心、历史任务页或定时同步。
- Hostinger 不返回自动续费状态，列表与详情显示 `—`，XLSX/CSV 导出留空；Spaceship 与 NameSilo 返回该字段，OpenProvider 映射 `autorenew`。
- 完整审计页、DNS 记录、通知、续费/注册/转移/删除未实现；设置页开放同步跳过阈值、域名统计忽略认证失败账号、默认列表项目数、注册局查询全局并发数（1–32）与账号配置目录，不开放注册商账号并发、节流等其他限流参数；忽略仅按认证失败账号自动派生，不提供账号级手动忽略。账号配置可通过客户端导入为缺失注册商新建 `<provider>.csv` 或覆盖已有唯一 CSV，但不支持从界面删除 CSV 文件/备份文件，备份不自动清理且不提供一键恢复界面；手动添加账号入口已移除。
- WHOIS/RDAP 查询不提供独立历史页路由、定时查询、跨重启恢复执行中的任务、暂停/继续/取消、执着模式、查询模式切换、历史自动清理、DNS 解析或 HTTP 探测，也不返回或持久化完整注册人/管理/技术联系人对象（仅注册商公开联系方式与滥用邮箱）；查询历史保存在本地 SQLite 且不含原始响应，服务重启后内存缓存与当前/最近一次内存任务清空，运行中历史标记为“已中断”。查询需要访问 IANA RDAP Bootstrap、各注册局 RDAP HTTPS 服务或 43 端口 WHOIS；无外网或注册局不可达时对应项显示失败或超时，不影响本地域名数据。
- 西部数码与 Truehost 在账号页显示为待接入，需要代理/Reseller 资格。Dynadot 已按官方 RESTful v2 文档接入并开放为可用，但当前无真实账号，真实连接测试、同步与 NS 写入均**未执行**（`NOT_RUN`）；仅通过 fixture/单测与构建验收验证契约。
- Mock 账号不访问真实注册商；真实账号的同步与 NS 变更只作用于对应注册商。
- Electron 桌面应用首版仅面向 Windows x64，不包含代码签名、自动更新、托盘常驻、开机自启与 macOS/Linux 分发包；Electron 46/Node 26 尚未验证；当前用户下 0.2.0 到 0.2.1 覆盖升级已验证（单一卸载登记、快捷方式复用、数据与 `.env` 保留），干净环境与普通非管理员用户账户的安装/升级/卸载验收待完成。Windows 便携包启动器尚未注入生命周期环境变量或提供 supervisor；普通浏览器与局域网默认不显示生命周期入口。

### 工程

- 全 TypeScript pnpm workspace：`apps/server`、`apps/web`、`apps/desktop`、`packages/shared`。
- Fastify + SQLite/Drizzle + React/Vite/Tailwind；Zod 契约在 `packages/shared`，路由通过 `@fastify/type-provider-zod` 绑定请求/响应 schema，`@fastify/swagger` 生成 `GET /api/v1/openapi.json` 与仓库快照 `docs/design/openapi.json`（`pnpm openapi:generate` 更新，`pnpm check` 校验路由覆盖、快照与错误码表）；Electron 桌面壳使用 Electron 45.7.0（`apps/desktop`，TypeScript 编译为 CJS），由 `scripts/package-electron.mjs` 与 electron-builder 26.18 生成 NSIS 安装器。
- 服务默认只监听 `127.0.0.1:8765`；可选 `DD_LAN_ACCESS=1` 或启动选项 `--lan`/`--no-lan`/`--host`/`--port` 开启或覆盖局域网访问，未显式设置 `DD_AUTH_MODE` 时自动切换为密码认证。运行时数据、会话密钥与主密钥均在 `data/`，不进入版本库。
- 真实注册商凭据依赖 `data/master.key` 加密；丢失该文件后旧凭据无法解密，需要重新录入。备份数据库时同时备份 `master.key`；完整步骤见 [启动、配置与数据运维](docs/runbook.md)。
- 账号凭据目录默认 `~/Desktop/deploy_configs/domain_accounts`，可用 `DD_ACCOUNTS_DIR` 覆盖；CSV 含明文凭据，不应提交到仓库。
- 表格设计实验：`/design/table-lab`，对比 Cloudflare Kumo 与自研组件，以及基础/查找/操作/工作台四档；正式页当前继续使用自研精确列宽组件，Kumo 首轮迁移暂缓，恢复条件见 ADR-0003。
- 验证：`pnpm check` 覆盖类型检查、Biome、shared/server/desktop/web 测试与脚本测试；`pnpm build` 后从实际入口走查；Electron 安装器由 `pnpm package:electron` 构建并执行载荷校验、解包服务冒烟与解包应用冒烟（健康、单实例、关闭清理）。
- 前端构建：路由页面按需加载，共享包声明 `sideEffects: false` 防止服务端 Zod schema 被 barrel 带入浏览器；`vite build` 后由 `apps/web/scripts/check-budget.mjs` 校验首屏入口预算，静态资源启用 gzip；见 [前端构建与加载预算](docs/architecture.md#前端构建与加载预算)。

### 文档

- [启动、配置与数据运维](docs/runbook.md)
- [Spec 开发规范与模板](docs/specs/README.md)
- [路线图与阶段待办](docs/roadmap.md)
- [Windows 普通用户分发包设计](docs/design/windows-package.md)
- [Electron Windows 桌面应用设计](docs/design/electron-desktop.md)
- [Mock 数据默认关闭与清理策略（SPEC-0001）](docs/design/mock-data-policy.md)
- [域名导出默认 XLSX 并保留 CSV（SPEC-0002）](docs/specs/0002-domain-export-formats.md)
- [域名导出补充状态细项、关键属性与派生列（SPEC-0003）](docs/specs/0003-domain-export-detail-fields.md)
- [端口自动退避与单实例运行控制](docs/design/port-auto-fallback.md)
- [应用运行形态与生命周期控制](docs/design/app-lifecycle.md)
- [本地 WebUI 运维体验与命令行控制](docs/design/local-ops-experience.md)
- [重设计规格](docs/design/console-redesign.md)
- [Spaceship 真实接入](docs/design/spaceship-live.md)
- [Hostinger 真实接入](docs/design/hostinger-live.md)
- [OpenProvider 真实接入](docs/design/openprovider-live.md)
- [DNSSEC 控制与 NS 变更防护](docs/design/dnssec-control.md)
- [DNSSEC 控制与 NS 变更防护（SPEC-0023）](docs/specs/0023-dnssec-control.md)
- [NameSilo 真实接入](docs/design/namesilo-live.md)
- [NameSilo 真实接入（SPEC-0007）](docs/specs/0007-namesilo-live.md)
- [Wix 真实接入（受限）](docs/design/wix-live.md)
- [Wix 真实接入（受限）（SPEC-0011）](docs/specs/0011-wix-live.md)
- [Wix 账号域名资产自动发现与到期续费接入](docs/design/wix-premium-assets.md)
- [Wix 账号域名资产自动发现与到期续费接入（SPEC-0035）](docs/specs/0035-wix-premium-assets.md)
- [Ultahost 真实接入](docs/design/ultahost-live.md)
- [Ultahost 真实接入（SPEC-0012）](docs/specs/0012-ultahost-live.md)
- [Dynadot 真实接入（基于官方文档，未用真实账号验证）](docs/design/dynadot-live.md)
- [Dynadot 真实接入（SPEC-0041）](docs/specs/0041-dynadot-live.md)
- [注册局名称服务器参考](docs/design/registry-ns-reference.md)
- [注册局名称服务器参考（SPEC-0013）](docs/specs/0013-registry-ns-reference.md)
- [NameSilo 账单查询设计](docs/design/namesilo-billing.md)
- [NameSilo 账单查询（SPEC-0008）](docs/specs/0008-namesilo-billing.md)
- [OpenProvider 账单查询设计](docs/design/openprovider-billing.md)
- [OpenProvider 账单查询（SPEC-0009）](docs/specs/0009-openprovider-billing.md)
- [本地运维命令收尾（SPEC-0010）](docs/specs/0010-local-ops-completion.md)
- [账号目录导入与批量同步](docs/design/account-directory-import.md)
- [账号配置文件目录选择与实时校验（SPEC-0004）](docs/specs/0004-account-directory-picker.md)
- [账号配置同步与移除账号设计](docs/design/account-config-sync.md)
- [账号配置对齐闭环与全新导入（SPEC-0005）](docs/specs/0005-account-config-reconcile.md)
- [账号 CSV 配置编辑与移除读写模式设计](docs/design/account-csv-config-editing.md)
- [账号 CSV 配置编辑与移除读写模式（SPEC-0024）](docs/specs/0024-account-csv-config-editing.md)
- [新增账号快速同步域名设计](docs/design/initial-sync-shortcut.md)
- [新增账号快速同步域名（SPEC-0025）](docs/specs/0025-initial-sync-shortcut.md)
- [账号配置更名与客户端导入覆盖设计](docs/design/account-config-upload.md)
- [账号配置更名与客户端导入覆盖备份（SPEC-0026）](docs/specs/0026-account-config-upload.md)
- [账号配置移除未纳入 CSV 与行保存直接导入设计](docs/design/account-config-direct-import.md)
- [账号配置移除未纳入 CSV 与行保存直接导入（SPEC-0027）](docs/specs/0027-account-config-direct-import.md)
- [账号资料字段与账号列表/导出设计](docs/design/account-profile-and-export.md)
- [账号资料字段、列表列与导出（SPEC-0032）](docs/specs/0032-account-profile-and-export.md)
- [账号资料配置预填充与来源标记设计](docs/design/account-profile-config-prefill.md)
- [账号资料配置预填充与来源标记（SPEC-0033）](docs/specs/0033-account-profile-config-prefill.md)
- [域名列表列头多选筛选设计](docs/design/domain-column-filters.md)
- [域名列表列头多选筛选（SPEC-0028）](docs/specs/0028-domain-column-filters.md)
- [域名筛选器统一搜索与全选/反选设计](docs/design/domain-filter-search-bulk.md)
- [域名筛选器统一搜索与全选/反选（SPEC-0030）](docs/specs/0030-domain-filter-bulk-actions.md)
- [域名筛选器固定外框与图标化操作布局设计](docs/design/filter-popover-fixed-frame.md)
- [域名筛选器固定外框与图标化操作布局（SPEC-0031）](docs/specs/0031-filter-popover-fixed-frame.md)
- [域名列表双筛选入口与可复用筛选原语设计](docs/design/dual-filter-entry.md)
- [域名列表双筛选入口与可复用筛选原语（SPEC-0036）](docs/specs/0036-dual-filter-entry.md)
- [域名列表注册局名称服务器兜底与缓存](docs/design/domain-list-registry-nameservers.md)
- [域名列表吸顶工具栏与表头设计](docs/design/domain-list-sticky-header.md)
- [域名列表吸顶工具栏与表头（SPEC-0040）](docs/specs/0040-domain-list-sticky-header.md)
- [账号列表吸顶工具栏与表头设计](docs/design/account-list-sticky-header.md)
- [账号列表吸顶工具栏与表头（SPEC-0042）](docs/specs/0042-account-list-sticky-header.md)
- [域名列表注册局名称服务器兜底与缓存（SPEC-0037）](docs/specs/0037-domain-list-registry-nameservers.md)
- [注册局基本信息兜底与对比设计](docs/design/registry-domain-fallback.md)
- [注册局基本信息兜底与对比（SPEC-0043）](docs/specs/0043-registry-domain-fallback.md)
- [本地未收录域名的注册局参考设计](docs/design/unlisted-domain-registry-reference.md)
- [本地未收录域名的注册局参考（SPEC-0044）](docs/specs/0044-unlisted-domain-registry-reference.md)
- [前端构建版本检测与资源加载失败恢复设计](docs/design/frontend-build-recovery.md)
- [前端构建版本检测与资源加载失败恢复（SPEC-0019）](docs/specs/0019-frontend-build-recovery.md)
- [前端表格设计与开发规范](docs/design/frontend-table-design.md)
- [域名列表视图切换设计（卡片视图 / 表格视图）](docs/design/domain-view-switch.md)
- [域名列表卡片视图与表格视图切换（SPEC-0048）](docs/specs/0048-domain-view-switch.md)
- [域名卡片显示模式设计（简洁 / 详细与更多字段抽屉）](docs/design/domain-card-display-mode.md)
- [域名卡片显示模式与更多字段侧边抽屉/浮层（SPEC-0049）](docs/specs/0049-domain-card-display-mode.md)
- [域名列表工具栏自适应露出常用操作设计](docs/design/domain-toolbar-adaptive.md)
- [域名列表工具栏自适应露出常用操作（SPEC-0050）](docs/specs/0050-domain-toolbar-adaptive.md)
- [账号列表卡片视图、卡片详情与工具栏自适应设计](docs/design/account-list-card-view.md)
- [账号列表卡片视图、卡片详情与工具栏自适应（SPEC-0051）](docs/specs/0051-account-list-card-view.md)
- [域名列表页账号入口与上下文配置快捷设计](docs/design/domain-account-entry.md)
- [域名列表页账号入口与上下文配置（SPEC-0052）](docs/specs/0052-domain-account-entry.md)
- [域名列表快捷操作与悬停气泡设计（复制域名 / 打开网站 / 编辑名称服务器）](docs/design/domain-quick-actions.md)
- [域名列表快捷操作与悬停操作气泡（SPEC-0053）](docs/specs/0053-domain-quick-actions.md)
- [域名搜索词与条件筛选输入规范化设计](docs/design/domain-search-normalization.md)
- [域名搜索词与条件筛选输入规范化（SPEC-0054）](docs/specs/0054-domain-search-normalization.md)
- [域名列表批量变更名称服务器弹窗设计](docs/design/domain-bulk-nameserver-change.md)
- [域名列表批量变更名称服务器弹窗（SPEC-0055）](docs/specs/0055-domain-bulk-nameserver-change.md)
- [表格选择作用域与当前筛选结果跨页选择设计](docs/design/table-selection-scope.md)
- [表格选择作用域与当前筛选结果跨页选择（SPEC-0056）](docs/specs/0056-table-selection-scope.md)
- [表格批量勾选在当前标签页持久化设计](docs/design/table-selection-persistence.md)
- [表格批量勾选在当前标签页持久化（SPEC-0059）](docs/specs/0059-table-selection-persistence.md)
- [手机端批量操作浮条紧凑化与按需动作菜单设计](docs/design/mobile-bulk-action-dock.md)
- [手机端批量操作浮条紧凑化与按需动作菜单（SPEC-0060）](docs/specs/0060-mobile-bulk-action-dock.md)
- [二级菜单与锚定浮层毛玻璃材质设计](docs/design/glass-secondary-popups.md)
- [二级菜单与锚定浮层毛玻璃材质（SPEC-0061）](docs/specs/0061-secondary-popup-glass.md)
- [面板主题切换设计（浅色 / 深色 / 跟随系统）](docs/design/theme-switching.md)
- [面板主题切换（SPEC-0062）](docs/specs/0062-theme-switching.md)
- [主题切换圆形扩散动画（SPEC-0063）](docs/specs/0063-theme-switch-reveal.md)
- [账号批量粘贴导入与筛选勾选作用域设计](docs/design/account-batch-paste-import.md)
- [账号批量粘贴导入、去重覆盖与筛选勾选作用域（SPEC-0064）](docs/specs/0064-account-batch-paste-import.md)
- [账号配置“新增账号配置”入口与单账号/批量双页签设计](docs/design/account-config-add-flow.md)
- [账号配置“新增账号配置”入口与单账号/批量双页签（SPEC-0065）](docs/specs/0065-account-config-add-flow.md)
- [批量粘贴网格滚动与缺字段行补齐/跳过设计](docs/design/account-paste-skip-and-grid.md)
- [批量粘贴网格滚动与缺字段行补齐/跳过（SPEC-0066）](docs/specs/0066-account-paste-skip-and-grid.md)
- [批量粘贴动态字段列与可应用行自动勾选设计](docs/design/account-paste-smart-columns.md)
- [批量粘贴动态字段列与可应用行自动勾选（SPEC-0067）](docs/specs/0067-account-paste-smart-columns.md)
- [批量粘贴只更新明确填写字段设计](docs/design/account-paste-provided-fields.md)
- [批量粘贴只更新明确填写字段并保留本地旧值（SPEC-0068）](docs/specs/0068-account-paste-provided-fields.md)
- [批量粘贴缺少凭据强制保存设计](docs/design/account-paste-force-save-missing-credentials.md)
- [批量粘贴“不检查完整性并保存”滑动开关（SPEC-0069）](docs/specs/0069-account-paste-force-save-missing-credentials.md)
- [表格批量操作模式、常驻入口与复选框显隐设计](docs/design/table-bulk-mode.md)
- [表格批量操作模式、常驻入口与复选框显隐（SPEC-0070）](docs/specs/0070-table-bulk-mode.md)
- [表格列宽自适应与批量操作浮条主题材质设计](docs/design/table-column-fit-bulk-dock.md)
- [表格列宽自适应与批量操作浮条主题材质（SPEC-0058）](docs/specs/0058-table-column-fit-bulk-dock.md)
- [表格分页与底部批量条停靠设计](docs/design/table-pagination-bottom-dock.md)
- [表格吸底横向滚动条设计](docs/design/table-sticky-horizontal-scrollbar.md)
- [表格吸底横向滚动条（SPEC-0029）](docs/specs/0029-table-sticky-horizontal-scrollbar.md)
- [表格列顺序调整（表头拖动与显示选项）](docs/design/column-order-drag.md)
- [表格显示选项页签分组设计](docs/design/display-options-tabs.md)
- [锚定气泡面板与可复用三段式设计](docs/design/anchored-popover-panels.md)
- [锚定气泡面板规范化与可复用三段式（SPEC-0017）](docs/specs/0017-anchored-popover-panels.md)
- [表格显示选项页签分组（SPEC-0016）](docs/specs/0016-display-options-tabs.md)
- [账号同步任务与账号域名入口设计](docs/design/sync-runs-and-account-domains.md)
- [注册商同步节流与并发优化](docs/design/sync-rate-limit-optimization.md)
- [注册商同步节流与并发优化（SPEC-0045）](docs/specs/0045-sync-rate-limit-optimization.md)
- [按注册商与指定账号刷新域名设计](docs/design/sync-scope-selection.md)
- [按注册商与指定账号刷新域名（SPEC-0006）](docs/specs/0006-sync-scope-selection.md)
- [账号筛选与批量同步操作设计](docs/design/account-sync-filters-bulk.md)
- [账号筛选与批量同步操作（SPEC-0015）](docs/specs/0015-account-sync-filters-bulk.md)
- [账号页 Cloudflare 风格条件筛选设计](docs/design/account-cloudflare-filters.md)
- [账号页 Cloudflare 风格条件筛选（SPEC-0034）](docs/specs/0034-account-cloudflare-filters.md)
- [账号列表双筛选入口设计](docs/design/account-dual-filter-entry.md)
- [账号列表双筛选入口（SPEC-0038）](docs/specs/0038-account-dual-filter-entry.md)
- [列头值筛选弹窗原型对齐设计](docs/design/filter-popover-prototype-alignment.md)
- [列头值筛选弹窗原型对齐与窄屏底部抽屉（SPEC-0039）](docs/specs/0039-filter-popover-prototype-alignment.md)
- [表格筛选与批量操作差距清单与方案](docs/design/table-filter-bulk-gap-inventory.md)
- [设置页面与全量刷新跳过阈值设计](docs/design/settings-page.md)
- [设置页开放默认列表项目数（SPEC-0020）](docs/specs/0020-default-list-page-size.md)
- [名称服务器批量执行与服务端批次历史](docs/design/nameserver-batch-execution.md)
- [名称服务器批次执行反馈与故障处理改进（SPEC-0018）](docs/specs/0018-nameserver-batch-feedback.md)
- [域名状态判定与显示规则](docs/design/domain-status.md)
- [域名默认统计口径与忽略认证失败账号设置](docs/design/domain-default-scope.md)
- [域名去重统计与重复域名 KPI 设计](docs/design/domain-dedup-stats.md)
- [域名去重统计与重复域名 KPI（SPEC-0046）](docs/specs/0046-domain-dedup-stats.md)
- [域名注册局 WHOIS/RDAP 查询设计](docs/design/whois-lookup.md)
- [注册局查询并发状态与查询历史设计](docs/design/whois-history-concurrency.md)
- [注册局查询并发状态与查询历史（SPEC-0021）](docs/specs/0021-whois-history-concurrency.md)
- [注册局查询结果表规范升级设计](docs/design/whois-result-table-standards.md)
- [注册局查询结果表规范升级（SPEC-0047）](docs/specs/0047-whois-result-table-standards.md)
- [域名列表行右键上下文菜单设计](docs/design/domain-row-context-menu.md)
- [域名注册商 API 接入状态与限制](docs/provider-api-notes.md)
- [本地认证模式](docs/design/auth-mode.md)
- [局域网访问](docs/design/lan-access.md)
- [局域网固定监听地址校验与失效恢复（SPEC-0014）](docs/design/lan-host-stability.md)
- [API 契约](docs/design/api-contract.md)
- [机器可读 API 契约（OpenAPI 3.1 快照）](docs/design/openapi.json)
- [API 契约工具链与文档一致性治理（SPEC-0022）](docs/specs/0022-api-contract-tooling.md)
- [设计令牌与组件规则](DESIGN.md)
- [表格组件复用说明](apps/web/src/components/table/README.md)
- [多注册商域名管理面板调研报告](docs/multi-registrar-domain-panel-research.md)
- [ADR-0001：全 TypeScript 本地域名管理面板技术栈](docs/adr/0001-tech-stack.md)
- [ADR-0002：表格正式基线采用自研精确列宽组件](docs/adr/0002-table-baseline.md)
- [ADR-0003：Cloudflare 风格页面优先使用 Kumo](docs/adr/0003-kumo-first.md)
- [ADR-0004：账号默认可写，保留账号级只读安全阀](docs/adr/0004-default-writable-accounts.md)
- [ADR-0005：CSV 作为唯一账号配置源并移除账号读写模式](docs/adr/0005-account-csv-source-and-no-mode.md)
- [域名管理面板架构设计](docs/architecture.md)
- [HTML 原型说明](prototype/README.md)

### License

[MIT](LICENSE)
