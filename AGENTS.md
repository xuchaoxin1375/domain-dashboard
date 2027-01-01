# domain-dashboard 项目规则

本文件是 `domain-dashboard` 仓库的项目级入口约定；全局协作、授权与输出默认以本机全局 `AGENTS.md` 为准。项目为本地单用户域名管理控制台（Fastify + SQLite + React/Vite，pnpm workspace），运行与运维说明见 [docs/runbook.md](docs/runbook.md)。

## 开工必读

按改动区域先读对应文档，再动手：

- 页面、组件、样式与交互（非表格）：读 [DESIGN.md](DESIGN.md) 的“组件与参考实现索引”和“交互偏好与悬停展开”；界面设计任务按需加载 `frontend-design`。
- 表格、类表格列表、导入预览、选择器：读本文件“界面与表格改动门禁”、[DESIGN.md](DESIGN.md) 表格章节、[前端表格设计与开发规范](docs/design/frontend-table-design.md) 与 [可复用表格组件](apps/web/src/components/table/README.md)；按需加载 `admin-console-design`。
- 服务端、API、数据、认证、同步与注册商适配器：读 [架构设计](docs/architecture.md)（当前接入与限制以 [README.md](README.md) 和 [注册商 API 接入状态](docs/provider-api-notes.md) 为准）与 [Spec 开发规范](docs/specs/README.md)；运行模式、备份与部署读 [运行手册](docs/runbook.md)。
- 文档、路线图与验收：读 [Spec 开发规范](docs/specs/README.md) 与 [路线图与阶段待办](docs/roadmap.md)；文档写作按 `project-docs` 与 `markdown-style`。
- 常驻服务与运维脚本：读 [运行手册](docs/runbook.md) 与本文件“常驻服务与运行模式保护”。

## 高频一致性红线

- 图标只用 [icons.tsx](apps/web/src/lib/icons.tsx) 的 `Icon` 与 `IconName`；禁止引入第二套图标库、在组件中散写 `<svg>` 或用 emoji 代替图标；仅图标按钮必须有可访问名与提示。
- 按钮只用 `styles.css` 的 `.btn` 变体（`btn-primary`/`btn-secondary`/`btn-ghost`/`btn-danger`，尺寸 `btn-sm`/`btn-lg`）与 `.icon-btn`；拆分动作用 `SplitButton`，带动作上限用 `ActionLimitButton`；不另写私有按钮样式。
- 表格与类表格列表复用 [表格规范](docs/design/frontend-table-design.md) 与 [表格组件说明](apps/web/src/components/table/README.md) 的共享原语、单元格模板和参考实现；不写近似表格、私有表头/列宽或一次性 `.xxx-table` CSS。
- 浮层只用共享 `AnchoredPopover`、`Dialog`、`FilterBottomSheet`、`RowContextMenu` 等外壳；毛玻璃只用 `styles.css` 的 `.glass-panel`/`.glass-panel-arrow`/`.glass-dock` 预设，不新增私有 `backdrop-filter`；颜色、间距、圆角与阴影使用语义令牌。
- 悬停展开只作精确指针的辅助预览；点击、键盘与触屏必须有等价入口，按 [DESIGN.md](DESIGN.md) 的“交互偏好与悬停展开”实现延迟、固定、关闭回焦与 `prefers-reduced-motion` 处理，不做 hover-only 功能。
- 交互组件优先复用 `Dialog`、`AnchoredPopover`、`SplitButton`、`ActionLimitButton`、`ToastProvider`、`EmptyState`、`StatusBadge`/`AccountStatusBadge`/`ProviderBadge`、`Chip` 等共享实现。

## 参考实现地图

| 场景 | 标准路径/原语 | 最近参考实现 |
| --- | --- | --- |
| 图标 | [icons.tsx](apps/web/src/lib/icons.tsx) 的 `Icon` | 全站页面按名称使用 `Icon`；新增图标只补 `PATHS` |
| 按钮/图标按钮 | `styles.css` 的 `.btn*`/`.icon-btn`；[SplitButton.tsx](apps/web/src/components/SplitButton.tsx)；[ActionLimitButton.tsx](apps/web/src/components/table/ActionLimitButton.tsx) | `AccountsPage.tsx`、`DomainsPage.tsx`、`AccountImportDialog.tsx` 工具栏 |
| 弹窗/抽屉 | [Dialog.tsx](apps/web/src/components/Dialog.tsx)；[FilterBottomSheet.tsx](apps/web/src/components/table/FilterBottomSheet.tsx)；[CardDetailPanel.tsx](apps/web/src/components/table/CardDetailPanel.tsx)；[DomainDrawer.tsx](apps/web/src/components/DomainDrawer.tsx) | `AccountImportDialog.tsx`、`AccountRemoveDialog.tsx`、`NameserverChangeDialog.tsx`、`DomainDrawer.tsx` |
| 锚定气泡/菜单 | [AnchoredPopover.tsx](apps/web/src/components/AnchoredPopover.tsx) 与 [useAnchoredPopover.ts](apps/web/src/components/useAnchoredPopover.ts)；[RowContextMenu.tsx](apps/web/src/components/table/RowContextMenu.tsx)；[ToolbarMoreSheet.tsx](apps/web/src/components/table/ToolbarMoreSheet.tsx) | `DisplayPanel.tsx`、`FilterConditionsPanel.tsx`、`SelectionScopeMenu.tsx`、`RowActionBubble.tsx` |
| 表单/字段 | `.form-stack`/`.form-grid`/`.field`/`.field-label`/`.field-help`/`.field-error` | `AccountImportDialog.tsx` 单账号添加视图、`SettingsPage.tsx`、`SyncScopeDialog.tsx` |
| 提示与状态 | [ToastProvider.tsx](apps/web/src/components/ToastProvider.tsx)；[EmptyState.tsx](apps/web/src/components/EmptyState.tsx)；[StatusBadge.tsx](apps/web/src/components/StatusBadge.tsx)；[AccountStatusBadge.tsx](apps/web/src/components/AccountStatusBadge.tsx)；[ProviderBadge.tsx](apps/web/src/components/ProviderBadge.tsx)；[Chip.tsx](apps/web/src/components/Chip.tsx) | `DomainsPage.tsx`、`AccountsPage.tsx`、`WhoisResultPanel.tsx` |
| 表格/列表 | `apps/web/src/components/table/` 共享原语；`.data-table` | `AccountsPage.tsx`、`DomainsPage.tsx`/`DomainTable.tsx`、`AccountImportDialog.tsx`、`SyncScopeDialog.tsx`、`WhoisResultPanel.tsx`/`WhoisHistoryTable.tsx` |
| 批量操作模式与复选框显隐 | 设计见 [表格批量操作模式、常驻入口与复选框显隐设计](docs/design/table-bulk-mode.md) / [SPEC-0070](docs/specs/0070-table-bulk-mode.md)；共享 `BulkActionTrigger`、`useBulkMode`、`BulkActionBar` 引导态与 `.table-card[data-bulk-mode]` 复选框显隐协议（已实现，待用户验收） | 参考 `SelectionScopeMenu.tsx`、`ToolbarMoreSheet.tsx`、四张主表批量条与卡片接线 |

## 验证入口与修改前后检查

- 环境：Node.js `24.x`、pnpm `12.x`（`package.json` 固定 `pnpm@12.4.1`）；命令在仓库根执行。
- 验证入口：`pnpm check` 运行类型检查、Biome、UI 一致性扫描与测试；按变更可先用 `pnpm --filter @domain-dashboard/web test` 等定向测试，提交前跑完整 `pnpm check`。
- 构建与入口：`pnpm build` 含首屏预算检查；界面/交互改动按“表格交付验收”在实际入口 `http://127.0.0.1:8765/` 查看；常驻服务按“常驻服务与运行模式保护”复核 `node scripts/ops.mjs status --json`。
- 修改前：先读“开工必读”与对应领域指导；在计划或回复中列出参考实现、复用的共享原语、与参考实现的差异和验收项；新功能模块或跨边界改动先写设计说明/规格。
- 交付前：逐项记录通过/失败/未执行/不适用；未运行或未查看截图不得写成通过；改动共享组件、图标/按钮/表格/交互约定或检查规则时，同次更新 `DESIGN.md`、表格规范/组件说明与本文件。

## 界面与表格改动门禁

任何涉及页面、组件、弹窗、表格、类表格列表、导入预览、选择器列表、批量选择、列宽或操作列的改动，动手前必须：

- 按任务加载 `admin-console-design`（后台控制台/管理面板/表格/类表格列表/导入预览/选择器）以及 `frontend-design`（通用界面与组件复用），不要只凭已有记忆开始写界面。
- 阅读 [DESIGN.md](DESIGN.md)、[前端表格设计与开发规范](docs/design/frontend-table-design.md) 与 [可复用表格组件](apps/web/src/components/table/README.md)。
- 在项目内选定最接近的已验收高质量实现作为参考模板（例如 `apps/web/src/pages/AccountsPage.tsx` 的账号表、`apps/web/src/components/AccountImportDialog.tsx` 的 `ImportRawTable`/`RemovedAccountsTable`），并在设计说明或回复中列出：参考实现文件/组件、复用的共享原语与单元格模板、与参考实现的差异、验收项。缺少该清单前不得进入实现或编写新样式。

表格与类表格列表必须复用共享协议：

- `.data-table`、`table-layout: fixed`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth`；精确列宽与填充列必须按 `docs/design/frontend-table-design.md` 接线。
- 选择列 44px 粘左（`.col-check`），操作列固定宽度粘右（`.col-actions`），两者背景不透明并跟随选中/hover 状态。
- 单元格模板复用 `.account-name-copy`（名称/稳定 ID 省略并保留 `title`）、`.import-cell-text`、`AccountStatusBadge`、`StatusBadge`、`ProviderBadge` 等现有组件与 class。
- 列配置集中在 `apps/web/src/lib/table-prefs.ts` 或 `apps/web/src/lib/csv-columns.ts`，默认/最小列宽满足表头文案与列宽把手安全区；持久化按列 id 而非位置索引。
- 禁止为弹窗子表或局部列表新增近似表格、私有单元格样式或一次性 `.xxx-table` CSS；确需扩展共享能力时先修改共享层并同步更新规范与组件说明。

## 表格交付验收

- 先运行 `pnpm check` 与 `pnpm build`（含首屏预算检查）。
- 在实际入口（默认 `http://127.0.0.1:8765/`）加载最新构建并查看本次页面/弹窗；等待过渡动画结束后在 1280 与更宽视口量测：
  - 默认/持久化列宽与 `<th>` 渲染宽度一致；容器更宽时填充列吸收。
  - 表头文案矩形与列宽把手矩形重叠为 0；文案不溢出内容盒。
  - 所有表体单元格子元素矩形不越过单元格边界，长 ID/URL/中文/徽标在内容盒内省略/换行且完整值可通过 `title` 或展开取得，不跨列重叠或透字。
  - 方向键/拖拽/Enter 恢复默认/双击最适合列宽/底栏恢复只改目标列或可见列，其他列不变；最小/最大边界生效；关闭重开或刷新持久化保持；隐藏列/卡片视图/加载中禁用并显示可见原因。
  - 空态、加载、错误、失败重试与选择/批量确认计数一致；粘性列背景不透明。
  - 涉及筛选、选择、批量、导出或同步等作用域动作时，按下方“筛选、选择与动作范围门禁”核验实际作用对象，不只检查可见行数。
- 逐项记录通过/失败/未执行/不适用，缺浏览器或未执行不得写成通过；实际查看截图而非只截图，检查浏览器控制台错误与服务端日志异常。
- 涉及常驻服务时按全局规则重启/加载最新构建并验证用户实际入口，只在临时端口、测试进程或 mock 上通过不算完成。

## 筛选、选择与动作范围门禁

任何涉及列表筛选/搜索、行选择、全选、批量操作、范围选择弹层，或同步、导出、删除等动作范围的改动，设计与验收前必须：

- 在设计说明或规格中写清作用域模型，不得只写“支持筛选”：筛选是仅缩小可见列表还是同时改变动作范围；默认选择是全部还是空；主按钮、摘要与确认框显示的是全局已选、当前筛选内已选还是全部对象；提交请求或实际作用对象如何由筛选与选择推导。跨筛选保留已选等行为只有用户明确确认才可作为需求，不得从现有实现反推。
- 默认全选与仅视图筛选同时存在时，筛选后必须同屏显示筛选内/筛选外已选数量，并提供一步“仅对当前筛选结果操作（N）”（或让筛选直接收窄范围并明示）；不得要求用户先“清空已选”再“全选当前结果”才能只处理筛选结果，也不得在筛选结果已全选时只显示会取消全选的“取消当前结果”。
- 摘要、主按钮、确认框、请求体与实际任务项/导出内容必须一致；按钮文案写清动作、对象与数量，不能把全量作用写成模糊的“刷新”，也不能让筛选结果与作用范围长期不一致。
- 验收必须走用户自然路径并核对最终作用对象：至少覆盖“只做筛选后直接提交”（不点清空/反选等辅助按钮）、按筛选收窄、单选/部分选择、清空、空结果及启动失败保留状态；截获或读取最终请求体、任务条目、导出内容或删除对象，断言集合与数量同可见摘要/主按钮一致。纯函数测试、可见行数或“筛选后已选仍为全量”等实现现状不构成通过证据。
- 批量操作模式、复选框默认隐藏/悬停与键盘聚焦临时显示、批量态常驻显示及选择范围并入批量模式二级菜单的设计与验收边界见 [设计说明](docs/design/table-bulk-mode.md) / [SPEC-0070](docs/specs/0070-table-bulk-mode.md)；实现与验收须覆盖零选中打开引导浮条、悬停/聚焦显示不改变列宽/行高、批量态复选框常驻、选择范围菜单项与最终作用对象一致。
- 若既有规格或验收记录把此类行为偏差记为 `PASS`（例如“筛选后仍 25/25”），先按规格/门禁缺陷处理并记录待修，不得继续引用该记录证明相关 AC 已验收。

## 常驻服务与运行模式保护

- 正在运行的面板实例及其运行模式（`mode`、`bindHost`、`port`、`authMode`、实际构建）属于用户现场状态。改动代码后必须保持服务最终仍在运行且上述模式与改动前一致；不得用临时端口、隔离数据目录或临时回环免密实例替换真实入口，也不得留下异常或待重启状态。
- 确需停止服务、改变监听地址/端口/认证模式，或临时切换运行模式做验收时，必须先向用户说明原因、影响与恢复步骤并取得明确确认；结束后恢复原模式并重新核验。隔离验证实例使用独立端口与数据目录，不触碰真实实例。
- 交付前在实际入口加载最新构建并验证：`node scripts/ops.mjs status --json` 核对 `running=true`、`status=ok`、`mode`/`bindHost`/`port`/`authMode` 与预期一致及 `buildChanged=false`；访问本次改动路由并检查页面渲染、浏览器控制台错误与服务端错误日志。启动或重启命令退出后必须另有独立调用复核进程仍存活、端口监听、健康接口正常且页面可访问；只在启动同一条命令内检查通过不算交付验证。
- Windows 后台启动不得弹出可见的 `cmd`/`pwsh`/`node` 控制台窗口，并且必须脱离当前 agent/工具 shell 及其作业对象，避免命令结束或会话结束回收进程；使用项目后台启动器、系统进程管理器或无窗口脱离方式，日志写入专用路径（如 `data/server-live-*.out.log`）。仅用 WMI/CIM 脱离 shell 并不够：直接创建 `cmd.exe` 等控制台程序仍可能分配可见控制台窗口；须同时使用隐藏启动器或无窗口标志，并在交付前检查进程树、窗口句柄或可见窗口，确认无关联 `cmd`/控制台窗口。启动失败或被回收时立即恢复并如实报告。

## 设计、文档与变更约定

- 新功能模块或跨数据/接口边界改动先写设计说明（含 Mermaid 机制图），确认后再实现；功能设计文档归入 `docs/design/`，并在 `README.md` 文档索引登记。
- 新功能模块、跨数据/接口/权限边界的改动，动手前先按 [Spec 开发规范](docs/specs/README.md) 写 spec（目标与非目标、编号 AC、正确结果依据、任务与 RTM），经人确认后再实现；小修与纯文案可裁剪并注明理由。Spec 与设计说明可互相链接或合并为一份，存量设计文档不批量迁移。
- 代码、测试与文档保持一致；表格相关改动同步检查 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md` 是否需要更新。
- 整体目标与分期跟踪：需求超出单次交付或规格范围时，更新 [路线图与阶段待办](docs/roadmap.md)（阶段结果、优先级/排期或启动条件、依赖、状态与续接入口），不能只写入“不包含”后失去追踪；阶段验收前在会话摘要说明入口/路径与截图的同时，写清本阶段完成、整体目标剩余未执行阶段及续接线索，不能把阶段完成表述为整体完工。
- 界面或交互改动以用户验收为完成条件，验收前不提交；验收前先在会话正文输出可读验收摘要并展示关键截图或可打开预览（说明入口、样例数据与查看路径），再调用交互式提问请求验收；不能只给证据目录路径或依赖提问文本。用户验收通过后再按仓库既有提交与同步规范收口。
