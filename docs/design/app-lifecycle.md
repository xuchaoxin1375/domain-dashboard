## 应用运行形态与生命周期控制

- 状态：Accepted（2026-12-15 首期通用能力、服务端接口与前端交互已实现；2026-12-16 Electron Windows 桌面壳、preload 桥与 `utilityProcess` 生命周期接入已实现，见 [Electron Windows 桌面应用设计](electron-desktop.md)；Windows 便携包启动器注入/supervisor 待后续）
- 日期：2026-12-15（2026-12-16 更新 Electron 宿主实现与桥契约）
- 关联：[端口自动退避与单实例运行控制](port-auto-fallback.md)、[Windows 普通用户分发包](windows-package.md)、[本地认证模式](auth-mode.md)、[局域网访问](lan-access.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与非目标

**目标**

- 为本地应用封装（Electron、本地 WebUI 外壳、桌面容器）提供前端可见的退出应用、停止服务与可选的重启服务入口。
- 保持纯 Web 与局域网部署为纯 Web 形态，默认不显示生命周期动作，不因页面默认状态误停共享实例。
- 生命周期能力由宿主注入，前端只按能力显示动作，不猜测运行环境。
- 服务端提供受本机限制的生命周期接口，复用现有单实例、认证、CSRF 与优雅关闭机制。
- 退出应用与重启服务由宿主负责执行，服务进程不自重启。

**非目标**

- 不尝试让浏览器标签页关闭自身；纯浏览器场景不提供退出应用。
- 不提供远程停服、局域网停服或通过反向代理暴露生命周期接口。
- 首期不新增 Electron 壳（2026-12-16 已按 [Electron Windows 桌面应用设计](electron-desktop.md) 实现 Electron 宿主），不包含托盘常驻、系统服务、在线更新或自动崩溃拉起。
- 不提供生命周期操作历史页或审计中心。
- 不在设置页提供启用/禁用开关；这是部署与宿主属性，不是用户偏好。

### 动作与语义

| 动作 | 语义 | 可用宿主 | 执行方式 |
| --- | --- | --- | --- |
| 退出应用 `quitApp` | 关闭桌面窗口并结束应用进程，先优雅关闭服务 | Electron 桌面壳 | preload IPC 交由主进程 |
| 停止服务 `stopService` | 只停止本机 Fastify 服务进程，页面保留并显示已停止状态 | 本地 WebUI/启动器；Electron 可选桥接 | 本机 HTTP 接口或 preload IPC |
| 重启服务 `restartService` | 优雅关闭旧服务进程，再由宿主重新拉起并恢复页面 | 有 supervisor 的 WebUI、Electron 主进程 | HTTP 接口后退出码 `75`，或 preload IPC |

动作边界：

- 浏览器标签页无法可靠调用 `window.close()`，因此「退出应用」只存在于拥有窗口控制权的 Electron/桌面壳桥。
- 只有宿主能在关闭后重新拉起服务时才声明 `restartService`；没有 supervisor 的本地浏览器只提供 `stopService`。
- Electron 首版默认提供退出应用与重启服务；若窗口在停止服务后仍保持可操作，再通过桥提供停止服务。

### 运行形态与能力协商

运行形态由宿主注入，前端不根据 URL、端口或 UA 猜测：

| 运行形态 | 宿主注入方式 | 默认能力 | 适用场景 |
| --- | --- | --- | --- |
| `browser` | 无，或 `DD_APP_SHELL=browser` | 全部隐藏 | `pnpm start`、`pnpm dev`、局域网实例 |
| `webui` | 启动器设置 `DD_APP_SHELL=webui` 与 `DD_LIFECYCLE_CONTROL=local` 或 `managed` | `local` 仅停止服务；`managed` 支持停止与重启 | Windows 便携包、本地 WebUI 启动器 |
| `electron` | 主进程设置 `DD_APP_SHELL=electron` 并通过 preload 暴露 `window.ddDesktop` | 由 `window.ddDesktop` 实际提供的方法决定 | Electron 桌面壳 |

配置约定：

- `DD_APP_SHELL`：`browser`(默认) | `webui` | `electron`；非法值在配置加载阶段失败。
- `DD_LIFECYCLE_CONTROL`：`off`(默认) | `local` | `managed`；非法值在配置加载阶段失败。
- `local` 允许本机停止服务，不声明重启；`managed` 允许本机停止与重启，要求宿主 supervisor 识别重启退出码。
- `DD_LIFECYCLE_CONTROL` 非 `off` 且运行在 `DD_LAN_ACCESS=1` 或非回环 `HOST` 时，启动阶段直接失败并提示生命周期控制只支持回环地址。
- `DD_AUTH_MODE=off` 可与生命周期控制共存：仍校验本地会话、CSRF、回环地址与 `Host`，只面向本机单用户。

服务端在 `GET /api/v1/auth/status` 中返回运行形态与 HTTP 可执行能力：

```ts
interface RuntimeCapabilities {
  host: "browser" | "webui" | "electron";
  actions: {
    stopService: boolean;
    restartService: boolean;
  };
}
```

Electron preload 桥只暴露最小 IPC 方法，不暴露 Node 或文件系统能力；主进程启用 `contextIsolation`、`sandbox` 并关闭 `nodeIntegration`：

```ts
type DesktopLifecycleResult =
  | { ok: true; url?: string }
  | { ok: false; code: "LIFECYCLE_BUSY"; details: LifecycleBusyDetails }
  | { ok: false; code: "LIFECYCLE_FAILED"; message: string };

interface DesktopBridge {
  host: "electron";
  quitApp(options?: { force?: boolean }): Promise<DesktopLifecycleResult>;
  stopService?(): Promise<void>; // 首版 Electron 不提供
  restartService?(options?: { force?: boolean }): Promise<DesktopLifecycleResult>;
}
```

前端能力适配器 `apps/web/src/lib/lifecycle.ts` 合并服务端 `runtime` 与 `window.ddDesktop`：

- `quitApp` 仅当 `window.ddDesktop?.quitApp` 存在时为 true。
- 存在桌面桥时，桥实现的动作优先；未实现的动作回退到服务端声明。
- 桌面桥存在时运行形态视为 `electron`；动作是否显示以合并后的布尔值为准。
- Electron 主进程默认设置 `DD_LIFECYCLE_CONTROL=off`，所有动作走 preload IPC，不额外暴露 HTTP 停止/重启入口。
- 桥接动作支持运行中任务判定：首次调用不带 `force` 时返回 `LIFECYCLE_BUSY` 与任务计数，前端进入二次确认后带 `force: true` 重试；首版只暴露 `quitApp` 与 `restartService`，不暴露 `stopService`。

```mermaid
flowchart LR
  A["启动器环境变量"] --> B["服务端<br>runtime 能力"]
  H["Electron<br>preload 桥"] --> C["前端能力适配器"]
  B --> C
  C --> D{"动作有权限?"}
  D -->|"是"| E["管理员菜单<br>显示动作"]
  D -->|"否"| F["隐藏入口"]
```

### 服务端接口与安全边界

以下为 API 契约草案；实现时同步更新 [API 契约](api-contract.md)。

#### `GET /api/v1/auth/status` 扩展

在现有响应中增加 `runtime` 字段：

```json
{
  "authMode": "off",
  "lanAccess": false,
  "setupRequired": false,
  "setupAllowed": false,
  "authenticated": true,
  "user": { "id": "local", "label": "本地管理员" },
  "csrfToken": "…",
  "runtime": {
    "host": "webui",
    "actions": {
      "stopService": true,
      "restartService": true
    }
  }
}
```

#### `POST /api/v1/system/lifecycle`

请求头沿用现有写请求要求：`X-CSRF-Token`。请求体：

```ts
interface LifecycleRequest {
  action: "stop" | "restart";
  force?: boolean;
}
```

成功响应 `202`：

```json
{
  "accepted": true,
  "action": "restart"
}
```

响应带 `Connection: close`，并在响应完成后再调度关闭，避免 keep-alive 连接延迟关闭。

错误响应：

| HTTP | `code` | 条件 |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | 请求体不符合 schema 或包含未知字段 |
| 401 | `AUTH_REQUIRED` | `password` 模式未登录或会话过期 |
| 403 | `CSRF_INVALID` | CSRF Token 缺失或不匹配 |
| 403 | `LIFECYCLE_DISABLED` | 生命周期控制未开启或该动作不受支持 |
| 403 | `LIFECYCLE_LOCAL_ONLY` | 请求非回环来源、`Host` 非回环主机名或处于局域网模式 |
| 409 | `LIFECYCLE_RESTART_UNSUPPORTED` | 未启用 `managed` 模式时请求 `restart` |
| 409 | `LIFECYCLE_BUSY` | 存在运行中任务且 `force` 不为 `true` |
| 409 | `LIFECYCLE_IN_PROGRESS` | 实例已接受停止/重启请求，正在关闭 |

`LIFECYCLE_BUSY` 的 `details` 给出可行动信息，例如：

```json
{
  "activeSyncRun": true,
  "activeBatches": 1,
  "runningOperations": 2
}
```

安全检查顺序：

- 路由不加入公开路径，沿用全局认证与写请求 CSRF 校验。
- 校验 `request.ip` 属于回环地址，不信任 `X-Forwarded-For`。
- 校验 `Host` 头主机名属于 `127.0.0.1`、`localhost`、`::1` 或 `[::1]`；端口可带可不带。该检查用于防 DNS rebinding，不能只依赖回环绑定。
- `lanAccess` 为 true 时服务端拒绝并要求宿主关闭生命周期控制；获取能力时也不声明动作。
- 不增加 CORS 允许头；自定义 CSRF 头继续触发跨源预检拦截。
- 已知边界：同机同用户的其他本地进程本来就拥有结束该进程的操作权限，本机免密模式下的接口不把这部分权限扩大到远程或跨站页面。

任务忙碌判定：

- 存在 `running` 的同步任务。
- 存在 `pending` 或 `running` 的名称服务器批次。
- 存在 `queued` 或 `running` 的 `nameservers.update` 操作。

存在以上任一情况时，前端确认弹窗明确说明会中断的任务，用户二次确认后传 `force: true`；服务端记录日志后继续。关闭后可能被中断的操作按现有启动恢复逻辑处理：同步任务丢失内存进度，运行中 operation 标记为 `interrupted`，批次置为 `paused`。

优雅关闭约束：

- 在 [index.ts](../../apps/server/src/index.ts) 抽取单一幂等关闭函数 `requestShutdown({ action })`，供 `SIGINT`、`SIGTERM` 与生命周期接口共用，避免重复关闭与重复清理。
- 关闭顺序：先停止接收新请求，再关闭 Fastify（现有 `onClose` 负责释放同步任务与关闭 SQLite），随后清理 `runtime-port.json` 与 `server.lock`，最后退出。
- 正常停止退出码 `0`；重启请求清理后退出码 `75`，由宿主 supervisor 识别后重新拉起。
- 设置 5 秒关闭超时；超时后仍执行清理并退出，残留的运行记录与实例锁由下次启动的 PID 存活检查兜底，不无限挂起。
- `buildApp` 接收可注入的生命周期处理器，使路由测试不直接依赖 `process.exit`；真正的退出与退出码由服务入口处理。
- 服务入口在存在宿主 IPC 控制通道时监听关闭消息，并复用同一 `requestShutdown`；服务进程不自行 spawn 新进程接管重启。

### 机制

以下两张图分别说明本机 HTTP 生命周期请求的判断路径与宿主监督者重启流程；Electron 的 IPC 路径在「宿主接入」中说明。

服务生命周期状态：

| 状态 | 含义 | 新的生命周期请求 |
| --- | --- | --- |
| `running` | 服务正常处理请求 | 允许进入检查流程 |
| `shutting_down` | 已接受停止或重启，正在优雅关闭 | 返回 `409 LIFECYCLE_IN_PROGRESS` |
| `exited` | 进程已退出，由宿主负责后续动作 | 不适用 |

```mermaid
flowchart LR
  A["POST<br>/system/lifecycle"] --> B{"能力开启<br>且仅本机?"}
  B -->|"否"| C["401 / 403 / 409"]
  B -->|"是"| D["校验任务<br>并返回 202"]
  D --> E["优雅关闭与清理"]
```

```mermaid
sequenceDiagram
  participant R as 前端
  participant S as 服务进程
  participant H as 宿主监督者
  R->>S: POST /system/lifecycle<br>action=restart
  S-->>R: 202 Accepted
  S->>S: 优雅关闭并清理运行记录
  S-->>H: 退出码 75
  H->>S: 重新拉起并等待健康检查
  H-->>R: 返回新地址或恢复完成
  R->>R: 轮询健康检查并刷新页面
```

### 宿主接入

#### 本地 WebUI 与启动器

- [windows-launcher.mjs](../../scripts/windows-launcher.mjs) 接入时在启动服务时注入 `DD_APP_SHELL=webui` 与 `DD_LIFECYCLE_CONTROL=local`，页面即可提供停止服务；当前启动器派发后台进程后自身退出，因此没有重启能力。
- 需要重启时改为常驻 supervisor（可由启动器子命令或独立监督进程实现）：监督进程拉起服务子进程，监督退出码；收到 `75` 时重新拉起，收到 `0` 时正常退出，其他异常退出报告日志路径，不做无限自动重启。
- supervisor 模式下注入 `DD_LIFECYCLE_CONTROL=managed`；`server.pid` 由 supervisor 在子进程退出时清理，页面内停服后不再留下过期 PID 记录。非 supervisor 模式下，现有下次启动/停止时的 PID 存活检查继续清理过期记录。
- supervisor 重启成功后从 `runtime-port.json` 与健康检查确认实际地址；保持端口优先，若端口发生变化，由宿主页面跳转或 WebView 重新加载新地址；纯浏览器旧标签页无法自动获知新端口时显示明确提示。

#### Electron 桌面壳

- 主进程负责通过 `utilityProcess`（Electron 内置 Node）启动并监管 Fastify 服务子进程，等待健康检查后加载实际端口页面；设置 `DD_APP_SHELL=electron`，将 `DD_LIFECYCLE_CONTROL` 保持为 `off`，不暴露 HTTP 生命周期接口；实现见 [Electron Windows 桌面应用设计](electron-desktop.md)。
- 主进程通过 `utilityProcess` 的 `process.parentPort` 消息通知服务子进程执行同一 `requestShutdown`（保留 Node `process.send` 分支），支持 `shutdown` 请求与服务端 `lifecycle-busy` 回复，不依赖 `process.kill` 在 Windows 上的强制终止语义。
- preload 以 CJS + `contextBridge` 暴露 `window.ddDesktop`，包含 `quitApp` 与 `restartService`，不暴露 `stopService`；内置错误页额外使用 `retryStart()` 重新拉起服务，不向普通业务页面暴露通用 IPC。
- `quitApp`：先请求服务优雅关闭并设置超时，再关闭窗口并调用 `app.quit()`；忙碌且未带 `force` 时返回 `LIFECYCLE_BUSY` 计数，退出过程中页面显示「正在退出应用…」。
- `restartService`：主进程优雅关闭旧服务子进程（退出码 `75`），重新拉起并等待健康检查，返回 `{ ok, url }`；若端口变化，返回实际地址供渲染进程跳转；失败时返回 `{ ok: false, code: "LIFECYCLE_FAILED" }` 并切入本地错误页，不静默重试。
- 桌面壳只对显式重启请求或错误页「重新启动」重新拉起服务；服务异常退出时展示错误页与日志位置，不自动进入重启循环；窗口关闭按钮复用退出流程，忙碌时使用原生确认。
- 渲染进程不启用 `nodeIntegration`，启用 `contextIsolation` 与 `sandbox`，不直接调用进程 API；能力显示以 preload 实际提供的方法为准；打包时关闭 `RunAsNode`、`NodeOptions` 与 `NodeCliInspect` fuses。

#### 纯浏览器与局域网

- 普通浏览器与局域网实例保持全部隐藏，不提供环境变量开关以外的页面设置。
- 局域网模式启动时若配置了非 `off` 生命周期控制，直接启动失败，避免配置错误或后续误改设置造成远程停服。

### 前端交互与视觉

- 入口放在顶栏现有「本地管理员」菜单中，与退出登录分区；不在登录页、侧栏主导航或设置页表单中出现生命周期动作。
- 菜单项按合并后的能力显示：`退出应用`、`停止服务`、`重启服务`；未声明的动作不渲染，不显示为禁用占位。
- 点击动作先打开确认弹窗，复用现有 [Dialog 组件](../../apps/web/src/components/Dialog.tsx) 与焦点管理，写清影响：
  - 停止服务：页面将断开连接，需要重新启动本地服务才能继续使用；已保存数据不受影响。
  - 重启服务：服务将在短暂断开后恢复，页面会自动重新连接。
  - 退出应用：将关闭窗口并停止本地服务。
- 存在运行中任务时，弹窗列出任务数量与影响，用户二次确认后 HTTP 路径请求体带 `force: true`，Electron 桥通过 `LIFECYCLE_BUSY` 结果返回计数并带 `{ force: true }` 重试；前端回到确认步骤，不直接静默强制。
- 请求进行中禁用菜单动作并显示「正在停止服务…」或「正在重启服务…」，防止重复点击；重复请求由服务端 `LIFECYCLE_IN_PROGRESS` 兜底。
- 停止完成后切换为全屏阻塞态「服务已停止，可关闭此页面」，不继续轮询业务接口，避免控制台与网络面板刷失败请求。
- 重启完成后清空 React Query 缓存并重新加载页面，确保会话与 CSRF Token 重新获取；Electron 通过桥返回结果，WebUI 轮询 `/api/v1/health`（约每 500ms–1s，最长约 30 秒）后刷新，超时显示手动刷新提示与日志位置。
- 退出应用进行中显示「正在退出应用…」，由 Electron 主进程关闭窗口；桥调用失败时保留页面并提示错误，不假装已退出。
- 按 [DESIGN.md](../../DESIGN.md)，停止或退出使用普通动作与清晰确认，不使用红色填充危险按钮；图标按钮与菜单项有可访问名称与可见焦点态。

### 失败与回退

- **能力未开启**：菜单隐藏；直接请求返回 `403 LIFECYCLE_DISABLED`，页面不因升级或旧缓存误显示入口。
- **未启用 managed 却请求重启**：返回 `409 LIFECYCLE_RESTART_UNSUPPORTED`，前端不显示重启入口。
- **存在运行中任务**：未带 `force` 返回 `409 LIFECYCLE_BUSY`；确认后强制关闭，被中断任务按现有恢复规则标记为中断并保留检查入口。
- **关闭超时**：5 秒后执行清理并退出；下次启动清理过期锁与运行记录，不把超时写成成功完成。
- **重启后服务不可用**：前端轮询超时后展示手动刷新与日志位置；宿主监督者若拉起失败则保持失败状态并提示日志，不无限循环重启。
- **重启后端口变化**：宿主返回实际地址或页面跳转；纯浏览器无法获知新端口时提示使用实际地址，不伪造已恢复。
- **桌面桥缺失或调用失败**：动作失败保留当前页面并提示错误；Electron 外置浏览器打开时因无桥而不显示退出应用。
- **回退到纯 Web**：移除宿主注入的环境变量或关闭 `DD_LIFECYCLE_CONTROL`，重启服务后所有入口隐藏；不需要数据库迁移。

### 替代方案

- **所有部署无条件显示全部动作**：实现简单，但局域网与其他浏览器会误停共享实例，且浏览器无法真正退出应用；不采用。
- **服务进程退出前 spawn 自身实现重启**：需要处理单实例锁、端口释放竞态、父进程提前退出与 Windows 分离进程孤儿问题；不采用。
- **在渲染进程直接开放 Node 或 shell 执行退出/重启**：扩大 Electron 远程代码执行面；不采用。
- **只保留命令行与启动器脚本**：对普通用户与封装应用不可见、不可达，不满足桌面场景；不采用。
- **把生命周期能力做成 SQLite 设置开关**：部署属性与用户偏好混淆，且增加远程用户误开启风险；不采用。

### 落地计划

- **首期实现（本次设计确认后）**：实现通用能力模型与服务端/前端最小闭环，不新增 Electron 壳。
  - `packages/shared`：运行时能力与生命周期请求 schema。
  - `apps/server`：配置校验、`auth/status` 增加 `runtime`、生命周期路由与本机限制、忙碌检查、`index.ts` 共享优雅关闭、退出码 `75`、服务端测试。
  - `apps/web`：能力适配器、管理员菜单入口、确认弹窗、阻塞态与重启轮询、桌面桥类型声明与 mock 测试。
  - 默认 `off` 保持现有纯 Web 行为；用 `local`/`managed` 环境变量在本地测试能力。
- **宿主适配期（封装宿主落地时）**：Windows 启动器注入能力并增加 supervisor 支持重启；Electron 主进程监管服务与 preload 桥接入；补充分发包与 Electron 验收。
- **文档同步**：实现时更新 [API 契约](api-contract.md)、[启动、配置与数据运维](../runbook.md)、[README](../../README.md) 功能与文档索引。

### 已确认决策

- 默认保持纯浏览器全部隐藏，仅宿主注入开启生命周期能力。
- 不提供设置页开关，能力由部署/宿主环境决定。
- 重启采用宿主 supervisor 消费退出码 `75`，服务进程不自重启。
- 运行中任务采用 `409 LIFECYCLE_BUSY` + 显式 `force: true` 二次确认。

### 验证与验收

2026-12-15 已完成首期实现与以下验证：

- `pnpm check` 通过：类型检查、Biome 与测试通过；shared 5 个测试文件 19 项通过，server 20 个测试文件 149 项通过（含新增 `lifecycle.test.ts` 与配置校验测试），ops/windows 脚本测试通过。
- `pnpm build` 通过，包含前端首屏预算检查（入口 349.27 kB minified / 108.37 kB gzip）。
- 服务端测试覆盖：配置非法值与局域网/非回环组合失败；`auth/status` 返回 `browser/off`、`webui/local`、`webui/managed` 能力；禁用模式 `403 LIFECYCLE_DISABLED`；缺 CSRF、非回环来源、非回环 `Host` 拒绝；严格请求体校验；local 模式拒绝重启；忙碌时返回 `409 LIFECYCLE_BUSY` 与计数且 `force` 可继续；重复请求返回 `LIFECYCLE_IN_PROGRESS`；停止与 managed 重启调度对应处理器。
- 实际入口（`http://127.0.0.1:8765/`，局域网密码模式）重启加载最新构建：健康接口与 `auth/status` 正常，`runtime` 为 `browser` 且动作全部为 `false`；本地管理员菜单仅显示退出登录，无生命周期入口；浏览器控制台无错误，截图已查看。
- 宿主注入 WebUI 临时实例（独立 `DD_DATA_DIR`、端口 `8876`、`DD_APP_SHELL=webui`、`DD_LIFECYCLE_CONTROL=managed`、测试 supervisor）：管理员菜单显示重启服务与停止服务；确认弹窗默认焦点在取消；插入运行中批次后返回忙碌警告并显示任务计数与“仍然停止”；停止后显示“服务已停止”阻塞页，服务退出码 `0` 且 supervisor 退出；将 supervisor 重启延迟设为 2.5 秒后再次重启，显示“正在重启服务…”阻塞页，服务退出码 `75` 后由 supervisor 重新拉起，页面轮询健康接口后自动刷新回概览；重启等待期间仅出现预期的健康检查连接拒绝日志，无应用错误。
- 已用 `mmdc` 渲染三张 Mermaid 图并查看版面；设计文档本地链接检查通过。
- 2026-12-16 已实现 Electron Windows 桌面壳、preload 桥与 `utilityProcess` 生命周期接入，相关验证与未执行项见 [Electron Windows 桌面应用设计](electron-desktop.md#验证与验收)；桌面桥适配器单元测试已加入 `apps/web/test/lifecycle.test.ts`。
- 尚未执行：Windows 启动器注入 `DD_APP_SHELL`/`DD_LIFECYCLE_CONTROL` 与常驻 supervisor；端口变化时的桥接地址跳转实测；Electron 46/Node 26 与干净环境安装验收。
