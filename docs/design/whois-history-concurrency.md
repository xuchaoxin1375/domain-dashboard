## 注册局查询并发状态与查询历史设计

- 状态：Implemented（2026-12-20 用户确认并完成实现与验证，等待用户实际入口验收后提交）
- 日期：2026-12-20
- 关联：[域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[API 契约](api-contract.md)、[设置页面与全量刷新跳过阈值设计](settings-page.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[DESIGN.md](../../DESIGN.md)、[SPEC-0021](../specs/0021-whois-history-concurrency.md)
- 参考：`C:/repos/domain-checker` 的历史记录、并发配置与任务状态设计；沿用本仓库 `/whois` 的 RDAP 优先、WHOIS 回退判定与隐私边界，不移植其暂停/继续/取消、执着模式、查询模式、DNS/HTTP 探测、多主题与 Flask 单页界面。

### 背景与问题

- 设计时 `/whois` 已支持单域名深查、批量查询、固定并发 2、失败/超时项重试、结果表显示选项与 CSV 导出，但批量任务与结果只保存在进程内存：服务重启或创建新任务后旧结果无法再查看，也没有可浏览的历史记录。
- 进度区只展示“查询中 N · 排队 M”，无法看到并发上限、当前占用槽位的域名、已用时间与空闲槽位；用户无法判断任务是否在并行推进、是否被慢注册局限住。
- 并发数固定为 2，设置页不提供调整入口；不同网络与域名规模下无法在保守与吞吐之间调整。
- `docs/design/whois-lookup.md` 与 `docs/design/api-contract.md` 当前写明“结果仅保存在内存、不新增数据库表、不写历史记录”；本次补齐能力后需要同步更新这些契约与边界说明。

### 目标与用户结果

- 批量查询任务在创建时读取全局并发设置并固化到任务；进度区实时展示并发上限、运行中/排队数量、当前查询域名及各自已用时间、空闲槽位、整体进度与耗时。
- 查询历史持久化到本地 SQLite：完成后、被新任务替换后、服务重启后仍可在 `/whois` 的“查询历史”页签按页浏览、搜索、筛选、查看逐域名结构化结果、导出 CSV、回填域名到批量查询并删除/清理。
- 设置页新增“注册局查询”分组，提供 `1–32` 的全局并发数配置，默认 `2`，对后续新建任务生效。
- 保持现有隐私边界：历史只保存已公开的结构化结果字段与查询尝试路径，不保存 `raw` 原始响应，不保存完整联系人对象；不改变单域名查询响应与既有导出列。

### 已确认范围

- 能力范围：并发状态展示 + 查询历史；不引入暂停/继续/取消、执着模式、查询模式切换、结果复用窗口、日志中心或超时/节流参数。
- 并发配置：设置页全局配置 `1–32`，新建批量任务时读取一次并固化；运行中任务、重试与历史详情沿用创建时的 `job.concurrency`。
- 历史持久化：保存任务摘要、域名清单与逐域名 `WhoisBatchItem` 结构化公开字段（含 `startedAt`、`attempts`、`statusDetails` 等），不保存 `raw` 原始响应与完整联系人对象。
- 历史入口：`/whois` 页签“批量查询 / 单域名查询 / 查询历史”；历史详情复用结果表与行详情抽屉，不新增顶级导航。
- 接口与文档：先在共享包定义契约、服务端实现接口与迁移、前端接入，再同步 `api-contract.md`、`whois-lookup.md`、`settings-page.md`、`DESIGN.md`、`README.md` 与 spec 索引。

### 非目标

- 不做暂停、继续、终止、取消中状态或协作式检查点；任务按 `job.concurrency` 运行至完成。
- 不做执着模式、多轮重试、查询模式（不限流/标准/快速/简略快速）、有效超时调整或代理配置界面。
- 不把历史记录作为查询缓存来源，不改变现有 1 小时内存结果缓存与 IANA Bootstrap 缓存策略；重启后历史仅用于查看/导出/回填。
- 不保存历史记录中的 `raw` 原始响应；历史详情的排障信息只包含 `attempts`、`warnings` 与错误码/说明。
- 不记录单域名查询历史，不新增单查历史列表。
- 不做历史自动清理、保留天数策略或定时任务；只提供手动删除所选、删除单条与清理全部。
- 不做 DNS 解析检查、A/AAAA 记录或 HTTP 可达性探测，不改变 `clientHold` / `serverHold` 的展示语义。
- 不改变 CSV 列集合与文件名前缀；不新增独立历史页面路由或数据库以外的持久化文件。

### 关键决策

#### 设置模型与任务并发

- 在共享设置中新增 `whois.concurrency`，合法值为 `1–32` 整数，默认 `2`；服务端持久化键为 `whois.concurrency`。
- 服务端读取时严格校验规范十进制整数字符串：缺失、损坏、越界或带前导零等非规范值回退 `2`，下一次合法保存覆盖旧值；`PATCH /api/v1/settings` 拒绝字符串数字、小数、越界值、空分组与未知字段。
- 并发读取时机：`WhoisJobManager.createJob()` 通过注入的 `concurrencyProvider` 读取当前设置并写入任务快照的 `concurrency`；执行池大小取 `min(job.concurrency, 可执行队列长度)`。任务运行期间修改设置只影响后续新建任务。
- 重试沿用 `job.concurrency`（不重新读取设置），保证同一任务的并发口径与历史记录一致。
- 默认上限 32 与下限 1 沿用 domain-checker 的可配置范围；继续沿用现有单次网络超时与单槽任务约束，不开放超时/节流参数。

#### 持久化模型与隐私边界

- 新增迁移 `0007_whois_history.sql` 与两张表，不改动既有表结构：
  - `whois_jobs`：`id`（主键，UUID）、`status`（`running` / `completed` / `interrupted`）、`concurrency`（整数）、`summary_json`（`WhoisSummary` JSON）、`created_at`、`started_at`、`finished_at`、`updated_at`；索引 `created_at` 与 `status`。
  - `whois_job_items`：`job_id`（外键级联 `whois_jobs.id`）、`position`（输入顺序，从 0 开始）、`domain`、`status`、`started_at`、`item_json`（完整 `WhoisBatchItem` JSON，不含 `raw`）；联合主键 `(job_id, position)`，索引 `(job_id, status)` 与 `domain`。
- `item_json` 保存与内存任务项一致的 `WhoisBatchItem`，包括 `startedAt`、`attempts` 与注册商公开联系方式；`raw` 在线路 DTO 中已从批量任务项剥离，历史存储层再次断言不包含 `raw` 字段。
- 写入时机：
  - 创建任务时在同一事务插入 `whois_jobs` 与全部 `whois_job_items`（排队项与无效项一并落库）。
  - 每个项进入 `running` 与进入终态时，在同一事务更新对应 `whois_job_items` 行与 `whois_jobs.summary_json`；无效项在创建时已是终态。
  - 任务完成时更新 `status = completed`、`finished_at` 与最终汇总。
  - 重试时在同一事务将 `failed` / `timeout` 项重置为 `queued`、清空 `startedAt`，任务回到 `running`，并继续按项更新。
- 服务启动时在开始监听前调用恢复逻辑：把所有 `status = running` 的历史任务置为 `interrupted`，`finished_at` 记为恢复时间；把其中仍为 `queued` / `running` 的项改为 `failed`，`errorCode = INTERRUPTED`、`errorMessage = 服务重启导致任务中断，未完成该域名查询。`、`fetchedAt = null`，并重算任务汇总。已完成项保持原结果。
- 删除操作在事务内先删 `whois_job_items` 再删 `whois_jobs`；存在 `running` 记录时拒绝删除单条、批量删除或清理全部，返回 `409 WHOIS_JOB_RUNNING`（`details.jobId` 为运行中任务 ID）。
- 历史默认保留，不自动清理；删除/清理只影响本地历史记录，不触碰 `domains`、`provider_accounts`、`settings` 或名称服务器审计数据。

#### 任务状态与失败语义

- 任务状态：`running`（存在排队或运行项）→ `completed`（全部项终态）或 `interrupted`（服务重启恢复）；既有“全部失败也以 `completed` 结束、由汇总计数表达”语义不变。
- 逐项状态保持 `queued` → `running` → `registered` / `not_registered` / `invalid` / `timeout` / `failed`；新增 `startedAt` 记录开始执行时间，排队项与无效项为 `null`。
- 超时、限流、空响应等不得判定为 `not_registered` 的既有规则不变；历史恢复写入的 `INTERRUPTED` 属于 `failed`，不参与现有重试入口（历史详情为只读）。
- 历史列表默认按 `createdAt` 降序、`id` 降序排列；搜索 `q` 匹配任务 ID 或任一域名子串（大小写不敏感，`%`、`_`、`\` 作为字面量处理），状态筛选支持 `running` / `completed` / `interrupted`。
- 列表默认 `pageSize = 20`、最大 `100`；WebUI 显式发送设置项 `lists.defaultPageSize` 或 URL 覆盖值（10/20/50/100），与既有分页列表一致。

#### API 契约变更

在既有 `/api/v1/whois/*` 基础上扩展字段与历史端点，继续沿用全局认证与 CSRF 校验；所有 `POST`、`DELETE` 需要会话与 `X-CSRF-Token`。

- `GET /api/v1/settings` 与 `PATCH /api/v1/settings`：新增 `whois.concurrency`（1–32 整数，默认 2）；保存后对后续新任务生效，运行中/重试沿用任务创建值。
- `POST /api/v1/whois/jobs`、`GET /api/v1/whois/jobs/current`、`GET /api/v1/whois/jobs/:id`、`POST /api/v1/whois/jobs/:id/retry`：`WhoisJob` 新增 `concurrency`；每个 `WhoisBatchItem` 新增 `startedAt: string | null`。`status` 枚举扩展为 `running | completed | interrupted`，运行中接口实际只会返回前两者。
- `GET /api/v1/whois/history?page=&pageSize=&status=&q=`：返回 `WhoisHistoryListResponse`：

```json
{
  "items": [
    {
      "id": "uuid",
      "status": "completed",
      "concurrency": 4,
      "createdAt": "2026-12-20T08:00:00.000Z",
      "startedAt": "2026-12-20T08:00:00.000Z",
      "finishedAt": "2026-12-20T08:00:12.000Z",
      "summary": {
        "total": 12,
        "completed": 12,
        "queued": 0,
        "running": 0,
        "registered": 10,
        "notRegistered": 0,
        "invalid": 1,
        "timeout": 1,
        "failed": 0,
        "cached": 0
      }
    }
  ],
  "page": 1,
  "pageSize": 50,
  "total": 1
}
```

- `GET /api/v1/whois/history/:id`：返回 `WhoisJob`（`items` 按输入顺序，`status` 可为 `interrupted`，不含 `raw`）；不存在返回 `404 NOT_FOUND`。
- `DELETE /api/v1/whois/history/:id`：删除单条历史与明细，返回 `200 { "deleted": 1 }`；不存在 `404 NOT_FOUND`；运行中 `409 WHOIS_JOB_RUNNING`。
- `POST /api/v1/whois/history/delete-batch`：请求体 `{ "ids": ["uuid", "..."] }`，1–500 个非空 ID；存在任一运行中记录返回 `409 WHOIS_JOB_RUNNING`，不删除任何记录；成功返回 `{ "deleted": N }`，不存在的 ID 忽略并按实际删除数计数。
- `POST /api/v1/whois/history/clear-all`：请求体可省略或为 `{}`；存在运行中记录返回 `409 WHOIS_JOB_RUNNING`；成功删除全部历史与明细并返回 `{ "deleted": N }`。
- `GET /api/v1/whois/history/:id/export.csv`：导出历史记录全部结果，格式、列、UTF-8 BOM、公式注入防护与文件名 `domain-dashboard_whois_YYYY-MM-DD_HHmm.csv` 与 `/whois/jobs/:id/export.csv` 一致；不存在 `404 NOT_FOUND`；运行中 `409 WHOIS_JOB_RUNNING`。
- 既有 `/whois/jobs/:id/export.csv` 保持只读取当前或最近一次内存任务的行为不变；前端在历史详情使用历史导出端点，在当前任务视图使用现有端点。
- 错误模型沿用 `{ "error": { "code", "message", "details"? } }`；`VALIDATION_ERROR` 覆盖非法分页、状态筛选、搜索长度、ID 数组与空列表。响应使用 `Cache-Control: no-store` 的历史列表/详情由前端请求显式 `cache: "no-store"`。

#### 界面交互

**页面头部与页签**

- `/whois` 标题仍为“注册局查询”；说明更新为“RDAP 优先、WHOIS 回退查询注册局公开数据；查询历史保存在本地数据库，不保存原始响应。”；元信息展示“查询历史已保存”“结果缓存 1 小时 · 最多 1000 条”“并发数读取设置”。
- 页签扩展为“批量查询 / 单域名查询 / 查询历史”，默认“批量查询”；方向键循环切换并保持 roving tabindex；切换页签保留批量与单域名草稿。
- URL 参数保持兼容并扩展：
  - `?domains=` 打开批量查询并预填；`?domain=` 打开单域名查询并预填。
  - `?tab=history` 打开查询历史；`historyPage`、`historyPageSize`、`historyStatus`、`historyQ` 保存分页、筛选与搜索；`historyJob=<id>` 直接打开某条历史详情。刷新/返回时恢复页码与筛选；切换筛选、搜索或每页条数回到第 1 页。
  - 进入历史详情或返回列表时同步更新 URL（`replace` 用于页码修正，其余为普通导航）。

**批量查询并发状态**

- 任务视图进度区保留进度条与汇总计数，新增并发状态区，由服务端快照和 `Date.now()` 渲染，不本地累计伪造进度：
  - 指标：`并发上限 {job.concurrency}`、`运行中 {summary.running} / {job.concurrency}`、`排队 {summary.queued}`、`已用时 {elapsed}`（运行中按 `startedAt` 到当前时间计算；完成后按 `finishedAt - startedAt` 计算总耗时）。
  - 槽位列表：将 `status = running` 的项按 `startedAt` 升序填入槽位，显示域名、开始时间与该项已用时间；不足 `job.concurrency` 时显示“空闲槽位 N”。无运行项时显示“暂无进行中的域名查询”或完成态说明。
  - 每秒轮询任务接口时同步刷新耗时；`prefers-reduced-motion` 下不依赖旋转动画传达状态，文字状态始终可见。
- 任务完成态继续展示并发上限、总耗时与汇总计数；历史详情摘要复用同一展示结构（只读，无轮询除非 `status = running`）。
- 并发状态仅描述真实槽位与项状态；不显示虚构的队列位置或预计剩余时间。

**查询历史页签**

- 顶部工具栏：搜索框（占位“搜索域名或任务 ID”，带清空按钮，提交或停顿后应用）、状态筛选（全部 / 进行中 / 已完成 / 已中断）、刷新按钮、清理全部按钮（危险样式，需确认）。有选中项时显示“已选 N 条”和“删除所选(N)”危险按钮；工具栏计数显示“共 N 条，当前显示 M 条”。
- 列表采用分页表格，默认每页取设置页 `lists.defaultPageSize`（首次 50），底部“每页”选择器仅覆盖当次查看；显式 URL `historyPageSize` 优先。页码超界时查询成功后修正到末页并更新 URL。
- 状态与空态：加载显示加载态；失败显示错误说明与重试按钮；无记录显示空态“还没有查询历史”并引导到批量查询；搜索/筛选无结果显示空态与清除筛选按钮。
- 历史详情：点击行或“查看详情”打开当前页签内的历史详情视图（不新增路由），顶部显示返回历史列表、状态徽章、创建/开始/完成时间、并发上限与汇总，运行中显示实时并发状态；下方复用 `WhoisResultTable`（状态筛选、显示选项、列显隐/顺序/列宽偏好）与 `WhoisDetailDrawer`；工具栏提供导出 CSV、回填域名、删除记录。历史项没有 `raw`，详情组件不渲染原始响应折叠区；`INTERRUPTED` 项显示失败徽章与中断原因。
- 回填域名：把该历史任务的域名按输入顺序填入批量查询草稿并切到批量查询输入视图，不自动创建任务；草稿保留供用户修改。
- 删除确认：使用原生 `<dialog>` 确认，说明不可恢复、对象（单条任务 ID/时间/域名数或所选条数/全部条数）；默认焦点在取消；确认中防重入；失败保留确认层并显示原因；成功关闭并刷新列表与清除已删选择。
- 运行中的历史记录可以查看详情与并发状态，但导出与删除按钮禁用并说明“任务完成后才能导出/删除”；后端仍返回 `409 WHOIS_JOB_RUNNING` 作为最终保护。

**设置页**

- 设置页新增“注册局查询”分组（位于“列表显示”与“账号配置”之间或同组顺序，≤900px 延续顶部横向标签），提供“批量查询并发数”数值输入，范围 `1–32` 整数，默认 `2`，采用与“全量刷新跳过阈值”一致的草稿、失焦/提交校验、首错聚焦、`aria-describedby`、已保存值提示、撤销与保存流程。
- 说明文案：“新建批量查询任务时读取；运行中任务与重试沿用创建时的并发数。默认 2，提高并发会增加注册局限流与超时风险。”
- 校验失败提示“请输入 1–32 的整数并发数。”；保存成功 toast 说明“后续新建批量查询任务使用 N 个并发”；仅提交变更字段，未保存离开继续触发确认；保存失败保留草稿并显示原因。

**表格复用要求**

- 已按仓库门禁阅读 [DESIGN.md](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md) 与 [可复用表格组件说明](../../apps/web/src/components/table/README.md)。
- 参考实现：
  - 历史列表与账号/同步范围选择表的页面级数据表：`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/components/SyncScopeDialog.tsx` 与 `apps/web/src/components/AccountImportDialog.tsx`；复用 `.data-table`、`table-layout: fixed`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth`、44px 粘左 `.col-check`、固定粘右 `.col-actions`、`.account-name-copy`/`.import-cell-text`、`.domain-open`/`.domain-name`、`WhoisStatusBadge`、`EmptyState` 与分页表尾写法。
  - 历史详情结果表复用现有 `WhoisResultTable`、`DisplayPanel`、`useWhoisResultTablePrefs` 与 `WhoisDetailDrawer`，不另写第二套结果表。
  - 设置页分组与校验复用 `SettingsPage.tsx` 现有草稿/保存/离开保护结构；确认弹窗复用 `Dialog.tsx`；提示复用 `ToastProvider`。
- 与参考实现的差异：
  - 历史表为新增页面内表格，无既有列配置；在 `apps/web/src/lib/table-prefs.ts` 集中声明 `WHOIS_HISTORY_COLUMNS` 与 `useWhoisHistoryTablePrefs`（按列 id 持久化列宽），新增 44px 选择列与粘右操作列（查看详情图标按钮）；不新增一次性 `.xxx-table` CSS 或私有单元格样式。
  - 历史表暂不提供 DisplayPanel 列显隐/列顺序（字段固定为摘要列），列宽仍支持拖拽、键盘与持久化；如需显隐/排序后续按共享 `DisplayPanel` 扩展。
  - 历史详情为只读，不提供重试/新建查询；回填域名由页面切换到批量查询草稿完成。
- 交付验收按仓库表格清单逐项量测并记录：默认/最小列宽下表头文案与列宽把手重叠为 0、单元格子元素不越界、截断带 `title`、方向键/拖拽/恢复只改目标列、刷新持久化、粘性列背景不透明、选择与批量确认计数一致；在 1280 及更宽视口查看实际截图与浏览器控制台/服务端日志。

#### 机制图

以下时序图描述批量查询从创建到持久化、并发展示与重启恢复的闭环。

```mermaid
sequenceDiagram
  actor U as 用户
  participant W as WhoisToolPage
  participant A as Whois API
  participant J as WhoisJobManager
  participant S as WhoisService
  participant H as WhoisHistoryStore
  U->>W: 在设置页保存并发数或创建批量任务
  W->>A: PATCH /settings (whois.concurrency)
  A->>A: 校验 1-32 并写入 settings
  W->>A: POST /whois/jobs { domains }
  A->>J: createJob(domains)
  J->>A: 读取 whois.concurrency
  J->>H: 插入任务与全部项 (status=running/queued)
  J-->>W: 202 WhoisJob (concurrency, items)
  loop 并发槽位最多 job.concurrency 个
    J->>H: 项进入 running 与 startedAt
    J->>S: lookup(domain)
    S-->>J: WhoisLookupResult (剥离 raw)
    J->>H: 更新项终态与任务汇总
  end
  J->>H: 任务 completed 与 finishedAt
  loop 每秒轮询
    W->>A: GET /whois/jobs/:id
    A-->>W: 汇总、运行中项、startedAt 与并发上限
  end
  U->>W: 打开查询历史页签
  W->>A: GET /whois/history?page=&status=&q=
  A->>H: 分页查询摘要
  W->>A: GET /whois/history/:id / export.csv
  A->>H: 读取明细或导出 structured items
```

以下状态图描述任务与项在正常完成、重试与服务重启恢复之间的转换。

```mermaid
stateDiagram-v2
  [*] --> running: 创建批量任务
  running --> completed: 全部项进入终态
  running --> interrupted: 服务重启恢复
  completed --> running: 重试 failed/timeout 项
  completed --> completed: 全部项为 invalid
  interrupted --> [*]
  completed --> [*]
  note right of interrupted: queued/running 项写为 failed(INTERRUPTED)
```

### 失败处理与恢复

- 并发设置读取失败或存储损坏：回退默认 `2`，不阻塞任务创建；`PATCH` 校验失败返回 `400` 且不部分生效。
- 历史写入失败：不应让查询任务失败；`WhoisHistoryStore` 写入异常记录脱敏日志（仅任务 ID、项位置与错误码，不含域名之外的个人字段），内存任务与查询结果继续，API 查询当前任务不受影响。若任务创建时历史头写入失败，内存任务仍可运行并在完成后尝试更新；历史缺失按不存在处理。
- 进程崩溃或重启：启动时统一将遗留 `running` 历史标记为 `interrupted`，未完成项写为 `failed(INTERRUPTED)`，已完成项与汇总保留；不重放旧请求，不恢复执行。
- 删除竞态：分页列表加载后被其他标签页删除或任务已完成，单条删除返回 `404` 时前端提示并刷新列表；批量删除/清理遇到运行中任务返回 `409 WHOIS_JOB_RUNNING`，前端展示原因并刷新。
- 导出失败：任务不存在显示“历史记录不存在或已删除”，运行中显示“任务完成后才能导出 CSV”；其他错误显示 `ApiError.message` 与重试入口。
- 回滚：迁移只新增表，不改既有表；回退代码后新旧表可并存且被忽略，历史数据留在本地数据库，用户可通过后续版本继续清理或手工备份删除。

### 风险与恢复边界

- 影响面：共享契约（`settings.ts`、`whois.ts`）、服务端设置/迁移/任务管理器/路由/启动恢复、前端 `/whois` 与设置页、表格预置与 API 查询 hooks；不涉及注册商账号、域名同步、NS 写入、导出列结构与认证逻辑。
- 风险等级：T2（新增持久化表与跨模块契约变更；有明确迁移、启动恢复与删除保护，可代码回滚）。
- 隐私风险：历史保存注册商公开联系方式与查询尝试路径，不保存 `raw` 与完整联系人对象；日志只记录任务 ID、数量、耗时与脱敏错误码；删除/清理为不可逆本地操作，需要确认。
- 性能风险：并发上限开放到 32 时可能增加注册局限流与超时概率，由设置页说明与默认 2 缓解；历史项写入按状态转换逐次执行，每任务最多 500 项，使用事务与 WAL，避免长时间锁库。
- 数据增长：历史不自动清理，列表分页且支持删除/清理；文档写明保留边界，不把“自动清理”伪装已完成能力。

### 验收与验证

- 自动化测试不访问外网，通过依赖注入替换 `rdapper` 查询与 Bootstrap 获取，覆盖：
  - 设置：默认 2、合法 1–32 持久化与重启保持、越界/小数/字符串/空分组/未知字段拒绝、损坏值回退 2。
  - 并发：新建任务读取设置并固化 `concurrency`、运行中改变设置不影响当前任务、重试沿用原并发、最多同时执行 `min(concurrency, 队列长度)` 个 lookup、项 `startedAt` 在进入 running 时写入、完成后不再变化。
  - 历史：创建任务落库、逐项状态更新、完成后状态/汇总/时间正确、失败项重试覆盖写入、重启恢复将 running 标记 interrupted 且未完成项为 failed(INTERRUPTED)、已完成项保留；历史列表分页/状态筛选/搜索（ID、域名、通配符字面量）/排序；详情按输入顺序返回且不含 `raw`；单条/批量/清空删除及运行中 409、事务一致；历史 CSV 导出与现有导出列一致并带 BOM/公式注入防护。
  - 路由：认证、CSRF、参数校验、错误模型、404/409/200 分流。
  - 前端：表单校验/草稿/未保存保护、页签与 URL 参数还原、并发状态计算、历史列表分页/筛选/选择/确认弹窗、回填域名不自动提交、运行中按钮禁用原因。
- 手动走查在实际入口 `http://127.0.0.1:8765/` 使用最新构建：
  - 设置页修改并发数为 4 并保存，重启服务后仍为 4；新建批量查询确认任务摘要显示并发上限 4、运行中/排队/当前域名与已用时间实时变化，运行中改设置为 2 不影响当前任务。
  - 完成一次批量查询（含无效域名与失败/超时项），刷新页面与重启服务后在“查询历史”页签看到记录；查看详情、筛选、搜索、分页、显示选项、列宽拖拽与刷新保持、行详情抽屉、导出 CSV、回填域名到批量查询；删除单条/批量/清空有确认与结果反馈。
  - 制造/模拟服务重启中断任务，确认历史显示“已中断”、未完成项显示失败原因。
  - 按表格验收清单量测列宽、表头与把手重叠、单元格越界、粘性列背景、键盘与持久化；检查浏览器控制台 0 错误与服务端日志无原始响应/邮箱泄漏。
- 执行 `pnpm check` 与 `pnpm build`，首屏预算通过；spec 索引、设计文档、API 契约、`DESIGN.md`、`README.md` 与既有 `whois-lookup.md` 同步；交付前由用户在实际入口验收后再提交。

### 预计涉及文件

- 共享契约：`packages/shared/src/whois.ts`、`packages/shared/src/settings.ts`、对应测试与 `packages/shared/src/index.ts`。
- 服务端：`apps/server/src/db/schema.ts`、`apps/server/drizzle/0007_whois_history.sql`、`apps/server/src/whois/jobs.ts`、新增 `apps/server/src/whois/history.ts`、`apps/server/src/routes/whois.ts`、`apps/server/src/settings/service.ts`、`apps/server/src/app.ts`、`apps/server/src/routes/settings.ts`（如需错误映射）与对应测试。
- 前端：`apps/web/src/pages/WhoisToolPage.tsx`、新增 `apps/web/src/components/WhoisHistoryPanel.tsx`/`WhoisHistoryTable.tsx`（名称可按实现调整）、并发状态组件、`apps/web/src/pages/SettingsPage.tsx`、`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/lib/table-prefs.ts`、`apps/web/src/components/WhoisStatusBadge.tsx`（如需中断原因展示）、`apps/web/src/styles.css` 与相关测试。
- 文档：本设计、`docs/specs/0021-whois-history-concurrency.md`、`docs/specs/README.md`、`docs/design/api-contract.md`、`docs/design/whois-lookup.md`、`docs/design/settings-page.md`、`DESIGN.md`、`README.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`（如新增参考实现）。

### 实现结果（2026-12-20）

- 共享契约与设置：`whois.concurrency`（1–32，默认 2）、`WhoisJob.concurrency`、`WhoisBatchItem.startedAt`、`interrupted` 任务状态与历史列表/详情/删除/导出 schema 已落地；`GET/PATCH /api/v1/settings` 支持读写与严格校验，损坏值回退 2。
- 持久化与任务：新增迁移 [`0007_whois_history.sql`](../../apps/server/drizzle/0007_whois_history.sql) 与 `whois_jobs` / `whois_job_items`；[`whois/history.ts`](../../apps/server/src/whois/history.ts) 实现创建、逐项/任务更新、分页搜索、详情、删除/批量删除/清空、启动恢复中断；[`whois/jobs.ts`](../../apps/server/src/whois/jobs.ts) 创建任务时读取并固化并发，重试沿用，项进入运行写 `startedAt`，历史写入失败不阻塞查询。
- API 与界面：新增 `/api/v1/whois/history`、`/api/v1/whois/history/:id`、删除、批量删除、清空与历史 CSV 导出；`/whois` 新增第三个“查询历史”页签、并发状态区、历史列表/详情/显示选项/行详情抽屉/回填域名/导出/确认删除，设置页新增“注册局查询”分组。
- 验证：
  - `pnpm check` 通过：shared 33、server 386 通过/2 跳过、desktop 21、web 70、ops 30、windows 5、electron 6；Biome 0 error（241 条既有 warning，2 条 info）。
  - `pnpm build` 通过：`assets/index-CrP2BajM.js` 367.53 kB minified / 113.26 kB gzip，首屏预算检查通过。
  - 实际入口 `http://127.0.0.1:8765/` 已通过 `node scripts/ops.mjs restart` 重启，`ops status --json` 为 `running: ok`、`database: ok`、`buildChanged: false`、`webBuildId: mxvz3prz-jti4tdpo`；页面与最新 `WhoisToolPage` / `SettingsPage` 资源可访问且包含新功能文案；当前 8765 为局域网密码模式，登录后的 UI 走查留给用户验收。
  - 同一构建在临时回环免密实例完成 1280/1440 走查（脚本与截图位于仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-whois-verify-evidence/`）：设置保存/重连保持；并发上限 4 时运行中 4/4、排队 1、四个槽位域名与完成态总耗时；历史列表搜索/刷新还原、列宽键盘 +8 与恢复、最窄列宽全部表头文案与把手重叠 0、单元格子元素越界 0；1440 容器填满无横向滚动；详情无原始响应、历史 CSV 含 8 行且无 `raw`、回填 7 个域名并切回批量输入、单条/批量删除确认与空态正常；浏览器控制台与页面错误 0。
  - 走查中修复两个问题并复验：历史页签曾因隐藏挂载缓存为空不刷新，改为进入页签时挂载；单条删除曾因清理活跃详情缓存触发预期 404 控制台错误，改为仅失效列表缓存。
  - 已知边界：1280 视口下历史表默认列宽合计 1040px，容器约 966px，由 `.table-scroll` 内部横向滚动 74px 且操作列粘右可见；最窄列宽合计 966px 可完整显示。历史自动清理、暂停/取消/执着模式等仍按非目标不实现。
