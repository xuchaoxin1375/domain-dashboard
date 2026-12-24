# 账号页 Cloudflare 风格条件筛选设计

- 状态：Implemented（2026-12-24 用户确认规格并纳入 T-05；实现、隔离验证、用户验收与生产 8765 同模式重启加载最新构建均已完成；2026-12-24 通用条件核心与 `FilterConditionsPanel`/`FilterConditionChips` 已抽为共享可复用原语并由账号页与域名双入口共用，账号页条件层行为保持；2026-12-24 按 [SPEC-0038](../specs/0038-account-dual-filter-entry.md) 升级为双入口高标准：保留本 Cloudflare 条件层，新增 Excel 列头漏斗层（账号/注册商/连接状态/跳过全量），旧单值 `provider/status/sync` 链接改由列头层承接且结果等价，条件层只解析 `condition`/`match`，详见 [账号列表双筛选入口设计](account-dual-filter-entry.md)）
- 日期：2026-12-24
- 关联：[SPEC-0034：账号页 Cloudflare 风格条件筛选](../specs/0034-account-cloudflare-filters.md)、[前端表格设计与开发规范](frontend-table-design.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)
- 规范依据：`admin-console-design` 技能的 `references/cloudflare-filter.md`（Cloudflare 筛选器标准）与 `references/table-operation-styles.md`（表格数据操作风格）；完整版参考实现为技能内的 `assets/sources/fable5.1-high/src/components/filter/FiltersPanel.tsx` 与 `filterModel.ts`

## 参考实现与复用清单（表格改动门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx) 与 [`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts) 三段式锚定外壳；技能 `fable5.1-high` 的 `FiltersPanel.tsx` / `filterModel.ts` 条件构建器与 chips；[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 现有工具栏、chips、账号表与导出接线 |
| 复用原语 | `AnchoredPopover`（`aria-haspopup="dialog"`、`aria-expanded`、`aria-controls`、箭头、视口夹取、上下翻转、点击外部/Esc 关闭、文档尺寸变化重定位）；`.popover-panel` / `.popover-body` / `.panel-actions`；`.toolbar`、`.chips-row` / `.chip`、`.btn` / `.btn-secondary` / `.btn-ghost` / `.btn-primary`、`.icon-btn`、`.select`、`.input`；`PageHeader`、`SplitButton`、`TableScrollbar`、`TablePagination`；账号表继续复用既有列宽/列顺序/选择/批量协议与 `AccountStatusBadge`、`ProviderBadge`、`.account-name-copy` |
| 新增共享层 | `packages/shared/src/account-filters.ts`：条件字段/操作符/枚举配置、规范条件状态与 URL 序列化/解析、本地匹配、条件摘要；`apps/web/src/components/table/FilterConditionsPanel.tsx`（受控的 CF 条件行面板）与 `FilterConditionChips.tsx`（或同文件导出，生效 chips 编辑/移除/清除）；`apps/web/src/lib/account-filters.ts` 保留为页面接线与草稿辅助；`.filter-condition-*` / `.filter-chip-*` 共享样式 |
| 与参考实现的差异 | 文案与视觉令牌使用项目中文/现有令牌（输入高 36px、圆角 6px、字号令牌）；字段仅账号/注册商/连接状态/全量刷新，去掉账号类型与 Mock 入口；`fresh` 受 `sync.skipFreshMinutes` 设置影响并显示原因提示；URL/API 使用重复 `condition=field:operator:value` 与可选 `match=any`，兼容旧单值参数；导出复用账号导出接口；不引入数值/日期/布尔字段；不把条件构建器做成 Excel 列头值清单，不放表头漏斗与底部抽屉 |

## 目标与用户结果

- 账号页采用 Cloudflare 完整版筛选形态：工具栏一个 `筛选` 按钮打开锚定面板，用户通过“字段 / 操作符 / 值”条件行构造多条件筛选；生效后在工具栏下方显示可编辑、可逐条移除、可全部清除的条件 chips，以及两行以上条件时的匹配方式（全部满足 AND / 任一满足 OR）。
- 草稿与生效状态分离：打开面板编辑草稿不改变表格、URL、chips 与计数；点击 `应用筛选` 才一次写入 URL/查询并回到第 1 页；关闭、Esc、点击外部丢弃草稿；chips 文本点击编辑对应条件，chip 移除按钮与面板 `清除全部` 立即生效。
- 账号表保持原有排序、列宽/列顺序、选择/批量、分页与导出协议；表头原先只保留排序、帮助/状态说明与列宽把手；2026-12-24 按 SPEC-0038 为 `账号 / 注册商 / 连接状态 / 跳过全量` 4 列补齐 32px 列头漏斗与值筛气泡（其余列仍无漏斗，见 [账号列表双筛选入口设计](account-dual-filter-entry.md)）。账号页移除 Mock/账号类型展示与筛选入口，默认呈现真实数据。
- 窄屏（视口 ≤640px 或面板可用宽度不足）使用同一套条件行与底栏，但条件行重排为两行布局，值控件不被压缩；不使用 Excel 风格底部抽屉与左滑。

## 非目标

- 不复刻电子表格专有的颜色/条件/协作能力；2026-12-24 按 SPEC-0038 为 4 个可筛选列新增 Excel 轻量版列头值筛层，与条件层按 AND 叠加；条件面板本身仍保持锚定三段式两行条件布局，不使用底部抽屉/左滑；Excel 列头层按 SPEC-0039 增加排序/选项排序/重复唯一说明/导出菜单及窄屏底部抽屉与左滑揭示（见 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md)）。
- 不实现 Cloudflare 完整字段构建器以外的数值/日期/范围操作符，不做分组嵌套条件（仅全局 AND/OR），不新增服务端 facets 接口或账号列表服务端分页。
- 不改变账号数据模型、导出列/文件名/响应格式、注册商适配器、同步任务、CSV 配置导入、Mock 后端能力与数据库结构；不重新引入账号页 Mock 入口。
- 不更改域名页现有列头筛选入口与交互模型；共享 `FilterOptionList` 的桌面悬停推开计数修复作为 T-05 纳入并回归域名表列头筛选（行内展开 0→58px、6px 间距、计数保持可见、reduced-motion 收敛、触屏不常显）。

## 字段与语义

条件状态只保存稳定标识：`{ match: "all" | "any", conditions: [{ field, operator, value }] }`，字段在 URL/API 与本地匹配中共用同一份配置。

| 字段 key | 显示名 | 类型 | 操作符（默认） | 值与展示 | 匹配语义 |
| --- | --- | --- | --- | --- | --- |
| `account` | 账号 | text | `contains`（默认）、`equals`、`startsWith`、`endsWith` | 文本输入，占位“账号名称或 ID”，最长 200 字符 | 忽略大小写，命中账号标签或账号 ID 任一即匹配；`equals` 精确相等，`startsWith`/`endsWith`/`contains` 按对应语义匹配 `label` 或 `id` |
| `provider` | 注册商 | enum | `equals`（固定） | `PROVIDERS` 稳定值与 `PROVIDER_LABELS` 展示名 | 账号 `provider` 等于所选值 |
| `status` | 连接状态 | enum | `equals`（固定） | `normal` 正常、`auth_failed` 认证失败、`error` 需要处理、`unknown` 未检查、`attention` 异常（认证失败/需要处理） | 与账号展示状态 `accountDisplayStatus` 相等；`attention` 命中认证失败或需要处理，口径与 `AccountStatusBadge` 一致 |
| `sync` | 全量刷新 | enum | `equals`（固定） | `participating` 将参与、`paused` 手动跳过、`auth_blocked` 认证失败阻断、`fresh` 近期已同步 | 按 `accountSkipPreview` 判定：`participating` 为无跳过原因，其余等于对应跳过原因；`fresh` 依赖 `sync.skipFreshMinutes`，阈值为 0 时不匹配任何账号 |

补充规则：

- 字段类型决定操作符与值控件：`text` 使用文本框与四种文本操作符，`enum` 使用 `<select>` 单选与固定 `equals`（必须显式选择，首项为空占位）；切换字段时重置为默认操作符并清空值，避免旧值套到新字段。
- 默认最多 5 条条件；草稿始终保留至少 1 行（只剩 1 行时移除按钮禁用并说明原因；达到 5 行时 `添加条件` 禁用并显示可见原因）；`match` 按钮仅在草稿行数 ≥2 时出现，应用时若有效条件 ≤1 条规范化为 `all`。
- 空值行与不完整枚举行在应用时忽略；无有效条件时 `应用筛选` 禁用并显示可见原因。
- 顶部全局搜索 `q` 继续独立于条件筛选：搜索匹配账号标签/ID/注册商与四个资料字段；结果始终为“搜索命中 AND 条件状态命中”；搜索与条件分别序列化，互不覆盖。
- `sync.skipFreshMinutes <= 0` 时，若草稿或生效条件包含 `sync = fresh`，在面板内显示可见说明“未启用全量刷新新鲜度阈值，因此“近期已同步”不会匹配任何账号”；选项保留可编辑，不静默改值。

## URL 与 API 契约

- 生效条件写入 URL：可选 `match=any`（`all` 为默认且省略），以及按应用顺序重复的 `condition=field:operator:value`；值首尾空白去除、内部字符保留，序列化与解析同一模块往返测试。示例：
  - `/accounts?condition=provider%3Aequals%3Aspaceship&condition=status%3Aequals%3Anormal&page=1`（等价于解码后的 `condition=provider:equals:spaceship&condition=status:equals:normal`）
  - `/accounts?condition=account%3Acontains%3Aalpha&condition=sync%3Aequals%3Afresh&match=any&page=1`
- 值的第一个、第二个冒号用于分隔字段与操作符，后续冒号属于值（如 `account:contains:a:b` 的值为 `a:b`）；未知字段/操作符/枚举值、空值、超长值与超过 5 条的额外条件在 URL 解析时忽略；未知 `match` 回退 `all`。
- 兼容旧账号链接：旧单值 `provider`、`status`、`sync` 参数现由 Excel 列头层承接（重复参数与单值等价，筛选结果与旧 `equals` 条件映射一致），旧 `kind` 参数仍忽略；`condition`/`match` 只表示条件层，与列头层按 AND 叠加，`q`、`sort`、`order`、`page`、`pageSize` 语义不变。条件层写入/清除只写规范 `condition`/`match` 并重置 `page=1`，不删除列头参数、`q`、排序与每页条数；列头层写入/清除只写对应列参数且保留条件层。
- `GET /api/v1/export/accounts.csv|xlsx`：保留 `match` 与可重复 `condition` 查询参数（严格校验：格式错误、未知字段/操作符、非法枚举值、空值、超长值、超过 5 条或非法 `match` 返回 `400 VALIDATION_ERROR`），并按 SPEC-0038 增加重复 `accountId`/`provider`/`status`/`sync` 列头层参数（兼容单值、空值忽略、非法枚举/超过 80 字符的账号 ID 返回 400，旧 `kind` 忽略）。导出调用共享 `filterAccounts` 同时应用 `q`、列头层与条件层及 `skipFreshMinutes` 与排序函数，结果与账号页当前筛选/排序一致；响应格式、16 列、文件名与缓存头不变；OpenAPI 快照与 `docs/design/api-contract.md` 同步更新。

## Mock 数据处理

- 账号页筛选字段只包含上表四项，不提供账号类型/Mock 条件；工具栏、chips、面板与空态不出现账号类型或 Mock 入口。
- 账号表注册商单元格只保留 `ProviderBadge`，移除“真实/Mock”徽标；批量条的 Mock 提示文案移除（仍保留仅对 live 账号执行同步的内部过滤与禁用逻辑）；账号页相关 Mock 计数文案一并收敛，避免分散注意力（具体落点：`AccountsPage.tsx`、`AccountImportDialog.tsx` 的账号分布摘要；保留后端 `kind` 数据与 Mock 兼容测试/清理工具）。
- 现有 Mock 数据清理按现有运维流程执行：先运行 `node scripts/ops.mjs cleanup-mock` 只读预览；2026-12-24 预览输出“未发现 Mock 账号（数据库: data/domain-dashboard.sqlite）”，当前实例无需停服、备份或删除。若后续预览发现 Mock 账号，再按项目规则向用户确认停服、仓库外备份与 `cleanup-mock --apply`。

## 交互与焦点

- 工具栏 `筛选` 触发器：前置 `filter` 图标、文字“筛选”；生效条件数 >0 时显示数字徽标，可访问名如“筛选，2 条已生效”；`aria-haspopup="dialog"`、`aria-expanded`、`aria-controls` 指向面板；打开时收起显示选项，反之亦然。
- 桌面锚定面板默认宽 560px、高度按可用视口夹取；锚定在按钮下方 12px、带指向按钮中心的箭头；下方空间不足且上方更大时翻到上方；随文档/触发按钮尺寸变化重定位。面板自身不滚动，三段式：
  - 固定标题行：`筛选账号` 标题；草稿 ≥2 行时显示匹配方式切换按钮（`全部满足 (AND)` / `任一满足 (OR)`，可访问名说明当前值与切换结果）；右侧关闭图标按钮（28px 命中区，可访问名“关闭筛选”）。
  - 唯一滚动条件区：`.popover-body`；每行桌面网格 `120px 120px minmax(160px, 1fr) 32px`（字段、操作符、值、移除），间距 6px，控件高 36px；每行提供包含行号与用途的可访问名（如“第 2 条筛选字段/操作符/值”）；移除按钮说明移除哪一行。
  - 固定底栏：左侧带 `plus` 图标的“添加条件”，达到上限时禁用并显示“最多 5 条条件”（`aria-describedby` 关联）；右侧先显示提示（无有效条件时显示“请填写至少一条完整条件”并关联 Apply；有效时桌面显示“按 Enter 应用”，窄屏隐藏），再是“清除全部”与主按钮“应用筛选”。
- 草稿/应用契约：打开面板时从生效状态深拷贝为草稿（无生效条件时给一行默认 `account contains` 空值）；修改字段/操作符/值、增删行、切换匹配方式只改草稿；`应用筛选` 或文本框 Enter（非中文输入法 composition）应用归一化条件并关闭；Apply 在无有效条件时禁用；关闭按钮、Esc、点击外部丢弃草稿且不改 URL/chips/结果；Esc/关闭/应用回焦 `筛选` 按钮，点外不抢焦点；面板打开后焦点进入第一行字段控件，从左下 chip 编辑进入时聚焦对应行。
- 生效 chips：工具栏下方 `.chips-row` 显示搜索 chip（若有）与条件 chips；条件 ≥2 条时先显示匹配方式文字（`全部满足 (AND)` / `任一满足 (OR)`）；每个条件 chip 文本为可点击按钮（可访问名如“编辑筛选：注册商 等于 Spaceship”），旁边是独立 × 移除按钮（可访问名“移除筛选：…”）；末尾提供次按钮“清除全部”（清空条件并立即更新 URL/chips/结果，面板若打开保持打开；不清搜索）、搜索 chip 独立移除；chip 移除与清除全部重置 `page=1`。清除全部在无条件时禁用并说明原因；空态“清除搜索与筛选”同时清空搜索与条件。
- 窄屏：视口 ≤640px 时同一面板宽度按锚定外壳规则贴视口两侧 8px；条件行改为两行网格（第一行字段/操作符/移除，第二行值控件横跨整行，最小宽度 ≥160px），控件高 36px，底栏动作允许换行且不挤压；不出现页面横向溢出；隐藏“按 Enter 应用”提示，保留禁用原因与触控 44px 目标扩展（行内控件可用内边距扩展）。

## 机制图

```mermaid
flowchart TB
  U["用户点击工具栏“筛选”"] --> O["AnchoredPopover 打开<br>草稿 = 深拷贝生效条件（空则 1 行空条件）"]
  O --> E{"编辑草稿：字段/操作符/值/加删行/AND-OR"}
  E -->|仅改草稿| D["URL、chips、表格不变"]
  D --> E
  E -->|应用筛选或文本框 Enter| A["规范化：去空行/非法值，≤1 条归一 match=all"]
  A --> W["写 URL：match（仅 any）+ 重复 condition<br>移除旧参数，page=1"]
  W --> R["账号页客户端 filterAccounts<br>表格/计数/chips/徽标同步"]
  U --> C["生效 chips：点击文本编辑 / × 移除 / 清除全部"]
  C -->|编辑| O
  C -->|移除或清除全部| W2["立即写 URL，page=1，面板若开保持打开"]
  W2 --> R
  E -->|关闭/Esc/点外| X["丢弃草稿；Esc/关闭回焦“筛选”，点外不抢焦点"]
  R --> X2["导出账号：重复 condition + match<br>服务端同一共享匹配函数"]
```

## 关键决策与替代方案

- **Cloudflare 完整版条件构建器而非 Excel 列头漏斗**：用户明确需要 Cloudflare 风格；按 skill“同一张表只选一种主查找形态”的规则，表头不放漏斗、不叠加 Excel 值清单；账号页与域名页现有列头筛选保持各自独立形态（域名页不改入口）。
- **草稿/应用分离**：按 Cloudflare 标准与用户确认；关闭不静默应用，chips 移除与面板 `清除全部` 直接改生效状态；不使用此前账户方案里的多选值清单/底部抽屉/左滑。
- **独立共享条件模型**：字段/操作符/值配置与匹配、URL 解析序列化放在 `packages/shared`，页面与导出路由共用，避免前后端语义漂移；不新增服务端筛选接口，因为账号列表当前全量返回并在客户端筛选。
- **重复 `condition=field:operator:value` 编码**：可读、标准 `URLSearchParams` 原样支持重复键与往返，值中冒号由前两段分隔保留；相比 JSON 单参数更贴合 URL 可读与调试；旧单值参数保留只读兼容。
- **最小字段集与移除 Mock**：只为现有账号字段提供条件；不新增账号类型列/字段，账号页不显示 Mock 入口/徽标并清理提示；当前实例预览 0 Mock，无需停服清理。
- **账户导出查询同步升级**：导出是筛选结果的同一数据面；新 schema、OpenAPI 与契约文档同步更新，旧单值 `provider`/`status`/`sync` 继续兼容，非法条件严格 400。

## 失败与回滚

- 无数据库迁移、无注册商 API 调用、无账号数据写入；回滚仅回退共享条件模型、账号页/组件/样式、导出 schema/路由/测试、OpenAPI 与文档。
- URL 含非法/超长/未知条件时忽略非法项并规范化展示；旧 `status=attention`、`provider=openprovider` 等链接仍可筛选并显示为条件 chips；导出遇到非法条件返回 400 且不产生文件。
- 面板无有效条件时 Apply 禁用并显示原因；关闭/Esc/点外不改生效状态；`fresh` 阈值 0 时显示说明且匹配为空；导出失败沿用现有 toast + 不篡改表格。
- Mock 清理已预览 0 个，无需停服；若未来发现 Mock 数据，按 `cleanup-mock --apply --backup-out <仓库外目录>` 流程需先停服、备份并由用户确认。

## 验证计划

- 自动化：`pnpm typecheck`、全量 `pnpm test`、目标文件 `biome check`、`pnpm build`（首屏预算）；`pnpm check` 的未跟踪原型 lint 既有阻塞按用户确认记录。shared 覆盖字段配置/操作符矩阵、规范化、URL 往返与旧参数兼容、`filterAccounts` 匹配（AND/OR、文本四操作符、状态 attention、sync 阈值）与导出 schema；server 覆盖新导出条件、旧单值兼容、非法 400、16 列与排序；web 覆盖条件草稿/摘要/URL 写回辅助。
- 隔离实例与实际入口 `http://192.168.1.23:8765/accounts`（实际入口重启前另行向用户确认，保持 `lan + password`、隐藏窗口、最终 `buildChanged=false`）：
  - 桌面 1280/1440：工具栏 `筛选` 打开 560px 锚定面板，固定标题/唯一滚动条件区/固定底栏；默认一行空条件 Apply 禁用与原因；切换字段重置操作符/值；枚举显式选择；文本 Enter 应用与中文输入法 composition 不提交；加行到 5 行禁用并显示原因；两行出现匹配方式切换；草稿编辑不改 URL/chips/结果；Apply 写 URL、清空旧参数、重置 page=1、回焦筛选、chips 显示与计数徽标一致；点击 chip 文本打开并聚焦对应行；chip × 移除与清除全部立即生效；Esc/关闭/点外丢弃草稿且焦点行为正确；旧 `?status=attention` 链接显示条件 chip；导出 XLSX/CSV 导出数量与页面一致。
  - 窄屏 393×852 与 320×720：同一 CF 面板两行条件布局、值控件宽度可读、底栏换行不溢出、无页面横向溢出；Apply/关闭/回焦可用；确认无 Excel 底部抽屉/左滑残留。
  - 表格回归：账号表列宽/列顺序/排序/选择/批量/分页/滚动条/导出不受影响；表头无漏斗且排序/列宽把手正常；Mock 徽标/提示已移除；浏览器控制台与服务端错误日志无意外错误。
  - 共享 `FilterOptionList` 悬停推开计数修复（T-05 已纳入）：域名表 1280 实测悬停/键盘聚焦时按钮 0→58px、6px 间距、计数保持可见并被推开，点击“仅看此项”只保留单值且面板保持打开，`prefers-reduced-motion` 收敛，触屏不常显，域名筛选其他行为回归通过。
- 文档与 skills：同步 `DESIGN.md`、`README.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/account-sync-filters-bulk.md`、`docs/design/anchored-popover-panels.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、SPEC 索引与本文/SPEC；`admin-console-design` 的 CF 标准补强按 `skill-authoring-sync` 展示 git diff，经用户确认后单独提交，不纳入本次项目提交。
