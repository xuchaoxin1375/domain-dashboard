# 账号 CSV 配置编辑与移除读写模式设计

- 状态：Accepted（2026-12-21 用户确认并已实现；自动化与隔离实例验证完成，实际入口登录态走查待用户验收，追踪见 SPEC-0024）；2026-12-21 部分被 [SPEC-0027](../specs/0027-account-config-direct-import.md) 取代（移除“未纳入 CSV”与 adopt 接口，编辑/新增配置行改为保存并导入直接更新本地账号）；2026-12-23 按 [SPEC-0032](../specs/0032-account-profile-and-export.md) 增加 CSV 白名单账号资料列与仅资料更新；2027-01-01 新增入口部分被 [SPEC-0065](../specs/0065-account-config-add-flow.md) / [账号配置“新增账号配置”入口与单账号/批量双页签设计](account-config-add-flow.md) 替换：各文件页签工具栏“新增配置行”改为“新增账号配置”（入口保留在当前文件页签内，不提升到弹窗顶部），点击后在同弹窗显示双页签视图（单个账号添加使用标准字段表单；批量模式承载批量粘贴）；现有行按原始 CSV 列编辑保持不变
- 日期：2026-12-21（2026-12-23 更新）
- 关联：[SPEC-0024：账号 CSV 配置编辑与移除读写模式](../specs/0024-account-csv-config-editing.md)、[账号配置移除未纳入 CSV 与行保存直接导入设计](account-config-direct-import.md)、[账号资料字段与账号列表/导出设计](account-profile-and-export.md)、[SPEC-0027](../specs/0027-account-config-direct-import.md)、[SPEC-0032](../specs/0032-account-profile-and-export.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[ADR-0005](../adr/0005-account-csv-source-and-no-mode.md)、[API 契约](api-contract.md)、[前端表格设计与开发规范](frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 账号页曾经存在两套配置入口：手动“添加账号/编辑账号”弹窗（写入 `origin=manual`，要求测试通过，保存时服务端再次测试并同步执行完整域名同步）与“账号配置”弹窗（读取配置目录 CSV，账号真源，导入不测试、不同步）。手动账号不会落入 CSV，导致配置与本地账号漂移。
- 2026-12-21 11:33（本地时间）日志核对：`POST /api/v1/accounts/test-connection` 返回 `200`（913ms），随后 `POST /api/v1/accounts` 返回 `201` 但耗时 77,208ms；没有保存失败或 4xx/5xx 错误日志。原因是保存接口在返回前同步执行了 NameSilo 全量域名同步（逐域名详情约 1s 间隔），前端“保存中…”长时间无结果；新账号已入库（NameSilo、`origin=manual`）但 `namesilo.csv` 中没有对应行。
- 只读/可写模式当前没有实际区分：本地 34 个账号全部为 `read_write`，却占用账号表列、筛选条件、表单与 NS/DNSSEC 跳过逻辑；用户明确认为该概念没有用途。
- 手动添加账号强制“先测试连接成功才能保存”，服务端创建/编辑凭据时又测试一次；连接测试暂时失败（如 Wix 403、网络抖动）时无法保存配置。

## 目标

- 账号配置统一由配置目录 CSV 管理：移除“添加账号”按钮和独立的新增/编辑弹窗，在“账号配置”弹窗内开放编辑现有 CSV 行与新增配置行。
- 编辑/新增行保存时原子写回 CSV 并立即导入本地账号（2026-12-21 按 SPEC-0027 更新为“保存并导入”），不测试连接、不同步域名；失败时回滚 CSV。其余逐行/批量导入与待移除确认仍通过“应用配置变更/导入”更新本地账号。
- 账号页行内“编辑”按钮打开“账号配置”弹窗并定位到该账号对应的 CSV 行；live 账号已不在 CSV 时定位“待移除账号”。
- 本地 live 账号统一按 CSV 匹配，未匹配行统一进入“待移除账号”；不再提供“未纳入 CSV”标签页、adopt 接口或旧手动账号转换流程（原设计中的 adopt 方案已由 SPEC-0027 移除）。
- 彻底移除只读/可写模式：删除共享契约、账号页列/筛选/表单、CSV `mode` 解析、NS/DNSSEC 只读跳过与风险码；旧数据一律按可写处理。
- 连接测试保留为账号页行内可选诊断动作（`POST /api/v1/accounts/:id/test`），不阻塞任何配置保存或导入。

## 非目标

- 不在界面创建或删除 CSV 文件本身；新增行只追加到已有可解析 CSV 文件。
- 不保留手动新增账号、Mock 创建入口或独立编辑弹窗；现有 Mock 账号保留展示与移除能力，遗留手动 live 账号与其他未匹配 live 账号一样进入“待移除账号”。
- 除编辑/新增配置行的“保存并导入”外，不自动应用 CSV 变更、不自动测试连接、不自动同步域名、不监听文件变化。
- 不改注册商适配器 API、同步任务、域名/NS/DNSSEC 写入流程（只移除账号 mode 相关分支）、导出格式与其他表格。
- 不删除 SQLite `provider_accounts.mode` 列（保留为遗留列，统一写入 `read_write` 并不再读取）；不做跨文件事务或并发合并。
- 不写回 Mock 账号；不处理 CSV 行之间的重复标签冲突（保存后由预览标记 `conflict`，用户继续编辑修正）。

## 关键决策

### CSV 为唯一账号配置源

- 账号页移除“添加账号”按钮、空态“添加账号”按钮与新增/编辑弹窗；页头保留“账号配置”，空态主按钮改为打开“账号配置”。
- 账号页行操作保留：同步、测试连接、账单（适用时）、编辑图标、移除图标。编辑图标不再打开本地编辑弹窗，而是以 `focusAccountId` 打开同步弹窗并定位。
- 移除 `POST /api/v1/accounts`、`POST /api/v1/accounts/test-connection` 与 `PATCH /api/v1/accounts/:id`；单账号全量刷新跳过切换改用既有 `POST /api/v1/accounts/sync-paused`（`accountIds: [id]`）。保留 `POST /api/v1/accounts/:id/test`、`POST /api/v1/accounts/:id/sync` 与移除接口。
- 预览/导入继续复用既有 `GET /api/v1/import/accounts`、`POST /api/v1/import/accounts/apply` 与全新导入 `POST /api/v1/import/accounts/reset`。

### 账号配置弹窗编辑与新增行

- 弹窗在文件标签页提供“编辑”行操作（所有可解析行可用）；2027-01-01 起原工具栏“新增配置行”按钮与原始 CSV 新增分支已由 SPEC-0065 替换为同位置的“新增账号配置”按钮，点击后在同弹窗显示双页签视图（单个账号添加使用标准字段表单，批量模式复用批量粘贴）；现有行编辑仍在**同一弹窗内**切换到编辑视图，不叠加第二个弹窗，编辑视图标题为“编辑配置行”，底部为“取消/保存并导入”。
- 编辑视图按当前 CSV 文件的原始表头渲染字段，直接编辑原始列值：
  - 非敏感列预填预览中的当前值（可修改或清空）。
  - 凭据等敏感列（沿用服务端列名识别规则）显示为密码输入，永远不回填原值；占位提示“留空保持原值”；编辑已有行时留空表示保留该列原值，填写则替换；新增行时按输入值写入。
  - 每个列都有可见标签、可用 `aria-describedby` 关联字段帮助；保存中禁用并防重入，错误在编辑视图内就地展示并保留已填值。
- 保存并导入的请求由服务端再次校验并原子写回，然后立即导入本地账号（2026-12-21 SPEC-0027 更新）：
  - `file` 仅允许目录内 basename，禁止路径穿越；只接受当前配置目录下已存在且可解析的 `*.csv`。
  - `fileHash` 必须与当前磁盘文件内容一致，否则返回 `409 CONFIG_CHANGED`，不写文件。
  - `values` 长度必须等于表头列数；全空行、无法识别注册商、缺少或非法凭据/endpoint、Wix 清单非法等返回 `422 VALIDATION_ERROR` 或 `400 CREDENTIALS_REQUIRED`；不写文件。
  - 编辑已有行时 `row` 必须是已存在数据行；敏感列传入空字符串时服务端保留原 CSV 字段值。
  - 新增行追加到文件末尾；不修改表头、其他行、BOM 与既有换行风格。
  - 写入采用同目录临时文件 + 重新校验原文哈希后的原子替换；失败清理临时文件并返回 `500 CONFIG_WRITE_FAILED`，原文件不变。
  - 写回后重新解析目录定位保存行：`create`/`update` 立即创建或更新本地 live 账号（改名保留 ID、域名缓存与上次同步时间），`unchanged` 保留 CSV 不写库；冲突/缺少凭据回滚 CSV 并返回 `422 IMPORT_ROW_NOT_IMPORTABLE`，数据库写入失败尝试回滚 CSV，回滚前校验当前文件等于写入后文本，回滚失败只记录文件、行号与错误日志。
- 保存成功后返回 `AccountImportRowSaveResult`（`{ list, saved: { file, row, action, accountId } }`）；弹窗刷新预览并切回该文件标签页，高亮/定位保存的行（新增行为末尾新行），提示已保存并导入或已保存（未变化）；`created` 时显示“同步新增账号域名（N）”提示。CSV 文件哈希变化后旧选择/行状态自动失效。详见 [账号配置移除未纳入 CSV 与行保存直接导入设计](account-config-direct-import.md)。
- 保存并导入沿用 CSV 白名单资料列解析（`loginName`/`email`/`name`/`externalId`，详见 [账号资料字段与账号列表/导出设计](account-profile-and-export.md)）：新建与常规更新写入本行存在的资料列；凭据、标签与 Wix 域名清单一致而仅资料列变化时，只更新资料列与 `updatedAt`，保留连接状态、错误记录、同步时间、标签、凭据密文与域名清单。响应仍为 `AccountImportRowSaveResult`，公开预览不返回内部 `profile`/`profileOnly`。
- 保存并导入不调用注册商、不测试连接、不同步域名；账号页“测试连接”仍是可选动作。

### 未匹配 CSV 的 live 账号与移除（SPEC-0027 更新）

- 本地所有 `kind=live` 账号（无论历史 `origin` 列值）统一按“注册商 + 标签”匹配 CSV 行；未匹配的 live 账号全部进入 `removedAccounts`，“待移除账号”标签页展示并可确认移除（`verifyConfigAbsent=true`）或按行移除（`removeConfigRow=true`）。Mock 账号不参与匹配也不进入待移除列表。
- 原“未纳入 CSV”标签页、`unmanagedAccounts`、`localSummary.manualAccounts`、`POST /api/v1/import/accounts/adopt`、`adoptAccountToConfig` 与 `origin` 响应字段均已移除；`localSummary.configAccounts` 统计全部 live 账号，界面分布显示“配置来源 X · Mock Y”。
- 实施前只读核对发现当前实例目标账号已由并行/其他操作写入 `namesilo.csv` 且 `origin` 转为 `config`；用户于 2026-12-21 确认保留该账号、50 个域名缓存与 CSV 行，不执行数据删除。功能代码不再自动删除旧库中其他遗留 live 账号，它们统一由“待移除账号”确认处理。

### 彻底移除只读/可写模式

- 共享契约：
  - 删除 `ACCOUNT_MODES`、`AccountMode`；`AccountSummary`、域名列表/详情的 `accountMode`、导入行 `mode`、移除候选 `mode` 全部移除。
  - 删除 `accountCreateSchema`、`accountCreate` `accountUpdateSchema`、`accountConnectionTestSchema` 及相关类型；保留 `accountTestRequestSchema`/`accountTestResultSchema`。
  - `accountImportFileSchema` 增加 `fileHash`；SPEC-0027 进一步移除 `unmanagedAccounts`、`manualAccounts`、`origin` 与 `accountImportAdoptRequestSchema`，并新增 `accountImportRowSaveResultSchema`。
  - 新增 `accountImportRowCreateRequestSchema`、`accountImportRowUpdateRequestSchema`；SPEC-0027 起 POST/PATCH rows 响应改为 `accountImportRowSaveResultSchema`。
- 服务端：
  - 账号摘要、导入预览、移除候选与域名查询不再读取或返回 mode；CSV 解析忽略 `mode` 列（兼容旧文件），导入行始终按可写处理；`unchanged` 比较不再包含 mode；改名识别不再保留/比较 mode。
  - NS 预览/执行、DNSSEC 关闭、域名详情 `canDisable` 不再有只读阻断；`READ_ONLY_ACCOUNT` 风险码不再产生，相关前后端映射移除（历史操作记录中已存的文本按未知/原样保留）。
  - `provider_accounts.mode` 作为遗留列保留：新增迁移 `0008_account_mode_writable.sql` 将非 `read_write` 行统一更新为 `read_write`；所有新插入显式写入 `read_write`；查询不读取该列。`ProviderContext` 移除 `mode`。
- 前端：
  - 移除账号表“模式”列、账号筛选项/URL `mode`/chips、排序与模式徽标；移除 `ACCOUNT_MODE_FILTER_*`、`import-labels` 中 mode 文案。
  - 域名页/详情抽屉/NS 向导/域名清单粘贴弹窗/概览账号健康中的只读提示、跳过计数与“只读阻断”统计移除；`accountMode` 字段不再使用。
  - 删除账号新增/编辑弹窗、`AccountForm`、`testConnection` 预保存测试调用、`useCreateAccount` 与 `useUpdateAccount`；单行全量刷新跳过切换复用 `useSetAccountsSyncPaused`。
  - 页脚与说明文案改为“凭据只保存在本地密文与配置目录 CSV；账号配置变更在账号配置弹窗完成”。

### 账号页编辑入口跳转定位

- 账号页行内编辑按钮调用 `openImportForAccount(account.id)` 打开“账号配置”弹窗并把 `focusAccountId` 传入。
- 弹窗加载 `AccountImportList` 后按以下顺序定位一次：
  - 已在 `files[].rows` 中匹配 `existingAccountId === focusAccountId`：切到对应文件标签、滚动到该数据行并把焦点放到该行“编辑”按钮。
  - 在 `removedAccounts` 中：切到“待移除账号”标签并聚焦该行移除按钮。
  - 未匹配（账号刚被移除等）：保持默认文件标签，不阻塞打开。
- 定位只在打开时执行一次，不因后续刷新反复抢焦点；关闭重开重置。

### API 与契约调整

| 方法与路径 | 变化 | 说明 |
| --- | --- | --- |
| `POST /api/v1/accounts` | 移除 | 不再支持手动创建 live/Mock 账号 |
| `POST /api/v1/accounts/test-connection` | 移除 | 预保存凭据探测随添加弹窗移除；保留 `POST /accounts/:id/test` |
| `PATCH /api/v1/accounts/:id` | 移除 | 标签/凭据/mode 编辑不再走此接口；单账号跳过切换改用 `POST /accounts/sync-paused` |
| `POST /api/v1/import/accounts/rows` | 变更 | 追加 CSV 配置行并立即导入；请求 `{ file, fileHash, values }`，返回 `{ list, saved }`（200）；冲突/失败回滚 CSV |
| `PATCH /api/v1/import/accounts/rows` | 变更 | 编辑 CSV 配置行并立即导入；请求 `{ file, fileHash, row, values }`，返回 `{ list, saved }`（200） |
| `POST /api/v1/import/accounts/adopt` | 移除 | SPEC-0027 起不存在（404）；未匹配 live 账号统一进入待移除 |
| `GET /api/v1/import/accounts` | 调整 | 文件项含 `fileHash`；SPEC-0027 移除 `unmanagedAccounts`、`manualAccounts` 与 `origin`，`configAccounts` 统计全部 live |

- 所有新接口沿用现有认证、会话、CSRF 与 `Cache-Control: no-store`；错误沿用 `VALIDATION_ERROR`、`CREDENTIALS_REQUIRED`、`CONFIG_NOT_FOUND`、`CONFIG_INVALID`、`CONFIG_CHANGED`、`CONFIG_WRITE_FAILED`、`NOT_FOUND`、`INVALID_ACCOUNT`，不新增错误码。
- `docs/design/openapi.json` 通过 `pnpm openapi:generate` 更新，`pnpm check` 校验契约快照与错误码表；`docs/design/api-contract.md` 同步端点与请求响应说明。

### 机制图

CSV 行编辑/新增并直接导入（2026-12-21 SPEC-0027 更新）：

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant D as 账号配置弹窗
    participant API as Fastify API
    participant CSV as domain_accounts/*.csv
    participant DB as SQLite

    U->>D: 点击行“编辑”或文件页签“新增账号配置”
    D->>D: 按原 CSV 表头切换编辑视图（敏感列留空不回填）
    U->>D: 修改/填写字段并点击“保存并导入”
    D->>API: POST/PATCH /api/v1/import/accounts/rows
    API->>CSV: 校验路径/哈希/行概览与凭据规则并原子写回
    API->>API: 重新解析目录定位保存行
    alt 校验失败、文件变化、冲突或缺少凭据
        API->>CSV: 回滚为保存前文本
        API-->>D: 可读错误（不返回凭据）
        D->>U: 编辑视图内显示错误并保留输入
    else 行可新建/更新
        API->>DB: 新建或更新本地账号（失败时回滚 CSV）
        API-->>D: { list, saved: created/updated }
        D->>U: 返回文件标签并定位保存行，提示已保存并导入
    else 配置与本地账号一致
        API-->>D: { list, saved: unchanged }（不写库）
        D->>U: 返回文件标签，提示已保存且无需更新
    end
```

未匹配 CSV 的 live 账号统一在“待移除账号”标签页确认移除；adopt 与“未纳入 CSV”流程已移除，完整机制图见 [账号配置移除未纳入 CSV 与行保存直接导入设计](account-config-direct-import.md)。

## 复用与表格门禁

| 复用项 | 参考实现 | 本设计用法与差异 |
| --- | --- | --- |
| CSV 原始预览表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `ImportRawTable`、`csvColumns` | 继续使用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`、`useColumnWidths("account-import-dialog:${file.name}")`、`.th-label`、`.import-cell-text`；操作列由单按钮扩展为“编辑 + 导入/状态”，按最终表头与按钮文案重新量测并调整固定操作列宽，不新增表格样式 |
| 弹窗账号子表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `RemovedAccountsTable`、`REMOVED_ACCOUNT_COLUMNS` | 抽出/泛化为配置同步账号表，复用选择列（待移除 tab 保留 44px 粘左 `.col-check` 与批量移除）、`.col-actions` 粘右操作列、`.account-name-copy`、`AccountStatusBadge`、`ProviderBadge`、同一列宽与填充列协议；不新增 `.xxx-table` CSS 或私有列宽；SPEC-0027 已移除未纳入 tab 变体 |
| 弹窗编辑/确认视图 | 现有 `Dialog`、`.import-body`、`.remove-confirm-view`、`.remove-body`、`.remove-account-list`、`.form-grid`、`.field`、`.inline-error` | 行编辑视图与确认视图都在原 `Dialog` 内切换，不叠弹窗；编辑表单复用现有字段/帮助/错误样式，危险/写入确认复用 `.remove-body` 与 `.remove-account-list` |
| 锚定气泡/筛选 | 现有 `FilterPanel`、`AnchoredPopover` | 账号筛选面板只移除“权限模式”字段；其余字段、草稿/应用、URL 与 chips 行为不变 |
| 主账号表 | [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、`ACCOUNT_TABLE_COLUMNS` | 删除 `mode` 列与对应排序/筛选；保留其余列、选择列、批量条、列宽与列顺序持久化；操作列编辑按钮行为改为打开同步弹窗定位 |

验收按 [前端表格设计与开发规范](frontend-table-design.md) 执行：在 1280 与更宽视口实际量测默认/最小列宽下表头文案与列宽把手重叠为 0、所有单元格子元素不越过边界、粘性列背景不透明；键盘/拖动只改目标列并持久化；缺口或未执行项明确记录。

## 失败与回滚

- CSV 校验失败、文件哈希变化或写入失败都不修改原文件、不应用配置；编辑视图保留输入并显示可行动错误；`CONFIG_CHANGED` 时提示取消后重新读取最新配置再编辑。
- 行新增/编辑为单文件单次原子替换；不产生备份副本（避免凭据扩散）。
- 2026-12-21 SPEC-0027 起，行保存并导入后若解析冲突或数据库写入失败，使用受保护回滚恢复原 CSV（回滚前校验当前文件等于写入后文本），恢复失败仅在日志记录文件、行号与错误，不记录凭据；用户可重新读取预览核对。原“写入未纳入账号后更新 origin”的回滚路径已随 adopt 移除。
- 移除模式不删除 SQLite 列，迁移只做 `UPDATE mode='read_write'`；回滚代码时旧列仍在、历史数据可读。CSV 中已有 `mode` 列保留为原始文本但不再参与解析与校验。
- 功能整体可回滚到旧代码：CSV 中新增/编辑的行仍可被旧解析器读取（若旧代码存在，`mode` 缺失按默认可写）；新增接口与移除接口均为增量或旧前端不再调用，回滚不需要数据库结构变更。

## 验证计划

- 共享包测试：账号/域名/导入 schema 移除 `mode`/`accountMode`、导入行请求校验、`fileHash` 字段、移除创建/更新/预测试 schema 后的契约测试；SPEC-0027 另行移除 `unmanagedAccounts`/`manualAccounts`/`origin`/adopt 并校验 `accountImportRowSaveResultSchema`，以 SPEC-0027 验证记录为准。
- 服务端单元/集成测试：
  - CSV 行序列化器：保留 BOM、CRLF/LF、引号、未涉及行、表头；替换单行保留原行尾；追加行保留结尾风格；哈希冲突返回 `CONFIG_CHANGED`。
  - 行编辑/新增接口：敏感列留空保留原值、非敏感列可清空、列数不符/全空/缺少凭据/非法 endpoint/Wix 清单非法拒绝且文件不变；SPEC-0027 更新为保存并立即导入、冲突/数据库失败回滚 CSV。
  - 原“未纳入账号列表与 adopt”验证已被 SPEC-0027 取代：现有测试验证遗留 manual live 账号进入待移除列表、adopt 返回 404，并支持改名与移除。
  - 模式移除：账号摘要/域名列表无 `mode`/`accountMode`；CSV `mode=read_only` 仍按可写；NS 预览/执行与 DNSSEC 不再有只读阻断或 `READ_ONLY_ACCOUNT`；`POST/PATCH /accounts` 与 `/accounts/test-connection` 已移除；单账号跳过切换走 `sync-paused`。
  - `pnpm openapi:generate` 更新快照，`pnpm check` 覆盖契约。
- 前端：`pnpm check`、`pnpm build`（含首屏预算）；账号筛选/表格测试移除 mode；导入弹窗组件逻辑（编辑视图、敏感列留空、定位、错误保留输入），SPEC-0027 更新移除未纳入确认并验证保存即导入通知与提示。
- 实际入口走查：历史走查见下；SPEC-0027 更新后在真实入口重启检查无“未纳入 CSV”残留、保存并导入流程提示正确、表格量测通过，真实配置写操作在隔离实例验证。
- 文档同步：`README.md`、`DESIGN.md`、[账号配置同步与移除账号设计](account-config-sync.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[ADR-0004](../adr/0004-default-writable-accounts.md)（标记被取代）、[API 契约](api-contract.md)、表格规范/组件 README 如涉及共享能力变化；SPEC-0027 同步更新相关文档与 OpenAPI。

## 验证结果（SPEC-0024 阶段历史记录；2026-12-21 行保存直接导入与未纳入 CSV 移除的更新见 SPEC-0027）

- 自动化：`pnpm check` 通过（shared、server、desktop、web、ops、windows、electron 脚本测试与 Biome 检查）；`pnpm build` 通过，首屏入口预算 `368.70 kB` minified / `113.52 kB` gzip（预算 400/130 kB）。新增 `apps/server/test/account-config-edit.test.ts` 覆盖行编辑/新增保留 BOM/CRLF/引号/未涉及行、敏感列留空保留、哈希冲突、校验失败不改文件、未纳入账号列出/adopt/拒绝路径及日志不泄露凭据；`pnpm openapi:generate` 更新快照，契约测试与错误码表通过。
- 隔离实例端到端（临时 `DD_DATA_DIR`/`DD_ACCOUNTS_DIR` 与真实数据副本，端口 8796；未修改真实配置目录，`namesilo.csv` 恢复原 2 行）：
  - 账号页无“添加账号”按钮、无“模式”列，筛选面板无权限模式字段；行内编辑打开同步弹窗并定位“未纳入 CSV”标签与“写入 CSV”按钮。
  - “写入 CSV”确认后追加到临时 `namesilo.csv`（3 行），预览显示原账号行与手动账号行均为“未变化”；编辑行视图密码列为空且留空保存保留原凭据，新增行写回 CSV（4 行）后未提前落入本地账号；非法新增行（缺少 `api_key`）就地显示“缺少 api_key。”并保留输入、文件不变；应用配置变更后新账号 `origin=config/status=unknown/domainCount=0`，改名账号保留原 ID。
  - 表格量测（1280 视口）：未纳入账号表无选择列、操作列 96px；CSV 预览表操作列 128px 可容纳“编辑 + 导入/状态”；各表默认与最小列宽下表头文案与列宽把手重叠为 0、单元格内容无越界、粘性操作列背景不透明、无页面横向溢出；CSV 表列宽键盘 +8px 仅目标列变化且填充列吸收 -8px，Enter 恢复默认。删除一行模拟待移除账号后，待移除表选择列/批量移除可用且最小列宽量测通过。
  - 浏览器控制台无未预期错误（仅故意触发的 422 校验请求），页面无未捕获异常；服务端日志不含测试凭据（`verify-key-123`/`manual-secret-key`/`p@ss`/`key-new` 均未出现）。
  - 截图证据：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-verify-20261221/shots/`（`unmanaged-1280.png`、`config-sync-table-1280.png`、`config-sync-importable-1280.png`、`edit-row-1280.png`、`removed-accounts-1280.png`、`accounts-1600.png`）。
- 实际入口：`node scripts/ops.mjs restart --force` 重启默认 `http://127.0.0.1:8765/` 后健康接口 `status=ok`、`database=ok`、`buildChanged=false`、`webBuildId=mxwrmjwu-3fwv2y6q`；登录页返回 200 且加载新构建静态资源，无控制台错误。当前实例为局域网密码模式，登录态下的真实账号页走查待用户验收时完成。
