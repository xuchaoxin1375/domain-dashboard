# 名称服务器批量执行与服务端批次历史

- 状态：Accepted，2026-12-15；方向与默认行为已确认（服务端历史 + 浏览器续跑）
- 关联：[控制台重设计](console-redesign.md)、[API 契约](api-contract.md)、[注册商 API 记录](../provider-api-notes.md)

## 背景与问题

- `MAX_NAMESERVER_BATCH = 50` 是项目自设的单次写入上限，不是注册商硬限制；它在共享 schema、服务端预览、NS 向导和清单弹窗四处生效。
- 用户导入较长清单后，选择超过 50 个会被向导阻断，只能手动拆批。
- 真实写入是逐域名串行：每个域名 1 次写 + 1 次回读，域名之间只 `sleep(15ms)`。按现有注册商限流记录，直接放大上限会显著增加 429 和部分失败风险。
- 现有 `operations` / `operation_items` 已保存逐域名结果，但没有“批次”这一层，无法把多次 preview/apply 串起来，也没有历史入口和断点续跑。
- 真实 NS 写入尚未用真实域名验证；本期仍以 Mock 走查为主，真实写入只做保守节流。

## 目标

- 一次选择最多 500 个域名（与清单匹配上限一致），按每批 50 个执行。
- 服务端新增批次表，持久化批次清单、目标 NS、进度、当前 operation、暂停原因、汇总和每批结果关联。
- 浏览器逐批推进：页面打开时自动调用 `advance` 并轮询当前批；关闭页面后当前批继续在服务端执行，未开始的批次停在待继续。
- 任意设备重新打开批次详情页，都能看到历史与进度，并从断点继续。
- 每批仍走完整的“预览 → apply → 回读”安全链，单批失败不影响其他批次。
- 限流、认证失败、服务中断时暂停，剩余批次可继续。
- 文案和文档明确上限、分批、暂停、页面生命周期与历史保留边界。

## 非目标

- 不做服务端后台自动逐批执行；关闭页面后不会自动开始下一批。
- 不自动重试限流项；用户等待后手动继续。
- 不改变各注册商的 NS 数量上限（Hostinger 4 个、Truehost 5 个等）。
- 不支持多个批次同时处于 `pending` / `running`；同一时间只允许一个活动批次。
- 不做真实域名的 NS 写入验证。

## 限额与状态

| 项目 | 值 | 说明 |
|---|---|---|
| 单次选择上限 | 500 | `MAX_NAMESERVER_SELECTION`，与 `MAX_DOMAIN_MATCH` 数值对齐，但独立命名 |
| 每批写入上限 | 50 | 保持 `MAX_NAMESERVER_BATCH` |
| 全量计划上限 | 500 | `POST /nameservers/plan`，只读、不落库 |
| 单批预览 TTL | 10 分钟 | 现有 `PREVIEW_TTL_MS` |
| 客户端单批轮询上限 | 15 分钟 | 超时显示“任务可能仍在后台”，可刷新继续 |
| 批次历史保留 | 默认保留 | 本地 SQLite 增长很小；后续可加手动删除或保留策略 |

批次状态：

| 状态 | 含义 |
|---|---|
| `pending` | 已创建，尚未开始第一批 |
| `running` | 有批次在推进，或等待下一次 `advance` |
| `paused` | 因限流、认证失败、服务中断或提交失败暂停 |
| `stopped` | 用户停止后续批次，当前批可能仍在服务端执行 |
| `completed` | 所有子批次成功（含推测成功） |
| `partial` | 部分子批次或逐域名失败/未知 |
| `failed` | 没有任何成功项（含推测成功） |

## 数据模型

新增两张表，逐域名结果继续使用现有 `operations` / `operation_items`，不重复存。

### `nameserver_batches`

| 字段 | 说明 |
|---|---|
| `id` | 批次 ID |
| `status` | 上表状态 |
| `target_nameservers_json` | 目标 NS |
| `domain_ids_json` | 已确认可执行的域名 ID 顺序清单 |
| `batch_size` | 50 |
| `total_batches` | `ceil(domainIds.length / batchSize)` |
| `next_batch_index` | 下一批下标，从 0 开始 |
| `current_operation_id` | 当前已提交、待轮询的 operation，FK `operations.id` |
| `current_batch_index` | 当前 operation 对应的批次下标 |
| `pause_code` | `rate_limited` / `auth` / `interrupted` / `apply_failed` |
| `pause_message` | 可展示的暂停原因 |
| `stop_requested` | 用户请求停止后续批次 |
| `summary_json` | 已完成批次的聚合 `{ total, succeeded, failed, unknown }`；`succeeded` 含推测成功（`presumed_success`） |
| `idempotency_key` | 创建批次幂等键，唯一 |
| `created_at` / `updated_at` / `started_at` / `finished_at` | 时间 |

### `nameserver_batch_operations`

| 字段 | 说明 |
|---|---|
| `batch_id` | FK `nameserver_batches.id`，级联删除 |
| `batch_index` | 批次下标 |
| `operation_id` | FK `operations.id`，唯一 |
| `status` | 子 operation 终态 |
| `summary_json` | 子 operation 汇总 |
| `created_at` / `updated_at` | 时间 |

主键为 `(batch_id, batch_index)`。批次详情通过 `operation_id` 读取现有 `getOperation`，拿到逐域名结果。

迁移文件：`apps/server/drizzle/0003_nameserver_batches.sql`。新增索引：批次状态、创建时间、幂等键、子 operation 唯一。

## API

### `POST /nameservers/plan`

请求体与 preview 相同，`domainIds` 1–500。返回 `targetNameservers`、`summary`、`items`、`risks`，不写 `nameserver_previews`，不产生可执行凭证。只用于确认页。DNSSEC 风险与 `acknowledgedRiskCodes`、`409 DNSSEC_ACK_REQUIRED` 以及批次后续批沿用创建时确认的扩展见 [DNSSEC 控制与 NS 变更防护](dnssec-control.md) 与 [SPEC-0023](../specs/0023-dnssec-control.md)。

### `POST /nameservers/batches`

要求 `Idempotency-Key`。

请求：

```json
{
  "domainIds": ["..."],
  "targetNameservers": ["ns1.example.com", "ns2.example.com"]
}
```

服务端重新计算可执行域名，排除只读/不可变更项，创建批次清单；没有可执行项返回 `409 NO_ELIGIBLE_DOMAINS`。已有 `pending` / `running` 批次时返回 `409 BATCH_RUN_ACTIVE`。

响应：

```json
{
  "id": "...",
  "status": "pending",
  "totalDomains": 120,
  "batchSize": 50,
  "totalBatches": 3,
  "nextBatchIndex": 0,
  "summary": { "total": 0, "succeeded": 0, "failed": 0, "unknown": 0 }
}
```

### `POST /nameservers/batches/:id/advance`

浏览器驱动入口。服务端同步处理，不等待注册商写入：

- 有 `current_operation_id`：
  - operation 未到终态：返回 `202` 和当前 `operationId` / 状态，客户端继续轮询。
  - operation 已到终态：在事务中写入 `nameserver_batch_operations`、更新汇总和 `next_batch_index`、清空当前 operation；根据 `batchPauseCode` 判断是否置为 `paused`；根据 `stop_requested` 判断是否置为 `stopped`；没有下一批时置为终态。
- 没有 `current_operation_id`：
  - 已停止或已到末尾：返回当前状态，不创建新 operation。
  - 否则创建下一批 preview，使用确定性幂等键 `ns-batch:<batchId>:<batchIndex>` 调用 apply，记录 `current_operation_id` / `current_batch_index`，返回 `202`。
- 客户端重复调用、响应丢失后重试，都会返回同一个 operation，不会重复写入。

响应包含：`id`、`status`、`currentBatchIndex`、`currentOperationId`、`operationStatus`、`nextBatchIndex`、`totalBatches`、`summary`、`pauseCode`、`pauseMessage`。

### `POST /nameservers/batches/:id/resume`

仅允许 `paused` / `stopped`。清除暂停码、`stop_requested`，状态置为 `running`。不直接创建 operation，客户端随后调用 `advance`。已有其他活动批次时返回 `409 BATCH_RUN_ACTIVE`。

### `POST /nameservers/batches/:id/stop`

- 没有当前 operation：立即置为 `stopped`。
- 有当前 operation：设置 `stop_requested=1`，当前批继续；下次 `advance` 记录本批结果后置为 `stopped`。

### `GET /nameservers/batches`

分页返回历史摘要：`id`、`status`、`targetNameservers`、`totalDomains`、`processedDomains`、`totalBatches`、`nextBatchIndex`、`summary`、`pauseCode`、`createdAt`、`finishedAt`。支持 `status` 过滤和 `page` / `pageSize`。

### `GET /nameservers/batches/:id`

返回批次详情：

- 批次字段、汇总、进度、暂停信息。
- `batches`：已完成的子批次，含 `index`、`operationId`、`status`、`summary` 和完整 `operation`（逐域名结果）。
- `currentOperation`：当前未归档的 operation（如果有）。
- 未开始的批次不返回 operation，用总数推算。

### `GET /meta`

增加 `maxNameserverSelection`，`maxNameserverBatch` 保持 50。

### 错误码

| 状态 | code | 说明 |
|---|---|---|
| 409 | `BATCH_RUN_ACTIVE` | 已有 `pending` / `running` 批次 |
| 409 | `NO_ELIGIBLE_DOMAINS` | 没有可执行域名 |
| 409 | `BATCH_NOT_RESUMABLE` | 当前状态不允许 resume |
| 409 | `BATCH_NOT_ADVANCEABLE` | 已停止/已终止，需先 resume 或新建 |
| 404 | `NOT_FOUND` | 批次或域名不存在 |

## 浏览器驱动流程

```mermaid
sequenceDiagram
  actor U as 用户
  participant W as 批次详情页
  participant S as 服务端
  participant P as 注册商 API

  U->>W: 在向导确认，创建批次
  W->>S: POST /nameservers/batches
  S-->>W: batchId + 批次清单
  W->>W: 跳转批次详情页

  loop 页面保持打开，直到暂停/停止/完成
    W->>S: POST /nameservers/batches/:id/advance
    alt 已有当前 operation
      S-->>W: operationId + 状态
    else 启动下一批
      S->>S: 创建 preview + apply（确定性幂等键）
      S-->>W: operationId
      S->>P: 逐域名写入 + 回读（2 秒/域名）
    end
    W->>S: GET /operations/:id 轮询
    S-->>W: 本批终态
    alt 限流 / 认证失败 / 服务中断
      W->>S: advance（归档本批并暂停）
      S-->>W: status=paused
      W-->>U: 显示“继续剩余批次”
    end
  end

  Note over W,S: 关闭页面后，当前批继续在服务端执行；剩余批次等下次打开详情页再推进
```

- 详情页打开且批次为 `pending` / `running` 时自动驱动。
- `paused` / `stopped` 不自动继续，必须用户点“继续剩余批次”。
- 页面卸载时停止客户端循环，服务端当前 operation 不受影响。
- 刷新页面后重新拉取批次详情；如果当前 operation 已提交，继续轮询；否则调用 `advance`。

## 服务端实现

- 从 `createPreview` 抽出 `buildPreview(database, input)`，返回 `{ targets, items, risks, summary }`；`createPreview` 负责限额、落库和 `id/expiresAt`；`createPlan` 只返回计算结果。
- 新增 `apps/server/src/nameservers/batches.ts`：
  - `createBatchRun`
  - `advanceBatchRun`
  - `resumeBatchRun`
  - `stopBatchRun`
  - `listBatchRuns`
  - `getBatchRunDetail`
  - `recoverInterruptedBatchRuns`
- `processOperation` 的 `sleep(15)` 改为 `await sleep(writeIntervalMs(row.account.kind))`；Mock 15ms，live 2000ms。
- 子批次 apply 使用确定性幂等键，避免 `advance` 重试造成重复 operation。
- 归档子批次、更新汇总、推进 `next_batch_index` 放在同一个 SQLite 事务。
- 启动顺序：先 `recoverInterruptedOperations`，再 `recoverInterruptedBatchRuns`。后者把 `running` 批次中已中断的当前批归档并置为 `paused`（`interrupted`），把没有当前 operation 的 `running` 批次置为 `paused`，等待用户继续。
- 同一时间只允许一个 `pending` / `running` 批次；`paused` / `stopped` 不阻塞新建，但 UI 提示先处理旧批次。

## 前端

### 入口调整（2026-12-28，SPEC-0055）

[SPEC-0055](../specs/0055-domain-bulk-nameserver-change.md) 将批量变更入口迁回域名列表：移除独立 `/nameservers/change` 向导页面与侧栏入口（旧地址重定向 `/domains`）；域名列表批量条“变更名称服务器”打开两步弹窗（目标名称服务器 → 确认执行计划），复用本设计的 `POST /nameservers/plan`、`POST /nameservers/batches`、DNSSEC 确认码、幂等键与批次详情跳转，动作范围为全部已选域名。批次历史/详情页“新建变更/发起新的变更”跳转 `/domains`；“重试未成功项（N）”按 failed/unknown/skipped 顺序取前 500 个 ID 通过一次性路由 state 预选并自动打开弹窗。以下“路由与入口 / 向导三步”描述保留为批次机制的历史实现记录，当前入口以本节与 SPEC-0055 为准；批次状态机、限额、执行反馈与续跑语义不变。

### 路由与入口

- 新增 `/nameservers/batches`：批次历史列表。
- 新增 `/nameservers/batches/:id`：批次详情、进度、逐域名结果、继续/停止。
- 侧栏“名称服务器变更”组下增加“批次历史”；面包屑同步。
- NS 向导改为三步：选择域名 → 目标 NS → 预览确认。确认后创建批次并跳转详情页。
- 向导页头和确认页提供“批次历史”链接。

### 批次详情页

- 自动驱动：批次 `pending` / `running` 时调用 `advance`，轮询当前 operation，完成后再次 `advance`。
- 顶部摘要：状态、目标 NS、总域名、已处理、成功/失败/未知、当前批次 i/M。
- 进度条：已处理 / 总数。
- 批次列表：每批状态、域名数、成功/失败/未知；当前批高亮。
- 逐域名处理明细：合并各子 operation 的 items，按整体处理顺序连续编号；执行中默认筛选“当前批”，可切换“全部 / 仅失败 / 仅未知 / 未执行”；超过每页条数分页。复用共享表格协议（`useColumnWidths`、`ResizableColgroup`、`ColumnResizer`、填充列、`tableMinWidth`、`.data-table`），列宽按列 id 持久化，长域名/读回 NS/错误说明在单元格内省略并保留完整 `title`；逐域名状态含 `presumed_success`（推测成功）：写入请求未报错但注册商未返回回读结果，计入成功汇总、不进入“重试未成功项”；`unknown` 仅用于回读与目标不一致等无法确认情况。
- 执行进度提示只按真实状态展示：当前批 `running` 且存在 `runningItem` 时显示“正在处理 <域名>”；无 `runningItem` 快照时显示当前批已处理/排队/剩余与预计剩余，不编造当前对象或“等待下一个域名”等占位阶段；当前批结束且推进请求进行中时显示“正在推进下一批…”。
- 操作：
  - `paused` / `stopped`：继续剩余批次。
  - `pending` / `running`：停止后续批次。
  - 有失败/未知：重试失败项（回到向导，带入失败域名）。
  - 终态：发起新的变更、返回域名列表。
- 页面关闭提示：当前批继续，剩余批次需回到本页继续。

### 批次历史页

- 表格列：创建时间、状态、目标 NS、域名数、进度、成功/失败/未知、操作。
- 状态筛选、分页。
- 行操作：查看详情；`paused` / `stopped` 显示“继续”；`running` 显示“查看进度”。
- 空态说明：完成一次 NS 变更后会保留批次与结果。

### 状态与查询

- 批次详情查询在 `running` 时每 2 秒刷新，终态停止。
- 历史列表在有活动批次时每 5 秒刷新。
- 创建、resume、stop、advance 使用 mutation；advance 不由 React Query 缓存，按顺序调用。
- 驱动循环只在一个页面实例中运行；多标签页同时打开时，服务端 `current_operation_id` 保证不会重复创建 operation，但 UI 可能重复轮询，文档提示一次只在一个页面继续。

## 文案

| 位置 | 文案 |
|---|---|
| 向导页头 meta | `单次最多选择 500 个域名；每 50 个一批执行` |
| 步骤一计数 | `已选 {n} / 500` |
| 步骤一超过 50 | `已选 {n} 个，将分 {m} 批执行；每批执行前都会重新预览。` |
| 步骤一超过 500 | `一次最多选择 500 个域名；请先取消部分选择，或分多次导入执行。` |
| 步骤二按钮 | `生成执行计划` |
| 步骤三说明 | `确认后按每批 50 个依次执行；遇到限流或认证错误会暂停，剩余批次可继续。` |
| 确认勾选 | `我已确认将修改 {eligible} 个域名的名称服务器（共 {n} 个已选，分 {m} 批执行）` |
| 不可变更提示 | `其中 {ineligible} 个只读或不可变更，已跳过。` |
| 执行按钮 | `创建批次并执行 {eligible} 个变更（{m} 批）` |
| 创建成功 | `批次已创建，正在打开执行详情…` |
| 批次详情标题 | `批次执行` / `批次详情` |
| 执行中进度 | `第 {i} / {m} 批 · 已处理 {processed} / {total}` |
| 执行中实时状态 | 有运行项时 `正在处理 {域名} · 当前批已处理 {x} / {m} · 剩余 {n} 个`；无运行项快照时 `当前批处理中 · 已处理 {x} / {m} · 排队 {q} · 剩余 {n} 个`；排队中 `第 {i} 批排队中`；当前批已结束 `当前批已结束`，推进请求进行中才显示 `正在推进下一批…` |
| 页面生命周期提示 | `当前批会在服务端继续；关闭页面后，剩余批次需要回到本页继续。` |
| 限流暂停 | `第 {i} 批触发注册商限流，已暂停。请等待几分钟后点“继续剩余批次”。` |
| 认证暂停 | `第 {i} 批注册商认证失败，已暂停。请检查账号凭据后继续。` |
| 中断暂停 | `第 {i} 批因服务重启中断，已暂停。请先检查注册商中的实际状态。` |
| 提交失败暂停 | `第 {i} 批提交失败，已暂停。可以点“继续剩余批次”重试当前批。` |
| 继续按钮 | `继续剩余批次` |
| 停止按钮 | `停止后续批次` |
| 停止确认 | `停止后当前批次仍会在后台执行，未开始的批次不再推进。可在批次历史中继续。确定停止？` |
| 停止提示 | `已停止后续批次；当前批完成后不会自动开始下一批。` |
| 完成汇总 | `全部批次完成：成功 {s}，失败 {f}，未知 {u}` |
| 暂停汇总 | `已暂停：成功 {s}，失败 {f}，未知 {u}，未执行 {p}` |
| 历史页说明 | `批次进度保存在服务端；关闭页面后当前批会继续，未开始的批次可在详情页继续。` |
| 历史页空态 | `还没有批次记录。完成一次名称服务器变更后会在这里保留进度和结果。` |
| 清单弹窗超过 50 | `已匹配 {n} 个；超过 50 个将分 {m} 批执行。`（信息样式，不再用红色错误样式） |
| 清单弹窗超过 500 | `最多选择 500 个域名；请先取消部分已选，或分多次导入。` |
| 清单勾选 toast | `已勾选 {n} 个域名，将分 {m} 批执行` |

## 测试与验收

服务端：

- plan 返回 500 个域名、不写 `nameserver_previews`；501 个返回 400。
- 创建批次：只保留可执行域名、生成正确批次数、幂等键重复创建返回同一批次。
- `advance` 启动第一批并返回 operationId；重复调用返回同一 operation。
- operation 完成后 `advance` 归档子批次、更新汇总和 `next_batch_index`，再启动下一批。
- 限流/认证/interrupted 结果归档后置为 `paused`；resume 后从下一批继续。
- stop：当前批完成后置为 `stopped`，不再启动下一批。
- 没有可执行域名、已有活动批次、终止批次 resume 的错误码。
- 重启恢复：`running` 批次归档中断的当前批并置为 `paused`。
- `writeIntervalMs` 映射测试；不要在测试里真的等 2 秒，注入 sleep 或只测映射。

共享：

- 切批边界（0/1/50/51/500）。
- 汇总与暂停判定（rate limited/auth/interrupted/普通失败）。

Web：

- 手工：两个 Mock 账号共 120 个域名，选 120 → 3 批 → 详情页自动推进 → 汇总。
- 手工：执行中刷新页面，确认当前批继续、详情页恢复；关闭页面再打开历史页，确认状态与继续入口。
- 手工：暂停/停止按钮、失败项重试、历史筛选。
- 文档：README、api-contract、console-redesign、provider-api-notes 同步。

## 已知边界

- 关闭页面后不会自动开始下一批；只有当前批继续。
- 同一时间只允许一个活动批次；其他 NS 写入（单域名编辑、旧 apply 接口）仍可能与批次并行，需避免同时操作。
- 批次历史默认保留，暂不自动清理；后续可加手动删除或保留策略。
- 真实写入尚未验证；2 秒/域名的节流是保守估计，不是注册商承诺。
- 结果表在 500 行时只做筛选和分页，不做虚拟滚动。
- 多标签页同时打开同一批次时，服务端不会重复创建 operation，但可能重复轮询；建议只在一个页面继续。

## 实施顺序

1. 共享常量、schema、类型、纯函数与测试。
2. 数据库表、迁移、启动恢复。
3. 服务端批次服务、路由、plan、节流与测试。
4. Web API/queries、批次历史页、批次详情页、驱动循环。
5. NS 向导三步改造、清单弹窗上限与文案。
6. README、API 契约、控制台设计、注册商笔记。
7. 类型检查、测试、构建、Mock 浏览器走查。

## 已确认的默认行为

- 批次详情是唯一执行/续跑入口；向导确认后跳转详情页。
- 批次历史默认永久保留，暂不自动删除。
- 同一时间只允许一个 `pending` / `running` 批次。

## 执行反馈改进

2026-12-20 按评审清单补充，规格见 [SPEC-0018](../specs/0018-nameserver-batch-feedback.md)。本节优先于上文与之冲突的细节。

### 限流或认证失败时提前停止当前批

原实现要等整批 50 个域名全部执行完才由 `batchPauseCode` 判定暂停，首个 429 后仍会继续写入后续域名。改进后：

- 操作项状态增加 `skipped`，表示因前序限流或认证失败而未执行的域名；`OperationSummary` 增加对应计数 `skipped`，旧数据缺少该字段时按 0 处理。
- `processOperation` 遇到首个 `PROVIDER_RATE_LIMITED` 或 `PROVIDER_AUTH` 后立即结束当前批，不再调用后续域名的注册商写入；当前项记为 `failed`，剩余未开始项记为 `skipped` 并带上可读的错误原因。
- 批次 `processedDomains` 只统计尝试过的域名（成功、失败、未知），未执行项不计入进度；暂停/终止汇总中的"未执行"包含这些跳过项。
- `paused` 批次仍未自动重试；`继续剩余批次` 从归档后的下一批开始，本批失败、未知与未执行项通过"重试未成功项"回到向导重新预览确认。

```mermaid
flowchart TD
  A["开始当前批"] --> B["逐域名写入并回读"]
  B --> C{"写入结果"}
  C -->|成功或普通失败| D{"还有下一项?"}
  D -->|是| B
  D -->|否| E["归档当前批并推进"]
  C -->|"限流或认证失败"| F["当前项记为失败<br>其余未执行项记为跳过"]
  F --> E
  E --> G{"暂停码存在?"}
  G -->|是| H["批次暂停并停下后续批次"]
  G -->|否| I["继续下一批或结束"]
```

### 批次实时状态字段

`NameserverBatchCore` 增加：

- `currentOperationStatus`：当前未归档 operation 的状态，没有时为 `null`。
- `currentSummary`：当前 operation 各状态项的汇总，没有时为 `null`；用于批次历史计算实时进度。

详情接口的 `currentOperation` 保持不变；列表接口据此可以显示当前批进度，并识别 `running` 批次中"当前批 operation 已结束但尚未 `advance`"的等待继续状态。

### 页面反馈

- 批次详情进度区增加：当前处理域名、当前批已完成/总数、已用时间、按当前批已观察速度估算的预计剩余时间、上次成功更新时间与连接刷新失败提示；当前 operation 持续超过 15 分钟时显示任务可能仍在服务端执行的提示和刷新入口。
- 轮询失败不再静默保留旧进度：显示"无法刷新进度、上次成功更新时间"警告与立即重试按钮。
- 暂停横幅写明继续将从第几批开始、剩余批数与未成功项数量；本批未成功项不随"继续剩余批次"自动重试；认证失败暂停提供账号页入口。
- `409 BATCH_APPLY_FAILED` 时重新拉取详情并展示暂停横幅与"继续剩余批次"，不再显示会再次触发 `BATCH_NOT_ADVANCEABLE` 的"重试推进"错误按钮。
- 批次历史进度改为包含当前批实时结果；等待打开详情页继续的 `running` 批次显示"当前批已完成，等待打开详情页继续"并引导打开详情页。
- 已知批次错误码统一映射为中文可行动文案；操作项错误按错误码优先给出中文说明。
