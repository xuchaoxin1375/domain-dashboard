## Windows 普通用户分发包

- 状态：Proposed（2026-12-15 形成方案，待确认后实施）
- 日期：2026-12-15
- 关联：[启动、配置与数据运维](../runbook.md)、[部署与运维脚本](../../scripts/ops.mjs)、[ADR-0001：全 TypeScript 本地域名管理面板技术栈](../adr/0001-tech-stack.md)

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
| 最终用户（第一批验收产物） | 免安装便携 zip，解压后双击启动入口 | Windows 10/11 x64；无需 Node.js/pnpm/Git/Python/Docker；本机模式无需管理员；`%LOCALAPPDATA%` 可写 |
| 最终用户（易用安装形态） | 每用户 Inno Setup `setup.exe`，封装同一份运行时载荷 | 同上；安装到 `%LOCALAPPDATA%\Programs\domain-dashboard`，不要求管理员 |
| 局域网访问（高级配置） | 启动器读取 `%LOCALAPPDATA%\domain-dashboard\.env` | 按 runbook 配置密码认证与 `DD_LAN_ACCESS=1`；需要管理员放行本地子网的 TCP 8765；首版不自动改防火墙 |
| 构建/发布机器 | 生成载荷、便携 zip 与 `setup.exe` | Windows x64；Node 24.x、pnpm 12.x；可下载固定版本 Node win-x64 运行时；zip 工具；生成安装包时需 Inno Setup 6（当前开发机未安装） |

### 决策

- **捆绑固定运行时**：打包产物包含固定版本的官方 Node `win-x64` 运行时（基线 `24.21.0`）及其 LICENSE，下载后校验 SHA-256；更新运行时需要重新执行包验证。最终用户无需自行安装或升级 Node/pnpm。
- **保留现有目录布局**：载荷包含 `apps/server/dist`、`apps/server/drizzle`、`apps/web/dist`、`packages/shared/dist`、生产 `node_modules`、`scripts/ops.mjs` 与启动器。服务端按编译后文件位置解析静态资源与迁移目录，并且 `better-sqlite3` 依赖包内 `win32-x64` 预编译产物；首版不改核心路径解析，打包后必须在干净数据目录实测启动与迁移。
- **应用与数据分离**：便携包应用目录是解压目录；安装包应用目录是 `%LOCALAPPDATA%\Programs\domain-dashboard`。运行数据固定放在 `%LOCALAPPDATA%\domain-dashboard\data`，日志放在 `%LOCALAPPDATA%\domain-dashboard\logs`；可选配置放在 `%LOCALAPPDATA%\domain-dashboard\.env`，由启动器读取后注入服务进程环境变量，不写入应用目录。启动器设置 `DD_DATA_DIR` 指向该数据目录。
- **启动与停止入口**：提供“启动域名控制台”和“停止域名控制台”两个入口，用户不需要打开终端或输入命令。启动入口先访问 `/api/v1/health`：服务已运行则直接打开默认浏览器；未运行则启动内置服务、等待健康检查并在成功后打开 `http://127.0.0.1:8765/`，失败时显示日志路径并停止。停止入口根据启动器记录的进程信息停止服务；不要求控制台窗口保持前台。
- **安装包封装**：同一份载荷既生成便携 zip，也作为每用户安装包的输入。首选 Inno Setup 6 生成 `setup.exe`，创建开始菜单/桌面快捷方式与卸载器；不内置开机自启、系统服务或防火墙规则。当前开发机没有 `ISCC.exe` 时，构建脚本必须明确失败并给出安装提示，不生成伪安装包。
- **升级与回退**：升级通过安装新版本覆盖应用目录完成，数据目录与配置保持不变；不做应用内在线自动更新。回退时重新安装上一版本即可继续使用同一数据目录；升级前仍建议复制整个数据目录作为备份。
- **卸载策略**：卸载器删除应用文件、快捷方式与卸载器自身，默认保留 `%LOCALAPPDATA%\domain-dashboard` 并在结束时提示数据路径；删除数据需要用户显式手动操作。
- **安全边界**：载荷不得包含 `.env`、`data/`、日志、`master.key`、`session-secret` 或账号 CSV；默认保持回环免密，局域网模式必须启用密码认证；打包脚本只写入临时输出目录并在成功后替换目标产物，失败不留下半成品。首版允许未签名安装包用于本机/可信分发，面向外部用户前再补 Windows 代码签名。

### 机制

发布载荷从仓库产物逐步组装为最终分发文件，任何一步失败都停止，不产出残缺包：

```mermaid
flowchart LR
  A["pnpm build 产物"] --> B["收集生产依赖<br>与原生模块"]
  B --> C["加入 Node 运行时<br>与启动器、许可证"]
  C --> D["生成便携 zip<br>与校验文件"]
  D --> E["Inno Setup 封装<br>每用户 setup.exe"]
```

运行时启动流程：

```mermaid
flowchart LR
  A["双击启动入口"] --> B{"服务 8765 可达?"}
  B -->|"是"| E["打开默认浏览器"]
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

建议由仓库内跨平台 Node 脚本负责载荷组装（例如 `scripts/package-windows.mjs`，仅使用 Node 标准库与系统已有 zip 工具），由固定版本 Node 与 `pnpm-lock.yaml` 保证可复现：

- 构建前检查 Node 24.x、pnpm 12.x、Windows x64 宿主与输出目录可写。
- 执行 `pnpm install --frozen-lockfile` 与 `pnpm build`，收集生产依赖并确认 `better-sqlite3` 的 `win32-x64` 预编译绑定存在。
- 从固定下载地址获取 Node `win-x64` 压缩包并校验 SHA-256，只取 `node.exe` 与许可证文件放入 `runtime/`。
- 生成启动器、示例配置与第三方许可证；不要复制 `.env`、`data/`、日志与本地开发产物。
- 先在临时目录完成载荷清单检查与无 Node 环境冒烟启动，再生成 `domain-dashboard-<version>-win-x64.zip` 与校验文件。
- 检测到 Inno Setup 时再生成 `domain-dashboard-<version>-win-x64-setup.exe`；产物输出到仓库外或明确被忽略的发布目录，不提交二进制。

### 失败与回退

- **下载或校验运行时失败**：立即停止，不生成 zip 与安装包；保留上一次成功产物。
- **缺少 Inno Setup**：便携 zip 可单独产出，但 `setup.exe` 目标必须失败并提示安装工具，不伪装成功。
- **端口 8765 被占用**：若健康接口可达则视为已有实例并打开浏览器；否则提示端口被占用与日志路径，不覆盖或终止其他进程。
- **启动失败**：保留数据目录不变，日志写入 `%LOCALAPPDATA%\domain-dashboard\logs`，用户可据日志排查或重启。
- **升级或数据异常**：不自动回滚数据库迁移；重新安装上一版本并使用升级前备份的整个数据目录恢复，数据库与 `master.key` 必须来自同一份备份。

### 替代方案

- **只提供源码与 `pnpm ops`**：维护成本最低，但不满足普通用户无需安装 Node/pnpm 的目标。
- **只提供便携 zip**：可作为第一批验收产物，但没有开始菜单、卸载器与统一启动入口，普通用户仍不够顺手。
- **Node 单文件可执行（SEA/pkg 等）**：减少文件数量，但 `better-sqlite3` 原生模块、静态资源与迁移目录处理复杂，首版不采用。
- **安装到 Program Files 并注册 Windows 服务**：需要管理员权限与额外权限处理，也增加服务治理与数据目录权限问题，首版不采用。

### 验证与验收

实施完成后至少验证：

- 构建检查通过，资产清单不含 `.env`、`data/`、日志与密钥文件；包含 `win32-x64` 原生绑定、数据库迁移与许可证。
- 在未安装 Node/pnpm/Git 的干净 Windows 11 x64 用户环境中：解压或安装、双击启动入口、浏览器打开页面、`/api/v1/health` 返回 `status: "ok"` 与 `database: "ok"`、数据写入 `%LOCALAPPDATA%\domain-dashboard\data`。
- 第二次双击不会启动重复实例，只打开浏览器；停止入口能回收进程，重启后数据与凭据仍可用。
- 端口冲突、健康检查失败与日志路径提示符合预期；局域网模式需密码认证且不自动修改防火墙。
- 覆盖安装新版本保留数据；卸载删除应用与快捷方式但保留数据；迁移现有 `data/` 后可正常解密账号凭据。
- 以上验证在真实干净环境执行前，本设计不标记为已实现。

### 待确认决策

- **首版是否包含 `setup.exe`**：推荐先产出共享载荷与便携 zip 完成验收，再安装 Inno Setup 封装 `setup.exe`；如果要求首版直接交付安装包，需要先准备 Inno Setup 6 构建工具。
- **本机操作范围**：默认只做本机回环访问与手动启动/停止，开机自启、托盘常驻与局域网配置界面留到后续；如需要首版纳入，请明确。
- **数据目录**：采用 `%LOCALAPPDATA%\domain-dashboard` 保存数据与配置，应用目录可替换；如果希望数据跟随便携目录移动，需要改为可选配置。
