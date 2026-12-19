## SPEC-0014 局域网固定监听地址校验与失效恢复

- 状态：Implemented（2026-12-19 经用户确认 SPEC-0014 后实现；AC-01 至 AC-07 已验证）
- 日期：2026-12-19
- 类型：兼任 spec 与设计说明
- 关联：[局域网访问](lan-access.md)、[本地 WebUI 运维体验与命令行控制](local-ops-experience.md)、[本地运维命令收尾（SPEC-0010）](../specs/0010-local-ops-completion.md)、[启动、配置与数据运维](../runbook.md)

### 背景与问题

2026-12-19 本机局域网 IP 从 `192.168.1.22` 变为 `192.168.1.23` 后，已运行实例仍以 `--lan --host 192.168.1.22` 启动。Windows 允许进程绑定一个已不属于本机的 IP 并显示 `LISTENING`，导致以下现象：

- 服务进程存活且启动日志看似正常，`127.0.0.1:8765` 没有监听，本机无法访问面板。
- 访问 `192.168.1.22:8765` 的请求被发往局域网里持有该 IP 的另一台设备，返回无关服务的 `403`，容易误判为面板自身异常。
- `pnpm ops status` 只能报告 `unreachable`（健康检查 HTTP 403），不说明监听地址已不属于本机。
- `pnpm ops stop` / `pnpm ops restart` 因健康身份校验失败拒绝停止，只能手工按 PID 结束进程。
- `pnpm ops check` 只检查配置中的回环地址端口，未发现运行记录里的失效固定地址。

### 目标与用户结果

- 目标：阻止固定监听地址在本机不存在时“假启动”；对已经处于失效固定地址的运行实例给出准确诊断和安全、可复用的恢复路径；把局域网长期运行引向不受 IP 变更影响的 `0.0.0.0` 绑定。
- 用户/角色：在本机通过 `pnpm ops` 或 Node 入口维护控制台的单用户运维者，以及通过局域网访问面板的其他成员。
- 成功结果：
  - 使用非通配、非回环且不属于本机接口的字面 IP 作为固定监听地址时，服务入口与 `ops start/restart/check` 在监听、写运行记录或停止旧实例前失败，并给出当前本机 IPv4 与改用 `--lan` / 当前地址的建议。
  - 运行记录指向已不属于本机的固定地址时，`ops status` 返回明确的 `host_changed` 原因，`ops check` 报告失败，不再把请求发到该地址或只给出含糊的 HTTP 403。
  - 在运行记录 PID、实例锁 PID 与 `ops-control.json` PID 一致时，`ops stop --force` / `ops restart --lan --force` 可以回收该失效实例并清理运行记录；校验不一致时仍拒绝且不结束进程。
  - runbook、`.env.example` 与局域网设计明确：长期局域网访问优先使用 `DD_LAN_ACCESS=1` / `--lan`（绑定 `0.0.0.0`），固定 `HOST` / `--host` 只用于地址稳定的实例，其他成员地址稳定需配合 DHCP 保留或主机名。

### 范围

- 包含：
  - 服务端监听地址本机接口校验（`apps/server`）与 `ops` 启动/重启/检查预检（`scripts/ops.mjs`）。
  - `ops status` / `--json` 的新失败原因 `host_changed`、`ops check` 对失效配置与失效运行记录的检查。
  - `ops stop --force` / `ops restart --force` 对“PID、实例锁、运维控制记录一致但固定监听地址已失效”实例的强制信号回收与状态清理。
  - `findActiveService` 等探测逻辑跳过非本机字面 IP，避免把请求发到局域网其他设备。
  - 相关单元/集成测试与 README、runbook、lan-access、`.env.example`、运维帮助文档同步。
- 不包含：
  - 不自动热切换监听地址或后台重启服务；固定 IP 失效不静默改绑新 IP。
  - 不新增 mDNS/主机名自动发现、DDNS、多实例管理、系统服务或自动更新监听配置。
  - 不改变端口自动退避、认证/CSRF/生命周期控制、数据库结构与注册商逻辑。
  - 不校验主机名形式 `HOST` 的解析结果（只校验 IP 字面量），不改写 `.env` 或命令行选项。
- 支持范围：与现有 `ops` 命令一致，Windows 11 为主要实测环境；macOS/Linux 使用同一 Node 实现，未实测项在交付说明中标注。

### 设计

#### 地址分类与启动预检

- 通配地址：`0.0.0.0`、`::`、`[::]`，始终允许；`lanUrls` 与 `ops status` 按当前接口重新枚举入口。
- 回环地址：沿用现有 `isLoopbackHost`（`127.0.0.1`、`localhost`、`::1`、`[::1]`），始终允许。
- 主机名（非 IP 字面量）：不新增 DNS 校验，保持现有行为。
- IP 字面量（IPv4/IPv6，去掉方括号）：必须出现在当前 `os.networkInterfaces()` 的地址集合中；IPv6 比较忽略大小写和作用域后缀 `%...`。
- 失败信息包含：被判定的地址、当前本机非内部 IPv4 地址列表（排除 `169.254.*`，无则显示“无”）、建议命令（`--lan` / `DD_LAN_ACCESS=1` 绑定 `0.0.0.0`，或显式使用当前本机 IP）。服务入口与 `ops` 使用同一判定语义（各自维护小型独立实现，避免 `ops.mjs` 依赖构建产物）。

```mermaid
flowchart TD
  A["解析生效监听地址 host"] --> B{"通配或回环地址?"}
  B -- "是" --> OK["允许启动或探测"]
  B -- "否" --> C{"IP 字面量?"}
  C -- "否（主机名）" --> OK
  C -- "是" --> D{"属于本机当前接口?"}
  D -- "是" --> OK
  D -- "否" --> E["启动/预检失败：列出本机 IPv4 与 --lan 建议"]
```

#### 状态与检查诊断

- `ops status` 先判断运行记录 PID 存活，再判断记录中的固定 IP 是否仍属于本机；若已失效，直接返回失败，不向该地址发起健康或认证请求。
- 失败 JSON 保持 `{ running, reason, message }` 结构，新增 `reason: "host_changed"`；人类输出同样给出记录地址、当前本机 IPv4、PID 与恢复命令提示。
- `ops check` 对配置中的非本机固定 IP 报 `[fail]` 并跳过该地址的端口探测；对存活运行记录的失效固定地址同样报 `[fail]`。
- `findActiveService` 跳过候选配置/运行记录中的非本机固定 IP，避免在 `start`/`check`/`backup` 等流程中请求局域网其他设备上的同名端口。

#### 失效实例的强制恢复

- `ops stop/restart` 在健康身份不可达时，若同时满足以下条件，才把该实例识别为“地址失效但归属可确认”：
  - 运行记录有效且 PID 存活；
  - 运行记录的固定监听 IP 已不属于本机任何接口；
  - `server.lock` 与 `ops-control.json` 的 PID 均与运行记录 PID 相同。
- 未带 `--force` 时仍拒绝停止，并提示确认无运行中任务后使用 `--force`；带 `--force` 时提示无法通过本机控制通道确认优雅关闭，发送操作系统终止信号并等待退出，超时后强制结束，随后清理运行记录、实例锁与运维控制记录。
- PID、实例锁或运维控制记录任一不一致时，即使带 `--force` 也拒绝停止且不结束进程，保持原有安全边界。
- `ops restart` 的目标地址预检在停止当前实例之前执行；失效实例不带目标选项的 `restart` 无法保留原地址与认证模式，直接提示改用 `--lan --force` 或 `--lan --host <当前地址> --force`。

```mermaid
sequenceDiagram
  participant U as 运维者
  participant O as ops CLI
  participant F as 进程与数据目录
  participant N as 本机网络接口
  U->>O: pnpm ops restart --lan --force
  O->>N: 校验目标 0.0.0.0 / 当前本机 IP
  O->>F: 读取运行记录、server.lock、ops-control.json
  O->>N: 校验记录固定 IP 是否仍属于本机
  alt 地址失效且 PID/锁/控制记录一致
    O->>F: 提示无法优雅关闭，发送终止信号并等待退出
    O->>F: 清理运行记录、锁、控制记录
    O->>F: 以 --lan 启动新实例（0.0.0.0:端口）
  else 未带 --force 或记录不一致
    O->>U: 拒绝停止并保持原进程与记录不变
  end
```

#### 关键决策与替代方案

- 采用启动预检而不是自动重绑：固定 `HOST` 的语义是只监听指定接口；静默切换到新 IP 会改变暴露范围，且运行中重绑需要重启服务，不纳入本轮。
- 长期局域网访问推荐 `--lan` / `DD_LAN_ACCESS=1` 绑定 `0.0.0.0`：IP 变化后新地址仍可访问，`ops status` 按当前接口重新生成 `lanUrls`；固定 IP 只用于静态地址或已配置 DHCP 保留的机器。
- 不新增 mDNS/主机名发现：项目原有非目标包含 mDNS 自动发现；其他成员可访问地址的长期稳定属于网络配置（DHCP 保留/主机名），文档给出建议即可。
- 失效实例回收要求显式 `--force`：无法通过健康接口确认实例身份时，默认不结束进程；显式 `--force` 配合 PID、实例锁、运维控制记录三重一致仍保持可控。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 任何固定监听地址预检失败都不得监听端口、写 `runtime-port.json`、写 `server.lock` 或停止现有实例。
  - 非本机固定地址不发起健康检查/认证状态/关闭接口请求。
  - `ops status --json` 失败对象仍只有 `running`、`reason`、`message` 三个字段；失败时退出码为 `1`。
  - 失效实例强制回收只清理当前数据目录中 PID 匹配的运行记录、实例锁与运维控制记录；不修改 `.env`、数据库业务数据与设置。
- 错误与恢复：
  - 预检失败信息必须给出当前本机 IPv4 与可执行的替代选项；`--host` 明确传入非本机地址时按用法错误退出 `2`，来自环境/`.env` 时按配置错误退出 `1`；服务入口以非零码退出并输出可读错误。
  - 运行记录 PID 已死亡仍按既有 `stale_record` / 过期记录清理处理；地址仍属本机但健康失败仍按 `unreachable` 处理。
  - 失效实例未带 `--force` 时拒绝且不结束进程；记录不一致时 `--force` 也拒绝且不结束进程。
- 质量目标：不新增运行时依赖；现有 `ops` 帮助、退出码与正常实例行为保持兼容；单测与脚本集成测试覆盖地址判定、状态原因、检查失败与失效实例回收；实际 8765 入口继续以 `--lan` 重启验证。
- 正确结果依据：
  - 本次 2026-12-19 故障现场：本机 IP `192.168.1.23`，旧实例绑定 `192.168.1.22`，访问 `.22:8765` 返回另一设备 uvicorn 的 `403 request host is not allowed`；
  - [局域网访问](lan-access.md) 与 [runbook](../runbook.md) 的现有运行模式、端口与运维命令契约；
  - [SPEC-0010](../specs/0010-local-ops-completion.md) 对停止前身份校验、`--force` 风险提示与 JSON 失败对象结构的约定。

### 验收条件

- AC-01 [MUST] Given 生效监听地址为通配、回环、主机名或当前本机接口上的 IP 字面量，When 启动服务或执行 `ops start/restart/check`，Then 预检通过并保持原有行为；Given 生效地址为非通配、非回环且不属于本机接口的字面 IP，When 通过服务入口或 `ops start/restart` 启动（含 `--lan --host <非本机IP>` 与环境/`.env` 的 `HOST`），Then 在监听、写运行记录或停止任何实例之前失败，输出包含该地址、当前本机 IPv4 与 `--lan`/当前 IP 建议的错误；CLI `--host` 失败退出 `2`，环境/`.env` 失败或服务入口退出非零。
- AC-02 [MUST] Given `ops check` 读取到配置中的非本机固定 IP，Then 输出 `[fail]`、说明当前本机 IPv4 与建议并以退出码 `1` 结束，且不把该地址判定为可用端口；Given 运行记录 PID 存活但其固定监听 IP 不属于本机，Then `ops check` 同样报告失败，即使配置文件当前是回环地址。
- AC-03 [MUST] Given 运行记录 PID 存活且记录的固定监听 IP 已不属于本机，When 执行 `ops status` 或 `ops status --json`，Then 不请求该非本机地址，退出码为 `1`；`--json` 输出单个 `{ running: false, reason: "host_changed", message }` 对象，`message` 包含记录地址、PID 与当前本机 IPv4 及恢复提示；PID 已死亡仍返回 `stale_record`，地址属于本机但健康失败仍返回 `unreachable`。
- AC-04 [MUST] Given 失效固定地址实例的运行记录 PID 存活，且 `server.lock` 与 `ops-control.json` 的 PID 均与运行记录一致，When 执行 `ops stop` 或 `ops restart` 且未带 `--force`，Then 拒绝并保持进程与运行状态不变；When 执行 `ops stop --force`，Then 提示无法确认优雅关闭、结束该 PID、等待退出并清理运行记录/实例锁/运维控制记录，退出码为 `0`；Given PID 不一致或实例锁/运维控制记录缺失或 PID 不一致，When 即使带 `--force`，Then 拒绝且不结束进程、不清理他人记录。
- AC-05 [MUST] Given 失效固定地址实例满足 AC-04 的三重 PID 一致条件，When 执行 `ops restart --lan --force`（或 `--lan --host <当前本机IP> --force`），Then 先校验目标地址合法，再结束旧 PID、清理状态并以目标模式启动；Given 同一状态未带 `--force`，或未显式传入 `--lan/--no-lan/--host` 目标选项，Then 在停止旧实例前失败并提示所需选项；Given 显式目标地址为非本机固定 IP，Then 在停止旧实例前失败且旧实例保持不变。
- AC-06 [MUST] Given 健康实例以 `--lan`（`0.0.0.0`）运行，When 执行 `ops status --json`，Then `lanUrls` 按当前 `os.networkInterfaces()` 生成并包含当前本机 IPv4 入口；既有 `ops stop/restart/status/check` 在 `127.0.0.1`、`0.0.0.0` 与健康固定本机 IP 场景的行为保持兼容。
- AC-07 [MUST] Given 功能实现完成，When 运行 `pnpm check`、`pnpm build`、针对性脚本/服务端测试，并在实际入口以 `--lan` 重启 8765 服务与验证健康接口，Then 全部通过；使用临时数据目录与模拟失效记录验证 `host_changed`、`ops check` 失败、`ops stop --force` 回收、无 `--force`/记录不一致拒绝与 `ops restart --lan --force`；文档、帮助与索引与实现一致，未执行项如实记录。

### 风险与恢复边界

- 影响面：`apps/server` 启动监听配置校验、`scripts/ops.mjs` 的 start/stop/restart/status/check 与探测辅助、测试、runbook/lan-access/README/`.env.example`；不涉及数据库表、HTTP 业务 API 契约与注册商集成。
- 风险等级：T2 / L2。理由：涉及服务启动与进程停止安全边界，错误判定可能阻止启动或误停进程；无数据迁移。主要缓解：预检只在字面 IP 不属于本机时失败；强制回收要求显式 `--force` 且 PID/实例锁/运维控制记录三重一致；不一致路径保持拒绝并新增测试。
- 恢复边界：代码可回退到上一版本；运行期仅清理当前数据目录的 `runtime-port.json`、`server.lock`、`ops-control.json`；不触碰 `.env`、数据库数据或密钥，无需备份迁移。

### 任务

- T-01：实现地址分类与本机接口校验（服务端与 `ops` 预检），覆盖启动入口及 `ops start/restart/check`。
  - AC：AC-01、AC-02、AC-06
  - 依赖：无
  - 范围：`apps/server/src`（监听校验辅助与入口）、`scripts/ops.mjs`（预检与探测跳过）、对应单测与脚本测试
  - 完成：非本机固定 IP 启动/预检失败且无副作用；合法地址行为不变；测试覆盖。
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm test:ops` 及新增用例
  - 证据：`apps/server/test/host-bind.test.ts`、`scripts/ops.test.mjs` 新增用例；`pnpm check` 输出
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现 `ops status` 的 `host_changed` 诊断、`ops check` 失效记录检查与 `findActiveService` 跳过非本机地址。
  - AC：AC-02、AC-03、AC-06
  - 依赖：T-01
  - 范围：`scripts/ops.mjs`、`scripts/ops.test.mjs`
  - 完成：失效记录返回 `host_changed` 且不发起远端请求；`check` 失败；正常场景兼容。
  - 验证：`pnpm test:ops` 新增状态/检查用例
  - 证据：`CLI status reports host_changed and check flags stale records` 等用例通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：实现失效实例的 `ops stop --force` / `ops restart --lan --force` 回收与三重记录校验拒绝路径。
  - AC：AC-04、AC-05
  - 依赖：T-02
  - 范围：`scripts/ops.mjs` 的停止/重启/清理路径与 `scripts/ops.test.mjs`
  - 完成：匹配记录可强制回收并清理；不匹配或无 `--force` 拒绝；重启目标预检在任何停止前执行。
  - 验证：`pnpm test:ops` 新增恢复与拒绝用例
  - 证据：`CLI stop --force recovers a stale-host instance only when records match`、`CLI restart requires --force and an explicit target for a stale-host instance` 通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：同步文档与帮助（runbook、lan-access、`.env.example`、ops `--help`、README 索引），完成全量检查、构建与实际入口验证。
  - AC：AC-06、AC-07
  - 依赖：T-01、T-02、T-03
  - 范围：`docs/runbook.md`、`docs/design/lan-access.md`、`.env.example`、`scripts/ops.mjs`（HELP）、`README.md`、`docs/specs/README.md`
  - 完成：文档说明优先 `--lan`、固定 IP 适用范围、`host_changed`、`--force` 恢复与 DHCP 建议；`pnpm check`、`pnpm build` 通过；实际入口健康。
  - 验证：`pnpm check`、`pnpm build`、`pnpm ops status --json`、实际入口健康与首页检查
  - 证据：见下方“验证记录”；入口 `http://127.0.0.1:8765/` 与 `http://192.168.1.23:8765/` 健康 200、首页 200
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 本次故障现场与本规格设计 | `apps/server/src/network/host-bind.ts`、`index.ts`、`startup.ts`、`scripts/ops.mjs` | unit + CLI test + 构建产物实跑 | server 测试 366 passed / 2 skipped（含 `host-bind.test.ts`）；ops 30 passed；`node apps/server/dist/index.js --lan --host 198.51.100.10 --port 18765` 退出 `1` 并输出当前本机 IPv4 与 `--lan` 建议 | PASS |
| AC-02 | 本次故障现场与本规格设计 | `scripts/ops.mjs` `commandCheck` / `findActiveService` | CLI test | `CLI rejects non-local fixed listener addresses before starting`、`CLI status reports host_changed and check flags stale records` 通过 | PASS |
| AC-03 | `ops status` 现有失败契约与 SPEC-0010 | `scripts/ops.mjs` `commandStatus` | CLI test | `host_changed` 三字段 JSON、人类 stderr、`stale_record` 分支测试通过；不向失效地址发起健康请求 | PASS |
| AC-04 | SPEC-0010 停止前身份校验约定 | `scripts/ops.mjs` `stopStaleHostInstance` / `resolveStoppableInstance` | CLI test | `CLI stop --force recovers a stale-host instance only when records match` 通过（无 `--force` 拒绝、三重一致回收清理、控制记录不一致拒绝且保留进程/记录） | PASS |
| AC-05 | SPEC-0010 停止与重启契约 | `scripts/ops.mjs` `commandRestart` / `resolvePreservedRestartTarget` | CLI test | `CLI restart requires --force and an explicit target for a stale-host instance` 通过（无选项/无 `--force` 拒绝、目标非本机 IP 退出 `2` 且旧进程保持、`--lan --force` 重启为 `0.0.0.0`） | PASS |
| AC-06 | lan-access 与 runbook 契约 | `scripts/ops.mjs` 状态枚举与 `--lan` 行为 | CLI test + 实际入口 | `pnpm test:ops` 30 passed；实际入口重启后 `ops status --json` 为 `mode: lan`、`bindHost: 0.0.0.0`、`port: 8765`、`lanUrls: ["http://192.168.1.23:8765/"]`、`buildChanged: false` | PASS |
| AC-07 | 仓库质量门禁与运维验证要求 | 文档、帮助与整体验证 | 命令与入口检查 | `pnpm check` 退出 `0`、`pnpm build` 退出 `0`；实际入口健康接口与首页 `200`；文档/索引已同步；macOS/Linux 未实测 | PASS |

### 验证记录

- 2026-12-19 `pnpm check` 退出 `0`：shared 25 passed、server 366 passed / 2 skipped、desktop 21 passed、web 34 passed、ops 30 passed、windows 5 passed、electron 6 passed；Biome `0 errors`（保留仓库存量 warnings），typecheck 通过。
- 2026-12-19 `pnpm build` 退出 `0`：shared/server/desktop/web 构建通过，Web 首屏预算检查通过（`assets/index-BRyamv25.js` 357.13 kB minified / 110.30 kB gzip）。
- 2026-12-19 构建后服务入口 `--lan --host 198.51.100.10 --port 18765` 启动前被拒绝，退出 `1`，stderr 输出当前本机 IPv4 `192.168.1.23` 并建议 `--lan` / `DD_LAN_ACCESS=1`。
- 2026-12-19 用 `pnpm ops restart --lan --port 8765` 停止旧实例 PID 28348 并启动新实例 PID 37392（`startedAt: 2026-12-19T08:02:29.727Z`）；`pnpm ops status --json` 返回 `running: true`、`status: "ok"`、`database: "ok"`、`mode: "lan"`、`bindHost: "0.0.0.0"`、`authMode: "password"`、`buildChanged: false`、本机与局域网入口 `http://127.0.0.1:8765/`、`http://192.168.1.23:8765/`；两地址健康接口 200、首页 200；`pnpm ops check` 退出 `0`；新实例日志无错误。
- 未实测：macOS/Linux 平台（沿用仓库既有验证边界）；真实局域网其他设备/防火墙走查不在本次自动化范围。

### 规格变更记录

- 2026-12-19：创建 Draft，记录固定监听地址预检、`host_changed` 诊断与 `--force` 失效实例恢复方案。
- 2026-12-19：用户确认 SPEC-0014 后实现，完成全部任务并验证 AC-01 至 AC-07，状态更新为 Implemented。
