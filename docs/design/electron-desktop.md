## Electron Windows 桌面应用设计

- 状态：Accepted（2026-12-16 设计确认并完成首版实现、打包与解包应用验证；待最终用户验收与安装器实装验收）
- 日期：2026-12-16
- 关联：[应用运行形态与生命周期控制](app-lifecycle.md)、[Windows 普通用户分发包](windows-package.md)、[启动、配置与数据运维](../runbook.md)、[架构设计](../architecture.md)、[本地认证模式](auth-mode.md)、[局域网访问](lan-access.md)、[API 契约](api-contract.md)

### 目标与非目标

**目标**

- 为 Windows 10/11 x64 提供一个独立桌面窗口应用：双击或从开始菜单启动，在 Electron 窗口中访问现有面板，不依赖浏览器标签页。
- 复用现有 Fastify 服务、React 前端、SQLite 数据与 `%LOCALAPPDATA%\domain-dashboard` profile 目录；数据库、凭据与 `master.key` 不需要迁移。
- 用 Electron `utilityProcess` 与 Electron 内置 Node 运行服务端，不额外捆绑 Node 运行时，也不使用 `ELECTRON_RUN_AS_NODE`。
- 完整接入[应用运行形态与生命周期控制](app-lifecycle.md)的 Electron 宿主契约：退出应用、重启服务、运行中任务的二次确认、运行中任务计数与日志。
- 以单个 NSIS 每用户安装器分发：无需管理员权限，安装到 `%LOCALAPPDATA%\Programs\domain-dashboard`，提供开始菜单与桌面快捷方式、卸载器；卸载保留 profile 数据目录。
- 只新增 Electron 形态：现有纯 Web、源码部署、`pnpm package:windows` 便携包与启动器保持可用，不替换旧入口。

**非目标**

- 首版不提供 macOS/Linux 分发包、代码签名、公证、自动更新与在线安装器。
- 首版不做托盘常驻、开机自启、系统服务、多窗口、窗口位置记忆、自定义标题栏与全局快捷键。
- 首版 Electron 桥不提供“停止服务但保留窗口”的恢复界面，因此不暴露 `stopService`；停止服务通过退出应用或关闭窗口的优雅关闭完成。
- 不开放 HTTP 生命周期接口；Electron 主进程保持 `DD_LIFECYCLE_CONTROL=off`，生命周期动作只走 preload IPC。
- 不新增或修改服务端 HTTP API、数据库表结构与认证模式；现有局域网配置能力沿用 profile `.env`，首版不提供桌面设置界面。
- 不做日志自动轮转与崩溃自动重启循环。

### 已确认决策

- 桌面应用形态为独立窗口 Electron 应用，目标平台首版仅 Windows x64。
- Fastify 服务运行在 `utilityProcess` 子进程中，使用 Electron 内置 Node。
- 打包工具选择 `electron-builder` 稳定线（锁定 `26.18.x`），只产出 NSIS 每用户安装器，不额外产出 portable exe。
- 数据与配置沿用 `%LOCALAPPDATA%\domain-dashboard`：`data/`、`logs/`、可选 `.env` 与便携包共享。
- 先完成最小验证再写设计；验证结果见本文“验证与验收”。

### 目标形态与前置依赖

| 对象 | 形态 | 说明 |
| --- | --- | --- |
| 最终用户产物 | 单个 `domain-dashboard-<version>-win-x64-setup.exe` 与同名 `.sha256` | NSIS 每用户安装器，无需管理员权限 |
| 安装目录 | `%LOCALAPPDATA%\Programs\domain-dashboard` | 应用文件，可在升级或卸载时替换 |
| 用户数据与配置 | `%LOCALAPPDATA%\domain-dashboard\{data,logs,.env}` | 与 Windows 便携包共用；卸载默认保留 |
| Electron 缓存 | `%LOCALAPPDATA%\domain-dashboard\electron` | Chromium 缓存与 Electron `userData`；不进入备份范围，可清理 |
| 最终用户环境 | Windows 10/11 x64；无需 Node.js、pnpm、Git、Python 或 Docker | 不需要管理员权限；`%LOCALAPPDATA%` 可写 |
| 构建/发布环境 | Windows x64、Node.js 24.x、pnpm 12.x、仓库锁定版本的 Electron 与 electron-builder | 构建脚本执行载荷校验与冒烟测试 |

### 技术方案

#### 进程模型与职责

- **Electron 主进程**：单实例锁、加载 profile `.env`、计算服务环境、选择空闲端口或让服务自动退避、启动与监管 `utilityProcess`、健康检查与实际端口解析、创建 `BrowserWindow`、注册 IPC 处理器、记录日志、维护本地错误页、处理窗口关闭与优雅退出。
- **preload 脚本**：CJS，运行在 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true` 的渲染进程中，只通过 `contextBridge` 暴露 `window.ddDesktop`；不暴露 `ipcRenderer`、Node 或文件系统能力。
- **utilityProcess 服务子进程**：由 CJS 引导文件动态 `import()` 服务端 ESM 入口 `apps/server/dist/index.js`；服务端直接复用现有 Fastify 应用、迁移、数据库与业务逻辑。验证过 `utilityProcess` 下 `process.send` 为 `undefined`、`process.parentPort` 可用，不能直接沿用 Node `child_process` 消息通道。
- **渲染页面**：主进程等待健康检查成功后加载实际监听地址 `http://127.0.0.1:<实际端口>/`；页面与 API 同源，沿用现有会话、CSRF 与回环校验。
- **现有 Windows 便携包与纯 Web**：完全不经过桌面壳，继续由 `scripts/windows-launcher.mjs`、`entry` 或进程管理器启动；Electron 代码不得成为它们的运行时前置。

```mermaid
flowchart LR
  A["开始菜单或双击启动"] --> B{"Electron 单实例锁"}
  B -->|"已存在实例"| C["聚焦已有窗口"]
  B -->|"获得锁"| D["读取 profile .env 与数据目录"]
  D --> E{"已有外部服务在运行?"}
  E -->|"是"| F["对话框: 浏览器打开或退出"]
  E -->|"否"| G["utilityProcess 启动服务<br>Electron 内置 Node"]
  G --> H{"健康检查"}
  H -->|"成功"| I["BrowserWindow 加载实际地址"]
  H -->|"失败或超时"| J["本地错误页<br>日志目录 重试 退出"]
```

#### 环境变量与服务配置

- 主进程读取 `%LOCALAPPDATA%\domain-dashboard\.env`（不存在时保持默认），语义与 `scripts/windows-launcher.mjs` 一致：已有进程环境变量优先于 `.env`，然后强制执行宿主项。
- 宿主强制项：`DD_DATA_DIR=%LOCALAPPDATA%\domain-dashboard\data`、`DD_APP_SHELL=electron`、`DD_LIFECYCLE_CONTROL=off`；这三项不能被 profile `.env` 或外部环境覆盖。
- 其余配置按现有规则生效：`HOST`、`PORT`、`DD_PORT_AUTO`、`DD_AUTH_MODE`、`DD_LAN_ACCESS`、`LOG_LEVEL`、`DD_ACCOUNTS_DIR` 等；默认仍为 `127.0.0.1:8765`、本地免密。启用 `DD_LAN_ACCESS=1` 时沿用自动切换密码认证，但生命周期控制保持 `off`，不暴露远程停服。
- 主进程从 `DD_DATA_DIR/runtime-port.json` 读取与子进程 PID 匹配的实际端口，并只在健康接口返回 `service: "domain-dashboard"`、`status: "ok"`、`database: "ok"` 时认为就绪；端口被占用由服务端现有自动退避处理，全部候选失败时显示错误页。
- 运行时辅助（运行时记录读取、服务身份健康检查、活动实例探测、本地地址解析）与 `scripts/ops.mjs` / Windows 启动器保持同一语义，不复制另一套不一致的判定；桌面主进程不调用 `ops.mjs` CLI，也不执行 Node 主版本强制校验。
- profile `.env` 读取失败、配置非法或服务启动时退出：不覆盖配置、不静默重试，进入错误页并提示日志路径。

#### 生命周期 IPC 与忙碌任务

HTTP 运行形态按现有设计保持 `runtime.host = "electron"`、`actions.stopService = false`、`actions.restartService = false`；`window.ddDesktop` 提供动作。

首版桥接契约按下列修订实现（取代 [app-lifecycle.md](app-lifecycle.md) 中的 Electron 桥草案细节；实现时同步更新该文档与 `apps/web/src/lib/lifecycle.ts`）：

```ts
type DesktopLifecycleResult =
  | { ok: true; url?: string }
  | { ok: false; code: "LIFECYCLE_BUSY"; details: LifecycleBusyDetails }
  | { ok: false; code: "LIFECYCLE_FAILED"; message: string };

interface DesktopBridge {
  host: "electron";
  quitApp(options?: { force?: boolean }): Promise<DesktopLifecycleResult>;
  restartService?(options?: { force?: boolean }): Promise<DesktopLifecycleResult>;
  stopService?(): Promise<void>; // 首版 Electron 不提供
}
```

- 首版只暴露 `quitApp` 与 `restartService`。菜单与动作按实际桥方法显示，因此 Electron 顶栏管理员菜单显示“退出应用”“重启服务”，不显示“停止服务”；这也是 [app-lifecycle.md](app-lifecycle.md) 已记录的 Electron 首版默认能力。
- preload 另外为桌面壳内置错误页暴露 `retryStart(): Promise<{ ok: boolean; error?: string }>`，仅用于本地错误页重新拉起服务；业务页面不依赖此方法。
- 桥接动作支持忙碌任务判定并与 HTTP 路径行为一致：首次确认时不带 `force`，服务端在同一处忙碌判定（运行中的同步任务、`pending`/`running` 名称服务器批次、`queued`/`running` 的 `nameservers.update` 操作）发现任务时通过 IPC 返回 `LIFECYCLE_BUSY` 与计数，不退出；前端复用现有二次确认弹窗与“仍然退出/仍然重启”文案，确认后带 `force: true` 再次调用，主进程记录日志后继续。
- `restartService` 成功时返回 `{ ok: true, url }`；端口变化时返回实际新地址，前端沿用现有 `reloadAfterRestart` 逻辑清缓存并刷新。停止/重启期间重复调用由主进程状态机拒绝，避免并发关闭或重复拉起。
- 服务端 `utilityProcess` 消息协议：

| 方向 | 消息 | 语义 |
| --- | --- | --- |
| 主进程 → 服务 | `{ type: "shutdown", action: "stop" \| "restart", force?: boolean, requestId: string }` | 请求优雅关闭；`restart` 退出码 `75`，`stop` 退出码 `0` |
| 服务 → 主进程 | `{ type: "lifecycle-busy", requestId: string, details: LifecycleBusyDetails }` | 未带 `force` 且存在运行中任务；不退出 |

- 服务端入口同时保留两条消息入口：`process.on("message")`（`process.send` 可用的 Node `child_process` 监督宿主，供未来 Windows 启动器 supervisor 复用）与 `process.parentPort`（Electron `utilityProcess`）；两者都调用同一个 `requestShutdown(action)` 幂等关闭函数。忙碌判定从 `apps/server/src/routes/lifecycle.ts` 抽成 HTTP 路由与 IPC 共用的函数。
- `quitApp` 先请求服务优雅关闭并等待退出；5 秒关闭超时后终止子进程再退出，记录超时日志，不伪装成优雅完成。`restartService` 等待旧进程退出码 `75` 后重新拉起并等待健康检查；失败时返回 `{ ok: false, code: "LIFECYCLE_FAILED" }`，不自动循环重试，主进程切换到错误页。
- 窗口关闭按钮复用同一退出流程：关闭事件先拦截并尝试 `stop`（不带 `force`）；返回忙碌时用原生对话框列出任务计数，用户取消则保持窗口与服务运行，选择仍然退出才带 `force` 关闭。应用退出流程需防重入，避免窗口销毁与 `before-quit` 重复停止服务。

```mermaid
sequenceDiagram
  participant R as 渲染进程
  participant P as preload 桥
  participant M as Electron 主进程
  participant S as utilityProcess 服务
  R->>P: restartService force=false
  P->>M: ipcRenderer.invoke
  M->>S: parentPort shutdown restart
  alt 存在运行中任务且未 force
    S-->>M: lifecycle-busy details
    M-->>R: ok=false code=LIFECYCLE_BUSY details
    R->>R: 弹窗列出任务并二次确认
    R->>P: restartService force=true
    P->>M: ipcRenderer.invoke
    M->>S: parentPort shutdown restart force=true
  end
  S-->>M: 进程退出码 75
  M->>S: 重新 fork 并等待健康检查
  M-->>R: ok=true url
  R->>R: 清缓存并刷新到新地址
```

#### 窗口、单实例与安全边界

- Electron 单实例锁使用应用自己的 `userData`（`%LOCALAPPDATA%\domain-dashboard\electron`）；第二次启动只聚焦已有窗口，不创建第二个主进程。
- 启动前若通过 profile 数据目录的运行时记录与健康检查发现**非本 Electron 实例拥有**的 domain-dashboard 服务正在运行（例如便携包或 `pnpm start` 实例），显示原生对话框提供实际地址、在默认浏览器打开或退出；不结束、不接管、也不并行启动第二个服务。该行为避免与现有便携包共用数据目录时破坏 `server.lock` 单实例锁。
- 主窗口默认 `1280 × 820`，最小尺寸满足现有响应式布局；服务健康后创建窗口并 `loadURL` 实际地址，就绪后显示，避免白屏。页面重载与重启后的地址跳转只允许当前本地服务源。
- 安全设置：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、禁用 `webviewTag`；`will-navigate` 仅允许当前本地服务源，`setWindowOpenHandler` 拒绝新窗口并把显式 `http(s)` 外链交给系统浏览器；preload 只暴露固定方法，不暴露通用 IPC；IPC 处理器校验发送方源地址属于当前服务地址。
- 打包阶段通过 fuses 关闭 `RunAsNode`、`NodeOptions`、`NodeCliInspect`（使用 `utilityProcess`，不依赖 `ELECTRON_RUN_AS_NODE`），并用 `@electron/fuses read` 或等价检查验收。
- 首版错误页为桌面壳内置本地页面：显示启动失败或服务异常退出原因、日志目录，提供“重新启动”和“退出应用”；只由显式操作重试，不自动重启循环。服务在非主进程发起的关闭流程中异常退出（非退出码 `0`/`75`）时切换到错误页。

#### 运行目录、数据与卸载

| 路径 | 内容 | 备份/升级/卸载 |
| --- | --- | --- |
| `%LOCALAPPDATA%\domain-dashboard\data\` | `domain-dashboard.sqlite`、`master.key`、`session-secret`、运行时记录/锁 | 必须与 `master.key` 整体备份；升级保留；卸载保留 |
| `%LOCALAPPDATA%\domain-dashboard\logs\` | `desktop.log`、`server.out.log`、`server.err.log` | 仅排障使用；升级/卸载默认保留 |
| `%LOCALAPPDATA%\domain-dashboard\.env` | 可选配置（如局域网、密码、端口） | 升级/卸载保留 |
| `%LOCALAPPDATA%\domain-dashboard\electron\` | Electron `userData` 与 Chromium 缓存 | 可删除重建；不进入备份；卸载不要求保留 |
| `%LOCALAPPDATA%\domain-dashboard-updater\installer.exe` | electron-builder 安装器副本缓存 | 每次安装覆盖为当前安装器；不参与自动更新；不是第二份已安装应用；卸载不保证清理 |
| `%LOCALAPPDATA%\Programs\domain-dashboard\` | 应用文件、Electron 运行时、`resources\server` 载荷 | NSIS 安装/升级位置；关闭应用后由安装器替换；卸载删除 |

- 数据目录与便携包完全共用，无需首次迁移；升级前仍按 [runbook](../runbook.md) 建议先停止应用并备份整个 `data/`。
- NSIS 安装器每用户安装，不需要管理员权限；提供中文开始菜单与桌面快捷方式、卸载器。卸载删除应用文件、快捷方式与卸载器，默认保留 `%LOCALAPPDATA%\domain-dashboard` 并提示数据路径；删除数据必须用户手动操作。
- Mock 数据默认关闭：Electron 强制禁用 Mock 创建与测试，首次启动不会自动写入种子 Mock 账号或演示域名；详见 [Mock 数据默认关闭与清理策略](mock-data-policy.md)。已有混合数据可停服后用 `DD_DATA_DIR=<profile>/data pnpm ops cleanup-mock` 预览，再以 `--apply --backup-out <仓库外目录>` 备份清理。
- 覆盖升级与重复安装边界：安装器通过固定 `appId`（`com.domaindashboard.desktop`）对应的每用户卸载登记识别旧版本，先静默卸载旧应用文件再写入同一 `%LOCALAPPDATA%\Programs\domain-dashboard`；快捷方式复用原路径，卸载登记只保留一条且 `DisplayVersion` 更新，`%LOCALAPPDATA%\domain-dashboard` 数据保留。Electron 运行时随安装目录整体替换，不额外安装系统级 Electron。发布升级时必须保持 `appId`、`productName`、应用包名 `domain-dashboard` 与 `nsis.oneClick`/`perMachine: false` 不变，并递增根 `package.json` 的 `version`（产物名、应用与 exe 版本、卸载登记版本都取自它）；改动这些标识会按新应用并列安装，版本号不变则新安装器文件名与“应用和功能”版本无法区分。
- 升级或回退时先关闭运行中的 Electron 应用（避免 Windows 文件占用），再运行新/旧版安装器覆盖应用文件；数据库迁移不自动回滚，回退前保留升级前备份。

#### 打包与安装器

- 新增 workspace 包 `apps/desktop`（`@domain-dashboard/desktop`），TypeScript 编译为 CJS；放置主进程、preload、`server-entry.cjs` 引导与错误页。Electron 与 electron-builder 作为构建期依赖固定在仓库根或桌面包，版本精确锁定；Electron 固定 `45.7.0`（内置 Node `24.23.0`；2026-12-16 核对 npm registry `latest` 仍为 `45.7.0`，`46.0.0-beta.4` 仅为 beta，未升级）。
- 新增 `scripts/package-electron.mjs`（根 scripts 增加 `package:electron`，默认输出 `dist/windows`），流程与 `package-windows.mjs` 的“失败不产出半成品、成功后原子替换”原则一致：

```mermaid
flowchart LR
  A["pnpm build 产物"] --> B["pnpm deploy 生产依赖"]
  B --> C["组装 resources/server 与桌面壳应用"]
  C --> D["载荷校验"]
  D --> E["服务端载荷冒烟"]
  E --> F["electron-builder NSIS"]
  F --> G["解包应用冒烟"]
  G --> H["写出 setup.exe 与 .sha256"]
```

- 桌面壳应用代码进入 ASAR；服务端载荷放到 `resources\server` 普通目录，保持现有目录布局：`apps/server/dist`、`apps/server/drizzle`、`apps/server/package.json`、`apps/web/dist`、`node_modules`、`scripts/ops.mjs`（供主进程只读辅助复用或打包内等价模块）、`LICENSE`。这样复用服务端现有 `staticRoot`/迁移路径解析，原生模块与迁移 SQL 不依赖 ASAR 内加载。主进程按 `app.isPackaged` 在开发仓库根与 `process.resourcesPath/server` 之间解析服务端入口。
- 依赖收集沿用 `pnpm deploy --config.node-linker=hoisted --filter @domain-dashboard/server --prod --frozen-lockfile`；`better-sqlite3` 只保留 `prebuilds/win32-x64.node` 并移除编译源码与其他平台预编译产物；不放入 Node 运行时 `node.exe`、便携包启动器或 `start.cmd`。
- 载荷校验复用现有 `validatePayload` 规则并适配 Electron 目录：必须包含服务端入口、SQL 迁移、前端 `index.html`、`@domain-dashboard/shared` 构建产物、`better-sqlite3` 的 `win32-x64.node`、主进程/preload 产物与 `LICENSE`；拒绝 `.env`、`data/`、日志、`master.key`、`session-secret`、任何 `.sqlite*` 与 `.log` 文件。
- 冒烟测试在写出最终产物前运行：先校验载荷结构并用 Electron 内置 Node 启动服务端载荷（健康接口、首页、临时数据目录生成数据库与 `master.key`，并断言全新数据目录没有 Mock 账号、Mock 域名与种子标记），再由 electron-builder 生成安装器并对其解包应用在临时 `LOCALAPPDATA`/随机端口下启动，验证健康接口、首页、临时数据与无 Mock 种子、单实例与窗口关闭后的锁/进程清理；服务端校验、服务端冒烟或解包应用冒烟失败时只保留工作目录（`--keep-work` 可保留供排查），不写出或覆盖最终安装器。
- electron-builder 配置：账号/应用标识固定且升级期间不改；Windows 目标仅 `nsis`（每用户、无管理员、安装到 `%LOCALAPPDATA%\Programs\domain-dashboard`、中文开始菜单与桌面快捷方式、卸载器保留 profile）；窗口与安装包图标复用现有品牌标记（`apps/desktop/static/icon.ico`）；产物名 `domain-dashboard-<version>-win-x64-setup.exe` 与 `.sha256`；首版不签名，外部分发前需补 Windows 代码签名；不配置自动更新。
- Electron 运行时与 NSIS 工具链首次下载使用已核验镜像或本地缓存（不把本机镜像地址写入项目配置）；镜像变量已写入 runbook，下载或校验失败立即停止。
- Electron 版本升级策略：每次 Electron 大版本升级（大版本约每 8 周，支持最新 3 个稳定大版本）先跑打包冒烟与关键链路验收；Electron 45 使用内置 Node 24.23.0，后续 Electron 46 计划内置 Node 26，届时以相同冒烟结果确认 `better-sqlite3` N-API 预编译产物与现有服务端在 Node 26 下可用后再升级，不提前放宽构建脚本对 Node 24 的校验。

### 模块与文件落点

| 位置 | 变更 | 职责 |
| --- | --- | --- |
| `apps/desktop/` | 新增 workspace 包 | Electron 主进程、preload、utilityProcess 引导、错误页、窗口/单实例/生命周期监督与单元测试 |
| `apps/server/src/index.ts` | 修改 | 监听 `process.parentPort` 的 shutdown/忙碌消息，保留 `process.send` 分支；共用 `requestShutdown` |
| `apps/server/src/routes/lifecycle.ts` | 修改 | 抽出忙碌判定供 HTTP 路由与 IPC 复用 |
| `apps/web/src/lib/lifecycle.ts`、`apps/web/src/components/AppLifecycle.tsx` | 修改 | 桥接动作结果联合类型、`force` 参数、忙碌任务二次确认；无桥的 HTTP 路径保持现有行为与测试 |
| `scripts/package-electron.mjs` 与测试 | 新增 | Electron 载荷组装、校验、冒烟、electron-builder 调用、产物与 SHA-256 写出 |
| `scripts/package-windows.mjs`、`scripts/package-windows.test.mjs` | 修改 | 若共享载荷校验/命令辅助，抽取公共函数并保持现有便携包行为与测试不变 |
| `scripts/ops.mjs`、`scripts/windows-launcher.mjs` | 只读复用或补类型声明 | 主进程复用运行时配置/健康检查/活动实例探测语义，不改变现有 CLI 行为 |
| `package.json`、`pnpm-workspace.yaml` | 修改 | 新脚本（如 `package:electron`、`test:electron`）、Electron/electron-builder 构建依赖与 workspace 构建顺序 |
| 文档 | 同步更新 | [README](../../README.md) 文档索引与功能/边界；[runbook](../runbook.md) 安装升级卸载与排障；[app-lifecycle.md](app-lifecycle.md) 已落地宿主与桥最终契约；[windows-package.md](windows-package.md) 关系说明 |

### 替代方案

- **Tauri 2**：安装器与运行时体积更小，但本身不带 Node；把现有 Fastify + `better-sqlite3` 服务作为 sidecar 仍要捆绑 Node 运行时或改成 Rust 重写，且 Windows 依赖 WebView2、跨平台 WebView 行为有差异；不采用。
- **Electron 壳额外捆绑 Node 24 运行时**：可避开 Electron 内置 Node 升级，但解压体积再增加一份 Node；`utilityProcess` 内置 Node 已验证可加载 N-API 预编译产物，且服务端运行时不硬校验 Node 24，不采用。
- **`ELECTRON_RUN_AS_NODE` / `child_process.fork` 启动服务**：依赖默认开启的 `RunAsNode` fuse，官方 fuse 文档推荐改用 `utilityProcess` 并关闭 `RunAsNode`；不采用。
- **主进程内嵌 Fastify**：减少一个进程，但放弃已设计的子进程监管、退出码 `75` 重启与故障隔离，同步 SQLite 阻塞主进程窗口，主进程崩溃即整个应用退出；不采用。
- **Electron Forge**：官方工具链，但 pnpm 需要 `node-linker=hoisted` 布局，Windows 默认 maker 为 Squirrel，NSIS 需另配；与本项目现有 pnpm 配置、每用户 NSIS 安装器与自研载荷校验模式匹配度低于 electron-builder；不采用。
- **自研打包脚本 + Inno Setup**：复用便携包脚本模式，但需自行维护 ASAR、fuses 与安装器集成；Inno Setup 本机尚未安装；首版采用 electron-builder 的 NSIS 目标，不采用自研安装器。
- **portable 单 exe**：单个文件但每次启动自解压到临时目录，启动慢且不便安装升级；用户已选 NSIS 安装器，portable 留作后续可选 target。
- **Electron 使用独立数据目录**：需要首次迁移引导且容易出现两份数据库与凭据；已确认沿用现有 profile 数据目录与 `.env`。
- **只补 Inno Setup 安装器（不引入 Electron）**：可以满足“一个安装包”但得不到独立桌面窗口与生命周期桥；Electron 作为新增形态保留，便携包路线继续独立维护。

### 失败与回退

- **服务启动失败、配置非法或健康检查超时**：不写出半成品安装器；运行期进入本地错误页并显示日志目录；只允许用户显式重试或退出，不无限拉起。
- **服务运行时异常退出**：主进程捕获退出码并切换错误页，不自动重启；已保存数据与 SQLite 保留。
- **重启后不可用或端口变化**：桥返回失败或实际新地址；失败进入错误页，端口变化时页面跳转实际地址并重新获取会话与 CSRF；无静默重试。
- **存在运行中任务**：无 `force` 返回 `LIFECYCLE_BUSY` 与任务计数，前端弹窗二次确认；确认后带 `force` 并记录日志；被中断任务按现有启动恢复逻辑标记中断或暂停。
- **同数据目录已有外部服务运行**：提示实际地址并允许浏览器打开或退出，不终止外部服务、不接管、不并行启动。
- **端口被占用**：由服务端自动尝试后续端口（最多 20 个）并写 `runtime-port.json`；全部失败或 `DD_PORT_AUTO=0` 指定端口冲突时进入错误页并提示日志，不影响其他进程。
- **数据目录不可写、磁盘空间不足、`.env` 非法**：服务启动失败信息写入日志并显示错误页，不覆盖现有数据或配置。
- **关闭应用或重启时子进程不退出**：5 秒超时后强制终止子进程并记录日志；下次启动按现有 PID 存活检查清理残留锁与运行记录。
- **安装器或升级失败**：保留上一次成功产物；升级前应关闭应用并备份 `data/`；数据库迁移不自动回滚，回退时重装上一版本安装器并恢复升级前数据备份。
- **回退到纯 Web 或便携包**：删除或停用桌面应用即可；共享数据目录与 `.env` 不变，普通浏览器访问或便携包启动继续有效，无数据库迁移负担。
- **Electron 升级不兼容**：保留上一版本安装器与数据备份，回退应用版本；新版先通过冒烟测试与干净环境验收再发布。

### 验证与验收

2026-12-16 已完成最小验证与首版实现自验（Windows 11 x64、Node 24.21.0 构建环境、Electron 45.7.0、electron-builder 26.18.0）：

- 最小验证（独立最小壳）：`utilityProcess` 内置 Node 与主进程均为 `24.23.0`；`better-sqlite3@13.2.0` N-API 预编译 `win32-x64.node` 无需 `electron-rebuild` 即可加载，迁移创建数据库与 `master.key`；`runtime-port.json` 实际端口读取与 `auth/status` 的 `runtime.host = "electron"` 正确；临时代码桥验证了重启退出码 `75`、停止退出码 `0`、锁与运行记录清理以及数据保留。
- `pnpm check` 通过：类型检查、Biome 与测试通过；shared 6 个测试文件 22 项、server 26 个测试文件 214 项、desktop 4 个测试文件 17 项、web 1 个测试文件 4 项、ops 16 项、windows 脚本 5 项、electron 脚本 5 项通过。
- `pnpm build` 通过，包含前端首屏预算检查（入口 352.15 kB minified / 109.02 kB gzip）。
- `pnpm package:electron` 完整执行通过：载荷校验、服务端载荷冒烟、electron-builder NSIS 打包、解包应用冒烟（健康、首页、临时数据、单实例、窗口关闭清理）均通过，生成 `dist/windows/domain-dashboard-0.2.0-win-x64-setup.exe`（`126.9 MB`）与 `.sha256`；`@electron/fuses` 读取确认 `RunAsNode`、`EnableNodeOptionsEnvironmentVariable`、`EnableNodeCliInspectArguments` 均为 Disabled；安装包使用项目图标。
- 解包应用真实窗口 UI 验证（CDP 驱动内置页面，临时 profile 与随机端口）：管理员菜单只有“重启服务”“退出应用”，无“停止服务”；普通重启使服务 PID 更新并自动刷新页面；插入 `pending` 名称服务器批次后重启先显示“仍有运行中的任务 / 1 个名称服务器批次”与“仍然重启”，强制重启成功；忙碌时退出出现“仍然退出”警告，取消后应用保持运行，清除任务后再次退出应用退出码 `0`、`runtime-port.json`/`server.lock` 清理、旧服务 PID 全部退出、渲染进程无异常且控制台错误数为 0。
- 错误页验证：占用固定端口启动应用后显示内置错误页（原因、日志目录、“重新启动”“退出应用”）；释放端口并点击“重新启动”后恢复主界面且健康接口正常；关闭窗口后进程退出码 `0`、运行记录与锁清理。
- 安装器验证：静默安装退出码 `0`，安装到 `%LOCALAPPDATA%\Programs\domain-dashboard`，创建开始菜单与桌面快捷方式、卸载器与当前用户卸载注册项；直接从安装目录启动应用（临时 profile 与随机端口）健康接口通过并生成 SQLite、`master.key`、`session-secret` 与日志；静默卸载退出码 `0`，应用目录、快捷方式与卸载注册项清理，未创建或触碰 `%LOCALAPPDATA%\domain-dashboard` 数据目录。
- 体积基线（实测）：Electron 45.7.0 win-x64 裸运行时解压 `357.6 MB`（73 个文件），压缩包约 `151.2 MB`（`158.5 MB` 十进制）；现有 `system-node` 便携包 zip `13 MB`、应用载荷解压 `40.7 MB`；现有 `bundled` 便携包 zip `46.1 MB`、解压 `130.1 MB`（其中内置 `node.exe` `89.2 MB`）。最终 NSIS 安装器 `126.9 MB`。
- 2026-12-16 Mock 策略追加验证：`pnpm check` 与 `pnpm build` 通过；`pnpm package:electron -- --skip-build --out <临时目录>` 通过，服务端载荷冒烟与解包应用冒烟均确认全新数据目录无 Mock 账号、Mock 域名与 `mock.seed_version` 标记；实际入口 `http://127.0.0.1:8765/accounts` 的添加账号弹窗不显示“创建 Mock 演示账号”。详见 [Mock 数据默认关闭与清理策略](mock-data-policy.md)。
- 2026-12-16 Electron 版本与双版本覆盖升级验证：npm registry `latest` 仍为 `45.7.0`（`46.0.0-beta.4` 为 beta），保持 `45.7.0` 未改依赖；用同代码临时版本 `0.2.1`（`--skip-build`，仅临时修改根 `package.json` 版本后恢复）构建安装器，在当前 Windows 用户执行 `0.2.0` 覆盖升级到 `0.2.1` 的静默安装与卸载验证，测试后已卸载并清理临时 profile、恢复原始 updater 缓存：
  - 升级前后卸载登记均为 1 条且 key 相同（`2d243f53-7750-5543-864b-180cc948c4f6`），`DisplayName` 从 `Domain Dashboard 0.2.0` 变为 `Domain Dashboard 0.2.1`，安装位置保持 `%LOCALAPPDATA%\Programs\domain-dashboard`。
  - 桌面与开始菜单快捷方式仍各 1 个且路径不变；`app.asar` 内版本、exe `ProductVersion`/`FileVersion` 从 `0.2.0` 变为 `0.2.1`。
  - `data/domain-dashboard.sqlite`、`data/master.key`、`data/session-secret` 与 `.env` 的 SHA-256 在升级前后及 0.2.1 启动后均一致，健康接口与首页正常；`%LOCALAPPDATA%\domain-dashboard-updater\installer.exe` 被覆盖为 0.2.1 安装器副本而非累加。
  - 静默卸载 0.2.1 后安装目录、快捷方式与卸载登记清理，profile 数据目录保留。完整测试日志仅存本机临时目录，不进入仓库。
- 2026-12-16 发布包 0.2.1：`pnpm check`、`pnpm build` 与完整 `pnpm package:electron` 通过，生成 `dist/windows/domain-dashboard-0.2.1-win-x64-setup.exe`（`126.9 MB`，SHA-256 `20656ede668cf25f6137ed3a9e8cd3ddb975f6a7a7a1f3add10f92aab4a82f26`）与同名 `.sha256`；使用该最终安装器再次执行 `0.2.0` 到 `0.2.1` 覆盖升级验证通过，结果同上（单一卸载登记、快捷方式复用、数据哈希不变、健康与首页正常、卸载清理且保留 profile）。
- 覆盖升级验证方法（可复现；在无同名安装与 profile 的 Windows 当前用户环境执行，或先备份并恢复相关目录、注册表项与 updater 缓存）：
  1. 备份已有 `%LOCALAPPDATA%\domain-dashboard-updater`，确认 `%LOCALAPPDATA%\Programs\domain-dashboard`、`%LOCALAPPDATA%\domain-dashboard`、HKCU 卸载登记与快捷方式均不存在。
  2. 静默安装旧版安装器（`/S`）；记录卸载登记 key/版本、快捷方式路径、`app.asar` 内版本、exe `ProductVersion`/`FileVersion` 与 updater 缓存哈希；用当前用户 profile 启动应用，记录 `data/domain-dashboard.sqlite`、`data/master.key`、`data/session-secret` 与 `.env` 的 SHA-256，然后正常关闭窗口。
  3. 关闭状态下静默安装新版安装器（`/S`）；确认卸载登记仍为 1 条且 key 与安装目录不变、`DisplayName`/`DisplayVersion` 更新，快捷方式路径不变，版本文件更新，数据哈希不变，`%LOCALAPPDATA%\domain-dashboard-updater\installer.exe` 哈希等于新安装器且不产生第二个文件。
  4. 启动新版确认健康接口、首页与数据可用后退出；运行卸载器 `/currentuser /S`，轮询确认安装目录、快捷方式与卸载登记清理且 profile 保留，再清理临时 profile 并恢复原 updater 缓存。
- 覆盖升级验证常见坑：卸载注册表项可能没有 `InstallLocation`，真实安装目录在 `HKCU\Software\<GUID>\InstallLocation`；同一 Node 进程读取被替换的 `app.asar` 前需调用 `@electron/asar` 的 `uncacheFilesystem`（或另起进程），否则会按旧偏移读出脏数据；NSIS 静默卸载异步完成，需轮询安装目录与注册表；调用窗口 `CloseMainWindow` 前等待主窗口句柄出现；不要在有现有安装或用户数据的默认 profile 上直接执行破坏性验证。
- 未执行/待验收：用户人工验收（从安装器安装后通过开始菜单快捷方式走查，不是自动化静默安装）；原生对话框的人工交互验证（同数据目录已有外部服务的提示与浏览器打开/退出、窗口关闭时的忙碌任务确认；外部服务检测辅助函数已有单元测试）；干净环境下的普通非管理员 Windows 账户与无 Node/pnpm 机器验收；Electron 46/Node 26；Electron 下 profile `.env` 局域网/密码配置走查；端口退避导致端口变化时桥返回新地址并跳转的实测（E2E 使用固定端口）；代码签名与自动更新不在首版范围。

验收继续以以下用户结果为准（未完成项待用户验收补记）：

- 实际安装入口（开始菜单/桌面快捷方式启动）打开独立窗口，默认 `http://127.0.0.1:8765/` 或实际退避端口页面渲染正常、控制台无错误、日志无未预期错误。
- 复用现有 `%LOCALAPPDATA%\domain-dashboard` 数据目录：已有账号、域名、设置与凭据解密读取正常；`master.key` 不可缺失；可选 `.env` 生效，宿主注入的 `DD_APP_SHELL`/`DD_LIFECYCLE_CONTROL`/`DD_DATA_DIR` 不被覆盖；同数据目录便携包实例先运行时出现外部实例提示，不并行占用同一数据目录。
- 直接点击窗口关闭按钮在无任务时优雅退出，有任务时出现原生确认并可取消或强制退出；退出后无残留 Electron/服务子进程与监听端口。
- 安装器无需管理员权限，开始菜单/桌面快捷方式与卸载器可用；卸载保留 `%LOCALAPPDATA%\domain-dashboard` 并提示路径；重装/升级覆盖应用文件后数据与 `.env` 保留；关闭应用后安装器可替换被占用文件。
- 最小验证遗留项补测：Electron 46/Node 26 升级前另做冒烟；代码签名与自动更新不在首版验收范围。

### 落地计划

- **服务端与前端契约**：抽取共享忙碌判定；服务端入口支持 `parentPort` shutdown 与忙碌回复；前端 `DesktopBridge` 结果联合类型、`force` 与忙碌二次确认，补单元测试；保持纯 Web/HTTP 路径行为不变。
- **桌面壳**：新增 `apps/desktop` 主进程、preload、引导、错误页、单实例与外部实例检测、profile `.env` 与数据目录、日志、窗口安全设置；复用 `ops.mjs` 语义并补主进程单元测试。
- **打包与安装器**：新增 `scripts/package-electron.mjs`、electron-builder 配置与测试；接入载荷校验、冒烟、fuses、NSIS 每用户安装器与产物校验和；必要时抽取 `package-windows.mjs` 的共享辅助。
- **文档与验收**：同步更新 README、runbook、app-lifecycle、windows-package 与 API/架构说明中受影响条目；按上述验收清单在真实安装入口逐项验证，验收前不提交，验收后再按仓库提交规范收口。
