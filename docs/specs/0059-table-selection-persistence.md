## SPEC-0059 表格批量勾选在当前标签页持久化

- 状态：Implemented（2026-12-30 用户验收通过；用户已确认设计说明、两枚只读解析接口与验收条件）
- 日期：2026-12-30
- 关联：[设计说明（表格批量勾选在当前标签页持久化设计）](../design/table-selection-persistence.md)、[SPEC-0056](0056-table-selection-scope.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[API 契约](../design/api-contract.md)

### 目标与用户结果

- 目标：四张主数据表（域名列表、账号列表、注册局查询结果、注册局查询历史）的批量勾选在刷新页面、同标签页前进后退或切到其他页面再回来时保留；仅使用当前标签页 `sessionStorage`，恢复时自动丢弃已确认不存在的对象，网络等无法确认时保留选择。
- 用户/角色：在本地域名管理控制台筛选、跨页/跨筛选累积选择并执行批量导出、名称服务器变更、注册局查询、账号批量操作或历史删除的单用户。
- 成功结果：刷新后行/卡片勾选、批量条、选择范围菜单计数、筛选内/外计数与批量操作对象和刷新前一致（筛选/分页等页面状态按既有 URL 机制保持，“仅看已选”视图不持久化）；已删除/清理的对象不留在已选集合；恢复失败可重试且不产生逐条域名详情请求；关闭标签页后不保留、不写 `localStorage`/URL/服务端。

### 范围

- 包含：
  - `apps/web/src/lib/selection-storage.ts`（版本化 `sessionStorage` 键、JSON 容错解析、去重/过滤、空集移除键、写入异常降级、可注入存储与单测）与 `apps/web/src/lib/use-persistent-selection.ts`；`selection.ts` 新增 `retainSelectionIds`/`removeSelectionIds`。
  - 四张主表选择状态接入持久化与恢复校验：`DomainsPage.tsx`（表格与卡片）、`AccountsPage.tsx`（表格与卡片）、`WhoisResultPanel.tsx`（批量查询结果与历史详情结果，按 `jobKey` 隔离）、`WhoisHistoryPanel.tsx`（历史列表）；恢复失败/重试与恢复中状态；既有成功清空规则保持；共享 `SelectionScopeMenu` 可选 `summaryText` 在恢复中/失败时替代计数摘要。
  - 新增只读接口 `POST /api/v1/domains/selection/resolve` 与 `POST /api/v1/whois/history/selection/resolve`（共享请求/响应 schema、服务端路由与存储查询、客户端方法、OpenAPI 与契约文档更新）；`listDomainsByIds` 与历史解析按批查询避免 SQLite 绑定变量上限。
  - 同步更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-selection-scope.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/specs/README.md`、根 `README.md` 文档索引与说明。
- 不包含：
  - 不持久化“仅看已选”视图、筛选/排序/分页/每页/视图模式、列宽/列序/显隐、选择范围菜单开关状态。
  - 不持久化同步范围弹层、账号导入预览/待移除账号、按清单勾选弹窗、列头筛选值清单、导出弹窗、名称服务器/账单/编辑弹窗等弹窗内临时选择。
  - 不修改选择作用域、集合运算、筛选内/外计数、动作上限、批量动作请求体/确认语义与现有成功清空规则。
  - 不写入 `localStorage`/URL/服务端，不改数据库 schema、设置接口/设置项、认证或服务运行模式，不新增写入类业务接口，不改造 `TableLabPage`。
- 后续阶段：无。
- 支持范围：本地 Web 控制台（Chromium/Electron 与既有支持浏览器）；验证视口 1280 与 390（320 回流抽查）；支持 `sessionStorage` 的浏览器环境，存储被禁用/配额满时降级为不持久化。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 存储键与格式：域名 `domain-dashboard.domains-selection.v1`、账号 `domain-dashboard.accounts-selection.v1`、查询历史 `domain-dashboard.whois-history-selection.v1`、查询结果 `domain-dashboard.whois-result-selection.v1:<jobKey>`；值为去重非空字符串 ID 的 JSON 数组；集合为空移除键；损坏/异常值按空处理且不阻塞页面。
  - 恢复校验：账号列表在请求成功后才按完整账号列表裁剪（加载中/失败不裁剪）；查询结果仅在任务非运行中且结果加载后按全部结果域名裁剪；域名与查询历史通过新增解析接口一次校验并裁剪确认缺失 ID；全部缺失时清空并移除存储键；恢复校验不受筛选/排序/分页/视图变化影响。
  - 恢复失败（网络/服务错误）保留已选与存储项；域名页不逐条回退查询详情，恢复完成前隐藏可能误导的筛选内/外计数并禁用依赖详情的动作；查询历史恢复完成前禁用批量删除并显示校验/失败原因；清除选择与重试始终可用，清除后在途响应不得回填选择。
  - 解析接口只读、`cache-control: no-store`、认证与既有路由一致；严格校验请求体；域名响应按 `name` 升序且仅含本地存在项与本地 `registryDomain` 摘要，不访问注册局/网络；历史响应仅含本地存在 ID 并保留去重后的请求顺序；均按批查询避免 SQLite 绑定变量上限，`total` 与返回数量一致。
  - 恢复/裁剪后的已选集合 S 与批量条、选择范围菜单、主按钮、确认框、最终请求体/任务项/导出内容/删除对象一致，保持 SPEC-0056 的选择作用域与上限规则；不因恢复或失效裁剪改变筛选/分页/URL。
- 错误与恢复：
  - 存储不可用/配额异常时不抛错、不影响内存选择与批量操作；下次变化仍尝试写入。
  - 解析失败保留选择并显示可读错误与重试；重试成功完成裁剪/补齐；全部失效自动清空；清除选择移除存储键。
  - 恢复请求在途时清除选择或选择变化时，丢弃过期响应或按函数式更新只移除已确认缺失项，不覆盖用户新选择。
- 质量目标：2000+ 已选域名刷新后仅 1 次解析请求且无逐条 `GET /api/v1/domains/:id`；2000+ ID 请求体远小于 1 MiB 边界；读取/写入 `sessionStorage` 不阻塞首屏（纯 ID JSON，不存整行快照）；现有首屏构建预算保持通过；四张表 1280/390/320 无页面横向溢出，批量条/选择范围菜单/表尾/Toast 不重叠。
- 正确结果依据：2026-12-30 用户确认的覆盖范围（四张主表统一）、存储方式（当前标签页 `sessionStorage`、关闭标签页清空）与失效处理（自动丢弃已确认不存在项、无法确认时保留）；项目 `AGENTS.md` 筛选/选择/动作范围门禁与表格验收要求；SPEC-0056 的选择作用域与动作契约；现有账号/域名/查询结果/历史批量动作契约。作用域动作验收走用户自然路径：刷新恢复后直接基于当前已选（含筛选内/外）查看摘要与选择范围菜单，再触发批量动作并断言最终请求体/任务项/导出内容/删除对象与摘要、主按钮数量一致；不以纯函数单测或可见行数替代。

### 验收条件

- AC-01 [MUST] Given 用户在四张主表任一张（含域名/账号卡片视图）勾选了当前页、跨页或筛选外对象，When 刷新页面、同标签页前进后退或切到其他页面再回到该表，Then 已选集合从该表版本化 `sessionStorage` 键恢复，行/卡片勾选状态、批量条计数、选择范围菜单计数与筛选内/外计数（域名/历史在解析完成后）与刷新前一致；“仅看已选”视图不恢复；筛选/分页/排序/视图等页面状态按既有机制保持；关闭标签页后不保留，不读取/写入 `localStorage`、URL 参数或服务端的选择持久化字段。
- AC-02 [MUST] Given 任一主表已恢复选择，When 执行行/卡片勾选、本页/筛选作用域动作、按清单勾选、名称服务器定位带入、清除选择或既有批量动作成功后的清空，Then 每次选择变化同步写入或移除对应存储键（空集 `removeItem`），查询结果按 `jobKey` 隔离互不影响；既有成功清空规则与集合语义不变；`sessionStorage` 缺失/禁用/配额异常或值损坏时页面不报错、内存选择与批量操作正常，损坏值按空处理。
- AC-03 [MUST] Given 存储中包含已不存在的对象（被移除账号、已清理/删除历史、已删除域名、已结束任务结果中不存在域名），When 刷新恢复并完成对应校验（账号列表请求成功、查询结果任务非运行且已加载、域名/历史解析接口成功），Then 仅从已选集合移除确认缺失的 ID 并写回存储，保留仍存在的 ID；全部缺失时自动清空并移除存储键；账号列表加载中/失败与运行中查询结果不裁剪；筛选/分页/排序/视图不受影响。
- AC-04 [MUST] Given 域名列表或注册局查询历史恢复时解析接口失败（网络/5xx），When 页面加载完成，Then 原已选 ID 与存储项保留且不误删；不产生逐条 `GET /api/v1/domains/:id` 回退；批量条显示恢复失败与重试入口，清除选择可用；域名页恢复完成/失败期间不显示误导性的筛选内/外计数且依赖详情的动作禁用并给出可读原因，历史页恢复完成前禁用批量删除并给出可读原因；点击重试成功后完成缺失裁剪与域名详情补齐；恢复在途时清除选择会移除存储键且过期响应不回填。
- AC-05 [MUST] Given 调用 `POST /api/v1/domains/selection/resolve` 或 `POST /api/v1/whois/history/selection/resolve`，When 提交存在的、缺失的、重复的、乱序的或大批量（超过 2000 个，未超 1 MiB 请求体）ID，Then 请求体严格校验（未知字段/非法 ID/空数组返回 400）；域名接口返回按 `name` 升序的存在项 `{ items, total }`（含本地 `registryDomain` 摘要或 `null`、不访问注册局/网络、只读、`cache-control: no-store`、`total===items.length`）；历史接口返回去重后保持请求顺序的存在 ID `{ ids, total }`（`total===ids.length`，不修改历史与运行中任务）；认证与既有路由一致，无数据库迁移与设置变更。
- AC-06 [MUST] Given 刷新恢复后存在跨页/筛选外已选（已确认存在），When 用户只做筛选后直接查看批量条与选择范围菜单并执行批量动作（如域名导出已选、历史删除确认或其他既有批量动作），Then 摘要、选择范围菜单计数、主按钮与最终请求体/任务项/导出内容/删除对象使用同一恢复后的集合 S，筛选内/外计数正确，动作上限判断沿用既有契约（超限禁用并给可读原因），已失效项不会进入请求。
- AC-07 [MUST] Given 在 1280/390/320 视口使用表格/卡片视图与键盘，When 走查恢复成功、校验中、校验失败、重试、全部失效清空与清除选择状态，Then 批量条恢复状态/错误/重试与现有批量按钮样式一致且可键盘操作，不新增裸文字按钮或一次性表格/私有样式；批量条、选择范围菜单、表尾、Toast 不相互遮挡，页面无横向溢出；恢复与裁剪不改变列宽、列序、筛选、排序、分页、表头/粘性列、列宽自适应与卡片详情既有行为；浏览器控制台与服务端日志无意外错误。
- AC-08 [MUST] Given 实现完成，When 回归同步范围弹层、账号导入、按清单勾选、列头筛选值清单、导出弹窗、TableLab 与四张主表既有选择作用域/批量动作，Then 上述弹窗内选择不持久化、语义与请求不变；既有 `GET /api/v1/domains/selection` 与 `GET /api/v1/whois/history/selection` 行为不变；未新增设置项、数据库迁移、一次性表格 CSS 或私有单元格样式。
- AC-09 [MUST] Given 交付验收，When 运行门禁并在实际入口验证，Then `pnpm check` 与 `pnpm build`（含首屏预算）通过；新增/更新 shared、server、web 测试覆盖存储模块、两枚解析接口与页面恢复/裁剪/失败路径；`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-selection-scope.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/specs/README.md` 与 `README.md` 索引已同步；在实际入口（默认 `http://127.0.0.1:8765/`，保持原运行与认证模式）加载最新构建，在 1280 与 390 走查四表与卡片视图的刷新恢复、失效裁剪（含注入不存在 ID 与全部失效）、失败重试、清除选择、同标签页跨页面往返与新标签页不恢复，断言最终请求体/导出内容/删除对象与摘要一致，实际查看截图且控制台与服务端日志无意外错误；证据记录在仓库外并在本规格记录命令结果与证据位置。

### 风险与恢复边界

- 影响面：前端四张主表选择状态与批量条辅助信息、共享选择存储模块、`packages/shared` 两枚请求 schema、服务端两枚只读 POST 路由与查询方法、OpenAPI/契约/表格文档。不涉及数据库结构、设置、认证与批量动作接口。
- 风险等级：L2。新增只读解析接口与浏览器当前标签页持久化；风险来自恢复请求与用户操作竞态、存储损坏/配额、失效 ID 混入批量请求，以及大量 ID 的请求体/响应/分批查询；通过请求序号/函数式裁剪、失败保留与重试、只读分批接口和 2000+ 域名实测控制。持久化仅存 ID 到当前标签页 `sessionStorage`，不扩大数据暴露面。
- 恢复边界：无数据迁移；两枚接口为增量只读能力，旧客户端不调用即保持原行为；回滚移除持久化接线与接口即可，遗留 `sessionStorage` 键不影响功能，已执行批量动作结果不受影响。

### 设计说明

详见 [表格批量勾选在当前标签页持久化设计](../design/table-selection-persistence.md)（包含存储键模型、恢复/裁剪矩阵、失败与重试、两枚只读解析接口契约、参考实现与复用清单、验证计划）。用户 2026-12-30 确认四张主表覆盖、`sessionStorage` 当前标签页生命周期与自动丢弃已确认不存在项，并确认设计与验收条件进入实现。

### 任务

- T-01：共享选择存储模块与客户端表恢复（账号列表、注册局查询结果）
  - AC：AC-01、AC-02、AC-03、AC-07
  - 依赖：无
  - 范围：`apps/web/src/lib/selection-storage.ts`、`use-persistent-selection.ts`、`selection.ts`、`AccountsPage.tsx`、`WhoisResultPanel.tsx`、相关 web 测试与文档；不改弹窗内选择与数据库/设置
  - 完成：账号与查询结果（含域名/账号卡片）刷新或同标签页往返恢复选择；账号加载成功前不裁剪、查询结果运行中不裁剪；失效项移除与全部失效清空；存储异常不阻塞；现有成功清空规则与作用域语义保持
  - 验证：`selection-storage` 纯函数/存储测试与页面相关测试；`pnpm typecheck`/`pnpm test`；实际入口走查账号/查询结果（含历史详情结果）恢复、筛选外计数、注入失效 ID 裁剪、清除选择与刷新
  - 证据：E1（web 49 文件/251 项通过，含新增 `selection-storage.test.ts` 4 项与 `selection.test.ts` 新增 `retainSelectionIds`/`removeSelectionIds` 4 项）；E4（账号 1280 选 2 恢复 bulk “已选 2 个账号”与勾选 2，搜索 Chenzhan 后 当前筛选内 1 · 筛选外 1；注入 missing 后刷新 storedCount 2/hasBogus false；清除选择移除键；全失效刷新无批量条/key null；卡片视图选 1 刷新恢复 checkedCards 1/bulk 1 并恢复原 table 偏好；查询结果 job a87 选 `unitedairpartsmeta.com` 刷新恢复 checked 1 且未调用解析接口，注入 `bogus-domain.example` 刷新裁剪为原值；job 2e16 独立键 `clothesdailyedituk.com`，返回 job a87 恢复其选择；截图 `accounts-1280-restored.png`、`accounts-390-restored.png`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：域名列表恢复（只读解析接口 + 批量补齐详情 + 失败重试）
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-06、AC-07
  - 依赖：T-01（共享存储模块）
  - 范围：`packages/shared` 域名选择解析请求 schema、`apps/server/src/routes/domains.ts`、`apps/server/src/domains/query.ts`（`listDomainsByIds` 分批查询）、`apps/web/src/api/client.ts`、`DomainsPage.tsx`、相关 server/web 测试与契约文档；不改域名列表/选择快照接口、导出/名称服务器/设置契约
  - 完成：`POST /api/v1/domains/selection/resolve` 严格校验、只读、按名排序、含本地注册局摘要、大批量分批查询；域名页刷新后仅一次解析请求恢复选择与 `selectedDetails`，缺失项移除，失败保留并显示重试，不逐条查询详情，恢复状态/禁用原因/计数处理符合 AC；2000+ 已选恢复无 N+1 且导出/批量动作对象一致
  - 验证：server 路由与查询测试、web 存储/恢复测试；`pnpm typecheck`/`pnpm test`/`pnpm build`；实际入口域名列表（含卡片）刷新恢复 2000+ 已选、筛选外计数、注入失效/全部失效、模拟失败重试与导出请求体断言
  - 证据：E1（server `api.test.ts` 新增 resolve 用例：存在/缺失/重复/乱序、600 存在 + 500 缺失批量分批、严格校验 400、CSRF 403、未认证 401、`cache-control: no-store`；全量 server 72 文件/527 通过 + 2 skipped）；E4（域名页刷新 10 已选恢复 checked 10 与 bulk，仅一次 POST `/api/v1/domains/selection/resolve` 200、无逐条 `/domains/:id`、无 `仅看已选` chip；搜索 abrasive 当前筛选内 1 · 筛选外 9，选择范围菜单 5 项及副文案正确、Esc 回焦；注入 missing 刷新 storedCount 10/hasBogus false；全失效注入刷新 bulk 消失/key null；全选当前筛选 2082 后存储 81,199 字节，刷新恢复 checked 50/bulk 2082、resolveCount 1、domainDetailCount 0、overflowX 0；新标签页无 key/无批量条且原标签保持 2082；清除选择移除 key；选 2 点击导出已选 XLSX 捕获 POST `/api/v1/export/domains.xlsx` 200 且 idCount 2；SPA fetch 拒绝模拟失败显示“恢复已选域名失败，请重试”、重试按钮、仅看已选/变更名称服务器 disabled 带原因、注册局查询 aria-disabled、选择范围菜单 summaryText“恢复上次选择失败，请重试”且项全部 disabled；恢复 fetch 重试后恢复 10 已选、domainGetCount 0；1280/390/320 截图与 overflowX 0）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：注册局查询历史恢复（只读解析接口 + 失败重试）
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05、AC-06、AC-07
  - 依赖：T-01（共享存储模块）
  - 范围：`packages/shared/src/whois.ts` 历史解析请求 schema、`apps/server/src/whois/history.ts`、`apps/server/src/routes/whois.ts`、`apps/web/src/api/client.ts`、`WhoisHistoryPanel.tsx`、相关 server/web 测试与契约文档；不改历史列表/选择快照/删除/清理与运行中任务保护语义
  - 完成：`POST /api/v1/whois/history/selection/resolve` 严格校验、只读、去重保序、大批量分批查询；历史列表刷新恢复选择，缺失项裁剪、全部失效清空，校验中/失败禁用删除并显示状态与重试，清除选择丢弃过期响应；筛选内/外计数与删除确认/请求体对象一致
  - 验证：server 路由与存储测试、web 恢复测试；`pnpm typecheck`/`pnpm test`/`pnpm build`；实际入口历史列表刷新恢复（含筛选外）、注入失效/全部失效、模拟失败重试、非破坏性核对删除确认集合（不执行未授权破坏性删除）
  - 证据：E1（`whois-history-routes.test.ts` 新增 POST resolve 有效/缺失/重复请求、严格校验 400、CSRF 403、401、`cache-control: no-store`；`whois-history.test.ts` `listExistingIds` 去重保序、包含运行中任务、600 缺失 + 存在的分批查询、只读不删除）；E4（历史列表选 2 刷新恢复 2、resolveCount 1、overflow 0；注入 missing 刷新 storedCount 2/hasBogus false；SPA fetch 拒绝模拟失败显示“恢复已选记录失败，请重试”、重试按钮、删除所选 disabled 且 title 原因、选择范围菜单 summaryText 与禁用原因；恢复 fetch 重试后 bulk 2、删除所选可用、无重试按钮、storedCount 2；点击删除所选打开确认“删除所选历史记录…将删除所选 2 条历史任务…删除 2 条记录”后取消未删除；打开历史详情沿用既有清空规则将列表选择键移除；截图 `whois-history-1280-restored.png`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：跨表一致性、文档/契约同步与整体验收
  - AC：AC-01、AC-02、AC-06、AC-07、AC-08、AC-09
  - 依赖：T-01、T-02、T-03
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-selection-scope.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/specs/README.md`、`README.md`、跨表回归与证据；不扩大功能范围
  - 完成：四张主表与卡片视图恢复/裁剪/失败/重试/清除与既有作用域回归通过；文档与契约同步；`pnpm check`、`pnpm build` 通过；实际入口保模式加载最新构建并完成 1280/390/320 走查、截图、请求断言与日志检查
  - 验证：`pnpm check`、`pnpm build`、`pnpm openapi:generate`、改动文件 Biome、实际入口按 AC-09 走查并实际查看截图、检查控制台与服务端日志；汇总 RTM 证据
  - 证据：E1（`pnpm typecheck` 退出码 0；`pnpm check` 退出码 0：typecheck、Biome 0 error（既有 warnings 来自 prototype 文件）、shared 14 文件/83 项、server 72 文件/527 通过 + 2 skipped、desktop 5 文件/21 项、web 49 文件/251 项、ops 30、windows 5、electron 6；`pnpm build` 退出码 0，`check-budget` 通过 `assets/index-d8xqY3a4.js` 373.94 kB minified / 114.98 kB gzip；`pnpm openapi:generate` 写入 `docs/design/openapi.json` 新增 476 行；改动 20 个 TS/TSX/测试文件 `biome check --write` 通过）；E2（实际入口 `http://127.0.0.1:8765/` 加载最新构建 `meta web-build-id=my9i6n45-zym114up`，`ops status --json`：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 46720 `MainWindowHandle=0`，隐藏 VBS 启动器脱离工具 shell；控制台错误 0，服务端 out 日志无 error/4xx/5xx、err 日志仅 ops 启动行）；E3（文档同步：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-selection-scope.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/specs/README.md`、`README.md`、本设计/规格已更新；未新增设置项、数据库迁移、一次性表格 CSS 或私有样式）；E4（截图实际查看：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-persistence-evidence/` 下 `domains-1280-restored.png`、`domains-390-restored.png`、`domains-320-restored.png`、`accounts-1280-restored.png`、`accounts-390-restored.png`、`whois-result-1280-restored.png`、`whois-history-1280-restored.png`；走查产生的临时下载文件已删除、自建浏览器标签组已关闭，未执行破坏性批量动作）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认四张主表统一、当前标签页 sessionStorage；SPEC-0056 作用域口径 | `selection-storage.ts`、`use-persistent-selection.ts`、四张主表组件/页面 | web 单测 + 实际入口刷新/往返走查 | E1（`selection-storage.test.ts`、`selection.test.ts`）；E4（域名 10/2082、账号 2/卡片 1、查询结果 1、历史 2 刷新恢复；仅看已选不恢复；新标签页无选择；关闭标签页清空） | PASS |
| AC-02 | 用户确认存储生命周期；现有选择与清空规则 | `selection-storage.ts`、`use-persistent-selection.ts`、四张主表 | web 单测 + 实际入口存储键检查 | E1（JSON 容错/去重/空集移除/写入异常/键隔离单测）；E4（各表 key 写入与清除选择移除键；存储值 81,199 字节；查询结果按 jobKey 隔离；历史详情清空规则保持） | PASS |
| AC-03 | 用户确认自动丢弃已确认不存在项 | 账号裁剪 effect、查询结果裁剪、两枚解析接口调用与请求拒绝响应 | web 单测 + server 测试 + 实际入口注入失效 ID | E1（`retain/remove` 单测、server 解析接口测试）；E4（四表注入 missing/bogus 后 storedCount 保留真实项且 hasBogus false；四表全失效自动清空/无批量条/键移除；账号加载中不裁剪由 effect 门禁与测试覆盖） | PASS |
| AC-04 | 用户确认无法确认时保留选择；项目失败恢复门禁 | 恢复请求状态/重试 UI、域名页批量条、历史面板批量条、`SelectionScopeMenu` summaryText | web 单测 + 实际入口失败模拟与重试 | E4（域名/历史 SPA fetch 拒绝模拟：失败文案、重试按钮、清除可用、域名依赖详情动作 disabled/aria-disabled 原因、历史删除 disabled 原因、选择范围菜单 summaryText 与禁用原因；恢复 fetch 重试成功；域名 domainGetCount 0；初始/重试恢复均无逐条详情） | PASS |
| AC-05 | 新增只读解析接口契约与现有路由约定 | shared schema、server 路由/查询、client、OpenAPI/契约 | server 路由/存储测试 + openapi 生成 + 契约核对 | E1（server resolve 测试覆盖存在/缺失/重复/顺序/排序/摘要/严格 400/CSRF 403/401/只读/600+500 分批/`cache-control: no-store`；`pnpm openapi:generate` 更新 `openapi.json`）；E3（api-contract 已补两节） | PASS |
| AC-06 | 项目“摘要、主按钮、确认框与实际请求一致”门禁 | 四张主表恢复后的选择集合与批量动作接线 | web 测试 + 实际入口请求体/导出/确认集合断言 | E4（域名筛选 abrasive 后摘要 筛选内 1/筛选外 9 与选择范围菜单 5 项副文案一致；导出已选 XLSX POST `/api/v1/export/domains.xlsx` idCount 2；历史已选 2 确认框“将删除所选 2 条…删除 2 条记录”与集合一致；账号筛选摘要 1/1；查询结果批量条计数一致） | PASS |
| AC-07 | 项目表格/无障碍/响应式门禁与共享原语要求 | 批量条恢复状态、四张表布局与既有表格原语 | 实际入口 1280/390/320 走查 + 截图 + 控制台/日志检查 | E2/E4（域名/账号/历史/查询结果 1280 与 390、域名 320 overflowX 0；批量条与截图实际查看；选择范围菜单 Esc 回焦触发按钮；禁用原因可见；未新增私有样式/近似表格；控制台错误 0、服务端无 error/4xx/5xx） | PASS |
| AC-08 | 既有规格边界（SPEC-0006、0056 等） | 弹窗选择不改、既有 GET selection 不改、表格原语复用 | 回归测试 + 代码/文档核对 | E1（shared/server/desktop/web 全量测试与既有选择作用域用例通过；`sync-scope` 委托保持不变）；E3（未改弹窗选择、既有 GET selection、设置项、数据库迁移或表格样式） | PASS |
| AC-09 | 项目交付验收门禁 | 测试、文档、实际入口与证据记录 | `pnpm check`/`pnpm build`/`pnpm openapi:generate`、实际入口走查与日志 | E1（`pnpm check` 退出码 0、`pnpm build` 预算通过、openapi 生成）；E2（保模式运行状态、PID 46720 MainWindowHandle 0、构建 meta、日志）；E3（文档索引/契约/表格规范已同步）；E4（截图与走查证据、临时下载清理、标签关闭） | PASS |

### 验证记录

- 自动化：`pnpm typecheck` 退出码 0；`pnpm check` 退出码 0（含 typecheck、Biome 0 error（283 条既有 warnings 来自 prototype 文件）、shared 83、server 527 通过 + 2 skipped、desktop 21、web 251、ops 30、windows 5、electron 6）；`pnpm build` 退出码 0（首屏预算 `assets/index-d8xqY3a4.js` 373.94 kB minified / 114.98 kB gzip）；`pnpm openapi:generate` 更新 `docs/design/openapi.json`（+476 行）；改动 20 个 TS/TSX/测试文件 Biome 通过。
- 实际入口：`http://127.0.0.1:8765/` 加载最新构建 `meta[name=web-build-id]=my9i6n45-zym114up`，`node scripts/ops.mjs status --json` 返回 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 46720 `MainWindowHandle=0`；隐藏 VBS 启动器脱离工具 shell，服务独立存活。四张主表与卡片视图刷新恢复、跨页/筛选外计数、注入失效与全失效、失败保留与重试、清除选择、新标签页隔离、2000+ 域名单次解析恢复（2082 已选、81,199 字节、1 次 resolve、0 次详情请求）、导出请求体与历史删除确认集合均已走查；控制台错误 0、服务端日志无 error/4xx/5xx。截图与实测存放在仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-selection-persistence-evidence/` 并已实际查看（`domains-1280-restored.png`、`domains-390-restored.png`、`domains-320-restored.png`、`accounts-1280-restored.png`、`accounts-390-restored.png`、`whois-result-1280-restored.png`、`whois-history-1280-restored.png`）。
- 未运行项与边界：真实无 `sessionStorage`/配额耗尽浏览器未实测（由可注入存储单测覆盖）；未在 Firefox/Safari 与真实触屏/读屏设备实测；未执行破坏性批量同步/删除动作（按现有授权仅验证确认框与集合，不提交删除）；走查产生的导出文件与浏览器标签已清理。

### 规格变更记录

- 2026-12-30：新建 SPEC-0059（Draft）。用户已确认四张主表统一保留、使用当前标签页 `sessionStorage`、恢复时自动丢弃已确认不存在项且无法确认时保留；待确认设计说明、两枚只读解析接口与验收条件后进入实现。
- 2026-12-30：用户确认设计说明、两枚只读解析接口与验收条件，状态改为 Accepted 并进入实现。
- 2026-12-30：实现、自动化门禁与实际入口自验完成，更新验证记录与 RTM 为 PASS，状态改为 Implemented（待用户验收）。
- 2026-12-30：用户验收通过，状态改为 Implemented（已验收）。
