## 本地未收录域名的注册局参考设计

- 状态：Implemented（2026-12-26 实现与自动/实际入口验证完成，用户验收通过；整体目标尚未完成，R-03 见 [路线图与阶段待办](../roadmap.md#注册局基本信息兜底)）
- 日期：2026-12-26
- 关联：[SPEC-0044 本地未收录域名的注册局参考](../specs/0044-unlisted-domain-registry-reference.md)、[SPEC-0043 注册局基本信息兜底与对比](../specs/0043-registry-domain-fallback.md)、[路线图与阶段待办](../roadmap.md#注册局基本信息兜底)、[域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[注册局查询并发状态与查询历史设计](whois-history-concurrency.md)、[注册局基本信息兜底与对比设计](registry-domain-fallback.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 背景与目标

- 域名页搜索 `baidu.com` 时，本地 `domains` 表没有记录，列表只显示空态与“清除筛选”，用户无法在本地直接查看该域名的注册局公开信息，容易把“本地列表 0 条”误解为“域名未注册”。
- R-01（[SPEC-0043](../specs/0043-registry-domain-fallback.md)）已为本地已同步域名提供注册局长期快照、列表兜底与详情对比；本地未收录域名没有域名记录与详情抽屉，不能套用同一入口。
- 本设计为域名页补充**本地未收录域名的按需注册局参考**：只在用户明确点击后查询，复用现有任意域名查询接口与完整公开字段展示，并把“本地无记录”“注册局返回未注册”“查询失败/超时”“无效输入”明确区分。
- 整体目标“本地已同步域名和本地未收录域名都能获得注册局公开信息参考或明确的查询失败/未注册提示”仍未完成：本设计只覆盖 R-02，已实现、验证并验收通过；R-01 已实现并验收通过，R-03 待确认，见 [路线图与阶段待办](../roadmap.md#注册局基本信息兜底)。

### 已确认口径

| 决策项 | 确认口径 | 备选与代价（未采用） |
| --- | --- | --- |
| 展示入口 | 域名页主列表空态内增加“查询注册局参考”入口与结果卡；仅当搜索词归一化后像单个域名且当前筛选/搜索结果为 0 时出现；工具页 `/whois` 保持不变，作为深查与原始响应入口 | 常驻独立区块会让页面长期占用空间且与搜索上下文脱节；另建独立页面会与 `/whois` 工具页重复 |
| 缓存边界 | 不写任何数据库、不写注册局快照或查询历史；复用 `POST /api/v1/whois/lookup` 的进程内 1 小时缓存；用户点击“重新查询”传 `refresh: true` 绕过内存缓存；离开页面或刷新后不保留本页结果 | 写入 `registry_domain_cache` 可跨重启复用，但会把用户搜索过的任意域名长期落库，需要新增保留/清理/隐私边界，且与“工具页查询不写域名快照”口径冲突；本期不采用，后续如需另立规格 |
| 本地已收录但当前视图未显示 | 先按本地 `POST /api/v1/domains/match` 核对；命中时提示“本地已收录，但当前搜索/分类/筛选未显示”，引导打开既有本地详情抽屉，不显示注册局查询主按钮（注册局参考与对比由该详情提供） | 仍允许在空态查注册局会与 R-01 详情形成两个入口；不提示则用户会误以为本地没有该域名 |
| 原始响应展示 | 结果卡展示完整公开字段、来源、查询时间、警告与查询尝试路径；**不内联展示 `raw` 原始响应折叠**，需要排障时通过“在注册局查询页打开”跳转 `/whois?domain=...` 查看 | 内联展示会让空态页过重，并重复工具页已有能力；接口响应仍按既有契约携带 `raw` |
| 示例与验证数据 | 真实已注册示例使用 `baidu.com`（已核对本地 `domains` 无记录）；无效输入示例使用 `bad..com`；`not_registered`、超时与失败状态使用测试 fixture 或浏览器响应拦截验证，不依赖注册局瞬时状态 | 使用随机未注册域名做真实网络验收可能受注册局限流或状态变化影响，重复性差 |

### 范围

- 包含：
  - 域名页主列表空态中的本地未收录域名注册局参考入口：候选域名判定、本地收录核对、明确的“本地无结果 ≠ 未注册”说明。
  - 用户点击后的单域名注册局参考查询：复用 `POST /api/v1/whois/lookup`，展示已注册、未注册、无效、超时、失败状态，复用 `WhoisDetails` 完整公开字段；支持重新查询与丢弃过期响应。
  - 结果与本地关联：归一化后的域名命中本地记录时提示并打开本地详情；未命中时明确展示“本地未收录（仅本次参考，不写入本地列表）”。
  - 跳转 `/whois?domain=<domain>` 单域名查询页签预填（不自动查询）作为深查与原始响应入口。
  - 共享复用与测试：新增纯前端逻辑与被测函数、复用现有 hooks/组件/样式原语、web 单测、实际入口 1280/390 走查与文档登记。
- 不包含（永久边界）：
  - 把查询结果加入 `domains` 主数据、列表、统计、筛选、排序、导出、选择/批量动作或名称服务器/DNSSEC 写入流程。
  - 写入 `registry_domain_cache`、`registry_nameserver_cache`、`whois_history`（`whois_jobs`/`whois_job_items`）或任何新数据库表；新增服务端端点、共享 schema、数据库迁移或 OpenAPI 契约变更。
  - 修改注册局查询工具页 `/whois`、批量查询、查询历史、并发设置、详情抽屉 R-01 行为或 `/api/v1/whois/lookup` 的既有语义。
  - 在搜索输入、空态出现或页面加载时自动访问注册局；自动刷新、定时刷新、TTL 过期、整库预取、重试队列或后台任务。
  - 返回或展示完整注册人/管理/技术/账单联系人对象；不把注册局数据用作任何写入/回读确认依据。
  - 处理从未成功同步账号的配置域名清单、手工归属或注册局建号查询（R-03 待确认）。
- 后续阶段（不属于本规格交付，整体目标未完成）：
  - R-03：从未成功同步账号与本地无记录域名的归属核对/清单能力——待用户确认业务必要性后另立规格或记录 Won't do，见 [路线图与阶段待办](../roadmap.md#注册局基本信息兜底)。
  - 若后续需要本地未收录域名的长期只读快照、查询历史或清理入口，另行写设计说明与规格，不在本规格内隐式扩展。

### 术语与数据口径

- **本地未收录（本页口径）**：在 `domains` 本地数据中不存在该名称的精确匹配记录；必须通过 `POST /api/v1/domains/match` 核对，不能用当前列表 0 条直接断言（当前列表还可能受分类、列筛选、条件筛选、账号作用域或搜索子串匹配影响）。
- **候选查询词**：域名页搜索框已应用到 URL 的 `q` 经 `normalizeDomainName(q)` 处理后，非空、长度不超过 300 个字符且包含 `.` 的字符串；例如 `https://www.baidu.com/path` 归一化为 `baidu.com`，`exam`、`not a domain` 不构成候选。服务端仍以 `normalizeWhoisInput` 的最终可注册域名为准（处理公共后缀、IDN 等）。
- **注册局参考结果**：`WhoisLookupResult`，状态仅为 `registered`、`not_registered`、`invalid`、`timeout`、`failed`；只有 `not_registered` 表示注册局明确返回未注册，其他非成功状态不能表述为未注册。
- **内存缓存命中**：服务端既有 `/api/v1/whois/lookup` 对确定性结果的 1 小时、最多 1000 条内存缓存；命中时 `cached: true` 且 `fetchedAt` 保持首次查询时间。不等于本地长期快照，不写数据库，服务重启即清空。
- **本地已收录**：`POST /api/v1/domains/match` 返回 `items` 非空；若同名域名存在于多个账号，`items` 可能有多条，界面提示条数与可打开的首条，并引导清除筛选到本地列表查看全部。

### 触发条件与空态入口

面板只在以下条件同时满足时出现：

- 不在“仅看已选”视图（`selectedOnly === false`，该视图的空态保持现状）。
- 设置查询完成（不等待默认页大小导致搜索过早发出），且主列表查询已完成：`query.isSuccess && !query.isFetching && !query.isPlaceholderData`。
- 当前应用了搜索词并得到 0 条结果：`filters.q` 非空，`query.data.total === 0`，`items.length === 0`（不把分页越界时临时空 `items` 当成无结果）。
- 候选查询词存在：由已应用的 `filters.q`（不是输入框尚在 250ms 防抖中的草稿 `search`）派生，避免旧结果与旧词错配。
- 现有 `EmptyState` 仍保留原空态标题、说明、清除筛选/切换分类/添加账号主操作；在其操作区增加“查询注册局参考”入口，并在其下方渲染参考面板。面板不改变表格、工具栏、批量条或分页布局。

文案要求：

- 空态说明明确“当前本地列表没有匹配记录；**本地未收录不代表域名未注册**”。
- 若归一化后与原始搜索词不同（如粘贴 URL、含 `www.`），显示“将按归一化域名 `<normalized>` 查询”。
- 若存在分类/筛选/账号作用域条件，保留现有清除筛选入口；提示本地已收录与否以全部本地记录核对，不受当前筛选影响。

### 本地收录核对

候选出现后，面板先调用既有本地接口 `POST /api/v1/domains/match`，请求 `{ names: [normalized], normalize: true }`；不访问注册局，不写数据库。相同候选结果在组件生命周期内只查询一次；失败后可手动重试，不循环重试。

| 本地核对状态 | 展示 | 操作 |
| --- | --- | --- |
| 核对中 | 轻量状态文字“正在核对本地收录状态…” | 等待 |
| 命中本地记录（`items.length > 0`） | 提示“本地已收录 `<name>`”并说明当前搜索/分类/筛选未显示；多条时显示“共 N 条本地记录” | “打开本地详情”设置 `domain=<id>` 打开既有 `DomainDrawer`；不显示“查询注册局参考”主按钮；原清除筛选/切换分类入口仍可用 |
| 未命中（`missing`） | 提示“本地列表未收录该域名（按 `<normalized>` 核对）”；重申本地无记录不代表域名未注册 | “查询注册局参考”按钮 |
| 核对失败（本地接口/网络错误） | 提示“暂时无法核对本地收录状态”；不回退为“本地未收录”断言 | “重试核对”；仍允许“查询注册局参考”，避免本地只读接口异常阻断参考查询 |

本地核对只用于本面板引导，不改变列表数据、选择状态或任何筛选条件；用户打开本地详情不自动触发任何注册局查询（沿用 R-01 详情的既有规则）。

### 注册局参考查询与状态

用户点击“查询注册局参考”后才发起 `POST /api/v1/whois/lookup { domain: normalized }`（首次省略 `refresh` 或传 `false`）。在途期间：

- 按钮保持可聚焦，使用 `aria-disabled` 与请求守卫阻止重复点击，按钮文案“查询中…”，面板内用 `role="status"` 显示“正在查询注册局参考…”。
- 不阻塞搜索、筛选、表格、抽屉等页面其他操作；同一时间只保留当前候选的一次请求，过期响应丢弃。
- 首次请求的 HTTP/网络失败展示 `.alert.alert-danger role="alert"`：“注册局查询请求失败”+ 脱敏 `ApiError.message` + “重试”按钮，不显示未注册或伪造字段。

结果状态矩阵：

| 状态 | 条件 | 展示 | 操作 |
| --- | --- | --- | --- |
| 已注册参考 | `result.status === "registered"` | 结果卡顶部说明、通过 `WhoisDetails` 展示来源、查询时间/耗时、缓存徽标、状态徽标、完整公开字段、EPP 状态、名称服务器与 IP、DS 记录、警告、查询尝试路径；不内联 `raw` 折叠 | “重新查询”、在本地命中时“打开本地详情”、“在注册局查询页打开” |
| 注册局返回未注册 | `result.status === "not_registered"` | 显眼 `.alert.alert-warning` 标题“注册局返回未注册”，说明可能是尚未注册、已过期删除或注册局未返回有效记录，且本地搜索无结果不等于未注册；保留来源/时间/尝试路径等 `WhoisDetails` 内容，不渲染编造的注册商/日期字段 | “重新查询”、“在注册局查询页打开” |
| 无效输入 | `result.status === "invalid"` | 说明“输入不是有效可注册域名，未发起注册局网络查询”+ `WhoisDetails` 错误说明/错误码；不出现“未注册”字样 | 修改搜索词/清除搜索，不自动重试 |
| 查询失败/超时 | `result.status === "failed"` 或 `"timeout"` | 明确“本次查询未能确认域名状态”，通过 `WhoisDetails` 展示脱敏错误说明、错误码、查询尝试路径与耗时；不出现未注册或已注册结论 | “重新查询”、“在注册局查询页打开” |
| 结果携带归一化域名 | `result.domain !== normalized` | 结果标题显示 `result.domain`，并提示“已按注册局查询口径归一化为 `<result.domain>`” | 后续“重新查询”和本地核对使用 `result.domain` |
| 重新查询 | 已有结果，用户点击“重新查询” | 保留旧结果卡、旧对比信息与旧时间，按钮显示“查询中…”并 `aria-disabled`；成功后整体替换；失败保留旧结果并在结果卡内显示 `.alert.alert-danger`“重新查询失败，保留上次结果：…”；不自动循环重试 | “重新查询”或关闭/修改搜索 |
| 本地关联（查询后） | 对有效 `result.domain` 再次核对本地记录（与首次核对同名且有结果时复用，不重复请求） | 本地命中：提示“本地已收录 `<result.domain>`（N 条记录）”+“打开本地详情”；本地未命中：提示“本地列表未收录该域名；本次仅在页面内展示参考，不会写入本地列表”；核对失败：提示暂时无法核对，不阻断参考结果 | “打开本地详情”沿用既有抽屉 |
| 过期响应/视图切换 | 请求在途或已返回时搜索词变化、列表出现结果、离开页面 | 卸载/重置面板状态并忽略旧响应，不把旧结果展示到新候选；不保留任何跨页面可见状态 | 重新搜索并手动查询 |

结果卡片操作：

- “重新查询”：对当前规范化域名调用 `/api/v1/whois/lookup` 并传 `refresh: true`，绕过并刷新服务端内存缓存；结果替换后界面显示新的 `fetchedAt`，若仍命中缓存徽标按服务端返回展示。
- “在注册局查询页打开”：`<Link>` 到 `/whois?domain=<encodeURIComponent(result.domain || normalized)>`，工具页现有 `readInitialState` 会切到“单域名查询”页签并预填，不自动查询；原始响应、完整排障与进一步重查在工具页进行。
- “打开本地详情”：通过现有 URL 参数 `domain=<id>` 打开本地域名详情抽屉，不改变本地列表/选择/导出语义；关闭抽屉后仍停留在当前搜索空态。
- 不提供复制、导出、加入本地列表或选择勾选等会引入作用域误解的操作；复制网页已有能力不进入本规格。

### 错误、恢复与回滚

- 本地列表接口失败仍显示原错误态与重试，不叠加本面板；`/domains/match` 失败只降级本地核对提示，不将未知写入“本地未收录”结论。
- `/whois/lookup` 返回的 `failed`/`timeout`/`invalid` 一律不表述为未注册；`not_registered` 也明确限定为注册局返回结论，并附带本地列表不受影响的说明。
- 查询失败后只提供用户手动“重新查询”；页面不因窗口聚焦、重渲染、搜索停顿或打开面板自动重发请求。请求竞态以候选 key / 请求序列丢弃过期响应。
- 纯前端改动，无数据库迁移、无服务端新状态需要清理；回退本次前端代码即可恢复原空态行为，不产生数据修复或回滚成本。
- 面板不发起任何本地写入或注册商写入；不改变 `domains`、`registry_domain_cache`、`registry_nameserver_cache`、`whois_jobs`/`whois_job_items`、导出、统计、筛选、选择与批量动作。

### 界面设计与复用清单

- 参考实现：
  - `apps/web/src/pages/DomainsPage.tsx` 主列表空态与 `selectedOnly` 空态的多操作布局、搜索防抖与 `filters.q` 的应用值、`query.isPlaceholderData` 守卫；复用其 `EmptyState` 分支和 `updateParams` 的 URL 参数处理。
  - `apps/web/src/pages/WhoisToolPage.tsx` 单域名查询流程：`useWhoisLookup`、查询中状态、`WhoisDetails` 结果展示与 `refresh: true` 重新查询。
  - `apps/web/src/components/WhoisDetails.tsx` 的公开字段、来源/时间/警告/查询尝试路径、未注册说明与失败错误展示；传入 `result` 且不传 `raw` 时不渲染原始响应折叠。
  - `apps/web/src/components/EmptyState.tsx` 的空态壳与操作区。
  - `apps/web/src/api/client.ts` 与 `apps/web/src/api/queries.ts` 既有 `matchDomains`、`lookupWhois`、`useWhoisLookup`、`useMatchDomains`。
- 复用原语：`EmptyState`、`WhoisDetails`、`.card`/`.card-body`/`.card-header`/`.card-title`、`.callout`、`.alert alert-warning`、`.alert alert-danger`、`.meta-line`、`.kind-badge`、`.field-help`、`.mono`、`.panel-actions`、`.btn`/`.btn-secondary`/`.btn-primary`、`Icon`、现有 `formatDateTime`/`formatDateLong`；不新增 Toast。
- 新增组件与模块（实现时）：`apps/web/src/lib/registry-reference.ts`（候选归一化、结果/本地命中视图模型与文案数据）、`apps/web/src/components/UnlistedDomainRegistryReference.tsx`、`DomainsPage.tsx` 接线与查询 hook 封装；样式优先复用既有 class，确需布局时仅用内联 flex/wrap 或极小样式增量，不新增私有表格样式。
- 与参考实现的差异：
  - 这是空态后的只读说明卡与结果卡，不是数据表格；不引入 `.data-table`、列宽协议、选择列、操作列、分页或列偏好。
  - 不新增路由/弹窗/抽屉；打开本地详情复用既有 `DomainDrawer` 的 `?domain=` 参数。
  - 不修改 `/whois` 工具页、注册局快照服务、API 契约或任何后端逻辑。
- 布局与可访问性：
  - 1280 与 390 视口下面板与结果卡不造成页面横向溢出；长注册商、地址、邮箱、状态和查询尝试路径沿用 `WhoisDetails` 的换行/省略与完整值获取方式；结果严格按“空态 → 本地提示/操作 → 结果卡”顺序阅读。
  - 所有操作使用按钮/链接语义与可访问名称；查询与重新查询期间使用 `aria-disabled` + 守卫保持焦点，不因按钮禁用丢焦；`role="status"` 播报进行中与结果更新，错误 `role="alert"`；不只用颜色区分状态/来源（同时保留文字徽标）；文字对比度沿用现有令牌 ≥4.5:1；`prefers-reduced-motion` 下 spinner 停止不影响状态文字。
  - 外部链接 `target` 沿用现有安全属性；注册局返回的外部网站仅按既有 `WhoisDetails` 的 http/https 校验逻辑展示。

### 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant P as 域名页空态面板
  participant API as Fastify 域名与查询接口
  participant L as domains 本地表
  participant S as WhoisService
  participant C as 进程内 1 小时缓存
  participant R as 注册局 RDAP 或 WHOIS

  U->>P: 在域名页搜索未收录域名
  P->>API: GET /domains?q=...（既有列表请求）
  API-->>P: total=0 的列表结果
  P->>P: 由已应用 q 派生候选并显示入口
  P->>API: POST /domains/match { names, normalize:true }
  API->>L: 精确匹配本地域名
  L-->>API: 命中项或 missing
  API-->>P: 本地核对结果，不访问注册局
  alt 本地已收录但当前视图未显示
    P-->>U: 提示本地已收录 + 打开本地详情
  else 本地未命中或核对失败
    P-->>U: 提示本地无记录不等于未注册 + 查询注册局参考
    opt 用户点击查询注册局参考
      P->>API: POST /whois/lookup { domain }
      API->>S: lookup(domain)
      S->>C: 检查 1 小时内存缓存
      alt 命中确定性缓存
        C-->>S: 返回缓存结果（cached=true）
      else 未命中或用户重新查询 refresh=true
        S->>R: RDAP 优先，必要时 WHOIS 回退
        R-->>S: 公开数据或失败/超时
        alt registered 或 not_registered
          S->>C: 写入内存缓存
        end
      end
      S-->>API: WhoisLookupResult（含 raw，按既有契约）
      API-->>P: 结果（不写 domains 或快照表）
      P->>P: 丢弃过期响应，按状态渲染
      opt 结果为有效域名且与首次核对不同
        P->>API: POST /domains/match { names: [result.domain] }
        API-->>P: 本地命中或 missing
      end
      P-->>U: 结果卡（来源、时间、公开字段、状态说明）
    end
  end
```

```mermaid
stateDiagram-v2
  [*] --> 候选核对
  候选核对 --> 本地已收录: 命中本地 domains
  候选核对 --> 待查询: missing 或核对失败
  待查询 --> 查询中: 点击查询注册局参考
  查询中 --> 已注册参考: status=registered
  查询中 --> 未注册提示: status=not_registered
  查询中 --> 查询失败: status=timeout 或 failed
  查询中 --> 无效输入: status=invalid
  查询中 --> HTTP失败: 请求错误
  查询失败 --> 查询中: 重新查询 refresh=true
  未注册提示 --> 查询中: 重新查询 refresh=true
  已注册参考 --> 查询中: 重新查询 refresh=true
  HTTP失败 --> 查询中: 重试
  本地已收录 --> [*]
  已注册参考 --> [*]
  未注册提示 --> [*]
  查询失败 --> [*]
  无效输入 --> [*]
  HTTP失败 --> [*]
```

### 关键决策与替代方案

- 复用 `POST /api/v1/whois/lookup` 而非新增独立服务端端点：已有输入归一化、RDAP 优先/WHOIS 回退、确定性状态判定、超时/限流错误映射、1 小时内存缓存与 `raw` 契约；本功能无需新的服务端行为，避免重复维护查询链路与 OpenAPI 变更。
- 只在域名页空态增加按需入口而非自动查询：用户搜索时输入尚未确认，自动访问外部注册局会带来意外网络请求、限流和延迟；只有明确点击才影响外部服务，页面加载与筛选变化保持零外部请求。
- 不落库、不写快照：`registry_domain_cache` 服务于本地域名详情与列表兜底；本地未收录域名没有详情维护入口，长期保存用户搜索过的任意字符串会产生保留/清理/隐私与存储边界；复用内存缓存足以覆盖短时重复查看，后续如需长期保存另立规格。
- 先做本地精确核对再给查询入口：解决“当前列表 0 条”可能只是分类/筛选隐藏或归一化差异的问题，避免把本地已有域名误导为未收录，也避免绕开 R-01 详情已有对比。
- 本地未命中仍只展示参考卡而非写入列表或浮动表格行：保持 `domains` 是本地同步真源，避免一次参考查询污染统计、导出、选择与批量操作；用户需要深查时可跳转既有 `/whois` 工具页。
- 不内联原始响应：结果卡保持可读和轻量，复用 `WhoisDetails` 公共字段与排障路径；需要原始文本时由工具页提供完整响应视图，避免在空态页堆叠大块 `pre`。

### 验证计划

- 纯逻辑单测（`apps/web/test/registry-reference.test.ts`）：候选判定覆盖空/空白、纯文本、无点、多词、超过 300 字符、URL/`www.`/路径/大小写、Unicode 域名；本地核对结果映射覆盖命中、多条、missing、失败；结果视图模型覆盖 registered/not_registered/invalid/failed/timeout 的状态标题、提示与“不把非确定性结果当未注册”文案；归一化域名与本地核对复用判断；不依赖真实网络/React 渲染。
- 自动检查：`pnpm --filter @domain-dashboard/web test`、`pnpm typecheck`、`pnpm build`（含首屏预算）；`pnpm check` 记录既有未跟踪原型文件的 lint 归因；无服务端/共享包/数据库迁移改动。
- 实际入口走查（保持当前实例 `mode`/`bindHost`/`port`/`authMode`，加载最新构建，不触碰数据写入）：
  - 搜索 `baidu.com`：列表 0 条并出现本地未收录提示与查询入口；点击后只发一次 `POST /api/v1/whois/lookup`，展示已注册参考的来源、时间与完整公开字段，无内联原始响应；点击“重新查询”发送 `refresh: true`；点击“在注册局查询页打开”跳到 `/whois?domain=baidu.com` 单查页签预填且不自动查询。
  - 在本地筛选（如分类切到“被停止解析”或加上不匹配的条件筛选）下搜索一个本地已存在域名使其列表 0 条：面板显示本地已收录并可打开本地详情；不发起 `/whois/lookup`。
  - 输入 `bad..com` 验证无效提示与“未发起注册局网络查询”；通过测试 fixture 或浏览器响应拦截验证 `not_registered`、`timeout`/`failed` 与 HTTP 错误展示，不将其误报为未注册；修改搜索词或让列表出现结果后确认旧在途响应不显示。
  - 1280 与 390 视口检查空态、本地命中提示、长结果字段/查询尝试路径与操作按钮无横向溢出，键盘可达、焦点保持、状态播报、对比度与减动效；浏览器控制台 0 error，服务端日志无本次引入的异常。
  - 核对 `domains`、`registry_domain_cache`、`registry_nameserver_cache`、`whois_jobs`、`whois_job_items` 行数与内容在走查前后不变（纯只读查询，无迁移）；不执行真实域名写入。

### 预计涉及文件

- 前端：`apps/web/src/pages/DomainsPage.tsx`、新增 `apps/web/src/components/UnlistedDomainRegistryReference.tsx`、新增 `apps/web/src/lib/registry-reference.ts`、`apps/web/src/api/queries.ts`（仅新增只读本地匹配 query 封装，不新增端点）；必要时 `apps/web/src/styles.css` 极小布局增量（优先零新增样式）。
- 测试：新增 `apps/web/test/registry-reference.test.ts`。
- 文档（实现与验收时同步）：`README.md` 文档索引与按需的域名页说明、`docs/specs/README.md`、`docs/specs/0044-unlisted-domain-registry-reference.md`、`docs/roadmap.md`；按需在 `docs/design/whois-lookup.md` 补一句域名页调用边界（不改变 API 契约）。
- 不需要改动：`packages/shared`、`apps/server`、数据库迁移、`docs/design/api-contract.md`、`docs/design/openapi.json`、`DESIGN.md`（复用现有令牌与组件，无需新增设计令牌）。

### 实现与验证结果（2026-12-26）

- 已实现：`DomainsPage.tsx` 主列表空态接入面板与候选派生（仅 `filters.q` 已应用值、主列表成功且 `total === 0`、非“仅看已选”）、新增 `components/UnlistedDomainRegistryReference.tsx` 与 `lib/registry-reference.ts`、`api/queries.ts` 新增只读 `useDomainMatch` 查询封装；`styles.css` 仅新增 `.registry-reference-details` 约束 `WhoisDetails` 根网格轨道，避免长字段/尝试路径在 390 视口撑宽。未改动服务端、共享包、数据库迁移、OpenAPI 契约或 `/whois` 工具页。
- 自动检查：`pnpm --filter @domain-dashboard/web test` 29 个文件 / 148 项通过（`registry-reference.test.ts` 新增 13 项纯逻辑测试）；`pnpm test` 全通过（shared 77、server 501 passed + 2 skipped、desktop 21、web 148、ops 30、windows 5、electron 6）；`pnpm typecheck` 通过；`pnpm build` 通过且首屏预算通过（`assets/index-Dl_WzuLI.js` 372.20 kB minified / 114.58 kB gzip，`assets/index-BQ0BH1xH.css` 155.68 kB / 26.20 kB gzip）；`biome check apps packages scripts docs --diagnostic-level=error` 0 error。全仓 `pnpm check` 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 个既有 a11y error 在 lint 阶段退出 1，未修改该文件。
- 实际入口：保持 `lan` / `0.0.0.0:8765` / `password` 模式重启并加载最新构建（无可见控制台窗口）；Edge 159 无头浏览器在 1280 与 390 视口执行 89 项检查全部通过，覆盖 `baidu.com` 真实注册局参考与 `refresh:true` 重新查询、`classictonemusicclub.com` 在“被停止解析”筛选下的本地命中与打开既有本地详情、`bad..com` 无效输入、`not_registered`/`timeout`/`failed`/HTTP 503/本地核对 503 模拟、归一化结果域名二次本地核对、过期响应丢弃、工具页预填不自动查询、减动效与对比度。仅本地核对失败模拟产生 1 条预期的浏览器 503 资源错误；无页面脚本异常。
- 数据与日志：走查前后 `domains`(2135)、`registry_domain_cache`(5)、`registry_nameserver_cache`(240)、`whois_jobs`(10)、`whois_job_items`(19) 行数与按行内容 SHA-256 全部一致；全程非 GET 请求仅 `POST /api/v1/domains/match` 与 `POST /api/v1/whois/lookup`，无快照/域名详情 WHOIS/批量任务调用。服务端本次 1044 条 JSON 日志全部可解析，`level>=40` 0、`status>=400` 0；err 日志仅 ops 停止/启动两行。
- 证据：`C:/Users/Administrator/Desktop/code_demo/unlisted-registry-reference-evidence-20261226/`（`ui-verification-results.json`、`final-evidence.json`、`db-before-walk.json`、`db-after.json`、18 张截图与 `verification-summary.md`）。
- 已知边界与未执行项：真实 Firefox/Safari、真实移动设备或 Electron 窗口未走查；`not_registered`/`timeout`/`failed` 与部分 HTTP 失败使用浏览器内 fixture/延迟响应验证，不依赖注册局瞬时状态；未执行真实写入或清理操作。本阶段完成仅表示 R-02 实现、验证并验收通过，整体目标尚未完成，R-03 待确认。
