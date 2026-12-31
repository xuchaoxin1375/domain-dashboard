## 表格选择作用域与当前筛选结果跨页选择设计

- 状态：Implemented（2026-12-29 用户验收通过；用户确认显式作用域 + 跨页动作、精确选择与两个只读接口，并反馈移除域名导出已选 1,000 条人工上限；验收后按用户反馈将“选择范围”入口从批量条移到工具栏/更多操作，未选中条目也可主动打开，不保存默认偏好；调整已验收并提交同步；验收后选择范围菜单补充结果说明及第 4 项“全部反选（M-Y）”的调整已通过用户验收并提交同步）
- 日期：2026-12-29
- 关联：[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0056](../specs/0056-table-selection-scope.md)、[SPEC-0057](../specs/0057-toolbar-more-popover.md)
> 2026-12-29 后续：共享“更多操作”在桌面 >800px 改为 360px 锚定气泡（悬停约 120ms 展开/移出约 200ms 收起、点击切换），≤800px 仍为底部抽屉（见 [SPEC-0057](../specs/0057-toolbar-more-popover.md)）；选择作用域、菜单项/计数/说明与交接目标语义不变，下文“更多操作弹窗”在桌面语境按锚定气泡理解。
> 2026-12-30 后续：当前标签页批量勾选持久化与只读解析接口见 [SPEC-0059](../specs/0059-table-selection-persistence.md) 与 [表格批量勾选在当前标签页持久化设计](table-selection-persistence.md)；四张主表的选择仅写入当前标签页 `sessionStorage`（仍不写 URL、`localStorage` 或服务端），恢复时自动裁剪确认不存在的对象，选择作用域、菜单动作与请求体语义不变。
> 2026-12-31 后续（[SPEC-0064](../specs/0064-account-batch-paste-import.md) / [账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)）：账号页的批量动作（刷新所选、强制刷新所选、跳过/恢复全量刷新）作用对象收窄为**当前筛选结果内已勾选的 live 账号**；筛选外已勾选保留在 S 中但不参与本次动作，摘要显示“当前筛选内已选 Y 个（本次参与 L 个 live）· 筛选外已选 Z 个（不参与）”，按钮数量、禁用原因、确认框与请求体均按当前筛选内已勾选 live 计算，成功后只清除参与集合的勾选；当前筛选内无已勾选 live 但筛选外仍有已选时批量条继续显示并禁用动作、给出可见原因。选择范围菜单仍只负责显式调整 S，不直接触发批量动作。其余三张主表保持原“批量动作使用全部已选 S”语义；账号配置弹窗文件配置行、待移除页签与粘贴预览同样只对当前文件/当前搜索内已勾选对象执行批量动作（详见该设计）。

### 背景与问题

- 四张主数据表的表头复选框目前都只切换当前页，批量条提供“反选当前页（N）”；但“全选”在跨页上存在多套口径：
  - 账号页“更多操作”的“全选当前筛选（N）/取消当前筛选选择（N）”跨页切换当前筛选结果，保留筛选外已选。
  - 注册局查询结果工具栏的“选择当前筛选结果（N）/仅选当前筛选结果（N）”把已选替换为当前筛选结果并移除筛选外已选。
  - 同步范围弹层采用“筛选即收窄范围”，默认全选当前筛选结果，仅在未全选时显示“全选当前结果（N）”；表头仍只选当前页。
  - 域名页只有表头/卡片的“选择本页全部”和“按清单勾选”，没有“全选当前筛选结果”；注册局查询历史没有跨页全选。
- 结果：同名“全选”在不同页面的作用域和对筛选外已选的处理不同；域名页批量条把“不在当前页”的已选统计标成“不在当前结果”（`hiddenSelectedCount` 按 `pageItems` 计算），用户无法从文案预判点击后的真实作用对象。
- 2026-12-29 用户确认采用**显式作用域 + 跨页动作**：不新增全局“批量选择”设置项；跨页口径为“当前筛选结果的全部页”；覆盖域名、账号、注册局查询结果、注册局查询历史四张主数据表及卡片入口；同步范围弹层与列头筛选值清单保持原语义。

### 目标与用户结果

- 每张表都能一眼分清并主动选择“本页”与“当前筛选结果（跨页）”两种作用域，不再依赖猜测或隐藏设置。
- 现有批量动作（导出、变更名称服务器、注册局查询、同步/跳过、重试、删除历史）的摘要、确认框、请求体与实际作用对象始终一致。
- 当前筛选内与筛选外已选数量同屏可见；需要只处理当前筛选结果时有一步“仅选当前筛选结果（M）”，不需要先清空已选再操作。
- 域名页与注册局查询历史在服务端分页下也能精确选择当前筛选结果全部页；请求失败、过期响应或超过动作上限时不静默部分选中、不发送错误请求。

### 非目标

- 不新增设置页“批量选择”项，不修改 `GET/PATCH /api/v1/settings`、共享设置 schema 或 SQLite 设置键；“选择范围”是工具栏立即执行的动作菜单，不持久化默认作用域偏好，不改变表头/卡片本页选择语义。
- 不改同步范围弹层（`SyncScopeDialog`）的“筛选即收窄范围”、默认全选当前筛选结果与“全选当前结果”语义；不改列头筛选值清单（`FilterOptionList`，SPEC-0030 的当前可见选项语义）、按清单勾选弹窗、导出弹窗和名称服务器/WHOIS 等动作的既有业务契约。
- 不把选择持久化到 URL、localStorage 或服务端；切换筛选、排序、分页、每页条数、表格/卡片视图或“仅看已选”不改变已选集合（既有行为）。
- 不新增或放宽其余批量动作上限、不修改数据库 schema、不新增写入接口；不改变同步范围、导出或删除请求体字段。域名导出已选移除原 1,000 条人工上限（2026-12-29 用户反馈其为无依据的保守限制），沿用服务端 1 MiB JSON 请求体技术边界。
- 不改造 `TableLabPage` 设计实验室页。

### 作用域定义与状态

- **当前页集合 P**：当前页可见且可选择的条目（分页、排序、当前筛选和“仅看已选”视图共同决定），`N = |P|`。
- **当前筛选结果集合 F**：当前列表查询与所有生效条件（搜索、条件筛选、列头筛选、域名分类/默认统计口径、注册局历史状态筛选、账号两层筛选）下的全部结果，跨页、跨每页条数、跨排序；`M = |F|`。没有搜索/筛选时 F 即当前列表范围内全部结果（域名页仍受当前分类与 `domains.ignoreAuthFailedAccounts` 口径约束）。域名页的“仅看已选”只是视图，不缩小 F，导出弹窗的“全部域名（当前筛选）”与弱化视图口径一致。
- **已选集合 S**：跨页、跨筛选保留；`X = |S|`，筛选内已选 `Y = |S ∩ F|`，筛选外已选 `Z = |S \\ F|`，`X = Y + Z`。
- 账号页、注册局查询结果的全部结果已在客户端加载，F 直接由当前本地筛选结果得到；域名页、注册局查询历史由服务端分页，F 通过新增只读查询按当前筛选条件解析为完整快照。

| 动作 | 入口 | 条件与标签 | 集合语义 | 筛选外已选 |
| --- | --- | --- | --- | --- |
| 本页全选/取消 | 表头复选框；卡片视图“更多操作” | `选择本页全部 N 个{对象}` / `取消本页已选 N 个{对象}` | 未全选 P 时加入 P，全选 P 时从 S 移除 P | 保留 |
| 反选本页 | 工具栏“选择范围”菜单（紧凑/窄屏经“更多操作”） | `反选本页（N）` | 对 P 内条目逐一取反 | 保留 |
| 全选当前筛选结果 | 工具栏“选择范围”菜单；域名页中/宽档另保留“更多操作”直接切换快捷动作 | 未全选 F 时 `全选当前筛选结果（M）`，F 已全选时 `取消当前筛选已选（M）` | 全选：`S' = S ∪ F`；取消：`S' = S \\ F` | 保留 |
| 反选当前筛选结果 | 工具栏“选择范围”菜单（紧凑/窄屏经“更多操作”） | `反选当前筛选结果（M）` | 对 F 内条目逐一取反，`S'` 其余不变 | 保留 |
| 全部反选（扣除已选，反选其余） | 工具栏“选择范围”菜单（紧凑/窄屏经“更多操作”） | `全部反选（M-Y）`，副说明 `扣除已选 Y 条，选中其余 M-Y 条`；数量为筛选内未选数（反选后筛选内选中数），与保持范围总数的反选项并列 | 与“反选当前筛选结果”相同：对 F 内条目逐一取反，`S'` 其余不变 | 保留 |
| 仅选当前筛选结果 | 工具栏“选择范围”菜单（仅 Z > 0 时显示；紧凑/窄屏经“更多操作”） | `仅选当前筛选结果（M）`，说明会移除筛选外已选 Z 项 | `S' = F` | 移除 |
| 清除选择 | 批量条现有入口 | `清除选择` | `S' = ∅` | 移除 |

- 表头复选框 `checked` 仅在 P 全部选中时为真，`indeterminate` 表达 P 部分选中；P 为空或动作进行中时禁用并说明原因。表头复选框任何情况下都不作用于 F。
- “全选当前筛选结果/取消当前筛选已选”是同一个切换动作的两个状态；F 为空（M=0）时两个入口均禁用并显示原因。
- 账号页与注册局查询结果的筛选、域名页选定的分类与设置口径变化只更新 F 与 Y/Z 计数，不清空或改写 S；Z > 0 时“仅选当前筛选结果（M）”始终一步可用。
- 注册局查询结果原有的“选择当前筛选结果/仅选当前筛选结果”替换行为拆分为：工具栏“选择范围”菜单提供“全选当前筛选结果（M）/取消当前筛选已选（M）”切换（保留筛选外已选），当 Z > 0 时同一菜单提供一步“仅选当前筛选结果（M）”完成替换并移除筛选外已选；不再有隐式替换。

### 入口与文案

| 页面 | 工具栏“选择范围”入口 | 本页入口 | 卡片视图等价入口 |
| --- | --- | --- | --- |
| 域名列表 | 与“显示选项”同档：中/宽档工具栏行内显示；紧凑/窄屏在“更多操作”弹窗选中后退出弹窗并锚定“更多”按钮打开同一菜单。中/宽档“更多操作”保留原直接“全选当前筛选结果（M）/取消当前筛选已选（M）”快捷动作 | 表头复选框 | 卡片“更多操作”保留“选择本页全部域名/取消本页已选”；卡片宽/中档同样行内显示“选择范围”并保留直接快捷动作 |
| 账号列表 | 与“显示选项”同档：中/宽档工具栏行内显示（替代原宽档表格单动作回放出的直接筛选切换按钮）；紧凑/窄屏在“更多操作”弹窗打开同一菜单；行内化后“更多操作”不重复提供 | 表头复选框 | 卡片“更多操作”保留“选择本页全部账号/取消本页已选”与排序/卡片显示/列筛选；宽档卡片视图工具栏行内显示“选择范围” |
| 注册局查询结果 | 工具栏以“选择范围”按钮替换原直接切换按钮，锚定展开同一菜单（未选中时也可打开，窄屏沿用工具栏换行） | 表头复选框 | 不适用（无卡片视图） |
| 注册局查询历史 | 工具栏以“选择范围”按钮替换原直接切换按钮，锚定展开同一菜单；列表加载中、失败或空结果时菜单内动作禁用并显示原因 | 表头复选框 | 不适用（无卡片视图） |

- 工具栏常驻入口由共享 `SelectionScopeTrigger` + `SelectionScopeMenu` 提供，批量条不再放置“选择范围”按钮；菜单项按上表提供对应动作，含数量、禁用原因和范围说明，未选中条目时也可主动打开。键盘可聚焦触发按钮并按 Enter/Space 打开、方向键/Home/End 移动、Esc/点外关闭；Esc 与选择动作后回焦触发按钮，Tab/焦点移出菜单时自然关闭不抢焦点。打开、切换或关闭其他工具栏面板/筛选/视图变化时关闭已打开的选择范围菜单。
- 批量条摘要显示 `已选 X{对象}`；存在生效搜索/筛选或 Z > 0 时追加 `（当前筛选内 Y{对象} · 筛选外 Z{对象}）`；不再用“不在当前结果”指代“不在当前页”。
- 当前筛选切换入口的文案随 F 全选状态动态切换；可访问名包含作用域与数量，`title`/说明写清跨页及是否保留筛选外已选。卡片视图的当前页入口文案与表格表头保持一致。
- 批量动作按钮继续使用现有动作主文案和数量（如“导出已选 XLSX”“变更名称服务器”“注册局查询（X）”“删除所选（X）”），数量始终来自动作实际作用集合：域名/注册局结果/历史为全部已选集合 S，账号页为当前筛选内已勾选 live 集合（2026-12-31 SPEC-0064 收窄）；按钮、摘要、确认框与请求体使用同一集合与数量。
- 选择范围菜单采用“数量 + 结果说明”的两层文案：除第 4 项 `全部反选（M-Y）` 显示筛选内未选数（即反选后筛选内选中数）外，括号保持作用域总条数（本页 N、当前筛选结果 M），下方副文案按当前已选数说明实际增减：`全选当前筛选结果（M）` 显示 `筛选内已选 Y 条，将新增选中 M-Y 条`；全选态 `取消当前筛选已选（M）` 显示 `筛选内已选 M 条，将全部取消`；`反选本页（N）` 显示 `本页已选 S 条：取消 S 条，选中其余 N-S 条`（S=0 时“将选中全部 N 条”，S=N 时“将全部取消”）；`反选当前筛选结果（M）` 同理显示 `筛选内已选 Y 条：取消 Y 条，选中其余 M-Y 条`（Y=0 / Y=M 分别显示“将选中全部 M 条”/“将全部取消”）；第 4 项 `全部反选（M-Y）` 显示 `扣除已选 Y 条，选中其余 M-Y 条`，括号数量为筛选内未选数（反选后筛选内选中数），行为同“反选当前筛选结果”；`仅选当前筛选结果（M）` 显示 `将移除筛选外已选 Z 条`。禁用时该位置显示禁用原因。说明与括号总数均由同一 S/F 计数派生，不改变集合语义、按钮动作或菜单入口。

```mermaid
flowchart TD
  A["当前列表查询（搜索、条件筛选、列头筛选、分类、默认口径）"] --> F["当前筛选结果 F（跨页，M = |F|）"]
  B["当前页可见条目 P（N = |P|）"] --> P["本页作用域动作"]
  C["用户点击选择动作"] --> D{"作用域"}
  D -->|"本页"| P
  D -->|"当前筛选结果"| E["读取 F"]
  E --> G{"数据来源"}
  G -->|"账号页 / 注册局查询结果：本地筛选结果"| H["得到 F"]
  G -->|"域名页 / 注册局历史：服务端分页"| I["只读选择接口：按当前筛选条件返回完整条目/ID 快照"]
  I --> J{"请求成功且筛选条件未变化？"}
  J -->|"是"| H
  J -->|"否（失败或过期）"| K["保留原已选集合 S，显示错误或忽略过期响应"]
  P --> L["纯函数计算下一集合 S'"]
  H --> L
  L --> M["摘要：已选 X（当前筛选内 Y · 筛选外 Z）"]
  M --> N["批量动作使用同一 S'：摘要、确认、请求体与实际对象一致"]
```

### 共享纯函数与界面原语

- `apps/web/src/lib/selection.ts` 扩展并复用统一纯函数，替换各页复用 `toggleSyncScopeSelection`/`invertSelectionIds` 的分散调用：
  - `toggleSelectionIds(selected, ids)`：ids 全选中则移除 ids，否则加入全部 ids；空 ids 返回原集合副本。
  - `invertSelectionIds(selected, ids)`：保留现有语义，仅切换 ids。
  - `replaceSelectionIds(ids)`：以 ids 构造新集合（用于“仅选当前筛选结果”）。
  - `summarizeSelection(selected, filteredIds)`：返回 `{ total, inFilter, outside }`；`allFilteredSelected` 由 `filteredIds.length > 0 && inFilter === filteredIds.length` 得到。
- 共享 `SelectionScopeTrigger` 与 `SelectionScopeMenu`（`apps/web/src/components/table/SelectionScopeMenu.tsx`）：工具栏“选择范围”按钮与受控锚定菜单，复用共享图标、按钮、`AnchoredPopover`（portal、`role="menu"`、箭头、自动翻转/夹取、点击外部/Esc 关闭）与 `.row-context-menu*` 动作行样式，不新增一次性表格样式；接收数量、禁用/忙状态与动作回调，负责打开聚焦首个可用项、方向键/Home/End、Esc/动作后回焦触发按钮、禁用项原因可见且可被读屏取得。禁用项不以纯颜色表达。
- 各表选择状态仍保存在页面本地 `Set`；客户端表直接调用纯函数；服务端表在动作时解析 F 快照，再调用同一纯函数计算 S'。域名页把快照条目写入 `selectedDetails`（`DomainListItem`，含 `registryDomain` 摘要），新跨页选择不逐条调用 `GET /domains/:id`。

### 服务端接口

#### 域名当前筛选结果快照

- `GET /api/v1/domains/selection`
  - Query：`domainFilterQuerySchema`（与 `GET /api/v1/domains` 相同的搜索、条件、列头筛选、分类等筛选参数；不接收 `page`、`pageSize`、`sort`、`order`，不改变分页列表接口）。
  - 语义：按当前 `domains.ignoreAuthFailedAccounts` 设置与 effective bucket 规则应用与列表相同的 `domainWhere`，返回全部匹配域名，按 `name` 升序稳定排序；附加 `registryDomain` 摘要的方式与列表接口一致（仅读取本地快照，不访问注册局、不触发同步）。查询本地 SQLite；如注册局摘要查询域名数量较大，按批次分块查询避免 SQLite 绑定变量上限。
  - 响应：`{ items: DomainListItem[], total: number }`（新增共享 `domainSelectionResponseSchema`，items 复用 `domainListItemSchema`）；`total === items.length`。
  - 错误：非法筛选参数沿用共享校验返回 `400 VALIDATION_ERROR`；认证与列表接口一致；设置 `cache-control: no-store`。
  - 客户端：`getDomainSelection(filters)`（`apps/web/src/api/client.ts`）；按点击时的当前筛选条件构造查询并记录条件签名，响应仅在签名仍与当前筛选一致时应用；请求期间禁用重复触发并显示忙态（菜单/入口文案“正在读取当前筛选结果…”），失败保留原 S 并通过既有 Toast/行内错误提示可重试。
- 其余三张表不新增接口：账号页使用 `filteredAccounts`；注册局查询结果使用 `filteredItems`；注册局查询历史走下一节只读接口。

#### 注册局查询历史当前筛选结果快照

- `GET /api/v1/whois/history/selection`
  - Query：新增共享 `whoisHistorySelectionQuerySchema`，`{ q?: string(trim, max 200), status?: WhoisJobStatus }`，与列表查询的 `q`/`status` 过滤语义一致，不接受分页参数，`.strict()` 拒绝未知字段。
  - 语义：复用历史列表的筛选条件构造（搜索匹配任务 ID 或域名、状态相等），返回全部匹配任务 ID（按列表相同排序 `createdAt desc, id desc`），不限制列表每页上限；只读 SQLite，不修改历史。
  - 响应：`{ ids: string[], total: number }`（新增共享 `whoisHistorySelectionResponseSchema`）；`total === ids.length`。
  - 客户端：`getWhoisHistorySelection({ q, status })`；点击时快照当前 `q`/`status`，响应前筛选变化则丢弃过期响应；失败保留原 S 并提示可重试。

### 动作上限与超限表现

- 选择本身保持精确：跨页全选得到精确的 F 快照，不截断、不静默丢条目；超过某批量动作既有上限时，选择仍保留，该动作禁用并显示可读原因，不发送必然失败的请求。
- 动作上限沿用现有契约，不在本次放宽或收紧：

| 页面 | 动作 | 现有上限 | 超限表现 |
| --- | --- | --- | --- |
| 域名列表 | 注册局查询 | `MAX_WHOIS_BATCH = 500` | 批量条“注册局查询”禁用（`aria-disabled`）；仅在悬停、聚焦或点击该按钮时显示锚定原因气泡“一次最多查询 500 个域名，请缩小选择范围”，不常驻批量条摘要 |
| 域名列表 | 变更名称服务器 | `MAX_NAMESERVER_SELECTION = 500` | 保留弹窗既有超限阻断与禁用理由，不截断提交；批量条不常驻限制提示 |
| 账号列表 | 刷新所选/强制刷新/跳过全量/恢复全量刷新 | `syncRunCreateRequestSchema` 与 `accountSyncPausedBatchRequestSchema` 的 `accountIds` 最多 200（按当前筛选内已勾选 live 账号计） | 相关按钮禁用（`aria-disabled`）；仅在悬停、聚焦或点击对应按钮时显示锚定原因气泡“当前筛选内已勾选可操作账号超过单次上限 200 个，请缩小选择范围”，不常驻批量条摘要 |
| 注册局查询历史 | 删除所选 | `MAX_WHOIS_HISTORY_DELETE = 500` | 删除所选按钮禁用（`aria-disabled`）；仅在悬停、聚焦或点击按钮时显示锚定原因气泡“单次最多删除 500 条，请缩小选择范围”，不常驻批量条摘要 |

- 上限判断按动作实际作用对象计算（如账号页只计 live 账号用于刷新/跳过/恢复；历史删除按全部已选 ID 计）。确认框/弹窗冻结快照语义保持不变。
- 域名导出已选 XLSX/CSV 不设额外条数上限：POST 请求体 `exportSelectedRequestSchema.ids` 只要求至少 1 项，实际边界为服务端 JSON 请求体上限（1 MiB）；超过 1,000 个已选域名仍可直接导出。
- 注册局查询结果的重试/导出继续受来源任务最多 500 个域名的既有批量上限约束，不新增额外限制。

### 状态与错误处理

| 场景 | 期望行为 |
| --- | --- |
| 当前筛选结果为空（M=0） | 当前筛选切换/反选/仅选入口禁用并说明当前筛选无结果；本页为空时表头与反选本页禁用 |
| 列表首次加载/刷新中，或服务端选择请求进行中 | 相关入口显示忙态并防重复触发；表头复选框只在当前页数据可用时可用 |
| 服务端选择请求失败 | 原 S 与筛选/分页保持不变，不应用部分结果；显示错误与重试入口（再次点击动作即可重试） |
| 请求返回前搜索/筛选/分类已变化 | 丢弃过期响应，不改变 S；按新条件重新触发时使用新快照 |
| 筛选变化使部分已选落到筛选外 | S 保留，摘要显示筛选内/外计数，`仅选当前筛选结果（M）` 一步收窄；账号页批量动作即时收窄为筛选内已勾选 live 并关闭过期强制刷新确认框 |
| 本页部分选中后点击表头复选框 | 补齐当前页全部可选项，保留其他页与筛选外已选；再次点击取消当前页已选 |
| 已选超过批量动作上限 | 选择集合保持精确；超限动作禁用，限制原因仅在对应动作悬停/聚焦/点击时以锚定气泡显示（不常驻批量条摘要，导出等无关动作不受干扰）；其他未超限动作仍可用；不静默截断或发请求 |
| 批量动作执行中（重试/导出/删除/同步等） | 选择类动作与批量按钮按各页既有 `actionPending`/busy 状态禁用并说明原因；动作失败保留选择与筛选 |
| 1280/窄屏/卡片视图 | 工具栏、菜单、更多操作弹窗与批量条不相互遮挡或遮挡分页表尾、最后一行与 Toast；页面无横向溢出；键盘可达并可回焦触发按钮（从“更多操作”打开时回焦“更多”按钮） |

### 失败与回滚

- 新增接口为只读、无数据库迁移；旧客户端不会调用新接口。回滚只需撤回前端与两个路由（及对应共享 schema/契约），不影响现有数据、设置或批量动作。
- 若后端选择接口不可用，前端保留原 S 并提示重试；客户端表的显式作用域动作不依赖后端选择接口。
- 回滚后表头与当前页动作恢复原行为；已执行批量动作的结果不受影响。

### 验证计划

- 纯函数与 web 测试：`toggleSelectionIds`、`invertSelectionIds`、`replaceSelectionIds`、`summarizeSelection` 的全选/部分选/空集/筛选内外混合/不修改输入等场景；`planToolbarOverflow` 对域名页新增动作后的宽档行为；注册局结果与账号页计数/标签单测；保留既有 `selection.test.ts` 并由新用例覆盖。
- Server 测试：`GET /api/v1/domains/selection` 返回超过单页上限的全部匹配项，`total` 与 `GET /api/v1/domains` 同筛选一致；覆盖搜索/条件/列头分类/bucket/`ignoreAuthFailedAccounts`、非法参数 400、注册局摘要字段与不触发网络查询；`GET /api/v1/whois/history/selection` 覆盖 q/status 筛选、跨页全部 ID、排序稳定、strict 参数拒绝、与列表 `total` 一致；认证/CSRF 边界沿用既有路由测试。
- 实际入口走查：在加载最新构建的用户入口按 1280 与 390 走查四张表与两张卡片视图，走“未选中时打开工具栏‘选择范围’（窄屏经‘更多操作’）→ 先筛选 → 表头本页勾选 → 批量条摘要 → 全选/取消/反选/仅选当前筛选结果 → 批量动作”的自然路径；截获最终请求体/任务项/导出内容/删除集合，断言与摘要和主按钮数量一致；覆盖筛选外已选保留、空结果、加载/失败/重试、过期响应忽略、超上限禁用原因、>1000 已选导出、键盘与焦点、控制台与服务端日志无意外错误；同步范围弹层与列头筛选值清单回归。
- 文档门禁：同步更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/api-contract.md`、`docs/design/openapi.json` 与根 `README.md` 索引；`pnpm check`、`pnpm build` 通过。

### 确认结论

- 选择保持精确、不为动作上限预先截断选择；超限动作禁用并显示可读原因。
- 服务端选择接口为只读 `GET /api/v1/domains/selection` 与 `GET /api/v1/whois/history/selection`；“当前筛选结果”包含域名当前分类/默认统计口径，“仅看已选”视图不缩小作用域。
- 2026-12-29 验收后用户要求把“选择范围”入口从批量条移到类似“显示选项”或“更多”的位置，让用户能主动设置。确认采用工具栏常驻动作入口（不保存默认偏好）：域名/账号页与“显示选项”同档，中/宽档行内显示、紧凑/窄屏收进“更多操作”；注册局结果/历史工具栏行内提供；批量条不再放置该入口；四张主数据表统一，菜单动作与集合语义不变。用户已验收通过并提交同步。
- 2026-12-29 用户反馈“不需要加特别保守的限制，限制要有合理依据且约束值不能随便定”，明确指出域名导出已选 1,000 条是自添堵；因此移除 `exportSelectedRequestSchema` 的 1,000 条人工上限及前端对应禁用/回退，仅保留服务端 1 MiB JSON 请求体技术边界，实际入口 2,135 个已选域名导出 CSV/XLSX 均成功。
- 2026-12-29 验收后用户反馈提示时机与对比度：批量条不再常驻动作上限提示（例如导出全部域名时不再出现“一次最多查询 500 个域名”），改为共享 `ActionLimitButton` 仅在对应动作悬停/聚焦/点击时显示锚定原因气泡；批量条辅助文字 12px、对比度实测 12.46:1，深色条文本选中态改为主色底白字，选择范围菜单禁用项取消整体透明度后对比度 8.24:1；锚定气泡 portal 到 body 并在 390 窄屏锚定整条批量条，避免遮挡控件。用户随后指出原生 `title` 与自定义气泡重复提示，超限时已移除原生 `title`，只保留一个自定义原因气泡。

### 验证记录（2026-12-29，已验收；含验收后提示时机与对比度调整）

- 自动化：验收后工具栏入口调整重跑 `pnpm typecheck` 通过；`pnpm test` 通过（shared 83、server 526 通过 + 2 skipped、desktop 21、web 232，含新增 `selection-scope-menu.test.ts` 2 项，ops 30、windows 5、electron 6）；`pnpm build` 通过，首屏 `assets/index-CFHutC79.js` 373.36 kB minified / 114.83 kB gzip；本次改动 6 个 TS/TSX 文件 Biome check 0 error；`pnpm check` 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 失败，check 内 typecheck 通过。
- 实际入口（`http://127.0.0.1:8765/`，保持 `lan`/`password`/`0.0.0.0:8765`，`buildChanged=false`）：完成账号/域名/注册局结果/历史四表与卡片入口走查；账号搜索筛选内/外摘要与仅选、域名 2,135 条单次 selection 请求、失败保留与重试、>500 名称服务器阻断、2,135 已选导出 CSV/XLSX 请求体 2,135 个 ID 且响应 200、历史搜索 cb0c 选择与仅选、禁用原因、1280/390/320 布局与键盘焦点、控制台仅有离线测试刻意产生的 `ERR_INTERNET_DISCONNECTED`、服务端 `data/server-current.err.log` 无 error。
- 截图（仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）：`accounts-initial.png`、`domains-1280-menu.png`、`domains-390-menu-v2.png`、`domains-390-initial.png`、`domains-2135-export-enabled.png`；验收后调整：`domains-2135-clean-bulk.png`、`domains-1280-query-limit-tooltip-v2.png`、`domains-390-query-limit-tooltip-v2.png`、`domains-bulk-sub-selected.png`、`domains-menu-disabled-contrast.png`。
- 验收后调整（提示时机与对比度）：全部 2,135 域名选中时批量条只显示“已选 2135 个域名”，导出已选 XLSX 直接可用（POST 2,135 IDs 200）；点击“注册局查询（2135）”才显示原因气泡，1280 位于批量条上方间距 12px 且与批量条重叠 0，390 位于上方且无横向溢出/与批量条重叠 0（截图 `domains-390-query-limit-tooltip-v2.png` 实看）；`Esc` 关闭并保留触发按钮焦点；超限按钮原生 `title` 为 `null`、页面仅 1 个 `.action-limit-popover`（截图 `domains-1280-query-limit-tooltip-v3.png`），无重复提示；批量条辅助文字 12px 实测 `rgba(255,255,255,.86)` 对 `#1d1f23` 对比度 12.46:1，选中态为主色底白字（截图 `domains-bulk-sub-selected.png`）；选择范围无匹配菜单四个禁用项透明度 1、文字对比度实测 8.24:1（截图 `domains-menu-disabled-contrast.png`）；账号卡片入口选择 50 账号批量条无限制提示，注册局历史 16 条批量条无限制提示；服务端日志无新增 error。
- 未用真实数据触发的边界：账号 >200 live 账号超限禁用（实际 60 账号）、注册局历史 >500 条删除禁用（实际 16 条）；代码路径与可读原因已检查，验收记录标 NOT_RUN。
- 验收后调整（工具栏常驻“选择范围”入口）：共享 `SelectionScopeTrigger`/`SelectionScopeMenu` 改为 `AnchoredPopover` portal 菜单，批量条移除入口。实际入口 1280 走查：域名工具栏宽度 932px、行内新增“选择范围”（90px）后单行 36px、搜索 177px、无横向溢出；未选中打开菜单 3 项且首项聚焦、“全选当前筛选结果（2135）”后批量条仅“已选 2135 个域名/仅看已选/清除选择/注册局查询/变更名称服务器/导出已选 XLSX”，无选择范围按钮；Esc 回焦触发按钮；无匹配搜索时菜单 3 项均 `aria-disabled` 并显示原因。账号 1280 表格视图行内“选择范围”替代原直接全选按钮、无“更多”、搜索 271px，卡片视图行内“选择范围”与更多并存且弹窗不重复；Hostinger 筛选后菜单含“仅选当前筛选结果（1）”。注册局历史 16 条与历史详情结果 2 条均以工具栏“选择范围”替换原直接按钮，搜索 cb0c 后菜单 4 项、仅选后 1/0。390 走查：域名/账号工具栏无行内入口，“更多操作”含“选择范围”，弹窗退出后菜单锚定“更多”按钮且 3 项可操作、Esc 回焦“更多”；注册局结果/历史工具栏换行后入口仍可达且菜单不越出视口；四表页面横向溢出 0。截图：`scope-domains-1280-menu-before-select.png`、`scope-domains-1280-selected-bulk.png`、`scope-domains-1280-empty-reasons.png`、`scope-domains-390-more-sheet.png`、`scope-domains-390-menu.png`、`scope-accounts-1280-toolbar.png`、`scope-accounts-1280-menu.png`、`scope-accounts-390-menu-scrolled.png`、`scope-accounts-390-selected.png`、`scope-whois-history-1280-menu.png`、`scope-whois-history-1280-only-filtered.png`、`scope-whois-result-1280-menu.png`、`scope-whois-result-1280-selected.png`、`scope-whois-result-390-menu.png`、`scope-whois-history-390-menu.png`（证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）。实际入口保模式重启加载最新构建：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，服务端 PID 42260 `MainWindowHandle=0`，浏览器控制台错误 0、服务端日志无 error。
- 验收后调整（选择范围结果说明，2026-12-29）：用户反馈反选与全选括号数量一致易误解，确认保持括号作用域总数并在菜单项下增加当前已选与操作结果副文案；`apps/web/src/lib/selection.ts` 新增 `describeSelectionScopeEffects`，四张表传入 `selectedOnPage`，`仅选当前筛选结果（M）` 同步说明移除筛选外已选 Z 条；禁用时副文案位置显示禁用原因。自动化：`pnpm typecheck` 通过；`pnpm test` 通过（shared 83、server 526 通过 + 2 skipped、desktop 21、web 235（+3，含 `describeSelectionScopeEffects` 测试）、ops 30、windows 5、electron 6）；`pnpm build` 通过（首屏 `assets/index-DB69wuXB.js` 373.36 kB minified / 114.83 kB gzip）；改动 8 个 TS/TSX 文件 Biome check 0 error；`pnpm check` 仍仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 退出 1。实际入口 1280/390/320 走查：域名已选 3 条时菜单显示 `全选当前筛选结果（2082）` + `筛选内已选 3 条，将新增选中 2079 条`、`反选本页（10）` + `本页已选 3 条：取消 3 条，选中其余 7 条`、`反选当前筛选结果（2082）` + `筛选内已选 3 条：取消 3 条，选中其余 2079 条`；搜索 `abrasive` 后筛选内 1/筛选外 2，显示 `仅选当前筛选结果（1）` + `将移除筛选外已选 2 条`；账号已选 2 条显示新增 58、反选本页取消 2 选中其余 48、反选筛选取消 2 选中其余 58；注册局历史 17 条已选 2 条显示新增 15、取消 2 选中其余 15；注册局历史详情结果全选态显示 `取消当前筛选已选（1）`/全部取消；390 经“更多操作”打开菜单 320px（x=48、right=368、bottom=538.5）不越出视口且 Esc 回焦“更多操作”；320 菜单宽 286px（x=12、right=298、bottom=610.9）不越出视口、页面横向溢出 0；1280 菜单宽 320px/高 254.7px 位于视口内；说明文字 12px `rgb(74,79,87)` 对白底实测 8.24:1；四表浏览器控制台错误 0、服务端日志无 error。截图：`scope-copy-domains-1280-partial.png`、`scope-copy-domains-1280-outside.png`、`scope-copy-accounts-1280-partial.png`、`scope-copy-whois-history-1280-partial.png`、`scope-copy-whois-result-1280-partial.png`、`scope-copy-domains-390-partial.png`、`scope-copy-domains-320-outside.png`（目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）。实际入口重启加载最新构建：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，服务端 PID 22284 `MainWindowHandle=0`。
- 验收后补充（第 4 项“全部反选”，2026-12-29）：用户要求新增第 4 项“全部反选（扣除已被勾选的部分，将其余反选）”。按用户确认新增菜单项 `全部反选（M-Y）`（示例已选 10/总 2082 时显示 `全部反选（2072）` + `扣除已选 10 条，选中其余 2072 条`），行为复用反选当前筛选结果（取消已选 10 条并选中其余 2072 条），与范围总数反选项并列；`remainingSelectionCount`/`describeSelectionScopeEffects` 覆盖未选数计算，筛选外已选时“仅选当前筛选结果”顺延为第 5 项。自动化：`pnpm typecheck` 通过；`pnpm test` 通过（shared 83、server 526 通过 + 2 skipped、desktop 21、web 235、ops 30、windows 5、electron 6）；`pnpm build` 通过（首屏 `assets/index-C4WQCXVQ.js` 373.36 kB minified / 114.83 kB gzip）；改动 8 个 TS/TSX 文件 Biome check 0 error；`pnpm check` 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 退出 1。实际入口 1280/320 走查：域名勾选本页 10 条后菜单 4 项显示 `全部反选（2072）` + `扣除已选 10 条，选中其余 2072 条`；点击后批量条 `已选 2072 个域名`、摘要 `已选 2072 · 当前筛选内 2072 · 筛选外 0`，再次打开菜单显示 `全部反选（10）` + `扣除已选 2072 条，选中其余 10 条`；1280 菜单 320px×272.1px 位于视口内（bottom 548.7）；320 经更多操作打开 286px×272.1px（x=12、right=298、bottom=628.3）不越出视口、页面横向溢出 0；控制台错误 0、服务端日志无 error。截图：`scope-copy-domains-1280-four-items.png`、`scope-copy-domains-320-four-items.png`（目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-evidence/`）。实际入口重启加载最新构建：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，服务端 PID 42916 `MainWindowHandle=0`。
