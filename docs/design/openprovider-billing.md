# OpenProvider 账单查询

- 状态：Accepted（2026-12-17 用户确认按设计实现）
- 日期：2026-12-17
- 分支：`main`
- 关联：[SPEC-0009](../specs/0009-openprovider-billing.md)、[OpenProvider 真实接入](openprovider-live.md)、[NameSilo 账单查询](namesilo-billing.md)、[API 契约](api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[前端表格设计与开发规范](frontend-table-design.md)

## 目标

在现有账号控制台内增加 OpenProvider 只读账单查询，复用 NameSilo 账单弹窗的只读与安全边界：

- 账号页 live OpenProvider 行提供“账单”入口，打开“OpenProvider 账单”弹窗。
- 展示账户余额、预留余额、币种与查询时间。
- 以三个视图展示财务记录：交易记录（默认）、支付记录、发票；支持服务端分页与手动刷新。
- 全部为只读查询，不提供充值、支付、下单、续费、退款或修改任何账户/域名数据的能力。
- 账单结果只保存在浏览器内存与当前弹窗，不写入本地 SQLite、导出文件或浏览器持久化存储。

## 非目标

- 不调用任何 OpenProvider 写操作（域名注册/续费/转移/NS/联系人/DNS/订单创建等）；唯一非 GET 请求是复用现有登录换 token（用户名/密码模式）的 `POST /v1/auth/login`，不产生账务操作。
- 不提供账单导出、PDF 下载代理、搜索、排序或按日期筛选；发票“查看”仅以新标签页打开 OpenProvider 返回的原始 `invoice_url`/`attachment_url`，不经过本地服务端转发。
- 不提供单条记录的详情页或弹窗；交易、支付与发票记录以列表字段自包含展示。
- 不接入其他注册商、Mock 账号或通用 `ProviderCapabilities` / `ProviderAdapter`；不新增数据库表或迁移。
- 不自动重试账单请求（用户名/密码模式 401 时清 token 并重新登录一次沿用既有认证行为）；不新增后台轮询或定时刷新。

## 用户入口与界面设计

### 账号页入口

- 继续复用 `AccountsPage.tsx` 账号表与共享表格协议，不新建页面或侧栏导航项。
- 仅在 `account.kind === "live"` 且 `account.provider === "openprovider"` 的行显示“账单”按钮（`btn btn-secondary btn-sm`）；位置与 NameSilo 一致：在“测试连接”之后、“编辑”之前。
- 账号表操作列已因 NameSilo 账单按钮由 210px 调整为 280px；OpenProvider 行增加按钮后同样为 5 个操作按钮，沿用 280px，不新增列宽或布局变体；实现后实测该行按钮均在操作单元格内且无挤压。
- 其他注册商与 Mock 账号不显示入口；账号页同步、测试连接、编辑、移除的现有行为与文案不变。

### 账单弹窗结构

组件：`apps/web/src/components/OpenproviderBillingDialog.tsx`，使用现有 `Dialog`（宽度 1000px），沿用 `Dialog` 的关闭方式与焦点恢复（见 NameSilo 账单设计）。

- 标题：“OpenProvider 账单”；副标题包含账号标签与“只读查询：不会充值、下单或修改域名。”；顶部复用 `ProviderBadge` 展示 `OpenProvider` 徽标与账号标签。
- 头部摘要区（复用既有 `.billing-summary` 样式）：
  - 主指标“账户余额”：按账户币种格式化显示 `balance`（如 `$4.26 USD` 或 `€... EUR`）；不硬编码 USD。
  - 次要信息：`预留余额 {reserved_balance} · 查询时间 {fetchedAt}`；账户币种取自 OpenProvider 账号设置 `settings.currency`。
  - “刷新”按钮：刷新中显示“刷新中”并禁用，防止重入。
- 视图切换：使用原生单选框 `fieldset.segmented`（复用现有共享样式）切换三个视图，顺序与默认值：
  - `交易记录`（默认视图）
  - `支付记录`
  - `发票`
  - 每个视图加载完成后在标签文案后显示该视图总条数（如 `交易记录（73）`）；未加载时不显示伪造计数。
- 列表区域：每个视图渲染一张共享表格；首次只请求默认视图，其他视图仅在选中时惰性请求。视图间切换保留各自已加载数据与页码/每页条数，不重复请求；关闭弹窗后全部丢弃。
- 分页：复用现有 `.table-footer`、`.page-size`、共享 `TablePagination`（`.pagination`、`.page-btn`、首尾页 + 中间省略号 + 页码跳转输入）；每页条数可选 10 / 20 / 50 / 100，未手动选择过的视图默认跟随设置 `lists.defaultPageSize`（默认 50，见 [SPEC-0020](../specs/0020-default-list-page-size.md)）；显示“第 X–Y 条，共 N 条”；翻页通过服务端 `limit`/`offset` 请求。翻页加载中显示加载态并统一禁用翻页/跳转（`disabled`）；页码或条数变化回到合法范围。
- 列表状态：
  - 加载中：复用 `.billing-state` 状态条。
  - 空态：复用 `.billing-empty`，按视图显示“暂无交易记录”“暂无支付记录”“暂无发票记录”。
  - 错误：视图内显示 `.alert-danger` 错误与“重试”按钮；保留余额摘要与其他视图已加载数据。
  - 首次摘要加载失败：弹窗主体显示“账单加载失败”与“重试”；不显示空余额假象。
  - 刷新失败：保留上次成功的余额与当前列表数据，在摘要下方显示“刷新失败”内联错误（复用 `.billing-refresh-error`）与“重试”。
- 发票操作列：固定 76px `.col-actions` 粘右；存在合法 `invoiceUrl`/`attachmentUrl` 时显示“查看”链接（新标签页，`target="_blank" rel="noopener noreferrer"`，优先 `invoiceUrl`，回退 `attachmentUrl`），无链接时显示 `—`。交易与支付视图没有操作列，只有填充列。
- 响应式：
  - 宽度 ≥ 900px：摘要在上，视图切换与列表在下方单栏展示；表格填充列吸收宽度。
  - 宽度 ≤ 640px：沿用 `Dialog` 全屏规则；摘要、视图切换、表格、分页依次排列，分页自动换行；表格只在 `.table-scroll` 内横向滚动，页面无横向溢出。
  - 窄屏保持表格自身横向滚动与 `.col-actions` 粘右，不改为卡片列表；沿用 NameSilo 账单弹窗仅表内滚动的模式。
- 无障碍：原生 table/caption/scope；表格滚动区可键盘聚焦；切换与分页按钮使用原生 button/radio，有可访问名称；状态不只靠颜色（文字/图标）；图标按钮具备 `aria-label`。

### 表格复用清单

动手实现前按此清单复核，不在组件里编写近似表格或私有单元格样式：

- 参考实现：
  - `apps/web/src/components/NamesiloBillingDialog.tsx`：弹窗内的共享 `.data-table` + `ResizableColgroup` + `ColumnResizer` + 填充列、状态/空态/错误态与 `.billing-*` 布局类。
  - `apps/web/src/components/SyncScopeDialog.tsx` 与 `AccountImportDialog.tsx`（`ImportRawTable`）：弹窗表格、共享列宽与 `.table-scroll` 键盘可达写法。
  - `apps/web/src/pages/AccountsPage.tsx`：`.table-footer`、`.page-size`、`.pagination`、`.page-btn` 分页交互与图标按钮。
- 共享原语：`.data-table`、`.table-card`、`.table-scroll`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`、`FillerBodyCell`、`tableMinWidth`、`useColumnWidths`、`.col-actions`、`.th-label`。
- 列配置集中到 `apps/web/src/lib/table-prefs.ts`：
  - `OPENPROVIDER_TRANSACTION_COLUMNS`（存储键 `openprovider-billing:transactions`）：`时间` 172/152、`动作` 100/92、`对象类型` 200/152、`说明` 256/180、`数量` 72/72、`金额` 128/112（`宽度/最小`，最大值均为宽度的 1.5–2 倍并设上限）。
  - `OPENPROVIDER_PAYMENT_COLUMNS`（存储键 `openprovider-billing:payments`）：`编号` 104/88、`创建时间` 172/152、`方式` 116/104、`金额` 128/112、`状态` 112/104。
  - `OPENPROVIDER_INVOICE_COLUMNS`（存储键 `openprovider-billing:invoices`）：`发票号` 148/116、`创建时间` 172/152、`金额` 128/112，尾随固定 76px `.col-actions`。
  - 所有默认/最小列宽在实现时用 `headerFitWidth` 测试复核（含表头文案与把手安全区），如有不足只在该配置内调整并同步文档。
- 单元格模板：单行省略使用 `.import-cell-text` 并保留完整 `title`；编号/时间/数量/金额使用 `.mono` 或等宽数字；发票链接复用 `.btn btn-secondary btn-sm` 外观作为 `<a>` 元素；不使用私有单元格样式。
- 与 NameSilo 参考实现差异：
  - 单列视图 + 分段视图切换，没有左右 master-detail 与行选中 `.is-active`。
  - 记录列表通过服务端 `limit`/`offset` 分页并复用页面分页器样式；NameSilo 订单一次返回全部。
  - 币种动态来自 OpenProvider 账户设置；金额列标题为“金额”，不写死 USD。
  - 发票视图带外部“查看”链接操作列；交易/支付视图无操作列。
- 验收项：三个视图均复用共享协议；默认/最小列宽、表头与把手重叠 0、单元格子元素不越界并保留完整 `title`；拖拽/方向键/Enter/双击恢复与各视图持久化；翻页/条数切换/刷新后状态正确；空态/加载/错误/重试；1280 与 390 无页面级横向溢出；逐项记录实际量测结果。

### 交互链路

- 打开：账号行“账单” → 弹窗打开 → 并行请求 `GET /accounts/:id/billing/openprovider`（摘要）与 `GET /accounts/:id/billing/openprovider/transactions?limit=<默认列表项目数>&offset=0`（默认视图第 1 页；未手动切换过的视图使用设置 `lists.defaultPageSize`，首次默认 50）；不发其他视图请求。
- 切换视图：首次切换请求对应列表第 1 页；再次切回已访问视图直接显示缓存数据与之前页码；标签计数使用该视图响应中的 `total`。
- 翻页与条数：请求 `limit`/`offset`；切换每页条数回到第 1 页；加载中显示状态并禁用分页按钮；错误时该视图显示错误与重试，余额与其他视图保留。
- 刷新：点击“刷新” → 重新请求摘要与当前视图第 1 页；成功后重置当前视图页码并丢弃其他视图缓存（切过去会重新请求）；失败时保留已显示的旧数据并显示内联“刷新失败”与“重试”。
- 失败与恢复：
  - 首次摘要失败：主体错误 + 重试；重试重新请求摘要与当前视图。
  - 列表首次失败：视图内错误 + 重试；不影响摘要。
  - 认证失败、限流、上游不可用：按错误码显示可读中文提示；不自动重试。
  - 非法 `limit`/`offset` 由服务端本地校验返回 400，不请求上游。
- 关闭：卸载弹窗并清理该账号全部 OpenProvider 账单查询缓存；重新打开重新请求摘要与默认视图第 1 页，不显示旧余额或旧列表。

## API 契约

所有接口沿用 `/api/v1` 的认证与错误模型；只读 GET 不需要 CSRF Token；响应设置 `Cache-Control: no-store`。响应字段在 `packages/shared/src/schemas.ts` 定义。

### 通用对象

```ts
type OpenproviderBillingSummary = {
  accountId: string;
  provider: "openprovider";
  currency: string;        // 3 位大写币种，如 "USD" / "EUR"
  balance: string;         // 十进制字符串，如 "4.26"
  reservedBalance: string; // 十进制字符串，如 "0"
  fetchedAt: string;       // ISO 时间
};

type OpenproviderBillingList<T> = {
  accountId: string;
  provider: "openprovider";
  resource: "transactions" | "payments" | "invoices";
  items: T[];
  total: number;           // 上游 total，非负整数
  limit: number;           // 1..100
  offset: number;          // 非负整数
  fetchedAt: string;
};
```

### `GET /accounts/:id/billing/openprovider`

- 校验账号存在且为 `kind=live`、`provider=openprovider`；否则返回 `404 NOT_FOUND` 或 `422 BILLING_UNSUPPORTED`。
- 解密服务端凭据，复用 `openProviderRequest` 调用 `GET /resellers?with_settings=true`；从 `data.balance`、`data.reserved_balance`、`data.settings.currency` 规范化摘要，不返回名称、地址、联系方式等账户资料。
- 不修改账号状态、域名缓存、同步任务或数据库。

### `GET /accounts/:id/billing/openprovider/transactions`

- 查询参数：`limit`（整数 1–100，默认 10）、`offset`（整数 0–1000000，默认 0）；非法值返回 `400 VALIDATION_ERROR` 且不请求上游。
- 调用 `GET /transactions?limit=<limit>&offset=<offset>`；不发送 `order`/`order_by`（实测 OpenProvider 对不支持字段返回 `code=871`）。
- 返回 `OpenproviderBillingList<OpenproviderTransaction>`：
  - `referenceId: number`
  - `creationDate: string`（保留 OpenProvider 返回的 `YYYY-MM-DD HH:mm:ss` 原文，不做时区换算）
  - `action: string`
  - `subject: string`
  - `objectType: string`
  - `quantity: number | null`
  - `total: string`（十进制字符串）
  - `currency: string`（3 位大写币种）
- 金额与币种取 `total.reseller`，缺失/无效时回退 `total.product`；`results` 缺失视为空列表，存在但非数组视为畸形响应。

### `GET /accounts/:id/billing/openprovider/payments`

- 查询参数校验同交易接口；调用 `GET /payments?limit=<limit>&offset=<offset>`。
- 返回 `OpenproviderBillingList<OpenproviderPayment>`：
  - `id: number`
  - `creationDate: string`（原始文本，不做时区换算）
  - `method: string`
  - `status: string`
  - `amount: string`（取 `amount.reseller`，回退 `amount.product`）
  - `currency: string`
- 列表按 OpenProvider 返回顺序展示，不额外排序。

### `GET /accounts/:id/billing/openprovider/invoices`

- 查询参数校验同交易接口；调用 `GET /invoices?limit=<limit>&offset=<offset>`。
- 返回 `OpenproviderBillingList<OpenproviderInvoice>`：
  - `id: number`
  - `invoiceNumber: string`
  - `creationDate: string`（原始文本，不做时区换算）
  - `amount: string`（取 `amount.reseller`，回退 `amount.product`）
  - `currency: string`
  - `invoiceUrl: string | null`
  - `attachmentUrl: string | null`
- 实测当前账号无发票时上游返回 `{ total: 0 }`（无 `results` 字段），规范化为 `items: []`、`total: 0`。
- URL 仅接受 `http:`/`https:` 协议，其余（含 `javascript:`、`data:`、空串）规范化为 `null`；长度上限 2048。

### 错误映射

| 现象 | 服务端响应 | 界面归宿 |
|---|---|---|
| 账号不存在 | `404 NOT_FOUND` | 提示账号已不存在，关闭后可刷新账号列表 |
| Mock 或非 OpenProvider 账号 | `422 BILLING_UNSUPPORTED` | 不显示账单入口；接口保护直接拒绝 |
| `limit`/`offset` 非法 | `400 VALIDATION_ERROR` | 不向上游发请求 |
| 认证失败（HTTP 401/403 或 `code=10005`） | `422 PROVIDER_AUTH` | 提示凭据无效或 API / IP 白名单未开启 |
| 限流（HTTP 429 或 `desc` 含不区分大小写的 `limit`） | `422 PROVIDER_RATE_LIMITED` | 提示稍后重试；不自动重试 |
| 上游业务拒绝（HTTP 422） | `422 PROVIDER_REJECTED` | 显示业务描述或通用拒绝文案 |
| 上游 5xx/网络/超时/畸形响应 | `502 PROVIDER_ERROR` / `502 PROVIDER_UNAVAILABLE` | 显示服务暂不可用，可手动重试 |

错误消息不回显用户名、密码、API Token 或带凭据的 URL；账单适配器对上游错误文本中意外出现的凭据做 `[redacted]` 替换。

## 服务端实现

- 新增 `apps/server/src/providers/openprovider/billing.ts`：
  - `getBillingSummary(accountId, credentials)`：调用 `/resellers?with_settings=true`，规范化余额、预留余额与币种。
  - `listTransactions(accountId, credentials, { limit, offset })`、`listPayments`、`listInvoices`：调用对应只读列表接口，规范化金额/币种/日期/URL，保留 `total`。
  - 复用 `openProviderRequest`（Bearer token、登录缓存、错误分类、超时），不新写 HTTP 客户端；不发送 `order`/`order_by`。
  - 不新增进程级节流间隔：OpenProvider 按调用模式限流（相同参数 300/300 秒），账单接口每次仅单次 GET；不自动重试。
- 路由扩展 `apps/server/src/routes/accounts.ts`：
  - 复用账号资格与凭据解密逻辑（为 OpenProvider 指定 provider 校验与独立提示文案）。
  - 四个 GET 路由设置 `Cache-Control: no-store` 与 `logLevel: "warn"`；显式输出仅含 `accountId`、`provider`、`operation`、`itemCount`/`total`、`durationMs` 的元数据日志；不记录余额、金额、方式、说明、日期或 URL。
  - 列表参数用共享 Zod schema 解析；响应通过共享 schema parse。
- 不修改 `ProviderAdapter`、`ProviderCapabilities`、同步任务或数据库 schema。

## 数据映射与实测依据

2026-12-17 使用配置目录的 OpenProvider 账号做只读探测（仅 GET `/resellers`、`/invoices`、`/payments`、`/transactions`）：

| 上游字段/行为 | 规范化/处理 | 规则 |
|---|---|---|
| `/resellers` `balance`、`reserved_balance` | `balance`、`reservedBalance` | 有限数/数字字符串转十进制字符串 |
| `/resellers?with_settings=true` `settings.currency` | `currency` | 3 位大写币种；缺失/非法报 `PROVIDER_ERROR` |
| `with_settings=1` | — | 实测返回 HTTP 400 `code=80 Invalid request data`；必须使用 `true` |
| `order`/`order_by` 查询参数 | — | 实测返回 HTTP 500 `code=871 Wrong orderBy field.`；不发送，保留上游默认顺序 |
| `invoices` 空列表响应 `{ total: 0 }` | `items: []`、`total: 0` | `results` 缺失视为空；存在且非数组报错 |
| `payments`、`transactions` `results`/`total` | `items`/`total` | 期望数组与非负整数 total；单项字段按上文提取 |
| `amount` / `total` 的 `{product:{price,currency},reseller:{price,currency}}` | `amount`/`total` + `currency` | 优先 `reseller`，缺失或无效回退 `product`；币种独立提取 |
| `creation_date`、`payment_date` 等时间文本 | `creationDate` | 原样保留 `YYYY-MM-DD HH:mm:ss`，不做时区换算 |
| `invoice_url`、`attachment_url` | `invoiceUrl`、`attachmentUrl` | 仅允许 `http:`/`https:`，否则 `null` |
| 上游返回额外字段 | — | 不透传；不返回账户联系资料或与界面无关的字段 |

实测样本：reseller 摘要返回 `balance`/`reserved_balance`/`settings.currency`（`USD`）；支付记录 `total=15` 且首条含 `method=credit_card`、`status=processed`、金额 `reseller.price=103 USD`；交易记录 `total=73` 且首条含 `action=NEW`、`subject`、`object_type=Other`、`total.reseller.price=3 USD`；发票 `total=0` 且无 `results`。

## 安全、隐私与日志

- 用户名、密码、API Token 只在服务端登录/请求头使用；浏览器响应、错误消息、日志、localStorage/sessionStorage 与导出文件均不出现凭据。
- 账单数据属于敏感财务信息：不写 SQLite、不提供导出、不写入日志值；服务端日志只记录 `accountId`、`provider`、操作名、数量/总数与耗时。四个账单路由使用 `logLevel: "warn"` 抑制逐请求 URL 日志，由显式元数据日志替代。
- 前端查询只在 React Query 内存中；弹窗卸载时移除该账号账单查询缓存；表格列宽偏好只持久化像素数值，不含账单值。
- 发票外链只接受服务端校验后的 `http(s)` URL；打开时由浏览器直接访问 OpenProvider，不经过本地代理，也不把 URL 写入持久化存储。
- 全部财务接口为只读 GET；无写接口，因此不需要 CSRF Token 与幂等键。

## 机制图

```mermaid
sequenceDiagram
  actor U as 账号页用户
  participant UI as OpenProvider账单弹窗
  participant Route as 服务端billing路由
  participant Provider as OpenProvider billing适配器
  participant API as OpenProvider REST v1
  participant DB as SQLite

  U->>UI: 点击 OpenProvider 行“账单”
  par 摘要
    UI->>Route: GET /accounts/:id/billing/openprovider
    Route->>Provider: getBillingSummary
    Provider->>API: GET /resellers?with_settings=true
    API-->>Provider: balance + reserved_balance + settings.currency
    Provider-->>Route: OpenproviderBillingSummary
    Route-->>UI: 200 JSON (Cache-Control: no-store)
  and 默认交易视图第1页
    UI->>Route: GET /accounts/:id/billing/openprovider/transactions?limit=10&offset=0
    Route->>Provider: listTransactions
    Provider->>API: GET /transactions?limit=10&offset=0
    API-->>Provider: results[] + total
    Provider-->>Route: 规范化列表
    Route-->>UI: 200 JSON (no-store)
  end

  U->>UI: 切换到“支付记录”或“发票”
  UI->>Route: GET /accounts/:id/billing/openprovider/{payments|invoices}?limit=&offset=
  Route->>Provider: listPayments / listInvoices
  Provider->>API: GET /payments 或 /invoices
  API-->>Provider: results[] + total（空时可能仅有 total）
  Provider-->>Route: 规范化列表（含安全过滤的发票URL）
  Route-->>UI: 200 JSON (no-store)

  Note over UI,Route: 刷新：摘要+当前视图第1页；失败保留旧数据并内联错误<br/>翻页/条数变化：重新请求 limit/offset<br/>关闭：清理内存查询缓存
  Note over Route,DB: 仅只读 GET（登录 tokens 复用既有认证）；不写 SQLite；不修改账号/域名/同步状态
```

## 前端状态与缓存

- `apps/web/src/api/client.ts` 增加：
  - `getOpenproviderBilling(accountId)`
  - `getOpenproviderBillingTransactions(accountId, { limit, offset })`
  - `getOpenproviderBillingPayments(accountId, { limit, offset })`
  - `getOpenproviderBillingInvoices(accountId, { limit, offset })`
  - 全部使用 `apiFetch(..., { cache: "no-store" })`。
- `apps/web/src/api/queries.ts` 增加对应 hooks：
  - `queryKey` 形如 `["openprovider-billing", accountId, "summary", revision]` 与 `["openprovider-billing", accountId, resource, limit, offset, revision]`。
  - `retry: false`、`staleTime: Number.POSITIVE_INFINITY`（打开期间已加载的视图与页码直接复用，不重复请求）、`gcTime: 5 分钟`、`refetchOnWindowFocus: false`、`refetchOnReconnect: false`；弹窗卸载时 `queryClient.removeQueries({ queryKey: ["openprovider-billing", accountId] })` 清理全部缓存；刷新成功时递增 `revision` 并移除旧 revision 查询。
- 前端辅助函数放入 `apps/web/src/lib/openprovider-billing.ts` 与 `format.ts`：
  - `supportsOpenproviderBilling(account)`、`openproviderBillingErrorMessage(error)`、`openproviderRecordKeys(items)`（重复记录稳定 key）、`formatCurrencyValue(value, currency)` / `formatCurrencyAmount(value, currency)`（通用格式化，USD 保持 `$xx.xx`；无效币种回退为纯数值）、`formatOpenproviderDate`（保留上游原文）。
- 分页状态在弹窗组件内按视图保存 `{ page, pageSize }`；刷新成功后重置当前视图页码并丢弃其他视图缓存。

## 失败与回滚

- 所有外部财务请求均为只读 GET（除既有登录认证）；关闭弹窗或接口失败不会产生外部副作用或需要清理的本地数据。
- 代码回滚只需移除新组件、hooks、路由、共享 schema 与 provider billing 文件，无数据库迁移或历史数据需要清理。
- 若 OpenProvider 限流或响应结构变化，用户看到明确错误与手动重试；可通过 `OPENPROVIDER_API_BASE` 指向 fixture 验证，不自动重试、不降级到写操作。

## 验证

- 单元/集成：fixture HTTP 替身覆盖摘要与三类列表成功、空发票（无 `results`）、分页 limit/offset、金额/币种回退、日期原文、URL 安全过滤、无效结构、401/10005、429、5xx/网络/超时/畸形响应、无自动重试、登录 token 复用、凭据回显脱敏；路由覆盖认证、404、422 `BILLING_UNSUPPORTED`、400 非法分页参数、`Cache-Control: no-store`、不修改账号/域名。
- 实际入口：`pnpm check`、`pnpm build` 后重启当前服务实例；在账号页对真实 live OpenProvider 账号打开账单弹窗，读取真实余额与至少支付记录/交易记录（发票为空时验证空态），全部为只读请求；检查浏览器控制台无 error，服务端日志无 warn/error 与 4xx/5xx，响应/日志/浏览器存储无凭据与账单值，SQLite 无新增表/迁移且账号/域名数据未变；记录实际入口、时间、量测与截图检查结果。
- 验证结果（2026-12-17）：实现与真实只读走查通过；表头重叠、单元格边界、默认/最小列宽、交互持久化、1280/390 响应式与焦点恢复量测以及日志/存储/数据库检查证据见 [SPEC-0009 验证证据](../specs/0009-openprovider-billing.md#验证证据)。
