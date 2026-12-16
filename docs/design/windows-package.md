## Windows 普通用户分发包

- 状态：Accepted（2026-12-15 首版便携包已实现并通过当前机器验证；`setup.exe` 与干净环境验收待后续）
- 日期：2026-12-15
- 关联：[启动、配置与数据运维](../runbook.md)、[部署与运维脚本](../../scripts/ops.mjs)、[Windows 打包脚本](../../scripts/package-windows.mjs)、[Windows 启动器](../../scripts/windows-launcher.mjs)、[Electron Windows 桌面应用设计](electron-desktop.md)、[ADR-0001：全 TypeScript 本地域名管理面板技术栈](../adr/0001-tech-stack.md)

### 目标与非目标

目标：

- 给不熟悉终端的 Windows 普通用户提供可直接双击使用的本地控制台，**不要求预装** Node.js、pnpm、Git、Python 或 Docker。
- 首版面向 **Windows 10/11 x64**，默认仅本机回环访问（`127.0.0.1:8765`），不要求管理员权限。
- 应用文件与用户数据分离；升级或卸载应用不会删除数据库、注册商凭据与 `master.key`。
- 保留源码部署与 `pnpm ops` 开发运维路径，不改变现有仓库开发方式与 Linux/macOS 使用方式。

非目标：

- 首版不做 macOS/Linux 分发包、多用户、公网部署、TLS 终止、在线自动更新与云备份。
- 首版不做托盘常驻、Windows 系统服务、开机自启与防火墙规则自动配置。
- 首版不追求免签名的长期公网信任；对外分发前的代码签名留作发布待办。

### 目标形态与前置依赖

| 对象 | 形态 | 前置依赖 |
| --- | --- | --- |
| 最终用户（首版默认产物） | 免安装便携 zip（`domain-dashboard-<version>-win-x64.zip`），内置 Node 24.21.0 运行时，解压后双击 `start.cmd` | Windows 10/11 x64；无需 Node.js/pnpm/Git/Python/Docker；本机模式无需管理员；`%LOCALAPPDATA%` 可写 |
| 最终用户（已有 Node 24.x） | 精简便携 zip（`domain-dashboard-<version>-win-x64-system-node.zip`），不内置运行时，解压后双击 `start.cmd` | Windows 10/11 x64；需要 PATH 中有 Node.js 24.x；无需 pnpm/Git/Python/Docker；本机模式无需管理员 |
| 最终用户（后续安装形态） | 每用户 Inno Setup `setup.exe`，封装同一份运行时载荷 | 尚未实现；同样不需要管理员，安装到 `%LOCALAPPDATA%\Programs\domain-dashboard` |
| 局域网访问（高级配置） | 启动器读取 `%LOCALAPPDATA%\domain-dashboard\.env` | 按 runbook 配置密码认证与 `DD_LAN_ACCESS=1`；需要管理员放行本地子网的实际监听 TCP 端口（默认 `8765`，自动退避时按日志实际端口）；首版不自动改防火墙 |
| 构建/发布机器 | 通过 `pnpm package:windows` 生成载荷与便携 zip；后续生成 `setup.exe` | Windows x64；Node 24.x、pnpm 12.x；bundled 模式下载/缓存固定版本 Node win-x64 运行时并校验 SHA-256；`system` 模式无需下载；生成安装包时需 Inno Setup 6（当前开发机未安装） |

### 决策

- **运行时两种模式**：默认 `bundled` 模式在载荷中放入固定版本官方 Node `24.21.0` win-x64 运行时及其 LICENSE，下载后校验 SHA-256，最终用户无需安装 Node/pnpm。`--runtime system` 模式不内置运行时，入口调用目标机器 PATH 中的 `node`，启动器校验主版本必须为 24；适合已确认目标环境有 Node 24.x 的场景，产物更小且无需下载运行时，但运行时安全更新与次版本差异由目标机器承担。两种模式都不需要用户安装 pnpm/Git/Python/Docker。
- **保留现有目录布局**：载荷包含 `apps/server/dist`、`apps/server/drizzle`、`apps/web/dist`、`node_modules`（其中包含 `@domain-dashboard/shared`）、`scripts/ops.mjs`、`scripts/windows-launcher.mjs`、`start.cmd`/`stop.cmd` 与 `README.txt`。服务端按编译后文件位置解析静态资源与迁移目录，并且 `better-sqlite3` 依赖包内 `win32-x64` 预编译产物；首版不改核心路径解析，打包后必须实测启动与迁移。
- **应用与数据分离**：便携包应用目录是解压目录；后续安装包应用目录是 `%LOCALAPPDATA%\Programs\domain-dashboard`。运行数据固定放在 `%LOCALAPPDATA%\domain-dashboard\data`，日志放在 `%LOCALAPPDATA%\domain-dashboard\logs`；可选配置放在 `%LOCALAPPDATA%\domain-dashboard\.env`，由启动器读取后注入服务进程环境变量，不写入应用目录。启动器设置 `DD_DATA_DIR` 指向该数据目录。
- **启动与停止入口**：首版载荷提供 `start.cmd` 与 `stop.cmd`（使用 ASCII 文件名避免 zip 在 Windows 不同解压工具下的编码兼容问题，随包中文 `README.txt` 说明用法）。`scripts/windows-launcher.mjs` 在 `start` 时先检查已有服务：服务已运行则直接打开实际浏览器地址；未运行则以后台分离进程启动内置或系统 Node 服务、写入日志与 PID 文件，等待健康检查成功后打开实际监听地址（首选端口被占用时由服务端自动退避并记录实际端口），失败时显示日志路径并返回非零退出码。`stop` 读取 PID 文件并停止对应进程、清理运行记录与实例锁。后续安装包再提供中文开始菜单快捷方式。
- **安装包封装（后续）**：同一份载荷既生成便携 zip，也作为每用户 Inno Setup 安装包的输入。首版已实现便携包构建，尚未调用 Inno Setup；当前开发机没有 `ISCC.exe`，后续实现 `setup.exe` 时检测到缺失必须明确失败并给出安装提示。
- **升级与回退**：首版便携包升级通过停服后用新版本应用目录覆盖旧应用目录完成，数据目录与配置保持不变；不做应用内在线自动更新。回退时换回上一版本应用目录即可继续使用同一数据目录；升级前仍建议复制整个数据目录作为备份。
- **卸载策略**：便携包删除应用目录即可，数据目录默认保留；后续安装包的卸载器删除应用文件、快捷方式与卸载器自身，默认保留 `%LOCALAPPDATA%\domain-dashboard` 并提示数据路径，删除数据需要用户显式手动操作。
- **安全边界**：载荷不得包含 `.env`、`data/`、日志、`master.key`、`session-secret` 或账号 CSV；默认保持回环免密，局域网模式必须启用密码认证；打包脚本只写入临时工作目录，校验载荷与冒烟启动通过后才写出最终产物，失败不留下半成品；`better-sqlite3` 仅保留 `win32-x64` 预编译并移除编译用源码。首版允许未签名包用于本机/可信分发，面向外部用户前再补 Windows 代码签名。

### 目标环境已有 Node 24.x 时

如果目标机器已确认安装 Node.js 24.x 且 `node` 命令在 PATH 中，可生成 `system-node` 精简包。它主要去掉内置运行时，不改变应用结构、数据目录与启停体验：

- 构建使用 `node scripts/package-windows.mjs --runtime system`（或 `pnpm package:windows -- --runtime system`），不下载或缓存 Node 压缩包。
- 最终用户仍需要预先安装 Node 24.x（在 PATH 中），除此之外不需要 pnpm、Git、Python 或 Docker。
- 启动器会校验当前 Node 主版本必须为 24；缺失或版本不符时提示安装 Node 24.x 并退出。
- 运行时安全更新由目标机器上的 Node 维护；主版本固定但次版本不固定，排障时需记录实际 `node -v`。
- 打包体积明显更小（2026-12-15 当前构建约 13 MB，内置运行时版约 46 MB）。

### 机制

发布载荷从仓库产物逐步组装为最终分发文件，任何一步失败都停止，不产出残缺包：

```mermaid
flowchart LR
  A["pnpm build 产物"] --> B["收集生产依赖<br>与原生模块"]
  B --> C["附加内置 Node<br>或跳过运行时"]
  C --> D["校验与冒烟测试<br>生成 zip 与 sha256"]
  D -.-> E["后续: Inno Setup<br>封装 setup.exe"]
```

运行时启动流程：

```mermaid
flowchart LR
  A["双击启动入口"] --> B{"已有服务运行?"}
  B -->|"是"| E["打开实际地址"]
  B -->|"否"| C["读取本机配置<br>启动内置服务"]
  C --> D{"等待健康检查"}
  D -->|"成功"| E
  D -->|"失败"| F["显示日志路径<br>与失败提示"]
```

### 用户数据与迁移

首次启动后用户目录结构：

- `%LOCALAPPDATA%\domain-dashboard\data\`：SQLite、`master.key`、`session-secret` 与 SQLite 运行期文件，必须整体备份。
- `%LOCALAPPDATA%\domain-dashboard\logs\`：服务与启动器日志，仅用于排障，不进入安装载荷。
- `%LOCALAPPDATA%\domain-dashboard\.env`：可选配置文件；不存在时使用默认仅本机免密配置。

从现有源码部署迁移时，按以下顺序操作：

1. 停止源码部署的服务并保留原目录备份。
2. 将整个 `data/` 复制到 `%LOCALAPPDATA%\domain-dashboard\data`，不要拆开 `domain-dashboard.sqlite` 与 `master.key`。
3. 如有自定义 `.env`，复制为 `%LOCALAPPDATA%\domain-dashboard\.env`。
4. 启动分发包，检查健康接口、账号列表、域名列表，并测试一个账号连接或同步以确认凭据可解密。

### 构建与发布

首版由 [scripts/package-windows.mjs](../../scripts/package-windows.mjs) 实现，构建端需要 Windows x64、Node 24.x、pnpm 12.x：

```shell
pnpm package:windows
node scripts/package-windows.mjs --runtime system
```

- 输出默认到 `dist/windows/`（`.gitignore` 已忽略 `dist/`），写出 `domain-dashboard-<version>-win-x64[-system-node].zip` 与同名 `.sha256` 校验文件；支持 `--out <目录>`、`--skip-build`、`--node-zip <文件>`。
- 默认 `bundled` 模式从 `https://nodejs.org/dist/v24.21.0/node-v24.21.0-win-x64.zip` 下载并校验固定 SHA-256（缓存于系统临时目录，可用 `--node-zip` 复用本地同版本文件），只复制 `node.exe` 与 `LICENSE` 到 `runtime/`；`system` 模式跳过这一整套步骤。
- 构建流程：`pnpm install --frozen-lockfile` → `pnpm build` → `pnpm deploy --config.node-linker=hoisted --filter @domain-dashboard/server --prod --frozen-lockfile` 收集无符号链接的生产依赖 → 复制构建产物、迁移、脚本与许可证 → 裁剪 `better-sqlite3` 除 `win32-x64.node` 外的预编译与编译源码 → 生成 `start.cmd`/`stop.cmd` 和中文 `README.txt` → 载荷清单校验 → 使用内置或系统 Node 在临时数据目录与随机端口冒烟启动健康接口与首页 → 用系统 `tar.exe` 生成 zip 与 `.sha256`。
- 任何一步失败都会清理临时工作目录，不写出或覆盖最终产物；成功后通过临时文件替换输出。
- 后续 Inno Setup 安装包直接复用同一载荷；不在首版范围内。

### 失败与回退

- **下载或校验运行时失败**：立即停止，不生成 zip 与安装包；保留上一次成功产物。
- **缺少 Inno Setup**：便携 zip 可单独产出，但 `setup.exe` 目标必须失败并提示安装工具，不伪装成功。
- **端口 8765 被占用**：若已有本服务实例则打开实际地址；否则服务端默认自动尝试后续端口（最多 20 个），启动器打开实际监听地址并在日志中记录。全部候选端口被占用或在配置中设置 `DD_PORT_AUTO=0` 时启动失败并提示日志路径，不覆盖或终止其他进程。
- **启动失败**：保留数据目录不变，日志写入 `%LOCALAPPDATA%\domain-dashboard\logs`，用户可据日志排查或重启。
- **升级或数据异常**：不自动回滚数据库迁移；重新安装上一版本并使用升级前备份的整个数据目录恢复，数据库与 `master.key` 必须来自同一份备份。

### 替代方案

- **只提供源码与 `pnpm ops`**：维护成本最低，但不满足普通用户无需安装 Node/pnpm 的目标。
- **只提供便携 zip**：可作为第一批验收产物，但没有开始菜单、卸载器与统一启动入口，普通用户仍不够顺手。
- **Node 单文件可执行（SEA/pkg 等）**：减少文件数量，但 `better-sqlite3` 原生模块、静态资源与迁移目录处理复杂，首版不采用。
- **安装到 Program Files 并注册 Windows 服务**：需要管理员权限与额外权限处理，也增加服务治理与数据目录权限问题，首版不采用。
- **并行提供 Windows 独立桌面窗口应用（Electron）**：使用单个 NSIS 每用户安装器并共用 `%LOCALAPPDATA%\domain-dashboard` profile 数据，详见 [Electron Windows 桌面应用设计](electron-desktop.md)；它是新增形态，不替换本文件的便携包与启动器路径。

### 验证与验收

首版已实现并在当前 Windows 11 x64 开发环境验证：

- `pnpm test:ops`、`pnpm test:windows`、语法检查与 Biome 检查通过；打包脚本实际生成 bundled（约 46 MB）与 system-node（约 13 MB）两个 zip，并生成 `.sha256`。
- 打包载荷冒烟测试通过：两个形态都能用对应 Node 启动，健康接口返回 `service: "domain-dashboard"`、`status: "ok"` 与 `database: "ok"`，首页返回 200，并在临时数据目录创建数据库与 `master.key`。
- 解压两个最终 zip（路径包含空格）后通过 `start.cmd`/`stop.cmd` 实测：服务启动、健康接口可用、页面可访问；数据/日志/PID 文件写入 `%LOCALAPPDATA%\domain-dashboard`；重复启动不创建第二个进程且只提示已在运行；停止后 PID 文件清理、健康接口不可达。
- 端口自动退避已在服务端、`pnpm ops` 与 Windows 启动器验证：首选端口被占用时自动退避到实际端口并打开实际地址，重复启动识别已有实例，运行中拒绝备份，停止后清理记录；详见 [端口自动退避与单实例运行控制](port-auto-fallback.md)。
- 载荷清单校验会拒绝 `.env`、`data/`、日志、密钥与数据库文件，并校验 `win32-x64` 原生绑定、迁移文件与许可证存在。
- 尚未执行的验收：在未安装 Node/pnpm/Git 的干净 Windows 11 x64 虚拟机或普通用户账户中走查；从现有源码 `data/` 迁移后的凭据解密；局域网配置与防火墙规则；`setup.exe` 尚未实现；macOS/Linux 不在本轮范围。

### 后续待办

- **Inno Setup 安装包**：在具备 Inno Setup 6 的构建环境生成每用户 `setup.exe`，创建中文开始菜单/桌面快捷方式与卸载器；需保持数据目录与 `.env` 不被覆盖。
- **干净环境验收**：在无 Node/pnpm/Git 的 Windows 11 x64 虚拟机或普通用户账户中复用同一验收清单走查。
- **可选体验项**：开机自启、托盘常驻、局域网配置界面与防火墙规则自动配置均未纳入首版，按后续需求评估。
- **发布治理**：对外分发前补充 Windows 代码签名与许可证清单。
