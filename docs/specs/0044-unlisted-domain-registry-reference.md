## SPEC-0044 本地未收录域名的注册局参考

- 状态：Implemented（2026-12-26 实现与自动/实际入口验证完成，用户验收通过；仅覆盖 R-02，整体目标尚未完成，R-03 待确认）
- 日期：2026-12-26
- 关联：[设计说明](../design/unlisted-domain-registry-reference.md)、[SPEC-0043 注册局基本信息兜底与对比](0043-registry-domain-fallback.md)、[SPEC-0021 注册局查询并发状态与查询历史](0021-whois-history-concurrency.md)、[SPEC-0028 域名列表列头多选筛选](0028-domain-column-filters.md)、[路线图与阶段待办](../roadmap.md#注册局基本信息兜底)、[域名注册局 WHOIS/RDAP 查询设计](../design/whois-lookup.md)、[注册局查询并发状态与查询历史设计](../design/whois-history-concurrency.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：为域名页中本地未收录域名的按需注册局参考提供清晰入口与只读结果展示。用户在域名列表搜索一个本地没有记录的域名时，不再只看到“没有匹配的域名”而误以为域名未注册；可点击查询注册局公开数据参考，并在需要时打开注册局查询工具页深查或打开本地已存在但被筛选隐藏的域名详情。
- 用户/角色：本地单用户域名管理员，在域名页搜索尚未同步/未在本地列表中的域名，希望在不加入本地域名列表、不写数据库、不改变导出/统计/筛选/选择语义的前提下核对注册局公开状态与字段。
- 成功结果：
  - 域名页主列表因搜索无结果时，明确的空态说明“本地未收录不代表域名未注册”，并在搜索词像单个域名时提供“查询注册局参考”入口。
  - 本地精确核对到该域名其实已存在（只是被分类/筛选隐藏）时，提示本地已收录并可直接打开既有本地详情，不误报为本地未收录。
  - 用户点击后查询注册局并看到完整公开字段、来源、查询时间、缓存标记及明确的状态：已注册、注册局返回未注册、无效输入、查询失败/超时；只有 `not_registered` 显示未注册，失败/超时/无效不误报。
  - 查询不会写入 `domains`、注册局快照表或查询历史，不加入列表/选择/导出/统计/筛选；结果仅在本页当前状态展示，需深查时跳到 `/whois?domain=...` 预填单域名查询但不自动联网。
- 阶段与启动条件：本规格只交付整体目标“注册局基本信息兜底”的阶段 R-02（本地未收录域名的注册局参考）。规格口径已于 2026-12-26 确认；R-02 已实现并完成自动检查与实际入口验证，用户验收通过；R-01（[SPEC-0043](0043-registry-domain-fallback.md)）已实现并验收通过；R-03（从未成功同步账号归属核对）未执行待确认，整体目标尚未完成。见 [路线图](../roadmap.md#注册局基本信息兜底)。

### 范围

- 包含：
  - 域名页主列表空态入口：候选查询词判定（归一化后是范围内单个域名）、本地精确核对（`POST /api/v1/domains/match`）、空态提示与操作，保留既有清除筛选/切换分类/添加账号等空态行为。
  - 按需单域名注册局参考查询：复用 `POST /api/v1/whois/lookup`，展示 `registered`、`not_registered`、`invalid`、`timeout`、`failed` 状态与完整公开字段（复用 `WhoisDetails`，不内联 `raw` 原始响应折叠）。
  - 本地关联提示：归一化后的域名命中本地记录时显示“本地已收录”并可打开既有本地详情；未命中时显示“本地未收录（仅本次参考，不写入本地列表）”。
  - 操作与恢复：查询中状态、`aria-disabled` + 守卫防重复点击、手动“重新查询”（`refresh: true`）、失败保留旧结果、过期响应丢弃、组件重置、跳转 `/whois?domain=...` 预填。
  - 前端纯逻辑模块与 web 单元测试，以及文档登记（`README.md`、`docs/specs/README.md`、`docs/roadmap.md`、必要时 `docs/design/whois-lookup.md` 边界说明）。
- 不包含（永久边界）：
  - 把注册局参考结果写入 `domains`、`nameservers_json`、`flags_json`，或加入本地列表、统计、筛选、排序、导出、选择/批量动作、名称服务器/DNSSEC 写入流程。
  - 写入 `registry_domain_cache`、`registry_nameserver_cache`、`whois_jobs`、`whois_job_items` 或任何新表；新增服务端路由、共享 schema、数据库迁移、OpenAPI 变更或新设置项。
  - 修改注册局查询工具页 `/whois`（单查/批量/历史/并发/导出）行为、`POST /api/v1/whois/lookup` 契约、`POST /api/v1/domains/:id/whois`、`POST /api/v1/domains/registry-snapshots`、R-01 列表兜底与详情对比行为。
  - 在输入、搜索停顿、空态渲染或页面加载时自动查询注册局；自动刷新、TTL 过期、后台预取、定时任务、自动重试循环或批量查询。
  - 展示/持久化完整注册人、管理、技术、账单联系人对象；把注册局参考作为任何写入或回读确认依据。
  - 处理从未成功同步账号的配置域名清单、手工归属或注册局建号查询（R-03 待确认）。
- 后续阶段：R-03（从未成功同步账号与本地无记录域名的归属核对/清单能力，待确认后另立规格或记录 Won't do）；若后续需要本地未收录域名的长期快照、查询历史或清理入口，另立规格，见 [路线图与阶段待办](../roadmap.md#注册局基本信息兜底)。
- 支持范围：现有 Windows 11 + Node 24.x + pnpm 12.x 支持矩阵；Web 与桌面端共享前端；依赖现有 `WhoisService` 与 RDAP/WHOIS 可用性；无浏览器/未执行项按 `NOT_RUN` 记录。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 面板只在域名页主列表（非“仅看已选”视图）、设置与主列表查询已完成且非占位/非进行中、已应用搜索 `filters.q` 归一化后为候选域名、当前结果 `total === 0` 且 `items.length === 0` 时出现；输入框未应用的防抖草稿不触发。
  - 候选由 `normalizeDomainName` 口径得出：非空、≤300 字符且包含 `.`；`exam`、`not a domain`、超过 300 字符或空搜索不出现注册局入口；最终可注册域名以服务端 `normalizeWhoisInput`/`WhoisLookupResult.domain` 为准。
  - 本地收录核对只使用既有 `POST /api/v1/domains/match`（`{ names: [normalized], normalize: true }`），不访问注册局、不写数据库；命中本地记录时不显示注册局查询主按钮并引导打开本地详情；本地核对失败不得显示为“本地未收录”。
  - 注册局查询只在用户明确点击后调用既有 `POST /api/v1/whois/lookup`；不调用 `/domains/:id/whois` 或 `/domains/registry-snapshots`；不写任何数据库表；沿用服务端 1 小时、最多 1000 条的进程内存缓存与既有 `cached`/`fetchedAt` 语义，服务重启丢失。
  - 只有 `WhoisLookupResult.status === "not_registered"` 才表述为“注册局返回未注册”；`timeout`、`failed`、`invalid`、HTTP/网络错误以及页面本地搜索 0 条一律不得表述为未注册或已注册。
  - 结果展示复用 `WhoisDetails` 的公开字段与安全规则；不内联 `raw` 折叠，原始响应仅通过 `/whois?domain=...` 工具页查看；不返回或持久化完整联系人对象。
  - `/whois?domain=...` 沿用工具页既有行为：切到“单域名查询”并预填，不自动查询。工具页、批量查询、历史与并发设置保持原语义。
- 错误与恢复：
  - `/api/v1/whois/lookup` 首次 HTTP/网络失败显示可重试错误，不显示未注册或编造字段；返回 `failed`/`timeout` 显示无法确认状态与脱敏错误；`invalid` 说明输入无效且未发起注册局网络查询；错误均只提供手动重试，不自动循环。
  - 已有结果时点击“重新查询”传 `refresh: true`，进行中保留旧结果与旧时间，成功后替换，HTTP/业务失败保留旧结果并显示失败说明；快速重复点击由 `aria-disabled`/请求守卫阻止。
  - 搜索词变化、列表出现结果、卸载或切换页面时重置面板并丢弃旧在途响应；页面刷新/重新进入不保留参考结果，需要重新点击查询。
  - 回退边界：纯前端代码改动，无数据库迁移/后端状态；回退前端改动即可恢复原空态。
- 质量目标：
  - 不新增外部依赖；首屏构建预算通过；新增代码主要进入既有域名页 chunk。
  - 列表渲染/滚动不因面板阻塞；1280 与 390 视口无横向溢出；长字段、地址、状态与查询尝试路径可换行/省略并保持完整值可取得；按钮/链接键盘可达、可访问名明确、查询中不丢焦；`role="status"`/`role="alert"` 播报状态与错误；状态/来源不只靠颜色；对比度 ≥4.5:1；`prefers-reduced-motion` 下状态文字可读。
  - 相关 web 单测、类型检查、lint 检查范围、构建与首屏预算通过；浏览器控制台与服务端日志无本次引入的异常；实际入口验证前后 `domains`、`registry_domain_cache`、`registry_nameserver_cache`、`whois_jobs`、`whois_job_items` 无变化。
- 正确结果依据：用户 2026-12-26 确认的 R-02 口径（域名页空态入口、本地命中只引导打开本地详情、不落库仅复用 `/whois/lookup` 进程内 1 小时缓存、不内联原始响应、示例域名 `baidu.com` 与 `bad..com`）；现有 `normalizeDomainName` 与 `WhoisService.normalizeWhoisInput`/状态判定口径；既有 `POST /api/v1/domains/match` 与 `POST /api/v1/whois/lookup` 契约（[API 契约](../design/api-contract.md)、[WHOIS/RDAP 查询设计](../design/whois-lookup.md)）；[SPEC-0043](0043-registry-domain-fallback.md) 的“工具页查询不写域名快照、注册局数据不写回主数据”边界；`DESIGN.md` 的颜色、无障碍与组件复用规则；[前端表格设计与开发规范](../design/frontend-table-design.md)（本功能不新增表格）。

### 验收条件

- AC-01 [MUST]：Given 用户在域名页主列表（非“仅看已选”）已应用搜索 `filters.q`，且主列表查询成功、非获取中/非占位、`total === 0` 且 `items.length === 0`，When `normalizeDomainName(filters.q)` 为非空且长度 ≤300、包含 `.` 的候选域名，Then 空态显示“本地未收录不代表域名未注册”的说明与注册局参考面板入口（若归一化与输入不同同时显示归一化域名）；When 搜索为空、非域名样式（如 `exam`、`not a domain`）、超过 300 字符、列表仍在加载/占位/分页调整、列表出错或处于“仅看已选”空态，Then 不显示注册局参考入口或面板；既有空态标题、说明与清除筛选/切换分类等按钮保持原行为。
- AC-02 [MUST]：Given 注册局参考面板出现，When 面板初始化，Then 仅使用 `POST /api/v1/domains/match` 对候选归一化域名做本地精确核对（同候选不因重渲染重复请求），不访问注册局；When 本地命中一条或多条，Then 显示“本地已收录（当前搜索/分类/筛选未显示）”、记录条数与“打开本地详情”，不显示“查询注册局参考”主按钮，点击“打开本地详情”通过既有 `domain=<id>` 参数打开本地抽屉；When 本地未命中，Then 显示本地未收录提示与“查询注册局参考”操作；When 本地核对请求失败，Then 显示暂时无法核对并提供手动重试，且仍可发起注册局参考查询，不写成“本地未收录”。
- AC-03 [MUST]：Given 本地未命中或核对失败，When 用户点击“查询注册局参考”，Then 仅此时发送一次 `POST /api/v1/whois/lookup { domain: <归一化候选> }`（首次不传 `refresh: true`），进行中显示状态文字并阻止重复点击；When 输入搜索、状态重渲染、窗口聚焦或面板出现，Then 不自动发起任何 `/whois/lookup`、`/domains/:id/whois` 或 `/domains/registry-snapshots` 请求；响应命中服务端内存缓存时按既有契约展示 `cached` 与原始 `fetchedAt`；整个查询过程不产生 `domains`、快照表、查询历史或导出/统计/筛选/选择数据变更。
- AC-04 [MUST]：Given `/whois/lookup` 返回 `status: "registered"`，When 渲染结果卡，Then 显示规范化后的 `result.domain`（与输入不同则说明“已按注册局查询口径归一化为…”）、状态/来源徽标、查询时间与耗时、缓存标记、完整公开字段、EPP 状态说明、名称服务器与 IP、DS 记录、警告与查询尝试路径（复用 `WhoisDetails`，不内联 `raw` 原始响应折叠），并显示“来自注册局公开数据，可能有延迟，仅作参考，不替代注册商同步/写入确认；不会加入本地列表”的说明；提供“重新查询”与跳转 `/whois?domain=<encodeURIComponent(result.domain)>` 的“在注册局查询页打开”入口。
- AC-05 [MUST]：Given `/whois/lookup` 返回 `status: "not_registered"`，When 渲染结果，Then 显示醒目的“注册局返回未注册”警告并说明可能尚未注册、已过期删除或注册局未返回有效记录，且本地搜索无结果不等于未注册、不会加入本地列表；不渲染编造的注册商/日期字段；When 结果为 `timeout`、`failed`、`invalid` 或 HTTP/网络错误，Then 不显示“未注册/已注册”结论，也不显示该未注册警告。
- AC-06 [MUST]：Given 注册局查询返回 `failed`、`timeout` 或 `invalid` 或请求本身失败，When 面板展示状态，Then `failed`/`timeout` 显示“无法确认域名状态”、脱敏错误说明/错误码/尝试路径与手动重试；HTTP/网络错误显示“注册局查询请求失败”+ `ApiError.message` + 重试；`invalid` 显示“输入不是有效可注册域名，未发起注册局网络查询”且不自动重试；所有错误状态面板保持可用、搜索/筛选/列表不受阻断，不自动循环重试。
- AC-07 [MUST]：Given 查询结果返回有效规范化域名（即使与此前本地核对的输入不同，例如子域名归一化为可注册域名），When 与本地记录关联核对，Then 使用 `POST /api/v1/domains/match` 对 `result.domain` 核对（同域名结果可复用不重复请求）；命中时显示“本地已收录 `<result.domain>`（N 条记录）”与“打开本地详情”，未命中显示“本地列表未收录该域名；本次仅在页面内展示参考，不会写入本地列表”，核对失败仅提示暂时无法核对且不阻断结果；任何情况下都不写快照或本地表。
- AC-08 [MUST]：Given 已有查询结果展示，When 用户点击“重新查询”，Then 以当前规范化域名调用 `POST /api/v1/whois/lookup` 并传 `refresh: true`，进行中保留旧结果卡与旧时间并显示进行中状态且阻止重复点击；成功以新结果替换，请求失败时保留旧结果并显示“重新查询失败，保留上次结果：…”；When 搜索词变化、列表出现结果、组件卸载或请求乱序返回，Then 重置/卸载面板并丢弃过期响应，不把旧候选结果显示到新候选；刷新页面或离开后不保留结果且不自动查询。
- AC-09 [MUST]：Given 结果卡存在，When 点击“在注册局查询页打开”，Then 跳转 `/whois?domain=<domain>`，工具页切到“单域名查询”页签并预填该域名但不自动发起查询；工具页既有单查/批量/历史/并发与域名详情 R-01 行为保持不变；在 1280 与 390 视口检查空态、本地命中提示、查询中、已注册/未注册/失败结果及长字段/尝试路径，Then 页面无横向溢出、内容不越界且完整值可取得/换行、按钮与链接键盘可达且有可访问名、查询中保持焦点、状态与错误可被读屏播报、来源/状态不只依赖颜色、对比度 ≥4.5:1、减动效下状态文字可读；浏览器控制台与服务端日志无本次引入的异常。
- AC-10 [MUST]：Given 实现与文档完成，When 执行 `pnpm --filter @domain-dashboard/web test`、`pnpm typecheck`、`pnpm build`（含首屏预算）、相关 lint 与 `pnpm check`（如有既有无关失败须逐项归因），并在保持原运行模式/监听地址/端口/认证的当前实例加载最新构建走查，Then 自动检查通过且新增纯逻辑测试覆盖候选归一化、本地核对状态与各结果状态映射；实际入口验证 `baidu.com` 注册局参考、筛选隐藏本地域名命中、`bad..com` 无效输入、`refresh: true` 重新查询、工具页预填不自动查询、过期响应丢弃与 `not_registered`/`timeout`/`failed` 模拟状态；验证前后 `domains`、`registry_domain_cache`、`registry_nameserver_cache`、`whois_jobs`、`whois_job_items` 无变化且未执行真实写入；文档索引、规格清单与路线图状态同步更新，并明确本规格仅完成 R-02，不表示整体目标完工。

### 风险与恢复边界

- 影响面：仅 Web 前端域名页空态、新增只读参考面板与纯逻辑模块、前端本地匹配 query 封装、Web 测试与文档；不涉及服务端、共享 schema、数据库迁移、API 契约、导出、统计、筛选、选择或写入流程。
- 风险等级：L1（T1；纯前端展示与既有只读查询接口编排，按用户点击触发外部注册局查询；无持久化、无数据写入、无权限/契约变化；失败保持原空态与列表可用，代码可整体回退）。
- 恢复边界：无数据库迁移与持久化状态，回退前端改动即可恢复原状，无需数据修复；`/whois/lookup` 的进程内存缓存沿用既有生命周期，不影响本地数据或查询历史。

### 设计说明

见 [本地未收录域名的注册局参考设计](../design/unlisted-domain-registry-reference.md)（含已确认口径、触发条件、本地核对、状态矩阵、复用清单、Mermaid 时序与状态图、关键决策、验证计划与预计涉及文件）。

### 任务

- T-01：域名页空态候选入口与本地收录核对
  - AC：AC-01、AC-02
  - 依赖：无（R-01 验收通过后启动；规格口径已确认）
  - 范围：`apps/web/src/pages/DomainsPage.tsx`、新增 `apps/web/src/lib/registry-reference.ts`、`apps/web/src/api/queries.ts`（本地匹配 query 封装）；不碰服务端、共享包、表格列宽/筛选协议与“仅看已选”空态
  - 完成：空态仅在主列表完成且候选域名无结果时显示说明与注册局入口；本地精确核对区分命中/未命中/失败，命中时引导打开本地详情且不提供注册局主按钮；既有空态行为不变
  - 验证：`apps/web/test/registry-reference.test.ts` 纯逻辑测试、`pnpm --filter @domain-dashboard/web test`、`pnpm typecheck`
  - 证据：`registry-reference.test.ts`（候选归一化/非候选拒绝/本地核对映射）；`ui-verification-results.json` A1–A5、B1–B4、C1–C2、D1–D4；`final-evidence.json`（走查前后相关表哈希一致）
  - 状态：VERIFIED
  - 下一步：已完成并验证，用户验收通过
  - 阻塞：无
- T-02：按需注册局参考查询、状态展示与本地关联
  - AC：AC-03、AC-04、AC-05、AC-06、AC-07、AC-08
  - 依赖：T-01
  - 范围：新增 `apps/web/src/components/UnlistedDomainRegistryReference.tsx`、`apps/web/src/lib/registry-reference.ts`、`apps/web/src/pages/DomainsPage.tsx` 接线与 `apps/web/src/api/queries.ts` 复用；复用 `WhoisDetails`、`EmptyState` 与既有样式原语；必要时极小布局样式，不新增表格或私有表格 CSS
  - 完成：仅点击触发 `/whois/lookup`；五种状态与错误/重试展示正确，只有 `not_registered` 显示未注册；重新查询 `refresh: true` 保留旧结果、失败保留旧结果并提示；规范化后本地关联与打开本地详情可用；过期响应丢弃、无自动查询/写入/持久化
  - 验证：纯逻辑单测、`pnpm --filter @domain-dashboard/web test`、`pnpm build`（含首屏预算）、浏览器 1280/390 状态与键盘走查
  - 证据：`registry-reference.test.ts`（五状态映射、刷新失败辅助函数）；`ui-verification-results.json` A6–A20、D3–D4、E1–E12、F1–F6、G1–G2 与布局/对比度记录；截图 `01`–`18`
  - 状态：VERIFIED
  - 下一步：已完成并验证，用户验收通过
  - 阻塞：无
- T-03：工具页联动、响应式/可访问性验收与文档追踪
  - AC：AC-09、AC-10（及 AC-01–AC-08 最终复核）
  - 依赖：T-01、T-02
  - 范围：`/whois?domain=...` 链接验证（不改工具页）；`README.md` 文档索引、`docs/specs/README.md`、`docs/specs/0044-unlisted-domain-registry-reference.md`、`docs/roadmap.md`、按需 `docs/design/whois-lookup.md` 边界说明；实际入口走查与数据只读核对
  - 完成：工具页预填不自动查询；1280/390、长字段、错误/未注册模拟状态、键盘/读屏/对比度/减动效验证通过；实际入口前后相关数据表无变化、控制台与日志无异常；文档与 RTM 回写完整，并注明整体目标尚未完成
  - 验证：`pnpm check`、`pnpm build`、实际入口（保持原运行模式与端口）浏览器走查、日志与表行数/哈希核对
  - 证据：`ui-verification-results.json`（89/89 通过，含 1280/390、对比度、减动效、工具页预填不自动查询、过期响应与模拟失败/未注册）；`final-evidence.json`（5 张相关表前后 SHA-256 一致、本次服务日志 1044 条全可解析、0 异常、无快照/域名详情 WHOIS/批量任务调用）；`verification-summary.md`
  - 状态：VERIFIED
  - 下一步：用户验收通过，R-01 与 R-02 一并按仓库规范提交；R-03 待用户确认，整体目标尚未完成
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户目标：本地未收录≠未注册；既有搜索/空态与分页行为 | `DomainsPage.tsx`、`registry-reference.ts` | test + manual | `registry-reference.test.ts`（候选归一化/拒绝边界）；`ui-verification-results.json` A1、A4、A5、C1（无点/空格）、C2（仅看已选）、E1 与 1280/390 布局记录 | PASS |
| AC-02 | 现有 `POST /api/v1/domains/match` 契约与本地筛选边界 | `registry-reference.ts`、`queries.ts`、`UnlistedDomainRegistryReference.tsx` | test + manual | `registry-reference.test.ts`（本地 Pending/Error/Hit/Missing 视图与文案）；`ui-verification-results.json` A2、A5、B1–B4（筛选命中/打开本地详情/无查询）、D1、D2、D4（失败不回退未收录/可查询/手动重试） | PASS |
| AC-03 | 现有 `POST /api/v1/whois/lookup` 契约与内存缓存；SPEC-0043 工具页不写快照边界 | `UnlistedDomainRegistryReference.tsx`、`queries.ts` | test + manual | `ui-verification-results.json` A3、A5、A6（真实请求仅 `{domain}` 一次）、A10（不重复本地核对）、E9/E10（无效输入不重试）、F1–F6（pending/重试/乱序）、审计仅 match/lookup；`final-evidence.json` 5 张表哈希不变、非 GET 仅 match/lookup | PASS |
| AC-04 | `WhoisLookupResult` 公开字段与 `WhoisDetails` 展示口径；不写回主数据 | `UnlistedDomainRegistryReference.tsx`、`WhoisDetails.tsx` 复用 | test + manual | `registry-reference.test.ts`（registered 文案/归一化说明/刷新辅助）；`ui-verification-results.json` A7–A13（真实 `baidu.com` 全部公开字段、EPP/NS/DS、无 `raw` 折叠、disclaimer、刷新与工具页链接、可访问标题/live status）、E2、对比度与布局记录 | PASS |
| AC-05 | WHOIS/RDAP 确定性状态口径：仅明确 `not_registered` 显示未注册 | `registry-reference.ts`、`UnlistedDomainRegistryReference.tsx`、`WhoisDetails.tsx` | test + manual | `registry-reference.test.ts`（仅 `not_registered` 警告；timeout/failed/invalid 不出现未注册告警）；`ui-verification-results.json` E5（显式警告/无编造字段）、E6/E7（无未注册警告）、A9（无 `raw`） | PASS |
| AC-06 | 既有 `/whois/lookup` 失败/超时/无效语义与脱敏错误；手动重试约束 | `registry-reference.ts`、`UnlistedDomainRegistryReference.tsx` | test + manual | `registry-reference.test.ts`（timeout/failed/invalid 映射、错误码拼接）；`ui-verification-results.json` F5/F6（HTTP 503 + `ApiError.message` + 手动重试成功且首次无 refresh）、E6/E7（错误码/尝试路径/无法确认）、E9/E10（invalid 未发起网络查询、不自动重试） | PASS |
| AC-07 | 注册局域名归一化与本地 `domains` 精确匹配边界 | `registry-reference.ts`、`queries.ts`、`UnlistedDomainRegistryReference.tsx` | test + manual | `registry-reference.test.ts`（归一化/结果本地视图）；`ui-verification-results.json` E11/E12（`sub.classictonemusicclub.com` 返回 `classictonemusicclub.com` 后二次本地核对、命中并打开本地详情）、A10（同域名复用一次核对）；`final-evidence.json` 表哈希不变 | PASS |
| AC-08 | 手动刷新只作用于当次页面参考；过期响应丢弃与不持久化边界 | `UnlistedDomainRegistryReference.tsx`、`registry-reference.ts` | test + manual | `registry-reference.test.ts`（刷新成功替换/失败辅助）；`ui-verification-results.json` A14（真实 `refresh:true`）、A15/A16（保留旧卡/旧时间、焦点保持、防重复）、A17（HTTP 失败保留）、A18（业务失败保留+错误码）、F1–F4（过期响应丢弃、重新进入不保留/不自动查询） | PASS |
| AC-09 | 既有 `/whois?domain=` 预填不自动查询；DESIGN.md 无障碍/响应式规则 | `DomainsPage.tsx`、`UnlistedDomainRegistryReference.tsx`、`WhoisToolPage.tsx`（仅验证） | manual + test | `ui-verification-results.json` A19/A20（跳转 `/whois?domain=baidu.com` 单查预填、0 自动查询）、1280/390 布局与对比度记录、G1/G2 减动效、键盘/焦点保持 A15/F1、可访问名称与 live status；截图 `01`–`18` | PASS |
| AC-10 | 项目 AGENTS.md 交付与验收门禁、SPEC-0043 只读边界 | 全部前端改动、文档、实际入口 | build + manual | `pnpm --filter @domain-dashboard/web test`（148 passed）、`pnpm test`（全包通过）、`pnpm typecheck`、`pnpm build`（首屏预算通过）、Biome apps/packages/scripts/docs 0 error、`pnpm check` 仅既有未跟踪原型 8 个 a11y error 已归因；`final-evidence.json`（表哈希不变、日志 1044 条 0 异常/0 4xx+、无快照/详情 WHOIS/批量任务）；`ui-verification-results.json` 89/89；文档索引/规格/路线图已更新 | PASS |

AC-01–AC-10 均已验证为 PASS（2026-12-26 自动检查与实际入口 89 项浏览器走查，证据目录见下）；本阶段 R-02 完成并已由用户验收通过，整体目标尚未完成（R-03 待确认）。

### 验证证据

- 证据目录：`C:/Users/Administrator/Desktop/code_demo/unlisted-registry-reference-evidence-20261226/`（`ui-verification-results.json`、`final-evidence.json`、`db-before-walk.json`、`db-after.json`、`log-offset-before-walk.json`、`real-baidu-result-summary.json`、18 张截图与 `verification-summary.md`）。
- E1（自动检查）：`pnpm --filter @domain-dashboard/web test` 29 文件 / 148 项通过（新增 `apps/web/test/registry-reference.test.ts` 13 项）；`pnpm test` 全通过（shared 77、server 501 passed + 2 skipped、desktop 21、web 148、ops 30、windows 5、electron 6）；`pnpm typecheck` 通过；`biome check apps packages scripts docs --diagnostic-level=error` 0 error；全仓 `pnpm check` 退出 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 个既有 a11y error 在 lint 阶段失败（未修改该文件，独立 `pnpm test` 全通过）。
- E2（构建）：`pnpm build` 通过，首屏预算通过（`assets/index-Dl_WzuLI.js` 372.20 kB minified / 114.58 kB gzip，`assets/index-BQ0BH1xH.css` 155.68 kB / 26.20 kB gzip）。
- E3（数据与日志）：`db-before-walk.json` 与 `db-after.json` 对比 `domains`(2135)、`registry_domain_cache`(5)、`registry_nameserver_cache`(240)、`whois_jobs`(10)、`whois_job_items`(19) 行数与按行内容 SHA-256 全部一致；本次服务 `data/server-live-20261226-unlisted-reference-final2.out.log` 从走查前偏移新增 1044 条 JSON 全部可解析，`level>=40` 0、`status>=400` 0，非 GET 仅 `POST /api/v1/domains/match` 与 `POST /api/v1/whois/lookup`，无 `/domains/registry-snapshots`、`/domains/:id/whois` 或批量任务调用；err 日志仅 ops 停止/启动两行。服务重启后为 `lan` / `0.0.0.0:8765` / `password`、`buildChanged=false`，隐藏启动器 wrapper PID 12492 / server PID 见 `final-status.json`。
- E4（实际入口）：Edge 159 无头浏览器（最新构建）1280/390 视口 89 项检查全部通过，截图 `01-baidu-empty-1280.png`、`02-baidu-registered-1280.png`、`03-baidu-refresh-failure-1280.png`、`04-whois-tool-prefill-1280.png`、`05-local-hit-1280.png`、`06-selected-only-empty-1280.png`、`07-local-match-error-1280.png`、`08-baidu-empty-390.png`、`09-baidu-registered-390.png`、`10-long-fields-390.png`、`11-not-registered-390.png`、`12-timeout-390.png`、`13-failed-390.png`、`14-local-hit-390.png`、`15-invalid-390.png`、`16-normalized-local-hit-390.png`、`17-query-pending-1280.png`、`18-http-failure-1280.png`。浏览器控制台仅本地核对失败模拟产生 1 条预期 503 资源错误，无页面脚本错误。

### 规格变更记录

- 2026-12-26：新建 SPEC-0044（本地未收录域名的注册局参考，整体目标的阶段 R-02），状态 Draft；依据路线图待办与用户“先写 R-02 设计/SPEC”指示编写设计说明与规格。
- 2026-12-26：用户确认推荐口径：域名页空态入口与结果卡、本地命中只引导打开本地详情、不落库仅复用 `/whois/lookup` 进程内 1 小时缓存、不内联原始响应、示例 `baidu.com`/`bad..com`；状态改为 Accepted。按路线图等待 R-01 验收通过后进入实现；整体目标尚未完成。
- 2026-12-26：实现与验证完成；状态改为 Implemented。完成 `registry-reference.ts`、`UnlistedDomainRegistryReference.tsx`、`DomainsPage.tsx` 空态接线与 `useDomainMatch`，修复 390 长字段/尝试路径导致的结果卡网格撑宽（`.registry-reference-details` 约束单列轨道）并复验；AC-01–AC-10 均记录 `PASS`，89 项浏览器检查通过，5 张相关表哈希不变、日志 0 异常；仅完成 R-02，整体目标尚未完成，R-03 待确认。
- 2026-12-26：用户确认 R-01 与 R-02 验收通过，项目改动按仓库规范收口提交；整体目标仍待 R-03 业务决策。
