# 表格吸底横向滚动条设计

- 状态：Implemented（2026-12-23，已完成实现、自动化、隔离实例与实际入口验证；2026-12-25 域名列表新增吸顶工具栏与表头，见 [域名列表吸顶工具栏与表头设计](domain-list-sticky-header.md) 与 [SPEC-0040](../specs/0040-domain-list-sticky-header.md)，本设计的代理横向滚动条继续作为横滚入口并与吸顶表头同步对齐；2026-12-27 域名列表新增表格/卡片视图切换，代理横向滚动条仅在表格视图渲染（卡片视图不渲染），窄屏主动表格视图仍按溢出显示，见 [域名列表视图切换设计](domain-view-switch.md) 与 [SPEC-0048](../specs/0048-domain-view-switch.md)）
- 日期：2026-12-23
- 关联：[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[表格分页与底部批量条停靠设计](table-pagination-bottom-dock.md)、[SPEC-0029](../specs/0029-table-sticky-horizontal-scrollbar.md)、[设计令牌与组件规则](../../DESIGN.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 与 [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 的 `.table-card` / `.table-scroll` / 吸底 `.table-footer` / `.bulk-bar`；[`TablePagination.tsx`](../../apps/web/src/components/table/TablePagination.tsx) 的共享表格原语接入方式 |
| 复用原语 | `.data-table`、`.table-scroll`（`overflow-x: auto`、`tabIndex={0}`、可访问名称）、`.table-card`、`TableFooter` 的 `scrollbar` 槽位、`.table-footer`、`.domains-table-footer` / `.accounts-table-footer`、`useStickyFooterHeight` 写入的 `--sticky-footer-height`、`.table-card .bulk-bar` 停靠偏移、`.table-footer-main` 的既有文字/分页/每页条数结构 |
| 新增共享层 | [`TableScrollbar.tsx`](../../apps/web/src/components/table/TableScrollbar.tsx)：接收横向滚动容器 ref，测量 `scrollWidth/clientWidth`，仅在溢出时显示，并与滚动容器双向同步 `scrollLeft`；样式 `.table-scrollbar` / `.table-scrollbar-track` / `.table-scrollbar-spacer`、`TableFooter` 的顶部 `scrollbar` 槽位与 `.table-footer-main` |
| 与参考实现的差异 | 吸底表尾内部增加顶部横向滚动条行（视觉上位于分页控件上方）；`DomainsPage` 与 `AccountsPage` 通过 `TableFooter` 的 `scrollbar` 槽位渲染代理条；隐藏这两张主表 `.table-scroll` 的原生横向条，仅保留代理条；其他表格与弹窗子表不变 |

## 目标与用户结果

- 以域名列表为例：列数多、默认列宽合计超过内容区宽度时，表格需要横向滚动；此前原生横向滚动条位于表格内容最底部，页面滚到表格中部、表头已离开视野时无法直接拖动横向条。
- 用户结果：在域名表与账号表滚动到任意位置时，分页表尾上方始终可见一条横向滚动条；拖动它或滚动表格任一处，二者位置实时一致；未发生横向溢出时不占高度；滚动到页面底部时随表尾在流内归位，不与最后一行、分页表尾或批量条重叠。

## 非目标

- 不改动其他页面表格、弹窗子表、WHOIS 结果表、账单弹窗或配置导入预览表的滚动与表尾形态。
- 不引入容器内纵向滚动，不改变服务端分页、筛选、排序、导出、列宽持久化与列顺序协议；域名列表的吸顶工具栏与表头由 [域名列表吸顶工具栏与表头设计](domain-list-sticky-header.md) 单独定义（2026-12-25 替代“不将表头改为吸顶常驻”的早期范围限制），本设计仍负责 `.table-scroll` 横向滚动与代理条同步。
- 不改变 `.table-scroll` 的键盘可达性（仍可 Tab 聚焦、方向键横向滚动）与触屏/触控板原生滚动。
- 不为代理条新增独立批量操作或分页逻辑。

## 方案与机制

### 原生滚动条的限制

`overflow-x: auto` 的原生横向条固定渲染在滚动容器底边，而 `.table-scroll` 与整张表同高；给容器或包装层添加 `position: sticky` 无法把滚动条移入视口。将表格改为限高内部纵向滚动可常驻原生条，但会违背本项目“页面滚动为主；表格只在自身容器内横向滚动”的约定，并干扰吸底表尾与批量条，因此不采用。

### 结构

- `DomainTable` 的 `<section className="table-scroll domains-table-scroll">` 与 `AccountsPage` 的账号表 `<section className="table-scroll accounts-table-scroll">` 接收父页面传入的 ref（域名经 `scrollRef` 回调，账号经 `useStickyTableHead` 的 `setTableScrollElement`；同一对象 ref 传给 `TableScrollbar`）。表头吸顶由共享 `useStickyTableHead` 与 `data-sticky-head` 属性层管理，不改变本规格的横滚同步、显隐与高度计入规则。
- 页面在吸底 `.table-footer` 内、原底栏内容之前渲染共享 `<TableScrollbar targetRef={scrollRef} label="..." />`；原底栏内容放入 `.table-footer-main`，保留原有文字、每页条数选择与 `TablePagination`。
- `.domains-table-footer` / `.accounts-table-footer` 改为由 `TableFooter` 组合：滚动条行在上（`scrollbar` 槽位），底栏内容行在下（`.table-footer-main`）；整块仍由 `.table-footer-sticky` 的 `position: sticky; bottom: 0` 吸底，`useStickyFooterHeight` 测量到的高度自动包含滚动条行，`.table-card .bulk-bar` 的 `bottom: calc(var(--sticky-footer-height) + 12px)` 无需新变量即可停靠在滚动条上方。
- 仅对 `.domains-table-card .table-scroll` 与 `.accounts-table-card .table-scroll` 隐藏原生横向条（保留 `overflow-x: auto`），避免页面底部出现两条滚动条。

### 显隐与同步

- `TableScrollbar` 以 `ResizeObserver` 观察目标滚动容器与内部 `<table>`，在首帧布局、容器/表格尺寸变化及窗口 `resize` 时重新读取 `scrollWidth`、`clientWidth`，并写入代理占位宽度。
- 仅当 `scrollWidth - clientWidth > 1` 时显示；否则 `hidden` 不占位。域名表切为卡片视图时不渲染 `.domains-table-scroll` 与 `TableScrollbar`，代理条不存在也不占位；窄屏主动选择表格视图时 `.domains-table-scroll` 照常挂载，代理条按溢出显示；账号表在窄屏保持表格滚动时仍可用。
- 目标滚动容器的 `scroll` 事件把 `scrollLeft` 同步到代理轨；代理轨的 `scroll` 事件把 `scrollLeft` 反向同步到目标；两端相等或差值小于 1px 时不再写入，避免事件回环。列宽拖动/表头拖动接近边缘自动横滚、筛选刷新、列显隐/顺序/列宽变化与 `AnchoredPopover` 滚动跟随均通过同一 `scrollLeft` 状态一致生效。
- 代理轨使用真实 `overflow-x: auto` 与等宽占位元素，支持鼠标拖动、触控板与触屏滑动；`tabIndex={-1}` 不增加额外 Tab 停靠，键盘仍通过原 `.table-scroll[tabindex="0"]` 的方向键横滚。

### 样式与层级

- 滚动条行高 18px（12px 轨道 + 上下 3px 留白），背景使用 `--c-surface`，轨道透明、滑块使用 `--c-border-strong`（hover 使用 `--c-text-3`），两端圆角；遵循 `prefers-reduced-motion`（无新增动画）。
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

## 失败与回滚

- 代理条只在客户端根据真实尺寸显隐与同步，不写数据库、不改变持久化偏好；`targetRef` 为空或表格隐藏时安静降级为隐藏，不阻断表格主流程。
- 若代理条异常，回退只需移除 `TableScrollbar` 渲染、恢复两张表 `.table-scroll` 的原生横向条，并还原表尾两行布局与 toast 偏移；列宽、筛选、分页与导出逻辑均未改动。
- 已知边界：无 JavaScript 环境下不渲染代理条，原生横向条被隐藏样式仅作用于两张主表；回滚样式后恢复原生条。

## 验收

- `pnpm check`、`pnpm build`（首屏预算）通过。
- 在隔离实例与实际入口 `http://127.0.0.1:8765/` 检查域名表与账号表 1280/1440/1700 与 390 视口：溢出时有代理条，未溢出隐藏；拖动/滚轮/键盘横滚同步；列显隐、列宽、列顺序后宽度更新；吸底表尾、批量条、最后一行与 toast 不重叠；页面无横向溢出；浏览器控制台与服务端日志无错误。
- 逐项记录 AC 通过/失败/未执行，证据目录放仓库外。
