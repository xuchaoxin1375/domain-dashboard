## SPEC-0006 按注册商与指定账号刷新域名

- 状态：Implemented（2026-12-16 表格化视图与四类筛选修订已实现并验证；AC-01 至 AC-09 通过；2026-12-19 跳过原因筛选、表头排序、仅看已选与强制风险分类计数由 [SPEC-0015](0015-account-sync-filters-bulk.md) 扩展，冲突处以 SPEC-0015 为准；2026-12-25 新增 AC-10 修复筛选作用域：摘要显示筛选内/筛选外已选数量并提供“仅保留当前筛选结果（N）”一步收窄，收窄后主按钮与请求只包含筛选结果）
- 日期：2026-12-16（2026-12-19 更新）
- 关联：[设计说明](../design/sync-scope-selection.md)、[SPEC-0015](0015-account-sync-filters-bulk.md)、[账号同步任务与账号域名入口设计](../design/sync-runs-and-account-domains.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)
- 范围：概览页与账号页共用的同步范围入口、可筛选表格化范围选择弹层、`POST /api/v1/sync-runs` 的注册商/账号范围与强制同步参数、同步结果面板的跳过规则说明；不改变注册商 lane 并发、单账号同步、失败重试、数据库结构与域名数据口径

### 目标与用户结果

- 目标：通过“选择同步范围…”统一入口支持全量刷新（弹层默认全选所有 live 账号）以及按一个或多个注册商、按指定账号或混合选择账号范围来刷新域名列表，不必每次同步全部 live 账号；范围弹层使用可筛选表格提升多账号查找与批量选择效率。
- 用户/角色：使用本机或局域网面板的单用户管理员，在账号数量较多、只想刷新某家注册商或少数账号时使用。
- 成功结果：概览页与账号页提供同一入口；用户打开“选择同步范围”后在一张可按账号标签/ID、注册商、账号状态、跳过预览筛选的 live 账号表格中勾选范围，跨筛选保留已选，默认沿用现有跳过规则，也可显式强制同步；任务面板只显示实际选择的账号，跳过、失败、取消与重试语义与现有同步任务一致。

### 范围

#### 包含

- 概览页与账号页页头提供同一套“选择同步范围…”按钮，打开范围弹层；弹层默认全选所有 live 账号，直接确认即全量刷新，不单独设置“全量刷新”按钮。
- 范围选择弹层：基于共享 `.data-table` 的 live 账号表格（选择列、账号、注册商、账号状态、本地域名、上次同步、跳过预览）、表头三态选择、逐行复选框、筛选工具条（搜索标签/ID、注册商、账号状态、跳过预览）、全选/取消当前结果与清空已选、已选账号与本地域名计数、强制同步开关。
- 服务端 `POST /api/v1/sync-runs` 新增可选 `providerIds`、`accountIds` 与 `force` 语义；服务端负责把注册商范围解析为 live 账号并与显式账号合并去重。
- `SyncRun` 增加 `force` 字段；同步面板根据本次是否强制同步显示跳过规则说明；失败重试与“刷新跳过项”继续强制。
- 共享 Zod schema、API client、前端纯函数与测试、服务端同步任务集成测试、实际入口走查与文档同步。

#### 不包含

- 不做定时同步、同步任务历史页、独立任务中心、跨重启恢复或同步范围偏好持久化。
- 不在账号表新增选择列或底部批量条；范围选择只在弹层内完成。
- 不做弹层内的排序、分页、列显隐/列顺序持久化，不保留旧的分组卡片列表或双视图切换；筛选只覆盖账号标签/ID、注册商、账号状态与跳过预览。
- 不改变 `POST /accounts/:id/sync`、失败重试、刷新跳过项的强制同步语义；不改变注册商 lane 并发、Hostinger 详情间隔、429 不自动重试策略。
- 不新增数据库迁移；不持久化上次选择、强制开关或弹层筛选。
- 不改变域名列表、导出、统计、WHOIS、NS 变更、账号导入与设置页的现有行为。

#### 支持范围

- 浏览器 WebUI（本机回环与局域网）与 Electron 桌面端共用同一前端入口。
- 仅 `kind=live` 账号参与范围同步；Mock 账号不出现在表格中，显式请求 Mock 账号仍按现有接口返回 `400 SYNC_NOT_SUPPORTED`。
- 沿用现有认证、CSRF、错误码与单任务单飞约束。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 一次范围同步仍只创建一个 `SyncRun`；同一时间只允许一个运行中任务。
  - 服务端必须校验范围解析结果；显式不存在的账号返回 `404 NOT_FOUND`，显式 Mock 账号返回 `400 SYNC_NOT_SUPPORTED`，最终没有可同步 live 账号返回 `422 NO_SYNCABLE_ACCOUNTS`。
  - `providerIds` 与 `accountIds` 同时出现时按并集处理并去重；重复账号只同步一次。
  - 未传 `force` 时保持既有兼容语义：仅显式 `accountIds` 的请求强制同步；带 `providerIds` 的请求默认沿用跳过规则。
  - `force=true` 时有效 `skipFreshMinutes=0`，忽略手动跳过、认证失败阻断与新鲜度阈值；`force=false` 时沿用现有跳过资格判断。
  - 运行中的任务快照必须包含本次实际 `force` 值；任务启动后修改设置不影响当前任务。
- 错误与恢复：
  - 启动失败时弹层保持打开，保留已选范围与强制开关，并显示可行动错误；已有运行中任务返回 `409 SYNC_RUN_ACTIVE` 并保留当前任务。
  - 任务开始后关闭弹层不取消任务；任务面板继续显示进度、跳过原因、失败与取消入口。
  - 服务重启仍按现有语义丢弃内存中的未完成任务；已写入的域名数据保持上次完整事务结果。
- 质量目标：
  - 1280 宽度为主验收视口，390 宽度检查弹层与页头无页面级横向溢出；弹层正文独立滚动、底部操作常驻。
  - 表格在 200 个账号以内无需分页；筛选即时反馈，打开弹层不产生明显卡顿；表格列宽可拖动、键盘调整并持久化。
  - 键盘可完成搜索、四类筛选、全选/取消当前结果、单账号选择、清空已选、强制开关、取消与提交；焦点可见，关闭后回到触发按钮。
- 正确结果依据：
  - 用户已确认的范围层级（注册商 + 指定账号）与跳过规则（默认沿用，另加强制开关）。
  - 现有 [账号同步任务与账号域名入口设计](../design/sync-runs-and-account-domains.md) 的 lane、跳过资格、单任务与失败语义。
  - 现有 [API 契约](../design/api-contract.md) 的 `POST /sync-runs`、错误码与 `SyncRun` 字段口径。
  - 项目 [DESIGN.md](../../DESIGN.md) 的弹窗、表单、按钮、无障碍与响应式规则。

### 验收条件

- **AC-01 [MUST]**：Given 用户在概览页或账号页且存在 live 账号，When 查看页头同步入口，Then 两个页面显示同一套单一“选择同步范围…”按钮，点击打开范围弹层；弹层默认全选所有 live 账号（直接确认即全量刷新并沿用跳过规则），也可收窄范围；无 live 账号、任务运行中或启动中时按钮禁用并说明原因。
- **AC-02 [MUST]**：Given 用户打开范围弹层，When 查看账号列表，Then 仅显示 live 账号并使用共享表格协议（`.data-table`、粘性 44px 选择列、列宽把手、填充列）展示账号（标签+ID）、注册商、账号状态、本地域名、上次同步与跳过预览列；默认全选所有 live 账号，表头 checkbox 为三态并支持单账号/当前筛选结果全选或取消、清空已选；账号加载失败时弹层显示可重试错误，不展示空表格。表格列宽拖动/键盘/恢复默认/刷新持久化只影响目标列，默认与最小列宽下表头文案不与把手重叠、单元格子元素不越界且长值省略可通过 `title` 获取。
- **AC-03 [MUST]**：Given 用户只按注册商选择（例如仅 Spaceship 与 OpenProvider），When 提交刷新且强制开关关闭，Then 请求携带对应 `providerIds` 与 `force=false`，服务端只解析这些注册商下的 live 账号并执行；其他注册商账号不进入任务、不被同步，任务面板只显示所选账号。
- **AC-04 [MUST]**：Given 用户混合选择“某注册商全部账号 + 另一注册商的部分账号”，When 提交刷新，Then 完整选中的注册商以 `providerIds` 发送，部分选中的账号以 `accountIds` 发送；服务端按并集去重，只同步选中的账号，重复账号只出现一次；不存在的显式账号、Mock 账号或最终无可同步账号按契约返回错误。
- **AC-05 [MUST]**：Given 强制开关关闭，When 所选账号中存在手动跳过、认证失败阻断或新鲜度阈值内已同步的账号，Then 这些账号按现有规则进入 `skipped` 并保留原因；Given 强制开关开启，When 提交同一范围，Then `force=true`、有效 `skipFreshMinutes=0`，所选账号全部进入尝试同步，不再因跳过规则被跳过；`SyncRun.force` 与面板规则说明正确反映本次行为；既有仅传 `accountIds` 且未传 `force` 的调用仍保持强制语义。
- **AC-06 [MUST]**：Given 弹层中没有选中账号，When 查看主操作，Then 主按钮禁用并显示需要选择账号的原因；Given 启动同步失败（运行中任务冲突、网络或服务端校验错误），Then 弹层保持打开、已选范围与强制开关不丢失、显示可行动错误；Given 用户取消或按 Esc 关闭，Then 不发送同步请求；Given 任务已启动，Then 关闭弹层不取消任务，任务面板可继续查看与取消。
- **AC-07 [MUST]**：Given 范围弹层在 1280 与 390 宽度下使用，When 进行键盘、焦点与布局检查，Then 弹层无页面级横向溢出，表格只在自身 `.table-scroll` 内横向滚动，正文可滚动且底部操作常驻；搜索、筛选下拉、表头/行 checkbox、列宽把手、筛选重置与强制开关均有可访问名称、键盘可达且焦点可见；Esc 关闭后焦点回到入口；不出现嵌套弹窗；表格复用共享 `.data-table` 与共享单元格类，不新增近似表格或一次性表格样式。
- **AC-08 [MUST]**：Given 实现与文档更新完成，When 运行 `pnpm check` 与 `pnpm build`，并在实际入口 `http://127.0.0.1:8765/` 重启加载最新构建，Then 类型检查、lint、shared/server/web 测试与首屏预算通过；概览页与账号页的范围入口、表格筛选、按注册商刷新、指定账号刷新、强制开关、跳过与失败路径均实际走查；浏览器控制台与服务端日志无新增错误；`README.md`、`DESIGN.md`、`docs/design/api-contract.md`、同步任务设计、本规格与设计说明同步更新。AC-10 修复验证还须记录实际请求体/任务项范围与界面摘要一致；若既有未跟踪用户文件阻断全量 lint，记录阻断来源并单独运行受影响范围检查。
- **AC-09 [MUST]**：Given 弹层表格存在 live 账号，When 使用筛选工具条，Then 搜索按账号标签或 ID 忽略大小写过滤；注册商、账号状态（正常/认证失败/需要处理/未检查）与跳过预览（强制关闭：预计跳过/不会跳过；强制开启：将强制/不会跳过）筛选以 AND 组合；顶部计数与表格结果一致，有筛选时显示“重置筛选”且可一键清空；筛选变化不清空已选、跨筛选保留已选参与后续请求；无匹配结果时显示空态与重置入口，已选非空仍可提交，已选为空时主操作禁用并说明。
- **AC-10 [MUST]**：Given 范围弹层默认全选所有 live 账号，When 按账号或注册商筛选后查看摘要/操作区，Then 摘要显示“当前筛选出 N 个（筛选内已选 A 个，筛选外已选 B 个）”，当当前筛选结果非空且选择集合不等于当前筛选结果时提供“仅保留当前筛选结果（N）”；点击后已选集合等于当前筛选结果（不含筛选外账号），焦点移到主按钮，主按钮文案为“刷新/强制同步筛选出的 N 个账号”，摘要显示“同步范围已收窄为当前筛选结果”；此时提交请求只包含该筛选结果（完整注册商 → `providerIds`，部分账号 → `accountIds`，始终显式 `force`），无筛选或未收窄时保持默认全选直接确认全量刷新与既有跨筛选保留行为；收窄后筛选/选择/空态/409 失败保留选择与筛选；窄屏摘要操作按钮换行且无页面横向溢出。

### 风险与恢复边界

- 影响面：`packages/shared` 的同步请求与 `SyncRun` schema；`apps/server` 的同步任务账号解析与快照；`apps/web` 的同步入口、范围弹层、同步面板与纯函数；API 契约、同步设计与页面规范文档。
- 风险等级：L2。跨前后端接口与两个页面入口，并会触发真实注册商读取请求；但不新增数据库迁移、不执行 NS 或域名写操作，强制同步有显式开关与风险说明。
- 恢复边界：回退前端范围入口与 `providerIds`/`force` 参数后，既有 `accountIds` 与全量刷新语义保持可用；服务端新增字段为增量，旧调用不受影响；不持久化范围选择，无需数据恢复。运行中的任务仍按当前实现完成或取消，已写入的域名数据保持正常事务结果。

### 设计说明

范围解析、接口字段、跳过规则、可筛选表格交互、复用清单、机制图、状态矩阵与失败恢复见 [按注册商与指定账号刷新域名设计](../design/sync-scope-selection.md)。

### 任务

- T-01：扩展共享同步请求与 `SyncRun` schema，服务端支持注册商范围、账号范围并集与强制开关，并补服务端集成测试。
  - AC：AC-03、AC-04、AC-05、AC-06
  - 依赖：无
  - 范围：`packages/shared/src/sync-runs.ts`、`packages/shared/src/settings.test.ts`、`apps/server/src/accounts/sync-runs.ts`、`apps/server/src/routes/sync-runs.ts`、`apps/server/test/sync-runs.test.ts`
  - 完成：请求校验、范围解析、去重、跳过规则、`force` 快照与错误码按契约工作
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm typecheck`
  - 证据：E1；shared 7 文件/24 测试、server 32 文件/255 通过 + 2 跳过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现前端范围请求构造、跳过原因预览、显示状态/跳过筛选与表格选择状态纯函数，并补单元测试。
  - AC：AC-02、AC-03、AC-04、AC-05、AC-09
  - 依赖：T-01
  - 范围：`apps/web/src/lib/sync-scope.ts`、`apps/web/test/sync-scope.test.ts`、`apps/web/src/api/client.ts`、`apps/web/src/components/SyncRunProvider.tsx`
  - 完成：完整/部分注册商选择能生成正确的 `providerIds`/`accountIds`/`force` 请求；新增 `availableScopeProviders`、`accountDisplayStatus`、`filterSyncScopeAccounts`（搜索/注册商/状态/跳过 AND）与 `toggleSyncScopeSelection`（仅当前结果）；跳过预览与三态计算有测试
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm typecheck`
  - 证据：E1；web 3 文件/15 测试通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：实现共享同步入口、可筛选表格型范围选择弹层与同步面板规则说明，并接入概览页和账号页。
  - AC：AC-01、AC-02、AC-05、AC-06、AC-07、AC-09
  - 依赖：T-02
  - 范围：`apps/web/src/components/SyncActions.tsx`、`apps/web/src/components/SyncScopeDialog.tsx`、`apps/web/src/lib/table-prefs.ts`、`apps/web/src/components/SyncRunPanel.tsx`、`apps/web/src/pages/DashboardPage.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/styles.css`、`apps/web/src/components/Dialog.tsx`
  - 完成：两个页面共用同一入口；范围弹层替换为共享 `.data-table` 表格（`SYNC_SCOPE_COLUMNS`、`useColumnWidths("sync-scope-dialog:accounts")`、`ResizableColgroup`、`ColumnResizer`、填充列、44px 粘性选择列），四类筛选工具条、跨筛选保留已选、表头三态选择与全选/取消当前结果/清空已选、空态重置、1040px 弹层与 ≤640 全屏、错误保留；移除旧分组卡片样式；面板显示本次强制或跳过规则
  - 验证：实际入口 1280 与 390 表格走查、列宽/筛选/选择量测、键盘与焦点检查、`pnpm build`
  - 证据：E3、E4、截图与量测记录
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：同步文档、执行完整检查与实际入口验收并回写规格状态/证据。
  - AC：AC-08
  - 依赖：T-01、T-02、T-03
  - 范围：`README.md`、`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/api-contract.md`、`docs/design/sync-runs-and-account-domains.md`、`docs/specs/README.md`、本规格与设计说明
  - 完成：`pnpm check`、`pnpm build` 通过；8765 实际入口走查通过（表格/四类筛选/列宽/提交/390）；隔离环境在当前构建重验强制失败、重试与 409 保留筛选/选择/开关；文档与 RTM 更新
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E1、E2、E3、E4、E5
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认入口范围；现有页头同步入口 | `SyncActions`、概览页、账号页 | manual/test | E3：8765 两页入口、菜单与弹窗打开/关闭，禁用原因/运行中状态沿用 | PASS |
| AC-02 | 设计说明表格视图、选择与状态矩阵 | `SyncScopeDialog`、`SyncScopeColumnConfig`、`SYNC_SCOPE_COLUMNS`、选择/筛选纯函数 | test/manual/量测 | E1（选择/筛选/三态纯函数）、E3（共享表格、默认/最小列宽、拖动/键盘/恢复/持久化、默认全选、表头三态、全选/取消当前结果/清空、禁用提示） | PASS |
| AC-03 | 用户确认按注册商范围；API 契约 | 共享 schema、`SyncRunManager`、API client | server test/manual | E1（服务端范围/强制测试）、E3（`providerIds:["hostinger"]` 请求与仅 1 项结果） | PASS |
| AC-04 | 用户确认注册商 + 指定账号 | `SyncRunManager.resolveAccounts`、范围请求构造 | server test/web test | E1（并集去重、错误码）、E3（部分选择发送 `accountIds`） | PASS |
| AC-05 | 用户确认默认沿用规则 + 强制开关 | `SyncRunManager`、`SyncRunPanel`、范围弹层 | server test/manual | E1、E3（1440 阈值表格预览、跳过及强制标签/风险说明）、E4（当前构建强制失败、重试成功、冲突保留） | PASS |
| AC-06 | 现有错误码与单任务单飞约束 | 弹层错误处理、`SyncRunProvider`、路由 | test/manual | E1（错误码）、E3（无选择禁用/Esc 回焦）、E4（409 保留搜索筛选、选择与开关） | PASS |
| AC-07 | `DESIGN.md` 弹窗、表格与无障碍规则 | `SyncScopeDialog`、`Dialog`、`styles.css`、`table-prefs.ts`、实际入口 | manual/量测 | E3：1280/390 无页面横向溢出、表格内部滚动、正文独立滚动、底部常驻、筛选/列宽/选择控件可访问、焦点可见与回焦、无新增近似表格/一次性表格样式 | PASS |
| AC-08 | 项目交付门禁 | 全量检查、文档、实际入口 | test/build/manual | E1、E2、E3、E4、E5 | PASS |
| AC-09 | 用户确认四类筛选与跨筛选选择；设计说明 | `filterSyncScopeAccounts`、`toggleSyncScopeSelection`、筛选工具条、表格空态 | test/manual | E1（筛选 AND、显示状态、跳过预览、可见选择纯函数）、E3（搜索/注册商/状态/跳过筛选、重置、空态、跨筛选保留、表头只移除当前结果、强制切换筛选标签） | PASS |
| AC-10 | 用户 2026-12-25 反馈筛选后仍全量选中；作用域规则与数据口径 | `summarizeSyncScopeFilteredSelection`、`SyncScopeDialog` 摘要与“仅保留当前筛选结果（N）”、`primaryLabelFor` | test/manual/请求体验证 | E1（筛选内/外已选统计、收窄请求构造单测）、E6（1280/390 实际入口状态、焦点、请求体拦截、实际任务仅 1 项） | PASS |

#### 验证证据

- E1：`pnpm check` 退出码 0。shared 7/7 文件、24/24 测试；server 32/32 文件、255 通过 + 2 跳过；desktop 5/5 文件、21/21；web 3/3 文件、15/15（新增筛选/选择纯函数测试）；ops 18、package-windows 5、package-electron 6；Biome 0 error（213 条存量 warning）。
- E2：`pnpm build` 退出码 0。首屏预算检查通过：`index-CVoRxQEM.js` 352.77 kB minified / 109.20 kB gzip；CSS `index-BBLjFg8U.css` 110.50 kB。
- E3：实际入口 `http://127.0.0.1:8765/`（服务 PID 16272，健康 200，最终静态资源 `index-CVoRxQEM.js` + `index-BBLjFg8U.css`）：
  - 1280×900（过渡结束后）：概览页与账号页均显示共享同步入口（2026-12-20 收口为单一“选择同步范围…”按钮，默认全选所有 live 账号）；弹层 1040×760（x=115,y=70），页面 scrollWidth=1270；正文独立滚动、页脚可见；25 行 live 账号（Mock 未出现），`table-scroll` clientW=scrollW=994。
  - 表格列宽：默认 `44 + 200/130/120/100/196/180 + filler 24`，各 `th` 实测等于默认值（误差 ≤1px），表头 `.th-label` 与 `.col-resizer` 重叠量均为 0；所有单元格后代元素矩形均在所属 `<td>` 内容边界内（issues=[]），长账号标签/ID 省略并保留 `title`，上次同步列显示相对+精确时间并保留完整 `title`。
  - 最小列宽（Resizer Home）：`180/130/108/96/140/160`，表头与把手仍无重叠、无单元格越界；最坏徽标实测 `OpenProvider` 103px ≤ 内容宽 106px、认证失败状态 72px ≤ 84px、“将跳过 · 认证失败阻断” 119px ≤ 136px。
  - 列宽交互：键盘 ArrowRight 调整账号列 200→208 仅该列变化；拖动注册商把手 +40px 后 130→170 仅该列变化、填充列吸收；`localStorage["sync-scope-dialog:accounts"]` 持久化；Enter 逐列恢复默认并保存默认值；重开保持。
  - 筛选与选择：搜索 `qinsh` 得 13/25 且已选仍 25；清空已选后点击“全选当前结果（13）”得 13/25，按钮变“取消当前结果（13）”；注册商=Spaceship、跳过预览=预计跳过得 13+23 组合结果（AND）；强制开关开启时跳过预览筛选项显示“将强制”，23 个“将强制”标签、风险 `.callout` 出现且预计跳过说明隐藏；仅当前筛选结果被表头 checkbox 移除时已选从 23 降到 10，重置筛选后恢复 25 行且摘要仍 10/25、表头 `indeterminate=true`；账号状态=认证失败时出现空态“没有符合筛选条件的账号”+“重置筛选”，已选保留且提交仍可用；清空后无选择主操作禁用并提示“请选择至少一个账号。”
  - 实际提交（阈值临时 1440 后已恢复为 5）：注册商筛选 Hostinger + 全选当前结果发送 `{"providerIds":["hostinger"],"force":false}`，202 `force:false, skipFreshMinutes:1440, total:1, skipped:1 (fresh)`；搜索 Ab002 + 全选当前结果发送 `{"accountIds":["7af73d14-da15-40da-a902-cf1446b1aa66"],"force":false}`，202 同规则仅 1 项 skipped fresh；面板按注册商/账号与规则说明一致。
  - 1280 与 390 无害路径（threshold 5）确认默认表格与筛选正常；390×844：弹层全屏，筛选工具条换行（搜索整行、两列下拉+跳过预览整行、标签完整），摘要/操作换行，表格仅在 `.table-scroll` 内横向滚动（clientW=356 / scrollW=970，滚动到 260 生效），页面 scrollWidth=390，页脚可见；Esc 关闭后焦点回到 `.split-btn-toggle`（“更多同步方式”）。
  - 控制台 0 错误；服务端 `server-reconcile.err.log` 0 字节，实际入口日志无 4xx/5xx 与 level 50/60；设置恢复 `sync.skipFreshMinutes=5`。（上述 2026-12-16 走查记录中的“关闭后焦点回到 `.split-btn-toggle`”已在 2026-12-20 整改后改为回到单一“选择同步范围…”按钮。）
  - 截图：`C:\Users\Administrator\AppData\Local\Temp\opencode\sync-scope-verify\` 下 `table-dialog-final-1280.png`、`table-fresh-1280.png`、`table-force-1280.png`、`table-filter-1280.png`、`table-empty-filter-1280.png`、`table-dialog-390.png`、`table-dialog-390-scroll.png`、`table-dialog-390-bottom.png`。
- E4：隔离环境 `http://127.0.0.1:8799/`（临时数据目录 + 本地 Spaceship 桩，不访问真实注册商、不触碰实际数据；在当前表格构建重验）：
  - 强制失败与重试：搜索 Iso Two + 全选当前结果 + 强制开启后提交 `{"accountIds":["d3f10fc5-1c3b-423c-943c-dc2e15c646fc"],"force":true}`；桩 key2 返回 401，面板“强制同步失败 成功 0 · 失败 1 · 共 1 个账号”，toast“强制同步失败…”，保留“重试失败项（1）”；清除桩失败后点击重试发送同一 `accountIds`/`force:true`，面板“强制同步完成 成功 1 · 共 1 个账号”。
  - 冲突保留：搜索 Iso One + 已选 1/2 + 强制勾选，后台任务运行时提交返回 409，弹层保持打开且搜索值仍为 `Iso One`、筛选 1/2、已选 1/2、强制勾选保持，显示“无法开始同步 已有同步任务正在进行，请等待完成或先取消。”；取消后台任务后表格弹层关闭，后台任务面板显示“强制同步已取消 已取消 2 个账号”。
  - 强制标签/选项：当前表格阈值 1440 预览 2 项“将跳过 · 近期已同步”；强制开启后行内“将强制”、筛选选项“将强制”、风险说明与按钮“强制同步 1 个账号”一致。
- E5：完整走查记录与命令结果见 `C:\Users\Administrator\AppData\Local\Temp\opencode\sync-scope-verify\verification-summary.md`；文档同步更新 `README.md`、`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/api-contract.md`、`docs/design/sync-runs-and-account-domains.md`、`docs/specs/README.md`、本规格与 [设计说明](../design/sync-scope-selection.md)。
- E6（2026-12-25 作用域修复）：`summarizeSyncScopeFilteredSelection` 单测与 `pnpm --filter @domain-dashboard/web test` 通过（124 测试）；实际入口 `http://127.0.0.1:8765/`（构建 `my29zy0n-138afnl9`，mode=lan/port=8765/authMode=password）验证：Hostinger 筛选 1/47 时摘要显示筛选内 1/筛选外 46 与“仅保留当前筛选结果（1）”；点击后已选 1/47、主按钮“刷新筛选出的 1 个账号”、焦点到主按钮；强制开启后主按钮“强制同步筛选出的 1 个账号”；主世界拦截请求体为 `{"providerIds":["hostinger"],"force":false}` 与 `{"providerIds":["hostinger"],"force":true}`，409 保持弹层与选择；收窄后只读同步任务 `6b841e51-7f5c-4ed2-8970-1706b082f0bd` 仅含 1 个 Hostinger 账号 `Chenzhan1111` 并成功刷新 26 个域名；390 宽度操作按钮换行且无页面横向溢出；控制台 0 错误。完整记录与截图：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sync-scope-fix/verification-summary.md`、`08-dialog-filtered-1280.png`、`09-dialog-narrowed-1280.png`、`07-dialog-390-filtered.png`、`03-result-scoped-1280.png`。

### 规格变更记录

- 2026-12-16：创建规格。用户确认范围层级为“注册商 + 指定账号”，入口同时覆盖概览页与账号页；跳过规则默认沿用，并提供强制同步开关。同日用户确认按设计进入实现。
- 2026-12-16：实现完成并验证；`Dialog` 宽度样式调整为 CSS 变量以便窄屏全屏规则生效；记录 E1–E5 证据并标记 AC-01 至 AC-08 通过。
- 2026-12-16：用户反馈分组列表查找效率不足，确认将弹层替换为可筛选表格（搜索账号标签/ID、注册商、账号状态、跳过预览四类 AND 筛选；不保留双视图），跨筛选保留已选；新增 AC-09，更新 AC-02/AC-07/AC-08、T-02/T-03/T-04 与 E1–E5；当前构建重走查后标记 AC-01 至 AC-09 通过。
- 2026-12-19：用户确认由 [SPEC-0015](0015-account-sync-filters-bulk.md) 增强范围弹层；原跳过预览的“预计跳过/不会跳过”二选一筛选改为按原跳过原因(不会跳过/手动跳过/认证失败阻断/近期已同步)筛选，强制模式显示 `将强制 · 原因` 并增加原跳过规则分类计数，新增六列表头排序与仅看已选/筛选外已选计数；`POST /sync-runs` 请求构造、默认全选、跨筛选保留选择与提交语义保持不变，AC-09 中与上述冲突的筛选/强制显示约定以 SPEC-0015 为准。
- 2026-12-20：按设计规则调整页头同步入口：由单选项 Split Button 最终收口为单一“选择同步范围…”按钮（弹层默认全选所有 live 账号，直接确认即全量刷新，不再单独提供“全量刷新”按钮）；AC-01 与用户入口描述同步更新，接口与弹层行为不变。
- 2026-12-25：用户反馈范围弹层“筛选要拉取的账号名单后仍显示同步所有账号”。根因是筛选只影响可见行、默认全选仍覆盖全部，且原 AC/验证把“筛选后仍 25/25”记 PASS；按新作用域门禁新增 AC-10 并修复：筛选时摘要显示筛选内/筛选外已选数量与“仅保留当前筛选结果（N）”，点击收窄选择、更新主按钮并聚焦，收窄后请求只包含筛选结果并保留默认全选直接全量刷新与跨筛选已选语义。证据见 E6。
