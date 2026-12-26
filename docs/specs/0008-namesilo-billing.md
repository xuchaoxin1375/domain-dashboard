## SPEC-0008：NameSilo 账单查询

- 状态：Implemented（2026-12-17 已实现并完成真实只读验证；界面交付待用户验收后提交 Git）
- 日期：2026-12-17
- 关联：[设计说明（兼任机制图）](../design/namesilo-billing.md)、[NameSilo 真实接入](0007-namesilo-live.md)、[API 契约](../design/api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)

### 目标与用户结果

- 目标：在现有账号控制台内为真实 NameSilo 账号增加只读账单查询，让用户查看账户余额、历史订单列表与单笔订单明细。
- 用户/角色：在本地控制台维护多家注册商域名的单用户管理员。
- 成功结果：账号页 live NameSilo 账号行出现“账单”入口；打开弹窗后显示 USD 余额、历史订单列表，并可选择订单查看摘要与行项目明细；全部操作只读，不触发充值/下单/续费/修改域名，不持久化账单数据。

### 范围

- 包含：
  - 共享契约：账单总览、订单摘要、订单行项目、订单明细的 Zod schema 与类型。
  - 服务端 NameSilo 账单适配器：`getAccountBalance`、`listOrders`、`orderDetails` 客户端调用、字段规范化、排序、串行节流与错误映射。
  - 服务端账号路由：`GET /api/v1/accounts/:id/billing` 与 `GET /api/v1/accounts/:id/billing/orders/:orderNumber`，含账号资格校验、参数校验、错误状态与 `Cache-Control: no-store`。
  - 账号页 live NameSilo 行“账单”按钮与 `NamesiloBillingDialog` 弹窗：余额摘要、订单表、订单明细、加载/空/错误/重试状态、刷新、响应式与可访问性。
  - 订单表复用共享表格协议与 `NAMESILO_ORDER_COLUMNS` 列配置；账号表操作列宽度适配新按钮。
  - 单元/集成测试、实际入口真实只读验收、日志与浏览器存储检查、相关文档同步。
- 不包含：
  - `addAccountFunds`、充值、下单、续费、转移、退款或其他写操作。
  - PDF 发票/税务账单下载；NameSilo API 未提供对应操作。
  - 日期筛选、分页、搜索、排序交互、账单导出与账单持久化缓存。
  - 其他注册商或 Mock 账号的账单；通用 `ProviderAdapter`/`ProviderCapabilities` 扩展。
  - 数据库表/迁移、账号状态或域名缓存修改、后台轮询、自动重试。
- 支持范围：现有 Web 控制台（桌面与窄屏浏览器、局域网入口）；仅 `kind=live` 且 `provider=namesilo` 账号。

### 约束与正确结果依据

- 数据不变量：
  - 所有 NameSilo 请求使用 `https://www.namesilo.com/apibatch`（测试可用 `NAMESILO_API_BASE` 覆盖）、`GET`、`version=1&type=json&key=<API_KEY>`；操作名为 `getAccountBalance`、`listOrders`、`orderDetails`；成功业务码 `300`。
  - 账单查询使用服务端已保存的 NameSilo 凭据；API Key 仅留在服务端请求 URL 中，不进入前端响应、错误消息、日志或浏览器存储。
  - 余额与订单金额规范化为十进制字符串并标注 `currency: "USD"`；`orderDate` 保留 NameSilo 返回文本，不做时区换算；订单列表按下单时间倒序、时间相同按订单号倒序。
  - 账单请求与所有 NameSilo 请求共用进程级 `namesilo:ip` 串行节流队列（2026-12-26 起，见 SPEC-0045），首个请求不额外等待，之后按请求开始时间间隔不小于 `NAMESILO_DETAIL_DELAY_MS`（默认 1000ms）；不自动重试，失败后仅由用户点击“刷新/重试”发起新请求。
  - 只读：不调用任何 NameSilo 写操作；不写 SQLite；不修改账号 `status`、`lastError*`、`lastCheckedAt`、域名缓存或同步任务。
  - 响应设置 `Cache-Control: no-store`；账单数据不写日志值、不写入 `localStorage`/`sessionStorage`；表格列宽偏好仍只保存列宽数值。
  - 订单表复用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth` 共享协议；列配置集中 `table-prefs.ts`，按列 id 持久化宽度。
- 错误与恢复：
  - 未知账号返回 `404 NOT_FOUND`；Mock 或非 NameSilo 账号返回 `422 BILLING_UNSUPPORTED`；订单号非 1–20 位数字返回 `400 VALIDATION_ERROR` 且不请求上游（实测上游缺少参数也返回 `code=110`，与认证错误共码，必须本地校验避免误分类）。
  - NameSilo 认证失败（HTTP 401/403 或 `code=110`）映射 `422 PROVIDER_AUTH`；HTTP 429 映射 `422 PROVIDER_RATE_LIMITED`；`orderDetails` 的 `code=210` 映射 `422 PROVIDER_REJECTED` 并显示“订单不存在，或不属于当前 NameSilo 账号。”；其他业务拒绝映射 `422 PROVIDER_REJECTED`；5xx/网络/超时/畸形响应映射 `502 PROVIDER_ERROR` 或 `PROVIDER_UNAVAILABLE`。
  - 首次加载失败显示错误与“重试”；刷新失败保留上次成功结果并显示内联错误；明细失败只影响明细面板；以上均不自动重试、不修改本地账号状态。
  - 关闭弹窗即丢弃账单与明细查询内存缓存；重新打开会重新请求。
- 质量目标：真实只读总览包含 2 次串行上游请求（默认间隔 1000ms），在正常网络下 3 秒内可显示；账单弹窗在 1280 与 390 视口可完成余额、订单列表与明细查看，无页面级横向溢出；订单表交互与列宽协议按共享表格验收。
- 正确结果依据：NameSilo 官方 API Reference（`getAccountBalance`、`listOrders`、`orderDetails`、响应码）、NameSilo 官方 `/apibatch` 批量政策与每 IP 每秒 1 次建议、2026-12-17 对现有 NameSilo 账号的只读探测（`getAccountBalance` 返回 HTTP 200 + `code=300` + `balance`；`listOrders` 无分页参数返回 `order` 数组，2 条记录字段 `order_number`/`order_date`/`method`/`total`；`orderDetails` 返回订单摘要与 `order_details` 数组，行项目字段 `description`/`years_qty`/`price`/`subtotal`/`status`；未知订单号返回 HTTP 200 + `code=210`；缺少参数返回 `code=110`），以及项目 `DESIGN.md`、[前端表格设计与开发规范](../design/frontend-table-design.md)。

### 验收条件

- AC-01 [MUST]：Given 账号页存在 live NameSilo 账号、其他注册商账号与 Mock 账号，When 查看并操作账号表操作列，Then 仅 live NameSilo 行显示“账单”按钮；点击后打开“NameSilo 账单”弹窗并显示账号标签、只读说明与 NameSilo 徽标；Mock/其他注册商不显示入口，直接请求服务端返回 `422 BILLING_UNSUPPORTED`；账号表仍复用现有共享表格，操作列宽度调整后按钮不挤压、表头/单元格不溢出。
- AC-02 [MUST]：Given live NameSilo 账号，When 打开账单弹窗或点击“刷新”，Then 服务端依次调用 `getAccountBalance` 与 `listOrders`（均为 `/apibatch` GET，带规定参数，两次请求间隔不小于配置值），返回 `balance` 十进制字符串、`currency="USD"`、按时间倒序的 `orders`、`fetchedAt` 与 `Cache-Control: no-store`；界面显示 `$xx.xx` 余额、查询时间与订单行；余额为 0 显示 `$0.00`；空订单显示“暂无订单记录”；刷新成功后清空当前选中明细与明细缓存；全过程不调用任何 NameSilo 写操作。
- AC-03 [MUST]：Given 弹窗已加载订单列表，When 点击某订单“查看”，Then 请求 `orderDetails?order_number=<orderNumber>` 并显示订单摘要与行项目（说明、年限、单价、小计、状态），下单时间按 NameSilo 原文本展示不做时区换算；当前订单行高亮；同弹窗内重复选择同一订单不重复请求，切换订单显示对应明细；明细失败只影响明细面板并提供重试；不自动请求未选择订单的明细。
- AC-04 [MUST]：Given 上游返回认证失败、限流、`code=210`、其他非 300、5xx/网络超时或畸形余额/结构，或请求携带非法订单号，When 执行账单查询，Then 按约定映射错误状态与可读消息且不自动重试；非法订单号本地返回 400 不请求上游；错误响应、日志、浏览器存储与界面不出现 API Key 或完整带 key URL；业务数据不进入日志、数据库与浏览器持久化存储；账单查询不修改账号状态/域名缓存；刷新失败保留上次成功结果并显示内联错误，首次加载失败显示错误与重试。
- AC-05 [MUST]：Given 共享契约与服务端路由，When 调用账单接口，Then 两接口要求认证、返回规定 schema 并带 `Cache-Control: no-store`；未知账号返回 404，非 live NameSilo 返回 422 `BILLING_UNSUPPORTED`，非法订单号返回 400；空列表、单对象订单/明细形态与数值字符串被正确规范化；无法解析的余额或订单结构返回 `PROVIDER_ERROR`；不新增数据库表或迁移，既有账号/域名/同步/导出接口行为不变。
- AC-06 [MUST]：Given 账单弹窗已实现，When 在 1280 与 390 视口检查，Then 订单表使用共享 `.data-table` 协议与 `NAMESILO_ORDER_COLUMNS`，默认/最小列宽、拖动/方向键/Enter/双击恢复与关闭重开/刷新持久化按列 id 生效；表头文案与列宽把手矩形重叠为 0，单元格子元素不越过内容盒且保留 `title` 完整值，选中行与粘性操作列背景不透明；宽屏左右分栏、窄屏单列且仅表内横向滚动、无页面级横向溢出；关闭按钮/Esc/遮罩关闭后焦点回到触发按钮；状态不只靠颜色表达。
- AC-07 [MUST]：Given 实现完成，When 运行 `pnpm check` 与 `pnpm build` 并重启实际服务实例加载最新构建，Then 类型检查、lint、全部测试与首屏预算通过；在实际入口账号页对真实 live NameSilo 账号打开账单弹窗，读取真实余额、订单列表与至少 1 条真实订单明细（均为只读 GET，不执行写操作）；浏览器控制台无 error，服务端日志无 warn/error 与 4xx/5xx，日志/响应/浏览器存储均不含 API Key，日志不含余额/订单金额等账单值；文档同步并回写实际入口地址、命令退出码与走查证据。

### 风险与恢复边界

- 影响面：共享 Zod schema/类型、NameSilo provider 账单模块与现有 `api.ts` 错误分类复用、账号路由、账号页操作列、新建账单弹窗与订单表列配置、前端 query/client、相关测试与文档；不修改数据库结构、同步任务模型或其他注册商适配器。
- 风险等级：L2（新增只读外部财务查询、凭据使用与敏感信息展示；无外部写入、无本地数据迁移；通过 fixture、路由测试、真实只读验收与日志/存储检查收敛）。
- 恢复边界：无数据库或外部副作用，代码回滚即可移除功能；不产生待清理的账单缓存或导出文件；若上游限流或响应异常，用户看到错误并手动重试，不自动重试、不切写操作。

### 设计说明

实现方案、界面结构、表格复用清单、API 映射、机制图、安全与失败恢复见 [NameSilo 账单查询](../design/namesilo-billing.md)。

### 任务

- T-01：实现 NameSilo 账单客户端、数据规范化与共享契约。
  - AC：AC-02、AC-03、AC-04、AC-05
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts`、`apps/server/src/providers/namesilo/billing.ts`、`apps/server/src/providers/namesilo/api.ts`（仅必要复用/类型扩展）及 provider 测试
  - 完成：fixture 覆盖余额/订单/明细成功、空与单对象形态、排序、节流顺序、210/认证/限流/5xx/超时/畸形响应、无自动重试与错误不回显 key
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm --filter @domain-dashboard/shared test`
  - 证据：E1（`apps/server/test/namesilo-billing.test.ts` 与 provider 用例覆盖成功、空/单对象、排序、串行间隔、210/认证/限流/5xx/网络/畸形响应、无自动重试与错误回显 key 脱敏；shared schema 测试通过）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：接入账号账单路由、资格校验、错误状态与缓存响应头。
  - AC：AC-01、AC-04、AC-05
  - 依赖：T-01
  - 范围：`apps/server/src/routes/accounts.ts`、服务端路由测试
  - 完成：两个 GET 接口完成认证、账号/参数校验、`no-store`、错误映射与只读约束，既有账号接口回归通过
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：E1（路由用例覆盖 401 认证、`Cache-Control: no-store`、错误/响应不含 key、404/422 资格、400 非法订单号与不请求上游、错误映射、不修改账号/域名）；E3、E5（真实入口两接口返回 200 且 `no-store`，仅 GET 请求）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：实现账号页“账单”入口、账单弹窗、共享订单表与明细面板。
  - AC：AC-01、AC-02、AC-03、AC-04、AC-06
  - 依赖：T-01、T-02
  - 范围：`apps/web/src/components/NamesiloBillingDialog.tsx`、`apps/web/src/components/Dialog.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/lib/table-prefs.ts`、`apps/web/src/lib/format.ts`、`apps/web/src/styles.css`、相关 Web 测试
  - 完成：入口仅 live NameSilo 可见；弹窗具备余额/订单列表/明细/刷新/加载/空/错误/重试；共享表格协议、响应式与焦点行为达标
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E1（web 账单 helper/列配置 6 项测试）、E2、E3、E4（实际入口 1280/390 走查、量测与持久化验证；`Dialog` 焦点恢复经关闭按钮/Esc/遮罩复验）、E6（未在真实入口触发的失败/空态分支说明）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：完成文档、真实只读验收、日志/存储检查并回写规格。
  - AC：AC-07
  - 依赖：T-03
  - 范围：`README.md`、`docs/design/api-contract.md`、`docs/provider-api-notes.md`、`docs/design/namesilo-billing.md`、`docs/specs/0008-namesilo-billing.md`、`docs/specs/README.md`
  - 完成：文档与实现一致；`pnpm check`、`pnpm build` 通过；实际入口真实只读走查与安全检查完成；证据与 AC/RTM 状态回写
  - 验证：`pnpm check`、`pnpm build`、实际入口 `http://192.168.1.22:8765/`（重启后健康检查实际运行地址）走查
  - 证据：E1–E6（文档同步；命令退出码 0；实际入口与只读走查；日志/响应/存储/数据库检查；反写本规格）
  - 状态：VERIFIED
  - 下一步：等待用户验收界面与真实只读结果
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认范围；现有账号表与 provider 规则 | `AccountsPage.tsx`、`NamesiloBillingDialog.tsx`、`routes/accounts.ts` | test/manual/量测 | E1（路由资格/不支持/鉴权测试）、E3（账号表仅 `zqymgm9898` 显示“账单”；操作列 280px，按钮均在单元格内无裁剪；页级无横向溢出） | PASS |
| AC-02 | NameSilo API Reference；2026-12-17 只读探测；官方 `/apibatch` 政策 | `providers/namesilo/billing.ts`、`routes/accounts.ts`、`NamesiloBillingDialog.tsx` | test/manual | E1（余额/订单规范化、空与单对象、倒序、串行间隔、`no-store`、无写操作）；E3（真实余额 `$38.00 USD`、2 笔订单、刷新清空选中明细并重新请求）；E6（零余额/空订单界面未在真实账号触发，由 fixture 与组件分支覆盖） | PASS |
| AC-03 | NameSilo API Reference（`orderDetails`）；2026-12-17 只读探测 | `providers/namesilo/billing.ts`、`routes/accounts.ts`、`NamesiloBillingDialog.tsx` | test/manual | E1（`orderDetails` 规范化、`code=210` 映射、未知订单 422）；E3（真实订单 `28741426` 摘要与行项目、当前行 `.is-active`、同订单重复点击不重复请求、切换订单请求对应明细、明细响应带 `no-store`） | PASS |
| AC-04 | NameSilo 响应码与限流政策；项目错误与隐私约定 | `providers/namesilo/billing.ts`、`routes/accounts.ts`、`queries.ts` | test/manual | E1（401/110、429、210、其他非 300、5xx/网络/畸形响应、非法订单号本地 400、不重试、错误与日志不泄漏 key、不改账号/域名、key 回显脱敏）；E5（响应/日志/存储均无 key，日志无账单值，无 warn/error 与 4xx/5xx）；E6（首次失败/刷新失败/明细失败界面分支未在真实健康上游触发） | PASS |
| AC-05 | 项目 API 契约；官方 `listOrders`/`orderDetails` JSON 形态 | `packages/shared/src/schemas.ts`、`routes/accounts.ts` | test | E1（认证、`no-store`、404/422/400、空列表与单对象、数值字符串、畸形响应 502、无新增表/迁移、既有接口测试回归） | PASS |
| AC-06 | `DESIGN.md`、[前端表格设计与开发规范](../design/frontend-table-design.md) | `NamesiloBillingDialog.tsx`、`Dialog.tsx`、`table-prefs.ts`、`styles.css` | test/manual/量测 | E1（列宽安全区测试）；E4（默认/最小列宽、表头把手重叠 0、单元格不越界、拖拽/方向键/Enter/双击恢复与持久化、1280 左右分栏与 390 单列仅表内滚动、焦点保持与三种关闭方式焦点恢复） | PASS |
| AC-07 | 项目交付门禁；用户允许真实只读验证 | 全量检查、实际入口、文档 | test/build/manual | E1、E2、E3、E4、E5、E6；实际运行实例入口 `http://192.168.1.22:8765/`（重启后健康检查通过，PID 29516），`pnpm check`/`pnpm build` 退出码 0；文档同步完成 | PASS |

### 验证证据

- E1：`pnpm check` 退出码 0。shared 7/7 文件、24/24 测试；server 35/35 文件、289 通过 + 2 跳过（含 `test/namesilo-billing.test.ts` 18 项）；desktop 5/5 文件、21/21；web 4/4 文件、21/21（含 `test/namesilo-billing.test.ts` 6 项）；ops 20、package-windows 5、package-electron 6；Biome 0 error（220 条既有 warning + 2 条配置弃用 info）。
- E2：`pnpm build` 退出码 0。首屏预算检查通过（`assets/index-BWZF8WGy.js` 353.97 kB minified / 109.49 kB gzip；`assets/index-iImVvhFM.css` 115.18 kB minified / 20.24 kB gzip）。
- E3：实际入口 `http://192.168.1.22:8765/`（`node scripts/ops.mjs restart --host 192.168.1.22 --port 8765` 重启加载最新构建，健康接口 `status=ok`、版本 `0.2.1`，服务进程 PID 29516，ops 父进程 PID 21392，`127.0.0.1:8765` 未监听），2026-12-17 17:56–18:03 在 Edge 经 browse relay 走查：
  - 账号页 1280×900：账号表 `.account-table` 操作列 `thead`/`td` 宽度均为 280px；仅 live NameSilo 行 `zqymgm9898` 显示“账单”按钮（共 5 个操作按钮），其他行 4 个；`zqymgm9898` 行按钮横向范围 969–1197 均在该行操作单元格 280px 内且 `scrollWidth=clientWidth=280`，无按钮裁剪或换行；页面 `documentElement.scrollWidth=clientWidth=1270`，无页面级横向溢出。
  - 点击“账单”打开“NameSilo 账单”弹窗：显示账号标签与只读说明、`NameSilo` 徽标、余额 `$38.00 USD`、查询时间 `2026年12月17日 17:56`、2 笔订单（`28741426` 2026-12-16 03:39:33 Account Funds `$12.00`；`28741142` 2026-12-16 03:05:08 Nicky `$50.00`）。`GET /api/v1/accounts/cb6b2a8e-f184-4144-a317-a22f367d9325/billing` 状态 200、`Cache-Control: no-store`，耗时约 4.3–4.6 秒。
  - 点击订单 `28741426`“查看”：`GET .../billing/orders/28741426` 状态 200、`Cache-Control: no-store`，明细显示订单号/下单时间/支付方式/订单金额 `$12.00` 与行项目 `agrarhaustierde.com - Registration`（`$12.00`、年限 1 年、单价 `$12.00`、Processed）；该行 `tr.is-active`，焦点保持在触发“查看”按钮；同一订单再次点击未新增请求（网络计数保持 6）。
  - 刷新：点击“刷新”触发新的概览请求（网络计数 5），成功后选中明细与 `.is-active` 清除、明细面板回到“选择一笔订单查看明细”；关闭后重新打开会重新请求概览（网络计数 1→2→3）。
  - 关闭与焦点：关闭按钮（初始焦点）、Esc（焦点位于列宽把手时）、点击遮罩三种方式均关闭弹窗并把焦点恢复到 NameSilo 行的“账单”触发按钮。
  - 390×844 窄屏：余额、订单表、明细依次堆叠（订单区 top 251、bottom 419，明细 top 435）；页面 `body.scrollWidth=clientWidth=380`，无页面级横向溢出；订单表在 `.table-scroll` 内横向滚动（client 364 / scroll 612），选中行操作按钮固定在可视区内（left 313–357）；行项目标题在卡片内正常换行（`white-space: normal`、`overflow-wrap: anywhere`），未超出卡片；截图已人工检查。
- E4：订单表共享协议与交互量测（1280 宽）：
  - 复用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth`；`NAMESILO_ORDER_COLUMNS` 默认/最小列宽为订单号 116/104、下单时间 172/152、支付方式 124/112、金额（USD） 124/116，尾随 `.col-actions` 固定 76px。
  - 清空 `namesilo-billing:orders` 后重新打开：表头/列宽为 116/172/124/124，并写入持久化 `{"orderNumber":116,"orderDate":172,"method":124,"total":124}`；刷新页面后读取已持久化偏好（曾验证 `124/172/124/124`）；关闭重开保持 `136/172/116/124`。
  - 交互：拖动订单号把手 +20px → 仅订单号 116→136；支付方式把手 `ArrowLeft` → 仅支付方式 124→116；`Home` → 订单号最小 104，再按 `ArrowLeft` 保持 104；`End` → 订单号最大 200；`Enter` → 订单号恢复默认 116（其他列不变）；双击支付方式把手 → 支付方式恢复默认 124（其他列不变）；每次变化同步更新 localStorage。
  - 最小列宽下四列表头 `.th-label` 与 `.col-resizer` 矩形重叠面积均为 0，表头文案无溢出；所有表体单元格子元素均在内容盒内，支付方式 `Account Funds` 在 112px 最小列宽下省略并保留完整 `title`；选中行及粘性 `.col-actions` 背景不透明（`rgb(232, 240, 252)`）。1280 下订单区 152–793 与明细区 809–1118 左右分栏；390 下堆叠且页面无溢出。
  - 截图：1280 双栏与 390 窄屏最终构建截图已查看，布局、省略/换行、选中行、横向滚动条与焦点状态符合预期。
- E5：只读、隐私与日志检查（2026-12-17 17:56–18:03 本轮实际入口）：
  - 网络捕获：账单请求全部为 `GET`（概览 `/billing` 与明细 `/billing/orders/<orderNumber>`），无请求体、无 `Authorization`/API Key 请求头（仅会话 Cookie），响应状态 200、`Cache-Control: no-store`、`Content-Type: application/json; charset=utf-8`；概览响应 349 字节、明细响应 353 字节，响应 JSON 字段仅为契约字段，不含 `key` 查询参数、`apiKey`/`key` 字段或错误信息；无任何 NameSilo 写操作。
  - 浏览器控制台：0 error，仅 2 条既有 `Origin-Agent-Cluster` warning（与账单无关）。
  - 浏览器存储：`localStorage` 中与账单相关的只有 `namesilo-billing:orders`（仅列宽数值），其余为既有表格/导入/侧栏偏好；`localStorage`/`sessionStorage` 值中不含余额、订单号、金额、支付方式或明细文本；`document.cookie` 为空（会话 Cookie 为 HttpOnly）；`IndexedDB` 无数据库、`caches` 为空。
  - 服务端日志（本轮重启实例输出与 stderr 文件）：124 条 JSON 日志全部 `level=30`，无 warn/error，无 4xx/5xx；账单路由因 `logLevel: "warn"` 不输出逐请求 URL 日志，仅显式记录 `accountId`/`provider`/`operation`/`orderCount` 或 `itemCount`/`durationMs`（7 条 overview、3 条 detail）；stderr 仅 2 行 ops 启动/停止提示；用配置目录 64 位 `api_key` 在内存中比对日志全文无命中（未输出 key），日志中亦无余额/金额/支付方式/明细文本/订单号/`apibatch`/`key=`/`apiKey`。
  - SQLite 只读核对：现有表为 `domains`、`nameserver_*`、`operation_items`、`operations`、`provider_accounts`、`schema_migrations`、`sessions`、`settings`，无 billing/order 相关表或列；迁移仍为 `0000`–`0005` 共 6 个；`provider_accounts` 26 行、`domains` 880 行；NameSilo 账号 `updated_at`/`last_checked_at`/`last_list_sync_at` 均为 `1797496566022`（早于本轮账单验证）、`last_error_at=null`，关联域名 1 个，未被账单查询修改。
- E6：未执行/边界说明：
  - 真实 NameSilo 账号当前有 2 笔订单且上游正常，因此零余额 `$0.00`、空订单“暂无订单记录”、首次加载失败错误与重试、刷新失败内联错误、明细失败与重试、所选订单刷新后不存在等界面分支未在真实浏览器中触发；这些分支已在组件中实现，并由 provider/路由/helper 单测与代码走查覆盖，属于本次真实验证的已知边界。
  - NameSilo 写入（`addAccountFunds`、下单、续费、转移、退款、NS 修改）未实现也未调用；NS 写入仍仅按 SPEC-0007 的 fixture 验证边界。

### 规格变更记录

- 2026-12-17：创建 SPEC-0008 与设计说明；范围为用户确认的“余额 + 订单列表/详情”只读账单查询，当前为 Draft，待用户确认设计与规格后再实现。
- 2026-12-17：确认设计后实现并完成真实只读验证；补充 `Dialog` 统一焦点恢复与账单路由日志降噪/错误 key 脱敏；`pnpm check`、`pnpm build` 与实际入口走查通过，状态更新为 Implemented（界面交付待用户验收后提交 Git）。
- 2026-12-26：按 [SPEC-0045](0045-sync-rate-limit-optimization.md) 将账单请求并入 `namesilo:ip` 进程级共享节流队列（与同步/写入/回读共用），改为按请求开始时间默认 1000ms 间隔、首请求不额外等待；账单字段、错误与不自动重试语义不变。
