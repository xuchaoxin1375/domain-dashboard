# 域名去重统计与重复域名 KPI 设计

- 状态：Implemented（2026-12-26 用户确认范围、口径与提醒方案；实现、自动化、隔离实例与生产同模式入口核验通过，用户验收通过并提交）
- 日期：2026-12-26
- 关联：[SPEC-0046](../specs/0046-domain-dedup-stats.md)、[域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md)、[域名分类与默认总数口径](domain-buckets.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

`domains` 表按 `(account_id, name)` 唯一，同一个规范化域名可以同时存在于多个账号下：域名在账号之间转移后，旧账号在下一次成功同步前仍保留旧记录；旧账号认证失败或尚未重新同步时，旧记录可能长期存在。当前 `GET /api/v1/stats/summary` 的 `total`、状态/到期/注册商/账号/TLD 分布以及 `buckets` 都按账号域名记录计数，同一域名出现在两个账号时会被统计两次，概览、侧栏域名徽标、域名分类计数和账号页摘要都会偏高。

2026-12-26 本地只读核对：`data/domain-dashboard.sqlite` 共 52 个账号、2,084 条账号域名记录，按 `lower(trim(name))` 去重后仍为 2,084，当前没有重复；实现与测试需用合成重复数据验证，不能把当前 0 重复当作无需去重的依据。

## 目标与用户确认范围

- 目标：现有域名统计 KPI 统一改为按唯一域名去重后的结果；新增“重复域名数”KPI 用于识别跨账号重复，并在发现重复时提醒用户更新相关账号，避免域名迁移后旧账号记录长期残留。
- 用户确认方向：
  - 落点采用“统一到现有 KPI”：概览、侧栏域名徽标、域名分类计数、到期/注册商/域名状态等分布改为唯一域名口径。
  - 重复域名代表记录采用“活跃账号 + 最新同步优先”。
  - 范围收口为最小范围：只新增“重复域名数”一个 KPI；不改域名列表展示、筛选、导出与明细页，不新增冗余记录数、重复率、冲突域名数或独立明细页。
  - 提醒采用“概览与账号页共用提示条 + 一键同步”：`duplicateDomains > 0` 时两页显示持久内联警告提示条，可手动关闭，重复数量或涉及账号变化时重新出现；提示条识别并列出涉及重复域名的账号，点击按钮打开现有同步范围弹层并仅默认预选这些相关 live 账号，不自动开始同步，用户仍可调整范围后提交。
  - 统计接口补充返回涉及重复域名的账号 ID，用于提示条定位和预选同步范围；不新增账号是否“陈旧”的推断字段。

## 非目标

- 不修改 `domains`、`provider_accounts` 表结构，不新增唯一约束或数据库迁移；跨账号同名记录仍保留。
- 不修改 `/api/v1/domains`、`/api/v1/domains/facets`、`/api/v1/export/domains.*`、`/api/v1/domains/match`、NS 候选/预览/批次的过滤与记录口径。
- 不改变账号表各账号的 `domainCount`（账号确实各自持有一条本地域名记录）与账号页下钻。
- 不改概览“需要关注”列表与 `/domains?attention=1` 查询；它属于账号域名记录列表，不是本次 KPI。
- 不改变同步、跳过规则、认证失败判定、默认忽略认证失败账号设置、导出列、文件名、权限或运行模式。
- 不新增重复域名明细页、重复标记、仅看重复筛选或重复域名导出；提示条不自动执行同步、不修改账号配置、不推断某条记录一定陈旧，只提醒并预选涉及账号到现有同步范围弹层。

## 口径定义

### 去重键

- 去重键 `k = trim(name).toLowerCase()`，在 SQLite 语义下等价于 `lower(trim(name))`；仅做首尾空白清理与 ASCII 小写归一，不调用 `normalizeDomainName`（它会剥离 `www.`、URL 片段，可能把不同真实域名误合并）。
- 同账号内已有 `(account_id, name)` 唯一约束，因此一个去重键下出现 ≥2 条记录必然分布在 ≥2 个账号；测试需覆盖大小写与首尾空白差异。

### 唯一域名代表记录

对同一个去重键下的多条账号域名记录，按以下优先级从高到低选择唯一代表记录：

| 优先级 | 规则 | 说明 |
| ---: | --- | --- |
| 1 | 非认证失败账号优先于认证失败账号 | `accountBlocked = account.status = 'error' AND lastErrorCode = 'PROVIDER_AUTH'`；与“忽略认证失败账号”设置无关，始终优先非认证失败账号 |
| 2 | 账号连接状态 `connected` → `error` → `unknown` | 同样非认证失败时，连接正常账号优先于其他错误与未检查账号 |
| 3 | 域名 `lastSyncedAt` 较新优先 | 同一账号质量层级内取最近同步的记录 |
| 4 | 账号标签 `localeCompare("zh-CN", { numeric: true, sensitivity: "base" })` 较小优先 | 同标签时继续按账号 ID 字典序较小优先 |
| 5 | 域名记录 ID 字典序较小优先 | 最终稳定兜底，保证结果与查询顺序无关 |

- 代表记录一旦选出，其 `statusNorm`、`expiresAt`、`provider`、`tld`、`autoRenew`、`locked`、`privacy`、`flagsJson`、`lastSyncedAt`、`accountId` 与所属账号都参与唯一域名的分布统计。
- 重复记录不会被删除或改写；只在统计计算时合并。
- 设置 `domains.ignoreAuthFailedAccounts` 不参与代表记录排序，只决定默认口径范围与 `buckets.stopped` 范围，避免同一设置同时改变代表记录本身。

### 统计范围与字段

#### 过滤后的顶层统计

- 先对账号域名记录应用现有 `domainWhere`（搜索、列头多选、条件层、`attention`、`bucket` 与默认口径，遵循 `ignoreAuthFailedAccounts`），得到匹配记录集合。
- 在匹配记录集合内按去重键选择代表记录，得到唯一域名集合；顶层字段均基于该唯一域名集合计算：
  - `total`：唯一域名数。
  - `active`、`expiring7`、`expiring14`、`expiring30`、`expired`、`grace`、`redemption`、`suspended`、`pendingVerification`、`transferring`、`unknown`：按代表记录的状态与到期时间统计。
  - `autoRenewOff`、`lockOff`、`privacyOff`：按代表记录的属性与现有已知性规则统计。
  - `byProvider`、`byAccount`、`byTld`：按代表记录归属统计；三者各自求和等于 `total`，`byAccount` 仍列出全部账号并允许 0。
  - `expiringBuckets`：按代表记录 `expiresAt` 与状态分组，求和等于 `total`。
  - `latestSyncedAt`：取匹配原始记录（去重前）的最大 `lastSyncedAt`，保留最近同步时间语义，不因代表记录合并丢失较新的同步时间。
- 对显式指定 `bucket=account_blocked` 或 `accountId=A` 的统计请求，去重在过滤后的匹配记录内进行：该范围内只包含认证失败账号记录时，代表记录取其中的最新/稳定记录；只包含账号 A 的记录时，统计账号 A 的唯一域名，不因代表记录落在其他账号而被排除。

#### 全库 `buckets`

- `buckets` 保持“始终全库口径、不随请求筛选与 `bucket` 变化”，计算基于全库账号域名记录按去重键选出的全局唯一域名代表记录：
  - `buckets.total`：全库唯一域名数。
  - `buckets.active`：全局代表记录为非认证失败账号的唯一域名数（等价于至少存在于一个非认证失败账号下的唯一域名数）。
  - `buckets.accountBlocked`：全局代表记录为认证失败账号的唯一域名数（等价于只出现在认证失败账号下的唯一域名数）。
  - 恒等式：`buckets.active + buckets.accountBlocked = buckets.total`。
  - `buckets.stopped`：全局代表记录 `statusNorm = "suspended"` 的唯一域名数；`ignoreAuthFailedAccounts` 开启时只统计代表记录非认证失败账号的域名，关闭时统计全部唯一域名（与既有“当前默认口径内”语义一致）。

#### 新增 `duplicateDomains` 与 `duplicateAccountIds`

- `StatsSummary` 新增顶层字段 `duplicateDomains: number`，为非负整数。
- 定义：全库按去重键分组后有 ≥2 条账号域名记录的唯一域名数量；始终全库口径，不随查询筛选、`bucket` 或 `ignoreAuthFailedAccounts` 设置变化，与 `buckets` 一样作为全局 KPI。
- `StatsSummary` 新增顶层字段 `duplicateAccountIds: string[]`：至少拥有一条属于重复域名分组（全库记录数 ≥2）的本地记录的账号 ID 列表；按账号 ID 字典序升序、去重；同样为全库口径，不随查询筛选、`bucket` 或忽略设置变化。Mock 与认证失败账号若拥有重复记录也包含在列表中，由前端区分 live/认证失败状态。
- 当前只新增以上两个字段，不新增冗余记录数、重复率、冲突域名数或专门的陈旧账号标记。
- `StatsSummary` 其他字段名、类型与语义不变。

#### 保持记录口径的入口

- `/api/v1/domains` 列表、`total` 分页总数、`/api/v1/domains/facets`、域名导出、域名匹配、NS 候选与批次仍按账号域名记录计算；同一域名多账号时仍可各自展示、筛选、导出与操作。
- 账号表各账号 `domainCount` 仍为账号自己的记录数。
- 概览“需要关注”列表、`/domains?attention=1` 与相关计数仍为记录口径。

```mermaid
flowchart TB
  DB["domains × provider_accounts<br/>账号域名记录"] --> F["现有 domainWhere<br/>搜索/筛选/条件/attention/bucket/默认口径"]
  DB --> G["全库去重键 lower(trim(name))<br/>按代表规则选记录"]
  F --> M["匹配记录集合"] --> D["匹配集内去重<br/>代表规则"] --> S["StatsSummary 顶层<br/>total/状态/到期/分布/latestSyncedAt"]
  G --> B["buckets 全库唯一域名<br/>active/accountBlocked/stopped/total"]
  G --> DUP["duplicateDomains + duplicateAccountIds<br/>记录数 ≥2 的唯一域名数与涉及账号"]
  DB --> L["/domains 列表/facets/导出/NS<br/>保持账号域名记录口径"]
  DB --> A["账号表 domainCount<br/>保持各账号记录数"]
  DUP --> BAN["概览/账号页共用提示条<br/>列出涉及账号 + 可关闭"]
  BAN --> DLG["打开 SyncScopeDialog<br/>预选相关 live 账号，不自动同步"]
```

## 页面与交互

- 概览指标带由四格扩展为五格，继续复用 `DashboardPage.tsx` 的 `.stat-band` 与 `.stat-cell` 模板：
  - 前四格保持按钮与下钻路径不变，数值读取去重后的 `buckets`：活跃账号域名（唯一域名）、被停止解析（唯一域名）、账号认证失败（唯一域名）、全部域名（唯一域名）。
  - 第五格“重复域名”为静态指标（`div.stat-cell.stat-cell-static`，非按钮、无下钻箭头、无 hover/焦点假交互），数值读取 `stats.duplicateDomains`；带 `info` 图标、`title` 与 `sr-only` 说明“按唯一域名去重后，出现在 2 个及以上账号下的域名数量（全库口径，不随筛选变化）”。
  - 桌面指标带为 5 列等宽；`<=640px` 维持 2 列网格，第五格跨两列占满一行，页面不横向溢出。
- 概览页头说明补充“KPI 按唯一域名去重统计；重复域名以活跃账号与较新同步记录为代表”；到期分布与注册商分布副标题补充唯一域名去重口径，并继续说明是否忽略认证失败账号。
- 账号页摘要条沿用 `buckets`，标签增加“（去重）”：`活跃账号域名（去重）`、`账号认证失败（去重）`、`被停止解析（去重）`；账号表行内域名数与下钻保持原记录口径。
- 域名页分类下拉选项数量继续使用 `buckets`（去重口径），列表、分页、筛选、导出、明细页不改；为分类下拉补充 `title` 与 `sr-only` 说明“分类数量按唯一域名去重统计；下方列表仍按账号域名记录展示”，避免重复存在时误解数字差异。
- 需要关注卡片与列表不改；存在重复域名时其条数可能与概览 KPI 不同，属于列表记录口径预期差异，文档与测试明确记录。
- 概览页与账号页共用 `DuplicateDomainsBanner`（新增组件，位置在 `SyncRunPanel` 与 `PendingInitialSyncBanner` 同区；建议顺序为同步面板 → 重复域名提示 → 待同步提示）：
  - 仅当 `stats.duplicateDomains > 0` 时显示；采用持久内联警告样式，复用现有 `.pending-sync`/`.pending-sync-*` 布局类与 `.alert-warning` 令牌，不新增一次性 CSS；不自动消失。
  - 标题 `发现 N 个重复域名`；下一行列出涉及账号数量与账号标签（从 `accounts` 缓存映射 `duplicateAccountIds`，缺失时回退原始 ID；标签过长单行省略并保留完整 `title`）；说明“通常来自域名迁移后旧账号尚未同步；更新相关账号会重新拉取列表并清理已转出的旧记录”；若涉及账号中存在 `lastErrorCode = "PROVIDER_AUTH"` 的认证失败账号，明确提示需先检查其凭据或配置。
  - 操作按钮 `更新相关账号（N）`（N 为涉及的 live 账号数）打开现有 `SyncScopeDialog`，仅默认预选涉及的 live 账号；不自动开始同步，弹层内仍可调整选择、筛选、强制同步或取消。弹层复用 `SyncScopeDialog` 现有同步语义与跳过规则提示，不改变默认入口（无预选时仍默认全选全部 live 账号）。
  - 若涉及账号中没有 live 账号，按钮禁用并显示原因；同步任务运行中或正在启动时按钮禁用并显示可读原因（与 `PendingInitialSyncBanner` 一致）；弹层保存/取消关闭后焦点回到提示条按钮（若提示条因同步清理完成而消失则无需回焦）。
  - 可手动关闭提示条（可访问名“关闭重复域名提示”）；关闭仅隐藏当前重复数量与涉及账号组合，重复数量或 `duplicateAccountIds` 变化后重新显示，页面重新加载后若条件仍在也重新提示。
  - 新增 `SyncScopeDialog` 可选 prop `initialAccountIds?: readonly string[]`：首次打开且账号列表加载后，若传入的 ID 中存在 live 账号则将其去重集合作为初始选中；否则回退现有默认全选全部 live 账号。已有概览/账号页页头“选择同步范围…”入口不传该 prop，行为不变。

## 替代方案与取舍

- **物化唯一域名表或给 `domains` 加去重标记**：避免每次查询合并，但需要迁移并随账号转移/同步维护，超出最小范围，本次不采用。
- **数据库层 `GROUP BY name` 随机保留一行**：SQL 聚合无法稳定表达账号质量、同步时间与标签兜底规则，结果会随查询计划变化，不采用；使用显式代表记录比较规则，并补稳定性测试。
- **同时去重列表与导出**：用户明确本次不改列表展示、筛选、导出与明细页；保留记录口径可避免账号级操作与去重归属冲突，后续如需要重复域名下钻另立规格。
- **仅在前端统计层去重**：API、侧栏与导出消费者会拿到不同口径，且分页/筛选总数仍在服务端，不采用。
- **新增冗余记录数、重复率、冲突域名数**：用户收口只保留“重复域名数”一个新增 KPI，其余记为已知未纳入项，不在本次实现。

## 质量、失败与回滚

- 数据规模与性能：当前本地 52 账号、2,084 条记录；单次 `GET /stats/summary` 读取匹配记录与全库记录各一次并在内存中做 O(n) 哈希分组与少量比较，不新增索引或迁移；测试在现有规模与合成重复集上验证结果与响应时间不显著退化。
- 无写路径：统计只读；数据缺失、无记录或账号为空时各计数为 0；无认证/权限/CSRF 变化。
- 失败与回滚：回滚 `StatsSummary` 新增字段、`getStats`/`countDomainBuckets` 去重逻辑、前端指标带与文案即可恢复原记录口径；无数据库变更，保留的旧客户端不受新字段影响；新前端回滚时需与后端一同回退或容忍字段缺失。
- 已知边界：`buckets`、`duplicateDomains`、`duplicateAccountIds` 是全库口径，顶层统计受查询筛选影响；域名页分类数（去重）与列表/分页总数（记录）在存在重复时可能不同，页面与文档需明确说明；提示条不判断哪条记录一定陈旧，认证失败账号只在提示条文案中提醒检查配置，实际清理取决于后续成功同步。

## 验证计划

- 共享/服务端单测：去重键大小写/空白归一；代表记录优先级（非认证失败优先于更新同步的认证失败记录、已连接优先、最近同步优先、标签/ID 稳定兜底）；顶层状态/到期/注册商/账号/TLD/`expiringBuckets`/`latestSyncedAt` 去重；`buckets` 全库去重与忽略设置切换、`active + accountBlocked = total`；`duplicateDomains` 与 `duplicateAccountIds` 不受筛选、`bucket`、忽略设置影响且账号 ID 去重排序；`/domains` 列表、facets、导出、`accountId` 下钻与账号 `domainCount` 保持记录口径；`statsSummarySchema` 与 OpenAPI 契约同步。
- 前端与构建：`pnpm typecheck`、`pnpm test`、`pnpm build`（首屏预算）；新增/更新测试覆盖 `StatsSummary` 契约与统计查询；如抽纯函数则补辅助单测。
- 隔离实例浏览器走查：注入跨账号重复（同为活跃账号、活跃+认证失败、大小写差异、停止解析冲突）、无重复与空结果数据；核对概览五格 KPI（含重复域名）、侧栏徽标、到期/注册商分布、账号页摘要标签与数值、域名页分类下拉计数与 `title`/无障碍说明；两页提示条在重复时显示、列出涉及账号、认证失败提示、手动关闭当前组合、条件变化后重现；点击“更新相关账号（N）”打开同步范围弹层且仅预选相关 live 账号，调整/取消不触发同步，确认时最终请求体 `accountIds` 与所选账号一致（不调用真实注册商 API，使用隔离实例/拦截提交）；无重复时提示条不显示；1280 与 390/320 无溢出、静态 KPI 不呈现按钮/焦点/hover 假交互；控制台与服务端日志无异常；截图与接口断言存仓库外证据目录。
- 实际入口：按原运行模式重启 `http://127.0.0.1:8765/` 加载新构建后复核 `status --json`、健康接口、页面渲染与控制台；密码模式下如需登录由用户完成，不改变运行模式或数据口径设置。
