## SPEC-0029：表格吸底横向滚动条

- 状态：Implemented（2026-12-23 用户查看效果并验收通过）
- 日期：2026-12-23
- 关联：[设计说明（表格吸底横向滚动条）](../design/table-sticky-horizontal-scrollbar.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[表格分页与底部批量条停靠设计](../design/table-pagination-bottom-dock.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：为域名列表与账号表这两个分页主表增加共享的吸底横向滚动条，使列数多、页面滚到表格中部（表头离开视野）时仍可在吸底表尾上方直接横向滚动。
- 用户/角色：在桌面或窄屏上横向查看多列域名/账号数据的本地控制台管理员。
- 成功结果：表格发生横向溢出时，分页表尾上方常驻一条细横向滚动条；拖动它与滚动表格内容实时双向同步；无溢出或域名表切卡片视图时自动隐藏且不占高度；滚动到底部时随表尾流内归位，不与最后一行、分页表尾或批量条重叠。

### 范围

- 包含：新增共享 `TableScrollbar` 组件与样式；`DomainTable`/`DomainsPage` 与 `AccountsPage` 接入 `scrollRef` 和表尾顶部滚动条行；两张主表隐藏原生横向条；`toast-region` 表尾偏移同步；`DESIGN.md`、`frontend-table-design.md`、`components/table/README.md`、设计说明与规格清单更新；web 单元测试与浏览器走查。
- 不包含：其他页面/弹窗/抽屉内表格的滚动条改造；表头吸顶（2026-12-25 已由 [SPEC-0040](0040-domain-list-sticky-header.md) 单独扩展域名列表吸顶工具栏与表头，本规格的横向滚动同步契约继续适用）；表格容器内纵向滚动；移动端卡片与表格切换逻辑；分页、筛选、排序、导出、列宽持久化与列顺序协议调整。

### 约束与正确结果依据

- 不变量：`.table-scroll` 保持 `overflow-x: auto`、`tabIndex={0}` 与可访问名称；代理条仅为同一滚动的第二视觉入口，不改变数据、分页、选中或筛选状态；列宽、顺序、显隐与滚动位置只由现有状态驱动。
- 正确结果依据：用户确认方案 A（域名表 + 账号表共享实现，查看效果）；`DESIGN.md`“页面滚动为主；表格只在自身容器内横向滚动”与吸底表尾/批量条停靠规范；浏览器原生横向条位置限制及现有表格协议。
- 质量目标：`pnpm check` 与 `pnpm build` 通过；无新增近似表格或页面私有样式；`TableScrollbar` 为共享表格原语并记录于组件说明；无页面级横向溢出；桌面 1280+ 与窄屏 390 走查通过。

### 验收条件

- AC-01 [MUST] Given 域名表或账号表内容横向溢出，When 页面滚动到表头离开视口、表格中部或底部，Then `.table-footer` 顶部显示 `.table-scrollbar`（宽度与 `.table-scroll` 一致），位置在分页控件上方；当 `scrollWidth - clientWidth <= 1`、表格隐藏（域名页 ≤800 卡片视图）或窄屏切换后，滚动条 `hidden` 不占高度；在 1280/1440/1700 与 390 视口页面无横向溢出。
- AC-02 [MUST] Given 代理滚动条可见，When 用户拖动代理条、在 `.table-scroll` 使用滚轮/触控板/方向键横滚，或列宽拖动/列显隐/列顺序改变表格宽度，Then 两端 `scrollLeft` 双向同步且无回环抖动，代理占位宽度随 `scrollWidth` 更新；`.table-scroll` 保留 `tabIndex=0` 与可访问名称，代理轨不增加额外 Tab 停靠；隐藏原生横向条的样式仅作用于域名表与账号表。
- AC-03 [MUST] Given 域名页或账号页勾选行出现批量条，When 在长表中部、滚动到底部、短表与 390 窄屏查看，Then `.domains-table-footer` / `.accounts-table-footer` 保持 `position: sticky; bottom: 0`（域名桌面 ≥801px，账号表既有规则）且高度包含滚动条行；批量条保持在表尾上方 12px、不压滚动条/表尾/最后一行；toast 区域不与被增高的表尾遮挡。
- AC-04 [MUST] Given 表格协议与文档门禁，When 实施完成，Then 复用 `ResizableColgroup`/`ColumnResizer`/`useColumnOrderDrag`/`DisplayPanel`/`TablePagination` 等既有原语，新增共享原语 `TableScrollbar` 并登记到 `components/table/README.md`；`DESIGN.md`、`frontend-table-design.md`、规格与设计说明同步更新；`pnpm check`、`pnpm build` 通过。
- AC-05 [MUST] Given 交付验收，When 加载最新构建到隔离实例与实际入口 `http://127.0.0.1:8765/`，Then 在 1280/1440/1700 与 390 视口实际查看域名表与账号表的默认/溢出/未溢出/滚动中部/滚到底部/勾选批量条/列显隐与列宽变化场景并核对浏览器控制台与服务端日志无错误；实际入口保持原有运行模式与最终构建，用户查看效果并确认。

### 风险与恢复边界

- 影响面：`apps/web` 的共享表格组件、两张主表的表尾结构与少量 CSS、toast 偏移与文档；不涉及后端、数据库、API 契约或注册商写入。
- 风险等级：L1（前端组件与样式局部增强，可整体回退；主要风险为滚动同步回环、吸底表尾高度变化影响批量条/toast 与窄屏卡片切换）。
- 恢复边界：移除 `TableScrollbar` 与表尾两行布局、恢复原生横向条与 toast 偏移即可回到改动前表现；无持久化迁移。

### 任务

- T-01：新增共享 `TableScrollbar` 与样式，接入域名表、账号表表尾并隐藏两张主表原生横向条。
  - AC：AC-01、AC-02、AC-04
  - 依赖：无
  - 范围：`apps/web/src/components/table/TableScrollbar.tsx`、`apps/web/src/components/DomainTable.tsx`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/styles.css`
  - 完成：共享组件、表尾结构与样式完成，静态检查通过
  - 验证：`pnpm check`、`pnpm build`（web 构建与首屏预算通过；全量 check 待阶段收口复跑）
  - 证据：`TableScrollbar.tsx`、`DomainTable.tsx`、`DomainsPage.tsx`、`AccountsPage.tsx`、`styles.css` 已更新；隔离实例 `http://127.0.0.1:8771`（独立数据目录）Playwright 走查 42/42 通过，含双向同步、列显隐/列宽变化重算、无溢出隐藏、390 卡片隐藏、吸底表尾/批量条/toast 偏移与无页面横向溢出，控制台 0 错误；截图见仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sticky-scrollbar-evidence/`
  - 状态：IMPLEMENTED
- T-02：文档同步、隔离实例与实际入口走查并记录证据。
  - AC：AC-01 至 AC-05
  - 依赖：T-01
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/specs/README.md`、`README.md`、设计与规格证据
  - 完成：文档一致、门禁与浏览器走查通过、证据落盘，等待用户查看效果与验收
  - 验证：`pnpm check`、`pnpm build`、隔离实例与实际入口 8765 走查
  - 证据：文档同步（`DESIGN.md`、`frontend-table-design.md`、`table-pagination-bottom-dock.md`、`components/table/README.md`、`README.md`、`docs/specs/README.md`）；`pnpm check` 通过（shared 43、server 428+2 skipped、desktop 21、web 90、ops 30、windows 5、electron 6）；最终 `pnpm build` 通过（首屏 `370.15 kB` minified / `114.00 kB` gzip，预算 400/130）；隔离实例 `http://127.0.0.1:8771`（独立数据目录，已停止）Playwright 42/42 通过，截图 `domains-1280-top.png`、`domains-1280-mid-scrolled.png`、`domains-1280-mid-bulk.png`、`domains-1280-bottom-bulk.png`、`domains-2400-no-overflow.png`、`domains-390-cards.png`、`accounts-1280-top.png`、`accounts-1280-mid-bulk.png`、`accounts-390-bulk.png` 等已实际查看；指针拖动代理条 `scrollLeft` 同步 117→117、点击轨道右侧 428→428；实际入口 `http://127.0.0.1:8765/` 经用户确认临时回环免密只读走查（`webBuildId=mxzvlxsj-zc2kaxnr`）Playwright 12/12 通过（域名 1280/1440 与账号 1280/390，控制台 0 错误，服务端日志无 error），截图 `actual-8765-domains-1280-mid.png`、`actual-8765-domains-1280-bulk.png`、`actual-8765-domains-1440-mid.png`、`actual-8765-accounts-1280-bulk.png`、`actual-8765-accounts-390.png` 已查看；随后恢复 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，进程 `MainWindowHandle=0`；最终全量构建后再次保模式重启（`webBuildId=mxzw1e1n-lqdsngj5`，验证资源仍为 `index-CBqjxAc9.js` / `index-NQUQ7igf.css`，与走查时一致），独立复核端口监听与健康通过；证据目录（仓库外）`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-sticky-scrollbar-evidence/`
  - 状态：VERIFIED

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认方案 A + 页面滚动规范 | `TableScrollbar.tsx`、表尾结构、样式 | 浏览器实测 | 隔离 42/42 + 实际入口 12/12：溢出显隐、宽度对齐、无溢出隐藏、2400 宽视口与 390 卡片视图隐藏、页面无横向溢出；`domains-2400-no-overflow.png`、`domains-390-cards.png` | PASS |
| AC-02 | 共享滚动状态与无障碍基线 | `TableScrollbar.tsx`、`DomainTable.tsx`、`AccountsPage.tsx` | 浏览器实测 + 指针拖动 | 隔离 42/42 + 实际入口 12/12：目标/代理双向同步、列显隐与列宽变化重算、代理轨 `tabindex=-1`、原生条 `scrollbar-width:none`、拖动 117→117 与轨道点击 428→428、键盘 ArrowRight 生效 | PASS |
| AC-03 | 吸底表尾与批量条停靠规范 | 表尾 CSS、`useStickyFooterHeight` 复用、toast 偏移 | 浏览器实测 | 隔离 42/42 + 实际入口 12/12：域名/账号 1280 与账号 390 表尾 `sticky`/高度含 18px 滚动条行、批量条在表尾上方且不压滚动条/最后一行、toast 偏移 84/160/90px、实际入口 12/12 | PASS |
| AC-04 | 表格复用门禁与文档一致性 | 共享组件、README、DESIGN、规范 | `pnpm check`、`pnpm build`、文档复核 | `pnpm check` exit=0（shared 43、server 428+2 skipped、desktop 21、web 90、ops 30、windows 5、electron 6）；`pnpm build` exit=0（首屏 370.15/114.00 kB）；文档与组件说明已同步 | PASS |
| AC-05 | 项目验收门禁 | 实际入口与隔离走查 | 浏览器实测 + 用户验收 | 隔离 42/42、实际入口 12/12（`webBuildId=mxzvlxsj-zc2kaxnr`，临时回环免密走查后恢复 lan/password；最终全量构建同资源 `index-CBqjxAc9.js` / `index-NQUQ7igf.css`，最终 `webBuildId=mxzw1e1n-lqdsngj5`、`buildChanged=false`）；截图已实际查看、控制台与服务端日志无错误；用户查看效果并验收通过 | PASS |

### 规格变更记录

- 2026-12-23：新建 SPEC-0029；用户确认方案 A（域名表与账号表共享吸底横向滚动条代理，查看效果后验收）。
- 2026-12-23：实现共享 `TableScrollbar`、接入两张主表与表尾顶部滚动条行、隐藏主表原生横向条并同步 toast 偏移；完成文档、`pnpm check`、最终 `pnpm build`、隔离实例 42/42、实际入口 12/12 与用户验收，状态更新为 Implemented。
- 2026-12-25：新增 [SPEC-0040](0040-domain-list-sticky-header.md) 为域名列表增加吸顶工具栏与表头（`useStickyTableHead` + 原生 `th translateY`）；本规格的 `.table-scroll` 原生横滚、代理条同步、表尾高度与批量条停靠契约保持不变并继续适用，原“表头吸顶”非目标由 SPEC-0040 明确接管。
- 2026-12-31：共享 `TableScrollbar` 改为自定义指针滑块（移除嵌套原生滚动轨道与 `.table-scrollbar-spacer`），解决拖动同步滞后；注册局查询结果表通过表尾 `scrollbar` 槽位接入同一代理条并隐藏 `.whois-result-card .table-scroll` 原生横滚条，短表不出现双条、长表不被吸底底栏遮挡；域名/账号行为保持。
- 2026-12-31：二次修订为表格独立滚动视口（三张主表 `.table-scroll` 自带纵横滚动、吸顶表头、`TableOverlayScrollbars` 独立槽位、表尾外置）；三次修订滚动条样式对齐 WPS 参考（16px 白底细边槽 + 14px 步进箭头 + 6px 圆角滑块，无溢出满轨淡显）并避让冻结常驻区域（纵向从表头下缘开始、横向位于粘左选择列与粘右操作列之间）；四次修订将吸顶工具栏高度（含下间距，仅 sticky 时）与卡片下方内容计入 `computeTableScrollMaxHeight`/`--table-scroll-max-height`，页面滚到底时表格区停在工具栏下方、吸顶表头与纵向滚动条顶部不被遮挡；五次修订把横向槽 portal 到吸底表尾 `.table-footer-scrollbar` 槽位（表尾高度含 16px 横向槽，批量条按完整表尾高度停靠），纵向槽底边按 sticky 表尾/批量条顶边动态收口（`--table-scrollbar-y-bottom`），并把批次历史、批次详情逐域名处理明细、注册局查询历史三张页面级分页表接入同一共享组件（`resolveBelowCardHeight` 仅计 ≤96px 的页脚说明小尾巴）；详见 [表格吸底横向滚动条设计](../design/table-sticky-horizontal-scrollbar.md)。
