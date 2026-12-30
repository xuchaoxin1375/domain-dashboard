# 启动、配置与数据运维

- 适用版本：`0.2.1`
- 验证基线：Windows 11、Node `24.21.0`、pnpm `12.4.1`，验证日期 2026-12-15
- 读者：在本机或可信局域网部署、重启和备份这个控制台的人
- 相关：[README](../README.md)、[局域网访问](design/lan-access.md)、[本地认证模式](design/auth-mode.md)

## 前提与依赖

### 平台与验证范围

- 已实测：Windows 11、Node `24.21.0`、pnpm `12.4.1`、PowerShell（2026-12-15）。
- 未实测：macOS 与 Linux（x64/arm64）使用相同的 pnpm 命令和 Node 运行时；下文给出对应的 bash/zsh 命令，但尚未在这些平台执行验收。
- 部署形态：单个 Node 进程同时提供 API 与构建后的前端静态资源，默认前台运行。仓库不提供 Docker、systemd、PM2 或 Windows 服务配置；需要常驻时由系统现有的进程管理器托管。
- 所有命令都在仓库根目录执行。`pnpm dev` 会在 `apps/server` 下启动服务，但配置、数据和静态资源路径仍按仓库根解析。

### 依赖清单

| 依赖 | 版本或范围 | 作用 | 说明 |
| --- | --- | --- | --- |
| Node.js | `24.x`（验证基线 `24.21.0`） | 运行时、构建与测试 | 根 [package.json](../package.json) 声明 `engines.node` 为 `>=24 <25`；低于 24 未验证 |
| pnpm | `12.x`（验证基线 `12.4.1`） | 依赖安装与脚本执行 | 根 [package.json](../package.json) 的 `packageManager` 固定 `pnpm@12.4.1` 并声明 `engines.pnpm` 为 `>=12 <13`；未安装时执行 `npm i -g pnpm@12`，不要混用 npm/yarn 安装项目依赖 |
| SQLite 驱动 | `better-sqlite3@13.2.0` | 内嵌 SQLite 数据库 | 包内自带 `win32-x64/arm64`、`darwin-x64/arm64`、`linux-x64/arm64`、`linuxmusl-x64/arm64` 预编译产物；该范围外的平台或架构没有预编译，需要自行按 `better-sqlite3` 上游说明编译或更换环境，支持范围内通常不需要 Python 或 C/C++ 编译工具 |
| 构建与开发工具 | 按 [pnpm-lock.yaml](../pnpm-lock.yaml) 锁定 | TypeScript、Vite、esbuild、Biome、Vitest 等 | 由 `pnpm install` 安装，平台相关二进制由 pnpm 按当前系统选择；`pnpm start` 每次启动都会先完整构建，因此 `devDependencies` 也是部署依赖，不要使用 `pnpm install --prod` |
| Git | 任意近期版本 | 拉取代码更新 | 仅在 `git pull` 更新时使用，运行服务本身不需要 |

- 首次 `pnpm install` 需要访问 npm registry；真实账号的连接测试、同步与 NS 变更需要访问注册商 API；服务本身不依赖外部数据库、缓存或消息队列。
- 账号凭据的唯一配置真源是 `~/Desktop/deploy_configs/domain_accounts/` 目录，在无桌面目录的 Linux 服务器上请用 `DD_ACCOUNTS_DIR` 覆盖，见[配置](#配置)。

### 端口与网络

- 入站：默认只监听回环地址 `127.0.0.1:8765`。`PORT` 是首选端口；被其他进程占用时默认自动尝试后续最多 20 个端口，实际端口记录在数据目录的 `runtime-port.json` 并打印在启动日志中。设置 `DD_PORT_AUTO=0` 可禁用自动退避。局域网模式监听 `0.0.0.0`，需要按实际端口放行 TCP 且只限本地子网。
- 出站：真实账号的连接测试、同步与 NS 变更通过 HTTPS 访问 `https://spaceship.dev`、`https://developers.hostinger.com`、`https://api.openprovider.eu`、`https://www.namesilo.com`；注册局 WHOIS/RDAP 查询会访问 `https://data.iana.org/rdap/dns.json`、各注册局 RDAP HTTPS 服务，必要时回退到 TCP 43 端口的 WHOIS(先访问 `whois.iana.org` 再访问注册局/注册商 WHOIS)。Mock 账号、本地域名列表与不使用 WHOIS 查询的本机操作不需要出站；无外网时 WHOIS 查询项返回失败或超时，不影响本地数据。
- 首次依赖安装与更新代码需要访问 npm registry 和 Git 仓库。
- 首次启动会在仓库根目录创建 `data/`（已在 `.gitignore` 中排除），可用 `DD_DATA_DIR` 指向其他目录。

## 启动

### 本地开发

PowerShell 与 bash/zsh 命令相同：

```shell
pnpm install
pnpm dev
```

`pnpm dev` 会先构建 `packages/shared`，再以 watch 模式构建前端并启动服务端。打开启动日志显示的实际地址（默认 <http://127.0.0.1:8765/>，端口被占用时会自动退避）；首次运行会在根目录创建 `data/`、会话密钥和主密钥。

### 本地生产模式

```shell
pnpm install
pnpm start
```

`pnpm start` 会先执行完整构建，再用 Node 启动 `apps/server/dist/index.js`。适合日常使用；每次启动都会重新构建。

需要常驻运行且不想每次启动都重新构建时，先在仓库根目录执行 `pnpm build`，再由进程管理器运行 `node apps/server/dist/index.js`；更新代码后重新构建并重启服务。进程管理器需使用与 `pnpm start` 相同的用户、仓库根目录和 `.env`/环境变量。

由 agent 或自动化工具启动、重启常驻服务时，必须保持现有实例的运行模式与可用性（变更或停机前先经用户确认）；后台启动不得弹出可见的 `cmd`/`pwsh`/`node` 控制台窗口，并须脱离工具 shell 的作业对象。不能只依赖 `Start-Process -WindowStyle Hidden`，也不能以为用 WMI/CIM 启动 `cmd.exe` 就不会弹窗（仍可能创建可见控制台）；应使用隐藏启动器或无窗口进程，并在启动命令退出后的独立调用中复核进程存活、健康接口、端口与运行模式，交付前用 `pnpm ops status --json` 核对 `mode`/`authMode`/`port`/`buildChanged`。

### 停止、重启与端口

- 前台运行时按 `Ctrl+C` 停止；等待进程退出后再启动新实例。
- 首选端口被占用时服务会自动尝试后续端口，实际地址以启动日志或 `pnpm ops status` 为准；需要排查占用进程时，把下面命令中的 `8765` 替换为实际端口。

PowerShell：

```powershell
Get-NetTCPConnection -LocalPort 8765 -State Listen |
  Select-Object LocalAddress, LocalPort, OwningProcess
```

bash/zsh（Linux，如看不到进程名可加 `sudo`）：

```bash
ss -ltnp | grep ':8765'
```

bash/zsh（macOS）：

```bash
lsof -nP -iTCP:8765 -sTCP:LISTEN
```

- 确认是该项目的旧实例后停止：PowerShell 用 `Stop-Process -Id <PID>`，bash/zsh 用 `kill <PID>`。
- 不要同时运行多个实例：同一数据目录使用 `server.lock` 单实例锁，第二个进程会被拒绝；确需并行时使用不同的 `DD_DATA_DIR` 与端口。
- 本地封装可通过宿主注入 `DD_APP_SHELL` 与 `DD_LIFECYCLE_CONTROL`（或 Electron preload 桥）在顶栏管理员菜单显示停止/重启/退出入口；普通浏览器与局域网实例默认隐藏。服务端生命周期接口仅接受回环请求并通过认证、CSRF、Host 校验，详见 [应用运行形态与生命周期控制](design/app-lifecycle.md)。

### 验证启动

以下命令按默认端口 `8765`；发生自动退避时替换为日志显示的实际端口，或直接运行 `pnpm ops status`。

PowerShell：

```powershell
Invoke-RestMethod http://127.0.0.1:8765/api/v1/health
Invoke-RestMethod http://127.0.0.1:8765/api/v1/auth/status
```

bash/zsh：

```bash
curl -s http://127.0.0.1:8765/api/v1/health
curl -s http://127.0.0.1:8765/api/v1/auth/status
```

- 健康接口返回 `status: "ok"`、`database: "ok"`、`startedAt` 与 `buildChanged`；`buildChanged: true` 表示 `apps/server/dist` 已有新构建而当前进程仍运行旧代码。
- 页面能打开，浏览器控制台无资源加载错误。
- 日志出现 `Server listening at http://127.0.0.1:<实际端口>`；首选端口被占用时还会打印退避警告，局域网模式打印包含实际端口的局域网地址。

## 部署与运维脚本

[scripts/ops.mjs](../scripts/ops.mjs) 是基于 Node 标准库的跨平台本地部署与运维入口，不需要额外安装依赖。脚本可在任意目录执行，脚本自身按位置定位仓库根目录，选项中的相对路径按当前目录解析。完整说明与示例可用 `node scripts/ops.mjs --help` 或 `pnpm ops --help` 查看；当前实际验证仅在 Windows 11 完成，macOS/Linux 尚未实测。

| 命令 | 作用 | 写入行为与前置 |
| --- | --- | --- |
| `pnpm ops check` | 检查 Node/pnpm 版本、锁文件、仓库与数据目录权限、`.env`、构建产物、端口占用、配置与运行记录中的固定监听地址及已有实例 | 只读；已有本服务实例时通过并显示实际地址；固定监听地址不属于本机或运行记录地址失效时失败；首选端口被占用时提示将自动退避的首个可用端口 |
| `pnpm ops setup` | 不存在 `.env` 时从 `.env.example` 创建，再执行 `pnpm install --frozen-lockfile`、`pnpm build` | 不覆盖已有 `.env`；要求 Node 24.x 与 pnpm 12.x |
| `pnpm ops start` | 启动已构建的服务，`Ctrl+C` 停止；支持 `--lan`、`--no-lan`、`--host <地址>`、`--port <端口>` 覆盖本次启动 | 要求已执行 `setup` 或 `pnpm build`；非回环、非通配的字面 IP 必须属于本机当前接口，否则启动前失败并列出当前本机 IPv4；已有实例则提示实际地址；默认自动退避端口，`DD_PORT_AUTO=0` 时要求精确 `PORT` |
| `pnpm ops stop` | 校验运行记录、健康身份与实例锁后，通过本机运维控制通道优雅停止当前实例并清理运行文件；已停止时退出 `0`；支持 `--force` | 运行记录、PID、锁或令牌校验失败时拒绝且不杀进程；存在运行中任务时默认拒绝，`--force` 才跳过保护并可能中断任务；无控制通道的旧实例需 `--force` 回退信号并提示未确认优雅关闭；固定监听地址已非本机时，仅 PID、实例锁与运维控制记录一致且显式 `--force` 才回退信号并清理状态 |
| `pnpm ops restart` | 先按 `stop` 同一安全流程停止当前实例，再按同一组 `--lan`、`--no-lan`、`--host <地址>`、`--port <端口>` 选项前台重启已构建服务；支持 `--force`；不传选项时保持当前实例的监听地址、端口与认证模式 | 要求已执行 `setup` 或 `pnpm build`；没有运行实例时等同 `start`；目标监听地址预检在停止旧实例前执行；运行记录、健康身份、实例锁或控制令牌校验失败时拒绝且不杀进程；忙碌任务默认拒绝；选项不改写 `.env` |
| `pnpm ops status` | 读取运行时记录并请求 `/api/v1/health` 与 `/api/v1/auth/status`，输出状态、模式、监听地址、入口 URL、认证模式、版本、运行时长、`startedAt` 与 `buildChanged`；支持 `--json` | 只读；未运行、记录过期/损坏、固定监听地址已不属于本机、健康不可达或发现健康服务但无法验证记录时退出 `1`，`--json` 输出带 `reason` 的单个 JSON 对象 |
| `pnpm ops backup --out <目录>` | 停止服务后备份 `DD_DATA_DIR`（默认 `data/`） | 备份目录必须在仓库外；服务运行或实例仍在启动时拒绝；备份包含 `master.key` 与账号凭据 |
| `pnpm ops restore --from <备份目录> --safety-out <目录>` | 停止服务后从备份恢复数据目录 | 当前数据目录存在时必须提供 `--safety-out` 先保存安全备份；服务运行或实例仍在启动时拒绝 |
| `pnpm ops cleanup-mock` | 预览数据目录中的 Mock 账号及其域名数量 | 只读，不修改数据库；`--apply --backup-out <目录>` 会先要求服务停止并在仓库外完整备份数据目录，再在事务中删除 `kind=mock` 账号及其域名，真实账号不受影响 |
| `pnpm ops update --backup-out <目录>` | 停止服务、备份数据、`git pull --ff-only`、安装依赖并构建 | 要求 Git 且工作区无未提交改动；存在数据目录时必须提供 `--backup-out`；失败不自动回滚代码，但保留数据备份 |

首次部署与启动：

```shell
pnpm ops check
pnpm ops setup
pnpm ops start
```

`pnpm ops start` 支持以下本次启动覆盖选项，等价于直接向服务入口传同名选项；优先级为命令行 > 进程环境变量 > `.env`，不改写 `.env`：

| 选项 | 作用 |
| --- | --- |
| `--lan` | `start`/`restart`：以局域网模式启动，绑定 `0.0.0.0` 并强制 `password` 认证，覆盖本轮 `.env`/环境变量中的 `HOST` 与 `DD_AUTH_MODE=off` |
| `--no-lan` | `start`/`restart`：临时强制仅回环地址，忽略环境与 `.env` 中的 `DD_LAN_ACCESS` 与 `HOST`，绑定 `127.0.0.1`；不改写 `DD_AUTH_MODE`；与 `--lan` 或非回环 `--host` 互斥（退出码 `2`） |
| `--host <地址>` | `start`/`restart`：覆盖本轮监听地址；指向非回环地址时强制 `password` 认证与局域网模式，与 `--lan` 组合时使用指定非回环地址；字面 IP 必须是本机当前接口地址，否则用法错误退出 `2` |
| `--port <端口>` | `start`/`restart`：覆盖本轮首选端口，只接受 `1-65535` 之间的整数；非法值以用法错误退出 `2` |
| `--force` | `stop`/`restart`：跳过运行中任务保护；优雅关闭超时后允许强制结束进程并提示任务中断风险；固定监听地址已非本机时，在 PID、实例锁与运维控制记录一致前提下允许回退信号结束进程并清理运行记录 |
| `--json` | `status`：stdout 只输出单个 JSON 对象，失败时同样输出 `{ running: false, reason, message }` 并以退出码 `1` 结束 |

这些模式选项仅用于 `start`、`stop` 与 `restart`；`check`、`status`、`backup`、`restore`、`update` 仍只读取 `.env` 与进程环境变量。`ops stop/restart` 通过数据目录的 `ops-control.json` 向当前实例的本机运维控制接口鉴权并确认忙碌任务；控制令牌不会显示在命令输出、日志或状态中。旧版本实例没有该控制接口时默认拒绝停止/重启，显式 `--force` 才会回退操作系统信号并提示未确认优雅关闭。

启动与预检会校验生效的监听地址：通配地址（`0.0.0.0`、`::`）、回环地址与主机名保持原行为；非回环、非通配的字面 IP 必须属于本机当前 `os.networkInterfaces()` 中的接口地址，否则服务入口与 `ops start/restart/check` 在监听、写运行记录或停止实例前失败并列出当前本机 IPv4。Windows 可能允许进程绑定不属于本机的 IP 仍显示 `LISTENING`，但请求会发往局域网中持有该地址的其他设备，因此不能用“启动成功”判断地址有效。长期局域网运行优先使用 `--lan` 或 `DD_LAN_ACCESS=1` 绑定 `0.0.0.0`，内网 IP 变更后仍可通过新地址访问；固定 `HOST`/`--host` 只用于地址稳定的实例，其他成员访问地址稳定可配合 DHCP 保留或主机名。完整机制与恢复流程见 [SPEC-0014](design/lan-host-stability.md)。

另开终端验证服务状态：

```shell
pnpm ops status
pnpm ops status --json
```

`ops status` 输出地址（健康接口）、状态、数据库、版本、运行时长、运行模式、监听地址、适用的本机/局域网入口、认证模式、启动时间与构建状态；固定非回环地址不显示不存在的回环入口。`--json` 成功时字段为 `running`、`status`、`database`、`version`、`uptimeSeconds`、`startedAt`、`buildChanged`、`mode`、`bindHost`、`port`、`localUrl`、`lanUrls`、`authMode`、`healthUrl`；失败时输出 `{ running: false, reason, message }`（`reason` 为 `not_running`、`stale_record`、`invalid_record`、`host_changed`、`unreachable` 或 `unverifiable`）并退出 `1`。`host_changed` 表示运行记录的固定监听 IP 已不属于本机，`message` 会列出当前本机 IPv4 与恢复命令，`ops status` 不会向该失效地址发起健康请求。确认无运行中任务后执行 `pnpm ops restart --lan --force` 或 `pnpm ops restart --lan --host <当前本机IP> --force` 重新启动；存在身份不一致时即使 `--force` 也拒绝停止，需要按端口和 PID 手工核对。

停止服务后的备份、恢复与更新示例：

```shell
pnpm ops backup --out /path/to/backup
pnpm ops restore --from /path/to/backup/domain-dashboard-20261215-103000 --safety-out /path/to/backup
pnpm ops cleanup-mock
pnpm ops cleanup-mock --apply --backup-out /path/to/backup
pnpm ops update --backup-out /path/to/backup
```

清理 Electron/便携包数据目录中的 Mock 数据时，先停止对应应用或服务，再把 `DD_DATA_DIR` 指向 profile 数据目录后执行预览与确认清理（路径按当前平台替换）：

```shell
DD_DATA_DIR=/path/to/profile/data pnpm ops cleanup-mock
DD_DATA_DIR=/path/to/profile/data pnpm ops cleanup-mock --apply --backup-out /path/to/backup
```

PowerShell 使用 `$env:DD_DATA_DIR = "C:/Users/<用户>/AppData/Local/domain-dashboard/data"` 后再执行同名 `pnpm ops` 命令。

- 脚本运行本身只使用 Node 24.x 标准库，不新增项目依赖；`check` 会校验 pnpm 12.x，`setup`/`update` 调用 pnpm，`update` 还要求 Git。
- 命令退出码：`0` 成功，`1` 运行失败，`2` 用法错误；错误与进度输出到 stderr，常规结果输出到 stdout。
- `setup` 创建的默认 `.env` 仍为仅回环免密；局域网配置可使用 `--lan`/`--host`/`--port` 命令行选项，或按[运行模式与切换](#运行模式与切换)修改 `.env` / 环境变量后再启动。
- `restore` 会校验备份中的数据库文件与 `master.key` 同时存在，并用临时目录完成替换；当前数据的安全备份路径会在结束时列出。
- 端口自动退避与单实例锁的完整规则见 [端口自动退避与单实例运行控制](design/port-auto-fallback.md)。
- 面向普通用户的 Windows 便携包见下一节；Windows 便携包的 Inno Setup 安装包（`setup.exe`）仍作为后续步骤，设计见 [Windows 普通用户分发包设计](design/windows-package.md)；独立桌面窗口应用见 [Electron Windows 桌面应用](#electron-windows-桌面应用)。

## Windows 便携包

面向不熟悉终端的 Windows 10/11 x64 用户，生成免安装便携包：解压后双击 `start.cmd` 启动后台服务并打开默认浏览器，双击 `stop.cmd` 停止。详细设计、目标环境已有 Node 24.x 时的精简版说明与验收范围见 [Windows 普通用户分发包设计](design/windows-package.md)。

构建端要求 Windows x64、Node 24.x 与 pnpm 12.x。默认生成内置 Node 24.21.0 运行时的便携包：

```shell
pnpm package:windows
```

目标机器已安装 Node 24.x 且 `node` 在 PATH 中时，可生成不内置运行时的精简版：

```shell
node scripts/package-windows.mjs --runtime system
```

- 产物输出到 `dist/windows/`（已被 `.gitignore` 排除），同时生成同名 `.sha256` 校验文件；可用 `--out <目录>` 更改输出位置，`--skip-build` 复用已有构建产物，`--node-zip <文件>` 复用本地官方 Node win-x64 压缩包（会校验 SHA-256）。
- 打包脚本会执行 `pnpm install --frozen-lockfile`、`pnpm build`、`pnpm deploy --prod`、载荷清单校验和临时数据目录冒烟测试（健康接口与首页）；任何一步失败都不输出残缺包。
- 两种形态都需要构建端 Node 24.x 与 pnpm 12.x；`--runtime system` 不会下载或内置 Node 运行时。

使用步骤：

1. 把 zip 完整解压到任意可写目录。
2. 双击 `start.cmd` 启动后台服务并打开实际监听地址（默认 <http://127.0.0.1:8765/>；被占用时自动退避并打开后续实际端口）；服务已在运行时只打开实际地址。
3. 双击 `stop.cmd` 停止服务；数据保存在 `%LOCALAPPDATA%\domain-dashboard\data`，日志在同级 `logs/`，可选配置为同级 `.env`。
4. 从源码部署迁移时，先停止旧服务，再把旧目录的整个 `data/` 复制到 `%LOCALAPPDATA%\domain-dashboard\data`，不要遗漏 `master.key`。

- 端口自动退避默认开启（首选端口起最多 20 个端口）；如需固定端口，在 `%LOCALAPPDATA%\domain-dashboard\.env` 中设置 `DD_PORT_AUTO=0`。局域网防火墙按日志实际端口放行。
- 内置运行时版无需预装 Node.js、pnpm、Git、Python 或 Docker；`system-node` 精简版只需要目标机器 PATH 中存在 Node 24.x，仍不需要 pnpm、Git、Python 或 Docker。
- 首版不包含 `setup.exe` 安装器、开机自启、系统服务与托盘常驻；Inno Setup 安装包需要先准备 Inno Setup 6，作为后续步骤。
- 当前验证范围：已在 Windows 11 x64 上生成并验证两种便携包、启动/停止脚本、重复启动、端口自动退避与临时数据目录；尚未在无 Node/pnpm/Git 的干净 Windows 虚拟机或普通用户账户完成最终验收，macOS/Linux 未处理。

## Electron Windows 桌面应用

面向希望以独立桌面窗口使用控制台的 Windows 10/11 x64 用户：单个 NSIS 每用户安装器，无需管理员权限，不需要预装 Node.js、pnpm、Git、Python 或 Docker；设计与验收范围见 [Electron Windows 桌面应用设计](design/electron-desktop.md)。原有纯 Web、源码部署与 Windows 便携包保持不变。

构建端要求 Windows x64、Node.js 24.x、pnpm 12.x 与可用网络（首次安装 Electron 运行时与 electron-builder 工具链需要下载；国内网络可使用镜像变量）。先安装依赖并确保 Electron 运行时已下载，再生成安装器：

```shell
pnpm install
pnpm package:electron
```

- 产物输出到 `dist/windows/domain-dashboard-<version>-win-x64-setup.exe` 与同名 `.sha256`；可用 `--out <目录>` 更改输出位置，`--skip-build` 复用已有构建产物，`--keep-work` 保留临时工作目录；`node scripts/package-electron.mjs --help` 查看说明。
- 首次安装 Electron 运行时若网络较慢，可在当前终端临时设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 与 `ELECTRON_CUSTOM_DIR="{{ version }}"` 后执行 `pnpm install`；如果二进制仍未下载，执行 `node apps/desktop/node_modules/electron/install.js`。electron-builder 工具链下载失败时可在当前终端设置 `ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/` 后重试；不要把镜像地址写入项目配置。
- 若 `pnpm install` 报 `ERR_PNPM_IGNORED_BUILDS`（升级 Electron/electron-builder 工具链后可能出现），只在 `pnpm-workspace.yaml` 的 `allowBuilds` 放行实际需要的安装脚本，再执行 `pnpm install` 并确认 `apps/desktop/node_modules/electron/dist/electron.exe` 存在；不要关闭全局构建脚本保护。
- 打包脚本执行 `pnpm install --frozen-lockfile`、`pnpm build`、服务端 `pnpm deploy --prod`、Electron 载荷校验、服务端载荷冒烟、electron-builder NSIS 打包与解包应用冒烟（启动服务与页面、全新数据目录无 Mock 种子、单实例、关闭清理；冒烟期间会短暂显示桌面窗口）；任何一步失败都不写出或覆盖最终安装器。
- 安装器每用户安装，不需要管理员权限，安装到 `%LOCALAPPDATA%\Programs\domain-dashboard`，创建开始菜单与桌面快捷方式及卸载器。卸载删除应用文件、快捷方式与卸载器，默认保留 `%LOCALAPPDATA%\domain-dashboard`（数据、日志与 `.env`）；彻底清理需手动删除该目录。
- 发布升级给已安装用户：保持 `appId`（`com.domaindashboard.desktop`）、`productName`（`Domain Dashboard`）、应用包名 `domain-dashboard` 与 `nsis.oneClick`/`perMachine: false` 不变，只递增根 `package.json` 的 `version`（产物名、应用与 exe 版本、卸载登记 `DisplayVersion` 都来自它），执行 `pnpm check`、`pnpm build`、`pnpm package:electron` 生成新的 `setup.exe` 与同名 `.sha256` 并一并分发。用户侧更新步骤：
  1. 关闭桌面应用，并按需备份 `%LOCALAPPDATA%\domain-dashboard\data`。
  2. 运行新版 `domain-dashboard-<version>-win-x64-setup.exe`。
  3. 启动后确认功能正常，并可在 **应用和功能** 看到 `DisplayVersion` 已更新，数据目录、`.env` 与凭据保留。
- 覆盖升级复用同一安装目录和 HKCU 卸载登记项，不会并列安装第二份应用；修改 `appId`、`productName`、应用包名或安装模式会生成重复安装。`%LOCALAPPDATA%\domain-dashboard-updater\installer.exe` 是 electron-builder 的安装器副本缓存（每次安装覆盖，卸载不保证清理），不是另一份已安装应用。首版无自动更新，分发新安装器即更新方式。
- 桌面应用与便携包共用 `%LOCALAPPDATA%\domain-dashboard`：`data/`（SQLite、`master.key`、`session-secret`、运行时记录/锁）、`logs/`（`desktop.log`、`server.out.log`、`server.err.log`）、可选 `.env` 与 `electron/`（Electron/Chromium 缓存，可删除重建，不进入备份）。已有源码或便携包数据无需转换；升级前建议关闭应用并备份整个 `data/`。
- 桌面应用读取 `%LOCALAPPDATA%\domain-dashboard\.env`（与 Windows 便携包相同，已存在的进程环境变量优先），但强制 `DD_DATA_DIR=%LOCALAPPDATA%\domain-dashboard\data`、`DD_APP_SHELL=electron`、`DD_LIFECYCLE_CONTROL=off`，其余配置（`HOST`、`PORT`、`DD_PORT_AUTO`、`DD_AUTH_MODE`、`DD_LAN_ACCESS` 等）按现有规则生效；桌面壳不提供停止服务入口，顶栏管理员菜单显示“退出应用”“重启服务”，存在运行中任务时列出任务计数并二次确认。
- 启动后使用 Electron 内置 Node（Electron 45.7.0 为 Node 24.23.0）运行服务端；默认仍为 `127.0.0.1:8765`，被占用时自动退避并加载实际端口。服务启动失败、健康检查超时或运行中异常退出时显示内置错误页（原因、日志目录、“重新启动”“退出应用”），不自动循环重启；点击关闭窗口会先优雅停止服务，存在运行中任务时弹出原生确认。
- 单实例：重复启动桌面应用只聚焦已有窗口；如果同一数据目录的运行时记录表明已有本地服务运行（例如便携包或源码实例），弹出提示并允许在默认浏览器打开或退出，不接管或并行启动第二个服务。
- 回退或重装：先关闭桌面应用（避免 Windows 文件占用），再运行新版或旧版安装器覆盖应用文件；应用目录与 profile 数据分离，数据库迁移不自动回滚，回退前保留升级前数据备份。首版不签名，Windows SmartScreen 可能提示；不包含自动更新、托盘常驻、开机自启与 macOS/Linux 分发包。Electron 46/Node 26 需在后续升级前另行冒烟验证。

## 配置

### `.env` 的加载方式

- 仓库根目录的 `.env` 会被 `pnpm dev` 和 `pnpm start` 自动加载；示例见 [.env.example](../.env.example)。Windows 便携包与 Electron 桌面应用读取 `%LOCALAPPDATA%\domain-dashboard\.env`，Electron 同时强制覆盖 `DD_DATA_DIR`、`DD_APP_SHELL=electron` 与 `DD_LIFECYCLE_CONTROL=off`。
- 已存在的进程环境变量优先于 `.env`；修改 `.env` 后需要重启服务。
- 服务入口或 `pnpm ops start`/`pnpm ops restart` 可传 `--lan`、`--host`、`--port` 临时覆盖本轮配置，优先级为命令行 > 进程环境变量 > `.env`；命令行选项不写入 `.env`，详见 [局域网访问设计](design/lan-access.md)。`pnpm ops restart` 会先校验并停止当前实例再启动，不传选项时保持当前实例的监听地址、端口与认证模式。
- `.env` 已被 `.gitignore` 排除，不会进入版本库。
- 配置中的相对路径按仓库根目录解析，而不是按当前终端目录。

### 常用变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址。局域网模式通常不设置，交给 `DD_LAN_ACCESS` 或 `--lan` 绑定 `0.0.0.0`；`--host` 可临时覆盖本轮地址 |
| `PORT` | `8765` | 首选 HTTP 端口；自动退避开启时作为起始端口；无效值会回退到 8765 |
| `DD_PORT_AUTO` | 开启 | 设为 `0` 时禁用端口自动退避，要求精确使用 `PORT` |
| `DD_DATA_DIR` | `./data` | SQLite、`master.key`、会话密钥与运行时记录的目录 |
| `DD_DB_PATH` | `<DD_DATA_DIR>/domain-dashboard.sqlite` | 单独指定数据库文件时使用 |
| `DD_AUTH_MODE` | `off` | `off` 仅允许回环地址且免密；`password` 启用登录 |
| `DD_LAN_ACCESS` | 未设置 | 设为 `1` 时绑定 `0.0.0.0`；未显式设置认证模式时自动切到 `password` |
| `DD_APP_SHELL` | `browser` | 运行形态标识：`browser`、`webui` 或 `electron`；通常由本地启动器或 Electron 主进程注入 |
| `DD_LIFECYCLE_CONTROL` | `off` | `off` 隐藏生命周期动作；`local` 允许本机停止服务；`managed` 允许本机停止与重启，需宿主 supervisor 消费退出码 `75` |
| `DD_ENABLE_MOCK` | 关闭 | 仅本地开发或网页演示可显式设为 `1` 以创建/测试 Mock 演示账号；默认关闭且 Electron 强制忽略该开关，正式启动不会自动写入 Mock 种子数据 |
| `LOG_LEVEL` | `info` | Fastify 日志级别：`trace`、`debug`、`info`、`warn`、`error`、`fatal` |
| `DD_ACCOUNTS_DIR` | `~/Desktop/deploy_configs/domain_accounts` | 账号凭据 CSV 目录默认值；也可在导入弹窗“更改目录”中指定并持久化覆盖 |

### 运行模式与切换

应用内置默认与当前部署默认都是**仅本机免密**：没有 `.env` 或其他覆盖时监听 `127.0.0.1:8765`，`DD_AUTH_MODE=off`，打开即进入。局域网与密码登录都是按需开启的运行模式；配置优先级为命令行 > 进程环境变量 > `.env`，修改 `.env` 后必须重启服务才能生效。

| 运行模式 | `.env` 或进程环境变量配置 | 监听地址 | 认证 | 适用场景与限制 |
| --- | --- | --- | --- | --- |
| 仅本机免密（默认） | `HOST=127.0.0.1`（或缺省）、`DD_AUTH_MODE=off`（或缺省），不设置 `DD_LAN_ACCESS` | `127.0.0.1` | 免密，自动本地会话；写请求仍校验 CSRF | 单机日常使用 |
| 仅本机密码 | `HOST=127.0.0.1`、`DD_AUTH_MODE=password`，不设置 `DD_LAN_ACCESS` | `127.0.0.1` | 首次设密或登录 | 共享机器或需要登录门禁 |
| 局域网 | `DD_LAN_ACCESS=1`，不设置回环 `HOST`；`DD_AUTH_MODE` 留空或 `password` | `0.0.0.0` | 自动 `password`；首次设密仅限服务器本机 | 可信局域网内其他设备访问；HTTP 不加密 |
| 固定局域网 IP | `HOST=<局域网 IP>`、`DD_AUTH_MODE=password`，不设置 `DD_LAN_ACCESS` | 仅该 IP，不监听回环（必须属于本机当前接口） | `password` | 只适用于已设密且地址稳定的实例；无法通过回环地址首次设密；IP 变更后旧地址不可用 |

局域网长期运行优先使用 `DD_LAN_ACCESS=1` 或 `--lan` 绑定 `0.0.0.0`：本机内网 IP 意外变化后仍可通过新地址访问，`ops status` 会按当前接口重新列出局域网入口。固定 `HOST=<局域网 IP>` / `--host <局域网 IP>` 只适合静态地址或已配置 DHCP 保留的机器，且该 IP 必须是本机当前接口地址；启动与预检会拒绝非本机字面 IP，运行中 IP 变更后旧实例会被 `ops status` 标记为 `host_changed`，恢复方式见 [SPEC-0014](design/lan-host-stability.md)。

持久切换通用步骤：

1. 停止正在运行的实例（前台按 `Ctrl+C`；后台进程先按[停止、重启与端口](#停止重启与端口)确认 PID 再停止）。
2. 按目标模式修改仓库根 `.env`；没有 `.env` 时从 [.env.example](../.env.example) 复制，保持不需要的开关为注释。
3. 用 `pnpm start`（或 `pnpm dev`、`pnpm ops start`）重启。
4. 用启动日志或 `http://127.0.0.1:<实际端口>/api/v1/auth/status` 核对 `authMode`、`lanAccess`、`setupRequired` 与 `setupAllowed`；`pnpm ops status` 只确认健康状态与地址。

常用切换：

- **仅本机免密 → 局域网**：按[局域网访问](#局域网访问)用 `.env` 持久化或 `pnpm start -- --lan` 临时启用；首次启用时在服务器本机打开 `http://127.0.0.1:<实际端口>/` 完成设密。
- **仅本机免密 → 仅本机密码**：`.env` 保持 `HOST=127.0.0.1`，设置 `DD_AUTH_MODE=password`，重启后在本机完成首次设密或登录。
- **仅本机密码 ↔ 仅本机免密**：`.env` 保持 `HOST=127.0.0.1`，只把 `DD_AUTH_MODE` 在 `password` 与 `off`（或删除该行）之间切换后重启；`off` 不需要密码，已设密码哈希仍保留。
- **局域网 → 仅本机**：`.env` 注释或删除 `DD_LAN_ACCESS=1`，并设置 `HOST=127.0.0.1`，重启；需要免密时再把 `DD_AUTH_MODE` 设为 `off`（或删除该行）。只改其中一项（保留 `DD_LAN_ACCESS=1` 又设回环 `HOST`）会启动失败。
- **仅本机 → 固定局域网 IP**：先按局域网模式完成首次设密，再把 `.env` 改为 `HOST=<局域网 IP>` 与 `DD_AUTH_MODE=password`、删除 `DD_LAN_ACCESS`，重启；此后只监听该 IP，本机回环入口不再可用。
- **固定局域网 IP → 局域网或仅本机**：删除 `.env` 中的 `HOST=<局域网 IP>`，再按目标模式设置 `DD_LAN_ACCESS=1` 或 `HOST=127.0.0.1` 后重启。
- **临时切换（不改写 `.env`）**：用 `pnpm start -- --lan`、`pnpm ops start --lan --port 9000`、`--host <地址>` 或 `--port <端口>` 覆盖本轮启动；`--lan` 与非回环 `--host` 强制 `password`，`--lan` 覆盖 `.env` 中的 `HOST` 与 `DD_AUTH_MODE=off`。需要从局域网或固定 IP 实例临时切回仅回环时使用 `--no-lan`（`pnpm ops restart --no-lan` 或 `pnpm start -- --no-lan`），它覆盖本轮 `DD_LAN_ACCESS`/`HOST` 且不改写 `.env`、不强制修改 `DD_AUTH_MODE`。已有实例需要直接替换时用 `pnpm ops restart --lan --host 192.168.1.22 --port 8765`（或 `pnpm ops restart --lan --port 9000`），它会先校验运行记录、健康身份与实例锁一致，再停止当前实例并以本次选项前台启动；不传选项时保持当前实例的监听地址、端口与认证模式。若 `.env` 已持久化 `DD_LAN_ACCESS=1`，未使用 `--no-lan` 时命令行传回环 `--host` 会因冲突启动失败；要临时回到仅本机，可在 `ops restart`/`start` 使用 `--no-lan`，或先从 `.env` 移除 `DD_LAN_ACCESS`（或在进程环境中把它覆盖为 `0`）。
- **会话与密码**：切到 `password` 模式后，旧的免密会话不能继续访问受保护 API；密码哈希跨模式保留，忘记密码的处理见[局域网访问设计](design/lan-access.md#失败与回退)。

### 组合规则

- `DD_LAN_ACCESS=1` + 未设置 `DD_AUTH_MODE`：绑定 `0.0.0.0`，自动使用密码模式。
- `DD_LAN_ACCESS=1` + `HOST=127.0.0.1`：启动失败。要么删除 `HOST`，要么设置为 `0.0.0.0`。
- 非回环 `HOST` + `DD_AUTH_MODE=off`：启动失败。共享接口必须使用密码模式。
- `DD_LAN_ACCESS=1` + 显式 `DD_AUTH_MODE=off`：启动失败；不要只改 LAN 开关而保留旧的 `off` 配置。
- `--lan` 覆盖环境变量与 `.env` 中的 `HOST` 和 `DD_AUTH_MODE=off`，绑定 `0.0.0.0` 并强制 `password` 模式；`--lan` 与回环 `--host` 组合、非法 `--port`、未知选项、缺少参数或多余位置参数以用法错误输出到 stderr 并退出 `2`，`--help` 退出 `0`。
- `--no-lan` 临时强制仅回环地址（`127.0.0.1`），覆盖环境变量与 `.env` 中的 `DD_LAN_ACCESS` 与 `HOST`，不改写 `DD_AUTH_MODE`；与 `--lan` 或非回环 `--host` 互斥（退出码 `2`），可与回环 `--host` 组合；非法组合在停止当前实例前失败。
- `--host` 指向非回环地址时同样强制 `password` 与局域网模式，覆盖环境变量或 `.env` 中的 `DD_AUTH_MODE=off`；`--host` 指向回环地址时覆盖环境中的非回环 `HOST`，认证模式按回环规则决定。
- 环境变量显式设置 `DD_LAN_ACCESS=1` 且命令行传回环 `--host`：启动失败；命令行产生的局域网/非回环地址同样不能与 `DD_LIFECYCLE_CONTROL` 非 `off` 组合。
- `DD_LIFECYCLE_CONTROL` 非 `off` + `DD_LAN_ACCESS=1` 或非回环 `HOST`：启动失败；生命周期控制只支持回环地址。
- `DD_LIFECYCLE_CONTROL=managed` 需要宿主 supervisor 在服务退出码为 `75` 时重新拉起；没有 supervisor 的普通浏览器使用默认 `off` 或仅使用 `local`。
- 固定 `HOST=<局域网 IP>` 或 `--host <局域网 IP>` 只适用于**已经设置密码**的实例；首次设密请看下一节。
- `DD_PORT_AUTO=0` + `PORT` 被占用：启动失败，不尝试后续端口；非法的 `DD_PORT_AUTO` 值导致启动失败。
- `DD_ENABLE_MOCK=1`：仅在非 Electron 形态开启 Mock 演示账号开关与 Mock 连接测试；不写入种子数据，已有 Mock 数据需用 `pnpm ops cleanup-mock` 清理。Electron 下该变量被忽略，Mock 创建/测试接口返回 `403 MOCK_DISABLED`。

## 局域网访问

推荐用 `.env` 持久化配置，避免每次打开终端都重设环境变量。

只希望本次启动临时开启局域网模式时，无需修改 `.env`：

```shell
pnpm start -- --lan
```

或通过运维入口指定端口：

```shell
pnpm ops start --lan --port 9000
```

已有实例在运行时，可直接用 `restart` 一条命令完成安全停止与局域网启动（不传选项时保持当前模式）：

```shell
pnpm ops restart --lan --host 192.168.1.22 --port 8765
```

`--lan` 在本轮强制绑定 `0.0.0.0` 与 `password` 模式，覆盖 `.env`/环境变量中的 `HOST` 和 `DD_AUTH_MODE=off`；`--no-lan` 覆盖本轮 `DD_LAN_ACCESS` 与 `HOST` 并强制仅回环 `127.0.0.1`（不改写 `DD_AUTH_MODE`）；`--host <地址>` 指定监听地址，指向非回环地址时同样强制 `password` 模式；`--port <端口>` 指定首选端口。选项只影响本次启动，不改写 `.env`，优先级见 [局域网访问设计](design/lan-access.md)。服务入口帮助可用 `node apps/server/dist/index.js --help` 或 `pnpm run start -- --help` 查看。

用 `.env` 持久化配置的步骤：

1. 停止正在运行的实例。
2. 如果还没有 `.env`，复制模板：PowerShell 执行 `Copy-Item .env.example .env`，bash/zsh 执行 `cp .env.example .env`。
3. 编辑 `.env`：注释掉 `HOST=127.0.0.1`，取消注释 `DD_LAN_ACCESS=1`，并确保没有设置 `DD_AUTH_MODE=off`。
4. 启动：

   ```shell
   pnpm start
   ```

5. 在**服务器本机**打开实际地址（默认 <http://127.0.0.1:8765/>；发生端口退避时使用日志中的实际端口）完成首次设密（已设过密码则登录）；日志会同时打印包含实际端口的局域网地址。
6. 在其他设备打开 `http://<服务器局域网 IP>:<实际端口>/`，用同一密码登录。

如果不想创建 `.env`，也可以只为当前终端会话设置。PowerShell：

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

- **首次设密必须在服务器本机完成**。局域网请求会看到“首次设置需要在服务器本机完成”，这是防止局域网内其他人抢先设置管理员密码。
- **不要用固定 `HOST=<局域网 IP>` 或 `--host <局域网 IP>` 做首次启动**。服务只绑定该 IP，`127.0.0.1:8765` 不会监听，而首次设密又只接受回环请求，结果无法完成设密。先在 `DD_LAN_ACCESS=1` 或 `--lan`（绑定 `0.0.0.0`）下完成设密，再考虑固定 `HOST` / `--host`。
- 其他设备连不上时，依次检查：服务器和客户端在同一子网、服务器监听实际端口、防火墙允许实际 TCP 端口且只限本地子网、客户端使用当前局域网 IP。
- 以下防火墙示例按默认端口 `8765`；如发生端口自动退避，请替换为实际监听端口，或设置 `DD_PORT_AUTO=0` 固定端口。Windows（管理员 PowerShell）：

  ```powershell
  New-NetFirewallRule -DisplayName "Domain Dashboard LAN (TCP 8765)" `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 `
    -Profile Public,Private -RemoteAddress LocalSubnet
  ```

- Linux（命令示例，未实测；按实际发行版和 `ufw`/`firewalld` 选择其一，把 `<LAN_CIDR>` 换成本地子网，例如 `192.168.1.0/24`）：

  ```bash
  sudo ufw allow from <LAN_CIDR> to any port 8765 proto tcp
  ```

  ```bash
  sudo firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="<LAN_CIDR>" port port="8765" protocol="tcp" accept'
  sudo firewall-cmd --reload
  ```

- macOS：在“系统设置 → 网络 → 防火墙 → 选项”中允许 `node` 接收传入连接，或使用已配置的防火墙工具把 TCP 8765 限制到本地子网；命令行未实测。

- 恢复仅本机：停止服务，注释或删除 `.env` 中的 `DD_LAN_ACCESS`，取消注释并设置 `HOST=127.0.0.1`，重启；两项必须同时处理，否则启动失败。需要免密时再把 `DD_AUTH_MODE` 设为 `off`（或删除该行）；命令行临时切换可使用 `--no-lan`（`pnpm ops restart --no-lan` 或 `pnpm start -- --no-lan`），不改写 `.env`。密码哈希会保留，完整切换步骤见[运行模式与切换](#运行模式与切换)。
- 内网 IP 意外变更：当前实例若绑定旧的固定地址，会被 `ops status` 报 `host_changed`，`ops check` 也会失败；优先改用 `--lan` / `DD_LAN_ACCESS=1` 绑定 `0.0.0.0`，确认无运行中任务后执行 `pnpm ops restart --lan --force` 回收并重启。其他成员长期访问建议在路由器配置 DHCP 保留或使用稳定主机名；项目不提供 mDNS 自动发现。
- 局域网模式使用 HTTP，密码和会话在传输中不加密。只在可信局域网使用，不要做端口转发或暴露到公网。

## 数据、备份与恢复

### 数据目录

`data/` 默认包含：

- `domain-dashboard.sqlite`：域名、账号、设置、审计与操作记录。
- `master.key`：加密注册商凭据的主密钥。
- `session-secret`：会话 Cookie 签名密钥；删除后旧会话失效。
- `domain-dashboard.sqlite-wal` / `-shm`：SQLite 运行期文件，备份时不要单独挑主库文件。
- `runtime-port.json`：当前运行实例的 PID、监听地址、实际端口与启动时间；正常退出时清理。
- `server.lock`：同一数据目录的单实例锁；异常退出后下次启动按 PID 存活状态清理。
- `ops-control.json`：仅含当前实例 PID 与随机本机运维令牌（权限 0600）；正常退出清理，供 `pnpm ops stop/restart` 走本机运维控制通道，不进入日志、状态输出或 API 响应。

`master.key` 与数据库必须成对保留。只恢复数据库、不恢复对应 `master.key`，账号凭据将无法解密，需要重新录入。

### 备份

推荐停服后复制整个 `data/` 到仓库外的备份目录。

PowerShell：

```powershell
# 先按 Ctrl+C 停止服务
$backupRoot = "/path/to/backup"   # 替换为仓库外的备份目录
Copy-Item data "$backupRoot/domain-dashboard-$(Get-Date -Format yyyyMMdd-HHmmss)" -Recurse
```

bash/zsh：

```bash
# 先按 Ctrl+C 停止服务
backup_root="/path/to/backup"  # 替换为仓库外的备份目录
cp -R -p data "$backup_root/domain-dashboard-$(date +%Y%m%d-%H%M%S)"
```

- 运行中只复制 `.sqlite` 可能拿到不一致快照；需要热备份时使用 SQLite 的一致性备份方式，并同时备份 `master.key`。
- 备份放到仓库外，避免误提交；仓库内的 `data/` 已在 `.gitignore` 中排除。

### 恢复

1. 停止服务。
2. 备份当前 `data/`（即使要覆盖，也先留一份）。
3. 用备份替换 `data/`，确保 `domain-dashboard.sqlite` 与 `master.key` 来自同一份备份。
4. 启动服务，检查健康接口、账号列表、域名列表，并测试一个账号连接或同步，确认凭据可解密。

### 更新

1. 先备份 `data/`。
2. 拉取代码并重新安装依赖：

   ```shell
   git pull
   pnpm install
   ```

3. 用 `pnpm start` 重新构建并启动，或先 `pnpm build` 再用现有方式启动。
4. 走查健康接口与主要页面。
5. 数据库迁移随启动执行；升级前没有自动回滚。需要回退时同时回退代码和 `data/` 备份。

## 故障排查

| 现象 | 先查 | 处理 |
| --- | --- | --- |
| 打开页面 404 或空白 | 访问端口是否为实际监听端口（默认 `8765`，退避后以日志或 `pnpm ops status` 为准）；服务是否已完成构建并开始监听 | 用 `pnpm ops status` 确认实际地址；用 `pnpm ops start` 验证生产模式；确认命令在仓库根执行；检查启动日志 |
| 代码重新构建后，旧标签页点击路由白屏或提示“页面已有新版本” | 浏览器标签页是否早于最新前端构建打开；构建后是否尚未刷新 | 点击提示条“刷新页面”或手动刷新；旧 chunk 加载失败会在 10 秒冷却内自动刷新一次，冷却中会显示“重新加载页面”兜底页；若刷新仍失败，确认前端构建已完成且服务正常后稍后重试 |
| 启动报端口占用 | 默认会自动退避；若仍失败或被 `DD_PORT_AUTO=0` 禁用，按“停止、重启与端口”中的对应系统命令确认占用进程 | 停止占用进程、换 `PORT` 或允许自动退避；不要同时运行多个实例 |
| 提示“已有本服务实例在运行” | 同一数据目录是否已有存活实例 | 改用 `pnpm ops restart [--lan/--no-lan/--host/--port]` 一键校验并停止当前实例，或先停止旧实例；确认进程已退出后重试，残留的过期锁会在下次启动时清理 |
| `ops restart` 报运行记录、实例锁或认证状态不一致，或健康检查未通过 | 是否手工改过 `data/runtime-port.json`、`server.lock` 或 `ops-control.json`，旧实例是否启动中、异常或端口被其他进程占用 | `restart` 在身份未确认时拒绝停止且不杀进程；先用 `pnpm ops status` 并按端口确认进程，手工停止旧实例后再用 `pnpm ops start --lan ...` |
| `ops stop/restart` 报存在运行中任务且提示 `--force` | 同步任务、名称服务器批次或名称服务器变更操作仍在运行 | 等待任务完成后重试；确认要中断任务时显式加 `--force` |
| `ops stop/restart` 报旧实例不支持本机运维控制通道 | 当前运行进程早于本版本（健康响应没有 `startedAt`/`buildChanged`） | 确认没有运行中任务后用 `--force` 升级重启一次；新实例启动后后续 `stop/restart` 恢复默认安全校验 |
| `ops status` 报“服务未运行/记录过期/不可达/不可验证” | `runtime-port.json`、实例锁、健康接口与数据目录配置 | 查看 `pnpm ops status --json` 的 `reason` 与 `message`；确认实际端口和进程后再启动或清理过期记录 |
| `ops status` 报 `host_changed`，或启动/预检报“监听地址不属于本机” | 本机当前局域网 IP（`Get-NetIPAddress` / `ip addr` / `ifconfig`）、运行记录的固定 `host`、`.env` 或命令行中的 `HOST`/`--host`/`--lan` | 启动前把配置改为当前本机 IP 或直接使用 `--lan`/`DD_LAN_ACCESS=1`（绑定 `0.0.0.0`）；运行中 IP 变更时确认无运行中任务后执行 `pnpm ops restart --lan --force`（或 `--lan --host <当前本机IP> --force`）；PID、实例锁或运维控制记录不一致时拒绝停止，需按端口与 PID 手工核对 |
| `DD_LAN_ACCESS=1 cannot be combined with a loopback HOST` | 环境或 `.env` 中的 `HOST` | 删除 `HOST` 或设为 `0.0.0.0` |
| `DD_LAN_ACCESS=1 cannot be combined with a loopback --host` | 环境或 `.env` 中的 `DD_LAN_ACCESS=1` 与命令行回环 `--host` | 删除 `DD_LAN_ACCESS`，或改用非回环 `--host` |
| `DD_AUTH_MODE=off only supports a loopback HOST` | `DD_AUTH_MODE` 与 `HOST` | 删除 `off` 配置，或改回 `127.0.0.1`；临时可传 `--lan` / 非回环 `--host` 强制密码模式 |
| `--lan 不能与回环地址 --host`、`--no-lan 不能与非回环地址 --host` 或 `无效的 --port` | 命令行选项；退出码为 `2` | 修正或去掉冲突/非法选项后重试 |
| 局域网设备连不上 | 监听地址、实际端口、防火墙、IP 是否变化 | 绑定 `0.0.0.0`；按实际端口添加仅本地子网的防火墙规则；用日志中的当前 IP |
| 局域网页面提示只能本机设密 | 是否在服务器本机访问；是否从不存在的回环端口访问 | 先在服务器本机打开日志中的实际回环地址（默认 `http://127.0.0.1:8765/`）设密 |
| 域名打不开或 `robots.txt` 无法访问，CF zone 却仍显示 `active` | 注册商详情 `nameservers_json`/`raw_json` 是否 `type=INTERNAL_TRANSFER` 且 `ns_group` 为默认组；公共 DNS（`1.1.1.1`、`8.8.8.8`）与 RDAP 当前 NS 是否仍为 CF 分配 NS；本机与代理 DNS 缓存 | 内部转移后 NS 会被重置为注册商默认组：在转移后的注册商账号清空 `ns_group` 并重写 CF 分配的 NS，回读并核对公共 NS；不要重建已有 DNS 记录的 zone；本地与代理 DNS 需刷新缓存或等待 TTL；`zone.status=active` 可能是缓存状态，不能单独证明委派正常 |
| 改了 `.env` 不生效 | 文件是否在仓库根；是否重启；是否传了命令行选项 | 重启 `pnpm dev` / `pnpm start`；进程环境变量与命令行选项（`--lan`/`--host`/`--port`）会覆盖 `.env` |
| 恢复后账号提示凭据无法解密 | `master.key` 是否与数据库匹配 | 换回同一份备份中的 `master.key`；否则重新录入凭据 |
| `pnpm` 或 Node 版本错误 | `node -v`、`pnpm -v` | 使用 Node 24.x 与 pnpm 12.x；不要在仓库内混用其他包管理器 |
| 启动报 `better-sqlite3` 原生绑定加载失败 | 当前系统与 CPU 架构是否在“依赖清单”的预编译范围 | 换用受支持平台/架构，或按 `better-sqlite3` 上游说明自行编译 |

## 安全边界

- 默认只监听 `127.0.0.1`，免密模式不能绑定共享地址。
- 局域网模式必须使用密码认证，但仍使用 HTTP；只在可信局域网使用。
- 公网部署、TLS 终止、多用户与角色权限不在当前范围。
- 不要提交 `.env`、`data/`、CSV 凭据或 `master.key`。
