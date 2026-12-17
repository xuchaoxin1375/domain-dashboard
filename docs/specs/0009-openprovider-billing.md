## SPEC-0009：OpenProvider 账单查询

- 状态：Implemented（2026-12-17 已实现并完成真实只读验证；界面交付待用户验收后提交 Git）
- 日期：2026-12-17
- 关联：[设计说明（兼任机制图）](../design/openprovider-billing.md)、[OpenProvider 真实接入](../design/openprovider-live.md)、[NameSilo 账单查询](0008-namesilo-billing.md)、[API 契约](../design/api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)

### 目标与用户结果

- 目标：在现有账号控制台内为真实 OpenProvider 账号增加只读账单查询，让用户查看账户余额、预留余额与交易/支付/发票记录。
- 用户/角色：在本地控制台维护多家注册商域名的单用户管理员。
- 成功结果：账号页 live OpenProvider 行出现“账单”入口；打开“OpenProvider 账单”弹窗后显示按账户币种格式化的余额、预留余额、查询时间，并可在“交易记录 / 支付记录 / 发票”三个视图间切换查看分页列表；全部操作只读，不触发充值、支付、下单、续费或修改任何账号/域名数据，不持久化账单数据。

### 范围

- 包含：
  - 共享契约：OpenProvider 账单摘要、交易、支付、发票与列表响应 schema/类型。
  - 服务端 OpenProvider 账单适配器：`/resellers?with_settings=true`、`/transactions`、`/payments`、`/invoices` 只读调用与字段规范化、分页参数、URL 安全过滤、错误脱敏。
  - 服务端账号路由：`GET /api/v1/accounts/:id/billing/openprovider` 与 `GET /api/v1/accounts/:id/billing/openprovider/{transactions|payments|invoices}`，含资格校验、`limit`/`offset` 校验、错误状态、`Cache-Control: no-store` 与元数据日志。
  - 账号页 live OpenProvider 行“账单”按钮与 `OpenproviderBillingDialog` 弹窗：摘要、刷新、三视图分段切换、三张共享表格、服务端分页、加载/空/错误/重试状态、响应式与可访问性。
  - 列配置 `OPENPROVIDER_TRANSACTION_COLUMNS`、`OPENPROVIDER_PAYMENT_COLUMNS`、`OPENPROVIDER_INVOICE_COLUMNS` 与列宽持久化；通用币种格式化与前端辅助函数。
  - 单元/集成测试、真实只读走查、日志/响应/存储/数据库检查与相关文档同步。
- 不包含：
  - 任何 OpenProvider 财务写操作（充值、支付、下单、续费、退款）及域名/NS/联系人/DNS 写操作；除复用既有登录换 token 的 `POST /auth/login` 外仅只读 GET。
  - 账单导出、PDF 下载代理、按日期筛选、搜索、排序交互；发票“查看”仅以新标签页打开经过协议校验的 OpenProvider 原始链接。
  - 记录详情页/弹窗；Mock/其他注册商账单；通用 `ProviderAdapter`/`ProviderCapabilities` 扩展。
  - 数据库表/迁移、账号状态/域名缓存/同步任务修改、后台轮询、自动重试。
- 支持范围：现有 Web 控制台（桌面与窄屏浏览器、局域网入口）；仅 `kind=live` 且 `provider=openprovider` 账号。

### 约束与正确结果依据

- 数据不变量：
  - 账单请求复用 `openProviderRequest`（Bearer token、登录缓存、超时与既有错误分类）；摘要调用 `GET https://api.openprovider.eu/v1/resellers?with_settings=true`，列表调用 `GET /v1/transactions|payments|invoices?limit=<n>&offset=<n>`；不发送 `order`/`order_by`（实测返回 `code=871`），不传 `with_settings=1`（实测返回 `code=80`）。
  - 余额、预留余额与各类金额规范化为十进制字符串；币种为 3 位大写字母，摘要币种取 `settings.currency`；单条金额/币种优先取 `*.reseller`，缺失/无效回退 `*.product`。
  - 时间文本保留 OpenProvider 原始 `YYYY-MM-DD HH:mm:ss`，不做时区换算；列表按上游返回顺序展示，不本地重排。
  - 空列表形态兼容 `results` 缺失（实测空发票响应仅 `{ total: 0 }`）；`results` 存在但非数组、`total` 非非负整数或关键金额不可解析视为畸形响应返回 `PROVIDER_ERROR`。
  - 发票 URL 仅接受 `http:`/`https:` 且长度 ≤ 2048，其余规范化为 `null`。
  - 只读：不调用任何 OpenProvider 写操作；不写 SQLite；不修改账号 `status`、`lastError*`、`lastCheckedAt`、域名缓存或同步任务；不把 48 小时 token 写入数据库。
  - 响应设置 `Cache-Control: no-store`；账单值不写日志、不写 `localStorage`/`sessionStorage`；列宽偏好只保存像素数值。
  - 三个视图的表格复用 `.data-table`、`table-layout: fixed`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth`、`.col-actions` 共享协议；列配置集中 `table-prefs.ts`，按列 id 持久化。
- 错误与恢复：
  - 未知账号返回 `404 NOT_FOUND`；Mock 或非 OpenProvider 账号返回 `422 BILLING_UNSUPPORTED`；`limit`/`offset` 非整数、越界返回 `400 VALIDATION_ERROR` 且不请求上游。
  - 认证失败（HTTP 401/403 或 `code=10005`）映射 `422 PROVIDER_AUTH`；限流（HTTP 429 或 `desc` 含 `limit`）映射 `422 PROVIDER_RATE_LIMITED`；HTTP 422 映射 `422 PROVIDER_REJECTED`；5xx/网络/超时/畸形响应映射 `502 PROVIDER_ERROR` 或 `502 PROVIDER_UNAVAILABLE`；错误文本不回显凭据，必要时替换为 `[redacted]`。
  - 首次摘要失败显示错误与“重试”；列表失败只影响该视图并保留摘要与其他视图；刷新失败保留上次成功数据并显示内联“刷新失败”与“重试”且不自动重试。
  - 关闭弹窗即丢弃全部 OpenProvider 账单查询内存缓存；重新打开重新请求摘要与默认视图第 1 页。
- 质量目标：真实只读请求在正常网络下摘要与默认列表可快速显示；三视图在 1280 与 390 视口可完成切换、翻页与空态检查，无页面级横向溢出；订单/账单表格按共享表格协议验收。
- 正确结果依据：OpenProvider 官方 REST API 规范（`/v1/resellers`、`/v1/invoices`、`/v1/payments`、`/v1/transactions` 的字段、参数与分页）、2026-12-17 对配置目录 OpenProvider 账号的只读探测（`with_settings=true` 返回 `balance`/`reserved_balance`/`settings.currency=USD`；支付 `total=15` 含 `amount.reseller`；交易 `total=73` 含 `subject`/`action`/`object_type`/`total.reseller`；发票 `total=0` 且无 `results`；`order`/`order_by` 返回 `code=871`），以及项目 `DESIGN.md`、[前端表格设计与开发规范](../design/frontend-table-design.md)。

### 验收条件

- AC-01 [MUST]：Given 账号页存在 live OpenProvider 账号、其他注册商账号与 Mock OpenProvider 账号，When 查看并操作账号表操作列，Then 仅 live OpenProvider 行显示“账单”按钮（位于“测试连接”后、“编辑”前），操作列仍为 280px 且按钮不挤压/不溢出；点击后打开“OpenProvider 账单”弹窗并显示账号标签、只读说明与 OpenProvider 徽标；Mock/其他注册商不显示入口，直接请求服务端返回 `422 BILLING_UNSUPPORTED`。
- AC-02 [MUST]：Given live OpenProvider 账号，When 打开账单弹窗或点击“刷新”，Then 摘要请求 `/resellers?with_settings=true` 并以 `Cache-Control: no-store` 返回 `balance`、`reservedBalance`、`currency`、`fetchedAt`；界面按币种格式化显示账户余额、预留余额与查询时间；打开时并行请求摘要与默认“交易记录”第 1 页且不请求其他视图；刷新成功后重新请求摘要与当前视图第 1 页并丢弃其他视图缓存；刷新失败保留旧数据并显示内联错误与重试；全过程无财务写操作、无账号/域名/数据库修改。
- AC-03 [MUST]：Given 弹窗已打开，When 切换“交易记录/支付记录/发票”视图、翻页、调整每页条数或处理后端空/错状态，Then 仅首次切换时请求对应列表（`limit`/`offset`），切换回已访问视图复用缓存与页码；标签在加载后显示 `total`；三视图分别按约定的共享表格列展示规范化记录（金额+币种、原始时间、动作/对象类型/说明/数量、方式/状态、发票号与安全链接）；每页条数 10/20/50 默认 10，翻页/边界/范围文案正确；空列表显示对应空态，列表失败仅视图内显示错误与重试；关闭弹窗丢弃缓存，重新打开重新请求。
- AC-04 [MUST]：Given 上游返回认证失败、限流、业务拒绝、5xx/网络超时或畸形结构，或客户端传入非法 `limit`/`offset`，When 执行账单查询，Then 按约定映射错误状态与可读中文消息且不自动重试（登录 token 既有刷新规则除外）；非法分页参数本地返回 400 不请求上游；错误响应、日志、浏览器存储与界面不出现用户名、密码、API Token 或带凭据 URL；日志不含余额/金额/方式/说明/时间等账单值；账号状态、域名缓存与同步任务不变。
- AC-05 [MUST]：Given 共享契约与服务端路由，When 调用四个账单接口，Then 均要求认证、返回规定 schema 并带 `Cache-Control: no-store`；未知账号返回 404，Mock/非 OpenProvider 返回 422 `BILLING_UNSUPPORTED`，非法分页参数返回 400；空发票（无 `results`）、金额/币种回退、URL 协议过滤与畸形响应处理正确；不新增数据库表或迁移，既有账号/域名/同步/导出接口行为不变。
- AC-06 [MUST]：Given 账单弹窗三个视图已实现，When 在 1280 与 390 视口检查，Then 三张表使用共享 `.data-table` 协议与 `table-prefs.ts` 列配置；默认/最小列宽满足 `headerFitWidth`，拖动/方向键/Enter/双击恢复与关闭重开/刷新持久化按列 id 生效；表头文案与列宽把手重叠为 0，单元格子元素不越界并保留 `title` 完整值；发票 `.col-actions` 粘右且背景不透明；宽屏单栏表格、窄屏仅表内横向滚动且无页面级横向溢出；关闭按钮/Esc/遮罩关闭后焦点回到“账单”触发按钮；状态不只靠颜色表达。
- AC-07 [MUST]：Given 实现完成，When 运行 `pnpm check` 与 `pnpm build` 并重启实际服务实例加载最新构建，Then 类型检查、lint、全部测试与首屏预算通过；在实际入口账号页对真实 live OpenProvider 账号打开账单弹窗，读取真实余额、交易记录与支付记录（发票为空时验证空态），全部为只读 GET（登录认证除外）；浏览器控制台无 error，服务端日志无 warn/error 与 4xx/5xx，日志/响应/浏览器存储无凭据且日志无账单值；文档同步并回写实际入口地址、命令退出码与走查证据。

### 风险与恢复边界

- 影响面：共享 Zod schema/类型、OpenProvider provider 新账单适配器（复用现有 `api.ts`）、账号路由、账号页“账单”入口、新建 OpenProvider 账单弹窗与三张表格列配置、前端 query/client、测试与文档；不修改数据库结构、同步任务模型或其他注册商代码。
- 风险等级：L2（新增只读外部财务查询、凭据复用与敏感财务信息展示；无外部写入、无本地数据迁移；通过 fixture、路由测试、真实只读验收与日志/存储检查收敛）。
- 恢复边界：无数据库或外部副作用，代码回滚即可移除功能；不产生待清理的账单缓存或导出文件；上游限流或异常时用户看到错误并手动重试，不自动重试、不切换写操作。

### 设计说明

实现方案、页面结构、表格复用清单、API 契约、数据映射、机制图与安全边界见 [OpenProvider 账单查询](../design/openprovider-billing.md)。

### 任务

- T-01：实现 OpenProvider 账单适配器、共享契约与规范化/错误处理。
  - AC：AC-02、AC-03、AC-04、AC-05
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts`、`apps/server/src/providers/openprovider/billing.ts`、OpenProvider provider 测试
  - 完成：摘要与三类列表在 fixture 下正确处理分页、空发票、金额/币种回退、URL 过滤、畸形结构、认证/限流/5xx/网络/超时、无自动重试与凭据脱敏
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm --filter @domain-dashboard/shared test`
  - 证据：E1（`apps/server/test/openprovider-billing.test.ts` 13 项覆盖摘要、三类列表、分页、空发票、金额/币种回退、URL 过滤、畸形响应、认证/限流/5xx/网络/畸形 JSON、登录 token 缓存与 401 刷新一次、凭据脱敏）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：接入 OpenProvider 账单路由、资格校验、分页校验、错误映射与响应缓存头。
  - AC：AC-01、AC-04、AC-05
  - 依赖：T-01
  - 范围：`apps/server/src/routes/accounts.ts`、服务端路由测试
  - 完成：四个 GET 接口完成认证、账号/参数校验、`no-store`、错误映射与只读约束，既有 NameSilo 账单与账号接口不回归
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：E1（路由测试覆盖四项 401 认证、no-store、无凭据响应、404、422 BILLING_UNSUPPORTED、8 类非法分页参数本地 400 不请求上游、错误映射与凭据脱敏、账号行未变更）；E3、E5（实际入口四接口 200 且 no-store，全部 GET）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：实现账号页 OpenProvider“账单”入口、账单弹窗、三视图共享表格与分页。
  - AC：AC-01、AC-02、AC-03、AC-04、AC-06
  - 依赖：T-01、T-02
  - 范围：`apps/web/src/components/OpenproviderBillingDialog.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/lib/table-prefs.ts`、`apps/web/src/lib/format.ts`、`apps/web/src/lib/openprovider-billing.ts`、`apps/web/src/styles.css`、相关 Web 测试
  - 完成：入口仅 live OpenProvider 可见；弹窗具备摘要/刷新/三视图/共享表格/分页/加载/空/错误/重试；响应式、列宽与焦点行为达标
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E1（web OpenProvider 账单 helper/列配置 6 项测试）、E2、E3（实际入口摘要、三视图、分页、刷新与缓存行为）、E4（1280/390 量测、列宽交互与持久化、焦点恢复与截图人工检查）、E6（发票有数据行及失败态界面分支边界说明）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：完成文档、真实只读验收、日志/存储/数据库检查并回写规格。
  - AC：AC-07
  - 依赖：T-03
  - 范围：`README.md`、`docs/design/api-contract.md`、`docs/design/openprovider-billing.md`、`docs/design/openprovider-live.md`、`docs/provider-api-notes.md`、`docs/specs/README.md`、`docs/specs/0009-openprovider-billing.md`
  - 完成：文档与实现一致；`pnpm check`、`pnpm build` 通过；实际入口真实只读走查与安全检查完成；证据与 AC/RTM 状态回写
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E1–E6（文档同步；退出码 0；实际入口与只读走查；日志/响应/存储/数据库检查；反写本规格）
  - 状态：VERIFIED
  - 下一步：等待用户验收界面与真实只读结果
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认范围；现有账号表与 provider 规则 | `AccountsPage.tsx`、`OpenproviderBillingDialog.tsx`、`routes/accounts.ts` | test/manual/量测 | E1（资格/不支持/鉴权路由测试）、E3（仅 live OpenProvider 与 NameSilo 行显示“账单”；OpenProvider 行 280px 操作单元格内 5 个按钮均不溢出；弹窗标题/只读说明/徽标正确） | PASS |
| AC-02 | OpenProvider 官方 `/resellers` 规范；2026-12-17 只读探测 | `providers/openprovider/billing.ts`、`routes/accounts.ts`、`OpenproviderBillingDialog.tsx` | test/manual | E1（摘要/回退/错误/401 刷新一次测试）；E3（真实 `$4.26 USD` 余额、预留 `$0.00 USD`、查询时间；打开请求摘要+默认交易页；刷新重拉摘要+当前视图第 1 页并丢弃其他视图缓存）；E6（刷新失败/首次摘要失败界面分支未真实触发，测试与代码覆盖） | PASS |
| AC-03 | OpenProvider 官方 `/transactions`/`/payments`/`/invoices` 规范；2026-12-17 只读探测 | `providers/openprovider/billing.ts`、`routes/accounts.ts`、`OpenproviderBillingDialog.tsx`、`queries.ts` | test/manual | E1（三类列表规范化、分页、空发票、URL 过滤、畸形响应）；E3（交易 73、支付 15、发票 0；标签计数；切换支付/发票各 1 次请求、切回复用缓存不请求；翻页/条数切换/刷新后状态；关闭重开重新请求）；E4（三视图列渲染、支付/交易真实行与发票空态）；E6（有数据发票行与错误界面边界） | PASS |
| AC-04 | OpenProvider 错误响应与限流规则；项目隐私约定 | `providers/openprovider/billing.ts`、`routes/accounts.ts`、`openprovider-billing.ts` | test/manual | E1（认证/限流/拒绝/5xx/网络/畸形 JSON、非法分页本地 400、无额外重试、会话 token 刷新一次、凭据脱敏、账号未变更）；E5（日志/响应/存储无账号、密码、凭据与账单值，无 warn/error/4xx/5xx）；E6（界面失败分支未真实触发） | PASS |
| AC-05 | 项目 API 契约；官方字段与实测空发票形态 | `packages/shared/src/schemas.ts`、`routes/accounts.ts` | test | E1（四接口认证、no-store、404/422/400、空发票缺失 results、金额币种回退、URL 过滤、畸形响应 502、无新增表/迁移、既有测试回归） | PASS |
| AC-06 | `DESIGN.md`、[前端表格设计与开发规范](../design/frontend-table-design.md) | `OpenproviderBillingDialog.tsx`、`table-prefs.ts`、`styles.css` | test/manual/量测 | E1（三组列配置 headerFitWidth 测试）；E4（交易/支付默认与最小列宽、表头把手重叠 0、单元格无越界且全有 title、拖拽/方向键/Home/End/Enter/双击恢复与存储、刷新页面/开关持久化、提交 3 次关闭方式焦点恢复、1280/390 无页面级横向溢出与表内滚动）；E6（发票空列表无表头可交互） | PASS |
| AC-07 | 项目交付门禁；用户允许真实只读验证 | 全量检查、实际入口、文档 | test/build/manual | E1、E2、E3、E4、E5、E6；实际运行实例入口 `http://192.168.1.22:8765/`（PID 22472，健康检查 ok），`pnpm check`/`pnpm build` 退出码 0；文档同步完成 | PASS |

### 验证证据

- E1：`pnpm check` 退出码 0。shared 7/7 文件、24/24 测试；server 36/36 文件、302 通过 + 2 跳过（含 `test/openprovider-billing.test.ts` 13 项）；desktop 5/5 文件、21/21；web 5/5 文件、27/27（含 `test/openprovider-billing.test.ts` 6 项）；ops 20、package-windows 5、package-electron 6；Biome 0 error（220 条既有 warning + 2 条配置弃用 info）。
- E2：`pnpm build` 退出码 0。首屏预算检查通过（`assets/index-Bf7g-FTQ.js` 355.53 kB minified / 109.86 kB gzip；`assets/index-6OaxIn_B.css` 115.32 kB minified / 20.26 kB gzip）。
- E3：实际入口 `http://192.168.1.22:8765/`（`node scripts/ops.mjs restart --host 192.168.1.22 --port 8765` 重启加载最新构建，健康接口 `status=ok`、版本 `0.2.1`，服务进程 PID 22472，ops 父进程 PID 20224），2026-12-17 18:52–18:59 在 Edge 经 browse relay 走查：
  - 账号页 1280×900：live OpenProvider 行与 live NameSilo 行均显示“账单”按钮（5 个操作按钮），操作列 280px 且按钮均在单元格内不裁剪；其他行 4 个按钮无账单入口；页面无横向溢出。
  - 打开“OpenProvider 账单”：显示标题/只读副标题/`OpenProvider` 徽标/账号标签；摘要显示账户余额 `$4.26 USD`、预留余额 `$0.00 USD`、查询时间 `2026年12月17日 18:52`；打开只请求摘要与默认交易记录第 1 页。加载后标签显示 `交易记录（73）`、`支付记录（15）`、`发票（0）`。
  - 交易记录：10 行/页，第 1–10 条共 73 条，分页 1–5 与下一页可用；点击第 2 页请求 `limit=10&offset=10`，显示第 11–20 条；每页切到 20 请求 `limit=20&offset=0` 显示 20 行第 1–20 条；切回 10 复用已缓存第 1 页（无新增请求）并显示第 1–10 条。
  - 支付记录：首次切换请求 `payments?limit=10&offset=0`，显示 10 行/第 1–10 条共 15 条，`credit_card` 与 `processed`/`new` 完整显示；第 2 页请求 `limit=10&offset=10` 显示第 11–15 条共 5 行；切换回交易/发票再切回支付均复用缓存无新增请求。
  - 发票：首次切换请求 `invoices?limit=10&offset=0`，显示 `暂无发票记录` 与“该 OpenProvider 账号当前没有发票。”、标签 `发票（0）`、无分页表尾；截图已人工检查。
  - 刷新：在支付记录第 2 页点击“刷新”，发出摘要+当前视图第 1 页两个请求，按钮显示“刷新中…”，完成后支付记录回到第 1 页第 1–10 条；随后切换交易记录、发票各重新请求一次（其他视图缓存已丢弃）；刷新查询时间更新为 18:52。
  - 关闭与重开：关闭按钮/Esc/点击遮罩均关闭弹窗并把焦点恢复到 OpenProvider 行“账单”按钮；关闭后重新打开重新请求摘要与默认交易视图第 1 页。
- E4：表格协议与布局量测（最终构建）：
  - 三张表均复用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth`；交易/支付无操作列，发票使用 76px `.col-actions` 配置。
  - 交易记录默认列宽/最小列宽：时间 172/152、动作 100/92、对象类型 200/152、说明 256/180、数量 72/72、金额 128/112；默认与全部最小列宽下表头文案与把手重叠均为 0、表头不溢出；60 个数据单元格在默认与最小列宽下均不越过内容盒且全部保留 `title`。
  - 交易交互：拖动“动作”+20px 仅动作 100→120（其他列不变）；“说明” ArrowLeft 256→248；“对象类型” Home=152、再 ArrowLeft 保持 152、End=260、Enter 恢复 200；双击“动作”恢复 100；每次只更新目标列并写入 `openprovider-billing:transactions`；最终恢复默认 `{"creationDate":172,"action":100,"objectType":200,"subject":256,"quantity":72,"total":128}`。
  - 支付记录默认/最小列宽：编号 104/88、创建时间 172/152、方式 116/104、金额 128/112、状态 112/104；默认与全部最小列宽下重叠 0、50 个单元格无越界且保留 `title`（`processed` 徽标在最小 104 宽度下完整位于内容盒）；默认宽度下 `credit_card` 与徽章完整显示。
  - 支付交互：方式 ArrowRight 116→124；关闭重开后读取持久化值 124（其他列不变）；双击恢复 116；最终存储 `{"id":104,"creationDate":172,"method":116,"amount":128,"status":112}`。`openprovider-billing:invoices` 写入默认 `{"invoiceNumber":148,"creationDate":172,"amount":128}`，但真实账号空发票未渲染表格，发票列宽拖动未在浏览器执行（由共享组件代码路径与 headerFitWidth 测试覆盖，见 E6）。
  - 1280：交易/支付表格容器 `clientW=scrollW=954`，填充列吸收剩余宽度（交易 26px、支付 338px），页面 `scrollWidth=clientWidth=1270`。
  - 390×844：弹窗约 386px 宽全屏显示（`[2,10,388,846]`）；页面 `scrollWidth=bodyScrollWidth=clientWidth=380`，无页面级横向溢出；分段切换宽 296px 位于弹窗内，三标签宽 106/91/91 均完整；交易表 `table-scroll` client 354 / scroll 928，支付表 client 354 / scroll 632，均仅表内横向滚动，默认与 390 下单元格无越界；交易/支付均无页面或弹窗横向溢出；滚动弹窗正文后分页表尾完整位于视口内（left 13–367、top 751–bottom 831、无横向溢出），分页与每页控件可操作。交易、支付、发票最终截图与 390 首页/表尾截图均已人工查看。
  - 焦点：关闭按钮（1280 与 390）、Esc、遮罩三种方式关闭后 `document.activeElement` 均为 OpenProvider 行“账单”按钮。
- E5：只读、隐私与日志检查（2026-12-17 18:52–18:59 最终构建轮次）：
  - 网络捕获 12 次请求：全部 `GET`、状态 200、`Cache-Control: no-store`、`Content-Type: application/json; charset=utf-8`；请求无 body、无 Authorization/API Key 请求头（仅浏览器默认与会话 Cookie）；端点仅 `/accounts/:id/billing/openprovider` 与 `transactions`/`payments`/`invoices` 列表；响应字段仅契约字段，不含 `key` 查询参数、`apiKey` 字段或凭据；无任何财务写请求。
  - 浏览器控制台：0 error，仅 2 条既有 `Origin-Agent-Cluster` warning。
  - 浏览器存储：`localStorage` 中 OpenProvider 相关仅 `openprovider-billing:transactions`、`:payments`、`:invoices` 三个键，值均为数值列宽；未发现余额、金额、支付方式、状态、交易说明、账号或邮箱等账单值；`sessionStorage` 仅 browse relay 的 `__imt_handshake_page_id`；`document.cookie` 为空；`IndexedDB` 无数据库、`caches` 为空。
  - 服务端日志（最终实例输出与 stderr）：66 条 JSON 日志全部 `level=30`，0 条 warn/error、0 条 4xx/5xx；账单操作日志为 summary 4、transactions 4、payments 3、invoices 1，仅含 `reqId`/`accountId`/`provider`/`operation`/`itemCount`/`total` 计数/`durationMs`；四个路由无逐请求 URL 日志（`logLevel: "warn"` 抑制）；stderr 仅 2 行 ops 启动/停止提示。读取 `openprovider.csv` 的 account 与 password 在日志中无命中，日志中亦无余额 `4.26`、金额 `103.00`/`$4.26`、`credit_card`、`processed`、交易说明、上游路径/查询串或凭据字段。
  - SQLite 只读核对：现有表无 billing/order 相关表或列（`domains`、`nameserver_*`、`operation_items`、`operations`、`provider_accounts`、`schema_migrations`、`sessions`、`settings`）；迁移仍为 `0000`–`0005` 共 6 个；`provider_accounts` 26 行、`domains` 880 行；OpenProvider 账号 `2481acba-0c67-4b0a-b6d8-db2b341ab3cb` 仍为 `live`/`connected`/`read_write`，`updated_at`/`last_checked_at`/`last_list_sync_at` 均为 `1797389732681`（早于本轮账单验证），`last_error_code=null`、`last_error_at=null`，本地关联域名 68 个。
- E6：未执行/边界说明：
  - 真实 OpenProvider 账号当前有 73 条交易、15 条支付、0 条发票且上游正常，因此“有数据的发票表格/查看链接”“首次摘要失败”“列表加载失败”“刷新失败内联错误”“分页越界自动回退”等界面分支未在真实浏览器触发；已由 provider/路由/helper 单测与组件代码走查覆盖。真实发票空态已走查通过。
  - 发票表列宽拖动与持久化读取未在浏览器实际执行（空发票不渲染表格）；`OPENPROVIDER_INVOICE_COLUMNS` 已通过 `headerFitWidth` 单元测试，表格复用与交易/支付相同的 `BillingTable` 路径。
  - 未调用任何 OpenProvider 财务写操作；唯一非 GET 上游请求为复用既有认证的用户名/密码 `POST /auth/login`。真实响应中发票链接安全过滤、错误脱敏与只读不落库由 fixture 测试覆盖。

### 规格变更记录

- 2026-12-17：创建 OpenProvider 账单查询设计与 Draft 规格；范围为用户提出的继续实现（只读余额 + 交易/支付/发票列表），待用户确认后再进入实现。
- 2026-12-17：用户确认按设计实现，状态改为 Accepted；开始实现。
- 2026-12-17：实现与真实只读验证完成；补充列宽实测值（交易动作/对象类型/说明/数量，支付方式/状态）与刷新/缓存实现细节；`pnpm check`、`pnpm build` 与实际入口走查通过，状态更新为 Implemented（界面交付待用户验收后提交 Git）。
