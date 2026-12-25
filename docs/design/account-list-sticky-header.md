## 账号列表吸顶工具栏与表头设计

- 状态：Implemented（2026-12-25 已实现、通过自动化与实际入口验证及用户验收，证据见 [SPEC-0042](../specs/0042-account-list-sticky-header.md) E1）
- 日期：2026-12-25
- 关联：[SPEC-0042](../specs/0042-account-list-sticky-header.md)、[域名列表吸顶工具栏与表头设计](domain-list-sticky-header.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[账号列表双筛选入口设计](account-dual-filter-entry.md)、[表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[设计令牌与组件规则](../../DESIGN.md)

### 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的吸顶工具栏包装与表头滚动联动；[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 的 `.table-scroll` 回调 ref 与原生 `.data-table`；[`use-sticky-table-head.ts`](../../apps/web/src/lib/use-sticky-table-head.ts) 的单轴滚动容器原生吸顶与缓存几何回退；[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 既有工具栏、单一账号表、列头筛选、批量条、吸底分页表尾与代理滚动条 |
| 复用原语 | `.toolbar-card`、`.table-card`（`overflow: clip`）、`.table-scroll`（`overflow-x: auto`、`tabIndex=0`、可访问名称）、`.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnOrderDrag`、`.col-check`/`.col-actions` 粘性列、`TableFooter`/`TablePagination`/`TableScrollbar`、`useStickyFooterHeight`、`.bulk-bar`/`.page-with-bulk`、`.chips-row`、`FilterConditionsPanel`/`ColumnFilterPopover`/`DisplayPanel`/`AnchoredPopover`；不新增表格组件、近似表格或私有单元格样式 |
| 共享层泛化 | [`use-sticky-table-head.ts`](../../apps/web/src/lib/use-sticky-table-head.ts) 的 CSS 变量统一为 `--table-sticky-head-top`（原生粘顶值）与 `--table-sticky-head-offset`（回退纵向平移量），回退模式写 `data-sticky-head="fallback"`、原生模式写 `data-sticky-head="native"`；`styles.css` 用 `.table-toolbar-dock` 统一工具栏吸顶包装，用 `.table-scroll[data-sticky-head]` 统一表头层级与回退/原生规则，域名页与账号页共用，不再在页面内复制偏移逻辑 |
| 与参考实现的差异 | 账号页工具栏包含搜索、条件筛选、显示选项、全选当前筛选、导出账号 XLSX/CSV Split Button、计数与 chips；没有域名分类下拉、账号作用域条与推开式详情抽屉。账号页 ≤800px 仍保留横向滚动表格而不切卡片，因此断点仍按 `isNarrow`（`max-width: 800px`）关闭吸顶，窄屏表格、工具栏、列头筛选与底部抽屉保持原行为。表卡和工具栏不新增专用组件或样式，仅接线共享 hook 与共享 class |

### 目标与用户结果

- 桌面账号列表（>800px）向下滚动时，工具栏卡片（搜索、条件筛选、显示选项、全选当前筛选、导出账号、计数与生效 chips）吸在固定顶栏下方，页面标题/说明/操作按钮、同步面板、摘要条与提示块随页面滚动。
- 账号表头行吸在工具栏下方；横向滚动到任一列、筛选 chips 出现或清除、工具栏换行、气泡打开或列宽变化时，表头始终贴住工具栏底边并与表体列对齐，滚动到表格末尾后随表格归还流内。
- 保持“页面是唯一纵向滚动容器、表格只在 `.table-scroll` 内横向滚动”：不增加表内纵向滚动，不复制表头，不破坏排序列/列头筛选漏斗/列宽把手/列顺序拖动/粘性选择与操作列。
- ≤800px（含 390）账号表仍可横向滚动，但工具栏与表头不吸顶、不写粘顶变量；页面无横向溢出。账号页既有双筛选入口、选择与批量条、导出、分页、吸底表尾与代理滚动条语义不变。

### 非目标

- 不修改域名页、WHOIS、批次历史、同步范围弹层或账号配置弹窗的表头/工具栏吸顶行为（域名页仅随共享层改名做回归验证）。
- 不把账号表改成固定高度或表内纵向滚动，不克隆 `<thead>`，不拆表头/表体双表，不改用 `div` ARIA table。
- 不改变筛选、排序、选择、批量同步、导出、列宽/列顺序持久化、分页与每页条数设置；不改变账号页窄屏仍为可横滚表格的结构。
- 不让页面标题、说明、操作按钮、同步面板、摘要条或提示块吸顶；窄屏不启用顶部吸顶。

### 方案与机制

#### 工具栏吸顶

- 账号页工具栏外增加共享包装 `.table-toolbar-dock`（ref 交给 `useStickyTableHead`）：`@media (min-width: 801px)` 下 `position: sticky; top: var(--topbar-h); z-index: 20; background: var(--c-bg)`，吸收底部间距与圆角/间隙背景，避免滚动行从工具栏与表头之间透出。
- `.table-toolbar-dock` 设 `padding-bottom: 12px; margin-bottom: 4px`，`.table-toolbar-dock > .toolbar-card` 设 `margin-bottom: 0`，合计保持原有 16px 间距；静止时视觉与原布局一致。
- 工具栏内搜索、条件筛选、显示选项、全选当前筛选、导出账号、计数、生效 chips 与各气泡保持原有 DOM、样式与交互；工具栏粘顶不改变气泡的 `offsetParent`。

#### 表头吸顶机制

- 账号页在 `tableShown` 判定后调用 `useStickyTableHead(!isNarrow && tableShown)`：`stickyDockRef` 挂在 `.table-toolbar-dock`；`.accounts-table-scroll` 使用 hook 的 `setTableScrollElement` 回调 ref，`tableScrollRef` 对象 ref 继续传给 `TableScrollbar` 的 `targetRef`。
- 支持单轴滚动容器的浏览器（Chromium 156+，含 Electron 45）：`supportsSingleAxisScrollContainers()` 先检查 `CSS.supports("named-feature(single-axis-scroll-container)")`，再探测 `overflow-x: auto; overflow-y: clip` 的计算值为 `auto`/`clip`，通过后写入 `data-sticky-head="native"`；`--table-sticky-head-top = 固定顶栏高度（读取 --topbar-h，回退 56）+ dock.offsetHeight`，只在初始挂载、window `resize` 与 `ResizeObserver(dock)` 高度变化时写入，滚动不执行 JS 偏移。
- 原生样式：`.table-scroll[data-sticky-head="native"]` 设 `overflow-y: clip`，`thead th` 与 `th.data-col` 设 `position: sticky; top: var(--table-sticky-head-top, ...); transform: none`（特异性高于 `.data-table thead th.data-col { position: relative }`）；横滚、纵向吸顶与表格末尾归位由浏览器按单轴滚动容器与表格包含块完成。
- 回退路径（不支持单轴滚动容器或检测失败）：写 `data-sticky-head="fallback"`，用 `computeStickyTableHeadOffset` 计算浮点偏移并通过 `--table-sticky-head-offset` 驱动 `thead th` 的 `translateY`；`ResizeObserver` 观察滚动容器、dock、内部 `<table>`、`.page` 与根元素并在布局变化时重算缓存几何，window `scroll`（passive）回调只读取 `window.scrollY` 计算并写入偏移，不读取布局；偏移在表格末尾按 `scrollBottom - headerHeight - scrollTop` 夹取归还流内。
- 两种模式在粘顶值或偏移变化时派发 `ANCHORED_POPOVER_REFRESH_EVENT`；`useAnchoredPopover` 监听后在下一帧重新定位，保证列头筛选气泡、条件筛选面板与显示选项面板在工具栏增高或换行后仍贴合触发按钮，间距保持 12px。
- 层级沿用既有约定：顶栏 `z-index: 50` → 工具栏 `20` → 锚定气泡 `30`（工具栏/区域内部上下文）→ 表头 `4/5` → 吸底表尾 `6` → 批量条 `35`；账号表头粘左选择列与粘右操作列同时具备 `top` 与既有 `left`/`right`，背景不透明并保持 `.col-check`/`.col-actions` 既有可读性。

#### 横向滚动与交互对齐

- `.table-scroll` 继续使用原生 `overflow-x: auto`、`tabIndex=0` 与 `TableScrollbar` 双向同步；表头与表体在同一 `<table>` 中，横向滚动时列位置天然一致；粘左选择列与粘右操作列的表头单元格由既有 `.col-check`/`.col-actions` 与共享 `z-index: 5` 维持。
- 排序、列头筛选漏斗、列宽把手与列顺序拖动仍绑定原表头单元格；`useColumnOrderDrag` 与 `ColumnResizer` 只依赖横向坐标，纵向吸顶不影响命中、拖动与键盘操作。
- 搜索/条件筛选/列头筛选产生或清除 chips、工具栏在 801px 附近换行时，dock 高度变化触发 `ResizeObserver` 更新 `--table-sticky-head-top` 并刷新锚定气泡；表头与工具栏底边保持贴合。
- 勾选行时批量条仍在 `.table-card` 内停靠在吸底表尾上方，不推动行、不遮挡表头；分页、每页条数、代理横滚条与 toast 偏移沿用现有实现。

#### 窄屏与回退

- `@media (min-width: 801px)` 之外不声明 `.table-toolbar-dock` 粘顶、表头定位或平移规则；`useStickyTableHead` 在 `isNarrow` 或无表格时清理 `data-sticky-head`、`--table-sticky-head-top` 与 `--table-sticky-head-offset`，不监听布局变化。
- 不支持 `ResizeObserver` 时仍有 window `resize`/`scroll` 监听；脚本未运行或 hook 失败时表头不吸顶、工具栏仍按普通流排布，表格、筛选、分页、导出与批量操作不受影响；无数据库/接口/持久化改动，回滚只需移除账号页包装、hook 调用与共享 CSS 变更。

```mermaid
flowchart TB
  Q["supportsSingleAxisScrollContainers<br/>named-feature + overflow:auto clip 计算值"]
  Q --> N["原生路径：Chromium 156+<br/>data-sticky-head=native，ResizeObserver 更新粘顶值"]
  Q --> F["回退路径：不支持单轴滚动容器<br/>data-sticky-head=fallback，缓存几何写偏移"]
  D["工具栏高度变化（chips / 换行）"] --> R["ResizeObserver 重新测量"]
  R --> N
  R --> F
  N --> T["thead th 原生 position:sticky<br/>贴住 dock / 表格末尾归还"]
  F --> U["thead th translateY<br/>贴住 dock / 末尾夹取"]
  T --> E["偏移或高度变化派发<br/>ANCHORED_POPOVER_REFRESH_EVENT"]
  U --> E
  E --> P["useAnchoredPopover 重新锚定气泡"]
  X["表格原生横滚 / TableScrollbar"] --> A["同一 table 内表头与表体列天然对齐"]
```

### 关键决策与替代方案

- **仅桌面 ≥801px 启用吸顶**（用户确认）：与域名页断点一致；账号页窄屏虽然仍是可横滚表格，但 390px 下工具栏本身约 171px，加上固定顶栏与表头约 267px，占 844px 视口约三成，容易挤压行视图与软键盘空间，因此窄屏保持现有滚动方式、不吸顶。
- **共享 hook + 属性门控 CSS，不复制域名页逻辑**（采用）：`useStickyTableHead` 只依赖传回的 dock/scroll 元素，与页面无关；CSS 用 `data-sticky-head` 属性选择器与 `--table-sticky-head-*` 变量统一规则。相比在账号页复制一份 CSS 变量或第二个 hook，可避免两套行为漂移，并由域名页回归验证覆盖共用路径。
- **原生单轴滚动容器 + 缓存几何回退**（采用）：同 [域名列表吸顶工具栏与表头设计](domain-list-sticky-header.md) 的决策；不拆表、不克隆表头、不改表内纵滚。
- **把账号页全宽度吸顶**（未采用）：窄屏工具栏占屏过高，且用户确认按桌面断点启用。
- **让页面标题/同步面板/摘要条也吸顶**（未采用）：会长时间占用视口且把主要上下文固定在顶部，不符合现有列表页约定。

### 失败与回滚

- 不修改服务端、数据库、API 或持久化偏好；改动范围为前端共享 hook、共享 CSS 相关选择器、账号页接线、域名页 class 名与相关文档/测试。
- 回滚：账号页移除 `.table-toolbar-dock` 包装并改回 `ref={tableScrollRef}` 与 `useRef`、移除 `useStickyTableHead` 调用；共享层可恢复原 `--domains-thead-*` 变量名与 `.domains-toolbar-dock` 选择器（或在不需要账号页吸顶时只关闭 `useStickyTableHead` 的账号页启用），不影响筛选、排序、分页、导出与批量功能。
- 已知边界：原生路径依赖 Chromium 156+ 单轴滚动容器与脚本写入属性/粘顶变量；回退路径由主线程滚动回调更新偏移，快速滚动仍有轻微拖尾；禁用脚本时表头不吸顶且页面布局正常；真实 Firefox/Safari 与真实 Electron 窗口走查按 SPEC-0042 记录未执行项。

### 验收清单

- 桌面 1280/1440/1700/801：滚动到吸顶位置后 `.table-toolbar-dock` 的计算样式为 `position: sticky`、`top` 为顶栏高度；工具栏卡片全部控件与 chips 可见可操作；页面标题、说明、操作按钮、同步面板、摘要条与提示块已滚出；≤800px（800/390）工具栏为 `static` 不吸顶。
- 表头 `th` 顶边与 dock 底边差值 ≤1px；表头底边位于首行数据之上；滚动到表格末尾时表头随表格归位；任意横向 `scrollLeft` 下表头与表体列 X 坐标对齐，粘左选择列与粘右操作列保持。
- 搜索产生/清除 chips、条件筛选/列头筛选产生或清除 chips、工具栏在 801px 换行后，`--table-sticky-head-top`（或回退偏移）与表头位置更新并保持对齐；列头筛选、条件筛选与显示选项气泡不漂移、间距保持 12px，Esc 关闭回焦触发按钮。
- 排序、列头筛选、列宽拖动/键盘、列顺序拖动、全选当前筛选、行选择与批量条、导出、分页与代理横滚条在吸顶状态下可用；窄屏 ≤800px 表格仍可横向滚动、列筛选底部抽屉与工具栏双入口正常、页面无横向溢出。
- 机制核验：支持单轴滚动容器的浏览器中账号 `.table-scroll` 具 `data-sticky-head="native"`、计算 `overflow: auto clip`、无 `--table-sticky-head-offset`、`thead th` 为 `position: sticky` 且 `transform: none`；强制回退时具 `data-sticky-head="fallback"`、浮点 `--table-sticky-head-offset` 与 `translateY`；≤800px 或隐藏表格时属性与变量清理。
- 回归：域名页仍正常吸顶（`.table-toolbar-dock` 与 `.table-scroll[data-sticky-head="native"]` 生效、≤800px 卡片无吸顶），自动化、构建与改动文件 Biome 通过，实际入口控制台 0 error、服务端日志无新增错误；证据见 [SPEC-0042](../specs/0042-account-list-sticky-header.md#验证证据)。

### 验证记录

- 2026-12-25 Edge 159（Chromium 159）实际入口 `http://127.0.0.1:8765/accounts`：1280×900 账号页 `.accounts-table-scroll` 具 `data-sticky-head="native"`、`overflow: auto clip`、`--table-sticky-head-top=157px`；滚动至吸顶后表头顶与工具栏 dock 底差 -0.19px（≤1px），横向滚动 260 后表头与表体列 maxDelta 0；搜索 chips 使 dock 增高到 152px 后粘顶值更新为 208px 且差保持 -0.19px；列头筛选/条件筛选/显示选项气泡间距 12px 并跟随滚动/横滚；801 宽工具栏换行后仍对齐；800/390 清理属性与变量、dock static、账号表仍可横滚且页面无溢出；主世界强制回退模拟 `data-sticky-head="fallback"`、浮点 `--table-sticky-head-offset` 与 `translateY` 对齐通过；域名页 1280/390 回归通过。完整量测、截图清单与自动化结果见 [SPEC-0042](../specs/0042-account-list-sticky-header.md#验证证据)。
