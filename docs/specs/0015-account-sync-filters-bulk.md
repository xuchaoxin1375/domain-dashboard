## SPEC-0015：账号筛选与批量同步操作

- 状态：Implemented（2026-12-19 用户确认按 P0 实现；AC-01–AC-14 已验证；实际入口执行本地可逆操作与只读走查，真实批量刷新在隔离桩环境验证，不执行真实 NS 写入；2026-12-25 同步范围弹层新增分页由 [SPEC-0006](0006-sync-scope-selection.md) AC-12 扩展：表头 checkbox 仅当前页、摘要按钮保持当前筛选结果跨页）
- 日期：2026-12-19
- 关联：[设计说明](../design/account-sync-filters-bulk.md)、[表格筛选与批量操作差距清单与方案](../design/table-filter-bulk-gap-inventory.md)、[SPEC-0006：按注册商与指定账号刷新域名](0006-sync-scope-selection.md)、[按注册商与指定账号刷新域名设计](../design/sync-scope-selection.md)、[账号同步任务与账号域名入口设计](../design/sync-runs-and-account-domains.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：补齐账号页的筛选维度、行选择与同步相关批量操作，增强同步范围弹层的筛选/排序与强制风险说明，并为同步结果面板的账号明细增加查找能力；批量跳过/恢复全量刷新通过一次性服务端事务接口完成。
- 用户/角色：本地单用户域名管理员，在同一实例管理多个真实与 Mock 账号，需要按条件定位账号、一次刷新一批账号、批量调整全量刷新跳过状态，并在同步范围弹层和结果面板中核对账号。
- 成功结果：
  - 账号页可按搜索、注册商、账号类型、权限模式、账号状态与全量刷新规则组合筛选，生效条件以 chips 展示并写入 URL；状态列与筛选口径一致。
  - 账号页可勾选当前页或全选当前筛选结果，在停靠在吸底分页表尾上方的批量条中执行“刷新所选”“强制刷新所选”(二次确认)、“跳过全量刷新”“恢复全量刷新”与“清除选择”（2026-12-23 起批量条由页面级固定改为 `.table-card` 内 sticky，位于分页表尾前）；Mock 账号、运行中任务与失败路径有明确说明且不丢状态。
  - 同步范围弹层可按原跳过原因筛选、排序、仅看已选；强制模式显示原跳过原因与分类计数，提交请求语义不变；2026-12-25 起筛选即收窄范围，按 SPEC-0006 AC-10 执行。
  - 同步结果面板可按标签/ID 搜索、按执行状态筛选账号明细，聚合重试目标不变。
  - 批量设置全量刷新跳过状态由 `POST /api/v1/accounts/sync-paused` 原子完成，失败不产生部分更新。

### 范围

- 包含：
  - 账号页 [AccountsPage.tsx](../../apps/web/src/pages/AccountsPage.tsx)：工具栏筛选面板、5 类条件与 URL 参数的解析/校验/写入、生效 chips、清除筛选、`AccountStatusBadge` 状态列对齐；44px 粘性选择列、表头三态 checkbox、工具栏“全选当前筛选/取消当前筛选选择”按钮、底部批量条与副文本、跨分页/筛选保留选择与清理失效选择、“刷新所选（N）”主按钮与贴合警示图标次按钮“强制刷新所选…”、强制刷新确认 Dialog、跳过/恢复全量刷新调用与缓存合并。
  - 同步范围弹层 [SyncScopeDialog.tsx](../../apps/web/src/components/SyncScopeDialog.tsx) 与 [sync-scope.ts](../../apps/web/src/lib/sync-scope.ts)：跳过原因筛选、按列排序、仅看已选、强制风险分类计数；筛选即收窄范围与筛选内选择/请求按 [SPEC-0006](0006-sync-scope-selection.md) AC-10/AC-12；保持现有表头三态（当前页）、全选当前结果（仅未全选时）、清空已选、空态、列宽与请求构造；底部分页由 [SPEC-0006](0006-sync-scope-selection.md) AC-12 扩展。
  - 同步结果面板 [SyncRunPanel.tsx](../../apps/web/src/components/SyncRunPanel.tsx)：全部账号明细的搜索、执行状态筛选与计数、筛选无结果空态、切换任务重置。
  - 共享 schema 与账号批量接口：`POST /api/v1/accounts/sync-paused` 请求/响应 schema、服务端路由与事务更新、客户端 API 与 mutation hook。
  - 受影响单元测试、服务端测试、实际入口走查与文档同步。
- 不包含：
  - 批量测试连接、批量移除账号、批量切换只读/可写、批量编辑标签或凭据；这些动作另立规格。
  - 其他表格的 P1/P2 项(域名表跨页全选、WHOIS 所选导出、配置同步差异筛选、批次页筛选/协议收口、账单与设置预览查找)。
  - 同步范围弹层的列显隐、列顺序或列拖动；账号表服务端分页/筛选；选择/筛选/强制开关持久化到浏览器存储。
  - 数据库迁移、同步任务调度/lane/并发/节流/429/单飞/内存任务存储改动；`POST /sync-runs` 字段与既有语义改动；单账号行内“同步”或单行“跳过全量”语义改动。
  - 域名列表、统计、导出、WHOIS、NS 变更、账号导入与设置页行为改动。
- 支持范围：沿用现有 Windows/Linux/macOS Web 与 Electron 桌面共享前端、现有认证/局域网模式与浏览器支持；账号规模沿用现有客户端列表，批量接口 `accountIds` 上限沿用同步契约的 200 个 ID。

### 约束与正确结果依据

- 数据不变量：
  - 账号显示状态统一由 `resolveDomainAccountDisplayStatus(account.status, account.lastErrorCode === "PROVIDER_AUTH")` 决定；筛选选项为 `normal`/`auth_failed`/`error`/`unknown`，对应标签取 `DOMAIN_ACCOUNT_STATUS_LABELS`。
  - 全量刷新筛选与跳过预览统一调用 `accountSkipPreview(account, skipFreshMinutes)`，规则顺序保持 `syncPaused` → `PROVIDER_AUTH` → 新鲜度阈值；`fresh` 仅在阈值大于 0 时可能匹配。
  - 选择集合只包含当前存在的账号 ID；列表刷新后移除不存在 ID；范围弹层按 SPEC-0006 AC-10 筛选收窄后仅保留当前筛选结果内选择，分页保留当前结果内选择；Mock 账号不进入同步刷新请求或批量跳过/恢复请求。
  - 批量刷新请求遵守现有 `SyncScope` 构造：完整选中的注册商进入 `providerIds`，部分账号进入 `accountIds`，始终显式发送 `force`；强制确认后的请求以冻结快照的 `accountIds` 与 `force: true` 发送。
  - 批量跳过/恢复接口必须原子校验并更新：`paused=true` 只设置 `syncPaused=true` 与 `updatedAt`；`paused=false` 设置 `syncPaused=false` 并清空 `lastErrorCode`/`lastErrorMessage`/`lastErrorAt`，不改变 `status`、`lastCheckedAt`、凭据、域名或配置 CSV；任何 ID 不存在或非 live 都不产生修改。
  - 同步范围弹层请求构造、选择语义、强制开关与 `POST /sync-runs` 契约保持 SPEC-0006 不变；本次只增强展示筛选、排序与风险计数；分页展示与切换规则按 SPEC-0006 AC-12。
  - 同步结果面板的明细筛选只影响展示，不影响任务快照、聚合重试/刷新跳过项目标。
- 错误与恢复：
  - 批量刷新启动失败(409/422/网络)保留选择、筛选与批量条并显示可行动错误；强制确认取消不发送请求，确认失败保留弹窗与错误；成功启动后清空选择并由同步面板接管进度。
  - 批量跳过/恢复失败保留原状态、选择与筛选并显示错误；成功后以服务端 `updated` 合并账号缓存，不整表重拉域名/统计。
  - 筛选面板取消不应用草稿；空态与 chips 可清除筛选；设置读取失败或未返回时阈值按 0 处理且不阻塞账号页。
  - 同步范围弹层启动失败保留搜索、筛选、选择、强制开关与错误；仅看已选无匹配时保留已选并提供恢复入口；同步面板明细无匹配时提供清除筛选。
- 质量目标：
  - 5 类筛选与选择/批量状态更新无明显卡顿；账号列表沿用现有客户端计算；批量接口单事务；不改动同步任务调度与首屏 JS 预算明显增长(复用现有表格与工具条原语，仅增量组件逻辑)。
  - 表格视觉与交互按 [前端表格设计与开发规范](../design/frontend-table-design.md) 量测：默认/最小列宽下表头文案与把手重叠为 0、单元格子元素不越界、列宽拖动/键盘/恢复/刷新持久化、粘性列背景不透明、列顺序拖动不误触。
- 正确结果依据：
  - 用户 2026-12-19 反馈“表格化数据的筛选器以及批量操作不完善，例如账号同步相关”，并确认关注账号页批量操作、账号筛选维度、同步范围弹层与多个表格缺口，要求先出差距清单与方案及账号同步设计/spec。
  - 现有 [SPEC-0006](0006-sync-scope-selection.md)、[账号同步任务与账号域名入口设计](../design/sync-runs-and-account-domains.md)、[API 契约](../design/api-contract.md) 的跳过规则、请求范围语义与失败语义。
  - [DESIGN.md](../../DESIGN.md) 的表格、弹窗、批量条、无障碍与文案规则；[账号筛选与批量同步操作设计](../design/account-sync-filters-bulk.md) 的交互与接口决策。

### 验收条件

- AC-01 [MUST]：Given 账号页已加载账号，When 点击“筛选”并修改注册商/账号类型/权限模式/账号状态/全量刷新任一项后点击“应用筛选”，Then 筛选写入 URL 查询参数、重置页码到 1、生效条件以 `.chip` 展示并可单项移除或“清除全部”；点击“取消”或关闭面板不应用草稿；刷新或返回 URL 后筛选与结果一致；旧/未知参数被忽略而不导致空表异常；搜索仍为 250ms 防抖写入 `q` 并保留清空按钮。
- AC-02 [MUST]：Given 账号列表包含不同注册商、真实/Mock、只读/可写、正常/认证失败/需要处理/未检查与不同跳过原因的账号，When 使用各筛选条件(含组合 AND)，Then 匹配结果与口径一致：搜索匹配标签/ID/注册商显示名忽略大小写；状态使用 `resolveDomainAccountDisplayStatus` 口径且提供认证失败选项；跳过规则使用 `accountSkipPreview` 且阈值 0 时“近期已同步”不可匹配/禁用并说明；工具栏计数与结果一致；无匹配时显示空态并可清除筛选；状态列在非测试/排队状态下显示与筛选一致的 `AccountStatusBadge` 文案。
- AC-03 [MUST]：Given 账号页存在多页账号，When 使用表头 checkbox、行 checkbox、工具栏“全选当前筛选(N)/取消当前筛选选择(N)”与分页/排序/筛选变化，Then 表头三态 checkbox 只管理当前页(全选/取消/indeterminate 正确)；工具栏按钮只影响当前筛选结果且文案随全选状态切换；已选跨分页、排序、搜索与筛选保留；当前筛选外的已选数量在批量条副文本显示；被移除/不存在的账号 ID 自动清理；刷新页面或“清除选择”后清空。
- AC-04 [MUST]：Given 已选择至少一个账号，When 查看批量条与禁用场景，Then 批量条停靠在吸底分页表尾上方（表卡片内 sticky；长表/短表/滚动到底部与表尾不重叠），不推动行、不遮挡最后一行，显示已选总数与筛选外已选/Mock 不参与/任务进行中等副文本；所选全部为 Mock 或同步任务运行中/启动中时“刷新所选…”“跳过全量刷新”“恢复全量刷新”禁用并显示可见原因；真实与 Mock 混合时匹配文案显示 Mock 数量且刷新/跳过/恢复只作用于真实账号；“清除选择”始终可用；所有控件有可访问名且键盘可达。
- AC-05 [MUST]：Given 已选真实账号且无运行中同步任务，When 点击“刷新所选(N)”，Then 前端以所选真实账号构造 `POST /api/v1/sync-runs` 请求(完整选中的注册商以 `providerIds`、部分选中账号以 `accountIds` 表达，显式 `force:false`；不含 Mock)，成功启动后清空选择并显示同步面板与顶栏进度；启动失败(409/422/网络)保留筛选、选择与批量条并显示可行动错误，不伪造进度。
- AC-06 [MUST]：Given 已选真实账号且无运行中同步任务，When 点击批量条“刷新所选（N）”旁贴合的警示图标次按钮“强制刷新所选…”并操作确认弹窗，Then 弹窗显示所选真实账号数、按手动跳过/认证失败阻断/近期已同步/无跳过规则的分类计数与风险说明，默认焦点在安全选项“取消”；取消不发送请求并保留选择；确认后以冻结目标快照的 `accountIds` 与 `force:true` 启动请求，提交中防重入；失败保留弹窗错误与选择，成功后清空选择并关闭弹窗。
- AC-07 [MUST]：Given 已选真实账号且无运行中同步任务，When 点击“跳过全量刷新(N)”或“恢复全量刷新(N)”，Then 分别以所选真实账号 ID 与 `paused:true/false` 调用 `POST /api/v1/accounts/sync-paused`；成功以响应 `updated` 合并账号缓存与列表状态、保留选择与筛选并给出成功提示(“跳过”不改写错误字段，“恢复”清空认证失败阻断字段且不改变 `status`)；失败保留原状态、选择与筛选并显示错误；请求进行中禁用按钮防重入；含 Mock 时不向服务端发送 Mock ID。
- AC-08 [MUST]：Given 调用 `POST /api/v1/accounts/sync-paused`，When 请求体与账号状态满足以下边界，Then 行为符合契约：合法 1–200 个 live 账号 ID(重复按首次去重)在单事务更新并返回与去重后请求顺序一致的完整 `AccountSummary[]`、不含凭据且幂等；空数组/超过 200/非字符串/缺少或非布尔 `paused` 返回 `400 VALIDATION_ERROR`；任一 ID 不存在返回 `404 NOT_FOUND`；任一账号非 live 返回 `422 INVALID_ACCOUNT`；后两类错误不修改任何账号；认证/CSRF 与既有写接口一致；日志不包含凭据。
- AC-09 [MUST]：Given 打开同步范围弹层且存在不同跳过规则的 live 账号，When 使用 Cloudflare 完整版条件筛选（账号/注册商/账号状态/跳过预览，字段/操作符/值，AND/OR，草稿/应用，chips 编辑/移除/清除）与“仅看已选(N)/显示全部”切换，Then 工具栏搜索与条件层按 AND 过滤；条件层枚举显式选择、跳过规则按 `accountSkipPreview` 原始判定且与强制开关无关，阈值 0 时“近期已同步”不匹配任何账号并在面板显示可见说明（强制关闭显示 `将跳过 · 原因`/`不会跳过`，强制开启显示 `将强制 · 原因`/`不会跳过`）；摘要显示已选/总数、域名数与当前筛选范围/已选数量；搜索或条件生效时操作范围直接收窄为当前筛选结果并默认全选，筛选外账号不参与请求；“全选当前结果”（仅未全选时显示）、清空已选、表头三态（仅当前页）、chips 行“清除全部”（清搜索与条件并恢复默认全选）、面板“清除全部”（只清条件并收窄到剩余搜索范围、保持打开）与空态“清除全部筛选”行为正确；未选定任何筛选条件时默认全选；分页展示与切换按 SPEC-0006 AC-12，不改变请求范围。
- AC-10 [MUST]：Given 同步范围弹层显示 live 账号表，When 点击账号/注册商/账号状态/本地域名/上次同步/跳过预览表头排序，Then 默认按注册商升序(与现有服务端顺序一致、标签与 ID 兜底)；同一列再次点击在升序/降序间切换并设置 `aria-sort`；排序稳定且不改变已选、筛选、强制开关或提交请求；列宽拖动/键盘/恢复/持久化仍只影响目标列，排序按钮与列宽把手命中区不重叠；关闭重开恢复默认排序。
- AC-11 [MUST]：Given 同步范围弹层的强制开关从关闭切到开启或反向切换，When 提交范围请求，Then 请求构造与 SPEC-0006 一致(完整选中注册商 → `providerIds`、部分账号 → `accountIds`、始终显式 `force`)；强制风险说明显示所选账号原跳过规则分类计数；非强制跳过摘要/计数与既有语义一致；启动失败保留筛选、选择、排序与开关并显示错误，成功关闭弹层；筛选即收窄范围后表头只影响当前页，摘要“全选当前结果”在当前筛选结果内跨页工作。
- AC-12 [MUST]：Given 同步任务运行中或已结束，When 展开“全部账号与执行明细”并使用搜索与状态下拉(全部/失败/跳过/成功/取消/等待或进行中，带计数)，Then 明细按标签/ID/注册商显示名与状态分类过滤，显示 X/Y 数量；无匹配时显示提示与清除筛选；状态计数随任务快照更新；切换 `run.id` 时筛选重置；顶部“重试失败项(N)”“刷新跳过项(N)”仍作用于全部对应项且文案/行为不变。
- AC-13 [MUST]：Given 在 1280 与更宽视口查看账号页与同步范围弹层，When 进行表格量测、交互与无障碍检查，Then 接入选择列后 `<th>` 渲染宽度与默认/持久化值一致(误差 ≤1px)、容器更宽由填充列吸收、表头文案与列宽把手矩形重叠为 0；默认与最小列宽下单元格子元素不越过单元格边界、长标签/ID 省略并保留 `title`；列宽拖动/键盘(方向键 8px、Shift 32px、Home/End、Enter/双击恢复、Esc 取消)只改目标列且刷新保持；列顺序拖动只改数据列，选择/操作/填充列不参与；`.col-check`/`.col-actions` 粘性背景不透明并跟随 hover/selected；筛选面板、chips、选择列、批量条、确认弹窗、范围弹层排序、分页、每页条数与仅看已选均可键盘操作、焦点可见、关闭回焦；页面无横向溢出，窄视口下批量条与工具条可换行且不遮挡主要操作；控制台无错误。
- AC-14 [MUST]：Given 实现与文档更新完成，When 运行 `pnpm check` 与 `pnpm build` 并在实际入口 `http://127.0.0.1:8765/` 重启加载最新构建，Then 类型检查、lint、shared/server/desktop/web/脚本测试与首屏预算通过；实际走查覆盖账号筛选/清除/URL 还原、跨页选择与批量条状态、跳过/恢复全量刷新(可逆操作)、强制确认取消与失败保留、范围弹层原因筛选/排序/仅看已选/风险计数、同步结果面板筛选；真实批量刷新仅在用户确认目标账号后执行或使用隔离环境验证请求构造，不执行真实 NS 写入；服务端日志无新增异常；`README.md`、`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/sync-scope-selection.md`、`docs/design/frontend-table-design.md`(如登记参考实现)、`apps/web/src/components/table/README.md`(如需)与本规格/设计说明同步更新。

### 风险与恢复边界

- 影响面：`packages/shared` schema；`apps/server` 账号路由、repository 更新辅助与测试；`apps/web` 账号页、同步范围弹层、同步结果面板、同步范围/账号筛选纯函数与测试、客户端 API/mutation；样式仅在复用现有类不足时少量增量；项目文档。
- 风险等级：L2(跨前后端接口与批量本地状态变更；批量刷新会按用户动作触发真实注册商只读同步，强制入口可能重复请求认证失败账号；通过默认非强制、强制确认、事务接口与原子校验收敛；不涉及数据库结构变更、NS 写入或外部写操作)。
- 恢复边界：无数据库迁移与账号数据删除；批量跳过/恢复可通过同接口反向操作；强制确认取消无副作用；同步任务仍只存内存，重启丢弃未完成任务；前端回退后原单账号操作与范围弹层基础路径继续可用，服务端新增路由为增量不影响旧调用方。

### 设计说明

见 [账号筛选与批量同步操作设计](../design/account-sync-filters-bulk.md)，内含账号筛选口径、选择与批量条规则、批量刷新/强制确认/跳过恢复语义、同步范围弹层与结果面板增强、批量接口契约、复用与表格门禁清单、状态矩阵、机制图、替代方案与验证计划。

### 任务

- T-01：实现批量切换全量刷新跳过状态的服务端接口与共享契约
  - AC：AC-08
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts`(及导出/测试)、`apps/server/src/routes/accounts.ts`、账号 repository 辅助、服务端测试、`docs/design/api-contract.md`
  - 完成：`POST /api/v1/accounts/sync-paused` 校验、事务更新、响应与错误码符合契约；单元与接口测试覆盖成功/边界/原子性/恢复清空错误字段；文档登记
  - 验证：`pnpm check`；shared/server 测试；API 文档对照
  - 证据：E1、E2、E3、E4(见下方验证证据)
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现账号页筛选面板、URL 状态与状态列口径统一
  - AC：AC-01、AC-02
  - 依赖：无
  - 范围：`apps/web/src/pages/AccountsPage.tsx`、账号筛选纯逻辑辅助/单测；复用 `useSettings`、`accountSkipPreview`、`AccountStatusBadge`、`.filter-panel`/`.chips-row` 原语
  - 完成：五类筛选口径、草稿/应用/取消、chips、清除全部、URL 持久化与空态完成；状态列与筛选一致；纯函数测试覆盖组合与边界
  - 验证：web 单测；实际入口筛选/URL/空态走查
  - 证据：E1、E3(见下方验证证据)
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：实现账号页选择列、批量条与同步批量动作
  - AC：AC-03、AC-04、AC-05、AC-06、AC-07、AC-13
  - 依赖：T-01、T-02
  - 范围：`AccountsPage.tsx`、客户端 API/mutation、强制确认 Dialog、选择/批量辅助与测试；不新增近似表格或一次性表格 CSS
  - 完成：44px 粘性选择列与三态表头、全选当前筛选、跨页保留与清理、批量条副文本与禁用原因、刷新所选(遵守规则)、强制确认冻结请求、跳过/恢复合并缓存；表格协议量测通过
  - 验证：web 单测；`pnpm check`/`pnpm build`；实际入口 1280 与更宽/窄视口走查与表格量测；强制确认取消/失败恢复；批量设置可逆操作
  - 证据：E1、E2、E3、E4、E5(见下方验证证据)
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：增强同步范围弹层的原因筛选、排序、仅看已选与风险计数
  - AC：AC-09、AC-10、AC-11、AC-13
  - 依赖：无
  - 范围：`SyncScopeDialog.tsx`、`apps/web/src/lib/sync-scope.ts` 与测试；保持 `SYNC_SCOPE_COLUMNS`/列宽与请求构造不变
  - 完成：跳过原因筛选与强制文案、仅看已选、筛选外已选数量、六列排序与 aria-sort、风险分类计数、默认排序与既有选择/提交语义回归
  - 验证：web 单测(筛选/强制/排序/计数)；实际入口范围弹层走查与列宽/键盘量测；请求构造回归
  - 证据：E1、E3、E4(见下方验证证据)
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：为同步结果面板账号明细增加筛选
  - AC：AC-12
  - 依赖：无
  - 范围：`SyncRunPanel.tsx`、`apps/web/src/lib/sync-runs.ts` 与测试；复用 `.toolbar`/`.search-field`/`.select`
  - 完成：标签/ID/注册商搜索、六类状态筛选与计数、空态清除、切换任务重置；聚合按钮目标不变
  - 验证：web 单测；实际入口活动/终态面板走查
  - 证据：E1、E4(见下方验证证据)
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-06：文档同步、全量门禁与实际入口验收证据
  - AC：AC-13、AC-14
  - 依赖：T-01、T-02、T-03、T-04、T-05
  - 范围：`README.md`、`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/sync-scope-selection.md`、`docs/design/frontend-table-design.md`、`docs/specs/README.md` 与本规格/设计说明、`apps/web/src/components/table/README.md`(如需)
  - 完成：文档与新行为一致(含 SPEC-0006 跳过预览/强制显示被修订处)；`pnpm check`、`pnpm build` 通过；实际入口走查、截图/量测/日志证据齐全并回写 AC 状态；未执行项如实记录
  - 验证：`pnpm check`、`pnpm build`、实际入口 `http://127.0.0.1:8765/` 走查、控制台与服务端日志检查、表格量测记录
  - 证据：E1、E2、E3、E4、E5(见下方验证证据)
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认的账号筛选缺口；Cloudflare 工具栏与筛选面板规则；`AccountsPage` URL 查询现状 | `AccountsPage.tsx`、[account-filters.ts](../../apps/web/src/lib/account-filters.ts) | test/manual | E1(account-filters 解析/无效参数/AND 单测)、E3(筛选面板、取消不应用、应用写入 URL 与 chips、空态、搜索) | PASS |
| AC-02 | `resolveDomainAccountDisplayStatus`、`accountSkipPreview`、`DOMAIN_ACCOUNT_STATUS_LABELS` 现有口径 | `AccountsPage.tsx`、`AccountStatusBadge.tsx`、筛选辅助 | test/manual | E1(显示状态与跳过规则/阈值 0 单测)、E3(注册商+正常筛选 1 行、空态、状态列徽标) | PASS |
| AC-03 | 表格操作表能力契约；`SyncScopeDialog`/`RemovedAccountsTable` 选择列参考实现 | `AccountsPage.tsx`、选择辅助、`styles.css` 既有 `.col-check` | test/manual/量测 | E1(选择切换纯函数)、E3(单行/当前页全选/全选当前筛选 35、筛选外已选 34 提示、清除选择、选择列 44px) | PASS |
| AC-04 | `DESIGN.md` 批量条、禁用原因与无障碍规则；`DomainsPage` 批量条参考实现 | `AccountsPage.tsx`、批量条复用原语 | test/manual | E3(批量条居中不遮页脚、副文本、运行中/启动/暂停中禁用与原因)、E4(仅 Mock 所选按钮禁用) | PASS |
| AC-05 | 现有 `POST /sync-runs` 与 `buildSyncScopeRequest` 语义；SPEC-0006 | `AccountsPage.tsx`、`sync-scope.ts`、`SyncRunProvider` | test/manual | E1(buildSyncScopeRequest 单测)、E3(请求体 `providerIds/force:false` 与 409 失败保留选择)、E4(真实隔离执行成功后清空选择) | PASS |
| AC-06 | 设计说明强制确认流程；Diff 确认安全焦点规则 | `AccountsPage.tsx`、`Dialog.tsx` | test/manual | E3(默认焦点取消、取消无请求、规则分类计数)、E4(确认发送 `accountIds/force:true` 并清空选择)、E3 补充(强制启动中禁用与失败保留弹窗错误) | PASS |
| AC-07 | 单账号 `PATCH /accounts/:id` 的 `syncPaused` 字段语义；设计说明批量接口契约 | `AccountsPage.tsx`、client/queries、T-01 接口 | test/manual | E3(真实账号跳过/恢复且错误字段恢复为空、toast、选择保留；暂停失败保留状态)、E1(客户端缓存合并实现) | PASS |
| AC-08 | 设计说明批量接口契约；现有 API 错误/CSRF/鉴权约定 | `packages/shared/src/schemas.ts`、`apps/server/src/routes/accounts.ts`、[account-sync-paused.test.ts](../../apps/server/test/account-sync-paused.test.ts) | test | E1(shared 4 项契约测试 + server 5 项接口测试：暂停/恢复/去重/原子校验/400/404/422/无凭据) | PASS |
| AC-09 | SPEC-0006 范围弹层选择/请求语义；用户确认的按原因筛选需求 | `SyncScopeDialog.tsx`、`sync-scope.ts` | test/manual | E1(按原因筛选/AND/无 force 计数/排序单测)、E3(宿主筛选、筛选外已选 34、清空/仅看已选/自动复位、原因选项、强制显示原因、无请求) | PASS |
| AC-10 | `DESIGN.md` 排序与列宽规则；`AccountsPage` `.th-sort` 参考实现 | `SyncScopeDialog.tsx`、`sync-scope.ts`、`table-prefs.ts` | test/manual/量测 | E1(排序与稳定 tie-break 单测)、E3(账号列升降序 aria-sort、默认注册商 asc、列宽/最小宽度/无重叠)、E4(实际排序下筛选/选择) | PASS |
| AC-11 | SPEC-0006 请求契约与强制语义；设计说明风险计数 | `SyncScopeDialog.tsx`、`sync-scope.ts` | test/manual | E1(强制模式请求构造回归/计数)、E3(风险文案“3 个认证失败阻断”、强制显示 `将强制 · 认证失败阻断`、提交 409 后筛选/排序/选择/强制状态保留)、E4(隔离环境实际范围请求) | PASS |
| AC-12 | `SyncRunPanel` 现有明细/聚合按钮结构；设计说明 | `SyncRunPanel.tsx`、`sync-runs.ts` | test/manual | E1(明细筛选/计数单测)、E4(隔离运行明细 3 条：状态选项计数、失败/跳过筛选、搜索、无匹配清除、聚合按钮不变) | PASS |
| AC-13 | `DESIGN.md`、`frontend-table-design.md` 表格量测/无障碍/响应式规则 | 账号页、范围弹层、共享表格原语 | manual/量测 | E3(1700/1440/1280 表头宽度逐项相等、文案-把手重叠 0、无越界单元格、最小宽度无截断、方向键/拖动/持久化/恢复、表头拖动只改列顺序、粘性列不透明、390 无横向溢出、键盘/焦点) | PASS |
| AC-14 | 项目交付门禁与用户授权的实际入口验证边界 | 全量检查、构建、浏览器与服务端日志、文档 | test/build/manual | E1(`pnpm check` 0；shared/server/desktop/web/ops 等测试通过)、E2(`pnpm build` 0，预算通过)、E3(实际入口走查、控制台 0 错误)、E4(隔离真实同步链路)、E5(文档同步) | PASS |

### 验证证据

- E1(测试与检查)：`pnpm check` 退出码 0(2026-12-19)。typecheck 通过；Biome 0 error(222 条存量 warning)；shared 8 文件/29 测试；server 50 文件/371 通过 + 2 跳过(新增 `account-sync-paused.test.ts` 5 项)；desktop 5 文件/21 测试；web 9 文件/39 测试(新增 `account-filters.test.ts` 2 项、`sync-runs.test.ts` 2 项，扩展 `sync-scope.test.ts` 排序/跳过原因/强制计数断言)；`pnpm test:ops` 30、`package-windows` 5、`package-electron` 6 全部通过。
- E2(构建)：`pnpm build` 退出码 0(2026-12-19)；首屏预算检查通过：`assets/index-BX7eiHHc.js` 360.88 kB minified / 111.66 kB gzip；CSS `assets/index-qJYTnqs6.css` 116.72 kB / 20.46 kB gzip。
- E3(实际入口 `http://127.0.0.1:8765/`，最新构建重启后 `buildChanged=false`；验证期间临时以 `--no-lan` 仅回环免密启动，完成后已恢复原 `--lan --port 8765` 模式，`ops status` 显示 `running:true`、`mode:lan`、`authMode:password`、`buildChanged:false`；真实数据 35 个 live 账号，未删除/未修改注册商侧数据)：
  - 筛选与状态：筛选面板 5 字段与草稿/取消/应用正常；Hostinger + 正常得到 1 行与 chips `注册商：Hostinger`/`状态：正常`，URL `?provider=hostinger&status=normal&page=1`；Hostinger + 认证失败显示无匹配空态与清除筛选；搜索 `zqy` 得 1 行与搜索 chip；面板动画结束后截图确认白底阴影与页面无横向溢出。
  - 选择与批量条：单行选中 `已选 1 个账号`；全选当前筛选 35 后按钮变“取消当前筛选选择（35）”；筛选 Hostinger 后显示 `其中 34 个不在当前筛选结果`；表头 checkbox 只选当前页 10；清除选择后批量条消失；1440 视口批量条过渡结束后居中(rect x=533..1155)，选中行 `.col-check`/`.col-actions` 背景 `rgb(236, 238, 240)` 不透明。
  - 批量刷新与失败：拦截 `POST /sync-runs` 返回 409 时请求体为 `{"providerIds":["hostinger"],"force":false}`，错误显示“批量操作未完成/已有同步任务正在进行…”并保留 1 个选择；请求挂起时批量条副文本“正在启动同步任务，请稍候”，除“清除选择”外按钮全部禁用；强制确认弹窗默认焦点“取消”、显示分类计数、取消无请求；强制请求挂起时按钮“启动中…”禁用，失败后弹窗保持并显示“无法开始强制同步”与错误，取消后选择保留。
  - 批量跳过/恢复：对 Hostinger 健康账号执行“跳过全量刷新（1）”后 API 状态 `syncPaused=true`、错误字段不变，toast“已跳过全量刷新”；执行“恢复全量刷新（1）”后 `syncPaused=false`、`lastErrorCode/lastErrorMessage=null`、状态仍 `connected`，toast“已恢复全量刷新”；请求挂起时副文本“正在更新全量刷新设置，请稍候”且按钮禁用；中止后保留原状态与选择并显示错误；测试结束状态已恢复。
  - 范围弹层提交失败与运行中状态：拦截 `/sync-runs/current` 返回运行中任务时，同步面板显示进度且批量条副文本为“同步任务进行中，完成后可批量操作”，除“清除选择”外按钮（含“刷新所选”“强制刷新所选…”）禁用；范围弹层选择注册商 Hostinger、账号升序、强制开启后提交返回 409，弹层保持打开并显示“无法开始同步/已有同步任务正在进行…”，筛选 1/35、已选 35/35、升序与强制勾选全部保留。
  - 表格量测：1700/1440/1280 下账号表 `<th>` 宽度为 44/200/130/90/120/100/196/112/280(与默认值误差 0)，所有表头文案 `scrollWidth == clientWidth` 且与把手重叠面积 0，无越界单元格；1280 页面 `scrollWidth=clientWidth=1280`，仅 `.table-scroll` 内部横滚(client 966 / scroll 1272)；全部列按 Home 到最小宽度(180/120/84/108/96/112/108)仍无截断/重叠/越界；方向键 ArrowRight 使账号列 +8 且仅该列变化，刷新后保持，Enter 恢复；拖动注册商把手 +40 仅该列变化(+40)；拖动表头“账号”到“注册商”后列顺序变化，`col-check` 仍为首列、`col-actions` 仍为末列，显示选项“恢复默认列顺序”恢复原顺序；范围弹层默认列宽 `44/200/130/120/124/196/180` 文案无截断、重叠 0，Home 最小列宽 `180/130/108/116/140/160` 仍通过且单元格无越界。
  - 范围弹层：1440 打开为 1040×760；默认 `已选 35 / 35 个账号`、六列表头默认注册商 `aria-sort=ascending`；注册商筛选 Hostinger 得 1/35 并显示“当前筛选外已选 34 个”；清空已选后选 1 行并开启仅看已选得 1 行与“显示全部”，取消勾选后自动退出仅看已选；跳过规则选项为“全部跳过规则/不会跳过/手动跳过/认证失败阻断/近期已同步”(阈值 5，均可用)；账号列升序 `Ab002` → 降序 `zqymgm9898` 且 `aria-sort` 正确；开启强制后风险说明显示“所选账号中 3 个原本会跳过：3 个认证失败阻断”，单元格显示“将强制 · 认证失败阻断”，全程无 `POST` 请求；关闭弹层(Esc/取消)后焦点回到“选择同步范围…”次按钮。
  - 窄屏 390×844：页面无横向溢出(scrollWidth=clientWidth=390)；筛选面板宽 348 位于视口内；单行选中后批量条 rect 12..378、高 124，按钮换行且全部可见；范围弹层全屏 390×844、正文无横向溢出、摘要操作与筛选工具条在视口内换行。
  - 控制台：上述正常路径 0 error；失败/挂起场景的 `409`/`ERR_FAILED` 控制台记录来自刻意拦截/中止请求，属于预期测试错误，无未捕获 pageerror。
  - 证据产物(仓库外)：`C:\Users\Administrator\AppData\Local\Temp\opencode\dd-verify\`，包括 `final-verify-result.json`、`test_filters.py`/`test_bulk.py`/`test_scope.py`/`measure_accounts.py`/`measure_min.py`/`final_verify.py`/`test_narrow.py`/`test_busy_failures.py` 及截图 `accounts-initial-1440.png`、`accounts-filter-panel-1440.png`、`accounts-filtered-hostinger-1440.png`、`accounts-bulk-one-1440.png`、`accounts-bulk-filtered-1440.png`、`accounts-force-confirm-1440.png`、`accounts-bulk-refresh-error-1440.png`、`sync-scope-initial-1440.png`、`sync-scope-only-selected-1440.png`、`sync-scope-force-1440.png`、`final-accounts-bulk-1440.png`、`final-sync-scope-1440.png`、`final-accounts-reordered-1440.png`、`accounts-390.png`、`accounts-filter-panel-390.png`、`accounts-bulk-390.png`、`sync-scope-390.png`、`final-bulk-errors-1440.png`、`test_active_scope_error.py`、`final-active-run-bulk-1440.png`、`final-scope-submit-error-1440.png`。
- E4(隔离环境 `http://127.0.0.1:8799/`，临时数据目录 + 本地 Spaceship 桩，不访问真实注册商、不触碰实际数据；验证后已停止并确认 8799/18799 无监听)：
  - 准备：创建 Alpha Live(2 域名)、Beta Live(只读且已暂停全量刷新)、Flaky Live(桩在同步时返回 401)、Mock Demo(Mock)；设置跳过阈值 0。
  - Mock 批量限制：筛选 Mock 并选中后批量条显示“已选 1 个账号 · 所选均为 Mock 账号，不参与同步操作”，“刷新所选（0）”“强制刷新所选…”“跳过全量刷新（0）”“恢复全量刷新（0）”均禁用，“清除选择”可用。
  - 普通批量刷新：筛选真实并全选 3 个账号，点击“刷新所选（3）”发送 `{"providerIds":["spaceship"],"force":false}`，成功后清空选择；任务终态 `partial`、summary `total:3,succeeded:1,failed:1,skipped:1`，条目为 Alpha Live succeeded、Beta Live skipped/paused、Flaky Live failed(unauthorized)。
  - 同步结果面板：展开“全部账号与执行明细”后状态选项为 `全部（3）`、`失败（1）`、`跳过（1）`、`成功（1）`、`已取消（0）`、`等待或进行中（0）`；筛选失败得 Flaky Live，搜索 alpha 叠加失败显示无匹配与“清除筛选”，清除后搜索 alpha 得 Alpha Live，筛选跳过得 Beta Live；顶部“重试失败项（1）”保持存在。
  - 强制刷新成功：选择 Alpha Live，打开强制确认后确认，发送 `{"accountIds":["b3f0054a-c9f8-4f5a-94ff-f7952c16c1a2"],"force":true}`，成功后清空选择；任务 `force:true,status:completed,summary.succeeded:1`。
  - 证据产物(仓库外)：`C:\Users\Administrator\AppData\Local\Temp\opencode\dd-verify\isolated-mock-bulk-1440.png`、`isolated-sync-panel-1440.png`、`test_isolated.py`、`test_isolated2.py`；隔离数据/日志位于 `C:\Users\Administrator\AppData\Local\Temp\opencode\dd-isolated\`。
- E5(文档)：已同步更新 `README.md`、`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/sync-scope-selection.md`、`docs/design/sync-runs-and-account-domains.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/specs/0006-sync-scope-selection.md`、`docs/specs/README.md`、`docs/design/table-filter-bulk-gap-inventory.md`、本规格与 [账号筛选与批量同步操作设计](../design/account-sync-filters-bulk.md)。

### 规格变更记录

- 2026-12-19：新建 SPEC-0015(Draft，待确认)，用户确认按 P0 实现；确认后按上文实现并完成验证，状态更新为 Implemented，记录 E1–E5 并将 AC-01–AC-14 标记 PASS。
- 2026-12-19：已同步修订 [SPEC-0006](0006-sync-scope-selection.md) 与设计说明中“跳过预览只有预计跳过/不会跳过”“强制开启仅显示将强制”“不做排序/仅看已选”的边界描述；`POST /sync-runs` 请求范围/跳过规则/默认语义保持不变。
- 2026-12-20：按设计规则调整批量条：由单选项 Split Button 调整为“刷新所选（N）”主按钮 + 贴合的警示图标次按钮“强制刷新所选…”（`aria-label`/`title` 写明动作，点击直接打开确认弹窗，无下拉菜单）；AC-06 与界面/验证描述同步更新，批量请求与确认弹窗语义不变。
- 2026-12-25：用户反馈同步范围弹层按账号/注册商筛选后仍显示同步所有账号。原 AC-09 将“筛选变化不清空已选/跨筛选保留已选”写成正确结果依据，E3/E4 把“筛选后仍全量已选并提交全量”记为 PASS，属于将实现现状当作用户验收的规格/门禁缺陷；已由 [SPEC-0006](0006-sync-scope-selection.md) AC-10 修复：摘要显示筛选内/筛选外已选数量并提供“仅保留当前筛选结果（N）”一步收窄，收窄后请求与主按钮只包含筛选结果，E6 已重验请求体与实际任务项。
- 2026-12-25：同步范围弹层按用户要求新增底部分页（[SPEC-0006](0006-sync-scope-selection.md) AC-12）；表头三态 checkbox 改为仅管理当前页，摘要“全选当前结果”仅未全选时显示并按当前筛选结果跨页工作，请求构造不变；同步修订本规格相关表述。
- 2026-12-25：同步范围弹层改为“筛选即收窄范围”，移除跨筛选保留已选与筛选外已选计数；本规格 AC-09/AC-11 中与筛选/选择/全选相关的表述按 [SPEC-0006](0006-sync-scope-selection.md) AC-10 修订。
