## 本地 WebUI 运维体验与命令行控制

- 状态：Accepted（2026-12-17 用户确认设计并完成收尾实现与验证；`ops restart` 基础形态此前已实现）
- 日期：2026-12-16（2026-12-17 补充收尾设计并实现验证）
- 关联：[局域网访问](lan-access.md)、[应用运行形态与生命周期控制](app-lifecycle.md)、[端口自动退避与单实例运行控制](port-auto-fallback.md)、[Windows 普通用户分发包设计](windows-package.md)、[启动、配置与数据运维](../runbook.md)、[SPEC-0010](../specs/0010-local-ops-completion.md)
- 参考：对本地预览项目 `web-learn/frontend_design` 的生命周期脚本与服务模式进行比较后的可迁移结论；其无认证局域网权限模型、PowerShell 专属实现和 Web 进程自重启机制不纳入本方案。

### 当前实现进度

2026-12-17 已实现 `pnpm ops restart [--lan] [--host <地址>] [--port <端口>]` 的基础形态：

- 停止前校验：运行记录 PID 存活、健康接口返回 `service=domain-dashboard`、实例锁 PID 与运行记录一致；校验失败只报错并保持旧实例运行，不杀进程。
- 不传 `--lan`/`--host`/`--port` 时通过 `/api/v1/auth/status` 读取当前认证模式，并按运行记录的 host、port 与认证模式前台重启；读取或一致性校验失败时报错并要求显式传入启动选项。
- 显式传入选项时沿用 `start` 的优先级与校验；选项非法在停止前以退出码 `2` 失败；`DD_PORT_AUTO=0` 且目标端口变化时在停止前检查目标端口。
- 停止后等待进程退出（超时 10 秒，不自动强杀），清理旧 PID 对应的运行记录与实例锁残留；没有运行实例时等同 `start`。
- 2026-12-17 收尾实现完成并验证：`ops stop`、`--no-lan`、忙碌任务检查与 `--force`、超时后显式强杀、本机运维控制通道（原子忙碌判定与优雅关闭，兼容旧实例回退）、`ops status --json`、健康接口 `startedAt`/`buildChanged` 与 WebUI 待重启提示/受管实例重启按钮均已落地；`pnpm check`、`pnpm build`、实际入口 `http://192.168.1.22:8765/` 重启与浏览器走查通过，证据与未执行边界见 [SPEC-0010](../specs/0010-local-ops-completion.md)。
- 明确不在本轮：Windows 便携包启动器的命令行模式参数透传（仍由 profile `.env` 决定）、常驻 supervisor、后台服务与多实例管理。

### 目标与非目标

**目标**

- 让使用者随时看清当前是仅本机还是局域网模式、实际监听地址与端口、本机与局域网入口、认证模式和服务启动时间。
- 在服务构建产物新于运行进程时给出可执行的“待重启”提示，并用启动时间变化确认重启完成。
- 为跨平台 `ops` 脚本补充安全的停止/重启与模式切换约定，避免手工查找进程、误杀进程或重启后意外丢失局域网模式。
- 保持单一配置优先级：命令行 > 进程环境变量 > 仓库根 `.env`；命令行选项只影响本次启动，不写入 `.env`。

**非目标**

- 不改变现有局域网安全模型：局域网仍必须使用 `password` 认证，首次设密仍只允许服务器本机完成。
- 不对局域网提供免登录只读页面，不增加 `--lan-write` 或按来源 IP/Origin 判定的写权限旁路。
- 不让服务进程自己拉起后继进程；保持 `DD_LIFECYCLE_CONTROL=managed` 由宿主 supervisor 消费退出码 `75` 的边界。
- 不提供多实例批量停止/重启、按命令行正则匹配进程、交互式端口询问或脚本后端降级。
- 不在公开健康检查中暴露局域网 IP、内部路径或凭据相关信息。

### 推荐设计

#### 状态与入口可观测性

- `ops status` 正常时输出当前运行模式（仅本机/局域网）、监听 `host:port`、本机与局域网入口 URL、认证模式（免密/密码）、版本、健康与数据库状态、运行时长、启动时间 `startedAt` 与构建状态（当前/待重启）；固定非回环监听地址不虚构不存在的回环入口。
- `ops status --json` 输出单个稳定 JSON 对象，stdout 不混入人类文本：`{ running: true, status, database, version, uptimeSeconds, startedAt, buildChanged, mode: "local" | "lan", bindHost, port, localUrl, lanUrls, authMode, healthUrl }`。`localUrl` 在固定非回环地址时为 `null`；`lanUrls` 对 `0.0.0.0` 按非内部 IPv4 接口生成，对固定非回环地址为该地址入口，对仅回环实例为空数组。
- `ops status` 异常时明确区分“未运行”“运行记录过期（PID 不存在或不再匹配）”“健康检查不可达”“运行记录损坏”“发现健康服务但缺少可验证运行记录”，不把缺失状态伪装成健康。`--json` 异常时仍向 stdout 输出单个 `{ running: false, reason: "not_running" | "stale_record" | "unreachable" | "unverifiable" | "invalid_record" | "host_changed", message }` 并以退出码 `1` 结束；人类输出把原因写入 stderr。`host_changed`（2026-12-19 增加，详见 [SPEC-0014](lan-host-stability.md)）表示运行记录的固定监听 IP 已不属于本机，状态命令不向该地址发起健康请求。该命令只读，不修改数据库、配置、运行记录或实例锁。
- `GET /api/v1/health` 仅补充低敏感字段：`startedAt`（ISO 时间，与服务启动时间及 `runtime-port.json` 的 `startedAt` 一致）、`buildChanged`（读取 `apps/server/dist` 下文件的最新 mtime，晚于进程启动时间时为 `true`）与 `webBuildId`（读取当前前端 `index.html` 的构建 meta，缺失/旧构建为 `null`）；不加入 IP、路径或配置细节。
- `pnpm ops start --lan` 与 `pnpm ops status` 展示局域网入口时同时提示：HTTP 不加密、需要密码登录、首次设密只能本机完成、防火墙需按实际端口放行且限制本地子网。服务端启动日志继续打印实际 `local` 与 `lan` 地址。

```mermaid
flowchart LR
  CLI["ops status / --json"] --> RT["runtime-port.json<br>pid / host / port / startedAt"]
  CLI --> H["GET /api/v1/health<br>status / startedAt / buildChanged"]
  CLI --> A["GET /api/v1/auth/status<br>authMode / lanAccess / runtime"]
  UI["本地 WebUI 状态与通知"] --> H
  H --> M{"构建产物晚于进程启动?"}
  M -- "是" --> N["提示待重启<br>仅展示当前宿主允许的动作"]
  M -- "否" --> K["不显示待重启"]
```

图中的待重启结论只来自只读的 mtime 比较；展示动作时复用解析后的生命周期能力（`restartService`），普通浏览器或局域网实例没有重启能力时不渲染可点击按钮。

#### 构建更新后的待重启提示

- 生产运行读取编译后的 `apps/server/dist`；构建产物的最新 mtime 晚于当前服务启动时间时前端在本地状态区或通知入口显示“服务代码已更新，待重启”，并说明这是构建产物变化，不是业务错误。
- 确认重启完成使用 `startedAt` 变化（或 `ops status` 输出最新启动时间），不以端口可连接或 HTTP 200 单独判断。
- 重启动作的呈现方式保持分层：
  - `managed` WebUI 宿主或 Electron preload 桥提供重启能力时，提示里可以给出“重启服务”动作；忙碌任务检查继续使用 [应用运行形态与生命周期控制](app-lifecycle.md) 的同步任务、名称服务器批次和运行中操作口径。
  - 普通浏览器、未启用生命周期的 WebUI 与局域网实例只显示只读提示和下一步命令行提示，不显示无效按钮，也不提供远程重启入口。
- 待重启提示在 `AppShell` 顶栏下方以单行状态通知条呈现（窄屏可换行，不遮挡内容）：`GET /api/v1/health` 每 30 秒并在窗口聚焦时刷新；`buildChanged` 为 true 时显示“服务代码已更新，待重启”及“当前页面仍由旧构建提供服务”。当解析后的生命周期能力包含 `restartService`（`managed` WebUI 宿主或 Electron preload 桥）时，通知条提供“重启服务”按钮，复用现有确认弹窗、忙碌计数与二次确认流程；其他运行形态只显示只读提示与“在服务器本机运行 `pnpm ops restart`”命令说明。通知条右侧提供关闭图标按钮（可访问名“关闭待重启提示”），关闭只隐藏当前这次提示且不替代重启恢复动作；`buildChanged` 恢复 `false` 后重置关闭态，后续再次出现新构建时重新显示。HTTP 重启后的页面恢复轮询须等待健康接口 `startedAt` 与重启前不同再刷新；超时复用现有错误阻塞页。重启后页面重新加载，`buildChanged` 为 false 时通知条消失；健康轮询失败不渲染待重启提示。
- 待重启提示不能在页面或接口中自行触发进程重启；真正的进程生命周期仍由宿主 supervisor 或命令行 `ops restart` 负责。

#### 前端构建版本提示与资源加载恢复

- 前端构建时在 `index.html` 注入 `web-build-id` meta，服务端通过健康接口 `webBuildId` 返回当前构建标识；页面自身标识与服务器不一致时，在顶栏下方显示“页面已有新版本”通知条与“刷新页面”按钮，不因空闲自动刷新以保护未保存输入。详见 [前端构建版本检测与资源加载失败恢复设计](frontend-build-recovery.md) 与 [SPEC-0019](../specs/0019-frontend-build-recovery.md)。
- 旧标签页点击路由触发旧 chunk 404 时，`vite:preloadError` 监听在 10 秒冷却内自动刷新一次；冷却中、存储不可用或仍失败时由 `ErrorBoundary` 显示可操作错误页，普通渲染异常也由错误兜底承接，不再出现空白页。SPA 回退返回的 `index.html` 使用 `Cache-Control: no-store`。

#### 安全的 `ops stop` 与 `ops restart`

现有 `ops` 只有前台 `start`，切换局域网模式或更新后端时需要手工找进程停止。补充两个非交互命令：

| 命令 | 语义 | 关键约束 |
| --- | --- | --- |
| `pnpm ops stop` | 停止由本数据目录运行记录对应的服务实例 | 先校验运行记录 PID 存活、健康接口返回 `service=domain-dashboard` 且实例锁/端口记录一致；校验失败只报告诊断，不杀进程 |
| `pnpm ops restart` | 停止后重新启动已构建服务 | 默认保持当前生效的监听地址、端口与认证模式；忙碌任务存在时默认拒绝，显式 `--force` 才继续并输出风险提示 |

`ops restart` 的模式选项沿用现有命令行契约，并补充对称关闭选项：

| 选项 | 本次生效行为 |
| --- | --- |
| 无模式选项 | 保持当前运行实例的监听 host/port 与认证模式；从运行记录和本机只读状态获取，读取不到时回退 `.env`/环境变量并明确提示，不静默切换模式 |
| `--lan` | 临时强制局域网模式：绑定 `0.0.0.0` 并强制 `password` 认证，覆盖本轮环境与 `.env` 中的 `HOST` 和 `DD_AUTH_MODE=off` |
| `--no-lan` | 临时强制仅回环地址：忽略环境与 `.env` 中的 `DD_LAN_ACCESS` 与 `HOST`，绑定 `127.0.0.1`；不改写 `DD_AUTH_MODE`；与 `--lan` 或非回环 `--host` 互斥，同时传入时退出码为 `2`；可与回环 `--host` 组合 |
| `--host <地址>` | 覆盖本次监听地址；非回环地址强制局域网模式与 `password` 认证；与 `--lan` 组合时不能是回环地址 |
| `--port <端口>` | 覆盖本次首选端口，只接受 `1-65535` 整数；非法值退出码为 `2` |

- `--no-lan` 同时加入服务入口、`ops start` 与 `ops restart` 并保持同一解析/校验规则，避免包装脚本与直接入口语义漂移；非法组合在停止旧实例前以退出码 `2` 失败，不改写 `.env`。Windows 便携包启动器本轮不扩展参数透传，仍由 profile `.env` 决定模式。
- 继续使用运行记录现有 `pid`/`host`/`port`/`startedAt` 字段，认证模式通过只读 `/api/v1/auth/status` 校验一致性；记录或健康/认证状态不一致时按上表回退并显式提示，不把旧 PID 记录当成可重启目标。
- 停止流程通过本机运维控制通道请求优雅关闭并等待进程退出；超时后报告未停止，只有显式 `--force` 才强制结束并提示可能中断写入任务。
- 仍遵守单实例约束：同一数据目录同时只允许一个实例；不为并行运行绕过实例锁。备份、恢复、更新等命令继续拒绝在服务运行时执行，`ops stop/restart` 与它们的互斥规则保持一致。

#### 本机运维控制通道（本轮实现）

- 服务监听成功后生成随机控制令牌（32 字节 base64url），与 PID 一起原子写入数据目录 `ops-control.json`（权限 0600，退出时按 PID 清理，崩溃后由下次启动覆盖或停止命令按 PID 清理）。令牌不写入日志、stdout、健康接口、状态输出或任何 API 响应。
- 新增 `POST /api/v1/system/ops/shutdown`（请求体严格为 `{ "force"?: boolean }`，响应 `Cache-Control: no-store`）：
  - 请求头 `X-Ops-Token` 与进程内令牌进行常量时间比较；同时要求来自本机（远端地址为回环地址，或等于 `request.socket.localAddress`），`Host` 主机名为回环或本机地址。该路由在全局认证钩子中按精确路径排除会话/CSRF 校验，改由上述令牌与本机校验独占保护；日志脱敏 `x-ops-token`，不增加 CORS。
  - 处理时按现有口径重新计算忙碌任务（运行中同步任务、`pending`/`running` 名称服务器批次、`queued`/`running` 的 `nameservers.update` 操作）。忙碌且 `force !== true` 返回 `409 OPS_BUSY` 与 `details`；重复关闭返回 `409 OPS_IN_PROGRESS`；非法请求体 `400 VALIDATION_ERROR`；令牌缺失或错误 `401 OPS_AUTH_REQUIRED`；非本机来源 `403 OPS_LOCAL_ONLY`。
  - 校验通过返回 `202 { "accepted": true }` 与 `Connection: close`，响应完成后触发既有幂等 `requestShutdown("stop")`；服务优雅关闭 Fastify 与 SQLite 后以退出码 `0` 退出。该通道独立于 `DD_LIFECYCLE_CONTROL` 与 `DD_APP_SHELL`，不向浏览器暴露入口。
- `ops stop` 与 `ops restart` 共用安全停止流程：
  - 停止前校验运行记录、PID 存活、健康接口身份（`service=domain-dashboard`）、实例锁 PID 一致；校验失败只报诊断，不杀进程。
  - 读取 `ops-control.json`（PID 需匹配）并调用关闭接口；`409 OPS_BUSY` 时默认拒绝并显示任务计数，只有显式 `--force` 才带 `force: true` 重试并向 stderr 输出任务中断警告。忙碌判断在服务端请求时再次执行，避免检查与停止之间的竞态。
  - 接受后等待 PID 在 10 秒内退出；成功则清理该 PID 的运行记录、实例锁与控制记录。超时且带 `--force` 时强制结束进程（Windows 强制终止/其他平台 `SIGKILL`），确认退出后清理；超时且无 `--force` 时报错并保持进程，不自动强杀。
  - 旧实例（没有控制接口，返回 `404 NOT_FOUND`）无法确认内存中同步任务且无法确认优雅关闭：默认拒绝并提示；只有 `--force` 才回退到操作系统信号并等待/强制结束，并输出“未确认优雅关闭”的边界提示。令牌缺失/不匹配或无权限（401/403）按安全错误拒绝，不回退强杀。
  - 没有运行实例时 `ops stop` 输出“服务未在运行”并以退出码 `0` 结束；运行记录或实例锁指向已死亡 PID 时仅清理该 PID 的过期记录并说明。配置地址上存在健康服务但缺少可验证运行记录时拒绝停止。
  - `ops restart` 复用该停止流程后按原有保持/显式选项逻辑启动；旧实例升级场景允许 `--force` 通过信号回退重启，新实例生成新令牌。

```mermaid
flowchart TD
  A["ops stop / ops restart"] --> B["读取 runtime-port.json、实例锁与 ops-control.json"]
  B --> C{"PID 存活、健康接口确认属于本服务且锁一致?"}
  C -- "否" --> X["报告诊断，不杀进程"]
  C -- "是" --> D{"服务端确认存在运行中同步/批次/操作?"}
  D -- "是且无 --force" --> E["显示任务计数并拒绝"]
  D -- "否或 --force" --> F["POST /system/ops/shutdown 请求优雅关闭并等待退出"]
  F --> G{"在超时内退出?"}
  G -- "否且无 --force" --> H["报告未停止，不自动强杀"]
  G -- "否且 --force" --> H2["强制结束并清理，输出中断警告"]
  G -- "是" --> I["清理运行记录/锁/令牌；restart 时按保持或显式模式启动并验证 startedAt 更新"]
```

#### CLI 约定与 Windows 入口

- 保持 `scripts/ops.mjs` 跨平台 Node 标准库实现，不引入 PowerShell 副本；继续遵守退出码 `0` 成功、`1` 运行失败、`2` 用法错误，错误写到 stderr，stdout 留给可管道化输出。
- 命令行选项只影响本次启动/重启，不回写 `.env`；`--lan` 与 `--no-lan` 的互斥以及与 `--host`/环境变量的冲突都在启动前失败并给出可读的处理建议。
- Windows 便携包启动器仍按 profile `.env` 启动后台服务，本轮不增加 `--lan`/`--no-lan`/端口参数透传；后续开放参数时复用同一解析规则并转发至服务入口，不新增批处理命令行解析分支。
- 帮助与文档示例继续通过 `node apps/server/dist/index.js --help`、`pnpm run start -- --help`、`pnpm ops --help` 查看；`ops status --json`、`ops stop/restart --help` 实现后同步在同一入口登记，并同步更新 runbook 与局域网文档。

### 明确不吸收的设计

| 不建议照搬的设计 | 原因 |
| --- | --- |
| 无认证的局域网只读页面、`--lan-write` 或按来源 IP/Origin 判定写权限 | `domain-dashboard` 管理真实注册商凭据与写入操作，必须继续以密码会话和 CSRF 保护全部受保护接口；IP/Origin 仅作辅助校验，不能替代认证 |
| Web 进程收到请求后自行 spawn 后继并退出 | 缺少 supervisor 与就绪回滚，端口竞争或子进程启动失败会断服；我们保留退出码 `75` + supervisor 生命周期模型 |
| PowerShell 作为唯一生命周期入口、按命令行文本匹配进程、静默强制结束 | 平台绑定且易误杀；我们的跨平台 `ops` 以运行记录、服务身份校验和实例锁为准 |
| 多实例 `RestartAll` / `StopAll`、交互式冲突端口询问 | 单用户控制台以单实例锁与自动端口退避为主，不需要更多的人机交互分支和批量杀进程能力 |
| 底层直接入口与包装脚本使用不同默认 LAN 开关或兼容空旗 | 双默认会导致“直接启动 vs 包装脚本 vs 重启”行为不一致；我们保持单一配置真源与明确优先级 |
| 在公开健康接口返回局域网 IP 列表/服务内部路径，或引入其他后端降级 | 无必要的信息暴露与无关依赖；项目运行依赖 Node、Fastify 与 SQLite，不存在等价降级路径 |
| 持久化服务日志读取入口（`ops logs`） | 当前前台 `ops start` 与 Windows 启动器已有各自日志渠道；如后续增加后台启动再单独设计日志归属，不在本轮先扩范围 |

### 实施顺序与验收

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| 状态观测 | `ops status` 模式/入口/启动时间字段与 `--json`；health 增加 `startedAt` 与 `buildChanged` | 单元测试与真实入口验证仅回环/局域网两种模式；旧 `runtime-port.json` 兼容；未认证 health 不泄露 IP/路径 |
| 待重启提示 | 构建 mtime 与启动时间比较、`/api/v1/auth/status` 能力联动、本地只读提示 | 构建后未重启时提示出现，重启后 `startedAt` 更新提示消失；普通浏览器/局域网无重启按钮；忙碌任务时仍按生命周期边界处理 |
| 安全停止/重启 | 统一参数解析与 `--no-lan` 对称选项、运行记录有效模式扩展、`ops stop/restart` | 错误 PID/伪造记录/服务身份不匹配时拒绝；忙碌任务默认拒绝；显式 `--lan`/`--no-lan` 切换符合优先级；真实入口在 Windows 与至少一个 POSIX 环境验证 stop/restart 与退出码 |
| 文档同步 | runbook、README、lan-access 与 Windows 启动器说明随实现同步 | `pnpm check` 通过；实际入口健康、模式和 status 输出与文档一致；未实现的能力不写进操作手册作为可用命令 |
