## SPEC-0001 Mock 数据默认关闭与清理策略

- 状态：Implemented（2026-12-16 经确认设计范围与 skills 补丁目标后实现；全部必需 AC 已验证）
- 日期：2026-12-16
- 类型：兼任 spec 与设计说明
- 关联：[Spec 开发规范](../specs/README.md)、[Electron Windows 桌面应用设计](electron-desktop.md)、[Spaceship 真实接入](spaceship-live.md)、[启动、配置与数据运维](../runbook.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)

### 目标与用户结果

- 目标：开发/演示用 Mock 数据不再默认写入真实用户数据目录，也不随 Electron 等发布产物自动出现；需要时显式开启，并能安全清理历史 Mock 数据。
- 用户/角色：本机单用户与运维者。使用真实注册商账号的用户首次启动或升级后看到干净的数据目录；需要界面演示的开发者显式开启 Mock；已有混合数据的用户可先预览再备份清理。
- 成功结果：全新 Electron/正式服务启动后账号和域名为空且无 Mock 种子标记；Electron 中无法创建或测试 Mock 账号且界面不显示 Mock 创建入口；已有 Mock 账号仍可查看和移除；`pnpm ops cleanup-mock` 可预览并备份后删除 Mock 账号与域名，真实账号保留。

### 范围

- 包含：
  - 服务端配置 `mockEnabled` 与 `DD_ENABLE_MOCK`；Electron 强制关闭 Mock。
  - 移除正式启动的默认 Mock 种子；保留显式 `seed: true` 测试入口但要求 Mock 模式开启。
  - Mock 创建/测试接口拦截、`/api/v1/meta.mockMode` 与账号页显隐。
  - `pnpm ops cleanup-mock` 预览/备份/事务删除命令。
  - Electron 打包冒烟对全新数据目录的 Mock 数据断言。
  - README、runbook、provider notes、`.env.example` 与 Electron 设计文档同步。
- 不包含：
  - 不删除 MockProvider、演示域名生成器或测试夹具。
  - 不修改数据库表结构、不自动迁移或自动删除已有 Mock 数据。
  - 不新增界面内 Mock 清理面板，不引入独立 Mock 数据库。
  - 不改变真实注册商同步、写入与凭据逻辑。
- 支持范围：现有 Windows x64 桌面应用、本地 Web/源码部署与便携包共用的服务端行为；不涉及多用户或跨机迁移。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 默认 `mockEnabled=false`；只有非 Electron 形态显式 `DD_ENABLE_MOCK=1` 才为 `true`。
  - 正式启动路径不得自动创建 `provider_accounts.kind='mock'` 账号、演示域名或 `mock.seed_version` 设置。
  - Mock 关闭时创建/测试 Mock 返回 HTTP 403 `MOCK_DISABLED`，不得写入或修改数据库；已有 Mock 记录保持可读、可移除。
  - 清理命令默认只读；`--apply` 必须先完整备份数据目录，再在单个事务中只删除 Mock 账号及其域名。
- 错误与恢复：
  - 非法 `DD_ENABLE_MOCK` 值启动失败。
  - 数据库不存在、`DD_DB_PATH` 在数据目录外、缺少 `--backup-out`、备份失败或服务仍在运行时，`cleanup-mock --apply` 拒绝删除并保持原数据。
  - 删除事务失败回滚；误删可从备份目录按 `ops restore` 恢复。
- 质量目标：不改变现有列表分页/性能；清理命令使用 Node 24 内置 `node:sqlite`，不新增依赖；打包冒烟增加一次只读 SQLite 断言。
- 正确结果依据：用户反馈“打包 Electron 后 Mock 数据与真实账号混在一起不可接受、开发用 Mock 不应默认保留”及确认的范围选择；`docs/design/electron-desktop.md` 的全新数据目录启动约定；现有 `provider_accounts.kind` 与级联关系；命令帮助与现有 ops 备份/恢复契约。

### 验收条件

- AC-01 [MUST] Given 全新数据目录和默认配置，When 启动正式服务入口或运行 Electron 服务端载荷/解包应用，Then 账号表与域名表为空，且不存在 `provider_accounts.kind='mock'` 记录、Mock 域名或 `mock.seed_version` 标记。
- AC-02 [MUST] Given Mock 关闭（默认或 `DD_APP_SHELL=electron`），When 调用 `POST /api/v1/accounts` 或 `/api/v1/accounts/test-connection` 请求 `kind=mock`，Then 返回 403 `MOCK_DISABLED` 且不写入 Mock 账号或域名；`/api/v1/meta` 返回 `mockMode=false`。
- AC-03 [MUST] Given 默认配置打开账号页与“添加账号”弹窗，When 检查页面，Then 不显示“创建 Mock 演示账号”开关与 Mock 引导文案，并显示真实注册商入口。
- AC-04 [MUST] Given 显式 `DD_ENABLE_MOCK=1` 且 `DD_APP_SHELL` 非 `electron`，When 测试并创建 Mock 账号，Then 连接测试返回成功、账号创建返回 201、导入 60 个演示域名且 `/api/v1/meta` 返回 `mockMode=true`。
- AC-05 [MUST] Given 数据目录已有 Mock 与真实账号，When 运行 `cleanup-mock` 预览，Then 只读列出 Mock 账号与域名数量且数据库不变；When 同时传入 `--apply --backup-out <仓库外目录>` 且服务已停止，Then 先生成完整备份，再删除全部 Mock 域名与账号并保留真实账号与域名。
- AC-06 [MUST] Given Mock 关闭但数据库已有历史 Mock 账号，When 打开账号页并移除该账号，Then 账号仍可列出并成功移除。
- AC-07 [MUST] Given 清理命令缺少 `--backup-out`，When 执行 `cleanup-mock --apply`，Then 以用法错误退出码 2 拒绝执行，数据库不变。
- AC-08 [MUST] Given Electron 形态并显式设置 `DD_ENABLE_MOCK=1`，When 加载配置，Then `mockEnabled` 仍为 `false`，Mock 入口被拒绝且不打开远程/演示路径。
- AC-09 [SHOULD] Given 显式传入 `seed: true` 且 Mock 关闭，When 启动应用，Then 快速失败并提示 Mock 模式未开启，不写入种子数据。

### 风险与恢复边界

- 影响面：服务端配置、账号创建/测试 API、`/api/v1/meta`、账号页与域名页空态文案、`scripts/ops.mjs`、`scripts/package-electron.mjs`、测试与文档。
- 风险等级：L2（跨配置/数据/接口与打包边界；涉及历史数据清理，但有预览、仓库外备份与事务回滚）。
- 恢复边界：清理前完整备份数据目录（含 `master.key`）可恢复；不自动回滚应用版本；数据库不新增迁移。

### 设计说明

#### 关键决策

- 配置新增 `mockEnabled`：默认 `false`；读取 `DD_ENABLE_MOCK=1/true/yes/on` 为 `true`，`DD_APP_SHELL=electron` 时强制 `false`；非法值启动失败。
- `buildApp()` 仅在显式 `seed: true` 且 `mockEnabled=true` 时执行 `seedMockData()`；正式入口 `apps/server/src/index.ts` 不再传入种子选项。
- `/api/v1/meta` 的 `mockMode` 返回 `config.mockEnabled`；前端通过 `useMeta()` 决定是否显示创建 Mock 开关，账号页空态与域名页空态文案不再默认引导创建 Mock。
- 账号创建与连接测试接口对 `kind=mock` 做统一 `assertMockEnabled` 校验，关闭时返回 `403 MOCK_DISABLED`；已有 Mock 账号的列表、编辑、移除路径保持可用。
- `pnpm ops cleanup-mock` 默认只读预览；`--apply` 要求 `--backup-out`、服务已停止且数据库位于 `DD_DATA_DIR` 内，然后调用 `copyDataDir()` 备份并调用 `deleteMockData()` 在 `BEGIN IMMEDIATE` 事务中先删 Mock 域名再删 Mock 账号。
- Electron 打包冒烟通过 `node:sqlite` 只读断言全新数据目录中 `provider_accounts`、`domains` 为空且无 `mock.seed_version`；服务端冒烟与解包应用冒烟都检查。
- 替代方案：
  - 独立 Mock 数据库/数据目录：隔离更强但涉及存储与迁移改动，本次不做。
  - 彻底删除 Mock 功能：改动更大且会影响开发演示与测试夹具，本次不做。
  - 启动时自动清理历史 Mock：可能误删用户主动保留的演示账号，改为显式预览+备份命令。

```mermaid
flowchart TD
  A["服务启动"] --> B{"DD_ENABLE_MOCK=1 且 DD_APP_SHELL 不是 electron?"}
  B -->|否| C["mockEnabled=false"]
  B -->|是| D["mockEnabled=true（仍不自动写种子）"]
  C --> E["meta.mockMode=false；创建/测试 Mock 返回 MOCK_DISABLED"]
  D --> F["仅允许显式创建/测试 Mock 账号"]
  G["ops cleanup-mock（默认预览）"] --> H["列出 Mock 账号与域名数量，不改数据库"]
  H --> I["--apply --backup-out <仓库外目录>"]
  I --> J["确认服务已停止 → 备份数据目录"]
  J --> K["SQLite 事务删除 Mock 账号与域名"]
  K -->|失败| L["事务回滚并保留备份"]
```

#### 失败与回退

- 数据库不存在或不可读：预览/清理失败退出，不创建目录或文件。
- 服务运行中、实例锁占用或数据库位于数据目录外：`--apply` 拒绝执行，保留数据。
- 备份目录位于仓库内或备份失败：拒绝删除，数据库不变。
- 现有 Mock 数据被误删：从 `--backup-out` 目录按 `pnpm ops restore` 流程恢复。

### 任务

- T-01：服务端 Mock 默认关闭、Electron 强制关闭、默认不写种子
  - AC：AC-01、AC-02、AC-04、AC-08、AC-09
  - 依赖：无
  - 范围：`apps/server/src/config.ts`、`app.ts`、`routes/accounts.ts`、`routes/meta.ts` 与服务端测试
  - 完成：默认启动无种子；Mock 关闭拒绝创建/测试；显式开启可用
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：`apps/server/test/mock-policy.test.ts`、`apps/server/test/config.test.ts`、`apps/server/test/api.test.ts`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：账号页按 `meta.mockMode` 显隐 Mock 入口与文案
  - AC：AC-02、AC-03
  - 依赖：T-01
  - 范围：`apps/web/src/api/client.ts`、`queries.ts`、`pages/AccountsPage.tsx`、`pages/DomainsPage.tsx`
  - 完成：默认/Electron 账号页无 Mock 开关，显式开启时保留
  - 验证：`pnpm check`、`pnpm build`、实际入口浏览器打开账号页与添加账号弹窗检查
  - 证据：2026-12-16 实际 http://127.0.0.1:8765/accounts 浏览器走查（1700×906 截图，添加账号弹窗无“创建 Mock 演示账号”）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：提供 Mock 清理命令与备份/回滚
  - AC：AC-05、AC-06、AC-07
  - 依赖：无
  - 范围：`scripts/ops.mjs`、`scripts/ops.test.mjs`
  - 完成：预览只读、`--apply` 需备份、仅删除 Mock、真实账号保留
  - 验证：`pnpm test:ops`
  - 证据：`scripts/ops.test.mjs` 的 `mock cleanup helpers...` 与 `CLI cleanup-mock...`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：Electron 打包冒烟检查全新数据目录无 Mock 种子
  - AC：AC-01、AC-08
  - 依赖：T-01
  - 范围：`scripts/package-electron.mjs`、`scripts/package-electron.test.mjs`
  - 完成：载荷冒烟与解包应用冒烟均断言无 Mock 账号、域名与种子标记
  - 验证：`pnpm test:electron` 与 `pnpm package:electron -- --skip-build --out <临时目录>`
  - 证据：2026-12-16 打包输出 `服务端载荷冒烟测试通过（全新数据目录无 Mock 种子）`、`解包应用冒烟测试通过（健康、无 Mock 种子、单实例与关闭清理）`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：文档与 skills 规范同步
  - AC：全量行为与规范一致
  - 依赖：T-01–T-04
  - 范围：`README.md`、`docs/runbook.md`、`docs/provider-api-notes.md`、`docs/design/electron-desktop.md`、`.env.example`、`docs/specs/README.md`；skills 真源 `swe-gov`、`ai-verified-delivery`、`lightweight-app-builder`
  - 完成：文档说明默认关闭/开关/清理流程；skills 补齐 Mock 数据不默认进入真实数据与打包验收规则
  - 验证：`pnpm check`、`python -X utf8 scripts/check-skills.py --no-harness --strict`、`python -X utf8 scripts/check-links.py`、`link-skills.ps1 -Harness all -VerifyOnly`
  - 证据：2026-12-16 全部校验通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户反馈 + Electron 首次启动约定 | `apps/server/src/app.ts`、`scripts/package-electron.mjs` | 单测 + 打包冒烟 | `mock-policy.test.ts`、`package-electron` 冒烟日志 | PASS |
| AC-02 | 默认关闭与 API 拒绝约定 | `apps/server/src/routes/accounts.ts`、`meta.ts` | API 单测 | `mock-policy.test.ts` | PASS |
| AC-03 | 默认界面不引导 Mock | `apps/web/src/pages/AccountsPage.tsx`、`queries.ts` | 浏览器走查 | 实际入口添加账号弹窗截图 | PASS |
| AC-04 | 显式开发开关保留演示能力 | `apps/server/src/config.ts`、`routes/accounts.ts` | API 单测 | `config.test.ts`、`mock-policy.test.ts`、`api.test.ts` | PASS |
| AC-05 | 清理必须预览、备份、保留真实数据 | `scripts/ops.mjs` | CLI 测试 | `ops.test.mjs` | PASS |
| AC-06 | 历史 Mock 可移除兜底 | `apps/server/src/accounts/remove.ts`、账号路由 | API 单测 | `mock-policy.test.ts` | PASS |
| AC-07 | 危险操作缺少备份必须拒绝 | `scripts/ops.mjs` | CLI 测试 | `ops.test.mjs` | PASS |
| AC-08 | Electron 强制关闭 Mock | `apps/server/src/config.ts` | 配置单测 | `config.test.ts` | PASS |
| AC-09 | 种子入口不得绕过 Mock 开关 | `apps/server/src/app.ts` | 单测 | `mock-policy.test.ts` | PASS |

### 验证记录

- 2026-12-16 `pnpm check`：通过（类型检查、Biome、shared/server/desktop/web 测试、ops/windows/electron 脚本测试）。
- 2026-12-16 `pnpm build`：通过（Vite 构建与首屏预算检查正常）。
- 2026-12-16 `pnpm package:electron -- --skip-build --out <临时目录>`：通过；安装器生成 `domain-dashboard-0.2.0-win-x64-setup.exe`，服务端载荷冒烟与解包应用冒烟均确认全新数据目录无 Mock 种子。
- 2026-12-16 实际入口 `http://127.0.0.1:8765/`：重启服务加载最新构建，健康接口 `ok`、首页返回新静态资源，数据库仍为 25 个真实账号 / 879 个域名（无 Mock）；浏览器打开账号页与添加账号弹窗确认无“创建 Mock 演示账号”开关。
- 2026-12-16 skills 真源：`check-skills.py --no-harness --strict`、`check-links.py`、`link-skills.ps1 -Harness all -VerifyOnly` 通过。

### 规格变更记录

- 2026-12-16：创建并合并为 SPEC-0001 设计与规格文档；经用户确认后实现，全部必需 AC 已验证。
