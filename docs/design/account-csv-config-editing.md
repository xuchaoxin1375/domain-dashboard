# 账号 CSV 配置编辑与移除读写模式设计

- 状态：Accepted（2026-12-21 用户确认并已实现；自动化与隔离实例验证完成，实际入口登录态走查待用户验收，追踪见 SPEC-0024）
- 日期：2026-12-21
- 关联：[SPEC-0024：账号 CSV 配置编辑与移除读写模式](../specs/0024-account-csv-config-editing.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[ADR-0005](../adr/0005-account-csv-source-and-no-mode.md)、[API 契约](api-contract.md)、[前端表格设计与开发规范](frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 账号页存在两套配置入口：手动“添加账号/编辑账号”弹窗（写入 `origin=manual`，要求测试通过，保存时服务端再次测试并同步执行完整域名同步）与“同步账号配置”弹窗（读取配置目录 CSV，账号真源，导入不测试、不同步）。手动账号不会落入 CSV，导致配置与本地账号漂移。
- 2026-12-21 11:33（本地时间）日志核对：`POST /api/v1/accounts/test-connection` 返回 `200`（913ms），随后 `POST /api/v1/accounts` 返回 `201` 但耗时 77,208ms；没有保存失败或 4xx/5xx 错误日志。原因是保存接口在返回前同步执行了 NameSilo 全量域名同步（逐域名详情约 1s 间隔），前端“保存中…”长时间无结果；新账号已入库（NameSilo、`origin=manual`）但 `namesilo.csv` 中没有对应行。
- 只读/可写模式当前没有实际区分：本地 34 个账号全部为 `read_write`，却占用账号表列、筛选条件、表单与 NS/DNSSEC 跳过逻辑；用户明确认为该概念没有用途。
- 手动添加账号强制“先测试连接成功才能保存”，服务端创建/编辑凭据时又测试一次；连接测试暂时失败（如 Wix 403、网络抖动）时无法保存配置。

## 目标

- 账号配置统一由配置目录 CSV 管理：移除“添加账号”按钮和独立的新增/编辑弹窗，在“同步账号配置”弹窗内开放编辑现有 CSV 行与新增配置行。
- 编辑/新增行只写回 CSV 并重新读取预览，不测试连接、不同步域名；用户在弹窗内点击“应用配置变更/导入”后才更新本地账号。
- 账号页行内“编辑”按钮打开“同步账号配置”弹窗并定位到该账号对应的 CSV 行；配置来源账号已不在 CSV 时定位“待移除账号”，未纳入 CSV 的手动账号定位“未纳入 CSV”标签页。
- 对已存在的本地手动 live 账号，在“同步账号配置”弹窗提供“写入 CSV”确认操作：按对应注册商 CSV 表头追加一行并转为配置来源；凭据不明文回传前端或写入日志。
- 彻底移除只读/可写模式：删除共享契约、账号页列/筛选/表单、CSV `mode` 解析、NS/DNSSEC 只读跳过与风险码；旧数据一律按可写处理。
- 连接测试保留为账号页行内可选诊断动作（`POST /api/v1/accounts/:id/test`），不阻塞任何配置保存或导入。

## 非目标

- 不在界面创建或删除 CSV 文件本身；新增行只追加到已有可解析 CSV 文件。未纳入账号的注册商没有对应 CSV 文件或存在多个候选文件时给出可读错误，不改动文件或本地账号。
- 不保留手动新增账号、Mock 创建入口或独立编辑弹窗；现有 Mock/手动数据保留展示与移除能力。
- 不自动应用 CSV 编辑结果、不自动测试连接、不自动同步域名、不监听文件变化。
- 不改注册商适配器 API、同步任务、域名/NS/DNSSEC 写入流程（只移除账号 mode 相关分支）、导出格式与其他表格。
- 不删除 SQLite `provider_accounts.mode` 列（保留为遗留列，统一写入 `read_write` 并不再读取）；不做跨文件事务或并发合并。
- 不写回 Mock 账号；不处理 CSV 行之间的重复标签冲突（保存后由预览标记 `conflict`，用户继续编辑修正）。

## 关键决策

### CSV 为唯一账号配置源

- 账号页移除“添加账号”按钮、空态“添加账号”按钮与新增/编辑弹窗；页头保留“同步账号配置”，空态主按钮改为打开“同步账号配置”。
- 账号页行操作保留：同步、测试连接、账单（适用时）、编辑图标、移除图标。编辑图标不再打开本地编辑弹窗，而是以 `focusAccountId` 打开同步弹窗并定位。
- 移除 `POST /api/v1/accounts`、`POST /api/v1/accounts/test-connection` 与 `PATCH /api/v1/accounts/:id`；单账号全量刷新跳过切换改用既有 `POST /api/v1/accounts/sync-paused`（`accountIds: [id]`）。保留 `POST /api/v1/accounts/:id/test`、`POST /api/v1/accounts/:id/sync` 与移除接口。
- 预览/导入继续复用既有 `GET /api/v1/import/accounts`、`POST /api/v1/import/accounts/apply` 与全新导入 `POST /api/v1/import/accounts/reset`。

### 同步账号配置弹窗编辑与新增行

- 弹窗在文件标签页提供“编辑”行操作（所有可解析行可用）与工具栏“新增配置行”按钮；两者在**同一弹窗内**切换到编辑视图，不叠加第二个弹窗。编辑视图标题为“编辑配置行”/“新增配置行”，底部为“取消/保存到 CSV”。
- 编辑视图按当前 CSV 文件的原始表头渲染字段，直接编辑原始列值：
  - 非敏感列预填预览中的当前值（可修改或清空）。
  - 凭据等敏感列（沿用服务端列名识别规则）显示为密码输入，永远不回填原值；占位提示“留空保持原值”；编辑已有行时留空表示保留该列原值，填写则替换；新增行时按输入值写入。
  - 每个列都有可见标签、可用 `aria-describedby` 关联字段帮助；保存中禁用并防重入，错误在编辑视图内就地展示并保留已填值。
- 保存到 CSV 的请求由服务端再次校验并原子写回：
  - `file` 仅允许目录内 basename，禁止路径穿越；只接受当前配置目录下已存在且可解析的 `*.csv`。
  - `fileHash` 必须与当前磁盘文件内容一致，否则返回 `409 CONFIG_CHANGED`，不写文件。
  - `values` 长度必须等于表头列数；全空行、无法识别注册商、缺少或非法凭据/endpoint、Wix 清单非法等返回 `422 VALIDATION_ERROR` 或 `400 CREDENTIALS_REQUIRED`；不写文件。
  - 编辑已有行时 `row` 必须是已存在数据行；敏感列传入空字符串时服务端保留原 CSV 字段值。
  - 新增行追加到文件末尾；不修改表头、其他行、BOM 与既有换行风格。
  - 写入采用同目录临时文件 + 重新校验原文哈希后的原子替换；失败清理临时文件并返回 `500 CONFIG_WRITE_FAILED`，原文件不变。
- 保存成功后返回最新 `AccountImportList`；弹窗刷新预览并切回该文件标签页，高亮/定位保存的行（新增行为末尾新行），提示“已写入 CSV，尚未应用到本地账号”，由用户继续点击“应用配置变更/导入”更新本地账号。CSV 文件哈希变化后旧选择/行状态自动失效。
- 保存不调用注册商、不测试连接、不同步域名；账号页“测试连接”仍是可选动作。

### 从同步弹窗写入未纳入账号

- `GET /api/v1/import/accounts` 增加 `unmanagedAccounts`（`kind=live` 且 `origin=manual` 的本地账号），字段与待移除候选一致的展示信息：账号 ID、标签、注册商、状态、`accountBlocked`、本地域名缓存数、上次同步时间；不含凭据。
- 弹窗新增“未纳入 CSV（N）”标签页，复用待移除账号表的共享表格与列宽协议（无选择列/批量操作），每行提供“写入 CSV”操作。点击后在同一弹窗内切换到确认视图，说明将把凭据明文写入对应 CSV 并转为配置来源；确认期间防重入。
- `POST /api/v1/import/accounts/adopt`（请求 `{ accountId }`）：
  - 仅允许 `kind=live` 且 `origin=manual`；其他返回 `422 INVALID_ACCOUNT`。
  - 在配置目录中按注册商解析唯一可解析 CSV 文件（文件名/单注册商解析结果匹配）；没有或多个候选返回 `409`/`422 CONFIG_UNVERIFIED` 风格可读错误，不写文件、不改数据库。
  - 按文件表头列名映射凭据与标签生成新行（新行能通过现有 `credentialsFor` 与标签解析校验，且解析出的标签等于本地账号标签）；无法表达（例如缺少必要列、OpenProvider token 账号在无 token 列的文件、标签列缺失且账号列与标签不一致）时返回可读错误，不改任何数据。
  - 追加行使用与行编辑相同的 CSV 序列化与原子写入规则；写入成功后仅把本地账号 `origin` 更新为 `config`（保留 ID、凭据密文、域名缓存、状态与同步时间），返回最新 `AccountImportList`。若数据库更新失败，尝试恢复原 CSV 文本并返回错误。
  - 服务端日志只记录账号 ID、注册商、文件名与行号，不记录凭据或行值。
- `localSummary.manualAccounts` 与全新导入确认文案中的“手动添加”统一改称“未纳入 CSV”；全新导入仍按既有语义清空全部本地账号与域名缓存并按配置重建。

### 彻底移除只读/可写模式

- 共享契约：
  - 删除 `ACCOUNT_MODES`、`AccountMode`；`AccountSummary`、域名列表/详情的 `accountMode`、导入行 `mode`、待移除/未纳入候选 `mode` 全部移除。
  - 删除 `accountCreateSchema`、`accountCreate` `accountUpdateSchema`、`accountConnectionTestSchema` 及相关类型；保留 `accountTestRequestSchema`/`accountTestResultSchema`。
  - `accountImportListSchema` 增加 `unmanagedAccounts`（候选 schema 不含 `mode`）；`accountImportFileSchema` 增加 `fileHash`。
  - 新增 `accountImportRowCreateRequestSchema`、`accountImportRowUpdateRequestSchema`、`accountImportAdoptRequestSchema`，响应复用 `accountImportListSchema`。
- 服务端：
  - 账号摘要、导入预览、移除候选与域名查询不再读取或返回 mode；CSV 解析忽略 `mode` 列（兼容旧文件），导入行始终按可写处理；`unchanged` 比较不再包含 mode；改名识别不再保留/比较 mode。
  - NS 预览/执行、DNSSEC 关闭、域名详情 `canDisable` 不再有只读阻断；`READ_ONLY_ACCOUNT` 风险码不再产生，相关前后端映射移除（历史操作记录中已存的文本按未知/原样保留）。
  - `provider_accounts.mode` 作为遗留列保留：新增迁移 `0008_account_mode_writable.sql` 将非 `read_write` 行统一更新为 `read_write`；所有新插入显式写入 `read_write`；查询不读取该列。`ProviderContext` 移除 `mode`。
- 前端：
  - 移除账号表“模式”列、账号筛选项/URL `mode`/chips、排序与模式徽标；移除 `ACCOUNT_MODE_FILTER_*`、`import-labels` 中 mode 文案。
  - 域名页/详情抽屉/NS 向导/域名清单粘贴弹窗/概览账号健康中的只读提示、跳过计数与“只读阻断”统计移除；`accountMode` 字段不再使用。
  - 删除账号新增/编辑弹窗、`AccountForm`、`testConnection` 预保存测试调用、`useCreateAccount` 与 `useUpdateAccount`；单行全量刷新跳过切换复用 `useSetAccountsSyncPaused`。
  - 页脚与说明文案改为“凭据只保存在本地密文与配置目录 CSV；账号配置变更在同步账号配置弹窗完成”。

### 账号页编辑入口跳转定位

- 账号页行内编辑按钮调用 `openImportForAccount(account.id)` 打开“同步账号配置”弹窗并把 `focusAccountId` 传入。
- 弹窗加载 `AccountImportList` 后按以下顺序定位一次：
  - 已在 `files[].rows` 中匹配 `existingAccountId === focusAccountId`：切到对应文件标签、滚动到该数据行并把焦点放到该行“编辑”按钮。
  - 在 `removedAccounts` 中：切到“待移除账号”标签并聚焦该行移除按钮。
  - 在 `unmanagedAccounts` 中：切到“未纳入 CSV”标签并聚焦“写入 CSV”按钮。
  - 未匹配（账号刚被移除等）：保持默认文件标签，不阻塞打开。
- 定位只在打开时执行一次，不因后续刷新反复抢焦点；关闭重开重置。

### API 与契约调整

| 方法与路径 | 变化 | 说明 |
| --- | --- | --- |
| `POST /api/v1/accounts` | 移除 | 不再支持手动创建 live/Mock 账号 |
| `POST /api/v1/accounts/test-connection` | 移除 | 预保存凭据探测随添加弹窗移除；保留 `POST /accounts/:id/test` |
| `PATCH /api/v1/accounts/:id` | 移除 | 标签/凭据/mode 编辑不再走此接口；单账号跳过切换改用 `POST /accounts/sync-paused` |
| `POST /api/v1/import/accounts/rows` | 新增 | 追加 CSV 配置行；请求 `{ file, fileHash, values }`，返回最新 `AccountImportList`（`201` 或 `200`） |
| `PATCH /api/v1/import/accounts/rows` | 新增 | 编辑 CSV 配置行；请求 `{ file, fileHash, row, values }`，返回最新 `AccountImportList` |
| `POST /api/v1/import/accounts/adopt` | 新增 | 将未纳入 CSV 的手动 live 账号写入对应 CSV；请求 `{ accountId }`，返回最新 `AccountImportList` |
| `GET /api/v1/import/accounts` | 扩展 | 文件项增加 `fileHash`；响应增加 `unmanagedAccounts`；行/候选移除 `mode` |

- 所有新接口沿用现有认证、会话、CSRF 与 `Cache-Control: no-store`；错误沿用 `VALIDATION_ERROR`、`CREDENTIALS_REQUIRED`、`CONFIG_NOT_FOUND`、`CONFIG_INVALID`、`CONFIG_CHANGED`、`CONFIG_WRITE_FAILED`、`NOT_FOUND`、`INVALID_ACCOUNT`，不新增错误码。
- `docs/design/openapi.json` 通过 `pnpm openapi:generate` 更新，`pnpm check` 校验契约快照与错误码表；`docs/design/api-contract.md` 同步端点与请求响应说明。

### 机制图

CSV 行编辑/新增与后续应用：

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant D as 同步账号配置弹窗
    participant API as Fastify API
    participant CSV as domain_accounts/*.csv
    participant DB as SQLite

    U->>D: 点击行“编辑”或“新增配置行”
    D->>D: 按原 CSV 表头切换编辑视图（敏感列留空不回填）
    U->>D: 修改/填写字段并点击“保存到 CSV”
    D->>API: POST/PATCH /api/v1/import/accounts/rows
    API->>CSV: 校验路径/哈希/行概览与凭据规则
    alt 校验失败或文件已变化
        API-->>D: 4xx 错误（CONFIG_CHANGED / VALIDATION_ERROR）
        D->>U: 编辑视图内显示错误并保留输入
    else 校验通过
        API->>CSV: 保留格式原子写回目标行/追加行
        API->>API: 重新解析目录构建 AccountImportList
        API-->>D: 最新预览（行/文件哈希已更新）
        D->>U: 返回文件标签并定位保存行，提示尚未应用
        U->>D: 点击“应用配置变更/导入”并确认
        D->>API: POST /api/v1/import/accounts/apply
        API->>DB: 新建/更新本地账号（不测试、不同步）
        API-->>D: 账号结果
    end
```

未纳入 CSV 的手动账号写入 CSV：

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant D as 同步账号配置弹窗
    participant API as Fastify API
    participant CSV as 对应注册商 CSV
    participant DB as SQLite

    U->>D: 打开“未纳入 CSV”标签并点击“写入 CSV”
    D->>U: 同弹窗确认视图（明文写入 CSV、转为配置来源）
    U->>D: 确认
    D->>API: POST /api/v1/import/accounts/adopt { accountId }
    API->>DB: 读取 manual live 账号并解密凭据（仅服务端内存）
    API->>CSV: 定位唯一可解析文件，按表头映射并校验新行
    alt 不满足条件
        API-->>D: 可读错误，不修改文件与数据库
    else 通过
        API->>CSV: 保留格式原子追加行
        API->>DB: origin 更新为 config（保留 ID/域名/状态）
        API-->>D: 最新 AccountImportList
        D->>U: 行显示“未变化”，关闭确认视图并提示已纳入配置
    end
```

## 复用与表格门禁

| 复用项 | 参考实现 | 本设计用法与差异 |
| --- | --- | --- |
| CSV 原始预览表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `ImportRawTable`、`csvColumns` | 继续使用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`、`useColumnWidths("account-import-dialog:${file.name}")`、`.th-label`、`.import-cell-text`；操作列由单按钮扩展为“编辑 + 导入/状态”，按最终表头与按钮文案重新量测并调整固定操作列宽，不新增表格样式 |
| 弹窗账号子表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `RemovedAccountsTable`、`REMOVED_ACCOUNT_COLUMNS` | 抽出/泛化为配置同步账号表，复用选择列（待移除 tab 保留 44px 粘左 `.col-check` 与批量移除；未纳入 tab 隐藏选择列和批量按钮）、`.col-actions` 粘右操作列、`.account-name-copy`、`AccountStatusBadge`、`ProviderBadge`、同一列宽与填充列协议；不新增 `.xxx-table` CSS 或私有列宽 |
| 弹窗编辑/确认视图 | 现有 `Dialog`、`.import-body`、`.remove-confirm-view`、`.remove-body`、`.remove-account-list`、`.form-grid`、`.field`、`.inline-error` | 行编辑视图与确认视图都在原 `Dialog` 内切换，不叠弹窗；编辑表单复用现有字段/帮助/错误样式，危险/写入确认复用 `.remove-body` 与 `.remove-account-list` |
| 锚定气泡/筛选 | 现有 `FilterPanel`、`AnchoredPopover` | 账号筛选面板只移除“权限模式”字段；其余字段、草稿/应用、URL 与 chips 行为不变 |
| 主账号表 | [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、`ACCOUNT_TABLE_COLUMNS` | 删除 `mode` 列与对应排序/筛选；保留其余列、选择列、批量条、列宽与列顺序持久化；操作列编辑按钮行为改为打开同步弹窗定位 |

验收按 [前端表格设计与开发规范](frontend-table-design.md) 执行：在 1280 与更宽视口实际量测默认/最小列宽下表头文案与列宽把手重叠为 0、所有单元格子元素不越过边界、粘性列背景不透明；键盘/拖动只改目标列并持久化；缺口或未执行项明确记录。

## 失败与回滚

- CSV 校验失败、文件哈希变化或写入失败都不修改原文件、不应用配置；编辑视图保留输入并显示可行动错误；`CONFIG_CHANGED` 时提示取消后重新读取最新配置再编辑。
- 行新增/编辑为单文件单次原子替换；不产生备份副本（避免凭据扩散）。
- 写入未纳入账号时先写 CSV 再更新数据库 `origin`；数据库更新失败时尝试用原文恢复 CSV，恢复失败则在日志记录账号、文件与错误，不记录凭据；用户可重新读取预览核对。
- 移除模式不删除 SQLite 列，迁移只做 `UPDATE mode='read_write'`；回滚代码时旧列仍在、历史数据可读。CSV 中已有 `mode` 列保留为原始文本但不再参与解析与校验。
- 功能整体可回滚到旧代码：CSV 中新增/编辑的行仍可被旧解析器读取（若旧代码存在，`mode` 缺失按默认可写）；新增接口与移除接口均为增量或旧前端不再调用，回滚不需要数据库结构变更。

## 验证计划

- 共享包测试：账号/域名/导入 schema 移除 `mode`/`accountMode`、导入行请求校验、`unmanagedAccounts`/`fileHash` 字段、移除创建/更新/预测试 schema 后的契约测试。
- 服务端单元/集成测试：
  - CSV 行序列化器：保留 BOM、CRLF/LF、引号、未涉及行、表头；替换单行保留原行尾；追加行保留结尾风格；哈希冲突返回 `CONFIG_CHANGED`。
  - 行编辑/新增接口：敏感列留空保留原值、非敏感列可清空、列数不符/全空/缺少凭据/非法 endpoint/Wix 清单非法拒绝且文件不变；成功返回最新预览且不调用注册商 fetch；不测试不同步。
  - 未纳入账号列表与 adopt：手动 live 账号出现、写入后 `origin=config` 且预览行为 `unchanged`；Mock 与配置来源不在列表；无/多候选文件、缺列、OpenProvider token 不可表达等拒绝路径不改文件与数据库；日志不含凭据。
  - 模式移除：账号摘要/域名列表无 `mode`/`accountMode`；CSV `mode=read_only` 仍按可写；NS 预览/执行与 DNSSEC 不再有只读阻断或 `READ_ONLY_ACCOUNT`；`POST/PATCH /accounts` 与 `/accounts/test-connection` 已移除；单账号跳过切换走 `sync-paused`。
  - `pnpm openapi:generate` 更新快照，`pnpm check` 覆盖契约。
- 前端：`pnpm check`、`pnpm build`（含首屏预算）；账号筛选/表格测试移除 mode；导入弹窗组件逻辑（编辑视图、敏感列留空、定位、未纳入确认、错误保留输入）。
- 实际入口走查：在实际入口（`http://127.0.0.1:8765/`）重启加载最新构建，1280 与更宽视口检查账号页无“添加账号”/无模式列、行编辑打开同步弹窗并定位当前手动 NameSilo 账号到“未纳入 CSV”标签、新标签/表格列宽与内容边界、行编辑/新增视图布局与焦点；真实目录写操作在隔离实例（临时 `DD_DATA_DIR` 与临时 CSV 目录）验证保存/应用/写入 CSV 全链路，避免未经确认修改真实配置；服务端日志与控制台无错误、无凭据输出。完成后按用户验收确认是否在真实入口执行写入。
- 文档同步：`README.md`、`DESIGN.md`、[账号配置同步与移除账号设计](account-config-sync.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[ADR-0004](../adr/0004-default-writable-accounts.md)（标记被取代）、[API 契约](api-contract.md)、表格规范/组件 README 如涉及共享能力变化。

## 验证结果

- 自动化：`pnpm check` 通过（shared、server、desktop、web、ops、windows、electron 脚本测试与 Biome 检查）；`pnpm build` 通过，首屏入口预算 `368.70 kB` minified / `113.52 kB` gzip（预算 400/130 kB）。新增 `apps/server/test/account-config-edit.test.ts` 覆盖行编辑/新增保留 BOM/CRLF/引号/未涉及行、敏感列留空保留、哈希冲突、校验失败不改文件、未纳入账号列出/adopt/拒绝路径及日志不泄露凭据；`pnpm openapi:generate` 更新快照，契约测试与错误码表通过。
- 隔离实例端到端（临时 `DD_DATA_DIR`/`DD_ACCOUNTS_DIR` 与真实数据副本，端口 8796；未修改真实配置目录，`namesilo.csv` 恢复原 2 行）：
  - 账号页无“添加账号”按钮、无“模式”列，筛选面板无权限模式字段；行内编辑打开同步弹窗并定位“未纳入 CSV”标签与“写入 CSV”按钮。
  - “写入 CSV”确认后追加到临时 `namesilo.csv`（3 行），预览显示原账号行与手动账号行均为“未变化”；编辑行视图密码列为空且留空保存保留原凭据，新增行写回 CSV（4 行）后未提前落入本地账号；非法新增行（缺少 `api_key`）就地显示“缺少 api_key。”并保留输入、文件不变；应用配置变更后新账号 `origin=config/status=unknown/domainCount=0`，改名账号保留原 ID。
  - 表格量测（1280 视口）：未纳入账号表无选择列、操作列 96px；CSV 预览表操作列 128px 可容纳“编辑 + 导入/状态”；各表默认与最小列宽下表头文案与列宽把手重叠为 0、单元格内容无越界、粘性操作列背景不透明、无页面横向溢出；CSV 表列宽键盘 +8px 仅目标列变化且填充列吸收 -8px，Enter 恢复默认。删除一行模拟待移除账号后，待移除表选择列/批量移除可用且最小列宽量测通过。
  - 浏览器控制台无未预期错误（仅故意触发的 422 校验请求），页面无未捕获异常；服务端日志不含测试凭据（`verify-key-123`/`manual-secret-key`/`p@ss`/`key-new` 均未出现）。
  - 截图证据：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-verify-20261221/shots/`（`unmanaged-1280.png`、`config-sync-table-1280.png`、`config-sync-importable-1280.png`、`edit-row-1280.png`、`removed-accounts-1280.png`、`accounts-1600.png`）。
- 实际入口：`node scripts/ops.mjs restart --force` 重启默认 `http://127.0.0.1:8765/` 后健康接口 `status=ok`、`database=ok`、`buildChanged=false`、`webBuildId=mxwrmjwu-3fwv2y6q`；登录页返回 200 且加载新构建静态资源，无控制台错误。当前实例为局域网密码模式，登录态下的真实账号页走查待用户验收时完成。
