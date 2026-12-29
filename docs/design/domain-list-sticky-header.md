# 域名列表吸顶工具栏与表头设计

- 状态：Implemented（2026-12-25 已实现并验证；表头吸顶已升级为支持环境原生单轴滚动容器 + 未支持环境 JS 回退，见下文“滚动牵引感记录与改进方向”与 [SPEC-0040](../specs/0040-domain-list-sticky-header.md) AC-05；共享 hook/CSS 已泛化供 [账号列表吸顶工具栏与表头设计](account-list-sticky-header.md) 复用，见 [SPEC-0042](../specs/0042-account-list-sticky-header.md)；2026-12-27 域名列表新增表格/卡片视图切换，吸顶仅在桌面表格视图（>800px 且 `viewMode=table`）启用，卡片视图与 ≤800px 窄屏表格视图均不吸顶，见 [域名列表视图切换设计](domain-view-switch.md) 与 [SPEC-0048](../specs/0048-domain-view-switch.md)）
- 日期：2026-12-25
- 关联：[SPEC-0040](../specs/0040-domain-list-sticky-header.md)、[账号列表吸顶工具栏与表头设计](account-list-sticky-header.md)、[SPEC-0042](../specs/0042-account-list-sticky-header.md)、[域名列表双筛选入口与可复用筛选原语设计](dual-filter-entry.md)、[表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[设计令牌与组件规则](../../DESIGN.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的页面表格/工具栏结构与既有筛选、排序、分页、导出、批量条；[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 的原生 `.data-table`、表头排序/筛选/状态帮助/列宽把手与列顺序拖动；[`SyncScopeDialog.tsx`](../../apps/web/src/components/SyncScopeDialog.tsx) 的弹窗内“筛选工具区 + 表头”吸顶交互语义 |
| 复用原语 | `.data-table`、`.table-card`（`overflow: clip`）、`.table-scroll`（`overflow-x: auto`、`tabIndex=0`、可访问名称）、`ResizableColgroup`、`ColumnResizer`、`useColumnOrderDrag`、`.col-check`/`.col-actions` 粘性列、`TableFooter`/`TablePagination`/`TableScrollbar`、`useStickyFooterHeight`、`.toolbar-card`、`.chips-row`、`FilterConditionsPanel`/`ColumnFilterPopover`/`DisplayPanel`/`AnchoredPopover`；不新增表格组件、近似表格或私有单元格样式 |
| 新增共享层 | [`use-sticky-table-head.ts`](../../apps/web/src/lib/use-sticky-table-head.ts)：纯函数 `computeStickyTableHeadOffset`（JS 回退纵向平移量与末尾夹取）与 `supportsSingleAxisScrollContainers`（`named-feature` + `overflow: auto clip` 计算值探测）；`useStickyTableHead` 在支持单轴滚动容器的浏览器给 `.table-scroll` 写 `data-sticky-head="native"`，仅用 `ResizeObserver` 写入 `--table-sticky-head-top`；未支持浏览器写 `data-sticky-head="fallback"`、监听页面 `scroll`/`resize` 并缓存几何写入 `--table-sticky-head-offset`；两种模式在偏移/高度变化时派发 `ANCHORED_POPOVER_REFRESH_EVENT`，`popover-position.ts` 新增该事件，`useAnchoredPopover` 监听重定位。样式通过 `.table-toolbar-dock` 与 `.table-scroll[data-sticky-head]` 的吸顶、偏移与粘顶规则生效，域名页与账号页共用（泛化见 [SPEC-0042](../specs/0042-account-list-sticky-header.md)） |
| 与参考实现的差异 | 对话框内表格可把 `.table-scroll` 改成 `overflow: visible` 后用原生 `sticky`；域名页是页面级宽表（默认列宽合计 1766px，始终横向滚动），保留原生横滚与单一 `<table>`，因此工具栏用 CSS `position: sticky` 吸在固定顶栏下；表头在支持单轴滚动容器的 Chromium 156+ 使用 `overflow: auto clip` + 原生 `position: sticky`，不支持时回退 `translateY` 偏移；页面标题/说明/操作按钮与账号作用域条不吸顶；仅桌面 >800px 表格视图吸顶，卡片视图与 ≤800px 窄屏表格视图不吸顶 |

## 目标与用户结果

- 桌面域名列表（>800px 表格视图）向下滚动时，工具栏卡片（单行：域名分类、搜索、按容器宽度自适应露出的条件筛选/显示选项/视图切换、右对齐“更多操作”按钮与生效 chips，见 SPEC-0050）吸在固定顶栏下方，页面标题与说明/操作按钮、账号作用域条随页面滚动。
- 域名表头行吸在工具栏下方；无论表格横向滚动到哪一列、筛选 chips 是否出现/清除、工具栏换行、打开详情抽屉导致主内容变窄，表头始终与工具栏底边和表体列对齐，并在表格末尾随表格归还流内。
- 保持“页面是唯一纵向滚动容器、表格只在 `.table-scroll` 内横向滚动”：不增加表内纵向滚动，不复制表头/不产生第二套可交互表头，不破坏排序列/筛选漏斗/状态帮助/列宽把手/列顺序拖动/粘性选择与操作列。
- 卡片视图（含 ≤800px 默认卡片与宽屏手动卡片）及 ≤800px 窄屏主动表格视图工具栏不吸顶：卡片视图无表格表头，避免占屏并保持页面无横向溢出；窄屏表格仅在 `.table-scroll` 内横滚。

## 非目标

- 不修改账号页、WHOIS、批次历史、同步范围弹层等其他页面的表头/工具栏吸顶行为；弹窗内吸顶仍按 [按注册商与指定账号刷新域名设计](sync-scope-selection.md)。
- 不把页面列表改成固定高度或表内纵向滚动，不复制/克隆 `<thead>`，不改用 `div` ARIA table。
- 不改变服务端分页、筛选、排序、导出、列宽/列顺序持久化、选择与批量语义；不改变吸底表尾、代理横向滚动条与批量条停靠。
- 不让页面标题、说明、导出/变更 NS 按钮或账号作用域条吸顶；卡片视图与 ≤800px 窄屏表格视图不启用顶部吸顶。

## 方案与机制

### 横向滚动容器与表头吸顶的约束

- `.domains-table-scroll` 是 `overflow-x: auto` 的原生横向滚动容器；按旧规范它同时会成为垂直方向的滚动容器，表头 `th` 的 `sticky top` 只相对该容器自身生效，而容器高度与整张表相同、自身不纵向滚动，因此页面滚动时表头不会吸附在视口顶部。
- 若把表头 clone 到容器外：两套可交互排序/筛选/列宽/拖动控件会带来重复 Tab、重复语义、锚点与列宽同步成本；若拆成表头表+表体表或改 `div` ARIA table，会破坏单表语义与现有列宽/填充列/选择列协议；若把表格改为固定高度内部纵滚，则违背页面列表随文档滚动、吸底表尾/批量条的既有约定。
- 2026-12-25 起 Chromium 156+ 支持单轴滚动容器：把容器设为 `overflow-x: auto; overflow-y: clip`（计算值 `overflow: auto clip`）后，它只在横轴是滚动容器，表头 `th` 可保留在单一原生 `<thead>` 内用 `position: sticky; top` 相对页面视口吸顶，横向粘列仍相对 `.domains-table-scroll`；未支持单轴滚动容器的浏览器回退为纵向 `translateY`。横向位置天然由同一张表与 `.table-scroll` 决定，始终与表体列对齐。

### 工具栏吸顶

- 工具栏外层使用 `.table-toolbar-dock` 包裹 `.toolbar-card`：桌面（`@media (min-width: 801px)`）下 `position: sticky; top: var(--topbar-h); z-index: 20; background: var(--c-bg)`，吸收 12px 底部间距与圆角/间隙背景，避免滚动行从工具栏与表头之间透出。
- `.table-toolbar-dock` 设 `padding-bottom: 12px; margin-bottom: 4px`，`.table-toolbar-dock > .toolbar-card` 的 `margin-bottom: 0`，合计保持原有 16px 间距；静止时视觉与原布局一致。
- 工具栏保持单行（分类、搜索、按容器宽度自适应露出的条件筛选/显示选项/视图切换、右对齐“更多”按钮；≤800px 搜索为图标触发按钮）与生效 chips；紧凑档条件筛选/列筛选/显示选项/视图切换/按清单勾选/全选当前筛选结果收进“更多操作”弹窗，中档行内显示条件筛选与显示选项，宽档再行内显示视图切换；表格视图“更多”保留按清单勾选与全选当前筛选结果（结果非空时）（见 [域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md) 与 [SPEC-0050](../specs/0050-domain-toolbar-adaptive.md)）；选中后打开的面板以对应行内按钮或工具栏“更多”按钮为锚点（卡片视图列筛选为底部弹窗）；条件/显示/列头气泡仍按原定位上下文锚定，推开式抽屉打开时避让到抽屉左侧，工具栏粘顶不改变气泡的 `offsetParent`；卡片视图不显示顶部控制条，排序/全选/卡片简洁-详细切换/查看判断标准在“更多操作”弹窗内提供。

### 表头吸顶机制与回退

- `useStickyTableHead(enabled)` 在 `!isNarrow && viewMode === "table" && tableShown` 时启用，`.table-toolbar-dock` 的 ref 与 `.domains-table-scroll` 的 ref 分别由页面传入；复用 `DomainTable` 既有 `scrollRef` 回调 prop 同步对象 ref（供 `TableScrollbar`）与元素 state（供 hook 监听），`DomainTable` 本身无需改动。
- 支持检测：`supportsSingleAxisScrollContainers()` 先检查 `CSS.supports("named-feature(single-axis-scroll-container)")`，再探测 `overflow-x: auto; overflow-y: clip` 的计算值必须为 `auto`/`clip`（特性未生效的引擎会把 `clip` 计算为 `hidden`）；检测失败回退 JS 路径，检测成功给 `.table-scroll` 写 `data-sticky-head="native"`。
- 原生路径（Chromium 156+）：`@media (min-width: 801px)` 下 `.table-scroll[data-sticky-head="native"]` 设 `overflow-y: clip`，`.data-table thead th` 与 `th.data-col` 设 `position: sticky; top: var(--table-sticky-head-top); transform: none`。`--table-sticky-head-top = 固定顶栏高度（读取 --topbar-h，回退 56）+ dock.offsetHeight`，只在初始挂载、window resize 与 `ResizeObserver(dock)` 高度变化时写入；滚动不执行 JS，也不写 `--table-sticky-head-offset`/`translateY`；吸顶、横向粘列与表格末尾归位由浏览器按单轴滚动容器与 table 包含块完成。
- 回退路径（不支持单轴滚动容器）：写 `data-sticky-head="fallback"`，`.table-scroll` 保持 `overflow-x: auto`（计算 `overflow-y: auto`）。纯函数 `computeStickyTableHeadOffset({ stickyTop, scrollTop, scrollBottom, headerHeight })` 计算纵向平移量：
  - `raw = stickyTop - scrollTop`；≤0 时不吸顶（保持流内）。
  - `max = max(0, scrollBottom - headerHeight - scrollTop)`；超过时夹取到表格底部，表头随表格末尾离开。
  - 返回精确浮点偏移，不做整像素取整，减少系统缩放或分数滚动偏移下的 1px 台阶；表头通过 `translateY` 做亚像素平移。
- 回退路径的几何缓存：`ResizeObserver` 观察 `.domains-table-scroll`、`.table-toolbar-dock`、内部 `<table>`、`.page`、`document.documentElement` 并结合 window `resize`，在布局变化时用 `getBoundingClientRect()` 记录 `tableTopDoc`/`tableBottomDoc`/`headerHeight`/`stickyTop`；window `scroll`（passive）回调只读取 `window.scrollY` 计算偏移并写入 `.domains-table-scroll` 的 `--table-sticky-head-offset`，不读取布局。
- CSS 在 `@media (min-width: 801px)` 下：
  - `.table-scroll[data-sticky-head] thead th { z-index: 4; }` 与 `.table-scroll[data-sticky-head="fallback"] thead th { transform: translateY(var(--table-sticky-head-offset, 0px)); }`（回退路径）
  - `.table-scroll[data-sticky-head="native"] .data-table thead th, .table-scroll[data-sticky-head="native"] .data-table thead th.data-col { position: sticky; top: var(--table-sticky-head-top, calc(var(--topbar-h, 56px) + 74px)); transform: none; }`（原生路径，特异性高于 `.data-table thead th.data-col { position: relative }`）
  - `.table-scroll[data-sticky-head="native"] { overflow-y: clip; }`
  - `.table-scroll[data-sticky-head] thead .col-check, .table-scroll[data-sticky-head] thead .col-actions { z-index: 5; }`（保持表头粘左/粘右列高于普通表头与表体粘性列；原生路径同时具备 `top` 与既有 `left`/`right`）
  - 表头背景沿用 `.data-table thead th` 的 `--c-surface` 不透明背景，覆盖下方滚动的表行。
- 叠加在粘顶工具栏下的层次：顶栏 `z-index: 50` → 工具栏 `20` → 锚定气泡 `30`（在工具栏/区域内部上下文）→ 表头 `4/5` → 吸底表尾 `6` → 批量条 `35`；抽屉与顶栏既有层级不变。

### 横向滚动与交互对齐

- `.table-scroll` 仍使用原生 `overflow-x: auto`、`tabIndex=0` 与 `TableScrollbar` 双向同步；表头与表体在同一 `<table>` 中，横向滚动时列位置天然一致；粘左选择列与粘右操作列在表头仍由 `.col-check`/`.col-actions` 固定，平移只作用于 Y 轴。
- 排序、列头筛选漏斗、状态帮助、列宽把手与列顺序拖动仍绑定在原表头单元格上；`useColumnOrderDrag` 与 `ColumnResizer` 只依赖横向坐标，纵向平移不影响命中、拖动和键盘操作；表头按钮聚焦/滚动定位按变换后的视觉矩形处理，不跳回页面顶部。
- 页面滚动时锚定气泡随锚点移动；当面板内操作改变工具栏高度（例如列头筛选勾选后出现生效 chips）而没有页面滚动时，hook 在偏移变化时派发 `ANCHORED_POPOVER_REFRESH_EVENT`，`useAnchoredPopover` 监听并在下一帧布局应用后 rAF 重定位，列头筛选气泡继续贴合移动后的表头按钮；页面滚动或横向滚动时同一事件在布局完成后刷新气泡，锚定间距保持 12px，不因表头粘顶而漂移。
- 打开推开式详情抽屉时主内容与 `.page` 变窄、工具栏换行；`ResizeObserver` 观察 `.page`/dock/滚动容器后重新计算偏移，表头继续贴在换行后的工具栏下方，抽屉不覆盖工具栏或表头。

### 窄屏与回退

- `@media (min-width: 801px)` 之外不声明粘顶/平移规则；`useStickyTableHead` 在 `isNarrow`、卡片视图或表格未显示时清理 `data-sticky-head`、`--table-sticky-head-offset` 与 `--table-sticky-head-top` 并不监听布局变化；卡片视图与 ≤800px 窄屏表格视图工具栏随页面滚动，窄屏表尾按既有规则为静态。
- 不支持 `ResizeObserver` 时仍有 window `resize`/`scroll` 监听；脚本未运行或 hook 失败时仅表现为表头不吸顶，工具栏仍由 CSS 原样保留，表格、筛选、分页与导出不受影响；无持久化/数据库/接口改动，回滚只需移除 dock 包装、hook 与相关 CSS。

```mermaid
flowchart TB
  Q["supportsSingleAxisScrollContainers<br/>named-feature + overflow:auto clip 计算值"]
  Q --> N["原生路径：Chromium 156+<br/>写 data-sticky-head=native，ResizeObserver 更新粘顶值"]
  Q --> F["回退路径：不支持单轴滚动容器<br/>缓存几何 + window scroll 监听写 --table-sticky-head-offset"]
  D["工具栏高度变化（chips / 换行 / 抽屉）"] --> R["ResizeObserver 重新测量"]
  R --> N
  R --> F
  N --> T["thead th 原生 position:sticky<br/>紧贴 dock / 末尾自然归还"]
  F --> U["thead th translateY<br/>紧贴 dock / 末尾夹取"]
  T --> E["偏移或高度变化派发<br/>ANCHORED_POPOVER_REFRESH_EVENT"]
  U --> E
  E --> P["useAnchoredPopover 重新锚定"]
  X["表格原生横滚 / TableScrollbar"] --> A["同一 table 内表头与表体列天然对齐"]
```

## 关键决策与替代方案

- **原生单表 + 支持环境原生 sticky / 旧浏览器 `translateY` 回退**（采用）：不拆分表头/表体、不复制交互控件、不改表格语义；横向滚动天然对齐；Chromium 156+ 用单轴滚动容器 + 原生 `position: sticky` 由合成器严格吸顶，未支持浏览器回退 `translateY` 偏移与末尾夹取。
- **克隆粘性表头或拆表头/表体表**（不采用）：需要复制排序/筛选/帮助/列宽/拖动全部交互与锚点，并处理重复可访问元素或改造为 ARIA table；复杂度和回归面远高于收益。
- **表格限高内部纵向滚动**（不采用）：会改变“页面滚动为主”的列表滚动归属，影响吸底表尾、批量条、抽屉与页面回到底部行为。
- **把 `.table-scroll` 设为 `overflow: visible` 用原生 sticky**（不可行）：域名表默认列宽 1766px 始终需要横向滚动，放松横向滚动会裁切列或引入页面横向滚动。
- **工具栏只做表头不做工具栏**：与用户选择的“工具栏 + 表头”不符；分开处理会让搜索/筛选入口滚出视野。
- **窄屏也吸顶**：窄屏默认卡片视图无表格表头，吸顶只需为表头服务；桌面 >800px 表格视图才启用，避免挤压窄屏卡片列表。工具栏自身即使单行也不在窄屏吸顶。

## 失败与回滚

- 不修改服务端、数据库、API 或持久化偏好；所有改动为前端布局与滚动联动。
- 移除 `DomainsPage` 的 `.table-toolbar-dock` 包装与 `useStickyTableHead` 调用、恢复 `scrollRef` 对象 ref 传递方式，并移除 `.table-toolbar-dock`/`.table-scroll[data-sticky-head] thead th` 的 CSS 与 `ANCHORED_POPOVER_REFRESH_EVENT` 监听即可回退；不影响现有表格功能。
- 已知边界：原生路径需要 Chromium 156+ 单轴滚动容器(Chrome/Edge 156+、Electron 45 基于 Chromium 156)且依赖脚本写入 `data-sticky-head="native"` 与粘顶变量；回退路径写 `data-sticky-head="fallback"` 并由主线程滚动事件更新偏移，吸附期间快速滚动仍有轻微拖尾感。禁用脚本时表头不吸顶但布局仍正常；无动画/过渡；横向滚动位置由原生滚动与代理条维护，不写存储。

## 验收清单

- 桌面 1280/1440/1700/801：滚动时 `.table-toolbar-dock` 吸在固定顶栏（`top=56px`，`position=sticky`），工具栏卡片完整可见，页面标题/说明/操作按钮与 scope banner 滚出；工具栏包含搜索、分类、条件筛选、显示选项、按清单勾选、全选当前筛选结果（更多操作内）、排序/计数与生效 chips。
- 表头实际 `th` 吸在工具栏下方（`th` 顶与 dock 底差值 ≤1px），表头底边位于表体行之上；滚动到表格末尾时表头随表格归位且不脱离表格；无页面横向溢出。
- 横向滚动（原生/代理条）后表头列与表体列 X 坐标一致，选择列粘左、操作列粘右；排序点击、列头筛选/状态帮助气泡、列宽键盘/拖动、列顺序拖动在表头吸顶状态下可用；列头筛选气泡在勾选产生 chips 导致工具栏增高后同步下移。
- 搜索/条件筛选产生或清除 chips、工具栏换行、推开式抽屉开关后，吸顶值(`--table-sticky-head-top` 或回退 `--table-sticky-head-offset`)与表头位置更新并保持对齐；锚定气泡不漂移、不被工具栏/表头遮挡。
- 801px 表格视图吸顶生效；≤800px（含 390）卡片视图工具栏 static、无表头吸顶、无页面横向溢出；底部表尾/批量条/分页/选择与详情抽屉行为保持。
- 机制核验：支持单轴滚动容器的浏览器中 `.domains-table-scroll` 计算 `overflow-x: auto`/`overflow-y: clip`、具有 `data-sticky-head="native"`，`thead th` 计算 `position: sticky` 且无 `translateY`，滚动时不写 `--table-sticky-head-offset`；不支持时写 `data-sticky-head="fallback"` 并以 `--table-sticky-head-offset` + `translateY` 回退；≤800px 卡片视图清理属性与变量。
- 键盘：滚动后从工具栏 Tab 进入 `.table-scroll` 与表头排序/列宽控件，焦点环可见且页面不跳回顶部；表头按钮可键盘操作。
- 自动化：`pnpm typecheck`、`pnpm test`（含 `computeStickyTableHeadOffset` 与 `supportsSingleAxisScrollContainers` 单测）、`pnpm build`（首屏预算）与改动文件 Biome 通过；实际入口 8765 控制台 0 error、服务端日志无 5xx/level≥50。
- 实际入口量测与截图见 [SPEC-0040 验证证据](../specs/0040-domain-list-sticky-header.md#验证证据)。

## 滚动牵引感记录与改进方向

- 记录日期：2026-12-25
- 现象(用户反馈)：域名列表表头进入吸顶状态后，滚动页面时表头不是严格钉在工具栏下缘，而是像被滚动“牵着/拖着”走一小段再追上，观感上不严格固定。表头到达吸附线前随流滚动、滚动到表格末尾时夹取归还流内仍是既有设计，不属于本现象。

### 原因分析

- **设计意图**：吸顶范围与“原生单表 + 表头 `translateY`”方案是有意选择的(见上文“方案与机制”与“关键决策”)；文档目标是吸附后表头与工具栏底边差值 ≤1px、无动画/过渡，“牵引”不是设计的缓动效果。
- **实现副作用**：`useStickyTableHead` 在 window `scroll` 回调中同步读取 `.domains-table-scroll` 与 `thead` 的视口矩形、根元素 `getComputedStyle`，再写 `--table-sticky-head-offset` 驱动 `thead th` 的 `translateY`。这条路径每次滚动都在主线程执行，样式提交与合成器滚动不完全同帧；先读布局后写样式会在每个滚动事件上触发样式/布局同步，`Math.round` 的整像素取整在系统缩放或分数滚动偏移下还会产生 1px 台阶；两者叠加表现为拖尾、牵引感。滚动停止后表头仍会回到吸附线，静止时位置符合 AC-02。
- **对照原生 sticky**：浏览器在滚动/合成阶段直接维护 `position: sticky` 元素的位置，不经过主线程逐帧回调，因此能严格贴合吸附线。

### 参考观察：金山文档表格

- 参考页面：[金山文档在线表格 df_sites_cxxu](https://www.kdocs.cn/l/csU1hRED7aEA)。
- 实际结构与行为：网格容器 `#et_grid` 为 `overflow: hidden`，内容由 canvas `#et_canvas` 自绘，没有 DOM `<table>` 或 DOM 滚动条；在网格内按 `PageDown` 两次后可见行号由 21–55 变为 95–129，顶部列标题带(老域名、域名、注册商等)保持固定，页面窗口滚动位置不变。
- 结论：它的稳健来自**自绘冻结窗格 + 应用内虚拟滚动**(表头不参与行滚动，由渲染层按固定区域重绘)，属于电子表格类架构，不能直接套用到原生 `<table>`；可借鉴的是“表头与行滚动分层”，而不是某个 CSS 片段。对 DOM 表格，最接近的浏览器原生分层就是 `position: sticky`。

### 最佳实践与选项

**已采用方案**：在支持单轴滚动容器的浏览器中使用原生 `position: sticky`，未支持的浏览器保留现有 JS `translateY` 作为回退；不拆表、不克隆表头。

| 方案 | 做法 | 适用与代价 |
| --- | --- | --- |
| **原生 sticky + 单轴滚动容器(推荐，已采用)** | JS 检测 `named-feature(single-axis-scroll-container)` 且 `overflow-x: auto; overflow-y: clip` 计算值为 `auto`/`clip` 后写 `data-sticky-head="native"`；`.table-scroll` 保持 `overflow-x: auto` 并设 `overflow-y: clip`，`thead th` 设 `position: sticky; top: var(--table-sticky-head-top); transform: none`；用 `ResizeObserver` 在顶栏与工具栏高度变化时更新粘顶值，不再逐滚动写 `translateY` 或监听 `scroll` | Chromium 156+ 已支持(Chrome/Edge 156+、Electron 45 基于 Chromium 156)；由合成器驱动，无逐帧主线程滞后；横向粘列仍跟随 `.table-scroll` 横滚，纵向吸顶跟随视口，表格末尾自然归还；按 2026-09-23 更新的支持信息，Firefox 与 Safari 尚无支持，需要保留 JS 回退 |
| 拆分表头/表体双表同步横滚 | 表头单独 sticky，表体横向滚动同步 `scrollLeft` | 兼容所有浏览器，但复制排序、筛选、列宽、拖动控件会带来重复焦点与 ARIA 成本，违背单一原生表约束，不推荐 |
| 限高表内双向滚动 | `.table-scroll` 固定高度纵向滚动，原生 `th` sticky 在同一滚动容器内生效 | 兼容所有浏览器，但改变页面滚动归属，影响吸底表尾、批量条与抽屉既有语义，不采用 |
| 保留 JS `translateY` 作为回退 | 仅在 `supportsSingleAxisScrollContainers()` 为 false 时启用；缓存几何、滚动回调内不读布局、去掉整像素取整 | 覆盖 Firefox、Safari 等未支持浏览器；主线程驱动无法彻底达到原生 sticky 的严格固定 |

实施要点(已落地)：

- 支持判定由 JS `supportsSingleAxisScrollContainers()` 完成(`CSS.supports("named-feature(single-axis-scroll-container)")` + `overflow: auto clip` 计算值探针)，CSS 规则由 `data-sticky-head="native"`/`"fallback"` 属性门控而不是仅靠 `@supports named-feature(...)`；未支持浏览器继续走现有 JS 路径。
- 现有 `.data-table thead th.data-col { position: relative; }` 特异性高于 `.table-scroll[data-sticky-head] thead th`，原生 sticky 规则使用 `.table-scroll[data-sticky-head="native"] .data-table thead th.data-col` 等选择器覆盖。
- 粘左 `.col-check` 与粘右 `.col-actions` 的表头单元格同时具备 `top` 与既有 `left`/`right`，并保持现有 `z-index: 5` 层级；表头背景保持不透明。
- 工具栏高度随 chips、换行与抽屉开关变化，`--table-sticky-head-top` 取固定顶栏高度加 dock 实际高度，只在布局变化时写入并派发 `ANCHORED_POPOVER_REFRESH_EVENT`；原生路径滚动时不写任何偏移。

支持范围参考：[Bram.us：CSS position: sticky now sticks to the nearest scroller on a per axis basis](https://www.bram.us/2026/03/30/css-sticky-per-axis/)(2026-09-23 更新)与 [Single-axis scroll containers](https://blog.river.me/single-axis-scroll/)。

### 验证记录

- Edge 159(Chromium 159)：`CSS.supports("named-feature(single-axis-scroll-container)")` 为 true；独立探针页面用 `overflow: auto clip` 的 500px 宽横滚容器包裹 1500px 表格，`thead th` 设 `position: sticky; top: 40px`、首列设 `left: 0`；在 `window.scrollTo(0, 1000)` 且容器 `scrollLeft = 250` 后，表头单元格顶边仍在视口 y=40，粘左列 left 保持容器左缘 100，其余列横向移动 250px。
- Electron 45.7.0(Chromium 156.0.8078.129)：同一探针通过，`named-feature` 为 true，`overflow` 计算为 `auto clip`，表头单元格顶边 y=40，粘左列 x=100，其余列横移 250px。
- 实际入口 `http://127.0.0.1:8765/domains` 加载最新构建(Edge 159，保模式重启后 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password` 不变)：`.domains-table-scroll` 具 `data-sticky-head="native"`、计算 `overflow: auto clip`、无 `--table-sticky-head-offset`，`th` 计算 `position: sticky` 且 `transform: none`。
- 1584×954 与 1280×900：滚动至 scrollY=700 时 dock 吸在 y=56、底 130(高 74)，表头 `th` 顶 130、与 dock 底差 0；横向 `scrollLeft=260` 后表头与表体列最大 X 偏差 0，粘左选择列与粘右操作列保持；滚动到底 `scrollY=1697` 表头仍贴 dock 底且最后一行可访问。
- 滚动逐帧采样(0→900 每 30px，31 帧，25 个吸顶样本)：吸顶后表头与 dock 底最大差值为 0。
- 工具栏高度变化：搜索 `access` 在 1584 宽下出现 chips 后 dock 高 125、`--table-sticky-head-top` 更新为 181px；搜索 `a` 后 scrollY=700 时表头顶 181、dock 底 181、差 0；列头筛选气泡在滚动与横向滚动后相对触发按钮间距 12px，Esc 关闭并回焦触发按钮。
- 视口回归：801×900 工具栏换行两行(dock 高 118、底 174)，表头顶 174、差 0，`scrollLeft` 后列对齐；800×900 与 390×844 切换卡片视图，`data-sticky-head` 与粘顶变量清理、dock `position: static`、页面横向溢出 0；1280/801/800/390 截图均已实际查看。
- 回退路径模拟：在 Edge 159 主世界临时令 `CSS.supports("named-feature(single-axis-scroll-container)")` 返回 false 并重挂载页面，回退模式写入 `data-sticky-head="fallback"`、`overflow: auto/auto`、`--table-sticky-head-offset` 为浮点值、`th` 计算 `translateY`，scrollY=700 且 scrollLeft=200 时表头与 dock 底差 0、横向列偏差 0；恢复后重新启用原生路径。
- 尚未执行：Firefox/Safari 真实浏览器(两者目前不支持单轴滚动容器，回退逻辑仅通过上述模拟与纯函数单测验证)；真实 Electron 应用窗口内走查(Chromium 156 探针已通过，实际页面验证在 Edge 159)。
