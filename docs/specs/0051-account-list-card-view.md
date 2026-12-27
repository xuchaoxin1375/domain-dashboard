## SPEC-0051 账号列表卡片视图、卡片详情与工具栏自适应

- 状态：Implemented（2026-12-27 已完成实现、自动化/构建与实际入口走查，AC-01–AC-05 VERIFIED）
- 日期：2026-12-27
- 关联：[设计说明](../design/account-list-card-view.md)、[SPEC-0048](0048-domain-view-switch.md)、[SPEC-0049](0049-domain-card-display-mode.md)、[SPEC-0050](0050-domain-toolbar-adaptive.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：把域名页已验证的视图切换、卡片密度/详情面板与工具栏自适应能力复用到账号页，并将仍绑定域名的共享层泛化为可复用原语。
- 用户/角色：在桌面、平板与窄屏设备上筛选、查看、同步与维护账号配置的本地管理员。
- 成功结果：
  - 无显式视图偏好时 `≤800px` 默认卡片、`>800px` 默认表格；手动切换持久化并优先于断点；只挂载一种视图，切换保留搜索、两层筛选、排序、分页、跨页选择与显示选项。
  - 卡片视图支持“简洁 / 详细”：默认简洁、独立持久化；详细模式固定展示全部 12 项业务字段与原始状态/最近错误且忽略显示选项列显隐；简洁卡片不内联展开，“更多字段与操作”打开共享详情面板（桌面 `>800px` 推开式右侧抽屉、窄屏 `≤800px` 模态全宽底部弹窗），底栏“编辑账号配置”先退出再打开账号配置弹窗并定位该账号。
  - 账号页工具栏全宽度单行并按容器宽度分档（`<740px` 或视口 `≤800px` 紧凑、`740–919px` 中档、`≥920px` 宽档），行内动作与“更多操作”弹窗互补不重复；宽档表格视图仅剩“全选/取消当前筛选”一个动作时回放到行内并隐藏“更多”（不出现只含一项的弹窗）；卡片视图所有宽度保留“更多”，提供排序、卡片显示、选择本页全部账号、列筛选与全选当前筛选；窄屏搜索收为图标按钮 + 搜索底部弹窗。
  - 共享层：`CardDetailPanel`、`CardListOptions`、`useToolbarTier` 阈值参数、`.data-card*` 卡片样式与 `.card-detail-panel`/`.card-detail-push`/`body.card-detail-pushed` 详情面板协议供域名页与账号页共用；域名页行为与既有测试等价迁移。

### 范围

- 包含：
  - `apps/web/src/components/table/CardDetailPanel.tsx`、`CardListOptions.tsx`；`DomainCardMorePanel.tsx` 与 `DomainCardListOptions.tsx` 改为共享原语薄封装；`DomainTable.tsx`、`useAnchoredPopover.ts`、`styles.css` 迁移到共享卡片/详情面板类名。
  - `apps/web/src/lib/use-toolbar-tier.ts` 增加 `ToolbarTierThresholds` 与可配置阈值，保留域名默认 `740/920` 常量。
  - `apps/web/src/components/AccountCardList.tsx`、`AccountStatusCell.tsx`（`showScope`）；`apps/web/src/lib/account-card-fields.ts`、`card-display-mode.ts`/`view-mode.ts` 增加账号存储键；`AccountsPage.tsx` 视图切换、卡片密度、卡片渲染、详情面板、工具栏分档、更多弹窗与窄屏搜索弹窗接线。
  - 自动化测试：`account-card-fields.test.ts`、`account-card-list.test.ts`、`card-list-options.test.ts`、`toolbar-tier.test.ts` 及域名卡片测试迁移。
  - 文档同步：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md`、相关域名设计说明与新增设计/规格文档；历史规格 0049 追加类名迁移说明。
- 不包含：
  - 服务端、共享包 API、数据库、导出/同步/筛选/排序语义变化。
  - 账号独立详情页/路由、账号导入弹窗改造、其他页面（WHOIS、批次、同步范围弹层）的工具栏或卡片化。
  - 真实注册商写入与会触发外部 API 的同步/测试连接动作（仅复用现有按钮与回调，走查不实际提交真实写入）。
- 支持范围：现有 Windows/Linux/macOS Web 与 Electron 共用前端；现代桌面与窄屏浏览器；`ResizeObserver` 不可用时退化为读取一次宽度，工具栏晚挂载时在后续提交中重新检查节点。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `resolveListViewMode(null, isNarrow)`：`isNarrow=true → "card"`，`false → "table"`；合法显式值优先；非法值/存储异常回退断点默认。账号存储键 `domain-dashboard.accounts-view-mode.v1`，域名键保持不变。
  - 卡片密度默认 `compact`，仅显式 `detailed` 启用详细模式；账号存储键 `domain-dashboard.accounts-card-display-mode.v1`；非法/异常回退简洁，写入异常保留本次内存态。
  - 卡片视图只挂载 `AccountCardList`（`.data-cards` + `.data-card`），不挂载 `.accounts-table-card .table-scroll`/`.data-table`/`TableScrollbar`，`useStickyTableHead` 禁用；表格视图不挂载卡片与卡片专属更多分区/动作。切换不写额外 URL、不新增请求、不重置筛选/排序/页码/每页/选择/显示选项。
  - 详细模式字段固定顺序：注册商、域名数、最后同步、上次检查、跳过全量、账号类型、登录名、注册邮箱、账号名称、外部 ID、原始状态、最近错误；忽略显示选项列显隐/顺序；`config` 来源资料保留 `.subtle` 与“来自配置文件预填充”标题；未知资料显示 `—`；`PROVIDER_AUTH` 显示“认证失败，已自动跳过”，`syncPaused` 显示“已手动跳过”。
  - 简洁摘要字段为注册商（必显）+ 域名数/最后同步（按显示选项列显隐）；更多字段为其余已启用可选列 + 上次检查、最近错误、原始状态；卡片高度不因打开详情面板改变。
  - 卡片操作行提供同步（仅 live）、测试连接、账单（支持时）、跳过全量 checkbox、编辑与移除，复用既有回调、禁用原因与 toast；卡片 checkbox 与批量条/跨页选择共用 `selectedIds`，选中卡片带 `is-selected` 边框。
  - 详情面板：`>800px` 非模态 `dialog.show()` 推开抽屉（`data-presentation="push"`、`card-detail-push`、宽 `clamp(270px, 30vw, 360px)`、`body.card-detail-pushed` 让 `.main` 收缩且相邻不重叠、无遮罩/无焦点陷阱/无拖动条、锚定气泡避让抽屉）；`≤800px` 模态 `showModal()` 全宽底部弹窗（`data-presentation="sheet"`、遮罩、拖动条、底栏可达）；关闭/Esc/窄屏遮罩先写 `data-state="closing"`（`pointer-events:none`、保持 pushed 与布局）并播放 `card-detail-push-out`/`filter-sheet-down`，动画结束或 240ms 兜底后卸载并回焦触发按钮；“编辑账号配置”延后至退出卸载后执行，打开既有 `AccountImportDialog` 并定位该账号；`prefers-reduced-motion` 下顺序/焦点/终态不变。
  - 工具栏分档：`showInlineToolbarActions = !isNarrow && tier !== "compact"`；`showInlineViewSwitch = !isNarrow && tier === "wide"`；账号阈值 `{ medium: 740, wide: 920 }`。收纳由 `planToolbarOverflow(items, hasSections)` 决定：无动作无分区不渲染“更多”；无附加分区且只剩一个动作时用 `ToolbarInlineAction` 回放行内并隐藏“更多”；多项动作或带附加分区才保留“更多”。宽档行内=搜索 + 条件筛选 + 显示选项 + 导出账号 XLSX SplitButton + ViewModeToggle；表格视图有匹配账号时“全选/取消当前筛选”回放行内并隐藏“更多”，无匹配账号时不渲染更多；卡片视图保留“更多”，含列筛选（窄屏或卡片视图可用时）/全选当前筛选/排序与卡片显示分区/选择本页全部账号。中档行内去掉视图切换、弹窗增加列表视图区与全选当前筛选；紧凑档行内仅搜索 + 更多，弹窗包含条件筛选、列筛选（窄屏或卡片视图）、显示选项、全选当前筛选、导出 XLSX/CSV（有匹配账号）、列表视图区与卡片分区/动作；表格视图不渲染排序/卡片显示/选择本页动作。`ToolbarMoreSheet` 无内容时不渲染按钮并支持 `showTrigger=false` 保留退出过渡。所有宽度 `.toolbar.toolbar-compact` 单行 36px、无“更多”时行内最后一项右对齐、页面横向溢出 0。
  - 窄屏搜索：`.search-trigger` 图标按钮（`aria-haspopup="dialog"`/`aria-expanded`/`aria-controls="#account-search-panel"`/激活态与可访问名）打开 `FilterBottomSheet`（全宽贴底、自动聚焦 `#account-search-input`、输入防抖更新 `q`/chips/行数、清除聚焦输入、Enter/完成/Esc/遮罩关闭并回焦触发按钮）。
  - 更多弹窗动作衔接：行内/弹窗动作同源不重复；行内条件筛选/显示选项面板锚定并回焦对应行内按钮；从更多弹窗触发条件/列筛选/显示选项时先退出卸载再在下一帧打开目标面板；排序/卡片显示/视图切换/选择/导出在退出后生效并回焦“更多”按钮；面板关闭后回焦正确；工具栏容器变窄（例如推开抽屉打开）自动降档并在恢复宽度后回升。
- 错误与恢复：
  - 无存储/存储抛错按默认渲染，不阻塞页面；详情面板动画未触发时 240ms 兜底，切换视图卸载卡片时面板清理 dialog 与 `body.card-detail-pushed`。
  - 无后端/权限变化；回退前端改动与文档即可恢复，不迁移/删除本地偏好键。
- 质量目标：多宽度工具栏单行无裁切；卡片网格窄屏单列/宽屏多列、无页面横向溢出；实际入口 8765 走查控制台错误 0、服务端日志无本次引入异常；常驻服务模式不变。
- 正确结果依据：
  - 2026-12-27 用户确认“完整对齐域名页（推荐）”“详情面板查看详情=编辑账号配置（推荐）”“按统一规范：窄屏默认卡片（推荐）”；要求利用抽象好的组件验证复用便利性。
  - skills `admin-console-design`、`adaptive-responsive-guide`、`frontend-design`、`web-animation-guide` 中视图切换、卡片密度/详情面板、工具栏按容器宽度分档、叠层退出与延迟交接规则。
  - 实测工具栏宽度：1280 展开侧栏 932px（宽档）、1200 852px/1100 752px/900 744px（中档）、1050 702px/1000 652px/801 645px（紧凑档）；按 `740/920` 阈值分档后均单行 36px、无横向溢出。

### 验收条件

- AC-01 [MUST]：Given `/accounts` 无账号视图存储，When 视口 `>800px` 与 `≤800px` 打开/缩放页面，Then 分别默认表格与卡片视图且无显式偏好时随断点切换；手动切换写入 `domain-dashboard.accounts-view-mode.v1` 并持久化覆盖断点；非法/读取抛错回退断点默认；只挂载一种视图 DOM（卡片无表格/代理滚动条/吸顶，表格无卡片与卡片专属更多项），搜索/筛选/排序/页码/每页/跨页选择/显示选项保持；切换时列头筛选气泡关闭但已生效条件保留；页面横向溢出 0；控制台错误 0。
- AC-02 [MUST]：Given 账号卡片视图，When 查看简洁卡片、切换详细模式或点击“更多字段与操作”，Then 默认简洁无内联详情且摘要字段为注册商+按列显隐的域名数/最后同步；详细模式写入 `domain-dashboard.accounts-card-display-mode.v1` 并固定展示 12 项业务字段（即使隐藏列仍完整）、无展开按钮；简洁面板展示其余可见可选列+上次检查/最近错误/原始状态，标题 `${label} · 更多字段`，底栏“复制账号 ID/编辑账号配置”；`>800px` 为非模态推开抽屉（宽 360、`.main` 收缩相邻不重叠、无遮罩、卡片高度不变、`body.card-detail-pushed`），`≤800px` 为模态全宽底部弹窗（底栏可达、无 pushed）；关闭/Esc/遮罩先 `closing` 后卸载、移除 pushed 并回焦触发按钮；点击“编辑账号配置”先退出再打开账号配置弹窗并定位该账号；`prefers-reduced-motion: reduce` 下顺序/焦点/终态正确。
- AC-03 [MUST]：Given 账号页工具栏，When 在 801/900/1000/1050/1100/1200/1280/1440 视口或打开推开详情面板改变容器宽度，Then 按 `.toolbar.clientWidth` 命中 `<740` 紧凑（仅搜索+更多）、`740–919` 中档（+条件筛选/显示选项/导出 + 更多含列表视图区与全选当前筛选）、`≥920` 宽档（+表格/卡片切换；表格视图仅剩“全选/取消当前筛选”单动作时回放行内并隐藏“更多”，无匹配账号时不渲染“更多”；卡片视图保留“更多”），视口 `≤800px` 强制紧凑且仅搜索图标+更多；所有档位单行 36px、无横向溢出；更多弹窗与行内入口互补不重复，不得出现只含一项的“更多操作”弹窗；表格视图不含卡片分区/动作，卡片视图所有档位含排序（由可见列生成的升降序，写同一 `sort/order` URL）、卡片显示、选择本页全部账号与列筛选，所有视图含全选/取消当前筛选（宽档表格视图为行内直接切换并保持焦点）；动作退出弹窗后生效并回焦“更多”按钮；行内条件筛选/显示选项面板锚定并回焦对应行内按钮；窄屏搜索图标打开搜索弹窗（自动聚焦、输入更新 `q`/chips、激活态、Enter/完成/Esc/遮罩关闭回焦）。
- AC-04 [MUST]：Given 共享层泛化，When 运行 web 单测与渲染域名/账号卡片，Then `CardDetailPanel`、`CardListOptions`、`useToolbarTier(width, thresholds?)` 与 `.data-cards`/`.data-card*`/`.card-detail-panel`/`.card-detail-push`/`body.card-detail-pushed` 同时服务两页；域名卡片与详情面板行为等价迁移（旧测试断言更新为共享类名）；新增 `account-card-fields`、`account-card-list`、`card-list-options`、`toolbar-tier` 测试覆盖字段顺序、隐藏列、Mock/错误态、排序选项、阈值覆盖；`pnpm --filter @domain-dashboard/web test` 全部通过。
- AC-05 [MUST]：Given 实现与文档完成，When 执行 `pnpm typecheck`、`pnpm test`、`pnpm build`（首屏预算）、改动文件 Biome 并在实际入口 `http://127.0.0.1:8765/accounts` 走查，Then 自动化与构建通过（`pnpm check` 若仍仅被既有未跟踪 `prototype/filter-popover-draft.html` 阻塞则如实记录）；相关设计/规格/组件说明/README 索引同步；服务保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`running=true`、`status=ok`、`buildChanged=false`；未跟踪 `prototype/filter-popover-draft.html` 与 `docs/references/` 未被触碰；浏览器控制台错误 0、服务端错误日志为空。

### 风险与恢复边界

- 影响面：账号页工具栏/卡片/详情面板、域名卡片类名迁移、共享 `CardDetailPanel`/`CardListOptions`/`useToolbarTier`/卡片 CSS 与测试；不涉及服务端、API、数据库或共享包。
- 风险等级：L1（前端展示与交互层；不改变数据/权限/外部接口；异常时退化为更多弹窗可达）。
- 恢复边界：按文件回退；不迁移/删除本地偏好键；清除两个账号 `localStorage` 键恢复默认视图/密度。

### 设计说明

见 [账号列表卡片视图、卡片详情与工具栏自适应设计](../design/account-list-card-view.md)（含参考实现/复用清单、字段表、档位表、机制图与验证计划）。

### 任务

- T-01：共享卡片原语泛化与域名页迁移
  - AC：AC-04
  - 依赖：无
  - 范围：`CardDetailPanel.tsx`、`CardListOptions.tsx`、`DomainCardMorePanel.tsx`、`DomainCardListOptions.tsx`、`DomainTable.tsx`、`useAnchoredPopover.ts`、`use-toolbar-tier.ts`、`styles.css`、`AccountStatusCell.tsx`、测试
  - 完成：通用组件与样式落地，域名页行为等价，`toolbar-tier.test.ts`/`card-list-options.test.ts`/域名卡片测试通过
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm --filter @domain-dashboard/web typecheck`
  - 证据：E1：`pnpm --filter @domain-dashboard/web test` 41 文件/200 项通过（含新增 3 个测试文件与迁移后的域名测试）；`typecheck` 通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：账号卡片字段、列表与详情面板
  - AC：AC-01、AC-02
  - 依赖：T-01
  - 范围：`account-card-fields.ts`、`AccountCardList.tsx`、`AccountStatusCell.tsx`、`card-display-mode.ts`/`view-mode.ts`、`AccountsPage.tsx`、`styles.css`、测试
  - 完成：账号卡片简洁/详细渲染与操作、详情面板推开/底部弹窗、退出交接与“编辑账号配置”定位；视图持久化与单一视图挂载
  - 验证：单测 + 8765 实际入口 1280/390 走查
  - 证据：E2：`account-card-fields.test.ts`、`account-card-list.test.ts` 通过；1280 详情面板推开（宽 360、main 1022→662、右缘 910 与抽屉相邻不重叠、`:modal=false`、无遮罩、卡片高度不变）与关闭/Esc（`closing` 保留 pushed → 卸载移除 pushed → 回焦触发按钮）；点击“编辑账号配置”后先卸载面板与移除 pushed，再打开账号配置弹窗且焦点在弹窗内；390 默认卡片、详情为模态全宽底部弹窗（`presentation=sheet`、`:modal=true`、底栏可见、无 pushed）；视图/密度存储与刷新持久化
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：账号页工具栏自适应、更多弹窗与搜索弹窗
  - AC：AC-03
  - 依赖：T-02
  - 范围：`AccountsPage.tsx`、`styles.css`
  - 完成：单行工具栏三档自动切换、行内/更多动作互补、卡片排序/显示/选择本页、表格视图裁剪、窄屏搜索弹窗与焦点
  - 验证：浏览器 1440/1280/1200/1100/1050/1000/900/801/390 量测与交互走查
  - 证据：E3：实测 `.toolbar` 宽度 1092/932/852/752/702/652/744/645，高 36px、`flex-wrap: nowrap`、页面横向溢出 0；行内动作按档位为宽档表格 6 项（搜索/条件筛选/显示选项/导出/视图切换/行内“全选当前筛选（52）”，无“更多”）、中档 5 项（含“更多”，弹窗为列表视图区 + 全选当前筛选两项）、紧凑档 2 项（搜索+更多）；卡片视图更多弹窗含排序（20 项，`provider:asc`→`account:asc` 写 URL）、卡片显示、列筛选、全选当前筛选、选择本页全部，表格视图窄屏仅列表视图区/非卡片动作；390 搜索图标打开全宽底部搜索弹窗、自动聚焦、输入 `Chen` 后 URL `?q=Chen&page=1`、chip“搜索：Chen”、行数 52→11、Esc 回焦搜索按钮；更多动作打开条件/列筛选面板时 sheet 卸载后目标出现并回焦“更多”；推开抽屉使工具栏降到紧凑档、切回表格后恢复宽档；控制台错误 0
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：避免单动作“更多操作”（宽档表格视图回放行内）
  - AC：AC-03
  - 依赖：T-03
  - 范围：`ToolbarMoreSheet.tsx`、`toolbar-overflow.ts`、`AccountsPage.tsx`、`DomainsPage.tsx`、`styles.css`、测试
  - 完成：共享 `planToolbarOverflow`/`ToolbarInlineAction`/`ToolbarMoreSheet` 空内容与 `showTrigger`；账号页宽档表格视图把“全选/取消当前筛选”回放行内并隐藏更多，卡片视图保留更多；域名页同步应用
  - 验证：web 单测 + 实际入口 1280/900 走查
  - 证据：E5：`toolbar-overflow.test.ts` 4 项与 `toolbar-more-sheet.test.ts` 7 项通过（web 合计 42 文件/208 项）；实际入口 1280 账号表格视图工具栏宽 932px、高 36px、横向溢出 0，行内为搜索（208px）/条件筛选/显示选项/导出/视图切换/“全选当前筛选（52）”（153px），无“更多”按钮；点击行内按钮后批量条显示“已选 52 个账号”、按钮变为“取消当前筛选选择（52）”且焦点保持在按钮；900 视口中档表格“更多”保留，弹窗为列表视图区 + 全选当前筛选（2 项）；900 切卡片视图后“更多”保留并回焦“更多”；域名页 1280 宽档表格视图无“更多”，行内“按清单勾选”直接打开弹窗、Esc 回焦；控制台错误 0
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：文档、全量门禁与常驻入口交付验证
  - AC：AC-05
  - 依赖：T-01、T-02、T-03
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md`、相关域名设计说明与新增设计/规格文档
  - 完成：文档与实现一致；全量命令与实际入口/服务日志/运行模式复核完成
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、8765 实际入口、`node scripts/ops.mjs status --json`、服务日志
  - 证据：E4：`pnpm --filter @domain-dashboard/web typecheck` 通过；`pnpm test` 全量通过（shared 79、server 520 且 2 skipped、desktop 21、web 42 文件/208 项、ops 30、windows 5、electron 6）；`pnpm build` 通过且首屏预算 `373.28 kB` minified / `114.82 kB` gzip；改动文件 Biome 0 error（仅既有 `DomainTable.tsx` non-null assertion 1 条 warning）；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/` 草稿（含 `prototype/filter-popover-draft.html`）的 Biome errors（typecheck 与全量 test 已分别通过）；实际入口 8765 最新构建走查：1280 默认表格宽档行内为搜索/条件筛选/显示选项/导出/视图切换/“全选当前筛选（52）”，无“更多”按钮；切换卡片后 50 张卡、选择卡片显示 `.is-selected` 与批量条、详情推开抽屉（`presentation=push`、`:modal=false`、宽 360、与 `.main` 重叠 0、`body.card-detail-pushed`、字段与底栏正确）、关闭后卸载移除 pushed 并回焦 `.data-card-expand`；390 清除偏好后默认卡片 50 张、工具栏 `toolbar-compact toolbar-narrow` 高 36px 仅搜索图标（36px）+ 更多（73px）、网格 338px 单列、页面横向溢出 0；浏览器控制台错误 0；服务 `running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`（PID 28104、`startedAt=2026-12-27T02:20:42.546Z`、Node 进程 `MainWindowHandle=0`），错误日志 0 行；未跟踪 `prototype/filter-popover-draft.html` 与 `docs/references/` 未被触碰
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认完整对齐域名页与窄屏默认卡片；统一视图切换规范 | `AccountsPage.tsx`、`AccountCardList.tsx`、`view-mode.ts`、`AccountsPage` 渲染分支 | 单测 + 浏览器 1280/390 视图切换与持久化走查 | E1/E3 | PASS |
| AC-02 | 用户确认详情面板动作=编辑账号配置；卡片密度/详情面板规范 | `AccountCardList.tsx`、`account-card-fields.ts`、`CardDetailPanel.tsx`、`AccountCardList` 样式 | 单测 + 浏览器 1280 推开抽屉/390 底部弹窗/退出交接走查 | E2 | PASS |
| AC-03 | 用户要求完整对齐域名页；工具栏分档与更多收纳规范；单动作不塞进只含一项的更多弹窗 | `AccountsPage.tsx`、`CardListOptions.tsx`、`use-toolbar-tier.ts`、`ToolbarMoreSheet`/`toolbar-overflow.ts`/`FilterBottomSheet` | 浏览器多宽度量测、更多/搜索/行内面板交互走查 | E3/E5 | PASS |
| AC-04 | 用户要求利用抽象组件验证复用便利性；共享层复用门禁 | `CardDetailPanel.tsx`、`CardListOptions.tsx`、`DomainCard*` 封装、`styles.css`、测试 | web 单测与渲染契约断言 | E1 | PASS |
| AC-05 | 项目交付门禁与常驻服务保护规则 | 文档与全量验证 | `typecheck`/`test`/`build`/Biome/实际入口/ops status/日志 | E4 | PASS |

### 规格变更记录

- 2026-12-27：新建；用户确认完整对齐域名页、详情面板“查看详情”=编辑账号配置、窄屏默认卡片；作为抽象共享组件在账号页复用的验证。
- 2026-12-27（后续）：用户反馈宽档表格视图“更多操作”弹窗只含一个动作（“全选当前筛选”）不自然，要求抽象层面允许灵活收纳；新增共享 `planToolbarOverflow`/`ToolbarInlineAction`、`ToolbarMoreSheet` 空内容不渲染与 `showTrigger`，宽档表格视图“全选/取消当前筛选”回放行内并隐藏“更多”，卡片视图保留“更多”；域名页同步将宽档表格视图“按清单勾选”回放行内；新增 T-05/E5 并更新 AC-03。
