# 局域网访问

- 状态：Accepted
- 日期：2026-12-14
- 更新：2026-12-16（新增启动命令行选项 `--lan`、`--host`、`--port`）；2026-12-17（补齐运行模式切换与默认口径、`--no-lan` 与 `ops stop/restart` 安全运维）；2026-12-19（固定监听地址本机接口预检、`host_changed` 诊断与失效实例 `--force` 回收）
- 关联：[本地认证模式](auth-mode.md)、[API 契约](api-contract.md)、[架构设计](../architecture.md)、[启动、配置与数据运维](../runbook.md)、[局域网固定监听地址校验与失效恢复（SPEC-0014）](lan-host-stability.md)

## 目标与非目标

目标：允许同一局域网内的手机或电脑通过密码访问单用户控制台；应用内置默认与当前部署默认都只监听回环地址（免密），局域网模式按需通过配置或命令行开启。

非目标：公网部署、多用户、角色权限、TLS 终止、端口转发、mDNS 自动发现。局域网模式使用 HTTP，只适用于可信网络。

## 决策

- `DD_LAN_ACCESS=1` 时绑定 `0.0.0.0`；如果显式设置 `HOST`，优先使用 `HOST`，但不能是回环地址。`HOST` 指向具体非回环地址时，服务不会监听回环，因此只适用于已经设置密码的实例；首次启用局域网应使用 `DD_LAN_ACCESS=1` 绑定 `0.0.0.0`。
- 固定监听地址稳定性（SPEC-0014）：非回环、非通配的 IP 字面量必须属于本机当前 `os.networkInterfaces()` 接口地址，否则服务入口与 `ops start/restart/check` 在监听、写运行记录或停止实例前失败并列出当前本机 IPv4；通配地址、回环地址与主机名保持原行为。长期局域网运行优先绑定 `0.0.0.0`（IP 变更后仍可通过新地址访问）；固定 `HOST`/`--host` 只用于静态地址或 DHCP 保留实例。运行记录的固定监听 IP 不再属于本机时，`ops status` 返回 `host_changed` 而不请求该地址，`ops check` 报失败；PID、实例锁与运维控制记录一致且显式 `--force` 时 `ops stop/restart` 回退操作系统信号回收并清理状态，记录不一致时继续拒绝。
- 非回环绑定必须使用 `password` 模式。`DD_LAN_ACCESS=1` 且未显式设置 `DD_AUTH_MODE` 时自动启用 `password`；显式设置 `off` 会在启动阶段失败。
- 首次设密只允许从回环地址完成。`/auth/status` 返回 `setupAllowed`；局域网请求为 `false`，`POST /auth/setup` 从非回环地址返回 `403 SETUP_LOCAL_ONLY`，避免局域网内其他人抢先设置管理员密码。
- 侧边栏访问状态由 `/auth/status` 的 `lanAccess` 决定，而不是由浏览器当前访问的主机名决定：局域网模式下无论从服务器本机 `127.0.0.1` 还是其他设备打开，都显示“密码模式 · 局域网”。
- 密码只要求非空、最长 200 个字符，不强制长度或复杂度；局域网场景仍建议使用足够强的密码。
- 会话增加 `authenticated` 标志，只有登录或设密成功后才为 `true`。从免密模式切换到密码模式后，旧的免密会话不能继续访问受保护 API。
- 启动日志打印可用的 `local` 和 `lan` 地址；固定 `HOST` 指向具体接口时只打印该接口地址，不打印不存在的回环地址。
- 运行配置可来自命令行选项、仓库根 `.env` 或进程环境变量，优先级为命令行 > 进程环境变量 > `.env`。命令行选项只影响本次启动，不改写 `.env`；`.env` 在 `pnpm dev` / `pnpm start` 启动时加载，进程环境变量优先于 `.env`。
- 服务入口支持 `--lan`、`--no-lan`、`--host <地址>`、`--port <端口>` 与 `-h/--help`；`pnpm ops start` 接受同样选项并转发给服务进程，并用生效后的 `host`/`port` 做端口检查、运行实例检测与启动提示。`pnpm ops stop` 通过运行记录校验后安全停止当前实例；`pnpm ops restart` 接受同样选项与 `--force`，先校验运行记录 PID、健康身份与实例锁一致后停止当前实例再前台启动；不传选项时保持当前实例的监听地址、端口与认证模式；校验失败只报错不杀进程。实现边界见 [本地 WebUI 运维体验与命令行控制](local-ops-experience.md) 与 [runbook 的运行模式与切换](../runbook.md#运行模式与切换)。Windows 便携包入口仍由 profile `.env` 决定模式，不在本轮范围。
- `--lan` 覆盖本轮环境变量与 `.env` 中的 `HOST` 和 `DD_AUTH_MODE=off`，绑定 `0.0.0.0` 并强制 `password` 模式；与 `--host` 组合时使用指定的非回环地址，回环地址与 `--lan` 组合以用法错误退出（退出码 `2`）。
- `--no-lan` 临时强制仅回环地址：忽略环境变量与 `.env` 中的 `DD_LAN_ACCESS` 与 `HOST`，绑定 `127.0.0.1`，不改写 `DD_AUTH_MODE`；与 `--lan` 互斥，也不能与非回环 `--host` 组合（退出码 `2`），可与回环 `--host` 组合。
- `--host` 指向非回环地址时同样进入局域网模式并强制 `password` 模式，覆盖环境变量或 `.env` 中的 `DD_AUTH_MODE=off`；`--host` 指向回环地址时覆盖环境变量中的非回环 `HOST`，认证模式按回环规则决定（未设置 `DD_AUTH_MODE` 时可为 `off`）。环境变量显式设置 `DD_LAN_ACCESS=1` 时，与其冲突的回环 `--host` 仍在启动阶段失败（`--no-lan` 显式覆盖时除外）。
- `--port` 覆盖本次首选端口，只接受 `1-65535` 之间的整数；非法值、未知选项、缺少参数或多余位置参数以用法错误输出到 stderr 并退出 `2`，不像 `PORT` 环境变量那样回退到 `8765`。`--help` 输出帮助到 stdout 并退出 `0`。
- 防火墙规则只允许本地子网访问服务的实际监听 TCP 端口（默认 `8765`，自动退避时按日志实际端口），不使用“允许所有来源”；端口规则见 [端口自动退避与单实例运行控制](port-auto-fallback.md)，各平台防火墙示例见 [runbook](../runbook.md#局域网访问)。
- 仍然不提供 HTTPS。密码和会话在局域网上是明文传输；跨不可信网络时应使用 VPN 或 HTTPS 反向代理，这不在本功能范围内。
- 局域网模式会关闭 Helmet 的 HSTS、COOP 和 CSP `upgrade-insecure-requests`。否则浏览器会把 HTTP 页面里的资源升级到 HTTPS，导致局域网页面空白或资源加载失败。
- 运行模式与切换：内置默认与当前部署默认均为仅本机免密（`127.0.0.1` + `DD_AUTH_MODE=off`）；另支持仅本机密码（`HOST=127.0.0.1` + `DD_AUTH_MODE=password`）、局域网（`DD_LAN_ACCESS=1` 或 `--lan`）与固定局域网 IP（`HOST=<局域网 IP>` + `DD_AUTH_MODE=password`，仅适用于已设密实例）。持久切换在停止服务后修改 `.env` 并重启，临时切换使用命令行选项；完整对照、步骤与冲突规则见 [runbook 的运行模式与切换](../runbook.md#运行模式与切换)。密码哈希跨模式保留；从免密切到密码后旧的免密会话不能继续访问受保护 API。

## 机制

```mermaid
flowchart TD
  A["解析顺序：命令行 > 环境变量 > .env"] --> B{"本次为局域网模式?"}
  B -- "否" --> L["127.0.0.1 + 现有认证模式"]
  B -- "是" --> H["--lan 绑定 0.0.0.0，--host 使用指定地址"]
  H --> P["password 模式（命令行局域网模式覆盖 off）"]
  P --> S{"已设置密码?"}
  S -- "否" --> O["仅 localhost 可 setup"]
  S -- "是" --> Q["局域网登录"]
```

图示的“仅 localhost 可 setup”成立的前提是服务监听了回环地址；`HOST` 或 `--host` 指向具体非回环地址时不会监听回环，该路径不可用。首次启用局域网请使用 `DD_LAN_ACCESS=1` 或 `--lan`，完成设密后再考虑固定 `HOST` / `--host`。未传命令行局域网选项时，`DD_LAN_ACCESS=1` 与显式 `DD_AUTH_MODE=off`、回环 `HOST` 的冲突仍按原规则启动失败；`DD_LIFECYCLE_CONTROL` 非 `off` 时，局域网地址（含命令行选项产生）仍启动失败。

## 失败与回退

- 局域网地址提示“首次设置需要在服务器本机完成”：在服务器本机打开日志显示的实际回环地址（默认 `http://127.0.0.1:8765/`）完成设置。用固定 `HOST=<局域网 IP>` 启动时，回环地址并未监听，无法用这条路径完成首次设密；先改用 `DD_LAN_ACCESS=1` 完成设密，再切换固定 `HOST`。
- 其他设备连不上：检查服务器防火墙是否允许实际监听 TCP 端口且仅限本地子网，并确认服务器当前局域网 IP 与实际端口。
- 想临时以局域网模式启动且不修改 `.env`：使用 `pnpm start -- --lan` 或 `pnpm ops start --lan`；需要指定地址或端口时加 `--host <地址>` / `--port <端口>`。已有实例需要直接替换时用 `pnpm ops restart --lan --host <地址> --port <端口>`，不必手工查找 PID。从局域网或固定 IP 实例临时切回仅回环时使用 `--no-lan`（例如 `pnpm ops restart --no-lan` 或 `pnpm start -- --no-lan`），它覆盖本轮环境与 `.env` 的 `DD_LAN_ACCESS` 与 `HOST`，不改写 `.env`；下次启动仍按原有 `.env` 与环境变量决定。
- 命令行启动报 `--lan 不能与回环地址 --host`、`--no-lan 不能与非回环地址 --host` 或 `无效的 --port`：这是用法错误（退出码 `2`），修正或去掉对应选项后重试；不要同时传 `--lan` 和回环 `--host`，或同时传 `--no-lan` 与非回环 `--host`。
- 命令行启动报 `DD_LAN_ACCESS=1 cannot be combined with a loopback --host`：删除环境或 `.env` 中的 `DD_LAN_ACCESS=1`，或改用非回环 `--host`。
- 想恢复仅本机：停止服务，从 `.env` 和当前进程环境中移除 `DD_LAN_ACCESS`，并设置 `HOST=127.0.0.1` 后重启；两项必须同时处理，只移除一项或只改 `HOST` 会启动失败。命令行启动时不再传 `--lan` 与非回环 `--host`。
- 想恢复免密：在仅本机配置基础上把 `DD_AUTH_MODE` 设为 `off`（或删除该行）；非回环地址不允许免密。仅本机密码与仅本机免密之间只切换 `DD_AUTH_MODE` 后重启。
- 想切换为固定局域网 IP：先以 `DD_LAN_ACCESS=1` 或 `--lan` 完成首次设密，再把 `.env` 改为 `HOST=<局域网 IP>` 与 `DD_AUTH_MODE=password`、移除 `DD_LAN_ACCESS` 后重启；固定 IP 不监听回环，且必须是本机当前接口地址。切回局域网或仅本机时删除固定 `HOST` 并按目标模式设置。内网 IP 易变时不建议固定 IP，优先保持 `0.0.0.0` 并配合 DHCP 保留或稳定主机名。
- 内网 IP 意外变更导致固定地址失效：`ops status` 报 `host_changed`，`ops check` 失败；确认无运行中任务后执行 `pnpm ops restart --lan --force`（或 `pnpm ops restart --lan --host <当前本机IP> --force`）回收旧 PID 并以可达地址重启；记录不一致时需按端口与 PID 手工核对。Windows 可能允许绑定非本机 IP 并显示 `LISTENING`，但请求会发往局域网中持有该地址的其他设备，不能以启动成功判断地址可用。
- 忘记密码：当前没有改密界面；停止服务后删除 settings 中的 `auth.password_hash` 并清空 `sessions` 表，再启动。只删除密码哈希不会让旧会话失效。

## 验证

- 默认启动仍为 `127.0.0.1`、`DD_AUTH_MODE=off`。
- `pnpm dev` 与 `pnpm start` 都能在 `8765` 提供页面；`pnpm dev` 从 `apps/server` 启动时仍按仓库根解析静态资源与数据目录。
- 仓库根 `.env` 能被 `pnpm dev` / `pnpm start` 加载；进程环境变量优先，修改后重启生效。
- `DD_LAN_ACCESS=1` 启动后：本机 `/auth/status` 的 `setupAllowed=true`；局域网地址的 `setupAllowed=false`；局域网 `POST /auth/setup` 返回 `403 SETUP_LOCAL_ONLY`。
- 本机完成首次设密后，局域网地址可以登录；未登录访问受保护 API 返回 `401 AUTH_REQUIRED`。
- `pnpm check` 与生产构建通过；实际入口从本机和局域网 IP 各走查一次。
- 命令行选项：`--help` 退出 `0`；`--lan`/`--host`/`--port` 覆盖环境变量与 `.env` 的本轮配置且不改写 `.env`；`--lan` 与非回环 `--host` 强制 `password` 与 `lanAccess=true`；`--lan` + 回环 `--host`、非法 `--port`、未知选项退出 `2` 并输出错误到 stderr；`ops start --lan --port <端口>` 以生效后的地址与端口做预检并转发选项。
- 2026-12-14 实测：启动日志打印 `http://<局域网 IP>:8765/`；本机 `/auth/status` 的 `setupAllowed=true`，局域网地址为 `false`；局域网 `POST /auth/setup` 返回 `403 SETUP_LOCAL_ONLY`；局域网页面显示“首次设置需要在服务器本机完成”，且无控制台错误。
- 2026-12-14 补充实测：`HOST=<局域网 IP>` + `DD_AUTH_MODE=password` 首次启动时 `127.0.0.1` 拒绝连接，LAN 地址 `setupAllowed=false`；首次启用必须使用 `DD_LAN_ACCESS=1`。
- 2026-12-16 实测：具体命令与结果见下方“命令行选项实测”小节。
- 2026-12-17 实测：`pnpm test:ops` 覆盖 `ops restart` 的实例锁不一致拒绝停止、显式选项重启与无选项保持模式；在临时数据目录与临时端口上用真实构建验证 `ops restart --host 127.0.0.1 --port <新端口>` 停止旧实例、清理旧记录/锁并在新端口健康启动。
- 2026-12-19 实测：`pnpm test:ops` 新增覆盖固定监听地址分类与预检、`ops status` 的 `host_changed`、`ops check` 对失效配置/运行记录的失败、失效实例 `ops stop --force` 回收与记录不一致拒绝、`ops restart --lan --force` 回收重启；服务端 `host-bind` 测试覆盖通配/回环/主机名/本机 IPv4/IPv6/非本机地址与监听前拒绝。详细命令与证据见 [SPEC-0014](lan-host-stability.md)。

### 命令行选项实测

2026-12-16 在 Windows 11、Node `v24.21.0`、pnpm `12.4.1` 上，使用临时数据目录与临时端口实测（未触碰 `8765` 上已有实例）：

- `pnpm check` 与 `pnpm build` 通过；Biome 仅保留仓库存量 warning。
- `node apps/server/dist/index.js --help` 退出 `0` 并输出选项；`--lan --host 127.0.0.1`、`--port bad`、`--unknown` 均退出 `2`，错误输出到 stderr。
- 在环境变量 `HOST=127.0.0.1`、`DD_AUTH_MODE=off`、`DD_LAN_ACCESS=0` 下，`--lan` 与 `--host 0.0.0.0` 都能启动：`runtime-port.json` 记录 `host=0.0.0.0`；本机 `/api/v1/auth/status` 返回 `authMode=password`、`lanAccess=true`、`setupAllowed=true`；从局域网地址 `192.168.0.104` 访问同一临时端口返回 `setupAllowed=false`；日志包含 `LAN access enabled` 与局域网 URL。
- `pnpm ops start --lan --port <临时端口>` 启动成功，运行记录为 `host=0.0.0.0` 且 `authMode=password`、`lanAccess=true`、`setupAllowed=true`。
- `pnpm start -- --lan --host 127.0.0.1` 参数成功转发到服务入口并按冲突退出 `2`；`pnpm run start -- --help` 输出服务帮助并退出 `0`（pnpm 12 会拦截 `pnpm start -- --help`，因此帮助使用 `pnpm run start -- --help` 或直接调用 node 入口）。
