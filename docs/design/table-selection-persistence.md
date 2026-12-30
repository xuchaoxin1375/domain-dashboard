# 表格批量勾选在当前标签页持久化设计

- 状态：Implemented（2026-12-30 用户确认设计说明与 SPEC-0059 后完成实现、自动化与实际入口自验，用户验收通过）
- 日期：2026-12-30
- 关联：[SPEC-0059](../specs/0059-table-selection-persistence.md)、[表格选择作用域与当前筛选结果跨页选择设计](table-selection-scope.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[API 契约](api-contract.md)

## 背景与问题

- 四张主数据表（域名列表、账号列表、注册局查询结果、注册局查询历史）的批量勾选保存在页面内存 `Set`，刷新页面、同标签页前进后退或切到其他页面再回来都会丢失；用户常先跨页/跨筛选累积选择再执行批量动作，刷新后需要重新查找与勾选，2000+ 域名跨页选择时重选成本尤其高。
- [SPEC-0056](../specs/0056-table-selection-scope.md) 曾把“不把选择持久化到 URL、localStorage 或服务端”列为非目标；本次用户明确要求在刷新后保留勾选，适用于四张主表，采用当前标签页 `sessionStorage`，并在恢复时自动丢弃已确认不存在的对象。本设计按新需求取代该非目标中的持久化限制，选择作用域、计数、动作上限与批量动作契约不变。
- 域名列表与注册局查询历史是服务端分页，已选项可能位于当前页、当前筛选之外；域名页还依赖已选域名摘要才能显示筛选内/外计数、注册局查询名称与变更名称服务器计划。恢复不能退化为逐条 `GET /api/v1/domains/:id` 请求。

## 目标与用户结果

- 用户在任何一张主表（含域名/账号卡片视图）勾选后，刷新页面、同标签页前进后退或切到其他页面再回来，已选集合恢复，行/卡片勾选状态、批量条、选择范围菜单计数、筛选内/外计数与实际操作对象与刷新前一致。
- 恢复只保存稳定 ID，不保存整行快照；域名与注册局历史通过新增只读解析接口一次校验并补齐所需信息，不产生逐条详情请求。
- 已确认不存在的对象（账号被移除、历史被清理、域名被移除、查询结果对应条目已不存在）在恢复校验时自动从已选集合移除；全部失效则自动清空并移除存储键。
- 因网络等原因无法完成校验时保留原选择，不误删；批量条给出可重试状态与重试入口，用户可重试或清除选择。
- 关闭标签页后不保留（`sessionStorage` 随标签页结束），不写入 `localStorage`、URL 或服务端，不影响其他标签页。

## 非目标

- 不改变选择作用域、集合运算、筛选内/外计数口径、动作上限、批量动作请求体与确认框语义。
- 不持久化“仅看已选”视图、筛选/排序/分页/每页/视图模式（各自现有 URL 或偏好机制不变）、列宽/列序/显隐偏好、选择范围菜单开关状态。
- 不持久化弹窗/临时流程内的选择：同步范围弹层、账号导入预览/待移除账号、按清单勾选弹窗、列头筛选值清单、导出弹窗、名称服务器批量弹窗、OpenProvider/NameSilo 账单与编辑弹窗等。
- 不修改数据库 schema、设置接口/设置项、认证或服务运行模式；不新增写入类业务接口。
- 不改变现有批量动作成功后的清空规则（例如账号批量同步/强制刷新开始成功后清空、注册局历史批量删除/清理全部成功后清空、注册局查询结果重试所选成功后清空；域名导出与名称服务器等保持现状）。

## 参考实现与复用清单（动手门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | 四张主表现有选择实现：[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)（`selected`/`selectedDetails`/`selectionBusy` 与筛选快照）、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)（`selectedIds` 与账号列表裁剪 effect）、[`WhoisResultPanel.tsx`](../../apps/web/src/components/WhoisResultPanel.tsx)（按 `jobKey` 挂载的 `selectedDomains`）、[`WhoisHistoryPanel.tsx`](../../apps/web/src/components/WhoisHistoryPanel.tsx)（服务端分页选择与快照请求）；现有首选项存储参考 [`view-mode.ts`](../../apps/web/src/lib/view-mode.ts) 的版本化键、`try/catch` 与可注入存储；服务端参考 [`routes/domains.ts`](../../apps/server/src/routes/domains.ts) 的 `GET /selection` 与 [`domains/query.ts`](../../apps/server/src/domains/query.ts) 的 `listDomainsByIds`、[`routes/whois.ts`](../../apps/server/src/routes/whois.ts) 的 `GET /whois/history/selection` 与 [`whois/history.ts`](../../apps/server/src/whois/history.ts) 的 `listSelection` |
| 复用原语 | [`selection.ts`](../../apps/web/src/lib/selection.ts) 的集合运算与摘要；共享 `SelectionScopeTrigger`/`SelectionScopeMenu`、批量条 `.bulk-bar`/`.page-with-bulk`、`ActionLimitButton`、现有错误/忙态文案与 Toast；现有 `.data-table`/卡片模板、表头/列宽/粘性列协议；服务端 `domainListItemSchema`、`domainSelectionResponseSchema`、`whoisHistorySelectionResponseSchema`、`id` 校验与 `cache-control: no-store` 约定；OpenAPI 自动生成入口 |
| 与参考实现的差异 | 仅新增共享选择持久化模块与两枚只读解析接口，不改表格 DOM、单元格模板、列宽/排序/筛选/分页/批量条样式与动作顺序；域名页恢复时以一次批量解析替代恢复场景下的逐条详情查询；恢复状态/错误/重试只在现有批量条辅助信息与操作区补充，不新增一次性表格样式或私有组件 |
| 验收项 | 四张主表与卡片视图刷新恢复、跨页/筛选外已选恢复；筛选内/外计数与操作对象一致；失效项自动移除（含全部失效）；校验失败保留选择并可重试；域名恢复无逐条详情请求；清除选择与既有成功清空规则移除存储键；1280/390/320 无横向溢出、批量条/菜单/表尾/Toast 不重叠；控制台与服务端日志无意外错误；现有表格与选择作用域回归通过 |

## 存储模型

- 仅使用当前标签页 `sessionStorage`；键名版本化，值统一为去重后的非空字符串 ID 的 JSON 数组，避免保存整行数据或敏感字段：

| 对象 | 存储键 | 值 |
| --- | --- | --- |
| 域名列表 | `domain-dashboard.domains-selection.v1` | 域名 ID 数组 |
| 账号列表 | `domain-dashboard.accounts-selection.v1` | 账号 ID 数组 |
| 注册局查询历史列表 | `domain-dashboard.whois-history-selection.v1` | 历史任务 ID 数组 |
| 注册局查询结果 | `domain-dashboard.whois-result-selection.v1:<jobKey>` | 该任务结果中的域名数组；按任务隔离，切换任务读取各自存储项 |

- 共享前端模块 `apps/web/src/lib/selection-storage.ts`（及轻量 React hook）负责：读取时 `JSON.parse` 容错、过滤非字符串/空串并去重；写入时序列化并捕获存储禁用/配额异常（不阻塞页面，内存选择继续可用）；集合为空时 `removeItem` 对应键；键名生成与存储对象可注入以便单测。
- 四张表以 `sessionStorage` 读出的集合作为初始状态；任何选择变化（行/卡片勾选、本页/筛选作用域、按清单勾选、名称服务器定位带入、清除选择、动作成功后的既有清空）继续通过现有状态更新路径写入或移除存储项，不新增第二套选择状态。
- 浏览器复制标签页可能复制当前 `sessionStorage` 初始快照，之后各自独立写入；不同标签页不共享、不监听跨标签 `storage` 事件。

## 恢复与失效清理机制

| 表格 | 校验/裁剪时机 | 已确认不存在的对象 | 校验失败行为 |
| --- | --- | --- | --- |
| 账号列表 | 账号列表请求成功（`accountsQuery.isSuccess`）后，对比完整 `accounts` 列表（不受筛选/分页影响）；加载中/失败不裁剪 | 从已选移除并写回存储；列表加载前不误删恢复的选择 | 保留已选与存储；页面既有加载失败重试成功后继续裁剪 |
| 注册局查询结果 | 任务非运行中（`running=false`）且结果已加载时，对比该任务全部结果域名；运行中不裁剪（结果可能尚未全部返回） | 从已选移除并写回；任务切换按 `jobKey` 各自恢复与裁剪 | 不涉及额外请求；无结果或已结束任务中不存在的域名按上述规则移除 |
| 域名列表 | 初始化读取恢复 ID 后调用 `POST /api/v1/domains/selection/resolve`（一次请求）；返回条目写入 `selectedDetails`，仅保留返回 ID | 响应中缺失的 ID 从已选移除（全部缺失则清空并移除存储键）；不因等待而按 ID 逐条查询详情 | 保留已选与存储，不逐条回退，显示恢复失败与重试；恢复完成前隐藏筛选内/外计数并禁用依赖详情的批量动作与选择修改（保留清除选择与重试） |
| 注册局查询历史 | 初始化读取恢复 ID 后调用 `POST /api/v1/whois/history/selection/resolve`（一次请求）；按返回 ID 裁剪；筛选/分页变化不触发恢复校验 | 响应中缺失的 ID 从已选移除；全部缺失则清空 | 保留已选与存储，显示恢复失败与重试；恢复完成前显示校验状态并禁用批量删除（保留清除选择与重试） |

- 恢复校验与当前筛选、分页、排序、视图模式无关；校验期间筛选/分页/视图变化不失效恢复请求，也不改变已选集合。
- 用户在恢复请求在途时清除选择：立即清空并移除存储键，恢复响应按请求序号/信号判定过期后丢弃，不回填已选；其他选择变更（若入口可用）使用函数式更新，只移除已确认失效的 restored ID，不覆盖新增选择。
- 失效裁剪写回存储后，批量条摘要、选择范围菜单、主按钮数量与最终请求体/任务项/导出内容/删除对象均基于裁剪后的同一集合 S，保持既有“摘要、主按钮、确认框与实际对象一致”门禁。
- 错误与重试：恢复响应失败或非 2xx/网络异常时设置可读错误文本，批量条提供重试按钮（沿用批量条按钮样式，不新增裸文字链接）；重试成功后完成裁剪/补齐并清除错误；重试前“清除选择”始终可用。域名页恢复失败时 `selectedDetails` 不完整，因此筛选内/外计数不显示误导值，依赖域名名称/详情的动作禁用并显示恢复中/失败原因；导出已选仍按精确 ID 可用与否由实现按同门禁处理，若选择禁用同样显示可读原因。

```mermaid
flowchart TD
  A["页面挂载：读取 sessionStorage 键"] --> B{"存储值合法且非空？"}
  B -- "否（无值/损坏/异常）" --> Z["按空选择进入现有页面流程"]
  B -- "是：恢复 ID 集合 R" --> C{"表格类型"}
  C -- "账号列表" --> D["等待账号列表请求成功（失败不裁剪）"]
  D --> E["按完整账号列表裁剪 R 得到 S"]
  C -- "注册局查询结果" --> F["任务非运行中时按全部结果域名裁剪 R 得到 S"]
  C -- "域名列表 / 注册局查询历史" --> G["调用只读 resolve 接口（一次请求提交 R）"]
  G --> H{"请求成功？"}
  H -- "是" --> I["按返回存在项裁剪 R；域名页同时补齐 selectedDetails"]
  H -- "否（网络/服务失败）" --> J["保留 R 与存储，显示恢复失败 + 重试；禁止依赖详情/删除的批量动作"]
  J --> K["重试成功后重新校验；清除选择则清空并丢弃在途响应"]
  I --> L["写回裁剪后的 S，移除空存储键；批量条/菜单/动作使用同一 S"]
  E --> L
  F --> L
  S0["用户选择变化（勾选/作用域/粘贴/清除/动作成功后清空）"] --> M{"集合为空？"}
  M -- "是" --> N["removeItem 存储键"]
  M -- "否" --> O["setItem 序列化 ID 数组；写入异常不阻塞内存选择"]
  L --> P["用户继续筛选/分页/批量动作：沿用现有选择作用域与请求体"]
```

## 服务端只读解析接口

- `POST /api/v1/domains/selection/resolve`
  - 请求体：严格对象 `{ ids: string[] }`（`strict()` 拒绝未知字段；ID 复用共享 `id` 规则，至少 1 项、去重；不设拍脑袋条数上限，受服务端既有 JSON 请求体 1 MiB 边界约束）。
  - 响应：复用 `domainSelectionResponseSchema`，`{ items: DomainListItem[], total }`；仅返回本地 SQLite 中存在的域名，按 `name` 升序（复用 `listDomainsByIds` 语义并分批 `IN` 查询避免大量 ID 的 SQLite 绑定变量上限），`registryDomain` 摘要与列表/选择接口一致（只读本地缓存，不访问注册局），`total === items.length`。
  - 只读、`cache-control: no-store`、认证与其他域名路由一致；不修改数据库或触发同步/外部网络请求；空结果合法（全部缺失）。
- `POST /api/v1/whois/history/selection/resolve`
  - 请求体：严格对象 `{ ids: string[] }`（同上，至少 1 项、去重，受 1 MiB 请求体边界约束）。
  - 响应：复用 `whoisHistorySelectionResponseSchema`，`{ ids, total }`；仅返回本地历史中存在的任务 ID，保留请求顺序（去重后）并跳过缺失项，`total === ids.length`；按批查询避免绑定变量上限。
  - 只读、`cache-control: no-store`、认证与其他历史路由一致；不修改历史、不删除运行中任务、不访问网络。
- 客户端 `apps/web/src/api/client.ts` 新增 `resolveDomainSelection(ids, signal?)` 与 `resolveWhoisHistorySelection(ids, signal?)`；共享包新增两枚请求 schema 并更新 `docs/design/openapi.json`（`pnpm openapi:generate`）与 `docs/design/api-contract.md`。
- 现有 `GET /api/v1/domains/selection` 与 `GET /api/v1/whois/history/selection` 语义、参数与响应保持不变。

## 质量目标与性能

- 2000+ 已选域名刷新后只发起一次解析请求（请求体约数十 KB，响应与既有选择快照同量级），不产生逐条 `GET /api/v1/domains/:id`；不保存整行快照导致 `sessionStorage` 体积与每次写入开销过大。
- `sessionStorage` 单键为纯 ID JSON；正常规模（账号数十、历史数十、查询结果数百、域名 2000+）写入与读取为毫秒级；存储配额或禁用时降级为不持久化，页面与内存选择不报错。
- 不新增表格/弹窗私有 CSS 或近似组件；既有首屏构建体积预算保持通过。

## 失败与回滚

- 失败路径：存储损坏/被禁用/配额满按空或忽略写入处理；解析接口失败保留选择并提供重试；筛选/分页/选择变化与在途恢复响应竞争时丢弃过期响应或只做函数式失效裁剪；全部失效自动清空；恢复请求失败时不使用逐条详情查询替代。
- 回滚：移除四张表的选择持久化读写接线与恢复 UI/校验请求、移除两枚只读路由与共享 schema/客户端方法、撤回 `openapi.json` 与文档即可；无数据库迁移、无数据格式变更，`sessionStorage` 中遗留的版本化键不影响旧代码（可通过清除站点数据移除），已执行批量动作结果不受影响。

## 验证计划

- 自动化：新增 `selection-storage` 纯函数/hook 测试（合法解析、损坏/非数组/空值、去重、空集移除键、写入异常、表/任务键隔离、失效裁剪辅助）；服务端测试覆盖两枚解析接口（存在/缺失/重复/顺序/排序/注册局摘要/严格参数/空数组/认证/只读与运行中任务边界/大批量分批查询）；更新受影响的页面测试并保持现有选择作用域测试通过。
- 实际入口 `http://127.0.0.1:8765/`（保持原运行与认证模式）：在 1280 与 390 走查四张主表与卡片视图——勾选（含筛选外/跨页）→ 刷新恢复（含 `sessionStorage` 键与 `location` 未写选择）→ 批量条/选择范围菜单计数与刷新前一致 → 自然路径执行非破坏性动作或核对请求体 ID 集合与摘要/按钮一致；通过篡改 `sessionStorage` 注入不存在 ID 验证自动移除与全部失效清空；模拟解析接口失败验证保留选择、错误与重试、无逐条详情请求；验证清除选择/既有成功清空规则移除存储键、新标签页不恢复（同标签页恢复）；检查 1280/390/320 无横向溢出、批量条/菜单/表尾/Toast 不重叠、控制台与服务端日志无意外错误；不执行未获授权的破坏性批量动作。
- 文档：同步更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-selection-scope.md`（持久化非目标被新规格取代的说明）、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/specs/README.md`、根 `README.md` 文档索引与说明。

## 用户确认结论与待确认项

- 2026-12-30 已确认：覆盖四张主数据表（含卡片视图，弹窗内临时选择不保留）；使用当前标签页 `sessionStorage`，关闭标签页清空；恢复时自动丢弃已确认不存在的对象，网络等原因无法确认时保留选择。
- 2026-12-30 已确认：本设计说明、新增两枚只读解析接口、SPEC-0059 的验收条件与验证范围；状态改为 Accepted 并进入实现；同日实现与自验完成，用户验收通过。

## 验证记录（2026-12-30，自验完成，用户验收通过）

- 自动化：`pnpm typecheck`、`pnpm check`（typecheck、Biome 0 error、shared 83、server 527 通过 + 2 skipped、desktop 21、web 251、ops 30、windows 5、electron 6）、`pnpm build`（首屏预算通过 `assets/index-d8xqY3a4.js` 373.94 kB minified / 114.98 kB gzip）均退出码 0；`pnpm openapi:generate` 更新 `docs/design/openapi.json`；改动文件 Biome 格式化/检查通过；新增 web `selection-storage.test.ts` 与 `selection.test.ts` 裁剪用例、server `api.test.ts` 与 `whois-history-routes.test.ts`/`whois-history.test.ts` 解析接口用例。
- 实际入口 `http://127.0.0.1:8765/`：加载最新构建 `meta web-build-id=my9i6n45-zym114up`，`node scripts/ops.mjs status --json` 保持 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 46720 `MainWindowHandle=0`（隐藏 VBS 启动器脱离工具 shell）。
  - 域名：勾选 10 刷新恢复 10/批量条/勾选状态，仅 `POST /api/v1/domains/selection/resolve` 1 次、无逐条详情请求，`仅看已选` 不恢复；搜索 abrasive 后摘要 当前筛选内 1 · 筛选外 9 与选择范围菜单 5 项副文案一致，Esc 回焦触发按钮；注入不存在 ID 刷新自动裁剪，全部失效自动清空并移除键；全选当前筛选 2082 后存储 81,199 字节，刷新恢复 checked 50/bulk 2082/解析 1 次/详情 0 次；新标签页无选择且原标签保持；清除选择移除键；选 2 导出已选 XLSX 请求体 `ids` 2 条与摘要一致；模拟解析失败显示“恢复已选域名失败，请重试”与重试按钮，禁用仅看已选/变更名称服务器并带原因、注册局查询 aria-disabled、选择范围菜单 summaryText 与禁用原因；恢复后重试成功且无逐条详情查询。
  - 账号：选 2 刷新恢复 2/批量条/勾选，搜索 Chenzhan 后 当前筛选内 1 · 筛选外 1；注入 missing 刷新裁剪为 2；清除选择移除键；全部失效刷新清空；卡片视图选 1 刷新恢复 checked 1/bulk 1 并恢复原 table 视图偏好。
  - 注册局查询结果：历史详情 job a87 选 `unitedairpartsmeta.com` 刷新恢复 checked 1/无解析接口调用；注入 `bogus-domain.example` 刷新裁剪；job 2e16 独立键 `clothesdailyedituk.com` 并存，返回 job a87 恢复其选择；打开详情时既有清空历史列表选择规则保持。
  - 注册局查询历史：选 2 刷新恢复 2/解析 1 次；注入 missing 刷新裁剪为 2；模拟解析失败显示“恢复已选记录失败，请重试”与重试按钮、删除所选禁用并带原因、选择范围菜单 summaryText 与禁用原因；恢复后重试成功、删除可用；点击删除所选打开确认框显示将删除 2 条与确认按钮“删除 2 条记录”，取消未删除。
- 截图（已实际查看，仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-persistence-evidence/`）：`domains-1280-restored.png`、`domains-390-restored.png`、`domains-320-restored.png`、`accounts-1280-restored.png`、`accounts-390-restored.png`、`whois-result-1280-restored.png`、`whois-history-1280-restored.png`；1280/390/320 页面 `overflowX=0`，批量条/选择范围菜单/表尾无重叠，控制台错误 0、服务端日志无 error/4xx/5xx。走查产生的临时下载 `domain-dashboard_domains_2026-12-30_1024.xlsx` 已删除，自建浏览器标签组已关闭，未执行破坏性批量动作。
- 未运行项与边界：真实无 `sessionStorage`/配额耗尽浏览器未实测（由可注入存储单测覆盖）；未在 Firefox/Safari 与真实触屏/读屏设备实测；320 仅抽查域名页恢复布局；未执行破坏性同步/删除提交。
