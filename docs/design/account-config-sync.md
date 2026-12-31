# 账号配置同步与移除账号设计

- 状态：Accepted，2026-12-15 已实现并在实际入口验证；2026-12-16 补齐配置对齐闭环、未变化行识别与全新导入模式；2026-12-21 更新：CSV 作为唯一账号配置源，移除添加/编辑弹窗与只读/可写模式；同日按 [SPEC-0027](../specs/0027-account-config-direct-import.md) 移除“未纳入 CSV”与 `origin` 分支，编辑/新增配置行保存即导入本地账号；2026-12-23 按 [SPEC-0032](../specs/0032-account-profile-and-export.md) 增加账号资料列解析、仅资料更新与账号列表导出；2026-12-31 按 [SPEC-0064](../specs/0064-account-batch-paste-import.md) 将账号身份统一为“注册商 + 规范化 `account`”（`label` 仅显示名），移除标签改名启发式与“导入全部/移除全部/应用配置变更（全部）”，批量动作统一为当前筛选内已勾选
- 日期：2026-12-15（2026-12-16、2026-12-21、2026-12-23、2026-12-31 更新）
- 关联：[账号目录导入与批量同步](account-directory-import.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号配置移除未纳入 CSV 与行保存直接导入设计](account-config-direct-import.md)、[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)、[SPEC-0024](../specs/0024-account-csv-config-editing.md)、[SPEC-0027](../specs/0027-account-config-direct-import.md)、[SPEC-0064](../specs/0064-account-batch-paste-import.md)、[API 契约](api-contract.md)、[账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)、[域名默认统计口径与忽略认证失败账号设置](domain-default-scope.md)、[SPEC-0005：账号配置对齐闭环与全新导入](../specs/0005-account-config-reconcile.md)

## 背景与问题

- 现有导入是单向的：只处理 CSV 中存在的行（新建/更新），CSV 中已被移除的行不会触发任何操作；面板也没有删除账号的 API 或按钮。
- 本机核对：`spaceship.csv` 有 23 个有效账号，本地数据库有 25 个 Spaceship 账号；已从 CSV 删除的 `CSNLIN`、`WLL077` 仍留在本地（状态为认证失败，各挂 406、402 个本地域名，共 808 个）。
- 认证失败账号虽然被全量刷新自动跳过、默认统计也会忽略，但仍占用账号列表和本地数据；若移除的是其他异常账号（未检查、超时、非 401/403），它会继续被全量刷新反复请求，其域名也可能留在默认统计口径里。
- 用户希望把账号配置文件作为配置真源：从 CSV 删除账号后，面板能识别并移除对应本地账号；也可以在账号管理页直接移除账号，并把删除同步回对应 CSV 行。

## 目标

- 账号页提供显式的“账号配置”入口：读取配置目录，保留现有 CSV 原始预览与逐行导入（新建/更新），并列出“CSV 中已不存在的本地 live 账号”，在用户确认后移除对应本地账号与域名缓存。
- 账号列表提供“移除账号”操作：确认后删除本地账号、密文凭据与本地域名缓存；live 账号可同时从对应 CSV 删除该行（默认勾选），Mock 账号不显示该选项。
- 任何会删除本地域名缓存的操作，执行前都通过确认弹窗或同步弹窗内的确认视图确认影响范围（账号、本地域名缓存数量）；遵循一次只开一个弹窗、不叠弹窗的界面规则。
- 本地 live 账号统一按 CSV 匹配，Mock 账号不参与 CSV 匹配也不进入待移除列表；不再区分历史 `origin` 来源（2026-12-21 SPEC-0027 更新）。
- CSV 写回支持删除对应行与编辑/新增配置行；统一保留表头、其他行、BOM 与换行风格，敏感列编辑留空保持原值，不向前端或日志暴露凭据明文（规则见 [账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)）。编辑/新增配置行点击“保存并导入”时原子写回 CSV 并立即导入本地账号，失败回滚 CSV；文件配置行仅保留逐行“导入”与“应用所选（Y）”，待移除页签仅保留逐行“移除”与“移除所选（Y）”；批量动作只作用于当前文件标签/当前搜索内已勾选行，筛选外已选保留但不参与（详见 [账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)）。
- 不监听文件变化、不自动删除；所有删除与写入都由用户显式触发并确认。
- 提供“配置同步”与“全新导入”两种模式：前者按差异应用新增、更新与待移除账号（仅应用所选）；后者清空全部本地账号与域名缓存后按当前配置重建账号，适用于想彻底丢弃本地旧状态、按配置重新开始的场景。
- 导入预览识别“未变化”行（凭据、显示名与本行存在的资料列均与既有 live 账号一致），不再把全部既有账号都显示为待更新，避免无变化时重复导入重置账号状态。

## 非目标

- 不做软删除、回收站或账号恢复；账号移除后需通过 CSV 重新导入才能重新创建。
- 不再保留独立的新增/编辑账号弹窗或手动创建账号入口；配置修改统一在“账号配置”弹窗内编辑/新增 CSV 行并保存并导入，其余导入行经用户确认应用。只读/可写模式已移除，CSV 中旧的 `mode` 列被忽略。
- 不改变注册商侧域名、不执行域名删除、转移或 NS 变更。
- 不删除已有名称服务器操作审计；审计保留域名名称快照，`domain_id` 由外键置空。
- 不监听配置目录、不做后台自动对账、不在保存设置后自动触发移除。
- 配置同步模式不删除 Mock 账号，也不自动删除未匹配 CSV 的 live 账号（统一列为待移除并由用户确认）；全新导入模式会清空全部本地账号（包括 live 与 Mock）与域名缓存，但不清空设置、名称服务器操作审计与批次历史。
- 不再做“同凭据识别标签改名”或模糊匹配；`account` 变化视为新账号 + 旧账号进入待移除，`label` 变化只更新显示名。
- 不在设置页的 CSV 预览中增加移除操作；设置页继续负责目录配置与原始内容预览。

## 关键决策

### 账号分类与待移除推断（2026-12-21 SPEC-0027 更新）

- 历史迁移 `0005_account_origin.sql` 与 `provider_accounts.origin` 列保留为遗留结构（新 live 账号仍写入 `config`、Mock 默认 `manual`），但共享契约、API 响应与业务逻辑不再读取或返回 `origin`。
- 本地 live 账号统一按“注册商 + 规范化 `account`”匹配 CSV 行（通过 `profile.loginName`，历史缺失时以 `label` 兜底）；任何 `kind=live` 账号在所有已解析 CSV 中都没有匹配行时进入 `removedAccounts`。Mock 账号不参与匹配与待移除推断。
- `accountImportListSchema` 不再返回 `unmanagedAccounts` 与 `localSummary.manualAccounts`；`configAccounts` 统计全部 live 账号，`mockAccounts` 统计 Mock 账号。原“未纳入 CSV”标签页、`POST /api/v1/import/accounts/adopt` 与手动账号写入 CSV 流程已移除；当前实例目标账号已由其他操作写入 CSV，用户确认保留账号、域名缓存与 CSV 行，不执行数据删除。
- `AccountSummary` 与移除结果不再返回 `origin`；移除弹窗按 `kind` 显示“配置来源”（live）或“Mock 账号”，并据此决定是否提供“同时从 CSV 删除对应行”。

### 配置同步与待移除账号推断

- `GET /api/v1/import/accounts` 在现有 `directory`、`files` 基础上增加：

```json
{
  "removedAccounts": [
    {
      "accountId": "…",
      "provider": "spaceship",
      "label": "CSNLIN",
      "status": "error",
      "accountBlocked": true,
      "domainCount": 406,
      "lastListSyncAt": "2026-12-14T…"
    }
  ],
  "removalBlockedReason": null
}
```

- 待移除候选条件：本地 `kind='live'` 的账号，在所有已解析 CSV 文件中没有任何一行同时满足 `row.provider = 账号 provider` 且 `row.existingAccountId = 账号 ID`（不检查历史 `origin` 列值）。
- 只要目录中至少一个 CSV 文件解析出错（未知注册商、无法读取、表头无法识别等），本轮不推断待移除账号：`removedAccounts` 为空，`removalBlockedReason` 返回可读原因，避免因文件临时损坏误删账号。
- 目录中没有 CSV 文件时同样不推断待移除账号，并返回原因；用户需先确认目录正确。
- 只有表头、没有数据行的可识别 CSV 文件视为该文件没有账号（不再报“CSV 没有数据行”错误），使清空某个注册商文件也能推断其账号待移除；完全空文件或无法识别注册商的仅表头文件仍视为错误并阻止推断。
- 不同注册商相同 `account` 不冲突，按“注册商 + account”独立匹配与移除；重复同注册商同 `account` 中第一条能匹配到既有账号的行计入匹配，后续行标为 `conflict`。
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
  "domainCount": 406,
  "configRow": { "removed": true, "file": "spaceship.csv", "row": 12 }
}
```

- `removeConfigRow` 省略或 `false` 时只删除本地账号；`configRow` 返回 `{ "removed": false, "file": null, "row": null }`。
- 仅 `kind=live` 的账号允许 `removeConfigRow=true`；Mock 账号该字段为 `true` 时返回 `422 INVALID_ACCOUNT`，不修改任何数据。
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

### 未变化行与显示名变化

- 解析既有同身份 live 账号时，若 CSV 行的凭据（按注册商规范化比较，OpenProvider 默认 endpoint 等价）、显示名与本行存在的白名单资料列均与本地账号一致，则行动作标记为 `unchanged` 并附“配置与本地账号一致，无需导入”；该行不可导入、不选中、不进入统一应用范围，也不会重置账号状态、上次检查时间或错误记录。CSV 中的 `mode` 列已废弃并被忽略。
- 凭据与 Wix 域名清单一致，仅本行存在的资料列（`loginName`/`email`/`name`/`externalId`，见[账号资料字段与账号列表/导出设计](account-profile-and-export.md)）或显示名 `label` 与本地不同时，行动作仍为 `update`（内部 `profileOnly`），`message` 提示“仅账号资料变化”或“仅账号显示名变化”；应用时只更新对应资料列/显示名与 `updatedAt`，保留状态、错误字段、同步时间、凭据密文与域名清单；再次读取变为 `unchanged`。列缺失保留本地值，列存在但空白写 `null`；公开预览不返回内部 `profile`/`profileOnly`。
- 同身份账号凭据不同、或既有账号凭据无法解密时仍视为 `update`；既有账号没有凭据信息（例如旧数据缺失）时也保留 `update`，避免漏更新；常规 `update`/`create` 与全新导入同时写入本行存在的资料列。
- 账号身份只按“注册商 + 规范化 `account`”匹配，`label` 只作显示名；不再通过同凭据配对识别改名，`renamedFrom` 始终为 `null`。`account` 变化按新账号创建 + 旧账号进入待移除处理。

### 仅应用当前筛选内勾选行

- “账号配置”弹窗差异总览显示文件数、行数、更新、新建、未变化、冲突、缺少凭据与待移除数量；文件配置行底部仅保留“应用所选（Y）”及逐行“导入”，待移除页签仅保留“移除所选（Y）”及逐行“移除”；不再提供“导入全部”“导入所选（直导）”“应用配置变更（全部+待移除）”“移除全部”。
- 文件配置行“本次参与”只包含当前文件标签 + 当前搜索内已勾选、可导入且未导入的行；待移除页签只包含当前搜索内已勾选的待移除账号；其他文件/被搜索过滤掉的已勾选行保留并显示“筛选外 Z 不参与”，不进入按钮数量、确认视图或请求。
- 点击“应用所选（Y）”时冻结当前文件与搜索内已勾选行快照，在同一弹窗内切换到确认视图（不在弹窗上叠弹窗），仅列出将导入行（显示名、注册商、新建/更新、文件与行号）；待移除移除动作只在待移除页签单独确认。点击“移除所选（Y）”时冻结当前搜索内已勾选待移除账号快照并切换到确认视图。
- 确认导入后逐行调用既有导入接口；导入阶段任一失败或 `CONFIG_CHANGED` 时中止并重新读取最新配置与待移除列表，提示原因；成功后只清除参与导入行的勾选，筛选外已选保留。待移除确认后逐账号调用移除接口并携带 `verifyConfigAbsent=true`；遇到 `CONFIG_CHANGED`、`CONFIG_UNVERIFIED` 或 `CONFIG_NOT_FOUND` 时中止剩余移除并重读，单账号 `ACCOUNT_BUSY` 记为失败并可重试；成功后只清除成功移除项的勾选。

### 移除前配置复核

- `POST /api/v1/accounts/:id/remove` 增加可选字段 `verifyConfigAbsent`（默认 `false`），与 `removeConfigRow` 互斥，同时为真返回 `400 VALIDATION_ERROR`。
- `verifyConfigAbsent=true` 仅允许 `kind=live` 的账号，Mock 账号返回 `422 INVALID_ACCOUNT`。
- 服务端在忙碌校验后、删除事务前重新读取并完整解析当前配置目录：
  - 账号重新被任意 CSV 行匹配（同注册商同规范化 `account`）返回 `409 CONFIG_CHANGED`；
  - 目录没有 CSV 文件或任一文件无法解析返回 `409 CONFIG_UNVERIFIED`；
  - 目录不可用沿用 `404 CONFIG_NOT_FOUND`；
  - 以上情况都不删除本地账号与域名缓存。
- 前端待移除页签的单独移除与批量移除均携带该字段；账号行移除（`removeConfigRow` 路径）与旧客户端不传该字段时保持既有行为。

### 全新导入模式

- 弹窗顶部提供“配置同步 / 全新导入”模式切换（沿用既有分段控件样式）；侧栏与页面入口不变。“全新导入”模式只展示影响摘要与确认入口，不参与逐行选择。
- 列表接口返回 `fingerprint`、`resetPreview`（按空账号集合重新解析配置得到的 `importableCount`、`skippedCount`、`blockedReason`）与 `localSummary`（本地账号总数、`configAccounts` 全部 live 账号数、`mockAccounts` Mock 账号数、域名缓存数）。
- 全新导入主视图展示：现有本地账号与域名缓存数量及来源分布、将按配置新建账号数与跳过行数；配置为空、解析错误或无可导入行时就地给出原因并禁用确认。点击“全新导入”在同一弹窗内进入确认视图，列出清空账号分布、删除域名缓存数、重新创建账号数与跳过行数；确认按钮为危险样式，默认焦点在安全选项。
- 确认时调用 `POST /api/v1/import/accounts/reset` 并携带预览时的 `fingerprint`。服务端校验：
  - 无运行中的同步任务、无 `queued`/`running` 名称服务器操作、无 `pending`/`running` 名称服务器批次，否则 `409 ACCOUNT_BUSY`；
  - 重新解析后的配置指纹与请求一致，否则 `409 CONFIG_CHANGED`；
  - 目录存在且可读（否则 `404 CONFIG_NOT_FOUND`）；目录有 CSV 文件且全部无解析错误（否则 `422 CONFIG_INVALID`）；至少存在一个有效可导入行（否则 `422 IMPORT_EMPTY`）；
  - 任一校验失败都不清空任何本地数据。
- 通过校验后在单个 SQLite 事务内删除全部 `provider_accounts`（外键级联删除全部域名缓存，`operation_items.domain_id` 置空并保留审计）并按解析结果创建 live 账号（`status=unknown`、未同步，跳过冲突/重复/缺少凭据行）；事务失败整体回滚。
- 成功后弹窗回到“配置同步”模式，刷新导入列表并失效账号、域名、统计查询，toast 汇总导入数量、清空账号与域名缓存数量及跳过行数；`CONFIG_CHANGED` 时退出确认视图并重读最新预览；其他错误保留确认视图就地显示原因。

### 页面与交互

账号页：

- 行操作区新增“移除”图标按钮（带 `aria-label` 与提示），所有账号均可移除本地数据；live 账号的确认弹窗默认勾选“同时从 CSV 删除对应行”，Mock 账号不显示该选项。
- 移除确认弹窗展示账号标签、注册商、类型（live 显示“配置来源”，Mock 显示“Mock 账号”）、将删除的本地域名缓存数量与影响说明：不影响注册商后台域名、不执行 NS 变更、已有操作审计保留；按钮文案带数量（如“移除账号及 406 个域名缓存”）。live 账号提示可取消勾选保留 CSV 行。
- 移除成功后关闭弹窗，使 `accounts`、`domains`、`stats` 与 `account-import-list` 查询失效；toast 说明已删除的本地域名缓存数量，以及是否同时删除了 CSV 行/未在 CSV 中找到对应行。
- 账号表新增可选的“登录名 / 注册邮箱 / 账号名称 / 外部 ID”四列（默认显示，可显隐、排序、搜索、调宽与持久化；空值 `—`、长值省略并保留 `title`）；工具栏提供“导出账号 XLSX”Split Button（菜单可选 CSV，导出当前筛选/排序的全部匹配账号，不受分页/已选/隐藏列影响），资料来自 CSV 白名单列与 OpenProvider/Ultahost 成功测试/同步后的只读 API 刷新，详见[账号资料字段与账号列表/导出设计](account-profile-and-export.md)。
- 移除失败时在弹窗内就地展示错误并保留弹窗，不改变列表状态；`CONFIG_CHANGED` 时提示配置文件已变化并建议重新读取配置。

账号配置弹窗（现有“从配置文件导入”升级）：

- 入口按钮与弹窗标题改为“账号配置”，副标题说明读取配置目录、预览新增/更新与待移除账号，删除本地域名缓存前会确认。
- 保留现有按文件标签的 CSV 原始预览、掩码列、搜索、逐行导入与“应用所选（Y）”行为；编辑/新增配置行点击“保存并导入”直接写回 CSV 并立即更新本地账号（失败回滚 CSV），不再产生中间保存态；资料白名单列随 CSV 编辑/保存写入，仅资料/显示名变化时保留账号状态/错误/同步时间。路径行另提供“批量粘贴…”在同一弹窗内进入粘贴导入视图，详见 [账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)。
- 待移除账号存在时增加“待移除账号（数量）”标签页：表格展示账号标签、注册商、状态、本地域名缓存数量、上次同步时间与操作；支持勾选与“移除所选（Y）”，与导入表一样显示逐账号移除中/已移除/失败状态。该标签页底部操作区替换为移除操作，不显示导入按钮。
- 点击移除（单个或批量）先在同一弹窗内切换到确认视图（不在弹窗上叠弹窗），列出涉及的账号与本地域名缓存总数，确认后才调用 `POST /accounts/:id/remove`（`removeConfigRow=false`，因为这些行已从 CSV 消失）；确认视图中的删除个数与域名缓存数量取当前列表数据，返回按钮回到待移除列表。
- 每个账号独立调用移除接口；个别失败保留失败状态可重试，已成功的立即从待移除列表消失并使账号/域名/统计查询失效。
- `removalBlockedReason` 非空时在弹窗内显示提示，不显示待移除标签页。
- 设置页 CSV 预览与目录修改保持不变；切换目录后账号页与设置页查询按既有失效逻辑刷新。

#### 待移除账号表格基线（复用与验收）

- 复用现有导入预览表与账号表基线，不另写表格样式：`table-card import-table-card`、`.table-scroll.import-table-wrap`、`.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth`、`.th-label`/`title`、`ProviderBadge`、`AccountStatusBadge`；移除自定义 `.remove-candidate-table` 等一次性表格样式。
- 一行代表一个配置来源 live 账号，稳定键为 `accountId`；主任务核对本地域名缓存并确认移除。列依次为账号、注册商、账号状态、本地域名缓存、上次同步；选择列 44px 粘左，操作列 96px 粘右（与导入预览表一致），数据列后放无宽度填充列吸收剩余宽度。
- 列配置 `REMOVED_ACCOUNT_COLUMNS` 与账号表一起维护在 `apps/web/src/lib/table-prefs.ts`，宽度/min/max 对齐账号表基线；列宽按列 id 持久化到 `account-import-dialog:removed-accounts`，默认宽度按最终渲染表头文案与把手安全区计算，不按位置保存。
- 表格启用选择与批量（移除所选）、顶部搜索过滤；不启用排序、分页与列显隐，因为待移除列表在弹窗内为小规模、按当前配置目录即时读取，且已有导入预览表保持相同交互。批量动作只作用于当前搜索内已勾选待移除账号；搜索外已勾选保留并标注“筛选外 Z 不参与”，底部显示已选/当前搜索内参与本次/待移除计数；确认视图冻结点击时的目标快照。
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
    U->>UI: 打开“账号配置”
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

配置对齐统一应用与全新导入的交互时序如下，二者都在同一弹窗内完成确认，不叠加第二个弹窗。

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant UI as 账号配置弹窗
    participant API as Fastify API
    participant CSV as domain_accounts/*.csv
    participant DB as SQLite

    U->>UI: 勾选当前文件与搜索内行，点击“应用所选（Y）”
    UI->>UI: 冻结当前文件与搜索内已勾选行快照，切到确认视图
    U->>UI: 确认导入所选
    loop 逐行导入当前筛选内已勾选行
        UI->>API: POST /import/accounts/apply
        API->>CSV: 校验文件哈希与行内容
        API->>DB: 新建或更新账号；仅资料/显示名变化保留状态，凭据变化保留 ID/域名缓存/同步时间
    end
    alt 导入失败或 CONFIG_CHANGED
        UI->>UI: 中止导入，保留失败行状态与筛选外已选
        UI->>API: GET /import/accounts 重读最新配置
    else 成功
        UI->>UI: 只清除参与行的勾选，保留筛选外已选
        UI->>API: GET /import/accounts 刷新差异
    end
    API-->>UI: 汇总结果与最新列表

    U->>UI: 在待移除页签勾选当前搜索内账号，点击“移除所选（Y）”
    UI->>UI: 冻结当前搜索内已勾选待移除账号快照，切到确认视图
    U->>UI: 确认移除所选
    loop 逐账号移除待移除项
        UI->>API: POST /accounts/:id/remove { verifyConfigAbsent: true }
        API->>CSV: 重新解析并确认账号仍不存在
        API->>DB: 删除账号，级联域名缓存，审计置空 domain_id
    end
    UI->>API: GET /import/accounts 刷新差异
    API-->>UI: 汇总结果与最新列表
```

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant UI as 账号配置弹窗
    participant API as Fastify API
    participant CSV as domain_accounts/*.csv
    participant DB as SQLite

    U->>UI: 切换到“全新导入”模式
    UI->>API: GET /import/accounts（含 fingerprint / resetPreview / localSummary）
    API->>CSV: 正常解析 + 空账号集合全新解析
    API-->>UI: 本地账号/域名统计与可导入、跳过行数
    U->>UI: 点击“全新导入”，查看确认视图
    U->>UI: 确认清空并全新导入
    UI->>API: POST /import/accounts/reset { fingerprint }
    API->>DB: 检查无运行中同步任务、名称服务器操作/批次
    API->>CSV: 重新解析并比对指纹、解析错误与有效行
    API->>DB: 单事务：清空全部账号与域名缓存，按配置重建账号
    API-->>UI: importedCount / skippedCount / clearedAccounts / clearedDomains
    UI->>API: GET /import/accounts 刷新并回到配置同步模式
```

## 替代方案与取舍

- 只做面板逐项删除，不识别 CSV 删除：实现最小，但用户按 CSV 批量删除异常账号后仍需逐个查找，不能解决配置与面板漂移问题。
- 同步时自动删除所有 CSV 中不存在的 live 账号且不确认：会把手动添加账号或配置目录临时不可用时的账号错误删除，风险高，不符合“删除缓存前确认”。
- 软删除/停用隐藏：保留数据后可恢复，但需要在列表、统计、导出、同步、NS 候选等所有入口增加过滤并处理同名冲突，复杂度和遗漏风险明显更高；当前需求明确允许删除本地缓存，因此采用确认后的硬删除。
- 面板编辑标签/凭据写回 CSV：早期版本为避免写回明文凭据只支持删除行；2026-12-21 由 [账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md) 更新为受限写回（敏感列不回填、留空保持原值、文件哈希复核与原子替换、响应/日志不含明文）。
- 长期保存账号与配置文件/行号的绑定：行号会随手动编辑变化且文件可重命名；改为每次按当前目录解析结果与账号 ID 动态匹配，避免陈旧绑定。
- 改名识别采用“同注册商 + 完全一致的凭据 + 唯一配对”而不是模糊匹配或新增稳定 ID 列：不要求用户改 CSV 模板，且凭据一致是同一账号的强证据；多组同凭据时放弃识别，按新增 + 待移除交由用户确认，避免把不同账号错误合并。
- 未变化行通过比较解密后的既有凭据与解析凭据识别，只在服务端内存中进行，不向客户端返回凭据或指纹：避免仅打开弹窗或重复导入就重置全部账号状态；既有账号凭据无法解密时退回 `update` 以保留修复路径。
- 统一应用由前端按既有单行/单账号接口编排，而不是新增“整批原子事务”接口：复用既有哈希校验、凭据边界与错误码；导入失败或配置变化即停止移除，单账号移除前再由服务端复核配置，兼顾进度展示与失败归属。
- 全新导入作为独立破坏性接口而不是“删除全部账号后逐个导入”的公开 API 组合：单请求单事务保证不会出现半清空状态，并在服务端统一拦截活动任务与过期配置指纹；比自动监听到变化即清空更符合一次明确确认的本地单用户使用习惯。

## 验证计划

- 共享包：新增来源枚举、移除请求/结果、导入列表新增字段的 schema 测试；`AccountSummary` 校验包含 `origin`。
- 服务端单元测试：
  - 配置目录解析：待移除候选仅包含 `config` 来源 live 账号；手动/Mock 账号排除；不同注册商同名标签独立匹配/不误删；文件解析错误或空目录返回阻塞原因；仅表头可识别文件视为零账号文件；读取多次反映最新磁盘内容。
  - CSV 删除行写回：保留 BOM、CRLF/LF、表头、未涉及行与引号内容；删除最后一行无换行；只留表头；定位 Hostinger/OpenProvider 单账号沿用标签场景；哈希变化返回 `CONFIG_CHANGED`；缺失行返回未删除；路径穿越拒绝。
  - 迁移：既有 live 账号回填为 `config`，Mock 保持 `manual`；导入新建为 `config`，手动新建与 Mock 为 `manual`；CSV 更新不改变来源。
  - 移除服务：删除账号级联删除域名、`operation_items.domain_id` 置空且域名名称与审计保留；参数 `removeConfigRow` 与来源校验；同步任务占用与名称服务器占用返回 `409 ACCOUNT_BUSY`；CSV 写回失败不删除本地账号。
- 服务端集成测试（API）：
  - `GET /import/accounts` 在删除 CSV 行后返回待移除账号（含 `accountBlocked`），写回 CSV 成功后（面板移除场景）该账号不再出现，Mock/手动账号不受影响。
  - `POST /accounts/:id/remove` 本地移除与同时写回 CSV 两种路径；响应不含凭据；再次导入可重建被移除的 CSV 账号。
  - 删除 CSV 行后直接移除本地账号，不修改其他账号与 CSV 其他行。
- 前端：`pnpm check` 通过；生产构建与首屏预算通过；账号页行操作区在 1280 宽度与窄屏下不溢出；移除确认弹窗、同弹窗确认视图与“账号配置”待移除标签页状态、错误、键盘焦点与禁用逻辑完整。
- 实际入口走查：在用户实际入口重启并加载构建；打开账号页“账号配置”核对当前 `spaceship.csv` 与本地账号差异（预期列出 `CSNLIN`、`WLL077`，显示各自本地域名缓存数）；在隔离的临时数据实例验证移除成功、取消、CSV 写回保留格式与失败提示；真实入口不执行删除操作，除非用户明确确认。控制台与服务端日志无错误、无凭据输出。
- 文档同步更新：[账号目录导入与批量同步](account-directory-import.md)、[API 契约](api-contract.md)、[架构设计](../architecture.md)、[DESIGN.md](../../DESIGN.md) 与必要运维说明。

## 验证结果

- 自动化：`pnpm check` 通过（shared 19 个测试、server 137 个测试、ops 13 个测试、windows 打包检查 5 个测试）；新增迁移回填、CSV 精确删行与格式保留、待移除推断阻塞、移除接口与审计保留、Mock/手动来源校验、同步任务与名称服务器占用 `409 ACCOUNT_BUSY`、配置目录不可用 `404 CONFIG_NOT_FOUND` 不删本地账号等覆盖。
- 构建：`pnpm build` 通过；首屏入口预算 `338.01 kB` minified / `105.19 kB` gzip（预算 400/130 kB），账号页 chunk `53.86 kB` / gzip `15.33 kB`。
- 迁移与真实数据：实际库已应用 `0005_account_origin.sql`，27 个既有 live 账号回填为 `origin=config`；`CSNLIN`、`WLL077` 保留为认证失败并进入待移除候选。
- 实际入口走查（2026-12-15，`http://127.0.0.1:8765/accounts`，1700 与 1280 视口）：账号表行新增移除按钮且操作列宽 210px 无页面横向溢出；账号配置弹窗显示 `待移除账号 2`，待移除账号表复用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth` 与 `AccountStatusBadge`（DOM 核对 5 个 `data-col`、5 个列宽把手、表头/表体填充列、无自定义表格类），列出 `CSNLIN` 406 个、`WLL077` 402 个本地域名缓存；点击移除在同一弹窗内切换为确认视图（打开中的 dialog 数量为 1，无叠弹窗），显示缓存数量与返回/确认按钮；账号移除弹窗显示配置来源、406 个域名缓存，默认勾选“同时从配置文件 CSV 删除对应行”，dialog 数量为 1；浏览器控制台无错误、服务端日志无异常。
- 表格检查清单实测（1280 视口，动画稳定后量测）：默认 `<th>` 宽度为账号 200、注册商 130、账号状态 120、本地域名缓存 140、上次同步 196，选择列 44、操作列 96、填充列 218；所有表头文案与列宽把手重叠为 0；账号标签与 UUID 使用 `.account-name-copy` 单行省略并保留 `title`，所有单元格子元素边界均位于单元格内，无跨列重叠。账号列方向键 +8px 后仅该列变为 208、填充列 210，其他列不变；关闭重开弹窗仍为 208，按 Enter 恢复 200 且持久化键回到默认值。逐列按 Home 缩到最小值（180/120/108/124/112）时表头文案/把手仍不重叠、单元格无溢出，随后全部恢复默认。真实入口未执行删除，保留两个账号等待用户确认。
- 隔离集成验证：`account-remove.test.ts` 覆盖移除后本地账号与域名缓存删除、`operation_items.domain_id` 置空且域名名称/操作保留、CSV 行删除保留 BOM/CRLF/未涉及行、保留 CSV 行后重新导入重建账号、Mock/手动账号拒绝 CSV 写回、占用校验与目录不可用中止删除。

2026-12-16 补齐账号配置对齐闭环、标签改名、未变化行与全新导入后的验证结果：

- 自动化：`pnpm check` 通过（shared 24、server 255 + 2 项既有跳过、desktop 21、web 13、ops 18、windows 5、electron 6）；新增 `account-directory.test.ts` 未变化/改名/歧义/指纹覆盖，`account-reconcile.test.ts` 覆盖改名保留账号 ID、域名与上次同步时间、`verifyConfigAbsent` 全部阻断路径与成功移除，`account-reset.test.ts` 覆盖指纹过期、活动同步/操作/批次阻断、解析错误/空目录/无可导入行不清空、单事务清空账号与域名缓存并重建、名称服务器审计置空保留、设置与 CSV 保持、跳过无效行；shared 契约测试覆盖移除请求互斥、导入列表新字段与重置请求/响应。
- 构建：`pnpm build` 通过；首屏入口预算 `352.72 kB` minified / `109.16 kB` gzip（预算 400/130 kB）。
- 实际入口只读走查（2026-12-16，`http://127.0.0.1:8765/accounts`，重启加载最新构建，1280 视口）：账号配置弹窗读取 3 个 CSV、25 行，显示 `0 个更新 / 0 个新建 / 25 个未变化` 与“当前配置与本地账号已对齐”；切到全新导入模式显示本地 25 个账号（配置来源 25 / 手动 0 / Mock 0）与 879 个域名缓存、按配置重建 24 个账号并跳过 1 行，确认视图展示清空账号分布、域名缓存数、重建账号数与跳过行数；未执行真实删除。弹窗无横向溢出，表头文案与列宽把手重叠为 0，粘性列/填充列保持；浏览器控制台无错误，服务端错误日志 0 字节、日志无凭据输出；截图 `dd-final-sync-1280.png`、`dd-verify-clean-mode.png`、`dd-verify-clean-confirm.png` 保存在仓库外临时证据目录。
- 隔离实例端到端走查（临时数据目录与 CSV，1280 视口，不触碰真实入口数据）：导入 Alpha/Beta 后修改 CSV 为 Alpine（同凭据改名）与 Gamma 并移除 Beta；弹窗显示 `1 个更新（含 1 个改名） / 1 个新建 / 1 个待移除` 与改名提示，确认视图列出 Alpine 改名自 Alpha、Gamma 新建、Beta 待移除；确认后 Alpine 保留原账号 ID，Gamma 新建，Beta 移除，Mock 账号保留；重读后 3 行全部显示 `未变化`。全新导入预览显示 3 个账号（配置 2 / Mock 1）与 60 个域名缓存；确认后 Mock 与其 60 个域名缓存被清空，按配置重建 2 个 `origin=config`、`status=unknown`、域名数为 0 的账号，toast 汇总清空与导入数量，模式回到配置同步；浏览器控制台无错误。截图 `dd-iso-rename-diff.png`、`dd-iso-apply-rename-remove-confirm.png`、`dd-iso-clean-confirm.png`。

## 失败与回滚

- 迁移只新增带默认值的列，旧代码可忽略；回退代码时迁移列保留，不影响读取。
- 新增接口与响应字段均为增量；旧前端忽略额外字段，新前端移除功能不影响现有导入与同步接口。
- CSV 行删除不可在面板内撤销；若需恢复，用户可重新向 CSV 补回该账号行并导入，本地账号会按新导入创建。
- 若发现移除逻辑异常，可先回退前端入口或禁用 `POST /accounts/:id/remove`，保留数据库与配置目录现场；本地删除使用 SQLite 事务，CSV 写入使用临时文件原子替换，失败不会留下半写配置。
