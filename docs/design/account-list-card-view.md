## 账号列表卡片视图、卡片详情与工具栏自适应设计

- 状态：Implemented（2026-12-27 已实现并完成自动化、构建与 8765 实际入口走查；2026-12-29 按 SPEC-0056 验收后调整，中/宽档行内增加“选择范围”菜单并替代原宽档表格直接筛选切换按钮，紧凑/窄屏经“更多操作”打开同一菜单）
- 日期：2026-12-27
- 关联：[SPEC-0051](../specs/0051-account-list-card-view.md)、[SPEC-0057](../specs/0057-toolbar-more-popover.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[域名列表视图切换设计](domain-view-switch.md)、[域名卡片显示模式设计](domain-card-display-mode.md)、[域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md)
> 2026-12-29 按 [SPEC-0057](../specs/0057-toolbar-more-popover.md) 更新：`ToolbarMoreSheet` 在桌面 >800px 改为 360px 锚定气泡（悬停约 120ms 展开/移出约 200ms 收起、点击切换、Esc/关闭/选择回焦“更多”），≤800px 仍为 `FilterBottomSheet` 全宽底部抽屉；工具栏分档、`planToolbarOverflow`、动作项/分区与交接目标面板语义不变，下文桌面语境的“更多操作弹窗”按锚定气泡理解。

### 目标与非目标

- 目标：将域名页已验收的“表格 / 卡片视图、简洁 / 详细卡片、卡片详情面板、单行自适应工具栏与更多操作弹窗”复用到 `/accounts`，同时验证共享抽象原语在第二个列表页的复用边界。
- 用户/角色：在桌面与窄屏设备上筛选、查看、同步与维护本地账号配置的管理员。
- 成功结果：
  - 账号页支持“表格视图 / 卡片视图”切换：无显式偏好时 `≤800px` 默认卡片、`>800px` 默认表格；手动选择持久化并优先于断点；只挂载一种视图 DOM，切换不丢失搜索、两层筛选、排序、页码、每页条数、跨页选择或显示选项。
  - 卡片支持“简洁 / 详细”密度：默认简洁，独立持久化；详细模式固定展示全部 12 项账号业务字段与原始状态/最近错误，忽略显示选项的列显隐与列顺序；简洁卡片不内联展开。
  - 简洁卡片“更多字段与操作”打开共享 `CardDetailPanel`：桌面 `>800px` 为推开式右侧抽屉（非模态、主内容收缩让位），窄屏 `≤800px` 为模态全宽底部弹窗；底栏“编辑账号配置”先退出面板再打开账号配置弹窗并定位到该账号；关闭/Esc/遮罩后回焦“更多字段与操作”按钮。
  - 账号页工具栏全宽度单行，按 `.toolbar.clientWidth` 三档自适应；行内入口与“更多操作”弹窗项同源互斥；卡片视图所有宽度在“更多操作”内提供排序、卡片显示、选择本页全部账号、列筛选等列表头等价入口；表格视图不渲染卡片专属分区与动作。
  - 共享层完成第二轮抽象：新增通用 `CardDetailPanel`、`CardListOptions`，`useToolbarTier` 支持阈值参数，域名与账号共用 `.data-card*` 卡片样式与 `.card-detail-panel`/`.card-detail-push`/`body.card-detail-pushed` 详情面板协议；域名页行为与既有测试等价迁移。
- 非目标：
  - 不改变账号数据模型、接口、导出、筛选/排序/批量同步语义，不新增后端字段或接口。
  - 不改动域名页业务字段、卡片文案或显示选项协议；域名页仅迁移到共享类名与通用组件，行为不变。
  - 不新增账号独立详情页/路由；“查看详情/编辑账号配置”复用现有账号配置弹窗。
  - 不为账号卡片新增近似卡片 CSS、私有分页底栏或第二套切换控件。

### 参考实现与复用清单（动手门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的工具栏分档/更多弹窗/搜索弹窗/行内面板锚定；[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 的卡片渲染与详情面板入口；[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 既有账号表、筛选、排序、选择、导出与批量条协议；[`TableFooter.tsx`](../../apps/web/src/components/table/TableFooter.tsx)、[`TableScrollbar.tsx`](../../apps/web/src/components/table/TableScrollbar.tsx)、[`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx) |
| 复用原语 | `ViewModeToggle` / `useViewMode` / `view-mode.ts`（新增 `ACCOUNTS_VIEW_MODE_STORAGE_KEY`）；`CardDisplayModeToggle` / `useCardDisplayMode` / `card-display-mode.ts`（新增 `ACCOUNTS_CARD_DISPLAY_MODE_STORAGE_KEY`）；`ToolbarMoreSheet`、`FilterBottomSheet`（含退出交接）、`FilterGroupTabsPanel`、`FilterConditionsPanel`、`DisplayPanel`、`SplitButton`、`TableFooter`、`TablePagination`、`TableScrollbar`、`ProviderBadge`、`AccountStatusCell`、`kind-badge`、`.btn`/`.icon-btn`/`.row-check`/`.bulk-bar`/`.chip`/`.view-switch`/`.toolbar-sheet-*` |
| 新增共享实现 | [`CardDetailPanel.tsx`](../../apps/web/src/components/table/CardDetailPanel.tsx)（通用推开/底部详情面板与动作延后执行）；[`CardListOptions.tsx`](../../apps/web/src/components/table/CardListOptions.tsx)（通用排序 + 卡片显示分区）；[`ToolbarMoreSheet.tsx`](../../apps/web/src/components/table/ToolbarMoreSheet.tsx) 增加 `ToolbarInlineAction`、`showTrigger` 与空内容不渲染；[`toolbar-overflow.ts`](../../apps/web/src/lib/toolbar-overflow.ts)（`planToolbarOverflow` 单动作回放/空更多决策）；`use-toolbar-tier.ts` 增加 `ToolbarTierThresholds` 与 `useToolbarTier(ref, thresholds?)`（域名默认阈值保持 `740/920`）；`styles.css` 将 `.domain-cards`/`.domain-card*`/`.domain-card-more-*` 提升为 `.data-cards`/`.data-card*`/`.card-detail-panel`/`.card-detail-push`/`body.card-detail-pushed` 与 `--card-detail-drawer-width`；`AccountStatusCell` 增加 `showScope`（无列头场景显示“账号：”前缀）；`AccountCardList.tsx`、`account-card-fields.ts` 与 `AccountCardList` 纯函数/渲染测试 |
| 域名页迁移 | `DomainCardMorePanel` 改为 `CardDetailPanel` 薄封装；`DomainCardListOptions` 改为 `CardListOptions` 薄封装；`DomainTable` 卡片类名迁移到 `data-card*`；`useAnchoredPopover` 右边界识别 `dialog.card-detail-push[open]`；`domain-card-*` 选择器测试与说明同步 |
| 与参考实现的差异 | 账号页卡片没有独立“详情抽屉”，详情面板主操作改为“编辑账号配置”（退出后打开现有账号配置弹窗定位账号），次操作“复制账号 ID”；卡片头部保留选择、头像/账号名/ID、带范围前缀连接状态与真实/Mock 徽标，操作行承载同步、测试连接、账单、跳过全量、编辑与移除；简洁摘要字段为注册商 + 依显示选项显隐的域名数/最后同步；详细字段 12 项包含上次检查、跳过全量、账号类型、资料四项、原始状态与最近错误；账号页工具栏没有分类下拉，宽/中档保留导出 SplitButton，紧凑档导出移入更多弹窗 |

### 关键决策

#### 视图切换与持久化

- `ListViewMode = "table" | "card"`；账号存储键 `domain-dashboard.accounts-view-mode.v1`，与域名页键独立；无存储/非法值/读写异常按断点默认（`≤800px` 卡片、`>800px` 表格）。
- 卡片显示模式存储键 `domain-dashboard.accounts-card-display-mode.v1`，默认 `compact`；与视图偏好独立，切到表格视图不清除密度偏好。
- 切换只挂载一种视图：卡片视图不渲染 `.table-scroll` 表格、代理横向滚动条与吸顶表头；表格视图不渲染卡片与卡片专属“更多操作”分区/动作。切换保留 URL 查询、筛选 chips、排序、分页、跨页选择与显示选项；切到卡片时关闭不再存在的列头筛选气泡但保留已生效条件。
- 账号页卡片视图默认不再显示顶部控制条；排序、卡片显示、选择本页全部账号、列筛选等入口统一进入“更多操作”弹窗。

#### 账号卡片字段与操作

| 场景 | 内容 |
| --- | --- |
| 卡片头与徽标 | 选择 checkbox、头像、账号名称与稳定 ID（省略并保留 `title`）、`AccountStatusCell`（`showScope` 显示“账号：”）、`kind-badge`（真实 / Mock） |
| 简洁摘要 | `注册商`（必显）与按显示选项列显隐决定的 `域名数`、`最后同步`，使用 `dl.detail-pairs.data-card-fields` |
| 详细字段（固定顺序） | 注册商、域名数、最后同步、上次检查、跳过全量、账号类型、登录名、注册邮箱、账号名称、外部 ID、原始状态、最近错误；忽略列显隐/顺序 |
| 简洁“更多字段与操作”面板 | 其余已启用的可选列（登录名/注册邮箱/账号名称/外部 ID/跳过全量，按列顺序）+ 上次检查、最近错误、原始状态；标题 `${account.label} · 更多字段`，徽标显示连接状态与账号类型 |
| 卡片操作行 | 同步（仅 live；运行/排队态显示同步中/排队中）、测试连接、账单（支持的注册商）、跳过全量 checkbox（认证失败/手动标记）、编辑（打开账号配置定位）、移除（同步中禁用） |
| 详情面板底栏 | `复制账号 ID`（立即复制并保留面板）与 `编辑账号配置`（先播放退出过渡并卸载，再打开账号配置弹窗定位账号） |

- 字段口径复用 `accountProfileCellDisplay`（`config` 来源保留 `.subtle` 与“来自配置文件预填充” `title`）、`relativeTime`/`formatDateTime`、`syncPaused` 与 `PROVIDER_AUTH` 阻断语义；原始错误保留 `code · message（时间）`，无错误显示 `—`。
- 详情面板复用通用 `CardDetailPanel`：桌面 `>800px` 非模态 `dialog.show()` 推开抽屉（宽 `clamp(270px, 30vw, 360px)`，停靠顶栏下方，`body.card-detail-pushed` 让 `.main` 收缩让位；`useAnchoredPopover` 避让），`≤800px` 模态 `showModal()` 全宽底部弹窗（遮罩、拖动条）；打开不改变卡片自身高度；退出时保持挂载写 `data-state="closing"`、`pointer-events:none`，等 `card-detail-push-out`/`filter-sheet-down` 动画结束或 240ms 兜底后再卸载、移除 pushed、回焦触发按钮并执行延后动作；`prefers-reduced-motion` 下顺序与终态不变。

#### 工具栏分档与“更多操作”

- 账号页 `.toolbar.toolbar-compact` 全宽度单行；按 `.toolbar.clientWidth`（`useToolbarTier`，账号阈值 `ACCOUNT_TOOLBAR_TIER_THRESHOLDS = { medium: 740, wide: 920 }`）分档；视口 `≤800px` 强制紧凑并显示 `.search-trigger` 图标按钮 + 搜索底部弹窗（`#account-search-panel`，自动聚焦输入、Enter/完成/Esc/遮罩关闭回焦，输入防抖更新 `q`/chips，激活态与可访问名）。

| 工具栏容器宽度 | 行内常驻（搜索之后） | “更多操作”弹窗内 |
| --- | --- | --- |
| `< 740px` 或视口 `≤800px` | 搜索（>800px 内联 / ≤800px 图标按钮）、更多 | 条件筛选、列筛选（窄屏或卡片视图可用时）、显示选项、选择范围、导出账号 XLSX/CSV（有匹配账号时）、视图切换区；卡片视图另有排序/卡片显示分区与选择本页全部账号动作 |
| `740–919px` | 搜索、条件筛选（带计数徽标）、显示选项、选择范围、导出账号 XLSX SplitButton、更多 | 同紧凑档但移除条件筛选/显示选项/选择范围/导出；列筛选可用时保留；卡片视图另有排序/卡片显示与选择本页全部账号；非宽档保留列表视图切换区 |
| `≥ 920px` | 搜索、条件筛选、显示选项、选择范围、导出账号 XLSX SplitButton、`ViewModeToggle`（表格视图/卡片视图）；卡片视图保留“更多” | 表格视图无剩余动作，不渲染“更多”；卡片视图“更多”含排序/卡片显示分区与列筛选（窄屏或卡片视图可用时）、选择本页全部账号；不渲染列表视图区 |

- 收纳补充规则（避免机械收纳）：使用 `planToolbarOverflow(items, hasSections)` 决定“更多”是否存在——有附加分区（卡片排序/卡片显示、列表视图切换等）或动作不少于 2 项时保留“更多”；没有动作也没有分区时不渲染“更多”；没有附加分区且只剩 1 个动作时，使用共享 `ToolbarInlineAction` 把该动作直接放在行内并隐藏“更多”，不再弹出只含一项的“更多操作”（2026-12-29 后账号宽档表格视图因“全选/取消当前筛选”已收进行内“选择范围”菜单而无剩余动作，`showMore=false`）。行内回放按钮复用 `.btn.btn-secondary.btn-sm.toolbar-inline-action` 的图标/标签/计数徽标与可访问名（`title` 带动作说明），无“更多”时作为行内最后一项右对齐（`.toolbar-inline-action:last-child` / `.toolbar-inline-view-switch:last-child`）。`ToolbarMoreSheet` 支持 `showTrigger={false}`，可在保留组件实例完成弹窗退出动画的同时隐藏触发按钮；空内容默认不渲染触发按钮。卡片视图因含排序/卡片显示分区与多个动作，在所有宽度继续保留“更多”。
- 行内面板复用 `actionTriggerRef`：行内条件筛选/显示选项/选择范围锚定并回焦对应行内按钮；从“更多操作”打开时锚定并回焦“更多”按钮（选择范围在弹窗退出完成后打开锚定菜单）；面板打开/Esc/应用/完成/选择后焦点回对应触发按钮。弹窗动作项与行内入口同源互斥、动作项在弹窗退出卸载后执行（`requestMoreAction` 下一帧打开条件/列筛选/显示面板或选择范围菜单；选择/导出/视图/排序/密度变更在退出遮挡下完成并回焦“更多”）。
- 卡片视图在“更多操作”弹窗摘要后渲染 `CardListOptions` 的“排序”（选项由当前可见列生成，保留显示选项顺序与 `sort:order` URL 参数）与“卡片显示”（`CardDisplayModeToggle`）；卡片视图动作列表固定包含“选择本页全部账号/取消本页已选”（当前页有账号时）；“选择范围”在中/宽档工具栏行内提供、紧凑/窄屏在“更多操作”提供（打开后菜单含全选/取消、反选与仅选当前筛选结果，跨页作用于当前筛选结果），行内化后弹窗不重复提供直接“全选/取消当前筛选”。
- 计数文案同时显示在页头 meta（`共 N 个账号（全部 M 个）`）与“更多操作”弹窗摘要；工具栏 live region 继续播报筛选计数。
- 推开式详情面板打开时 `.main` 变窄，工具栏按实际 `clientWidth` 自动降到紧凑档（仅搜索 + 更多）；关闭或切换视图后恢复原档位，不冻结分档状态。

### 机制图

```mermaid
flowchart LR
  A["工具栏容器宽度<br>.toolbar.clientWidth"] --> B{"分档（740 / 920）"}
  B -- "<740 或 ≤800 视口" --> C["紧凑档<br>搜索 + 更多"]
  B -- "740–919" --> D["中档<br>+ 条件筛选 / 显示选项 / 导出"]
  B -- "≥920" --> E["宽档<br>+ 表格 / 卡片视图切换"]
  C --> F["ToolbarMoreSheet"]
  D --> F
  E --> F
  F --> G["条件筛选 / 列筛选 / 显示选项 / 选择范围"]
  F --> H["卡片视图：排序 · 卡片显示 · 选择本页"]
```

```mermaid
sequenceDiagram
  participant U as 用户
  participant P as AccountsPage
  participant L as AccountCardList
  participant D as CardDetailPanel
  participant I as AccountImportDialog
  U->>L: 点击“更多字段与操作”
  L->>D: 打开（>800px show() / ≤800px showModal()）
  D->>D: body.card-detail-pushed（仅推开形态）
  U->>D: 点击“编辑账号配置”
  D->>D: data-state="closing"，保持布局与 pushed
  D->>D: animationend/兜底后卸载并回焦卡片按钮
  D->>I: 执行延后动作：打开账号配置并定位账号
```

### 第二轮复用评估（实现后）

- 直接复用的部分成本最低：`ViewModeToggle`/`useViewMode`、`CardDisplayModeToggle`/`useCardDisplayMode`、`ToolbarMoreSheet`、`FilterBottomSheet` 与既有 `FilterGroupTabsPanel`/`DisplayPanel` 只需传入账号存储键、文案与动作，接入期间未改动其行为；`ToolbarMoreSheet` 的退出后再执行动作和 `FilterBottomSheet` 的关闭回焦可直接承接新页面。
- 需要先补共享层的部分：`DomainCardMorePanel` 与 `DomainCardListOptions` 第一版仍绑定域名类型/徽标/排序项，`.domain-card*` 样式也是域名命名；`useToolbarTier` 阈值写死域名实测值。本次抽出 `CardDetailPanel`、`CardListOptions`、阈值参数与 `.data-card*`/`.card-detail-*` 共享协议后，账号页只保留 `account-card-fields.ts`（字段口径）、`AccountCardList.tsx`（账号动作行/徽标/底栏动作）和 `AccountsPage.tsx` 的接线，没有复制面板/排序切换/弹窗定位逻辑。
- 仍属页面业务的差异：详情面板底栏动作（账号为“编辑账号配置”而非打开独立详情抽屉）、卡片字段集合与排序选项、操作行动作集、工具栏是否保留导出 SplitButton；这些由页面传入 props/回调即可，不污染通用组件。
- 发现并修正的共享层细节：账号页在数据加载完成后才挂载工具栏，`useToolbarTier` 首轮 effect 读不到 `ref.current` 会一直停在紧凑档；已改为每次提交同步实际节点并在节点/阈值变化时重建 `ResizeObserver`，域名页与账号页均受益。
- 第二轮发现的“机械收纳”问题：按档位把动作收进“更多操作”后，宽档表格视图的“更多”里只剩一个动作（账号页为“全选当前筛选结果/取消当前筛选已选”；域名页原为“按清单勾选”，SPEC-0056 后域名表格视图因另有“全选当前筛选结果”两个动作保留“更多”，仅结果为空时回放“按清单勾选”），弹窗本身反而增加一步。已用 `planToolbarOverflow` 统一改为“单动作且无附加分区就回放到行内并隐藏更多；无内容不渲染更多；多动作或带分区才保留弹窗”；卡片视图仍保留“更多”。同时 `ToolbarMoreSheet` 支持 `showTrigger=false`，保证弹窗已打开时隐藏触发按钮仍能完成退出过渡。

### 失败与恢复边界

- 存储不可用/损坏：视图与卡片密度按断点/简洁默认；写入失败保留本次会话状态，刷新后回到上次有效值或默认；清除两个账号存储键即恢复默认。
- `ResizeObserver` 不可用或工具栏晚挂载：`useToolbarTier` 在每次提交后同步实际节点并读取 `clientWidth`，无法观察时停留在首次读取档位；所有动作始终在“更多操作”可达，重新渲染/缩放后重试。
- 详情面板动画事件缺失：240ms 超时兜底完成关闭/延后动作；切换视图导致卡片卸载时面板清理关闭 dialog 并移除 `body.card-detail-pushed`。
- 回滚：可回退 AccountsPage、AccountCardList、account-card-fields、共享新组件与样式/文档；不涉及服务端、数据库与既有本地偏好键迁移。

### 验证计划

- 单元测试：`apps/web/test/account-card-fields.test.ts`（12 项详细字段顺序、资料预填充标题、跳过/错误/未知值、摘要与更多字段键、排序选项含隐藏列过滤）；`apps/web/test/account-card-list.test.ts`（简洁/详细卡片渲染、隐藏列下详细仍完整、隐藏可选列时摘要省略、Mock 无同步按钮、操作与选择标记）；`apps/web/test/card-list-options.test.ts`（通用分区/optgroup/自定义标签）；`apps/web/test/toolbar-tier.test.ts`（自定义阈值）；`apps/web/test/toolbar-overflow.test.ts`（单动作回放、空更多隐藏、多动作/带分区保留）；`apps/web/test/toolbar-more-sheet.test.ts`（空内容不渲染、`showTrigger=false` 保留退出、`ToolbarInlineAction` 属性）；域名卡片测试迁移到 `data-card-*` 与 `card-detail-panel`。
- 实际入口 `http://127.0.0.1:8765/accounts`：1280 宽档表格视图行内搜索/条件筛选/显示选项/导出/视图切换/“全选当前筛选（52）”，无“更多”按钮；中档 900 表格“更多”保留列表视图区 + 全选当前筛选；1200/1100 中档、1050/1000/801 紧凑、900 中档（实测 `.toolbar` 宽度 932/852/752/702/652/645/744，均单行 36px、页面横向溢出 0）；卡片视图无顶部控制条，更多弹窗含排序（20 项）、卡片显示、列筛选、全选当前筛选与选择本页全部；选择排序 `account:asc` 写入 URL 并回焦“更多”；详细模式展示 12 项字段并持久化；1280 推开通开抽屉（360px，主内容 1022→662，右缘相邻不重叠、无遮罩、卡片高度不变）、关闭/Esc 回焦与 pushed 移除，点击“编辑账号配置”先退出再打开账号配置并定位；390 默认卡片、搜索图标 + 搜索底部弹窗（输入更新 `q`/chips、激活态、Esc 回焦）、更多弹窗（排序/卡片显示/列表视图 + 全部动作）、详情模态底部弹窗（全宽贴底、底栏可见）、窄屏表格视图仅容器内横滚且更多弹窗不含卡片专属项；控制台错误 0。
- 自动化：`pnpm typecheck`、`pnpm test`、`pnpm build`（首屏预算）、改动文件 Biome；`pnpm check` 若仍仅因既有未跟踪 `prototype/filter-popover-draft.html` 失败则如实记录；服务保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password` 与 `buildChanged=false`；未触碰 `prototype/filter-popover-draft.html` 与 `docs/references/`。
