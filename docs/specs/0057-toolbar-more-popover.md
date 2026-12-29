## SPEC-0057 更多操作桌面锚定气泡与悬停触发

- 状态：Implemented（2026-12-29 用户确认：桌面端悬停展开 + 点击切换；覆盖域名页与账号页共享 `ToolbarMoreSheet`；沿用现有内容模板，只替换外壳为 360px 锚定气泡；窄屏保留底部抽屉。实现、自动化与 8765 实际入口自验完成；2026-12-29 用户验收通过）
- 日期：2026-12-29
- 关联：[设计说明（更多操作桌面锚定气泡与悬停触发设计）](../design/toolbar-more-popover.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：桌面端表上方的“更多操作”由居中贴底遮罩弹窗改为锚定“更多”按钮的气泡，配合鼠标悬停展开与点击切换，使桌面操作视线连续；移动端/窄屏继续使用底部抽屉。
- 用户/角色：在桌面与手机/窄屏上使用本地域名管理控制台筛选、切换视图、调整显示和执行次要动作的单用户。
- 成功结果：桌面端“更多”按钮旁出现 360px 宽带箭头气泡（标题、摘要、关闭按钮、排序/卡片显示/列表视图分区与动作项保持一致）；悬停约 120ms 自动展开、移入气泡保持、移出约 200ms 收起，点击可切换；Esc/关闭/选择动作回焦“更多”，点外关闭不抢焦点；≤800px 仍为底部抽屉且行为不变。

### 范围

- 包含：
  - 共享 `ToolbarMoreSheet` 的桌面（>800px）锚定气泡分支与悬停/点击/焦点/关闭行为；≤800px 继续复用 `FilterBottomSheet` 模态底部抽屉。
  - 域名列表页与账号列表页（表格与卡片视图、`ToolbarMoreSheet` 的所有工具栏档位）传入既有 `isNarrow` 断点并复用同一气泡；内容模板、动作项、分区、触发徽标、摘要、`planToolbarOverflow` 与从“更多”交接目标面板的既有逻辑保持不变。
  - `AnchoredPopover` 外层补 `tabIndex={-1}` 供对话框容器聚焦；新增 `.toolbar-more-panel` 等共享样式并复用 `.popover-panel`/`.toolbar-sheet-*`；更新 `toolbar-more-sheet.test.ts`。
  - 同步更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/anchored-popover-panels.md`、`docs/design/domain-toolbar-adaptive.md`、`docs/design/account-list-card-view.md`、`docs/design/table-selection-scope.md`、根 `README.md` 与规格清单。
- 不包含：
  - 不修改动作业务语义、筛选/选择作用域、导出/批量请求、URL、API、数据库、设置项或存储键；不修改窄屏底部抽屉/搜索弹窗/列筛选抽屉/卡片详情/确认弹窗等其他浮层形态。
  - 不新增桌面气泡宽度/固定展开偏好、pin 状态或设置项；不修改工具栏分档阈值与 `planToolbarOverflow` 收纳规则；不改造 `TableLabPage`。
- 后续阶段：无。
- 支持范围：本地 Web 控制台（Chromium/Electron 与既有支持浏览器）；实际入口验证 1280 桌面、801px 窄桌面（含推开式抽屉）与 390 手机窄屏，320 不做额外强制要求但样式沿用共享气泡夹取。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 桌面 `>800px` 使用 `AnchoredPopover`（portal 到 `body`、360px、`role="dialog"`、带箭头）；窄屏 `≤800px` 使用原生 `<dialog>` 模态抽屉 `FilterBottomSheet`（`.toolbar-sheet`）；展开期间跨 800px 断点关闭当前浮层。
  - 触发按钮保留 `aria-haspopup="dialog"`、`aria-expanded`、打开时 `aria-controls`、`aria-label`/`title` 的生效筛选计数语义；打开时活动底色可辨。
  - 悬停只对 `pointerType === "mouse"` 生效：悬停 120ms 打开（不抢焦点）；移出触发按钮与面板 200ms 后收起且焦点不在面板内；跨 12px 间距进入气泡保持；点击或键盘打开为持久来源，不因鼠标移出收起；悬停预览展开后点击“更多”或焦点进入面板转为固定来源保持展开，已固定展开时再次点击“更多”收起；触屏不触发悬停。
  - 桌面点击/键盘打开后焦点进入面板容器（`tabIndex=-1`）；Esc、关闭按钮与选择动作后回焦“更多”；点外关闭不抢焦点；焦点移到面板与“更多”之外时关闭且不抢焦点；`AnchoredPopover` 的内部 Esc/其他 dialog/defaultPrevented 规则不变。
  - 选择动作桌面立即关闭并回焦“更多”后执行一次 `item.onSelect()`；宿主下一帧打开目标面板/抽屉/弹窗并继续使用 `actionTriggerRef = moreTriggerRef`；窄屏沿用 160ms 退出动画完成后再执行一次 `onSelect()`；动作项/分区/摘要/计数徽标与既有底部抽屉同源同模板。
  - 气泡宽度 360px、视口左右 12px 余量、推开式抽屉左缘 12px 避让、下方优先/空间不足翻上、最大高度约束下仅 `.popover-body` 滚动、头部标题与关闭按钮固定；`portal` 避免吸顶工具栏与 `.table-card { overflow: clip }` 裁剪；不新增服务端/设置/存储变化。
- 错误与恢复：
  - 无触发按钮锚点时退化为未锚定面板（无箭头）且内容可操作；定位/尺寸异常不阻断关闭、Esc 或动作；关闭/卸载清理悬停定时器；断点变化关闭浮层；超长内容正文可滚动到全部动作，801px 与 390/320 不产生页面横向溢出。
  - 现有窄屏底部抽屉的遮罩/Esc/关闭/动作退出动画与回焦、选择范围菜单/条件筛选/显示选项/列筛选/按清单勾选/状态帮助/卡片排序与显示模式切换、账号批量/导出/选择语义均不回归。
- 质量目标：桌面气泡打开/关闭无残留定时器或重复 `onSelect`；首屏构建预算继续通过；`pnpm typecheck`、`pnpm test`、`pnpm build` 与改动文件 Biome 通过（如全仓 `pnpm check` 仍被既有未跟踪 `prototype/filter-popover-draft.html` 阻断则如实记录）；实际入口加载最新构建并保持原运行模式。
- 正确结果依据：2026-12-29 用户确认的选项（悬停展开 + 点击切换；域名页 + 账号页覆盖；沿用现有内容模板、360px 锚定气泡）；项目 `DESIGN.md`/锚定气泡规范中非模态气泡的定位、点外/Esc/回焦规则与共享原语复用门禁；现有 `ToolbarMoreSheet`、`DisplayPanel`、`SelectionScopeMenu` 与 `DomainTable` 悬停实现。

### 验收条件

- AC-01 [MUST] Given 域名页或账号页在桌面 `>800px`（表格/卡片视图与任意工具栏档位，存在“更多”触发按钮），When 点击“更多”，Then 渲染 `.popover-panel.toolbar-more-panel`（`role="dialog"`、360px、带 `.popover-arrow`），无 `<dialog>`/遮罩；面板包含标题“更多操作”、摘要、关闭按钮“关闭更多操作”、与窄屏同源的分区（排序/卡片显示/列表视图）与动作项（图标/标题/说明/计数徽标/箭头）；触发按钮 `aria-expanded="true"` 且 `aria-controls` 指向面板；面板位于按钮附近且不越出视口/推开式抽屉边界。
- AC-02 [MUST] Given 桌面“更多”气泡关闭，When 鼠标移入“更多”并停留约 120ms，Then 气泡自动展开且焦点不被移动；从触发按钮移入气泡（跨 12px 间距）保持展开；移出按钮与气泡约 200ms 后收起且不抢焦点；触屏指针不触发悬停；仅键盘聚焦触发按钮不自动展开。
- AC-03 [MUST] Given 桌面气泡处于打开状态（悬停或点击来源），When 悬停预览展开后点击“更多”/在固定展开时再次点击“更多”/点击面板外/按 Esc/点击关闭按钮/选择任一动作项，Then 悬停预览下点击“更多”转为固定展开且不收起，固定展开时点击“更多”关闭，其余关闭路径关闭且不重复执行动作；点外关闭不抢焦点；Esc、关闭按钮与选择动作后焦点回到“更多”按钮；选择动作只执行一次并按既有宿主逻辑打开目标面板/抽屉/弹窗（条件筛选、列筛选、显示选项、选择范围菜单、按清单勾选、查看判断标准、卡片排序/显示模式、视图切换、选择本页/当前筛选切换等），目标锚定/回焦“更多”按钮行为不回归；悬停打开的收起计时不会在关闭后再次触发打开或回调。
- AC-04 [MUST] Given 视口 `≤800px`，When 点击“更多”，Then 仍渲染原生模态底部抽屉 `dialog.filter-sheet.toolbar-sheet`（无桌面气泡 `.toolbar-more-panel`），悬停不自动展开；遮罩/Esc/关闭/动作退出动画 160ms 与回焦、摘要/分区/动作模板、目标面板交接行为与改动前一致。
- AC-05 [MUST] Given 桌面使用键盘操作，When 在“更多”按 Enter/Space 打开，Then 焦点进入面板容器，Tab 可依次到达关闭按钮、正文分区控件与动作项；Esc 关闭并回焦“更多”；焦点移到面板与“更多”之外时关闭且不抢焦点；悬停/移出与键盘焦点并存时焦点在面板内不会被悬停收起定时器关闭。
- AC-06 [MUST] Given 桌面 1280 与 801px 宽视口、长内容/卡片视图多分区、或域名页推开式详情抽屉打开，When 打开“更多”气泡，Then 面板宽度与高度受视口及抽屉边界约束，标题与关闭按钮固定、仅正文滚动且全部动作可达，箭头指向触发按钮，页面横向溢出 0，不覆盖推开式抽屉。
- AC-07 [MUST] Given 域名页/账号页处于筛选生效（触发按钮计数徽标）、摘要变化、结果为空、加载/失败/忙态、跨页选择等状态，When 打开“更多”，Then 触发按钮 `aria-label`/计数徽标、面板摘要、动作项集合/禁用/忙态文案与改动前一致；`planToolbarOverflow` 的单动作回放/隐藏“更多”规则、行内动作不重复、从“更多”到选择范围菜单等交接保持；选择/批量/导出等最终动作对象与既有语义不变。
- AC-08 [MUST] Given 交付验收，When 运行 `pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算）、改动文件 Biome 与 `pnpm check`（若仍被既有未跟踪 `prototype/filter-popover-draft.html` 阻断则记录），Then 测试与构建通过；在实际入口 `http://127.0.0.1:8765/` 保模式加载最新构建（`running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，独立调用复核存活与健康），实际走查 1280 域名页/账号页气泡悬停、点击、点外、Esc、关闭、动作交接与 801/抽屉避让、390 窄屏底部抽屉不回归；实际查看截图、浏览器控制台错误 0、服务端日志无 error；`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/anchored-popover-panels.md`、`docs/design/toolbar-more-popover.md`、`docs/design/domain-toolbar-adaptive.md`、`docs/design/account-list-card-view.md`、`docs/design/table-selection-scope.md`、根 `README.md` 与规格清单同步；证据记录在仓库外并在本规格记录位置。

### 风险与恢复边界

- 影响面：`apps/web/src/components/table/ToolbarMoreSheet.tsx`、`apps/web/src/components/AnchoredPopover.tsx`、`apps/web/src/styles.css`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/pages/AccountsPage.tsx` 的 `narrow` 接线、`apps/web/test/toolbar-more-sheet.test.ts` 与相关文档；不动服务端、共享 schema、数据库、设置与其他页面。
- 风险等级：L1。纯前端浮层交互与样式变更，复用共享锚定/底部抽屉原语；挂载路径变化（portal）与悬停定时器是主要回归点，需通过键盘/点外/动作交接与窄屏回归验证覆盖；无数据迁移或权限变化。
- 恢复边界：回滚上述前端文件与文档即可恢复既有桌面居中底部弹窗；所有动作/选择/筛选数据与状态保持，无持久化清理。

### 设计说明

详见 [更多操作桌面锚定气泡与悬停触发设计](../design/toolbar-more-popover.md)（含机制图、悬停状态机、断点呈现、焦点/动作交接、复用清单与失败回滚）。设计沿用 [锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md) 的几何、点外/Esc 与回焦规则，并扩展 `AnchoredPopover` 外层 `tabIndex={-1}` 供面板容器聚焦。

### 任务

- T-01：共享 `ToolbarMoreSheet` 桌面锚定气泡与悬停/点击交互、窄屏抽屉保留、两页断点接线与样式/测试
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-06、AC-07、AC-08
  - 依赖：无
  - 范围：`ToolbarMoreSheet.tsx`、`AnchoredPopover.tsx`、`styles.css`、`DomainsPage.tsx`/`AccountsPage.tsx`（仅 `narrow={isNarrow}` 接线）、`toolbar-more-sheet.test.ts` 与设计/规格/README 文档；不改动作回调语义、服务端/共享 schema/设置/数据库
  - 完成：桌面 >800px 点击/悬停展开 360px 锚定气泡并按要求关闭回焦/交接；≤800px 保持模态底部抽屉；两页工具栏/卡片/筛选计数/选择范围等既有交互不回归；文档同步
  - 验证：单测与 DOM 标记断言；`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome；实际入口 8765 保模式加载最新构建，1280/1050/801/800/390 实际走查与截图、控制台/服务端日志检查
  - 证据：E1（`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0：shared 83、server 526 通过 + 2 skipped、desktop 21、web 237（`toolbar-more-sheet.test.ts` 8 项）、ops 30、windows 5、electron 6；`pnpm build` 退出码 0，首屏 `assets/index-BUlwyRR-.js` 373.36 kB minified / 114.83 kB gzip；改动 5 个 TS/TSX 文件与 `styles.css` Biome check 0 error；全仓 `pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error，check 内 typecheck/test 通过；证据 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-more-popover-evidence/pnpm-check.log`、`biome-errors.log`）；E2（实际入口 `http://127.0.0.1:8765/` 保模式重启加载最新构建 `meta web-build-id=my8iuvs0-epau4h7d` 与 dist 一致，Playwright 43/43 通过、`consoleErrors=0`/`pageErrors=0`/`badResponses=0`/新服务端日志错误 0：域名 1280 悬停/点击/固定/移出收起/点外/Esc/关闭/键盘 Tab 失焦/粘贴弹窗交接/推开式抽屉 12px 避让；域名 1050 紧凑气泡含 4 动作与选择范围/显示选项交接；800 抽屉与 801 气泡边界；域名与账号 390 底贴抽屉与悬停不触发；账号 1280 卡片气泡 360px/排序/卡片显示/列筛选交接；结果 `dd-more-popover-evidence/results.json`，截图 `domains-1280-hover-popover.png`、`domains-1280-click-popover.png`、`domains-1280-paste-handoff.png`、`domains-1280-drawer-avoid.png`、`domains-1050-compact-popover.png`、`accounts-1280-card-popover.png`、`domains-390-sheet.png`、`accounts-390-sheet.png`）；E3（`DESIGN.md`、`README.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/anchored-popover-panels.md`、`docs/design/toolbar-more-popover.md`、`docs/design/domain-toolbar-adaptive.md`、`docs/design/account-list-card-view.md`、`docs/design/table-selection-scope.md`、`docs/specs/README.md` 已同步；未新增设置项、接口、数据库或存储键变更）；E4（保模式重启后 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，服务端 PID 26040 `MainWindowHandle=0`，独立调用复核存活与健康；未修改既有未跟踪 `docs/references/` 与 `prototype/filter-popover-draft.html`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：全仓 `pnpm check` 仍被既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 阻断；本次改动文件 Biome/typecheck/test/build 与实际入口自验均通过

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认桌面锚定气泡 + 现有内容模板；`AnchoredPopover` 规范 | `ToolbarMoreSheet.tsx`、`styles.css` | web 单测 + 实际入口 1280 | E1（`toolbar-more-sheet.test.ts` 8 项）；E2（域名 1280 气泡 360px、role=dialog、箭头/标题/摘要/关闭/动作、无 `<dialog>`，账号 1280 卡片气泡 360px；截图 `domains-1280-hover-popover.png`、`accounts-1280-card-popover.png`） | PASS |
| AC-02 | 用户确认悬停展开 + 点击切换；`DomainTable` 悬停定时器模式 | `ToolbarMoreSheet.tsx` | 实际入口鼠标悬停/移出/跨间隙走查 + 常量测试 | E1（常量 120/200/360）；E2（45ms 未展开、约 120ms 展开不抢焦点、移入保持、移出约 200ms 收起不抢焦点；悬停预览点击固定、固定点击收起；390 悬停不展开） | PASS |
| AC-03 | 用户确认点击切换；既有面板交接与锚定规则 | `ToolbarMoreSheet.tsx`、`DomainsPage.tsx`、`AccountsPage.tsx` | 实际入口点击/点外/Esc/关闭/动作交接走查 | E2（点击/再次点击/Esc/关闭按钮/点外；粘贴弹窗、选择范围菜单、显示选项面板、列筛选抽屉交接与回焦“更多”，无重复动作；抽屉避让 12px） | PASS |
| AC-04 | 用户确认手机端抽屉保留；既有 `FilterBottomSheet` 行为 | `ToolbarMoreSheet.tsx` | web 单测 + 390 实际入口走查 | E1（`narrow: true` 抽屉标记）；E2（800 与 390 域名/账号全宽底贴抽屉、无气泡、悬停不触发、选择范围退出后交接与关闭回焦；截图 `domains-390-sheet.png`、`accounts-390-sheet.png`） | PASS |
| AC-05 | 键盘/焦点可访问基线；`SelectionScopeMenu` 失焦关闭参考 | `ToolbarMoreSheet.tsx`、`AnchoredPopover.tsx` | 实际入口键盘打开/Tab/Esc/失焦走查 | E2（Enter 打开焦点入面板、Tab 到关闭按钮与动作项、Esc 回焦“更多”、Tab 失焦关闭不抢焦点） | PASS |
| AC-06 | 共享锚定气泡几何/避让规范 | `ToolbarMoreSheet.tsx`、`styles.css`、`useAnchoredPopover.ts` | 实际入口 1280/1050/801/推开抽屉量测 | E2（1280 rect 908–1268 宽 360、below、视口内、无横向溢出；1050 与 801 视口内；抽屉打开间隙 12px；账号卡片 1280 bottom=887.6/视口 900 且正文滚动） | PASS |
| AC-07 | 既有 `ToolbarMoreSheet`/`planToolbarOverflow`/选择范围语义 | `ToolbarMoreSheet.tsx`、两页 | 既有单测 + 实际入口筛选/选择/卡片/空态走查 | E1（web 237 项与既有测试全通过，`planToolbarOverflow`/选择范围/卡片测试无回归）；E2（域名宽档 2 动作/紧凑 4 动作、账号宽档表格无“更多”/卡片分区与动作、选择范围/条件筛选/显示选项/列筛选/按清单勾选交接、摘要与计数一致） | PASS |
| AC-08 | 仓库交付门禁与实际入口验证约定 | 全部改动文件与文档 | 命令、构建预算、8765 走查与日志检查 | E1/E2/E3/E4（见任务 T-01 证据；`pnpm check` 仅被既有未跟踪原型文件阻断，改动文件 Biome/typecheck/test/build 与实际入口 43/43 自验通过；`buildChanged=false`、PID 26040 `MainWindowHandle=0`） | PASS（`pnpm check` 受既有未跟踪文件阻断，其余门禁与自验通过） |

### 规格变更记录

- 2026-12-29：新建规格，记录用户确认的桌面锚定气泡（悬停 120ms 展开/200ms 收起 + 点击切换）、域名页与账号页共享覆盖、沿用内容模板与窄屏底部抽屉保留；取代旧“>800px 居中贴底 560px 弹窗”的对应行为描述。
- 2026-12-29（实现与自验）：实际入口走查发现鼠标悬停预览展开后停顿再点击“更多”会按纯切换语义反而收起，确认调整为悬停预览下点击“更多”或焦点进入面板转为固定展开、固定展开时再次点击收起；已同步 AC-03、设计状态机与验证证据。
- 2026-12-29（验收）：用户确认验收通过，按仓库规范提交并同步。
