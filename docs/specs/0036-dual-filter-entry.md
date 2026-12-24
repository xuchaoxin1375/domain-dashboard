## SPEC-0036 域名列表双筛选入口与可复用筛选原语

- 状态：Implemented（2026-12-24 用户确认规格；T-01..T-05 实现、隔离验证、生产 8765 同模式重启与用户验收均通过）
- 日期：2026-12-24
- 关联：[设计说明（域名列表双筛选入口与可复用筛选原语设计）](../design/dual-filter-entry.md)、[域名列表列头多选筛选设计](../design/domain-column-filters.md)、[域名筛选器固定外框与图标化操作布局设计](../design/filter-popover-fixed-frame.md)、[账号页 Cloudflare 风格条件筛选设计](../design/account-cloudflare-filters.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[API 契约](../design/api-contract.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：在域名列表实现高标准双筛选入口：保留现有 Excel 轻量版列头值筛作为普通标准默认层，增加 Cloudflare 完整版工具栏条件筛选层，两层按 AND 组合并共享统一生效摘要、清除路径与 URL/API 契约；同时抽出可复用的通用条件模型、面板、chips、列头值筛与分组面板原语。
- 用户/角色：在桌面与窄屏浏览器管理多家注册商域名的本地管理员；需要在宽表中对可见列（尤其前几列）即时按值筛选，又能从工具栏纵向下拉看到全部可用过滤字段并串联多条件。
- 成功结果：
  - 域名页桌面工具栏有“条件筛选”入口（计数徽标），锚定 560px 三段式面板支持字段/操作符/值条件行、草稿/应用分离、AND/OR、最多 5 条至少 1 行、chips 编辑/移除/清除、键盘与焦点契约。
  - 域名页原有列头漏斗/窄屏字段页签筛选保持即时生效与既有视觉/键位/宽度持久化；两层同时生效时结果为两层 AND 交集，统一 chips 展示并区分来源，同字段重叠有可见说明；各层清除与顶部清除全部范围清晰。
  - URL 刷新/分享可还原两层；`GET /api/v1/domains`、`/domains/facets`、`/stats/summary` 与域名导出均按同一两层语义执行，非法 `condition`/`match` 返回 `400 VALIDATION_ERROR`，OpenAPI 契约同步。
  - 通用条件模型与 React 组件同时服务账号页（仅 CF 完整版）与域名页（双入口）；账号页现有 CF 筛选行为与 URL/导出不回退；skills 预设普通 Excel 默认、双入口高标准、仅 CF 三档套餐及组件验收包。

### 范围

- 包含：
  - `packages/shared/src/filter-conditions.ts` 通用条件类型/解析/校验/规范化/摘要/查询值/匹配核心；`account-filters.ts` 迁移到通用核心并保持导出兼容；`domain-filter-conditions.ts` 域名 6 字段配置/URL 解析/匹配；`schemas.ts` 的 `domainFilterQuerySchema`（及 list/export 衍生 schema）增加严格 `condition`/`match`。
  - `apps/server/src/domains/query.ts` 将条件层编译进 `domainWhere` 并用于列表/分面/统计/导出；沿用 `getDomainFacets` 排除当前 Excel 字段的规则并始终保留条件层；服务端与 shared 测试、OpenAPI 生成/契约文档。
  - `apps/web`：通用化 `FilterConditionsPanel`、`FilterConditionChips`、`ColumnFilterPopover`、`FilterPopoverFooter`，将 `DomainFilterPanel` 泛化为可复用分组面板；`AccountsPage` 迁移到通用原语但保持 CF-only 行为；`DomainsPage` 接入双入口（工具栏条件按钮/条件面板/草稿应用/条件 chips/统一摘要/层重叠说明/互斥打开/焦点/响应式/导出与本地匹配携带条件层）；`domain-filters.ts` URL 读参数与参数更新/客户端匹配/重叠辅助；样式仅扩展现有共享类。
  - `apps/web/src/components/table/README.md`、`DESIGN.md`、`docs/design/frontend-table-design.md`、`README.md` 文档索引、`docs/design/api-contract.md`、`docs/design/openapi.json`、相关设计文档与 `docs/specs/README.md`。
  - skills `admin-console-design`：新增 `references/filter-presets.md`（三档套餐、组件映射、URL/API 与验收清单），更新 `SKILL.md`、`table-operation-styles.md`、`cloudflare-filter.md`、`filter-option-popover.md`、表格相关 references 与 `README.md` 索引（按 `skill-authoring-sync` 展示 diff、经确认后单独提交推送）。
- 不包含：
  - 不给账号页增加 Excel 列头筛选；不改变账号页 CF 字段/操作符/UI/URL/导出语义。
  - 不新增域名可选列属性条件（`autoRenew`、`locked`、`privacy`、`nameservers`、`lastSync`、TLD 等）、不新增分面字段/接口或数据库迁移。
  - 不实现 Excel 完整版的颜色/条件格式/重复项/唯一项/协作；不改造其他普通表的内联下拉/状态页签；不调整域名表列宽/列序/排序/分页/选择/批量/吸底滚动条/右键菜单/详情抽屉/导出列与文件名。
  - 不改变认证、运行模式、端口、Mock 策略；不修改或回退并行 Wix 域名资产改动。
- 支持范围：项目现有桌面与移动 Chromium 浏览器验收（Windows PowerShell 运行门禁）；本地单用户控制台；隔离实例与生产 `8765` 验收按项目常驻服务规则执行。

### 约束与正确结果依据

- 分层语义：总结果 = 搜索 `q` AND Excel 列头层（字段 `status`/`accountDisplayStatus`/`provider`/`accountId`，字段内 OR、字段间 AND，即时生效）AND Cloudflare 条件层（`match` 默认 `all`，≥2 条有效条件可选 `any`；≤1 条归一化为 `all`）AND 视图/兼容条件（`attention`、`bucket`、`expiry`）AND “仅看已选”本地过滤（若启用）。同字段两层同时存在时取交集，不隐式覆盖或删除任一层。
- 域名 CF 字段集：`domain` 文本（contains/equals/startsWith/endsWith，忽略大小写匹配 `name` 或 `unicodeName`，去首尾空白、最长 200）、`status` 枚举 equals（`NORMALIZED_STATUSES`）、`accountStatus` 枚举 equals（`DOMAIN_ACCOUNT_DISPLAY_STATUSES`，与账号显示状态口径一致）、`provider` 枚举 equals（`PROVIDERS`）、`account` 动态枚举 equals（账号 ID 非空 ≤80；选项显示账号标签；允许 URL/API 中不在当前列表的 ID，未知 ID 匹配 0 条）、`expiry` 枚举 equals（`DOMAIN_EXPIRY_FILTERS`，沿用时间窗口口径）。切换字段重置默认操作符并清空值；枚举必须显式选择；默认最多 5 条至少保留 1 行；无有效条件 Apply 禁用并显示原因。
- 草稿与生效：打开条件面板从生效状态深拷贝（无生效条件给一行空白行）；修改字段/操作符/值/行/匹配方式只改草稿；Apply 或文本输入非 composition Enter 才规范化写 URL、`page=1`、关闭并回焦；关闭按钮/Esc/点外丢弃草稿；Esc/关闭/Apply 回焦触发按钮，点外不抢焦点；chips 文本编辑打开面板聚焦对应行、独立 × 立即移除并 `page=1`；条件面板 `清除全部` 只清条件层并保持打开、保留 Excel 层/搜索；Excel 单字段/分组清除保留条件层；顶部统一清除全部清搜索、两层与视图/分类等并重置 `page=1`（保留 `pageSize`）。
- URL 契约：保留 `q`、重复 `provider`/`accountId`/`accountDisplayStatus`/`status`/`expiry`、`attention`/`bucket`/`sort`/`order`/`page`/`pageSize`；新增重复 `condition=field:operator:value`（前两个冒号切分，值去首尾空白、内部冒号保留）与可选 `match=any`（仅 `any` 且有效条件 ≥2 时写入，`all` 省略）。客户端读取忽略非法/空/未知/超长/超 5 条条件；两层写入互不删除对方参数；刷新/分享/返回可还原；非法客户端参数不白屏。
- API 契约：`domainFilterQuerySchema`/`domainListQuerySchema`/`exportQuerySchema` 接受合法 `condition`（≤5，标准字段/操作符/值，trim 后非空，长度/枚举/动态账号 ID 规则）与 `match`（`all`/`any`）；非法格式/字段/操作符/值/空值/超长/超 5 条/非法 `match` 返回 `400 VALIDATION_ERROR`。列表、分面、统计、筛选范围导出共用两层 AND；分面计数仅排除当前 Excel 分面字段的自身选择，条件层始终参与；导出与页面匹配/排序一致；OpenAPI 快照与契约文档同步。客户端“仅看已选”使用共享匹配语义，与服务端一致。
- 可复用组件契约：通用条件模型无业务页面耦合；`FilterConditionsPanel`/`FilterConditionChips` 通过字段配置与回调供账号/域名使用，保留 560px 三段式、两行窄屏条件行、焦点/关闭/composition 契约；`ColumnFilterPopover`/`FilterPopoverFooter` 泛化宽度配置、文案、可选导出与重叠说明，域名保持现有存储键与行为；`DomainFilterPanel` 泛化为可复用分组面板但域名配置/宽度持久化/页签键位/底栏不变；`FilterOptionList`/`FilterOptionRow` 保持现有关键盘/悬停/触屏/reduced-motion 行为；不新增近似表格/单元格/一次性样式。
- 入口与响应式：桌面 >800px 条件按钮 36px 高、带图标/文字/计数徽标与 `aria-haspopup="dialog"`/`aria-expanded`/`aria-controls`；列头漏斗 32px 命中区与排序/帮助/列宽把手独立；≤800px 卡片工具栏同时可达“条件筛选”与“列筛选”（带计数），互斥打开并各自回焦；390/320 无页面横向溢出，条件面板条件行按 ≤640px 两行网格、底栏可换行；分组面板保留字段页签/键位/宽度配置；长值 chips 省略且保留 title/可访问名。
- 正确结果依据：用户确认的方案（双入口落点：域名页；状态：分层 AND + 统一摘要；skills 三档套餐）、现有 `admin-console-design` 的 Cloudflare 完整版与 Excel 轻量版标准/并存规则、现有 SPEC-0028/0030/0031/0034 行为与域名列筛选验收基线、现有项目表格与常驻服务门禁。
- 质量目标：`pnpm typecheck`、全量 `pnpm test`、目标文件 Biome、`pnpm build`（首屏预算）、`pnpm openapi:generate`/契约校验通过；`pnpm check` 若仍有既有未跟踪原型 lint 阻塞则如实记录并保持用户文件不动；隔离浏览器走查通过；skills `check-links.py`/`link-skills.ps1 -VerifyOnly` 通过（`check-skills.py --strict` 若被其他并发未提交 WARN 阻断则如实记录）。

### 验收条件

- AC-01 [MUST] Given 通用条件核心与账号回归：When 运行 shared/web 单测并按账号页旧/新链接操作，Then 账号页 CF 字段、操作符、草稿/应用、chips、URL `condition`/`match`、旧单值兼容、导出严格校验与界面行为均与 SPEC-0034 一致；通用核心被账号与域名配置复用。域名解析/校验覆盖合法/空/未知字段/未知操作符/非法枚举/超长/超 5 条/动态账号 ID/冒号值/`match` 归一化。
- AC-02 [MUST] Given 桌面域名页：When 点击工具栏“条件筛选”（徽标显示生效条件数、`aria-haspopup/expanded/controls`）并使用 6 个字段条件行，Then 面板锚定触发按钮、560px、三段式固定标题/唯一滚动条件区/固定底栏、带 AND/OR（≥2 行）、字段联动重置操作符与值、枚举显式选择、最多 5 行至少 1 行、无效时 Apply 禁用并显示原因；草稿修改不改 URL/chips/结果；Apply/非 composition Enter 写 `condition`/`match`、`page=1`、关闭回焦；关闭/Esc/点外丢弃草稿，Esc/关闭/Apply 回焦、点外不抢焦点；重新打开从生效状态重建。
- AC-03 [MUST] Given 域名页已有生效条件或无生效条件：When 点击条件 chip 文本、chip ×、面板清除全部、列头/分组筛选勾选/清除/仅看此项、顶部清除全部或空态清除，Then 编辑聚焦对应行；移除/清除范围与页码符合契约；条件层与 Excel 层互不删除对方参数；chips 统一展示两层并显示匹配方式（≥2 条），计数、结果与 URL 一致；同字段两层重叠时结果取交集并显示可见说明；刷新/分享链接恢复两层；非法客户端条件被忽略并保持其余合法参数。
- AC-04 [MUST] Given 域名页桌面与窄屏双入口：When 在 ≤800px 卡片工具栏打开“条件筛选”或“列筛选”，Then 两入口均可发现、可聚焦、带计数并互斥打开，关闭回焦各自触发；条件面板在 393/320 视口完整可见、条件行两行布局与底栏换行且无页面横向溢出；列头/分组面板保留原有 380px 固定高度、宽度调整/持久化、字段页签/方向键、`FilterOptionList` 搜索/全选/反选/仅看此项/悬停推开计数/reduced-motion/触屏行为；表头排序/帮助/漏斗/列宽把手命中区不重叠。
- AC-05 [MUST] Given 域名查询 URL/API：When `readDomainFilters`、`domainFilterQuerySchema`/`domainListQuerySchema`/`exportQuerySchema` 解析两层参数，Then 合法重复列参数与 `condition`/`match` 往返稳定、≤1 条条件归一 `all`、`match=all` 可省略；API 对非法 `condition`/`match` 返回 `400 VALIDATION_ERROR`；OpenAPI 快照/契约文档包含新参数与严格校验描述；旧 `expiry`/列参数语义不变。
- AC-06 [MUST] Given 域名列表、分面、统计与筛选导出：When 同时设置 Excel 列头层与 Cloudflare 条件层（含同字段交集、文本操作符、域名/Unicode、动态账号、到期窗口、AND/OR 组合及 `q`/分类/忽略认证失败口径），Then 服务端返回、分面计数、统计与导出结果按两层 AND 一致；`/domains/facets` 仅排除当前 Excel 分面字段自身选择并始终保留条件层；筛选范围导出与页面结果一致；按已选 ID 导出语义不变；客户端“仅看已选”本地匹配与服务端一致，失败/重试保留两层条件。
- AC-07 [MUST] Given 可复用组件与文档：When 检查 `FilterConditionsPanel`/`FilterConditionChips`/`ColumnFilterPopover`/`FilterPopoverFooter`/分组面板/共享条件模块与账号/域名页面接线，Then 组件为配置/受控接口、无页面/域名硬编码（域名存储键/文案/导出由页面配置），账号与域名复用同一条件原语与样式；`apps/web/src/components/table/README.md` 记录通用组件契约、三档套餐实现映射与使用示例；`DESIGN.md`、`docs/design/frontend-table-design.md`、域名/账号/锚定面板相关设计文档与 README 索引同步。
- AC-08 [MUST] Given skills 真源：When 检查 `admin-console-design`，Then 新增 `references/filter-presets.md` 预设普通 Excel 默认、双入口高标准、仅 CF 三档套餐及共享组件映射/URL/API/验收清单；`SKILL.md`/表格操作风格/Cloudflare/列头值筛选/标准索引/README 索引语义一致且不再出现“禁止同表两风格共存”的矛盾表述；`check-links.py` 与 `link-skills.ps1 -VerifyOnly` 通过（若 `check-skills.py --strict` 被其他并发改动阻断则如实记录）；skills diff 经用户确认后单独提交推送，不混入项目提交。
- AC-09 [MUST] Given 实现与验证完成：When 运行 `pnpm typecheck`、全量 `pnpm test`、目标文件 Biome、`pnpm build`（含首屏预算）、`pnpm openapi:generate` 与隔离实例桌面/窄屏/旧链接/导出/账号回归走查，Then 通过并记录证据路径（仓库外证据目录，不提交）；无控制台/服务端异常，不回归域名表列宽/列序/排序/分页/选择/批量/吸底滚动条/右键菜单/详情抽屉/导出格式；`pnpm check` 结果如实记录；与用户确认后按原模式重启生产 `8765`（`lan + password`、`0.0.0.0:8765`、隐藏窗口、`buildChanged=false`）并复核；保留并行 Wix 改动；用户验收通过后提交项目改动。

### 风险与恢复边界

- 影响面：`packages/shared` 条件核心/账号/域名/schema；`apps/server` 域查询/分面/导出/测试/OpenAPI；`apps/web` 共享筛选组件、账号页、域名页、API/URL 适配、样式、单测；项目文档与 skills `admin-console-design`。
- 风险等级：L2（跨共享数据契约、URL/查询/导出 API、两个主页面与主要筛选交互；通过共享纯函数测试、schema/导出测试、隔离浏览器桌面/窄屏走查与账号回归收敛）。
- 恢复边界：无数据库迁移/无数据写入/无外部 API；回退新增通用核心/域名条件字段/schema/server hunk/UI 与文档改动即可恢复原单层域名筛选，旧 URL/导出仍兼容；并行 Wix 改动不属于本次恢复/回退范围。
- 并行改动保护：当前工作区存在 Wix 域名资产并行修改；涉及共享文件只做定点增量编辑，提交前仅暂存本次 hunk，不清空/不覆盖/不回退其他改动。

### 设计说明

参考实现/复用清单、字段与分层语义、URL/API 契约、通用组件设计、机制图、关键决策、失败回滚与验证计划见 [域名列表双筛选入口与可复用筛选原语设计](../design/dual-filter-entry.md)。T-01/T-02/T-03/T-04/T-05 均待用户确认本规格与设计后开始实现。

### 任务

- T-01：共享通用条件核心、域名条件配置与账号迁移（AC-01）。
  - 依赖：无。
  - 范围：`packages/shared/src/filter-conditions.ts`、`account-filters.ts`、`domain-filter-conditions.ts`、`schemas.ts`、`index.ts`、对应 shared 测试；不改变账号 URL/导出语义。
  - 完成：通用类型/校验/规范化/摘要/查询值/匹配与域名 6 字段配置可用；账号测试与新增域名/通用测试通过。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm typecheck`。
  - 证据：shared 13 文件/65 项通过（含通用核心、域名条件模型与 schema 严格校验）；账号原有 56 项回归保持通过；`pnpm typecheck` 通过。
  - 状态：VERIFIED
- T-02：服务端域名两层筛选、分面/导出/OpenAPI 契约（AC-05、AC-06）。
  - 依赖：T-01。
  - 范围：`apps/server/src/domains/query.ts`、`apps/server/src/routes` 相关 schema 接线/导出、server 测试、`docs/design/api-contract.md`、`docs/design/openapi.json`、OpenAPI 生成；保留并行 Wix hunk。
  - 完成：列表/分面/统计/导出按两层 AND，非法条件 400，分面排除规则正确，OpenAPI 与单测通过。
  - 验证：server 测试、shared schema 测试、`pnpm openapi:generate`、契约校验。
  - 证据：server 62 文件/464 passed + 2 skipped；`domain-filters.test.ts` 8 项覆盖条件层字段/AND-OR/同字段交集/分面排除与导出；OpenAPI 快照新增 5 个端点 `condition`/`match` 参数（120 行）并同步 `api-contract.md`；隔离 API 非法条件/`match` 返回 400，列表/分面/CSV 导出一致。
  - 状态：VERIFIED
- T-03：通用筛选 React 原语与账号页回归迁移（AC-01、AC-07）。
  - 依赖：T-01。
  - 范围：`apps/web/src/components/table/FilterConditionsPanel.tsx`、`FilterConditionChips.tsx`、`ColumnFilterPopover.tsx`、`FilterPopoverFooter.tsx`、分组面板替换 `DomainFilterPanel`、`apps/web/src/lib/filter-conditions.ts`、`AccountsPage.tsx`、`account-filters.ts`、账号/组件测试、共享样式最小扩展、表格组件 README。
  - 完成：通用组件配置化；账号页 CF 行为/视觉/URL/导出无回退；Excel 气泡/底栏/分组面板可复用且域名能力保留。
  - 验证：web 单测、账号隔离回归走查、`pnpm typecheck`。
  - 证据：web 24 文件/107 项通过；账号页通用面板打开/Esc 回焦/旧深链 chips 走查通过；通用组件说明已写入 `apps/web/src/components/table/README.md`，`DESIGN.md` 与表格规范同步；`pnpm typecheck` 通过。
  - 状态：VERIFIED
- T-04：域名页双入口接线、统一摘要与响应式/无障碍（AC-02、AC-03、AC-04、AC-06）。
  - 依赖：T-01、T-02、T-03。
  - 范围：`apps/web/src/lib/domain-filters.ts`、新增/合并域名筛选配置、`apps/web/src/pages/DomainsPage.tsx`、`DomainTable.tsx`（仅必要 UI 接线，保留并行改动）、`styles.css`、web 单测/隔离浏览器走查。
  - 完成：域名桌面板与窄屏双入口、草稿/应用、统一 chips/重叠说明/清除范围、URL/导出/仅看已选两层一致、表头命中区与表格协议不回归。
  - 验证：web/shared 测试、`pnpm build`、隔离实例桌面 1280 与 393/320 走查、导出/分面检查。
  - 证据：隔离浏览器走查 `dual-filter-results.json` 45/45 通过（含桌面 1280、393×852、320×720、双入口、草稿/Esc/Enter、OR/AND、同字段交集与空结果、重叠说明、清除范围、深链与非法参数、API 400、列表/分面/CSV 导出、账号回归、控制台 0 错误）；截图 `dual-desktop-panel.png`、`dual-desktop-chips.png`、`dual-mobile-393-panel.png`、`dual-mobile-393-column-panel.png`、`dual-mobile-320-panel.png`；`pnpm build` 首屏预算 371.16 kB / 114.29 kB gzip。
  - 状态：VERIFIED
- T-05：文档、skills 三档套餐、门禁与生产验收（AC-07、AC-08、AC-09）。
  - 依赖：T-01、T-02、T-03、T-04。
  - 范围：项目文档、`docs/specs/README.md`、skills `admin-console-design` 真源、隔离/生产验证、最终证据与提交。
  - 完成：全部文档/OpenAPI/组件说明同步；skills 三档套餐与索引完成并展示 diff 后提交推送；`pnpm check`/typecheck/test/biome/build/OpenAPI/隔离/生产入口（经用户确认重启）通过并记录；用户验收通过后提交项目改动。
  - 验证：上述全部门禁、`node scripts/ops.mjs status --json`、实际入口走查、skills 链接/校验脚本。
  - 证据：`pnpm typecheck`、全量 `pnpm test`、`pnpm build`、`pnpm openapi:generate` 与目标文件 Biome 通过；`pnpm check` 在 lint 阶段因既有/并行 `prototype/context-menu.html`、`prototype/styles.css`、`apps/server/src/services/seed.ts:21` 的 8 条错误失败（本次改动文件通过）；skills 套餐提交 `e526588` 已推送 github/gitee（`check-links.py` 1671 链接通过、`link-skills.ps1 -Harness opencode -VerifyOnly` 通过；`check-skills.py --strict` 仍被其他并发 `scripting-best-practices` WARN 阻断）；生产 8765 重启 PID 46588/隐藏窗口、`buildChanged=false`、`webBuildId=my1b8xa4-by7qdyig`，实际入口 `/domains` 最新资源与登录页控制台 0 错误；用户 2026-12-24 验收通过。
  - 状态：VERIFIED

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认通用可复用组件 + SPEC-0034 账号契约 | T-01/T-03 shared 通用核心、账号/域名配置、web 原语 | shared/web 单测 + 账号回归 | shared 65 项、web 107 项；账号隔离回归与旧深链通过 | VERIFIED |
| AC-02 | CF 完整版标准 + 域名 6 字段确认 | T-01/T-03/T-04 通用条件面板与 DomainsPage | web 单测 + 隔离桌面走查 | `dual-filter-results.json` 面板 560px/6 字段/草稿应用/Esc/回焦/字段联动/AND-OR 项通过；`dual-desktop-panel.png` | VERIFIED |
| AC-03 | 用户确认分层 AND + 统一摘要 | T-02/T-03/T-04 chips/URL/重叠说明 | web 单测 + 隔离交互/链接走查 | `dual-filter-results.json` OR 应用、交集/空结果、重叠说明、各层清除、统一 chips、深链与非法参数项通过 | VERIFIED |
| AC-04 | 现有锚定气泡/响应式/无障碍门禁 | T-03/T-04 通用面板/分组面板/DomainsPage 样式 | 隔离 1280/393/320 走查 | 393/320 双入口、两行条件网格、分组面板 4 页签/380px、无页面横向溢出、回焦通过；截图 `dual-mobile-393-panel.png`、`dual-mobile-393-column-panel.png`、`dual-mobile-320-panel.png` | VERIFIED |
| AC-05 | 用户确认 URL/API 双层契约 + 现有导出严格校验 | T-01/T-02 schema/解析/OpenAPI | shared/server 单测 + OpenAPI 生成 | shared schema 严格校验、server 464 passed；OpenAPI 120 行新增参数；隔离 API 非法条件/match 返回 400 | VERIFIED |
| AC-06 | 分层 AND + 现有分面/导出/客户端匹配契约 | T-02/T-04 server query/facets/export 与 web 接线 | server 测试 + web 单测 + 隔离导出/分面走查 | server 域条件/分面单测；隔离列表/分面/CSV 导出/客户端匹配与 API 一致；facets 请求携带 condition 项通过 | VERIFIED |
| AC-07 | 用户确认可复用组件落实 + 项目文档门禁 | T-03 共享组件/README/DESIGN/表格规范 | 代码检查 + 文档审查 | 通用组件/README/DESIGN/表格设计规范与相关设计文档同步；`components/table/README.md` 记录组件契约与三档套餐；文档相对链接检查 0 缺失 | VERIFIED |
| AC-08 | 用户确认 skills 三档套餐 + skill-authoring-sync | T-05 skills 真源修改与提交 | 脚本校验 + diff 确认 + 远端核对 | skills 提交 `e526588` 推送 github/gitee；`check-links.py` 1671 通过、`link-skills.ps1 -VerifyOnly` 通过；`check-skills.py --strict` 只受其他并发 `scripting-best-practices` WARN 阻断 | VERIFIED |
| AC-09 | 项目交付门禁与常驻服务保护规则 | T-05 全门禁/隔离/生产/文档 | typecheck/test/biome/build/OpenAPI/浏览器/ops/用户验收 | typecheck/test/build/OpenAPI/biome 与隔离 45/45 通过；`pnpm check` 仅 lint 受既有/并行文件阻塞；生产 8765 重启 PID 46588 隐藏窗口、`buildChanged=false`、`webBuildId=my1b8xa4-by7qdyig`、入口控制台 0 错误；用户验收通过 | VERIFIED |

### 验证证据

- 仓库外证据目录：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-dual-filter-evidence/`，包含 `dual-filter-results.json`（45/45）、`verify-final.log`、`dual-desktop-panel.png`、`dual-desktop-chips.png`、`dual-mobile-393-panel.png`、`dual-mobile-393-column-panel.png`、`dual-mobile-320-panel.png`、`prod-entry-probe.json`、`prod-entry-current.png`、`pnpm-check-final.log`；不提交入库。
- 自动化：`pnpm typecheck`、全量 `pnpm test`（shared 65、server 464 passed + 2 skipped、desktop 21、web 107、ops 30、windows 5、electron 6）、`pnpm build`（首屏预算 371.16 kB / 114.29 kB gzip）、`pnpm openapi:generate`、目标文件 Biome 通过；`pnpm check` 在 lint 阶段因既有/并行 `prototype/context-menu.html`、`prototype/styles.css`、`apps/server/src/services/seed.ts:21` 的 8 条错误退出 1（本次改动文件未报错）。
- 隔离实例：`127.0.0.1:8799` + 独立数据目录走查 45/45 通过，覆盖桌面 1280、393×852、320×720、双入口、草稿/应用/关闭/焦点、OR/AND、同字段交集/空结果/重叠说明、各层清除、统一 chips、深链/非法参数、API 400、列表/分面/CSV 导出与账号页回归，控制台与页面错误 0；隔离进程已停止，生产数据库未修改。
- 生产：经用户确认按原模式重启 `http://127.0.0.1:8765/`（PID 46588、隐藏窗口 `MainWindowHandle=0`、`lan + password`、`0.0.0.0:8765`、`buildChanged=false`、`webBuildId=my1b8xa4-by7qdyig`）；实际入口 `/domains` 加载最新资源并显示登录页，控制台 0 错误；用户于 2026-12-24 验收通过。
- skills：`admin-console-design` 新增 `filter-presets.md` 并同步引用/索引，单独提交 `e526588` 并推送 github/gitee；其它并发未提交改动保留不动。

### 规格变更记录

- 2026-12-24：新建 SPEC-0036，记录用户确认的域名页双入口、分层 AND + 统一摘要、可复用组件与三档 skills 标准套餐范围；状态 Draft，待用户确认设计与规格后开始实现。
- 2026-12-24：用户确认设计与规格后开始实现；完成 T-01..T-05、隔离 45/45 走查、文档/skills 同步与生产 8765 同模式重启，用户验收通过；更新状态为 Implemented。
