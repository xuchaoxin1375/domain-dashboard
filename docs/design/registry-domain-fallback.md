## 注册局基本信息兜底与对比设计

- 状态：Implemented（2026-12-26 本规格 R-01 实现与自动/实际入口验证完成，用户验收通过；整体目标尚未完成，R-02 已验收、R-03 待确认，见 [路线图与阶段待办](../roadmap.md#注册局基本信息兜底)）
- 日期：2026-12-26
- 关联：[SPEC-0043 注册局基本信息兜底与对比](../specs/0043-registry-domain-fallback.md)、[域名列表注册局名称服务器兜底与缓存](domain-list-registry-nameservers.md)、[注册局名称服务器参考](registry-ns-reference.md)、[域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 背景与目标

面板当前的域名信息以注册商 API 同步结果为准，存在两类看不到或不敢信的情况：

- 账号 API 暂不可用（认证失败、连接或同步错误）时，本地只剩上次成功同步的数据，可能在到期时间、名称服务器、转移锁上与当前实际状态不一致。
- 注册商 API 本身不返回某些字段，例如 Wix、Ultahost 不返回当前委派名称服务器与转移锁，Hostinger 不返回自动续费；域名列表和详情中对应位置显示 `—` 或未知。
- 已有“注册局名称服务器参考”只覆盖 `nameserversKnown=false` 域名的名称服务器列，查询结果只缓存名称服务器，无法用于其他字段或 API 可用时的核对。

本设计把现有注册局 RDAP/WHOIS 能力扩展为**通用的注册局基本信息兜底与对比层**：

- 本地保存每域名一份归一化的注册局公开字段快照，长期有效，缺失时按兜底对象自动查询。
- 列表只对 API 缺失、未知或账号 API 不可用的字段显示浅色注册局兜底；详情抽屉展示注册商 API 与注册局的逐字段对比及完整公开字段。
- API 可用且字段完整时同样可以在详情中手动查询注册局并对比，用于核对差异。
- 注册局数据始终是独立只读参考，不写回 `domains` 主数据，不改变导出、统计、筛选、名称服务器写入与回读语义。

### 已确认范围

| 决策项 | 确认结果 |
| --- | --- |
| 自动触发范围 | 只对当前页或详情中的兜底对象自动查询；本地无注册局快照才查一次；不做整库预取 |
| 字段覆盖 | 完整公开字段，复用现有 `WhoisDetails` 展示口径，含状态说明、DS 记录、注册商公开联系方式、查询尝试路径与原始响应展示；仍不含完整联系人对象 |
| 展示位置 | 详情抽屉做 API 与注册局对比；列表只对 API 缺失、未知或不可用字段做浅色兜底 |
| 数据落点 | 独立注册局快照缓存表，不回写 `domains`，不改变统计、筛选、导出主字段、名称服务器写入与回读语义 |
| 未同步账号 | 本期不处理从未成功同步、本地没有域名记录的账号；列入整体目标后续阶段 R-03 待确认 |
| 缓存与刷新 | 确定性结果长期缓存、不设 TTL；无缓存自动查询一次；已有缓存只展示；用户手动刷新才重新访问注册局；失败不覆盖旧值并短暂冷却 |

### 非目标与未纳入能力

永久边界：本设计不把注册局字段写入 `domains`、`nameservers_json`、`flags_json` 或任何导出、统计、筛选项；导出不新增注册局列，也不用注册局值填补空字段。不实现缓存 TTL 自动过期、后台定时刷新、整库预取或批量任务中心；自动补齐不提供暂停、继续、取消或停止按钮。不把注册局参考用作名称服务器写入、回读确认、DNSSEC 变更确认或 `unknown`/`presumed_success` 判定依据。不改注册局查询工具页、查询历史、CSV 导出、并发设置与批量任务行为；工具页查询不自动写入域名快照缓存。不返回或持久化完整注册人/管理/技术/账单联系人对象；长期快照不持久化原始响应正文。不新增注册商适配器、DNS 解析探测、第三方 WHOIS 服务或新的设置项。不清理或修改既有 `registry_nameserver_cache` 表；保留作回滚与旧数据读取来源。

本规格之外、整体目标之内的后续阶段：本地未收录域名的注册局参考（R-02，设计说明见 [本地未收录域名的注册局参考设计](unlisted-domain-registry-reference.md)，规格见 [SPEC-0044](../specs/0044-unlisted-domain-registry-reference.md)，已于 2026-12-26 实现并验收通过）与从未成功同步账号的归属核对/清单（R-03，先确认是否需要，未执行）。两者不属于永久非目标，范围、排期与续接线索见 [路线图与阶段待办](../roadmap.md#注册局基本信息兜底)。

- 本规格不提供从未成功同步账号的配置域名清单、手工临时归属或注册局建号查询（R-03 待确认）。

### 术语与数据口径

- **注册局快照**：某域名一次确定性注册局查询（`registered` 或 `not_registered`）的归一化公开字段集合，包含来源 `rdap`/`whois`、查询时间 `fetchedAt`、完整公开字段与查询尝试路径；不包含 `raw` 原始响应正文与完整联系人对象。
- **兜底对象**：当前本地域名满足任一条件时视为需要注册局参考：所属账号 API 不可用（`accountStatus=error`，含 `accountBlocked` 认证失败）、到期时间为空、名称服务器未知或为空（`nameserversKnown=false` 或 `nameservers` 为空）、注册商不提供转移锁（`PROVIDER_LOCK_KNOWN[provider]=false`）。
- **账号 API 不可用**：`accountStatus=error` 或 `accountBlocked=true`；此时本地 API 字段为上次同步值，界面需要同时提示数据可能过期。
- **旧缓存部分快照**：迁移前 `registry_nameserver_cache` 中已有行转换出的只读模型，只有 `status`、`nameservers`、`source`、`fetchedAt` 等名称服务器信息，标记 `partial=true`。旧缓存按已存在快照处理，不触发自动刷新；详情手动刷新后才写入完整快照。
- **列表兜底字段**：仅限到期时间、名称服务器、转移锁三列可从注册局公开字段可靠取值；域名状态、自动续费、隐私、注册商平台归属不做列表兜底。
- **对比**：对同一语义字段比较本地 API 值与注册局快照值，输出 `一致`、`有差异`、`仅注册局提供`、`仅 API 提供`、`不可比较`；差异是核对提示，不是本地数据错误，也不自动修复。

### 缓存与数据模型

新增迁移 `0013_registry_domain_cache.sql`，只新增表，不改既有表：

```sql
CREATE TABLE IF NOT EXISTS registry_domain_cache (
  domain TEXT PRIMARY KEY NOT NULL,
  snapshot_json TEXT,
  status TEXT,
  source TEXT,
  fetched_at INTEGER,
  last_attempt_at INTEGER,
  last_error_code TEXT,
  updated_at INTEGER NOT NULL
);
```

- `domain`：规范化小写域名，与 `registry_nameserver_cache.domain` 口径一致。
- `snapshot_json`：最近一次确定性成功的完整归一化快照 JSON；无成功结果或仅失败尝试时为 `NULL`。快照包含 `WhoisLookupResult` 的公开字段、`source`、`fetchedAt`、`durationMs`、`warnings`、`attempts`，去掉 `raw` 与 `cached`，`status` 只允许 `registered` / `not_registered`。
- `status` / `source` / `fetched_at`：成功快照的摘要列，便于列表批量读取与判断是否存在成功缓存；`fetched_at` 无过期时间语义。
- `last_attempt_at` / `last_error_code`：最近一次查询尝试与失败码，用于自动补齐冷却；超时、限流、失败、无效输入不写 `snapshot_json`，不覆盖已有快照与 `fetched_at`。
- `updated_at`：行更新时间。
- 自动补齐冷却：同一域名无成功快照且最近一次自动尝试失败时，`last_attempt_at` 起 30 分钟内不再由列表自动触发外部查询；手动刷新忽略冷却。
- 旧表读取：服务读取快照时先查新表；新表无快照时回退读取 `registry_nameserver_cache` 并转换为 `partial=true` 部分快照。新查询只写新表，不写旧表；旧代码回滚后仍可读取旧表。

共享契约（`packages/shared`）：

- `RegistryDomainSnapshot`：完整归一化快照，字段复用 `WhoisLookupResult` 的公开字段但不含 `raw` 与 `cached`，`status` 限制为 `registered` / `not_registered`，并带 `partial: boolean`（仅旧缓存转换时为 `true`）。用于 `GET /api/v1/domains/:id` 与详情展示。
- `RegistryDomainSummary`：列表用紧凑投影，包含 `status`、`source`、`fetchedAt`、`partial`、`registrar`、`registry`、`expiresAt`、`createdAt`、`updatedAt`、`deletionDate`、`transferLock`、`dnssec`、`privacyEnabled`、`nameservers`、`statuses`。用于 `GET /api/v1/domains` 列表项与批量补齐响应。
- `DomainListItem.registryDomain: RegistryDomainSummary | null`；`DomainDetail.registryDomain: RegistryDomainSnapshot | null`。原 `registryNameservers` 字段由 `registryDomain` 取代，列表名称服务器兜底从新摘要读取。
- 新增纯判定函数 `isRegistryFallbackCandidate(domain)`（共享层实现，前后端共用同一口径）。

### 触发条件与自动补齐范围

兜底对象判定：

```text
accountUnavailable = accountStatus == "error" || accountBlocked == true
expiresMissing = expiresAt == null
nameserversUnknown = !nameserversKnown || nameservers.length == 0
lockUnknown = !PROVIDER_LOCK_KNOWN[provider]
isRegistryFallbackCandidate = accountUnavailable || expiresMissing || nameserversUnknown || lockUnknown
```

列表自动补齐：

- 页面加载或筛选/分页得到当前页后，只对当前页 `pageItems` 中满足 `isRegistryFallbackCandidate` 且 `registryDomain == null` 的域名发起一次批量补齐请求；请求 ID 最多 200 个，不包含已缓存、旧缓存部分快照或非兜底对象。
- 自动请求按当前列表查询状态与域名 ID 集合去重；同一组缺失项不因窗口聚焦、渲染重取或未变化的分页状态循环请求。失败不阻断列表、不自动重试；下一次满足条件的列表加载或详情打开可再次尝试，服务端冷却继续生效。
- 返回的摘要合并进当前列表查询缓存与已选详情缓存，原位更新行/卡片，不整表重拉。补齐期间不阻塞行操作、排序、选择或打开详情。
- 自动补齐是页面作用域的短时只读补齐，不是用户可管理的长任务：不提供暂停、继续、取消或停止入口；离开页面只停止前端等待，服务端在途查询自然结束；下一次可重新触发。

详情自动查询：

- 打开域名详情抽屉时：已有 `registryDomain` 快照（含旧缓存部分快照）直接展示并做对比，不自动请求 `/domains/:id/whois`。
- 无快照且是兜底对象：自动调用一次 `POST /api/v1/domains/:id/whois`（`refresh:false`）；单次打开最多一次，关闭或切换域名忽略旧响应。
- 无快照且 API 字段完整、账号正常：不自动查询；保留现有“注册局数据”手动查询入口，用户主动查询后写入快照并显示对比。

### 接口契约

- `GET /api/v1/domains`：每个列表项返回 `registryDomain: RegistryDomainSummary | null`；服务端只读本地快照（新表优先、旧表部分快照兜底），不调用注册局。列表查询、筛选、排序、分页与统计口径不变。
- `GET /api/v1/domains/:id`：返回 `registryDomain: RegistryDomainSnapshot | null`；同样只读本地快照。
- 新增 `POST /api/v1/domains/registry-snapshots`：当前页自动补齐摘要。
  - 请求 `{ domainIds: string[] }`，1–200 个 ID，重复 ID 去重。
  - 服务端重读本地域名并仅处理兜底对象；未知 ID 与非兜底对象忽略。
  - 已有快照（含旧缓存部分快照）直接返回摘要，不访问注册局；缺失且不在冷却中的域名调用现有 `WhoisService.lookup(domain)`，并发上限固定为 2，同域名并发去重。
  - 确定性结果 `registered` / `not_registered` 写入新快照并返回摘要；超时、限流、失败、无效结果不写快照、不覆盖旧值，返回当前摘要（可为 `null`）与 `errorCode`；命中冷却时返回 `errorCode=REGISTRY_AUTO_COOLDOWN`，不访问注册局。
  - 响应 `{ items: Array<{ domainId, registryDomain: RegistryDomainSummary | null, errorCode: string | null }> }`；单项失败不返回 HTTP 5xx；参数校验失败返回 `400 VALIDATION_ERROR`。
  - 响应头 `Cache-Control: no-store`。
- 扩展 `POST /api/v1/domains/:id/whois`：
  - 保持现有请求 `{ refresh?: boolean }` 与完整 `WhoisLookupResult` 响应不变。
  - 任意本地域名的确定性结果写入新快照（不再只限 `nameserversKnown=false`），写入的完整公开快照去掉 `raw`；非确定性结果只更新尝试时间/错误码，不覆盖旧快照。
  - `refresh:true` 绕过 1 小时内存缓存并强制刷新，手动刷新忽略冷却；`refresh:false` 可命中内存缓存后仍将确定性结果落入长期快照。
- 原 `POST /api/v1/domains/registry-nameservers` 与 `registryNameservers` 字段由本契约取代，实现时同步更新调用方、测试与 OpenAPI 快照；旧 `registry_nameserver_cache` 表保留。

### 对比模型

对比在展示层用本地域名详情与注册局快照计算，结果不写回接口或数据库。可比字段与规则：

| 对比字段 | API 值来源 | 注册局值 | 判定规则 |
| --- | --- | --- | --- |
| 到期时间 | `domain.expiresAt` | 快照 `expiresAt` | 双方均有值时按 UTC 日期（`YYYY-MM-DD`）比较；相同为一致，不同为有差异；一方缺失时为仅该方提供 |
| 名称服务器 | `domain.nameservers`（`nameserversKnown=true` 时） | 快照 `nameservers` | 归一化主机名（小写、去尾点）后按集合忽略顺序比较；API 未知或为空视为缺失 |
| 转移锁 | `domain.locked`（`PROVIDER_LOCK_KNOWN[provider]=true` 时） | 快照 `transferLock` | 双方均为布尔值时比较；API 未知或注册局为 `null` 按缺失处理；不再读取旧值修改主字段 |
| DNSSEC | `domain.dnssec.status`（仅 `PROVIDER_DNSSEC_SUPPORTED` 且非 `unknown` 时） | 快照 `dnssec` | 转成开启/关闭布尔值比较；不支持或未知按缺失处理 |
| 隐私保护 | `domain.privacy` | 快照 `privacyEnabled` | 仅当注册局返回非空布尔值时比较；否则标记不可比较（注册局常不提供） |

- 域名状态不直接比较：本地 `statusNorm` 是注册商字段归一化的生命周期状态，注册局 EPP(Extensible Provisioning Protocol, 可扩展供应协议) 状态是另一套语义；注册局 EPP 状态与说明在完整公开字段中作参考展示。
- 自动续费、注册商平台归属、账号信息不比较：注册局不提供自动续费；本地 `provider` 是配置平台，注册局 `registrar` 是注册商记录，两者语义不同，只作参考展示。
- 只存在于注册局或本地一侧的公开字段（注册/更新时间、删除时间、注册局、经销商、注册商 IANA 标识、联系方式、滥用邮箱、DS 记录、查询尝试路径等）在完整公开字段区展示，不计入对比差异。
- 对比状态：`一致`、`有差异`、`仅注册局提供`、`仅 API 提供`、`不可比较`。详情顶部给出汇总计数（一致 N · 有差异 M · 仅注册局 K · 仅 API J · 不可比较 L），不把“有差异”写成错误或自动修复建议。
- 账号 API 不可用时，详情显示提示条：本地 API 值为上次同步结果（展示最后同步时间），对比仅供参考；注册局快照为 `not_registered` 且本地仍有域名记录时，显示明显警告“注册局返回未注册”，不渲染任何列表兜底值。
- 快速切换、同域重开或刷新不产生错误对比：仅使用当前详情请求与快照，忽略过期响应。

### 界面设计

参考实现与复用清单：

- 参考实现：`apps/web/src/components/DomainTable.tsx` 的名称服务器单元格与卡片字段；`apps/web/src/pages/DomainsPage.tsx` 的当前页批量补齐与合并；`apps/web/src/components/DomainDrawer.tsx` 的 `RegistryNameserverReferenceBlock` 与“注册局数据”区块；`apps/web/src/components/WhoisDetails.tsx` 的公开字段展示；`apps/web/src/lib/registry-ns.ts` 的纯展示模型；`apps/web/src/styles.css` 的 `.ns-cell.is-registry-fallback` 样式。
- 复用原语：`.data-table`、现有列模板与 `title`、`.callout`、`.alert`、`.meta-line`、`.kind-badge`、`.fact-grid`、`.ns-list`、`.ns-row`、`Icon`、`StatusBadge`、`AccountStatusBadge`、`WhoisDetails`、现有本地时间格式化与复制反馈；沿用 `.is-registry-fallback` 与 `--c-text-3` 浅色来源区分。
- 与参考实现的差异：兜底从仅名称服务器列扩展到到期时间、名称服务器、转移锁三列；详情在现有“注册局数据”区块前增加对比摘要与差异列表，并支持从长期快照初始化而不自动请求；字段级辅助函数统一放在共享/前端纯逻辑模块。不新建第二套表格、不新增私有表格 CSS、不改列宽协议与列顺序偏好。

列表展示（仅 API 缺失、未知或账号 API 不可用时）：

| 列 | 兜底显示条件 | 使用快照值 | 不满足或不提供时 |
| --- | --- | --- | --- |
| 到期 | `expiresAt` 为空或账号 API 不可用 | `summary.expiresAt` 存在且 `status=registered` | 保留现有 API 到期值或 `—` |
| 名称服务器 | `nameserversKnown=false`、API NS 为空或账号 API 不可用 | `summary.nameservers` 非空且 `status=registered` | 保留现有 API NS、`—` 与限制说明 |
| 转移锁 | 注册商不提供转移锁或账号 API 不可用 | `summary.transferLock` 为布尔值且 `status=registered` | 保留现有 API 值或 `—` |
| 域名状态、自动续费、隐私、注册商、账号、最后同步 | 不兜底 | — | 保持现有规则 |

- 兜底值使用 `--c-text-3` 浅色（对白底约 5.9:1），API 值保持原色；不只用颜色表达来源。
- 单元格 `title` 与 `sr-only` 文案包含“注册局参考（非注册商 API 返回）”、来源 `RDAP`/`WHOIS`、上次查询时间、“可能有延迟”；窄屏卡片值后追加“（注册局参考）”。域名过长/多 host 按现有 `title` 与省略规则处理，多个 NS 显示首个并追加 `+N`。
- 账号 API 不可用且使用注册局兜底时，保留账号状态列“认证失败/需要处理”与域名状态现有“数据过期”规则；不在兜底单元格内重复堆叠错误，详情提供完整对比和刷新入口。
- 注册局 `empty`、`not_registered`、部分快照缺少字段、查询失败或未命中时，该列保持现有 API 值或 `—`，不编造兜底值。

详情抽屉：

- 保留现有“注册局参考”紧凑块（名称服务器区块）与完整公开字段展示，数据统一读取同一份 `registryDomain` 快照与实时查询结果，不重复请求。
- “注册局数据”区块改为承载“注册局参考与对比”：顶部固定显示来源徽标、`上次查询时间`、是否旧缓存部分快照、刷新按钮（有结果时“刷新注册局数据”，无结果时“查询注册局数据”）和既有“在工具页打开”链接；保留“来自注册局 WHOIS/RDAP，可能有延迟，仅作参考，不替代注册商回读或写入确认”的说明。
- 状态矩阵：

| 状态 | 条件 | 展示 | 操作 |
| --- | --- | --- | --- |
| 未查询 | 无快照、非兜底对象、用户未查询 | 现有 callout“尚未查询该域名的注册局数据…”与查询按钮 | 手动查询 |
| 自动查询中 | 无快照、兜底对象、首次查询进行中 | `.callout` + loader“正在查询注册局参考…”，刷新按钮禁用 | 等待或关闭；失败后可重试 |
| 查询失败 | 无快照且查询失败/超时/无效 | warning alert“注册局参考不可用”+ 脱敏原因/错误码 + “重新查询” | 重新查询；不自动循环重试 |
| 快照可用 | 有完整快照 | 对比汇总、可比字段对比列表、完整公开字段 `WhoisDetails`、来源/时间/延迟说明 | 手动刷新、复制、在工具页打开 |
| 部分快照 | 旧缓存仅名称服务器 | 名称服务器兜底与对比；提示“仅缓存了名称服务器，刷新可获取完整注册局字段” | 手动刷新升级为完整快照 |
| 刷新中 | 已有快照且刷新请求进行中 | 保留旧快照、旧对比与旧时间；按钮显示“刷新中…”并禁用 | 等待 |
| 刷新失败 | 已有快照且刷新失败 | 保留旧快照、旧对比与旧时间；区块内 warning“刷新失败，保留上次结果：…” | 可再次刷新 |
| 注册局未注册 | 快照 `status=not_registered` | warning“注册局返回未注册，可能已过期删除或本地数据过期，请核对”；不显示字段兜底值 | 刷新或去注册局/注册商后台核对 |

- 对比区域使用现有 `.fact-grid`/`.callout` 等抽屉原语展示字段行，每行写清字段名、API 值、注册局值、对比状态；不新增分页表格、列宽系统或一次性表格样式。完整公开字段复用 `WhoisDetails` 渲染快照（`raw` 不存在时不显示原始响应折叠）；详情实时手动查询返回的结果携带原始响应时仍按现有方式展示，刷新页面后以快照字段为准。
- 1280 与 390 视口抽屉无横向溢出，长域名/联系方式/状态列表可换行或省略且完整值可取得；按钮可键盘操作、有可访问名，对比状态不只依赖颜色，`prefers-reduced-motion` 下 loader 退化不影响状态文字。

### 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant P as 列表页或详情抽屉
  participant A as Fastify 域名接口
  participant S as RegistryDomainService
  participant W as WhoisService
  participant D as SQLite 快照缓存
  participant R as 注册局 RDAP 或 WHOIS

  U->>P: 打开域名列表或详情
  P->>A: GET /domains 或 GET /domains/:id
  A->>S: 读取本地快照摘要或完整快照
  S->>D: SELECT registry_domain_cache 并回退旧名称服务器缓存
  D-->>S: 已缓存快照、旧缓存部分快照或无
  A-->>P: 返回列表/详情与 registryDomain
  opt 当前页存在无快照的兜底对象
    P->>A: POST /domains/registry-snapshots { domainIds }
    A->>S: resolveSummaries
    loop 每个缺失域名，并发 2，同域名去重
      S->>S: 检查兜底资格、已有快照与失败冷却
      alt 已有快照或冷却中
        S-->>A: 返回缓存摘要或冷却错误码，不访问注册局
      else 需要查询
        S->>W: lookup(domain)
        W->>R: RDAP 优先，必要时 WHOIS 回退
        R-->>W: 公开注册数据或失败/超时
        alt 确定性结果 registered 或 not_registered
          S->>D: UPSERT 完整归一化快照（不含 raw）
          S-->>A: 返回紧凑摘要
        else 超时、限流或失败
          S->>D: 记录尝试时间与错误码，不覆盖旧快照
          S-->>A: 返回当前摘要或 null 与 errorCode
        end
      end
    end
    A-->>P: 返回逐项摘要与错误码
    P->>P: 合并到当前列表与已选详情缓存
  end
  opt 详情无快照的兜底对象自动查询或用户手动刷新
    P->>A: POST /domains/:id/whois { refresh: false 或 true }
    A->>W: lookup(domain, forceRefresh=refresh)
    W->>R: RDAP 优先，必要时 WHOIS 回退
    R-->>W: 查询结果
    W-->>A: 完整 WhoisLookupResult（实时结果含 raw）
    A->>S: 确定性结果写入快照，失败仅记错误
    A-->>P: 完整结果
    P->>P: 更新对比与完整公开字段，刷新列表/详情缓存
  end
```

```mermaid
stateDiagram-v2
  [*] --> 无快照
  无快照 --> 查询中: 列表自动补齐或详情自动/手动查询
  查询中 --> 有完整快照: registered 或 not_registered
  查询中 --> 无快照: 超时、限流、失败或无效
  无快照 --> 冷却中: 失败记录 last_attempt_at
  冷却中 --> 查询中: 30 分钟后再自动或手动刷新
  有完整快照 --> 刷新中: 用户手动刷新
  刷新中 --> 有完整快照: 刷新成功覆盖快照与 fetchedAt
  刷新中 --> 有完整快照: 刷新失败保留旧快照并显示错误
  无快照 --> 部分快照: 读取旧 registry_nameserver_cache
  部分快照 --> 刷新中: 用户手动刷新
  部分快照 --> 部分快照: 列表读取不自动刷新
  有完整快照 --> [*]
```

### 错误、恢复与回滚

- 自动补齐请求失败、列表接口失败或单域名失败不影响列表展示；缺失项保持现有 API 值或 `—`，不阻断行操作；失败结果不写入成功快照。
- 注册局超时、限流、拒绝、无服务、空响应与无法解析一律不判定为未注册；只有 `WhoisService` 明确返回 `not_registered` 才显示未注册警告。
- 刷新失败保留旧快照、旧查询时间与旧对比，错误只在当前详情展示；重新打开详情仍显示旧快照，等待用户再次手动刷新。
- 并发：批量接口最多 200 个 ID、外部查询并发 2、同域名 in-flight 去重；列表自动请求按查询状态与 ID 集合去重；详情失效响应用请求序号丢弃。
- 迁移只新增 `registry_domain_cache`；不改 `domains`、`registry_nameserver_cache` 或其他表。应用到真实实例前按 runbook 备份数据库与 `master.key`；回滚代码后旧表与非破坏性新增表均可保留。
- 外部失败只影响注册局参考层，不影响本地域名同步、统计、筛选、导出、NS 写入与回读结果；不执行真实 NS 写入。

### 关键决策与替代方案

- 采用独立快照缓存而非回写 `domains`：保持注册商 API 是唯一主数据源，避免注册局延迟/未注册结果污染统计、导出与写入回读语义；代价是界面需要同时呈现两套来源。
- 采用长期缓存、手动刷新而非 TTL 自动刷新：符合用户确认的“直到手动刷新”；避免列表页重复访问注册局造成限流与超时；代价是数据可能滞后，通过来源、时间与“可能有延迟”说明管理预期。
- 自动补齐只作用于当前页兜底对象且无快照时触发：覆盖 API 不可用和字段缺失的主要痛点，不进行整库预取；代价是健康且字段完整的域名不会自动补对比数据，需要用户在详情手动查询。
- 旧名称服务器缓存按部分快照保留读取、不自动升级：保持既有“已有缓存不自动刷新”承诺并降低一次性外部请求；代价是这些域名需要手动刷新才能得到完整字段对比。
- 长期快照不保存 `raw` 原始响应：沿用既有查询历史的隐私与体积边界；用户手动查询时仍可在完整结果中看到原始响应，重启后以归一化公开字段与查询尝试路径为准。
- 列表兜底仅限到期、名称服务器、转移锁：这三个字段与注册局公开数据语义一致且现有列可直接替换展示；域名状态、自动续费、隐私与注册商归属存在语义差异或注册局不提供，只在详情对比/参考区展示。
- 自动补齐不提供暂停/取消/停止：它是页面作用域的短时只读补齐，有并发 2、上限 200、冷却与手动刷新兜底；实现更简单且不引入任务状态机；如果未来需要批量核对大量域名，应复用注册局查询工具页的任务能力，而不是扩展列表自动补齐。

### 验证计划

- 共享与纯逻辑测试：兜底对象判定覆盖账号错误/认证失败、到期缺失、NS 未知/空、锁未知与完整健康域名；列表兜底字段模型覆盖优先顺序、空值/未注册/部分快照；对比模型覆盖 UTC 日期一致/差异、名称服务器集合忽略顺序/大小写、缺失、未注册、不可比较；契约 schema 验证。
- 服务端测试（fixture 注入 `WhoisService`，不访问外网）：列表/详情只读新表与旧表回退且不调用查询；批量接口校验、仅处理兜底对象、已有快照不查询、并发 ≤2、同域名去重、确定性结果落库且不含 `raw`、失败不覆盖旧快照、冷却生效、手动刷新绕过冷却、逐项错误 200、写入失败不 5xx；重启/新服务实例仍命中长期快照；`POST /domains/:id/whois` 全域名写入快照与失败记录；旧表与既有表无变更。
- 前端单元测试：列表兜底显示与 `title`/可访问文案（三种列）；当前页自动补齐 ID 选择、请求去重、合并列表与已选缓存；详情初始化快照、无快照自动查询条件、对比状态与汇总、刷新保留旧值/失败保留旧值、部分快照提示、切换忽略旧响应。
- 自动化命令：`pnpm check`、`pnpm build`（含首屏预算）、`pnpm openapi:generate` 后契约测试；记录新表迁移与旧缓存回退测试结果。
- 实际入口走查（保持原运行模式与端口，使用最新构建）：
  - 备份数据库与 `master.key` 后重启加载迁移；验证 `GET /domains` 无外部查询、当前页仅兜底对象触发一次批量补齐并浅色显示到期/NS/锁兜底；健康且字段完整域名不变；刷新页面不重复请求已缓存域名。
  - 打开有快照详情不自动 `/whois`，展示对比与完整公开字段；打开无快照兜底对象详情自动查询一次；打开健康完整域名详情不自动查询、手动查询后可对比；点击刷新发送 `refresh:true`，刷新中保留旧值，模拟失败保留旧值与时间，恢复后更新快照与列表兜底。
  - 校验 1280 与 390 视口无横向溢出、长值省略与 `title`/`sr-only` 可访问、键盘操作、控制台与服务端日志无异常及敏感信息；不执行真实 NS 写入；证据放仓库外并按 SPEC 回写 RTM。

### 预计涉及文件

- 共享契约：`packages/shared/src/schemas.ts`、`packages/shared/src/domains.ts`、新增 `packages/shared/src/registry-domain.ts`（及测试）、`packages/shared/src/index.ts`。
- 服务端：`apps/server/src/db/schema.ts`、新增 `apps/server/drizzle/0013_registry_domain_cache.sql`、新增或重构 `apps/server/src/domains/registry-domain.ts`、`apps/server/src/routes/domains.ts`、`apps/server/src/routes/whois.ts`、`apps/server/src/app.ts`、对应服务端测试；既有 `apps/server/src/domains/registry-nameservers.ts` 由新服务替代或收敛。
- 前端：`apps/web/src/components/DomainTable.tsx`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/components/DomainDrawer.tsx`、`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/lib/registry-ns.ts`（或新 `registry-domain.ts`）、`apps/web/src/lib/table-prefs.ts`、`apps/web/src/styles.css` 最小增量、前端测试。
- 文档与契约（实现阶段同步）：`DESIGN.md`、`README.md`、`docs/architecture.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/design/registry-ns-reference.md`、`docs/design/domain-list-registry-nameservers.md`、`docs/design/whois-lookup.md`、`docs/specs/README.md`。
