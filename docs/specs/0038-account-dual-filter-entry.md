## SPEC-0038 账号列表双筛选入口（双入口高标准）

- 状态：Implemented（2026-12-24 用户确认规格与设计；T-01..T-05 实现、自动化与隔离走查、生产 8765 同模式隐藏重启与用户验收均通过；待提交同步）
- 日期：2026-12-24
- 关联：[设计说明（账号列表双筛选入口设计）](../design/account-dual-filter-entry.md)、[账号页 Cloudflare 风格条件筛选设计](../design/account-cloudflare-filters.md)、[域名列表双筛选入口与可复用筛选原语设计](../design/dual-filter-entry.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[API 契约](../design/api-contract.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：把账号列表页升级为 skills `admin-console-design` 的“双入口高标准”筛选套餐：保留现有 Cloudflare 完整版条件筛选层，补齐 Excel 轻量版列头漏斗层（`账号 / 注册商 / 连接状态 / 跳过全量` 4 列）；两层按 AND 叠加，共享统一 chips、清除范围、URL/导出契约与窄屏双入口。
- 用户/角色：在桌面与窄屏浏览器管理多个注册商账号的本地管理员；既需要直接在表头按可见列勾选值快速收窄，也需要通过工具栏条件面板按字段/操作符/值组合筛选。
- 成功结果：
  - 账号表 4 个可筛选列的表头有 32px 漏斗按钮，点击打开锚定 320×380px 值筛气泡（可调宽并持久化），搜索/全选/反选/“仅看此项”/清除即时写 URL、更新列表与计数，关闭不回滚。
  - 工具栏“条件筛选”保留计数徽标与条件面板全部既有行为；窄屏（≤800px）同时提供“条件筛选”与“列筛选”两个互斥入口，后者打开 4 字段页签的固定高度面板。
  - 搜索、列头层、条件层同时生效时结果为 AND 交集；统一 chips 展示搜索、条件与 4 个列头字段汇总，各层清除与顶部/空态清除全部范围清晰；同字段两层约束有可见重叠说明。
  - URL 刷新/分享还原两层；旧单值链接（`?provider=`、`?status=`、`?sync=`）由列头层承接且筛选结果保持等价；工具栏导出、气泡/分组底栏“导出 N”与导出 API 对两层使用同一语义并按严格校验拒绝非法参数。

### 范围

- 包含：
  - `packages/shared/src/account-filters.ts`：Excel 列头状态/元数据/URL 与 query 解析规范化/查询值/匹配/内存分面计数/重叠字段辅助；扩展 `filterAccounts`、`hasAccountFilters`；新增与更新 shared 单测。
  - `packages/shared/src/schemas.ts`：`accountExportQuerySchema` 的 `provider`/`status`/`sync` 改为可重复（兼容单值、忽略空值）并新增可重复 `accountId`；保留 `condition`/`match` 严格校验；更新 schema 测试。
  - `apps/server/src/routes/export.ts` 与 `apps/server/test/account-export.test.ts`：`accountsForQuery` 同时应用列头层与条件层，导出结果与页面一致；`pnpm openapi:generate` 更新 `docs/design/openapi.json` 与 `docs/design/api-contract.md`。
  - `apps/web/src/lib/account-filters.ts`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/lib/table-prefs.ts`：双入口状态与 URL 读写、表头 4 个漏斗按钮、列头气泡、窄屏“列筛选”与分组面板、统一 chips/清除、重叠与 `fresh` 说明、导出携带两层、列宽最小值/默认值按漏斗安全区调整、组件辅助测试。
  - 文档：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/account-cloudflare-filters.md`、`docs/design/dual-filter-entry.md`、`docs/design/anchored-popover-panels.md`（按需）、`README.md` 文档索引、`docs/specs/README.md`、本文与设计说明。
- 不包含：
  - 不替换现有 Cloudflare 条件筛选层、不改变条件字段/操作符/草稿应用/条件面板行为与 `condition`/`match` 契约。
  - 不给登录名/注册邮箱/账号名称/外部 ID/域名数/最后同步列增加漏斗；不新增条件字段、服务端账号分页/筛选/facets 接口、数据库迁移或导出列/文件名/格式变化。
  - 不改变账号配置/导入/同步/批量操作、表格列宽拖拽/列顺序/显示选项/排序/分页/选择与批量条/吸底横向滚动条/域名页行为；不修改运行模式、端口与认证。
  - 不修改 skills 真源（账号页从“仅 CF 落地参考”升级后的 skills 表述作为交付后建议单独处理）。
- 支持范围：项目现有桌面与移动 Chromium 浏览器验收（Windows PowerShell 运行门禁）；本地单用户控制台；隔离实例与生产 `8765` 验收按项目常驻服务规则执行。

### 约束与正确结果依据

- Excel 列头层：字段固定为 `account`（重复 `accountId`）、`provider`、`status`、`sync`；字段内多选 OR、字段间 AND、即时生效；`status` 取值为 `ACCOUNT_STATUS_FILTER_VALUES`（含 `attention` 认证失败/需要处理）；`sync` 取值按 `accountSkipPreview`（`participating`/`paused`/`auth_blocked`/`fresh`，`skipFreshMinutes <= 0` 时 `fresh` 不匹配任何账号）；`account` 选项来自当前账号列表，URL 中未知 ID 保留并按原始 ID 显示且匹配 0 条。
- 两层组合：总结果 = 搜索 `q` AND Excel 列头层 AND Cloudflare 条件层 AND 当前 `skipFreshMinutes` 口径；同字段两层约束取交集；不覆盖或删除任一层；选择/批量可见计数、列表、导出、客户端分面共用同一语义。
- 计数：每个列头字段的选项计数在当前 `q`、完整条件层与其他列头字段选择下统计，仅排除该字段自身的列头选择；计数 > 0 或已选的选项可见；不显示假计数。
- URL 契约：列头层写入重复 `provider`/`status`/`sync`/`accountId` 并重置 `page=1`；条件层继续使用重复 `condition=field:operator:value` 与可选 `match=any`；两层写入互不删除对方参数与 `q`/排序/`pageSize`；旧单值链接由列头层承接且结果与旧条件映射等价；旧 `kind` 忽略；客户端忽略非法/未知/空值不白屏。
- 导出 API 契约：`accountExportQuerySchema` 接受可重复 `provider`/`status`/`sync`/`accountId`（兼容单值、忽略空字符串）与合法 `condition`/`match`（≤5 条）；非法枚举/ID/超长/条件格式/字段/操作符/值/超过 5 条/非法 `match` 返回 `400 VALIDATION_ERROR`；导出按 `q` + 列头层 + 条件层 + `skipFreshMinutes` 与 `sort`/`order` 生成，结果与页面当前筛选/排序一致；响应格式、16 列与文件名不变；OpenAPI 快照与契约文档同步。
- 摘要与清除：统一 chips 行按搜索 → 条件 chips（含匹配方式，不重复清除按钮）→ 4 字段列头 chips（固定顺序）→“清除全部”排列；列头气泡清除只清当前字段并保持打开；窄屏分组清除清 4 个列头字段并保持打开；条件面板清除只清条件层并保持打开；chip 移除只清对应层/字段；顶部“清除全部”与空态清除清空 `q` 与两层并 `page=1`（保留 `sort`/`order`/`pageSize`）；条件面板与列头层各自保留草稿/即时关闭与回焦规则。
- 重叠说明：列头气泡在条件层约束映射字段时显示 `role="note"` 说明；条件面板在存在任意列头筛选时显示 `role="note"` 说明；两者不阻塞操作且可读。`skipFreshMinutes <= 0` 且涉及 `sync=fresh` 时在对应面板显示可见说明。
- 入口与响应式：桌面 >800px 显示表头漏斗与工具栏“条件筛选”（计数徽标、`aria-label`）；≤800px 工具栏同时可达“条件筛选”与“列筛选”（各带计数），互斥打开并各自回焦；分组面板 4 字段页签、带已选计数、方向键/Home/End、固定 380px 高与宽度持久化；列头漏斗与排序/列宽把手命中区互不重叠；390/320 无页面横向溢出；关闭/隐藏列时列头气泡关闭但保留筛选与 chip。
- 表格协议与列宽：复用 `.data-table`/`ResizableColgroup`/`ColumnResizer`/`FillerHeaderCell`/`FillerBodyCell`/`useColumnOrderDrag`/`DisplayPanel`/`TablePagination`/`TableScrollbar`/共享筛选组件与现有类，不新增近似表格或私有单元格 CSS；`table-prefs.ts` 为 4 个带漏斗列重新核算默认/最小列宽，默认与最小列宽下表头文案、排序图标、漏斗与列宽把手不重叠不溢出。
- 正确结果依据：用户确认的方向（双入口高标准、4 列漏斗、复用重复参数且旧单值链接落入列头层）、skills `admin-console-design` 的 `filter-presets.md` 双入口高标准验收清单、现有 SPEC-0034 账号条件层/URL/导出基线、SPEC-0036 域名双入口实现与现有项目表格/常驻服务门禁。
- 质量目标：`pnpm typecheck`、全量 `pnpm test`、改动文件 Biome、`pnpm build`（首屏预算）、`pnpm openapi:generate` 与契约校验通过；`pnpm check` 若仍有既有/并行 lint 阻塞则如实记录并保持用户文件不动；隔离浏览器 walkthrough 与实际入口 `8765` 核验通过并记录证据。

### 验收条件

- AC-01 [MUST] Given 账号页桌面表格：When 查看“账号 / 注册商 / 连接状态 / 跳过全量”列表头，Then 4 列各有 32px `.th-filter` 漏斗按钮（`aria-label` 含列名与已选数、`aria-haspopup="dialog"`、`aria-expanded`、激活 `aria-pressed="true"`），其余列无漏斗；排序/列宽/列拖动/显示选项不因漏斗改变；默认与最小列宽下表头文案、排序图标、漏斗与列宽把手矩形重叠为 0 且文案不溢出；点击漏斗打开锚定该按钮的三段式 `ColumnFilterPopover`（默认 320×380px、视口不足夹取、无重复标题、独立宽度存储键可调 280–720px 并持久化），同一时间只开一个列头气泡。
- AC-02 [MUST] Given 列头气泡打开且账号数据已加载：When 查看值清单并勾选/取消、全选/反选、搜索、悬停或键盘“仅看此项”、清除筛选，Then 选项按固定顺序显示标签与出现次数（计数在当前 `q`、完整条件层与其他列头字段下统计并排除当前字段；计数 > 0 或已选可见；未知已选 `accountId` 显示原始 ID；空/无匹配状态复用现有文案）；操作即时写入重复 `provider`/`status`/`sync`/`accountId` 并按规范顺序规范化、`page=1`、保持面板打开与焦点在原控件；同字段多选 OR、字段间 AND；“仅看此项”只保留该值；清除只清当前字段并保持打开；关闭/Esc/点外不回滚，Esc/完成回焦漏斗，点外不抢焦点；`skipFreshMinutes <= 0` 时 `sync=fresh` 不匹配任何账号并显示可见说明。
- AC-03 [MUST] Given 搜索、列头层与条件层可任意组合：When 设置列头筛选与/或条件筛选、移除 chip/清除各层/顶部或空态清除全部、刷新或分享 URL，Then 结果严格取 `q` AND 列头层 AND 条件层交集（同字段交集可见）；chips 行统一展示搜索 chip、条件 chips（≥2 条含匹配方式且不重复清除全部）、固定顺序的 4 个列头字段汇总 chips（>2 值显示前两个+“等 N 项”，`title` 完整）与“清除全部”；各层清除/单 chip 移除只清对应范围并 `page=1`，保留另一层与 `q`/排序/`pageSize`；顶部清除全部与空态“清除搜索与筛选”清空 `q` 与两层并回焦搜索框（空态）；URL 刷新/分享还原两层且两层写入互不删除参数；旧单值链接（含 `?status=attention`、`?provider=spaceship&status=normal`、`?sync=fresh`）落入列头层且筛选结果与旧映射一致，旧 `kind` 忽略；非法/未知/重复值客户端忽略不白屏。
- AC-04 [MUST] Given 同字段被列头层与条件层同时约束，或存在生效列头过滤：When 打开对应列头气泡或条件面板，Then 列头气泡显示 `role="note"` 说明“条件筛选也在约束“<列名>”字段，结果需同时满足两层条件。”，条件面板显示 `role="note"` 说明“列筛选也会同时生效，结果需同时满足列筛选与条件筛选。”；说明不阻塞操作、不只靠颜色，关闭/应用后随状态更新；条件字段映射为 `accountId↔account`、`provider↔provider`、`status↔status`、`sync↔sync`。
- AC-05 [MUST] Given 账号导出 API 与页面导出：When 使用重复 `provider`/`status`/`sync`/`accountId` 与合法 `condition`/`match` 查询 `GET /api/v1/export/accounts.csv|xlsx`，或从页面工具栏（XLSX/CSV）及列头气泡/分组面板“导出 N”导出，Then 服务端与页面按同一两层 AND + `skipFreshMinutes` + `q` + `sort`/`order` 产生一致集合与顺序；导出列/16 列/文件名/缓存头不变；空字符串旧参数继续忽略；非法枚举/ID/超长/条件/超过 5 条/非法 `match` 返回 `400 VALIDATION_ERROR` 且不产生文件；气泡“导出 N”显示当前筛选结果总数、0 时禁用、点击关闭浮层并导出 XLSX 复用现有提示；OpenAPI 快照与 `docs/design/api-contract.md` 含新参数与严格校验说明。
- AC-06 [MUST] Given 桌面与窄屏视口：When 在 ≤800px（393×852、320×720）使用工具栏“条件筛选”与“列筛选”，Then 两入口均可见可聚焦并带计数与可访问名，互斥打开且关闭后各自回焦触发；条件面板保持 560px 及 ≤640px 两行条件网格与底栏换行；“列筛选”打开 `FilterGroupTabsPanel`（label `筛选账号`、4 个带已选计数的字段页签、方向键/Home/End、一次一个字段、固定 380px 高、宽度 360–760px 可调并按账号页键持久化、底栏清除跨 4 字段/导出 N/完成），窄屏表头漏斗仍可用且打开时关闭分组面板；清空/隐藏列时关闭不再适用的气泡但保留筛选与 chip；无页面横向溢出、触控目标与焦点符合现有锚定气泡规范。
- AC-07 [MUST] Given 账号表协议与回归场景：When 改动后走查列宽拖拽/键盘/双击恢复/持久化、列顺序拖动与显示选项、排序、选择/当前页全选/全选当前筛选/跨页保留/筛选外已选计数、批量条停靠、分页、吸底横向滚动条与首屏/加载/错误/空态，Then 除 4 个可筛选列默认/最小列宽按安全区调整外行为不变；`useColumnOrderDrag` 忽略 `.th-filter`、不误触排序/列宽；筛选/搜索/两层变化后 `filteredAccounts`、选中隐藏计数、批量与导出计数一致；不新增近似表格/私有单元格/一次性表格 CSS；保留工作区未提交的名称服务器批次与样式并行改动。
- AC-08 [MUST] Given 文档与组件说明：When 完成实现与验收，Then `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/account-cloudflare-filters.md`、`docs/design/dual-filter-entry.md`（账号页非目标/现状同步）、相关锚定面板说明、`docs/design/api-contract.md`、`docs/design/openapi.json`、`README.md` 文档索引、`docs/specs/README.md` 与本文/设计说明状态及证据同步，且描述与实现一致。
- AC-09 [MUST] Given 实现与验证完成：When 运行 `pnpm typecheck`、全量 `pnpm test`、改动文件 Biome、`pnpm build`（含首屏预算）、`pnpm openapi:generate` 与隔离实例桌面/窄屏/旧链接/导出/API/表格回归 walkthrough，Then 全部通过并记录证据路径（仓库外证据目录，不提交）、控制台与服务端日志无异常、`pnpm check` 结果如实记录；经用户确认后按原模式隐藏窗口重启生产 `8765` 并复核 `status --json`（`running=true`、`status=ok`、`mode`/`bindHost`/`port`/`authMode` 与预期一致、`buildChanged=false`）及实际入口 `/accounts` 渲染/控制台/日志；保留并行改动，用户验收通过后再提交与同步。

### 风险与恢复边界

- 影响面：`packages/shared` 账号筛选/导出 schema；`apps/server` 账号导出与 OpenAPI/契约；`apps/web` 账号页、列宽配置与共享筛选组件接线；项目文档。
- 风险等级：L2（跨共享数据与导出 API 契约、主数据表交互和 URL 兼容；通过 shared/server/web 单测、严格 schema 校验、隔离浏览器桌面/窄屏走查与表格几何量测收敛）。
- 恢复边界：无数据库迁移、无账号数据写入、无外部 API 调用；回退列头层纯函数/schema 扩展、页面表头与气泡/分组面板/统一 chips 接线及文档改动即可恢复仅条件筛选；旧单值链接新旧版本筛选结果一致，回退后多值列参数会被旧严格 schema 拒绝（可接受边界）。
- 并行改动保护：工作区当前存在名称服务器批次页面、`table-prefs.ts` 批次列与 `styles.css` 的未提交修改；共享文件只做定点增量编辑，提交前仅暂存本次 hunk，不覆盖/回退其他改动。

### 设计说明

参考实现/复用清单、4 字段与分层语义、计数与重叠、URL/API/导出契约、组件与页面设计、机制图、关键决策、失败回滚与验证计划见 [账号列表双筛选入口设计](../design/account-dual-filter-entry.md)。确认本规格与设计后开始实现。

### 任务

- T-01：共享账号列头层模型、内存计数与导出 schema 扩展（AC-02、AC-03、AC-05）。
  - AC：AC-02、AC-03、AC-05
  - 依赖：无
  - 范围：`packages/shared/src/account-filters.ts`、`schemas.ts`、相关 shared 测试；不改账号数据模型与条件层行为。
  - 完成：列头状态解析/规范化/查询值/匹配/计数/重叠辅助可用，`filterAccounts`/`hasAccountFilters` 纳入列头层；导出 schema 支持可重复 `provider`/`status`/`sync`/`accountId` 且保留 `condition`/`match` 严格校验；shared 单测覆盖合法/旧单值/非法/多值 OR/字段 AND/两层交集/计数排除/阈值 0。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm typecheck`。
  - 证据：shared 13 文件/72 项通过（含列头层解析规范化/多选 OR/跨字段 AND/阈值 0/内存分面计数/重叠辅助与导出 schema 重复参数及严格校验）；`pnpm typecheck` 通过。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无
- T-02：服务端账号导出双层语义、OpenAPI 与契约同步（AC-05）。
  - AC：AC-05
  - 依赖：T-01
  - 范围：`apps/server/src/routes/export.ts`、`apps/server/test/account-export.test.ts`、`docs/design/openapi.json`、`docs/design/api-contract.md`；不改变导出列、文件名、格式与账号同步/配置逻辑。
  - 完成：`accountsForQuery` 同时应用列头层与条件层；导出与页面结果一致；非法列值/ID/条件/`match` 返回 400；旧单值/空参数兼容；OpenAPI 生成并更新契约文档。
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm openapi:generate`、契约测试、`pnpm typecheck`。
  - 证据：`account-export.test.ts` 5 项通过；server 64 文件/471 passed + 2 skipped；`pnpm openapi:generate` 更新 `docs/design/openapi.json` 与 `docs/design/api-contract.md`；`pnpm typecheck` 通过。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无
- T-03：账号页双入口接线、统一摘要/清除、列宽与 web 测试（AC-01、AC-02、AC-03、AC-04、AC-06、AC-07）。
  - AC：AC-01、AC-02、AC-03、AC-04、AC-06、AC-07
  - 依赖：T-01、T-02
  - 范围：`apps/web/src/lib/account-filters.ts`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/lib/table-prefs.ts`、相关 web 测试；复用共享筛选原语与样式，不新增近似表格；保留并行改动。
  - 完成：4 列表头漏斗与列头气泡、窄屏双入口与分组面板、统一 chips/清除/重叠与 fresh 说明、导出两层、列宽安全区调整与既有表格/选择/批量/分页协议回归；web 单测覆盖 URL/摘要/计数/辅助逻辑。
  - 验证：web 单测、`pnpm typecheck`、目标文件 Biome、`pnpm build`（首屏预算）。
  - 证据：web 24 文件/114 项通过；`pnpm typecheck` 通过；目标文件 Biome 通过；`pnpm build` 通过（首屏 `index-C_sLQP7p.js` 371.38 kB / 114.33 kB gzip，预算 371.38/114.33 kB 通过）；顺带修复 `useAnchoredPopover` 根级挂载（非定位祖先）退化为视口 `fixed` 防止列头气泡跑出视口。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无
- T-04：隔离实例桌面/窄屏/API/导出走查与表格几何量测（AC-01、AC-02、AC-03、AC-04、AC-05、AC-06、AC-07、AC-09）。
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-06、AC-07、AC-09
  - 依赖：T-03
  - 范围：隔离端口与独立数据目录的浏览器 walkthrough、API/导出验证、截图与量测记录；不触碰生产数据与运行模式。
  - 完成：覆盖默认/最小列宽几何、4 个列头气泡全交互、两层 AND/同字段交集/重叠说明、统一 chips/各层清除、旧链接/非法参数、工具栏与气泡导出、API 400 与重复参数一致、窄屏 393/320 双入口/分组页签/互斥回焦/无溢出、表格/选择/批量/分页回归；实际查看截图；控制台与服务端日志无异常。
  - 验证：隔离实例浏览器自动化/手工脚本、API 请求与导出文件核对、几何量测脚本；证据存仓库外目录。
  - 证据：隔离实例 `127.0.0.1:8788` + 独立临时数据目录（复制数据库并注入 5 个覆盖认证失败/需要处理/未检查/手动跳过/近期已同步的合成账号）走查，功能断言 150/150 通过（151 项检查中仅 console 检查因高频浏览器自动化触发临时实例 300 次/分钟限流出现 429 资源错误，非应用功能失败）；重启隔离实例后的节流 `console-check.py` 结果为 0 控制台错误、0 异常响应、服务端错误日志 0 行；证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-account-dual-filter-evidence/`（`walkthrough-results.json`、`geometry-default.json`、`geometry-min.json`、`console-check.json`、`desktop-*.png`、`narrow-*.png`、`download-popover.xlsx`、`download-toolbar.xlsx`、脚本与日志）；生产数据库未修改。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无
- T-05：文档同步、最终门禁、生产入口核验、用户验收与提交（AC-08、AC-09）。
  - AC：AC-08、AC-09
  - 依赖：T-02、T-04
  - 范围：项目文档/索引/SPEC 状态与证据、最终门禁、生产 `8765` 同模式重启（获用户确认后）、验收与提交同步。
  - 完成：所有约定的 DESIGN/表格规范/组件说明/设计文档/API 契约/README/SPEC 索引同步；`pnpm check`（如实记录）、typecheck、全量 test、Biome、build、openapi 与隔离证据齐全；生产同模式重启并复核 `status --json` 与实际入口 `/accounts`；用户验收通过后提交与推送本次 hunk（不含并行改动）。
  - 验证：上述全部门禁、`node scripts/ops.mjs status --json`、实际入口走查、`git status`/diff 复核。
  - 证据：文档同步完成；最终门禁：`pnpm typecheck`、全量 `pnpm test`（shared 72 / server 471 passed + 2 skipped / desktop 21 / web 114 / ops 30 / windows 5 / electron 6）、改动文件 Biome、`pnpm build`（371.38 kB / 114.33 kB gzip，预算通过）、`pnpm openapi:generate` 均通过；`pnpm lint` 退出 1，8 条错误均来自既有/未跟踪原型文件（`prototype/context-menu.html`、`prototype/styles.css`）与既有 `apps/server/src/services/seed.ts`，本次改动文件通过，日志存 `pnpm-lint.log`；生产入口经用户确认后按原模式停止旧实例（PID 22996）并以隐藏窗口脱离进程重启（PID 26828，`MainWindowHandle=0`，直接 `node apps/server/dist/index.js --lan --port 8765`，无可见控制台），独立调用复核 `status --json`：`running=true,status=ok,database=ok,mode=lan,bindHost=0.0.0.0,port=8765,authMode=password,buildChanged=false`，端口监听 `0.0.0.0:8765` 属于 PID 26828；实际入口 `/accounts` 返回 200、`webBuildId` meta 与健康接口一致（`my1h4xl6-qrvdj4nv`）、未登录显示登录页、控制台 0 错误、无 ≥400 响应（`prod-entry-probe.json`、`prod-entry-accounts.png`）；隔离实例已停止并清理临时数据目录。
  - 状态：VERIFIED
  - 下一步：无。
  - 阻塞：无。

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 双入口高标准 Excel 漏斗/列宽门禁 + 用户确认 4 列 | T-03 表头漏斗、table-prefs、列头气泡 | web 单测 + 隔离几何量测/截图 | `geometry-default.json`、`geometry-min.json`：4 列默认/最小宽度、文案不裁剪、排序/漏斗/把手 0 重叠、32px 命中区、单元格不越界；`desktop-min-widths.png` | VERIFIED |
| AC-02 | Excel 轻量版标准 + 账号字段口径 | T-01 列头模型/计数、T-03 气泡接线 | shared 单测 + 隔离交互走查 | shared 列头层/计数测试 72 项；`walkthrough-results.json` 提供选项计数、全选/反选语义（仅看此项/清除/多选 OR/跨字段 AND）、阈值 0 说明通过 | VERIFIED |
| AC-03 | 用户确认分层 AND + 统一摘要 + 复用重复参数/旧链接 | T-01 解析匹配、T-03 chips/清除/URL 接线 | shared/web 单测 + 隔离链接/清除走查 | `walkthrough-results.json` 两层 AND、同字段交集/空结果、统一 chips、各层清除、顶部/空态清除、旧单值链接与非法参数通过 | VERIFIED |
| AC-04 | 双入口重叠说明标准 + fresh 阈值口径 | T-03 重叠/fresh 说明接线 | shared/web 单测 + 隔离交互走查 | `desktop-overlap-provider.png`、`desktop-overlap-condition.png` 与 `walkthrough-results.json` 重叠说明/fresh 阈值 0 说明通过 | VERIFIED |
| AC-05 | 用户确认重复参数导出语义 + 现有导出严格校验 | T-01 schema、T-02 服务端导出、T-03 导出请求 | shared/server 单测 + OpenAPI + 隔离 API/导出核对 | server 471 passed + 2 skipped；`walkthrough-results.json` API 双层/重复参数/旧单值/空参数/非法 400 与 XLSX/CSV 浏览器下载通过；OpenAPI 与 API 契约已同步 | VERIFIED |
| AC-06 | 双入口窄屏验收 + 锚定气泡/无障碍规范 | T-03 窄屏双入口/分组面板 | 隔离 393/320 走查 + 截图 | `narrow-393-group.png`、`narrow-393-condition.png`、`narrow-320-group.png`、`narrow-320-condition.png` 与 `walkthrough-results.json` 双入口互斥/页签键位/两行条件/无页面横滚/回焦通过 | VERIFIED |
| AC-07 | 项目表格协议/门户门禁 | T-03 接线与列宽、回归走查 | 隔离表格走查 + 并行改动复核 | `walkthrough-results.json` 排序/选择/批量条/分页/漏斗拖动不误触/隐藏列保留筛选与 chip/最小列宽通过；保留并行提交 `5eb706e` 名称服务器批次改动 | VERIFIED |
| AC-08 | 项目文档门禁 | T-05 文档同步 | 文档审查与相对链接检查 | 文档已同步：DESIGN、frontend-table-design、components/table/README、account-cloudflare-filters、dual-filter-entry、anchored-popover-panels、api-contract、openapi.json、README、SPEC 索引与本文/设计说明；相对链接检查见证据日志 | VERIFIED |
| AC-09 | 项目交付门禁与常驻服务保护规则 | T-04 隔离验证、T-05 最终门禁/生产/验收 | typecheck/test/biome/build/openapi/浏览器/ops/用户验收 | typecheck/全量 test/biome/build/openapi 通过；`pnpm lint` 仅既有/未跟踪原型与 seed 文件 8 错误；生产 8765 同模式隐藏重启 PID 26828、`buildChanged=false`、实际入口 200 且 webBuildId 一致、控制台 0 错误（`prod-entry-probe.json`）；用户 2026-12-24 验收通过 | VERIFIED |

### 规格变更记录

- 2026-12-24：新建 SPEC-0038，记录用户确认的双入口高标准、4 列漏斗（账号/注册商/连接状态/跳过全量）与复用重复参数/旧单值链接落入列头层方向；状态 Draft，待用户确认规格与设计后开始实现。
- 2026-12-24：用户确认规格与设计；状态改为 Accepted 并开始实现。旧单值 `provider/status/sync` 改由列头层承接（结果与旧 `equals` 条件映射等价）；存在 `condition` 时旧单值参数不再忽略而是参与两层 AND（取代 SPEC-0034 的旧参数忽略记录）；账号导出 `provider/status/sync` 由单值改为可重复并新增 `accountId`。实现与隔离验证记录见任务与 RTM。
- 2026-12-24：T-01..T-05 完成，隔离验证、生产 8765 同模式重启核验与用户验收通过；状态更新为 Implemented。
