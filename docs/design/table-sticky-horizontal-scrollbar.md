# 表格吸底横向滚动条设计

- 状态：Implemented（2026-12-23，已完成实现、自动化、隔离实例与实际入口验证；2026-12-25 域名列表新增吸顶工具栏与表头，见 [域名列表吸顶工具栏与表头设计](domain-list-sticky-header.md) 与 [SPEC-0040](../specs/0040-domain-list-sticky-header.md)，本设计的代理横向滚动条继续作为横滚入口并与吸顶表头同步对齐；2026-12-27 域名列表新增表格/卡片视图切换，代理横向滚动条仅在表格视图渲染（卡片视图不渲染），窄屏主动表格视图仍按溢出显示，见 [域名列表视图切换设计](domain-view-switch.md) 与 [SPEC-0048](../specs/0048-domain-view-switch.md)；2026-12-31 修订：`TableScrollbar` 改为自定义指针滑块（不嵌套第二个原生滚动容器，解决拖动滞后卡顿）；注册局查询结果表接入同一表尾代理条并隐藏 `.table-scroll` 原生横滚条，短表只保留一条滚动条，长表滚动时滚动条常驻吸底表尾不被遮挡，见下文“2026-12-31 修订”；2026-12-31 二次修订：三张主表改为**表格独立滚动视口**（仿飞书在线表格）——`.table-scroll` 自带纵向+横向滚动、表头在滚动区内吸顶、右沿纵向与底沿横向自定义滑块常驻、表尾移到滚动区之外不再遮挡，页面不再因表格而滚动，见下文“2026-12-31 二次修订”；2026-12-31 三次修订：滚动条样式对齐 WPS 参考（16px 白底细边槽、6px 圆角滑块、两端步进箭头）并避让冻结常驻区域（纵向从表头下缘开始、横向位于粘左选择列与粘右操作列之间），见下文“2026-12-31 三次修订”；2026-12-31 四次修订：表格滚动区高度计入吸顶工具栏高度与卡片下方内容，页面滚到底时表格区停在吸顶工具栏下方、吸顶表头与纵向滚动条顶部不被遮挡，见下文“2026-12-31 四次修订”；2026-12-31 五次修订：横向槽并入吸底表尾 `TableFooter` 槽位（portal）、纵向槽底边按 sticky 表尾/批量条收口，批次历史/逐域名处理明细/注册局查询历史三张页面级分页表接入同一共享组件，见下文“2026-12-31 五次修订”）
- 日期：2026-12-23
- 关联：[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[表格分页与底部批量条停靠设计](table-pagination-bottom-dock.md)、[SPEC-0029](../specs/0029-table-sticky-horizontal-scrollbar.md)、[设计令牌与组件规则](../../DESIGN.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 与 [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 的 `.table-card` / `.table-scroll` / 吸底 `.table-footer` / `.bulk-bar`；[`TablePagination.tsx`](../../apps/web/src/components/table/TablePagination.tsx) 的共享表格原语接入方式 |
| 复用原语 | `.data-table`、`.table-scroll`（`overflow-x: auto`、`tabIndex={0}`、可访问名称）、`.table-card`、`TableFooter` 的 `scrollbar` 槽位、`.table-footer`、`.domains-table-footer` / `.accounts-table-footer`、`useStickyFooterHeight` 写入的 `--sticky-footer-height`、`.table-card .bulk-bar` 停靠偏移、`.table-footer-main` 的既有文字/分页/每页条数结构 |
| 新增共享层 | [`TableScrollbar.tsx`](../../apps/web/src/components/table/TableScrollbar.tsx) 与纯函数 [`table-scrollbar.ts`](../../apps/web/src/lib/table-scrollbar.ts)：接收横向滚动容器 ref，测量 `scrollWidth/clientWidth`，仅在溢出时显示；自定义滑块（`.table-scrollbar-track` / `.table-scrollbar-thumb`）以指针拖动与 rAF 同步 `scrollLeft`，不再嵌套第二个原生滚动容器（2026-12-31 起移除 `.table-scrollbar-spacer` 与轨道原生滚动条样式）；`TableFooter` 的顶部 `scrollbar` 槽位与 `.table-footer-main` |
| 与参考实现的差异 | 吸底表尾内部增加顶部横向滚动条行（视觉上位于分页控件上方）；`DomainsPage`、`AccountsPage` 与注册局查询结果表（`WhoisResultPanel`，批量与历史详情共用）通过 `TableFooter` 的 `scrollbar` 槽位渲染代理条；隐藏这三张表 `.table-scroll` 的原生横向条，仅保留代理条；其他表格与弹窗子表不变 |

## 目标与用户结果

- 以域名列表为例：列数多、默认列宽合计超过内容区宽度时，表格需要横向滚动；此前原生横向滚动条位于表格内容最底部，页面滚到表格中部、表头已离开视野时无法直接拖动横向条。
- 用户结果：在域名表与账号表滚动到任意位置时，分页表尾上方始终可见一条横向滚动条；拖动它或滚动表格任一处，二者位置实时一致；未发生横向溢出时不占高度；滚动到页面底部时随表尾在流内归位，不与最后一行、分页表尾或批量条重叠。

## 非目标

- 不改动其他页面表格、弹窗子表、账单弹窗或配置导入预览表的滚动与表尾形态。
- 不引入容器内纵向滚动，不改变服务端分页、筛选、排序、导出、列宽持久化与列顺序协议；域名列表的吸顶工具栏与表头由 [域名列表吸顶工具栏与表头设计](domain-list-sticky-header.md) 单独定义（2026-12-25 替代“不将表头改为吸顶常驻”的早期范围限制），本设计仍负责 `.table-scroll` 横向滚动与代理条同步。
- 不改变 `.table-scroll` 的键盘可达性（仍可 Tab 聚焦、方向键横向滚动）与触屏/触控板原生滚动。
- 不为代理条新增独立批量操作或分页逻辑。

## 方案与机制

### 原生滚动条的限制

`overflow-x: auto` 的原生横向条固定渲染在滚动容器底边，而 `.table-scroll` 与整张表同高；给容器或包装层添加 `position: sticky` 无法把滚动条移入视口。将表格改为限高内部纵向滚动可常驻原生条，但会违背本项目“页面滚动为主；表格只在自身容器内横向滚动”的约定，并干扰吸底表尾与批量条，因此不采用。

### 结构

- `DomainTable` 的 `<section className="table-scroll domains-table-scroll">` 与 `AccountsPage` 的账号表 `<section className="table-scroll accounts-table-scroll">` 接收父页面传入的 ref（域名经 `scrollRef` 回调，账号经 `useStickyTableHead` 的 `setTableScrollElement`；同一对象 ref 传给 `TableScrollbar`）。表头吸顶由共享 `useStickyTableHead` 与 `data-sticky-head` 属性层管理，不改变本规格的横滚同步、显隐与高度计入规则。
- 页面在吸底 `.table-footer` 内、原底栏内容之前渲染共享 `<TableScrollbar targetRef={scrollRef} label="..." />`（域名表、账号表与注册局查询结果表均通过 `TableFooter` 的 `scrollbar` 槽位接入）；原底栏内容放入 `.table-footer-main`，保留原有文字、每页条数选择与 `TablePagination`。
- `.domains-table-footer` / `.accounts-table-footer` 改为由 `TableFooter` 组合：滚动条行在上（`scrollbar` 槽位），底栏内容行在下（`.table-footer-main`）；整块仍由 `.table-footer-sticky` 的 `position: sticky; bottom: 0` 吸底，`useStickyFooterHeight` 测量到的高度自动包含滚动条行，`.table-card .bulk-bar` 的 `bottom: calc(var(--sticky-footer-height) + 12px)` 无需新变量即可停靠在滚动条上方。
- 仅对 `.domains-table-card .table-scroll`、`.accounts-table-card .table-scroll` 与 `.whois-result-card .table-scroll` 隐藏原生横向条（保留 `overflow-x: auto`），避免短表同时暴露原生条与代理条形成两条滚动条。

### 显隐与同步

- `TableScrollbar` 以 `ResizeObserver` 观察目标滚动容器与内部 `<table>`，在首帧布局、容器/表格尺寸变化及窗口 `resize` 时重新读取 `scrollWidth`、`clientWidth`，并写入代理占位宽度。
- 仅当 `scrollWidth - clientWidth > 1` 时显示；否则 `hidden` 不占位。域名表切为卡片视图时不渲染 `.domains-table-scroll` 与 `TableScrollbar`，代理条不存在也不占位；窄屏主动选择表格视图时 `.domains-table-scroll` 照常挂载，代理条按溢出显示；账号表在窄屏保持表格滚动时仍可用。
- 目标滚动容器的 `scroll` 事件以 rAF 合并更新滑块位置；指针拖动滑块/点击轨道空白处时直接写目标 `scrollLeft` 并同步滑块位移，不再有第二个原生滚动容器参与 `scroll` 事件回环。列宽拖动/表头拖动接近边缘自动横滚、筛选刷新、列显隐/顺序/列宽变化与 `AnchoredPopover` 滚动跟随均通过同一 `scrollLeft` 状态一致生效。
- 滑块宽度按 `clientWidth / scrollWidth` 比例计算并保留 28px 最小可拖动宽度；轨道 `tabIndex={-1}` 不增加额外 Tab 停靠，键盘仍通过原 `.table-scroll[tabindex="0"]` 的方向键横滚，触控板/触屏横滚仍由 `.table-scroll` 原生处理。

### 样式与层级

- 滚动条行高 18px（12px 轨道 + 上下 3px 留白），背景使用 `--c-surface`，轨道透明、自定义滑块高 8px 使用 `--c-border-strong`（hover/拖动使用 `--c-text-3`），两端圆角；遵循 `prefers-reduced-motion`（无新增动画）。
- 吸底表尾保持不透明背景与既有阴影；滚动条行位于表尾内部顶部，视觉上在分页控件上方。底栏增高 18px 后，`toast-region` 依赖表尾高度的固定底部偏移同步加 18px（`66px → 84px`、`142px → 160px`，窄屏账号表尾 `72px → 90px`），避免 toast 被表尾遮挡。

### 机制图

```mermaid
flowchart TB
  T["表格内容变化 / 窗口 resize / 列显隐与列宽变化"] --> R["ResizeObserver 观察 .table-scroll 与 table"]
  R --> M["读取 scrollWidth / clientWidth<br/>写入代理占位宽度"]
  M --> Q{"scrollWidth - clientWidth > 1?"}
  Q -->|否| H["TableScrollbar hidden<br/>不占高度，原生条因无溢出不显示"]
  Q -->|是| V["表尾顶部显示代理滚动条行<br/>吸底表尾 height 增加 18px"]
  V --> F["useStickyFooterHeight 更新 --sticky-footer-height<br/>批量条自动停靠在表尾上方 12px"]
  D["拖动代理轨 / 表格滚轮、方向键或触控板横向滚动"] --> S["两端 scrollLeft 双向同步<br/>差值 < 1px 不写回"]
  S --> T
```

## 关键决策与替代方案

- **代理同步横向条并入吸底表尾内部**：天然复用 `--sticky-footer-height`，批量条和页面底部归位无需第二套高度变量；独立 sticky 兄弟元素需要同时调整批量条、toast 和回流顺序，容易在短表/底部重叠。
- **默认隐藏原生横向条**：代理条已常驻表尾上方；保留原生条会在表格末尾重复出现两条相邻控件。隐藏后仍保留 `overflow-x: auto`、焦点与触屏/键盘滚动。
- **不改容器为内部纵向滚动**：虽然原生横向条会常驻容器底部，但违背页面滚动归属约定并影响表尾、批量条和抽屉布局，收益不足。
- **保留 1px 溢出容差**：浏览器 `scrollWidth/clientWidth` 取整与缩放可能产生亚像素误差，差值 ≤1px 视为未溢出，避免无意义滚动条。

## 2026-12-31 修订：自定义滑块与注册局结果表接入

### 背景与问题

- 注册局查询结果表沿用表尾代理条，但没有隐藏 `.table-scroll` 原生横向条；表格项数少时原生条与表尾代理条上下叠出两条滚动条。若改回只保留原生底部条，长表滚动时表尾吸底栏会遮挡底部原生条（且部分浏览器使用悬浮滚动条时默认不可见）。
- 原代理条用第二个原生 `overflow-x: auto` 轨道加等宽占位元素实现，靠两套 `scroll` 事件互相写 `scrollLeft` 同步；拖动滑块时两套滚动事件互相追赶，视觉上内容滞后、卡顿。

### 方案

- **自定义指针滑块**：`TableScrollbar` 改为 `.table-scrollbar-track` 内绝对定位的 `.table-scrollbar-thumb`，几何计算抽到纯函数 [`table-scrollbar.ts`](../../apps/web/src/lib/table-scrollbar.ts)（`computeTableScrollbarThumb` / `scrollLeftFromThumbDrag` / `scrollLeftForThumbCenter`）。滑块宽度按 `clientWidth / scrollWidth` 比例计算并保留 28px 最小宽度；拖动滑块或点击轨道空白处直接写目标 `scrollLeft`，目标 `scroll` 事件用 rAF 合并更新滑块 `translate3d` 位移；不再嵌套第二个原生滚动容器，也不再有事件回环。键盘、触控板与触屏横滚仍由 `.table-scroll` 原生处理。
- **注册局查询结果表**：`WhoisResultPanel` 继续通过 `TableFooter` 的 `scrollbar` 槽位在吸底表尾顶部渲染 `<TableScrollbar targetRef={scrollRef} label={`横向滚动${label}`} />`（批量与历史详情共用）；`WhoisResultTable` 给卡片加 `whois-result-card`，CSS 对 `.whois-result-card .table-scroll` 隐藏原生横向条（保留 `overflow-x: auto`、`tabIndex={0}` 与可访问名称）。短表只有表尾一条代理滚动条；长表滚动时代理条随吸底表尾常驻视口底部，不被底栏遮挡；无溢出或隐藏列后不溢出时代理条 `hidden` 不占位，表尾高度随 `useStickyFooterHeight` 自动收紧。
- **共享层一致性**：域名表、账号表与注册局结果表共用同一自定义滑块与纯函数几何，`table-scrollbar-spacer` 与轨道原生滚动条样式已移除。
- **页面右沿纵向滚动条**：改为自定义 DOM 滑块 [`PageScrollbar`](../../apps/web/src/components/PageScrollbar.tsx) + 几何纯函数 [`page-scrollbar.ts`](../../apps/web/src/lib/page-scrollbar.ts)，仿飞书在线表格：`html { scrollbar-width: none }` + `html::-webkit-scrollbar { display: none }` 隐藏原生根滚动条，右沿固定 12px 透明轨道（`top: var(--topbar-h)` 到视口底部）内 8px 圆角滑块（`--c-border-strong`，hover/拖动 `--c-text-3`），按 `clientHeight / scrollHeight` 计算滑块高度并保留 28px 最小高度；指针拖动/点击轨道直接写 `window.scrollY`，`scroll` 事件以 rAF 更新滑块位移；页面不可滚动时 `hidden` 不占位。全局细滚动条规则排除 `html` 与 `.page-scrollbar-track`，其他滚动容器保持原有 `scrollbar-width: thin`。Edge 159 实测：原生 `::-webkit-scrollbar` 样式在页面根上不可见（悬浮原生滚动条静止隐藏），自定义 DOM 滑块常驻可见。
- **测试**：`apps/web/test/table-scrollbar.test.ts` 覆盖滑块几何、拖动/点击换算、自定义滑块渲染与 `whois-result-card` 接线。

### 验收补充

- `/whois` 批量结果与历史详情：页面右沿纵向滚动条为自定义 DOM 滑块，常驻可见（Edge 实测 `innerWidth - clientWidth = 0`，滑块按比例显示）；有横向溢出时只出现一条滚动条，位于吸底表尾顶部，`.table-scroll` 无原生横滚条；短表与长表均不出现双条，长表滚动时滚动条常驻吸底表尾不被遮挡；拖动滑块与表格内容 1:1 同步且无滞后，点击轨道可跳转；滚轮/触控板/键盘横滚同步；隐藏列后不溢出时滚动条隐藏且不占位；表尾高度 67px、批量条停靠不重叠；390 窄屏页面无横向溢出。
- 域名页、账号页回归通过。

## 2026-12-31 二次修订：表格独立滚动视口（仿飞书在线表格）

### 背景与问题

- 表尾代理横向条只在页面滚动到表尾时可见；表格越长，用户越看不到表格的纵向滚动条，页面右沿的原生纵向条在 Edge/Chrome 悬浮模式下静止还会隐藏。
- 用户确认目标形态是飞书在线表格：表格自己是滚动视口，右沿纵向条 + 底沿横向条都在表格卡片内部常驻，吸底表尾移到滚动区之外不再遮挡；短表不出现滚动条、无重复条；页面本身不再因表格而滚动。

### 方案

- **表格卡片成为独立滚动视口**：`.table-card.table-viewport-card` 内的 `.table-scroll-frame` 包裹 `.table-scroll`；`.table-viewport-card .table-scroll { overflow: auto; max-height: var(--table-scroll-max-height); scrollbar-width: none }` 同时承担纵向与横向滚动，原生滚动条隐藏，表头 `thead th { position: sticky; top: 0 }` 在滚动区内吸顶，与横向滚动天然对齐。
- **视口高度自适应**：`TableOverlayScrollbars` 用 `ResizeObserver`（滚动区、表格、表尾、`document.documentElement`/`body`）与窗口 `resize` 触发测量，`computeTableScrollMaxHeight({ viewportHeight, topbarHeight, footerHeight, bottomGap })` 计算 `--table-scroll-max-height` 写到卡片：`topbarHeight` 取 `--topbar-h`，`footerHeight` 含表尾、卡内批量条（+8px）、卡片上下边框与横向滑块行（出现时 +12px），`bottomGap` 取 `.main-inner` 的 `padding-bottom`；最小值 180px。表格区高度因此约等于“视口 - 顶栏 - 表尾”，约满屏可见 16 行，表格上方页面内容仍随页面滚动（滚到表格时表格区正好填满顶栏与表尾之间），内容不足时按自然高度显示。
- **滚动条各自占独立区域（不覆盖表格内容）**：`.table-scroll-frame` 为两行两列网格（`grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto auto`）：滚动区占第 1 行第 1 列，纵向滑块占第 1 行第 2 列（12px 宽，与滚动区等高），横向滑块占第 2 行第 1 列（12px 高，位于滚动区正下方、表尾上方）；两者都在文档流内占位、与表格内容零重叠（无 `position: absolute` 覆盖、无 `z-index` 浮层），无溢出时 `hidden` 使对应行列自动收为 0。新增 [`TableOverlayScrollbars.tsx`](../../apps/web/src/components/table/TableOverlayScrollbars.tsx)（几何复用 [`table-scrollbar.ts`](../../apps/web/src/lib/table-scrollbar.ts) 与 [`page-scrollbar.ts`](../../apps/web/src/lib/page-scrollbar.ts)，视口高度纯函数在 [`table-viewport.ts`](../../apps/web/src/lib/table-viewport.ts)）：轨道 12px、滑块 8px 圆角（纵向滑块右缩进 2px、横向滑块上缩进 2px），拖动/点击轨道直接写 `scrollLeft`/`scrollTop`，滚动事件以 rAF 合并更新位移；`tabIndex={-1}` 不增加 Tab 停靠，键盘/触控板/触屏仍走 `.table-scroll[tabindex="0"]`。横向滑块出现时其 12px 行高计入视口高度扣除（`TABLE_SCROLL_LANE`）。
- **表尾与批量条**：表尾保留原有吸底行为（`TableFooter` 默认 `sticky` 与 `.table-footer-sticky`，由 `IntersectionObserver` 判定吸底区），位于滚动区之外：页面滚动时吸在视口底部、滚到表格末尾归位，不遮挡横向滚动条；`useStickyFooterHeight` 仍写入 `--sticky-footer-height` 供卡内批量条停靠；`body:has(.table-viewport-card) .toast-region { bottom: 84px }` 保持 toast 不压表尾。卡内批量条出现时滚动区高度自动收缩。
- **页面级吸顶表头停用**：域名页与账号页的 `useStickyTableHead` 改为 `false`（不再写 `data-sticky-head` 与 `overflow-y: clip`，表头由滚动区内 `position: sticky` 负责）；`.table-toolbar-dock` 的 CSS 保持不变。页面级纵向滚动条 [`PageScrollbar`](../../apps/web/src/components/PageScrollbar.tsx) 用于页面自身的滚动（表格页上方内容、卡片视图、设置、概览等），页面不可滚动时自动隐藏。
- **删除旧代理条**：移除 `TableScrollbar.tsx` 与 `.table-scrollbar*` 样式，`TableFooter` 保留通用 `scrollbar` 槽位（默认不再传）；`table-scrollbar.ts` 保留为横向滑块几何纯函数。

### 验收补充

- 域名页（1440×900，50 行）：表格滚动区 `clientHeight 733`（约 16 行可见）、`scrollHeight 2240`、`scrollWidth 1632 / clientWidth 1114`；`docScroll = 238`，滚到底时表格区 56–789 正好填满顶栏与表尾之间，纵向条 1395–1407、横向条 789–801、表尾 801–850 依次相邻不重叠；表尾 `table-footer-sticky` 在页面滚动时吸在视口底部（`footer.bottom = innerHeight`），滚到表格末尾归位；`thead th` 在滚动区内吸顶；拖动纵向/横向滑块与滚轮滚动正常。
- 注册局查询历史详情（1440×900，10 条）：表格按内容自然高度 480（10 行全部可见、纵向条隐藏、横向条按溢出显示），页面滚动 `docScroll = 280`，表尾吸底正常；仅 1 条结果时表格 84px、横向条按溢出显示、`docScroll = 0`。
- 账号页表格视图（1440×900）：表格区按“视口 - 顶栏 - 表尾”计算，纵向/横向滑块可见，表头吸顶。
- 切换卡片视图不渲染滚动条轨道、页面正常滚动；390 窄屏无页面横向溢出。
- 列头筛选气泡、显示选项等锚定浮层仍能正确定位（窗口捕获阶段 `scroll` 监听覆盖内部滚动）。

## 2026-12-31 三次修订：滚动条样式对齐 WPS 参考并避让冻结常驻区域

### 背景与问题

- 二次修订的 12px 槽 + 8px 深灰滑块与参考 WPS 在线表格的滚动条观感不一致：没有独立白底细边槽、6px 浅灰圆角滑块、悬停/拖动加深和两端步进箭头。
- 纵向滚动条从滚动区顶部（含 40px 吸顶表头高度）开始，横向滚动条从表格最左（含 44px 粘左选择列）开始并延伸到粘右操作列下方，视觉上越界进入冻结常驻区域；参考 WPS 的纵向滚动条从列头下方开始、横向滚动条从行头右侧开始，不进入冻结区域。

### 方案

- **独立白底细边槽**：`.table-overlay-lane` 为 16px 见方的白底槽（`--c-surface`、1px `--c-border`、4px 圆角），纵向占滚动区右侧一列、横向占下方一行，仍在文档流内占位、不覆盖表格内容；槽位尺寸常量 `TABLE_SCROLL_LANE = 16`。
- **WPS 式控件**：槽内两端各 14px 步进箭头（CSS 三角图标，可访问名“横向滚动…：向左/向右”“纵向滚动…：向上/向下”，`tabIndex={-1}` 不增加 Tab 停靠，无溢出时 `disabled` 并淡化）；中间轨道内 6px 圆角（3px）滑块使用 `--c-border-strong`，悬停/拖动加深为 `--c-text-3`。点击箭头按 `TABLE_SCROLLBAR_ARROW_STEP_X = 80` / `TABLE_SCROLLBAR_ARROW_STEP_Y = 44` 步进并由纯函数 `scrollByArrowStep` 夹取；点击轨道空白与拖动滑块沿用既有换算并直接写 `scrollLeft`/`scrollTop`，滚动以 rAF 合并更新位移。无溢出时滑块占满轨道、淡化且不可拖（`data-idle`），轨道常驻占位不跳动。
- **冻结常驻区域避让**：`TableOverlayScrollbars` 在测量时读取 `thead` 高度与粘性固定列宽度（`thead .col-check` / `thead .col-actions`，仅 `getComputedStyle(...).position === "sticky"` 时计入；窄屏取消粘性的列不计入），写入 `.table-scroll-frame` 的 `--table-scrollbar-inset-top/left/right`；纵向槽从表头下缘开始，横向槽左起粘左选择列右缘、右止粘右操作列左缘（无操作列的注册局查询结果表右缘为 0）。滚动条槽右上与右下交叉区域留白，不越界进入表头或固定列投影区。
- **页面滚动条不在范围**：右沿页面纵向滚动条 `PageScrollbar` 与本次修订无关，保持既有实现。
- **测试**：`table-viewport.test.ts` 与 `table-scrollbar.test.ts` 覆盖槽/箭头静态结构、`scrollByArrowStep` 步进夹取与 `TABLE_SCROLL_LANE = 16` 的视口高度扣除。

### 验收补充

- 1440×900 域名表（50 行）与账号表：纵向槽位于表头下缘至滚动区底，横向槽位于选择列右缘至操作列左缘之间，交叉右下角留白；无元素进入表头或固定列区域；槽宽 16px、滑块 6px、箭头 14px。
- 注册局查询结果表（无操作列）：横向槽右端到滚动区右缘；短表无纵向溢出时纵向槽满轨淡显且箭头禁用。
- 箭头点击步进与夹取、拖动/点击轨道、滚轮/键盘同步不变；无溢出淡显常驻不引起布局跳动（槽位始终 16px）；深色主题下白底、细边、滑块与箭头使用主题令牌。

## 2026-12-31 四次修订：吸顶工具栏与表格滚动区高度协同

### 背景与问题

- 桌面 ≥801px 时 `.table-toolbar-dock` 保持 `position: sticky; top: var(--topbar-h)`；页面滚动后表格视口顶部滑到工具栏下方，吸顶表头与纵向滚动条顶部箭头被工具栏遮住。账号页卡片下方还有 `.meta-line` 说明行，进一步增加了页面滚动余量，滚到底时表格顶部更靠上。
- 原 `computeTableScrollMaxHeight` 只扣除顶栏、表尾等卡片固定高度与 `.main-inner` 底部留白，未计入吸顶工具栏高度与卡片下方内容。

### 方案

- `computeTableScrollMaxHeight` 新增可选输入 `stickyDockHeight` 与 `belowCardHeight`（负数或非有限值按 0 处理），在 `viewportHeight - topbarHeight - footerHeight - bottomGap` 基础上继续扣除两者。
- `TableOverlayScrollbars.measure()` 从 `.page` 查找 `.table-toolbar-dock`：仅当 `getComputedStyle(dock).position === "sticky"` 时，把工具栏高度加上 `margin-bottom` 作为 `stickyDockHeight`（≤800 工具栏不粘时不计入）；`ResizeObserver` 同步观察该工具栏以响应高度变化。
- `belowCardHeight` 取 `.main-inner` 底边到卡片底边的距离再减去 `bottomGap`（卡片下方的页脚说明行等额外占位），不含已计入的底部留白。
- 效果：页面滚到最底时，表格卡片停在吸顶工具栏下方（保留工具栏下间距约 4px），吸顶表头、纵向滚动条顶部箭头与横向滚动条始终可见；工具栏保持吸顶不变，表格区仍约满屏高度。

### 验收补充

- 1594×907 域名表：`--table-scroll-max-height` 658px、页面最大滚动 160；滚到底时工具栏底 130、表头 134.6–174.6、纵向槽顶部 174.6、纵向顶部箭头 175.6，均在工具栏下方可见。
- 1594×907 账号表：高度 628px、最大滚动 347；滚到底时工具栏底 130.4、表头 135.4–175.4、纵向槽顶部 175.4。
- 1280×900 域名表/账号表同样对齐（工具栏底 130/130.6，表头顶部 134.6/135.6，纵向槽与顶部箭头均可见）；注册局查询结果表无工具栏，短表自然高度与原有行为不变。

## 2026-12-31 五次修订：横向槽并入吸底表尾、纵向槽避让 sticky 底部工具条与其余页面分页表统一接入

### 背景与问题

- 四次修订后横向槽仍位于 `.table-scroll-frame` 第二行，表尾吸底或卡内批量条停靠时会被遮住（1280×900 域名表实测 `scrollY=80` 时表尾与横向槽重叠 16px、`elementFromPoint` 命中表尾）；纵向槽底边在粘性表尾/批量条停靠时也落在其下方。
- 名称服务器批次历史、批次详情·逐域名处理明细、注册局查询历史仍是原生 `overflow-x: auto` + 页面滚动：水平条位于表格最底部、表头不吸顶，1280 宽下分别溢出 144/198/74px。

### 方案

- **横向槽挂入表尾槽位**：`TableFooter` 在 `.table-footer-main` 前提供 `.table-footer-scrollbar` 槽位（保留 `scrollbar` 属性）；`TableOverlayScrollbars` 解析同卡片槽位后通过 `createPortal` 把横向槽渲染到槽位内，无表尾的表回退到 `.table-scroll-frame` 第二行。槽位为空时 `:empty { display: none }`；挂载后表尾高度包含 16px 横向槽，`useStickyFooterHeight` / `--sticky-footer-height` 与卡内批量条据此停在横向槽上方。`TableOverlayScrollbars` 在 `footerSlot` 切换后于 layout effect 内立即重新测量，避免滑块首帧宽度为 0。
- **横向槽宽度**：insets 写到 `.table-viewport-card` 供 frame 与表尾共用；表尾槽位内 `.table-overlay-lane` 的 `right` 额外加上 `--table-scrollbar-lane`（16px 纵向槽列），使轨道仍从粘左选择列右缘到粘右操作列左缘，与滚动视口对齐（账号 1280 下 `950 − 44 − 280 = 626px`；域名 1280 下 830px；批次历史 780px；逐域名明细 950px）。用户确认保持避让左右固定列的规则。
- **纵向槽底边收口**：`syncStickyChrome` 在窗口 `scroll`（passive 同步调用）、表尾 class/style 变化、测量时计算纵向槽列底边与粘性表尾/批量条顶边的重叠量（批量条仅当其水平范围与纵向槽列相交时计入），写 `--table-scrollbar-y-bottom`；纵向槽 CSS `bottom` 使用该变量，`trackHeight` 变化后更新滑块几何，底部箭头始终停在粘性底部工具条上方。表尾高度已含横向槽时不重复加 `TABLE_SCROLL_LANE`。
- **其他页面分页表**：`NameserverBatchesPage`、`NameserverBatchPage` 逐域名处理明细、`WhoisHistoryTable`（注册局查询历史）改为 `.table-card.table-viewport-card` + `.table-scroll-frame` + `TableOverlayScrollbars`，沿用共享 `TableFooter` 自动挂载横向槽；分页、选择、筛选、列宽逻辑不变。批次详情逐域名明细位于页面中部，新增 `resolveBelowCardHeight`（`TABLE_BELOW_CARD_FOOTNOTE_LIMIT = 96`）只把卡片下方 ≤96px 的页脚说明行计入高度扣除，后面还有独立区块时按 0 处理，避免被压到最小高度。弹窗子表与无分页的批次子任务列表保持原有滚动方式。
- **测试**：`table-viewport.test.ts` 覆盖 `resolveBelowCardHeight` 阈值与 `TableFooter` 的 `.table-footer-scrollbar` 槽位渲染。

### 验收补充

- 域名表 1280×900（含/不含批量条与选中行）在 `scrollY=0/40/80/120/160` 下：横向槽始终位于表尾内（y≈836–852），纵向槽底边与底部箭头收口到表尾顶边 835 上方，横向槽与批量条无重叠（批量条底 823，间隔 13px）；页面滚到底时表格区停在吸顶工具栏下方。
- 账号表 1280×900（含批量条）：横向槽 626px（x 325–951）位于表尾内，纵向槽底边收口到表尾上方；5 行筛选结果无纵向溢出时保持淡显满轨且仅有一条横向槽（计数 1）。
- 域名搜索 1 行（列溢出）：横向槽在表尾（y 490.6–506.6），箭头可用、`scrollLeft` 0→80，无重复横向槽。
- 注册局查询历史 1280（25 行）：横向槽在表尾 830px（x 325–1155），滚到底表头/纵向槽/底部箭头/横向槽均可见；箭头点击 `scrollLeft` 0→80。
- 批次历史 1280（45 行）：横向槽 780px（x 281–1061，避让 170px 粘性操作列），滚到底表头可见、纵向槽底边到表尾顶边、横向槽紧随其上；箭头点击 0→80。
- 批次详情逐域名明细 1280（50 行）：`--table-scroll-max-height` 729px（未被下方区块压小），横向槽 950px 位于表尾；表尾吸底与自然归位期间纵向槽底边随重叠量收口，滚到卡片进入视口后无重叠。
- 结果表 1 行短表：横向槽挂表尾（906px，x 325–1231），纵向槽 idle（44px，箭头禁用），横向滑块宽度正确（不再首帧为 0）。
- 所有改动页面页面无横向溢出、浏览器控制台 0 错误、服务端日志无 error；`pnpm check`、`pnpm build` 通过。

## 失败与回滚

- 代理条只在客户端根据真实尺寸显隐与同步，不写数据库、不改变持久化偏好；`targetRef` 为空或表格隐藏时安静降级为隐藏，不阻断表格主流程。
- 若代理条异常，回退只需移除 `TableScrollbar` 渲染、恢复两张表 `.table-scroll` 的原生横向条，并还原表尾两行布局与 toast 偏移；列宽、筛选、分页与导出逻辑均未改动。
- 已知边界：无 JavaScript 环境下不渲染代理条，原生横向条被隐藏样式仅作用于两张主表；回滚样式后恢复原生条。

## 验收

- `pnpm check`、`pnpm build`（首屏预算）通过。
- 在隔离实例与实际入口 `http://127.0.0.1:8765/` 检查域名表与账号表 1280/1440/1700 与 390 视口：溢出时有代理条，未溢出隐藏；拖动/滚轮/键盘横滚同步；列显隐、列宽、列顺序后宽度更新；吸底表尾、批量条、最后一行与 toast 不重叠；页面无横向溢出；浏览器控制台与服务端日志无错误。
- 逐项记录 AC 通过/失败/未执行，证据目录放仓库外。
