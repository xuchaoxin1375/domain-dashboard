## SPEC-0025 新增账号快速同步域名

- 状态：Implemented(2026-12-21 用户确认双入口 + 所有从未同步账号、点击直接启动同步两项边界并确认规格；自动化、隔离实例、构建与实际入口验证完成，用户在 http://127.0.0.1:8765/ 验收通过，AC-01–AC-07 全部 VERIFIED；2026-12-25 用户补充要求同步范围弹层提供“同步新账号（N）”直启按钮并把待同步提示条补到概览页，新增 AC-08/T-04 并更新 AC-03/AC-04，自动化与实际入口验证完成，待用户验收)
- 日期：2026-12-21（2026-12-25 扩展入口）
- 关联：[新增账号快速同步域名设计](../design/initial-sync-shortcut.md)、[账号配置同步与移除账号设计](../design/account-config-sync.md)、[账号 CSV 配置编辑与移除读写模式设计](../design/account-csv-config-editing.md)、[账号同步任务与账号域名入口设计](../design/sync-runs-and-account-domains.md)、[账号筛选与批量同步操作设计](../design/account-sync-filters-bulk.md)

### 目标与用户结果

- 目标：为“账号配置”之后新增、但尚未拉取域名的账号提供一键快捷同步入口，减少在账号表中逐个查找与点击“同步”的步骤。
- 用户/角色：在本地单用户控制台维护多家注册商账号配置的用户；通过“账号配置”应用新增/更新账号或全新导入后，需要尽快把新账号的域名拉取到本地面板。
- 成功结果：
  - 应用配置变更（本次有新建账号）或全新导入成功后，弹窗内出现“同步新增账号域名（N）”按钮，点击即启动同步并关闭弹窗，账号页同步面板展示进度。
  - 账号页在存在从未同步域名的 live 账号时显示提示条与同一快捷按钮；关闭弹窗、刷新或重新进入页面后仍可用。
  - 概览页在存在从未同步域名的 live 账号时显示同一提示条；同步范围弹层摘要在存在此类账号时显示“同步新账号（N）”直启按钮，不受当前筛选影响，点击直接启动这些账号的同步并关闭弹层。
  - 启动、进度、取消、失败重试与既有的同步任务、账号表行内同步语义一致；不新增接口或数据。

### 范围

- 包含：Web 端目标账号集合派生 helper 与单测、共享提示组件与页面容器、概览页/账号页提示条、账号配置弹窗应用/全新导入成功后的快捷入口、同步范围弹层摘要“同步新账号（N）”直启入口、必要样式与文档。
- 不包含：服务端 API/数据库/同步任务改动、自动同步、定时同步、同步历史、CSV 编辑/应用/移除/全新导入事务改动、账号表与同步范围弹层的列/筛选/批量/选择/分页语义改动、真实注册商写入操作。
- 支持范围：现有 Web 控制台与 Electron 共用页面；所有注册商 live 账号；Mock 账号不参与同步。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 目标集合仅由账号列表派生：`kind=live`、`lastListSyncAt=null`、`status!=error`、`lastErrorCode!=PROVIDER_AUTH`、`syncPaused=false`；不落库、不写 localStorage/URL。
  - 快捷同步只调用既有 `POST /api/v1/sync-runs`，请求 `{ accountIds: 当前集合 ID, force: false }`；不新增/修改接口或错误码。
  - 应用配置变更/全新导入保持“只保存凭据、不测试连接、不同步域名”的既有语义；快捷同步仅在用户点击按钮后启动。
  - 各处入口使用同一目标集合与请求语义，数量与账号标签保持一致；成功同步（`lastListSyncAt` 非空）或失败（`status=error`）账号自然退出提示；同步范围弹层“同步新账号（N）”只针对目标集合直启，不改变当前筛选、选择或强制开关。
- 错误与恢复：
  - 启动失败时保留入口与弹窗，toast 与就地错误同时可见，可再次点击重试；不修改账号与域名数据。
  - 运行中或启动中禁用按钮并说明原因；已运行任务通过既有同步面板继续取消/重试。
  - 关闭账号页提示只隐藏当前集合；集合变化或重新进入/刷新页面后重新显示。
- 质量目标：纯前端派生与组件接线，不新增请求轮询；`pnpm check`、`pnpm build`（含首屏预算）通过；1280 视口与窄屏下提示条、弹窗无横向溢出与遮挡。
- 正确结果依据：2026-12-21 用户确认的两项决策（双入口覆盖所有从未同步 live 账号；点击后直接启动同步任务）；既有 `SyncRun` 跳过规则与 `AccountImportDialog` 应用/全新导入语义（`docs/design/account-config-sync.md`、`docs/design/account-csv-config-editing.md`）；`DESIGN.md` 通知条与按钮规则。

### 验收条件

- AC-01 [MUST] Given 用户在“账号配置”弹窗应用配置变更、逐行导入（导入全部/导入所选）且本次至少新建 1 个账号，When 导入流程返回成功并刷新预览，Then 弹窗主视图显示“有 N 个账号尚未同步域名”提示与“同步新增账号域名（N）”按钮，N 为当前未同步 live 账号数（排除 `status=error`、认证失败阻断与手动跳过）；“重新读取”后仍显示；本次仅更新/改名/移除且无新建时不因本次操作显示。
- AC-02 [MUST] Given 用户执行全新导入并成功创建账号，When 导入成功并刷新预览，Then 弹窗显示同一快捷同步提示与按钮；全新导入失败或未创建账号时不显示。
- AC-03 [MUST] Given 账号列表存在满足条件的未同步 live 账号，When 打开、刷新或重新进入账号页或概览页，Then 在 `SyncRunPanel` 下方显示提示条，包含账号数量、账号标签（单行省略且 `title` 可取完整列表）、快捷同步按钮与关闭按钮；无满足账号、加载中或加载失败时不显示；点击关闭隐藏当前集合提示，集合变化或重新进入/刷新后重新显示。
- AC-04 [MUST] Given 用户在任一入口点击快捷同步按钮，Then 前端以当前目标集合的 `accountIds` 与 `force: false` 调用既有 `POST /api/v1/sync-runs`，不新增/修改后端接口或数据结构；启动成功后弹窗入口关闭弹窗、同步范围弹层入口关闭弹层，概览页/账号页入口留在当前页，由 `SyncRunPanel`/顶栏展示同步进度并支持取消。
- AC-05 [MUST] Given 启动中或已有运行中同步任务，When 查看快捷按钮，Then 按钮禁用并防重入且显示可读原因；启动请求失败时显示 toast 与就地错误，弹窗/弹层不关闭、账号与域名数据不变，可再次点击重试。
- AC-06 [MUST] Given 同步任务完成/部分失败/失败/取消，Then 成功账号与失败账号退出未同步提示，未开始或仍未知的账号保留提示；既有同步任务行为、跳过规则、账号表行内同步/批量刷新与同步面板不回归；刷新页面后提示条与本地账号状态一致。
- AC-07 [MUST] Given 仓库交付门禁与界面改动，When 运行 `pnpm check`、`pnpm build` 并在实际入口/隔离实例走查，Then 全部通过并满足首屏入口预算；1280 视口与窄屏下提示条、范围弹层与弹窗无横向溢出，按钮可键盘操作并具备可访问名称；浏览器控制台与服务端日志无异常；`README.md`、`docs/specs/README.md`、设计文档与 SPEC 已同步。
- AC-08 [MUST] Given 同步范围弹层打开且存在满足条件的未同步 live 账号，When 查看摘要操作区，Then 显示“同步新账号（N）”次按钮且 N 与目标集合一致；点击后不受当前搜索、条件筛选、选择与强制开关影响，直接以 `accountIds` + `force:false` 启动同步并在成功后关闭弹层；启动失败保留弹层与当前筛选/选择并显示错误；运行中/启动中禁用并说明原因，`N=0` 时不显示；概览页与账号页提示条共享同一状态逻辑与口径。

### 风险与恢复边界

- 影响面：`apps/web` 账号页、账号配置弹窗、共享提示组件与样式、Web 单元测试与文档；不改动 `packages/shared`、`apps/server`、数据库、CSV 文件与 API 契约。
- 风险等级：L0（纯前端展示与既有 API 调用编排，无数据结构/权限/外部写操作变化；主要风险为提示条误显示或与账号页同步状态不一致，由统一派生逻辑和测试控制）。
- 恢复边界：无数据库迁移与持久化格式变化；回退相关前端文件与文档即可恢复原流程，既有同步任务与账号数据不受影响。

### 设计说明

见 [新增账号快速同步域名设计](../design/initial-sync-shortcut.md)，包含目标/非目标、目标集合口径、双入口交互、请求与失败处理、复用清单（参考实现/共享原语/差异）、机制图、替代方案与回滚。

参考实现与复用清单：

- 参考实现：`apps/web/src/pages/AccountsPage.tsx`（页头、同步面板、提示与按钮布局）、`apps/web/src/components/AccountImportDialog.tsx`（应用配置变更与全新导入成功流程）、`apps/web/src/components/SyncScopeDialog.tsx`（摘要操作区与 `.alert` 内操作按钮）、`apps/web/src/components/SyncRunProvider.tsx`（启动任务与查询失效）。
- 复用共享原语：`.alert.alert-info`、`.btn`/`.btn-sm`/`.btn-secondary`、`.icon-btn`、`.inline-error`、`Icon`、`useAccounts`、`useSyncRunContext`、`SyncRunPanel`。
- 与参考实现的差异：新增共享提示组件 `PendingInitialSyncNotice`、共用容器 `PendingInitialSyncBanner` 与目标集合 helper；同步范围弹层仅在摘要增加直启次按钮，不改表格、选择列、筛选、分页与批量条。

### 任务

- T-01：目标集合派生 helper 与单元测试。
  - AC：AC-03、AC-04、AC-06
  - 依赖：无
  - 范围：新增 `apps/web/src/lib/initial-sync.ts` 与 `apps/web/test/initial-sync.test.ts`；不碰服务端与共享契约。
  - 完成：过滤规则、请求构造与集合签名有测试覆盖；`pnpm --filter @domain-dashboard/web test` 通过。
  - 验证：`pnpm --filter @domain-dashboard/web test`
  - 证据：`apps/web/test/initial-sync.test.ts` 3 项通过；web 全量 16 文件 73 项通过
  - 状态：VERIFIED
  - 下一步：无（用户已验收）
  - 阻塞：无
- T-02：共享提示组件与账号页快捷同步入口。
  - AC：AC-03、AC-04、AC-05、AC-06
  - 依赖：T-01
  - 范围：`apps/web/src/components/PendingInitialSyncNotice.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/styles.css`（仅提示条布局与窄屏折行）。
  - 完成：账号页显示/关闭/集合变化/禁用/失败重试行为符合 AC；不回归同步面板与表格。
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`、实际入口/隔离实例走查。
  - 证据：隔离实例 30 项检查通过（关闭/刷新重现、请求体 `force:false`、运行失败退出提示、运行中禁用、1280/390 无溢出）；截图见 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-initial-sync-verify-20261221/shots/`
  - 状态：VERIFIED
  - 下一步：无（用户已验收）
  - 阻塞：无
- T-03：账号配置弹窗成功后的快捷同步入口与文档。
  - AC：AC-01、AC-02、AC-04、AC-05、AC-07
  - 依赖：T-02
  - 范围：`apps/web/src/components/AccountImportDialog.tsx`；`README.md`、`docs/specs/README.md`、设计文档与 SPEC-0025 状态/验证记录。
  - 完成：应用/全新导入成功后显示与重置时机正确；点击启动并关闭弹窗；失败保留弹窗与错误；文档登记完成。
  - 验证：`pnpm check`、`pnpm build`、实际入口/隔离实例走查。
  - 证据：`pnpm check`、`pnpm build` 通过；隔离实例应用 2/1 个新账号与全新导入 3 个账号后均显示弹窗快捷提示并启动同步；实际入口重启后健康/登录页/新构建资源核对通过；用户在 http://127.0.0.1:8765/ 验收通过
  - 状态：VERIFIED
  - 下一步：无（用户已验收）
  - 阻塞：无

- T-04：概览页提示条与同步范围弹层“同步新账号（N）”直启入口（2026-12-25 扩展）。
  - AC：AC-03、AC-04、AC-05、AC-08
  - 依赖：T-02
  - 范围：`PendingInitialSyncBanner.tsx`、`PendingInitialSyncNotice.tsx`、`SyncScopeDialog.tsx`、`DashboardPage.tsx`、`AccountsPage.tsx`、文档。
  - 完成：概览页与账号页共用同一提示条容器；同步范围弹层摘要按目标集合显示直启按钮并调用同一请求；失败/运行中/空集合与窄屏布局正确。
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、实际入口 1280/390 走查（只读/隔离验证，不触发真实账号同步）。
  - 状态：VERIFIED（待用户验收）
  - 证据：见下方 2026-12-25 验证记录。

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认：弹窗成功后提供快捷入口 | AccountImportDialog、initial-sync helper | 单元测试与隔离实例走查 | 隔离实例首次应用 2 个新账号后显示 2 个待同步与按钮、重新读取仍显示；第二次应用仅新建 TempGamma 时只提示 1 个待同步；截图 `01-dialog-notice-1280.png`、`05-dialog-notice-second-apply-1280.png` | PASS |
| AC-02 | 用户确认：全新导入后同一快捷入口 | AccountImportDialog、initial-sync helper | 单元测试与隔离实例走查 | 隔离实例全新导入 3 个账号后弹窗显示 3 个待同步与可用按钮；截图 `06-dialog-notice-clean-import-1280.png` | PASS |
| AC-03 | 用户确认：双入口 + 所有从未同步账号 | AccountsPage、PendingInitialSyncNotice | web 单元测试与浏览器走查 | `initial-sync.test.ts` 3 项通过；隔离实例提示条显示标签、关闭隐藏、刷新重现；1280 与 390 无横向溢出、按钮在提示条内；截图 `03-accounts-notice-1280.png`、`08-accounts-notice-390.png` | PASS |
| AC-04 | 用户确认：点击直接启动同步任务 | PendingInitialSyncNotice、SyncRunProvider、backend sync-runs | web 测试与隔离实例走查 | 隔离实例捕获账号页请求 `{accountIds:[2 ids],force:false}` 与弹窗请求 `{accountIds:[TempGamma id],force:false}`；弹窗点击后关闭并显示同步面板（非强制同步）；截图 `04-accounts-sync-running-1280.png` | PASS |
| AC-05 | 既有 SyncRun 错误模型与 DESIGN 禁用规则 | PendingInitialSyncNotice、AccountsPage、AccountImportDialog | 隔离实例/人工走查 | 拦截 409 启动失败：弹窗保留、就地错误显示、按钮恢复可用可重试（截图 `02-dialog-notice-error-1280.png`）；模拟运行中任务：按钮禁用且提示“同步任务进行中…”（截图 `07-accounts-notice-active-run-1280.png`）；启动中状态沿用同一 `starting` 禁用与“启动中…”标签 | PASS |
| AC-06 | 既有 SyncRun 行为与账号状态语义 | initial-sync helper、SyncRunProvider/AccountsPage | web 测试与走查 | 隔离实例首轮快捷同步失败后账号 `status=error` 并退出提示条，提示条消失；`initial-sync.test.ts` 覆盖未开始/取消后仍为 unknown+null 的账号保留在集合内；既有 server/desktop/web 测试全量通过 | PASS |
| AC-07 | 仓库交付门禁、设计令牌与界面验收规则 | 全仓库 | `pnpm check`、`pnpm build`、实际入口/隔离实例走查与用户验收 | `pnpm check`（shared 38、server 408+2 skipped、desktop 21、web 73、ops 30、windows 5、electron 6）与 `pnpm build`（首屏预算 368.70 kB / 113.52 kB gzip）通过；隔离实例 30 项检查通过、控制台仅预期 409、服务端错误日志 0 字节且日志无测试凭据；实际入口重启后健康 `ok`/`database=ok`/`buildChanged=false`/`webBuildId=mxwsh0gz-1iz4mn88`（最终保持 `lan` + `password` 模式），登录页 200 无控制台错误且新 AccountsPage chunk 包含本次入口；用户已于 2026-12-21 在 http://127.0.0.1:8765/ 验收通过 | PASS |
| AC-08 | 用户 2026-12-25 补充要求：概览页提示条 + 范围弹层“同步新账号（N）”直启 | `PendingInitialSyncBanner`、`SyncScopeDialog`、`DashboardPage`、`AccountsPage` | test/build/实际入口走查 | `pnpm typecheck`/`pnpm test`（web 28 文件/136 项）通过；实际入口 Playwright 48/48：概览提示条展示/关闭/刷新重现/409 保留与错误、`accountIds + force:false`；弹层筛选下“同步新账号（1）”直启同一请求并关闭；390 无溢出；证据见 SPEC-0006 E10 与 `dd-sync-scope-v2/verification-results.json` | PASS（待用户验收） |

### 验证结果

- 自动化：`pnpm check` 通过（含新增 `apps/web/test/initial-sync.test.ts` 3 项与全仓库类型检查/Biome）；`pnpm build` 通过，首屏入口预算 `368.70 kB` minified / `113.52 kB` gzip（预算 400/130 kB），`AccountsPage` chunk `110.27 kB` / gzip `28.58 kB`。
- 隔离实例端到端（临时 `DD_DATA_DIR`/`DD_ACCOUNTS_DIR`，Hostinger 临时 CSV 3 个假凭据账号，端口 8797，不触碰真实配置目录与真实账号）：
  - 账号页初始无提示；弹窗应用 2 个新账号后显示“有 2 个账号尚未同步域名 / TempAlpha、TempBeta / 同步新增账号域名（2）”，`重新读取` 后仍显示；1280 视口无布局溢出。
  - 拦截 `POST /api/v1/sync-runs` 返回 409：弹窗不关闭，就地在提示条下方显示“已有同步任务正在进行，请等待完成或先取消。”，按钮恢复可点击。
  - 关闭弹窗后账号页显示同一提示条；点击关闭图标隐藏，刷新页面后重新显示。
  - 点击账号页按钮：请求体 `{"accountIds":["…Alpha","…Beta"],"force":false}`；同步面板显示“正在同步账号数据”并可取消；假凭据同步失败后账号为 `status=error/PROVIDER_AUTH`，提示条消失。
  - 追加 CSV 第三个账号并应用后，弹窗提示仅 `TempGamma` 1 个；点击后弹窗关闭，请求体 `{"accountIds":["…Gamma"],"force":false}`，面板非强制同步。
  - 全新导入后弹窗提示 3 个账号（TempAlpha、TempBeta、TempGamma）并可直接同步；390 视口提示条与按钮无横向溢出。
  - 拦截 `GET /api/v1/sync-runs/current` 模拟运行中任务：账号页提示条按钮禁用并显示“同步任务进行中，可在同步面板查看进度或取消”。
  - 证据：报告 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-initial-sync-verify-20261221/report.json`（30 项检查全部通过，pageErrors 0，控制台仅预期 409）；截图同目录 `shots/00`–`08`，已实际查看 01/02/03/04/05/06/07/08；服务端 `server.err.log` 0 字节，`server.out.log` 不含测试 token/password。
- 实际入口：`node scripts/ops.mjs restart --force` 重启默认 `http://127.0.0.1:8765/`（局域网密码模式，最终以 `restart --lan --force` 保持 `mode=lan`、`bindHost=0.0.0.0`、`authMode=password`）；健康接口 `status=ok`、`database=ok`、`buildChanged=false`、`webBuildId=mxwsh0gz-1iz4mn88`；`ops status --json` 确认运行中；`/` 与 `/login` 返回 200，登录页渲染无控制台/页面错误，新构建 `AccountsPage-DGKaYr4h.js` 返回 200 且包含 `pending-sync-notice` 与“同步新增账号域名”文案。用户已在 `http://127.0.0.1:8765/` 验收通过。

### 2026-12-25 扩展验证记录

- 自动化：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 13 文件/72、server 69 文件/497 通过 + 2 跳过、desktop 5 文件/21、web 28 文件/136、ops 30、windows 5、electron 6；`initial-sync.test.ts` 3 项保持通过）；`pnpm build` 通过（首屏 `assets/index-BkkVJO5H.js` 371.99 kB minified / 114.54 kB gzip，预算通过）；改动文件 Biome 0 error（仓库全量 lint 仍被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个错误阻断，未修改该文件）。
- 实际入口：`http://127.0.0.1:8765/` 保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password` 重启加载新构建（`status=ok`、`database=ok`、`buildChanged=false`；server PID 18780 与启动器 `MainWindowHandle=0`）。重启前检测到名称服务器批次处于 running（50/50 子操作已完成、无在途写请求），经用户确认先调用既有 `advance` 收尾为 completed 后普通重启，未中断任务。
- 交互走查（Playwright 实际入口；拦截 accounts 将一个账号模拟为从未同步/未检查，POST `/sync-runs` 使用合成 409/成功响应，未触发真实同步、未改动真实账号）：
  - 概览页 `SyncRunPanel` 下方显示 `.alert.alert-info` 提示条“有 1 个账号尚未同步域名 / 同步新增账号域名（1）”与关闭按钮；关闭后隐藏，重载后重现；点击快捷同步捕获 `{"accountIds":[<待同步账号>],"force":false}`，合成 409 后提示条保留并显示就地错误。
  - 同步范围弹层摘要显示“同步新账号（1）”；在搜索 `GarfieldEbert119@hotmail.com`（3 个结果）激活筛选的情况下点击，捕获请求仅含该从未同步账号的 `accountIds` 与 `force:false`，不受当前筛选/选择/强制开关影响，成功后关闭弹层。
  - 390×844 下概览提示条与弹层摘要操作按钮均在视口内，无页面/弹层横向溢出；详情与截图见 SPEC-0006 E10。
- 控制台与服务端日志：除预期合成 409 资源记录外浏览器控制台 0 error；服务日志无 4xx/5xx 与 level≥50。

### 规格变更记录

- 2026-12-21：新建规格与设计说明，记录用户确认的双入口与直接启动同步两项决策；用户确认规格后进入实现。
- 2026-12-21：实现时补齐逐行“导入全部/导入所选”新建账号后同样显示弹窗快捷入口，与“账号配置之后新增账号”的用户场景一致；AC-01 同步更新。
- 2026-12-21：实现与自动化/隔离实例/构建验证完成；实际入口登录态走查待用户验收，AC-07 标记 PARTIAL，不标记 VERIFIED。
- 2026-12-21：用户在 http://127.0.0.1:8765/ 验收通过；全部 AC 标记 PASS，规格与任务标记 VERIFIED。
- 2026-12-25：用户补充要求对从未同步的新账号提供更显眼的“同步新账号”便捷入口；确认在同步范围弹层摘要增加直启按钮，并将既有待同步提示条补到概览页，新增 AC-08/T-04 与设计说明对应章节；共享 `PendingInitialSyncBanner` 供概览页与账号页复用；自动化与实际入口验证通过，待用户验收。
