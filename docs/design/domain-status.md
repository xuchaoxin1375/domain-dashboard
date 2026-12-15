# 域名状态判定与显示规则

- 状态：Accepted（2026-12-15 用户确认：所属账号被封时，原「正常」域名改显「所属账号被封」；状态表头提供 info 查看判断标准）
- 关联：[域名分类与默认总数口径](domain-buckets.md)、[API 契约](api-contract.md)、[架构设计](../architecture.md)、[设计令牌与组件规则](../../DESIGN.md)

## 目标与非目标

目标：

- 写清域名状态徽标的判定依据：标准状态来自哪里、各注册商字段如何映射，以及所属账号被封时的显示覆盖规则。
- 所属账号认证失败后，域名数据停留在上一次成功同步；原标准状态为 `active`（「正常」）的域名不能再显示绿色「正常」，改显红色「所属账号被封」。
- 在域名表「状态」表头提供 info 按钮，用户可打开弹窗查看同一套判断标准；表头、抽屉、概览需要关注、NS 候选与预览使用一致的显示规则。

非目标：

- 不新增实时 DNS 解析探测，也不在打开页面时调用注册商 API。
- 不修改同步、账号认证修复、分类统计或名称服务器写入行为。
- 不改变 API 字段与 CSV 列：接口仍返回域名标准状态 `statusNorm` 与账号标记 `accountBlocked`，显示覆盖只在界面派生。
- 不改变状态筛选与排序语义：筛选、排序仍按标准状态 `statusNorm` 执行。

## 数据来源与基本概念

- 域名标准状态（`statusNorm`）在同步时由对应注册商适配器根据原始字段归一化后写入 SQLite；注册商原始状态保存在 `statusRaw`（OpenProvider 为原始 `status`，Spaceship 为 `lifecycleStatus`，Hostinger 为详情或列表的 `status`）。
- 状态与到期时间来自最近一次成功同步，不会因为打开列表、抽屉或切换筛选而重新请求注册商。
- 同步失败时保留该账号上一次成功同步的域名数据；账号状态置为 `error`，并记录 `lastErrorCode` 与 `lastErrorMessage`。
- `accountBlocked`（所属账号被封）是派生布尔值：所属账号 `status = 'error'` 且 `lastErrorCode = 'PROVIDER_AUTH'`（连接测试或同步返回 401/403 认证失败）。该派生不落库，账号修复或成功同步后自动变为 `false`。
- `stopped`（被停止解析）是另一维度：`statusNorm = 'suspended'`，与 `accountBlocked` 正交；被封账号内的 `suspended` 域名同时属于两个标记。分类统计口径见 [域名分类与默认总数口径](domain-buckets.md)。

## 标准状态判定

标准状态由注册商适配器按固定优先级判定；命中前面的条件后不再继续判断。

| 标准状态 | 界面文案 | 通用判定依据 |
|---|---|---|
| `active` | 正常 | 未命中任何异常条件，且到期时间在 30 天之后 |
| `expiring` | 即将到期 | 未命中异常条件，且到期时间在 30 天内（尚未过期） |
| `expired` | 已过期 | 已超过到期时间，或注册商直接返回过期状态 |
| `grace` | 宽限期 | 注册商处于宽限期/恢复期/soft quarantine |
| `redemption` | 赎回期 | 注册商处于赎回期/硬隔离/可赎回窗口 |
| `pending_delete` | 待删除 | 注册商返回待删除 |
| `suspended` | 停用 | 注册商返回停用、hold 或 suspensions，对应分类“被停止解析” |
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

## 所属账号被封时的显示规则

界面显示状态由共享函数 `resolveDomainDisplayStatus(statusNorm, accountBlocked)` 派生：

| 条件 | 界面显示 | 视觉 |
|---|---|---|
| `accountBlocked = true` 且 `statusNorm = active` | 所属账号被封（`account_blocked`） | 红色徽标 |
| 其他情况（含 `accountBlocked = true` 但状态为 `suspended` / `grace` / `redemption` 等） | 原标准状态 | 沿用原状态色 |

```mermaid
flowchart TD
  D["域名记录"] --> Q{"accountBlocked = true 且 statusNorm = active?"}
  Q -- 是 --> B["显示红色徽标「所属账号被封」"]
  Q -- 否 --> S["显示标准状态（正常/即将到期/停用/宽限/赎回/...）"]
  B --> T["悬停提示：所属账号认证失败，状态依据为最近一次成功同步数据"]
```

为什么只覆盖 `active`：

- `active` 是唯一的「正常」文案；在被封账号下，它来自旧同步数据，直接显示绿色「正常」会让用户误以为域名当前可用，与账号已认证失败的事实冲突。
- `suspended`、`expired`、`grace`、`redemption` 等本身已是异常信号，保留各自状态能继续区分“被停止解析”等子集，也避免把 37 个 `suspended` 域名统一淹没在“所属账号被封”里。
- 类型上 `DomainDisplayStatus = NormalizedStatus | "account_blocked"`；API 返回的 `statusNorm` 不变。

边界：

- 账号修复（更新凭据、连接测试成功、同步成功）后 `lastErrorCode` 清空，`accountBlocked` 变为 `false`，原本 `active` 的域名自动恢复显示「正常」。
- 再次认证失败时自动改回「所属账号被封」。
- 被封账号下除 `active` 与 `suspended` 外的 `expired`、`grace`、`redemption`、`pending_delete`、`expiring`、`pending_verification`、`transferring`、`unknown` 继续显示各自标准状态。
- 状态筛选（如筛选 `active`）与排序仍按底层 `statusNorm`；在「全部域名」分类下筛选 `active` 可能同时出现「所属账号被封」与「正常」徽标，这是筛选维度（标准状态）与显示维度（叠加账号状态）不同造成的，判断标准以表头 info 弹窗与本文档为准。

## 界面与接口

界面展示位置：

- 域名表桌面表格与窄屏卡片：状态列使用组合徽标；原标准状态为 `active` 且所属账号被封时显示红色「所属账号被封」。
- 域名详情抽屉头部：与列表一致。
- 概览「需要关注」列表：若域名来自被封账号且原状态为 `active`（当前不进入需要关注筛选）或其他位置出现时保持一致；异常状态仍显示原状态。
- NS 变更向导：候选域名表/窄屏紧凑列表，以及确认执行计划表均按同一规则显示；候选默认仍只返回 `bucket=normal`，已显式勾选的被封账号域名也会显示正确徽标。
- 域名表与 NS 候选表的「状态」表头放置 info 图标按钮（`aria-label="查看状态判断标准"`）；窄屏域名卡片视图顶部提供“查看判断标准”文字按钮作为等价入口。点击打开弹窗，展示标准状态判定摘要、所属账号被封覆盖规则、数据来源与窗口说明；弹窗支持关闭按钮、底部「知道了」、Esc 与遮罩关闭。

接口与导出：

- `GET /api/v1/domains`、`GET /api/v1/domains/:id` 继续返回 `statusNorm` 与 `accountBlocked`，不新增派生显示字段。
- `GET /api/v1/export/domains.csv` 列保持不变：`status` 是标准状态，`account_blocked` 与 `stopped` 是布尔列；导出可据此区分被封账号旧数据。
- 筛选 `bucket=normal` 仍排除所属账号被封与被停止解析域名；`bucket=account_blocked` 包含被封账号全部域名。

## 替代方案与取舍

- 在 API 或数据库新增显示状态字段：需要契约变更与迁移，且账号认证状态变化后容易过期；派生函数在展示层实时计算更简单，故不采用。
- 把被封账号下所有域名统一显示「所属账号被封」：会丢失停用/宽限/赎回等状态信息，也削弱“被停止解析”子集识别，故只覆盖原 `active`。
- 在「正常」旁追加「所属账号被封」小标记：仍会显示「正常」字样，直接违背本需求，故不采用。
- 改成实时探测每个域名状态：需要大量外部请求、缓存与限流，且认证失败账号本身无法访问注册商，故不采用。

## 失败与回滚

- 纯展示层派生，无数据库迁移和接口变更；显示错误只影响界面徽标，不影响筛选、导出数据或同步。
- 回滚只需还原 `resolveDomainDisplayStatus` 调用、表头 info 按钮与相关样式/文案；接口与数据无需迁移。
- 账号认证失败时徽标提示数据依据为最近一次成功同步；不宣称状态实时可靠。

## 验证

- 共享包单元测试：`active + accountBlocked` 返回 `account_blocked`；`active + 非被封` 返回 `active`；除 `active` 外的全部标准状态在账号被封时保持不变；显示文案包含「所属账号被封」。
- 本地真实数据只读核对：CSNLIN 345 个与 WLL077 389 个 `active` 域名，共 734 个原显示「正常」的域名改为「所属账号被封」；37 个 `suspended` 域名继续显示「停用」；分类计数与导出数据不变；域名表状态表头 info 弹窗可打开并关闭。
- 生产构建后从 `http://127.0.0.1:8765/` 实际入口走查域名页「所属账号被封」分类、详情抽屉、概览与 NS 向导。
