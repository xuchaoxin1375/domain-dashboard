# 账号配置同步与移除账号设计

- 状态：Accepted，2026-12-15 已实现并在实际入口验证
- 日期：2026-12-15
- 关联：[账号目录导入与批量同步](account-directory-import.md)、[API 契约](api-contract.md)、[账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)、[域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md)

## 背景与问题

- 现有导入是单向的：只处理 CSV 中存在的行（新建/更新），CSV 中已被移除的行不会触发任何操作；面板也没有删除账号的 API 或按钮。
- 本机核对：`spaceship.csv` 有 23 个有效账号，本地数据库有 25 个 Spaceship 账号；已从 CSV 删除的 `CSNLIN`、`WLL077` 仍留在本地（状态为认证失败，各挂 406、402 个本地域名，共 808 个）。
- 认证失败账号虽然被全量刷新自动跳过、默认统计也会忽略，但仍占用账号列表和本地数据；若移除的是其他异常账号（未检查、超时、非 401/403），它会继续被全量刷新反复请求，其域名也可能留在默认统计口径里。
- 用户希望把账号配置文件作为配置真源：从 CSV 删除账号后，面板能识别并移除对应本地账号；也可以在账号管理页直接移除账号，并把删除同步回对应 CSV 行。

## 目标

- 账号页提供显式的“同步账号配置”入口：读取配置目录，保留现有 CSV 原始预览与逐行导入（新建/更新），并列出“CSV 中已不存在的配置来源账号”，在用户确认后移除对应本地账号与域名缓存。
- 账号列表提供“移除账号”操作：确认后删除本地账号、密文凭据与本地域名缓存；配置来源账号可同时从对应 CSV 删除该行（默认勾选）。
- 任何会删除本地域名缓存的操作，执行前都通过确认弹窗或同步弹窗内的确认视图确认影响范围（账号、本地域名缓存数量）；遵循一次只开一个弹窗、不叠弹窗的界面规则。
- 配置来源与手动/Mock 账号区分开；配置同步不会移除手动添加的账号或 Mock 账号。
- CSV 写回只做“删除对应行”，保留表头、其他行、BOM 与换行风格；不向前端或日志暴露凭据明文，不写回标签、模式或凭据修改。
- 不监听文件变化、不自动删除；所有删除都由用户显式触发并确认。

## 非目标

- 不做软删除、回收站或账号恢复；账号移除后需通过 CSV 重新导入才能重新创建。
- 不从面板写回标签、只读/可写模式、凭据或新增账号到 CSV；面板内编辑这些字段仍以 CSV 导入或既有 PATCH 为准。
- 不改变注册商侧域名、不执行域名删除、转移或 NS 变更。
- 不删除已有名称服务器操作审计；审计保留域名名称快照，`domain_id` 由外键置空。
- 不监听配置目录、不做后台自动对账、不在保存设置后自动触发移除。
- 不删除未在配置目录中声明的 Mock 账号或手动添加账号；对它们只能在账号页手动移除本地数据。
- 不在设置页的 CSV 预览中增加移除操作；设置页继续负责目录配置与原始内容预览。

## 关键决策

### 账号来源标记

- `provider_accounts` 新增 `origin` 列：`config`（来自配置文件导入）或 `manual`（手动添加、Mock 账号）。`kind` 继续表示 `live` / `mock`。
- 新增迁移 `0005_account_origin.sql`：列默认 `manual`；既有 `kind='live'` 账号一次性回填为 `config`，以识别已经从 CSV 删除的历史账号。Mock 账号保持 `manual`。
- CSV 导入新建账号写入 `origin='config'`；CSV 更新既有账号只更新凭据/模式，不改变 `origin`。
- 手动新增 live 账号与 Mock 账号写入 `origin='manual'`；之后不被配置同步推断为待移除账号。
- `AccountSummary` 增加 `origin` 字段，供前端显示来源并在移除弹窗中决定是否提供“同时从 CSV 删除对应行”。既有字段不变。

### 配置同步与待移除账号推断

- `GET /api/v1/import/accounts` 在现有 `directory`、`files` 基础上增加：

```json
{
  "removedAccounts": [
    {
      "accountId": "…",
      "provider": "spaceship",
      "label": "CSNLIN",
      "mode": "read_write",
      "status": "error",
      "accountBlocked": true,
      "domainCount": 406,
      "lastListSyncAt": "2026-12-14T…"
    }
  ],
  "removalBlockedReason": null
}
```

- 待移除候选条件：本地 `kind='live'` 且 `origin='config'` 的账号，在所有已解析 CSV 文件中没有任何一行同时满足 `row.provider = 账号 provider` 且 `row.existingAccountId = 账号 ID`。
- 只要目录中至少一个 CSV 文件解析出错（未知注册商、无法读取、表头无法识别等），本轮不推断待移除账号：`removedAccounts` 为空，`removalBlockedReason` 返回可读原因，避免因文件临时损坏误删账号。
- 目录中没有 CSV 文件时同样不推断待移除账号，并返回原因；用户需先确认目录正确。
- 只有表头、没有数据行的可识别 CSV 文件视为该文件没有账号（不再报“CSV 没有数据行”错误），使清空某个注册商文件也能推断其账号待移除；完全空文件或无法识别注册商的仅表头文件仍视为错误并阻止推断。
- 同名冲突行（不同注册商）不计入匹配；重复标签中第一条能匹配到既有账号的行计入匹配。
- 待移除账号信息不包含凭据；返回 `status` 与派生 `accountBlocked`（`status=error` 且 `lastErrorCode=PROVIDER_AUTH`），供表格复用 `AccountStatusBadge` 展示认证失败/需要处理/未检查；与导入响应一样使用 `Cache-Control: no-store`，每次打开、切回窗口或点击“重新读取”都读取磁盘最新内容。
- 现有导入行动作（`create` / `update` / `conflict` / `missing`）与逐行导入流程保持不变。

### 移除账号与本地数据

- 新增接口 `POST /api/v1/accounts/:id/remove`，请求：

```json
{ "removeConfigRow": true }
```

- 响应：

```json
{
  "accountId": "…",
  "label": "CSNLIN",
  "provider": "spaceship",
  "origin": "config",
  "domainCount": 406,
  "configRow": { "removed": true, "file": "spaceship.csv", "row": 12 }
}
```

- `removeConfigRow` 省略或 `false` 时只删除本地账号；`configRow` 返回 `{ "removed": false, "file": null, "row": null }`。
- 仅 `origin='config'` 的 live 账号允许 `removeConfigRow=true`；手动账号或 Mock 账号该字段为 `true` 时返回 `422 INVALID_ACCOUNT`，不修改任何数据。
- 删除顺序：先通过校验并完成（若请求的）CSV 行删除，再在 SQLite 事务中删除账号行；账号删除依赖外键级联移除该账号的 `domains`，既有 `operation_items.domain_id` 置空并保留 `domain_name`、before/after 与错误信息，名称服务器操作审计仍可查看。
- 删除不触碰注册商侧域名与设置；不清理内存中已结束的同步任务历史，不修改 `settings`。
- 移除前校验（按顺序）：
  - 账号不存在返回 `404 NOT_FOUND`。
  - 账号当前同步任务中含 `queued` 或 `running` 条项时返回 `409 ACCOUNT_BUSY`，提示等待完成或先取消任务。
  - 该账号域名被运行中或排队中的名称服务器操作/批次引用时返回 `409 ACCOUNT_BUSY`，提示先完成或停止名称服务器操作。
  - 请求写回 CSV 但目录不存在或不是目录时返回 `404 CONFIG_NOT_FOUND`；文件读取/解析失败时不删除本地账号。
  - CSV 在读取与写回之间被其他程序修改时返回 `409 CONFIG_CHANGED`，不删除本地账号；前端提示重新读取后重试。
  - 请求写回 CSV 但对应行已不存在（例如已手动删除）不算错误：跳过 CSV 删除，返回 `configRow.removed=false`，继续删除本地账号。
  - 配置文件写入失败返回 `500 CONFIG_WRITE_FAILED` 与可读原因，不删除本地账号。
- 服务端写日志只记录账号 ID、标签、域名缓存数量、配置文件名与行号，不记录凭据。

### CSV 删除行写回

- 写回范围仅限当前配置目录内的 `*.csv`，文件名规则沿用只允许目录内 basename，拒绝 `..`、`/`、`\` 和绝对路径。
- 定位方式：复用导入解析结果，用 `existingAccountId === 账号 ID` 且 `provider` 相同的行定位到文件与行号；行号对应 CSV 数据行（跳过全空行）。
- 删除单条 CSV 记录，不改写其他记录的原始文本：保留表头、BOM、原有 CRLF/LF、引号与未涉及行；记录包含其行结束符时一并移除，最后一行无换行时只移除到文件末尾。仅表头文件删除后仍保留表头与原有换行。
- 写入方式：完整解析并生成新文本后，重新读取原文件校验 SHA-256 与读取时一致；写入同目录临时文件并保留原文件权限后原子替换原文件；任一步失败清理临时文件并返回错误。
- 不生成额外备份副本，避免明文凭据扩散；确认界面明确提示“CSV 对应行会被删除且面板无法恢复其凭据”。

### 页面与交互

账号页：

- 行操作区新增“移除”图标按钮（带 `aria-label` 与提示），所有账号均可移除本地数据；配置来源账号的确认弹窗默认勾选“同时从 CSV 删除对应行”，手动/Mock 账号不显示该选项。
- 移除确认弹窗展示账号标签、注册商、来源、将删除的本地域名缓存数量与影响说明：不影响注册商后台域名、不执行 NS 变更、已有操作审计保留；按钮文案带数量（如“移除账号及 406 个域名缓存”）。配置来源账号提示可取消勾选保留 CSV 行。
- 移除成功后关闭弹窗，使 `accounts`、`domains`、`stats` 与 `account-import-list` 查询失效；toast 说明已删除的本地域名缓存数量，以及是否同时删除了 CSV 行/未在 CSV 中找到对应行。
- 移除失败时在弹窗内就地展示错误并保留弹窗，不改变列表状态；`CONFIG_CHANGED` 时提示配置文件已变化并建议重新读取配置。

同步账号配置弹窗（现有“从配置文件导入”升级）：

- 入口按钮与弹窗标题改为“同步账号配置”，副标题说明读取配置目录、预览新增/更新与待移除账号，删除本地域名缓存前会确认。
- 保留现有按文件标签的 CSV 原始预览、掩码列、搜索、逐行导入与“导入全部/导入所选”行为。
- 待移除账号存在时增加“待移除账号（数量）”标签页：表格展示账号标签、注册商、状态、本地域名缓存数量、上次同步时间与操作；支持勾选与“移除所选/移除全部”，与导入表一样显示逐账号移除中/已移除/失败状态。该标签页底部操作区替换为移除操作，不显示导入按钮。
- 点击移除（单个或批量）先在同一弹窗内切换到确认视图（不在弹窗上叠弹窗），列出涉及的账号与本地域名缓存总数，确认后才调用 `POST /accounts/:id/remove`（`removeConfigRow=false`，因为这些行已从 CSV 消失）；确认视图中的删除个数与域名缓存数量取当前列表数据，返回按钮回到待移除列表。
- 每个账号独立调用移除接口；个别失败保留失败状态可重试，已成功的立即从待移除列表消失并使账号/域名/统计查询失效。
- `removalBlockedReason` 非空时在弹窗内显示提示，不显示待移除标签页。
- 设置页 CSV 预览与目录修改保持不变；切换目录后账号页与设置页查询按既有失效逻辑刷新。

#### 待移除账号表格基线（复用与验收）

- 复用现有导入预览表与账号表基线，不另写表格样式：`table-card import-table-card`、`.table-scroll.import-table-wrap`、`.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth`、`.th-label`/`title`、`ProviderBadge`、`AccountStatusBadge`；移除自定义 `.remove-candidate-table` 等一次性表格样式。
- 一行代表一个配置来源 live 账号，稳定键为 `accountId`；主任务核对本地域名缓存并确认移除。列依次为账号、注册商、账号状态、本地域名缓存、上次同步；选择列 44px 粘左，操作列 96px 粘右（与导入预览表一致），数据列后放无宽度填充列吸收剩余宽度。
- 列配置 `REMOVED_ACCOUNT_COLUMNS` 与账号表一起维护在 `apps/web/src/lib/table-prefs.ts`，宽度/min/max 对齐账号表基线；列宽按列 id 持久化到 `account-import-dialog:removed-accounts`，默认宽度按最终渲染表头文案与把手安全区计算，不按位置保存。
- 表格启用选择与批量（移除所选/移除全部）、顶部搜索过滤；不启用排序、分页与列显隐，因为待移除列表在弹窗内为小规模、按当前配置目录即时读取，且已有导入预览表保持相同交互。选中集合与过滤/重读策略沿用弹窗现有语义，底部显示已选/待移除计数；确认视图冻结点击时的目标快照。
- 验收直接量 `<th>` 宽度：键盘/拖动调整某列，仅该列变化，其他列 delta 为 0，填充列吸收或表格总宽增加；刷新/重读后宽度保持；表头文案与列宽把手不重叠；粘性选择/操作列背景不透字，1280 与更窄弹窗下无页面横向溢出。

### 机制图

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant UI as 账号页
    participant API as Fastify API
    participant CSV as domain_accounts/*.csv
    participant DB as SQLite
    participant RUN as 同步任务/NS 批次

    rect rgb(240, 248, 255)
    note over U,DB: 从 CSV 删除行后同步配置
    U->>CSV: 手动移除异常账号行
    U->>UI: 打开“同步账号配置”
    UI->>API: GET /api/v1/import/accounts
    API->>CSV: 读取并解析全部 CSV
    API->>DB: 读取现有账号、来源与域名计数
    API-->>UI: 导入行 + removedAccounts + removalBlockedReason
    U->>UI: 选择待移除账号并点击移除
    UI->>U: 同弹窗确认视图显示本地域名缓存删除影响
    U->>UI: 确认
    UI->>API: POST /api/v1/accounts/:id/remove { removeConfigRow: false }
    API->>RUN: 检查账号同步与 NS 操作占用
    API->>DB: 删除账号（级联本地域名，审计置空 domain_id）
    API-->>UI: 移除结果（domainCount、configRow.removed=false）
    end

    rect rgb(245, 255, 245)
    note over U,CSV: 从面板移除账号并写回 CSV
    U->>UI: 点击账号行“移除”
    UI->>U: 确认弹窗（缓存数量 + 同时删除 CSV 行）
    U->>UI: 确认
    UI->>API: POST /accounts/:id/remove { removeConfigRow: true }
    API->>RUN: 检查账号同步与 NS 操作占用
    API->>CSV: 定位对应行、校验哈希、删除记录并原子替换
    API->>DB: 删除账号（级联本地域名缓存）
    API-->>UI: 移除结果（包含 CSV 文件与行号）
    end
```

## 替代方案与取舍

- 只做面板逐项删除，不识别 CSV 删除：实现最小，但用户按 CSV 批量删除异常账号后仍需逐个查找，不能解决配置与面板漂移问题。
- 同步时自动删除所有 CSV 中不存在的 live 账号且不确认：会把手动添加账号或配置目录临时不可用时的账号错误删除，风险高，不符合“删除缓存前确认”。
- 软删除/停用隐藏：保留数据后可恢复，但需要在列表、统计、导出、同步、NS 候选等所有入口增加过滤并处理同名冲突，复杂度和遗漏风险明显更高；当前需求明确允许删除本地缓存，因此采用确认后的硬删除。
- 面板编辑标签/模式/凭据同步写回 CSV：需要把明文凭据或密文从面板写回文件，与既有“不导出、不回传明文凭据”边界冲突，且需要完整 CSV 序列化与冲突处理；本轮限定只写回删除行。
- 长期保存账号与配置文件/行号的绑定：行号会随手动编辑变化且文件可重命名；改为每次按当前目录解析结果与账号 ID 动态匹配，避免陈旧绑定。

## 验证计划

- 共享包：新增来源枚举、移除请求/结果、导入列表新增字段的 schema 测试；`AccountSummary` 校验包含 `origin`。
- 服务端单元测试：
  - 配置目录解析：待移除候选仅包含 `config` 来源 live 账号；手动/Mock 账号排除；同名不同注册商行不误匹配；文件解析错误或空目录返回阻塞原因；仅表头可识别文件视为零账号文件；读取多次反映最新磁盘内容。
  - CSV 删除行写回：保留 BOM、CRLF/LF、表头、未涉及行与引号内容；删除最后一行无换行；只留表头；定位 Hostinger/OpenProvider 单账号沿用标签场景；哈希变化返回 `CONFIG_CHANGED`；缺失行返回未删除；路径穿越拒绝。
  - 迁移：既有 live 账号回填为 `config`，Mock 保持 `manual`；导入新建为 `config`，手动新建与 Mock 为 `manual`；CSV 更新不改变来源。
  - 移除服务：删除账号级联删除域名、`operation_items.domain_id` 置空且域名名称与审计保留；参数 `removeConfigRow` 与来源校验；同步任务占用与名称服务器占用返回 `409 ACCOUNT_BUSY`；CSV 写回失败不删除本地账号。
- 服务端集成测试（API）：
  - `GET /import/accounts` 在删除 CSV 行后返回待移除账号（含 `accountBlocked`），写回 CSV 成功后（面板移除场景）该账号不再出现，Mock/手动账号不受影响。
  - `POST /accounts/:id/remove` 本地移除与同时写回 CSV 两种路径；响应不含凭据；再次导入可重建被移除的 CSV 账号。
  - 删除 CSV 行后直接移除本地账号，不修改其他账号与 CSV 其他行。
- 前端：`pnpm check` 通过；生产构建与首屏预算通过；账号页行操作区在 1280 宽度与窄屏下不溢出；移除确认弹窗、同弹窗确认视图与“同步账号配置”待移除标签页状态、错误、键盘焦点与禁用逻辑完整。
- 实际入口走查：在用户实际入口重启并加载构建；打开账号页“同步账号配置”核对当前 `spaceship.csv` 与本地账号差异（预期列出 `CSNLIN`、`WLL077`，显示各自本地域名缓存数）；在隔离的临时数据实例验证移除成功、取消、CSV 写回保留格式与失败提示；真实入口不执行删除操作，除非用户明确确认。控制台与服务端日志无错误、无凭据输出。
- 文档同步更新：[账号目录导入与批量同步](account-directory-import.md)、[API 契约](api-contract.md)、[架构设计](../architecture.md)、[DESIGN.md](../../DESIGN.md) 与必要运维说明。

## 验证结果

- 自动化：`pnpm check` 通过（shared 19 个测试、server 137 个测试、ops 13 个测试、windows 打包检查 5 个测试）；新增迁移回填、CSV 精确删行与格式保留、待移除推断阻塞、移除接口与审计保留、Mock/手动来源校验、同步任务与名称服务器占用 `409 ACCOUNT_BUSY`、配置目录不可用 `404 CONFIG_NOT_FOUND` 不删本地账号等覆盖。
- 构建：`pnpm build` 通过；首屏入口预算 `338.01 kB` minified / `105.19 kB` gzip（预算 400/130 kB），账号页 chunk `53.86 kB` / gzip `15.33 kB`。
- 迁移与真实数据：实际库已应用 `0005_account_origin.sql`，27 个既有 live 账号回填为 `origin=config`；`CSNLIN`、`WLL077` 保留为认证失败并进入待移除候选。
- 实际入口走查（2026-12-15，`http://127.0.0.1:8765/accounts`，1700 与 1280 视口）：账号表行新增移除按钮且操作列宽 210px 无页面横向溢出；同步账号配置弹窗显示 `待移除账号 2`，待移除账号表复用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth` 与 `AccountStatusBadge`（DOM 核对 5 个 `data-col`、5 个列宽把手、表头/表体填充列、无自定义表格类），列出 `CSNLIN` 406 个、`WLL077` 402 个本地域名缓存；点击移除在同一弹窗内切换为确认视图（打开中的 dialog 数量为 1，无叠弹窗），显示缓存数量与返回/确认按钮；账号移除弹窗显示配置来源、406 个域名缓存，默认勾选“同时从配置文件 CSV 删除对应行”，dialog 数量为 1；浏览器控制台无错误、服务端日志无异常。
- 表格检查清单实测（1280 视口，动画稳定后量测）：默认 `<th>` 宽度为账号 200、注册商 130、账号状态 120、本地域名缓存 140、上次同步 196，选择列 44、操作列 96、填充列 218；所有表头文案与列宽把手重叠为 0；账号标签与 UUID 使用 `.account-name-copy` 单行省略并保留 `title`，所有单元格子元素边界均位于单元格内，无跨列重叠。账号列方向键 +8px 后仅该列变为 208、填充列 210，其他列不变；关闭重开弹窗仍为 208，按 Enter 恢复 200 且持久化键回到默认值。逐列按 Home 缩到最小值（180/120/108/124/112）时表头文案/把手仍不重叠、单元格无溢出，随后全部恢复默认。真实入口未执行删除，保留两个账号等待用户确认。
- 隔离集成验证：`account-remove.test.ts` 覆盖移除后本地账号与域名缓存删除、`operation_items.domain_id` 置空且域名名称/操作保留、CSV 行删除保留 BOM/CRLF/未涉及行、保留 CSV 行后重新导入重建账号、Mock/手动账号拒绝 CSV 写回、占用校验与目录不可用中止删除。

## 失败与回滚

- 迁移只新增带默认值的列，旧代码可忽略；回退代码时迁移列保留，不影响读取。
- 新增接口与响应字段均为增量；旧前端忽略额外字段，新前端移除功能不影响现有导入与同步接口。
- CSV 行删除不可在面板内撤销；若需恢复，用户可重新向 CSV 补回该账号行并导入，本地账号会按新导入创建。
- 若发现移除逻辑异常，可先回退前端入口或禁用 `POST /accounts/:id/remove`，保留数据库与配置目录现场；本地删除使用 SQLite 事务，CSV 写入使用临时文件原子替换，失败不会留下半写配置。
