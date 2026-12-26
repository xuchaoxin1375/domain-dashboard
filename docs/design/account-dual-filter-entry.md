# 账号列表双筛选入口设计（双入口高标准）

- 状态：Implemented（2026-12-24 用户确认规格与设计：采用双入口高标准、4 列漏斗、复用重复参数；实现、自动化与隔离验证、生产 8765 同模式隐藏重启与用户验收均通过）；2026-12-24 后续按 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) 对齐原型：桌面列头气泡增加可排序列升序/降序条、搜索+原序/名称/计数选项排序、重复项/唯一项与说明浮层、导出菜单（计数 CSV/筛选结果）；窄屏改为原生 `<dialog>` 模态底部抽屉、字段页签、左滑“仅看此项”及 Tab 聚焦等价入口，不再使用锚定分组面板与窄屏宽度持久化。2026-12-26 修复账号连接状态排序并按 [前端表格设计与开发规范](frontend-table-design.md) 统一展示状态名次与账号状态单元格模板。
- 日期：2026-12-24
- 关联：[账号页 Cloudflare 风格条件筛选设计](account-cloudflare-filters.md)、[域名列表双筛选入口与可复用筛选原语设计](dual-filter-entry.md)、[域名列表列头多选筛选设计](domain-column-filters.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[表格组件说明](../../apps/web/src/components/table/README.md)、[API 契约](api-contract.md)、[SPEC-0038](../specs/0038-account-dual-filter-entry.md)
- 标准套餐：skills `admin-console-design` 的 `references/filter-presets.md` 双入口高标准（Cloudflare 完整版 + Excel 轻量版）；账号页由仅 Cloudflare 完整版升级为双入口高标准。

## 参考实现与复用清单（表格改动门禁）

| 类型 | 参考实现 / 共享原语 | 本次复用与差异 |
| --- | --- | --- |
| 参考实现 | 域名页 [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx)、[`domain-filters.ts`](../../apps/web/src/lib/domain-filters.ts) | 保留 Excel 列头漏斗层 + Cloudflare 条件层并存的分层模型、统一 chips/清除、重叠说明、互斥打开、窄屏“条件筛选/列筛选”双入口与焦点契约 |
| 参考实现 | 账号页 [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`FilterConditionsPanel.tsx`](../../apps/web/src/components/table/FilterConditionsPanel.tsx)、[`FilterConditionChips.tsx`](../../apps/web/src/components/table/FilterConditionChips.tsx)、[`account-filters.ts`](../../apps/web/src/lib/account-filters.ts) | 保留现有条件字段、草稿/应用、URL `condition`/`match`、chips、旧单值参数结果兼容与表格/选择/批量/分页/导出协议；新增列漏斗层并改为通用双入口摘要 |
| 参考实现 | 共享账号表与表格协议：`ACCOUNT_TABLE_COLUMNS`、`useAccountTablePrefs`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnOrderDrag`、`DisplayPanel`、`TablePagination`、`TableScrollbar`、`.col-check`、`.col-actions`、`.account-name-copy`、`AccountStatusBadge`、`ProviderBadge` | 不改表体、列顺序、排序、分页、选择/批量、吸底表尾与吸底横向滚动条协议；只增加表头漏斗按钮、列头/分组气泡、统一 chips 与参数层 |
| 复用筛选原语 | `AnchoredPopover`/`useAnchoredPopover`、`ColumnFilterPopover`、`FilterOptionList`、`FilterOptionRow`、`FilterPopoverFooter`、`FilterGroupTabsPanel`、`FilterConditionsPanel`、`FilterConditionChips` | 列头气泡、值清单、底栏与分组页签面板全部复用；`ColumnFilterPopover` 传入账号页独立宽度存储键、`entityNoun="账号"` 与导出回调，分组面板传入账号页独立键与 4 个字段页签 |
| 复用样式与类 | `.th-filter`、`.popover-panel`/`.popover-arrow`/`.popover-body`/`.panel-actions`、`.filter-option-*`、`.filter-popover-footer`、`.filter-group-tabs`、`.filter-condition-*`、`.filter-layer-note`、`.chip`/`.chips-row`、`.filter-trigger-count` | 不新增近似表格、私有单元格样式或一次性表格 CSS；如确有缺口先扩展共享层并同步组件说明与表格规范 |
| 复用数据层 | `packages/shared/src/filter-conditions.ts`、`account-filters.ts`、`schemas.ts`、`accounts.ts`（`accountDisplayStatus`、`accountSkipPreview`）、`filterAccounts` | 在账号条件模型旁增加 Excel 列头状态、URL/query 解析与匹配、分面计数纯函数；列表、导出、客户端计数共用同一匹配口径 |

与域名页的差异：

- 账号列表当前全量返回并在客户端筛选，列筛分面计数在内存中计算，不新增服务端 facets 接口。
- 账号列头层字段为 `账号 / 注册商 / 连接状态 / 跳过全量`，文本资料列（登录名、注册邮箱、账号名称、外部 ID）、域名数与最后同步不提供列头漏斗。
- 账号页没有独立的导出范围弹层；列头气泡/底部抽屉导出菜单支持导出计数 CSV（保持面板打开）与导出筛选结果（按当前筛选/排序直接导出 XLSX），与工具栏导出共用同一函数与参数。
- 账号表在 ≤800px 仍保留横向滚动表格（不切卡片），因此窄屏同时保留表头漏斗和工具栏“列筛选”入口；桌面 ≥801px 时账号页工具栏与表头按 [账号列表吸顶工具栏与表头设计](account-list-sticky-header.md) 吸顶，≤800px 不吸顶。
- 桌面列头气泡使用账号页独立宽度存储键，不与域名页互相影响；窄屏列筛选为全宽底部抽屉，不使用宽度持久化键。

## 目标与用户结果

- 目标：把账号列表页升级为双入口高标准，在保留现有 Cloudflare 完整版条件筛选层的基础上，补齐 Excel 轻量版列头漏斗层；两层按 AND 叠加，共享统一摘要、清除范围、URL/导出契约与窄屏双入口。
- 用户/角色：在桌面或窄屏浏览器管理多个注册商账号的本地管理员；需要直接按表头可见列勾选值快速收窄，也需要通过条件面板用文本/枚举组合约束账号。
- 成功结果：
  - 账号表的“账号 / 注册商 / 连接状态 / 跳过全量”列表头各有 32px 漏斗按钮，点击打开锚定的值筛气泡；勾选/清除/全选/反选/“仅看此项”即时生效并写 URL，关闭不回滚。
  - 工具栏保留条件筛选入口（按钮更名为“条件筛选”并保留计数徽标），窄屏（≤800px）同时提供“条件筛选”与“列筛选”两个互斥入口；窄屏“列筛选”打开 4 个字段页签的固定高度面板。
  - 两层同时生效时结果为交集，搜索 `q` 继续按 AND 叠加；同字段被两层同时约束时在列头气泡与条件面板显示可见说明。
  - 工具栏下方统一 chips 展示搜索、条件层 chips 与列头字段汇总 chips；各层清除与顶部“清除全部”、空态清除的范围清晰。
  - URL 刷新/分享可还原两层；账号导出（工具栏 XLSX/CSV 与列头/抽屉导出菜单）与页面结果一致；导出 API 严格校验两层参数，旧单值链接仍筛选同一批账号。

## 非目标

- 不改变账号数据模型、凭据存储、账号配置/导入/编辑/移除、同步任务、批量跳过/恢复、连接测试与 Mock 数据处理。
- 不给登录名、注册邮箱、账号名称、外部 ID、域名数、最后同步列增加漏斗；不新增条件字段/操作符/数值/日期/嵌套分组。
- 不新增账号服务端分页、服务端筛选端点或 facets 接口；沿用客户端全量筛选。
- 不改变表格列宽拖拽、列顺序拖动、显示选项、排序、分页、选择/批量条停靠、吸底横向滚动条、账号导出列/文件名/响应格式与域名页现有行为。
- 不修改认证、运行模式、端口或数据库；不修改 skills 真源（`filter-presets.md` 中“账号页为仅 CF 落地参考”的表述留作交付后的技能建议，不在本次项目改动内）。
- 保留工作区里并行改动（`table-prefs.ts` 的名称服务器批次列、`NameserverBatchPage.tsx`、`styles.css` 移除片段、`docs/design/nameserver-batch-execution.md` 等），只做定点增量编辑。

## 字段与分层语义

### 两层职责

- **Excel 列头层（标准默认层）**：`账号 / 注册商 / 连接状态 / 跳过全量` 4 个表头字段，字段内多选 OR、字段间 AND，即时生效；勾选/清除/全选/反选/“仅看此项”立即写入重复 URL 参数、重置 `page=1` 并保持面板与焦点，关闭不回滚。
- **Cloudflare 条件层（现有层，保持不变）**：工具栏“条件筛选”打开 560px 锚定三段式面板，字段/操作符/值条件行、草稿/应用分离、最多 5 条至少 1 行、`all`/`any` 组合；字段仍为 `account` 文本、`provider` 枚举、`status` 枚举、`sync` 枚举。
- **总结果**：搜索 `q` AND Excel 列头层 AND Cloudflare 条件层 AND `sync.skipFreshMinutes` 相关匹配口径；列表、计数、选择/批量可见性、导出与客户端分面共用同一语义。清除条件层不清搜索与列头层，清除列头层不清搜索与条件层。

### Excel 列头层字段

| 列 key | 表头文案 | URL 参数 | 对应条件字段 | 选项与顺序 | 匹配口径 |
| --- | --- | --- | --- | --- | --- |
| `account` | 账号 | 重复 `accountId`（账号 ID） | `account` | 当前账号列表（ID → 标签）；URL 中已选但不在列表的 ID 保留并以原始 ID 显示 | 选中 ID 包含 `account.id` |
| `provider` | 注册商 | 重复 `provider` | `provider` | `PROVIDERS` / `PROVIDER_LABELS` | 选中值包含 `account.provider` |
| `status` | 连接状态 | 重复 `status` | `status` | `ACCOUNT_STATUS_FILTER_VALUES` / `ACCOUNT_STATUS_FILTER_LABELS`：`normal`/`auth_failed`/`error`/`unknown`/`attention` | 与 `accountDisplayStatus(account)` 相等；`attention` 命中 `auth_failed` 或 `error` |
| `sync` | 跳过全量 | 重复 `sync` | `sync` | `ACCOUNT_SYNC_FILTER_VALUES` / `ACCOUNT_SYNC_FILTER_LABELS`：`participating`/`paused`/`auth_blocked`/`fresh` | 按 `accountSkipPreview(account, skipFreshMinutes, now)`：`null` 匹配 `participating`，其余按原因匹配 |

- `登录名 / 注册邮箱 / 账号名称 / 外部 ID / 域名数 / 最后同步` 不提供列头漏斗；账号文本条件仍可在条件面板按文本操作符筛选。
- 选项顺序固定为上述枚举顺序或账号列表顺序；写入 URL 时去重并规范化排序，未知/非法值客户端忽略；已选值为 0 计数时仍保留显示。
- `sync.skipFreshMinutes <= 0` 时 `fresh` 不匹配任何账号；该列筛选生效或草稿选中 `fresh` 时，在对应浮层内显示与条件面板一致的可见说明，不静默改值。

### 计数与同字段重叠

- 列头/分组面板的每个选项显示出现次数：对每个字段，在当前 `q`、完整条件层与**其他**列头字段选择下统计，排除该字段自身已选值（与域名 `/domains/facets` 口径一致）。期望选项 = 计数 > 0 或已选中；不显示假计数；出错/空状态由现有 `FilterOptionList` 呈现。
- 同字段两层同时约束时取交集，不覆盖/隐式删除任一层：
  - 列头气泡内显示 `role="note"` 说明：条件层存在映射到该列的字段条件时显示“条件筛选也在约束“账号/注册商/连接状态/跳过全量”字段，结果需同时满足两层条件。”。
  - 条件面板内存在任意生效列头筛选时显示说明：“列筛选也会同时生效，结果需同时满足列筛选与条件筛选。”。
- 重叠说明不阻塞操作，读屏可读；不只靠 chips 或空结果暗示。

### 摘要、清除与焦点

- 统一 chips 行（存在任一筛选或搜索时显示）顺序：搜索 chip → 条件层 chips（含 ≥2 条匹配方式；`showClearAll=false`，由外层统一清除全部）→ 列头字段汇总 chips（固定顺序 `account`、`provider`、`status`、`sync`，每字段一个 chip，值标签超过 2 个显示前两个 +“等 N 项”，`title` 保留完整列表）→ 末尾“清除全部”按钮。
- 清除范围：
  - 列头值筛气泡“清除筛选”：只清当前 Excel 字段，保持面板打开并保留条件层/搜索。
  - 窄屏底部抽屉“清除筛选”：清空 4 个 Excel 字段，保持面板打开并保留条件层/搜索。
  - 条件面板“清除全部”：只清条件层并重置草稿，保持面板打开并保留 Excel 层/搜索；chips 的条件层清除只清条件层。
  - 单个 chip 移除：只移除对应条件或对应 Excel 字段，更新 URL/结果/页码 `page=1`；面板若打开保持打开。
  - 顶部“清除全部”与空态“清除搜索与筛选”：清空 `q`、条件层与全部列头字段，`page=1`，保留 `sort`/`order`/`pageSize`；空态动作后回焦搜索框，顶部按钮保持既有页面行为。
- 焦点与互斥：
  - 打开桌面列头气泡、窄屏底部抽屉、条件面板、显示选项任一浮层会收起其他浮层；窄屏同时只有一个“条件筛选/列筛选”面板打开。
  - Excel 即时层：Esc/完成/清除回焦对应触发按钮（列头漏斗或“列筛选”按钮），点外关闭不抢焦点、不回滚已生效选择；切换列头气泡时关闭原气泡不回滚。
  - 条件层保持现有草稿/应用关闭规则：Esc/关闭/应用回焦“条件筛选”触发按钮，点外不抢焦点并丢弃草稿。
  - 当前列被隐藏时关闭其列头气泡但保留已生效筛选与 chip；刷新/返回/分享链接可还原两层与页码。

## URL、API 与导出契约

### URL 参数

- 保留 `q`、`condition`（重复 `field:operator:value`）、`match`（仅 `any` 且有效条件 ≥2 时输出）、`sort`、`order`、`page`、`pageSize`。
- Excel 列头层使用重复 `provider`、`status`、`sync` 与新增重复 `accountId`；同一字段多值 OR、字段间 AND，`page=1`。
- 旧单值链接（`?provider=spaceship`、`?status=attention`、`?sync=fresh` 等）现在由列头层承接：筛选结果与旧条件映射等价，展示为对应列头筛选选中项/chip；`condition`/`match` 仍只表示条件层；存在 `condition` 时旧单值参数不再被忽略，而是作为列头层与条件层同时按 AND 生效。旧 `kind` 仍忽略。此行为变化由 SPEC-0038 明确取代 SPEC-0034 的旧映射记录。
- 列头层写入/清除只增删对应列参数与 `page=1`，不删除 `condition`/`match`/`q`/排序/`pageSize`；条件层写入/清除不删除列头参数与 `q`/排序/`pageSize`。客户端解析非法值/未知枚举/空值忽略，不白屏。

### Shared 数据模型

- `packages/shared/src/account-filters.ts` 新增 Excel 列头层：
  - `AccountColumnFilterState`（`accountId`、`provider`、`status`、`sync` 各自可选数组）与元数据（列 key、参数名、条件字段映射、选项/标签/规范顺序）。
  - 纯函数：解析（URL/query 宽松）、规范化、查询值生成、按字段 toggle/规范化、匹配、`accountColumnFilterCalculate`/分面计数（排除当前字段）、`hasAccountColumnFilters`、重叠字段判断。
  - `filterAccounts(accounts, { q, filter, columnFilters }, skipFreshMinutes, nowMs)` 同时应用搜索 + 条件层 + 列头层；`hasAccountFilters` 纳入列头层。
- 现有条件层解析/校验/摘要/匹配与 `ACCOUNT_FILTER_SPEC` 保持不变；账号导出沿用严格条件校验。

### 导出 API 与页面一致

- `accountExportQuerySchema`（`GET /api/v1/export/accounts.csv|xlsx`）扩展：
  - `provider`、`status`、`sync` 由单值改为可重复查询（同时兼容单值），空字符串忽略；新增 `accountId` 可重复 ID（非空、≤80）。
  - 保留 `q`、`match`、`condition`（严格校验，非法仍返回 `400 VALIDATION_ERROR`）、`sort`、`order`；非法枚举/ID/超长/条件格式/字段/操作符/值/超过 5 条/非法 `match` 严格 400。
- 服务端 `accountsForQuery` 同时解析列头层与条件层，调用共享 `filterAccounts`（`q` + 列头层 + 条件层 + `skipFreshMinutes`）与 `sortAccounts`；导出列、响应格式、文件名与缓存头不变。2026-12-26 起 `sortAccounts` 的 `status` 排序按界面展示状态名次（正常 → 认证失败 → 需要处理 → 未检查，`PROVIDER_AUTH` 归入认证失败），与账号页连接状态列及同步范围弹层一致；页面在同步/测试进行中额外将瞬时状态置顶，该运行时状态不进入导出 API。
- 页面工具栏导出（XLSX/CSV）与列头气泡/底部抽屉导出菜单的“导出筛选结果”均携带两层参数与当前排序；导出数量、顺序与当前筛选结果一致；结果数 0 时导出按钮禁用并说明；导出计数 CSV 为前端按当前字段全部选项原序生成（UTF-8 BOM、转义、带来源/字段/时间文件名），不关闭面板；导出筛选结果先关闭浮层再按默认 XLSX 导出并沿用现有 toast。
- `pnpm openapi:generate` 更新 `docs/design/openapi.json` 与 `docs/design/api-contract.md`。

## 组件与页面设计

### 表头漏斗与列宽

- 账号表头复用 `.th-head`：排序按钮后增加 `.th-filter` 32px 漏斗按钮，属性与域名页一致（`aria-label` 含列名与已选计数、`aria-haspopup="dialog"`、`aria-expanded`、`aria-pressed`、`data-filter-key`）；激活时使用主色图标与 `--c-primary-soft` 底；`useColumnOrderDrag` 已忽略 `.th-filter`，不启动列拖动、不误触排序。
- `table-prefs.ts` 为 `account`、`provider`、`status`、`skipSync` 重新核算默认/最小列宽，保证表头文案、排序图标、32px 漏斗与列宽把手安全区不重叠、不溢出；已存宽度低于新最小值时由 `clampColumnWidth` 自动夹取。其他列配置不变。
- 账号列表头排序图标、列宽拖拽、显示选项隐藏/调序与宽度持久化保持原协议；隐藏可选列 `skipSync` 时仍保留 `sync` 列筛选与 chip。

### 列头气泡与窄屏底部抽屉

- 列头气泡使用 `ColumnFilterPopover` 锚定对应 `.th-filter`，默认 320px × 380px（视口不足夹取），宽度可调 280–720px 并按账号页存储键 `domain-dashboard.account-filter-popover-width:column` 持久化；无重复标题，顶部为可排序列升序/降序条（账号 4 个列头字段均可排序）与搜索+原序/名称/计数选项排序，批量行全选/反选/重复项/唯一项/ⓘ说明，唯一滚动值清单与行悬停“仅看此项”，底栏 `filterX` 清除筛选 + 导出 N 菜单（计数 CSV / 筛选结果直接导出 XLSX）+ 完成；即时生效。
- 窄屏（`max-width: 800px`）工具栏“列筛选”按钮（带已选列值数徽标与可访问名）打开原生 `<dialog>` 模态底部抽屉 `FilterGroupTabsPanel`（`FilterBottomSheet`，label `筛选账号`，全宽贴底、标题/关闭、遮罩与焦点圈定、4 个带已选计数徽标的字段页签、方向键/Home/End、≤360px 2×2 网格，一次一个字段；行高 44px，左滑 84px 裁剪揭示“仅看此项”且保留 Tab 聚焦自动展开的可访问等价入口；清除跨 4 字段并保持打开；导出菜单/完成；不再使用锚定分组面板或窄屏宽度持久化）。账号表头漏斗窄屏仍可用，点击打开单字段底部抽屉（标题“筛选字段名”）。
- 工具栏现有“筛选”按钮更名为“条件筛选”，保留 `filter` 图标、生效条件数徽标与可访问名（如“条件筛选，2 条条件已生效”与无条件的“条件筛选”），标题说明与列筛选同时生效；条件面板标题仍为“筛选账号”，行为不变，重叠说明按上文接入。

### 样式与复用

- 复用 `.th-filter`、`.popover-panel`/`.popover-arrow`/`.popover-body`/`.panel-actions`、`.filter-condition-*`、`.filter-option-*`、`.filter-group-tabs`、`.filter-popover-footer`、`.filter-layer-note`、`.chip`/`.chips-row`、`.filter-trigger-count`；不新增近似表格或私有单元格 CSS。需要新增/调整样式时只扩展共享层并同步 `DESIGN.md`、`frontend-table-design.md` 与 `apps/web/src/components/table/README.md`。

## 机制图

```mermaid
flowchart LR
  URL["URL 参数：q / 重复 accountId·provider·status·sync / condition+match / 排序分页"] --> READ["readAccountFilters 规范化"]
  READ --> EXCEL["Excel 列头层：字段内 OR、字段间 AND（即时生效）"]
  READ --> CF["Cloudflare 条件层：match all/any（草稿→应用）"]
  EXCEL --> FILTER["filterAccounts：q AND 列头层 AND 条件层<br/>账号页列表 / 计数 / 选择 / 导出共用"]
  CF --> FILTER
  EXCEL --> SUMMARY["统一 chips：搜索 + 条件 chips + 4 字段列筛 chips"]
  CF --> SUMMARY
  SUMMARY --> CLEAR["单 chip / 各层清除 / 顶部与空态清除全部"]
  CLEAR --> URL
  FILTER --> TABLE["账号表、摘要计数、工具栏导出、气泡导出 N"]
  FILTER --> API["GET /export/accounts：同两层严格校验与匹配"]
```

```mermaid
sequenceDiagram
  participant U as 用户
  participant E as Excel 列头层
  participant C as Cloudflare 条件层
  participant P as AccountsPage
  participant S as shared filterAccounts / 导出 API

  U->>E: 点击表头漏斗，勾选/全选/反选/仅看此项/清除
  E-->>P: 写重复列参数与 page=1（保留 condition/match/q）
  P->>S: 列出当前账号 + 内存计算各列计数与匹配结果
  S-->>P: 返回两层 AND 结果与计数
  U->>C: 打开条件筛选，把生效条件复制为草稿
  C-->>P: 草稿修改不改 URL、chips 与结果
  alt 应用筛选或文本框 Enter
    C-->>P: 规范化写 condition/match 与 page=1（保留列参数）
  else 关闭 / Esc / 点外
    C-->>P: 丢弃草稿，保留生效条件
  end
  P->>S: 重新计算列表、计数、chips；导出时携带两层参数
  S-->>P: 更新账号表、摘要与导出文件（与页面结果一致）
```

## 关键决策与替代方案

- **双入口高标准（采用）** vs 仅补列头或替换条件层：用户明确要求在保留现有条件筛选的前提下按最高标准补齐漏斗；两层分工覆盖“可见列值快筛”和“全量字段动态条件”，代价是状态、摘要与验收成本上升，通过统一 URL/清除/重叠说明收敛。
- **4 列漏斗映射 4 个条件字段（采用）** vs 只给 2 个直接枚举列：账号列与注册商/连接状态/跳过全量都能按值多选收窄，并与同字段重叠说明一一对应；文本资料列高基数且不属筛选字段，不加漏斗，文本搜索/条件由搜索框和条件面板承担。跳过全量按 `accountSkipPreview` 4 种原因取值，而非仅按复选框状态，确保与条件层、导出和服务端匹配同一口径。
- **复用重复参数，旧单值链接落入列头层（采用）** vs 独立参数命名空间：URL 与域名页 Excel 层一致、简洁；旧单值链接的筛选结果不变，只是展示到列头层；存在 `condition` 时旧单值不再忽略而是参与两层 AND，语义更可预测。独立命名空间会拉长 URL 并偏离双入口参数模型，故不采用。
- **内存计算列计数（采用）** vs 新增服务端 facets 接口：账号列表本就全量返回并客户端筛选，内存计算可保持分面语义（排除当前字段、保留其余层）且无新接口/迁移成本；未来账号量级导致客户端计算成为瓶颈时再迁移到服务端。
- **气泡/分组底栏直接导出 XLSX（采用）** vs 打开导出弹层：账号页现有导出为工具栏 Split Button 直接导出，无范围弹层；列头底栏复用同一 `exportAccountsNow("xlsx")`，关闭浮层后导出当前筛选结果并复用现有提示，避免新增弹层流程与状态。
- **窄屏增加“列筛选”工具栏入口（采用）** vs 仅依赖表头漏斗：账号表窄屏仍是可横滚表格，表头漏斗仍可用，但为满足双入口高标准“窄屏两个互斥可达入口”的要求并避免长距离横滚查找，提供与域名页相同的分组页签面板。

## 失败与回滚

- 无数据库迁移、无外部 API 调用、无账号数据写入；改动为共享纯函数/导出 schema 扩展、页面 UI 与文档同步。
- 客户端对非法/未知/空列值与条件宽容忽略并保持其余合法参数；导出 API 对非法列值/ID/条件/`match` 返回 `400 VALIDATION_ERROR` 且不产生文件；导出失败沿用现有 toast 且不篡改列表、筛选与 URL；`skipFreshMinutes` 未返回或为 0 时 `fresh` 显示说明且不匹配，不静默改值。
- 若上线后发现严重布局或契约问题，可回退列头层函数/表头/气泡与分组面板接线、导出 schema 放宽与新文档，恢复到仅条件筛选；旧链接在新旧版本下均可筛选同一批账号（回退后多值列参数会按旧严格 schema 被拒绝，属可接受的回滚边界）。
- 并行改动保护：工作区存在名称服务器批次页面与 `table-prefs.ts` 的未提交修改；涉及共享文件只做定点增量编辑，提交前只暂存本次 hunk，不覆盖/回退其他改动。

## 验证计划

- 自动化：`pnpm typecheck`、全量 `pnpm test`（shared 列头层/旧链接/schema 严格校验、server 导出双层与 400、web 解析/摘要/计数与组件辅助）、改动文件 Biome、`pnpm build`（含首屏预算）、`pnpm openapi:generate` 与契约校验；`pnpm check` 若存在既有/并行 lint 阻塞则如实记录并保持用户文件不动。
- 隔离实例（独立端口与数据目录，不触碰生产数据）桌面 1280+ 与窄屏 393/320 走查：4 个表头漏斗与命中区/列宽量测、列头气泡打开/调宽持久化/点外/Esc/完成回焦/清除/全选/反选/仅看此项/悬停推开计数、列头层与条件层 AND、同字段交集与重叠说明、计数排除当前字段、统一 chips 与各层清除范围、顶部/空态清除全部、旧单值链接与非法参数、工具栏/气泡 XLSX 与 CSV 导出结果与页面一致、API 严格 400 与重复参数、窄屏双入口/分组页签/互斥回焦/无横向溢出、选择/批量/分页/排序/列顺序/显示选项/吸底表尾与滚动条回归、控制台与服务端日志无异常；实际查看截图。
- 实际入口 `http://127.0.0.1:8765/`：按项目常驻服务规则，重启前确认当前模式并获用户确认；同模式隐藏窗口重启后核验 `node scripts/ops.mjs status --json`（`running=true`、`status=ok`、`mode`/`bindHost`/`port`/`authMode` 与预期一致、`buildChanged=false`）与独立调用复核进程/端口/健康，打开 `/accounts` 检查本次改动、控制台与服务端日志；用户验收通过后再提交与同步。
- 证据产物放仓库外目录（如 `dd-account-dual-filter-evidence/`），不提交入库；RTM 记录实际命令退出码与截图路径。

## 验证结果

- 自动化：`pnpm typecheck`、shared 13 文件/72 项、web 24 文件/114 项、server 64 文件/471 passed + 2 skipped、改动文件 Biome、`pnpm build`（首屏 371.38 kB / 114.33 kB gzip，预算通过）、`pnpm openapi:generate` 均通过；`pnpm check` 全量 lint 受既有/并行未跟踪原型与并行文件影响按实际结果记录，不改动用户文件。
- 隔离实例：`127.0.0.1:8788` + 独立临时数据目录（复制数据库并注入覆盖认证失败/需要处理/未检查/手动跳过/近期已同步的合成账号）走查功能断言 150/150 通过，覆盖 1280 默认/最小列宽几何与单元格边界、4 列气泡全交互与宽度持久化、两层 AND/同字段交集/重叠说明/zero 结果保持气泡、计数排除当前字段、统一 chips/各层清除、旧单值链接与非法参数、API 400 与重复参数/旧参数、工具栏与气泡 XLSX 下载、表格排序/选择/批量/分页/列拖动不误触/隐藏列、393/320 窄屏双入口与分组页签/条件两行布局/无页面横滚/回焦；高频自动化触发临时实例 300 次/分钟限流产生 429 资源日志（仅 console 汇总项失败，不影响功能断言），重启隔离实例后的节流 `console-check.py` 为 0 控制台错误、0 异常响应、服务端错误日志 0 行；实际查看截图见证据目录。
- 证据目录：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-account-dual-filter-evidence/`（仓库外，不提交）；生产 8765 已按原模式隐藏窗口重启（PID 26828，`lan + password`、`0.0.0.0:8765`、`buildChanged=false`），实际入口 `/accounts` 返回 200、`webBuildId` 与健康接口一致（`my1h4xl6-qrvdj4nv`）、未登录显示登录页、控制台 0 错误、无 ≥400 响应；用户于 2026-12-24 验收通过。
- 附带修复：`useAnchoredPopover` 原先将 `body`/静态祖先误认为定位容器导致根级挂载的列头气泡使用绝对坐标跑到视口外；现仅在 `offsetParent` 为真实定位祖先时使用容器坐标，否则退回视口 `fixed`，域名/条件/显示选项气泡定位保持原行为。
