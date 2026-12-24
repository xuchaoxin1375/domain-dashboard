# 列头值筛选弹窗原型对齐设计

- 状态：Implemented（2026-12-24 用户确认设计说明与 SPEC-0039；实现、自动化门禁、隔离桌面/窄屏/状态/几何走查、生产 8765 同模式隐藏重启与实际入口核验、用户验收均通过）
- 日期：2026-12-24
- 关联：[域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md)、[域名列表双筛选入口与可复用筛选原语设计](dual-filter-entry.md)、[账号列表双筛选入口设计](account-dual-filter-entry.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[SPEC-0031](../specs/0031-filter-popover-fixed-frame.md)、[SPEC-0036](../specs/0036-dual-filter-entry.md)、[SPEC-0038](../specs/0038-account-dual-filter-entry.md)、[SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md)

## 参考实现与复用清单（表格改动门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现（项目内） | [`ColumnFilterPopover.tsx`](../../apps/web/src/components/table/ColumnFilterPopover.tsx)、[`FilterOptionList.tsx`](../../apps/web/src/components/table/FilterOptionList.tsx)、[`FilterOptionRow.tsx`](../../apps/web/src/components/table/FilterOptionRow.tsx)、[`FilterPopoverFooter.tsx`](../../apps/web/src/components/table/FilterPopoverFooter.tsx)、[`FilterGroupTabsPanel.tsx`](../../apps/web/src/components/table/FilterGroupTabsPanel.tsx)、[`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx)、[`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts)、[`Dialog.tsx`](../../apps/web/src/components/Dialog.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) |
| 参考原型（外部参照，不引入依赖） | 仓库未跟踪草稿 `prototype/filter-popover-draft.html`（设计稿 v4，只读参考，不修改不入库）；`http://127.0.0.1:8772/` 对应的纯 React 参考原型 `skills-for-developer/skills/frontend-design/assets/examples/react-component-reuse/src/filter-option-popover/*`；行为契约见 skills `admin-console-design/references/filter-option-popover.md`、`filter-presets.md` 与 `table-operation-styles.md` |
| 复用原语 | `AnchoredPopover` / `useAnchoredPopover` / `PopoverResizeHandle` / `popover-width.ts`（桌面锚定与宽度持久化）；`Dialog` 的原生 `<dialog>` 模态、Escape、背景遮罩与回焦模式（扩展为筛选底部抽屉）；`FilterOptionList` / `FilterOptionRow` / `FilterPopoverFooter`（值清单、底栏共享层）；`FilterGroupTabsPanel`（多字段页签容器）；`.popover-panel` / `.popover-body` / `.filter-option-*` / `.filter-popover-footer` / `.import-tabs` / `.btn` / `.icon-btn` 与 `Icon`、`Chip`、`useMediaQuery`、`useToast`；表格原有 `.th-filter`、`useColumnOrderDrag`、`ColumnResizer` 与导出流程 |
| 新增共享层 | `FilterBottomSheet`（基于原生 `<dialog>` 的窄屏底部抽屉外壳）；`useSwipeRevealRow`（行左滑揭示 Hook）；`FilterSortBar` / `FilterOptionBulkBar` / `FilterHelpPopover` / `FilterExportMenu` / `useFilterPanelOverlays`（可复用子组件与内层浮层状态，供单字段列头气泡与多字段抽屉共用；搜索+选项排序集成在 `FilterOptionList`）；`lib/filter-option-utils.ts`（原序/名称/计数排序、可见选项、重复项/唯一项选择）；`lib/filter-export.ts`（计数 CSV 生成、文件名与浏览器下载）；`icons.tsx` 补充 `sortAsc` / `sortDesc` / `listCount` / `filterX` Lucide 路径 |
| 与参考原型的差异 | 仅保留即时生效，不做原型中的草稿/取消/确认模式；选项默认保持字段原顺序，增加“原序”第三态，名称/计数排序作为可切换态；采用项目 `DESIGN.md` 语义令牌与现有 `.btn` 体系，不复制原型 `--fop-*` 样式、演示数据与控制条；窄屏断点沿用项目 `<=800px`（非原型 820px）；窄屏使用原生 `<dialog>` 顶部层实现模态抽屉与焦点圈定；单字段窄屏（账号表头漏斗）复用单字段底部抽屉，工具栏“列筛选”复用多字段带页签底部抽屉；账号 facet 计数由客户端内存计算、域名 facet 由既有接口提供；导出计数 CSV 由前端生成，导出筛选结果继续走各页既有导出流程（账号直接导出 XLSX，域名打开既有导出范围弹层）；复用项目既有列宽、URL/API、chips、两层重叠说明与常驻服务门禁 |
| 验收项 | 见本文“验证计划”与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) AC-01–AC-09：桌面排序/选项排序/批量与说明/导出菜单与计数 CSV、窄屏底部抽屉与左滑防漏色及可访问等价入口、两页 URL/API/chips/导出/列宽回归、控制台/服务端日志与生产 `8765` 实际入口 |

## 目标与用户结果

- 目标：把 `prototype/filter-popover-draft.html` 与 8772 React 参考原型中的“更好的筛选器弹窗”落到账号页与域名页共用的列头筛选层，替代 SPEC-0031 时明确排除的简化交互，同时保留 SPEC-0036/SPEC-0038 已验收的双入口、URL/导出契约与即时生效模型。
- 用户/角色：在桌面和窄屏浏览器管理多注册商账号与域名的本地管理员；需要在列头值清单中更快排序、按出现次数批量选择、导出计数值，并在窄屏用触屏手势或键盘完成同一筛选任务。
- 成功结果：
  - 桌面打开任意可排序列的列头筛选气泡时，可在面板内直接切换表格升序/降序；选项可按“原序 / 名称 / 计数”排序，默认顺序与当前完全一致。
  - 批量行提供 `全选(N) / 反选 / 重复项 / 唯一项 / ⓘ说明`；重复项与唯一项按当前可见选项的出现次数选择，说明浮层解释桌面悬停、窄屏左滑与键盘等价入口。
  - 底栏“导出 N”拆为“导出计数（CSV）”与“导出筛选结果”菜单项；计数 CSV 带 BOM、正确转义和带来源/时间的文件名，导出计数不关闭面板，导出筛选结果复用既有流程。
  - 窄屏（<=800px）打开“列筛选”或账号表头漏斗进入真实底部抽屉：遮罩、拖动条、标题与关闭、字段页签（多字段）、固定外框、唯一滚动清单、固定底栏；行高 44px，左滑露出“仅看此项”，蓝色揭示层不向行内容透色；键盘 Tab 同样可聚焦并触发展开该操作。
  - 所有筛选、清除、chips、URL/API、两层 AND、同字段重叠说明、分面/内存计数、列宽/排序/分页/选择/批量条/吸底横向滚动条保持既有语义，无新增后端接口或数据迁移。

## 范围

- 包含：
  - 共享组件：`ColumnFilterPopover`、`FilterOptionList`、`FilterOptionRow`、`FilterPopoverFooter`、`FilterGroupTabsPanel`，新增 `FilterBottomSheet`、`useSwipeRevealRow` 与筛选子弹组件/纯函数；`Dialog.tsx` 只复用其 `<dialog>` 模式，不改造现有业务弹窗。
  - 样式：`apps/web/src/styles.css` 的列头筛选共享类与新增底部抽屉/排序/批量/说明/菜单/左滑样式；`apps/web/src/lib/icons.tsx` 新增 4 个图标。
  - 页面接线：`AccountsPage.tsx`、`DomainsPage.tsx` 传入可排序列元数据与排序回调、导出菜单两个回调；窄屏 `FilterGroupTabsPanel` 改用底部抽屉且不再传入锚定/宽度配置；账号页窄屏表头漏斗通过 `ColumnFilterPopover` 的 `narrow` 分支进入单字段底部抽屉。
  - 纯函数与测试：`lib/filter-selection.ts`、`lib/filter-option-utils.ts`、`lib/filter-export.ts` 与 web 单测；现有 shared/server 无逻辑变动（跑回归确认）。
  - 文档：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、[filter-popover-fixed-frame.md](filter-popover-fixed-frame.md)、[dual-filter-entry.md](dual-filter-entry.md)、[account-dual-filter-entry.md](account-dual-filter-entry.md)、[anchored-popover-panels.md](anchored-popover-panels.md) 中与列头筛选/窄屏面板/底栏/导出/宽度相关的现状同步，以及本文/SPEC-0039 与索引。
- 不包含：
  - 不改变 Cloudflare 条件层（`FilterConditionsPanel`/`FilterConditionChips`）、条件字段/操作符/草稿应用/URL `condition`/`match`。
  - 不改变 Excel 列头字段集合、字段内 OR/字段间 AND、计数口径、URL/导出 API 契约、导出列/格式/服务端文件名；不新增服务端接口、数据库迁移或 `openapi.json` 变更。
  - 不引入草稿/取消/确认模式；不实现颜色排序、按条件筛选、协作可见性、导出到新文档/按分类导出等电子表格专有能力。
  - 不改变表格列宽/列顺序/显示选项/分页/选择/批量条/吸底横向滚动条/域名卡片视图/账号表窄屏横向滚动表格结构；不修改 `prototype/filter-popover-draft.html` 与 `docs/references/`。
  - 不调整生产常驻服务运行模式；仅按既有规则在用户确认后同模式隐藏重启并验证实际入口。
- 支持范围：项目现有桌面与窄屏 Chromium（以及既有原生 `<dialog>` 支持的现代浏览器）；本地单用户控制台；隔离实例与生产 `8765` 按常驻服务保护流程验收。

## 方案概览与组件边界

| 组件 / 模块 | 职责 | 输入与事件 | 不承担 |
| --- | --- | --- | --- |
| `ColumnFilterPopover` | 单字段入口：桌面锚定气泡；`narrow` 时切换底部抽屉单字段模式 | 既有 `columnLabel`/`options`/`selected`/`onToggle`/`onSelectionChange`/`onClear`/`onClose`/`notice`/`loading`/`error`/`onRetry`/`resize`；新增 `fieldKey`、`narrow`、`sortable`/`sortOrder`/`onSortChange`、`onExportCounts`/`onExportResults`、`entityNoun` | URL、API、导出实现、业务字段标签拼接 |
| `FilterGroupTabsPanel` | 多字段窄屏底部抽屉：字段页签、各字段值清单、跨字段清除与导出 | 既有 `label`/`groups`/`onClose`/`onClearAll`/`exportCount`/`entityNoun`；新增每组 `sortable`/`sortOrder`/`onSortChange` 与面板级导出回调 | 桌面锚定定位、宽度持久化、业务筛选状态 |
| `FilterBottomSheet` | 原生 `<dialog>` 模态外壳：遮罩、拖动条、标题/关闭、页签/正文/底栏槽位、焦点圈定与回焦 | `open`、`title`、`closeLabel`、`onClose(reason)`、`children`；不渲染在非窄屏 | 筛选值逻辑、手势 |
| `FilterOptionList` + 子弹组件 | 值清单核心：排序条、搜索与选项排序、批量行与说明入口、通知/错误、唯一滚动列表、加载/空/无匹配、桌面行/窄屏左滑行 | 单字段配置、`options`、`selected`、排序与批量回调、`narrow`、`notice`、`loading`/`error`/`onRetry`、帮助/菜单开关状态 | 导出菜单本体、跨字段 tabs、URL 写入 |
| `FilterPopoverFooter` + `FilterExportMenu` | 固定底栏：左清除/导出菜单，右完成；菜单只发两个导出事件 | `clearDisabled`/`summary`/`exportCount`、`exportOpen`/`onExportToggle`、`onExportCounts`/`onExportResults`、`exportMenu` 节点 | 真实 CSV/XLSX 生成与下载 |
| `FilterOptionRow` + `useSwipeRevealRow` | 单行复选/标签/计数、桌面悬停推开“仅看此项”、窄屏左滑裁剪揭示与键盘聚焦展开 | `option`/`checked`/`disabled`/`narrow`/`swiped`/`onToggle`/`onOnly`/`onSwipeStart`/`onSwipeSettle` | 排序、搜索 |
| `lib/filter-option-utils.ts` | 纯函数：过滤、原序/名称/计数排序、可见可选项、重复/唯一选择、计数是否可用 | 选项、查询、选中值与排序态 | React/状态 |
| `lib/filter-export.ts` | 纯函数 + 下载：计数 CSV 文本、转义、BOM、文件名与浏览器下载 | `source`、`fieldKey`、`fieldLabel`、`options`、时间 | 服务端导出请求 |
| 页面适配（`AccountsPage`/`DomainsPage`） | 注入可排序字段、排序写回 URL、计数导出 toast 与筛选结果导出；窄屏抽屉挂载与触发按钮互斥/回焦 | 既有 URL/筛选状态与 `updateParams(..., { preservePopovers: true })` | 组件内部状态复制 |

## 布局与交互规格

### 桌面列头筛选气泡

- 保留 `AnchoredPopover` 锚定：默认 320×380px、右缘把手 280–720px 并持久化现有列头存储键（域名 `domain-dashboard.filter-popover-width:column`、账号 `domain-dashboard.account-filter-popover-width:column`）；无重复标题、带箭头、视口/推开式抽屉边界夹取、上下翻转、文档尺寸变化重定位。
- 从上到下固定区域：可选的表格排序条 → 搜索行（含选项排序）→ 批量行（含说明按钮与说明浮层）→ `role="note"` 说明/错误提示（如有）→ 唯一滚动值清单 → 固定底栏。外框在加载/错误/空/无匹配/切页签时保持 380px；只有值清单滚动，使用 `scrollbar-gutter: stable` 与 `overscroll-behavior: contain`。
- 排序条 `.filter-sort-bar`：两列等宽按钮“升序 / 降序”（`sortAsc`/`sortDesc` 图标）；仅当字段可排序时显示；当前表格按该字段排序且顺序匹配时对应按钮高亮（`aria-pressed="true"`），否则均不高亮；按钮 `aria-label` 含字段名（如“按注册商升序排序”）。点击写回页面 URL 的 `sort`/`order` 并重置 `page=1`，保持气泡与其他筛选不关闭，表头排序状态随 URL 同步。`sortable=false` 或未提供回调时不渲染排序条。
- 搜索行：左侧搜索图标与输入框保持现有搜索（标签/ID 忽略大小写）与清空按钮（仅输入存在时显示；清空回焦输入框）；搜索词变化时列表回顶部并清除当前滑动行。右侧选项排序组 `role="group" aria-label="选项排序"`：`原序`、`名称 ↑/↓`、`计数 ↓/↑` 三态按钮；默认 `原序`（`aria-pressed=true`，顺序严格等于传入 `options` 原顺序）；点击名称/计数切换到对应排序并按默认方向（名称升序、计数降序），再次点击当前激活项反转方向；点击“原序”恢复原顺序。计数不可用（加载中、错误态或存在缺失计数）时禁用“计数”并给出 title 原因；名称排序始终可用。排序只改变当前字段可见清单顺序，不改变选中集合、计数或 URL；切换字段/页签后各字段的搜索词与选项排序在当前面板打开期间保留，关闭重开回到默认原序与空搜索。
- 批量行 `.filter-option-bulk-row`：`全选(N)` 原生三态 checkbox（N 为当前搜索可见可选值数）+ `反选` + `重复项` + `唯一项` + 最右 `ⓘ` 说明按钮。所有操作仅作用于当前可见且未禁用选项：
  - `全选/反选` 沿用 `applyFilterSelection`，保留搜索外已选值；
  - `重复项` 将当前字段选择替换为当前可见选项中 `count > 1` 的项；`唯一项` 替换为 `count === 1` 的项（无匹配时按钮禁用并说明原因）；二者在加载中、错误态或计数不可用时禁用并显示 title 原因；
  - 操作即时写 URL（宿主 `onSelectionChange`）、保持面板打开与焦点；
  - 按钮采用 compact 次级按钮外观（底/边或图标可辨，不做裸文字），可访问名与禁用原因完整。
- 说明浮层：点击 `ⓘ` 打开 `role="dialog" aria-label="操作说明"` 的小浮层（标题、关闭按钮、桌面悬停/键盘聚焦与窄屏左滑/键盘 Tab 等价说明）；`aria-expanded` 随状态更新；点击关闭/Esc/浮层外只关说明并回焦 `ⓘ`，不关闭筛选面板；打开说明会收起导出菜单，反之亦然；浮层限定在面板内，320px 与底部抽屉内不溢出。
- 行与计数：
  - 桌面行：复选框 + 标签（单行省略 + `title`）+ 右对齐出现次数；悬停或键盘 `:focus-visible` 时在行内展开蓝色“仅看此项”（宽度 0→58px + 6px 间距，约 180ms ease-out），把计数向左推开且计数始终可见，不覆盖标签；按钮不嵌套在 `<label>` 中；鼠标点击后不靠 `:focus-within` 常驻；触屏不依赖常驻 hover。
  - 错误态保留重试与可勾选兜底清单，不显示假计数；加载态显示“正在加载出现次数…”并禁用全选/反选/计数类操作，搜索仍可见；空字段与搜索无匹配沿用现有文案；说明/错误提示位于滚动区外，不改变外框高度。
- 底栏与导出菜单：
  - 左侧幽灵按钮“清除筛选”（`filterX` 图标；列头仅清当前字段并保持面板打开，无已选禁用并 title 说明）+ 导出按钮“导出 N ▾”（`fileDown` + `chevronDown`，`aria-haspopup="menu"`、`aria-expanded`）；右侧主按钮“完成”（`check` 图标，关闭并回焦触发按钮；主按钮图标继承按钮文字色 `currentColor`，不被底栏通用图标主色规则覆盖成与主按钮背景同色，图标与文字整体居中）。已选摘要仍为 `sr-only` `aria-live`。320px 下底栏单行，按钮不溢出。
  - 导出按钮在结果总数 N<=0 或导出进行中/无导出回调时禁用并说明；`hasExport` 由任一导出回调存在决定。点击打开菜单 `role="menu" aria-label="导出选项"`，包含：
    - `导出计数`：标题“导出计数”、说明“当前字段各值出现次数（原序）”、徽标 `CSV`；无可用选项/计数不可用（加载、错误或无选项）时禁用并说明；点击后调用宿主 `onExportCounts({ fieldKey, fieldLabel, options })`（`options` 为该字段全部选项、按原顺序，不受搜索词/选项排序影响），面板保持打开。
    - `导出筛选结果`：标题“导出筛选结果”、说明按当前筛选导出结果或打开导出确认、徽标当前结果数；结果数为 0 禁用；点击后调用宿主 `onExportResults()`，关闭菜单；账号页沿用现有“关闭气泡 → 直接导出 XLSX + toast”，域名页沿用“关闭气泡 → 打开导出范围弹层并预选 filtered + XLSX”，不新增导出管线。
  - 菜单在面板内向上展开并夹取在面板/视口内（320px 不溢出）；打开菜单时聚焦首个可用项；支持 `ArrowUp/ArrowDown/Home/End` 移动、`Enter/Space` 触发、`Esc` 只关菜单并回焦导出按钮、点击菜单外只关菜单；`Esc` 层级为导出菜单 → 说明浮层 → 面板。
- 关闭与焦点：保持即时生效模型（无草稿/取消/确认）；完成/Esc/再次点触发按钮关闭并回焦触发按钮（列头漏斗或“列筛选”）；点面板外关闭且不抢焦点、不回滚已选；打开另一个气泡时收起当前气泡。Esc 先关菜单/说明再关面板。

### 窄屏底部抽屉（<=800px）

- 真实窄视口（项目断点 `<=800px`，与表格卡片切换一致）：
  - 工具栏“列筛选”按钮打开多字段底部抽屉 `FilterGroupTabsPanel`（`label="筛选域名"`/`"筛选账号"`），4 个字段页签（带已选计数徽标、`role=tablist`/`tab`/`tabpanel`、roving `tabIndex`、`ArrowLeft/Right/Home/End`、`<=360px` 2×2 网格），一次显示一个字段的排序条/搜索/批量行/说明/值清单；切换页签保留各字段选中与搜索/选项排序，关闭当前滑动行并将新字段列表回顶。
  - 账号页窄屏仍保留横向滚动表格；点击任一表头漏斗通过 `ColumnFilterPopover` 的 `narrow` 分支打开单字段底部抽屉（标题“筛选字段名”，无页签），与工具栏“列筛选”互斥；域名页窄屏卡片视图仅通过工具栏“列筛选”打开多字段抽屉。
- `FilterBottomSheet` 使用原生 `<dialog>` + `showModal()`：
  - 固定在视口底部全宽（`inset: auto 0 0 0`，`width: 100%`、`max-width: 100%`），高度 `height: min(660px, calc(100dvh - 24px))`（含 `vh` 回退与安全区内边距），顶部圆角 16px、无底部边框、`--elev-3` 阴影；`::backdrop` 使用 `--c-overlay`；约 240ms 上滑与 220ms 遮罩淡入，`prefers-reduced-motion` 收敛。
  - 头部：拖动条、标题（`h2`）与关闭按钮（可访问名“关闭筛选”，命中区不小于 44px，视觉可为圆底图标）；打开初始焦点落在抽屉容器/标题（`tabIndex=-1`），避免关闭按钮出现默认蓝色焦点环；原生模态使背景 inert 并圈定 Tab 焦点。
  - 结构：头部/字段页签/排序/搜索/批量行/提示与说明/错误提示固定，唯一滚动值清单；底栏固定在抽屉底部。底栏按钮在 393px 单行可点；320px 可换行但不横向溢出；行高不小于 44px、底栏按钮高 36px，触控目标尽量扩到 44px（可通过内边距/伪元素扩大命中区）。
  - 关闭：关闭按钮、`完成`、`Esc`、点击遮罩均关闭抽屉并回焦对应触发按钮（“列筛选”或表头漏斗；点遮罩也回焦，符合模态关闭预期）；`Esc` 先关导出菜单/说明浮层，再关抽屉；不留下草稿或跳过即时生效选择。
- 窄屏行与左滑：
  - 结构：行容器固定圆角裁剪；内容区宽度 `calc(100% - offset)`，右侧揭示裁剪层宽度 `offset`（`overflow: hidden`，内含固定 84px 蓝色“仅看此项”按钮靠右）；统一由 CSS 变量 `--filter-swipe-offset` 驱动，蓝块在几何上只存在于裁剪层内，不在内容下方透色。内容区背景与行背景同色；桌面悬停样式不作用于窄屏行。
  - 手势：`touch-action: pan-y`；横向移动 >6px 且横向为主才进入拖动并捕获指针；向左最大 84px，向右可拖回；松手按「超过一半（42px）或速度 >=0.35px/ms 轻扫」决定吸开/收回；拖动/松手关闭时禁用过渡避免透边，约 150ms ease-out 吸合；同一时间只展开一行；拖动已展开的另一行拖回时立即收起旧行；拖动过程抑制一次 click；`pointercancel` 按之前状态恢复并抑制 click；点击外部/切页签/搜索/关闭重置展开行。
  - 可访问等价入口：不在窄屏使用纯隐藏手势作为唯一入口。揭示裁剪层内的“仅看此项”按钮始终保留在 DOM 与 Tab 顺序中，带完整 `aria-label`（如“仅看筛选注册商：Spaceship”）；键盘 Tab 聚焦到该按钮时，行自动展开到 84px 使其可见并可 `Enter/Space` 激活；读屏可直接聚焦并操作；操作后关闭展开行并把焦点还给该行复选框；触屏用户左滑后按钮可点。列表上方显示可见手势提示“向左滑动条目显示「仅看此项」”，批量行 `ⓘ` 操作说明同时解释鼠标/键盘焦点与左滑/键盘 Tab 两种路径。行高与操作按钮命中区 44px，正文对比度 >=4.5:1，控制边界 >=3:1。
- 窄屏抽屉导出菜单与桌面共用同一菜单结构，菜单在底栏上方展开并夹取在抽屉内；计数 CSV 导出不关闭抽屉，导出筛选结果按页面既有流程关闭抽屉并执行。

### 页面排序与导出接线

- 账号页：4 个列头筛选字段均映射到同名 `AccountColumnKey`（`account`/`provider`/`status`/`skipSync`），`sortAccounts` 均支持，因此排序条显示并对每个字段高亮当前 URL `sort`/`order`；点击排序调用 `updateParams({ sort: key, order, page: "1" }, { preservePopovers: true })`。
- 域名页：列头字段映射到表头 `sortKey`：`status→status`、`provider→provider` 可排序并显示排序条；`accountStatus` 与 `account` 不可排序不显示；排序回调调用 `updateParams({ sort: sortKey, order, page: "1" }, { preservePopovers: true })`；当前按其他列（如 `name`/`expiresAt`/`updatedAt`）排序时两按钮均不高亮，点击即切换。
- 导出计数回调 payload：`{ fieldKey: string; fieldLabel: string; options: readonly ColumnFilterOption[] }`；账号页与域名页复用共享 `downloadFilterCountsCsv`，文件名分别采用 `domain-dashboard_accounts_counts_<fieldKey>_<YYYYMMDD-HHmmss>.csv` 与 `domain-dashboard_domains_counts_<fieldKey>_<YYYYMMDD-HHmmss>.csv`，内容为 UTF-8 BOM + CRLF + 表头 `value,count` + 每行 `escapeCsv(label),count`（按原顺序，缺省计数按 0，正确转义逗号/引号/换行）；下载后通过现有 toast 提示“已导出「字段名」计数 CSV（N 行）”。导出筛选结果回调保持既有页面行为与 toast/范围弹层。
- 组态/计数口径不变：账号列头/窄屏计数继续由客户端内存计算并排除当前字段；域名继续复用 `/domains/facets` 加载/错误/重试状态；同字段重叠说明和 `fresh` 阈值 0 说明继续显示在通知区，不因增强布局丢失。

## 机制图

```mermaid
flowchart LR
  U["用户：桌面列头漏斗 / 窄屏列头漏斗或『列筛选』"] --> E{"视口/入口"}
  E -->|">800px 单字段"| D["ColumnFilterPopover：AnchoredPopover + 320×380px<br/>排序条 / 搜索+选项排序 / 批量行 / 说明 / 唯一滚动清单"]
  E -->|"<=800px 单字段（账号表头）"| S1["ColumnFilterPopover(narrow)<br/>FilterBottomSheet 单字段"]
  E -->|"<=800px 多字段（工具栏列筛选）"| S2["FilterGroupTabsPanel<br/>FilterBottomSheet + 4 字段页签"]
  D --> O["FilterOptionList 值清单<br/>query 过滤 → 原序/名称/计数排序 → 可见可选值"]
  S1 --> O
  S2 --> O
  O --> B["批量行：全选 / 反选 / 重复项 / 唯一项 / ⓘ"]
  B -->|"即时选择"| W["宿主 onSelectionChange<br/>写 URL + page=1，保持面板打开"]
  O -->|"行：桌面悬停仅看此项 / 窄屏左滑或 Tab 聚焦"| W
  D --> T["排序条：升序/降序 → 宿主写 sort/order + page=1<br/>保留气泡与其他筛选"]
  S1 --> T
  S2 --> T
  D --> X["底栏导出菜单"]
  S1 --> X
  S2 --> X
  X -->|"导出计数"| C["宿主 onExportCounts(payload)<br/>前端生成计数 CSV（BOM，保持打开）"]
  X -->|"导出筛选结果"| R["宿主 onExportResults()<br/>账号直接导出 XLSX / 域名打开既有导出弹层"]
  W --> P["页面筛选状态与 URL/chips/表格"]
  T --> P
```

```mermaid
sequenceDiagram
  participant U as 用户
  participant P as 筛选面板（桌面气泡或底部抽屉）
  participant O as 选项清单/批量与行操作
  participant H as 宿主页面
  U->>P: 打开面板（即时模式）
  P->>P: 默认原序、空搜索、无展开行
  U->>P: 输入搜索 / 切换原序·名称·计数排序
  P->>O: 本地过滤并按选项排序，不写 URL、不发请求
  U->>O: 全选 / 反选 / 重复项 / 唯一项 / 仅看此项 / 勾选
  O->>H: onSelectionChange（规范化值）
  H->>H: 写重复 URL 参数 + page=1，保留 condition/搜索/排序
  H-->>P: 新 selected/options 传入，面板保持打开与焦点
  U->>P: 点击排序条升序/降序
  P->>H: onSortChange(order)
  H->>H: 写 sort/order + page=1（preservePopovers）
  U->>P: 打开导出菜单
  alt 导出计数
    U->>P: 点击导出计数
    P->>H: onExportCounts(fieldKey, fieldLabel, 全部 options)
    H->>H: 生成并下载计数 CSV + toast，面板保持打开
  else 导出筛选结果
    U->>P: 点击导出筛选结果
    P->>H: onExportResults()
    H->>H: 按页面既有流程导出/打开范围弹层
  end
  U->>P: Esc / 完成 / 遮罩 / 面板外点击
  alt 菜单或说明浮层打开
    P->>P: 先关闭最内层，回焦对应触发控件
  else 面板关闭
    P->>H: onClose(reason)
    H->>H: 保留已生效选择；按规则回焦触发入口
  end
```

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle: 行未展开（offset=0）
  Swiping: 拖动中（方向锁定后 capture）
  Open: 已展开（offset=84px，蓝色仅在右侧裁剪层）
  Idle --> Swiping: 横向移动 >6px 且横向为主 / Tab 聚焦行操作
  Swiping --> Open: 松手 >=42px 或向左轻扫 >=0.35px/ms
  Swiping --> Idle: 松手未达阈值 / pointercancel 收回
  Open --> Swiping: 向右拖回或向左拖动关闭
  Swiping --> Idle: 松手关闭（禁用过渡即时归零）
  Open --> Idle: 点击仅看此项 / 切页签 / 搜索 / 另一行展开 / 关闭面板
```

## 关键决策与替代方案

- **复用现有共享筛选层并在其上补齐，而不是复制 8772 参考原型为新组件**：项目已有 `FilterOptionList`/`FilterOptionRow`/`FilterPopoverFooter`/`FilterGroupTabsPanel` 与两页 URL/导出接线，且规范要求先扩展共享层。把参考原型拆为项目共享子弹组件与 hooks，保留宿主业务边界，避免形成第二套近似筛选气泡。
- **保留即时生效，不采用草稿/取消/确认模式**：用户明确选择保持即时生效；两页双层筛选、chips、URL 与批量操作均依赖即时状态，草稿模式会引入额外状态同步与跨层一致性成本，且非当前任务价值。
- **选项默认保留原顺序并增加“原序”控制**：用户明确选择保留字段原顺序；账号状态/跳过全量等枚举的语义顺序以及账号列表顺序对用户更稳定，名称/计数排序作为可切换增强。原型的默认名称↑会让首次打开顺序发生变化，因此增加“原序”三态，默认顺序与既有实现一致。
- **窄屏改为真实底部抽屉并采用原生 `<dialog>`**：用户明确选择完整对齐原型；原型用自定义 portal 遮罩，项目已有原生 `<dialog>` 模态模式（`Dialog.tsx`）可提供顶部层、背景 inert 与焦点圈定，减少手写焦点陷阱风险。单字段窄屏与多字段工具栏抽屉共用 `FilterBottomSheet`，按字段数量决定是否显示页签。
- **窄屏不再保留锚定分组面板与宽度持久化**：底部抽屉全宽显示，符合原型与移动端手势/触控目标；原 `domain-dashboard.filter-popover-width:group`/`account-filter-popover-width:group` 仅不再读取，桌面列头宽度存储键不变；旧值留在 localStorage 无副作用。
- **排序条只对真实可排序列显示**：域名的账号状态/账号当前无表头排序，不伪造排序入口；账号全部列头字段在现有 `sortAccounts` 中可排序，因此全部显示。排序写 URL 并保持面板打开，与表头排序共用状态，不新建表内排序状态。
- **导出计数由前端生成，不新增服务端接口**：参考原型与规范明确导出计数是前端 facets 统计导出；当前两页面已有完整选项计数（域名来自服务端 facets，账号由客户端计算），前端生成 CSV 足够且避免无必要的 API/契约变更；导出筛选结果继续复用既有导出流程，保持格式、文件名与 toast 一致。
- **左滑采用裁剪揭示层而非底层蓝色淡入**：按原型与规范用 `offset` 同时驱动内容宽度与右侧揭示裁剪层宽度，从结构上避免任意帧、行、滚动位置透色；同时为键盘/读屏保留可聚焦且聚焦即展开的“仅看此项”按钮，避免手势成为唯一入口。
- **测试以纯函数 + 浏览器真实交互/像素/几何走查结合**：web 单测覆盖排序、选择、CSV 与辅助逻辑；交互、左滑防漏色、键盘、焦点、原生对话框与 320/393/1280/1440 布局通过隔离实例 Playwright 走查与截图验证，不能用纯单测替代视觉/手势验收。

## 失败与回滚

- 无数据库迁移、无服务端/API/schema 改动、无外部 API 调用；导出计数 CSV 仅浏览器本地生成，若浏览器不支持 `Blob`/对象 URL 下载失败则通过 toast 提示且不影响筛选状态。
- 回滚范围：共享组件（`ColumnFilterPopover`/`FilterOptionList`/`FilterOptionRow`/`FilterPopoverFooter`/`FilterGroupTabsPanel`/新增 `FilterBottomSheet`/`useSwipeRevealRow`/子弹组件）、`styles.css`、`icons.tsx`、`filter-selection.ts`/新增纯函数、两页接线与相关文档；可回到提交 `b392ff4` 的列头筛选行为而不改变 URL/API/数据。
- 边界与降级：`localStorage` 不可用只影响宽度持久化；域名 facets 加载/错误时保持外框与可勾选兜底、禁用计数类操作；CSV 转义覆盖逗号/引号/换行；原生 `<dialog>` `showModal()` 在现代浏览器可用（项目既有 Dialog 已依赖）；若底部抽屉动画被 reduced-motion 关闭功能仍完整；拖动中 `pointercancel`/页面隐藏/关闭会恢复或清理状态；`Esc` 层级由内向外逐层关闭。
- 并行改动保护：保留工作区未跟踪的 `prototype/filter-popover-draft.html` 与 `docs/references/`，不修改、不暂存；实现前如发现其他并行改动只做定点增量。

## 验证计划

- 自动检查：`pnpm typecheck`、全量 `pnpm test`（含新增 web 单测）、改动文件 Biome、`pnpm build`（首屏预算）；确认 `pnpm openapi:generate` 无需产生变更（无 API 改动）；`pnpm check` 结果如实记录既有 lint 阻塞。
- 隔离浏览器走查（独立端口与数据目录，不动生产数据）：桌面 1280×800/1440×900 与窄屏 393×852/320×720，两页分别打开各字段：
  - 桌面：排序条字段可见性与 URL/表头同步、面板不回滚/不关闭；原序默认与名称/计数排序及反转、加载/错误禁用计数排序；全选/反选/重复项/唯一项仅作用于可见可选值；说明浮层、菜单键盘与 Esc/点外/Esc 层级；计数 CSV 下载内容/转义/BOM/文件名/toast 与面板保持打开；导出筛选结果既有流程；固定 380px 外框、宽度调整持久化、悬停计数可见与 320px 不溢出；空/无匹配/错误/加载状态。
  - 窄屏：工具栏“列筛选”多字段底部抽屉与账号表头漏斗单字段底部抽屉；页签点击/方向键/2×2、排序/搜索/批量/底栏、关闭/遮罩/Esc 回焦与背景 inert；逐字段逐行检查左滑中/拖回中/关闭后蓝色像素只在揭示层且关闭后为 0；一次一行、手势阈值、点击抑制；键盘 Tab 聚焦隐藏操作自动展开并激活；44px 行高与 393 单行/320 换行、无页面横向溢出、抽屉不越出视口。
  - 回归：两页 URL/API/chips/清除/同字段重叠/fresh 说明/旧单值链接、导出结果与计数一致；账号表与域名表列宽拖拽/列顺序/排序/选择/批量条/分页/吸底横向滚动条；控制台 0 错误、服务端错误日志 0 行；证据放仓库外目录。
- 生产入口：经用户确认后按原模式隐藏窗口重启 `8765`，独立调用复核 `node scripts/ops.mjs status --json`（`running=true`、`status=ok`、`mode`/`bindHost`/`port`/`authMode` 与预期一致、`buildChanged=false`）及实际入口 `/accounts`、`/domains` 加载最新构建、控制台与日志无异常；用户验收通过后再提交与同步。
