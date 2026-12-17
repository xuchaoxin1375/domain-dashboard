## SPEC-0010：本地运维命令收尾

- 状态：Implemented（2026-12-17 必需 AC 全部验证并按用户指令提交当前改动）
- 日期：2026-12-17
- 关联：[设计说明（兼任机制图）](../design/local-ops-experience.md)、[局域网访问](../design/lan-access.md)、[应用运行形态与生命周期控制](../design/app-lifecycle.md)、[API 契约](../design/api-contract.md)、[启动、配置与数据运维](../runbook.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)

### 目标与用户结果

- 目标：完成 [本地 WebUI 运维体验与命令行控制](../design/local-ops-experience.md) 中已明确但未实现的收尾项，让使用者可以安全停止/重启本服务、临时切回仅回环、脚本读取稳定状态，并在构建产物更新后得到明确的待重启提示。
- 用户/角色：在服务器本机通过 `pnpm ops` 或 Node 命令维护本地单用户控制台的用户；通过浏览器查看本地实例状态的管理员。
- 成功结果：
  - `ops stop` 校验运行记录、健康身份与实例锁后优雅停止；存在运行中任务时默认拒绝，`--force` 才继续；
  - `ops start`/`ops restart`/服务入口支持 `--no-lan` 临时强制仅回环地址并保持与 `--lan` 的冲突规则；
  - `ops status` 与 `--json` 给出模式、地址、入口、认证模式、启动时间、构建状态与明确的未运行/过期/不可达原因；
  - 健康接口提供 `startedAt`/`buildChanged`，WebUI 在构建产物更新后显示待重启提示并复用现有重启确认流程。

### 范围

- 包含：
  - 服务入口、`ops start`、`ops restart` 的 `--no-lan` 选项与冲突/优先级校验；
  - 本机运维控制通道：`data/ops-control.json` 令牌文件与 `POST /api/v1/system/ops/shutdown`，复用现有忙碌任务口径与 `requestShutdown`；
  - `ops stop`、`ops stop/restart --force`、忙碌任务保护、优雅停止超时强杀、旧实例降级边界与帮助/退出码；
  - `/api/v1/health` 增加 `startedAt`/`buildChanged` 与共享 schema；
  - `ops status` 人类输出与 `--json` 稳定输出及失败原因分类；
  - `AppShell` 待重启通知条、健康轮询、可重启宿主动作与 HTTP 重启后等待 `startedAt` 变化；
  - README、runbook、lan-access、api-contract、local-ops-experience 与文档索引同步。
- 不包含：
  - 不改变浏览器生命周期接口（`POST /api/v1/system/lifecycle`）的现有认证/CSRF/回环限制；
  - 不增加后台常驻 supervisor、系统服务、多实例管理、端口切换、日志查看命令或 Windows 便携包启动器参数透传；
  - 不改变真实注册商同步、NS 写入、账单查询与数据库结构；不新增数据库迁移；
  - 不增加待重启提示的独立通知中心或手动永久关闭开关。
- 支持范围：Windows 11 + PowerShell 为主要实测环境；macOS/Linux 使用同一 Node 实现但真实 stop/restart 至少补充一个 POSIX 环境验证（未执行则记录未跑）；浏览器以当前支持的桌面/窄屏视口为准。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 本地运维修正只作用于当前数据目录的运行记录/实例锁对应 PID；身份、实例锁或令牌不匹配时绝不结束进程。
  - `ops-control.json` 令牌不出现在日志、stdout、健康接口、状态输出或 API 响应；健康接口只增加 `startedAt`/`buildChanged`，不暴露 IP 或内部路径。
  - `ops stop/restart` 不修改 `.env`、数据库业务数据、设置或域名缓存；`--no-lan` 仅影响本次启动。
  - 命令行优先级保持 命令行 > 进程环境变量 > `.env`；选项非法时在停止旧实例前以退出码 `2` 失败。
  - 待重启提示只读展示，不自动触发重启；具备重启能力时才显示按钮，动作沿用现有二次确认与忙碌保护。
- 错误与恢复：
  - 运行记录 PID 已死亡时 `stale` 处理不误杀；健康服务存在但无法验证记录时拒绝停止并说明。
  - 忙碌任务中断沿用既有启动恢复逻辑（同步任务内存进度丢失、运行中 operation 标记 `interrupted`、批次置 `paused`）。
  - 旧实例无控制接口时默认拒绝，只有 `--force` 回退信号并明确提示未确认优雅关闭；超时无 `--force` 不自动强杀。
  - `ops status` 未运行/过期/不可达/不可验证均明确报告，不伪装为健康；`buildChanged` 基于 `apps/server/dist` 最新文件 mtime 与 `startedAt` 比较。
- 质量目标：不新增外部依赖；`ops` 帮助完整、退出码 `0/1/2` 保持一致；1280 与 390 视口待重启通知条无页面级横向溢出；控制接口与脚手架测试覆盖成功、忙碌、鉴权、冲突与超时路径。
- 正确结果依据：
  - [设计说明](../design/local-ops-experience.md) 中的选项表、控制通道协议、状态分类与验收表；
  - 现有生命周期任务忙碌口径 `apps/server/src/routes/lifecycle.ts` 与 [应用运行形态与生命周期控制](../design/app-lifecycle.md) 的测试边界；
  - OpenAPI/API 契约现有错误模型与 [API 契约](../design/api-contract.md) 的健康/系统接口约定；
  - [DESIGN.md](../../DESIGN.md) 的色彩、按钮、提示、响应式与可访问性规则。

### 验收条件

- AC-01 [MUST] Given 服务入口或 `ops start/restart` 所在环境存在 `DD_LAN_ACCESS=1` 或非回环 `HOST`，When 传入 `--no-lan`，Then 本次绑定 `127.0.0.1`、忽略环境中的局域网监听配置且不改写 `.env`；与 `--lan` 或非回环 `--host` 同时传入时，在停止/启动前以退出码 `2` 向 stderr 报错；可与回环 `--host` 组合，认证模式不被强制改为 `off`。
- AC-02 [MUST] Given 当前数据目录存在由本服务运行记录与实例锁确认的存活实例，When 执行 `ops stop`，Then 只通过已校验的本机控制通道关闭该 PID，等待退出并清理其运行记录、实例锁与控制记录；不存在运行实例时输出“服务未在运行”并以退出码 `0` 结束；死 PID 的过期记录可被说明并清理；PID、健康身份、实例锁或令牌不匹配时拒绝且不结束任何进程。
- AC-03 [MUST] Given 实例存在运行中同步任务、`pending`/`running` 批次或 `queued`/`running` 名称服务器变更操作，When 执行 `ops stop` 或 `ops restart` 且未带 `--force`，Then 输出任务类别与数量并拒绝停止/重启，旧实例与任务保持不变；When 带 `--force`，Then 输出中断风险提示并继续关闭/重启，服务端在请求时再次执行忙碌判定并接受强制关闭。
- AC-04 [MUST] Given 控制接口可用，When `ops stop` 或 `ops restart` 获得接受，Then 服务关闭 Fastify 与 SQLite 后退出码为 `0` 且在超时内退出；超时且未带 `--force` 时报告未停止且不自动强杀，带 `--force` 时强制结束并清理；Given 旧实例没有控制接口（404），默认拒绝，带 `--force` 时回退信号并明确提示未确认优雅关闭；缺失/错误令牌或非本机请求不会被控制接口接受，也不会在回退中被误杀。
- AC-05 [MUST] Given 健康实例正在运行，When 执行 `ops status` 或 `ops status --json`，Then 输出运行模式、监听 `host:port`、适用的本机/局域网入口 URL、认证模式、版本/健康/数据库状态、运行时长、`startedAt` 与 `buildChanged`；JSON 模式 stdout 仅输出单个可解析对象；Given 未运行、记录 PID 已死、记录损坏、健康不可达或发现健康服务但无法验证记录，Then 人类输出准确原因并以退出码 `1` 结束，JSON 模式输出 `{ running: false, reason, message }` 且不伪装为健康。
- AC-06 [MUST] Given 服务启动后 `apps/server/dist` 构建产物 mtime 晚于启动时间，When 请求 `GET /api/v1/health`，Then 返回 `buildChanged: true` 且 `startedAt` 与 `runtime-port.json` 及进程启动时间一致；构建早于启动时 `buildChanged: false`；响应不包含 IP、路径、令牌或凭据。
- AC-07 [MUST] Given 页面打开期间健康接口返回 `buildChanged: true`，When 健康轮询或窗口聚焦刷新完成，Then `AppShell` 顶栏下方显示“服务代码已更新，待重启”通知条与下一步说明；具备 `restartService` 能力时显示“重启服务”按钮并复用现有确认弹窗与忙碌保护，其他运行形态只显示只读提示与 `pnpm ops restart` 命令说明；HTTP 重启轮询等待 `startedAt` 与重启前不同后才刷新页面，30 秒超时显示错误阻塞页；重启后 `buildChanged: false` 时通知条消失；1280 与 390 无页面级横向溢出且控制台无新增错误。
- AC-08 [MUST] Given 全部实现完成，When 运行 `pnpm check`、`pnpm build` 并在实际入口 `http://192.168.1.22:8765/` 重启加载最新构建，Then 检查与构建退出码为 `0`；实际入口健康、`ops status` 字段与模式/认证一致；`ops restart` 保持当前固定局域网实例的模式、端口与认证并可验证 `startedAt` 更新；文档、API 契约与索引与实现一致；未执行项、平台边界与证据缺口如实记录。

### 风险与恢复边界

- 影响面：运维 CLI（`scripts/ops.mjs`、`windows-launcher.mjs` 仅复用清理辅助）、服务入口/CLI/配置、共享 schema、系统路由、Web 外壳与文档；不涉及业务数据库表或外部注册商 API。
- 风险等级：T3 / L3。理由：跨越服务生命周期、配置优先级、本机控制接口与 UI 契约，存在安全与误停进程风险；无不可逆数据迁移。主要缓解：控制令牌常量时间校验、本机来源限制、停止前多重身份校验、旧实例默认拒绝、忙碌默认拒绝与显式 `--force`。
- 恢复边界：代码可回退到前一版本；运行数据仅涉及清除过期 `ops-control.json`/`runtime-port.json`/`server.lock` 辅助文件；不要求数据库备份或回滚迁移，不触碰 `.env`。

### 设计说明

实现方案、选项语义、本机控制通道协议、状态 JSON 字段、健康字段、待重启通知与 UI 轮询、验证计划及失败/回退边界见 [本地 WebUI 运维体验与命令行控制](../design/local-ops-experience.md)（含机制图）与 [API 契约](../design/api-contract.md)。关键决策：

- 采用随进程生成并保存在数据目录的本机令牌控制通道，替代仅靠 OS 信号在 Windows 上无法可靠优雅关闭的路径；
- 忙碌判定在服务端关闭请求时再次执行，CLI 的 `--force` 才显式携带强制标志；
- 健康接口仅添加低敏感的启动时间与构建变化布尔值，待重启提示使用同一判断且不自动触发重启；
- 旧实例（升级前运行中的构建）没有控制接口时默认拒绝，显式 `--force` 才回退信号，保证升级路径仍可用且风险可见。

### 任务

- T-01：为服务入口与 `ops start/restart` 实现 `--no-lan` 及其冲突、优先级与帮助同步。
  - AC：AC-01
  - 依赖：无
  - 范围：`apps/server/src/cli.ts`、`config.ts`、`scripts/ops.mjs` 参数解析与帮助、相关配置/CLI/ops 测试
  - 完成：直接入口与 ops 包装的 `--no-lan` 语义一致；非法组合在停止旧实例前失败；`.env` 未被改写
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm test:ops`、临时端口真实启动与非法组合
  - 证据：E1、E2、E3（`--no-lan` 临时实例与 `--lan --no-lan` 冲突实测）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现本机运维控制通道（令牌文件、受限关闭接口、忙碌判定与优雅关闭）及安全/路由测试。
  - AC：AC-02、AC-04
  - 依赖：无
  - 范围：`apps/server/src/startup.ts`、`index.ts`、`app.ts`、`routes/ops.ts`、`network/local.ts`、服务端测试、`packages/shared/src/schemas.ts`
  - 完成：控制接口只接受匹配令牌与本机请求；忙碌返回 409 与计数；接受后调用共享优雅关闭并退出 0；令牌不出现在响应/日志/状态
  - 验证：服务端路由与启动/守卫测试、`pnpm --filter @domain-dashboard/server test`
  - 证据：E1、E2（`test/ops-control.test.ts`、`test/startup.test.ts`）、E3、E4（真实固定 IP 重启与日志脱敏）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：实现 `ops stop`、忙碌任务保护与 `--force`、旧实例回退与 `ops restart` 复用，更新帮助与脚本测试。
  - AC：AC-02、AC-03、AC-04
  - 依赖：T-02
  - 范围：`scripts/ops.mjs`、`scripts/ops.test.mjs`、`scripts/windows-launcher.mjs` 清理辅助
  - 完成：安全停止/强制停止/忙碌拒绝/无实例/过期记录/旧实例回退路径均有 fixture 或真实子进程测试；帮助与退出码正确
  - 验证：`pnpm test:ops`、临时实例 `ops stop/restart`、实际入口重启
  - 证据：E1、E2（ops 25 项测试）、E3（旧实例默认拒绝与 `--force` 升级、新控制通道重启固定 IP 实例）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：扩展健康接口 `startedAt`/`buildChanged` 与共享 schema，并实现 `ops status` 人类与 `--json` 输出及失败分类。
  - AC：AC-05、AC-06
  - 依赖：T-02
  - 范围：`packages/shared/src/schemas.ts` 及相关测试、`apps/server/src/routes/health.ts`、`app.ts`、`startup.ts`、`scripts/ops.mjs`、`scripts/ops.test.mjs`、现有 health 测试夹具
  - 完成：连接真实入口状态输出完整；JSON 无混杂文本；未运行/过期/损坏/不可达/不可验证可区分；health 字段与运行记录一致
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm test:ops`、实际入口 `ops status` 与 `--json`
  - 证据：E1、E2（`test/health.test.ts`、ops status 测试）、E3（旧实例/新实例/构建更新状态实测）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：实现 `AppShell` 待重启通知条、健康轮询、可重启宿主动作与 HTTP 重启 `startedAt` 校验，补充前端测试与样式。
  - AC：AC-07
  - 依赖：T-04
  - 范围：`apps/web/src/api/client.ts`、`queries.ts`、`components/AppShell.tsx`、`AppLifecycle.tsx`、`styles.css`、`apps/web/test/health.test.ts`、`DESIGN.md`
  - 完成：构建更新后提示出现、重启或新构建后消失；普通浏览器/局域网只读提示；具备能力时按钮复用确认与忙碌保护；390/1280 无横向溢出且交互可达
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`、实际入口与受管临时实例浏览器走查
  - 证据：E1、E2（web `health.test.ts` 2 项）、E3（1280/390 通知条量测与截图；受管实例重启按钮、确认弹窗、HTTP 重启后自动刷新）、E5（超时分支未端到端执行）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-06：完成文档/契约/索引同步、真实入口验收与证据回写。
  - AC：AC-08
  - 依赖：T-01、T-02、T-03、T-04、T-05
  - 范围：`README.md`、`docs/runbook.md`、`docs/design/lan-access.md`、`docs/design/api-contract.md`、`docs/design/local-ops-experience.md`、`DESIGN.md`、`docs/specs/README.md`、本规格
  - 完成：所有必需 AC 有对应证据；实际入口重启后检查健康/认证/页面/控制台/日志；未执行平台与旧实例边界写明
  - 验证：`pnpm check`、`pnpm build`、`node scripts/ops.mjs --help`、实际入口 `pnpm ops status`/`restart` 与浏览器走查
  - 证据：E1–E5；文档同步；实际入口最终 PID 10992
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 设计说明选项表与优先级；既有 LAN 选项测试 | `apps/server/src/cli.ts`、`config.ts`、`scripts/ops.mjs` | test/manual | E1、E2（cli/config/ops 测试）、E3（临时实例 `--no-lan` 与冲突退出 2） | PASS |
| AC-02 | 设计说明安全停止流程；既有 `ops restart` 校验测试 | `scripts/ops.mjs`、`apps/server/src/routes/ops.ts`、`startup.ts` | test/manual | E2（managed 停止/幂等/过期清理/不一致拒绝）、E3（临时真实实例 `ops stop`、最终实际入口控制通道重启） | PASS |
| AC-03 | 生命周期忙碌口径 `lifecycle.ts`；设计说明 --force 语义 | `apps/server/src/routes/ops.ts`、`scripts/ops.mjs` | test/manual | E2（服务端路由 busy/force 与 ops busy/--force 并行测试；真实 `--force` 仅覆盖旧实例回退）、E5（真实运行任务未构造） | PASS |
| AC-04 | 设计说明控制通道协议与旧实例回退 | `apps/server/src/routes/ops.ts`、`apps/server/src/index.ts`、`scripts/ops.mjs` | test/manual | E1、E2（401/403/400/409/202、重复关闭、令牌不泄露、legacy 默认拒绝/`--force` 回退）、E3（固定 IP 实例控制通道与受管实例退出 75 后 supervisor 拉起） | PASS |
| AC-05 | 设计说明状态字段与失败分类；API 契约公开字段 | `scripts/ops.mjs`、`apps/server/src/routes/health.ts` | test/manual | E2（status JSON/人类输出与 5 类失败原因测试）、E3（旧构建与最终实际入口 `ops status --json` 输出） | PASS |
| AC-06 | 设计说明健康字段；`DESIGN`/API 低敏感约束 | `apps/server/src/routes/health.ts`、`apps/server/src/index.ts`、`packages/shared/src/schemas.ts` | test/manual | E2（`health.test.ts` mtime 前后与字段泄漏检查）、E3（实际实例 `startedAt` 与运行记录一致、构建后 `buildChanged` 切换） | PASS |
| AC-07 | `DESIGN.md`、设计说明待重启通知与现有生命周期交互 | `apps/web/src/components/AppShell.tsx`、`AppLifecycle.tsx`、`api/queries.ts`、`lib/health.ts`、`styles.css` | test/manual/量测 | E2（restart 轮询 helper 2 项）、E3（1280/390 通知条量测与截图检查；受管实例按钮、确认弹窗、HTTP 重启 `startedAt` 变化后自动刷新）、E5（30 秒超时分支未端到端触发） | PASS |
| AC-08 | 项目交付门禁与用户允许的实际入口验证 | 全量检查、实际入口、文档 | test/build/manual | E1（check/build 退出 0）、E3（实际入口最终重启与浏览器检查）、E4（日志/存储/数据库）、文档同步；E5（POSIX 等未执行项） | PASS |

### 验证证据

- E1：`pnpm check` 退出码 `0`（`pnpm typecheck`、`pnpm lint`、`pnpm test`）；Biome 0 error，仅仓库既有 warning 与 2 条配置弃用 info（本次改动文件单独检查无 warning）。
  - shared：7 文件、24 项通过。
  - server：38 文件、312 项通过 + 2 项跳过（新增 `health.test.ts` 2 项、`ops-control.test.ts` 4 项、`startup.test.ts` 增加 2 项及 CLI/config 用例）。
  - desktop：5 文件、21 项通过。
  - web：6 文件、29 项通过（新增 `health.test.ts` 2 项）。
  - ops：25 项通过；windows 5 项；electron 6 项。
  - `pnpm build` 退出码 `0`；首屏预算检查通过：`assets/index-oMwASMJo.js` 357.04 kB minified / 110.28 kB gzip，`assets/index-Bv1qZIAp.css` 116.20 kB minified / 20.37 kB gzip。
- E2：自动化行为覆盖：
  - 服务端 `ops-control.test.ts` 覆盖同机地址判定（回环、IPv4-mapped、固定本机地址、远端地址与 Host 不匹配）、缺令牌/错令牌、非本机、非法请求体、忙碌 `OPS_BUSY` 与 `force`、重复 `OPS_IN_PROGRESS`、无浏览器会话/CSRF 的清洁关闭、`Cache-Control: no-store` 与响应不含令牌。
  - `health.test.ts` 覆盖 `startedAt` 与 `runtime-port.json` 一致、`buildChanged` 从 false 到 true（真实文件 mtime）、缺目录容错、不泄露内部字段。
  - ops 测试覆盖 `--no-lan` 解析/优先级/冲突、`ops stop` 清洁停止与幂等、过期记录清理、锁不一致/错误令牌拒绝且不杀进程、忙碌保护与 `--force`、旧实例默认拒绝与 `--force` 信号/重启回退、`ops status --json` 完整成功字段、`unverifiable`/`not_running`/`invalid_record`/`stale_record`/`unreachable` 失败原因。
  - Web `health.test.ts` 覆盖 HTTP 重启轮询在已知旧 `startedAt` 时只接受新值、未知旧值时的降级判定与失败态观察。
- E3：真实入口与浏览器验证（2026-12-17 18:54–19:41 本地时间，Edge browse relay）：
  - 升级前旧实例 PID `22472`，旧健康响应无 `startedAt`/`buildChanged`；`node scripts/ops.mjs status --json` 退出 `0`，字段为 `mode:"lan"`、`bindHost:"192.168.1.22"`、`port:8765`、`localUrl:null`、`lanUrls:["http://192.168.1.22:8765/"]`、`authMode:"password"`、`startedAt` 来自运行记录、`buildChanged:true`；人类输出包含运行模式/监听地址/局域网入口/认证模式/启动时间/`构建已更新，待重启`。`node scripts/ops.mjs restart`（无 `--force`）退出 `1`，提示旧实例“不支持本机运维控制通道……未停止”，旧 PID 与健康保持正常。
  - `node scripts/ops.mjs restart --force` 执行旧实例兼容回退：stderr 提示回退信号/无法确认优雅关闭，旧 PID `22472` 退出，新构建 PID `7412` 启动，`startedAt=2026-12-17T11:34:24.825Z`、`buildChanged:false`，固定 IP 与 password 认证保持。
  - 运行中再次执行 `pnpm build` 后 `GET /api/v1/health` 返回 `startedAt=2026-12-17T11:34:24.825Z`、`buildChanged:true`，`ops status --json` 同步为 true。浏览器打开实际入口 `http://192.168.1.22:8765/`：
    - 1280×900：通知条可见，位于顶栏下方（topbar `top=0,bottom=56`，notice `left=248,top=56,right=1270,bottom=92.5`），文案“服务代码已更新，待重启 / 当前页面仍由旧构建提供服务。/ 请在服务器本机运行 `pnpm ops restart`。”；无重启按钮（browser 运行形态），页面 `scrollWidth=clientWidth=1270` 无横向溢出，控制台仅既有的 `Origin-Agent-Cluster` warning。截图已查看：`C:/Users/Administrator/AppData/Local/Temp/opencode/ops-completion-notice-1280.png`。
    - 390×844：通知条 `left=0,right=390,top=56,bottom=146`，文案可换行且 `pnpm ops restart` 代码块完整可见（`codeRect` 在内容区内），所有子元素无越界，`scrollWidth=clientWidth=390`，页面无横向溢出；无按钮，控制台同一既有 warning。截图已查看：`ops-completion-notice-390.png`。
  - 受管能力临时实例（`127.0.0.1:8877`、独立数据目录、`DD_APP_SHELL=webui`、`DD_LIFECYCLE_CONTROL=managed`、免密）：touch 构建产物后 `buildChanged:true`；浏览器通知条显示“重启服务”次按钮（`btn btn-secondary btn-sm`，rect `[1159,64,1248,94]`），不显示命令行说明；点击后打开标题“重启服务？”确认弹窗，初始焦点“取消”，取消关闭；1280 下无横向溢出，控制台无错误（仅 Edge 语言检测 info）；截图已查看 `ops-completion-notice-managed-1280.png`。随后用 `ops stop`（独立数据目录环境）退出码 `0` 清洁停止，PID 退出、健康不可达、`runtime-port.json`/`server.lock`/`ops-control.json` 清理，临时目录已删除。
  - 受管 supervisor 临时实例（`127.0.0.1:8879`、独立数据目录、managed）：点击通知条“重启服务”并确认后出现“正在重启服务…”阻塞页；服务退出码 `75` 后 supervisor 拉起新进程，健康 `startedAt` 由 `2026-12-17T11:40:07.598Z` 变为 `2026-12-17T11:40:27.720Z`，页面自动刷新回“概览”，通知条消失，`buildChanged:false`；浏览器控制台仅 Edge 语言检测 info；截图已查看 `ops-completion-after-http-restart.png`。随后 `ops stop` 退出 `0`，supervisor 与临时服务均退出、临时目录已删除。
  - `--no-lan` 真实临时实例（环境 `DD_LAN_ACCESS=1`、`HOST=192.168.1.22`、`DD_AUTH_MODE=password`，命令行 `--no-lan`，端口 `8878`）：健康仅在 `127.0.0.1` 可达，`runtime-port.json` 记录 `host=127.0.0.1`，`/auth/status` 返回 `authMode=password`、`lanAccess=false`、`setupAllowed=true`；固定 IP 探测不可达；`ops stop` 退出 `0`；`node apps/server/dist/index.js --lan --no-lan` 退出 `2` 并提示互斥。
  - 最终实际入口重启：运行 `node scripts/ops.mjs restart`（无选项、无 `--force`）使用新控制通道成功停止 PID `31660` 并由同一命令启动新构建 PID `10992`；stderr 仅有停止当前实例与启动服务两行，无旧实例回退警告；固定 `host=192.168.1.22`、`port=8765`、`authMode=password`、`lanAccess=true` 保持，`startedAt` 更新为 `2026-12-17T11:40:52.642Z`，`buildChanged:false`；当前 ops 父进程 PID `21092`。浏览器重新加载实际入口 1280：标题“概览”，通知条不存在，无横向溢出，控制台无错误；`node scripts/ops.mjs status --json` 退出 `0` 且返回相同字段/启动时间/构建状态。
- E4：隐私、日志、存储与数据库检查（最终实际实例日志 `domain-dashboard-ops-completion-final2.out.log` / `.err.log`）：
  - 60 条 JSON 日志全部 `level=30`，0 warn/error、0 非 2xx；stderr 非 JSON 仅 2 行 ops 进度文本；`ops-control.json` 令牌、`x-ops-token`、`ops-control` 与 `OPS_AUTH_REQUIRED` 均未出现在日志中；`ops status --json` 输出无令牌字段。
  - 浏览器 `localStorage` 仅保留既有偏好/账单列宽键（`namesilo-billing:orders`、`openprovider-billing:*`、表格偏好等），无 ops/令牌键；`sessionStorage` 仅 relay 握手 id；页面控制台无应用 error。
  - SQLite 只读核对：迁移仍为 `0000`–`0005` 共 6 个；表仍为原有 10 张（无 ops/账单新表）；`provider_accounts` 26 行、`domains` 880 行；OpenProvider 账号 `2481acba-0c67-4b0a-b6d8-db2b341ab3cb` 仍为 `live/connected/read_write`，`updated_at`/`last_checked_at`/`last_list_sync_at` 均为 `1797389732681`、`last_error_code=null`；NameSilo 账号保持原有行与时间戳。
  - 临时端口 `8877`/`8878`/`8879` 均无监听，临时目录未残留；当前仅有实际实例服务 PID `10992` 与其 ops 父进程 `21092`（及环境原有其他进程）。
- E5：未执行与已知边界：
  - macOS/Linux（POSIX）上的真实 `ops stop/restart` 与路径行为未实测（本轮在 Windows 11 实测；脚本使用 Node 标准库跨平台实现，POSIX 验收列为未跑）。
  - HTTP 重启 30 秒超时错误阻塞页未在真实浏览器/受管实例中触发（成功重启与 `startedAt` 变化自动刷新已实测；轮询判定由 `apps/web/test/health.test.ts` 覆盖超时计时分支的纯逻辑，端到端超时分支未跑）。
  - 真实运行中的同步任务/批次/操作与 `ops stop/restart --force` 的交互未用真实业务任务构造（服务端路由与 ops 测试用真实 SQLite fixture/fake server 覆盖忙碌返回计数与强制继续；真实 `--force` 只用于旧实例升级回退及临时测试）。
  - Electron preload 桥分支的“重启服务”按钮与 Windows 便携包启动器参数透传未在本轮重新打包/实测；后者按设计明确不做。Windows 便携包 `windows-launcher.mjs` 仅同步清理 `ops-control.json` 辅助文件。

### 规格变更记录

- 2026-12-17：创建本地运维命令收尾规格（Draft），覆盖 `--no-lan`、安全 `ops stop/restart`、忙碌与 `--force`、本机控制通道、`ops status --json`、健康字段与待重启提示。
- 2026-12-17：用户确认设计与规格，状态改为 Accepted；开始实现。
- 2026-12-17：实现完成并通过 `pnpm check`/`pnpm build`、真实入口重启与浏览器验证；任务与 RTM 更新为 `VERIFIED`/`PASS`，状态改为 `Implemented`；补充未执行边界。
- 2026-12-17：用户指示提交当前改动；按已验证工作区提交；如后续提出具体调整项再单独修改。
