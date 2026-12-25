## SPEC-0042 账号列表吸顶工具栏与表头

- 状态：Implemented（2026-12-25 已实现、完成自动化与实际入口验证并通过用户验收；共享 hook/CSS 泛化并通过域名页回归，证据见 E1；已提交项目仓库）
- 日期：2026-12-25
- 关联：[设计说明（账号列表吸顶工具栏与表头）](../design/account-list-sticky-header.md)、[SPEC-0040](0040-domain-list-sticky-header.md)、[SPEC-0029](0029-table-sticky-horizontal-scrollbar.md)、[SPEC-0038](0038-account-dual-filter-entry.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：复用域名列表已验收的吸顶工具栏与表头方案，为桌面账号列表增加工具栏与表头吸顶，同时保留页面纵向滚动、单一原生表格与 `.table-scroll` 横向滚动。
- 用户/角色：在桌面浏览器管理多个注册商账号、需要长距离纵向滚动并持续使用搜索/条件筛选/列头筛选/排序/显示选项与批量操作的控制台管理员。
- 成功结果：在账号页向下滚动时，工具栏卡片（搜索、条件筛选、显示选项、全选当前筛选、导出账号、计数与生效 chips）与表头保持可见；横向滚动时表头与表体列对齐；勾选后批量条仍停靠在吸底分页表尾上方；≤800px 时账号表仍可横向滚动但工具栏与表头不吸顶、页面无横向溢出；筛选、排序、导出、分页、选择与批量语义不变。

### 范围

- 包含：`AccountsPage` 工具栏外层 `.table-toolbar-dock` 与 `useStickyTableHead` 接线、`.accounts-table-scroll` 回调 ref 与 `TableScrollbar` ref 复用；`use-sticky-table-head.ts` 共享变量与回退属性泛化（`--table-sticky-head-top` / `--table-sticky-head-offset`，`data-sticky-head="native"|"fallback"`）；`styles.css` 的 `.table-toolbar-dock` 与 `.table-scroll[data-sticky-head]` 共享规则；`DomainsPage` 工具栏包装 class 切换到 `.table-toolbar-dock`；`docs/design/account-list-sticky-header.md`、`DESIGN.md`、`frontend-table-design.md`、`domain-list-sticky-header.md`、`account-dual-filter-entry.md`、`table-sticky-horizontal-scrollbar.md`、`components/table/README.md`、README 文档索引、`docs/specs/README.md` 与本规格；`apps/web/test/sticky-table-head.test.ts` 既有纯函数测试回归；`sticky-position` skill 的实现注意事项沉淀。
- 不包含：域名页/WHOIS/批次历史/同步范围弹层/账号配置弹窗的吸顶规则调整（域名页仅做共享层改名回归）；账号页窄屏改卡片或窄屏吸顶；固定高度或表内纵向滚动；克隆表头或拆表；门禁之外的服务端、数据库、API 与持久化偏好改动；不修改既有未跟踪文件 `docs/references/` 与 `prototype/filter-popover-draft.html`。

### 约束与正确结果依据

- 不变量：页面是唯一纵向滚动所有者；`.accounts-table-scroll` 保持 `overflow-x: auto`、`tabIndex=0` 与可访问名称；表格保持单一原生 `<table>` 与 `<thead>/<tbody>`；横向滚动位置只由原生滚动与 `TableScrollbar` 维护；表头只做纵向吸顶/平移，不改变横向几何与事件目标；筛选/选择/批量/导出/分页语义与作用域不变。
- 正确结果依据：用户 2026-12-25 确认“工具栏 + 表头”吸顶且仅桌面 ≥801px 启用、≤800px 即使账号页仍为表格也不吸顶；[账号列表吸顶工具栏与表头设计](../design/account-list-sticky-header.md)；`DESIGN.md` 的页面滚动与表格规范；`frontend-table-design.md` 的复用/验收门禁；`table-sticky-horizontal-scrollbar.md` 的横滚同步契约；`domain-list-sticky-header.md` 与 SPEC-0040 已验证的原生单轴滚动容器 + 回退机制。
- 质量目标：`pnpm typecheck`、`pnpm test`（含 `computeStickyTableHeadOffset` 与 `supportsSingleAxisScrollContainers` 单测）、`pnpm build`（首屏预算）与改动文件 Biome 通过；实际入口 `http://127.0.0.1:8765/accounts` 在 1280/801/800/390 量测并查看截图，控制台与服务端日志无新增错误、无页面横向溢出与无新增近似表格样式；域名页在 1280/390 回归吸顶正常。

### 验收条件

- **AC-01 [MUST]**：Given 账号列表在桌面宽度（>800px）且显示表格，When 页面滚动超过页面标题区，Then `.table-toolbar-dock` 以 `position: sticky` 吸在固定顶栏下（`top=--topbar-h`），工具栏卡片与全部控件（搜索、条件筛选、显示选项、全选当前筛选、导出账号 XLSX/CSV、计数、生效 chips）保持可见可操作；页面标题/说明/操作按钮、同步面板、摘要条与提示块随页面滚动；≤800px（800/390）下工具栏保持 `static` 不吸顶，账号表仍可横向滚动且页面无横向溢出。
- **AC-02 [MUST]**：Given 桌面账号表处于横向溢出状态（`scrollWidth > clientWidth`）且页面已滚动，When 查看表头、横向滚动、滚动到表格末尾，Then 原生 `<thead>` 的 `th` 吸在工具栏下方（表头顶与 dock 底差值 ≤1px，表头底边在表体行之上），并在表格末尾随表格归还流内；表头与表体列在任意 `scrollLeft` 下 X 坐标对齐；粘左选择列与粘右操作列保持；不新增复制表头、不改变单表 DOM 语义、不引入表内纵向滚动。
- **AC-03 [MUST]**：Given 账号表头处于吸顶状态，When 用户点击排序、打开列头筛选气泡、条件筛选面板或显示选项面板、使用列宽把手拖动/键盘、拖动列顺序、通过搜索/条件筛选/列头筛选产生或清除 chips、缩放或换行时工具栏高度变化、全选当前筛选或勾选行显示批量条，Then 表头偏移随工具栏实际高度与布局重新计算并保持对齐；锚定气泡在偏移/高度变化后重新定位且与触发按钮间距保持 12px，Esc 关闭回焦触发按钮；排序/筛选/列宽/列顺序/选择/批量/导出/分页原有语义与 URL 行为不变；批量条仍停靠在吸底表尾上方且不遮挡表头或最后一行。
- **AC-04 [MUST]**：Given 交付验证，When 运行自动化并在实际入口 `http://127.0.0.1:8765/` 加载最新构建，Then `pnpm typecheck`、`pnpm test`、`pnpm build`（首屏预算）与改动文件 Biome 通过；1280×900、801×900、800×900 与 390×844 量测工具栏/表头/横向列对齐/表尾/批量条/窄屏表格与页面横向溢出；域名页 1280/390 回归正常；浏览器控制台 0 error、服务端日志无新增错误；规范、设计说明、组件说明、索引与规格同步更新。
- **AC-05 [MUST]**：Given 账号列表在桌面宽度（>800px）且表格显示，When 浏览器支持单轴滚动容器（`CSS.supports("named-feature(single-axis-scroll-container)")` 为 true 且 `overflow-x: auto; overflow-y: clip` 的计算值为 `auto`/`clip`），Then `useStickyTableHead` 为账号 `.table-scroll` 写 `data-sticky-head="native"`、在窗口缩放与工具栏高度变化时写 `--table-sticky-head-top`，不写 `--table-sticky-head-offset`；滚动容器计算 `overflow: auto clip`，`thead th` 与 `th.data-col` 计算 `position: sticky`、`transform: none`；逐帧采样表头与 dock 底差值 ≤1px；When 浏览器不支持单轴滚动容器或检测失败，Then 写 `data-sticky-head="fallback"` 并以缓存几何 + 浮点偏移写 `--table-sticky-head-offset` 驱动 `translateY`，滚动回调不读取布局，表头吸附、末尾夹取与列对齐保持；Given ≤800px、无表格或禁用脚本，Then 清理 `data-sticky-head` 与两种变量、不吸顶且不改 DOM/表格语义；域名页同套机制回归正常。

### 风险与恢复边界

- 影响面：`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/pages/DomainsPage.tsx`（仅 class 名）、`apps/web/src/lib/use-sticky-table-head.ts`、`apps/web/src/styles.css`、相关文档；不涉及后端、数据库、API 契约、存储键或外部写入；复用既有 `TableScrollbar`、`TableFooter`、`useStickyFooterHeight` 与 `ANCHORED_POPOVER_REFRESH_EVENT`。
- 风险等级：L1（前端布局与滚动联动；主要风险为滚动偏移滞后/抖动、表头与横滚列错位、气泡重定位遗漏、工具栏增高遮挡与窄屏回归）。
- 恢复边界：移除账号页 `.table-toolbar-dock` 包装、`useStickyTableHead` 调用与 `.accounts-table-scroll` 回调 ref 即可恢复原布局；共享层改动可通过恢复原变量名/选择器回退；无数据迁移，筛选/排序/分页/导出/批量数据保持正常。

### 设计说明

见 [账号列表吸顶工具栏与表头设计](../design/account-list-sticky-header.md)（含共享层复用清单、机制图、关键决策与替代方案、失败与回滚）；通用原理与牵引感分析见 [域名列表吸顶工具栏与表头设计](../design/domain-list-sticky-header.md)。

### 任务

- T-01：账号页接入共享吸顶工具栏与表头并泛化共享层
  - AC：AC-01、AC-02、AC-03、AC-05
  - 依赖：无
  - 范围：`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/lib/use-sticky-table-head.ts`、`apps/web/src/styles.css`、`apps/web/test/sticky-table-head.test.ts`
  - 完成：工具栏 dock 吸顶、表头原生/回退吸顶与末尾夹取、chips/换行变化更新粘顶值、锚定气泡刷新、≤800px 清理属性与变量、域名页回归正常、既有纯函数单测通过
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、实际入口 1280/801/800/390 量测与交互走查、回退模拟、域名页回归
  - 证据：E1
  - 状态：VERIFIED
  - 下一步：已验收
  - 阻塞：无
- T-02：同步规范/设计/规格/组件文档与 skill 注意事项
  - AC：AC-04
  - 依赖：T-01
  - 范围：`DESIGN.md`、`docs/design/account-list-sticky-header.md`、`docs/design/domain-list-sticky-header.md`、`docs/design/frontend-table-design.md`、`docs/design/account-dual-filter-entry.md`、`docs/design/table-sticky-horizontal-scrollbar.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md`、本规格；skills 真源 `sticky-position`（需单独确认后提交）
  - 完成：设计说明与规格落盘、规范/组件说明/索引同步、证据归档到仓库外目录、skill 真源补充单轴滚动容器与回退注意事项
  - 验证：文档链接/索引检查、实际入口走查记录复核、skills 仓库校验脚本
  - 证据：E1
  - 状态：VERIFIED
  - 下一步：已验收
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认桌面 ≥801px 启用工具栏 + 表头吸顶、≤800px 不吸顶 | `AccountsPage.tsx`、`styles.css`（`.table-toolbar-dock`） | 浏览器实测 | E1：1280 滚动后 dock top=56/h=101、页面标题区滚出；801 工具栏换行 h=106、dock h=118 仍吸顶；800/390 dock static 不吸顶且无横向溢出 | PASS |
| AC-02 | 单一原生表、横滚对齐与页面滚动不变量 | `AccountsPage.tsx`、`use-sticky-table-head.ts`、`styles.css` | 浏览器量测 | E1：1280 scrollY=700 时 dock 底 157.19、表头顶 157（差 -0.19）、末尾仍贴合并归还；scrollLeft=260 时表头/表体列 maxDelta 0、粘左/粘右 281/1237 对齐；801 同样对齐 | PASS |
| AC-03 | 表格交互与锚定气泡复用协议 | `use-sticky-table-head.ts`、`useAnchoredPopover.ts`、`AccountsPage.tsx` | 浏览器实测 | E1：搜索 chips 后 dock h=152、粘顶 208px、表头差 -0.19；列头筛选/条件筛选/显示选项气泡间距 12px 且在滚动/横滚后跟随，Esc 回焦触发按钮；排序 URL 变更且 scrollY=700 保持；批量条距表尾 12px 不遮挡 | PASS |
| AC-04 | 项目质量门禁与文档一致性 | 上述实现与文档、`styles.css` | 自动化 + 实际入口 + 文档复核 | E1：`pnpm typecheck`、`pnpm test`、`pnpm build` 通过；改动文件 Biome 0 error；1280/801/800/390 与控制台/日志检查通过；域名页 1280/390 回归通过；文档同步 | PASS |
| AC-05 | 原生单轴滚动容器吸顶、回退与清理 | `use-sticky-table-head.ts`、`styles.css`、`DomainsPage.tsx` | 单测 + 实际入口量测 + 回退模拟 | E1：账号页 Edge 159 `data-sticky-head=native`、`overflow: auto clip`、无 offset 变量、th `position: sticky`/`transform: none`，逐帧采样最大差 0.19px；主世界强制检测失败后 `fallback` + 浮点偏移 304.84375px + translateY 且差 -0.19px、横滚偏差 0；恢复后原生；≤800px 清理属性与变量；域名页回归正常 | PASS |

### 验证证据

- E1（2026-12-25 账号列表吸顶工具栏与表头）：
  - 实现：`use-sticky-table-head.ts` 变量泛化为 `--table-sticky-head-top`/`--table-sticky-head-offset`（回退写 `data-sticky-head="fallback"`，原生写 `"native"`）；`styles.css` 以 `.table-toolbar-dock` 与 `.table-scroll[data-sticky-head]` 统一域名/账号两页的吸顶、层级与回退/原生规则；`AccountsPage.tsx` 接入 `useStickyTableHead(!isNarrow && tableShown)`、工具栏包装与 `.accounts-table-scroll` 回调 ref（对象 ref 继续供 `TableScrollbar`）；`DomainsPage.tsx` 仅将工具栏包装 class 切换为 `.table-toolbar-dock`。
  - 自动化：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 13 文件/72；server 69 文件/497 通过 + 2 跳过；desktop 5 文件/21；web 28 文件/136，其中 `sticky-table-head.test.ts` 6 项；ops 30、package-windows 5、package-electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-B9kv-0ag.js` 371.99 kB minified / 114.52 kB gzip，预算 400/130；`index-DBWshim0.css` 154.42 kB）；相关源码/样式/测试文件 5 个 Biome 0 error；全量 `pnpm lint` 仍被仓库既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个错误阻断（未修改该文件）。
  - 常驻服务：通过隐藏启动器 PID 41200 重启（`MainWindowHandle=0`），服务 PID 16148（`MainWindowHandle=0`），无 `cmd.exe` 子进程；`node scripts/ops.mjs status --json`：`running=true`、`status=ok`、`database=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`；健康检查正常。
  - 实际入口 `http://127.0.0.1:8765/accounts`（Edge 159 / Chromium 159，1280×900，最新构建）：`.accounts-table-scroll` 具 `data-sticky-head="native"`、计算 `overflow: auto clip`、`--table-sticky-head-top=157px`、无 offset 变量，`th.data-col` 计算 `position: sticky` 且 `transform: none`；初始 dock top=445.97，scrollY=700 时 dock top=56、bottom=157.19、表头顶=157、差 -0.19px；`scrollLeft=260` 后表头与表体列 maxDelta 0，粘左选择列 head/body 281、粘右操作列 head/body 1237；滚到底 scrollY=2038 时表头仍贴 dock、表尾 754.16–821.16、最后一行底 754.16 不被遮挡；文档横向溢出 0。16 次 0→900 步进采样（9 个吸顶样本）最大吸顶差 0.19px，offset 变量写入 0 次、非 none transform 0 次。
  - 工具栏高度与气泡：搜索 `a` 出现“搜索：a / 清除全部” chips 后 dock 高 101→152、`--table-sticky-head-top`=208px，scrollY=700 时 dock 56–208.19、表头顶 208、差 -0.19px；列头“筛选注册商”气泡 320×380、滚动与横滚 180 后保持与触发按钮间距 12px、X 跟随，Esc 关闭并回焦“筛选注册商”；条件筛选面板 560×163（标题“筛选账号”）与显示选项 360×481（页签“显示列/列顺序/列宽”）均与触发按钮间距 12px、Esc 回焦且 scrollY 保持 700；点击注册商排序后 URL 为 `/accounts?q=a&sort=provider&order=desc&page=1`、scrollY 保持 700、表头差 -0.19px；勾选 1 行后批量条 top=769/bottom=821、表尾 top=833/bottom=900、间距 12px，表头差 -0.19px。
  - 视口回归：801×900 工具栏换行两行（h=106、dock h=118）、`--table-sticky-head-top=174px`，scrollY=700 时 dock 56–174、表头顶 174、差 0，`scrollLeft=150` 后 maxDelta 0、选择列 89/89；800×900 与 390×844 下 `data-sticky-head` 与变量清理、dock `position: static`、表格仍为横滚 `.table-scroll`（scW 668/354，scrollW 2093）、th `position: relative`/`transform: none`、页面横向溢出 0；1280/801/800/390 截图已实际查看。
  - 回退路径模拟：在 Edge 主世界令 `CSS.supports("named-feature(single-axis-scroll-container)")` 返回 false，经 SPA 切页重挂载账号页后 `.accounts-table-scroll` 写 `data-sticky-head="fallback"`、计算 `overflow: auto auto`、`--table-sticky-head-offset=304.84375px`、`th` 计算 `translateY(304.844px)`；scrollY=700 时 dock 56–157.19、表头顶 157、差 -0.19px，scrollLeft=200 后 maxDelta 0、选择列 281/281；恢复 `CSS.supports` 并重挂载后回到 native（top=157px、无 offset 变量、`transform: none`）。
  - 域名页回归：1280×900 下 `.table-toolbar-dock` 为 sticky、`.domains-table-scroll` 具 `data-sticky-head="native"`、`overflow: auto clip`、`--table-sticky-head-top=130px`、无 offset 变量；scrollY=700 时 dock 56–130、表头顶 130、差 0；`scrollLeft=260` maxDelta 0、选择列 281/281；390×844 卡片视图 `.domains-table-scroll` 不存在、dock static、页面横向溢出 0。
  - 控制台与日志：键盘/点击验证只产生 GET 与查询参数变化、无设置 PATCH 与同步 POST；浏览器控制台 0 error；服务端新日志（out 391 行/err 2 行仅 ops 启停提示）无 4xx/5xx/level≥40。
  - 截图（已实际查看关键项）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-accounts-sticky/` 下 `01-1280-initial.png`、`02-1280-sticky700.png`、`03-1280-sticky-hscroll260.png`、`04-1280-search-chips-sticky.png`、`05-1280-column-filter-sticky.png`、`07-1280-condition-panel-sticky.png`、`08-1280-display-panel-sticky.png`、`09-1280-selected-bulk-sticky.png`、`21-801-sticky.png`、`22-800-table.png`、`23-390-table.png`、`31-1280-fallback-sticky.png`、`41-1280-domains-regression.png`。
  - 未执行：真实 Firefox/Safari 浏览器（两者尚无单轴滚动容器，回退仅通过主世界模拟与纯函数单测验证）；真实 Electron 应用窗口内走查（Chromium 156 探针与构建验证已通过，实际页面验证在 Edge 159）。
  - skill 真源：`skills/sticky-position` 新增 `references/table-header-in-scroll-container.md`，`SKILL.md` 增加横向滚动容器表头吸顶入口、兼容要点与验证协议，README 检索行同步关键词；已在 `skills-for-developer` 提交 `cac799b docs(skills): 补充横向滚动容器表头吸顶参考与说明` 并推送到 origin/github/gitee；该仓其他既有未提交改动未触碰。

### 规格变更记录

- 2026-12-25：用户要求对账号列表页执行与域名列表类似的 sticky 化操作并同步文档、在 skill 记录实现注意事项；确认范围为桌面 ≥801px 启用工具栏 + 表头吸顶、≤800px 不吸顶，新增 SPEC-0042 与 [账号列表吸顶工具栏与表头设计](../design/account-list-sticky-header.md)；共享 hook/CSS 泛化为 `--table-sticky-head-*` 与 `data-sticky-head="native"|"fallback"`，域名页同步回归。
- 2026-12-25：完成实现与验证，证据见 E1；账号页 1280/801/800/390、回退模拟与域名页回归全部通过；同步 `DESIGN.md`、`frontend-table-design.md`、`domain-list-sticky-header.md`、`account-dual-filter-entry.md`、`table-sticky-horizontal-scrollbar.md`、`components/table/README.md`、`docs/specs/0040-domain-list-sticky-header.md`、README 与规格索引；skill 真源补充记录已提交（`skills-for-developer` `cac799b`）并推送。
