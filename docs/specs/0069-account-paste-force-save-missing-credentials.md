## SPEC-0069 批量粘贴“不检查完整性并保存”滑动开关（仅放宽缺凭据）

- 状态：Implemented（2027-01-01 用户确认“写 CSV + 创建本地账号、仅放宽新账号缺凭据、预览页开关默认关闭”并确认设计与规格；同日完成实现、全仓检查、隔离实例 E2E、实际入口只读走查与保模式重启；随后按用户反馈将开关移至预览页底部操作栏，再改为“不检查完整性并保存”滑动开关；最终按用户反馈修正单账号表单下拉箭头、把开关说明收进 info 按需气泡并将开关与“返回编辑”交换位置；用户确认批量模式读取已配置账号与敏感字段前缀展示不做；2027-01-01 用户验收通过）
- 日期：2027-01-01
- 关联：[设计说明](../design/account-paste-force-save-missing-credentials.md)、[SPEC-0068](0068-account-paste-provided-fields.md)、[SPEC-0066](0066-account-paste-skip-and-grid.md)、[SPEC-0064](0064-account-batch-paste-import.md)

### 目标与用户结果

- 目标：批量粘贴预览页底栏提供默认关闭的“不检查完整性并保存”滑动开关（仅放宽新账号缺凭据，仍校验身份与格式），让缺少 `api_key`、`api_token`、`password` 等必填凭据的新账号可以在明确选择后写回配置 CSV 并创建本地 live 账号，同时不放宽身份缺失、格式非法、冲突或已有账号的跳过规则。
- 用户/角色：在账号配置弹窗批量模式中导入新账号、但暂时没有凭据的管理员。
- 成功结果：开关关闭时预览与现状完全一致；开启并重新校验后，仅缺凭据的新账号显示为可勾选的新建并标注待补凭据，应用后 CSV 与本地账号保存成功；测试/同步等外部操作在补齐凭据前给出明确提示且不发出注册商请求。

### 范围

- 包含：批量粘贴 `validate`/`apply` 的可选 `allowMissingCredentials` 参数与行级 `missingCredentials` 标识；仅缺凭据新账号的判定与去重优先级；CSV 与本地空凭据账号创建；缺凭据账号在测试/同步/账单/NS/DNSSEC 等凭据入口的统一拦截；预览页开关、重新校验、摘要/确认页文案与确认请求标志；OpenAPI 快照、设计/规格文档同步。
- 不包含：单账号添加、文件上传覆盖与逐行 CSV 编辑的缺少凭据规则；新增 `AccountPasteAction` 枚举、账号状态枚举、筛选条件或列表列；持久化开关偏好；自动补全或伪造凭据；已有账号在补齐凭据前的批量资料更新；长任务暂停/取消控制；批量模式读取已配置账号信息、敏感字段前缀展示与直接读取编辑（用户 2027-01-01 明确确认不做）。
- 后续阶段：无。
- 支持范围：本地单用户 Web 控制台（Fastify + SQLite + React/Vite），现有支持的注册商与 `AccountPaste` 接口客户端；无数据库迁移。

### 约束与正确结果依据

- 状态/权限/数据不变量：只有 `allowMissingCredentials === true`、`provider`/`account` 合法且本地无同身份 live 账号、原因**仅**为缺少必填凭据时才放宽为 `create`；任何格式/组合非法仍为 `invalid`；已有同身份 live 账号（含本地空凭据账号）不触发强制保存。强制保存行不保存任何非空凭据到本地，CSV 不虚构未提供的列。
- 错误与恢复：`validate` 切换开关失败保留旧结果与旧值；`apply` 未携带标志时拒绝且不写文件/数据库；写文件或数据库失败沿用整批回滚；缺凭据账号外部操作返回可读错误、不调用注册商 API、不把状态改成认证失败。
- 质量目标：不新增依赖与数据库迁移；新增接口字段为可选，旧客户端保持原行为；表格复用协议与首屏构建预算不回归。
- 正确结果依据：用户 2027-01-01 确认的三项决策与 [设计说明](../design/account-paste-force-save-missing-credentials.md) 的判定表；作用域动作按现有自然路径核验：用户在预览页勾选/筛选后的行、确认页行数与说明、`apply` 请求体中的 `selectedRows` 与 `allowMissingCredentials`、实际写入 CSV/数据库的行一致。

### 验收条件

- AC-01 [MUST] Given 用户进入批量粘贴并完成校验，When 查看预览页，Then 底栏最左为“返回编辑”，其原位置（“重新校验”左侧）为“不检查完整性并保存”滑动开关（`role="switch"`、`aria-checked` 与状态同步，仅放宽新账号缺凭据，仍校验身份与格式）与紧邻的 info 图标按钮；开关说明不常驻，点击/键盘打开的共享锚定气泡展示完整规则（Esc/关闭回焦 info 按钮、点外关闭不抢焦点且不关闭外层弹窗），预览内容区不重复渲染开关，正文只保留原有通用勾选/更新说明；默认关闭且可通过键盘 Space/点击切换；重新打开新增视图、返回编辑、修改/撤销/重做/清空粘贴表、重新校验/确认切换或重新进入批量模式后开关恢复关闭并关闭说明气泡，不写入持久化偏好。
- AC-02 [MUST] Given 开关关闭，When 预览含缺少凭据的新账号，Then 该行仍为 `invalid`/“已跳过”且不可勾选，原因可见；普通新建、更新、未变化、已去重与已有账号逻辑与 SPEC-0066/0068 一致。
- AC-03 [MUST] Given 开关开启并使用当前表重新校验，When 行是身份合法、本地无同身份 live、仅缺少必填凭据（Spaceship 缺 key/secret、Hostinger 缺 token、NameSilo/Ultahost 缺 key、Wix 缺 key 或 account_id、Dynadot 缺 key/secret、OpenProvider 未填 password 与 api_token）的新账号，Then 该行变为 `create`、`missingCredentials=true`、自动勾选并在行说明/摘要中标注待补凭据；关闭开关重新校验后恢复 `invalid`。
- AC-04 [MUST] Given 开关开启，When 行缺 `provider`/`account`、显式填写非法凭据（OpenProvider 非法 endpoint 或 password 与 api_token 同时填写、Wix 非法/超限 domains，即使同时缺凭据）、本地已有同身份 live 账号（含本地空凭据账号）或存在多个同身份 live 账号，Then 该行仍为 `invalid`/“已跳过”且不可勾选；目标文件不可解析仍沿用原跳过规则。
- AC-05 [MUST] Given 同一身份同时存在完整凭据行与缺凭据强制行，When 开启开关校验与应用，Then 无论行序完整凭据行都胜出且被应用，缺凭据行标 `deduped` 并说明保留行；两行均缺凭据时沿用后行覆盖前行的有效行规则；完整凭据判定不受影响。
- AC-06 [MUST] Given 用户确认应用含强制保存行的所选行，When 应用成功，Then 配置 CSV 写入所选行（缺凭据列为空、粘贴表未提供的列不追加，覆盖前生成 `.bak`、新建不备份）并在同一事务创建本地 live 账号（空凭据占位、`status=unknown`、不测试连接/同步）；未勾选、当前搜索外或 `deduped/invalid` 行不写入；写文件/数据库失败或 `CONFIG_CHANGED` 按现有规则整体回滚且不产生半完成状态。
- AC-07 [MUST] Given 校验时开启或关闭了强制保存开关，When 确认应用，Then `apply` 请求体携带与校验一致的 `allowMissingCredentials` 与实际勾选的 `selectedRows`；未带 `true` 却包含强制行的请求被服务端以可读 422 拒绝且不写 CSV/数据库；切换开关校验失败时保留旧开关值与旧预览并显示错误，确认页计数、提示与应用结果一致。
- AC-08 [MUST] Given 强制保存已创建本地缺凭据账号，When 对其执行测试连接、单账号/批量同步、同步新增账号、账单、NS 变更或 DNSSEC，Then 在调用注册商 API 前返回/记录可读的“缺少凭据，请先在账号配置中补齐凭据并保存后重试”错误（HTTP 入口为 422 `CREDENTIALS_MISSING`），不发外部请求、不把状态改为认证失败；账号列表仍显示“未检查”，不新增状态/列/筛选；补齐前该账号在批量粘贴中仍按“已有账号缺凭据”跳过。
- AC-09 [MUST] Given 强制保存后用户通过编辑配置行或批量粘贴显式填写缺失凭据并保存，When 重新读取配置，Then CSV 与本地账号凭据更新、导入列表不再显示缺少凭据，测试/同步不再被“缺少凭据”拦截（以测试替身验证不访问真实网络）；其余账号不受影响。
- AC-10 [MUST] Given 实现完成，When 运行 `pnpm openapi:generate`、`pnpm check`、`pnpm build`，Then 均通过且 `docs/design/openapi.json` 同步；隔离实例 E2E 覆盖单账号表单下拉箭头、底栏顺序、开关关闭/开启/应用/说明气泡/账号页提示/补凭据恢复且日志无凭据与错误、浏览器控制台 0 错误；实际入口 `http://127.0.0.1:8765/` 保模式重启加载最新构建并只读走查单账号下拉、底栏顺序、开关、说明气泡与预览（不写真实配置），常驻服务 `mode`/`bindHost`/`port`/`authMode` 与改动前一致、`buildChanged=false`、无可见控制台窗口。

### 风险与恢复边界

- 影响面：共享 schema/OpenAPI、服务端批量粘贴与账号凭据读取/相关错误映射、Web 账号配置弹窗、文档与测试。
- 风险等级：T2（涉及账号导入、凭据存储语义与外部 API 拦截；无数据库迁移，接口字段可选）。
- 恢复边界：关闭开关即恢复原行为；回退代码可恢复旧判定，已写入的缺凭据 CSV 行仍合法并可通过编辑配置行补齐或移除；应用失败沿用 `.bak` 与整批回滚。

### 设计说明

见 [批量粘贴缺少凭据强制保存设计](../design/account-paste-force-save-missing-credentials.md)（含机制图、仅缺凭据判定表、去重优先级、外部操作拦截与界面复用清单）。

### 任务

- T-01：服务端判定、去重与写回
  - AC：AC-02、AC-03、AC-04、AC-05、AC-06、AC-07
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts`、`apps/server/src/import/account-directory.ts`、`account-paste.ts`、`row-save.ts`、相关服务端测试；不改单账号添加、上传覆盖与逐行编辑规则
  - 完成：`allowMissingCredentials`/`missingCredentials` 契约、仅缺凭据新账号判定、完整凭据去重优先、CSV 写回与空凭据本地账号创建、apply 防绕过与回滚测试通过
  - 验证：`pnpm --filter @domain-dashboard/server test -- account-paste.test.ts` 与新增用例
  - 证据：`account-paste.test.ts` 22 项通过（新增仅缺凭据判定、去重优先、跨路由标志校验与未带标志 422、CSV 空凭据写回与未提供列不追加、空凭据本地账号创建、`contract.test.ts` 6 项通过；设计文档验证记录）
  - 状态：DONE
  - 下一步：待用户验收
  - 阻塞：无
- T-02：缺凭据账号外部操作拦截
  - AC：AC-08
  - 依赖：T-01
  - 范围：`apps/server/src/accounts/repository.ts`（或凭据校验 helper）、`domains/sync.ts`、`accounts/sync-runs.ts`、`routes/accounts.ts`、`nameservers/service.ts`、`dnssec/service.ts` 等凭据读取与错误映射
  - 完成：空凭据/缺凭据账号在测试、同步、批量同步与账单/NS/DNSSEC 入口返回可读 `CREDENTIALS_MISSING` 或同步项失败消息，不发出外部请求；现有可解密凭据账号行为不变
  - 验证：服务端测试断言错误码/消息、账号状态未变且未调用外部请求
  - 证据：`credentialsCompleteFor` + `accountCredentials` 统一拦截，测试/同步/账单路由 422 `CREDENTIALS_MISSING`，同步任务项失败消息可读、账号仍 `unknown`、`fetch` spy 未调用；隔离 E2E 账号页“测试连接”提示缺少凭据；实际入口只读确认账号列表仍为“未检查”
  - 状态：DONE
  - 下一步：2027-01-01 用户验收通过，提交并同步
  - 阻塞：无
- T-03：预览页开关、确认文案与 API 客户端
  - AC：AC-01、AC-02、AC-03、AC-07、AC-09（闭环表现）
  - 依赖：T-01
  - 范围：`apps/web/src/api/client.ts`、`apps/web/src/components/AccountImportDialog.tsx`、`AccountPasteView.tsx`（如需行标识展示）、相关样式与 web 测试
  - 完成：预览页开关默认关闭、切换重新校验与失败回滚、重置规则、行/摘要/确认页待补凭据提示、`apply` 携带标志、补齐凭据路径可用；复用共享表格与控件协议
  - 验证：web 定向测试、TypeScript、实际浏览器走查
  - 证据：`AccountImportDialog.tsx` 预览页底栏“重新校验”左侧“不检查完整性并保存”滑动开关与 info 说明按钮（原生 checkbox `role="switch"` + `.account-paste-force-save-toggle`，`返回编辑` 位于底栏最左；共享 `AnchoredPopover` 按需说明，默认不展开，默认关闭、切换重新校验、失败回滚、重置规则、摘要/确认页待补凭据提示、`apply` 携带标志）；`AccountImportDialog.tsx`/`styles.css` 修复 `.field select` 保留 `.select` 右侧居中 chevron 与右避让内边距，单账号下拉不再错位；`countMissingCredentialRows` 与预览表 web 单测通过（web 全量 319 项）；隔离 E2E 11 项（含模拟校验失败回滚、键盘切换、`role="switch"`、`toggleInFooter=true`/`toggleInBody=false`、底栏顺序、说明气泡 Esc/关闭/点外、底栏横向溢出 0）与 Edge 实际入口只读走查（单账号下拉箭头、底栏顺序、开关位置、info 气泡文本/定位、说明默认不展开）通过
  - 状态：DONE
  - 下一步：2027-01-01 用户验收通过，提交并同步
  - 阻塞：无
- T-04：契约、文档与完整验证
  - AC：AC-06、AC-07、AC-09、AC-10
  - 依赖：T-01、T-02、T-03
  - 范围：`docs/design/openapi.json`、设计/规格/`DESIGN.md`/表格组件说明/`README.md` 索引、隔离 E2E 脚本（仓库外）
  - 完成：`pnpm openapi:generate`、`pnpm check`、`pnpm build` 通过；隔离实例 E2E 完整通过；实际入口只读走查与保模式重启复核通过；用户验收后提交同步
  - 验证：完整命令与真实入口走查记录
  - 证据：`pnpm openapi:generate` 更新 `docs/design/openapi.json`；`pnpm check` 通过（shared 83、server 549+2 skipped、desktop 21、web 319、ops 30、windows 5、electron 6；UI 一致性通过；Biome 仅既有警告 300 warnings/2 infos）；`pnpm build` 通过（395.65 kB min / 122.04 kB gzip，构建 `myd1pz0q-lux0gvis`）；隔离 E2E 11 项通过且日志无 error/凭据；实际入口构建 `myd1pz0q-lux0gvis` 只读走查通过、单账号表单下拉箭头右侧居中、底栏顺序“返回编辑 → … → 开关组 → 重新校验 → 应用所选”（`role="switch"`、`34×20`、标签“不检查完整性并保存”、页面/弹窗/底栏横向溢出 0）、info 气泡 `[1039,572,340,232]` 位于弹窗内且默认不展开、真实账号目录 10 个文件 SHA-256 未变、控制台 0 错误；常驻服务 `lan`/`0.0.0.0:8765`/`password`/`buildChanged=false`、PID 6544 `MainWindowHandle=0`、健康 200；截图存档但当前模型无法读取图片（仅 DOM/指标核对）
  - 状态：DONE
  - 下一步：已完成
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认“预览页开关，默认关闭”、反馈“放在底部应用所选底栏”“不检查完整性并保存”滑动开关、以及最终反馈“开关说明收进 info、和返回编辑交换位置”；设计开关状态 | `AccountImportDialog.tsx` 预览页底栏、info 气泡与重置逻辑 | web test + E2E + 实际入口只读 | 隔离 E2E 11 项：底栏顺序最左“返回编辑”、开关组在“重新校验”左侧（`role="switch"`、`34×20`）、标签“不检查完整性并保存”、默认关闭、键盘 Space 切换、返回编辑重置；info 按钮 32×32、打开聚焦关闭按钮、Esc/关闭回焦、点外不关闭弹窗且不抢焦点；底栏无帮助文本、正文仅通用说明；实际入口确认底栏顺序、开关 `aria-checked` false/true/false、说明气泡 `[1039,572,340,232]` 文本与定位、默认不展开；关闭/重开默认关闭由 reset 逻辑与走查覆盖 | PASS |
| AC-02 | SPEC-0066/0068 现有行为与用户确认 | `account-paste.ts`、预览页 | server/web test + E2E | server 既有 18 项回归 + 新关闭态断言通过；隔离 E2E 与 Edge 只读预览显示“已跳过”、不可勾选、原因可见 | PASS |
| AC-03 | 用户确认“仅新账号缺凭据”；设计判定表 | `account-directory.ts` 的 `missingOnly`、`account-paste.ts` | server test + E2E | server 测试覆盖各注册商缺凭据新账号与 Mock-only；隔离 E2E 与 Edge 只读预览显示“新建 / 待补凭据”、自动勾选、说明含强制保存；关闭恢复跳过 | PASS |
| AC-04 | 设计判定表与边界 | `account-directory.ts`、`account-paste.ts` | server test | server 测试：缺账号/注册商、非法 endpoint、OpenProvider token+password 冲突、Wix 非法 domains、已有空凭据 live 账号仍 `invalid` 且 `missingCredentials=false` | PASS |
| AC-05 | 设计去重优先级 | `account-paste.ts` 去重循环 | server test | server 测试：完整凭据在前/在后均胜出并说明保留行，两行均缺时后行胜出，关闭时缺凭据行仍 `invalid` 不参与去重 | PASS |
| AC-06 | 用户确认“写 CSV + 创建本地账号”；现有回滚规则 | `account-paste.ts`、`row-save.ts`、`accounts/live.ts` | server test + E2E | server 路由测试与隔离 E2E：CSV 空白凭据、未提供列不追加、`.bak`、本地空凭据 `unknown`、导入列表 `missing`/`hasCredentials=false` 且非待移除；既有回滚/`CONFIG_CHANGED` 测试通过 | PASS |
| AC-07 | 设计请求契约与防绕过 | shared schema、`account-paste.ts`、`AccountImportDialog.tsx` | server/web test + E2E 请求体断言 | server 测试：validate/apply 需带 `allowMissingCredentials`，未带时 422 `IMPORT_ROW_NOT_IMPORTABLE` 且不写；隔离 E2E 确认页计数/提示与 `apply` 结果一致；模拟校验失败时底栏开关恢复关闭并保留旧预览与错误提示 | PASS |
| AC-08 | 设计外部操作拦截 | `accounts/repository.ts`、`security/credentials.ts`、路由错误映射 | server test + E2E | server 测试：`POST /test`、`POST /:id/sync`、`GET /:id/billing` 返回 422 `CREDENTIALS_MISSING`，批量同步项失败含“缺少凭据”，`fetch` 未被调用、状态仍 `unknown`；隔离 E2E 账号页 toast 提示缺少凭据；补凭据前批量粘贴仍跳过（server 边界用例） | PASS |
| AC-09 | 设计补齐凭据闭环 | 配置行编辑/批量粘贴更新复用、凭据校验 | server test + E2E | server 路由测试：补 `api_key` 后更新成功、凭据可读、导入列表 `hasCredentials=true`；隔离 E2E 编辑配置行补填后 CSV/本地账号凭据恢复且导入列表不再是缺少凭据；未访问真实网络 | PASS |
| AC-10 | 仓库验证门禁与常驻服务保护 | 全仓验证、OpenAPI、隔离 E2E、实际入口 | 命令 + 截图 + 运维状态 | `pnpm check` 通过（shared 83、server 549+2 skipped、desktop 21、web 319、ops 30、windows 5、electron 6；UI 一致性通过；Biome 300 warnings/2 infos）；`pnpm build` 395.65 kB/122.04 kB gzip（构建 `myd1pz0q-lux0gvis`）；隔离 E2E 11 项通过（含单账号下拉箭头、底栏顺序、说明气泡交互）、日志无 error/凭据、无未预期控制台错误（2 条预期内失败资源日志）；实际入口构建 `myd1pz0q-lux0gvis` 只读走查通过、单账号下拉箭头居中、底栏横向溢出 0、info 气泡定位/文本正确、真实账号目录 10 文件哈希未变、控制台 0 错误；服务 `lan/password/0.0.0.0:8765`/`buildChanged=false`/PID 6544 `MainWindowHandle=0`/健康 200 | PASS |

### 规格变更记录

- 2027-01-01：建立规格草案；用户确认保存落点“写 CSV + 创建本地账号”、放宽范围“仅新账号缺凭据”、开关位置“预览页默认关闭”；用户确认设计与本规格后进入实现。
- 2027-01-01：完成 T-01–T-04 并验证（`pnpm openapi:generate`、`pnpm check`（shared 83、server 549+2 skipped、desktop 21、web 319、ops 30、windows 5、electron 6）、`pnpm build` 122.03 kB gzip、隔离 E2E 9 项、实际入口构建 `mycjd5mc-sj85rvw2` 只读走查与保模式重启），状态改为 Implemented（待用户验收）；截图存档但当前模型无法读取图片，未做像素级视觉复核。
- 2027-01-01：用户反馈“复选框放在底部比较合适，例如底栏应用所选底栏”；将开关移至预览页底栏左侧，底栏保留简短提示、正文保留完整说明；修订 AC-01，重新通过 `pnpm check`、`pnpm build`（构建 `myckglcj-kqisfh0a`）、隔离 E2E 9 项（新增底栏位置与底栏溢出断言）与实际入口只读走查（真实账号目录 10 文件哈希未变、控制台 0 错误），待用户验收；记录会话期间真实 `ultahost.csv` 有一次非本次操作产生的更新，未触碰或回滚。
- 2027-01-01：用户反馈“提供不检查完整性并保存的开关代替原来的复选框”，并确认批量模式读取已配置账号信息与敏感字段前缀展示“不做”；将底栏复选框替换为 `role="switch"` 滑动开关（34×20、标签“不检查完整性并保存”，仍仅放宽新账号缺凭据，仍校验身份与格式），修订 AC-01；重新通过 `pnpm check`（300 warnings/2 infos）、`pnpm build`（构建 `myclyacg-f6ruxgqf`）、隔离 E2E 9 项与实际入口只读走查（真实账号目录 10 文件哈希未变、控制台 0 错误、服务 PID 12876 `MainWindowHandle=0`），待用户验收。
- 2027-01-01：用户反馈单账号添加表单下拉箭头错位、开关说明不必常驻（收进 info 按需查看）、开关与“返回编辑”交换位置；修正共享 `.field select` 保留 `.select` 右侧居中 chevron 与右侧避让内边距，将底栏最左改为“返回编辑”、开关组移到“重新校验”左侧，去掉底栏/正文常驻开关说明并增加 32×32 info 按钮与共享 `AnchoredPopover` 说明气泡（Esc/关闭回焦、点外不抢焦点且不关闭外层弹窗），修订 AC-01/AC-10 与 T-03/T-04、RTM；重新通过 `pnpm check`（300 warnings/2 infos）、`pnpm build`（395.65 kB min / 122.04 kB gzip，构建 `myd1pz0q-lux0gvis`）、隔离 E2E 11 项与实际入口只读走查（单账号下拉箭头居中、底栏顺序、info 气泡 `[1039,572,340,232]` 位于弹窗内、真实账号目录 10 文件哈希未变、控制台 0 错误、服务 PID 6544 `MainWindowHandle=0`）；2027-01-01 用户验收通过，按仓库规范提交并同步。
