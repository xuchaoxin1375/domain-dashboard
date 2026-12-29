# 域名列表双筛选入口与可复用筛选原语设计

- 状态：Implemented（2026-12-24 用户确认设计与规格；T-01..T-05 实现、隔离 45/45 走查、生产 8765 同模式重启加载最新构建与用户验收均通过；2026-12-24 按 [SPEC-0038](../specs/0038-account-dual-filter-entry.md) 将账号页也升级为双入口高标准，复用本页抽出的筛选原语并在账号页落地列头/分组层，详见 [账号列表双筛选入口设计](account-dual-filter-entry.md)）；2026-12-24 后续按 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) 对齐原型：桌面列头气泡增加可排序列升序/降序条、搜索+原序/名称/计数选项排序、重复项/唯一项与说明浮层、导出菜单（计数 CSV/筛选结果）；窄屏改为原生 `<dialog>` 模态底部抽屉、字段页签、左滑“仅看此项”及 Tab 聚焦等价入口，不再使用锚定分组面板与窄屏宽度持久化。
- 日期：2026-12-24
- 关联：[域名列表列头多选筛选设计](domain-column-filters.md)、[域名筛选器统一搜索与全选/反选设计](domain-filter-search-bulk.md)、[域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md)、[账号页 Cloudflare 风格条件筛选设计](account-cloudflare-filters.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[表格组件说明](../../apps/web/src/components/table/README.md)、[API 契约](api-contract.md)、[SPEC-0036](../specs/0036-dual-filter-entry.md)
- 标准套餐：skills `admin-console-design` 新增 `references/filter-presets.md`，预设三档套餐：普通标准（默认 Excel 轻量版）、双入口高标准（Cloudflare 完整版 + Excel 轻量版）、仅 Cloudflare 完整版。

## 参考实现与复用清单（表格改动门禁）

| 类型 | 参考实现 / 共享原语 | 本次复用与差异 |
| --- | --- | --- |
| 参考实现 | 域名页 `DomainsPage.tsx`、`DomainTable.tsx`、`ColumnFilterPopover.tsx`、`FilterOptionList.tsx`、`FilterOptionRow.tsx`、`FilterPopoverFooter.tsx`、`DomainFilterPanel.tsx` | 保留现有 4 个列头值筛字段、即时生效、固定外框气泡、窄屏字段页签面板、行悬停“仅看此项”和导出计数；在此之上增加 Cloudflare 条件层与统一摘要 |
| 参考实现 | 账号页 `AccountsPage.tsx`、`FilterConditionsPanel.tsx`、`FilterConditionChips.tsx`、`apps/web/src/lib/account-filters.ts`、`packages/shared/src/account-filters.ts` | 抽出通用条件状态与通用面板/chips，账号页改用通用原语并保持条件层行为、URL/API 与视觉不变；SPEC-0036 时账号页不增加 Excel 列头筛选，2026-12-24 起由 SPEC-0038 升级为双入口高标准（见 [账号列表双筛选入口设计](account-dual-filter-entry.md)） |
| 复用外壳与样式 | `AnchoredPopover`、`useAnchoredPopover`、`.popover-panel`、`.popover-arrow`、`.popover-body`、`.panel-actions`、`.filter-condition-*`、`.filter-option-*`、`.chip`、`.chips-row`、`.th-filter` | 双入口共用同一锚定三段式外壳与现有条件行/值清单样式；仅新增少量层级说明样式（如 `.filter-layer-note`），不新增近似表格或私有单元格样式 |
| 复用表格协议 | `.data-table`、`ResizableColgroup`、`ColumnResizer`、`useColumnOrderDrag`、`DisplayPanel`、`TablePagination`、`TableScrollbar`、填充列与粘性选择/操作列 | 不改表体、列宽、排序、分页、选择与吸底表尾协议；只增加工具栏入口、chips 摘要与气泡交互 |
| 复用数据层 | `domainFilterQuerySchema`、`domainListQuerySchema`、`exportQuerySchema`、`readDomainFilters`、`domainWhere`、`getDomainFacets`、`matchesDomainClientFilters`、`queryString` | 在现有域名查询参数上增加 `condition`/`match` 条件层；列表、分面计数、统计、导出与客户端“仅看已选”共用同一层叠语义 |

## 目标与用户结果

- 目标：为当前项目落地可复用的双筛选入口能力；域名列表同时提供“Excel 轻量版列头值筛”（普通标准默认层）与“Cloudflare 完整版工具栏条件筛选”（附加层），两层按 AND 叠加并共享统一生效摘要、计数、清除路径与 URL/API 契约。
- 用户/角色：在桌面与窄屏浏览器管理多家注册商域名的本地管理员；需要在宽表中快速按可见列值收窄，同时可以纵向查看全部可用字段并串联动态条件，不必为筛选屏幕外字段而反复横滚。
- 成功结果：
  - 域名页原有列头漏斗/窄屏字段页签筛选继续作为普通标准默认入口，行为和视觉不回退。
  - 域名页工具栏新增“条件筛选”入口，带生效条件数徽标；锚定 560px 三段式面板内按“字段/操作符/值”逐行构造条件，支持草稿/应用分离、AND/OR 切换、最多 5 条至少 1 行、chips 编辑/移除/清除。
  - 两层条件同时生效时结果取交集；chips 统一展示两层生效条件与来源，移除单个 chip、清除各层及清除全部的范围清晰；同一字段被两层同时筛选时在列头气泡与条件面板内给出可见说明。
  - URL 刷新/分享可还原两层；列表、`/domains/facets`、统计与导出接口对两层使用同一语义并按严格校验拒绝非法条件；导出与客户端“仅看已选”和页面结果一致。
  - 通用条件模型、条件面板、条件 chips、列头值筛气泡、底栏与分组页签面板成为可复用原语，账户页与域名页共用；skills 预设三档标准套餐并记录组件映射与验收清单。

## 非目标

- 不替换或弱化域名页现有 Excel 轻量版列头值筛；不把普通标准默认改为 Cloudflare 完整版。
- 不在本次域名为中心的改动中调整账号页筛选入口（历史范围）；2026-12-24 随后按 SPEC-0038 将账号页升级为双入口高标准，账号页字段/URL 细节见 [账号列表双筛选入口设计](account-dual-filter-entry.md)。
- 不新增域名可选列/属性条件字段（如自动续费、锁定、隐私、名称服务器、最后同步、TLD 等）；本轮条件字段限定为下文 6 个，后续通过字段配置扩展，不改变分层模型。
- 不复刻 Excel 完整版的颜色/条件格式、协作可见性等电子表格专有能力；排序条、选项排序、重复项/唯一项、说明与导出菜单按 SPEC-0039 在共享 Excel 层提供。
- 不改变域名表列宽、列顺序、显隐、排序、分页、选择/批量操作、吸底横向滚动条、右键菜单、详情抽屉或导出文件列/格式。
- 不新增数据库迁移、外部 API 或后台任务；不修改认证、运行模式、端口或 Mock 策略。
- 不重新设计现有普通筛选表单（如批次状态下拉、WHOIS 状态选择）；“普通标准默认 Excel 轻量版”作为可复用筛选套餐与后续新表的默认选型写入 skills 和组件说明。

## 标准套餐与选型

| 套餐 | 入口与默认 | 适用 | 约定 |
| --- | --- | --- | --- |
| 普通标准（默认）：Excel 轻量版 | 列头漏斗（窄屏底部抽屉）；即时生效；固定外框值清单与排序/批量/导出增强 | 普通/常规数据表，按列枚举值快速收窄，尤其是前几列或可见列直观筛选 | 字段内多选 OR、字段间 AND；生效 chips；表头排序/帮助/列宽命中区独立；无动态字段/操作符/草稿层 |
| 双入口高标准：Cloudflare 完整版 + Excel 轻量版 | 普通标准层保留；工具栏增加 CF 条件层（纵向下拉、字段/操作符/值、草稿/应用） | 列多需横滚且同时需要全量字段/多条件串联与可见列快速值筛的宽表 | 两层按 AND 叠加；统一摘要/chips/计数/清除；URL/API 同时表达两层；工作流与验收成本更大，仅在双侧需求明确时启用 |
| 仅 Cloudflare 完整版 | 工具栏筛选按钮 + 锚定三段式条件面板；表头仅排序/帮助/列宽 | 需要动态字段/操作符/值、文本操作符或多条件串联，且不需要列头值清单的表 | 草稿/应用分离；chips 可编辑/移除/清除；不叠加列头漏斗；账号页为当前落地参考 |

普通表默认采用 Excel 轻量版；域名页是双入口高标准的首个落地页，2026-12-24 起账号页也按 SPEC-0038 使用双入口高标准（4 列漏斗 + 条件层）；仅 Cloudflare 完整版保留给不需要列头值清单的动态条件表。三档套餐及其验收清单在 skills 中统一维护，项目内组件说明只记录实现接口与示例。

## 域名页字段与分层语义

### 两层职责

- **Excel 列头值筛层（标准默认层）**：沿用现有 4 个表头字段：`status`（域名状态）、`accountDisplayStatus`（账号状态）、`provider`（注册商）、`accountId`（账号）。每个字段多选即时生效，字段内 OR、字段间 AND；勾选/清空/全选/反选/“仅看此项”即写 URL 并重置 `page=1`，关闭不回滚。
- **Cloudflare 条件层（附加层）**：中/宽档工具栏行内“条件筛选”按钮（带条件计数徽标），或紧凑档“更多操作”弹窗内的“条件筛选”动作关闭弹窗后，打开锚定对应行内按钮/“更多”按钮的 560px 三段式面板，字段/操作符/值条件行；行内打开关闭/Esc/应用后回焦该行内按钮，弹窗打开回焦“更多”按钮（见 [域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md) 与 [SPEC-0050](../specs/0050-domain-toolbar-adaptive.md)）；草稿与应用分离；条件之间按 `all`（AND，默认）或 `any`（OR，至少 2 条有效条件时可选）组合。
- **总结果**：搜索 `q`、Excel 列头层、Cloudflare 条件层、视图/分类/兼容过滤（`attention`、`bucket`、`expiry`）全部按 AND 组合；`selectedOnly` 本地仅看已选也复用同一匹配语义。`q` 搜索仍独立存在，清除条件层不清搜索，搜索变化回第 1 页。

### Cloudflare 条件字段（首期 6 个）

| 字段 `field` | 标签 | 类型 | 操作符 | 值来源/规则 | 匹配语义 |
| --- | --- | --- | --- | --- | --- |
| `domain` | 域名 | 文本 | `contains`、`equals`、`startsWith`、`endsWith` | 文本输入，去首尾空白，最长 200；占位提示“域名或 Unicode 名称” | 忽略大小写匹配标准域名 `name` 或 `unicodeName` 任一；服务端与客户端使用同一操作符语义 |
| `status` | 域名状态 | 枚举 | `equals` | `NORMALIZED_STATUSES` / `STATUS_LABELS`，显式下拉选择 | 等于 `statusNorm` |
| `accountStatus` | 账号状态 | 枚举 | `equals` | `DOMAIN_ACCOUNT_DISPLAY_STATUSES` / `DOMAIN_ACCOUNT_STATUS_LABELS` | 等于显示状态（`normal`、`auth_failed`、`error`、`unknown`），与列头口径一致 |
| `provider` | 注册商 | 枚举 | `equals` | `PROVIDERS` / `PROVIDER_LABELS` | 等于 `provider` |
| `account` | 账号 | 动态枚举 | `equals` | 面板选项来自账号列表标签（`value=account.id`）；允许已生效/URL 中不在当前列表的非空账号 ID（≤80），显示原始 ID；URL/API 不要求数据库存在，未知 ID 匹配 0 条 | 等于 `accountId` |
| `expiry` | 到期时间 | 枚举 | `equals` | `DOMAIN_EXPIRY_FILTERS`：`expired` 已过期、`7d` 7 天内、`14d` 14 天内、`30d` 30 天内、`grace` 宽限期、`redemption` 赎回期 | 沿用 `expirySql` / `matchesDomainExpiry` 时间窗口口径 |

- 字段切换重置默认操作符并清空值；枚举必须显式选择；文本支持 `contains`/`equals`/`startsWith`/`endsWith`，枚举固定 `equals`。
- 默认最多 5 条、至少保留 1 行；空值行在应用时忽略；无有效条件时 Apply 禁用并显示可见原因；条件数 ≤1 时 `match` 规范化为 `all`。
- 草稿/应用分离：打开从生效条件深拷贝（无生效条件给一行空白默认行）；修改草稿不改 URL、chips、结果与分面；Apply 或文本输入非 composition Enter 才写入并关闭回焦；关闭按钮/Esc/点外丢弃草稿；Esc/关闭/Apply 回焦触发按钮，点外不抢焦点；重新打开从生效条件重建草稿。
- 生效 chips：chips 文本点击打开面板并聚焦对应行；独立 × 立即移除并更新结果/页码；条件层与列头层分别保留自己的清除范围，顶部提供统一清除全部。

### 同字段重叠与统一摘要

- 两层可同时约束同一字段，结果为交集（例：列筛选 `status=active` 且条件 `status equals expiring` 时无匹配）；不互相覆盖或隐式删除。
- 列头值筛气泡检测当前字段是否存在条件层约束时显示固定说明（含 `role="note"`）：“条件筛选也在约束此字段，结果需同时满足两层条件。”CF 条件面板在存在生效列筛选时显示说明：“列筛选也会同时生效，结果需同时满足列筛选与条件筛选。”说明不阻塞操作。
- 域名页 chips 行统一展示：搜索 chip、Cloudflare 条件 chips（≥2 条显示匹配方式；可编辑/独立移除）、Excel 字段汇总 chips、兼容/视图 chips（到期、需要关注、分类等），末尾保留“清除全部”。条件 chips 使用独立 class/`data-filter-layer="condition"` 便于视觉与测试区分；长值省略并保留完整 `title`/可访问名。
- 清除范围：
  - 条件面板 `清除全部`：清除条件层（并重置草稿），保持面板打开、保留 Excel 层/搜索/分类等，`page=1`。
  - 列头值筛气泡 `清除筛选`：只清当前 Excel 字段，保持面板打开、保留条件层。
  - 窄屏底部抽屉 `清除筛选`：沿用现有范围——清除 4 个 Excel 字段及兼容 `expiry`，保持面板打开、保留条件层。
  - 顶部 chips `清除全部`：沿用现有页面行为——清空 `q`、两层条件、`expiry`/`attention`/`bucket` 等并重置 `page=1`（保留 `pageSize`）；空态“清除筛选”提供同一动作。
  - 单个 chip ×：只移除对应条件或该字段 Excel 层并 `page=1`；面板若打开保持打开。

## URL 与 API 契约

### URL 参数

- 保留现有参数：`q`、重复 `provider`/`accountId`/`accountDisplayStatus`/`status`/`expiry`、`attention`、`bucket`、`sort`、`order`、`page`、`pageSize`。
- 新增条件层参数：
  - 重复 `condition=field:operator:value`：只按前两个冒号切分，值去首尾空白并保留内部字符；空值、未知字段/操作符、非法枚举、超长值、超出 5 条的部分忽略（客户端宽松解析）。
  - 可选 `match=any`：仅当条件层有效条件 ≥2 且为 OR 时输出；默认 `all` 省略；归一化后 ≤1 条有效条件时省略并归一为 `all`。
  - 应用/移除/清除条件层写入或删除 `condition`/`match`，**不删除** Excel 层参数、`q`、`expiry`、`attention`、`bucket`、`sort`/`order` 与 `pageSize`；页码写 `page=1`。
  - Excel 层勾选/批量/仅看此项/单字段清除/窄屏清全部只写对应列参数与 `page=1`，**保留** `condition`/`match`。
  - `readDomainFilters` 读取并规范化两层参数；`setDomainFilterParam` 支持删除空数组/空字符串。刷新/返回/分享链接可还原两层与页码。
- 客户端解析失败不造成白屏：忽略非法条件并保留其余合法参数；API 严格校验见下节。

### Shared schema 与服务端语义

- `domainFilterQuerySchema`（及继承的 `domainListQuerySchema`、`exportQuerySchema`）增加 `condition`（重复字符串数组，最多 5，逐项严格校验）与 `match`（`all`/`any` 可选）；非法格式、未知字段/操作符、非法值、空值、超长值、超过 5 条、非法 `match` 由 Fastify/Zod 返回 `400 VALIDATION_ERROR`。`expiry`/其他旧参数语义与兼容不变。
- `domainWhere(query, ignoreAuthFailedAccounts, exclude?)` 将条件层编译为 SQL：文本字段按 `domain`/`accountStatus`/`provider`/`account`/`expiry` 映射到既有列与 SQL 助手；多条条件按规范化 `match` 用 AND/OR 组合；`exclude` 只排除指定 Excel 字段（用于分面），不排除条件层。
- `GET /api/v1/domains`、`GET /api/v1/domains/facets`、`GET /api/v1/stats/summary` 与 `GET /api/v1/export/domains.xlsx|csv?scope=filtered` 共用 `domainWhere`，两层条件均生效。
- `/domains/facets`：各字段计数在当前搜索、分类、其他 Excel 字段与完整条件层下计算，仅排除该分面字段自身的 Excel 选择；条件层始终参与计数（即使条件层也过滤该字段）。前端 `facetFilters` 携带 `condition`/`match`。
- 导出：`exportQuerySchema` 继承新参数；页面导出请求携带两层参数；`scope=filtered` 导出与页面结果相同的两层交集；`scope=selected` 仍按显式 ID 导出，不受两层过滤影响（与现状一致）。
- 客户端 `matchesDomainClientFilters` 增加条件层匹配（供“仅看已选”本地过滤），与共享匹配函数/服务端 SQL 结果一致。`condition`/`match` 加入 `non-negotiable` 契约与 OpenAPI 描述，运行 `pnpm openapi:generate` 更新 `docs/design/openapi.json` 与 `docs/design/api-contract.md`。

## 可复用组件与文件设计

### Shared 通用条件模型

- 新增 `packages/shared/src/filter-conditions.ts`：纯通用类型与纯函数——操作符/匹配方式常量与标签、`FilterCondition<Field>`、`FilterConditionState<Field>`、`FilterConditionFieldConfig`（`field`/`label`/`kind: "text" | "enum"`/`defaultOperator`/`operators`/`placeholder`/`options`/`maxLength?`/`allowUnlistedValues?`）、条件字符串.split、校验错误、规范化、摘要、规范查询值生成与 URL/query 解析工具；不依赖账号或域名业务状态。
- `packages/shared/src/account-filters.ts` 改为在其上配置账号字段/旧单值兼容/导出更新/匹配函数，保持所有现有导出名、URL 与导出严格校验行为；新增通用核心测试覆盖后，账号相关单测作为回归门禁。
- 新增 `packages/shared/src/domain-filter-conditions.ts`：域名 6 个字段配置、`parseDomainFilterCondition`/`validateDomainFilterCondition`/`normalizeDomainFilterState`/`domainFilterConditionSummary`/`domainFilterConditionKey`/`domainFilterQueryValues`/`domainFilterStateFromQueryInput`/`matchesDomainConditionState` 等；`domain` 文本匹配与 `expiry` 窗口匹配由共享纯函数实现，服务端与客户端共用。
- 字段配置与值转换只维护一份；页面动态账号选项在 web 层合并展示，shared 校验允许动态账号 ID（非空、≤80）而不要求列表存在。

### Web 可复用筛选原语

| 组件 / 模块 | 设计契约 | 复用与差异 |
| --- | --- | --- |
| `FilterConditionsPanel.tsx`（通用化现有账号组件） | 受控草稿编辑层：`fields` 配置（字段/选项/占位/最大长度/操作符）、`operatorLabels`、`draft`、`focusConditionId`、`onChange`、`onApply`、`onClearAll`、`onClose`、`title`、`panelId`、`appliedCount`、`maxConditions`、可选 `notice`；保留 560px 固定宽三段式、两行窄屏网格、composition/Enter、焦点策略、错误/禁用原因与可访问名称 | 账号页传入账号字段配置与 fresh 提示；域名页传入域名字段配置与列筛重叠提示；移除组件内对 `account-filters` 的导入 |
| `FilterConditionChips.tsx`（通用化） | 接收通用 `state`、字段配置/摘要函数、`onEdit`/`onRemove`/`onClearAll`、可选 `showClearAll`（域名双入口外层已有统一清除全部时可关闭重复按钮）；保留 match 标签、可编辑文本、独立移除、完整 `title`/可访问名 | 账号页维持原样；域名页条件 chips 嵌入统一 chips 行 |
| `ColumnFilterPopover.tsx` + `FilterPopoverFooter.tsx`（通用化） | 桌面列头值筛气泡基于 `AnchoredPopover`/`FilterOptionList`/`FilterPopoverFooter`，窄屏 `narrow` 时切换 `FilterBottomSheet` 单字段底部抽屉；props 增加 `fieldKey`、`narrow`、`resize`、`notice`、`entityNoun`、`sortable`/`sortOrder`/`onSortChange`、`exportCount`、`onExportCounts`/`onExportResults`（不提供时不渲染导出按钮）与 `loading`/`error`/`onRetry`；宽度持久化键由宿主配置 | 域名页传入 `domain-dashboard.filter-popover-width:column`、`entityNoun="域名"` 与导出回调；账号页传入账号独立键、`entityNoun="账号"`；桌面行为/存储键保持，窄屏按 SPEC-0039 使用底部抽屉 |
| `FilterGroupTabsPanel.tsx`（由 `DomainFilterPanel` 泛化） | 复用的多字段底部抽屉：`FilterBottomSheet`（原生 `<dialog>` 模态、≤800px 全宽贴底、桌面卡片视图 `>=801px` 为 560px 居中贴底、标题/关闭、焦点圈定）、groups 字段页签/方向键/Home/End/≤360px 2×2、`FilterOptionList` 排序/搜索/批量/说明/左滑清单、底栏跨字段清除/导出菜单/完成；不再使用 `AnchoredPopover` 或窄屏宽度配置 | 域名页配置 `label="筛选域名"`、`entityNoun="域名"` 与导出回调（卡片视图任意宽度可用）；账号页配置 `label="筛选账号"`、`entityNoun="账号"` 与导出回调；替换原域名专用组件 |
| `FilterOptionList.tsx` / `FilterOptionRow.tsx` | 共享值清单：排序条、搜索+原序/名称/计数选项排序、批量行全选/反选/重复项/唯一项/说明、唯一滚动区、出现次数、加载/错误/空/无匹配、桌面行悬停/键盘聚焦“仅看此项”推开计数且计数可见、窄屏行高 44px 左滑裁剪揭示（`useSwipeRevealRow`）与 Tab 聚焦自动展开可访问入口、reduced-motion 收敛 | 列头气泡与窄屏底部抽屉共用；纯函数见 `lib/filter-option-utils.ts` |
| `lib/filter-conditions.ts`（web） | 通用草稿辅助：`FilterConditionDraft`、空白行、创建草稿、切换字段重置、draft→state、移除行、是否包含某字段条件等；账号与域名共用 | 替代 `account-filters.ts` 中页面专用草稿辅助；账号页旧 helper 可薄包装保留以减少改动 |
| `lib/domain-filter-config.ts`（或合并至 `domain-filters.ts`） | 域名条件字段配置（含动态账号选项合并）、与列头字段的重叠检测、列头/窄屏重叠提示文案、URL/关闭行为配置 | 页面只负责业务适配，不复制面板逻辑 |

- 样式：复用 `.filter-condition-*`、`.filter-option-*`、`.column-filter-*`、`.filter-popover-footer` 与 `.chip`；只新增最小共享样式（例如 `.filter-layer-note` 重叠说明与 chips 分组/来源标记）。必须同步更新 `apps/web/src/components/table/README.md` 的组件契约与示例、`DESIGN.md`、`docs/design/frontend-table-design.md`。
- 2026-12-28 域名输入规范化增量：顶层 `q` 与条件 `domain` 文本共用共享 `normalizeDomainSearch`（复用 `normalizeDomainName`），URL 保留原始值，服务端同时匹配 `name`/`unicodeName` 且按字面处理 `%`/`_`；列表/分面/统计/筛选导出/仅看已选语义一致；桌面/窄屏搜索反馈、空态、`FilterConditionsPanel` 可选 `describeValueHint` 行内提示与 `FilterConditionChips` 可选 `summarizeCondition`（域名页显示有效词与原始值来源）补齐清晰反馈；详见 [域名搜索词与条件筛选输入规范化设计](domain-search-normalization.md) 与 [SPEC-0054](../specs/0054-domain-search-normalization.md)。
- 页面适配：`AccountsPage` 改用通用面板/chips，行为不变；`DomainsPage` 增加条件层状态（`filterOpen`、`filterDraft`、`filterTriggerRef`、chips/focus 处理）、`facetFilters` 携带条件参数、导出与本地过滤携带条件层；Excel 列头层现有函数、焦点、宽度持久化、移动端分组面板继续复用。

### 入口、焦点与响应式

- 单行自适应工具栏（2026-12-27 按 SPEC-0048/SPEC-0050）：分类下拉 + 搜索（>800px 内联；≤800px 图标按钮 + 搜索弹窗）+ 右对齐“更多”按钮（带生效条件数/列筛计数徽标）；容器 `<740px` 或视口 `≤800px` 时“更多操作”弹窗内提供“条件筛选”与“列筛选”（≤800px 或卡片视图）两个互斥动作，各自带数量徽标与可访问名，选中后先关闭弹窗再打开对应面板/抽屉并回焦“更多”按钮；`740–919px` 行内直接显示“条件筛选”与“显示选项”，弹窗仅保留列筛选（可用时）/按清单勾选/全选当前筛选结果/列表视图；`≥920px` 再行内显示视图切换，表格视图“更多”保留列筛选（卡片视图可用时）/按清单勾选/全选当前筛选结果（有当前筛选结果时）并因多动作保留“更多”（仅结果为空只剩按清单勾选时回放行内）；卡片视图弹窗另含排序/卡片显示分区与选择本页全部/查看判断标准动作，顶部不显示状态说明行或控制条；行内条件筛选与列筛选互斥，关闭/Esc/Apply 后回焦该行内按钮。列头漏斗保持 32px 独立命中区，与排序/帮助/列宽把手互不重叠；所有宽度工具栏单行且不产生页面横向溢出。
- 条件面板：560px 固定宽、三段式、≥2 行显示匹配方式按钮、≤640px 条件行两行网格与底栏换行，行为按现有账号 CF 面板；桌面列头气泡保留 280–720px 宽度调整/持久化，窄屏与卡片视图列筛选使用原生模态底部抽屉（≤800px 全宽、桌面卡片 `>=801px` 为 560px 居中贴底、字段页签、左滑与 Tab 等价入口、关闭/遮罩/Esc 回焦）并按 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 验收。
- 关闭：条件面板沿用账号页规则（关闭/Esc/点外丢弃草稿；Esc/关闭/Apply 回焦触发；点外不抢焦点）；Excel 桌面列头气泡即时生效（关闭不回滚，Esc/完成回焦触发，点外不抢焦点），窄屏底部抽屉为模态（关闭/遮罩/Esc/完成回焦触发；Esc 先关导出菜单/说明）。点击互斥入口/显示选项时关闭其他气泡。
- 无障碍：条件 chips 文本与移除是两个独立可聚焦控件；重叠说明可见且不只靠颜色；加载/空/无匹配/错误状态保留外框与可操作清除；读屏可获知匹配方式、条件摘要、统一摘要与结果计数。

### 机制图

```mermaid
flowchart LR
  URL["URL 参数：q / 列筛选重复值 / condition+match / 视图"] --> READ["readDomainFilters 规范化"]
  READ --> EXCEL["Excel 列头层：字段内 OR、字段间 AND（即时生效）"]
  READ --> CF["Cloudflare 条件层：match all/any（草稿→应用）"]
  EXCEL --> QUERY["GET /domains、/domains/facets、/stats、/export\n服务端 domainWhere 两层 AND"]
  CF --> QUERY
  READ --> CLIENT["selectedOnly 本地过滤\nmatchesDomainClientFilters 两层 AND"]
  QUERY --> TABLE["域名表、计数、分面计数、导出"]
  CLIENT --> TABLE
  EXCEL --> SUMMARY["统一 chips 行：列筛 chips + 条件 chips"]
  CF --> SUMMARY
  SUMMARY --> CLEAR["单 chip 移除 / 各层清除 / 顶部清除全部"]
  CLEAR --> URL
```

```mermaid
sequenceDiagram
  participant U as 用户
  participant E as Excel 列头层
  participant C as Cloudflare 条件层
  participant P as DomainsPage
  participant A as API/domainWhere

  U->>E: 勾选字段值 / 全选 / 反选 / 仅看此项
  E-->>P: 写重复字段参数 + page=1（保留 condition/match）
  P->>A: GET /domains + 分面查询（两层同时携带）
  A-->>P: 两层 AND 结果 + 分面计数
  U->>C: 打开条件筛选（复制生效状态为草稿）
  C-->>P: 草稿修改（不改 URL/结果/chips）
  alt 应用筛选 / 非 composition Enter
    C-->>P: 规范化草稿 → 写 condition/match + page=1
  else 关闭 / Esc / 点外
    C-->>P: 丢弃草稿，保留生效状态
  end
  P->>A: GET /domains + 分面查询（两层同时携带）
  A-->>P: 更新结果、chips、计数
```

## 关键决策与替代方案

- **分层 AND（采用）** vs 同一条件模型双向同步 vs 仅统一展示：分层模型让 Excel 的每字段多选/即时提交与 CF 的字段/操作符/任意 AND-OR 草稿提交各自保持原生语义，现有单层 URL/API 兼容且组合语义明确（总结果是两层交集）；代价是同一字段可能被两层同时约束，因此通过统一 chips、统一清除与重叠说明降低理解成本。双向同步会把列头值转成 CF 条件，无法表达每字段多选 OR 与跨字段 AND 的混合，也限制操作符/文本字段，故不采用。
- **通用条件核心 + 字段配置（采用）** vs 域名/账号各自复制一套：通用 shared 模型与面板/chips 减少重复与漂移，确保两种页面与客户端/服务端共享解析、摘要与匹配语义；账号页行为作为回归保护。代价是一次有边界的重构，需补账号与域名共同测试。
- **域名条件字段首期 6 个（采用）** vs 纳入所有可选列属性：先覆盖域名文本（唯一文本操作符）、既有 4 个枚举维度与到期时间，全部可映射到现有 SQL 与客户端语义；自动续费/锁定/隐私存在注册商未知与并发 Wix 元数据差异，最后同步/名称服务器/NS 表达复杂，先不纳入，保留字段配置扩展点。
- **API 严格 / URL 宽松（采用）**：页面 URL 可含旧参数、未知字段或用户手改内容，客户端忽略非法项并规范化；服务端 API 对非法 `condition`/`match` 返回 400，避免导出与列表使用不同规则；与账号导出严格校验一致。
- **普通标准默认 Excel；双入口为可选高标准**：避免所有表都承担双入口工作流成本；域名页作为宽表双入口参考；账号页最初保留仅 CF 完整版，后按 SPEC-0038 用户确认升级为双入口高标准。

## 失败与回滚

- 无数据库迁移、无写数据、无外部 API；新参数为附加字段，现有域名单层链接与导出链接保持可用。
- 客户端对非法/空/超限条件容错忽略；API 严格返回 `400 VALIDATION_ERROR`；分面请求失败保留现有错误/重试 UI，不清空用户条件；导出失败保留两层参数与当前筛选并显示现有错误。
- 若上线后出现严重布局/契约问题，可回退新增组件/字段配置/服务端条件 hunk 与相关文档，回到现有 Excel 单入口；无需数据回滚。
- 当前仓库存在并行 Wix 域名资产改动，可能触及 `packages/shared/src/schemas.ts`、`status.ts`、`apps/server/src/domains/query.ts`、`DomainTable.tsx`、`DomainDrawer.tsx` 等；实现与提交时只增加/收口本设计相关 hunk，保留并行改动，不重置、不覆盖他人工作。

## 验证结果

- 自动化：`pnpm typecheck`、全量 `pnpm test`（shared 通用核心/账号回归/域名条件与 schema，server 列表/分面/导出/严格校验，web 读参/匹配/草稿/组件交互辅助）、目标文件 `pnpm exec biome check`、`pnpm build`（首屏预算）、`pnpm openapi:generate` 与契约校验；`pnpm check` 记录既有未跟踪原型 lint 阻塞（若仍存在）。
- 隔离实例（独立端口与数据目录）浏览器走查：域名页桌面 1280/1440 双入口打开/互斥/回焦/点外/Esc；Excel 列头筛选与 CF 面板分别应用、同时应用、同字段冲突交集、统一 chips/移除/各层清除/顶部清除全部；URL 刷新/旧链接兼容/非法参数；导出与客户端仅看已选结果一致；列宽/排序/分页/吸底滚动条/列头漏斗命中区与冻结列不回归。窄屏 393/800/320 检查两个入口可达、面板宽度/高度夹取、条件行两行布局、分组页签、无横向页面溢出、触屏目标与焦点。账号页回归 CF 面板/chips/URL/导出；控制台与服务端日志无异常。
- 技能：修改 `admin-console-design` 新增 `references/filter-presets.md` 并更新 `SKILL.md`/相关 references/README；运行 `check-links.py` 与 `link-skills.ps1 -VerifyOnly`；按 `skill-authoring-sync` 展示 diff 获得确认后单独提交推送 skills 真源。
- 实施结果：`pnpm typecheck`、全量 `pnpm test`、目标文件 Biome、`pnpm build`（首屏 371.16 kB / 114.29 kB gzip）与 `pnpm openapi:generate` 通过；隔离实例走查 45/45 通过（桌面 1280、393、320、双层 AND/交集/空结果/重叠说明、深链与清理、API 400 与列表/分面/CSV 导出一致、账号页回归、控制台 0 错误），证据在仓库外 `dd-dual-filter-evidence/`；`pnpm check` 在 lint 阶段因既有/并行 `prototype/context-menu.html`、`prototype/styles.css` 与 `apps/server/src/services/seed.ts:21` 的 8 条错误失败（本次改动文件 Biome 均通过）。生产 8765 经用户确认按原模式重启：PID 46588、隐藏窗口 `MainWindowHandle=0`、`lan + password`、`0.0.0.0:8765`、`buildChanged=false`、`webBuildId=my1b8xa4-by7qdyig`；实际入口 `/domains` 加载最新资源且控制台 0 错误（未登录显示登录页），用户于 2026-12-24 验收通过。skills 三档套餐已提交 `e526588` 并推送 github/gitee。
