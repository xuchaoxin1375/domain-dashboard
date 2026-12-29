# 更多操作桌面锚定气泡与悬停触发设计

- 状态：Implemented（2026-12-29 用户确认：桌面端悬停展开 + 点击切换；覆盖域名页与账号页共享 `ToolbarMoreSheet`；沿用标题/摘要/关闭按钮/分区/动作列表内容模板，只替换外壳为锚定气泡。实现、自动化与 8765 实际入口自验完成；2026-12-29 用户验收通过并提交同步）
- 日期：2026-12-29
- 关联：[SPEC-0057](../specs/0057-toolbar-more-popover.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 工具栏“更多操作”在手机/窄屏使用模态底部抽屉合适；桌面端同样弹出居中贴底的原生 `<dialog>` 遮罩弹窗，离“更多”触发按钮较远，打断当前工具栏操作视线，桌面端用锚定气泡更连贯。
- 现有共享 `ToolbarMoreSheet` 同时被域名页与账号页使用（表格视图与卡片视图、各工具栏宽度档位），适合在共享组件内按同一 800px 断点切换桌面气泡与窄屏抽屉，避免两页行为分叉。
- 现有 `AnchoredPopover` 已提供触发按钮锚定、箭头、水平/垂直夹取、推开式抽屉避让、滚动/resize 重定位、点外/Esc 关闭与 portal 能力，可直接复用；桌面气泡沿用当前“更多操作”内容结构（标题、摘要、关闭按钮、排序/卡片显示/列表视图分区、图标/标题/说明/箭头动作列表）。

## 目标与用户结果

- 桌面端（>800px）点击或鼠标悬停“更多”后在按钮旁弹出 360px 宽锚定气泡，带指向箭头；默认与工具栏/内容紧凑衔接，无遮罩、不锁页面滚动。
- 悬停触发：鼠标悬停“更多”约 120ms 自动展开，移出按钮与气泡约 200ms 后收起；指针跨过 12px 间距进入气泡时保持展开；触屏指针不触发悬停。
- 点击触发：点击“更多”展开/收起；键盘 Enter/Space 可展开，展开后焦点进入气泡，Esc 关闭并回焦触发按钮；点外关闭不抢焦点；关闭按钮与选择动作后回焦触发按钮。
- 窄屏/手机（≤800px）保持现有模态底部抽屉：底部贴底、遮罩、退出过渡、遮罩/Esc/关闭/动作回焦行为不变。
- 气泡内容、动作来源、计数徽标、禁用/忙态与从“更多”打开的后续面板（条件筛选、列筛选、显示选项、选择范围菜单、按清单勾选、查看判断标准等）语义不变；选中动作先收起气泡，再由宿主打开目标面板并锚定/回焦“更多”按钮。

## 非目标

- 不改变任何动作的业务语义、筛选/选择作用域、导出/批量请求、URL/接口/数据库/设置或存储键。
- 不改变窄屏底部抽屉、搜索弹窗、列筛选抽屉、卡片详情面板、确认弹窗等其他浮层形态。
- 不新增桌面端宽度持久化、pin 固定状态或设置项；不改变工具栏宽度分档阈值（`740/920`）与 `planToolbarOverflow` 收纳规则。
- 不修改 `TableLabPage` 或未使用 `ToolbarMoreSheet` 的其他页面浮层。

## 参考实现与复用清单（动手门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx) 的 `AnchoredPopover` 360px 三段式气泡与关闭/回焦处理；[`SelectionScopeMenu.tsx`](../../apps/web/src/components/table/SelectionScopeMenu.tsx) 的 portal 锚定菜单与点外/Esc/回焦规则；[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 的 150/180ms 悬停定时器与指针类型过滤；现有 [`ToolbarMoreSheet.tsx`](../../apps/web/src/components/table/ToolbarMoreSheet.tsx) 的动作列表/分区/摘要与退出后动作衔接 |
| 复用原语 | `AnchoredPopover`（`portal`、`role="dialog"`、`maxWidth=360`、`.popover-panel`/`.popover-arrow`/`.popover-body`）、`.toolbar-sheet-summary`/`.toolbar-sheet-extra`/`.toolbar-sheet-section`/`.toolbar-sheet-actions`/`.toolbar-sheet-action*` 动作与分区模板、`FilterBottomSheet`（≤800px 窄屏继续复用）、`ToolbarInlineAction`、`Icon`、`useMediaQuery`（组件未显式传入 `narrow` 时的 800px 断点回退，页面传入既有 `isNarrow`） |
| 新增实现 | `ToolbarMoreSheet` 桌面锚定气泡分支、悬停开合定时器与来源区分、桌面焦点进入/回焦；`.toolbar-more-panel`/`.toolbar-more-head`/`.toolbar-more-body`/`.toolbar-more-close` 共享样式（复用 `.popover-panel` 与 `.toolbar-sheet-*`）；`AnchoredPopover` 外层补 `tabIndex={-1}` 以支持程序化聚焦对话框容器；`toolbar-more-sheet.test.ts` 桌面/窄屏分支与 hover 常量测试 |
| 与参考实现的差异 | `DisplayPanel` 气泡不自动移动焦点且非 portal；本气泡因 portal 到 `body`（避开吸顶工具栏/表格卡片裁剪），点击/键盘打开时把焦点移入面板，Tab 可依次到达关闭按钮、分区控件与动作项；悬停打开不抢焦点。`SelectionScopeMenu` 为 `role="menu"`、320px、无表单控件；本气泡含 `<select>` 与视图切换，使用 `role="dialog"`、360px，沿用底部抽屉的内容模板。 |

## 交互与状态契约

### 断点与呈现

| 视口 / 上下文 | 呈现 | 触发与关闭 |
| --- | --- | --- |
| 桌面 >800px（域名页、账号页共用 `ToolbarMoreSheet`，含卡片视图/紧凑工具栏档位） | `AnchoredPopover`（portal 到 `body`、360px 宽、`role="dialog"`、带箭头） | 鼠标悬停约 120ms 展开（不抢焦点）＋点击切换；移出按钮与气泡约 200ms 收起（来源为悬停且焦点不在面板内）；点外不抢焦点关闭；Esc/关闭按钮/选择动作回焦“更多”按钮 |
| 窄屏 ≤800px（手机） | 原生 `<dialog>` 模态底部抽屉 `FilterBottomSheet`（`.toolbar-sheet`） | 保持现状：仅点击打开，无悬停自动展开；遮罩/Esc/关闭/动作/退出动画与回焦不变 |
| 展开期间跨 800px 断点 | 关闭当前浮层 | 不把桌面气泡瞬间替换为模态抽屉或反向替换 |

- 使用 `narrow?: boolean` 显式覆盖（域名页/账号页传入既有 `isNarrow = (max-width: 800px)`），未传时组件用 `useMediaQuery("(max-width: 800px)")` 回退；SSR/测试默认桌面气泡。
- 触发按钮 `aria-haspopup="dialog"`、`aria-expanded`、打开时 `aria-controls` 指向面板 id，`aria-label`/`title` 保留生效筛选计数语义；`toolbar-more-trigger[aria-expanded="true"]` 使用既有活动底色提示。

### 悬停与点击状态机

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> HoverPending: 鼠标 pointerenter “更多”（pointerType=mouse）
  HoverPending --> Closed: pointerleave / 120ms 内点击后已开 / 断开连接
  HoverPending --> OpenHover: 120ms 定时到，onBeforeOpen + 打开（不改焦点）
  Closed --> OpenPinned: 点击/Enter/Space，onBeforeOpen + 打开，焦点进入面板
  OpenHover --> OpenHover: pointerenter 气泡 / 焦点进入面板（取消收起）
  OpenHover --> ClosePending: pointerleave 气泡或触发按钮（焦点不在面板）
  ClosePending --> OpenHover: pointerenter 触发按钮或气泡
  ClosePending --> Closed: 200ms 定时到，onOpenChange(false)（不抢焦点）
  OpenHover --> OpenPinned: 点击“更多”（转为固定来源，保持展开）/ 焦点进入面板
  OpenHover --> Closed: Esc / 点外 / 关闭按钮 / 选择动作
  OpenPinned --> Closed: 点击“更多”切换 / Esc / 点外 / 关闭按钮 / 选择动作 / 焦点移出面板
  OpenHover --> Closed: 指针离开且焦点移出（或 200ms 后）
```

- 悬停延迟常量 `TOOLBAR_MORE_HOVER_OPEN_DELAY_MS=120`、`TOOLBAR_MORE_HOVER_CLOSE_DELAY_MS=200`；仅处理 `pointerType === "mouse"`，触屏/笔不多次触发。`Closed` 时鼠标悬停打开来源记为 `hover`；点击或键盘打开来源记为 `trigger`（持久，不因鼠标移出自动关闭）；悬停展开后点击“更多”、点击面板内控件或焦点进入面板均转为固定来源。
- 悬停打开的收起条件：来源为 `hover` 且焦点不在面板内；面板 `onFocus` 取消待收起定时器。点击/键盘打开时首次渲染后聚焦面板容器（`tabIndex=-1`），Tab 进入关闭按钮与正文控件；面板 `onBlur` 焦点移到面板与“更多”按钮之外时关闭且不抢焦点（与选择范围菜单的失焦关闭一致）。
- 点击“更多”：关闭时立即打开（来源 `trigger`）；悬停预览已展开时点击保持展开并转为 `trigger` 固定来源（用户先移入停顿看到气泡、再点击“更多”不会反而收起）；已由点击/键盘打开时再次点击收起。点击悬停打开的气泡内控件后焦点进入面板，或指针移入面板后焦点进入时，也按固定展开处理，不因移出自动关闭。
- 选择动作：桌面气泡立即关闭并回焦“更多”按钮后执行 `item.onSelect()`（宿主下一帧打开目标面板/抽屉/弹窗；锚定面板继续使用 `actionTriggerRef = moreTriggerRef`）；窄屏抽屉沿用原有 160ms 退出动画结束后再执行 `onSelect()` 的流程，不重复或提前触发。
- 点外/Esc 由 `AnchoredPopover` 统一处理：`escape` 关闭并回焦“更多”；`outside` 关闭且不抢焦点；`Escape` 尊重其他已打开 `<dialog>` 与内部控件 `defaultPrevented`。

### 桌面气泡内容与布局

- 面板结构：固定头部（`更多操作` 标题 + 关闭按钮）→ 唯一滚动 `.popover-body`（摘要 → 可选分区 `children` → `.toolbar-sheet-actions` 动作列表）；标题/关闭始终可见，内容超高时仅正文滚动，使用 `.toolbar-sheet-action*` 既有模板（图标、标题、说明、计数徽标、箭头）与 `.toolbar-sheet-section*` 分区模板，不新造近似动作行。
- 宽度 360px（`TOOLBAR_MORE_PANEL_WIDTH=360`），由 `useAnchoredPopover` 按视口左右 12px 余量与推开式抽屉左缘 12px 间距夹取/必要时收缩；默认在触发按钮下方间隔 12px，空间不足时翻到上方；箭头指向按钮中心；`portal` 到 `body` 使用视口 `fixed` 坐标，不被吸顶工具栏或 `.table-card { overflow: clip }` 裁剪，`z-index` 沿用 `.popover-panel` 的 30（低于顶栏 50、侧栏 40、推开式抽屉 45，靠几何避让）。
- 桌面样式只新增 `.popover-panel.toolbar-more-panel` 的外壳 padding/宽度与头部/正文布局、28px 关闭按钮；动作图标/标题/说明/计数徽标继续复用 `.toolbar-sheet-action*`（原 `FilterBottomSheet` 内容结构与窄屏表现不变）。关闭按钮可访问名 `关闭更多操作`，点击后关闭并回焦“更多”。

### 失败与回滚

- 无服务端、数据库、设置或存储键变化；回滚只需恢复 `ToolbarMoreSheet.tsx`、`styles.css`、`AnchoredPopover.tsx` 与两页 `narrow` prop 接线，窄屏抽屉与所有动作语义不受影响。
- 无法取得触发按钮（`triggerRef`/内部 ref 均为空）时 `AnchoredPopover` 退化为未锚定面板（无箭头、上方/可用区域定位），内容仍可操作；定位/定时器异常不影响关闭、Esc 或动作执行；组件卸载/关闭时清理悬停定时器，避免延迟打开或重复回调。
- 超长内容由 `.popover-body` 单一滚动；801px 窄桌面与推开式抽屉打开时面板宽度/高度受可用空间约束，不产生页面横向溢出或覆盖抽屉。

## 验证计划

- 自动化：`toolbar-more-sheet.test.ts` 覆盖桌面/窄屏分支标记、触发属性、内容模板与关闭按钮；`pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算检查）、改动文件 Biome；如全仓 `pnpm check` 仍被既有未跟踪 `prototype/filter-popover-draft.html` 阻断则如实记录。
- 实际入口 `http://127.0.0.1:8765/`（保持 `mode=lan`/`authMode=password`/`0.0.0.0:8765`）：加载最新构建，1280 走查域名页与账号页（表格、卡片）的“更多”锚定气泡位置/宽度/箭头/滚动、悬停 120ms 展开与移出 200ms 收起、跨间隙保持、点击切换、Esc/点外/关闭按钮/动作回焦、选择“选择范围/条件筛选/显示选项/查看判断标准/按清单勾选”后的弹出顺序与锚定、筛选计数徽标与摘要；390 走查窄屏底部抽屉与悬停不触发；801px/抽屉打开时不溢出；页面横向溢出 0、浏览器控制台错误 0、服务端日志无 error，证据保存仓库外。

## 验证记录（2026-12-29，自验完成并经用户验收）

- 自动化：`pnpm typecheck` 退出码 0；`pnpm test` 通过（shared 83、server 526 通过 + 2 skipped、desktop 21、web 237（`toolbar-more-sheet.test.ts` 8 项，含桌面气泡/窄屏抽屉分支）、ops 30、windows 5、electron 6）；`pnpm build` 退出码 0，web 首屏预算通过（`assets/index-BUlwyRR-.js` 373.36 kB minified / 114.83 kB gzip，总 373.36 kB / 114.83 kB）；改动 5 个 TS/TSX 文件与 `styles.css` Biome check 0 error；全仓 `pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error（check 内 typecheck/test 已通过），证据 `pnpm-check.log`、`biome-errors.log`。
- 实际入口（`http://127.0.0.1:8765/`，保模式重启加载最新构建：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，服务端 PID 26040 `MainWindowHandle=0`；页面 `meta[name=web-build-id]`=`my8iuvs0-epau4h7d` 与 dist 一致）：Playwright 走查 43/43 通过，`consoleErrors=0`、`pageErrors=0`、`badResponses=0`、新服务端日志错误 0：
  - 域名 1280 表格视图：悬停 45ms 未展开、约 120ms 后展开为 `role="dialog"` 的 360px 气泡（rect 908–1268，top 276.6，bottom 490，below 触发按钮；箭头中心与触发按钮中心差 <1px；标题“更多操作”、摘要“共 2,082 个域名”、关闭按钮“关闭更多操作”、动作“按清单勾选/全选当前筛选结果（2082）”，无 `<dialog>`/遮罩）；悬停不抢焦点；移入气泡保持、移出约 200ms 收起不抢焦点；悬停预览点击“更多”转为固定展开，固定展开点击收起；点击/键盘 Enter 打开后焦点进入面板，Tab 可达关闭按钮与动作项，Esc/关闭按钮/选择动作回焦“更多”，点外关闭与 Tab 失焦关闭不抢焦点；选择“按清单勾选”先关闭气泡再打开粘贴弹窗，关闭弹窗回焦“更多”；推开式详情抽屉打开时气泡右缘停在抽屉左缘前 12px 且不越出视口（rect 与 drawer 间隙 ≥10.5px，实际 12px）。
  - 域名 1050 紧凑工具栏（桌面 >800px）：气泡 360px、含“列表视图”分区与 4 个动作；选择“选择范围”先关闭气泡再打开锚定菜单（Esc 回焦“更多”）；选择“显示选项”先关闭气泡再打开 360px 锚定面板（Esc 回焦“更多”）；800px 边界为全宽底部抽屉、801px 边界为锚定气泡（视口内、无横向溢出）。
  - 域名 390 手机：悬停不展开；点击打开全宽 390 贴底 `dialog.filter-sheet.toolbar-sheet`（bottom=844、无 `.toolbar-more-panel`，标题/摘要/排序/卡片显示/列表视图分区与动作同源）；选择“选择范围”先完成抽屉退出再打开菜单（视口内），Esc/关闭按钮回焦“更多”。
  - 账号 1280：宽档表格视图无“更多”（既有收纳不变）；切卡片视图后气泡 360px（rect 908–1268，top 524.6，bottom 887.6 = 视口 900 − 12px 余量，正文可滚动），含“排序”“卡片显示”分区与“列筛选/选择本页全部 50 个账号”动作；悬停移出收起；选择“列筛选”先关闭气泡再打开“筛选账号”抽屉，关闭后回焦“更多”。账号 390 手机保持全宽底贴抽屉与卡片分区。
  - 截图（仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-more-popover-evidence/`）：`domains-1280-hover-popover.png`、`domains-1280-click-popover.png`、`domains-1280-paste-handoff.png`、`domains-1280-drawer-avoid.png`、`domains-1050-compact-popover.png`、`accounts-1280-card-popover.png`、`domains-390-sheet.png`、`accounts-390-sheet.png`；结果 `results.json`、脚本 `verify_more_popover_final.py`。
- 文档：`DESIGN.md`、`README.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/anchored-popover-panels.md`、`docs/design/domain-toolbar-adaptive.md`、`docs/design/account-list-card-view.md`、`docs/design/table-selection-scope.md`、`docs/specs/README.md` 与本设计/SPEC-0057 已同步；未修改既有未跟踪 `docs/references/` 与 `prototype/filter-popover-draft.html`。
