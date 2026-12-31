# 账号配置移除未纳入 CSV 与行保存直接导入设计

- 状态：Accepted（2026-12-21 用户确认）；2026-12-31 按 [SPEC-0064](../specs/0064-account-batch-paste-import.md) 更新：账号身份为“注册商 + 规范化 `account`”，`label` 仅显示名；文件配置行仅保留逐行“导入”与“应用所选（Y）”，待移除页签仅保留逐行“移除”与“移除所选（Y）”，筛选外已选保留不参与；新增批量粘贴导入视图（详见[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)）
- 日期：2026-12-21（2026-12-31 更新）
- 关联：[SPEC-0027：账号配置移除未纳入 CSV 与行保存直接导入](../specs/0027-account-config-direct-import.md)、[SPEC-0064](../specs/0064-account-batch-paste-import.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号配置更名与客户端导入覆盖设计](account-config-upload.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)、[ADR-0005](../adr/0005-account-csv-source-and-no-mode.md)、[API 契约](api-contract.md)、[前端表格设计与开发规范](frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 历史上“添加账号”弹窗创建的手动 live 账号记录为 `origin=manual`，不落入 CSV；入口已移除，但旧库仍可能保留这类账号。上一版为兼容它新增了“未纳入 CSV”标签页、“写入 CSV”确认视图与 `POST /api/v1/import/accounts/adopt` 接口，导致账号配置里出现一个普通用户无法从配置 CSV 解释的特殊状态。最初确认时本地库存在 1 个遗留手动 live 账号（NameSilo，`chenzhan1111@hotmail.com`，50 个域名缓存）；实施前只读核对发现并行/其他操作已于 2026-12-21 将该账号写入 `namesilo.csv` 第 3 行并将 `origin` 转为 `config`，用户随后确认保留该账号及 CSV 行，不删除账号、域名缓存或 CSV。
- 账号配置弹窗的“编辑配置行 / 新增配置行”保存时只原子写回 CSV，不更新本地账号，提示用户再点击“应用配置变更/导入”。这形成“已保存但尚未应用”的中间状态，与用户“保存更改即写入”的预期不一致。
- 用户已确认：移除“未纳入 CSV”设计；编辑/新增配置行保存时直接导入本地账号，不再有中间保存状态。CSV 客户端上传覆盖、批量导入与待移除确认保持既有语义。当前实例已写入 CSV 的账号与 CSV 行保持不变。

## 目标

- 移除“未纳入 CSV”标签页、特殊状态、确认视图与 `adopt` 接口；本地 live 账号统一按 CSV 作为唯一配置源管理：CSV 中未匹配的本地 live 账号统一进入“待移除账号”，不再区分手动/配置来源。
- 从共享契约、API 与前端移除 `origin`、`unmanagedAccounts`、`localSummary.manualAccounts` 与手动来源相关分支；数据库 `provider_accounts.origin` 保留为遗留列，不再读写决策。
- 保留当前本地库已由其他操作写入 CSV 的目标账号及其 50 个域名缓存与 CSV 行（2026-12-21 用户确认，不执行数据删除）；旧库中其他未匹配 CSV 的遗留 live 账号仍按统一规则进入“待移除账号”。
- 在“账号配置”弹窗保存编辑/新增配置行时，服务端原子写回 CSV 并立即将保存后的行导入本地账号：新建行创建账号，已有行按“注册商 + 规范化 `account`”更新凭据/资料/显示名并保留账号 ID、域名缓存与同步时间（仅资料/显示名变化时保留连接状态）；不再需要随后点击批量应用完成该行导入。
- 保存失败（校验冲突、缺少凭据、文件变化或数据库写入失败）时回滚 CSV，保持文件与数据库不变，编辑视图保留输入并显示可行动错误。

## 非目标

- 不改变“导入账号配置…”客户端上传/覆盖 CSV 的流程与提示，上传成功仍只刷新预览，本地账号由用户后续在当前文件/搜索内勾选并点击“应用所选”或切换到“全新导入”更新。
- 不改变 CSV 预览表的逐行导入、批量“应用所选（Y）”（仅当前文件标签 + 当前搜索内已勾选可导入未导入行）、待移除“移除所选（Y）”（仅当前搜索内已勾选）与“全新导入”语义；粘贴导入入口见[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)。
- 不自动测试连接、不自动同步域名、不自动触发快速同步任务；仅当保存直接导入新建账号后沿用弹窗内“同步新增账号域名”提示条。
- 不删除 SQLite `provider_accounts.origin` 列、不改 CSV 格式、不调整上传接口、不改注册商适配器、导出格式与其他表格；不新增数据库迁移。
- 不提供遗留手动 live 账号的批量转换或自动写入 CSV；旧库中若仍存在此类账号，按未匹配 live 账号出现在“待移除账号”。

## 关键决策

### 统一所有 live 账号为 CSV 配置来源

- 共享契约：
  - 删除 `ACCOUNT_ORIGINS`、`AccountOrigin`。
  - `accountSummarySchema`、`accountRemoveResultSchema` 移除 `origin`。
  - `accountImportListSchema` 移除 `unmanagedAccounts`；`accountImportLocalSummarySchema` 移除 `manualAccounts`，`configAccounts` 统计全部 `kind=live` 账号，`mockAccounts` 统计 `kind=mock`。
  - 删除 `accountImportAdoptRequestSchema` 与 `AccountImportAdoptRequest`。
- 服务端：
  - `GET /api/v1/import/accounts` 不再计算或返回 `unmanagedAccounts`；`findRemovedAccounts` 对所有 `kind=live` 账号生效（去掉 `origin === "config"` 条件），匹配身份统一为“注册商 + 规范化 `account`”；任何本地 live 账号未匹配 CSV 行时归入 `removedAccounts`。
  - `buildImportList` 从数据库行读取标签/状态/域名数生成待移除候选，不再传递 `origin`；`configAccounts = rows.filter(kind === "live")`。
  - `POST /api/v1/import/accounts/adopt` 移除；删除 `adoptAccountToConfig`、`ADOPT_COLUMN_KEYS` 与 `accountCredentials`/`accountDomainInventory` 在该流程的引用。
  - 账号摘要与移除结果不再返回 `origin`；`removeAccount` 中 `configManaged = row.kind === "live"`，`removeConfigRow`/`verifyConfigAbsent` 对所有 live 账号可用（Mock 仍拒绝）。
  - 数据库 `origin` 列保留为遗留列：新增 live 账号继续写 `config`，Mock 使用默认 `manual`，查询与业务判断不读取该列；不新增迁移。
- 前端：
  - `AccountImportDialog` 删除 `UNMANAGED_TAB`、`adoptTarget`/`adoptBusy`/`adoptError`、`confirmingAdopt`、未纳入列表/搜索/空态/确认视图/底部栏分支与 `adoptAccountToConfig` 调用；定位 `focusAccountId` 时只匹配 CSV 行或“待移除账号”，未匹配保持默认文件标签。
  - 移除“未纳入 CSV”汇总、clean 导入清单与警告文案中的未纳入计数和描述；保留“配置来源 X · Mock Y”的账号分布说明。
  - `AccountRemoveDialog` 不再要求 `origin`：live 账号显示“配置来源”，Mock 显示“Mock 账号”；`AccountsPage` 移除 `origin` 引用与“手动添加”判断，移除账号后继续按 live/Mock 显示对应 CSV 提示。
  - `client.ts` 删除 `adoptAccountToConfig`。
- 当前实例数据保留（2026-12-21 用户确认）：
  - 实施前只读核对发现目标账号已被并行/其他操作写入 `namesilo.csv` 第 3 行，`origin` 已为 `config`，与 `provider_accounts` 中 35 个 live 账号（0 Mock）及 1,219 个域名缓存匹配；不再是“未纳入 CSV”状态。
  - 用户确认保留该账号、50 个域名缓存与 `namesilo.csv` 行，不执行 SQLite 备份/删除/CSV 修改；只读记录当前状态作为证据。
  - 仍移除共享契约、API 与界面中的 `origin`、`unmanagedAccounts`、`manualAccounts`、adopt 与“未纳入 CSV”设计；数据库 `origin` 列保留为遗留列。

### 编辑/新增配置行保存即导入

- 共享契约新增 `accountImportRowSaveResultSchema`：
  - `list`：保存并导入后的最新 `AccountImportList`。
  - `saved`：`{ file, row, action: "created" | "updated" | "unchanged", accountId: string | null }`。
  - `POST /api/v1/import/accounts/rows` 与 `PATCH /api/v1/import/accounts/rows` 返回该结构（200），替代原先仅返回 `AccountImportList`。
- 服务端新增/抽取导入执行逻辑（`import/row-save.ts` 或同等模块）：
  - `saveImportRow` 保留既有校验与原子写回行为，并返回可校验当前文件仍等于写入后文本的 `rollback()`（数据库写入失败或保存后行不可导入时恢复原文件文本）。
  - POST/PATCH `/accounts/rows` 处理顺序：
    1. 校验文件、哈希与字段并原子写回 CSV，得到 `saved.file`/`saved.row`。
    2. 用最新账号列表重新解析目录；若文件不可解析或行缺失，回滚 CSV 并返回错误。
    3. 若解析行 `action` 为 `create` 或 `update` 且有凭据：通过共享 `applyParsedImportRow` 执行与 `/accounts/apply` 相同的本地账号创建/凭据更新逻辑（改名行携带 `renamedFrom` 更新标签并保留原账号 ID/域名缓存/同步时间）。
    4. 若解析行 `action` 为 `unchanged`：保留 CSV，不写数据库，`saved.action = "unchanged"`，`accountId = existingAccountId`。
    5. 若解析行 `action` 为 `conflict` 或 `missing`：回滚 CSV 并返回 `422 IMPORT_ROW_NOT_IMPORTABLE`（消息取该行解析原因）；不修改本地账号。
    6. 数据库写入失败时尝试回滚 CSV：成功则重新抛出原错误；回滚失败记录文件、行号、账号/错误（不含凭据）并返回错误。
    7. 成功后重建 `AccountImportList`（此时保存行显示为已匹配/未变化）并返回 `{ list, saved }`。
  - 抽取 `applyParsedImportRow` 供 `/accounts/apply` 与保存流程共用，保持既有 201 created / 200 updated 响应与日志字段不变。
  - 日志记录文件、行号、动作、账号 ID，不记录凭据或行值。
- 前端：
  - `createAccountImportRow`/`updateAccountImportRow` 返回 `AccountImportRowSaveResult`。
  - `saveRowEditor` 使用返回的 `list`/`saved`（并通过 `loadLatest(true)` 获得最新状态），关闭编辑视图、切回文件标签、聚焦保存后的行并高亮。
  - 保存后调用 `onImported()` 刷新账号列表；`saved.action === "created"` 时设置 `postImportSyncNotice` 以显示弹窗内“同步新增账号域名（N）”提示，与逐行导入一致。
  - 通知：`created` → “已保存并导入” + 已写入 CSV 并创建本地账号（尚未测试或同步）；`updated` → “已保存并导入” + 已写入 CSV 并更新本地账号（尚未测试或同步）；`unchanged` → “已保存” + 已写入 CSV，配置与本地账号一致。
  - 文案：编辑视图副标题、底部帮助与按钮改为“保存并导入”（保存中“保存并导入中…”，帮助说明写回 CSV 并立即导入本地账号，不测试连接、不同步域名）；主视图副标题与表格帮助明确编辑/新增保存即导入，其余行/上传仍按导入与应用；删除“配置行已保存但尚未应用到本地账号”的中间态提示（仅客户端上传覆盖流程保留其“尚未应用到本地账号”提示）。
  - 编辑视图保存失败时保持原行为：留在编辑视图、就地显示错误、保留已填值与焦点；忙碌中阻止关闭与重入。

### 机制图

保存配置行即导入：

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant D as 账号配置弹窗
    participant API as Fastify API
    participant CSV as domain_accounts/*.csv
    participant DB as SQLite

    U->>D: 编辑/新增配置行并点击“保存并导入”
    D->>API: POST/PATCH /api/v1/import/accounts/rows
    API->>CSV: 校验文件哈希、字段与凭据后原子写回
    API->>API: 重新解析目录（含改名识别）定位保存行
    alt 行不可导入（冲突/缺少凭据/文件异常）
        API->>CSV: 回滚为保存前文本
        API-->>D: 422 错误（不含凭据）
        D->>U: 编辑视图显示错误并保留输入
    else 行可新建/更新
        API->>DB: 创建账号或更新凭据/标签（复用 apply 逻辑）
        alt 数据库写入失败
            API->>CSV: 尝试回滚原文件
            API-->>D: 错误（回滚失败仅记录日志）
            D->>U: 编辑视图显示错误并保留输入
        else 成功
            API->>DB: 重建最新账号摘要与导入列表
            API-->>D: { list, saved: created/updated }
            D->>U: 返回文件标签并聚焦保存行，提示已保存并导入
        end
    else 配置与本地账号一致
        API-->>D: { list, saved: unchanged }
        D->>U: 返回文件标签，提示已保存且无需更新
    end
```

live 账号分类与移除设计：

```mermaid
flowchart TD
    A[本地 provider_accounts 行] --> B{kind}
    B -- mock --> M[Mock 账号：不参与 CSV 匹配与待移除推断]
    B -- live --> C{CSV 行按注册商+标签匹配到本账号}
    C -- 是 --> R[配置行：未变化或待更新]
    C -- 否 --> P[待移除账号：需用户确认后移除本地账号与域名缓存]
    R --> S[CSV 仍为唯一配置源]
    P --> S
```

## 替代方案与取舍

- 保留“未纳入 CSV”页签仅清理当前数据：改动小，但历史设计仍在其他旧库可复现特殊状态，且用户明确要求移除该设计；改为删除页签、adopt 接口与来源分支，旧库遗留 live 账号统一进入待移除。
- 在迁移中自动删除所有 `origin=manual` 的 live 账号：会静默删除其他旧库中的真实账号与域名缓存，风险过高；迁移不删除，当前实例目标账号已写入 CSV 且按用户确认保留，其他旧库由“待移除账号”确认处理。
- 保留 `origin` 作为仅展示字段：仍需特殊状态与文案；改为共享契约与 UI 不再依赖，数据库列仅作遗留列保留。
- 行保存只写 CSV 再由前端调用 `/accounts/apply`：会出现 CSV 已写而 DB 失败的中间态与两次请求窗口；改为服务端单次请求内保存后解析并应用，失败回滚 CSV。
- 为行保存新建独立接口而保留旧 POST/PATCH 语义：增加调用分叉与重复契约；直接更新现有行接口语义与响应结构并同步 API 契约/OpenAPI。
- 行保存后自动触发注册商测试/同步：会把配置写入与外部 API 调用耦合，且用户仅要求直接导入本地账号；继续由用户在账号页按需测试或同步，新建账号通过既有提示条一键同步。

## 复用与表格门禁

| 复用项 | 参考实现 | 本设计用法与差异 |
| --- | --- | --- |
| CSV 原始预览/行编辑表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `ImportRawTable`、`csvColumns` | 继续复用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths("account-import-dialog:${file.name}")`、`tableMinWidth`、`.th-label`、`.import-cell-text` 与固定 `.col-actions`；仅调整保存按钮文案、帮助与通知，不新增表格/列宽/样式 |
| 弹窗待移除账号子表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `RemovedAccountsTable`/`ConfigAccountsTable`、`REMOVED_ACCOUNT_COLUMNS` | 保留待移除账号表的选择列（44px 粘左 `.col-check`）与批量移除；删除原“未纳入 CSV”变体与隐藏选择列分支；复用 `.col-actions` 粘右操作列、`.account-name-copy`、`AccountStatusBadge`、`ProviderBadge` 与同一列宽/填充列协议，不新增样式 |
| 弹窗编辑/确认视图 | 现有 `Dialog`、`.import-body`、`.remove-confirm-view`、`.remove-body`、`.form-grid`、`.field`、`.inline-error` | 编辑视图保存后直接关闭并刷新；删除 adopt 确认视图，其余确认视图与结构不变 |
| 导入执行逻辑 | [`routes/import.ts`](../../apps/server/src/routes/import.ts) 的 `/accounts/apply` 与 `account-directory.ts` 的目录解析 | 抽取共享 `applyParsedImportRow`，行保存与逐行导入复用同一创建/更新/改名规则；`saveImportRow` 返回受保护的 `rollback()` |
| 上传覆盖流程 | [`account-config-upload.md`](account-config-upload.md) | 保持不动，不在本设计范围 |

验收按 [前端表格设计与开发规范](frontend-table-design.md) 执行：在 1280 与更宽视口实际量测保留的 CSV 预览表与待移除账号表默认/最小列宽下表头文案与列宽把手重叠为 0、单元格子元素不越过边界、粘性列背景不透明；编辑/新增保存后行定位与按钮可用。

## API 与契约调整

| 方法与路径 | 变化 | 说明 |
| --- | --- | --- |
| `GET /api/v1/import/accounts` | 响应移除字段 | 删除 `unmanagedAccounts`、`localSummary.manualAccounts`；`configAccounts` 统计全部 live 账号 |
| `POST /api/v1/import/accounts/rows` | 语义与响应变更 | 写回 CSV 后立即导入该行；返回 `{ list, saved }`（200）；冲突/缺少凭据/数据库失败回滚 |
| `PATCH /api/v1/import/accounts/rows` | 语义与响应变更 | 同上，编辑行保留敏感列留空语义后直接导入 |
| `POST /api/v1/import/accounts/adopt` | 移除 | 不再提供未纳入账号写入 CSV |
| 账号摘要/移除结果 | 响应移除字段 | 删除 `origin`；移除账号 `removeConfigRow`/`verifyConfigAbsent` 对所有 live 账号可用 |
| `POST /api/v1/import/accounts/apply` | 保持 | 响应与错误码不变，内部复用共享导入函数 |

- 不新增错误码；沿用 `VALIDATION_ERROR`、`IMPORT_ROW_NOT_IMPORTABLE`、`CONFIG_CHANGED`、`CONFIG_WRITE_FAILED`、`CONFIG_NOT_FOUND`、`CONFIG_INVALID`、`IMPORT_FILE_NOT_FOUND`、`IMPORT_ROW_NOT_FOUND`、`NOT_FOUND`、`INVALID_ACCOUNT`。
- `docs/design/openapi.json` 通过 `pnpm openapi:generate` 更新；`docs/design/api-contract.md` 同步端点与字段说明。

## 失败与回滚

- 保存行校验失败、文件哈希变化、写盘失败或行解析为冲突/缺少凭据时不修改本地账号；写盘后失败立即尝试用原文本恢复 CSV，恢复前校验当前文件等于写入后文本，避免覆盖他人并发修改。
- 数据库写入失败时同样尝试恢复 CSV；恢复失败记录服务端日志（文件、行号、错误，不含凭据/行值），用户可手动核对 CSV 并重新读取。
- 保存行直接导入不创建数据库备份；账号凭据密文与域名缓存按既有更新/新建逻辑处理，不删除任何账号。
- 当前实例不执行账号/域名/CSV 删除，只有只读核对；其他旧库中若存在遗留手动 live 账号，`removedAccounts` 会将其列出，由用户在“待移除账号”确认移除。功能代码回退不影响数据库结构，`origin` 列仍在。
- 旧代码回滚：CSV 中保存的行仍可被旧解析器读取；新 `saved` 响应与删除的 `adopt` 接口需整体回滚前后端；`origin` 列与上传流程未改动。

## 验证计划

- 共享包测试：更新导入列表/移除结果 schema 与 fixture（移除 `origin`、`unmanagedAccounts`、`manualAccounts`）；新增 `accountImportRowSaveResultSchema` 校验；确认 `adopt` 请求 schema 不再导出。
- 服务端测试：
  - 行保存直接导入：PATCH 修改凭据/标签后 CSV 保留格式且账号更新、保留账号 ID/域名缓存/同步时间；POST 新增行立即创建账号且不调用注册商 fetch；敏感列留空保留原值；响应 `saved.action` 与 `accountId` 正确且不含凭据明文。
  - 改名保存保留同一账号 ID；无变化行返回 `unchanged` 且不写库；重复标签/冲突/缺少凭据返回 422 且 CSV 与数据库不变；数据库写入失败（可注入/触发）时回滚 CSV；过期文件哈希 409 不改文件。
  - `POST /import/accounts/adopt` 不存在（404）；含 `origin=manual` 的 live 账号不出现在 `unmanagedAccounts` 字段（字段不存在），未匹配时进入 `removedAccounts`；`applyRenameCandidates` 对 manual live 账号同样生效；移除接口对 live 账号（不再看 origin）支持 `removeConfigRow`/`verifyConfigAbsent`，Mock 仍拒绝。
  - 上传覆盖与批量/全新导入既有测试保持通过；OpenAPI 生成与契约测试通过。
- 前端：`pnpm check`、`pnpm build`（含首屏预算）；组件/逻辑测试更新验证保存直接导入后通知/提示、冲突错误保留输入、上传流程提示不变；移除未纳入标签与文案残留。
- 当前实例只读核对：确认目标账号已在 `namesilo.csv` 中匹配、35 个 live 账号（0 Mock）与 1,219 个域名缓存及 6 个 CSV 文件哈希在实现前后保持不变；不执行数据删除。
- 实际入口走查：`node scripts/ops.mjs restart --force` 后加载最新构建，1280 与更宽视口检查账号页与账号配置弹窗无“未纳入 CSV”页签/文案、行编辑/新增保存后立即出现本地账号/更新并提示已导入、新建后出现快速同步提示、表格量测与无控制台/服务端错误；写操作在隔离实例（临时 `DD_DATA_DIR`/`DD_ACCOUNTS_DIR`）验证真实流程，避免额外改动真实配置目录。
- 文档同步：README、DESIGN.md、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[ADR-0005](../adr/0005-account-csv-source-and-no-mode.md)、API 契约、OpenAPI 快照与 SPEC-0027；旧设计文档更新当前行为并链接新设计。

## 验证结果

- 自动化：`pnpm check` 通过（shared 38、server 422 + 2 skipped、desktop 21、web 80、ops 30、windows 5、electron 6）；`pnpm build` 通过，首屏入口 `369.50 kB` minified / `113.75 kB` gzip（预算 400/130 kB）；`pnpm openapi:generate` 更新快照，契约测试通过。
- 隔离实例 API E2E（临时 `DD_DATA_DIR`/`DD_ACCOUNTS_DIR`）：创建/改名/更新凭据/未变化返回正确 `saved`，响应均匹配本地账号且不含凭据；重复标签冲突 422 回滚 CSV 与数据库；`POST /import/accounts/adopt` 404；客户端上传覆盖仅写 CSV、不修改本地账号；响应与日志无凭据。
- 隔离实例 UI（msedge Playwright，1280/1600）：编辑 Beta2→Beta3 直接更新本地账号并提示“已保存并导入 / 更新本地账号”；新增 Gamma 直接创建并显示“同步新增账号域名（3）”；重复标签冲突在编辑视图显示“同一批导入中同注册商标签重复…”并保留输入、CSV 不变；弹窗无“未纳入 CSV”/“写入 CSV”。表格量测：CSV 预览表 1280 列宽 180/157/144（与 `aria-valuenow` 差 ≤1）、表头文案与把手重叠 0、表体子元素无越界、粘性列背景不透明；ArrowRight 仅目标列 +8 且填充列 -8，Home/End 触及最小/最大，Enter 恢复默认，关闭重开保持列宽；待移除账号表 1280 列宽 200/130/120/140/196、填充列 218、重叠 0、子元素无越界；1600 视口弹窗仍受 1180px 上限约束，列宽与填充列保持。控制台仅 1 条预期冲突 422 资源报错，无页面异常；服务端日志无敏感值、无 500。证据：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-spec-0027-iso/shots/`（9 张截图与 `ui-verification.json`）。
- 实际入口（`http://127.0.0.1:8765/`，重启加载最新构建；为本地只读验收临时回环免密并随后恢复原 `lan/password` 模式）：账号页 35 个账号；账号配置弹窗读取 6 个 CSV（1/3/5/25/1/1 行），无“未纳入 CSV”/“写入 CSV”，无 `unmanagedAccounts`/`manualAccounts`/`origin`；`namesilo.csv` 3 行全为“未变化”；编辑视图按钮为“保存并导入”、无“保存到 CSV”，取消未写入；1280/1600 表头宽度 180/157/144、重叠 0、单元格无越界、填充列 491，控制台/页面错误 0。证据：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-spec-0027-20261221/shots/`（4 张截图与 `actual-ui-verification.json`）。
- 当前实例数据只读核对：35 个 live 账号（均 `origin=config`）、0 Mock、1,219 个域名缓存；目标账号 `b3682a4f-a5d8-4d74-abe0-57cc90b0105c`（NameSilo / `chenzhan1111@hotmail.com`）50 个域名缓存保留；6 个 CSV 哈希与实现前一致，未执行任何删除；服务最终保持 `http://127.0.0.1:8765/` 运行。
