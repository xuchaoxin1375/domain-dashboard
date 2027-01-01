# 账号配置“新增账号配置”入口与单账号/批量双页签设计

- 状态：Accepted（2027-01-01 用户确认按此实现；同日用户纠正入口位置：保留在各注册商文件页签工具栏内并改名为“新增账号配置”，不提升到路径行；已按纠正实现并重新验证，2027-01-01 用户验收通过；后续批量模式网格滚动与缺字段补齐/跳过见 [批量粘贴网格滚动与缺字段行补齐/跳过设计](account-paste-skip-and-grid.md) / [SPEC-0066](../specs/0066-account-paste-skip-and-grid.md)）
- 日期：2027-01-01
- 关联：[SPEC-0065](../specs/0065-account-config-add-flow.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[前端表格设计与开发规范](frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 当前“账号配置”弹窗按配置文件分成多个注册商 CSV 页签，每个文件页签工具栏都提供“新增配置行”，顶部路径区另有“批量粘贴…”入口。
- “新增配置行”要求先切到目标文件并按原始 CSV 表头逐列填写，用户需要先理解 CSV 列结构才能新增一个账号；批量粘贴则放在顶部另一处入口，新增账号的两个心智路径不统一。
- 用户已确认：将各文件页签工具栏的“新增配置行”改名为“新增账号配置”，入口保留在各注册商文件页签内、不提升到弹窗顶部；点开后在同一弹窗内切换到含“单个账号添加 / 批量模式”两个页签的视图；单个账号添加使用标准字段表单；批量模式复用现有批量粘贴流程；顶部“批量粘贴…”按钮移除，顶部路径区不再提供新增入口。

## 目标与非目标

### 目标

- “账号配置”弹窗每个注册商文件页签工具栏提供一个“新增账号配置”入口，点击后在当前弹窗内切换为“新增账号配置”视图（不叠加第二层模态）；顶部路径区不放入口。
- 新增账号配置视图提供“单个账号添加”和“批量模式”两个页签，切换保留当前会话内的输入与批量网格，关闭视图后清空。
- 单个账号添加使用标准字段表单：选择注册商后填写账号、显示名与按注册商动态显示的凭据字段；提交时复用现有粘贴校验与应用能力，自动定位或新建目标 CSV，原子写回 CSV 并更新本地 live 账号，不测试连接、不同步域名。
- 批量模式完整复用现有批量粘贴流程（直接 Excel 风格网格、默认注册商、撤销/重做、校验预览、筛选内勾选、确认应用、失败保留与回滚），行为不变；2027-01-01 按 [SPEC-0069](../specs/0069-account-paste-force-save-missing-credentials.md) 在该流程预览页底栏“重新校验”左侧增加默认关闭的“不检查完整性并保存”滑动开关与 info 按需说明（底栏最左为“返回编辑”；仅放宽新账号缺凭据），见 [批量粘贴缺少凭据强制保存设计](account-paste-force-save-missing-credentials.md)。单个账号表单复用 `.select` 右侧居中 chevron 与 `.field select` 右避让内边距。
- 现有行编辑（铅笔“编辑配置行”）、待移除账号、导入账号配置上传、全新导入、配置目录修改与文件页签浏览保持原行为。

### 非目标

- 不新增后端接口、不修改共享粘贴契约、CSV 合并/备份/回滚规则与账号身份规则；单个账号添加复用现有 `POST /api/v1/import/accounts/paste/validate` 与 `POST /api/v1/import/accounts/paste/apply`。
- 不恢复已移除的手动“添加账号”入口、独立账号编辑弹窗或 `POST /api/v1/accounts`；不修改数据库结构与迁移。
- 不改变“应用所选（Y）”“移除所选（Y）”“导入账号配置…”“全新导入”的作用域与语义；不改变批量粘贴的校验、去重、Mock 忽略与备份规则。
- 不提供单账号添加的独立预览/确认步骤、草稿持久化或跨刷新恢复。
- 不修改注册商适配器、同步任务、域名/NS/DNSSEC、导出格式与其他页面。

## 入口与视图状态

### 入口调整

- 路径区操作按钮组：移除“批量粘贴…”且不新增“新增配置”等入口；保留“更改目录 / 重新读取 / 导入账号配置…”原位置与样式。
- 文件页签工具栏：移除原“新增配置行”创建行入口及其前端路径（`openCreateRow`、`rowEditor.mode === "create"`，`rowEditor` 仅保留编辑现有行）；在同一位置提供“新增账号配置”次按钮（`plus` 图标），作用于当前文件页签对应的注册商。
- “新增账号配置”在忙碌或当前文件解析失败时禁用并通过 `title` 说明原因，正常时可点击；默认注册商取当前文件页签对应注册商，无则留空；目标文件无法解析或不存在时由提交校验/应用返回可读错误或新建目标 CSV。

### 新增账号配置视图

- 在当前文件页签工具栏点击“新增账号配置”后在**同一 `Dialog` 内**切换为新增视图：`addOpen=true`、`addTab: "single" | "batch"`，默认选中“单个账号添加”；不叠加第二层弹窗。
- 视图顶部复用 `.import-tabs` / `.import-tab` 共享页签样式渲染 `role="tablist"`（`aria-label="新增账号配置方式"`）与两个 `role="tab"` 按钮：“单个账号添加”“批量模式”；Tab 内容使用 `role="tabpanel"` 并以 `aria-labelledby`/`aria-controls` 关联。支持左右方向键、Home/End 在页签间移动并聚焦，Enter/Space 激活；页签使用 roving `tabIndex`。
- 弹窗标题在新增视图为“新增账号配置”，副标题随当前页签变化；批量模式进入确认/应用阶段时沿用既有标题“确认应用粘贴导入”与对应副标题，并隐藏页签条（返回预览后恢复）。
- 取消/关闭新增视图（底部“取消”、弹窗右上角关闭、Esc、遮罩）在非写入中返回“账号配置”主视图并清空单账号表单与批量粘贴状态，焦点回到当前文件页签的“新增账号配置”按钮；在写入/校验中禁止关闭与切换页签，并显示进行中文案。
- 切换两个页签不清空当前会话内的单账号输入、批量网格、校验预览与勾选；关闭新增视图或关闭整个账号配置弹窗后全部重置。切换注册商时隐藏字段的值在当前会话内保留，但提交时只发送当前注册商相关字段。

```mermaid
stateDiagram-v2
  [*] --> main: 打开“账号配置”
  main --> addSingle: 点击当前文件页签“新增账号配置”（默认页签）
  main --> addBatch: 新增视图切到“批量模式”
  addSingle --> addBatch: 切换页签（保留单账号输入与批量状态）
  addBatch --> addSingle: 切换页签（保留批量网格/预览与单账号输入）
  addSingle --> saving: 点击“保存并导入”
  saving --> addSingle: 校验/写入失败（保留输入并显示错误）
  saving --> main: 成功（写 CSV + 更新本地账号并定位目标文件）
  addBatch --> batchFlow: 校验并预览 → 勾选 → 确认应用
  batchFlow --> main: 应用成功
  addSingle --> main: 取消/关闭/Esc
  addBatch --> main: 取消/关闭/Esc（非忙碌）
```

## 单个账号添加

### 字段模型

表单采用与批量粘贴一致的标准字段 `ACCOUNT_PASTE_TEMPLATE_COLUMNS`，字段校验与应用均由现有粘贴校验/应用服务端完成，表单只负责按注册商显示字段、做前置提示与组装单行请求表。

| 字段 | 适用注册商 | 控件 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| 注册商 `provider` | 全部 | 下拉选择（仅 `PROVIDER_AVAILABILITY.available` 的 7 家） | 是 | 打开新增视图时默认取当前文件页签对应注册商，无则留空；空值需用户选择 |
| 账号 `account` | 全部 | 文本输入 | 是 | 1–320 字符；与注册商共同确定唯一身份；OpenProvider 同时作为用户名 |
| 显示名 `label` | 全部 | 文本输入 | 否 | ≤80 字符；省略时已有账号保留原显示名，新账号默认使用账号 |
| `api_key` | Spaceship、NameSilo、Dynadot、Wix、Ultahost | 密码输入 | 是 | 各注册商标注对应 API Key |
| `api_secret` | Spaceship、Dynadot | 密码输入 | 是 | API Secret |
| `api_token` | Hostinger、OpenProvider | 密码输入 | 条件必填 | Hostinger 必填；OpenProvider 与密码二选一 |
| `password` | OpenProvider | 密码输入 | 条件必填 | OpenProvider 与 API Token 二选一；不得同时填写 |
| `account_id` | Wix | 文本输入 | 是 | Wix Account ID |
| `endpoint` | OpenProvider | 文本输入 | 否 | 留空使用默认生产地址；仅允许官方主机，服务端校验 |
| `domains` | Wix | 文本输入 | 否 | 域名清单，逗号/空格/分号分隔；服务端校验域名格式与最多 1000 个 |

- 凭据字段（`api_key`/`api_secret`/`api_token`/`password`）使用 `type="password"`、`autoComplete="off"`，允许粘贴；标签与帮助文本标明对应标准字段名，不把已填写值回显到页面外或日志。
- 所有字段有可见 `<label>`、必填标记（`*` 与 `aria-required`/`required` 语义等效）与 `aria-describedby` 帮助；错误用 `aria-invalid` + `role="alert"` 关联到具体字段，提交时客户端校验失败则聚焦首个错误字段并保留全部输入。
- 客户端辅助模块 `apps/web/src/lib/account-add.ts` 提供纯函数：按注册商返回显示字段与必填规则、校验表单（必填、长度、OpenProvider 密码/Token 互斥与二选一）、将当前注册商相关字段组装为单行 `AccountPasteTable`（复用 `buildPastedAccountTable` 的 `provider` 必填与空列裁剪规则，不发送其他注册商隐藏字段）。服务端仍是最终校验权威，返回消息按可读错误就地展示。

### 提交与落盘

- 底部按钮：“取消”（返回主视图）与主按钮“保存并导入”；保存阶段按钮显示“保存并导入中…”并禁用，关闭/取消/页签切换禁用。
- 点击“保存并导入”：
  1. 客户端校验表单；失败则聚焦首个错误字段，不发请求。
  2. 调用 `POST /api/v1/import/accounts/paste/validate`，请求表只含当前注册商相关列与一行数据；若批次错误或该行 `action="invalid"`，在表单内显示错误消息（保留输入），不调用应用接口。
  3. 若 `action="unchanged"`：显示信息提示“配置与本地账号一致，无需应用。”，不写 CSV、不改库，保留输入与视图。
  4. 若 `action="create"` 或 `"update"`：从响应 `targets` 取该行 `targetFile` 对应目标（文件、哈希/存在性），调用 `POST /api/v1/import/accounts/paste/apply`，`selectedRows=[1]`、`expectedTargets` 仅包含该目标；写入遵循既有规则（已有 CSV 覆盖前生成 `.bak`、新目标按规范名创建；新建行追加，更新行只覆盖明确填写的非空字段并保留未提供旧值，见 [SPEC-0068](../specs/0068-account-paste-provided-fields.md)；事务更新本地 live 账号、失败整体回滚）。
  5. 成功：用响应 `result.list` 刷新弹窗数据，切到目标文件页签并清空搜索、选择、行状态、待移除选择与确认状态；关闭新增视图；在顶部显示结果提示并 Toast（新建/更新数量与目标文件、备份或新建说明），新建时显示既有“同步新增账号域名（N）”提示并调用 `onImported()`。不测试连接、不同步域名。
- 失败与恢复：
  - `CONFIG_CHANGED`：提示配置已变化且未写入任何文件，保留表单输入，用户可修改后再次点击“保存并导入”（重新校验并应用）；不自动覆盖目标文件。
  - 其他校验/写文件/数据库错误：在表单内显示可读错误并保留输入，可重试；应用失败由服务端回滚，不存在“CSV 已改但本地账号未更新”的半完成状态。
  - 错误、Toast 与日志不包含任何凭据值；不展示校验响应中的凭据（响应本来也不返回）。

## 批量模式

- “批量模式”页签的内容即现有批量粘贴流程：直接 Excel 风格网格（10 个标准字段列、默认 5 行、默认注册商、撤销/重做）、校验预览表、筛选内勾选、确认视图、应用与结果提示全部复用现有实现，不改变动作、文案、作用域与失败恢复。
- 批量模式编辑页脚“取消”关闭新增视图返回主视图并重置状态；预览“返回编辑”；确认“返回”回到预览；应用成功后关闭新增视图并沿用既有结果提示、目标文件页签定位与刷新逻辑。
- 批量校验中/应用中禁用页签切换与关闭；确认/应用阶段隐藏页签条，避免中途切换导致确认作用域混乱。
- 原顶部“批量粘贴…”按钮与新入口重复，移除；批量粘贴不再有独立入口。原逐文件“新增配置行”由同一位置的“新增账号配置”替换，弹窗顶部不新增入口。

## 界面复用与差异

| 复用项 | 参考实现 | 本设计用法与差异 |
| --- | --- | --- |
| 弹窗与视图切换 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `uploadOpen`/`pasteOpen`/`rowEditor` 视图与 `Dialog` | 在同一 `Dialog` 内新增 `addOpen`/`addTab` 视图，不叠加第二层弹窗；标题/副标题/页脚/关闭保护沿用现有模式 |
| 文件/配置页签 | `.import-tabs`/`.import-tab` 共享样式（文件页签） | 新增视图页签复用同一视觉样式，补全 `tablist`/`tab`/`tabpanel` 角色、`aria-controls` 与方向键/Home/End 键盘导航；不改文件页签本身 |
| 批量粘贴流程 | `renderPasteView`/`renderPasteFooter`、`AccountPasteView`/`AccountPasteGrid`、`account-paste.ts`/`account-paste-history.ts` | 迁入“批量模式”页签内，状态与请求逻辑不变；只调整外层容器与入口/取消返回路径 |
| 标准字段与表单 | `ACCOUNT_PASTE_TEMPLATE_COLUMNS`、`buildPastedAccountTable`；`.form-stack`/`.form-grid`/`.field`/`.inline-error`/`.field-help`（现有编辑视图与表单） | 新增单账号标准字段表单复用上述表单类名与输入控件；不新增一次性表格或私有单元格样式；仅补充单账号表单布局与可滚动容器语义样式 |
| 校验/应用接口 | `validateAccountPaste`/`applyAccountPaste`（SPEC-0064） | 单账号添加复用同一对接口与目标解析/备份/回滚；不新增后端契约 |
| 表单校验 | `DESIGN.md` 输入与表单规则 | 客户端提示与首错聚焦，服务端权威校验；错误就地展示并保留输入；凭据字段密码输入且允许粘贴 |

## 失败与回滚

- 客户端校验失败不发请求；服务端校验失败不写文件、不改库。
- 单账号添加由 `paste/apply` 单行作为一次全有或全无的应用：写文件失败或数据库失败按既有备份/回滚逻辑恢复，前端显示错误并保留表单输入。
- 并发配置变化由 `expectedTargets` 哈希核对返回 `CONFIG_CHANGED`，不写入；用户重试时重新校验。
- 关闭新增视图仅丢弃内存输入，不产生任何服务端写入；批量网格数据与单账号凭据输入不写入浏览器存储。
- 前端回退：移除 `addOpen` 视图与入口调整即可恢复旧入口；后端契约和 CSV 格式不变，新增的配置行仍由既有解析器读取。

## 验证计划

- 纯函数测试（`apps/web/test/account-add.test.ts`）：各注册商显示字段与必填规则；必填/长度/OpenProvider 密码与 Token 互斥和二选一校验；组装请求表仅含当前注册商相关列、空列裁剪、provider/account 必填；`unchanged`/`invalid` 分支的数据判定辅助函数（如抽出）。
- 组件/语义检查：`pnpm --filter @domain-dashboard/web typecheck`；`pnpm check`（含 Biome 与全部测试）；`pnpm build`（首屏预算）。
- 隔离实例端到端（临时数据目录与账号 CSV）：各文件页签工具栏打开“新增账号配置”后默认“单个账号添加”；切换“批量模式”保留两页状态；单账号添加各注册商字段显示/必填错误/首错聚焦/保留输入；成功新增（写入 CSV 并创建本地 live 账号、目标文件不存在时新建、更新已有账号保留 ID/缓存）、`.bak` 备份、`unchanged` 提示不写入、服务端校验失败不写入、`CONFIG_CHANGED` 保留输入；批量粘贴回归（直接网格、校验预览、筛选内勾选、确认应用）；关闭/取消/Esc 返回主视图并重置且回焦当前文件页签的“新增账号配置”；写入中关闭与页签切换被禁用。
- 实际入口只读走查（默认 `http://127.0.0.1:8765/`）：确认各文件页签工具栏均显示“新增账号配置”、无“新增配置行”，顶部无“新增配置”与“批量粘贴…”；打开新增视图两页签布局、键盘切换、表单切换注册商字段显示、窄屏/浅深主题截图；不执行真实配置写入（真实写入走隔离实例或经用户授权）。常驻实例按既有方式加载最新构建并复核运行模式/端口/认证不变。
- 文档同步：本设计、SPEC-0065、`README.md` 索引、`docs/design/account-csv-config-editing.md`、`docs/design/account-batch-paste-import.md`、`docs/specs/README.md`、`apps/web/src/components/table/README.md` 中受影响的新增入口/批量粘贴入口描述；`DESIGN.md` 更新“新增账号配置”入口与双页签规则。

## 验证记录（2027-01-01，按入口纠正修正后）

- 自动化与构建：
  - `pnpm check` 通过：typecheck 全部通过；Biome 仅既有警告（300 warnings/2 infos，未阻断，本次改动文件无新增诊断）；shared 14 文件/83 测试、server 73 文件/535 通过 + 2 既有跳过、desktop 5/21、web 59 文件/314 测试（含 `account-add.test.ts` 6 测试）、ops 30、windows 5、electron 6。
  - `pnpm build` 通过：首屏入口 `assets/index-*.js` 395.27 kB minified / 121.85 kB gzip（≤400/130 kB），`react-datasheet-grid` 仍为按需 chunk 119.06 kB / 33.73 kB gzip + CSS 15.45 kB / 1.67 kB。
- 隔离实例端到端（临时数据目录与临时账号 CSV，`http://127.0.0.1:18766/`，Playwright Chromium，14 项检查全部通过；脚本与截图位于 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-add-config-e2e/`）：
  - 入口位置：逐一查看所有注册商文件页签工具栏均有“新增账号配置”按钮、无“新增配置行”；顶部路径区仅有“更改目录 / 重新读取 / 导入账号配置…”，无“新增配置”与“批量粘贴…”；点击当前文件页签的“新增账号配置”在同弹窗打开“新增账号配置”视图、两个页签与 `tablist/tab/tabpanel` 角色、方向键/Home/End 切换、Esc 返回主视图并回焦当前文件页签的“新增账号配置”，默认注册商跟随当前文件页签（hostiginer → hostinger）。
  - 单账号表单：7 家注册商动态字段与密码输入；必填/长度/OpenProvider 密码与 Token 互斥及二选一校验、首错聚焦、`aria-describedby`/`aria-invalid`、保留输入且无请求。
  - 提交落盘：新建 `new-single`（namesilo.csv 写入并生成当日 `.bak`，本地 live 账号创建为未知状态，仅调用 `paste/validate` → `paste/apply`，请求表仅 `provider/account/label/api_key`、`selectedRows=[1]`、无测试/同步请求）；`unchanged` 提示“无需应用”且文件字节不变、只调用 validate；更新 `alice` 显示名保留原账号 ID 与 2 个域名缓存；OpenProvider 非法 endpoint 由服务端返回可读错误、保留输入且不调用 apply、不新增文件；在 validate 与 apply 之间修改 `namesilo.csv` 触发 `409 CONFIG_CHANGED`，表单值保留、提示未写入且本地账号未更新。
  - 页签与批量回归：切换页签保留单账号输入与批量网格/默认注册商，取消返回主视图并重置且回焦当前文件页签的“新增账号配置”；批量模式粘贴表头→校验预览 1 个新建→勾选→确认视图（页签条隐藏）→应用写回 `namesilo.csv` 并创建本地账号；既有行编辑视图仍可用；1280/390 无页面横向溢出。
  - 暗色主题修复：批量网格 `.dsg-container` 按语义令牌设置 `background: var(--c-surface)`、`color: var(--c-text)` 与 `scrollbar-color`，隔离暗色探测确认容器背景为 `rgb(23, 25, 29)`、无白色元素。
  - 隔离服务日志无 error，无凭据值（`new-key-123`、`draft-key`、`batch-key-1`、`conflict-key`、`tok-1`）出现。
- 实际入口只读走查（用户 Edge 已登录会话，`http://127.0.0.1:8765/accounts`，最终构建 `mycbfvrb-zynw3xb9`）：
  - 打开“账号配置”确认顶部路径区按钮为“更改目录 / 重新读取 / 导入账号配置…”，无“新增配置”与“批量粘贴…”；6 个注册商文件页签逐一确认工具栏均有“新增账号配置”、无“新增配置行”；点击打开同弹窗“新增账号配置”视图，默认“单个账号添加”页签与 Hostinger 动态字段；“批量模式”页签加载 5 行 10 列网格与默认注册商；取消返回主视图且焦点回到“新增账号配置”；控制台错误 0；未执行任何真实配置写入。
  - 最终常驻服务保模式重启后 `node scripts/ops.mjs status --json` 为 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 22016 `MainWindowHandle=0`，`webBuildId=mycbfvrb-zynw3xb9` 与 `apps/web/dist/index.html` 一致；证据截图 `actual-main-corrected-1280.png`、`actual-single-corrected-1280.png`、`actual-batch-corrected-1280.png`（另见隔离截图 `single-add-1280.png`、`batch-mode-1280.png`、`single-add-390.png`）。
- 未执行/边界：真实配置目录写入与真实同步未执行（单账号写入、备份与回滚/冲突路径仅在隔离实例验证）；真实入口未验证 390 窄屏（隔离 390 已验证）；待用户验收后按仓库规范提交。
