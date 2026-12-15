# 域名分类与默认总数口径

- 状态：Accepted（2026-12-15 用户确认；同日修正“所属账号被封”完整性口径）
- 关联：[API 契约](api-contract.md)、[架构设计](../architecture.md)、[域名状态判定与显示规则](domain-status.md)
- 背景：面板默认显示 1,469 个域名，其中 808 个来自两个认证失败（`PROVIDER_AUTH`）的主力 Spaceship 账号，仍沿用旧同步数据；另有 37 个 `suspended` 域名原始原因均为 `abuse`，且全部位于这两个被封账号内。

## 目标与非目标

目标：

- 默认总数只统计“正常”分类，排除所属账号被封与被停止解析的域名。
- 完整呈现两个维度：“所属账号被封”统计认证失败账号的全部域名（808，含其中被停止解析的 37 个）；“被停止解析”按 `suspended` 单独统计（37，是账号被封域名的子集）；“正常”为既不属于被封账号也未被停止解析的域名（661）。
- 概览、域名列表/筛选/导出、账号页摘要采用同一口径，并保留查看全部域名与导出全部域名的能力。

非目标：

- 不新增实时 DNS 解析探测；分类只基于本地已同步的账号与域名状态。
- 不把 `redemption`、`grace`、`expired` 并入“被停止解析”；它们继续通过现有状态与到期字段展示。
- 不改变同步、账号认证修复或名称服务器写入行为。

## 分类口径

域名记录派生两个正交布尔标记，不新增数据库字段或迁移：

| 维度 | 判定 | 当前数量 |
|---|---|---:|
| `accountBlocked` 所属账号被封 | 所属账号 `status = 'error'` 同时 `last_error_code = 'PROVIDER_AUTH'` | 808 |
| `stopped` 被停止解析 | `domains.status_norm = 'suspended'`（跨账号独立统计） | 37 |
| `normal` 正常 | `accountBlocked = false` 且 `stopped = false` | 661 |
| 全部 | 全部本地域名 | 1,469 |

账号维度满足 `normal + accountBlocked = 全部`（661 + 808 = 1,469）；`stopped` 是域名状态维度，与账号状态正交，可能与被封账号域名重叠，因此不能把 661、808、37 直接相加；当前数据中 37 个 `stopped` 全部位于被封账号内。

```mermaid
flowchart LR
  D["域名记录"] --> Q1{"账号 status=error 且 last_error_code=PROVIDER_AUTH?"}
  Q1 -- 是 --> B["accountBlocked=true 所属账号被封"]
  Q1 -- 否 --> N1["accountBlocked=false"]
  D --> Q2{"status_norm = suspended?"}
  Q2 -- 是 --> S["stopped=true 被停止解析"]
  Q2 -- 否 --> N2["stopped=false"]
  B --> C["808 个所属账号被封域名（其中 37 个 stopped）"]
  N1 --> N["661 个 normal 域名（需同时 stopped=false）"]
```

账号修复（更新凭据、连接测试成功或同步成功）后 `last_error_code` 清空，其下域名 `accountBlocked` 变为 `false`，未被停止解析的域名自动回到正常分类；再次认证失败时自动回到所属账号被封。域名同步为 `suspended` 时 `stopped` 变为 `true`，若同时属于认证失败账号则仍计入 `accountBlocked`。

已知边界：当前口径按用户确认仅把 `suspended` 视为“被停止解析”。如果正常账号下出现 `expired`、`grace`、`redemption` 或 `pending_delete`，这些域名仍落在 `normal` 分类，继续由现有状态指标与到期统计单独体现；后续如需扩展为独立分类，再调整判定表。

## 接口契约

- `DomainListQuery` 新增 `bucket`：`normal | account_blocked | stopped | all`，默认 `normal`；`account_blocked` 返回所属账号认证失败的全部域名（包含其中 `suspended` 域名）；`stopped` 返回全部 `suspended` 域名；`normal` 返回既非认证失败账号也非 `suspended` 的域名；`all` 表示不按分类过滤。
- `DomainSummary` 新增派生字段 `accountBlocked` 与 `stopped`（布尔值），分别表示所属账号认证失败与域名状态为 `suspended`。
- `StatsSummary` 新增 `buckets`：`{ normal, accountBlocked, stopped, total }`，始终按全库口径计算，不随请求筛选变化；原有 `total`、状态计数、到期分布、注册商分布等按当前查询与 `bucket` 过滤计算；`stopped` 可能与被封账号域名重叠，不单独提供交集计数。
- `GET /api/v1/domains`、`GET /api/v1/stats/summary`、`GET /api/v1/export/domains.csv` 的有筛选导出共用 `bucket` 参数；`scope=selected` 的按 ID 导出不受分类过滤影响。
- CSV 导出新增 `account_blocked` 与 `stopped` 两列（`true`/`false`），便于区分被封账号旧数据与停用状态。
- 筛选条件按交集执行；例如默认 `bucket=normal` 与 `status=suspended` 相交为空，界面负责提示切换分类；`bucket=account_blocked&status=suspended` 返回被封账号内被停止解析的 37 个域名。

```mermaid
sequenceDiagram
  actor U as 用户
  participant W as Web 面板
  participant A as Fastify API
  participant Q as 查询服务
  participant DB as SQLite
  U->>W: 打开概览或域名页
  W->>A: GET /stats/summary（默认 bucket=normal）
  W->>A: GET /domains?bucket=normal
  A->>Q: 解析查询与分类
  Q->>DB: 联表 domains × provider_accounts，按派生分类计数/过滤
  DB-->>Q: 域名行与计数
  Q-->>A: items + bucket 字段 + buckets 汇总
  A-->>W: 默认总数 661，分类 661 / 808（其中 37 被停止解析）/ 1,469
  U->>W: 点击“全部域名”或账号域名数
  W->>A: GET /domains?bucket=all
  A-->>W: 返回全部分类域名
```

## 界面变更

概览：

- 指标带四格：正常域名（661，默认总数）、所属账号被封（808）、被停止解析（37）、全部域名（1,469），只显示标签 + 数量，不附加提示文案，均可下钻到域名页对应 `bucket`；不再保留交集字段 `stoppedInAccountBlocked`。
- 「需要关注」列表改为跨全部分类查询（`bucket=all&attention=true`），纳入被封账号内的停止解析、宽限、赎回等异常域名；“查看全部”进入 `/domains?attention=1&bucket=all`，点击行打开详情抽屉时同样带上 `bucket=all`。
- 到期分布与注册商分布按默认正常口径统计并在副标题说明。
- 账号健康区对 `PROVIDER_AUTH` 账号显示“认证失败”。

域名页：

- 工具栏上方增加分类切换条：正常 / 所属账号被封 / 被停止解析 / 全部域名，展示全局计数；URL 使用 `bucket` 参数，默认正常；提示说明“所属账号被封”包含被停止解析子集。
- 账号域名数链接改为 `/domains?accountId=<id>&bucket=all`，保证被封账号下钻仍能看到其全部 406/402 个域名。
- 筛选面板与分类取交集；分类非默认时显示可移除 chip；空态在状态筛选与分类冲突时提示切换分类。
- 所属账号被封且原标准状态为 `active` 的域名，状态徽标改显红色“所属账号被封”，不再显示“正常”；停用、宽限、赎回等异常状态保持各自徽标；状态列表头 info 按钮可打开判断标准弹窗；显示规则见 [域名状态判定与显示规则](domain-status.md)。
- “仅看已选”客户端过滤支持 `bucket`；CSV 导出按当前分类与筛选执行，弹窗说明当前分类，切到“全部域名”即可导出全部 1,469 个。
- NS 向导候选域名默认沿用 `bucket=normal`，不再默认展示被封账号旧域名；已显式勾选的域名不受影响。

账号页：

- 摘要条显示 正常域名 / 所属账号被封 / 被停止解析，与概览同源；域名数下钻链接带 `bucket=all`。

## 替代方案与取舍

- 物化分类列：需要迁移并依赖同步任务刷新，账号认证状态变化后会立即过期，因此不采用。
- 仅改前端计数、服务端 API 默认仍返回全量：前后端口径不一致，导出与分页难以保证一致，因此不采用。
- 把“被停止解析”改为实时 DNS 探测：需要外部网络请求、缓存与限流，且当前 37 个域名已有明确的 `abuse` 停用信号，本轮不采用。
- 把赎回/宽限并入“被停止解析”：会混淆注册商停用与过期生命周期，用户已选择仅 `suspended`。

## 失败与回滚

- 无数据库迁移；分类由现有字段派生，查询失败只影响本次读取，不修改任何账号或域名数据。
- 回滚只需还原接口、查询与页面代码；旧数据完整保留。
- 判定 SQL 对 `last_error_code` 使用空值安全比较，避免账号无错误码时被误判为认证失败。

## 验证

- 服务端测试：构造正常账号、认证失败账号、`suspended` 域名与混合场景，校验默认 `bucket`、各分类计数、筛选交集、导出默认与 `bucket=all`/`bucket=account_blocked`、账号状态变化后的归类迁移。
- 本地真实数据只读核对：正常 661、所属账号被封 808（其中被停止解析 37）、被停止解析 37、全部 1,469；CSNLIN 406、WLL077 402。
- 生产构建并从 `http://127.0.0.1:8765/` 实际入口走查概览、域名分类切换、账号下钻、筛选冲突空态、导出弹窗与移动端卡片。
