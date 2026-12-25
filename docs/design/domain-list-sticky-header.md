# 域名列表吸顶工具栏与表头设计

- 状态：Implemented（2026-12-25 已实现并完成自动化与实际入口验证，用户验收通过）
- 日期：2026-12-25
- 关联：[SPEC-0040](../specs/0040-domain-list-sticky-header.md)、[域名列表双筛选入口与可复用筛选原语设计](dual-filter-entry.md)、[表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[设计令牌与组件规则](../../DESIGN.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的页面表格/工具栏结构与既有筛选、排序、分页、导出、批量条；[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 的原生 `.data-table`、表头排序/筛选/状态帮助/列宽把手与列顺序拖动；[`SyncScopeDialog.tsx`](../../apps/web/src/components/SyncScopeDialog.tsx) 的弹窗内“筛选工具区 + 表头”吸顶交互语义 |
| 复用原语 | `.data-table`、`.table-card`（`overflow: clip`）、`.table-scroll`（`overflow-x: auto`、`tabIndex=0`、可访问名称）、`ResizableColgroup`、`ColumnResizer`、`useColumnOrderDrag`、`.col-check`/`.col-actions` 粘性列、`TableFooter`/`TablePagination`/`TableScrollbar`、`useStickyFooterHeight`、`.toolbar-card`、`.chips-row`、`FilterConditionsPanel`/`ColumnFilterPopover`/`DisplayPanel`/`AnchoredPopover`；不新增表格组件、近似表格或私有单元格样式 |
| 新增共享层 | [`use-sticky-table-head.ts`](../../apps/web/src/lib/use-sticky-table-head.ts)：纯函数 `computeStickyTableHeadOffset`（计算吸顶平移量与末尾夹取）与 `useStickyTableHead`（监听页面滚动/resize/ResizeObserver，写入 `--domains-thead-offset` 并触发气泡刷新事件）；`popover-position.ts` 新增 `ANCHORED_POPOVER_REFRESH_EVENT`，`useAnchoredPopover` 监听该事件重定位。样式仅扩展 `.domains-toolbar-dock` 与 `.domains-table-scroll thead th` 的吸顶/偏移规则 |
| 与参考实现的差异 | 对话框内表格可把 `.table-scroll` 改成 `overflow: visible` 后用原生 `sticky`；域名页是页面级宽表（默认列宽合计 1766px，始终横向滚动），保留原生横滚与单一 `<table>`，因此工具栏用 CSS `position: sticky` 吸在固定顶栏下、表头用 `translateY` 跟随页面滚动吸在工具栏下方；页面标题/说明/操作按钮与账号作用域条不吸顶；≤800px 卡片视图不吸顶 |

## 目标与用户结果

- 桌面域名列表（>800px 表格视图）向下滚动时，工具栏卡片（域名分类、搜索、条件筛选、列筛选、显示选项、按清单勾选、移动端排序/全选、计数与生效 chips）吸在固定顶栏下方，页面标题与说明/操作按钮、账号作用域条随页面滚动。
- 域名表头行吸在工具栏下方；无论表格横向滚动到哪一列、筛选 chips 是否出现/清除、工具栏换行、打开详情抽屉导致主内容变窄，表头始终与工具栏底边和表体列对齐，并在表格末尾随表格归还流内。
- 保持“页面是唯一纵向滚动容器、表格只在 `.table-scroll` 内横向滚动”：不增加表内纵向滚动，不复制表头/不产生第二套可交互表头，不破坏排序列/筛选漏斗/状态帮助/列宽把手/列顺序拖动/粘性选择与操作列。
- ≤800px 域名页使用卡片视图，工具栏不吸顶、无表格表头，避免占屏与页面横向溢出。

## 非目标

- 不修改账号页、WHOIS、批次历史、同步范围弹层等其他页面的表头/工具栏吸顶行为；弹窗内吸顶仍按 [按注册商与指定账号刷新域名设计](sync-scope-selection.md)。
- 不把页面列表改成固定高度或表内纵向滚动，不复制/克隆 `<thead>`，不改用 `div` ARIA table。
- 不改变服务端分页、筛选、排序、导出、列宽/列顺序持久化、选择与批量语义；不改变吸底表尾、代理横向滚动条与批量条停靠。
- 不让页面标题、说明、导出/变更 NS 按钮或账号作用域条吸顶；窄屏卡片视图不启用顶部吸顶。

## 方案与机制

### 为什么不能直接给域名表头加 `position: sticky`

- `.domains-table-scroll` 是 `overflow-x: auto` 的原生横向滚动容器；它同时会成为垂直方向的滚动容器，表头 `th` 的 `sticky top` 只相对该容器自身生效，而容器高度与整张表相同、自身不纵向滚动，因此页面滚动时表头不会吸附在视口顶部。
- 若把表头 clone 到容器外：两套可交互排序/筛选/列宽/拖动控件会带来重复 Tab、重复语义、锚点与列宽同步成本；若拆成表头表+表体表或改 `div` ARIA table，会破坏单表语义与现有列宽/填充列/选择列协议；若把表格改为固定高度内部纵滚，则违背页面列表随文档滚动、吸底表尾/批量条的既有约定。
- 因此保留单一原生 `<table>`、原生横滚与页面纵向滚动：表头单元格仍留在 `<thead>` 中，只对单元格应用纵向平移来跟随页面滚动；横向位置天然由同一张表与 `.table-scroll` 决定，因此始终与表体列对齐。

### 工具栏吸顶

- 工具栏外层使用 `.domains-toolbar-dock` 包裹 `.toolbar-card`：桌面（`@media (min-width: 801px)`）下 `position: sticky; top: var(--topbar-h); z-index: 20; background: var(--c-bg)`，吸收 12px 底部间距与圆角/间隙背景，避免滚动行从工具栏与表头之间透出。
- `.domains-toolbar-dock` 设 `padding-bottom: 12px; margin-bottom: 4px`，`.domains-toolbar-dock > .toolbar-card` 的 `margin-bottom: 0`，合计保持原有 16px 间距；静止时视觉与原布局一致。
- 工具栏中的分类、搜索、条件筛选、列筛选（窄屏）、显示选项、按清单勾选、移动端排序/全选、计数与生效 chips 全部保持原有 DOM 与交互；条件/显示/列头气泡仍按原定位上下文锚定，工具栏粘顶不改变气泡的 `offsetParent`。

### 表头偏移计算与夹取

- `useStickyTableHead(enabled)` 在 `!isNarrow && tableShown` 时启用，`.domains-toolbar-dock` 的 ref 与 `.domains-table-scroll` 的 ref 分别由页面传入；复用 `DomainTable` 既有 `scrollRef` 回调 prop 同步对象 ref（供 `TableScrollbar`）与元素 state（供 hook 监听），`DomainTable` 本身无需改动。
- 纯函数 `computeStickyTableHeadOffset({ stickyTop, scrollTop, scrollBottom, headerHeight })`：
  - `raw = stickyTop - scrollTop`；≤0 时不吸顶（保持流内）。
  - `max = max(0, scrollBottom - headerHeight - scrollTop)`；超过时夹取到表格底部，表头随表格末尾离开。
  - 返回值四舍五入为整数像素，避免文字因亚像素平移发虚。
- `stickyTop = 固定顶栏高度（读取 `--topbar-h`，回退 56）+ dock.offsetHeight`；`scrollTop`/`scrollBottom` 取 `.domains-table-scroll` 的视口矩形，`headerHeight` 取 `thead` 的实际高度（`th` 的 transform 不影响 `thead` 盒子）。
- hook 监听 `window` 滚动（passive）、`resize` 以及 `ResizeObserver`（`.domains-table-scroll`、`.domains-toolbar-dock`、内部 `<table>`、`.page`），在滚动/尺寸变化时同步计算并写入 `.domains-table-scroll` 上的 `--domains-thead-offset`；无 rAF 队列依赖，滚动事件到达时立即写入变量。该路径在主线程执行，快速滚动时相对合成器滚动存在滞后(记录与改进方向见文末“滚动牵引感记录与改进方向”)。收起/切换窄屏或卸载时移除属性。
- CSS 在 `@media (min-width: 801px)` 下：
  - `.domains-table-scroll thead th { z-index: 4; transform: translateY(var(--domains-thead-offset, 0px)); }`
  - `.domains-table-scroll thead .col-check, .domains-table-scroll thead .col-actions { z-index: 5; }`（保持表头粘左/粘右列高于普通表头与表体粘性列）。
  - 表头背景沿用 `.data-table thead th` 的 `--c-surface` 不透明背景，覆盖下方滚动的表行。
- 叠加在粘顶工具栏下的层次：顶栏 `z-index: 50` → 工具栏 `20` → 锚定气泡 `30`（在工具栏/区域内部上下文）→ 表头 `4/5` → 吸底表尾 `6` → 批量条 `35`；抽屉与顶栏既有层级不变。

### 横向滚动与交互对齐

- `.table-scroll` 仍使用原生 `overflow-x: auto`、`tabIndex=0` 与 `TableScrollbar` 双向同步；表头与表体在同一 `<table>` 中，横向滚动时列位置天然一致；粘左选择列与粘右操作列在表头仍由 `.col-check`/`.col-actions` 固定，平移只作用于 Y 轴。
- 排序、列头筛选漏斗、状态帮助、列宽把手与列顺序拖动仍绑定在原表头单元格上；`useColumnOrderDrag` 与 `ColumnResizer` 只依赖横向坐标，纵向平移不影响命中、拖动和键盘操作；表头按钮聚焦/滚动定位按变换后的视觉矩形处理，不跳回页面顶部。
- 页面滚动时锚定气泡随锚点移动；当面板内操作改变工具栏高度（例如列头筛选勾选后出现生效 chips）而没有页面滚动时，hook 在偏移变化时派发 `ANCHORED_POPOVER_REFRESH_EVENT`，`useAnchoredPopover` 监听并在下一帧布局应用后 rAF 重定位，列头筛选气泡继续贴合移动后的表头按钮；页面滚动或横向滚动时同一事件在布局完成后刷新气泡，锚定间距保持 12px，不因表头粘顶而漂移。
- 打开推开式详情抽屉时主内容与 `.page` 变窄、工具栏换行；`ResizeObserver` 观察 `.page`/dock/滚动容器后重新计算偏移，表头继续贴在换行后的工具栏下方，抽屉不覆盖工具栏或表头。

### 窄屏与回退

- `@media (min-width: 801px)` 之外不声明粘顶/平移规则；`useStickyTableHead` 在 `isNarrow` 或表格未显示时清理 `--domains-thead-offset` 并不监听布局变化；≤800px 为卡片视图，工具栏随页面滚动，表尾按既有窄屏规则为静态。
- 不支持 `ResizeObserver` 时仍有 window `resize`/`scroll` 监听；脚本未运行或 hook 失败时仅表现为表头不吸顶，工具栏仍由 CSS 原样保留，表格、筛选、分页与导出不受影响；无持久化/数据库/接口改动，回滚只需移除 dock 包装、hook 与相关 CSS。

```mermaid
flowchart TB
  S["页面滚动 / window resize"] --> H["useStickyTableHead.apply()"]
  D["工具栏高度变化（chips/换行/抽屉推开）"] --> RO["ResizeObserver：dock / scroll / table / page"] --> H
  H --> C["computeStickyTableHeadOffset<br/>stickyTop = topbar + dock.offsetHeight<br/>夹取到表格底部"]
  C --> V["写入 --domains-thead-offset"]
  V --> T["表头 th translateY<br/>紧贴工具栏下缘 / 末尾归还"]
  V --> E["派发 ANCHORED_POPOVER_REFRESH_EVENT"]
  E --> P["useAnchoredPopover 重新锚定"]
  X["表格原生 overflow-x 横滚 / TableScrollbar"] --> A["同一 table 内表头与表体列天然对齐"]
```

## 关键决策与替代方案

- **原生单表 + 表头 translateY**（采用）：不拆分表头/表体、不复制交互控件、不改表格语义；横向滚动天然对齐；只需纵向偏移与末尾夹取。偏移由 hook 维护，滚动事件当帧更新。
- **克隆粘性表头或拆表头/表体表**（不采用）：需要复制排序/筛选/帮助/列宽/拖动全部交互与锚点，并处理重复可访问元素或改造为 ARIA table；复杂度和回归面远高于收益。
- **表格限高内部纵向滚动**（不采用）：会改变“页面滚动为主”的列表滚动归属，影响吸底表尾、批量条、抽屉与页面回到底部行为。
- **把 `.table-scroll` 设为 `overflow: visible` 用原生 sticky**（不可行）：域名表默认列宽 1766px 始终需要横向滚动，放松横向滚动会裁切列或引入页面横向滚动。
- **工具栏只做表头不做工具栏**：与用户选择的“工具栏 + 表头”不符；分开处理会让搜索/筛选入口滚出视野。
- **窄屏也吸顶**：390px 工具栏需换行成多行（约 200px 高），会严重挤压卡片列表；桌面 >800px 才启用的取舍已与用户确认。

## 失败与回滚

- 不修改服务端、数据库、API 或持久化偏好；所有改动为前端布局与滚动联动。
- 移除 `DomainsPage` 的 `.domains-toolbar-dock` 包装与 `useStickyTableHead` 调用、恢复 `scrollRef` 对象 ref 传递方式，并移除 `.domains-toolbar-dock`/`.domains-table-scroll thead th` 的 CSS 与 `ANCHORED_POPOVER_REFRESH_EVENT` 监听即可回退；不影响现有表格功能。
- 已知边界：表头吸顶依赖浏览器执行脚本与样式变量；禁用脚本时表头不吸顶但布局仍正常；表头偏移由主线程滚动事件更新，即使在正常设备上，吸附期间快速滚动也会出现“牵引/拖尾”感(原因、参考观察与原生 sticky 改进方向见文末“滚动牵引感记录与改进方向”)；无动画/过渡；横向滚动位置由原生滚动与代理条维护，不写存储。

## 验收清单

- 桌面 1280/1440/1700/801：滚动时 `.domains-toolbar-dock` 吸在固定顶栏（`top=56px`，`position=sticky`），工具栏卡片完整可见，页面标题/说明/操作按钮与 scope banner 滚出；工具栏包含搜索、分类、条件筛选、显示选项、按清单勾选、排序/计数与生效 chips。
- 表头实际 `th` 吸在工具栏下方（`th` 顶与 dock 底差值 ≤1px），表头底边位于表体行之上；滚动到表格末尾时表头随表格归位且不脱离表格；无页面横向溢出。
- 横向滚动（原生/代理条）后表头列与表体列 X 坐标一致，选择列粘左、操作列粘右；排序点击、列头筛选/状态帮助气泡、列宽键盘/拖动、列顺序拖动在表头吸顶状态下可用；列头筛选气泡在勾选产生 chips 导致工具栏增高后同步下移。
- 搜索/条件筛选产生或清除 chips、工具栏换行、推开式抽屉开关后，`--domains-thead-offset` 与表头位置更新并保持对齐；锚定气泡不漂移、不被工具栏/表头遮挡。
- 801px 表格视图吸顶生效；≤800px（含 390）卡片视图工具栏 static、无表头吸顶、无页面横向溢出；底部表尾/批量条/分页/选择与详情抽屉行为保持。
- 键盘：滚动后从工具栏 Tab 进入 `.table-scroll` 与表头排序/列宽控件，焦点环可见且页面不跳回顶部；表头按钮可键盘操作。
- 自动化：`pnpm typecheck`、`pnpm test`（含 `computeStickyTableHeadOffset` 单测）、`pnpm build`（首屏预算）与改动文件 Biome 通过；实际入口 8765 控制台 0 error、服务端日志无 5xx/level≥50。
- 实际入口量测与截图见 [SPEC-0040 验证证据](../specs/0040-domain-list-sticky-header.md#验证证据)。

## 滚动牵引感记录与改进方向

- 记录日期：2026-12-25
- 现象(用户反馈)：域名列表表头进入吸顶状态后，滚动页面时表头不是严格钉在工具栏下缘，而是像被滚动“牵着/拖着”走一小段再追上，观感上不严格固定。表头到达吸附线前随流滚动、滚动到表格末尾时夹取归还流内仍是既有设计，不属于本现象。

### 原因分析

- **设计意图**：吸顶范围与“原生单表 + 表头 `translateY`”方案是有意选择的(见上文“方案与机制”与“关键决策”)；文档目标是吸附后表头与工具栏底边差值 ≤1px、无动画/过渡，“牵引”不是设计的缓动效果。
- **实现副作用**：`useStickyTableHead` 在 window `scroll` 回调中同步读取 `.domains-table-scroll` 与 `thead` 的视口矩形、根元素 `getComputedStyle`，再写 `--domains-thead-offset` 驱动 `thead th` 的 `translateY`。这条路径每次滚动都在主线程执行，样式提交与合成器滚动不完全同帧；先读布局后写样式会在每个滚动事件上触发样式/布局同步，`Math.round` 的整像素取整在系统缩放或分数滚动偏移下还会产生 1px 台阶；两者叠加表现为拖尾、牵引感。滚动停止后表头仍会回到吸附线，静止时位置符合 AC-02。
- **对照原生 sticky**：浏览器在滚动/合成阶段直接维护 `position: sticky` 元素的位置，不经过主线程逐帧回调，因此能严格贴合吸附线。

### 参考观察：金山文档表格

- 参考页面：[金山文档在线表格 df_sites_cxxu](https://www.kdocs.cn/l/csU1hRED7aEA)。
- 实际结构与行为：网格容器 `#et_grid` 为 `overflow: hidden`，内容由 canvas `#et_canvas` 自绘，没有 DOM `<table>` 或 DOM 滚动条；在网格内按 `PageDown` 两次后可见行号由 21–55 变为 95–129，顶部列标题带(老域名、域名、注册商等)保持固定，页面窗口滚动位置不变。
- 结论：它的稳健来自**自绘冻结窗格 + 应用内虚拟滚动**(表头不参与行滚动，由渲染层按固定区域重绘)，属于电子表格类架构，不能直接套用到原生 `<table>`；可借鉴的是“表头与行滚动分层”，而不是某个 CSS 片段。对 DOM 表格，最接近的浏览器原生分层就是 `position: sticky`。

### 最佳实践与选项

**推荐路径**：在支持单轴滚动容器的浏览器中使用原生 `position: sticky`，未支持的浏览器保留现有 JS `translateY` 作为回退；不拆表、不克隆表头。

| 方案 | 做法 | 适用与代价 |
| --- | --- | --- |
| **原生 sticky + 单轴滚动容器(推荐)** | `@supports named-feature(single-axis-scroll-container)` 下将 `.domains-table-scroll` 设为 `overflow: auto clip`(等价于 `overflow-x: auto; overflow-y: clip`)，`thead th` 设 `position: sticky; top: var(--domains-thead-sticky-top)`；用 `ResizeObserver` 在顶栏与工具栏高度变化时更新粘顶值，不再逐滚动写 `translateY` 或监听 `scroll` | Chromium 156+ 已支持(Chrome/Edge 156+、Electron 45 基于 Chromium 156)；由合成器驱动，无逐帧主线程滞后；横向粘列仍跟随 `.table-scroll` 横滚，纵向吸顶跟随视口，表格末尾自然归还；按 2026-09-23 更新的支持信息，Firefox 与 Safari 尚无支持，需要保留 JS 回退 |
| 拆分表头/表体双表同步横滚 | 表头单独 sticky，表体横向滚动同步 `scrollLeft` | 兼容所有浏览器，但复制排序、筛选、列宽、拖动控件会带来重复焦点与 ARIA 成本，违背单一原生表约束，不推荐 |
| 限高表内双向滚动 | `.table-scroll` 固定高度纵向滚动，原生 `th` sticky 在同一滚动容器内生效 | 兼容所有浏览器，但改变页面滚动归属，影响吸底表尾、批量条与抽屉既有语义，不采用 |
| 保留 JS `translateY` 作为回退 | 仅在 `CSS.supports("named-feature(single-axis-scroll-container)")` 为 false 时启用；缓存几何、滚动回调内不读布局、去掉整像素取整 | 覆盖 Firefox、Safari 等未支持浏览器；主线程驱动无法彻底达到原生 sticky 的严格固定 |

实现提示(若后续落地)：

- CSS `@supports named-feature(single-axis-scroll-container)` 与 JS `CSS.supports("named-feature(single-axis-scroll-container)")` 使用同一判定，未支持浏览器继续走现有 JS 路径。
- 现有 `.data-table thead th.data-col { position: relative; }` 特异性高于 `.domains-table-scroll thead th`，原生 sticky 规则需要覆盖该规则(例如同时匹配 `.domains-table-scroll thead th.data-col`，或将规则置于其后)。
- 粘左 `.col-check` 与粘右 `.col-actions` 的表头单元格需要同时具备 `top` 与既有 `left`/`right`，并保持现有 `z-index: 5` 层级；表头背景保持不透明。
- 工具栏高度随 chips、换行与抽屉开关变化，`sticky-top` 取固定顶栏高度加 dock 实际高度，只在布局变化时写入并派发 `ANCHORED_POPOVER_REFRESH_EVENT`；滚动时不再写任何偏移。

支持范围参考：[Bram.us：CSS position: sticky now sticks to the nearest scroller on a per axis basis](https://www.bram.us/2026/03/30/css-sticky-per-axis/)(2026-09-23 更新)与 [Single-axis scroll containers](https://blog.river.me/single-axis-scroll/)。

### 验证记录

- Edge 159(Chromium 159)：`CSS.supports("named-feature(single-axis-scroll-container)")` 为 true；独立探针页面用 `overflow: auto clip` 的 500px 宽横滚容器包裹 1500px 表格，`thead th` 设 `position: sticky; top: 40px`、首列设 `left: 0`；在 `window.scrollTo(0, 1000)` 且容器 `scrollLeft = 250` 后，表头单元格顶边仍在视口 y=40，粘左列 left 保持容器左缘 100，其余列横向移动 250px。
- Electron 45.7.0(Chromium 156.0.8078.129)：同一探针通过，`named-feature` 为 true，`overflow` 计算为 `auto clip`，表头单元格顶边 y=40，粘左列 x=100，其余列横移 250px。
- 以上仅在隔离探针验证新方案可行性；域名列表实际页面改造与性能回归尚未执行。
