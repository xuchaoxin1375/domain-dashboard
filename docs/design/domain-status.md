# 域名状态判定与显示规则

- 状态：Accepted（2026-12-15 用户确认：将域名状态与账号状态拆分为两个独立维度；账号认证失败时，原标准状态 `active` 的域名在“域名状态”列改显中性灰「数据过期」，并新增独立“账号状态”列。同日统一术语：分类「所属账号被封」改名「账号认证失败」，标准状态「停用」统一为「被停止解析」，筛选器区分「标准状态」与「到期时间」；同日默认分类口径更新为“活跃账号”，详见 [域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md)）
- 关联：[域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md)、[域名分类与默认总数口径(历史)](domain-buckets.md)、[API 契约](api-contract.md)、[架构设计](../architecture.md)、[设计令牌与组件规则](../../DESIGN.md)

## 目标与非目标

目标：

- 写清域名状态徽标的判定依据：标准状态来自哪里、各注册商字段如何映射、账号认证失败时为何显示「数据过期」，以及账号状态如何独立判断和展示。
- 明确区分界面上的五个概念：域名分类（`bucket`）、标准状态（`statusNorm`）、域名状态显示（状态徽标）、账号状态（独立列/徽标）与到期时间（`expiry`），避免同名不同义。
- 所属账号认证失败后，域名数据停留在上一次成功同步；原标准状态为 `active`（「正常」）的域名不能再显示绿色「正常」，在“域名状态”列改显中性灰「数据过期」；“账号状态”列独立显示认证失败。
- 在域名表“域名状态”表头提供 info 按钮，用户可打开弹窗查看同一套判断标准；表格、窄屏卡片、详情抽屉、概览需要关注、NS 候选与预览保持一致的显示规则。

非目标：

- 不新增实时 DNS 解析探测，也不在打开页面时调用注册商 API。
- 不修改同步、账号认证修复、分类统计或名称服务器写入行为。
- 不改变标准状态判定、筛选与排序语义：筛选、排序仍按 `statusNorm` 执行；「数据过期」只是展示提示，不写入 `statusNorm`。
- 不新增数据库字段或迁移；接口以增量字段返回账号状态（`DomainSummary.accountStatus`、`NameserverPreviewItem.accountStatus/accountBlocked`），CSV 列保持不变。

## 数据来源与基本概念

- 域名标准状态（`statusNorm`）在同步时由对应注册商适配器根据原始字段归一化后写入 SQLite；注册商原始状态保存在 `statusRaw`（OpenProvider 为原始 `status`，Spaceship 为 `lifecycleStatus`，Hostinger 为详情或列表的 `status`）。
- 状态与到期时间来自最近一次成功同步，不会因为打开列表、抽屉或切换筛选而重新请求注册商。
- 同步失败时保留该账号上一次成功同步的域名数据；账号状态置为 `error`，并记录 `lastErrorCode` 与 `lastErrorMessage`。
- `accountBlocked`（账号认证失败）是派生布尔值：所属账号 `status = 'error'` 且 `lastErrorCode = 'PROVIDER_AUTH'`（连接测试或同步返回 401/403 认证失败）。该派生不落库，账号修复或成功同步后自动变为 `false`。
- `accountStatus` 来自所属账号的连接状态 `provider_accounts.status`，枚举为 `connected` / `error` / `unknown`；域名列表、详情与 NS 预览项都返回该字段，用于独立展示账号状态。
- `stopped`（被停止解析）是另一维度：`statusNorm = 'suspended'`，与 `accountBlocked` 正交；认证失败账号内的 `suspended` 域名同时属于两个标记。默认统计口径与分类范围见 [域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md)：默认“活跃账号”只排除认证失败账号，不再按域名状态排除。

## 界面状态口径与术语

| 概念 | 使用位置 | 依据 | 说明 |
|---|---|---|---|
| 域名分类 | 工具栏分类下拉、概览指标带、账号页摘要 | `bucket` | `活跃账号` / `账号认证失败` / `被停止解析` / `全部域名`；“活跃账号”是非认证失败账号的全部域名(含被停止解析等所有状态)，默认口径由设置“忽略认证失败账号”决定(开启为活跃账号，关闭为全部域名)；“账号认证失败”是认证失败账号的全部域名(含其中被停止解析的域名)，始终可显式查看 |
| 标准状态 | 筛选器“标准状态”、排序、API 与 CSV 的 `status` | `statusNorm` | 注册商返回字段归一化后的 10 个枚举；筛选与排序只按标准状态，不按显示提示或账号状态 |
| 域名状态显示 | 域名表“域名状态”列、详情抽屉、概览需要关注、NS 候选与计划预览的域名状态 | `resolveDomainDisplayStatus(statusNorm, accountBlocked)` | 标准状态叠加数据过期提示：仅 `active` 且账号认证失败时显示中性灰“数据过期”，其余保留标准状态文案 |
| 账号状态 | 域名表独立“账号状态”列、窄屏卡片与抽屉徽标、概览需要关注、NS 候选与计划预览的账号状态 | `accountStatus` + `accountBlocked` | `正常` / `认证失败` / `需要处理` / `未检查`，独立于域名状态 |
| 到期时间 | 筛选器“到期时间” | `expiry` | 已过期 / 7 天内 / 14 天内 / 30 天内；宽限期、赎回期由“标准状态”筛选承担，界面不重复提供 |

示例：

- `active` 且账号正常：标准状态“正常”，域名状态徽标“正常”，账号状态“正常”，属于默认分类“活跃账号”。
- `active` 且账号认证失败：标准状态“正常”，域名状态徽标“数据过期”，账号状态“认证失败”，属于分类“账号认证失败”，不属于分类“活跃账号”。
- `suspended` 且账号认证失败：标准状态与域名状态徽标均为“被停止解析”，账号状态“认证失败”，属于分类“账号认证失败”；忽略设置开启时不属于默认口径与“被停止解析”分类，可通过“账号认证失败”或“全部域名”查看(关闭忽略后“被停止解析”也包含)。
- `suspended` 且账号正常：标准状态与域名状态徽标均为“被停止解析”，账号状态“正常”；属于默认分类“活跃账号”与“被停止解析”分类，计入活跃账号总数。
- `active` 且账号为其他错误(`error` 且非 `PROVIDER_AUTH`)：标准状态与域名状态徽标为“正常”，账号状态“需要处理”；属于分类“活跃账号”。
- 在“全部域名”分类下筛选标准状态“正常”，结果会同时出现绿色“正常”和灰色“数据过期”徽标；这是筛选维度(标准状态)与域名状态显示(叠加数据过期提示)不同造成的预期结果，账号状态列同时给出风险来源。

## 标准状态判定

标准状态由注册商适配器按固定优先级判定；命中前面的条件后不再继续判断。

| 标准状态 | 标准状态文案 | 通用判定依据 |
|---|---|---|
| `active` | 正常 | 未命中任何异常条件，且到期时间在 30 天之后 |
| `expiring` | 即将到期 | 未命中异常条件，且到期时间在 30 天内（尚未过期） |
| `expired` | 已过期 | 已超过到期时间，或注册商直接返回过期状态 |
| `grace` | 宽限期 | 注册商处于宽限期/恢复期/soft quarantine |
| `redemption` | 赎回期 | 注册商处于赎回期/硬隔离/可赎回窗口 |
| `pending_delete` | 待删除 | 注册商返回待删除 |
| `suspended` | 被停止解析 | 注册商返回停用、hold 或 suspensions，对应分类“被停止解析” |
| `pending_verification` | 待验证 | 等待验证，或注册/处理请求尚未完成 |
| `transferring` | 转移中 | 转移进行中或已排期 |
| `unknown` | 未知 | 状态无法识别，或缺少有效到期时间；不会强行归为正常 |

30 天窗口按同步时刻计算（`EXPIRING_WINDOW_MS = 30 × 24 × 60 × 60 × 1000`）；判定使用当前同步时间 `now`，不是页面打开时间。

### Spaceship 字段映射

判定顺序：

- `suspensions` 非空，或 `eppStatuses` 含 `clientHold` / `serverHold` → `suspended`
- `eppStatuses` 含 `pendingDelete` → `pending_delete`
- `eppStatuses` 含 `pendingTransfer` → `transferring`
- `lifecycleStatus = redemption` → `redemption`
- `lifecycleStatus = grace1` 或 `grace2` → `grace`
- `verificationStatus = verification` 或 `failed` → `pending_verification`
- `lifecycleStatus = registered`：
  - 缺少或无法解析 `expirationDate` → `unknown`
  - `expirationDate` 已过 → `expired`
  - `expirationDate` 在 30 天内 → `expiring`
  - 其他 → `active`
- 其他 → `unknown`

### Hostinger 字段映射

状态取详情 `detail.status`，详情缺失时取列表 `item.status`；到期时间取 `detail.expires_at ?? item.expires_at`。

- `active`：有效到期时间已过 → `expired`；30 天内 → `expiring`；更远 → `active`；缺少或无效到期时间 → `unknown`
- `pending_verification` / `pending_setup` → `pending_verification`
- `expired` → `expired`
- `suspended` / `deleted` → `suspended`
- `pending_delete` → `pending_delete`
- `restoring` → `grace`
- `transferring` → `transferring`
- 其他（如 `requested` / `failed` / 未知）→ `unknown`

### OpenProvider 字段映射

判定顺序：

- `is_client_hold_enabled = true` → `suspended`
- `status = RRQ` → `redemption`
- `restorable_until` 有效 → `redemption`
- `hard_quarantine_expiry_date` 有效 → `redemption`
- `soft_quarantine_expiry_date` 有效 → `grace`
- `status = ACT`：以 `renewal_date` 优先、其次 `expiration_date` 计算到期：
  - 日期缺失或无效 → `unknown`
  - 已过 → `expired`
  - 30 天内 → `expiring`
  - 其他 → `active`
- `status = REQ`：`type = TRANSFER` → `transferring`；否则 → `pending_verification`
- `status = SCH` → `transferring`
- `status = DEL` → `pending_delete`
- `status = PEN` 或 `PRE` → `pending_verification`
- 其他 → `unknown`

## 数据过期显示规则

域名状态显示由共享函数 `resolveDomainDisplayStatus(statusNorm, accountBlocked)` 派生：

| 条件 | 域名状态显示 | 视觉 | 说明 |
|---|---|---|---|
| `accountBlocked = true` 且 `statusNorm = active` | 数据过期（`data_stale`） | 中性灰徽标 + 虚线边框 | 悬停提示：所属账号认证失败，域名状态停留在上次成功同步的数据，可能已过期 |
| 其他情况（含 `accountBlocked = true` 但状态为 `suspended` / `grace` / `redemption` 等） | 原标准状态 | 沿用原状态色 | 不覆盖标准状态 |

```mermaid
flowchart TD
  D["域名记录"] --> Q{"accountBlocked = true 且 statusNorm = active?"}
  Q -- 是 --> B["域名状态列显示中性灰徽标「数据过期」"]
  Q -- 否 --> S["域名状态列显示标准状态（正常/即将到期/被停止解析/宽限/赎回/...）"]
  D --> A["账号状态列独立显示：正常 / 认证失败 / 需要处理 / 未检查"]
```

为什么只覆盖 `active`：

- `active` 是唯一的「正常」标准状态文案；认证失败账号下它来自旧同步数据，直接显示绿色「正常」会让用户误以为域名当前可用。
- `suspended`、`expired`、`grace`、`redemption` 等本身已是异常信号，保留各自标准状态能继续区分“被停止解析”等子集，也避免把 37 个 `suspended` 域名统一淹没在“数据过期”里。
- 「数据过期」使用中性灰而不是红色异常色，不再与“所属账号被封”这种账号风险混在同一个徽标里；账号风险由“账号状态”列单独表达。
- 类型上 `DomainDisplayStatus = NormalizedStatus | "data_stale"`；API 返回的 `statusNorm` 不变。

边界：

- 账号修复（更新凭据、连接测试成功、同步成功）后 `lastErrorCode` 清空，`accountBlocked` 变为 `false`，原本 `active` 的域名自动恢复显示绿色「正常」，账号状态恢复「正常」。
- 再次认证失败时自动改回「数据过期」与账号状态「认证失败」。
- 认证失败账号下除 `active` 与 `suspended` 外的 `expired`、`grace`、`redemption`、`pending_delete`、`expiring`、`pending_verification`、`transferring`、`unknown` 继续显示各自标准状态。
- 标准状态筛选（如筛选 `active`）与排序仍按底层 `statusNorm`；在「全部域名」或「账号认证失败」分类下筛选 `active` 可能同时出现绿色「正常」与灰色「数据过期」徽标，这是筛选维度（标准状态）与显示维度（数据过期提示）不同造成的。
- 筛选器「标准状态」的“正常”仍包含显示为“数据过期”的域名；这一点在筛选器字段说明、状态帮助弹窗与本文档中明确写出。

## 账号状态显示规则

账号状态由共享函数 `resolveDomainAccountDisplayStatus(accountStatus, accountBlocked)` 派生，展示在独立的“账号状态”列/徽标中：

| 条件 | 界面文案 | 视觉 | 说明 |
|---|---|---|---|
| `accountBlocked = true` | 认证失败 | 红色徽标 | 所属账号 `status=error` 且 `lastErrorCode=PROVIDER_AUTH` |
| `accountBlocked = false` 且 `accountStatus = error` | 需要处理 | 橙色徽标 | 所属账号连接或同步异常，但不是认证失败错误码 |
| `accountBlocked = false` 且 `accountStatus = unknown` | 未检查 | 灰色徽标 | 所属账号尚未检查连接状态 |
| `accountBlocked = false` 且 `accountStatus = connected` | 正常 | 绿色徽标 | 所属账号连接正常 |

账号状态与域名状态相互独立：域名状态回答“域名上次同步的状态是什么、是否可能过期”，账号状态回答“所属账号连接是否正常”。账号认证失败是账号维度的风险，会同时导致其下 `active` 域名显示“数据过期”，但两个徽标分别展示、不合并。

## 界面与接口

界面展示位置：

- 域名表桌面表格：固定列依次为域名、域名状态（可排序，表头旁 info 按钮）、账号状态（独立列）、到期、注册商；卡片视图在卡片标题下方并排展示域名状态与账号状态两个徽标，并保留“查看判断标准”入口（工具栏“更多操作”弹窗的“查看判断标准”动作项，桌面与窄屏一致；选择后关闭弹窗并打开状态判断标准弹窗）。
- 域名详情抽屉：头部并排展示域名状态与账号状态；“账号”区块再次展示账号状态徽标与账号标签/模式。
- 概览「需要关注」列表：域名状态列显示域名状态徽标，账号单元格显示账号标签与账号状态徽标。
- NS 变更向导：候选域名表/窄屏紧凑列表、确认执行计划表均分别展示域名状态与账号状态；候选列表省略 `bucket` 使用默认口径(忽略开启时为活跃账号域名，认证失败账号域名不进入候选；关闭忽略时为全部域名)，已显式勾选的认证失败账号域名也会显示“数据过期”与“认证失败”。
- 域名表与 NS 候选表的“域名状态”表头放置 info 图标按钮（`aria-label="查看状态判断标准"`）。点击打开弹窗，展示数据过期提示、两个独立维度、标准状态判定摘要、域名分类与标准状态/显示状态区分、数据来源与窗口说明；弹窗支持关闭按钮、底部「知道了」、Esc 与遮罩关闭。
- 筛选面板字段为“注册商、账号、账号状态、标准状态、到期时间”；“账号状态”筛选项为正常 / 认证失败 / 需要处理 / 未检查（`accountDisplayStatus=normal|auth_failed|error|unknown`），按 `accountStatus` 与 `accountBlocked` 派生，与域名状态独立；“标准状态”下方说明“按注册商归一化后的标准状态筛选；账号认证失败且原状态为正常的域名，在‘域名状态’列显示为‘数据过期’。”；“到期时间”只保留已过期 / 7 天内 / 14 天内 / 30 天内选项，宽限期与赎回期由标准状态筛选承担。
- 默认分类“活跃账号”(或关闭忽略后的“全部域名”)与账号状态“认证失败”在排除认证失败账号的分类下取交集为空时，空态提示切换分类并提供“查看账号认证失败”按钮；筛选条件在 chip 行显示“账号状态：认证失败”等可移除 chip，并支持清除全部。

接口与导出：

- `GET /api/v1/domains` 新增查询参数 `accountDisplayStatus=normal|auth_failed|error|unknown`，与 `bucket`、`status` 等筛选按交集执行；`GET /api/v1/stats/summary` 与筛选导出共用同一查询契约；“仅看已选”客户端过滤同步支持该参数。
- `GET /api/v1/domains`、`GET /api/v1/domains/:id` 与 `POST /api/v1/domains/match` 返回的 `DomainSummary` 新增 `accountStatus`（`connected | error | unknown`），继续返回 `statusNorm` 与 `accountBlocked`；不返回派生显示字段，显示状态与账号状态徽标由界面实时计算。
- `POST /api/v1/nameservers/preview` / `plan` 的 `NameserverPreviewItem` 新增 `accountStatus` 与 `accountBlocked`，供计划预览展示两项状态。
- `GET /api/v1/export/domains.csv` 列保持不变：`status` 是标准状态，`account_blocked` 与 `stopped` 是布尔列；CSV 不写入“数据过期”提示文案。
- 筛选 `bucket=active` 只排除账号认证失败账号，包含其下所有域名状态；默认省略 `bucket` 时由设置 `domains.ignoreAuthFailedAccounts` 解析为 `active` 或 `all`；`bucket=account_blocked` 对应界面分类“账号认证失败”，始终可显式查看认证失败账号全部域名；`bucket=stopped` 的范围跟随默认口径(开启忽略时为非认证失败账号内的 `suspended`，关闭时为全部 `suspended`)。

## 替代方案与取舍

- 继续用单个组合徽标把认证失败账号的 `active` 改显「所属账号被封」：会和标准状态筛选错位，也无法让账号健康与域名状态分别扫视；改为“数据过期”中性提示 + 独立“账号状态”列。
- 把认证失败账号下所有域名统一显示「数据过期」或「所属账号被封」：会丢失被停止解析/宽限/赎回等状态信息，也削弱“被停止解析”子集识别，故只覆盖原 `active`。
- 把账号状态合入现有“账号”列或只追加小标记：不占新列但扫视不独立；用户选择新增独立“账号状态”列。
- 在 API 或数据库新增显示状态字段：需要契约变更与迁移，且账号认证状态变化后容易过期；派生函数在展示层实时计算更简单，故只增量返回原始/派生输入字段。
- 改成实时探测每个域名状态：需要大量外部请求、缓存与限流，且认证失败账号本身无法访问注册商，故不采用。

## 失败与回滚

- 纯展示层派生与接口增量字段，无数据库迁移；显示错误只影响界面徽标，不影响筛选、导出数据或同步。
- 回滚只需还原 `resolveDomainDisplayStatus` / `resolveDomainAccountDisplayStatus` 调用、账号状态列与相关样式/文案；数据库数据无需迁移。
- 账号认证失败时徽标提示数据依据为最近一次成功同步；不宣称状态实时可靠。

## 验证

- 共享包单元测试：`active + accountBlocked` 返回 `data_stale`；`active + 非认证失败` 返回 `active`；除 `active` 外的全部标准状态在账号认证失败时保持不变；显示文案包含「数据过期」「账号认证失败」「被停止解析」；账号状态映射覆盖正常/认证失败/需要处理/未检查。
- 服务端测试：`DomainSummary` 与 `NameserverPreviewItem` 返回 `accountStatus` / `accountBlocked`；认证失败账号与其下域名返回正确的组合，普通账号与其他错误账号分别返回 `connected` / `error`；`accountDisplayStatus` 对正常/认证失败/需要处理/未检查四类账号状态筛选结果正确，且与默认分类冲突时返回空集。
- 界面走查账号状态筛选：筛选面板字段为「注册商 / 账号 / 账号状态 / 标准状态 / 到期时间」，选项为全部账号状态 / 正常 / 认证失败 / 需要处理 / 未检查；默认正常分类选择认证失败后显示空态与「查看账号认证失败」按钮，点击后切到账号认证失败分类并保留筛选，808 行均为认证失败；chip 行显示可移除的账号状态与分类 chip；390 窄屏面板与筛选面板无横向溢出。
- 本地真实数据只读核对：认证失败账号下原标准状态为 `active` 的域名由原显示「正常」改为中性灰「数据过期」，37 个 `suspended` 域名继续显示「被停止解析」并显示账号状态「认证失败」；分类计数与导出数据不变；域名表 info 弹窗可打开并关闭。
- 生产构建后从 `http://127.0.0.1:8765/` 实际入口走查：工具栏分类下拉选项为「正常（696）/ 账号认证失败（808）/ 被停止解析（37）/ 全部域名（1,504）」且独立分类条已移除；默认正常分类行显示「正常 + 账号正常」，账号认证失败分类活跃域名显示「数据过期 + 认证失败」，被停止解析筛选显示「被停止解析 + 认证失败」；详情抽屉头部与账号区块、概览需要关注、NS 候选表/紧凑列表与计划预览均分别显示域名状态与账号状态；筛选面板字段为「注册商 / 账号 / 标准状态 / 到期时间」，说明文案与去重后的到期选项正确；从 `bucket=account_blocked&status=active&q=4x4` 打开按清单勾选，粘贴跨分类域名仍全库命中，应用后 URL 变为 `bucket=all&page=1`、分类/搜索/筛选清空并进入仅看已选，3 个命中域名分别显示「数据过期 + 认证失败」「正常 + 正常」「被停止解析 + 认证失败」；桌面 1280 工具栏单行、390 卡片与紧凑列表无横向溢出，控制台无错误。
- 2026-12-15 口径更新说明：上述验证记录中的 `normal` / “正常”分类与数量属于历史口径；新的默认分类为“活跃账号”，忽略设置、分类计数与最新走查结果见 [域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md)。
