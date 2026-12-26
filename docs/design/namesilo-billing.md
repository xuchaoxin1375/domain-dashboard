# NameSilo 账单查询

- 状态：Accepted（2026-12-17 用户确认按设计实现）
- 日期：2026-12-17
- 分支：`main`
- 关联：[SPEC-0008](../specs/0008-namesilo-billing.md)、[NameSilo 真实接入](namesilo-live.md)、[API 契约](api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[前端表格设计与开发规范](frontend-table-design.md)

## 目标

在现有账号控制台内增加 NameSilo 只读账单查询：

- 在账号页的 live NameSilo 账号行提供“账单”入口，打开账单弹窗。
- 展示账户余额（USD）与历史订单列表（订单号、下单时间、支付方式、金额）。
- 选择订单查看明细：订单摘要与行项目（说明、年限、单价、小计、状态）。
- 全部为只读查询，不提供充值、下单、续费、转移、退款或修改任何账户/域名数据的能力。
- 账单结果只保存在浏览器内存中，不写入本地 SQLite、导出文件或浏览器持久化存储。

## 非目标

- 不调用 `addAccountFunds`、下单、续费、转移、退款或其他写操作。
- 不提供发票/税务 PDF 下载（NameSilo 官方 API 未提供对应操作，正式发票仍需在官网后台获取）。
- 不提供按日期筛选、分页、搜索、排序交互或账单导出；`listOrders` 本身返回完整账户订单历史，首版按服务端分页/筛选之外的最简形态展示，后续订单量增大时再评估筛选与分页。
- 不接入其他注册商或 Mock 账号的账单能力；不扩展通用 `ProviderCapabilities` 或 `ProviderAdapter` 接口。
- 不修改本地账号状态、域名缓存、`lastCheckedAt` 或同步任务；不新增数据库表或迁移。
- 不自动重试上游请求；不新增后台轮询或定时刷新。

## 用户入口与界面设计

### 账号页入口

- 账号表继续复用现有 `AccountsPage.tsx` 账号表，不新建页面或侧栏导航项。
- 仅在 `account.kind === "live"` 且 `account.provider === "namesilo"` 的行显示“账单”按钮（`btn btn-secondary btn-sm`）；其他注册商与 Mock 行保持原动作。
- “账单”按钮放在“同步”和“测试连接”之后、“编辑”之前，普通点击打开当前账号的账单弹窗；不依赖同步任务状态。
- 由于操作列多一个按钮，`ACCOUNT_ACTIONS_COLUMN_WIDTH` 与 `.account-table .col-actions` 固定宽度由 210px 调至 280px，保持表头留白与按钮不挤压；该宽度调整不改变账号表列配置、列宽持久化或其他列。
- 账号页测试连接、同步、编辑、移除的现有行为与文案不变。

### 账单弹窗结构

组件：`apps/web/src/components/NamesiloBillingDialog.tsx`，使用现有 `Dialog`（宽度 1000px）。

- 标题：“NameSilo 账单”；副标题包含账号标签与“只读查询：不会充值、下单或修改域名。”，并复用 `ProviderBadge` 展示 `N NameSilo`。
- 头部摘要区：显示“账户余额”及 `$xx.xx USD`；显示本次查询时间；提供“刷新”按钮。余额为 0 时显示 `$0.00`，不显示空态。
- 订单列表区：共享表格显示全部订单，按下单时间倒序。列表状态包括加载中、加载失败（可重试）、空列表（“暂无订单记录”）。
- 订单明细区：未选择订单时显示“选择一笔订单查看明细”；加载时显示加载态；失败时显示错误与“重试”按钮；成功时显示订单摘要与行项目列表。行项目不是数据表格，使用描述列表/卡片式条目（说明、年限、单价、小计、状态），不引入第二套表头与列宽交互。
- 响应式：
  - 宽屏（约 ≥ 900px）：头部摘要在上，下方左列为订单列表，右列为订单明细，保持两栏独立可读。
  - 窄屏：依次排列余额、订单列表、订单明细；订单表在自身 `.table-scroll` 内横向滚动，不造成页面级横向溢出。选中订单后把明细区域滚动到视野附近，焦点仍保留在触发的“查看”按钮上。
- 关闭方式：沿用 `Dialog` 的原生弹窗行为：关闭按钮、Esc、点击遮罩；`Dialog` 打开时记录触发前焦点，关闭后恢复焦点到触发按钮（弹窗卸载时同样恢复）。

### 表格复用清单

动手实现前按此清单复核，不在组件里编写近似表格或私有单元格样式：

- 参考实现：`apps/web/src/components/SyncScopeDialog.tsx`（弹窗内的共享 `.data-table` + `ResizableColgroup` + `ColumnResizer` + 填充列）与 `apps/web/src/pages/AccountsPage.tsx`（账号表 `.account-actions`、图标按钮与 `.col-actions` 操作列）。
- 共享原语：`.data-table`、`.table-card`、`.table-scroll`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`、`FillerBodyCell`、`tableMinWidth`、`useColumnWidths`。
- 列配置：在 `apps/web/src/lib/table-prefs.ts` 新增 `NAMESILO_ORDER_COLUMNS`，按列 id 持久化宽度（存储键 `namesilo-billing:orders`）；默认/最小列宽满足表头与列宽把手安全区，当前取值为订单号 116/104、下单时间 172/152、支付方式 124/112、金额（USD） 124/116（默认/最小，按表头文案与把手安全区实测选定）。
- 订单表列：`订单号`（等宽字体）、`下单时间`（按 NameSilo 返回值直接显示，不做时区换算）、`支付方式`、`金额（USD）`；尾随固定宽度 76px 的 `.col-actions` 操作列，每行提供“查看”按钮（`aria-label` 含订单号）；无选择列、无批量操作、无列显隐/列顺序拖动。
- 单元格模板：使用现有 `.import-cell-text` / `.mono` / `.truncate` 等共享类与 `title` 保留完整值；通过 `title` 提供订单号、支付方式与金额完整文本；表头使用 `.th-label`。
- 选中态：当前正在查看明细的行使用 `.is-active`，由共享样式同时覆盖 `.col-actions` 背景；不使用私有行高亮样式。
- 与参考实现的差异：订单表放在弹窗内，无勾选与批量条，无列顺序调整；订单明细使用列表条目而非第二个数据表格。其余精确列宽、方向键/拖拽/Enter/双击恢复、持久化与 `.data-table` 视觉协议保持一致。
- 验收项：默认与最小列宽、表头文案与列宽把手矩形重叠为 0、单元格子元素不越过内容盒、拖拽/方向键/恢复/刷新持久化、空态/加载/错误/重试、选中行与 `.col-actions` 背景、1280 宽屏与 390 窄屏无页面级横向溢出；逐项记录实际量测结果。

### 交互链路

- 打开：账号行“账单”→ 弹窗打开 → 立即请求 `GET /accounts/:id/billing`（余额 + 订单列表）；初始不自动请求任何订单明细。
- 选订单：点击某行“查看” → 请求 `GET /accounts/:id/billing/orders/:orderNumber` → 明细面板加载并显示；同一弹窗内再次点同一订单不重复请求，切换订单请求对应明细。
- 刷新：点击“刷新” → 重新请求余额与订单列表；成功后清空当前选中的订单明细与明细缓存，避免旧明细与新列表错配；失败时保留上次成功结果并在摘要区间显示“刷新失败”内联错误与重试。
- 失败与恢复：
  - 首次加载失败：弹窗主体显示错误说明与“重试”按钮，不显示空余额/空列表假象。
  - 认证失败、限流、上游不可用：按错误码显示可读中文提示（认证失败提示更新凭据；限流提示稍后重试；其余可重试）。
  - 订单明细失败：仅明细区域显示错误与“重试”，订单列表与余额保留。
  - 订单号在列表中被刷新后不存在（或不属于账号）：显示“订单不存在，或不属于当前 NameSilo 账号。”，可重新选择其他订单。
- 关闭：关闭弹窗即丢弃本次账单与明细查询缓存；重新打开会重新从 NameSilo 查询，不显示旧余额或旧订单。

## API 契约

所有接口沿用 `/api/v1` 的认证与错误模型；只读 GET 不需要 CSRF Token。响应增加 `Cache-Control: no-store`。响应字段中的名称在 `packages/shared/src/schemas.ts` 定义。

### 通用对象

```ts
interface NamesiloOrderSummary {
  orderNumber: string;
  orderDate: string; // NameSilo 原始格式 YYYY-MM-DD HH:mm:ss，不做时区换算
  method: string;
  total: string; // 十进制字符串，USD
}

interface NamesiloBillingOverview {
  accountId: string;
  provider: "namesilo";
  currency: "USD";
  balance: string; // 十进制字符串
  fetchedAt: string; // ISO 8601 UTC
  orders: NamesiloOrderSummary[];
}

interface NamesiloOrderLine {
  description: string;
  yearsQty: number | null;
  price: string | null;
  subtotal: string | null;
  status: string;
}

interface NamesiloOrderDetail {
  accountId: string;
  provider: "namesilo";
  currency: "USD";
  orderNumber: string;
  orderDate: string;
  method: string;
  total: string;
  items: NamesiloOrderLine[];
  fetchedAt: string;
}
```

- 金额统一以规范化十进制字符串返回，避免 JSON 浮点展示误差；显示层负责 `$` 与千分位格式化。
- `orders` 由服务端按下单时间倒序排列，时间相同按订单号倒序，保证结果稳定。

### `GET /accounts/:id/billing`

- 校验账号存在且为 `kind=live`、`provider=namesilo`；否则返回 `404 NOT_FOUND` 或 `422 BILLING_UNSUPPORTED`。
- 解密服务端保存的凭据，依次调用 NameSilo `getAccountBalance` 与 `listOrders`（中间按节流间隔等待），返回 `NamesiloBillingOverview`。
- 不修改账号状态、域名缓存或同步任务；不写数据库。

### `GET /accounts/:id/billing/orders/:orderNumber`

- 校验账号同上；路径参数 `orderNumber` 只接受 1–20 位数字，非法值返回 `400 VALIDATION_ERROR`。
- 调用 `orderDetails?order_number=<orderNumber>`，返回 `NamesiloOrderDetail`。
- 订单不存在或不属于该账号时，NameSilo 返回 `reply.code=210`；服务端映射为 `422 PROVIDER_REJECTED`，消息“订单不存在，或不属于当前 NameSilo 账号。”
- 不调用 `listOrders` 预校验；订单归属由 NameSilo 账号凭据范围保证。

### 错误映射

| 现象 | 服务端响应 | Upstream 码 | 界面归宿 |
|---|---|---|---|
| 账号不存在 | `404 NOT_FOUND` | — | 提示账号已不存在，关闭后可刷新账号列表 |
| Mock 或非 NameSilo 账号 | `422 BILLING_UNSUPPORTED` | — | 不显示账单入口；接口保护直接拒绝 |
| 路径订单号非数字或过长 | `400 VALIDATION_ERROR` | — | 不向上游发请求 |
| NameSilo 认证失败 | `422 PROVIDER_AUTH` | HTTP 401/403 或 `code=110` | 提示 API Key 无效或已失效；不改变账号状态 |
| NameSilo 限流 | `422 PROVIDER_RATE_LIMITED` | HTTP 429 | 提示稍后重试；不自动重试 |
| 订单不存在/不属于账号 | `422 PROVIDER_REJECTED` | `code=210` | 显示订单不存在提示，保留列表 |
| 其他业务拒绝 | `422 PROVIDER_REJECTED` | 其他非 `300` | 显示业务 `detail` 或通用拒绝文案 |
| 上游 5xx/网络错误/超时 | `502 PROVIDER_ERROR` / `502 PROVIDER_UNAVAILABLE` | HTTP 5xx / 网络错误 | 显示服务暂不可用，可手动重试 |

错误消息只使用业务 `detail` 或固定中文文案，不拼接带 `key` 的请求 URL，不回显 API Key。

## 服务端实现

- 新增 `apps/server/src/providers/namesilo/billing.ts`：
  - `getBillingOverview(credentials, signal?)`：串行执行 `getAccountBalance` 与 `listOrders`，标准化余额、订单数组与金额字符串，按时间倒序排序。
  - `getOrderDetail(credentials, orderNumber, signal?)`：调用 `orderDetails`，标准化订单摘要与行项目；将上游 `code=210` 转为中文可读的 `PROVIDER_REJECTED`。
  - 复用 `providers/namesilo/api.ts` 的 `namesiloRequest`（`/apibatch`、GET、`version=1&type=json&key=...`、业务码 `300` 与错误分类），不新写第二套 HTTP 客户端。
  - 账单请求与所有 NameSilo 请求（同步列表/详情、写入与回读）共用 `namesiloRequest` 内的进程级 `namesilo:ip` 串行节流队列，首个请求不额外等待，之后按请求开始时间间隔不小于 `NAMESILO_DETAIL_DELAY_MS`（默认 1000ms，测试可设 0），覆盖余额、列表、明细；`getBillingOverview` 的两次请求同样受间隔约束，也不再与同步同时发出突破每 IP 每秒 1 次。若上游返回 429，按错误映射提示，不自动重试。2026-12-26 共享队列变更见 [注册商同步节流与并发优化](sync-rate-limit-optimization.md) 与 [SPEC-0045](../specs/0045-sync-rate-limit-optimization.md)。
  - `NamesiloReply` 的重叠字段通过专用接口扩展；数组形态兼容单个对象（`order`、`order_details`），空数组返回空列表；无法解析的余额或非对象/数组的订单结构返回 `PROVIDER_ERROR`，不静默伪造数据。
- 路由扩展 `apps/server/src/routes/accounts.ts`：
  - 通过 `getAccountRow`、`accountCredentials` 读取凭据；对账号资格、路径参数与错误分类做统一校验。
  - 响应使用共享 Zod schema 解析并设置 `Cache-Control: no-store`。
- 不修改 `ProviderAdapter` 或 `Providers` 能力矩阵；账单为 NameSilo 专属只读扩展，由接口显式校验 provider/kind。

## 数据映射

完整响应原始结构以 2026-12-17 对现有 NameSilo 账号的只读实测与官方 API Reference 为准：

| NameSilo 字段 | 规范化字段 | 规则 |
|---|---|---|
| `getAccountBalance.reply.balance` | `balance` | 字符串或有限数值转为十进制字符串；缺失/非数值报 `PROVIDER_ERROR` |
| `listOrders.reply.order` | `orders` | 数组或单对象；空值视为空列表；`undefined` 以外的非数组/对象形态报错 |
| `order_number` | `orderNumber` | 字符串化，保留完整订单号 |
| `order_date` | `orderDate` | 原样保留 NameSilo 返回的时间文本，不做时区换算 |
| `method` | `method` | 原样字符串；缺失时为空字符串，界面显示 `—` |
| `order[].total` | `total` | 数值/字符串转为十进制字符串 |
| `orderDetails.reply` 顶层 `order_number` / `order_date` / `method` / `total` | 同名字段 | 与订单摘要一致的规则 |
| `order_details` | `items` | 数组或单对象；空值视为空列表 |
| `description` / `status` | 行项目字段 | 字符串化；缺失时为空字符串，界面显示 `—` |
| `years_qty` | `yearsQty` | 有限数转数字；缺失/非数值为 `null`，界面显示 `—` |
| `price` / `subtotal` | 行项目金额 | 数值/字符串转为十进制字符串；缺失/非数值为 `null` |

- 未被映射的额外字段不透传到前端；不做业务状态枚举推断，订单行状态按上游原文展示为中性标签。
- 实测确认当前账号订单列表返回 `code=300`、`order` 数组；当前订单详情返回 `code=300`、`order_details` 数组；未知订单号返回 `code=210`（HTTP 200）。`listOrders` 与 `orderDetails` 不持久化，也不写入 Sync 缓存。

## 安全、隐私与日志

- API Key 仅在服务端 `namesiloRequest` 内作为 NameSilo 查询参数使用；浏览器响应、错误消息、日志、localStorage/sessionStorage 与支付/导出文件均不出现 API Key 或完整带 key URL。若上游业务错误文本意外回显 API Key，账单适配器将其替换为 `[redacted]`。
- 账单数据属于敏感财务信息：不写 SQLite、不提供导出、不写入日志值；服务端日志只记录 `accountId`、操作名、订单数量/结果类别与耗时，不记录余额、订单金额、支付方式或明细文本。两条账单路由设置 `logLevel: "warn"` 以抑制逐请求 URL 日志，仅显式输出上述元数据日志。
- 前端查询只保存在 React Query 内存缓存，账单弹窗关闭即释放；表格宽度偏好仍只持久化列宽数值，不包含账单内容。
- 两个 GET 接口沿用会话认证与现有全局限流；无写接口，因此不需要 CSRF 校验与幂等键。

## 机制图

```mermaid
sequenceDiagram
  participant UI as 账号页/账单弹窗
  participant Route as 服务端 billing 路由
  participant Provider as NameSilo billing 适配器
  participant Gate as 进程级共享节流（namesilo:ip）
  participant API as NameSilo /apibatch

  UI->>Route: GET /accounts/:id/billing
  Route->>Route: 校验账号 live + namesilo，解密凭据
  Route->>Provider: getBillingOverview
  Provider->>Gate: 请求节流队列
  Gate->>API: GET getAccountBalance（首个请求立即）
  API-->>Provider: reply.code=300 + balance
  Provider->>Gate: 下一条排入同一队列（距上次开始 ≥1000ms）
  Gate->>API: GET listOrders
  API-->>Provider: reply.code=300 + order[]
  Provider-->>Route: 规范化余额 + 倒序订单
  Route-->>UI: 200 JSON（Cache-Control: no-store）

  UI->>Route: GET /accounts/:id/billing/orders/:orderNumber
  Route->>Provider: getOrderDetail(orderNumber)
  Provider->>Gate: 请求节流队列
  Gate->>API: GET orderDetails?order_number=...
  alt code=300
    API-->>Provider: 订单摘要 + order_details[]
    Provider-->>Route: NameSiloOrderDetail
    Route-->>UI: 200 JSON
  else code=210
    API-->>Provider: 订单不存在或不属于账号
    Provider-->>Route: PROVIDER_REJECTED
    Route-->>UI: 422 中文错误
  end

  Note over UI,Route: 任何失败都不写数据库、不修改账号状态、不自动重试
```

## 前端状态与缓存

- `apps/web/src/api/client.ts` 增加 `getNamesiloBilling(accountId)` 与 `getNamesiloOrderDetail(accountId, orderNumber)`，统一走 `apiFetch`。
- `apps/web/src/api/queries.ts` 增加 `useNamesiloBilling(accountId, enabled)` 与 `useNamesiloOrderDetail(accountId, orderNumber, enabled)`：
  - `retry: false`，避免自动重试放大上游请求；`staleTime: 0`、`gcTime: 0`，弹窗关闭或卸载即清除缓存。
  - 明细查询在弹窗内切换订单时按 `orderNumber` 缓存；刷新概览后清除该账号的明细缓存与选中状态。
- 金额格式与错误提示抽取到 `apps/web/src/lib/format.ts` / 组件内的纯函数，不将业务数据写入持久化存储。

## 失败与回滚

- 所有外部请求均为只读 GET；关闭弹窗或接口失败不会产生外部副作用或需要清理的本地数据。
- 代码回滚只需移除新组件、hooks、路由与 provider billing 文件，无数据库迁移或历史数据需要清理。
- 如果 NameSilo 对账单接口限流或调整结构，用户看到明确的错误与手动重试入口；可临时通过 `NAMESILO_API_BASE` 指向测试替身验证，不自动重试、不降级到写操作。

## 验证

- 单元/集成：使用本地 fixture HTTP 替身覆盖余额与订单成功、空订单、单对象形态、字段规范化、排序、210 未知订单、401/110、429、5xx/超时、响应缺少字段、节流顺序、无自动重试与错误不回显 key；服务端路由覆盖认证、404、422 `BILLING_UNSUPPORTED`、400 非法订单号、`Cache-Control: no-store`。
- 实际入口：`pnpm check`、`pnpm build` 后重启当前服务实例并加载最新构建；在账号页打开真实 NameSilo 账号的账单弹窗，读取余额、订单列表与至少一条订单明细（只读请求，不调用任何写操作），检查浏览器控制台、服务端日志、响应与浏览器存储中无 API Key，日志无 warn/error 与 4xx/5xx；记录实际入口地址与验证时间。
