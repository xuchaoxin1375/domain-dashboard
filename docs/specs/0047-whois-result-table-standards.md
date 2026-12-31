## SPEC-0047 注册局查询结果表规范升级（分页、查找与所选操作）

- 状态：Implemented(2026-12-27 用户确认按 Draft 实现：完整 P1 范围、不吸顶、所选重试与所选导出的接口扩展约定；同日用户纠正筛选形态：结果表筛选必须遵循 Excel 轻量版或 Cloudflare 标准，不得使用工具栏常驻下拉；用户选定 **Excel 轻量版** 并同步强化 skills 反平铺/空间控制指导；实现与自动化/构建/OpenAPI/实际入口走查完成，AC-01–AC-06 VERIFIED，AC-07 PASS（全仓 `pnpm check` 的 Biome lint 仅被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 的 8 个错误阻塞，本次改动文件 Biome 0 error）；2026-12-27 用户验收通过并提交同步，skills 真源改动另行确认提交)
- 日期：2026-12-27
- 关联：[设计说明](../design/whois-result-table-standards.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[表格筛选与批量操作差距清单与方案](../design/table-filter-bulk-gap-inventory.md)、[域名注册局 WHOIS/RDAP 查询设计](../design/whois-lookup.md)、[注册局查询并发状态与查询历史设计](../design/whois-history-concurrency.md)、[API 契约](../design/api-contract.md)、[SPEC-0021](0021-whois-history-concurrency.md)

### 目标与用户结果

- 目标：把 `/whois` 批量查询结果表（`WhoisResultTable`，批量查询任务视图与查询历史详情共用）从无分页、无搜索、无选择的结果表升级为符合项目表格规范的“查找 + 操作表”，复用现有共享表格、筛选、分页表尾与批量条原语，并补齐所选重试与所选导出能力。
- 用户/角色：使用本地域名管理面板的本地管理员，在批量查询任务或查询历史详情中筛选大量注册局查询结果、定位目标域名，并只对选中的失败/超时项重试或只导出所选结果。
- 成功结果：
  - 结果表分页展示，默认每页条数跟随设置页 `lists.defaultPageSize`，底部为共享 `TableFooter` 吸底表尾与 `TablePagination`，宽表在表尾顶部提供代理横向滚动条。
  - 结果表筛选遵循项目 **Excel 轻量版** 规范：域名/注册商保留工具栏轻量搜索框；状态与来源列头提供 32px 漏斗，打开共享 `ColumnFilterPopover` 锚定值筛气泡（窄屏底部抽屉），生效条件以 chips 与计数呈现并可逐项/全部清除，不再在工具栏平铺状态/来源下拉。
  - 结果支持行选择（44px 粘左选择列、表头当前页三态、批量条停靠表尾上方），批量条明确显示已选范围与当前筛选内/外数量，并提供一步选择当前筛选结果。
  - 批量查询任务支持“重试所选”（仅失败/超时项）与“导出所选 CSV”；历史详情支持“导出所选 CSV”；工具栏整任务导出文案明确为“导出全部 CSV”。
  - 批量查询与历史详情共用同一套结果视图实现，不新增近似表格或一次性表格样式。

### 范围

- 包含：
  - 结果表面板共用封装：把筛选工具栏、结果表、选择批量条、分页表尾/代理横向滚动条与空态整合为可复用组件，批量查询任务视图与历史详情共同使用。
  - Excel 轻量版筛选：域名/注册商关键字搜索（大小写不敏感、输入法组合期间不提前过滤、带清除按钮）；状态（排队中/查询中/已注册/未注册/无效域名/查询超时/查询失败）与来源（RDAP/WHOIS/未返回）列头 32px 漏斗，复用共享 `ColumnFilterPopover`（桌面 320×380 锚定值筛气泡，支持搜索、原序/名称/计数选项排序、全选/反选/重复项/唯一项/说明、仅看此项、清除/完成、导出计数 CSV 与导出筛选结果，宽度 280–720 可调并持久化）与 `FilterGroupTabsPanel`（窄屏 ≤800px 多字段底部抽屉，状态/来源页签）；字段内多选 OR、字段间 AND、与搜索 AND；选项计数按其他生效条件排除当前字段；选择即时生效、关闭不回滚；工具栏下方显示搜索/字段生效 chips 与“清除全部”，空态提供同一清除入口；隐藏列保留筛选与 chips 并关闭对应气泡。工具栏常驻不再放状态/来源下拉。
  - 本地分页：每页 10/20/50/100，默认跟随 `lists.defaultPageSize`（读取失败回退 50），当次切换仅覆盖本次视图；筛选/搜索/状态/来源/每页条数变化回第 1 页，数据变化导致页码超界时夹取到末页；使用共享 `TableFooter`、`TablePagination`、`TableScrollbar`、`useStickyFooterHeight` 与 `.table-card .bulk-bar` 协议。
  - 行选择与作用域：44px 粘左 `.col-check` 选择列、表头 checkbox 仅管理当前页、行 checkbox 可跨页/跨筛选保留已选；批量条显示已选总数及当前筛选内/外数量；提供一步“选择当前筛选结果（N）/仅选当前筛选结果（N）”与清除选择。
  - 所选导出：`GET /api/v1/whois/jobs/:id/export.csv` 与 `GET /api/v1/whois/history/:id/export.csv` 增加可选重复查询参数 `domain`，按所选域名导出子集并保持任务原始顺序；缺省或空参数保持导出全部。
  - 所选重试：`POST /api/v1/whois/jobs/:id/retry` 支持可选请求体 `{ "domains": [...] }`，只重试所选中的失败/超时项；缺省请求体保持重试全部失败/超时项。
  - 共享 schema、服务端路由、前端 API 客户端、批量查询与历史详情工具栏/批量条、OpenAPI 快照与相关文档同步。
  - 自动化测试（shared 契约、服务端路由/任务管理、前端筛选/选择纯函数与组件行为）及实际入口 8765 走查。
- 不包含：
  - 不接入吸顶工具栏/表头（按用户确认不吸顶）。
  - 不改为 Cloudflare 完整条件面板、双入口高标准（CF + Excel）、URL 筛选同步或行右键上下文菜单；本次仅采用 Excel 轻量版本地状态，不新增固定字段平铺/常驻下拉变体。
  - 不修改全局 skills 真源仓库中除反平铺/空间控制指导外的其他规则；skills 真源改动按 skill-authoring-sync 单独展示 diff 并经用户确认后提交推送。
  - 不改服务端结果分页返回契约（`GET /whois/jobs/:id`、`GET /whois/history/:id` 仍返回完整任务 items，筛选与分页在前端完成）。
  - 不改查询历史列表本身（分页/搜索/删除/清理保持原样）与单域名查询/域名详情/本地未收录参考。
  - 不改 CSV 列集合、UTF-8 BOM、公式注入防护与文件名规则；不新增历史任务重试、批量删除结果、结果写入数据库等能力。
  - 不改变任务并发、跳过规则、注册局查询网络逻辑或截图之外的运行模式。
- 后续阶段：无（差距清单中其他表格条目仍按其原优先级另行立项）。
- 支持范围：沿用现有 Windows/Linux/macOS Web 与 Electron 共享前端；现代桌面/窄屏浏览器（沿用现有断点与响应式行为）；本地单用户实例现有认证/局域网模式。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 筛选模型为本地 `WhoisResultFilters { query, statuses[], sources[] }`：字段内多选 OR、字段间 AND、与搜索（域名/注册商）AND；状态/来源筛选项计数分别排除当前字段自身后计算（与项目列头筛选口径一致），无计数选项不展示但已选值始终保留可见；清除列头气泡只清当前字段并保持面板打开，窄屏分组抽屉与“清除全部”清全部列头字段+搜索且保留分页/选择语义。
  - 筛选遵循项目 `admin-console-design` 的 Excel 轻量版与反平铺硬约束：工具栏常驻仅允许轻量搜索框、窄屏单一“列筛选”入口、计数、选择快捷按钮与显示选项；不得再放状态/来源等常驻下拉排；列头漏斗、桌面锚定气泡/窄屏底部抽屉、生效 chips 与清除承担入口、状态与清除，关闭面板不占布局。
  - 筛选与搜索只缩小可见结果集合，不自动清空或改变已选集合；默认选择为空；选择键为任务内唯一域名（任务创建时已按域名去重）。
  - 表头 checkbox 仅选择/取消当前页可见行；跨页、跨筛选已选在任务/历史详情视图生命周期内保留；切换任务（任务 ID 变化）重置筛选、页码与选择。
  - 批量条摘要、主按钮数量、确认/反馈与实际请求必须一致：导出所选发送全部已选域名，重试所选仅发送已选中状态为 `failed`/`timeout` 的域名；筛选外已选项不被静默丢弃或改变，需在同屏显示数量并提供一步收窄为当前筛选结果的入口。
  - 结果表行点击打开详情抽屉的行为保持不变；点击 checkbox、搜索框、下拉、按钮不触发行打开；完整值仍通过 `title`/详情获取。
  - 结果表列显隐/顺序/列宽偏好、拖拽、键盘调宽、双击/Enter 恢复与持久化保持既有契约；新增选择列固定 44px 不参与列宽/列顺序/显示选项。
- API 不变量：
  - 重试：请求体可省略、为 `{}` 或 `{ "domains": string[] }`（1–500 个非空去重域名，每个 1–300 字符，严格校验）；省略 `domains` 时重试全部 `failed`/`timeout` 项。提供 `domains` 时，任一域不属于该任务返回 `400 VALIDATION_ERROR`；任一域存在但当前状态不是 `failed`/`timeout` 返回 `409 NO_RETRYABLE_ITEMS`（消息说明仅失败或超时可重试）且不修改任何项；全部合法时仅将对应项重置为 `queued` 并强制刷新，返回 `202 WhoisJob`；任务运行中仍返回 `409 WHOIS_JOB_RUNNING`；历史记录同步更新。
  - 导出：查询参数 `domain` 可重复（单值兼容），空项/重复项按既有重复查询参数语义归一；严格校验未知查询参数；任一 `domain` 不属于该任务返回 `400 VALIDATION_ERROR`；提供时导出按任务 `items` 原始顺序过滤出的子集（始终含表头，公式注入防护与 BOM 不变）；省略或归一为空时导出全部；任务运行中仍返回 `409 WHOIS_JOB_RUNNING`。
  - 历史详情导出路由与批量任务导出路由共用同一过滤与校验规则。
- 错误与恢复：
  - 搜索无结果/筛选无结果时显示空态与“清除筛选”，保留当前已选并在批量条中给出筛选外已选数量，可一步收窄或清除。
  - 重试/导出失败保留当前筛选、页码与已选，通过既有 toast/内联错误提示原因，可再次操作；错误响应沿用既有 `ApiError` 与错误码。
  - 任务运行中重试与导出按钮禁用并说明原因；服务端返回 `409` 作为最终保护。
- 质量目标：客户端本地筛选/分页对任务上限（`MAX_WHOIS_BATCH=500`）即时响应，无额外网络请求；结果表复用 `.data-table`、`table-layout: fixed`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnOrderDrag`、`DisplayPanel`、`TableFooter`、`TablePagination`、`TableScrollbar`、`useStickyFooterHeight`、`.col-check`、`.bulk-bar`、`.import-cell-text`、`.domain-open`/`.domain-name`、`WhoisStatusBadge`，不新增一次性表格 CSS；页面无横向溢出，表格仅在自身容器内横滚。
- 正确结果依据：
  - 项目 [前端表格设计与开发规范](../design/frontend-table-design.md)、[DESIGN.md](../../DESIGN.md) 约束与 [可复用表格组件](../../apps/web/src/components/table/README.md)。
  - [表格筛选与批量操作差距清单与方案](../design/table-filter-bulk-gap-inventory.md) 中“WHOIS 结果筛选与所选操作”P1 条目。
  - 2026-12-27 用户确认：选择“完整 P1：查找 + 选择批量”，不吸顶；随后纠正筛选器必须遵循 Excel 或 Cloudflare 标准，并选定 **Excel 轻量版**；同时要求 skills 指导写明“全部摊开的方案少用、空间利用与作用域控制容易失控”。
  - 作用域自然路径样例：在状态列头打开 Excel 值筛气泡并勾选“失败”、在来源列头筛选“未返回”等跨多页 → 点击“选择当前筛选结果（N）” → 批量条显示已选 N 条（当前筛选内 N、筛选外 0）→ 点击“重试所选（N）”时请求体 `domains` 恰为当前筛选出的失败域名集合；或点击“导出所选 CSV（N）”/气泡“导出筛选结果”→ 请求查询参数 `domain` 与导出的 CSV 数据行恰为该集合，顺序按任务原始顺序。

### 验收条件

- AC-01 [MUST]：Given 批量查询任务或历史详情的结果数超过当前每页条数，When 打开结果视图，Then 表格只渲染当前页数据，底部使用共享 `TableFooter`（含范围统计、每页条数与 `TablePagination`）并按共享吸底规则停靠；默认每页条数跟随设置 `lists.defaultPageSize`（读取失败回退 50），可选 10/20/50/100 且切换只覆盖本次视图并回第 1 页；翻页/跳页/非法输入恢复与越界夹取符合 `TablePagination` 契约；筛选、搜索、状态、来源或每页变化回第 1 页，数据变化导致当前页超界时夹取到末页；`.table-card` 使用 `overflow: clip`，宽表横向溢出时表尾顶部 `TableScrollbar` 显示并与 `.table-scroll` 双向同步，无溢出时隐藏且不占位。
- AC-02 [MUST]：Given 结果项包含排队中、查询中、已注册、未注册、无效域名、查询超时、查询失败与 RDAP/WHOIS/无来源，When 使用搜索或 Excel 列头筛选，Then 工具栏只有轻量搜索框（不含状态/来源常驻下拉）；搜索匹配域名或注册商且大小写不敏感、输入法组合期间不提前过滤、清除按钮清空并回第 1 页；状态、来列表头有独立 32px 漏斗（`aria-label`/`aria-haspopup="dialog"`/`aria-expanded`/`aria-pressed`），点击打开共享 `ColumnFilterPopover` 320×380 锚定气泡（可调宽 280–720 并持久化；搜索/原序·名称·计数选项排序/全选·反选·重复项·唯一项/说明/仅看此项/清除筛选/完成/导出计数与导出筛选结果；本表不支持排序故不显示排序条），窄屏真实视口进入 `FilterBottomSheet`/`FilterGroupTabsPanel` 底部抽屉（状态/来源页签、工具栏仅单一“列筛选”触发带已选计数）；字段内多选 OR、字段间 AND、与搜索 AND；选项计数排除当前字段自身且不显示零计数未选项、已选值保留可见；生效条件显示字段级 chips 与清除全部，无匹配时显示空态与清除筛选入口；筛选变化只缩小可见列表并回第 1 页，不清空已选或列偏好；隐藏状态/来源列时关闭对应气泡但保留筛选与 chips；清除当前字段保持面板打开，点外/Esc/完成回焦符合共享组件契约，关闭不回滚已生效选择。
- AC-03 [MUST]：Given 结果表有选择列且存在跨页筛选场景，When 勾选当前页表头 checkbox、单行 checkbox 或点击“选择当前筛选结果（N）/仅选当前筛选结果（N）”，Then 选择列为 44px 粘左且表头 checkbox 三态仅作用于当前页，行 checkbox 不触发行详情；已选跨页/跨筛选保留；批量条位于 `.table-card` 内、吸底表尾上方，显示已选总数与当前筛选内/外数量（筛选外已选时明确显示），并提供一步将已选替换为当前筛选全部结果（跨页）的入口与清除选择；确认筛选结果已全选且无筛选外已选时不再显示会取消全选的“取消当前结果”。
- AC-04 [MUST]：Given 已完成的批量查询任务中选中若干含失败/超时及非可重试项，When 按自然路径筛选并选择当前筛选结果后点击“重试所选（N）”，Then 按钮仅统计并提交选中且状态为 `failed`/`timeout` 的域名，请求 `POST /api/v1/whois/jobs/:id/retry` 请求体 `{ domains: [...] }` 与选中可重试集合完全一致；可重试数为 0 时按钮禁用并显示原因；成功后清空选择并刷新任务；任务运行中按钮禁用并说明；服务端对省略请求体仍重试全部失败/超时项，对未知域返回 `400 VALIDATION_ERROR`，对含不可重试项的请求返回 `409 NO_RETRYABLE_ITEMS` 且不修改任何项；历史详情不显示重试入口。
- AC-05 [MUST]：Given 批次任务或历史详情中已选或多筛选出部分域名，When 点击“导出所选 CSV（X）”或工具栏“导出全部 CSV”，Then 工具栏按钮仅导出全部并文案明确；导出所选发送 `GET .../export.csv?domain=...` 重复参数，请求域名集合与已选完全一致（可按任务原始顺序），响应 CSV 含表头且数据行仅包含该集合的域名，保留 UTF-8 BOM、公式注入防护与现有 CSV 列；省略或空 `domain` 导出全部；未知域返回 `400 VALIDATION_ERROR`；任务运行中导出按钮禁用并说明；导出失败保留筛选、页码与已选并提示原因。
- AC-06 [MUST]：Given 批量查询任务视图与历史详情都展示结果表，When 检查实现与文档，Then 两处共用同一结果面板/表格组件与同一筛选、分页、选择状态逻辑，复用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`useColumnOrderDrag`、`DisplayPanel`、`TableFooter`、`TablePagination`、`TableScrollbar`、`useStickyFooterHeight`、`.col-check`、`.bulk-bar`、`.th-head`/`.th-filter`、`ColumnFilterPopover`、`FilterOptionList`、`FilterOptionRow`、`FilterPopoverFooter`、`FilterExportMenu`、`FilterGroupTabsPanel`、`FilterBottomSheet`、`Chip`、`downloadFilterCountsCsv`、`summarizeFilterValues`、`WhoisStatusBadge`、`.import-cell-text` 等共享原语与单元格模板，不新增近似表格/近似筛选弹窗或私有 `.xxx-table` CSS；同步更新设计说明、`api-contract.md`、OpenAPI 快照、`frontend-table-design.md`、`DESIGN.md`、表格组件 README、设置页/README 默认每页条数适用范围与规格索引；skills 真源仅按用户要求同步反平铺/空间控制指导并单独确认提交。
- AC-07 [MUST]：Given 实现与文档完成，When 执行 `pnpm check`、`pnpm build`、`pnpm openapi:generate` 并在实际入口 `http://127.0.0.1:8765/` 加载最新构建，Then 命令退出码为 0，OpenAPI 快照与生成结果一致；在 1280 与更宽视口及窄屏走查批量查询与历史详情，验证分页/吸底表尾/代理横滚/批量条停靠、Excel 列头漏斗/锚定气泡/选项排序/批量/清除/导出计数与筛选结果/生效 chips/窄屏底部抽屉与空态、跨页选择与所选重试/导出请求体/导出内容与摘要一致、列宽/列顺序/显示选项持久化与拖拽键盘行为不回退、表头文案与漏斗及列宽把手重叠为 0、单元格子元素不越界、行详情抽屉正常、控制台与服务端日志无新增异常；保持服务运行模式与改动前一致，不执行真实注册局网络写入或破坏性操作。

### 风险与恢复边界

- 影响面：`packages/shared/src/whois.ts`、服务端 WHOIS 路由/任务管理/CSV 导出、前端 `WhoisToolPage`/`WhoisHistoryPanel`/`WhoisResultTable` 与新增共享结果面板/纯函数库、API 客户端/查询钩子、OpenAPI 快照与相关文档；总览/域名/账号/NS 等页面不涉及。
- 风险等级：L1（只读批量查询结果展示与本地筛选/选择/分页为纯前端展示变更；新增可选重试子集与导出行过滤仅作用于既有任务项且保留缺省兼容行为，不新增持久化、不修改域名主数据、不改变外部查询协议；失败可回退 UI 与路由参数，无数据库迁移）。
- 恢复边界：改动可按文件回退；重试仅重置所选失败/超时项并沿用原任务与历史记录，导出为只读流式响应；不删除任何记录、不改任务并发与设置；浏览器本地列偏好存储键保持不变。

### 设计说明

见 [注册局查询结果表规范升级设计](../design/whois-result-table-standards.md)（包含参考实现/复用清单、作用域与选择模型、API 扩展、界面交互、Mermaid 机制图、失败/恢复与验收计划）。

### 任务

- T-01：共享契约与 API 客户端/服务端支持所选重试与所选导出（可选 `domains` 请求体与重复 `domain` 查询参数、严格校验、兼容缺省行为），同步 OpenAPI 快照与 `api-contract.md`
  - AC：AC-04、AC-05、AC-07
  - 依赖：无
  - 范围：`packages/shared/src/whois.ts`、`packages/shared/src/whois.test.ts`、`apps/server/src/whois/jobs.ts`、`apps/server/src/whois/csv.ts`、`apps/server/src/routes/whois.ts`、`apps/server/test/whois-*.test.ts`、`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`docs/design/openapi.json`、`docs/design/api-contract.md`
  - 完成：shared/服务端/客户端契约测试覆盖所选重试/导出、缺省兼容与错误路径，OpenAPI 快照同步
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server exec vitest run test/whois-routes.test.ts test/whois-history-routes.test.ts test/whois-csv.test.ts test/whois-jobs.test.ts test/contract.test.ts`、`pnpm openapi:generate`
  - 证据：E1：shared 14 文件/79 项通过，服务端 WHOIS 与契约定向测试 30 项通过，全量 `pnpm test` 中 server 71 文件/520 passed + 2 skipped；`pnpm openapi:generate` 更新 `docs/design/openapi.json`，`api-contract.md` 同步 retry body 与 export `domain` 参数、错误码与缺省兼容
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现共用结果面板与表格：简单工具栏筛选、完整状态/来源、分页与共享表尾/代理横滚、选择列与批量条、一步选择当前筛选结果、批量重试/导出动作接线，并接入批量查询与历史详情
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-06、AC-07
  - 依赖：T-01
  - 范围：`apps/web/src/lib/whois-result.ts`（纯函数与状态辅助）、`apps/web/src/components/WhoisResultTable.tsx`、新增/改造共用结果面板组件 `WhoisResultPanel.tsx`、`apps/web/src/pages/WhoisToolPage.tsx`、`apps/web/src/components/WhoisHistoryPanel.tsx`、`apps/web/test/whois-result.test.ts`、`apps/web/src/lib/filter-export.ts`（`whois` 计数导出来源）、`apps/web/src/lib/table-prefs.ts`（状态/来源列宽容纳漏斗）、相关样式（仅复用现有共享 class，不新增一次性表格 CSS）
  - 完成：两处视图共用组件；Excel 轻量版筛选（列头漏斗/锚定气泡/窄屏底部抽屉/chips/清除/导出计数与筛选结果）、分页、选择、批量动作与摘要/请求一致；工具栏无常驻状态/来源下拉；既有列偏好与行详情不回退
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm typecheck`、`pnpm build`
  - 证据：E2：web 31 文件/157 项通过（新增 `apps/web/test/whois-result.test.ts` 覆盖筛选/计数/分页/选择作用域）；`pnpm typecheck` 通过；`pnpm build` 通过且首屏预算通过（372.82 kB minified / 114.70 kB gzip）；本次改动文件 Biome 0 error；批量查询与历史详情均接入 `WhoisResultPanel`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档同步与实际入口走查验收（含列宽/把手/单元格边界/表尾/代理横滚/选择批量自然路径/控制台与服务端日志），记录证据与 RTM
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-06、AC-07
  - 依赖：T-02
  - 范围：`docs/design/whois-result-table-standards.md`、`docs/design/frontend-table-design.md`、`DESIGN.md`、`apps/web/src/components/table/README.md`、`docs/design/settings-page.md`、`README.md`、`docs/specs/README.md`、`apps/web/src/pages/SettingsPage.tsx`（默认每页条数适用范围文案，如需要）
  - 完成：文档与实现一致；实际入口与测试证据满足 AC，未执行项如实记录
  - 验证：`pnpm check`、`pnpm build`、`pnpm openapi:generate`、实际入口 8765 走查与量测
  - 证据：E3：文档同步；实际入口 `http://127.0.0.1:8765/whois` 走查通过（临时历史任务 `a07334e8-df94-4034-a90d-1c770cf8857f`、`61bcd6f3-63d2-4137-8a4d-000d20b6d947`、`06d67ee5-2370-4398-bd1a-3393cb3c9bf6` 走查后均已删除）：分页/共享表尾/代理横滚（12 条每页 10 第 2 页 2 条、切 20 回第 1 页 12 条）、列头漏斗/气泡/选项排序/清除/导出计数 CSV（`value,count` 已注册 1/无效域名 25）与筛选结果导出（请求 `domain` 重复参数、CSV 25 行仅含筛选结果）/chips/清除全部/空态、跨页选择（当前页全选 10 后跨页筛选 3 条显示“当前筛选内 3、筛选外 9”，一步收窄为 3/0）、表头 32px 漏斗与文案及列宽把手重叠 0（默认 112/100、最小 104/92 下表头不溢出、单元格子元素越界 0）、列宽 Home/Enter 恢复与持久化、窄屏 390“列筛选”底部抽屉（状态/来源页签、44px 行、底栏在抽屉内、关闭回焦触发按钮）、显示选项开合与回焦、行详情抽屉正常；`node scripts/ops.mjs status --json` 为 `running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`；重试所选按钮因临时任务无失败/超时项未在界面点击，其作用域计算与请求体由前端单测及服务端测试覆盖；`pnpm check` 的 typecheck 与测试通过，Biome 仅因既有未跟踪用户文件 `prototype/filter-popover-draft.html` 8 个错误失败（本次改动文件 Biome 0 error）；服务端日志无应用异常，实际入口重载后控制台 0 错误
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 项目表格规范与用户确认范围 | `WhoisResultPanel`、`TableFooter`/`TablePagination`/`TableScrollbar` | test/manual | E2：`whois-result.test.ts` 覆盖分页切片/夹取/每页覆盖；E3：实际入口 12 条结果每页 10 显示第 2 页 2 条、切 20 回第 1 页 12 条，共享表尾/代理横滚可见与同步 | VERIFIED |
| AC-02 | 差距清单 P1、本 spec 筛选矩阵 | `WhoisResultPanel`、`WhoisResultTable`、`lib/whois-result.ts` | test/manual | E2：多选筛选/分面计数/chips 相关纯函数测试通过；E3：1280 状态/来源列头漏斗与 320×380 气泡（排序/全选/清除/导出计数与筛选结果）、搜索、chips/清除全部、空态、窄屏 390 分组底部抽屉与回焦均通过，工具栏无状态/来源下拉 | VERIFIED |
| AC-03 | 项目筛选选择门禁、本 spec 作用域样例 | `WhoisResultPanel`/`WhoisResultTable.tsx` | test/manual | E2：选择替换/筛选内外/可重试集合纯函数测试；E3：当前页全选 10 条跨页保留，筛选 3 条时批量条显示“已选 12 条（当前筛选内 3 条、筛选外 9 条）”，一步“仅选当前筛选结果（3）”后为 3/0 且已全选不显示取消当前结果 | VERIFIED |
| AC-04 | 用户自然路径、API 兼容约束 | 服务端 retry、`lib/whois-result.ts`、批量视图 | test/manual | E1：服务端 `whois-jobs.test.ts`/`whois-routes.test.ts` 覆盖子集重试、未知域 400、不可重试 409 且不修改、缺省重试全部与运行中 409；E2：`retryableWhoisSelectedDomains` 单测；界面“重试所选”按钮因临时任务无失败/超时项未点击实测，按筛选选择与禁用文案逻辑复用同面板已验证 | VERIFIED（界面点击未实测，逻辑与服务端已测） |
| AC-05 | 用户自然路径、API 导出约束 | 服务端导出路由/CSV、批量与历史视图 | test/manual | E1：导出子集顺序/全部兼容/未知域 400/运行中 409 与 CSV BOM/公式防护测试通过；E3：实际入口筛选 25 条无效域名后导出筛选结果，请求带 25 个 `domain` 参数且下载 CSV 数据行 25 条仅含该集合、含表头；导出计数 CSV 为 `value,count` 已注册 1/无效域名 25 | VERIFIED |
| AC-06 | 表格规范强制复用清单 | 前端组件与文档 | manual/grep | E2/E3：两处视图共用 `WhoisResultPanel` 与 `WhoisResultTable`，复用共享表格/筛选/分页/批量条原语，无新增 `.xxx-table` 或近似筛选弹窗；文档同步清单见变更记录 | VERIFIED |
| AC-07 | 交付门禁与验收清单 | 全仓库 | test/build/manual | E1–E3：`pnpm test` 全通过、`pnpm build` 通过首屏预算、`pnpm openapi:generate` 快照一致、typecheck 通过、本次改动文件 Biome 0 error；全仓 `pnpm check` 的 Biome 仅被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 8 个错误阻塞；实际入口 8765 走查通过，`ops status` 保持 `lan`/`0.0.0.0:8765`/`password` 且 `buildChanged=false`；重试所选界面点击未实测（见 AC-04） | PASS（全仓 lint 受既有未跟踪文件阻塞，详见证据） |

### 规格变更记录

- 2026-12-27：新建 Draft 规格，记录用户确认的范围（完整 P1：查找 + 选择批量）与形态（简单工具栏，不吸顶）。
- 2026-12-27：用户纠正筛选器必须遵循 Excel 或 Cloudflare 标准，选定 Excel 轻量版并补充 skills 反平铺/空间控制指导。撤回原简单工具栏状态/来源下拉方案；AC-02、AC-06、AC-07、T-02/T-03 与设计说明同步修订为共享列头值筛/窄屏底部抽屉/chips/清除/导出；旧实现验收证据不适用。
- 2026-12-27：T-01..T-03 完成，shared/server/web 测试、`pnpm build`、OpenAPI 生成、改动文件 Biome 与实际入口 8765 走查通过；全仓 `pnpm check` 的 lint 仅被既有未跟踪用户文件 `prototype/filter-popover-draft.html` 阻塞；重试所选界面点击因临时任务无失败/超时项未实测，已由前端单测与服务端测试覆盖；状态更新为 Implemented。同日用户验收通过，随后提交并同步。
- 2026-12-31：结果表保留表尾 `scrollbar` 槽位的代理横向滚动条并隐藏 `.whois-result-card .table-scroll` 原生横滚条：短表只保留一条滚动条，长表滚动时滚动条随吸底表尾常驻不被底栏遮挡；`TableScrollbar` 改为自定义指针滑块（无嵌套原生滚动容器、rAF 同步）以消除拖动滞后；详见 [表格吸底横向滚动条设计](../design/table-sticky-horizontal-scrollbar.md)。
- 2026-12-31：结果表接入表格独立滚动视口（`TableOverlayScrollbars`），滚动条槽对齐 WPS 参考（16px 白底细边槽 + 步进箭头 + 6px 圆角滑块）并避让冻结常驻区域：纵向从表头下缘开始，横向左起粘左选择列右缘、右至粘右操作列左缘（结果表无操作列时到滚动区右缘）。
