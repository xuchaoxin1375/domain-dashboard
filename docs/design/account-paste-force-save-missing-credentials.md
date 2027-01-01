# 批量粘贴缺少凭据强制保存设计

- 状态：Accepted（2027-01-01 用户确认保存落点为“写 CSV + 创建本地账号”、仅放宽“新账号缺凭据”、预览页开关默认关闭，并确认本设计与 [SPEC-0069](../specs/0069-account-paste-force-save-missing-credentials.md) 后实现；同日按用户反馈将开关从预览内容区移至预览页底部操作栏，再改为“不检查完整性并保存”滑动开关；随后按用户反馈修正单账号表单下拉箭头、把开关说明收进 info 按需气泡并将开关与“返回编辑”交换位置；用户确认批量模式“读取已配置账号信息”与敏感字段前缀展示不做；2027-01-01 用户验收通过）
- 日期：2027-01-01
- 关联：[SPEC-0069](../specs/0069-account-paste-force-save-missing-credentials.md)、[SPEC-0068](../specs/0068-account-paste-provided-fields.md)、[SPEC-0066](../specs/0066-account-paste-skip-and-grid.md)、[SPEC-0064](../specs/0064-account-batch-paste-import.md)、[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)、[账号配置“新增账号配置”入口与单账号/批量双页签设计](account-config-add-flow.md)、[前端表格设计与开发规范](frontend-table-design.md)、[DESIGN.md](../../DESIGN.md)

## 问题

- 批量粘贴中，新账号缺少 `api_key`、`api_token`、`password` 等必填凭据时会被判为 `invalid`，预览页显示“已跳过”，无法保存到配置 CSV 或本地账号。
- 已有账号缺少凭据时，[SPEC-0066](0066-account-paste-skip-and-grid.md) 已按本地凭据补齐；跳过的主要是尚未建立凭据的新账号（例如只知道注册商与账号、准备稍后再补 Token）。
- 用户需要在预览阶段显式选择是否接受这类缺少凭据的新账号，而不是被迫先填齐凭据；同时不能放开缺身份字段、凭据格式非法或身份冲突等会破坏 CSV/账号身份的行。

## 已确认决策

- 保存落点：强制保存行写回配置 CSV，并同时创建本地 live 账号；凭据留空，不测试连接、不同步域名。
- 放宽范围：仅放宽“新账号缺少凭据”；缺 `provider`/`account`、显式非法凭据、身份冲突、已有账号缺凭据等仍按原规则跳过。
- 开关位置：只在批量粘贴预览页显示，默认关闭，不跨会话或批次记住；最终为预览页底栏“重新校验”左侧的滑动开关，底栏最左为“返回编辑”，文案“不检查完整性并保存”，仅放宽新账号缺凭据；说明放在开关旁的 info 按需气泡。
- 明确不做：批量模式读取已配置账号信息、敏感字段前缀展示与直接读取编辑（用户 2027-01-01 确认不做）。
- 不新增 `AccountPasteAction` 枚举值、不新增数据库迁移、不改变文件上传覆盖、逐行 CSV 编辑与单账号添加的规则。

## 目标与非目标

- 目标：预览页底栏“重新校验”左侧提供“**不检查完整性并保存**”滑动开关与 info 说明按钮（仅放宽新账号缺凭据，仍校验身份与格式）；开启并重新校验后，仅凭据缺失的新账号成为可勾选的 `create` 行并明确标注“待补凭据”；应用后 CSV 与本地账号按选定落点保存；后续外部操作在补齐凭据前被明确拦截。
- 目标：关闭开关时保持现有校验、预览、勾选与应用行为完全不变。
- 非目标：不做凭据占位值、伪造凭据、自动向注册商创建 API Token 或后台补全。
- 非目标：不做批量模式读取已配置账号、敏感字段前缀展示或直接读取编辑（用户确认不做）。
- 非目标：不新增账号状态枚举、筛选条件、列表列或“缺少凭据”徽标；账号列表继续显示“未检查”。
- 非目标：不改变单账号添加、文件上传覆盖、逐行 CSV 编辑的“缺少凭据不可导入”语义。
- 非目标：不新增暂停/取消等长任务控制；本流程仍为一次性校验与事务应用。

## 机制

```mermaid
flowchart TD
  A["预览页开关<br>默认关闭"] --> B["携带 allowMissingCredentials<br>重新校验"]
  B --> C{"新账号且仅缺凭据？"}
  C -- "否（缺身份/格式非法/冲突/已有账号）" --> D["保持 invalid：已跳过"]
  C -- "是，开关关闭" --> D
  C -- "是，开关开启" --> E["create + missingCredentials<br>自动勾选并标注待补凭据"]
  E --> F["写回 CSV 缺凭据列留空<br>创建本地 live 账号（空凭据占位）"]
  F --> G["测试/同步/账单/NS/DNSSEC<br>统一检查凭据并提示补齐"]
  G --> H["补齐凭据后重新保存<br>恢复外部操作"]
```

- 开关只影响服务端分析时的判定分支；表头、列映射、去重、目标文件解析、勾选作用域与写入事务仍复用现有流程。
- 凭据补齐前的账号保持 `status=unknown`，账号页不显示新状态；任何需要凭据的外部操作都在调用注册商 API 前被拦截。

## 接口与判定契约

### 请求与行响应

- `accountPasteValidateRequestSchema` 与 `accountPasteApplyRequestSchema` 增加可选 `allowMissingCredentials?: boolean`；仅显式为 `true` 时放宽，缺省或 `false` 保持现状。单账号添加、上传覆盖与逐行编辑不传该字段。
- `accountPasteRowResultSchema` 增加可选 `missingCredentials?: boolean`；服务端对强制保存的新建行返回 `true` 并附可读说明，其余行省略或为 `false`。
- `summary.create` 包含强制保存行；不新增汇总字段。前端按行上的 `missingCredentials` 统计“其中 N 行缺少凭据（待补凭据）”。
- OpenAPI 快照通过 `pnpm openapi:generate` 重新生成；既有请求体不需要改动即可保持旧行为。

### 仅缺凭据的判定

服务端在 `CredentialResult` 内区分“仅缺少必填凭据”与“格式/组合非法”。只有前者且其余前置校验全部通过、`allowMissingCredentials === true`、本地不存在同身份 live 账号时，才把该行从 `invalid` 改为 `create` 并标记 `missingCredentials=true`；原因保留用于说明。

| 注册商 | 可强制保存的凭据缺失 | 仍不可强制 |
| --- | --- | --- |
| Spaceship | 缺 `api_key` 或 `api_secret` | — |
| Hostinger | 缺 `api_token`/`token`/`api_key` | — |
| NameSilo、Ultahost | 缺 `api_key`/`api_token` | — |
| Wix | 缺 `api_key` 或 `account_id` | `domains` 含无效域名或超过上限（即使同时缺凭据） |
| Dynadot | 缺 `api_key` 或 `api_secret` | — |
| OpenProvider | 未填 `password` 且未填 `api_token` | 非法或不受支持的 `endpoint`；`password` 与 `api_token` 同时填写 |

以下情况即使在开关开启后也保持 `invalid`：

- 缺 `provider`、`provider` 不受支持、缺 `account`、账号或显示名超长、列数与表头不一致。
- 显式填写了格式非法或互相冲突的凭据，包括不支持的 OpenProvider `endpoint`、OpenProvider 同时填写 `password` 与 `api_token`、Wix 的非法或超限 `domains`。
- 本地已存在同身份 live 账号且缺凭据（按“仅新账号”确认范围）；本地存在多个同身份 live 账号。
- 目标文件无法确定或解析失败（沿用现有批次提示/逐行跳过规则）。

Mock 账号不计入 live 身份匹配；同身份仅有 Mock 时仍按新账号处理，与现有规则一致。

### 去重优先级

- 强制保存行参与同身份去重，但**完整凭据行优先于缺少凭据的强制行**：无论完整凭据行位于强制行之前还是之后，完整凭据行胜出，强制行标 `deduped` 并说明保留的是第几行。
- 两行都缺少凭据且都满足强制条件时，沿用现有“后出现的有效行覆盖前面的有效行”规则。
- 完整凭据行的 `create`/`update`/`unchanged` 判定不受强制行影响，现有去重说明保持原样。

### 写回与本地账号

- CSV 写回复用 `replacementValues` 与现有合并/备份/原子替换逻辑：强制保存行按粘贴表映射写入；缺失凭据列为空，粘贴表未提供的列不追加，目标已有但未提供的列不覆盖原表头；覆盖前仍生成当日 `.bak`，新建目标文件不备份。
- 本地账号创建复用 `applyParsedImportRow`：强制保存行以空凭据对象 `{ apiKey: "", apiSecret: "" }` 加密存储，`status=unknown`，不调用测试连接或同步接口；不新增数据库迁移。
- 强制保存行在内部记为 `hasCredentials=false`、`missingCredentials=true`；普通新建/更新行仍为 `hasCredentials=true`。应用的数据库事务与 CSV 回滚规则不变；`CONFIG_CHANGED`、写文件失败或数据库失败时整批回滚。
- 导入列表与 CSV 真源保持一致：强制保存后该 CSV 行在导入列表仍显示“缺少凭据”，但本地已有同身份账号，因此不会进入“待移除账号”。

### 缺少凭据账号的外部操作

- 凭据读取入口（`accountCredentials`）解密后按注册商校验凭据完整性；空凭据或缺必填字段时不返回凭据，改为抛出可读的 422 `CREDENTIALS_MISSING` 错误：“该账号缺少凭据，请先在账号配置中补齐凭据并保存后重试。”
- 测试连接、单账号同步、批量同步/同步新增账号、账单查询、NS 变更与 DNSSEC 等入口均透传该错误，不在 catch 中改写成“无法解密”，也不向注册商发出外部请求。
- 批量同步任务中该项标记失败并记录该消息，其他账号继续；该账号在同步前仍是“未检查”。不新增账号页状态、筛选或列，也不单独从“同步新增账号域名（N）”计数中排除。
- 在补齐凭据前，该账号再次出现在批量粘贴中按“已有账号缺凭据”保持跳过；通过编辑配置行或批量粘贴显式填写缺失凭据保存后，CSV 与本地账号凭据更新，导入列表不再显示缺少凭据，账号恢复可测试/同步。

## 界面

### 参考实现与复用清单

- 参考实现：`apps/web/src/components/AccountImportDialog.tsx` 的批量粘贴预览/确认视图（`renderPasteView` 的 `.import-summary`、`.account-paste-targets`、`.import-toolbar`、`.field-help`、`.remove-confirm-view`/`.alert.alert-info` 结构）及 `resetPasteState`/`clearPastePreviewState`/`handleValidatePaste`/`confirmPasteApply` 状态流。
- 参考实现：`apps/web/src/components/AccountPasteView.tsx` 的 `AccountPastePreviewTable`，继续复用 `ACCOUNT_PASTE_TABLE_COLUMNS`、`useColumnWidths("account-import-dialog:paste-preview")`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`、44px `.col-check` 选择列、`.import-cell-text`、`.import-action` 与 `ProviderBadge`。
- 复用原语：项目 `Icon`；原生 checkbox + label 可访问结构（`role="switch"`、`aria-checked`、原生键盘 Space 切换）；`.icon-btn` info 按钮与共享 `AnchoredPopover` 说明气泡（复用 `AccountPasteGrid` 字段说明的 `.filter-help-head`/`.filter-help-close`/`.popover-body`/`.account-paste-field-help-text` 结构，不新写浮层定位或近似气泡样式）；`.alert.alert-info` 确认提示；`.remove-account-list`/`.remove-account-item`/`.remove-account-count` 确认视图结构；现有 `.btn` 按钮与 `.import-footer` 底栏。仅补 `.account-paste-force-save`/`.account-paste-force-save-toggle` 与说明气泡间距等语义适配样式（34×20 轨道与 14px 滑块、`--c-primary`/`--c-surface`/`--c-border-strong`/`--c-text-3` 令牌、focus ring 与禁用态、复用全局 reduced-motion 处理），不新增近似表格、私有表头或一次性 `.xxx-table` CSS。
- 参考实现：单账号添加表单的注册商下拉复用现有 `.select` 右侧居中 chevron 与 `padding-right: 30px`，修正共享 `.field select` 覆盖 `background` 简写导致的箭头定位与右侧避让失效；不在组件内另写箭头样式。
- 与参考实现的差异：预览页增加开关与 info 说明按钮；底栏“返回编辑”置于最左侧，开关组位于“重新校验”左侧；摘要增加“其中 N 个待补凭据”；强制保存行的结果仍复用“新建”标签，说明列由服务端文案注明缺少字段与待补凭据；确认页增加缺少凭据行的数量/后果提示与行内文字标记。不新增列、动作枚举、弹窗或样式体系。

### 预览页开关与状态

- 位置：批量粘贴预览页**底部操作栏（“应用所选”所在 `.import-footer`）**；底栏从左到右为“返回编辑”（原开关最左位置）→ 已选摘要/清除选择 → 弹性留白 → 开关组（原“返回编辑”位置，位于“重新校验”左侧）→“重新校验”→“应用所选”。开关组展示可点击 label + 滑动开关（`input type="checkbox" role="switch" aria-checked`，34×20 轨道/14px 滑块）“**不检查完整性并保存**”与紧邻的 32×32 `.icon-btn` info 按钮；不再常驻底栏简短提示或正文开关说明，完整规则按需在共享 `AnchoredPopover` 气泡中查看：仅放宽新账号缺少凭据的行、仍校验账号/注册商与凭据格式（缺账号/注册商、格式非法、冲突与已有账号缺凭据仍跳过），强制保存只写 CSV 并创建空凭据本地账号、不测试连接/不同步、补齐前不能测试连接/同步或执行其他外部操作，默认关闭、切换后重新校验、返回编辑后恢复关闭。预览正文保留原有通用勾选/更新说明（`默认自动勾选全部“新建/更新”行…`），不再夹带开关说明。
- info 按钮：`aria-label`/`title` 为“不检查完整性并保存说明”，`aria-haspopup="dialog"`、`aria-expanded`、`aria-controls` 与气泡同步；点击/键盘 Enter/Space 打开并聚焦气泡关闭按钮，气泡固定向上展开（弹窗内避让正文/底栏边界）；Esc 由捕获阶段优先关闭气泡（不关闭外层弹窗）并回焦 info 按钮，关闭按钮同样回焦，点击气泡外关闭且不抢焦点、不关闭外层弹窗；底栏与预览内容区、确认页与编辑页不重复渲染开关或说明气泡。底栏 `flex-wrap` 在较窄宽度下可换行且不产生横向溢出。
- 默认关闭；打开新增视图、返回编辑、修改/撤销/重做/清空粘贴内容、重新校验/应用确认切换、重新打开弹窗或重新进入批量模式后恢复关闭并关闭说明气泡；不写入 localStorage 或其他持久化设置。
- 切换开关时使用当前粘贴表与新的标志重新调用 `validate`：校验中禁用开关与重复触发，成功后更新结果并按现有规则自动勾选全部 `create/update`（含强制保存行），清空当前搜索；失败时恢复原开关值与旧预览，并在预览页显示错误。
- 关闭开关重新校验后，强制保存行恢复为 `invalid/已跳过`，原自动勾选被清除；筛选/搜索内勾选作用域、摘要、确认按钮计数与实际请求体保持一致。
- 确认页冻结校验时的标志；`apply` 请求体携带 `allowMissingCredentials: true`（仅当当前校验启用了该标志）。未开启时不发送 `true`。

### 失败与恢复

- `validate` 切换开关失败：保留旧校验结果与旧开关值，显示可读错误，可再次切换重试。
- `apply` 请求缺少标志或标志不匹配：服务端重新分析会判强制行不可应用，返回 422 `IMPORT_ROW_NOT_IMPORTABLE` 且不写 CSV/数据库；前端保留预览/确认状态并提示重新校验。
- `CONFIG_CHANGED`：沿用现有冲突提示与“重新校验”路径；强制保存行不例外。
- 补齐凭据前外部操作：返回 422 `CREDENTIALS_MISSING` 或同步任务项失败消息，明确指向“编辑账号配置补齐凭据”；不修改账号状态为认证失败，不发出注册商请求。

## 回滚

- 不新增数据库列或持久化设置，回退代码即可恢复旧的批量粘贴行为；已强制保存的本地账号凭据为空，回退后外部操作会因凭据缺失失败，但 CSV 行仍是缺凭据行，可通过编辑配置行补齐或移除。
- 应用失败沿用 `.bak` 备份恢复 CSV 与整批回滚；成功写入后需恢复旧配置时使用既有备份。
- 去掉 `allowMissingCredentials` 参数后旧客户端行为不变；新参数与 `missingCredentials` 均为可选字段。

## 验证计划

- 服务端单测：开关关闭现状不变；开启后仅缺凭据新账号 `create`（覆盖各注册商缺失字段与 OpenProvider 密码/Token 边界）；缺身份/非法 endpoint/Token+密码冲突/Wix 非法 domains/同身份多 live/已有账号缺凭据仍 `invalid`；完整凭据行去重优先；CSV 空凭据写回、未提供列不追加、本地账号创建及状态；未带标志 apply 拒绝；空凭据账号测试/同步/账单等不调用外部 API 且返回可读错误；补齐凭据后恢复。
- Web 单测：开关默认关闭、重置、切换重新校验与失败回滚；请求体携带 `allowMissingCredentials` 与预览行 `missingCredentials` 展示/摘要统计/确认页提示；单账号添加与上传覆盖不带该字段。
- 契约与构建：`pnpm openapi:generate` 更新 `docs/design/openapi.json`；`pnpm check`、`pnpm build` 通过。
- 隔离实例端到端：单账号添加注册商下拉箭头定位与右避让；开关关闭→开启→预览与勾选→说明气泡打开/Esc/关闭/点外→确认→应用 CSV/本地账号→账号页测试/同步错误提示→编辑配置行补凭据→恢复；底栏顺序与溢出；日志无凭据/错误，浏览器控制台 0 错误。
- 实际入口只读走查：保模式重启加载新构建，打开单账号添加检查下拉箭头，打开批量粘贴预览并切换开关、检查底栏顺序与 info 气泡（不应用、不写真实配置）；检查 `node scripts/ops.mjs status --json` 的 `mode`/`bindHost`/`port`/`authMode`/`buildChanged=false` 与无可见窗口；表格宽度、开关与说明气泡在 1280 与更宽视口不溢出。

## 验证记录（2027-01-01）

- 服务端：`apps/server/test/account-paste.test.ts` 22 项通过（新增：开启开关仅放宽各注册商缺凭据新账号、缺身份/非法 endpoint/OpenProvider token+password 冲突/Wix 非法 domains/已有空凭据 live 账号仍 `invalid`、完整凭据重复行优先、跨路由 `allowMissingCredentials` 校验与未带标志 422 拒绝、CSV 空凭据写回/未提供列不追加、本地空凭据账号创建、测试连接/同步/账单/批量同步拦截且 `fetch` 未调用、补齐凭据恢复、导入列表与待移除不误报）；`contract.test.ts` 6 项通过（含 OpenAPI 快照与错误码表一致）。
- 全仓：`pnpm check` 通过（typecheck、Biome 仅既有警告 300 warnings/2 infos、UI 一致性扫描通过、shared 83、server 549 + 2 skipped、desktop 21、web 319、ops 30、windows 5、electron 6）。
- 契约与构建：`pnpm openapi:generate` 更新 `docs/design/openapi.json`；`pnpm build` 通过，首屏 395.65 kB min / 122.04 kB gzip，最终构建 `myd1pz0q-lux0gvis`。
- 隔离实例 E2E（`http://127.0.0.1:18768/`，临时数据目录，Playwright Chromium 1280×900，11 项检查全部通过）：
  - 单账号添加表单注册商下拉：`backgroundPosition` 为 `calc(100% - 9px) 50%`、`backgroundRepeat=no-repeat`、`padding-right=30px`、高 36px，自定义 chevron 位于右侧垂直居中且文字有右侧避让。
  - 开关为底栏“重新校验”左侧滑动开关（`role="switch"`，文案“不检查完整性并保存”，`34×20` 轨道/滑块），底栏顺序为“返回编辑 → 已选摘要/清除选择 → 留白 → 开关组 → 重新校验 → 应用所选”，最左为“返回编辑”；默认关闭，无底栏简短提示与正文开关说明，正文保留通用勾选/更新说明；缺 `api_key` 的新账号显示“已跳过”、不可勾选。
  - info 按钮（32×32，`aria-label=不检查完整性并保存说明`）打开共享 `AnchoredPopover` 说明气泡，包含仅放宽新账号缺凭据、仍校验身份与格式、补齐前不可测试/同步、返回编辑恢复关闭等完整说明；打开聚焦关闭按钮，Esc 关闭且回焦 info 按钮（外层弹窗保持打开），关闭按钮回焦，点外关闭不抢焦点且不关闭外层弹窗。
  - 切换开关时模拟校验接口失败：显示错误、开关恢复关闭、旧预览（1 个已跳过、不可勾选）保留。
  - 键盘 Space 切换滑动开关后自动重新校验，摘要显示“1 个新建 / 1 个待补凭据”，行说明含“已允许强制保存”，行复选框可用并自动勾选；开关仅位于底栏（`toggleInFooter=true`、`toggleInBody=false`），说明气泡不常驻，页面/弹窗/底栏横向溢出均为 0，预览表仍使用共享 `.data-table`。
  - 返回编辑后重新校验，开关恢复关闭且缺凭据行恢复“已跳过”。
  - 再次开启并确认：确认页显示“其中 1 行缺少凭据”与“新建 · 待补凭据”，应用后 `namesilo.csv` 写入空 `api_key` 行并生成 `.bak`，本地 live 账号创建为 `status=unknown` 且凭据密文解密为空对象，导入列表该行显示 `action=missing`、`hasCredentials=false` 且不进入待移除。
  - 账号页“测试连接”显示“连接测试失败 / 缺少凭据”，服务端未发出外部请求；编辑配置行补填 `api_key` 并保存后，CSV 更新、导入列表 `hasCredentials=true`、本地账号凭据解密为新值。
  - 浏览器无未预期控制台/页面错误（仅 2 条预期内资源日志：模拟校验失败的 503 与缺凭据账号测试连接的 422）；隔离服务日志无 error 级记录、无凭据值；截图 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-force-save-e2e/evidence/single-add-select-1280.png`、`preview-off-1280.png`、`preview-info-1280.png`、`preview-on-1280.png`、`confirm-1280.png`。
- 实际入口只读走查（`http://127.0.0.1:8765/accounts`，Edge 已登录会话，构建 `myd1pz0q-lux0gvis`）：
  - 打开“账号配置 → OpenProvider → 新增账号配置”单账号表单：注册商下拉 `backgroundPosition=calc(100% - 9px) 50%`、`backgroundRepeat=no-repeat`、`paddingRight=30px`，chevron 右侧垂直居中；截图 `actual-single-add-select.png`。
  - 切到批量模式，粘贴只读占位行 `openprovider / readonly-force-probe / 只读探针` 并校验：底栏顺序为“返回编辑（x=224）→ 已选摘要 → 留白 → 开关组（x=974）→ 重新校验（x=1172）→ 应用所选（x=1258）”；滑动开关关闭时（`role="switch"`、`aria-checked=false`）摘要“1 个已跳过”、行不可勾选；开启后（`aria-checked=true`）摘要“1 个新建 / 1 个待补凭据”、行自动勾选；关闭开关恢复“1 个已跳过”。未点击“应用所选”，未写入真实配置。
  - 开关说明默认不展开（无底栏帮助文本，正文仅保留通用勾选/更新说明）；点击 32×32 info 按钮打开 `role="dialog"` 气泡，`placement=above`、锚定 info 按钮、矩形 `[1039,572,340,232]` 位于弹窗与正文范围内且不越出视口；文本含“开启后仅放宽新账号缺少凭据的行…仍校验账号、注册商与凭据格式…”“强制保存只写入配置 CSV 并创建未配置凭据的本地账号…补齐凭据前不能测试连接、同步…返回编辑后恢复关闭”；打开时焦点在关闭按钮，关闭后回焦 info 按钮（`aria-expanded=false`）。
  - 页面横向溢出 0、弹窗横向溢出 0、底栏横向溢出 0；关闭弹窗后真实账号目录 `C:/Users/Administrator/Desktop/deploy_configs/domain_accounts` 的 10 个文件大小与 SHA-256 全部未变（会话期间 `ultahost.csv` 已有一次非本次操作产生的更新，未触碰或回滚）；浏览器控制台错误 0；截图 `actual-readonly-preview-off.png`、`actual-readonly-preview-info.png`、`actual-readonly-preview-on.png`。
  - 当前模型无法读取图片，截图为用户查看留档；文案、状态与几何指标通过 DOM/文本断言核对，未做像素级视觉复核。
- 常驻服务：保模式重启后 `node scripts/ops.mjs status --json` 为 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 6544 `MainWindowHandle=0`，健康接口 200；服务日志无 error 级记录。
