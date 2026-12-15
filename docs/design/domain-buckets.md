# 域名分类与默认总数口径

- 状态：Superseded（2026-12-15 由 [域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md) 取代：默认分类改为 `active` 活跃账号，只忽略认证失败账号，存活账号下的被停止解析等全部域名状态均计入默认统计；保留本文作为历史设计记录）
- 原状态：Accepted（2026-12-15 用户确认；同日修正口径并统一术语：分类“所属账号被封”改名“账号认证失败”，“停用”统一为“被停止解析”；分类切换收进工具栏下拉；域名状态与账号状态拆分为两个独立列，认证失败账号下原 active 域名在域名状态列显示中性灰「数据过期」）
- 关联：[API 契约](api-contract.md)、[架构设计](../architecture.md)、[域名状态判定与显示规则](domain-status.md)、[域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md)
- 背景：面板默认显示 1,469 个域名，其中 808 个来自两个认证失败（`PROVIDER_AUTH`）的主力 Spaceship 账号，仍沿用旧同步数据；另有 37 个 `suspended` 域名原始原因均为 `abuse`，且全部位于这两个被封账号内。

## 目标与非目标

目标：

- 默认总数只统计“正常”分类，排除账号认证失败与被停止解析的域名。
- 完整呈现两个维度：“账号认证失败”统计认证失败账号的全部域名（808，含其中被停止解析的 37 个）；“被停止解析”按 `suspended` 单独统计（37，是账号认证失败域名的子集）；“正常”为既不属于认证失败账号也未被停止解析的域名（661）。
- 概览、域名列表/筛选/导出、账号页摘要采用同一口径，并保留查看全部域名与导出全部域名的能力。

非目标：

- 不新增实时 DNS 解析探测；分类只基于本地已同步的账号与域名状态。
- 不把 `redemption`、`grace`、`expired` 并入“被停止解析”；它们继续通过现有状态与到期字段展示。
- 不改变同步、账号认证修复或名称服务器写入行为。

## 分类口径

域名记录派生两个正交布尔标记，不新增数据库字段或迁移：

| 维度 | 判定 | 当前数量 |
|---|---|---:|
| `accountBlocked` 账号认证失败 | 所属账号 `status = 'error'` 同时 `last_error_code = 'PROVIDER_AUTH'` | 808 |
| `stopped` 被停止解析 | `domains.status_norm = 'suspended'`（跨账号独立统计） | 37 |
| `normal` 正常 | `accountBlocked = false` 且 `stopped = false` | 661 |
| 全部 | 全部本地域名 | 1,469 |

账号维度满足 `normal + accountBlocked = 全部`（661 + 808 = 1,469）；`stopped` 是域名状态维度，与账号状态正交，可能与认证失败账号域名重叠，因此不能把 661、808、37 直接相加；当前数据中 37 个 `stopped` 全部位于认证失败账号内。

```mermaid
flowchart LR
  D["域名记录"] --> Q1{"账号 status=error 且 last_error_code=PROVIDER_AUTH?"}
  Q1 -- 是 --> B["accountBlocked=true 账号认证失败"]
  Q1 -- 否 --> N1["accountBlocked=false"]
  D --> Q2{"status_norm = suspended?"}
  Q2 -- 是 --> S["stopped=true 被停止解析"]
  Q2 -- 否 --> N2["stopped=false"]
  B --> C["808 个账号认证失败域名（其中 37 个 stopped）"]
  N1 --> N["661 个 normal 域名（需同时 stopped=false）"]
```

账号修复（更新凭据、连接测试成功或同步成功）后 `last_error_code` 清空，其下域名 `accountBlocked` 变为 `false`，未被停止解析的域名自动回到正常分类；再次认证失败时自动回到账号认证失败分类。域名同步为 `suspended` 时 `stopped` 变为 `true`，若同时属于认证失败账号则仍计入 `accountBlocked`。

已知边界：当前口径按用户确认仅把 `suspended` 视为“被停止解析”。如果正常账号下出现 `expired`、`grace`、`redemption` 或 `pending_delete`，这些域名仍落在 `normal` 分类，继续由现有状态指标与到期统计单独体现；后续如需扩展为独立分类，再调整判定表。

## 接口契约

- `DomainListQuery` 新增 `bucket`：`normal | account_blocked | stopped | all`，默认 `normal`；`account_blocked`（界面分类“账号认证失败”）返回所属账号认证失败的全部域名（包含其中 `suspended` 域名）；`stopped`（界面分类“被停止解析”）返回全部状态为 `suspended` 的域名（界面标准状态文案也是“被停止解析”）；`normal` 返回既非认证失败账号也非 `suspended` 的域名；`all` 表示不按分类过滤。
- `DomainSummary` 新增 `accountStatus`（`connected | error | unknown`）与派生字段 `accountBlocked`、`stopped`（布尔值），分别表示所属账号连接状态、账号认证失败与域名状态为 `suspended`；`NameserverPreviewItem` 同样返回 `accountStatus` 与 `accountBlocked`。
- `StatsSummary` 新增 `buckets`：`{ normal, accountBlocked, stopped, total }`，始终按全库口径计算，不随请求筛选变化；原有 `total`、状态计数、到期分布、注册商分布等按当前查询与 `bucket` 过滤计算；`stopped` 可能与认证失败账号域名重叠，不单独提供交集计数。
- `GET /api/v1/domains`、`GET /api/v1/stats/summary`、`GET /api/v1/export/domains.csv` 的有筛选导出共用 `bucket` 参数；`scope=selected` 的按 ID 导出不受分类过滤影响。
- CSV 导出新增 `account_blocked` 与 `stopped` 两列（`true`/`false`），便于区分认证失败账号旧数据与被停止解析状态。
- 筛选条件按交集执行；例如默认 `bucket=normal` 与 `status=suspended` 相交为空，界面负责提示切换分类；`bucket=account_blocked&status=suspended` 返回认证失败账号内被停止解析的 37 个域名。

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

- 指标带四格：正常域名（661，默认总数）、账号认证失败（808）、被停止解析（37）、全部域名（1,469），只显示标签 + 数量，不附加提示文案，均可下钻到域名页对应 `bucket`；不再保留交集字段 `stoppedInAccountBlocked`。
- 「需要关注」列表改为跨全部分类查询（`bucket=all&attention=true`），纳入认证失败账号内的被停止解析、宽限、赎回等异常域名；“查看全部”进入 `/domains?attention=1&bucket=all`，点击行打开详情抽屉时同样带上 `bucket=all`。
- 到期分布与注册商分布按默认正常口径统计并在副标题说明。
- 账号健康区对 `PROVIDER_AUTH` 账号显示“认证失败”。

域名页：

- 工具栏最左侧提供分类原生下拉框（不再单独占一行）：正常 / 账号认证失败 / 被停止解析 / 全部域名，选项带全库计数；URL 使用 `bucket` 参数，默认正常；提示说明“账号认证失败”包含被停止解析子集。
- 账号域名数链接改为 `/domains?accountId=<id>&bucket=all`，保证认证失败账号下钻仍能看到其全部 406/402 个域名。
- 筛选面板与分类取交集；分类非默认时显示可移除 chip；空态在账号状态/标准状态筛选与分类冲突时提示切换分类。筛选器字段包含“账号状态”（正常 / 认证失败 / 需要处理 / 未检查）与“标准状态”（下方说明标准状态与显示徽标的差异）；“到期时间”只保留已过期 / 7 天内 / 14 天内 / 30 天内，宽限期与赎回期由标准状态筛选承担。默认分类“正常”叠加账号状态“认证失败”为空时，提供“查看账号认证失败”切换入口。
- 域名表新增独立“账号状态”列（正常 / 认证失败 / 需要处理 / 未检查）；账号认证失败且原标准状态为 `active` 的域名，在“域名状态”列显示中性灰“数据过期”，不再显示绿色“正常”；被停止解析、宽限、赎回等异常状态保持各自标准状态；域名状态表头 info 按钮可打开判断标准弹窗；显示规则与术语口径见 [域名状态判定与显示规则](domain-status.md)。
- “仅看已选”客户端过滤支持 `bucket`；CSV 导出按当前分类与筛选执行，弹窗说明当前分类，切到“全部域名”即可导出全部 1,469 个。
- `按清单勾选` 始终匹配本地全部域名，不受当前分类、搜索或筛选影响；应用后在域名页清除当前分类/搜索/筛选、切到“全部域名”并进入「仅看已选」，保证命中并勾选的域名全部可见；NS 向导同一入口也保持全库匹配。
- NS 向导候选域名默认沿用 `bucket=normal`，不再默认展示认证失败账号旧域名；已显式勾选的域名不受影响。

账号页：

- 摘要条显示 正常域名 / 账号认证失败 / 被停止解析，与概览同源；域名数下钻链接带 `bucket=all`。

## 替代方案与取舍

- 物化分类列：需要迁移并依赖同步任务刷新，账号认证状态变化后会立即过期，因此不采用。
- 仅改前端计数、服务端 API 默认仍返回全量：前后端口径不一致，导出与分页难以保证一致，因此不采用。
- 把“被停止解析”改为实时 DNS 探测：需要外部网络请求、缓存与限流，且当前 37 个域名已有明确的 `abuse` 停用信号（`suspended`），本轮不采用。
- 把赎回/宽限并入“被停止解析”：会混淆注册商停用与过期生命周期，用户已选择仅 `suspended`。

## 失败与回滚

- 无数据库迁移；分类由现有字段派生，查询失败只影响本次读取，不修改任何账号或域名数据。
- 回滚只需还原接口、查询与页面代码；旧数据完整保留。
- 判定 SQL 对 `last_error_code` 使用空值安全比较，避免账号无错误码时被误判为认证失败。

## 验证

- 服务端测试：构造正常账号、认证失败账号、`suspended` 域名与混合场景，校验默认 `bucket`、各分类计数、筛选交集、导出默认与 `bucket=all`/`bucket=account_blocked`、账号状态变化后的归类迁移。
- 本地真实数据只读核对：正常 661、账号认证失败 808（其中被停止解析 37）、被停止解析 37、全部 1,469；CSNLIN 406、WLL077 402。
- 生产构建并从 `http://127.0.0.1:8765/` 实际入口走查概览、工具栏分类下拉（正常 / 账号认证失败 / 被停止解析 / 全部域名及全局计数）、账号下钻、筛选冲突空态、导出弹窗与移动端卡片。
- 走查按清单勾选：从账号认证失败分类叠加搜索与标准状态筛选打开弹窗，跨分类域名仍全库命中；应用后清空分类/搜索/筛选、切到 `bucket=all` 并进入仅看已选，所有命中域名全部可见；筛选面板“标准状态”说明与“到期时间”去重选项符合预期，桌面 1280 工具栏单行、390 无横向溢出，控制台无错误。
