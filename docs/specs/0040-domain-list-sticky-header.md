# SPEC-0040：域名列表吸顶工具栏与表头

- 状态：Implemented（2026-12-25 已实现、完成自动化与实际入口验证并通过用户验收；2026-12-25 表头吸顶升级为原生单轴滚动容器 + JS 回退，AC-05 已实现并验证；共享 hook/CSS 同日泛化为 `--table-sticky-head-top`/`--table-sticky-head-offset` 与 `data-sticky-head="native"|"fallback"` 供账号页复用，见 [SPEC-0042](0042-account-list-sticky-header.md)）
- 日期：2026-12-25
- 关联：[设计说明（域名列表吸顶工具栏与表头）](../design/domain-list-sticky-header.md)、[SPEC-0029](0029-table-sticky-horizontal-scrollbar.md)、[SPEC-0036](0036-dual-filter-entry.md)、[SPEC-0039](0039-filter-popover-prototype-alignment.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：按同步范围弹层“筛选工具区 + 表头”吸顶的同类规范，为桌面域名列表增加工具栏与表头吸顶；表格保留页面纵向滚动与原生横向滚动。
- 用户/角色：在桌面浏览器查看多列域名数据、需要长距离纵向滚动并继续搜索/筛选/排序/横向查看列的控制台管理员。
- 成功结果：向下滚动域名列表时，工具栏卡片（分类、搜索、条件筛选、显示选项、按清单勾选、排序/全选、计数与生效 chips）与表头持续可见；横向滚动时表头始终与表体列对齐；页面标题/说明/操作按钮与账号作用域条随页面滚动；≤800px 卡片视图不吸顶且无横向溢出；表尾/批量条/分页/筛选/排序/列宽/列顺序/导出/详情抽屉保持既有行为。

### 范围

- 包含：`DomainsPage` 工具栏外层 `.table-toolbar-dock`、复用既有 `DomainTable` `scrollRef` 回调 prop、`useStickyTableHead`/`computeStickyTableHeadOffset` 共享 hook 与纯函数、`styles.css` 中域名工具栏吸顶与表头 `translateY` 偏移规则、`ANCHORED_POPOVER_REFRESH_EVENT` 与 `useAnchoredPopover` 监听、`apps/web/test/sticky-table-head.test.ts`；`DESIGN.md`、`frontend-table-design.md`、`table-sticky-horizontal-scrollbar.md`、`anchored-popover-panels.md`、`components/table/README.md`、README 文档索引与本规格。
- 不包含：账号页/WHOIS/批次历史/同步范围弹层的吸顶改动；固定高度或表内纵向滚动；克隆表头/拆表或 `div` ARIA table 改造；页面标题/作用域条吸顶；窄屏卡片吸顶；服务端分页、筛选、排序、导出、列宽/列顺序持久化、选择/批量与详情抽屉协议调整。

### 约束与正确结果依据

- 不变量：页面是唯一纵向滚动所有者；`.table-scroll` 保持 `overflow-x: auto`、`tabIndex=0` 与可访问名称；表格保持单一原生 `<table>` 与 `<thead>/<tbody>`；横向滚动位置只由原生滚动与 `TableScrollbar` 维护；表头只做纵向平移，不改变横向几何与事件目标。
- 正确结果依据：用户 2026-12-25 确认“工具栏 + 表头”吸顶范围，并确认桌面（>800px）启用、窄屏卡片不吸顶；`DESIGN.md` 页面滚动与表格规范；`frontend-table-design.md` 表格复用与验收门禁；`table-sticky-horizontal-scrollbar.md` 既有横滚同步契约。
- 质量目标：`pnpm typecheck`、`pnpm test`（含新纯函数单测）、`pnpm build`（首屏预算）与改动文件 Biome 通过；实际入口 8765 在 1280/801/800/390 量测、查看截图，控制台与服务端日志无新增错误；无页面横向溢出与无新增近似表格样式。

### 验收条件

- **AC-01 [MUST]**：Given 域名列表在桌面宽度（>800px）且显示表格，When 页面滚动超过页面标题区，Then `.table-toolbar-dock` 以 `position: sticky` 吸在固定顶栏下（`top=--topbar-h`），工具栏卡片与全部控件（分类、搜索、条件筛选、显示选项、按清单勾选、排序/全选、计数、生效 chips）保持可见可操作；页面标题/说明/操作按钮与账号作用域条随页面滚动；≤800px 卡片视图下工具栏为 `static` 不吸顶。
- **AC-02 [MUST]**：Given 桌面域名表在横向滚动状态（`scrollWidth > clientWidth`）且页面已滚动，When 查看表头、横向滚动或滚动到页面/表格末尾，Then 原生 `<thead>` 的 `th` 吸在工具栏下方（原生单轴滚动容器路径以 `--table-sticky-head-top` 定位，回退路径经 `--table-sticky-head-offset` 纵向平移；表头顶与 dock 底差值 ≤1px，表头底边在表体行之上），并在表格末尾随表格归还流内不脱离；表头与表体列在任意 `scrollLeft` 下 X 坐标对齐；粘左选择列与粘右操作列保持原行为；不新增复制表头、不改变表格 DOM 语义。
- **AC-03 [MUST]**：Given 表头处于吸顶状态，When 用户点击排序、打开列头筛选/状态帮助气泡、使用列宽把手拖动/键盘、拖动表头列顺序，或搜索/条件筛选使生效 chips 出现/清除、工具栏换行、打开/关闭推开式详情抽屉，Then 表头偏移随工具栏实际高度与页面布局重新计算且仍对齐；锚定气泡在偏移变化后重新定位到触发按钮下方并保持可见；排序/筛选/列宽/列顺序/抽屉原有语义与 URL 行为不变。
- **AC-04 [MUST]**：Given 交付验证，When 运行自动化并在实际入口 `http://127.0.0.1:8765/` 加载最新构建，Then `pnpm typecheck`、`pnpm test`（含 `computeStickyTableHeadOffset` 首尾夹取/对齐单测）、`pnpm build`（首屏预算）与改动文件 Biome 通过；1280×900、801×900、800×900 与 390×844 下量测工具栏/表头/表尾/批量条/卡片视图行为与页面无横向溢出；控制台与服务端日志无新增错误；项目规范、设计说明、组件说明与规格同步更新。
- **AC-05 [MUST]**：Given 域名列表在桌面宽度（>800px）、When 浏览器支持单轴滚动容器（`CSS.supports("named-feature(single-axis-scroll-container)")` 为 true 且 `overflow-x: auto; overflow-y: clip` 的计算值为 `auto`/`clip`），Then `useStickyTableHead` 为 `.table-scroll` 写 `data-sticky-head="native"` 且不写 `--table-sticky-head-offset`；`.domains-table-scroll` 计算 `overflow: auto clip`，`thead th` 与 `th.data-col` 计算 `position: sticky`、无 `translateY`；滚动或逐帧采样时表头 `th` 顶与 dock 底差 ≤1px 且不出现主线程偏移滞后；`--table-sticky-head-top` 在窗口缩放、工具栏换行与 chips 增减后更新为顶栏加 dock 高度，锚定气泡与触发按钮间距保持 12px，横向滚动后表头与表体列 X 对齐、粘左/粘右列保持，表格末尾自然归还；Given 浏览器不支持单轴滚动容器或检测失败，Then 写 `data-sticky-head="fallback"`，回退为缓存几何计算 `--table-sticky-head-offset`（浮点偏移 + `translateY`，末尾夹取，滚动回调不读取布局）且表头吸附与列对齐保持；Given ≤800px 卡片视图、禁用脚本或关闭表格，Then 不启用表头吸顶并清理属性与 CSS 变量。

### 风险与恢复边界

- 影响面：`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/lib/use-sticky-table-head.ts`、`apps/web/src/lib/popover-position.ts`、`apps/web/src/components/useAnchoredPopover.ts`、`apps/web/src/styles.css`、`apps/web/test/sticky-table-head.test.ts` 与相关文档（`DomainTable.tsx` 仅复用既有 `scrollRef` prop，未修改）；不涉及后端、数据库、API 契约、存储键或外部写入。
- 风险等级：L1（前端布局与滚动联动；主要风险为滚动时偏移滞后/抖动、表头与横滚列错位、气泡重定位遗漏与窄屏卡片回归）。
- 恢复边界：移除 `.table-toolbar-dock` 包装、`useStickyTableHead` 调用与相关 CSS/事件监听即可恢复原页面滚动布局；无数据或持久化迁移，筛选/排序/分页/导出数据保持正常。

### 任务

- T-01：实现域名列表吸顶工具栏与表头偏移联动及纯函数单测
  - AC：AC-01、AC-02、AC-03
  - 依赖：无
  - 范围：`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/lib/use-sticky-table-head.ts`、`apps/web/src/lib/popover-position.ts`、`apps/web/src/components/useAnchoredPopover.ts`、`apps/web/src/styles.css`、`apps/web/test/sticky-table-head.test.ts`（复用 `DomainTable.tsx` 既有 `scrollRef` prop）
  - 完成：工具栏 dock 吸顶、表头偏移计算与夹取、chips/换行/抽屉布局变化重算、锚定气泡刷新事件、≤800px 关闭吸顶与清理属性、纯函数测试
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、实际入口 1280/801/800/390 量测与交互走查
  - 证据：E1
  - 状态：VERIFIED
  - 下一步：已验收
  - 阻塞：无
- T-02：同步规范/设计/规格/文档索引与实际入口证据
  - AC：AC-04
  - 依赖：T-01
  - 范围：`DESIGN.md`、`README.md`、`docs/specs/README.md`、`docs/design/domain-list-sticky-header.md`、`docs/design/frontend-table-design.md`、`docs/design/table-sticky-horizontal-scrollbar.md`、`docs/design/anchored-popover-panels.md`、`apps/web/src/components/table/README.md`、本规格
  - 完成：设计说明与规格落盘、规范/组件说明/索引同步、证据归档到仓库外目录
  - 验证：文档链接/索引检查、实际入口走查记录复核
  - 证据：E1
  - 状态：VERIFIED
  - 下一步：已验收
  - 阻塞：无
- T-03：表头吸顶升级为原生单轴滚动容器并保留 JS 回退
  - AC：AC-05
  - 依赖：T-01、T-02
  - 范围：`apps/web/src/lib/use-sticky-table-head.ts`、`apps/web/src/styles.css`、`apps/web/test/sticky-table-head.test.ts`、`DESIGN.md`、`docs/design/domain-list-sticky-header.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、本规格
  - 完成：单轴滚动容器检测（named-feature + 计算值探针）、原生属性路径与 ResizeObserver 高度更新、缓存几何回退与浮点偏移、纯函数单测、实际入口与边界视口量测、文档同步
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、实际入口 1280/801/800/390 与滚动/工具栏/气泡量测、Electron Chromium 156 探针
  - 证据：E2
  - 状态：VERIFIED
  - 下一步：待用户验收
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认“工具栏 + 表头”与桌面 >800px 启用 | `DomainsPage.tsx`、`styles.css`（`.table-toolbar-dock`） | 浏览器实测 | E1：1280 滚动后 dock y=56、工具栏 62px 可见、页面标题滚出；801 工具栏两行 106px 仍吸顶；800/390 卡片视图 `position=static` | PASS |
| AC-02 | 原生单表、横滚对齐与页面滚动不变量 | `use-sticky-table-head.ts`、`DomainTable.tsx`、`styles.css` | 单测 + 浏览器量测 | E1：`sticky-table-head.test.ts` 4 项通过；1280 滚动后 th y=130 紧贴 dock 底 130，`scrollLeft=260` 后表头 th 与表体 td X 对齐（65），选择列 281/281；801 `scrollLeft=150` 对齐；末尾夹取公式通过 | PASS |
| AC-03 | 表格交互与气泡定位复用协议 | `use-sticky-table-head.ts`、`popover-position.ts`、`useAnchoredPopover.ts` | 浏览器实测 | E1：吸顶后排序 URL 变化且滚动保持；列头筛选/条件面板/显示选项均可见且位于视口内；勾选列头筛选项产生 chips 后 dock 74→125px、表头偏移 135→186px 且气泡 y 177→228 跟随；抽屉推开后工具栏换行仍对齐；键盘 Tab 不跳回顶部 | PASS |
| AC-04 | 项目质量门禁与文档一致性 | 上述实现与文档、`styles.css` | 自动化 + 实际入口 + 文档复核 | E1：`pnpm typecheck`、`pnpm test`（web 28 文件/134 项）、`pnpm build`（首屏预算通过）、改动文件 Biome 0 error；1280/801/800/390 无量测回归与控制台/日志检查；文档同步 | PASS |
| AC-05 | 原生单轴滚动容器吸顶、回退与清理 | `use-sticky-table-head.ts`、`styles.css`、`sticky-table-head.test.ts` | 单测 + Electron/Edge 探针 + 实际入口量测 | E2：Edge 159 实际入口 `data-sticky-head=native`、`overflow: auto clip`、吸附差 0、逐帧 0 差、横滚列对齐 0 偏差、chips 高度变化后 sticky-top 同步、气泡间距 12px、≤800px 清理；回退模拟 `translateY` 差值 0；Electron 45.7.0/Chromium 156 探针通过 | PASS |

### 验证证据

- E1（2026-12-25 域名列表吸顶工具栏与表头）：
  - 自动化：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 13 文件/72 测试；server 64 文件/471 通过 + 2 跳过；desktop 5 文件/21 测试；web 28 文件/134 测试，其中新增 `sticky-table-head.test.ts` 覆盖表头上方/粘顶区间/表格末尾夹取/小数取整；ops 30、package-windows 5、package-electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-IZaw6YL5.js` 371.92 kB minified / 114.51 kB gzip，预算 400/130；`index-D6jLH0GG.css` 154.01 kB）；改动源码/样式 Biome 0 error（仅既有 warning）；全量 `pnpm check` 仍被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个 lint 错误阻断（未修改该文件）。
  - 实际入口：`http://127.0.0.1:8765/` 保模式重启（`running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`；服务 PID 8196 与启动器 PID 23336 均 `MainWindowHandle=0`，健康接口 200）。
  - 1280×900：初始 dock y=215.6..289.6（h=74）、表头 th y=294.6，`--table-sticky-head-offset=0px`；滚动后 dock 吸在 y=56..130（工具栏 56..118，h=62）、th y=129.6（与 dock 底差 -0.4px，表头行 40px），页面标题滚出（y=-216），表尾保持 sticky（bottom=900）；`scrollLeft=260` 后表头数据列 x=65 与表体数据列 x=65 一致，粘左选择列表头/表体均 x=281；滚到页面底部（scrollY=1751）表头仍贴 dock 底，末行底 784 ≤ 表尾顶 784，文档宽 1270/1270。
  - 1280×900 交互：滚动中搜索 `access` 出现 chips 后页面高度变短并自动夹取滚动（scrollY 174），dock 高 125px、th y 180.6、offset 9px；清除后恢复 135px。吸顶状态点击排序：URL 变为 `sort=name&order=desc&page=1`，滚动位置保持 300，表头 y=130。列头筛选面板 x=692..1012、y=177..557（320×380，与触发按钮间距 12px），条件面板 x=698..1258、y=117..280（560px 宽，完整在视口内），显示选项面板 x=898..1258、y=117..562 且滚动保持 300；列头筛选面板打开后页面滚动至 scrollY=500 时面板仍保持 y=177.1（间距 12px，不随表体上移），横向 `scrollLeft=260` 后面板 x=432 跟随粘顶表头按钮 x=432；勾选列头筛选项后 chip“标准状态：正常”出现，dock 高 125px、表头 offset 386px、表头 y=180.6 与 dock 底对齐，列头筛选气泡同步从 y=177.1 下移到 y=228.1（间距仍 12px）；清除筛选后恢复 offset 135px、dock 74px、表头 y=129.6。选中行时批量条位于表尾上方且页头/表头保持吸顶；按清单勾选等工具栏按钮焦点移动 Tab 到 `.table-scroll`、表头全选、排序按钮与列宽把手时 scrollY 保持 600、表头 y=129.6 不跳动。
  - 801×900（表格视图边界）：工具栏换行两行（h=106）+ dock padding 12 → dock h=118、top=56；表头 th y=174 与 dock 底对齐（gap -0.41px），`scrollLeft=150` 后表头列与表体列仍对齐，表尾 sticky（y=802..900），页面宽 791/791 无横向溢出。
  - 800×900 与 390×844（卡片视图）：`.domains-table-scroll` 不存在、`.domain-cards` 50 张卡片显示；dock `position=static` 随页面滚出（不吸顶）；表尾 static；页面无横向溢出（800：790/790；390：390/390）。
  - 详情抽屉/批量条/窄屏：1280 吸顶状态打开推开式详情抽屉后主内容变窄（`.page` 宽 574），工具栏换行但表头随 `ResizeObserver` 重新对齐，抽屉不覆盖工具栏/表头；关闭抽屉恢复原偏移；勾选行时批量条出现在表尾上方且不挤压表头。
  - 控制台与日志：验证过程中页面只产生 GET 请求与 URL 查询参数变化，无设置 PATCH、无同步 POST；浏览器控制台 0 error；服务端日志无 5xx/level≥50；未修改用户本地列宽/顺序偏好（列宽/顺序仅按现状读取）。
  - 截图（已实际查看关键项）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-domain-sticky/` 下 `01-1280-initial.png`、`02-1280-scroll300.png`、`03-1280-scroll300-h260.png`、`04-1280-scroll900.png`、`05-1280-search-chips-sticky.png`、`06-1280-column-filter-sticky.png`、`08-1280-condition-sticky-settled.png`（动画关闭测试态）、`09-1280-display-sticky.png`、`10-1280-condition-panel-reduced.png`、`12-1280-column-filter-chip-sticky.png`、`13-1280-bottom.png`、`14-1280-selected-bulk.png`、`15-1280-drawer-open.png`、`21-801-sticky.png`、`22-801-sticky-hscroll.png`、`23-390-cards.png`、`41-1280-panel-open.png`、`43-1280-panel-hscroll.png`、`44-1280-panel-chip-added.png`。
- E2（2026-12-25 表头吸顶升级为原生单轴滚动容器 + JS 回退）：
  - 实现：`use-sticky-table-head.ts` 新增 `supportsSingleAxisScrollContainers`（`named-feature(single-axis-scroll-container)` + `overflow: auto clip` 计算值探针）、原生路径 `data-sticky-head="native"` + `ResizeObserver` 更新 `--table-sticky-head-top`、回退路径缓存几何 + 浮点偏移且滚动回调不读布局；`styles.css` 增加 `[data-sticky-head="native"]` 的 `overflow-y: clip` 与 `thead th`/`th.data-col` 原生 sticky 规则（覆盖 `.data-table thead th.data-col { position: relative }` 特异性）；`sticky-table-head.test.ts` 更新浮点断言并新增 2 项检测单测。
  - 自动化：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 13 文件/72；server 64 文件/471 通过 + 2 跳过；desktop 5 文件/21；web 28 文件/136；ops 30、package-windows 5、package-electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-BAzGXYr5.js` 371.92 kB minified / 114.51 kB gzip，预算 400/130；`index-ED7av1TN.css` 154.32 kB）；改动 3 文件 Biome 0 error；全量 `pnpm lint` 仍被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个 `useValidAnchor` 错误阻断（未修改该文件）。
  - 实际入口（Edge 159 / Chromium 159；`http://127.0.0.1:8765/domains` 最新构建；独立后台隐藏启动器 PID 45316 与服务 PID 49784 均 `MainWindowHandle=0`，无 `cmd.exe` 子进程；`node scripts/ops.mjs status --json`：`running=true`、`status=ok`、`database=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，健康接口 200）：`.domains-table-scroll` 具 `data-sticky-head="native"`、计算 `overflow: auto clip`、无 `--table-sticky-head-offset`，`th.data-col` 计算 `position: sticky` 且 `transform: none`。
  - 1584×954 与 1280×900：scrollY=700 时 dock 顶 56、底 130(高 74)，表头顶 130、差 0；横向 `scrollLeft=260/200` 后表头与表体列最大 X 偏差 0，粘左选择列与粘右操作列保持；滚动到底(scrollY=1697)表头仍贴 dock 底且表体末行位于吸底表尾上方。
  - 逐帧采样(0→900 每 30px，31 帧，25 个吸顶样本)：吸附后表头与 dock 底最大差值为 0，无主线程 `translateY` 偏移写入。
  - 工具栏高度与气泡：搜索 `access` 出现 chips 后 dock 高 125、`--table-sticky-head-top=181px`；搜索 `a` 后 scrollY=700 时 dock 底 181、表头顶 181、差 0；列头筛选气泡在 scrollY=900 时相对触发按钮间距 12px，横向 `scrollLeft` 变化后跟随按钮 X 坐标，Esc 关闭并回焦“筛选注册商”；打开推开式详情抽屉(drawer 宽 440px)时表头与 dock 底差仍为 0，关闭抽屉后恢复 scrollY=0、dock 高 74、`--table-sticky-head-top=130px`。
  - 边界视口：801×900 工具栏换行两行(dock 高 118、底 174)，表头顶 174、差 0，横向滚动列对齐；800×900 与 390×844 卡片视图 `data-sticky-head` 与粘顶变量清理、dock `position: static`、页面横向溢出 0；已实际查看 1280/801/800/390 截图。
  - 回退路径模拟（2026-12-25 共享层泛化后复验见 [SPEC-0042](0042-account-list-sticky-header.md) 的 E1）：在 Edge 159 主世界临时令 `CSS.supports("named-feature(single-axis-scroll-container)")` 返回 false 并重挂载页面，回退模式写 `data-sticky-head="fallback"`、`overflow: auto/auto`、`--table-sticky-head-offset` 为浮点值、`th` 计算 `translateY`，scrollY=700 且 scrollLeft=200 时表头与 dock 底差 0、横向列偏差 0；恢复后重新启用原生路径。
  - 控制台与日志：页面仅出现 GET 请求与搜索查询参数变化，无设置 PATCH、无同步 POST；浏览器控制台 0 error；新服务日志无 4xx/5xx/level≥40，err 日志仅 ops 启停提示。
  - 未执行：真实 Firefox/Safari 浏览器(按支持信息两者尚无单轴滚动容器，回退仅通过上述主世界模拟与纯函数单测验证)；真实 Electron 应用窗口内走查(Chromium 156.0.8078.129 探针已验证 `named-feature`、`overflow: auto clip` 与粘顶/粘左行为)。

### 规格变更记录

- 2026-12-25：用户要求按同步范围弹层的类似规范，将域名列表表头及上方组件吸顶；用户确认范围为“工具栏卡片 + 表头”、桌面（>800px）启用且窄屏卡片视图不吸顶。新增 SPEC-0040 与 [域名列表吸顶工具栏与表头设计](../design/domain-list-sticky-header.md)，实现 `.table-toolbar-dock` 吸顶与 `useStickyTableHead` 表头偏移联动，保留单一原生表格与原生横向滚动，新增 `ANCHORED_POPOVER_REFRESH_EVENT` 让锚定气泡在偏移变化后重定位；同步更新 `DESIGN.md`、`frontend-table-design.md`、`table-sticky-horizontal-scrollbar.md`、`anchored-popover-panels.md`、`components/table/README.md` 与文档索引。证据见 E1。
- 2026-12-25：记录实测“滚动时表头牵引感”现象、主线程 JS 驱动根因、金山文档 canvas 冻结窗格参考观察与 Chromium 156+ 单轴滚动容器原生 sticky 最佳实践(Edge 159 与 Electron 45.7.0 隔离探针验证)；见设计文档“滚动牵引感记录与改进方向”。
- 2026-12-25：按上述分析完成表头吸顶升级：新增 AC-05 与 T-03，支持单轴滚动容器的浏览器使用 `data-sticky-head="native"` + `overflow-y: clip` + 原生 `position: sticky` + `ResizeObserver` 更新 `--table-sticky-head-top`，不支持环境回退缓存几何与浮点 `--table-sticky-head-offset` + `translateY`；同步 `DESIGN.md`、设计说明、`frontend-table-design.md`、`components/table/README.md` 与组件测试，实际入口 1280/801/800/390 与回退模拟验证见 E2。
- 2026-12-25：账号列表接入同一套吸顶方案（[SPEC-0042](0042-account-list-sticky-header.md)），共享 hook 与 CSS 泛化为 `.table-toolbar-dock`、`.table-scroll[data-sticky-head]`、`--table-sticky-head-top`、`--table-sticky-head-offset`，回退模式显式写 `data-sticky-head="fallback"`；域名页仅 class 名随共享层切换并完成 1280/390 回归，契约与行为不变。
