## SPEC-0037 域名列表注册局名称服务器兜底与缓存

- 状态：Implemented（2026-12-24 用户确认并实现验证；范围：仅名称服务器列；长期持久缓存直到用户手动刷新；兜底浅色并说明为上次查询结果，可点开详情查看；AC-01–AC-08 已验证）
- 日期：2026-12-24
- 关联：[设计说明（兼任机制图）](../design/domain-list-registry-nameservers.md)、[SPEC-0013 注册局名称服务器参考](0013-registry-ns-reference.md)、[SPEC-0035 Wix 账号域名资产自动发现与到期续费接入](0035-wix-premium-assets.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：在域名列表中为缺少注册商 API 名称服务器的域名（`flags.nameserversKnown === false`，当前为 Wix、Ultahost）展示来自注册局 RDAP/WHOIS 的只读名称服务器兜底；用更浅的文字颜色标明它不是 API 返回结果；结果长期持久化缓存，列表加载不主动刷新注册局数据，仅在用户手动要求时更新。
- 用户/角色：本地单用户域名管理员，在域名列表快速判断 Wix 等域名的当前名称服务器线索，区分注册商 API 值与注册局参考，并能查看/刷新参考信息。
- 成功结果：打开域名列表后，NS 限制域名显示本地缓存；无缓存项在后台按当前页补齐一次后以浅色显示注册局参考 host（如 `chuck.ns.cloudflare.com +1`）；悬停/读屏说明来源、上次查询时间与延迟风险，点击行进入详情可查看完整参考信息并手动刷新；刷新/重新进入列表不重复请求注册局，缓存不会随时间自动过期；其他域名与所有导出、统计、筛选、写入语义不变。

### 范围

- 包含：
  - 共享契约：`DomainSummary` 增加 `nameserversKnown`；新增 `RegistryNameservers` 与列表项 `registryNameservers`；新增批量补齐接口 `POST /api/v1/domains/registry-nameservers` 的请求/响应 schema。
  - 服务端：SQLite 迁移 `0012_registry_nameserver_cache.sql` 与表映射；`apps/server/src/domains/registry-nameservers.ts` 负责长期缓存读写、按域名去重与并发 2 的批量补齐；`GET /api/v1/domains` 只读缓存并附带 `registryNameservers`；`POST /api/v1/domains/:id/whois` 在确定性结果后写入/更新缓存。
  - 前端：`DomainTable.tsx` 表格名称服务器单元格与窄屏卡片按浅色展示兜底，并提供来源/上次查询时间/延迟说明与可访问名；`DomainsPage.tsx` 对当前页无缓存的 NS 限制域名触发一次批量补齐并合并结果；`DomainDrawer.tsx` 已有长期缓存时直接展示缓存的注册局参考并跳过自动查询，仅无缓存时自动查询一次，手动点击“刷新参考”才以 `refresh: true` 更新缓存，并在成功后让详情与列表重新读取本地缓存；`registry-ns.ts` 增加列表兜底、补齐判断、缓存转详情参考与自动查询判断辅助函数。
  - 文档与契约：`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/design/registry-ns-reference.md`（记录列表扩展与长期缓存口径）、`docs/provider-api-notes.md`、`README.md`、`docs/specs/README.md`、`DESIGN.md` 相关条目。
- 不包含：
  - 名称服务器以外的字段兜底；DNS 解析或第三方 WHOIS 数据源；新增注册商适配器或修改 Wix/Ultahost 适配器。
  - 修改 `domain.nameservers`、导出、统计、筛选/排序、NS 预览/写入/回读结果或操作审计。
  - 在 `GET /api/v1/domains` 内同步访问注册局、整库后台预取、未查看域名预取、TTL 自动过期/后台定时刷新、新增加设置项。
  - 修改详情抽屉参考块的既有布局与手动刷新交互，或移除“注册局数据”区块按需查询完整公开字段的能力；仅将无缓存时的自动查询规则保留，已有长期缓存时跳过自动查询并直接展示上次查询结果。
- 支持范围：现有 Windows 11 + Node 24.x + pnpm 12.x 支持矩阵；Web 与桌面端共享前端；依赖现有 RDAP/WHOIS 可用性，失败时保持旧缓存或 `—`，不阻断列表。

### 约束与正确结果依据

- 数据不变量：
  - 只有 `nameserversKnown === false` 的域名才读取/返回/补齐注册局参考；`nameserversKnown === true` 的域名 `registryNameservers` 恒为 `null`，不触发任何注册局查询。
  - `GET /api/v1/domains` 与 `GET /api/v1/domains/:id` 只读 SQLite 缓存，不调用 `WhoisService.lookup()`；缓存没有过期时间，一旦写入确定性结论，后续列表、详情打开与批量请求直接返回缓存，不自动刷新。
  - 详情抽屉仅在域名 `nameserversKnown === false` 且无长期缓存（或上次查询失败未写入）时自动查询一次；已有长期缓存时直接展示缓存的来源、上次查询时间、名称服务器与延迟说明，不自动访问注册局。用户点击“刷新参考/重新查询”时以 `refresh: true` 强制查询并更新缓存。
  - 只缓存确定性结果：`registered` 有 NS → `available`，`registered` 无 NS → `empty`，`not_registered` → `not_registered`；超时、限流、网络失败、无效返回不写入缓存、不覆盖旧缓存。
  - 批量接口仅接受 1–200 个域名 ID；忽略未知 ID 与 `nameserversKnown === true` 的域名；已有缓存的域名直接返回不访问注册局；同一域名并发补齐去重，实际外部查询并发不超过 2；单项失败通过 `errorCode` 返回，不导致整批 5xx。
  - 详情 `POST /api/v1/domains/:id/whois` 在确定性结果后写入/更新缓存；失败不覆盖旧缓存；详情接口仍需返回完整 `WhoisLookupResult`，不以紧凑缓存替代“注册局数据”区块；用户手动刷新（`refresh: true`）是已有缓存被更新的唯一主动入口，列表加载与打开详情都不会自动触发已缓存域名的刷新。
  - `domain.nameservers`、`DomainDetail` 主 NS、导出、统计、筛选/排序与所有写入回读字段保持原值。
- 展示不变量：
  - 兜底仅在 API `nameservers` 为空、`nameserversKnown === false` 且缓存 `kind === "available"` 时显示；表格使用比 API 值更浅的 `--c-text-3`，API 值保持 `--c-text-2`。
  - 兜底展示带 `title`/`aria-label`（或等价可访问名），写明“注册局参考（非注册商 API 返回）”、来源、上次查询时间与“可能有延迟”；单元格含 `sr-only` 来源说明；窄屏卡片值后显示“（注册局参考）”；来源区分不只靠颜色。
  - 点击行可打开详情抽屉：已有长期缓存时直接显示“注册局参考”块（来源、上次查询时间、完整 host 列表、延迟说明与“刷新参考”按钮），不自动查询；无缓存时自动查询一次并按结果/错误展示；“注册局数据”区块仍可手动查询完整公开字段。
  - `empty`、`not_registered`、失败或未命中显示现有 `—` 与 API 限制说明。
- 错误与恢复：
  - 注册局查询失败、超时或本地批量请求失败时列表仍可用；缺失项下次列表加载可重试，已有缓存保留；详情抽屉仍可手动刷新并查看原因。
  - 前端只对当前页无缓存的域名触发一次批量请求；相同缺失/失败状态不因窗口聚焦等重取循环触发。
- 质量目标：
  - 列表加载不因注册局查询增加等待；首次补齐在后台完成并原位更新当前页；已缓存域名在任意后续加载中不新增外部查询。
  - 1280 与窄屏（390）无页面横向溢出，表格单元格内容在内容盒内省略且完整值可通过 `title` 取得；兜底文字对比度不低于 4.5:1。
  - 相关单测、类型检查、lint、构建与首屏预算通过；`pnpm check` 若受并行未提交改动影响需如实记录并单独复验本次文件。
- 正确结果依据：用户 2026-12-24 反馈与规格确认（域名列表只对 NS 回读受限域名用注册局名称服务器兜底；字体浅色区分非 API 结果；长期缓存直到用户手动刷新；说明是上次查询结果并可点开详情查看/刷新）；现有 `WhoisService` / `POST /domains/:id/whois` 与 [注册局名称服务器参考](registry-ns-reference.md) 的数据源与状态口径；`DESIGN.md` 的颜色、表格与无障碍规则。

### 验收条件

- AC-01 [MUST]：Given 列表中存在 `nameserversKnown === false`、API `nameservers` 为空且缓存 `kind === "available"` 的域名，When 在 1280 视口查看域名表，Then 名称服务器列以 `--c-text-3` 浅色显示第一个参考 host（多个时 `+N`），`title` 含“注册局参考（非注册商 API 返回）”、来源、上次查询时间、延迟说明与完整 host 列表，单元格含等价的 `sr-only` 来源/时间说明；API 返回 NS 的域名仍以 `--c-text-2` 显示且不受影响；其他列、行操作与详情主 NS 不变。
- AC-02 [MUST]：Given 某个 `nameserversKnown === false` 域名无缓存或已有缓存，When 请求 `GET /api/v1/domains` 或 `GET /api/v1/domains/:id`，Then 服务端不调用注册局查询；无缓存返回 `registryNameservers: null`，已有缓存返回缓存中的 `kind/nameservers/source/fetchedAt`（无过期与 stale 字段）；`nameserversKnown === true` 的域名始终返回 `registryNameservers: null`。
- AC-03 [MUST]：Given 域名列表当前页存在无缓存的 NS 限制域名，When 页面加载完成，Then 前端仅对这些域名调用一次 `POST /api/v1/domains/registry-nameservers`（≤200 个），把返回结果合并到当前列表而不整表重拉；结果到达后行内显示浅色兜底；已有缓存的域名不发起批量请求；相同缺失/失败状态不因聚焦重取循环请求；请求失败时列表保持可用。
- AC-04 [MUST]：Given 批量补齐请求处理 `N` 个域名，When 服务端执行，Then 只处理 `nameserversKnown === false` 的已知域名并忽略其他 ID；已有缓存的域名直接返回且不访问注册局；无缓存域名按并发 ≤2 查询，同域名并发去重；`registered` 有 NS / 无 NS / `not_registered` 分别缓存为 `available` / `empty` / `not_registered`，长期有效，后续列表或批量请求不再访问注册局；超时/限流/失败不写缓存、不覆盖旧值，逐项返回 `errorCode` 且不导致整批 5xx。
- AC-05 [MUST]：Given 某域名已有缓存，When 服务重启或新服务实例（同一数据库）加载列表/详情/调用批量接口，Then 仍直接返回该缓存且不访问注册局；列表加载与打开详情都不会因时间推移自动刷新缓存；仅当详情手动刷新成功（`refresh: true`）或详情无缓存自动查询得到确定性结果时，`fetchedAt` 与缓存内容才更新。
- AC-06 [MUST]：Given 详情抽屉打开一个 `nameserversKnown === false` 的域名，When 该域名已有长期缓存，Then 直接展示缓存的来源、上次查询时间、host 列表、延迟说明与“刷新参考”按钮，不自动请求 `/whois`；When 该域名无缓存，Then 自动请求一次 `POST /api/v1/domains/:id/whois`（`refresh: false`）。When 用户点击“刷新参考”，Then 以 `refresh: true` 请求；确定性结果更新缓存、详情参考与列表兜底及上次查询时间；超时/失败/无效不覆盖旧缓存，详情保留旧参考并显示刷新错误；详情仍返回完整 WHOIS 结果，“注册局数据”区块继续可查询完整公开字段。
- AC-07 [MUST]：Given 390 视口卡片视图或 1280 表格视图，When 展示可用兜底、缺失、失败与打开详情状态，Then 页面无横向溢出、表格单元格内容不越界（`+N` 与完整 host 可通过 `title` 取得）、兜底文字与 API NS 文字颜色可区分且对比度不低于 4.5:1；窄屏卡片显示“（注册局参考）”，`title`/可访问名明确来源与上次查询时间，无仅靠颜色传达的歧义；加载/补齐不阻塞行操作；点击行可打开详情查看信息并刷新；浏览器控制台与服务端日志无本次改动引入的异常。
- AC-08 [MUST]：Given 实现完成，When 执行相关单测、类型检查、lint、`pnpm build` 与 `pnpm openapi:generate`，Then 本次改动文件检查与构建/首屏预算通过、OpenAPI 快照与契约文档一致；实际入口（保持 `lan`/`password`/`0.0.0.0:8765`）加载最新构建后，Wix 10 个域名显示浅色注册局参考，刷新与重新进入不新增注册局查询，打开详情不自动查询，详情手动刷新后列表同步更新，非 Wix 域名显示不变；服务端日志无异常；不执行真实 NS 写入。

### 风险与恢复边界

- 影响面：共享领域 schema、域名列表响应、域名路由与 WHOIS 路由、新增 SQLite 表、域名表 NS 单元格、卡片详情与详情抽屉缓存同步；不涉及写操作、导出、统计或外部凭据。
- 风险等级：L2（只读外部查询 + 本地长期缓存表 + 列表异步补齐全链路；失败有旧值/`—` 兜底，不改变写入与数据真源）。
- 恢复边界：迁移只新增 `registry_nameserver_cache` 表，不改既有表；应用前备份真实数据库；回滚代码后可保留该表，无数据修复成本。外部注册局失败/限流不影响本地域名数据与写操作。

### 设计说明

见 [域名列表注册局名称服务器兜底与缓存](../design/domain-list-registry-nameservers.md)（含数据/接口设计、关键决策、机制图、状态矩阵、复用清单与验证计划）。

### 任务

- T-01：服务端持久缓存、契约与批量补齐接口
  - AC：AC-02、AC-04、AC-05、AC-06
  - 依赖：无
  - 范围：`packages/shared` schema、`apps/server/src/db` 迁移与表定义、`apps/server/src/domains/registry-nameservers.ts`、域名/WHOIS 路由与 `app.ts`、相关单测与 OpenAPI 快照
  - 完成：列表只读缓存；批量接口按规则补齐/去重/长期缓存；详情查询写入缓存；单测与契约测试覆盖
  - 验证：服务端单测、shared 测试、`pnpm typecheck`、`pnpm openapi:generate`
  - 证据：E1、E2、E3（共享契约/迁移/缓存服务/批量与详情路由/单测/OpenAPI）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：前端列表兜底展示与当前页异步补齐
  - AC：AC-01、AC-03、AC-07
  - 依赖：T-01
  - 范围：`DomainTable.tsx`、`DomainsPage.tsx`、`DomainDrawer.tsx`、`registry-ns.ts`、API client/queries、`styles.css` 单类增量、web 单测
  - 完成：兜底浅色展示与来源说明、卡片文案、无缓存时批量补齐与合并、详情刷新同步列表、无循环请求
  - 验证：web 单测、`pnpm build`、浏览器 1280/390 实走查
  - 证据：E1、E2、E4（web 单测、构建、1700/1280/390 浏览器走查与网络/控制台检查）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档同步与实际入口验收
  - AC：AC-08（及 AC-01–AC-07 最终复核）
  - 依赖：T-01、T-02
  - 范围：设计/规格/API 契约/README/DESIGN 相关条目、实际实例重启与真实 Wix 数据走查
  - 完成：文档一致；相关检查与构建通过；实际入口验证完成并回写证据与状态
  - 验证：`pnpm check`（或归因既有失败后复验相关项）、`pnpm build`、实际入口浏览器与日志/网络检查
  - 证据：E1、E2、E3、E4（文档同步、实际入口重启、Wix/Spaceship 走查、日志 0 异常）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无（全仓 lint 的 8 个 error 来自未修改的并行草稿 `prototype/filter-popover-draft.html`，已在 E1 归因）

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户反馈：浅色区分非 API 兜底；DESIGN.md 颜色/表格规则 | `DomainTable.tsx`、`registry-ns.ts`、`styles.css` | test + manual | E1（`registry-ns-reference.test.ts` 列表兜底模型与合并用例）；E4（1700/1280 兜底颜色 `rgb(98,104,114)`、`+1` 可见不越界、完整 `title`/`sr-only`，API NS 颜色 `rgb(74,79,87)` 不变） | PASS |
| AC-02 | 用户要求列表加载不自动刷新；现有 DomainSummary 契约 | `domains/query.ts`、`routes/domains.ts`、shared schema | test | E1（`registry-nameservers-routes.test.ts`：列表与详情只读缓存、无缓存/null、nameserversKnown=true 为 null、无外部查询）；E4（重启后仅 GET /domains，无 POST/外部查询） | PASS |
| AC-03 | 用户要求长期缓存并避免重复刷新；按需补齐范围 | `DomainsPage.tsx`、`queries.ts`、`client.ts`、批量接口 | test + manual | E1（`pendingRegistryNameserverDomainIds`、`mergeRegistryNameserverResults` 用例；批量接口忽略非限制/未知 ID）；E4（空缓存首载触发一次 POST 并合并 10 行；有缓存后仅 GET；非 Wix 账号无 POST） | PASS |
| AC-04 | 现有 `WhoisService` 确定性状态与 RDAP/WHOIS 口径 | `domains/registry-nameservers.ts`、`routes/domains.ts` | test | E1（`registry-nameservers.test.ts`：仅无缓存域名查询、已有缓存不访问注册局、确定性结果长期缓存、失败不缓存且下次重试、并发 2、同域名 in-flight 去重、`empty`/`not_registered`、一年后仍命中）；`registry-nameservers-routes.test.ts`（超时返回 errorCode、整批 200、参数校验 400） | PASS |
| AC-05 | 用户确认：长期缓存直到手动刷新 | 缓存迁移、`registry-nameservers.ts` | test + manual | E1（跨服务实例一年后仍读缓存、`PRAGMA table_info` 无过期列）；E4（实际库 10 条缓存、应用备份后迁移 0012；重启后仍直接展示；详情已有缓存无自动 `/whois`） | PASS |
| AC-06 | SPEC-0013 详情参考边界；用户确认可点开查看与手动刷新 | `routes/whois.ts`、`registry-nameservers.ts`、`DomainDrawer.tsx` | test + manual | E1（详情刷新确定性结果覆盖缓存、失败不覆盖旧缓存；`needsRegistryNameserverAutoLookup`、`describeCachedRegistryNameserverReference` 用例）；E4（已有缓存打开详情仅 GET 详情，显示缓存来源/上次查询；点击刷新 POST `refresh:true` 后列表与详情更新为 17:53；模拟 503 保留旧参考与时间并显示刷新失败） | PASS |
| AC-07 | DESIGN.md 表格、响应式与无障碍规则 | `DomainTable.tsx`、`styles.css` | manual + test | E4（1700 页面 1700/1700；1280 页面 1270/1270、兜底列 180=表头 180、子元素越界 0；390 卡片 390/390 无溢出、值含“（注册局参考）”且颜色 `rgb(98,104,114)`；控制台 0 error、当前实例日志 151 条 0 异常） | PASS |
| AC-08 | 项目 AGENTS.md 交付门禁 | 全部改动、文档、实际入口 | build + manual | E1（typecheck、pnpm test 全通过、修改文件 Biome 0 error、OpenAPI 契约测试通过；全仓 lint 8 error 仅来自并行草稿 `prototype/filter-popover-draft.html` 并在证据摘要归因）；E2（pnpm build 通过、首屏 371.38 kB/114.32 kB gzip）；E3/E4（实际实例重启保持 lan/password/0.0.0.0:8765、buildChanged=false、Wix/Spaceship 走查、日志 0 异常、未执行真实 NS 写入） | PASS |

### 规格变更记录

- 2026-12-24：新建 SPEC-0037（域名列表注册局名称服务器兜底与缓存），状态 Draft。
- 2026-12-24：用户确认规格并调整缓存口径：仅名称服务器列；长期持久缓存、不设 TTL、不自动刷新，直到用户在详情手动要求刷新；说明结果是上次查询的结果，可点开详情查看来源/时间并刷新。状态改为 Accepted，移除 stale/过期刷新相关约束与验收。
- 2026-12-24：实现并验证；为严格满足“直到用户手动要求刷新”，详情接口增加 `registryNameservers` 缓存字段，已有长期缓存时打开详情跳过自动查询，仅无缓存时自动查询一次；AC-02/05/06/07/08 同步收紧并更新证据，状态改为 Implemented。

### 验证证据

- E1（自动检查）：`pnpm typecheck` 通过；`pnpm test` 退出码 0（shared 66、server 471 通过 + 2 跳过、desktop 21、web 114、ops 30、windows 5、electron 6）；本次 25 个修改文件 `biome check` 0 error（仅既有 warning）；`pnpm openapi:generate` 后契约测试通过；全仓 `pnpm check` 的 lint 阶段因并行未提交草稿 `prototype/filter-popover-draft.html` 的 8 个既有 a11y error 退出 1（与本次改动无关，未修改该文件）。
- E2（构建）：`pnpm build` 退出码 0；首屏预算通过（`assets/index-Bck0ZLsH.js` 371.38 kB minified / 114.32 kB gzip；`assets/index-DGdi24Og.css` 141.81 kB / 24.26 kB gzip）。
- E3（实际入口与数据）：实际库经备份 `C:/Users/Administrator/Desktop/code_demo/backups/domain-dashboard-pre-registry-ns-20261224-1748` 后应用迁移 `0012_registry_nameserver_cache.sql`；Wix 10 个域名首次加载经一次 `POST /domains/registry-nameservers` 补齐并落库 10 条；重启后重新加载仅 `GET /domains`，无补齐/外部查询；随后缓存中按同一机制新增 8 个 Ultahost NS 限制域名的补齐记录，最终缓存 18 条（10 Wix + 8 Ultahost，全部 `available`）；当前实例 `status --json`：`running=true`、`status=ok`、`database=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`（最终复核 `startedAt=2026-12-24T09:57:09.187Z`）。
- E4（浏览器与日志）：1700 视口 10 行浅色兜底、`+1` 可见、页面 1700/1700；1280 横向滚动到名称服务器列，页面 1270/1270、列宽 180/180、子元素越界 0；390 卡片颜色 `rgb(98,104,114)`、值含“（注册局参考）”、页面 390/390、卡片越界 0；Spaceship 账号 50 行 API NS 颜色 `rgb(74,79,87)`、0 兜底、仅 GET；打开缓存详情无 `/whois`；点击刷新 `{"refresh":true}` 后时间更新为 17:53；模拟 503 保留旧参考并显示“刷新失败”；控制台 error 0；服务端日志 151 条 JSON 中 level≥40/status≥400 为 0，err 日志仅 ops 启停进度两行。证据目录：`C:/Users/Administrator/Desktop/code_demo/domain-list-registry-ns-evidence-20261224/`（`verification-summary.md`、`server-log-check.txt`、4 张截图）。未执行真实 NS 写入。
