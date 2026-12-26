## SPEC-0043 注册局基本信息兜底与对比

- 状态：Implemented（本规格 AC-01–AC-13 已验证，2026-12-26 用户验收通过；整体目标尚未完成：R-02 已验收，R-03 从未成功同步账号范围未执行、待确认，见 [路线图](../roadmap.md#注册局基本信息兜底)）
- 日期：2026-12-26
- 关联：[设计说明（兼任机制图）](../design/registry-domain-fallback.md)、[SPEC-0037 域名列表注册局名称服务器兜底与缓存](0037-domain-list-registry-nameservers.md)、[SPEC-0013 注册局名称服务器参考](0013-registry-ns-reference.md)、[SPEC-0021 注册局查询并发状态与查询历史](0021-whois-history-concurrency.md)、[域名注册局 WHOIS/RDAP 查询设计](../design/whois-lookup.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：把现有注册局 RDAP/WHOIS 名称服务器参考扩展为通用的注册局基本信息兜底与对比层。对 API 暂不可用账号、注册商 API 缺失或未知的字段，使用独立长期快照缓存提供注册局公开字段兜底；API 可用时也能在详情中查询并逐字段对比。注册局数据不写回 `domains` 主数据，不改变导出、统计、筛选与写入回读语义。
- 用户/角色：本地单用户域名管理员，在域名列表快速识别哪些值是注册商 API 返回、哪些是注册局参考；在详情抽屉核对注册商 API 与注册局公开字段的差异，并手动刷新注册局参考。
- 成功结果：
  - 域名列表对 API 缺失、未知或账号 API 不可用的到期时间、名称服务器、转移锁显示浅色注册局兜底，带来源、上次查询时间与延迟说明；API 值保持原色，其他字段与导出不变。
  - 当前页存在无快照的兜底对象时，后台自动补齐一次；后续加载、刷新与重启命中长期缓存，不重复访问注册局。
  - 详情抽屉直接展示本地快照并给出 API 与注册局的逐字段对比、完整公开字段与查询平台路径；无快照的兜底对象打开时自动查询一次；健康完整域名不自动查询，可按“查询注册局数据”手动查询后对比；手动刷新才更新快照，失败保留旧快照与旧时间。
  - 旧名称服务器缓存作为“仅名称服务器”的部分快照继续可读；状态、未注册、部分快照与刷新失败都有明确文案与恢复入口。

### 范围

- 包含：
  - 共享契约：新增 `RegistryDomainSnapshot`、`RegistryDomainSummary`、`RegistryDomainComparison` 等 schema；`DomainListItem`/`DomainDetail` 增加 `registryDomain` 字段；新增共享纯逻辑 `isRegistryFallbackCandidate`；由新字段替代 `registryNameservers`/`registryDomain` 的重复输入（迁移期保持兼容说明）。
  - 服务端：新增 SQLite 迁移 `0013_registry_domain_cache.sql` 与 `registry_domain_cache` 表映射；新增注册局快照服务（长期缓存读写、旧表部分快照回退、兜底资格与冷却判定、并发 2 与同域名 in-flight 去重、确定性结果落库）；`GET /api/v1/domains` 与 `GET /api/v1/domains/:id` 只读本地快照；新增 `POST /api/v1/domains/registry-snapshots` 当前页批量补齐接口；扩展 `POST /api/v1/domains/:id/whois` 将任意本地域名的确定性结果写入完整快照；取代旧 `POST /api/v1/domains/registry-nameservers` 写入路径，保留旧表只读回退。
  - 前端：列表到期、名称服务器、转移锁三列在 API 缺失/未知/账号 API 不可用时以浅色展示注册局兜底并可访问说明；窄屏卡片同步展示与标注；当前页无快照兜底对象的自动批量补齐、请求去重与列表/详情缓存合并；详情抽屉“注册局数据”区块升级为快照初始化、对比汇总、逐字段对比、完整公开字段复用 `WhoisDetails`、部分快照提示、状态矩阵与手动刷新；过期响应丢弃。
  - 文档与契约：`docs/design/api-contract.md`、`docs/design/openapi.json`、相关 `docs/design/` 文档、`DESIGN.md`、`README.md`、`docs/specs/README.md` 与 `docs/provider-api-notes.md` 的必要同步。
- 不包含：
  - 在本规格内为本地没有记录的域名或从未成功同步的账号提供注册局建号查询、手工归属或注册局参考入口；其中本地未收录域名的注册局参考与从未同步账号归属核对列入下方后续阶段。
  - 把注册局字段写入 `domains`、`nameservers_json`、`flags_json` 或改变统计、筛选、排序、导出主字段、名称服务器写入/回读、DNSSEC 控制与操作审计；导出不新增注册局列或兜底填值。
  - 缓存 TTL 自动过期、后台定时刷新、整库预取、批量任务中心，或自动补齐的暂停/继续/取消/停止入口。
  - 把注册局参考用作名称服务器写入、回读确认、DNSSEC 变更确认或 `unknown`/`presumed_success` 判定依据。
  - 修改注册局查询工具页、查询历史、CSV 导出、并发设置与批量任务行为；工具页查询不自动写入域名快照。
  - 返回或持久化完整注册人/管理/技术/账单联系人对象；长期快照不持久化 `raw` 原始响应正文。
  - 新增注册商适配器、DNS 解析探测、第三方 WHOIS 服务、设置项或清理既有 `registry_nameserver_cache` 表。
- 后续阶段（不属于本规格交付，整体目标未完成）：
  - R-02：本地未收录域名的注册局参考——已在 [SPEC-0044](0044-unlisted-domain-registry-reference.md) 实现并于 2026-12-26 验收通过（域名页搜索空态本地精确核对、按需注册局参考入口与结果卡，不写 `domains`、快照表或历史），不属于本规格交付。
  - R-03：从未成功同步账号与本地无记录域名的归属核对/清单能力——原“不处理”部分待用户确认业务必要性、数据来源与权限边界，不需要则记 Won't do，状态 `PLANNED`。
  - 完整目标、优先级、粗略排期、依赖与续接线索见 [路线图与阶段待办](../roadmap.md#注册局基本信息兜底)。
- 支持范围：现有 Windows 11 + Node 24.x + pnpm 12.x 支持矩阵；Web 与桌面端共享前端；依赖现有 RDAP/WHOIS 可用性；无浏览器/未执行项按 `NOT_RUN` 记录。

### 约束与正确结果依据

- 数据与作用域不变量：
  - `GET /api/v1/domains`、`GET /api/v1/domains/:id` 只读本地快照（新表优先，旧表无新快照时回退为 `partial=true` 部分快照），不访问注册局。
  - 只有满足 `isRegistryFallbackCandidate` 的本地域名才进入自动补齐与自动详情查询；健康且字段完整的域名不因列表或详情打开产生外部请求。
  - 兜底对象判定：`accountStatus === "error"` 或 `accountBlocked === true`、`expiresAt == null`、`nameserversKnown === false` 或 `nameservers.length === 0`、`PROVIDER_LOCK_KNOWN[provider] === false` 任一成立；口径由共享层同一函数给出。
  - 批量接口只接受 1–200 个唯一域名 ID，忽略未知 ID 与非兜底对象；已有快照（含部分快照）直接返回不访问注册局；无快照且不在冷却中的域名调用 `WhoisService.lookup()`；实际外部并发 ≤2，同域名并发去重；单项失败通过 `errorCode` 返回，整体不 5xx。
  - 失败冷却：同一无成功快照域名从 `last_attempt_at` 起 30 分钟内自动补齐返回 `errorCode=REGISTRY_AUTO_COOLDOWN` 且不访问注册局；手动刷新忽略冷却。
  - 只缓存 `registered` / `not_registered` 确定性结果；超时、限流、网络失败、空响应或无效结果不写快照、不覆盖旧快照与 `fetched_at`，仅记录尝试时间/错误码。
  - 长期快照不设过期时间，跨服务重启与一年后仍命中；`snapshot_json` 不含 `raw` 与 `cached`，不含完整联系人对象。
  - 详情 `POST /api/v1/domains/:id/whois` 对任意本地域名确定性结果写入/更新快照，保持响应为完整 `WhoisLookupResult`；`refresh: true` 绕过内存缓存并忽略冷却；工具页 `POST /api/v1/whois/lookup` 不写域名快照。
  - `domains` 主数据、导出、统计、筛选/排序、名称服务器写入与回读、DNSSEC 控制保持原值与原语义。
- 展示与对比不变量：
  - 列表兜底仅用于到期、名称服务器、转移锁三列，且仅在 API 缺失、未知或账号 API 不可用且快照 `status === "registered"` 且对应字段有值时显示；域名状态、自动续费、隐私、注册商、账号、最后同步不做列表兜底。
  - 兜底文字使用 `--c-text-3`，API 值保持原色；`title` 与 `sr-only` 文案含“注册局参考（非注册商 API 返回）”、来源、上次查询时间与“可能有延迟”；窄屏卡片值后加“（注册局参考）”。来源区分不只靠颜色。
  - `empty`、`not_registered`、部分快照缺失字段、查询失败或未命中时不显示兜底编造值，保留 API 值或 `—`。
  - 对比字段为到期时间（UTC 日期）、名称服务器（规范化主机名集合、忽略顺序与大小写）、转移锁（双方布尔值）、DNSSEC（仅支持且非 `unknown` 的布尔化状态）、隐私保护（仅注册局返回非空布尔值时可比）；域名状态、自动续费与注册商平台归属不参与差异判定。
  - 对比状态为 `一致`、`有差异`、`仅注册局提供`、`仅 API 提供`、`不可比较`；详情显示各状态计数，不把差异标为错误或自动修复。
  - 账号 API 不可用时详情提示本地 API 值为上次同步结果与最后同步时间；快照 `not_registered` 且本地仍有记录时显示“注册局返回未注册”警告且不渲染列表兜底值。
  - 详情状态覆盖：未查询、自动查询中、查询失败、快照可用、部分快照、刷新中、刷新失败（保留旧快照/旧对比/旧时间）、注册局未注册；快速切换、同域重开或刷新只采用当前请求与快照，忽略过期响应。
  - 完整公开字段复用 `WhoisDetails`（长期快照无 `raw` 时不显示原始响应折叠）；实时手动查询结果携带 `raw` 时沿用现有展示。
- 错误与恢复：
  - 自动补齐请求、列表接口或单域名失败不阻断列表与行操作；缺失项保留现有值或 `—`；相同缺失/失败状态不因聚焦等重取循环请求，下次满足条件的列表加载或详情打开可重试，冷却继续生效。
  - 详情自动查询单次打开最多一次；失败后仅手动“重新查询”，不自动循环重试；刷新失败保留旧快照与旧时间并显示脱敏错误。
  - 迁移只新增 `registry_domain_cache` 表，不改既有表；真实应用前备份数据库与 `master.key`；回滚代码后旧表与新增表均可保留。
- 质量目标：
  - 列表加载不因外部注册局查询增加等待；当前页补齐在后台完成并只更新受影响行，不整表重拉、不阻塞排序/选择/打开详情。
  - 1280 与 390 视口无横向溢出；列表单元格内容在内容盒内省略且完整值可通过 `title` 取得；兜底文字与背景对比度 ≥4.5:1；对比状态不只依赖颜色；键盘可操作；`prefers-reduced-motion` 下加载动画退化不影响状态文字。
  - 相关单测、类型检查、lint、构建与首屏预算通过；OpenAPI 快照/契约测试与文档一致；浏览器控制台与服务端日志无本次改动引入的异常；不执行真实名称服务器写入。
- 正确结果依据：2026-12-26 用户确认的六个口径（仅兜底对象自动触发；完整公开字段；详情对比 + 列表兜底；独立快照缓存；本期不处理未同步账号；长期缓存 + 手动刷新）；既有 `WhoisService` 的 RDAP 优先/WHOIS 回退与确定性状态口径；[域名注册局 WHOIS/RDAP 查询设计](../design/whois-lookup.md)；[SPEC-0037](0037-domain-list-registry-nameservers.md) 与 [SPEC-0013](0013-registry-ns-reference.md) 的只读参考边界；`DESIGN.md` 的颜色、表格与无障碍规则。

### 验收条件

- AC-01 [MUST]：Given 任意本地域名已有新表完整快照或旧名称服务器缓存，When 请求 `GET /api/v1/domains` 或 `GET /api/v1/domains/:id`，Then 仅读取本地 SQLite 且不调用注册局；新表摘要/完整快照按契约返回，新表无快照时回退旧表为 `partial=true` 部分快照，两者皆无返回 `null`；`registryDomain` 之外的列表项与详情字段不变。
- AC-02 [MUST]：Given 本地域名分别满足账号 `accountStatus=error`、`accountBlocked=true`、到期时间为空、`nameserversKnown=false` 或名称服务器为空、`PROVIDER_LOCK_KNOWN[provider]=false`，When 请求列表补齐或打开详情，Then 均判定为兜底对象；健康且字段完整的域名不触发任何自动注册局请求。
- AC-03 [MUST]：Given 列表当前页存在兜底对象且本地无快照，When 页面加载或分页/筛选得到该页，Then 前端只对其中无快照的兜底对象发起一次批量补齐请求（≤200 个 ID），相同查询状态与 ID 集合不因重渲染、窗口聚焦或请求失败循环请求；返回结果原位合并到当前列表与已选详情缓存，不整表重拉，不阻塞行操作，失败时列表仍可用。
- AC-04 [MUST]：Given 调用 `POST /api/v1/domains/registry-snapshots`，When 请求包含未知 ID、非兜底对象、已有快照域名与无快照兜底域名，Then 仅处理无快照兜底域名并忽略其余 ID；已有快照直接返回摘要不访问注册局；批量无快照域名按实际并发 ≤2 查询、同域名并发去重；冷却中的域名返回 `REGISTRY_AUTO_COOLDOWN` 且不访问注册局；参数为空、非字符串或超过 200 个返回 `400 VALIDATION_ERROR`；响应逐项 `{ domainId, registryDomain, errorCode }` 且 `Cache-Control: no-store`。
- AC-05 [MUST]：Given 无快照兜底域名执行自动或详情查询，When `WhoisService` 返回确定性 `registered`/`not_registered`，Then 写入 `registry_domain_cache` 快照并返回摘要，快照不含 `raw` 与完整联系人且 `fetchedAt` 为本次查询时间；When 超时、限流、网络失败、无效结果或空响应，Then 不写快照、不覆盖旧快照与 `fetched_at`，仅更新 `last_attempt_at`/`last_error_code`，批量响应逐项 `errorCode` 且整体 HTTP 200、列表/详情保持可用。
- AC-06 [MUST]：Given 某域名已有长期快照，When 服务重启或新服务实例使用同一数据库并再次加载列表、详情或调用批量接口，Then 直接命中快照且不访问注册局；时间推移不自动刷新，只有详情手动刷新成功才更新 `fetchedAt` 与快照内容。
- AC-07 [MUST]：Given 在详情抽屉打开域名，When 该域名已有完整快照或旧表部分快照，Then 直接展示本地快照与对比，不自动请求 `POST /api/v1/domains/:id/whois`；When 无快照且为兜底对象，Then 自动请求一次 `refresh:false`；When 无快照且健康完整，Then 不自动请求并可手动查询；When 手动刷新或“重新查询”，Then 以 `refresh:true` 强制查询并忽略冷却；刷新中保留旧快照、旧对比与旧时间；刷新失败保留旧快照并显示脱敏错误；快速切换域名或重开时过期响应被丢弃。
- AC-08 [MUST]：Given 详情存在 API 与注册局快照，When 展示对比，Then 到期时间按 UTC 日期、名称服务器按规范化主机名集合、转移锁按布尔值、DNSSEC 按支持且非 `unknown` 的布尔化状态、隐私仅注册局返回非空布尔时参与比较，分别输出 `一致`/`有差异`/`仅注册局提供`/`仅 API 提供`/`不可比较`；域名状态、自动续费与注册商平台归属不计入差异；顶部汇总计数与各字段结果一致；差异不作为错误或自动写回；`WhoisDetails` 展示完整公开字段，无 `raw` 的长期快照不显示原始响应折叠。
- AC-09 [MUST]：Given 列表或窄屏卡片展示兜底对象，When 对应列 API 缺失/未知或账号 API 不可用且快照 `status=registered` 且字段有值，Then 到期、名称服务器、转移锁三列分别以 `--c-text-3` 浅色展示注册局值（多 NS 显示首个并追加 `+N`）；`title` 与 `sr-only` 含“注册局参考（非注册商 API 返回）”、来源、上次查询时间与“可能有延迟”，卡片值后加“（注册局参考）”；域名状态、自动续费、隐私、注册商、账号、最后同步不兜底；`empty`、`not_registered`、部分快照缺失字段、失败或未命中保持 API 值或 `—`。
- AC-10 [MUST]：Given 账号 API 不可用或快照显示未注册，When 打开详情，Then API 不可用显示“本地值为上次同步结果”与最后同步时间；`not_registered` 且本地仍有域名记录时显示“注册局返回未注册”警告且列表不渲染任何兜底值；未查询、自动查询中、查询失败、快照可用、部分快照、刷新中、刷新失败状态均有明确文案、来源/时间/延迟说明与可操作恢复入口。
- AC-11 [MUST]：Given 详情 `POST /api/v1/domains/:id/whois` 或工具页 `POST /api/v1/whois/lookup`，When 查询返回确定性结果，Then 域名详情接口在任意本地域名写入/更新完整快照（不含 `raw`）并保持完整 `WhoisLookupResult` 响应；工具页查询不写入域名快照；失败结果不覆盖旧快照；`domains` 主字段、导出、统计、筛选/排序、名称服务器写入/回读与 DNSSEC 控制结果均不变。
- AC-12 [MUST]：Given 完成实现，When 在 1280 与 390 视口走查列表兜底、卡片标注、详情对比、部分快照、刷新失败与未注册状态，Then 页面无横向溢出、长值省略且完整值可取、对比状态不只依赖颜色、键盘可操作、对比度 ≥4.5:1、减动效偏好下状态文字仍可读；浏览器控制台与服务端日志无本次引入的异常。
- AC-13 [MUST]：Given 实现与文档完成，When 执行相关单测、`pnpm check`、`pnpm build`、`pnpm openapi:generate` 并在实际入口（保持原运行模式、端口与认证，备份数据库与 `master.key` 后应用 `0013` 迁移）验证，Then 检查与首屏预算通过、OpenAPI 与契约文档一致、实际入口加载最新构建且迁移后旧缓存回退/新快照自动补齐/手动刷新/重启命中/日志与回滚边界均符合规格，未执行真实名称服务器写入。

### 风险与恢复边界

- 影响面：共享领域 schema、域名列表/详情响应、域名与 WHOIS 路由、新增 SQLite 表与旧表只读回退、域名表到期/NS/锁单元格、窄屏卡片、详情抽屉、API client/React Query 缓存与测试；不涉及注册商适配器、导出、统计、筛选或写入流程。
- 风险等级：L2（只读外部注册局查询 + 新长期缓存表 + 当前页异步补齐全链路；失败有旧快照/API 值/`—` 兜底，不回写主数据，不执行写入）。
- 恢复边界：迁移 `0013_registry_domain_cache.sql` 只新增表，不改 `domains`、`registry_nameserver_cache` 或其他表；应用前备份数据库与 `master.key`。回滚代码后旧名称服务器缓存仍可读且新表可保留；无需数据修复。外部注册局失败/限流不影响本地域名数据与写入结果。

### 设计说明

见 [注册局基本信息兜底与对比设计](../design/registry-domain-fallback.md)（含已确认口径、数据模型与迁移、接口契约、触发范围、对比模型、界面状态矩阵、复用清单、Mermaid 时序与状态图、关键决策与验证计划）。

### 任务

- T-01：共享契约、迁移与注册局快照服务端能力
  - AC：AC-01、AC-02、AC-04、AC-05、AC-06、AC-11
  - 依赖：无
  - 范围：`packages/shared` schema/领域纯函数及测试、`apps/server/src/db/schema.ts`、`apps/server/drizzle/0013_registry_domain_cache.sql`、新增/调整 `apps/server/src/domains/registry-domain.ts` 与旧的 `registry-nameservers.ts`、`apps/server/src/routes/domains.ts`、`apps/server/src/routes/whois.ts`、`apps/server/src/app.ts`、相关服务端测试与 OpenAPI 快照；不碰前端实现、导出与写入逻辑
  - 完成：列表/详情只读新快照并回退旧表；批量补齐按兜底/快照/冷却/并发 2/去重规则运行；详情与工具页写入边界符合规格；共享纯函数测试通过
  - 验证：shared/server 单测、`pnpm typecheck`、`pnpm openapi:generate`、契约测试
  - 证据：E1（共享纯函数与 schema 单测、快照服务与路由单测、契约测试与 OpenAPI 生成）
  - 状态：VERIFIED
  - 下一步：已完成并验证，用户验收通过，已收口提交
  - 阻塞：无
- T-02：列表与窄屏卡片注册局兜底展示及当前页补齐
  - AC：AC-02、AC-03、AC-09
  - 依赖：T-01
  - 范围：`apps/web/src/components/DomainTable.tsx`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/lib/registry-ns.ts` 或新增前端纯逻辑模块、`apps/web/src/styles.css` 最小增量、前端测试；不改列顺序、列宽协议与表格原生样式体系
  - 完成：三列兜底浅色展示与可访问来源说明；窄屏卡片标注；当前页仅无快照兜底对象一次批量请求并合并结果/去重/失败保持可用；健康域名不请求
  - 验证：web 单测、`pnpm build`、实际入口 1280/390 列表与卡片走查
  - 证据：E1（前端兜底/补齐/去重单测）、E2（构建与首屏预算）、E4（实际入口列表与卡片截图/网络与控制台检查）
  - 状态：VERIFIED
  - 下一步：已完成并验证，用户验收通过，已收口提交
  - 阻塞：无
- T-03：详情抽屉快照初始化、逐字段对比与手动刷新
  - AC：AC-06、AC-07、AC-08、AC-10、AC-11、AC-12
  - 依赖：T-01
  - 范围：`apps/web/src/components/DomainDrawer.tsx`、复用 `WhoisDetails.tsx` 与现有抽屉原语、前端对比纯逻辑模块及测试、`apps/web/src/styles.css` 最小增量；不新建第二套表格或私有表格样式
  - 完成：有快照直接展示不自动查询；无快照兜底自动一次、健康域名不自动；对比模型与汇总计数正确；状态矩阵与错误保留旧值；刷新 `refresh:true` 更新快照并同步列表/详情；窄屏与键盘可访问
  - 验证：web 单测、实际入口详情状态矩阵与对比走查、1280/390 截图、控制台与服务端日志检查
  - 证据：E1（对比/初始化/刷新/过期响应单测）、E4（详情对比、部分快照、失败保留、未注册与响应式走查）
  - 状态：VERIFIED
  - 下一步：已完成并验证，用户验收通过，已收口提交
  - 阻塞：无
- T-04：文档同步、质量门禁与实际入口验收
  - AC：AC-13（及 AC-01–AC-12 最终复核）
  - 依赖：T-01、T-02、T-03
  - 范围：`docs/design/api-contract.md`、`docs/design/openapi.json`、相关设计文档、`DESIGN.md`、`README.md`、`docs/specs/README.md`、`docs/provider-api-notes.md`、实际实例备份/迁移/重启/走查；不执行真实名称服务器写入
  - 完成：文档与契约一致；`pnpm check`、`pnpm build`、相关测试与契约测试通过；实际入口保持原运行模式/端口/认证加载最新构建，验证新表迁移、旧缓存回退、自动补齐、手动刷新、重启命中、日志无异常并记录证据
  - 验证：`pnpm check`、`pnpm build`、`pnpm openapi:generate`、实际入口 `node scripts/ops.mjs status --json` 与浏览器走查、服务端日志检查
  - 证据：E1、E2、E3（实际库备份、迁移与数据核对）、E4（浏览器/日志证据）
  - 状态：VERIFIED
  - 下一步：已完成并验证，用户验收通过，已收口提交
  - 阻塞：无（全仓 lint 仅既有未跟踪 `prototype/filter-popover-draft.html` 10 个 a11y error，已在 E1 归因）

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认独立快照缓存不回写 `domains`；既有 SPEC-0037 只读缓存边界 | shared schema、`domains/registry-domain.ts`、`routes/domains.ts`、迁移 `0013` | test + manual | E1（schema、快照只读与旧表回退单测、契约测试）；E4（实际库旧表 240 行只读回退显示部分快照，列表/详情仅本地 GET） | PASS |
| AC-02 | 用户确认仅兜底对象自动触发；共享判定口径 | shared `isRegistryFallbackCandidate`、`DomainsPage.tsx`、`DomainDrawer.tsx` | test + manual | E1（兜底判定覆盖账号错误/认证失败、到期缺失、NS 未知/空、锁未知与健康域名）；E4（健康域名 `accessoireheritagemeta.com` 列表 0 兜底且详情不自动查询；模拟账号不可用三列兜底） | PASS |
| AC-03 | 用户确认当前页无缓存自动补齐一次且不整库预取 | `DomainsPage.tsx`、前端纯逻辑、`POST /domains/registry-snapshots` | test + manual | E1（当前页选择、去重合并、批量接口测试）；E4（首载/重启仅 GET，无快照兜底 `classictonemusicclub.com` 触发一次 `POST /api/v1/domains/registry-snapshots` 原位合并并落库，重载不重发） | PASS |
| AC-04 | 用户确认仅兜底对象与无缓存触发；既有 `WhoisService` 并发/失败口径 | `routes/domains.ts`、`domains/registry-domain.ts` | test | E1（参数校验 400、未知/非兜底忽略、已有快照不查询、外部并发 ≤2、同域名去重、冷却 `REGISTRY_AUTO_COOLDOWN`、逐项 errorCode 整体 200 与 `Cache-Control: no-store`） | PASS |
| AC-05 | 既有 WHOIS/RDAP 确定性状态与失败不覆盖口径；用户确认长期缓存 | `domains/registry-domain.ts`、`WhoisService`、迁移 | test + manual | E1（确定性结果写入快照、无顶层 `raw`/`cached`、失败不覆盖旧快照仅更新尝试时间/错误码）；E4（实际库 3 条快照均 `partial=false` 且无顶层 `raw`/`cached`） | PASS |
| AC-06 | 用户确认长期缓存、手动刷新才更新 | 快照服务与 SQLite 迁移 | test + manual | E1（新服务实例/时间推移仍命中，仅手动刷新更新 `fetchedAt`）；E4（重启后仅 GET 命中既有快照；详情 `refresh:true` 后时间更新为 10:11/10:22） | PASS |
| AC-07 | 用户确认已有缓存只展示、无缓存自动查；SPEC-0013/0037 详情刷新边界 | `routes/whois.ts`、`DomainDrawer.tsx`、`registry-domain.ts` | test + manual | E1（快照初始化、无快照自动查询条件、刷新与过期响应丢弃测试）；E4（旧部分快照打开不自动 `/whois`、手动刷新升级；健康域名不自动查询可手动；模拟 503 保留旧快照/旧对比/旧时间；键盘刷新） | PASS |
| AC-08 | 用户确认详情做 API 与注册局对比；注册局与注册商字段语义边界 | 前端对比纯逻辑、`DomainDrawer.tsx`、`WhoisDetails.tsx` | test + manual | E1（UTC 日期、NS 集合忽略顺序/大小写、锁与 DNSSEC、隐私规则、汇总计数测试）；E4（详情实际显示一致/仅注册局提供/不可比较汇总与逐字段对比，完整字段复用 `WhoisDetails`，实时结果含原始响应折叠、长期快照无 `raw`） | PASS |
| AC-09 | 用户确认列表兜底仅缺失/未知/不可用字段且浅色区分；DESIGN.md 颜色与无障碍规则 | `DomainTable.tsx`、前端兜底模型、`styles.css` | test + manual | E1（三列兜底、`title`/`sr-only`、卡片标注与缺失/未注册不兜底测试）；E4（1280/390 三列浅色 `rgb(98,104,114)`、对比度 5.61:1、`+1` 完整 `title`、卡片“（注册局参考）”；模拟未注册与健康域名 0 兜底） | PASS |
| AC-10 | 账号 API 不可用与 `not_registered` 风险口径；设计状态矩阵 | `DomainDrawer.tsx`、`DomainTable.tsx` | test + manual | E1（状态矩阵与错误脱敏测试）；E4（模拟账号不可用提示“本地 API 值为上次同步结果”与最后同步时间；模拟 `not_registered` 警告且列表不渲染兜底；模拟 503 保留旧值与错误码；未查询/部分快照/刷新状态文案） | PASS |
| AC-11 | 不改变主数据/导出/统计/筛选/写入回读；工具页不写快照 | `routes/whois.ts`、`domains/registry-domain.ts`、既有写入与导出测试 | test + manual | E1（详情写全快照、失败不覆盖、工具页不写快照、既有导出与 NS 写入测试通过）；E4（`domains` 等 11 张既有表按行哈希前后一致，未执行真实 NS 写入） | PASS |
| AC-12 | `DESIGN.md` 表格、响应式与无障碍规则 | `DomainTable.tsx`、`DomainDrawer.tsx`、`styles.css` | manual + test | E1（前端单测 + Biome）；E4（1280/390 页面无横向溢出、单元格子元素越界 0、对比度 5.61:1、键盘 Tab/Enter/Esc 与焦点回焦、减动效下可读、控制台 0 error、日志 0 异常；既有 390 `width:100vw` 滚动条边界已记录） | PASS |
| AC-13 | 项目 AGENTS.md 交付门禁与 runbook 备份/重启规则 | 全部改动、文档、实际入口 | build + manual | E1（typecheck、全包测试、Biome、OpenAPI 契约测试；全仓 lint 仅既有未跟踪原型 10 error 已归因）；E2（`pnpm build` 与首屏预算通过）；E3（备份、`0013` 迁移、11 表哈希不变、服务 `status=ok`/`buildChanged=false`）；E4（实际入口 1280/390 走查、日志 0 异常、未真实 NS 写入） | PASS |

### 规格变更记录

- 2026-12-26：新建 SPEC-0043（注册局基本信息兜底与对比），状态 Draft；依据用户确认的六项范围口径编写，待用户确认后改为 Accepted。
- 2026-12-26：用户确认规格并指示开始推进；状态改为 Accepted，进入实现阶段。
- 2026-12-26：实现与验证完成；状态改为 Implemented。真实入口走查发现 push 抽屉刷新按钮用原生 `disabled` 时丢焦导致 `Escape` 无法关闭，已改为 `aria-disabled` + 请求忙守卫并复验；AC-01–AC-13 均记录 `PASS` 证据，待用户验收确认后提交。
- 2026-12-26：补充整体目标与后续阶段追踪；本规格仅完成本地已同步域名的 R-01，本地未收录域名注册局参考（R-02）与从未同步账号归属核对（R-03）未执行，见 [路线图与阶段待办](../roadmap.md#注册局基本信息兜底)。
- 2026-12-26：用户验收通过 R-01（与 R-02 一并确认），项目改动按仓库规范收口提交；整体目标仍待 R-03 业务决策。

### 验证证据

- 证据目录：`C:/Users/Administrator/Desktop/code_demo/registry-domain-evidence-20261226/`（摘要 `verification-summary.md`、数据/日志 `db-and-log-check.json` / `final-status-and-log-check.json` / `server-restart-log-check.txt` 与 13 张截图）。
- E1（自动检查）：`pnpm typecheck` 通过；`pnpm test` 通过（shared 77、server 501 passed + 2 skipped、desktop 21、web 135、ops 30、windows 5、electron 6），键盘焦点修正后复跑 `pnpm --filter @domain-dashboard/web test` 28 文件 / 135 项通过；`pnpm openapi:generate` 后契约测试通过；`biome check apps packages scripts docs --diagnostic-level=error` 0 error，`DomainDrawer.tsx` 单文件 Biome 0 error；全仓 `pnpm check` 的 lint 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 10 个既有 a11y error 退出 1（未修改该文件）。
- E2（构建）：`pnpm build` 通过，首屏预算通过（`assets/index-BLZzMb3R.js` 371.98 kB minified / 114.54 kB gzip；`assets/index-DC04dH9-.css` 155.53 kB / 26.17 kB gzip）。
- E3（实际库与服务）：实际库已备份至 `C:/Users/Administrator/Desktop/code_demo/backups/domain-dashboard-pre-registry-domain-20261226-1007` 后应用 `0013_registry_domain_cache.sql`；旧表 `registry_nameserver_cache` 保持 240 行（239 RDAP + 1 WHOIS，全部 `available`），`domains`(2135)、`provider_accounts`(52) 等 11 张既有表按行哈希前后一致；新表最终 3 条完整快照（`classictonemusicclub.com` 自动补齐 10:10、`accesmotofrplus.com` 旧部分快照手动刷新 10:11、`accessoireheritagemeta.com` 健康域名手动查询 10:22），无顶层 `raw`/`cached`。服务经隐藏启动器重启，wrapper PID 29528 / server PID 45380，`MainWindowHandle=0`；`node scripts/ops.mjs status --json`：`running=true`、`status=ok`、`database=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`、`startedAt=2026-12-26T02:22:10.383Z`。
- E4（实际入口与日志）：Edge 159 / Chromium 159 最新构建，1280 与 390 走查列表三列浅色兜底、卡片“（注册局参考）”、标题/`sr-only` 说明、详情对比、旧部分快照刷新、模拟失败保留旧值、健康域名不自动查询、模拟账号不可用与未注册警告；兜底色 `rgb(98,104,114)` 对比度 5.61:1，页面无横向溢出、表头重叠 0、子元素越界 0，粘性列背景不透明白色；键盘 Tab/Enter 刷新、刷新中保持焦点、Esc 关闭并回焦触发行，390 减动效下可读；控制台 0 error；最终服务日志 149 条全部可解析、`level>=40` 0、`status>=400` 0（前一阶段 731 条日志同样 0 异常，含 1 次批量补齐与 2 次详情 WHOIS）。未执行真实名称服务器写入；未在真实 Firefox/Safari、真实移动设备或 Electron 窗口内走查（记录为未执行边界）；390 下既有未改动规则 `dialog.drawer { width: 100vw }` 在经典滚动条占 10px 时的抽屉边缘偏移已记录为既有样式边界，抽屉内容无溢出。
