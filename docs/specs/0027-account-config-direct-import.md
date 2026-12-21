## SPEC-0027：账号配置移除未纳入 CSV 与行保存直接导入

- 状态：Implemented（2026-12-21 用户验收通过）
- 日期：2026-12-21
- 关联：[设计说明（账号配置移除未纳入 CSV 与行保存直接导入）](../design/account-config-direct-import.md)、[账号 CSV 配置编辑与移除读写模式设计](../design/account-csv-config-editing.md)、[账号配置更名与客户端导入覆盖设计](../design/account-config-upload.md)、[账号目录导入与批量同步](../design/account-directory-import.md)、[ADR-0005](../adr/0005-account-csv-source-and-no-mode.md)、[API 契约](../design/api-contract.md)、[SPEC-0024](0024-account-csv-config-editing.md)、[SPEC-0026](0026-account-config-upload.md)

> 2026-12-21 变更：实施前只读核对发现原先确认清理的手动 live 账号已被并行/其他操作写入 `namesilo.csv` 第 3 行且 `origin` 变为 `config`；用户确认保留该账号、50 个域名缓存与 CSV 行，不执行数据删除。移除“未纳入 CSV”设计与行保存直接导入范围不变。

### 目标与用户结果

- 目标：移除账号配置弹窗的“未纳入 CSV”特殊状态、页签与接口，统一所有 live 账号按 CSV 配置源管理；保留当前本地库已写入 CSV 的账号、域名缓存与 CSV 行（用户确认不执行数据删除）；编辑/新增配置行保存时写回 CSV 并立即导入本地账号，不再产生“已保存但尚未应用”的中间状态。
- 用户/角色：在本机使用本地单用户域名控制台维护账号配置 CSV 的管理员。
- 成功结果：账号配置弹窗不再出现“未纳入 CSV”标签/计数/写入 CSV 流程，本地未匹配 live 账号统一出现在“待移除账号”；点击编辑/新增配置行保存并导入后，CSV 与本地账号同时生效并就地提示，失败时留在编辑视图且文件与账号均不改变。

### 范围

- 包含：共享 Zod 契约与类型调整；服务端导入/行保存/路由/移除逻辑调整；前端账号配置弹窗、移除账号弹窗、账号页相关引用与文案；当前实例数据只读核对与保留决策记录（不删除账号/域名/CSV）；OpenAPI 快照、API 契约、README、DESIGN.md、相关设计/规格/ADR 文档与测试。
- 不包含：客户端上传覆盖 CSV 流程（保持仅刷新预览、手动应用）；逐行导入/批量应用/待移除确认/全新导入语义；自动测试连接、自动同步域名或自动触发同步任务；删除 `provider_accounts.origin` 遗留列或新增数据库迁移；自动转换/写入旧库遗留账号；注册商适配器、导出格式、设置页 CSV 预览布局与其他表格。
- 支持范围：浏览器 WebUI 与 Electron 桌面端复用同一 API 与认证/CSRF/限流；操作对象为本地 SQLite 与配置目录 CSV。

### 约束与正确结果依据

- 状态/权限/数据不变量：配置目录 CSV 仍是唯一账号配置源；所有 `kind=live` 账号统一按 CSV 匹配，未匹配 live 账号进入 `removedAccounts`；Mock 不参与 CSV 匹配与待移除推断；保存行成功时 CSV 内容与本地账号保持对应，失败时回滚 CSV 且数据库不变；响应与日志不返回凭据明文；当前实例数据保持不变（不删除账号、域名缓存或 CSV 行）。
- 错误与恢复：行保存校验失败、行冲突/缺少凭据、文件哈希变化或数据库失败时保持 CSV 与账号不变并返回可读错误；回滚前校验当前文件等于写入后内容，回滚失败记录不含凭据的日志；当前实例无数据删除，仅只读核对；功能回退不改数据库结构。
- 质量目标：保存行操作在一次请求内完成磁盘与本地账号更新并保持编辑视图忙态/防重入；账号配置弹窗 1280 与窄屏无横向溢出、无新增表格或一次性样式；`pnpm check` 与 `pnpm build`（首屏预算）通过。
- 正确结果依据：用户确认的选择（移除“未纳入 CSV”设计；范围仅编辑/新增配置行保存直接导入，不含上传覆盖；实施前发现目标账号已写入 CSV 后，用户确认保留账号、域名缓存与 CSV 行，不执行数据删除）；现有 CSV 解析/凭据/改名/植入规则；[DESIGN.md](../../DESIGN.md) 与[前端表格设计与开发规范](../design/frontend-table-design.md)。

### 验收条件

- AC-01 [MUST] Given 用户打开账号配置弹窗或任意文档/界面，When 查找“未纳入 CSV”状态，Then 不存在该标签页、计数、写入 CSV 按钮/确认视图、搜索占位与 clean 导入统计；`GET /api/v1/import/accounts` 不返回 `unmanagedAccounts` 且 `localSummary` 不含 `manualAccounts`；账号摘要与移除结果不含 `origin`；`POST /api/v1/import/accounts/adopt` 不再存在（404）。
- AC-02 [MUST] Given 本地存在未匹配任何 CSV 行的 live 账号（含 `origin=manual` 历史行）与 Mock 账号，When 读取账号配置列表，Then 该 live 账号出现在 `removedAccounts` 而不是特殊未纳入列表，Mock 不出现在待移除列表；CSV 行按注册商+标签匹配与改名识别对所有 live 账号生效；移除该 live 账号时 `removeConfigRow`/`verifyConfigAbsent` 可用，Mock 仍返回 422。
- AC-03 [MUST] Given 当前本地库中目标账号（NameSilo / chenzhan1111@hotmail.com，50 个域名缓存）已被其他操作写入 `namesilo.csv` 且 `origin` 为 `config`，When 按用户最终确认执行本规格，Then 保留该账号、50 个域名缓存与 CSV 行不变（不执行数据删除）；只读核对 35 个 live 账号、0 Mock、1,219 个域名缓存与 6 个 CSV 文件哈希保持不变，目标账号不再出现在待移除列表且注册商后台不受影响。
- AC-04 [MUST] Given 用户在账号配置弹窗编辑现有配置行并点击“保存并导入”，When 修改凭据、标签或其他合法字段（敏感列留空保持原值），Then 服务端原子写回 CSV 并按既有规则立即新建/更新本地账号（改名保留账号 ID、域名缓存与同步时间），返回 `{ list, saved }` 且 `saved.action` 为 `created`/`updated`/`unchanged` 之一；响应与日志不含凭据明文；不测试连接、不同步域名。
- AC-05 [MUST] Given 用户新增配置行并点击“保存并导入”，When 该行合法且可与现有账号匹配，Then 新行追加到 CSV 并立即创建新本地账号（状态未检查、无域名）；弹窗切回文件标签聚焦该行并提示已保存并导入，`saved.action=created` 时显示“同步新增账号域名（N）”提示；当行配置与本地账号一致时 `saved.action=unchanged` 且不写数据库。
- AC-06 [MUST] Given 用户保存配置行会得到冲突、缺少凭据、文件已变化、行不存在或数据库写入失败，When 提交保存，Then 编辑视图保留输入并显示错误，CSV 恢复为保存前文本（若已写入）、本地账号不改变；数据库失败后回滚失败仅记录文件/行号/错误日志且不含凭据。
- AC-07 [MUST] Given 用户使用 CSV 预览逐行/批量导入、统一应用、待移除确认、全新导入或“导入账号配置…”客户端上传覆盖，When 执行这些流程，Then 既有语义与提示保持：上传覆盖仍只刷新预览并提示尚未应用到本地账号，批量应用与待移除确认不自动跳过确认，行保存直接导入仅作用于编辑/新增配置行。
- AC-08 [MUST] Given 实现与文档完成，When 运行 `pnpm check` 与 `pnpm build`，并在实际入口 `http://127.0.0.1:8765/` 重启加载最新构建，Then 共享/服务端/前端测试与首屏预算通过；实际入口 1280 与更宽视口检查账号页与账号配置弹窗无“未纳入 CSV”残留、保存行流程提示正确、保留表格量测通过；隔离实例（临时 `DD_DATA_DIR`/`DD_ACCOUNTS_DIR`）验证新增/编辑/改名保存直接导入、失败回滚、旧上传流程与无凭据日志；OpenAPI 快照、API 契约、README、DESIGN.md 与相关设计/规格文档同步更新。

### 风险与恢复边界

- 影响面：`packages/shared` 账号/导入/移除契约；`apps/server` import 路由、account-directory、新增行保存执行模块、accounts 移除/摘要/目录读取；`apps/web` AccountImportDialog、AccountRemoveDialog、AccountsPage、API client；当前实例 SQLite 数据；文档与 OpenAPI。
- 风险等级：L2（涉及配置目录 CSV 原子写回回滚与本地账号凭据更新；不执行当前实例数据删除、不调用注册商写接口、不改数据库结构；通过写入前校验、保存后解析、失败回滚与只读核对控制风险）。
- 恢复边界：功能代码可整体回退至上一提交，数据库 `origin` 列保留且无新迁移；当前实例未执行账号/域名/CSV 删除；CSV 行保存失败依靠原文本回滚，外部并发修改导致回滚失败时需手工核对 CSV；上传覆盖 `.bak` 备份机制不受影响。

### 设计说明

详细方案、接口字段、机制图、替代方案与失败回滚见 [账号配置移除未纳入 CSV 与行保存直接导入设计](../design/account-config-direct-import.md)。

### 任务

- T-01：清理共享契约与服务端“未纳入 CSV”模型并移除 adopt；统一 live 账号待移除与账号移除语义。
  - AC：AC-01、AC-02
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts`、`status.ts` 及测试；`apps/server/src/routes/import.ts`、`import/account-directory.ts`、`accounts/remove.ts`、`accounts/repository.ts`、`accounts/live.ts` 及测试；`apps/web/src/components/AccountRemoveDialog.tsx`、`pages/AccountsPage.tsx` 与相关 fixtures
  - 完成：共享契约/API/前端无 `origin`/`unmanagedAccounts`/`manualAccounts`/adopt 残留；未匹配 live 账号进入待移除；adopt 返回 404；相关测试通过。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm check`
  - 证据：`pnpm check` 通过（shared 38、server 422 + 2 skipped、desktop 21、web 80、ops 30、windows 5、electron 6）；shared/server 测试覆盖移除字段、adopt 404、遗留 manual live 账号进入待移除与移除、改名与 Mock 拒绝 CSV 回写
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现配置行保存即导入与失败回滚，补充共享响应契约与服务端测试。
  - AC：AC-04、AC-05、AC-06
  - 依赖：T-01
  - 范围：`packages/shared/src/schemas.ts` 及测试；`apps/server/src/import/account-directory.ts`、新增 `import/row-save.ts`、`routes/import.ts` 及 `test/account-config-edit.test.ts`；`docs/design/openapi.json` 重新生成
  - 完成：POST/PATCH rows 保存后立即导入并返回 `{ list, saved }`；冲突/失败回滚；改名保留账号；逐行 apply 共用逻辑；测试与 OpenAPI 更新。
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm openapi:generate`、`pnpm check`
  - 证据：`account-config-edit.test.ts` 6 项通过（编辑凭据/改名保留账号与缓存、新建与未变化、冲突与数据库失败回滚、回滚失败无凭据日志、遗留 manual live 与 adopt 404、provider 校验）；`account-list.ts`/`row-save.ts` 抽取；`pnpm openapi:generate` 更新快照，契约测试通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：改造账号配置弹窗与 API client：移除未纳入页签/确认视图，保存行改为直接导入并更新文案/通知/提示。
  - AC：AC-01、AC-04、AC-05、AC-07
  - 依赖：T-02
  - 范围：`apps/web/src/components/AccountImportDialog.tsx`、`apps/web/src/api/client.ts`、必要的共享/组件测试；不新增表格或样式
  - 完成：弹窗无未纳入残留；编辑/新增保存按钮与帮助/通知更新；保存成功后刷新列表/账号、聚焦行、新建显示快速同步提示；冲突错误保留输入；上传与批量流程不变。
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`
  - 证据：`AccountImportDialog`/`AccountRemoveDialog`/`AccountsPage` 移除未纳入与 origin 分支，保存并导入通知/提示/按钮更新；`pnpm build` 通过首屏 `369.50 kB` minified / `113.75 kB` gzip（预算 400/130）；隔离 UI 走查通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：只读核对并保留当前实例数据，完成隔离实例与真实入口验证、文档与 OpenAPI 收尾。
  - AC：AC-03、AC-08
  - 依赖：T-01、T-02、T-03
  - 范围：`data/domain-dashboard.sqlite` 与配置目录只读核对（不删除数据）；实际入口 `http://127.0.0.1:8765/` 走查；隔离实例端到端；README、DESIGN.md、`account-csv-config-editing.md`、`account-directory-import.md`、`account-config-sync.md`、`adr/0005-account-csv-source-and-no-mode.md`、API 契约、OpenAPI 与规格索引
  - 完成：用户确认保留账号/50 个域名缓存/CSV 行且只读核对一致；自动化/构建/实际入口/隔离 E2E 证据齐全；文档与实现一致；无凭据出现在响应/日志/DOM。
  - 验证：`pnpm check`、`pnpm build`、`node scripts/ops.mjs restart --force`、隔离实例（临时 `DD_DATA_DIR`/`DD_ACCOUNTS_DIR`）与只读 SQL 核对
  - 证据：真实库只读核对 35 live + 0 Mock + 1,219 域名，6 个 CSV 哈希与实现前一致（`namesilo.csv` 3 行含 `chenzhan1111@hotmail.com`），未执行数据删除；隔离实例 API E2E（`dd-spec-0027-iso/e2e.mjs`）与 Edge UI 1280/1600 走查通过（`dd-spec-0027-iso/shots/ui-verification.json`、截图 9 张）；实际入口 8765 重启加载最新构建后只读走查通过（`dd-spec-0027-20261221/shots/actual-ui-verification.json`、截图 4 张），随后恢复原 lan/password 模式；日志无凭据与 500
  - 状态：VERIFIED
  - 下一步：等待用户验收
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认移除“未纳入 CSV”设计 | 共享契约、import 路由、AccountImportDialog | shared/server test + grep + 实际入口走查 | `pnpm check`；grep 无残留；隔离/实际入口弹窗无“未纳入 CSV”/“写入 CSV”，API 无 `unmanagedAccounts`/`manualAccounts`/`origin`，adopt 404 | PASS |
| AC-02 | 用户确认统一 live 账号按 CSV 匹配 | account-directory、remove、ImportList | server test | `account-config-edit.test.ts`、`account-directory.test.ts`、`account-remove.test.ts`、`account-reset.test.ts` 通过 | PASS |
| AC-03 | 用户确认保留已写入 CSV 的账号与 CSV 行 | 只读 SQL 与 CSV 哈希核对 | 只读 SQL + 行数/哈希核对 | 35 live/0 Mock/1,219 域名；6 个 CSV 哈希与实现前一致；目标账号 50 域名保留；未删除任何数据 | PASS |
| AC-04 | 用户确认编辑/新增保存即导入 | rows 路由、row-save、apply 逻辑 | server test + 隔离 E2E | `pnpm check`；隔离 API E2E `created/updated/unchanged` 与释放；隔离 UI 编辑 Beta2→Beta3、更新凭据、创建 Gamma，toast 与账号页同步 | PASS |
| AC-05 | 用户确认保存更改即写入本地账号 | rows 路由、AccountImportDialog | server/web test + 隔离 E2E | server 测试保留 ID/域名缓存/同步时间；隔离 UI 保存后切回文件并聚焦保存行，创建后显示“同步新增账号域名（3）”；未变化不写库 | PASS |
| AC-06 | 既有导入错误与回滚规则 | saveImportRow.rollback、row-save | server test + 隔离 E2E | 冲突/缺少凭据 422、数据库失败 500 均回滚 CSV 且不改账号；回滚失败日志只含 file/row/error 不含凭据；隔离 UI 冲突错误保留输入且 CSV 未变 | PASS |
| AC-07 | 用户确认范围仅编辑/新增配置行 | 上传与批量流程回归 | server/web test + 隔离 E2E | `account-config-upload.test.ts` 通过；隔离 API 上传校验/覆盖后数据库不变、仅刷新预览（新增行仍待应用） | PASS |
| AC-08 | 项目验收门禁 | 全仓 | `pnpm check`、`pnpm build`、实际入口与隔离走查 | `pnpm check` 通过；`pnpm build` 首屏 369.50/113.75 kB；隔离 Edge 1280/1600 与实际入口 8765 只读走查通过（粘性列/列宽把手重叠 0/单元格不越界/键盘列宽与持久化/无控制台错误/日志无凭据）；文档与 OpenAPI 已同步 | PASS |

### 规格变更记录

- 2026-12-21：新建 SPEC-0027 草案，依据用户确认的两项决定：直接删除遗留手动 live 账号并移除“未纳入 CSV”设计；仅编辑/新增配置行保存时直接导入本地账号，不含客户端上传覆盖流程。
- 2026-12-21：用户确认按设计实现并接受草案。
- 2026-12-21：实施前只读核对发现目标账号已被并行/其他操作写入 `namesilo.csv` 第 3 行且 `origin=config`；用户确认改为保留该账号、50 个域名缓存与 CSV 行，不执行备份删除；移除“未纳入 CSV”设计与行保存直接导入范围不变。
- 2026-12-21：实现、自动化、隔离实例与实际入口只读验证完成；用户验收通过。
