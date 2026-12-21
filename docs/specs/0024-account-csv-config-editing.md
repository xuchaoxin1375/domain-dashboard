## SPEC-0024 账号 CSV 配置编辑与移除读写模式

- 状态：Accepted(2026-12-21 用户确认四项边界并确认规格；代码与自动化/隔离实例验证完成，任务 IMPLEMENTED，实际入口登录态走查待用户验收)
- 日期：2026-12-21
- 关联：[账号 CSV 配置编辑与移除读写模式设计](../design/account-csv-config-editing.md)、[账号配置移除未纳入 CSV 与行保存直接导入设计](../design/account-config-direct-import.md)、[账号配置同步与移除账号设计](../design/account-config-sync.md)、[账号目录导入与批量同步](../design/account-directory-import.md)、[ADR-0005](../adr/0005-account-csv-source-and-no-mode.md)、[SPEC-0027](0027-account-config-direct-import.md)

> 2026-12-21 更新：本规格中“未纳入 CSV”标签页、adopt 接口、`origin`/`unmanagedAccounts`/`manualAccounts` 分支与“行保存只写 CSV 再应用”的行为已由 [SPEC-0027](0027-account-config-direct-import.md) 取代；保留只读/可写模式移除与 CSV 行编辑/写回格式等仍有效约束。以下为 SPEC-0024 当时记录。

### 目标与用户结果

- 目标：把账号配置统一到配置目录 CSV；移除独立添加/编辑账号弹窗与“保存前必须测试通过 + 同步执行初始同步”的耦合；在“账号配置”弹窗内直接编辑/新增 CSV 行并写回配置；彻底移除没有实际用途的只读/可写模式。
- 用户/角色：在本地单用户控制台维护多家注册商账号配置的用户；通过 CSV 与同步弹窗管理账号配置，再按需在账号页测试连接或同步域名。
- 成功结果：
  - 账号页不再有“添加账号”按钮与独立新增/编辑弹窗；行内编辑跳转到账号配置弹窗并定位该账号的 CSV 行。
  - 同步弹窗可以编辑现有 CSV 行和新增配置行，保存只写 CSV 并刷新预览，不调用注册商 API、不测试、不同步；确认后由“应用配置变更/导入”更新本地账号。
  - 账号配置中不再出现只读/可写字段、列、筛选项、徽标、CSV mode 含义与只读写入阻断。
  - 已存在但未纳入 CSV 的手动 live 账号可在弹窗内“写入 CSV”，写入后转为配置来源且本地账号与域名缓存保留。
  - 之前手动添加但不在 CSV 的 NameSilo 账号会出现在“未纳入 CSV”标签页，等待用户确认写入或移除。

### 范围

- 包含：共享 schema/类型、服务端账号与导入路由及 CSV 写回、账号/域名模式移除、账号页与账号配置弹窗、域名页/详情/NS 向导/域名清单弹窗/概览中的模式展示与阻断移除、OpenAPI 快照、相关文档与测试。
- 不包含：创建或删除 CSV 文件、新增行跨文件迁移、自动应用 CSV 编辑、自动测试/同步、Mock 创建入口、注册商适配器 API 与同步任务改动、其他表格/导出/WHOIS 功能改动。
- 支持范围：现有浏览器控制台（Windows/macOS/Linux 同一前端）与 Electron 共用页面；支持当前六家注册商的现有 CSV 表头；不要求新增注册商。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - CSV 配置目录是唯一账号配置源；行编辑/新增成功后返回最新 `AccountImportList`，本地账号仅在用户确认“应用配置变更/导入”后变化；行保存不调用注册商、不测试、不同步。
  - CSV 写回保留 BOM、表头、未涉及行、原有换行风格与引号内容；敏感列在编辑已有行时留空保留原值；文件哈希在写入前复核。
  - 凭据明文不出现在响应（预览继续掩码）、日志或错误消息中；未纳入账号 adopt 仅在服务端内存中解密凭据并写入用户配置目录 CSV。
  - 只读/可写模式不再存在于共享契约、返回数据、界面、CSV 解析语义和 NS/DNSSEC 可写判断中；`provider_accounts.mode` 作为遗留列不暴露、不读取，所有账号按可写处理。
  - 待移除账号推断、配置同步、统一应用与全新导入的既有行为保持不变（移除 mode 字段与“手动添加”文案更新除外）。
- 错误与恢复：
  - 行保存校验失败、文件变化（`CONFIG_CHANGED`）或写入失败不改文件与本地数据；编辑视图保留输入并显示可行动错误。
  - 未纳入账号写入在无/多候选文件、缺列或无法表达凭据时拒绝且不修改文件/数据库；数据库更新失败时尝试恢复原 CSV。
  - 移除旧账号创建/编辑/预测试接口与前端入口；单账号跳过切换改用 `POST /api/v1/accounts/sync-paused`。
- 质量目标：编辑/新增行保存为一次文件 I/O（不含重新解析目录与返回列表），在本地小目录（≤50 行）下即时完成；`pnpm check`、`pnpm build` 与首屏预算通过；表格改动在 1280 及更宽视口按 [前端表格设计与开发规范](../design/frontend-table-design.md) 量测。
- 正确结果依据：2026-12-21 用户确认的四项边界（彻底移除只读/可写、先写 CSV 再应用、行内编辑跳同步弹窗、现有手动账号弹窗内写入 CSV）；2026-12-21 服务端日志核对（`POST /accounts` 201 耗时 77,208ms，账号未入 CSV）；现有 `account-directory-import.md` / `account-config-sync.md` 的 CSV 规则。

### 验收条件

- AC-01 [MUST] Given 用户位于账号页，When 查看页头、空态与账号行操作，Then 不存在“添加账号”按钮和独立新增/编辑弹窗；页头与空态入口打开“账号配置”；行内编辑按钮打开同步弹窗并定位该账号对应 CSV 行、待移除账号或未纳入 CSV 标签；同步、测试连接、账单、移除等既有行操作保持可用。
- AC-02 [MUST] Given 系统返回账号、域名或导入数据，When 查看共享契约、账号表、筛选面板、域名页/详情/NS 向导/域名清单弹窗与概览，Then 不存在 `mode`/`accountMode` 字段、只读/可写列、筛选项、徽标或只读跳过/阻断文案；CSV 中显式 `read_only` 不产生只读行为；NS/DNSSEC 对所有账号按可写处理；历史只读数据按可写。
- AC-03 [MUST] Given 同步弹窗打开一个可解析 CSV 文件，When 用户点击某行“编辑”，修改非敏感列或填写敏感列（留空保持原值），点击“保存到 CSV”，Then 服务端校验路径/哈希/字段后原子替换该数据行，保留表头、BOM、其他行、换行与引号；敏感列留空保留原字段；响应返回最新 `AccountImportList` 并切回该文件；未调用注册商、未测试、不同步、未修改本地账号；提示需要再应用配置变更。
- AC-04 [MUST] Given 同步弹窗打开一个可解析 CSV 文件，When 用户点击“新增配置行”并按表头填写有效值保存，Then 服务端在文件末尾追加一行并保持既有换行风格，返回最新预览；新行按解析规则显示为 `create`/`conflict`/`missing` 等适宜动作；未测试、未同步、未修改本地账号。
- AC-05 [MUST] Given 行编辑或新增输入不合法（全空、列数不符、缺少凭据/非法 endpoint/非法 Wix 清单等）、文件在预览后被修改或写入失败，When 用户保存，Then 返回可读 4xx/5xx 错误且原 CSV 与本地账号不变；编辑视图保留已填值并显示错误；`CONFIG_CHANGED` 提示重新读取；日志与响应不包含凭据明文。
- AC-06 [MUST] Given 本地存在未纳入 CSV 的手动 live 账号，When 打开同步弹窗，Then “未纳入 CSV”标签页列出该账号（标签、注册商、状态、本地域名缓存、上次同步）并提供“写入 CSV”；确认后服务端按对应注册商 CSV 表头映射追加行、把账号 `origin` 转为 `config` 且保留账号 ID/域名缓存/状态/同步时间，返回最新列表并显示为已匹配/未变化；无/多候选文件、缺列或无法表达凭据时拒绝且不修改文件与数据库；Mock 与配置来源账号不出现在该列表；日志不记录凭据。
- AC-07 [MUST] Given 配置同步/待移除/统一应用/全新导入流程，When 执行既有操作，Then 待移除账号推断、导入/更新/改名与保留本地域名缓存、统一应用顺序与阻塞、全新导入清空重建等行为保持既有结果；导入预览与确认视图不再展示或要求 mode 字段，“手动添加”文案改为“未纳入 CSV”。
- AC-08 [MUST] Given API 客户端与契约检查，When 调用账号与导入接口，Then `POST /api/v1/accounts`、`POST /api/v1/accounts/test-connection` 与 `PATCH /api/v1/accounts/:id` 不存在；保留 `POST /api/v1/accounts/:id/test`、`sync`、`remove` 与 `POST /api/v1/accounts/sync-paused`；新增 `POST/PATCH /api/v1/import/accounts/rows` 与 `POST /api/v1/import/accounts/adopt`；`GET /api/v1/import/accounts` 返回 `fileHash` 与 `unmanagedAccounts`；错误码不新增未登记项；`pnpm openapi:generate` 快照与契约测试一致。
- AC-09 [MUST] Given 仓库交付门禁与界面改动，When 运行 `pnpm check`、`pnpm build` 并在实际入口走查，Then 全部通过并满足首屏预算；1280 及更宽视口下同步弹窗表格与编辑视图无溢出，默认/最小列宽下表头文案与列宽把手重叠为 0、单元格内容不越界、粘性列背景不透明；隔离实例验证行编辑/新增/应用/写入 CSV 全链路成功且真实数据未被未授权修改（仅只读走查真实入口）；浏览器控制台与服务端日志无错误、无凭据输出；相关文档与 ADR 已同步更新。

### 风险与恢复边界

- 影响面：`packages/shared` 账号/域名/导入 schema；`apps/server` 账号路由、迁移、导入解析/写回、NS/DNSSEC/域名查询；`apps/web` 账号页、账号配置弹窗、域名页/详情/向导/概览及相关表格；API 文档与多份设计文档；现有测试夹具。
- 风险等级：L2（涉及配置目录文件写入、账号配置真源与跨模块字段移除，但无外部注册商写操作、无破坏性表结构变更；CSV 写入按哈希校验与原子替换）。
- 恢复边界：数据库仅新增 `0008` 数据规范化迁移（UPDATE mode），回滚代码不改结构与既有数据；CSV 编辑/追加无自动备份，写入前校验并原子替换，用户可通过配置目录备份或手动恢复；未纳入账号转换仅更改 `origin`，凭据与域名缓存保留，可重新通过 CSV 或移除流程处理。

### 设计说明

见 [账号 CSV 配置编辑与移除读写模式设计](../design/account-csv-config-editing.md)，包含目标/非目标、关键决策、机制图、API 契约、复用与表格门禁、失败与回滚及验证计划。

参考实现与复用清单：

- 参考实现：`apps/web/src/components/AccountImportDialog.tsx` 的 `ImportRawTable`、`RemovedAccountsTable` 与确认视图；`apps/web/src/pages/AccountsPage.tsx` 的账号表/筛选/批量条/移除弹窗；`apps/web/src/lib/table-prefs.ts` 的 `ACCOUNT_TABLE_COLUMNS`/`REMOVED_ACCOUNT_COLUMNS`。
- 复用共享原语：`.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`、`useColumnWidths`、`csvColumns`、`.th-label`、`.col-check`/`.col-actions` 粘性列、`.account-name-copy`、`.import-cell-text`、`AccountStatusBadge`、`ProviderBadge`、`Dialog`、`FilterPanel`/`AnchoredPopover`、`.import-body`/`.remove-confirm-view`/`.remove-account-list`/`.form-grid`/`.field`/`.inline-error`。
- 与参考实现的差异：CSV 原始表操作列增加“编辑”按钮并重测操作列宽度；待移除账号表泛化以支持未纳入 CSV 标签页（该标签页不显示选择列/批量操作，操作为“写入 CSV”）；编辑视图复用同一 `Dialog` 内切换与表单样式；不新增表格组件、一次性表格 CSS 或私有单元格样式。

### 任务

- T-01：共享契约与账号/域名/导入 API 调整（移除 mode 与旧账号写接口、新增 CSV 行/写入未纳入接口契约）。
  - AC：AC-02、AC-08
  - 依赖：无
  - 范围：`packages/shared/src/status.ts`、`schemas.ts`、`errors.ts` 及相关测试；`apps/server/src/routes/accounts.ts`、`import.ts`；`apps/server/src/accounts/*`、`domains/query.ts`、`nameservers/service.ts`、`dnssec/service.ts`、`providers/types.ts`、`services/seed.ts`、`db/schema.ts`、新增迁移 `0008_account_mode_writable.sql`。
  - 完成：共享/服务端类型与 API 符合 AC-02、AC-08；旧账号写接口移除，单行跳过切换可用；迁移应用无错误。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、契约测试
  - 证据：`pnpm check`（shared/server/web/desktop/scripts 全通过）；`account-config-edit.test.ts`、`api.test.ts` 等 56 个 server 测试文件 408 通过；OpenAPI 快照已更新
  - 状态：IMPLEMENTED
  - 下一步：等待用户验收
  - 阻塞：无
- T-02：CSV 行编辑/新增与未纳入账号写入服务端实现。
  - AC：AC-03、AC-04、AC-05、AC-06
  - 依赖：T-01
  - 范围：`apps/server/src/import/csv.ts`、`account-directory.ts`、`routes/import.ts`、`accounts/live.ts`、`accounts/remove.ts`（复用写回工具）及相关测试。
  - 完成：行编辑/新增接口、`unmanagedAccounts` 与 adopt 接口按 AC 工作；CSV 格式保留、哈希校验、校验错误与日志边界有测试覆盖。
  - 验证：`pnpm --filter @domain-dashboard/server test`、隔离实例 API 冒烟
  - 证据：`pnpm --filter @domain-dashboard/server test` 通过；`apps/server/test/account-config-edit.test.ts` 覆盖 CSV 格式保留、敏感列留空保留、哈希冲突、非法行拒绝、unmanagedAccounts/adopt 与拒绝路径
  - 状态：IMPLEMENTED
  - 下一步：等待用户验收
  - 阻塞：无
- T-03：账号页收口、同步弹窗编辑/新增/未纳入标签与定位。
  - AC：AC-01、AC-03、AC-04、AC-06、AC-07
  - 依赖：T-02
  - 范围：`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/components/AccountImportDialog.tsx`、`apps/web/src/api/client.ts`、`queries.ts`、`lib/import-labels.ts`、`lib/table-prefs.ts`、`styles.css`（无新增表格私有样式）及相关测试。
  - 完成：账号页无添加按钮/编辑弹窗，行内编辑定位同步弹窗；弹窗编辑视图、新增行、未纳入标签与确认视图完整；表格协议与列宽量测通过。
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`
  - 证据：`pnpm check`、`pnpm build` 通过；隔离实例端到端脚本 46 项与补充 5 项全部通过；截图位于 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-verify-20261221/shots/`
  - 状态：IMPLEMENTED
  - 下一步：等待用户验收
  - 阻塞：无
- T-04：模式相关 UI/风险码清理与文档/OpenAPI 同步。
  - AC：AC-02、AC-07、AC-08、AC-09
  - 依赖：T-01、T-03
  - 范围：`apps/web/src/pages/DomainsPage.tsx`、`DashboardPage.tsx`、`NameserverWizardPage.tsx`、`components/DomainDrawer.tsx`、`DomainListPasteDialog.tsx`、`lib/nameserver-batches.ts`、`lib/account-filters.ts`、`packages/shared/src/dnssec.ts`；文档与 `openapi.json`。
  - 完成：全仓无残留 mode/只读展示或阻断；`pnpm openapi:generate` 更新快照；相关设计/README/DESIGN/ADR 更新；`pnpm check`、`pnpm build` 通过。
  - 验证：`pnpm check`、`pnpm build`、实际入口重启走查与隔离实例端到端验证
  - 证据：`pnpm check`、`pnpm build` 通过；实际入口重启后健康 `ok`/`buildChanged=false`/`webBuildId=mxwrmjwu-3fwv2y6q`、登录页 200 无控制台错误；隔离实例全链路 46+5 项通过并已查看 6 张截图，服务端日志无测试凭据；文档与 ADR-0004/0005 已同步
  - 状态：IMPLEMENTED
  - 下一步：在 http://127.0.0.1:8765/ 登录后只读确认账号页无“添加账号”/无“模式”列、行编辑跳同步弹窗，并验收“写入 CSV”手动账号
  - 阻塞：真实入口为局域网密码模式，需用户登录态完成最终界面验收

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认：移除添加按钮、行内编辑跳同步弹窗 | AccountsPage、AccountImportDialog | web 测试与浏览器走查 | 隔离实例 8796 端到端（真实数据副本）通过；截图 `unmanaged-1280.png` | PASS |
| AC-02 | 用户确认：彻底移除只读/可写 | shared schemas/status、server NS/DNSSEC/域名查询、web 页面 | shared/server/web 测试与走查 | `pnpm check` 通过；隔离实例账号页无模式列、筛选无权限模式，CSV `read_only` 被忽略 | PASS |
| AC-03 | 用户确认：先写 CSV 再应用（行编辑） | import routes、CSV 写回、AccountImportDialog 编辑视图 | server 测试与隔离实例走查 | `account-config-edit.test.ts`；端到端编辑行保留原凭据与 CRLF/BOM，保存后未改本地账号 | PASS |
| AC-04 | 用户确认：同步弹窗新增配置行 | import routes、CSV 追加、编辑视图 | server 测试与隔离实例走查 | `account-config-edit.test.ts`；端到端新增行追加 CSV、应用后本地新建 `status=unknown` 账号 | PASS |
| AC-05 | 既有配置错误码与原子写回约定 | import/account-directory、csv.ts、编辑视图 | server 测试与错误路径走查 | 服务端校验/哈希冲突测试通过；端到端缺少 `api_key` 返回 422 并保留输入、文件不变、日志不含凭据 | PASS |
| AC-06 | 用户确认：弹窗内“写入 CSV” | import routes/adopt、account-directory、未纳入标签 | server 测试与隔离实例走查 | `account-config-edit.test.ts`；端到端写入临时 `namesilo.csv` 第 2 行、账号转 `config` 且保留 ID/域名缓存；截图 `unmanaged-1280.png` | PASS |
| AC-07 | 既有 account-config-sync 设计 | import routes、AccountImportDialog | 回归测试与走查 | server 全套测试通过；端到端改名应用保留原账号 ID，待移除/全新导入回归测试通过 | PASS |
| AC-08 | API 契约工具链 SPEC-0022 | routes/accounts.ts、routes/import.ts、shared/schemas.ts、openapi.json | 契约测试与 `pnpm openapi:generate` | 去除旧账号写接口/新增 rows/adopt；OpenAPI 快照与契约测试通过 | PASS |
| AC-09 | 仓库交付门禁、表格验收规范 | 全仓库 | `pnpm check`、`pnpm build`、实际入口与隔离实例走查、表格量测 | `pnpm check`/`pnpm build` 通过；隔离端到端 46+5 项通过，6 张截图已查看；表格默认/最小列宽量测通过；实际入口已重启验证健康/build/登录页，登录态账号页走查待用户验收 | PARTIAL |

### 规格变更记录

- 2026-12-21：新建规格与设计说明，用户确认四项边界与规格后开始实现。
- 2026-12-21：实现完成并验证（见 RTM）；实际入口登录态界面走查待用户验收，不标记为 VERIFIED。
