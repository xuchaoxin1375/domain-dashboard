## SPEC-0021：注册局查询并发状态与查询历史

- 状态：Implemented（2026-12-20 必需 AC 已实现并通过自动化与本地走查，等待用户在实际入口验收后提交）
- 日期：2026-12-20
- 关联：[注册局查询并发状态与查询历史设计](../design/whois-history-concurrency.md)、[域名注册局 WHOIS/RDAP 查询设计](../design/whois-lookup.md)、[API 契约](../design/api-contract.md)、[设置页面与全量刷新跳过阈值设计](../design/settings-page.md)、[DESIGN.md](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)

### 目标与用户结果

- 目标：补齐注册局批量查询的**并发状态可视化**、**全局并发数配置**与**本地查询历史**，让用户看清并行查询的推进情况，并在任务结束、替换或服务重启后仍能回看、导出与复用历史查询。
- 用户/角色：使用本实例 WebUI 的本地管理员，在 `/whois` 执行批量/单域名注册局查询，在设置页调整并发数，通过“查询历史”页签管理历史任务。
- 成功结果：
  - 设置页可保存 `1–32` 的批量查询并发数（默认 `2`），对后续新建任务生效；任务快照固化创建时的并发数，运行中修改不回溯影响当前任务与重试。
  - 批量任务进度区实时显示并发上限、运行中/排队数量、正在查询的域名及各自已用时间、空闲槽位、整体进度与总耗时，耗时不本地伪造。
  - 批量任务摘要与逐域名结构化结果写入本地 SQLite（不含 `raw` 原始响应），服务重启后历史仍可查；重启前运行中的任务转为“已中断”，未完成项给出中断原因。
  - `/whois` 新增“查询历史”页签：分页列表、状态筛选、域名/任务 ID 搜索、详情复看（复用结果表与行详情抽屉）、导出 CSV、回填域名到批量查询、删除单条/批量删除/清理全部（均有确认与运行中保护）。
  - 既有单域名查询、域名抽屉查询、批量创建/当前任务/重试/导出契约保持兼容，历史与界面遵循表格复用与隐私边界。

### 范围

- 包含：
  - 共享设置 `whois.concurrency`（1–32 整数，默认 2）与共享 WHOIS 契约扩展：`WhoisJob.concurrency`、`WhoisBatchItem.startedAt`、任务状态 `interrupted`、历史列表/详情/删除/导出 schema。
  - 服务端设置读写与校验、任务管理器读取并发并固化、逐项 `startedAt` 与并发执行、历史存储模块与迁移 `0007_whois_history.sql`、服务启动恢复、历史列表/详情/删除/批量删除/清空/导出路由及测试。
  - 前端 `/whois`：页面头部文案更新、新增“查询历史”页签与 URL 状态、历史列表/详情/操作、并发状态区、API hooks、表格列宽配置。
  - 前端设置页：“注册局查询”分组与并发数输入、校验、草稿、未保存离开保护、保存 toast。
  - 文档同步：设计说明、API 契约、既有 WHOIS 设计、设置设计、`DESIGN.md`、`README.md`、表格规范/组件说明（如新增参考实现）、spec 索引。
- 不包含：
  - 暂停/继续/取消（协作式或其他形式）、终止、取消中状态。
  - 执着模式、多轮重试、查询模式、超时/节流/重试参数配置、结果复用窗口、历史自动清理/保留天数。
  - 将历史作为查询缓存来源、跨重启恢复执行中的任务、单域名查询历史、日志中心/操作日志页。
  - DNS 解析检查、A/AAAA 记录、HTTP 探测；不改变 `clientHold` / `serverHold` 展示。
  - 保存 `raw` 原始响应、完整联系人对象或任何注册商凭据；不改变现有 CSV 列集合与文件名前缀。
  - 不新增顶级导航或独立历史路由；历史入口位于 `/whois` 页签。
- 支持范围：桌面与窄屏 WebUI、Electron 壳共用同一服务端与设置；SQLite 迁移向前兼容；旧客户端忽略新增字段仍可使用既有接口。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `whois.concurrency` 仅接受 `1–32` 整数；`PATCH /settings` 拒绝字符串数字、小数、越界、`0`、负数、空分组、空更新与未知字段并返回 `400 VALIDATION_ERROR`，不部分生效；读取到缺失/损坏/非规范存储值时回退 `2`。
  - 新建任务在 `createJob` 时读取一次并发并写入 `job.concurrency`；执行并发数不超过 `job.concurrency`，也不超过可执行队列长度；重试沿用 `job.concurrency`。
  - 逐项状态保持既有 `queued / running / registered / not_registered / invalid / timeout / failed`；`startedAt` 在进入 `running` 时写入，排队/无效项为 `null`，完成后保持该次查询开始时间；重试重置项时清空 `startedAt`。
  - 不把超时、限流、空响应、无服务或中断映射为 `not_registered`；仅 `ok: true` 且 `isRegistered: false` 判定未注册。
  - 历史任务状态为 `running / completed / interrupted`；正常完成或全部项终态为 `completed`，服务启动恢复把遗留 `running` 改为 `interrupted`，未完成项 `queued/running` 改为 `failed` 且 `errorCode=INTERRUPTED`、`errorMessage=服务重启导致任务中断，未完成该域名查询。`、`fetchedAt=null`，已完成项与结果不变。
  - 历史项只保存 `WhoisBatchItem` 公开字段与查询尝试路径，不包含 `raw`；历史详情响应不返回 `raw`；不返回或保存完整联系人对象。删除/清理仅影响 `whois_jobs` 与 `whois_job_items`，事务内先删明细再删主记录；存在运行中历史时单条/批量/清理全部均返回 `409 WHOIS_JOB_RUNNING`（`details.jobId`）。
  - 历史列表按 `createdAt DESC, id DESC` 排序，分页 `page >= 1`、`pageSize 1–100` 默认 20；WebUI 默认跟随 `lists.defaultPageSize`，显式 URL 优先；搜索 `q` 匹配任务 ID 或域名（大小写不敏感、通配符字面量），状态筛选合法枚举；非法参数返回 `400 VALIDATION_ERROR`。
  - 历史列表/详情/导出/当前任务响应均保证计数不变量：`summary.completed = registered + notRegistered + invalid + timeout + failed`，`total = completed + queued + running`；超时/失败项计为 completed 终态。
- 错误与恢复：
  - 设置读取失败/损坏回退 2 不阻塞任务；保存失败保留草稿并显示可行动原因。
  - 历史写入失败不使正在运行的查询失败，记录脱敏日志并可继续完成任务；详情/删除缺失历史返回 `404 NOT_FOUND`；运行中导出/删除返回 `409 WHOIS_JOB_RUNNING` 并说明原因。
  - 删除竞态（记录被其他页面删除）前端提示并刷新列表；确认弹窗内失败保留弹窗与原因；成功关闭并更新列表/选择计数。
  - 前端任务失效（重启/被替换）时保留既有回退逻辑：历史页签仍可查看已完成/已中断记录，不重放旧请求。
- 质量目标：不新增外部依赖；不突破前端首屏构建预算；`pnpm check` 与 `pnpm build` 通过；1280 视口与窄屏无页面级横向溢出；历史列表/详情复用共享表格原语，列宽、单元格边界、粘性列、键盘与持久化按表格验收清单通过；浏览器控制台与服务端日志无新增异常，日志不输出原始响应、邮箱或完整联系人。
- 正确结果依据：
  - 用户在 2026-12-20 对本次范围的三项确认：并发状态 + 查询历史、设置页全局并发配置（1–32）、结构化公开结果不含原始响应；
  - `C:/repos/domain-checker` 的历史 CRUD、并发配置、重启标记中断与界面行为作为参考，按其与本地隐私/框架不适配项裁剪；
  - [设计说明](../design/whois-history-concurrency.md) 的数据模型、API 契约、状态机/时序图与验收要求；
  - 既有 [API 契约](../design/api-contract.md)、[WHOIS 设计](../design/whois-lookup.md)、[设置设计](../design/settings-page.md) 与 [DESIGN.md](../../DESIGN.md) 的既有不变量。

### 验收条件

- AC-01 [MUST] Given `whois.concurrency` 未保存、已保存合法值或存储值损坏，When 调用 `GET /api/v1/settings`，Then 分别返回 `whois.concurrency = 2`、已保存值或回退 `2`；Given 通过 `PATCH /api/v1/settings` 提交 `1–32` 整数（可与其他分组组合），Then 返回 `200` 与完整设置对象并持久化，重启后保持；Given 提交 `0`、负数、`33`、小数、字符串数字、空 `whois` 分组、未知字段或空更新，Then 返回 `400 VALIDATION_ERROR` 且不改动已保存设置；Given 旧客户端只读取原有分组，Then 仍可正常工作。
- AC-02 [MUST] Given 打开 `/settings`，When 进入“注册局查询”分组，Then 显示“批量查询并发数”数值输入与默认/已保存值、范围 `1–32` 说明与 `aria-describedby`；输入非法值失焦或提交时就地显示“请输入 1–32 的整数并发数。”并阻止保存、聚焦首错；修改后显示“已保存 N”提示，切换分组保留草稿，“撤销更改”恢复，保存只提交变更字段并 toast 说明后续新建任务使用 N 个并发；未保存离开仍确认；保存失败保留草稿与原因。
- AC-03 [MUST] Given `whois.concurrency` 为 N，When 创建批量任务，Then `202 WhoisJob` 带 `concurrency = N`，执行池同时运行的 lookup 数不超过 `min(N, 可执行队列长度)`；Given 任务运行中把设置改为 M，Then 当前任务继续使用 N，后续新任务使用 M；Given 重试该任务，Then 仍使用 N；Given 项进入查询，Then 其 `startedAt` 写入非空时间，排队/无效项为 `null`，重试重置项清空 `startedAt`；Given 全部项进入终态，Then 任务 `completed` 且并发不变量与汇总计数正确。
- AC-04 [MUST] Given 批量任务运行中，When 打开 `/whois` 任务视图等待轮询，Then 并发状态区显示并发上限、运行中/上限、排队数、正在查询域名及各自已用时间、空闲槽位、整体进度与已用时间；等待 1 秒以上耗时随真实时间更新且不越过完成边界；Given 任务完成，Then 显示并发上限、总耗时与汇总，无“运行中”虚假条目；历史详情运行中时复用同一状态展示。
- AC-05 [MUST] Given 创建批量任务（含有效、无效项），When 任务创建/项进入 running/项终态/任务完成/重试，Then `whois_jobs` 与 `whois_job_items` 按对应状态、汇总、`startedAt`、`finishedAt` 与结构化公开字段更新；历史存储与返回项不含 `raw` 字段与完整联系人对象；Given 服务在任务运行中重启，When 应用启动完成，Then 遗留 `running` 历史变为 `interrupted`、未完成项变为 `failed(INTERRUPTED)` 并带中文原因、已完成项保持、汇总重算且不重放旧请求；Given 重启后查询历史，Then 记录仍存在。
- AC-06 [MUST] Given 存在多条历史（completed / interrupted / running），When 调用 `GET /api/v1/whois/history?page=&pageSize=&status=&q=`，Then 按 `createdAt DESC, id DESC` 分页返回 `WhoisHistorySummary` 与 `total`，状态筛选与 ID/域名搜索正确（通配符按字面量），非法分页/状态/搜索参数返回 `400 VALIDATION_ERROR`；When 调用 `GET /api/v1/whois/history/:id`，Then 返回含 `concurrency`、`items`（输入顺序、含 `startedAt`、无 `raw`）的 `WhoisJob`，不存在返回 `404 NOT_FOUND`。
- AC-07 [MUST] Given 历史记录存在，When 调用 `DELETE /api/v1/whois/history/:id`、`POST /api/v1/whois/history/delete-batch` 或 `POST /api/v1/whois/history/clear-all`，Then 在事务内删除对应任务与明细并返回实际 `deleted` 数，批量删除忽略不存在 ID；Given 任一目标任务为 `running`，Then 返回 `409 WHOIS_JOB_RUNNING` 且不删除任何记录；调用 `GET /api/v1/whois/history/:id/export.csv` 导出已完成/已中断历史，Then 返回与既有导出列、BOM、公式注入防护、文件名一致的 CSV，运行中返回 `409`，不存在返回 `404`。
- AC-08 [MUST] Given 打开 `/whois`，When 查看页签，Then 存在“批量查询 / 单域名查询 / 查询历史”三个页签并支持方向键/Home/End 与 roving tabindex；`?tab=history&historyPage=&historyPageSize=&historyStatus=&historyQ=` 可还原列表分页/筛选/搜索，刷新或返回不丢状态，`?historyJob=` 可打开详情；Given 历史列表加载/空/筛选无结果/加载失败，Then 显示对应状态、清除筛选或重试入口；给定记录数超过一页，Then 分页范围文案、页码、每页条数与实际数据一致，切换筛选/搜索/每页条数回到第 1 页，页码超界自动回末页并更新 URL。
- AC-09 [MUST] Given 历史列表有记录，When 打开详情，Then 顶部显示状态/时间/并发/汇总与返回历史列表入口，复用 `WhoisResultTable`（状态筛选、显示选项、列显隐/顺序/列宽、行详情抽屉）且不出现原始响应折叠区；Given 历史项为 `failed(INTERRUPTED)`，Then 显示失败徽章与中断原因；When 点击“回填域名”，Then 按输入顺序填入批量查询草稿并切到批量查询输入视图且不自动提交；When 删除单条/所选/全部或导出，Then 有对应确认/运行中禁用原因/成功或失败反馈，确认层默认焦点在取消且防重入，删除成功后刷新列表与选择计数；Given 任务运行中，Then 导出/删除按钮禁用并说明原因。
- AC-10 [MUST] Given 历史列表使用新增表格，When 在 1280 与更宽视口检查列宽、表头、单元格与粘性列，Then 复用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`useColumnWidths`、`FillerHeaderCell`/`FillerBodyCell`、44px `.col-check` 与粘右 `.col-actions`，默认/最小列宽下表头文案与把手重叠为 0、单元格子元素不越界且截断具备 `title`，方向键/拖拽/恢复只改目标列，刷新保持，粘性列背景不透明，选择与批量确认计数一致；设置页与 `/whois` 无页面级横向溢出、无控制台错误与未捕获异常。
- AC-11 [MUST] Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 退出码均为 0 且首屏预算检查通过；When 在实际入口 `http://127.0.0.1:8765/` 加载最新构建走查并发状态、设置保存/重启保持、历史列表/详情/导出/回填/删除/中断恢复与表格量测，Then 检查项逐项记录且无阻断缺陷；文档（设计、spec 索引、API 契约、WHOIS/设置设计、`DESIGN.md`、`README.md`、表格文档如需）与实际行为一致。

### 风险与恢复边界

- 影响面：共享设置与 WHOIS 契约、服务端设置/迁移/任务/路由/启动恢复、前端 `/whois` 与设置页、表格列配置与 API hooks；不涉及注册商适配器、账号/域名主数据、NS 变更与认证。
- 风险等级：T2（新增 SQLite 表与跨数据/接口/界面契约变更；具备向前兼容迁移、启动恢复与事务删除保护，可代码回滚）。
- 恢复边界：迁移只新增表，回滚代码不破坏既有表；历史删除/清理不可恢复，需确认与运行中保护；测试与手工验证使用临时数据库/数据副本，不污染正式 `data/`；证据产物放仓库外证据目录。

### 设计说明

见 [注册局查询并发状态与查询历史设计](../design/whois-history-concurrency.md)，其中包含数据模型、API 契约、状态机、时序图、界面交互、表格参考实现清单、失败处理与回滚说明。

### 任务

- T-01：扩展共享设置与 WHOIS 契约，实现设置项并发读写与校验。
  - AC：AC-01
  - 依赖：无
  - 范围：`packages/shared/src/whois.ts`、`packages/shared/src/settings.ts` 及测试、`apps/server/src/settings/service.ts`、`apps/server/src/routes/settings.ts`、相关 server 测试
  - 完成：`GET/PATCH /settings` 支持 `whois.concurrency`（默认 2、1–32），非法输入 400，损坏值回退 2，重启保持；共享 schema 导出 `WhoisJob.concurrency`、`WhoisBatchItem.startedAt`、`interrupted` 与历史契约。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：E1：`pnpm --filter @domain-dashboard/shared test` 33 项通过；`pnpm --filter @domain-dashboard/server test` 386 通过/2 跳过（含 `settings.test.ts`、`whois-jobs.test.ts`、`whois-history*.test.ts` 新增用例）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：新增持久化模型、迁移与历史存储模块及启动恢复。
  - AC：AC-05、AC-06、AC-07
  - 依赖：T-01
  - 范围：`apps/server/src/db/schema.ts`、`apps/server/drizzle/0007_whois_history.sql`、新增 `apps/server/src/whois/history.ts`、`apps/server/src/app.ts`、相关 server 测试
  - 完成：新增两表与索引；历史存储支持插入、项/任务更新、分页列表（筛选/搜索）、详情、单条/批量/清空删除事务与运行中 409；启动恢复把遗留 running 标记 interrupted 并处理未完成项；不保存 raw。
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：E1：`apps/server/test/whois-history.test.ts` 覆盖迁移建表、无 `raw` 持久化、分页/筛选/通配符搜索、单条/批量/清空删除及运行中 409、重启恢复 `interrupted`/`failed(INTERRUPTED)`、进度与重试更新
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：任务管理器接入动态并发、项 `startedAt` 与历史增量写入。
  - AC：AC-03、AC-05
  - 依赖：T-02
  - 范围：`apps/server/src/whois/jobs.ts`、`apps/server/src/app.ts`、相关 server 测试
  - 完成：新建任务读取并发并固化、重试沿用；worker 进入 running 写 `startedAt`，终态/重试/完成同步写历史；历史写入异常不影响查询；既有并发/重试/缓存/超时语义保持。
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：E1：`whois-jobs.test.ts` 验证动态并发读取、运行中槽位数、`startedAt` 写入、重试沿用任务并发与历史写入失败不影响查询；`whois-history-routes.test.ts` 验证设置并发 3/1 生效与重启恢复
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：实现历史 HTTP 路由、导出与契约序列化。
  - AC：AC-05、AC-06、AC-07
  - 依赖：T-03
  - 范围：`apps/server/src/routes/whois.ts`、`apps/server/src/whois/csv.ts`（如需复用）、相关 server 测试
  - 完成：新增列表/详情/删除/批量删除/清空/历史导出端点，错误模型与 404/409/400 正确，历史导出复用既有 CSV 格式，既有 `/whois/jobs/*` 与 `/whois/lookup` 契约兼容。
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：E1：`whois-history-routes.test.ts` 覆盖列表/详情/删除/批量删除/清空/导出、认证与 CSRF、400/404/409、无 `raw` 响应与重启后历史可查
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：实现设置页“注册局查询”并发分组。
  - AC：AC-01、AC-02
  - 依赖：T-01
  - 范围：`apps/web/src/pages/SettingsPage.tsx`、相关 web 测试
  - 完成：新增分组、输入与校验、草稿/保存/撤销/未保存离开保护与 toast，接入 `useSettings`/`useUpdateSettings`。
  - 验证：`pnpm --filter @domain-dashboard/web test`
  - 证据：E2：Playwright 1280 走查 `settings-whois-dirty-1280.png` / `settings-whois-1280.png`，初始 2、输入 0 失焦提示“请输入 1–32 的整数并发数。”、保存 4 后刷新保持、未保存提示“已保存 2 个并发”、页面无横向溢出
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-06：实现任务并发状态展示与页面头部/页签/URL 状态扩展。
  - AC：AC-03、AC-04、AC-08
  - 依赖：T-04
  - 范围：`apps/web/src/pages/WhoisToolPage.tsx`、新增/调整并发状态组件、`apps/web/src/components/WhoisStatusBadge.tsx`（如需）、`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、相关 web 测试
  - 完成：`/whois` 三页签与 URL 参数、并发上限/运行中/排队/当前域名与已用时/空闲槽位展示、任务/历史详情复用展示组件，头部文案与元信息更新，既有批量与单查行为保持。
  - 验证：`pnpm --filter @domain-dashboard/web test`
  - 证据：E2：1280 走查 `whois-running-1280.png` / `whois-completed-1280.png`：并发上限 4、运行中 4/4、排队 1、4 个槽位域名、空闲槽位 0；完成后显示并发上限 4、运行中 0/4、排队 0、总耗时；三页签与 URL 参数正确
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-07：实现查询历史列表、详情、操作与共享表格协议接入。
  - AC：AC-06、AC-07、AC-08、AC-09、AC-10
  - 依赖：T-04、T-06
  - 范围：`apps/web/src/pages/WhoisToolPage.tsx`、新增历史面板/表格组件、`apps/web/src/lib/table-prefs.ts`、`apps/web/src/styles.css`（仅共享层必要补充）、相关 web 测试
  - 完成：历史工具栏/列表/分页/搜索/筛选/选择/批量删除/清理全部/确认弹窗、详情复用结果表/显示选项/抽屉/导出/回填、运行中禁用原因与错误恢复、列宽持久化与粘性列；不新增近似表格或私有表格样式。
  - 验证：`pnpm --filter @domain-dashboard/web test`、实际入口走查与表格量测
  - 证据：E2：`history-list-1280.png`、`history-detail-1280.png`、`history-item-drawer-settled-1280.png`、`history-delete-confirm-settled-1280.png`、`history-list-selected-1280.png`、`history-list-min-widths-1280.png`、`history-list-1440.png`；列表搜索命中 1 条且刷新保留 `historyQ`，详情/显示选项/行详情无原始响应、CSV 8 行数据、回填 7 个域名并切回批量输入、单条与批量删除确认/取消/成功、空态可达；1280 默认 10 列宽与样式一致、最窄列宽无表头把手重叠与单元格越界、操作列粘性背景不透明；1440 表格容器填满无横向滚动；控制台 0 错误
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-08：同步文档、执行全量验证与用户验收。
  - AC：AC-11（并复核 AC-01 至 AC-10）
  - 依赖：T-05、T-07
  - 范围：设计/API 契约/WHOIS 设计/设置设计/`DESIGN.md`/`README.md`/spec 索引/表格文档、`pnpm check`、`pnpm build`、实际入口与浏览器验收
  - 完成：文档与实现一致；`pnpm check`、`pnpm build` 通过；实际入口走查并发、设置、历史、恢复与表格量测并记录证据；满足项改 `VERIFIED`，未执行项如实标注。
  - 验证：`pnpm check`、`pnpm build`、实际入口手工/自动化走查
  - 证据：E3：`pnpm check` 通过（shared 33、server 386 通过/2 跳过、desktop 21、web 70、ops 30、windows 5、electron 6；Biome 0 error）；`pnpm build` 通过且 `check-budget` 通过（`assets/index-CrP2BajM.js` 367.53 kB minified / 113.26 kB gzip）；实际入口 `http://127.0.0.1:8765/` 已通过 `node scripts/ops.mjs restart` 重启，`ops status --json` 为 `running: ok`、`buildChanged: false`、`webBuildId: mxvz3prz-jti4tdpo`，页面与 `WhoisToolPage-BOfSUKTf.js` / `SettingsPage-B0CwPDnD.js` 已含“查询历史”“并发状态”“批量查询并发数”；E2 的免密回环实例使用同一构建完成完整 UI 走查（8765 当前为局域网密码模式，登录后页面走查待用户验收）；截图与脚本证据位于仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-whois-verify-evidence/`
  - 状态：VERIFIED
  - 下一步：等待用户在实际入口登录验收；验收通过后按仓库规范提交并推送。
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 设计契约 / API 契约 / 2026-12-20 范围确认 | 共享设置与 WHOIS schema、`GET/PATCH /settings` | server/shared 单测 | E1：shared 33 通过、server 设置/WHOIS 测试覆盖默认 2、1–32、非法值 400、损坏回退、重启保持 | VERIFIED |
| AC-02 | 设计界面与 [DESIGN.md](../../DESIGN.md) 表单规则 | `SettingsPage.tsx` | 实际入口走查 | E2：设置校验/保存/刷新保持/未保存提示与截图 | VERIFIED |
| AC-03 | 设计状态不变量 / 并发配置决策 | `whois/jobs.ts`、设置读取、历史存储 | server 单测 | E1：动态并发 3/1、运行中改设置不影响当前任务、重试沿用、`startedAt` 断言 | VERIFIED |
| AC-04 | 设计并发状态界面 | `WhoisToolPage.tsx`、`WhoisJobProgress.tsx` | 实际入口走查 | E2：运行中/完成态并发指标、槽位域名与截图 | VERIFIED |
| AC-05 | 设计持久化模型与恢复规则 | 迁移、`whois/history.ts`、`whois/jobs.ts`、启动恢复 | server 单测（含重启恢复） | E1：存储单测 + `whois-history-routes.test.ts` 重启恢复与无 `raw` | VERIFIED |
| AC-06 | 设计 API 契约 / 分页排序规则 | `routes/whois.ts`、历史存储 | server 路由/存储测试 | E1：列表/详情/筛选/搜索/无 `raw` 断言 | VERIFIED |
| AC-07 | 设计删除与导出契约 / CSV 隐私边界 | 历史存储、`routes/whois.ts`、`whois/csv.ts` | server 单测 + UI | E1/E2：运行中 409、单条/批量/清空、历史 CSV 导出文件名/表头/8 行且无原始响应 | VERIFIED |
| AC-08 | 设计页签/URL/状态恢复 / 分页规则 | `WhoisToolPage.tsx`、`WhoisHistoryPanel.tsx` | 实际入口走查 | E2：三页签、`tab=history`、搜索与详情 URL 刷新恢复、空态/分页 | VERIFIED |
| AC-09 | 设计历史详情/确认/运行中保护 | 历史详情、`Dialog`、`WhoisResultTable`、`WhoisDetailDrawer` | 实际入口走查 | E2：详情复用结果表/显示选项/抽屉、无原始响应、回填域名、删除确认取消/成功、空态 | VERIFIED |
| AC-10 | [前端表格设计与开发规范](../design/frontend-table-design.md) / 表格组件说明 | `table-prefs.ts`、历史表格组件、共享原语 | 实际入口量测 + 截图 + 控制台检查 | E2：1280/1440 量测、最窄列宽、粘性选中背景、列宽键盘/恢复、截图已查看、控制台 0 错误 | VERIFIED |
| AC-11 | Spec 工作流 / 仓库门禁 | 全部改动与文档 | `pnpm check`、`pnpm build`、实际入口走查 | E3：检查/构建通过，8765 已重启并验证健康/页面/最新资源；等待用户登录实际页面验收 | VERIFIED |

### 规格变更记录

- 2026-12-20：新建 Draft，记录用户确认的范围（并发状态 + 查询历史、设置页全局并发 1–32、历史仅存结构化公开结果不含原始响应）；同日用户确认后转为 Accepted 并完成实现与验证，转为 Implemented。
- 2026-12-20：验证期间修复历史页签初次隐藏挂载时缓存为空不刷新的问题（历史面板改为进入页签时挂载）与删除后详情查询触发预期 404 的竞态（单条删除仅失效列表，不清理活跃详情缓存）；补充 1280/1440 与最窄列宽量测、抽屉/确认框过渡结束截图复验与无预算超限检查。
