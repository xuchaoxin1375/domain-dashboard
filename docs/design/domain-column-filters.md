# 域名列表列头多选筛选设计（简化 Excel 轻量版）

- 状态：Implemented（2026-12-23 按 SPEC-0028 实现并完成自动化/隔离/实际入口验证，用户验收通过；2026-12-23 后续调整：移除“到期”列头漏斗与窄屏分组项，保留到期排序与兼容用 `expiry` URL/API 过滤及可移除 chip；2026-12-23 增强：按 SPEC-0030 统一始终显示搜索框并增加作用于当前可见选项的“全选/反选”；2026-12-23 布局改版：按 SPEC-0031 统一固定 380px 高度、图标化顶部操作栏替代标题、固定搜索与底栏、行悬停“仅看此项”，窄屏改为字段页签面板，详见 [域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md)；2026-12-23 反馈修订：筛选弹窗支持宽度调整与持久化，底栏改为左下角“清除筛选”+ 右侧“导出 N”（打开既有导出范围弹层预选筛选与 XLSX）+ 主按钮“完成”，顶部操作栏收敛为“全选(N)/反选”；2026-12-24 按 [SPEC-0036](../specs/0036-dual-filter-entry.md) 升级为双入口高标准：本页 Excel 列头值筛保留为普通标准默认层，另增 Cloudflare 工具栏条件层，两层按 AND 叠加并统一摘要/URL/API，详见 [域名列表双筛选入口与可复用筛选原语设计](dual-filter-entry.md)）；2026-12-24 后续按 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) 对齐原型：桌面列头气泡增加可排序列升序/降序条、搜索+原序/名称/计数选项排序、重复项/唯一项与说明浮层、导出菜单（计数 CSV/筛选结果）；窄屏改为原生 `<dialog>` 模态底部抽屉、字段页签、左滑“仅看此项”及 Tab 聚焦等价入口，不再使用锚定分组面板与窄屏宽度持久化。
- 日期：2026-12-23
- 关联：[SPEC-0028：域名列表列头多选筛选](../specs/0028-domain-column-filters.md)、[前端表格设计与开发规范](frontend-table-design.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[表格筛选与批量操作差距清单与方案](table-filter-bulk-gap-inventory.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)
- 规范依据：`admin-console-design` 技能的 `references/table-operation-styles.md`（表格数据操作风格：Cloudflare、NewAPI、Excel 及轻量变体）中“Excel 轻量版（yacd 类列头筛选）”与“混用规则”；`frontend-design` 技能的 `references/modal-window.md`（弹窗与浮窗结构）中锚定气泡规范。

## 参考实现与复用清单（表格改动门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 现有工具栏筛选/生效 chips/URL 状态；[`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx) 三段式筛选气泡外壳（账号页筛选现由 [`FilterConditionsPanel.tsx`](../../apps/web/src/components/table/FilterConditionsPanel.tsx) 组合）；[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 的 `SortHeader`/`.th-head`/`.th-sort`/`.th-info` 与列宽协议；[`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx) 的锚定三段式即时偏好气泡；[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 的筛选面板与 chips 写法 |
| 复用原语 | `AnchoredPopover` + `useAnchoredPopover` + `popover-position.ts`；`.popover-panel`/`.popover-arrow`/`.popover-body`/`.panel-actions`/`.panel-title`；`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`、`useColumnOrderDrag`、`useTablePrefs`；`.data-table`、`.th-head`、`.th-sort`、`.th-info` 的 32px 表头按钮与焦点样式；`.toolbar`、`.search-field`、`.chips-row`/`.chip`、`.empty-state`、`PageHeader` |
| 新增共享层 | `ColumnFilterPopover` 与 `FilterOptionList`（列头筛选气泡与复选值清单），以及 `.th-filter`、`.column-filter-*` 共享样式；`useColumnOrderDrag` 忽略 `.th-filter`；`AnchoredPopover` 保留现有定位/关闭语义并增加滚动重定位（表格横滚时气泡跟随锚点）。2026-12-23 按 SPEC-0031 改为固定 380px 外框、图标化操作栏、固定搜索/底栏与“仅看此项”，详见 [域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md) |
| 与参考实现的差异 | 触发点从工具栏按钮改为表头漏斗；面板默认宽 320px（值清单，不需要 520px 字段网格），支持拖动/键盘调整到 280–720px 并持久化；多选值清单 + 出现次数 + 即时生效，无“应用/取消”底栏；底栏左下角清除筛选、右侧导出 N（当前筛选结果总数，打开既有导出范围弹层预选筛选与 XLSX）与完成；桌面端移除工具栏“筛选”按钮，卡片视图与 ≤800px 窄屏保留字段页签筛选入口；旧 URL 单值参数继续兼容为单元素数组；`AnchoredPopover` 渲染在表格卡片外的包裹容器中避免被 `.table-card { overflow: hidden/clip }` 裁剪 |
| 2026-12-23 布局增强 | 按 [SPEC-0031](../specs/0031-filter-popover-fixed-frame.md) 与 [域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md)：列头与窄屏面板统一固定 380px 高度；顶部图标化分段操作栏（全选/反选）替代重复标题；底栏左下角清除筛选、右侧导出计数与主按钮完成；搜索/操作栏/页签固定，仅 `.filter-option-body` 滚动；行悬停“仅看此项”；窄屏改为 4 个字段页签 + 单字段面板；`useAnchoredPopover` 观察文档尺寸变化重定位；筛选弹窗宽度可调并持久化（列头默认 320px/280–720px，窄屏默认 520px/360–760px） |

## 目标与用户结果

- 桌面域名表（`/domains`）的 4 个筛选维度（域名状态、账号状态、注册商、账号）改为 Excel 轻量版列头筛选：在对应列表头放漏斗按钮，点击打开锚定该列标题的小面板，面板内按当前范围列出该列可选值、出现次数与值搜索，复选多值后立即生效。到期列保留表头排序，但不再提供漏斗与窄屏分组筛选（真实数据多为正常且 30 天外，面板常为空）；概览“查看即将到期”的 `/domains?expiry=30d` 仍按 URL/API `expiry` 条件过滤并显示可移除的“到期时间”chip。
- 收起所有筛选面板后，用户仍能从工具栏下方的生效条件 chips 读懂当前筛选并逐项移除或“清除全部”；激活列的漏斗有高亮与可访问状态，不把筛选状态只藏在图标颜色里。
- 桌面保留顶部全局搜索、域名分类下拉、表头排序、分页、导出与批量条；单行工具栏按容器宽度自适应（见 [域名列表工具栏自适应露出常用操作设计](domain-toolbar-adaptive.md) 与 [SPEC-0050](../specs/0050-domain-toolbar-adaptive.md)）：紧凑档条件筛选/列筛选（可用时）/显示选项/按清单勾选/全选当前筛选结果/视图切换在“更多操作”弹窗；中档行内显示条件筛选与显示选项，弹窗保留列筛选/按清单勾选/全选当前筛选结果/列表视图；宽档再行内显示视图切换，表格视图“更多”保留列筛选（卡片视图可用时）/按清单勾选/全选当前筛选结果（有当前筛选结果时）并因多动作保留“更多”（仅结果为空只剩按清单勾选时回放行内）；卡片视图因没有表头，始终在“更多操作”弹窗内保留“列筛选”动作作为等价入口，使用同一组多选语义（窄屏表格视图与“更多操作”弹窗也保留该入口）。
- 筛选查询继续写入 URL、刷新/返回可还原；筛选结果与导出使用同一多值语义。

## 非目标

- 不复刻 Excel 完整版：不做按颜色/按条件筛选、分组折叠、导出当前筛选到新表或协作可见性；排序条、选项排序、重复项/唯一项、说明与导出菜单已按 SPEC-0039 纳入（见 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md)）；搜索框已按 SPEC-0030 统一始终显示，“全选/反选”仅作用于当前可见选项并保留搜索外已选值（原非目标已由 [SPEC-0030](../specs/0030-domain-filter-bulk-actions.md) 增强取代）。
- 不新增 TLD、自动续费、锁定、隐私、最后同步、名称服务器等筛选列；本页 Excel 列头层只保留域名状态、账号状态、注册商、账号 4 个筛选入口（到期列头筛选入口已按用户反馈移除，保留兼容查询与 chip）。域名列仍用顶部全局搜索关键词查跨列名称，不在列头做文本条件构建器；双入口的 Cloudflare 条件层字段（含域名文本/到期时间）按 [双筛选入口设计](dual-filter-entry.md) 单独维护。
- 不改变账号页筛选器（账号页采用 Cloudflare 完整版条件构建器，见 [账号页 Cloudflare 风格条件筛选设计](account-cloudflare-filters.md) 与 [SPEC-0034](../specs/0034-account-cloudflare-filters.md)）；不改变显示选项三页签、列宽/列顺序协议、表格视觉密度、行右键菜单、批量条与详情抽屉。
- 不改变服务端分页、排序字段、域名分类（`bucket`）口径、`attention` 视图、忽略认证失败账号设置、导出列结构或数据库结构。
- 不实现服务端持久化筛选偏好；筛选状态仍只来自 URL。

## 交互与筛选语义

### 列头入口与面板

| 列（列 key） | 面板选项 | URL 参数 | 排序/帮助共存 |
| --- | --- | --- | --- |
| 域名状态（`status`） | `NORMALIZED_STATUSES`，标签 `STATUS_LABELS` | `status` 可重复 | 排序 + 状态判断标准 info 按钮 + 漏斗 |
| 账号状态（`accountStatus`） | `DOMAIN_ACCOUNT_DISPLAY_STATUSES`，标签 `DOMAIN_ACCOUNT_STATUS_LABELS` | `accountDisplayStatus` 可重复 | 无排序 + 漏斗 |
| 注册商（`provider`） | `PROVIDERS`，标签 `PROVIDER_LABELS` | `provider` 可重复 | 排序 + 漏斗 |
| 账号（`account`，可选列） | 账号列表（`useAccounts` 的 `id/label`） | `accountId` 可重复 | 无排序 + 漏斗 |

- 列头漏斗使用独立 `<button class="th-filter">`，32×32 命中区、图标 14px、`aria-label` 例如“筛选注册商”；激活时设置 `aria-pressed="true"` 并在可访问名与 `title` 中带“已选 N 项”，视觉使用主色图标与 `--c-primary-soft` 底；与排序按钮、状态 info 按钮、列宽把手各自独立命中区，互不重叠。列拖动忽略 `.th-filter`。
- 点击漏斗打开 `ColumnFilterPopover`（复用 `AnchoredPopover`，默认 `maxWidth=320`，`role="dialog"` + 可访问名“筛选注册商”）：固定高度 380px（视口不足时夹取），默认宽度 320px、可通过右缘把手拖动或键盘调整到 280–720px（Home/End 边界、Enter/双击恢复并清除存储，`<=640px` 隐藏把手，存储键 `domain-dashboard.filter-popover-width:column`），不显示重复标题；顶部为两列等宽图标化操作栏（三态全选(N) checkbox、`swap` 反选），下方始终显示值搜索，唯一滚动 `.popover-body.filter-option-body` 放复选值清单，底栏固定为左下角 `trash` 图标“清除筛选”（无已选禁用）、右侧 `fileDown` 图标“导出 N”（N 为当前筛选结果总数，0 时禁用；点击关闭面板并以 `filtered` 范围 + XLSX 打开既有导出范围弹层）与 `check` 图标主按钮“完成”。已选摘要保留为 `sr-only` `aria-live` 播报。搜索框不再按候选数量决定显隐（SPEC-0030）。同一时间只打开一个列筛选气泡；打开列筛选会收起显示选项/窄屏筛选，反之亦然；隐藏当前列时关闭对应气泡但保留已生效筛选与 chips。
- 值清单每项为原生 checkbox + 标签 + 右对齐出现次数；行悬停或键盘 `:focus-visible` 时右侧显示蓝色“仅看此项”，点击通过 `onSelectionChange([id])` 只保留该字段该值（其他字段筛选不变）。选项顺序按固定枚举/账号列表顺序，只显示“出现次数 > 0 或当前已选”的值（已选值计数为 0 仍保留以便取消）。值搜索按标签与值忽略大小写过滤，搜索变化时列表滚回顶部，清除按钮恢复完整列表并回焦输入框；无匹配显示“没有匹配的选项”；当前范围没有任何可选值且无已选值时显示“当前范围内没有可选值”。操作栏的全选/反选只作用于当前搜索过滤后可见的选项，搜索外已选值保持不变；清空只清当前字段；批量与行级快捷动作一次规范化写入 URL 并保持面板与焦点（详见 [域名筛选器统一搜索与全选/反选设计](domain-filter-search-bulk.md) 与 [域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md)）。
- 勾选/取消立即写入 URL（`replace`）并回到第 1 页，面板保持打开、焦点留在触发的 checkbox/按钮；同一字段多选为 OR，不同字段/搜索/分类/账号认证失败忽略口径之间为 AND。底栏“清除筛选”立即移除该列参数并保持面板打开。底栏“导出 N”打开既有导出范围弹层（“全部域名（当前筛选）”与 XLSX 默认选中，取消不请求）；底栏不设“应用/取消”；Esc/点击面板外/再次点击漏斗关闭（Esc 回焦漏斗，点外不抢焦点），关闭不回滚已生效选择。
- 勾选/取消/清空触发的 facets 刷新保留上一份出现次数（`placeholderData`），新结果到达前不回退为全量兜底选项、不插入加载行，选项 DOM 节点与焦点保持原位；仅首次无数据时显示加载提示且不渲染复选值，操作栏显示 `全选(…)` 并禁用，数据就绪后一次性显示最终清单；错误态仍显示可勾选兜底清单与重试。搜索框始终存在且不随候选数量或加载状态插入/移除。
- 激活列的筛选状态通过 `aria-pressed`、漏斗高亮、可访问名计数与工具栏下方 chips 共同表达；每个有生效值的字段显示一个 chip（`域名状态：正常、即将到期`；超过 2 个值显示前两个 +“等 N 项”，`title` 给出完整列表；点击移除清空该列全部值）。保留搜索、分类、`attention` 与仅看已选 chip 及“清除全部”。

### 顶部工具栏与窄屏

- 桌面（>800px）：移除域名页工具栏“筛选”大面板；按 SPEC-0048/SPEC-0050 工具栏保持单行自适应（分类下拉 + 内联搜索 `q` 250ms 防抖 + 右对齐“更多”）：容器 `<740px` 时显示选项/视图切换/按清单勾选/条件筛选与卡片视图列筛选均在“更多操作”弹窗；`740–919px` 行内显示条件筛选与显示选项，弹窗保留列筛选（卡片视图）/按清单勾选/全选当前筛选结果/列表视图；`≥920px` 再行内显示视图切换，表格视图“更多”保留列筛选（卡片视图）/按清单勾选/全选当前筛选结果（有结果时）并保留“更多”（仅结果为空只剩按清单勾选时回放行内）；卡片视图不显示顶部控制条，排序、选择本页全部、卡片简洁/详细切换与查看判断标准统一在“更多操作”弹窗提供（窄屏表格视图使用表头入口，不再保留 `.mobile-sort`/`.mobile-select-all`）；桌面卡片视图简洁模式“更多字段与操作”为推开式右侧抽屉、窄屏为模态底部弹窗（见 [域名卡片显示模式设计](domain-card-display-mode.md) 与 [SPEC-0049](../specs/0049-domain-card-display-mode.md)）。顶部搜索查跨列关键词，列头筛选按列枚举值，两者分工不同、不重复同一条件。
- 窄屏（≤800px）与卡片视图：“更多操作”弹窗内提供“列筛选”动作（有生效列筛选时显示已选计数徽标；`expiry` 不计入该计数），点击关闭弹窗并打开原生 `<dialog>` 模态底部抽屉 `FilterGroupTabsPanel`/`FilterBottomSheet`（≤800px 全宽贴底、桌面卡片视图 `>=801px` 为 560px 居中贴底；`height: min(660px, calc(100dvh - 24px))`、遮罩、拖动条、标题/关闭、焦点圈定与回焦），4 个字段页签（域名状态/账号状态/注册商/账号，带已选计数徽标、方向键/Home/End、≤360px 2×2 网格），一次只显示当前字段的排序条/搜索与选项排序/批量行/说明/唯一滚动清单（行高 44px，左滑 84px 揭示“仅看此项”并保留 Tab 聚焦展开的可访问等价入口）；底栏固定跨字段“清除筛选”、导出菜单与“完成”；关闭/Esc/遮罩回焦“更多”按钮，≤800px 与 390/320 无页面横向溢出。
- 到期条件兼容与 chip：`DOMAIN_COLUMN_FILTERS` 与窄屏分组不再含 `expiry`；URL/query 的 `expiry` 多值解析、列表/导出/统计过滤、facets 对其他字段的计数与客户端“仅看已选”到期窗口语义保持不变。概览“查看即将到期”进入 `/domains?expiry=30d` 时在工具栏下方显示“到期时间：30 天内”字段级 chip，可单独移除；“清除筛选”与按清单勾选继续清空 `expiry`。`GET /api/v1/domains/facets` 响应仍保留 `expiry` 字段以兼容既有契约，但界面不再消费该分组的计数。
- 列头隐藏的可选列（当前为“账号”）：列隐藏后不显示入口，已生效的 `accountId` 筛选与 chips 保留；通过 chip 或“清除全部”移除，或在显示选项中重新显示账号列后编辑。多账号筛选不显示单账号作用域条；仅恰选 1 个账号时保留现有账号作用域条（“查看全部域名”清空 `accountId`）。

### 多值 URL 与状态

- 多值参数采用重复 query 键：`?status=active&status=expiring&provider=spaceship&page=1`；旧单值链接 `?status=active` 仍有效并解析为单元素数组；未知/无效值忽略、重复值去重、`expiry=all` 视为未筛选；写 URL 时按固定选项顺序规范化。
- 搜索、分类、排序、分页、导出（`scope=filtered`）继续使用同一查询对象；`selectedOnly` 的客户端筛选按同样的 OR/AND 与到期窗口规则匹配。选择跨筛选保留与隐藏已选计数语义不变。
- 空结果：`hasFilters` 检查数组非空；账号认证失败与分类冲突提示、无匹配空态及清除入口保持；无筛选且无数据时仍为空库引导。

## API 契约变更

- `GET /domains`、`GET /stats/summary`、`GET /export/domains.csv|xlsx` 的 `provider`、`accountId`、`accountDisplayStatus`、`status`、`expiry` 接受单值或重复 query 参数（数组）；同一字段内 OR、字段间 AND；其他参数语义不变。非法枚举值仍返回 `400 VALIDATION_ERROR`。`expiry=all` 兼容为不筛选。
- 新增 `GET /api/v1/domains/facets`：查询参数与 `GET /domains` 的筛选字段相同（`q`、`provider`、`accountId`、`accountDisplayStatus`、`status`、`expiry`、`attention`、`bucket`；忽略分页/排序）。响应：

```json
{
  "provider": [{ "value": "spaceship", "count": 12 }],
  "accountId": [{ "value": "a1b2…", "count": 8 }],
  "accountDisplayStatus": [{ "value": "normal", "count": 20 }],
  "status": [{ "value": "active", "count": 18 }],
  "expiry": [{ "value": "7d", "count": 2 }]
}
```

- 计数口径：每个字段的出现次数在当前 `q`、`bucket`、`attention`、忽略认证失败账号设置与**其他**筛选字段条件下统计，排除该字段自身的已选值（使同一字段继续追加/取消选项时计数不被自身收窄）；仅返回 `count > 0` 的值；无伪造计数。到期窗口存在重叠（7 天包含于 14/30 天），计数按各窗口定义独立统计，结果为所选窗口并集。前端在列筛选/窄屏字段页签面板打开时按当前查询请求 facets（React Query 缓存查询键），失败时面板内显示可读错误与“重试”按钮，仍可勾选值但不显示计数。

## 机制图

```mermaid
flowchart TB
  U["用户点击列头漏斗或窄屏“筛选”"] --> T["打开气泡并记录 anchorRef<br>aria-haspopup=dialog / aria-expanded / aria-pressed"]
  T --> Q["按当前查询请求 GET /domains/facets<br>排除当前字段的计数"]
  Q --> P["固定 380px 气泡：图标化操作栏 + 搜索 + 唯一滚动值清单 + 固定底栏完成"]
  P --> C{"勾选 / 清空 / 关闭"}
  C -->|勾选或清空| W["URL 写入重复参数（replace，page=1）<br>保留面板与焦点"]
  W --> L["列表查询 + facets 重新请求<br>chips / 漏斗激活态 / 结果计数同步"]
  C -->|Esc / 点外 / 再次点击| X["关闭气泡；Esc 回焦漏斗，点外不抢焦点<br>已生效选择不回滚"]
  W --> E["导出当前筛选 / 仅看已选客户端筛选<br>使用同一多值 OR + 字段间 AND 语义"]
  U --> N["窄屏或卡片视图：工具栏“列筛选”按钮<br>打开字段页签底部抽屉，一次只显示当前字段"]
  N --> P
```

## 关键决策与替代方案

- **列头层保持即时生效，独立于 Cloudflare 条件层**：按用户确认采用 Excel 轻量版；每个列头面板只改一个字段，无需跨字段草稿事务，即时生效减少一次点击，并与 yacd/电子表格习惯一致。2026-12-24 按 [双筛选入口设计](dual-filter-entry.md) 新增的工具栏 Cloudflare 完整版条件层采用草稿/应用模型，与列头层按 AND 叠加并共用锚定外壳原语；本页只规定列头 Excel 层，不再把两种入口视为互斥。
- **多值参数用重复 query 键并兼容旧单值**：重复键是 URL/查询解析的标准数组表达，旧链接与既有契约测试的 `?status=active` URL 继续可用；不引入逗号编码歧义。`DomainListQuery` 改为数组类型后，服务端条件构造统一为字段内 `or(...)`、字段间 `and(...)`。
- **新增 facets 端点而不是复用 `/stats/summary` 或前端估算**：`/stats/summary` 面向概览统计且缺少账号状态分面/部分状态计数，前端只拿当前页无法准确计数；独立 facets 端点复用同一 `domainWhere`（排除当前字段）保证与列表/导出语义一致，打开面板时才请求，避免每次列表刷新都带计数开销。
- **桌面表格移除顶部筛选按钮、卡片/窄屏保留分组入口**：满足 skill“同一条件不叠加两套入口”的混用规则，同时在无表头的卡片视图保持等价可达；账号列隐藏时只保留 chips/清除而不是另造第二入口。
- **chips 按字段汇总而不是每个值一条**：多账号/多状态选择会产生大量 chip 挤压页面；按字段汇总并通过面板继续编辑单项，清除 chip 清空该字段，保留可读状态与一键清除。账号页的搜索/分类/attention/仅看已选 chips 保持不变，多值字段 chip 按“前 2 项 + 等 N 项”汇总。
- **不引入第三方数据网格或浮层库**：复用项目 `AnchoredPopover` 与表格原语，避免首屏体积与样式分叉；仅补共享 `ColumnFilterPopover` 与 `.th-filter` 样式。

## 失败与回滚

- 服务端无数据库迁移与数据写入；回滚只需回退本次共享 schema/服务端路由/查询、前端页面与样式、OpenAPI 快照与文档。`DomainListQuery` 内部改为数组后，回滚即恢复单值参数解析。
- Facets 请求失败或超时：面板显示错误与重试，不清空已选值、不伪造 0 计数；列表查询仍可独立成功并应用筛选。列表请求失败沿用现有“筛选条件已保留，可重试”错误态。
- URL 含非法/重复/旧格式参数时容错为忽略无效值、去重、单值转数组；面板打开期间抽屉/显示选项/窗口尺寸变化触发重定位，推开式抽屉仍按既有几何避让，不提升层级遮挡抽屉。
- 可选列隐藏或列重排后仍保留已生效筛选；重新显示该列可再次编辑，chips 始终可清除。

## 验证计划

- `pnpm openapi:generate` 更新快照；`pnpm check`（shared/server/desktop/web/ops/windows/electron 测试与 Biome/TypeScript）与 `pnpm build`（首屏预算）通过。
- 共享/服务端测试覆盖单值与重复参数解析、去重/非法值、字段内 OR 与字段间 AND、多值导出过滤、facets 计数排除自身/遵循其他条件与分类设置、旧测试查询类型更新。
- 前端单测覆盖筛选 URL 读写/规范化、chip 汇总、客户端 `matchesClientFilters` 多值 OR/到期窗口、选项搜索与“保留已选零计数”规则；构建设施无新增一次性表格样式。
- 实际入口 `http://127.0.0.1:8765/` 重启加载最新构建后走查 1280+ 与 390：筛选弹窗宽度拖动/键盘/恢复与刷新持久化、底栏左下角清除筛选与右侧导出计数/完成单行、导出打开既有范围弹层预选筛选与 XLSX、列头文案/排序/帮助/漏斗/列宽把手命中区互不重叠且文案不溢出；气泡锚定/上下翻转/抽屉避让/Esc/点外/回焦；多选即时更新 URL/列表/chips/计数与面板内保持；清除当前字段与清除全部；隐藏账号列、刷新与返回还原、导出当前筛选；窄屏分组面板与无横向溢出；列宽/列顺序/排序/右键菜单/批量条回归；实际查看截图并记录控制台与日志无错误。
