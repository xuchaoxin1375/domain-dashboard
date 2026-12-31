# 新增账号快速同步域名设计

- 状态：Accepted（2026-12-21 用户确认双入口、目标集合与直接启动同步决策并确认设计；已实现并通过自动化、隔离实例与实际入口验收）
- 日期：2026-12-21
- 关联：[SPEC-0025：新增账号快速同步域名](../specs/0025-initial-sync-shortcut.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- “账号配置”弹窗的应用配置变更与全新导入只写本地账号与凭据：新建账号默认 `status=unknown`、`lastListSyncAt=null`、`domainCount=0`，不测试连接、不同步域名。
- 应用成功后，弹窗刷新为差异对齐列表，toast 仅提示“导入账号尚未测试或同步”；用户需要关闭弹窗后，在账号表中找到新账号逐个点“同步”，或勾选后点“刷新所选”，操作分散且容易遗漏。
- 账号列表对从未同步的账号只显示“从未同步”，没有面向“刚刚导入的新账号”的快捷入口；若用户关闭弹窗或刷新页面，本次新建账号的上下文也随 toast 消失。
- 2026-12-21 用户确认采用双入口方案：账号配置弹窗在应用/全新导入成功后提供快捷按钮；账号页对从未同步域名的 live 账号显示快捷同步提示条；两处覆盖同一目标集合（所有从未同步域名的 live 账号），点击后直接启动同步任务。
- 2026-12-25 用户补充要求针对刚导入的新账号提供更显眼的“同步新账号”便捷入口，确认在同步范围弹层摘要提供“同步新账号（N）”直启按钮，并把现有待同步提示条补到概览页；与既有入口共享同一目标集合与请求语义。

## 目标与非目标

### 目标

- “账号配置”弹窗在逐行导入、文件配置行“应用所选（Y）”、粘贴导入“应用所选（Y）”或全新导入成功后（本次至少新建 1 个账号），显示“同步新增账号域名（N）”快捷操作；点击后立即启动这些账号的同步任务并关闭弹窗，由账号页的同步面板展示进度、失败原因与取消入口。
- 概览页与账号页在存在尚未同步域名的 live 账号时显示持久内联提示条，展示账号数量与标签，并提供同一快捷同步按钮；关闭弹窗、刷新或重新进入页面后仍可使用。
- 同步范围弹层在存在尚未同步域名的 live 账号时，摘要操作区显示“同步新账号（N）”次按钮；点击后不受当前筛选影响，以同一目标集合适配 `accountIds` + `force:false` 直接启动同步并关闭弹层。
- 多个入口共享同一目标集合派生逻辑与展示组件；复用既有 `POST /api/v1/sync-runs` 与同步面板，不新增后端接口、数据库字段或持久化状态。
- 不改变“导入应用/全新导入不自动测试、不同步”的既有规则；快捷同步必须由用户点击触发。

### 非目标

- 不在配置应用、CSV 行保存、全新导入或页面打开时自动同步域名。
- 不把已尝试同步失败（`status=error`）或已手动/认证失败跳过的账号持续纳入提示；这些账号仍可在账号表行内“同步”或批量强制刷新处理。
- 不覆盖已同步过域名的账号的凭据更新（本地域名缓存保留）；如需刷新走既有的同步范围弹层、行内“同步”或批量刷新入口。
- 不新增同步任务历史、定时同步、独立同步页或新的跳过规则；不改变 `SyncRun` 服务端行为、CSV 配置编辑/应用/移除/全新导入的服务端事务与校验；同步范围弹层的筛选/选择/分页策略仍按 [SPEC-0006](../specs/0006-sync-scope-selection.md) 执行（“同步新账号”直启不改变当前筛选与选择，仅独立发起任务）。
- 不在提示条内展示域名明细或逐账号选择控件；需要筛选范围时继续使用页头“选择同步范围…”。

## 关键决策

### 目标账号集合（前端派生）

- 新增纯函数 `selectAccountsPendingInitialSync(accounts)`，从账号列表派生“尚未同步域名的 live 账号”：
  - `kind === "live"`；
  - `lastListSyncAt === null`；
  - `status !== "error"`；
  - `lastErrorCode !== "PROVIDER_AUTH"`；
  - `!syncPaused`。
- 集合包含：
  - 配置同步应用新建、全新导入重建的账号（默认 `status=unknown`、`lastListSyncAt=null`）；
  - 仅测试连接成功但从未同步域名的账号（`status=connected` 且 `lastListSyncAt=null`），避免“测试连接后快捷按钮消失”；
  - 历史未同步的 live 账号，保持与账号页“从未同步”列口径一致。
- 集合排除：
  - 同步成功：`lastListSyncAt` 变为非空，自然退出；
  - 同步失败：`status=error`，避免提示条长期驻留，仍可在账号表中查看失败原因并重试；
  - 手动跳过或认证失败阻断：尊重 `syncPaused` / `PROVIDER_AUTH`，不通过快捷入口绕过；
  - Mock 账号不参与同步。
- 集合每次由 `useAccounts()` 最新数据派生，不写入 localStorage、SQLite 或 URL；两个入口使用同一结果，数量、标签与账号页提示保持一致。

### 快捷同步请求与状态

- 复用 `SyncRunProvider.start` 调用既有 `POST /api/v1/sync-runs`，请求体为 `{ accountIds: [当前集合账号 ID], force: false }`。
- 显式发送 `force: false`：保留跳过规则评估；目标集合已排除 paused、认证失败与近期已同步账号，因此不会被跳过，同步面板按“正在同步账号数据”展示而非“强制同步”。
- 不调用 `POST /api/v1/accounts/:id/sync`：该接口为单账号阻塞请求，没有多账号队列、进度与取消能力。
- 启动成功后：
  - 弹窗入口调用 `onClose()` 关闭弹窗，返回账号页顶部由 `SyncRunPanel` 展示进度、取消与失败重试；终态 toast 沿用 `SyncRunProvider`。
  - 概览页与账号页入口留在当前页，`SyncRunPanel` 与顶栏进度入口展示进度。
  - 同步范围弹层入口调用 `onClose()` 关闭弹层，留在当前页由页头下方同步面板与顶栏展示进度；该直启不使用弹层当前筛选/选择/强制开关。
- 启动中禁用按钮防重入；存在运行中同步任务（`run.status === "running"`）时禁用按钮并显示可读原因；启动失败时保留入口并就地显示错误，同时沿用既有“无法开始同步”toast，不修改账号与域名数据，可再次点击重试。
- 运行期间不伪造进度；若任务被取消，尚未开始的账号仍满足集合条件，提示条保留并可再次点击；运行完成、部分失败或失败后，账号查询随 `SyncRunProvider` 既有逻辑失效并刷新，成功/失败账号退出集合，集合为空时提示条消失。

### 概览页与账号页入口

- 位置：概览页与账号页均在 `SyncRunPanel` 之后、`summary-strip`/`overview-stack` 之前渲染共享容器 `PendingInitialSyncBanner`，复用现有 `.alert.alert-info` 内联通知条，不新增大面积卡片或页面级区块。
- 内容：标题“有 N 个账号尚未同步域名”，下方显示账号标签（单行省略，完整列表放 `title`）与说明“点击后立即拉取这些账号的域名并更新本地缓存；不会修改名称服务器。”；右侧提供次按钮“同步新增账号域名（N）”（避免与页头“账号配置”/“选择同步范围…”主按钮竞争）和关闭图标按钮（可访问名“关闭待同步提示”）。
- 关闭：点击关闭仅隐藏当前这一组账号（按账号 ID 集合签名记录组件状态）；集合变化（新增账号、部分完成/失败、取消后仍有剩余）或重新进入/刷新页面时重新显示；关闭不修改任何账号数据。
- 运行中：提示条保持可见但按钮禁用，说明文字或 `title` 给出“同步任务进行中，可在同步面板查看进度或取消”；完成后随集合收缩或消失。
- 两个页面共用 `PendingInitialSyncBanner` 的同一状态机与请求构造，账号列表加载中或加载失败时不渲染，集合为空时无提示条。

### 同步范围弹层入口

- 位置：`SyncScopeDialog` 摘要操作区，在存在从未同步的 live 账号时显示次按钮“同步新账号（N）”（复用 `btn btn-secondary btn-sm` 与 `refresh` 图标），N 与概览/账号页提示条口径一致。
- 行为：点击后不依赖弹层当前搜索、条件筛选、选择或强制开关，直接以 `buildInitialSyncRequest(pendingAccounts)`（`accountIds` + `force:false`）启动同步；启动成功关闭弹层，失败保留弹层并在正文就地显示错误（复用既有错误区），不修改弹层当前筛选与选择。
- 运行中/启动中：按钮禁用并防重入，`title` 给出可读原因；`N=0` 时不显示。窄屏摘要操作区继续换行，无页面横向溢出。

### 账号配置弹窗入口

- 触发条件：
  - 逐行导入、文件配置行“应用所选（Y）”、粘贴导入“应用所选（Y）”或全新导入完成后，本次导入结果存在新建账号（`created > 0` 或 `importedCount > 0`）；即使伴随部分失败或配置变化导致中止后续步骤，已创建的账号仍显示该入口；
  - 全新导入成功后，`importedCount > 0`。
  - 仅更新或移除且没有新建账号时不因本次操作显示入口（若账号页本身存在历史未同步账号，仍由账号页提示条承接）。
- 位置：弹窗主视图（配置同步/全新导入列表）顶部目录路径栏之后、错误与模式切换之前；在“重新读取”或窗口聚焦自动重读后保持显示；切换目录、关闭重开弹窗时重置。
- 目标账号集合同样通过 `useAccounts()` 与共享 helper 派生，保证与账号页提示条数量、标签一致；账号查询尚未返回或失败时不显示。
- 按钮使用主按钮样式（此时弹窗底部主操作通常已无可应用项或已禁用）；点击成功后关闭弹窗并启动同步任务；启动失败在弹窗内就地显示错误并保留按钮可重试。
- 不新增确认弹窗：快捷同步只读取注册商数据并更新本地域名缓存，不修改注册商侧域名或 NS，且由用户显式点击触发，与账号表行内“同步”一致。

### 复用清单（界面与组件门禁）

| 复用项 | 参考实现 | 本设计用法与差异 |
| --- | --- | --- |
| 内联提示条与操作按钮 | `SyncScopeDialog.tsx`、`NamesiloBillingDialog.tsx`、`OpenproviderBillingDialog.tsx` 的 `.alert.alert-info` + `.alert-action`；`AppShell.tsx` 的 `restart-notice` 持久通知条结构 | 新增共享组件 `PendingInitialSyncNotice` 封装 `.alert.alert-info`、图标、标题、标签摘要、操作按钮、关闭按钮与就地错误；仅补充 `.pending-sync-*` 布局样式，不新写近似通知组件或一次性页面样式 |
| 同步任务启动与进度 | `SyncRunProvider.start`、`SyncRunPanel`、`AccountsPage` 行内同步与批量同步 | 复用同一 context 启动 `{ accountIds, force: false }`，复用进度面板、取消、失败重试与账号/域名/统计查询失效；不新增 API 或轮询 |
| 概览页/账号页共用容器 | `AccountsPage.tsx` 原待同步提示条状态逻辑 | 抽取 `PendingInitialSyncBanner`（内部调用 `useAccounts`/`useSyncRunContext`/`PendingInitialSyncNotice`），概览页与账号页直接复用；样式复用 `.pending-sync*` |
| 范围弹层摘要快捷按钮 | `SyncScopeDialog.tsx` 既有摘要 `.sync-scope-summary-actions` 次按钮 | 复用 `.btn.btn-secondary.btn-sm` 与 `refresh` 图标；仅当 `selectAccountsPendingInitialSync` 非空时显示，直启后关闭弹层，不改变范围模型 |
| 弹窗内成功反馈 | `AccountImportDialog.tsx` 的 `confirmApply`、`confirmCleanImport`、`loadLatest` 与 `.import-body` 网格布局 | 在既有状态中增加“本次新建后显示快捷同步”标记，复用同一弹窗主视图与 `onClose`，不叠加弹窗、不改变确认视图与表格 |
| 账号数据与查询 | `useAccounts()`、`AccountSummary`、`AccountStatusBadge` 口径 | 纯函数派生目标集合并补单元测试；不新增字段、接口或表格列 |

- 参考实现：`apps/web/src/pages/AccountsPage.tsx` 的页头/同步面板/提示条位置与同步操作；`apps/web/src/components/AccountImportDialog.tsx` 的应用与全新导入成功流程；`apps/web/src/components/SyncRunProvider.tsx` 的启动与失效逻辑；`apps/web/src/components/SyncScopeDialog.tsx` 的摘要操作区与 `.alert` 操作按钮写法。
- 复用共享原语：`.alert.alert-info`、`.btn`、`.btn-primary`/`.btn-secondary`、`.btn-sm`、`.icon-btn`、`.inline-error`、`Icon`、`Dialog` 既有结构、`useAccounts`、`useSyncRunContext`。
- 与参考实现的差异：提示条为一个共享组件 `PendingInitialSyncNotice`（概览页/账号页由 `PendingInitialSyncBanner` 共用状态逻辑），同步范围弹层摘要复用次按钮样式但不改表格、选择列、筛选、分页与底栏；窄屏允许折行。

### 机制图

配置应用/全新导入后的快捷同步：

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant D as 账号配置弹窗
    participant API as Fastify API
    participant A as 账号页与同步面板
    participant RUN as SyncRun
    participant P as 注册商 API

    U->>D: 应用配置变更 / 全新导入并确认
    D->>API: POST /import/accounts/apply 或 /reset
    API-->>D: 成功（新建 N 个 status=unknown、lastListSyncAt=null）
    D->>API: 失效并重取账号列表
    API-->>D: 含尚未同步域名的 live 账号
    D->>U: 显示“有 N 个账号尚未同步域名”与“同步新增账号域名（N）”
    U->>D: 点击快捷同步
    D->>RUN: POST /sync-runs { accountIds, force: false }
    RUN-->>D: 运行中任务
    D->>A: onClose() 关闭弹窗
    A->>U: SyncRunPanel / 顶栏显示进度、取消与失败重试
    loop 每个账号
        RUN->>P: 拉取域名列表与详情
        RUN->>RUN: 更新本地账号与域名缓存
    end
    RUN-->>A: 完成 / 部分失败 / 失败 / 取消
    A->>API: 刷新 accounts / domains / stats
    A->>U: 成功或失败账号退出未同步提示；集合为空时提示条消失
```

账号页提示条状态流转：

```mermaid
flowchart LR
    A[加载账号列表] --> B{存在未同步 live 账号?}
    B -- 否 --> C[不显示提示条]
    B -- 是 --> D{当前集合已被关闭提示?}
    D -- 是 --> C
    D -- 否 --> E[显示提示条与快捷同步按钮]
    E --> F{同步任务运行中或启动中?}
    F -- 是 --> G[按钮禁用并显示原因]
    F -- 否 --> H[点击启动 sync-runs]
    H --> I[运行中 / 终态刷新账号集合]
    I --> B
    E --> J[点击关闭当前提示]
    J --> C
```

### 替代方案与取舍

- 只做弹窗内按钮：上下文最贴近，但关闭弹窗或刷新后入口消失，容易再次遗漏未同步账号；因此增加账号页按账号状态派生的持久提示条。
- 只做账号页提示条：覆盖刷新后的场景，但应用配置变更成功后用户还停留在弹窗内，需要额外关闭弹窗才能发现入口；因此保留弹窗内成功后的快捷操作。
- 应用配置变更后自动同步新增账号：省一次点击，但改变“导入只保存凭据、不测试不同步”的明确语义，会让应用/全新导入变成长任务并占用同步通道，与用户选择“提供按钮显式触发”不符。
- 打开现有范围弹层并预选新账号：可调整范围与强制选项，但多一步确认；新账号不存在跳过冲突，直接启动更快捷，需要调整范围时仍可关闭后从页头“选择同步范围…”操作。
- 后端新增“未同步账号”字段或接口：前端已能由 `accounts` 数据派生同一口径，本功能不涉及跨端数据或权限边界；只有未来出现服务端分页账号或后台触发同步需求时再评估提取到服务端。

## 失败与回滚

- 启动失败（如并发任务导致 `SYNC_RUN_ACTIVE`、网络错误）：沿用既有失败 toast，并在提示条/弹窗内就地显示错误；不关闭弹窗、不改账号与域名数据，按钮恢复可重试。
- 单个账号同步失败：沿用 `SyncRun` 既有失败处理（账号状态变为 `error`、保留错误信息与重试入口），该账号退出快捷提示集合；不影响其他账号。
- 账号查询失败：账号页沿用既有账号页错误态；弹窗内不显示快捷提示条，用户仍可在关闭后通过账号页同步。
- 运行中关闭提示或刷新页面：不取消同步任务；`SyncRunProvider` 与 `SyncRunPanel` 继续从服务端当前任务恢复状态。
- 回滚：改动仅限前端 helper、共享提示组件、两个页面/弹窗接线、必要样式与文档；无数据库迁移、无接口变更、无持久化格式变化，回退前端代码即可恢复原有流程。

## 验证计划

- Web 单元测试：`selectAccountsPendingInitialSync` 覆盖 live/Mock、`lastListSyncAt` 已设置/为空、`status=unknown/connected/error`、`lastErrorCode=PROVIDER_AUTH`、`syncPaused`；请求构造返回 `{ accountIds, force: false }`；集合签名随账号增删变化且与顺序无关。
- 自动化门禁：`pnpm check`、`pnpm build`（含首屏入口预算）。
- 实际入口/隔离实例走查（1280 视口为主，检查窄屏折行）：
  - 隔离实例中使用临时数据目录与 CSV，在“账号配置”中应用新增账号（或全新导入）后核对弹窗出现快捷同步提示与数量；点击后关闭弹窗并启动同步任务，`SyncRunPanel`/顶栏显示进度；启动失败/运行中禁用与关闭提示行为符合预期。
  - 账号页存在未同步 live 账号时显示提示条，刷新后仍在，关闭后隐藏；成功同步与失败同步账号退出提示，取消后剩余未开始账号仍可再次快捷同步。
  - 浏览器控制台与服务端日志无异常；真实入口仅做只读走查，未经确认不触发真实账号同步。
- 文档同步：`README.md` 文档索引、`docs/specs/README.md` 规格清单、本设计文档与 SPEC-0025；如涉及通用界面规则变化再更新 `DESIGN.md`。

## 验证结果

- 自动化与构建：`pnpm check` 通过（shared 38、server 408 + 2 skipped、desktop 21、web 73、ops 30、windows 5、electron 6；含新增 `initial-sync.test.ts` 3 项）；`pnpm build` 通过，首屏预算 `368.70 kB` / `113.52 kB` gzip，`AccountsPage` chunk `110.27 kB` / `28.58 kB` gzip。
- 隔离实例端到端（临时数据目录与临时 Hostinger CSV，端口 8797）：30 项检查全部通过，覆盖弹窗应用/重新读取/全新导入后的快捷提示、409 启动失败就地错误、账号页提示条关闭与刷新重现、两处入口请求体 `{accountIds, force:false}`、假凭据同步失败后账号退出提示、模拟运行中任务时按钮禁用，以及 1280/390 视口无横向溢出；截图与报告保存在 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-initial-sync-verify-20261221/`（未入库）。隔离实例未触碰真实账号与真实配置目录。
- 实际入口：重启 `http://127.0.0.1:8765/` 后健康 `ok`、`database=ok`、`buildChanged=false`、`webBuildId=mxwsh0gz-1iz4mn88`（保持 `lan` + `password` 模式）；登录页与新构建 `AccountsPage` 静态 chunk 正常加载，控制台/页面无错误；用户已在 `http://127.0.0.1:8765/` 验收通过。
- 2026-12-25 扩展验证：`pnpm typecheck`、`pnpm test`（web 28 文件/136 项）、`pnpm build` 通过；实际入口 `http://127.0.0.1:8765/`（保 `lan`/`password` 模式重启）Playwright 48/48 通过：概览页提示条展示/关闭/重载重现、409 保留与就地错误、请求体 `{"accountIds":[待同步账号],"force":false}`；同步范围弹层在激活筛选下“同步新账号（1）”仍只发送该待同步账号并关闭弹层；390 无横向溢出；未触发真实同步。完整证据见 [SPEC-0025 验证记录](../specs/0025-initial-sync-shortcut.md) 与 SPEC-0006 E10。
