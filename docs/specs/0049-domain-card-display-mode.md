## SPEC-0049 域名卡片显示模式（简洁 / 详细）与更多字段侧边抽屉/浮层

- 状态：Implemented（2026-12-27 已完成实现、自动化/构建与实际入口走查，AC-01–AC-05 VERIFIED）
- 日期：2026-12-27
- 关联：[设计说明](../design/domain-card-display-mode.md)、[SPEC-0048](0048-domain-view-switch.md)、[SPEC-0050](0050-domain-toolbar-adaptive.md)、[域名列表视图切换设计](../design/domain-view-switch.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：在 `/domains` 卡片视图提供“简洁 / 详细”两态显示模式。默认简洁；用户可选择详细模式在每张卡片内直接查看全部业务字段与原始状态，选择写入本地存储并在刷新、重新打开及切换表格/卡片视图后保持。简洁卡片的“更多字段与操作”不再内联展开，改为不改变卡片自身高度的详情面板：桌面（`>800px`）为推开式右侧抽屉（主内容收缩让位，不覆盖、不分层、无遮罩），窄屏（`≤800px`）为模态底部弹窗。
- 用户/角色：在桌面与窄屏设备上查看、筛选、排序与操作域名的本地管理员。
- 成功结果：
  - 工具栏“更多操作”弹窗的“卡片显示”区提供“简洁 / 详细”切换，默认简洁，`aria-pressed` 准确、原生按钮键盘可达，所有宽度不横向溢出；卡片视图不显示顶部状态说明行或控制条（无 `.domain-cards-toolbar`/`.domain-cards-controls`）。
  - 详细模式每张卡片展示 12 项业务字段：域名、域名状态、账号状态、到期、注册商、账号、名称服务器、自动续费、转移锁、隐私保护、最后同步、原始状态；不受“显示选项”列显隐影响。
  - 简洁模式保留原有摘要字段与列显隐规则；点击“更多字段与操作”打开详情面板，展示已启用的更多字段与原始状态，以及“复制域名”“查看详情”动作；卡片自身高度不因展开变化，桌面主内容收缩让位而不被覆盖，关闭后恢复原宽度与网格列数。
  - 关闭面板（按钮/Esc、窄屏遮罩）回焦原触发按钮；“查看详情”关闭面板后打开既有详情抽屉。
  - 切换显示模式不重置搜索、筛选、排序、页码、每页条数、选择、仅看已选、URL 参数与显示选项，不发起额外请求。

### 范围

- 包含：
  - 卡片显示模式纯函数与持久化 hook：`apps/web/src/lib/card-display-mode.ts`、`apps/web/src/lib/use-card-display-mode.ts`。
  - 卡片显示模式切换控件与弹窗分区：`apps/web/src/components/table/CardDisplayModeToggle.tsx`（`fieldset`/`.view-switch` 分组、“简洁 / 详细”原生按钮、`aria-pressed`、`title` 说明，可访问名“卡片显示模式”）、`apps/web/src/components/table/DomainCardListOptions.tsx`（“更多操作”弹窗内“排序”与“卡片显示”分区）。
  - 卡片字段构建与注册局兜底复用：`apps/web/src/lib/domain-card-fields.ts`（`DETAILED_DOMAIN_CARD_FIELD_KEYS`、`buildDomainCardFields`、`expiryRelative`）。
  - 简洁卡片“更多字段与操作”面板：`apps/web/src/components/DomainCardMorePanel.tsx`（沿用 `.filter-sheet`/`.toolbar-sheet` 样式结构；`>800px` 为非模态推开式右侧抽屉，`≤800px` 为模态底部弹窗）；`apps/web/src/components/useAnchoredPopover.ts` 的推开抽屉右边界同时识别该面板。
  - 域名页与域名表接线及样式：`apps/web/src/pages/DomainsPage.tsx`（`useCardDisplayMode` 提升至页面、卡片视图“更多操作”弹窗内排序/卡片显示/选择本页/查看判断标准）、`apps/web/src/components/DomainTable.tsx`（移除卡片顶部控制条，接收 `cardDisplayMode` prop）、`apps/web/src/styles.css`（移除卡片顶部控制条样式、弹窗分区与选择下拉全宽、详细模式卡片内字段、简洁卡片移除内联展开、浮层标题与右侧抽屉/底部弹窗布局）、`apps/web/src/components/StatusHelpButton.tsx`（导出受控 `StatusHelpDialog` 供“更多操作”动作项复用）。
  - 自动化测试：`apps/web/test/card-display-mode.test.ts`、`apps/web/test/domain-card-detail.test.ts`、`apps/web/test/domain-card-table.test.ts`；实际入口 8765 的 1280/390/320 走查与截图。
  - 文档同步：`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/domain-view-switch.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md` 与新增设计/规格文档。
- 不包含：
  - 账号页、WHOIS 查询结果/历史、同步范围弹层、NS 向导等其他表格的卡片显示模式或卡片模板。
  - 新增后端字段、API、数据库契约或服务端逻辑；不展示域名 ID、续费时间、生命周期、Unicode 名称、详情同步时间、同步异常或完整注册局参考等非列表业务字段。
  - 不新增 URL 参数、第三态“自动”或界面上的恢复默认入口；清除本地存储键即回到简洁默认。
  - 不改变表格视图、复选/批量、筛选、分页表尾、吸顶表头与代理横向滚动条行为；不修改 skills 真源。
- 后续阶段：无。
- 支持范围：现有 Windows/Linux/macOS Web 与 Electron 共用前端；现代桌面与窄屏浏览器；断点沿用项目 `(max-width: 800px)`。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `CardDisplayMode = "compact" | "detailed"`；存储键 `domain-dashboard.domains-card-display-mode.v1`，值直接为 `"compact"` 或 `"detailed"`。缺失、非法值或读取异常回退简洁；写入异常保留本次会话内存态。
  - 显示模式偏好独立于 `domain-dashboard.domains-view-mode.v1`；切到表格视图不清除卡片显示模式，返回卡片视图、刷新与重新打开时恢复；不写 URL、不额外请求、不重置其他列表状态。
  - 卡片视图不渲染顶部状态说明行或控制条（移除 `.domain-cards-toolbar`/`.domain-cards-controls` 及其样式），所有宽度在工具栏“更多操作”弹窗内提供列表头能力：`DomainCardListOptions` 的“排序”分区（`select.toolbar-sheet-select`、`aria-label="排序"`）与“卡片显示”分区（`CardDisplayModeToggle`），动作列表追加“选择本页全部域名/取消本页已选”（当前页有域名时）与“查看判断标准”（说明“域名状态 · 账号状态”）；表格视图不渲染这些卡片专属分区与动作。`CardDisplayModeToggle` 使用 `fieldset.view-switch.card-display-switch`、`aria-label="卡片显示模式"`、`sr-only` legend，按钮文字“简洁”“详细”，`aria-pressed` 反映当前模式；详细按钮 `title` 说明“不受显示选项列显隐影响”。排序或显示模式改变后关闭弹窗并回焦“更多”按钮；点击任一显示模式按钮立即切换并写入偏好；选择本页立即切换当前页勾选并关闭弹窗；查看判断标准先关闭弹窗下一帧打开受控 `StatusHelpDialog`，关闭后回焦“更多”按钮。
  - 详细模式固定展示：域名（标题）、域状态徽标与账号状态徽标（保留“域名：/账号：”范围前缀）以及 `dt/dd` 字段 到期、注册商、账号、名称服务器、自动续费、转移锁、隐私保护、最后同步、原始状态；顺序固定，不随 `columnOrder` 或列显隐变化。字段数据继续复用既有到期/名称服务器/转移锁注册局参考兜底与未知值口径；账号完整值换行展示，不截断。
  - 详细模式不渲染 `.domain-card-expand`，`.domain-card-details` 常驻展示并保留“查看详情”“复制域名”按钮。
  - 简洁模式仅显示域名、状态徽标、到期、注册商与账号（账号按列显隐）；不挂载 `.domain-card-details`。触发按钮保留 `.domain-card-expand`，带 `aria-haspopup="dialog"`、`aria-expanded` 与指向右侧的图标。
  - 点击简洁卡片“更多字段与操作/原始状态与操作”打开 `DomainCardMorePanel`（原生 `<dialog>`，复用 `FilterBottomSheet`，`className="toolbar-sheet domain-card-more-panel"`）：标题 `${domain.name} · 更多字段`，关闭按钮可访问名“关闭更多字段”；正文先显示范围状态徽标，再显示按既有列顺序过滤的已启用可选字段（名称服务器/自动续费/转移锁/隐私保护/最后同步）与原始状态，底栏“复制域名”与主操作“查看详情”。
  - 面板形态：`≤800px`（`data-presentation="sheet"`）为原生模态 `showModal()` 全宽底部弹窗（`aria-modal="true"`、遮罩、拖动条，高度自适应并最高 `min(680px, calc(100dvh - 24px))`）；`>800px`（`data-presentation="push"`，`domain-card-more-push`）为非模态 `show()` 推开式右侧抽屉：停靠顶栏下方（`inset: var(--topbar-h) 0 0 auto`）、宽 `--card-more-drawer-width: clamp(270px, 30vw, 360px)`、满高可用区域、左侧 1px 发丝边框、无圆角/无阴影/无遮罩/无拖动条；`body.domain-card-more-pushed` 为 `.main` 设置右侧 `margin-right`，`main` 右缘与抽屉左缘相邻不重叠，主内容保持可操作；标题与底栏固定、仅正文滚动。主内容变窄时卡片网格允许重排（如 1280 下 2 列→1 列）与滚动高度增加，关闭后恢复原宽度、列数与滚动高度。
  - 打开期间卡片自身高度不变；桌面推开模式不覆盖主内容、无遮罩与焦点陷阱，点击主内容不关闭抽屉（Esc 在抽屉内生效）；窄屏遮罩/Esc/关闭按钮关闭后回焦原触发按钮；“查看详情”先关闭面板再打开详情抽屉；“复制域名”复用既有复制与 Toast 反馈。
  - 面板过渡：桌面推开抽屉进入 280ms `card-more-push-in`（`--ease-emphasized`），关闭/Esc/“查看详情”先写 `data-state="closing"`（`pointer-events:none`）播放 160ms `card-more-push-out`（`--ease-in-soft`）并保留 DOM、布局与 `body.domain-card-more-pushed`，退出完成后卸载并移除 pushed 类；`.main` 的 `margin-right` 以 280ms `--ease-emphasized` 收缩/恢复；窄屏底部弹窗复用 `filter-sheet-up` 280ms / `filter-sheet-down` 160ms；关闭/Esc 在卸载时回焦原触发按钮，“查看详情”在退出完成后打开详情抽屉；`prefers-reduced-motion: reduce` 下延迟归零、时长收敛且回调顺序不变。
  - 表格视图继续使用原有“显示选项”控制列显隐/顺序/列宽；详细模式忽略列显隐仅影响卡片展示，不修改该偏好。
- 错误与恢复：
  - `localStorage` 读写异常不阻塞页面；读取失败/非法值按简洁模式，写入失败保留内存态。
  - 列表加载/失败/空态/仅看已选与现状一致；显示模式变化不改变这些状态。
  - 清除 `domain-dashboard.domains-card-display-mode.v1` 即恢复简洁默认；回退相关代码不影响数据与已有视图偏好。
- 质量目标：切换模式与打开浮层无整页刷新与额外网络请求；1280 简洁/详细无页面横向溢出，390/320 单列且控件与浮层不越出视口；浮层不改变布局与滚动位置；控制台错误 0、服务端日志无本次引入异常。
- 正确结果依据：
  - 2026-12-27 用户确认：详细模式展示“全部业务字段 + 原始状态”（固定展示，不受显示选项隐藏影响）；入口为卡片视图“简洁 / 详细”切换、默认简洁、记住选择；后续确认入口与排序/全选/查看判断标准统一收进所有宽度的“更多操作”弹窗。
  - 2026-12-27 用户补充：简洁卡片的“更多字段”不应内联展开撑高网格行，应改为抽屉/上层浮层（类似弹窗）；随后确认桌面端采用新增的轻量右侧覆盖抽屉，窄屏继续使用底部弹窗。
  - 项目 [前端表格设计与开发规范](../design/frontend-table-design.md)、[DESIGN.md](../../DESIGN.md) 与 skills `adaptive-responsive-guide`/`admin-console-design` 的卡片视图与共享浮层协议。

### 验收条件

- AC-01 [MUST]：Given 域名页卡片视图，When 无存储、非法值或读取抛错，Then 默认简洁模式；卡片视图无顶部控制条，工具栏“更多操作”弹窗内存在 `fieldset` 分组（可访问名“卡片显示模式”）与“简洁”“详细”两个原生按钮（`aria-pressed` 准确、键盘可达），点击“详细/简洁”分别写入 `"detailed"`/`"compact"` 到 `domain-dashboard.domains-card-display-mode.v1` 并关闭弹窗回焦“更多”按钮；写入抛错时本次会话仍切换；刷新、重新打开与切到表格再回卡片时合法偏好保持；切换不写 URL、不额外请求、不重置搜索/筛选/排序/页码/每页/选择/仅看已选/显示选项。
- AC-02 [MUST]：Given 详细模式（包括“显示选项”中隐藏账号、名称服务器等可选列时），When 查看任意卡片，Then 每张卡片展示域名标题、带“域名：/账号：”范围前缀的状态徽标与固定顺序的 9 组 `dt/dd` 字段（到期、注册商、账号、名称服务器、自动续费、转移锁、隐私保护、最后同步、原始状态），值沿用既有注册局参考兜底与未知值口径且完整换行；不渲染展开按钮；保留“查看详情”“复制域名”；卡片子元素不越界、页面横向溢出为 0。
- AC-03 [MUST]：Given 简洁模式（含默认列显隐或隐藏部分可选列），When 查看卡片并点击“更多字段与操作/原始状态与操作”，Then 卡片内不挂载 `.domain-card-details`；打开 `dialog.domain-card-more-panel`，标题为 `${domain.name} · 更多字段`，显示范围状态徽标、按列显隐过滤的更多字段与原始状态及“复制域名/查看详情”；打开期间卡片自身高度不变；`≤800px` 为模态全宽底部弹窗（`:modal`、`aria-modal="true"`、拖动条、贴底且在视口内），`>800px` 为推开式右侧抽屉（非模态 `:modal=false`、无 `aria-modal`、`body.domain-card-more-pushed`、`width: clamp(270px, 30vw, 360px)`、位于顶栏下方至底边、主内容收缩让位且 `main.right` 与抽屉 `left` 相邻不重叠、无遮罩/无拖动条）；关闭/Esc（及窄屏遮罩）后回焦原按钮且移除 pushed 类并恢复主内容宽度；“查看详情”先关闭面板再打开详情抽屉；隐藏列在简洁面板中不出现。
- AC-04 [MUST]：Given 1280/801/390/320 视口，When 在卡片视图切换简洁/详细并操作详情面板，Then 1280 关闭面板时为多列网格、390/320 为单列；卡片视图无顶部状态说明行/控制条，“更多操作”弹窗内切换控件、排序、选择本页与查看判断标准均可用，弹窗与详情面板底栏均在视口内且页面横向溢出为 0；详细模式卡片在 1280/390/320 无子元素越界；1280/801 简洁面板为推开式右侧抽屉且主内容与抽屉相邻不重叠、主内容保持可操作（DOM hit-test 命中主内容而非遮罩），390/320 为全宽底部弹窗；浏览器控制台错误 0。
- AC-05 [MUST]：Given 实现与文档完成，When 执行 `pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算）、改动文件 Biome 检查并在实际入口 `http://127.0.0.1:8765/domains?pageSize=10` 走查，Then 自动化与构建通过（`pnpm check` 若仍仅被既有未跟踪 `prototype/filter-popover-draft.html` 阻塞则如实记录且本次文件 0 error）；`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/domain-view-switch.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md` 与设计/规格同步；服务保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password` 与 `buildChanged=false`；用户未跟踪文件 `prototype/filter-popover-draft.html` 与 `docs/references/` 未被触碰。
- AC-06 [MUST]：Given 卡片视图的“更多字段与操作”面板，When 打开、关闭（按钮/Esc/遮罩）或点击“查看详情”，Then 桌面推开抽屉实测播放 280ms `card-more-push-in`/关闭 160ms `card-more-push-out`，窄屏底部弹窗播放 280ms `filter-sheet-up`/关闭 160ms `filter-sheet-down`；closing 期间保留 DOM 与布局、`pointer-events:none`、不重复触发，退出完成后卸载并回焦原触发按钮；“查看详情”在退出完成后打开 `DomainDrawer` 且 pushed 类正确交接；主内容宽度过渡 280ms 后恢复；`prefers-reduced-motion: reduce` 下延迟归零、时长收敛且最终状态与回调正确；控制台错误 0。

### 风险与恢复边界

- 影响面：域名页前端卡片视图、共享卡片显示模式控件与模态浮层复用；新增 `DomainCardMorePanel.tsx` 等前端文件与测试，修改 `DomainTable.tsx`、`styles.css` 与项目文档；不改服务端、共享包 API、数据库或其他页面。
- 风险等级：L1（纯前端展示与本地偏好变更；不改变数据、权限或外部接口；失败可回退代码或清除本地存储键恢复简洁默认）。
- 恢复边界：改动可按文件回退；不迁移/删除已有本地偏好键与数据库数据；清除 `domain-dashboard.domains-card-display-mode.v1` 即恢复简洁默认。

### 设计说明

见 [域名卡片显示模式设计](../design/domain-card-display-mode.md)（含参考实现/复用清单、关键决策、机制图、失败与恢复边界和验证计划）。

### 任务

- T-01：卡片显示模式纯函数、hook 与切换控件
  - AC：AC-01
  - 依赖：无
  - 范围：`apps/web/src/lib/card-display-mode.ts`、`apps/web/src/lib/use-card-display-mode.ts`、`apps/web/src/components/table/CardDisplayModeToggle.tsx`、`apps/web/test/card-display-mode.test.ts`
  - 完成：默认/非法/存储异常、写入与切换控件语义覆盖并通过
  - 验证：`pnpm --filter @domain-dashboard/web test -- test/card-display-mode.test.ts`
  - 证据：E1：`card-display-mode.test.ts` 6 项通过；`pnpm --filter @domain-dashboard/web typecheck` 通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：卡片字段、详细模式、简洁“更多字段”推开式抽屉/底部弹窗与列表头能力收进“更多操作”弹窗接入
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：T-01
  - 范围：`apps/web/src/lib/domain-card-fields.ts`、`apps/web/src/components/DomainCardMorePanel.tsx`、`apps/web/src/components/table/DomainCardListOptions.tsx`、`apps/web/src/components/DomainTable.tsx`、`apps/web/src/components/StatusHelpButton.tsx`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/styles.css`、`apps/web/test/card-display-mode.test.ts`、`apps/web/test/domain-card-detail.test.ts`、`apps/web/test/domain-card-table.test.ts`
  - 完成：详细模式完整展示并忽略列显隐；简洁卡片无内联详情、更多字段改为不内联撑高的详情面板（桌面 >800px 推开式右侧抽屉/窄屏 ≤800px 模态底部弹窗）；1280/801/390/320 实际入口验证通过
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm build`、实际入口 8765 走查
  - 证据：E2：`domain-card-detail.test.ts` 4 项 + `domain-card-table.test.ts` 2 项通过（web 38 文件/188 项）；`DomainCardMorePanel` 沿用 `.filter-sheet`/`.toolbar-sheet` 样式并实现推开式右侧抽屉/模态底部弹窗，简洁卡片无 `.domain-card-details`、无顶部状态说明行/控制条，详细模式展示 9 组字段且隐藏账号/名称服务器时仍完整；1280 切换、持久化、隐藏列、推开式抽屉（360×844，l910/r1270/t56/b900，`:modal=false`、无遮罩、`.main` 1022→662，右缘 910 与抽屉左缘相邻不重叠，卡片高度 194 不变，网格 2→1 列，关闭后 `.main` 恢复 1022、2 列、滚动高度 1497 恢复，Esc 回焦）、查看详情打开抽屉、无横向溢出与子元素越界、控制台 0 错误；801 推开抽屉宽 270（l521/r791，mainW 465，相邻不重叠、底栏可见、工具栏单行/无溢出）；390/320 为模态全宽底部弹窗（390：`:modal=true`、带拖动条、0–380×525–844）；已查看截图 `card-compact-1280.png`、`card-detailed-1280.png`、`card-more-drawer-1280.png`、`card-more-drawer-801-final.png`、`card-detailed-hidden-cols-1280.png`、`card-compact-390.png`、`card-detailed-390.png`、`card-more-bottom-390.png`、`card-compact-320.png`、`card-more-320.png`、`card-detailed-320.png`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档同步与实际入口交付验证
  - AC：AC-05
  - 依赖：T-02
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/domain-view-switch.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md`、`docs/design/domain-card-display-mode.md`、`docs/specs/0049-domain-card-display-mode.md`
  - 完成：文档与实现一致；自动化、构建、实际入口、日志与服务模式复核完成
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、实际入口 8765、`node scripts/ops.mjs status --json`
  - 证据：E3：`pnpm typecheck` 通过；`pnpm test` 全量通过（shared 79、server 520 且 2 skipped、desktop 21、web 38 文件/188 项、ops 30、windows 5、electron 6）；`pnpm build` 通过且首屏预算 `373.28 kB` minified / `114.81 kB` gzip；改动文件 Biome 0 error（仅既有 `DomainTable.tsx` non-null assertion 1 条 warning）；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 个 a11y error（typecheck 与全量 test 已分别通过）；实际入口 8765 走查（服务 PID 31760、隐藏窗口、保持 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，日志 `bad=0`/`err_size=0`，截图见仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/card-detail-evidence/` 与 `card-more-menu-evidence/`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：卡片详情面板进出场与主内容让位过渡
  - AC：AC-06
  - 依赖：T-02
  - 范围：`apps/web/src/components/DomainCardMorePanel.tsx`、`apps/web/src/styles.css`
  - 完成：桌面推开抽屉 280ms 进入/160ms 退出，窄屏底部弹窗复用 `filter-sheet-up/down`；退出期间保留 DOM、布局与 pushed 类，退出完成后卸载/回焦或打开详情抽屉；主内容让位 280ms 过渡；减弱动效下回调与最终状态不变
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、实际入口 8765 动画中间帧与退出时序走查
  - 证据：E4：浏览器实测推开抽屉打开 `card-more-push-in`（280ms 强调缓出，中间帧 `translateX` 非零、主内容宽度过渡）、关闭 `data-state="closing"` 播放 `card-more-push-out`（160ms 柔和缓入，期间仍在 DOM 且 `pushed=true`）、退出后卸载、`pushed=false`、回焦展开按钮且主内容恢复 1022；点击“查看详情”先 closing 160ms 后在退出完成时打开 `DomainDrawer` 并正确交接 pushed 类；窄屏 390 面板 `filter-sheet-up`/`filter-sheet-down` 进出场、关闭后回焦；`prefers-reduced-motion: reduce` 下动画时长 `1e-05s`、延迟归零，面板关闭延迟 38ms、最终焦点/主内容宽度正确；控制台错误 0
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认切换入口/默认简洁/记住选择，并确认卡片视图列表头能力收进所有宽度的更多弹窗；`card-display-mode.ts` 解析与存储规则 | `lib/card-display-mode.ts`、`lib/use-card-display-mode.ts`、`CardDisplayModeToggle.tsx`、`DomainCardListOptions.tsx`、`DomainsPage.tsx`、`DomainTable.tsx` | 单测 + 浏览器切换/刷新/隐藏列/更多弹窗 | E1/E2 | PASS |
| AC-02 | 用户确认全部业务字段 + 原始状态且不受列显隐影响 | `lib/domain-card-fields.ts`、`DomainTable.tsx`、`styles.css` | 单测 + SSR 标记 + 浏览器隐藏列/多宽度 | E1/E2 | PASS |
| AC-03 | 用户要求更多字段改用抽屉/上层浮层，并确认桌面端轻量右侧覆盖抽屉 | `DomainCardMorePanel.tsx`、`DomainTable.tsx`、`styles.css`、`FilterBottomSheet.tsx` | 单测 + 浏览器布局前后量测/焦点/详情抽屉/形态量测 | E2 | PASS |
| AC-04 | 卡片响应式网格与共享浮层协议 | `DomainTable.tsx`、`CardDisplayModeToggle.tsx`、`DomainCardMorePanel.tsx`、`styles.css` | 浏览器 1280/390/320 量测与截图查看 | E2 | PASS |
| AC-05 | 项目交付门禁、文档与常驻服务验证 | 上述文件 + 文档 | `pnpm typecheck`/`test`/`build`/Biome/浏览器/日志/ops status | E3 | PASS |
| AC-06 | 用户反馈“更多展开的面板过渡不够流畅、点击进入功能缺少衔接” | `DomainCardMorePanel.tsx`、`styles.css` | 浏览器 `document.getAnimations()`/中间帧/退出后打开详情抽屉走查 | E4 | PASS |

### 规格变更记录

- 2026-12-27：新建并确认 Draft：用户选择详细模式展示“全部业务字段 + 原始状态”（固定展示、不受显示选项隐藏影响），入口为卡片控制条“简洁 / 详细”切换、默认简洁、写入 `localStorage` 记忆；同日完成实现、自动化与 8765 实际入口走查，记录 E1–E3。
- 2026-12-27：用户指出简洁卡片内联展开会撑高网格行，要求改为抽屉或上层浮层；实现先改为 `FilterBottomSheet` 底部弹窗（不改变卡片高度/网格行/滚动位置），详细模式保持卡片内全部字段直接展示；AC-03/AC-04 与设计文档同步更新并重验。
- 2026-12-27：用户补充桌面端也使用轻量侧边抽屉展示更多字段；将 `DomainCardMoreSheet` 演进为 `DomainCardMorePanel`，标题精简为 `${domain.name} · 更多字段` 避免长域名折出孤字；先实现为右侧 420px 覆盖抽屉后，用户进一步明确“希望是推开式的而不分层”，改为桌面 `>800px` 非模态推开式右侧抽屉（`clamp(270px, 30vw, 360px)`，`.main` 收缩让位、无遮罩/无焦点陷阱、无拖动条，锚定气泡避让），`≤800px` 保持模态全宽底部弹窗；AC-03/AC-04、证据与设计文档同步更新。
- 2026-12-27：用户确认“卡片视图下，列表头的功能也收纳到更多，不必摆出来，尤其是手机端”，并选择所有宽度收进更多；卡片视图移除顶部状态说明行与控制条，排序、选择本页全部、简洁/详细与查看判断标准统一放入所有宽度的“更多操作”弹窗（`DomainCardListOptions` 分区、`ToolbarMoreSheet` 动作项与受控 `StatusHelpDialog`），表格视图不出现卡片专属内容；AC-01/AC-04、设计与证据同步更新。
- 2026-12-27：用户反馈“点击更多展开的面板过渡不够流畅丝滑，点击进入功能同样缺少过渡切换，衔接方面也应当注重体验”；为卡片详情面板补齐推开抽屉 280ms 进入/160ms 退出、窄屏底部弹窗 `filter-sheet-up/down`、退出期间保留布局与 pushed 类、退出后回焦/打开详情抽屉以及主内容让位 280ms 过渡，新增 AC-06 与 E4。

- 2026-12-27（后续）：卡片与详情面板类名统一为共享 `.data-card*` / `.card-detail-panel` / `card-detail-push` / `body.card-detail-pushed`，域名侧组件改为通用原语薄封装；行为与 AC 不变，见 SPEC-0051。
