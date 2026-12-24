## SPEC-0026：账号配置更名与客户端导入覆盖备份

- 状态：Implemented（2026-12-21 自验完成并在实际入口 `http://127.0.0.1:8765/` 由用户验收通过；AC-01–AC-09 全部 VERIFIED）
- 日期：2026-12-21
- 关联：[设计说明（账号配置更名与客户端导入覆盖）](../design/account-config-upload.md)、[账号目录导入与批量同步](../design/account-directory-import.md)、[账号配置同步与移除账号设计](../design/account-config-sync.md)、[账号 CSV 配置编辑与移除读写模式设计](../design/account-csv-config-editing.md)、[API 契约](../design/api-contract.md)、[SPEC-0024](0024-account-csv-config-editing.md)

### 目标与用户结果

- 目标：将功能显示名统一为“账号配置”；允许客户端在账号配置弹窗选择 CSV 文件、文件夹或 ZIP 包导入，服务端按目标注册商校验字段与每一行后覆盖配置目录对应 CSV，并在覆盖旧文件前按日期自动生成同目录 `.bak` 备份；覆盖后只刷新预览，本地账号仍由用户手动应用。
- 用户/角色：在浏览器或 Electron 客户端维护本地配置目录 CSV 的本地单用户管理员。
- 成功结果：用户看到“账号配置”入口；可选择本机一个或多个 CSV、文件夹或 ZIP 包，校验通过并确认后旧配置自动备份为 `<原文件名>.<YYYY-MM-DD>.bak`，对应注册商 CSV 被新内容覆盖/新建，弹窗立即刷新差异预览并提示尚未应用到本地账号；字段或行不合法时整批拒绝且磁盘不变。

### 范围

- 包含：界面与文档显示名更名；共享 Zod 契约；服务端上传解包、注册商识别、字段与行级校验、目标解析、哈希复核、按日期备份、原子写入与回滚、两个新导入接口；客户端导入视图与 API client；OpenAPI 快照、API 契约、README、DESIGN.md、相关设计与规格文档、测试。
- 不包含：自动应用到本地账号、自动全新导入、注册商 API 调用、测试连接、域名同步、删除配置目录其他 CSV、备份自动清理/恢复界面、数据库迁移、配置目录子目录递归读取、加密/ZIP64 压缩包、设置页布局调整、内部组件名/路由/API 路径/存储键更名。
- 支持范围：浏览器 WebUI 与 Electron 桌面端；沿用现有认证、会话、CSRF 与限流；单批最多 50 个 CSV，单个 CSV 解码后 ≤1 MiB，整批解码后 ≤4 MiB，ZIP 包文件 ≤4 MiB。

### 约束与正确结果依据

- 状态/权限/数据不变量：配置目录 CSV 仍是唯一账号配置源；覆盖前必须校验所有上传文件、目标解析与当前目标哈希；任何失败不写文件/不备份/不改数据库；`.bak` 不参与现有 `*.csv` 解析、预览与目录 CSV 计数；响应与日志不返回凭据明文。
- 错误与恢复：校验失败、格式/大小/解包错误、目标多候选/混合/损坏、同批重复目标均拒绝整批；预览后配置变化返回 `409 CONFIG_CHANGED` 不写文件；多文件写入中途失败使用本批备份回滚已覆盖文件并删除本批新建文件；备份失败不覆盖。
- 质量目标：上传校验与应用在 4 MiB 限制内同步完成并反馈进度/忙态；弹窗 1280 与窄屏无横向溢出；表格相关现有协议不被破坏（本次不新增表格）。
- 正确结果依据：用户确认的六项选择（多个 CSV 或目录包；必需列+行级校验；无则新建、多则拒绝；同目录 `.bak` 按日期备份；仅覆盖后手动应用；界面文案和文档全部更新）、现有 CSV 解析与目录导入规则、[DESIGN.md](../../DESIGN.md) 弹窗/表单规则与 [前端表格设计与开发规范](../design/frontend-table-design.md)。

### 验收条件

- AC-01 [MUST] Given 用户查看账号页、账号配置弹窗、设置页说明与项目文档，When 查找该功能显示名，Then 统一使用“账号配置”；旧显示名不再出现于可见文案与现行文档（仅版本库历史保留），内部组件名、API、存储键与文件名保持兼容不变。
- AC-02 [MUST] Given 用户在账号配置弹窗点击“导入账号配置…”，When 查看导入视图，Then 同一弹窗内（不叠弹窗）提供选择多个 CSV、选择文件夹与选择 ZIP 包三种方式；文件夹只收集 `.csv`（重复 basename 拒绝）、ZIP 只解包 `.csv`（忽略非 CSV、`__MACOSX/`、`._*`，拒绝加密/ZIP64），遵守数量与大小限制并给出可读错误。
- AC-03 [MUST] Given 上传文件包含一个或多个 CSV，When 服务端校验，Then 每个文件按文件名或 `provider` 列识别唯一受支持注册商（混合或文件名与 `provider` 冲突拒绝），校验表头非空/列名不空/归一列名不重复、对应注册商必需字段存在且允许既有附加/忽略列，逐行校验列数、凭据、OpenProvider endpoint、Wix `account_id` 必填、`domains` 可选且存在时有效且 ≤1000、标签非空 ≤80 且同文件不重复；任一文件或行不合法则整批 `valid=false`、不写磁盘，错误只含行号与原因、不含凭据值，且每文件最多返回前 20 条行级错误。
- AC-04 [MUST] Given 上传 CSV 校验通过，When 解析配置目录目标，Then 该注册商已有唯一可解析 CSV 时覆盖并保留原文件名（如 `hostiginer.csv`）；无对应文件时新建 `<provider>.csv`；存在多个候选、混合/损坏文件、规范名被占用或同批重复目标时整批拒绝并说明冲突文件；其他注册商 CSV 不被修改。
- AC-05 [MUST] Given 将覆盖已存在的目标 CSV，When 执行应用，Then 先在目标同目录生成旧文件原始字节精确副本 `<原文件名>.<YYYY-MM-DD>.bak`（服务端本地日期；同日重复按 `-2`、`-3` 递增）并保留权限，再原子替换目标；备份失败不修改目标；新建目标不备份；`.bak` 不被导入预览/目录计数读取；不自动清理备份。
- AC-06 [MUST] Given 客户端调用新增接口，When 调用 `POST /api/v1/import/accounts/upload/validate`，Then 只读返回 `valid`、逐文件 `provider/targetFile/targetExists/targetFileHash/backupFile/rowCount/columns/valid/errors` 与批次错误，不写文件/不产生备份；When 调用 `POST /api/v1/import/accounts/upload/apply`，Then 重新校验上传与 `expectedTargets` 当前哈希，任何变化返回 `409 CONFIG_CHANGED` 且不写文件，通过后按序备份并原子覆盖/新建，中途失败回滚本批修改，成功返回 `applied`（含 `sourceName/provider/targetFile/backupFile/rows/created`）与最新 `AccountImportList`，数据库账号不变；响应与日志不含凭据，错误码仅沿用既有 `CONFIG_NOT_FOUND`/`CONFIG_INVALID`/`VALIDATION_ERROR`/`CONFIG_CHANGED`/`CONFIG_WRITE_FAILED`。
- AC-07 [MUST] Given 校验结果返回，When 查看导入视图，Then 合法时复用现有确认视图条目样式展示源文件、注册商、覆盖/新建目标、行数、备份名与字段列表，并以警示文案说明覆盖旧配置、自动备份且不会自动更新本地账号，主按钮“覆盖并导入（N 个文件）”防重入；非法时显示批次/逐文件错误且不提供覆盖按钮；应用成功返回主视图刷新预览、切到首个目标文件并提示覆盖文件与备份名及“尚未应用到本地账号”；失败保留当前选择可重新校验/返回；校验或应用中禁用关闭并说明；非忙碌 Esc/关闭返回主视图并丢弃选择；1280 与窄屏无横向溢出，焦点/错误关联/按钮禁用原因符合 DESIGN.md，无新增表格或一次性表格 CSS。
- AC-08 [MUST] Given 客户端覆盖 CSV 成功，When 尚未点击应用配置变更/全新导入，Then 本地账号、凭据密文与域名缓存保持不变；现有预览列出新增/更新/未变化/冲突与待移除账号；用户随后点击“应用配置变更”或切换到“全新导入”时按覆盖后的最新配置执行原有确认与事务流程。
- AC-09 [MUST] Given 实现与文档更新完成，When 运行 `pnpm check` 与 `pnpm build` 并在实际入口 `http://127.0.0.1:8765/` 重启加载最新构建，Then 类型检查、lint、单测与首屏预算通过；实际入口只读走查更名、导入入口与布局无控制台/服务端错误；隔离实例临时数据目录与临时配置目录端到端验证多 CSV/文件夹/ZIP 校验、覆盖、`.bak` 备份、预览刷新、手动应用与失败路径（不触碰真实配置目录）；OpenAPI 快照、API 契约、README、DESIGN.md 与相关设计文档同步更新。

### 风险与恢复边界

- 影响面：`packages/shared` 导入契约新增上传校验/应用 schema；`apps/server` 新增上传导入模块与两个路由、复用 CSV 解析与目录读取；`apps/web` 账号配置弹窗新增导入视图与 API client；文档与 OpenAPI 快照；不修改数据库表结构，不调用注册商。
- 风险等级：L2（涉及配置目录 CSV 覆盖、明文凭据文件备份与跨接口上传边界；无外部注册商写操作、无数据库结构变更；通过全量预校验、目标哈希复核、`.bak` 备份、原子替换与失败回滚控制风险）。
- 恢复边界：误覆盖时用同目录 `.bak` 手工恢复并重新读取；多文件失败自动回滚本批修改；回滚失败日志保留备份路径与目标名（不含凭据）；代码可回退新路由与前端入口，数据库无变更。

### 设计说明

详细方案、字段校验表、接口请求响应、机制图、替代方案与失败回滚见 [账号配置更名与客户端导入覆盖设计](../design/account-config-upload.md)。

### 任务

- T-01：完成显示名更名（界面文案、提示、README/DESIGN/相关文档），保持内部标识兼容。
  - AC：AC-01
  - 依赖：无
  - 范围：`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/pages/SettingsPage.tsx`、`apps/web/src/components/AccountImportDialog.tsx`、`apps/web/src/lib/table-prefs.ts` 注释、README、DESIGN.md、`docs/design/*.md`、`docs/specs/*.md`、`docs/architecture.md`、`docs/provider-api-notes.md` 等
  - 完成：可见界面与文档中该功能统一使用“账号配置”，旧显示名无残留，内部标识未改。
  - 验证：使用文本检索确认旧功能显示名在代码、界面与现行文档中无命中；实际入口检查按钮/标题/空态/提示。
  - 证据：全仓检索旧功能显示名 0 命中（源码、测试与现行文档）；实际入口 1280 账号页页头/空态/脚注、账号配置弹窗标题/路径行/确认提示、设置页账号配置说明均显示“账号配置”，截图 `entry-account-config-1280.png`、`entry-upload-choose-1280.png`（仓库外证据目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\dd-upload-e2e-20261221`）；组件名、API 路径、设置键、存储键与文件名未改。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现服务端上传校验/应用与备份回滚，补充共享契约与 OpenAPI。
  - AC：AC-02、AC-03、AC-04、AC-05、AC-06
  - 依赖：T-01（文档拆分可并行）
  - 范围：`packages/shared/src/schemas.ts` 及测试；`apps/server/src/import/*`、`apps/server/src/routes/import.ts`、`apps/server/package.json`（如需 `fflate`）；`docs/design/openapi.json`、`docs/design/api-contract.md`
  - 完成：新增校验/应用接口与目录/备份/回滚逻辑；全量预校验、字段/行级校验、目标解析、`.bak` 命名与同日递增、哈希复核、失败回滚、无凭据日志均有测试覆盖。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm openapi:generate`、`pnpm check`。
  - 证据：`packages/shared/src/account-config.test.ts` 新增上传校验/应用契约用例并通过（shared 39 项）；`apps/server/test/account-config-upload.test.ts` 13 项通过：6 家注册商合法样例/附加列/仅表头、必需字段与 provider 冲突、行级校验/Wix 1000 域名/行错误上限 20+汇总/严格 UTF-8 与 NUL、文件夹相对路径与重复 basename、ZIP 过滤/加密/ZIP64/损坏/炸弹/条目上限、目标唯一覆盖保留 `hostiginer.csv`/规范名新建/多候选/混合/损坏/占用/同批重复、同日 `.bak`/-2/-3/字节与 BOM 精确保留/权限（POSIX）/`.bak` 不参与解析与计数、`CONFIG_CHANGED`、多文件写入失败回滚、备份失败不覆盖、回滚失败日志不含凭据、路由 200/404/409/422/400 与 `Cache-Control: no-store`；`docs/design/openapi.json` 已重新生成，契约测试通过。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：在账号配置弹窗接入客户端导入视图、校验结果与确认覆盖。
  - AC：AC-02、AC-07、AC-08
  - 依赖：T-02
  - 范围：`apps/web/src/components/AccountImportDialog.tsx`、`apps/web/src/api/client.ts`、必要时 `apps/web/src/styles.css` 共享类复用说明；不新增表格或重复样式
  - 完成：路径行入口打开同弹窗导入视图，三种选择方式、校验/错误/确认/成功刷新与手动应用提示完整；关闭/焦点/忙态/窄屏规则通过。
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`、隔离实例端到端走查。
  - 证据：`apps/web/test/account-upload.test.ts` 4 项通过（CSV/文件夹/ZIP 选择过滤、重复 basename、大小/数量限制与 Base64）；web 共 80 项通过。隔离实例网页走查（1280 与 390，证据目录同上）：非法 CSV 显示批次/逐文件/行号错误且无覆盖按钮；多 CSV 校验预测覆盖 `spaceship.csv` 与新建 `namesilo.csv` 并提示 `spaceship.csv.2026-12-21.bak`；外部改动目标后应用返回冲突视图并提供“重新校验”，重新校验后预测覆盖 `ultahost.csv` 备份；文件夹选择校验同日备份 `spaceship.csv.2026-12-21-2.bak` 与 `hostiginer.csv.2026-12-21.bak` 并应用；ZIP `configs/wix.csv` 校验忽略 `__MACOSX/._wix.csv` 与 readme 后新建 `wix.csv`；成功后主视图显示“尚未应用到本地账号”持久提示并切到首个目标文件；校验中关闭按钮禁用且带 title、底部按钮禁用、Esc 被忽略（880KB 文件验证）；非忙碌 Esc 与头部关闭先回主视图并丢弃选择，再 Esc 关闭弹窗；390 视口弹窗/路径行无内部横向溢出，路径操作按钮折行；截图 `shot-*.png`。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：完成入口验证、隔离端到端验证与文档/OpenAPI 收尾。
  - AC：AC-09
  - 依赖：T-02、T-03
  - 范围：实际入口只读走查、隔离实例验证、README/DESIGN/设计文档与验证结果记录
  - 完成：`pnpm check`、`pnpm build`、实际入口只读走查、隔离实例全链路与失败路径证据齐全；文档与实现一致。
  - 验证：实际入口 `http://127.0.0.1:8765/` 与隔离实例（临时 `DD_DATA_DIR`/`DD_ACCOUNTS_DIR`）；检查控制台与服务端日志无凭据。
  - 证据：`pnpm check` 退出码 0（shared 39、server 421 passed + 2 skipped、desktop 21、web 80 与脚本测试全通过）；`pnpm build` 退出码 0，首屏预算 `assets/index-DLk-SVlc.js` 369.64 kB minified / 113.80 kB gzip。实际入口 `http://127.0.0.1:8765/` 以 `pnpm ops restart` 加载最新构建（`buildId=mxwwjkky-05isl0rq`，`buildChanged=false`）只读走查账号页、账号配置弹窗、上传视图与设置页：标题/按钮/说明均为“账号配置”，导入视图同弹窗且无横向溢出，头部关闭返回主视图、Esc 关闭弹窗，控制台 0 错误，服务端日志 error 级 0 条。隔离实例使用临时 `DD_DATA_DIR` 与 `DD_ACCOUNTS_DIR`（不触碰真实配置目录）：多 CSV/文件夹/ZIP 校验与覆盖后先通过 `/api/v1/accounts` 确认本地账号仍为 0，核对 4 个 `.bak` 原字节后手动“应用配置变更”得到 5 个配置来源账号；日志凭据值检索 0 命中。README、DESIGN.md、API 契约、OpenAPI 快照、架构、provider-api-notes 与相关设计/规格文档已同步；证据目录同上。用户已在 `http://127.0.0.1:8765/` 验收通过并确认提交收口。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认的更名范围 | AccountsPage、SettingsPage、AccountImportDialog、table-prefs 与文档 | 文本检索 + 实际入口走查 | 旧显示名全仓 0 命中；实际入口 1280 账号页/弹窗/上传视图/设置页检查通过，截图 `entry-account-config-1280.png`、`entry-upload-choose-1280.png` | PASS |
| AC-02 | 用户选择“多个 CSV 或目录包” | `account-upload.ts`、AccountImportDialog 上传视图与 `account-upload.ts` helper | server/web test + 隔离 E2E | 选择方式/限制/ZIP 规则测试通过；隔离页面多 CSV、文件夹、ZIP 三种选择均完成校验与覆盖，ZIP 忽略非 CSV 与 `__MACOSX/._*` | PASS |
| AC-03 | 用户选择“必需列+行级校验”与现有解析规则 | `account-upload.ts` 校验、`account-directory.ts` 复用 helpers | server test + 隔离 E2E | 6 家注册商、必需字段、附加列、行级列数/凭据/endpoint/Wix 域名/标签/行错误上限、严格 UTF-8/NUL、无凭据回显测试通过；隔离非法 CSV 整批拒绝且磁盘不变 | PASS |
| AC-04 | 用户选择“无则新建，多则拒绝” | `resolveTarget` 与目标批次检查 | server test + 隔离 E2E | server 目标解析测试全部通过；隔离中 `hostiginer.csv` 保留原名覆盖、`namesilo.csv`/`wix.csv` 新建、外部新增目标冲突按 `CONFIG_CHANGED` 处理 | PASS |
| AC-05 | 用户选择同目录 `.bak` 按日期备份 | `backupFileNameFor`、`createBackupFile`、`writeTargetBytesAtomic`、`rollbackAppliedRecords` | server test + 隔离 E2E | 命名/同日 `-2/-3`/原字节与 BOM 保留/备份失败不覆盖/新建不备份/`.bak` 不计入 CSV/回滚测试通过；隔离产生 4 个 `.bak` 且内容与旧文件一致 | PASS |
| AC-06 | 既有导入/写回契约与新增接口设计 | 共享 schema、import 路由、API client、OpenAPI 快照与 API 契约 | shared/server test + 契约检查 + 隔离 E2E | 共享契约 39 项与 server 路由/冲突/回滚/无凭据日志测试通过；OpenAPI 快照同步且契约门禁通过；隔离验证 200/404/409/422 与 applied/list | PASS |
| AC-07 | DESIGN.md 弹窗/表单规则与确认视图复用 | AccountImportDialog 上传视图、Dialog onCancel/closeDisabled、共享 `.import-path-actions` 折行 | web test + 实际入口/隔离 E2E + 布局量测 | 1280/390 截图与量测无弹窗横向溢出；非法/冲突/合法/成功提示与按钮禁用符合设计；忙碌关闭禁用与 Esc 忽略验证通过；证据目录 `shot-*.png`、`entry-*.png` | PASS |
| AC-08 | 用户选择“仅覆盖 CSV 后手动应用” | 上传成功后提示与现有应用配置变更流程 | 隔离 E2E | 覆盖并应用后 `/api/v1/accounts` 仍返回 0 账号；主视图提示尚未应用，手动确认应用后生成 5 个配置来源账号 | PASS |
| AC-09 | 项目验收门禁 | 全仓与文档 | `pnpm check`、`pnpm build`、实际入口与隔离走查 | `pnpm check`/`pnpm build` 退出码 0、首屏预算 369.64 kB / 113.80 kB gzip；实际入口 `buildChanged=false` 只读走查通过；隔离日志无凭据；文档/OpenAPI 同步 | PASS |

交付结论：VERIFIED（自验 PASS；用户在实际入口验收通过并确认提交收口）。

### 规格变更记录

- 2026-12-21：新建 SPEC-0026 草案；同日用户确认按设计实现（多 CSV/文件夹/ZIP 包、必需列+行级校验、无则新建多则拒绝、同目录按日期 `.bak` 备份、仅覆盖 CSV 后手动应用、界面文案与文档全部更名），状态改为 Accepted。
- 2026-12-21：实现与自验完成，补充 Dialog 在正文焦点落到 body 时通过 `cancel`/键盘事件拦截 Escape、校验/应用中禁用关闭与返回、共享 `.import-path-actions` 窄屏折行；回写任务、RTM 与证据。
- 2026-12-21：用户在实际入口 `http://127.0.0.1:8765/` 验收通过并确认提交收口；状态更新为 Implemented，T-01–T-04 更新为 VERIFIED。
- 2026-12-24：按 [SPEC-0035](0035-wix-premium-assets.md) 调整 Wix 配置校验：`api_key`、`account_id` 仍必填，`domains` 变为可选（存在时仍校验有效性与 ≤1000 上限）；上传校验与文档相应更新。
