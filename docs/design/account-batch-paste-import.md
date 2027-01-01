## 账号批量粘贴导入与筛选勾选作用域设计

- 状态：Accepted（2026-12-31 用户确认并实现；自动化、隔离实例与实际入口只读走查验证通过；同日按用户反馈改为直接 Excel 风格网格与统一撤销/重做；2026-12-31 用户验收通过）
- 日期：2026-12-31
- 关联：[SPEC-0064](../specs/0064-account-batch-paste-import.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[账号配置更名与客户端导入覆盖设计](account-config-upload.md)、[表格选择作用域与当前筛选结果跨页选择设计](table-selection-scope.md)、[前端表格设计与开发规范](frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)

### 背景与问题

- 现有账号导入依赖配置目录 CSV 或上传 CSV/文件夹/ZIP，用户从 Excel、Google Sheets 或聊天记录复制一批账号时，必须先另存为文件或手工放进配置目录，不能直接在界面粘贴成表格。
- 当前账号身份按“注册商 + 标签（label）”匹配，`label` 既承担显示名又承担身份键；`account` 只作为凭据或资料来源。标签缺失时还会按单账号注册商隐式沿用旧标签，用户难以判断“什么算同一个账号”，也会把“改显示名”误当成换账号。
- 同一批导入中的重复标签行目前保留第一行、后续行标为冲突，而不是“后出现的较新行覆盖前面的旧行”。
- “账号配置”弹窗的“导入全部”“应用配置变更”对全部可导入行生效，不参考勾选；待移除页签还有“移除全部”。账号页批量条虽然显示已选，但会把筛选外已勾选的账号一起纳入同步/跳过/恢复，和“筛选后只处理当前筛选内勾选”的期望不一致。
- Mock 账号只用于开发演示，却参与现有导入解析的 Mock 冲突判断与本地计数，容易让真实使用场景产生困惑。

### 目标与用户结果

- 在“账号配置”弹窗内新增“批量粘贴”视图：用户从 Excel/Google Sheets/CSV 复制含表头的表格，粘贴生成可编辑的电子表格式网格，校验后得到逐行结果预览，勾选要应用的行并确认；确认后合并写回配置目录 CSV（覆盖已有文件前自动备份）并同步更新本地 live 账号，保持“配置目录 CSV 是账号真源”。
- 明确账号身份：唯一键为“注册商 + 规范化 `account`”；`account` 必填，是登录名/账号标识；`label` 只作显示名，可省略，省略时已有账号保留原显示名、新账号默认等于 `account`；修改显示名不改变账号身份。
- 粘贴表内去重采用“后出现的有效行覆盖前面的有效行”；与已有配置/本地 live 账号同身份时只按明确填写的非空字段更新，未提供字段保留本地值，并保留原账号 ID、本地域名缓存与上次同步时间（2027-01-01 按 [SPEC-0068](../specs/0068-account-paste-provided-fields.md) 修订）。
- Mock 不参与粘贴导入的去重、冲突、计数、预览和确认，也不会被粘贴导入修改；Mock 继续只在开发阶段使用。
- 统一筛选与勾选作用域：筛选/搜索只缩小可见范围，不自动勾选、不改变默认空选（例外：粘贴校验预览完成后自动勾选全部可应用行，见 SPEC-0067）；账号页和导入/粘贴预览的批量动作只作用于“当前筛选内已勾选”的账号，筛选外已勾选保留但不参与本次动作，摘要、主按钮、确认框和实际请求必须使用同一集合与数量。

### 非目标

- 不改变工具栏“导出账号 XLSX/CSV”的既有语义：它仍是显式导出当前筛选与排序的全部匹配账号，不受分页/已选影响；本设计只约束勾选式批量动作（同步、强制刷新、跳过/恢复、移除、导入/应用）。
- 不改变“全新导入（清空并重建）”的破坏性清空模式；它有独立的警告、确认与范围说明，不使用逐行勾选。
- 不新增绕过配置 CSV 的直接本地账号写入；不删除或回滚 Mock 数据；Mock 清理继续使用既有 `pnpm ops cleanup-mock` 预览/备份/确认流程。
- 不改变注册商适配器、连接测试、同步任务、域名/NS/DNSSEC 写入、导出格式、凭据加密与数据库表结构。
- 不提供粘贴导入草稿持久化、跨刷新恢复或多人协同；不提供备份文件恢复界面（仍由用户手工用 `.bak` 恢复）。
- 不改变其他页面（域名、WHOIS、名称服务器批次、同步范围弹层）的选择作用域；本次只调整账号页与账号配置弹窗/粘贴预览。

### 已确认决策

| 主题 | 用户确认结论 |
| --- | --- |
| 粘贴入口与落盘 | 放在“账号配置”弹窗内；确认后合并写回配置目录 CSV（变更前备份）并同步更新本地账号 |
| 账号身份 | 注册商 + 规范化 `account`（去首尾空白、忽略大小写）；`label` 只显示；Wix 仍以 `account` 匹配，`account_id` 继续作为凭据字段 |
| Mock | 粘贴导入完全忽略 Mock；不提示、不计数、不修改；Mock 只在开发阶段使用 |
| 账号列表与导入预览批量范围 | 仅当前筛选内已勾选；筛选只缩小可见范围，不自动勾选；筛选外已勾选不参与并明确标注 |
| 导入预览全部动作 | “导入全部/应用配置变更（全部）”改为只应用所选 |
| 直接 Excel 网格（增补） | 打开“批量粘贴”即显示固定 10 个标准字段列的可编辑 Excel 风格网格，移除逐字段粘贴框、整表文本框与“生成可编辑表格”中转；选中单元格后 `Ctrl+V` 粘贴单列/多行多列/含表头表格，首行匹配字段名或别名时自动按表头映射到标准列；默认显示全部标准列，空列在预览/应用前自动忽略；顶部保留默认注册商，`provider` 列非空值逐行覆盖、空值回退默认 |
| 编辑撤销/重做（增补） | 批量粘贴编辑会话统一撤销/重做：默认注册商、网格单元格编辑、网格单列/多列/表头粘贴、增删行与清空表格均可撤销；`Ctrl+Z` 撤销、`Ctrl+Shift+Z` / `Ctrl+Y` 重做并配工具栏按钮；校验/应用等服务器动作不在撤销范围 |

### 账号身份、标签与既有导入规则

#### 身份键与规范化

| 项目 | 规则 |
| --- | --- |
| 身份键 | `provider + ":" + normalizeAccount(account)`；`normalizeAccount` 为去首尾空白后转小写 |
| `account` | 必填；1–320 字符；粘贴表必须有 `account` 表头；既有 CSV 继续兼容既有 `account/username/user/login/email` 别名解析，但语义统一为账号标识 |
| `provider` | 粘贴表必须有 `provider` 表头（接受既有 `provider/registrar` 与注册商别名归一）；不同注册商相同 `account` 是不同账号 |
| `label` | 纯显示名，可选；非空时最多 80 字符；省略时已有 live 账号保留原显示名，新账号默认使用 `account`；修改 `label` 只更新显示名 |
| Wix | 身份键仍用 `account`；`account_id` 与 `api_key` 继续为必填凭据，`domains` 为可选兼容字段 |
| 本地 live 匹配 | 通过 live 账号的 `profile.loginName`（规范化后）匹配；历史缺少 `loginName` 的 live 账号以其 `label` 作兼容兜底，避免旧数据被误判为待移除 |
| 凭据 | 沿用现有各注册商 `credentialsFor` 规则；OpenProvider `endpoint` 仍只允许官方生产/沙箱主机 |

#### 对既有导入路径的影响

- 配置目录 CSV 解析、上传校验、逐行导入、行编辑/新增与待移除推断统一改用“注册商 + account”身份，不再以“注册商 + 标签”匹配。
- 移除“同凭据唯一配对识别改名”的启发式：标签变化不再影响身份，只按普通更新处理；`account` 变化视为新账号 + 旧账号进入待移除，不再猜测为改名。`renamedFrom` 字段为兼容保留但始终为 `null`。
- 配置目录解析中同注册商同 `account` 重复的行仍按现有“先出现可匹配、后续标为冲突”处理（不静默删除用户文件中的行）；粘贴导入批次采用更明确的“后行覆盖前行”规则。
- 上传校验的必需列从“account 或 label”收紧为“必须存在 account 列”，同一文件内重复检查从“同标签重复”改为“同注册商同 account 重复”。
- 既有真实配置目录核对（只读）：6 个 CSV（hostiginer/namesilo/openprovider/spaceship/ultahost/wix）全部已有 `account` 列；本地 75 个 live 账号全部有 `loginName`，无 Mock 账号。

### 批量粘贴表格

#### 输入格式

- 编辑网格固定展示 10 个标准字段列（`provider`、`account`、`label`、`password`、`api_key`、`api_secret`、`api_token`、`account_id`、`endpoint`、`domains`），按模板顺序横向滚动；打开时默认 5 个空白行，可逐格编辑、追加行、删除选中行/末行、清空表格；表格内容只保存在当前弹窗内存中，离开粘贴视图或关闭弹窗即丢弃，不写 `localStorage`/`sessionStorage`。
- 剪贴板粘贴（TSV 为主，兼容首行是已知字段表头的 CSV）支持 BOM、CRLF/LF、引号转义、单元格内换行与内部空行保留，末尾单个换行不产生额外空行；单列内容中的逗号按普通字符保留，不按 CSV 拆分。
- 表头自动映射：粘贴内容首行非空单元格全部匹配字段名/别名（如 `registrar`→`provider`、`apiKey`→`api_key`、`accountId`→`account_id`）时，自动忽略该首行并按表头映射到标准列，数据从当前选中行开始写入；未知表头、重复映射、只有表头没有数据、表头空列带数据、数据行比表头多列时给出可读错误且不修改网格。
- 无表头粘贴：从当前选中单元格（未选中时为第 1 行第 1 列）开始向右/向下填充，按需扩展行数；超过 10 个标准列或从靠右列开始会越界时给出错误且不修改网格。
- 客户端解析剪贴板文本后直接写入网格，不设逐字段输入框、整表文本框或“生成表格”步骤。空行忽略；`provider` 与 `account` 始终输出，其余全空列在预览/应用前自动忽略，不进入请求表头也不写回 CSV；`provider` 列非空值逐行覆盖顶部默认注册商、空单元格回退默认值；个别行缺 `provider`/`account` 不再阻止整批，而是交由服务端标为“已跳过”并说明原因，其余完整行继续校验与应用（2027-01-01 按 [SPEC-0066](../specs/0066-account-paste-skip-and-grid.md) 修订；默认注册商打开时取当前文件页签对应注册商，更新已有账号缺凭据沿用本地原凭据）。
- 规模边界：单表最多 10,000 行数据、单格 65,535 字符，请求体上限沿用上传路由的 8 MiB；网格固定 10 列，超过时返回可读错误且不写入。

#### 电子表格组件与依赖选型

| 方案 | 许可证/兼容 | 结论 |
| --- | --- | --- |
| `react-datasheet-grid@4.11.6` | MIT；peer 支持 React 19；支持 Excel/Google Sheets 复制粘贴、键盘导航、行虚拟化；2026-12-31 查询 npm 元数据与公开基准约 35 kB gzip | **选用**。仅承载粘贴后的可编辑网格；由 `AccountPasteGrid` 适配层隔离库 API 与样式，使用项目语义令牌适配浅/深色主题；在粘贴视图内动态 `import()` 按需加载，不进入首屏入口预算 |
| 原生自研网格 | 无新增依赖、样式最一致 | 备选。若适配层验证发现键盘/输入法/粘贴/可访问性达不到要求，改用同接口的原生表格网格，不改变后端契约与验收条件 |
| Tabulator / FortuneSheet / Handsontable | Tabulator 约 64 kB gzip；FortuneSheet 体积更大且为工作簿模型；Handsontable 有商业许可限制 | 不选：超出本需求（只需粘贴与逐格编辑），体积/许可成本更高 |

- 粘贴原始文本由 `applyPastedGridText` 解析并按选中单元格或表头映射直接写入固定 10 列网格；`buildPastedAccountTable` 在预览/应用前裁剪全空行与全空列并组装请求表。
- 校验预览表不使用第三方组件，复用项目共享表格协议（见下文“界面与复用”）。

#### 直接 Excel 网格（2026-12-31 增补）

- 编辑视图打开即显示标准字段网格（`AccountPasteGrid`），移除此前“按列粘贴文本框 + 整表粘贴文本框 + 生成可编辑表格”的中转；顶部保留默认注册商下拉与统一撤销/重做工具栏，底部“校验并预览（N 行）”按非空数据行数启用。
- 网格固定 10 列（`provider`、`account`、`label`、`password`、`api_key`、`api_secret`、`api_token`、`account_id`、`endpoint`、`domains`），默认 5 个空白行，横向滚动查看其余列；单元格可直接双击/键入编辑，按 Tab/Enter/方向键切换，工具栏提供“添加一行”“删除选中行/末行”“清空表格”并显示当前选中范围。网格禁用库自带的上下文菜单粘贴，统一走自定义粘贴解析。
- 选中单元格后 `Ctrl+V`（或编辑态外任意位置粘贴）从当前选区左上角开始写入：
  - 首行匹配字段名/别名时按表头映射到对应标准列，忽略选中列、从选中行开始写入数据；支持单列表头（如 `account` 或 `apiKey`）与多列表头（如 `registrar\taccount\tapiKey`）；未知表头、重复映射、只有表头没有数据、空表头列带数据、数据行列数多于表头时给出可读错误且不修改网格；表头空列且数据为空时忽略该列，短行按空值补齐。
  - 无表头时按当前选区左上角向右/向下填充，超出当前行数自动追加空白行；粘贴区域超过 10 列或从靠右列开始越界时报错且不修改网格。
  - 单列值内的逗号按普通字符保留；TSV 支持引号转义、单元格内换行、内部空行保留、BOM、CRLF/LF 与末尾单换行；CSV 仅在首行是至少两个已知字段表头时启用，避免单列 `domains` 逗号值被误拆。
  - 解析错误（引号未闭合、空内容、超长单元格/行、越界等）显示在网格下方 `role="alert"`，不产生历史步骤；成功粘贴显示 `role="status"` 映射/写入摘要并选中粘贴区域。
- 顶部默认注册商默认取当前文件页签对应注册商（可改为不设置默认或其他注册商）；`buildPastedAccountTable` 过滤全空行后，`provider` 与 `account` 始终输出（`provider` 列非空值逐行覆盖默认值、空值回退默认），其余全空列自动忽略、不进入请求表头也不追加到目标 CSV；个别行缺必填字段不再阻止整批校验，由服务端标为“已跳过”并保留原因，其余完整行可继续勾选与应用。更新已有唯一 live 账号时，缺失凭据按本地原凭据补齐（未映射、未提供或留空的旧列在写回 CSV 时保留原值，冲突凭据列除外），显式非法凭据仍标为跳过。生成请求表后复用既有校验/预览/勾选/确认/CSV 合并备份/失败回滚流程。

#### 编辑撤销/重做（2026-12-31 增补）

- 在批量粘贴的 `edit` 阶段内维护统一内容历史（最多 50 步）：快照内容为 `providerDefault` 与固定 10 列 `rows`。撤销/重做恢复同一份快照并递增 `resetKey` 重置网格选区与单元格显示，`Ctrl+Z` 撤销，`Ctrl+Shift+Z` 或 `Ctrl+Y` 重做；工具栏固定提供“撤销 / 重做”按钮并在无可用步骤或忙碌时禁用。
- 覆盖操作：默认注册商变化、网格单元格编辑、单列/多列/表头映射粘贴、多格粘贴、添加/删除行、清空表格。连续编辑同一网格单元格在短时间窗口内合并为一步；粘贴、表头粘贴、多格粘贴、增删行、清空各自形成独立步骤；清空表格恢复 5 个空白行并保留当前默认注册商。
- 撤销/重做或任何网格编辑都会清除过期的粘贴提示/解析错误与已有校验结果、勾选与搜索筛选，避免用过期的校验结果应用；网格重置通过 `resetKey` 完成，普通键入不重置内部状态。
- 历史在打开粘贴视图或关闭/放弃粘贴视图时重置；校验失败、应用失败保留网格与勾选时历史保留，成功应用后随粘贴状态一并清空。校验、确认、应用等服务器动作本身不可撤销，不使用浏览器原生 `localStorage`/`sessionStorage` 保存历史。

#### 视图状态

```mermaid
stateDiagram-v2
  [*] --> edit: 打开“批量粘贴”
  edit --> edit: 网格粘贴（单列/多列/表头映射）/ 逐格编辑 / 增删行 / 清空 / 撤销重做
  edit --> validating: 点击“校验并预览”
  validating --> preview: 服务端返回逐行结果
  validating --> edit: 校验请求失败并保留网格与错误
  preview --> edit: 返回编辑（保留网格）
  preview --> validating: 重新校验（保留网格）
  preview --> confirm: 应用所选（仅当前筛选内已勾选）
  confirm --> preview: 返回
  confirm --> applying: 确认应用
  applying --> preview: 失败（保留网格/选择并显示错误）
  applying --> done: 成功（写 CSV + 更新本地账号）
  done --> [*]: 关闭粘贴视图并刷新账号配置列表
```

- 校验失败（逐行错误）仍进入 `preview`，错误行不可勾选并显示原因；表格整体无法解析/超限/目录不可用等返回 `edit` 或 `preview` 顶部批次错误。`CONFIG_CHANGED` 保留网格与已勾选，显示“重新校验”入口，不写入。
- 关闭/Esc 在非忙碌时从任意粘贴子状态返回主视图并丢弃粘贴数据；`validating`/`applying` 中禁用关闭与返回，防止重入和丢失在途写入。

### 去重与冲突规则

#### 逐行处理顺序

```mermaid
flowchart TD
  A["粘贴表：列数/表头/必填列校验"] --> B["逐行解析 provider、account、凭据与资料"]
  B --> C{"行本身有效且注册商可解析?"}
  C -- 否 --> D["invalid：不可勾选，显示原因"]
  C -- 是 --> E["按 provider + 规范化 account 分组"]
  E --> F["每组只保留最后出现的有效行；更早的有效重复行标为 deduped"]
  F --> G["按身份匹配本地 live 账号与配置 CSV 目标"]
  G --> H{"同身份 live 账号数量"}
  H -- 0 --> I["create：新建"]
  H -- 1 --> J{"凭据/资料/显示名完全一致?"}
  J -- 是 --> K["unchanged：无需应用，不可勾选"]
  J -- 否 --> L["update：只按明确填写字段更新，保留账号 ID/域名缓存/上次同步与未提供旧值"]
  H -- 多个 --> M["invalid：本地存在多个同身份 live 账号，先处理重复"]
  I --> N["解析目标 CSV 与备份名"]
  L --> N
  K --> N
  M --> N
  D --> N
```

| 情况 | 结果 | 说明 |
| --- | --- | --- |
| 同一粘贴表内同注册商同 `account` 出现多次，均为有效行 | 最后一行 `create/update/unchanged`；更早行 `deduped` | 消息注明“与第 N 行重复，已由较新的第 N 行替代”；`deduped` 不可勾选 |
| 后出现的同键行本身无效（缺凭据/缺 account/列数不符等） | 该行 `invalid`；不替代前面有效行 | 无效数据不代表账号，不参与覆盖；界面明确显示无效原因 |
| 与本地唯一 live 账号同身份，明确填写的非空字段与本地不同 | `update` | 只覆盖明确填写字段；未提供/留空列保留旧值；行应用后该账号状态置为未检查，保留原账号 ID、本地域名缓存与上次同步时间 |
| 与本地唯一 live 账号同身份，凭据、明确填写的资料字段与显示名均一致（含仅大小写差异） | `unchanged` | 不重写 CSV、不重置状态；不可勾选 |
| 本地存在多个同身份 live 账号 | `invalid` | 无法确定替换对象，先处理重复账号 |
| 本地仅有同身份 Mock 账号 | 忽略 Mock | 不参与冲突、不计入数量、不提示；粘贴数据按 live 正常 `create/update` |
| 不同注册商同 `account` | 互不冲突 | 按各注册商目标文件分别处理 |
| 目标 CSV 无法唯一确定（多候选/混合/损坏/规范名被占用） | 对应注册商行 `invalid`，计入批次错误 | 不猜测写入目标、不写入任何文件 |

### CSV 合并写入、应用与回滚

#### 目标文件与表头映射

- 复用现有上传目标解析规则：注册商已有唯一可解析对应 CSV 时覆盖该文件（如 `hostiginer.csv` 保留原名）；没有对应文件时新建规范文件名 `<provider>.csv`；存在多个候选、混合/损坏候选或规范文件名被其他文件占用时拒绝并提示先手动处理。
- 已有目标文件：表头保持原顺序；粘贴表中存在但目标表头没有的列按粘贴顺序追加到表头末尾（包括 `label`、新资料列等），未涉及的旧行保留原始文本，新增列对旧行按空值解析。粘贴表头按既有归一规则映射到目标列（如 `apiKey`→`api_key`）。
- 新建目标文件：使用粘贴表头生成 CSV。
- 保留 UTF-8 BOM、原换行风格（CRLF/LF）与既有表头文本内容；写入采用同目录临时文件 + 原子替换，语义沿用 `account-csv-config-editing`。

#### 行合并规则

- 仅 **已勾选且在应用前重新校验仍为 `create`/`update`** 的行参与写入；未勾选、`deduped`、`unchanged`、`invalid` 行不写入 CSV、不更新本地账号。
- 对每个目标文件中选中的身份：删除该身份在目标文件中的旧重复行，在首次出现位置写入一条由新行映射到最终表头的完整记录；新身份追加到文件末尾。
- “新的代替旧的”只覆盖明确填写的非空字段：`create` 行按粘贴表映射写入；`update` 行中目标文件已有、但粘贴表未提供或本行为空的列保留原行值（不写空）；示例包括 `email`、`account_id`、`endpoint`、`label`。例外：与最终凭据方式冲突的旧凭据列会被清空（如 OpenProvider 从密码切换为 Token 时清空旧密码列），避免 CSV 同时保留两种互斥凭据（2027-01-01 按 [SPEC-0068](../specs/0068-account-paste-provided-fields.md) 修订）。`label` 未提供时若目标表头存在 `label` 列则写回保留的显示名（已有账号旧显示名或新账号默认 `account`），若目标表头没有且粘贴也未提供 `label` 则不新增该列，解析时继续按身份保留旧显示名。
- 目标文件中未被选中身份触及的其他行保持原样，不因本次粘贴被删除、改名或重新排序。
- 备份沿用上传覆盖规则：覆盖已有目标文件前在同目录生成 `<目标文件名>.<YYYY-MM-DD>.bak`（同日 `-2`、`-3` 递增）；新建文件不产生备份；备份失败不覆盖。

#### 应用流程与原子性

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant UI as 账号配置弹窗（批量粘贴）
    participant API as Fastify API
    participant FS as 配置目录 CSV / .bak
    participant DB as SQLite

    U->>UI: 粘贴表格、编辑并点击“校验并预览”
    UI->>API: POST /api/v1/import/accounts/paste/validate { table }
    API->>FS: 读取目录 CSV 哈希与目标解析
    API->>DB: 读取 live 账号（忽略 Mock）
    API-->>UI: 逐行 create/update/unchanged/deduped/invalid + targets（不含凭据）
    U->>UI: 勾选当前筛选内的可应用行并确认
    UI->>API: POST /api/v1/import/accounts/paste/apply { table, selectedRows, expectedTargets }
    API->>FS: 重新校验全部行与选中行；核对目标哈希/存在性
    alt 配置已变化或目标不一致
        API-->>UI: 409 CONFIG_CHANGED；不写文件、不改数据库
    else 校验通过
        API->>FS: 生成合并文本；写 .bak；原子写入/新建全部目标文件
        API->>DB: 单事务按新 CSV 解析结果创建/更新选中行对应的 live 账号
        alt 数据库事务失败
            API->>DB: 事务回滚
            API->>FS: 用本批备份恢复已覆盖文件、删除新建文件
            API-->>UI: 写入失败；不保留半完成状态
        else 成功
            API-->>UI: applied 汇总（文件/备份/新建/更新）+ 最新 AccountImportList
            UI->>UI: 关闭粘贴视图、刷新列表与账号查询、显示结果提示
        end
    end
```

- 应用是全有或全无：全部选中行、全部目标文件与本地账号更新要么一起成功，要么都回滚；不采用前端的逐行循环调用。
- 数据库更新复用 `applyParsedImportRow` 的新建/更新语义：新建为 `kind=live`、状态 `unknown`、未同步；更新保留账号 ID、本地域名与域名缓存、`lastListSyncAt`，置为未检查并清空旧错误；仅资料变化时沿用只重置资料与 `updatedAt` 的规则。
- 应用前服务端重新读取目录与账号并核对 `expectedTargets`（文件集合、存在性、哈希）；不一致返回 `409 CONFIG_CHANGED`，不备份、不写文件、不改库。
- 响应、错误与日志只包含行号、注册商、`account`/`label`、目标文件、备份名与数量，不返回或记录凭据值。

#### 接口契约草案

- `POST /api/v1/import/accounts/paste/validate`（`bodyLimit` 8 MiB，`Cache-Control: no-store`）
  - 请求：`{ table: { columns: string[], rows: string[][] } }`。
  - 响应：`{ directory, valid, columns, rows: AccountPasteRowResult[], targets: AccountPasteTarget[], summary: { create, update, unchanged, deduped, invalid }, errors: string[] }`。
  - `AccountPasteRowResult`：`{ row, provider, account, label, action: "create"|"update"|"unchanged"|"deduped"|"invalid", existingAccountId, targetFile, backupFile, message }`；`row` 为 1-based 数据行号；不返回任何单元格凭据值。
  - `AccountPasteTarget`：`{ provider, file, exists, fileHash, backupFile, pendingRows }`，`pendingRows` 为当前校验下该目标文件中可应用（`create/update`）行数；`backupFile` 仅 `exists=true` 时预测。
- `POST /api/v1/import/accounts/paste/apply`（`bodyLimit` 8 MiB，`Cache-Control: no-store`）
  - 请求：`{ table, selectedRows: number[], expectedTargets: [{ file, fileHash }] }`；`selectedRows` 为数据行号且不能重复；`expectedTargets` 必须与选中行推导出的目标文件集合完全一致。
  - 响应：`{ applied: { files: [{ provider, targetFile, backupFile, rows, created, updated }], created, updated }, list: AccountImportList }`。
- 错误码沿用既有 `CONFIG_NOT_FOUND`、`CONFIG_INVALID`、`CONFIG_CHANGED`、`CONFIG_WRITE_FAILED`、`VALIDATION_ERROR`、`CREDENTIALS_REQUIRED`、`IMPORT_ROW_NOT_IMPORTABLE`，不新增错误码。
- OpenAPI 快照与 `docs/design/api-contract.md` 同步更新；沿用认证、CSRF 与 `no-store`。

### 筛选与勾选作用域

#### 统一规则

- 筛选/搜索只缩小可见列表，不自动勾选、不自动取消勾选、不改变“默认空选”。
- “本次参与”的集合始终是 **当前筛选/当前视图内且已勾选** 的可操作对象；筛选或搜索变化后立即重算，筛选外已勾选保留在持久化/内存选择中但不参与本次动作。
- 批量条、页脚、确认视图、主按钮、请求体与实际写入/删除/同步对象必须使用同一个“本次参与”集合与数量；筛选外已选数量只在摘要中显示并标明“不参与”。
- 表头/列表头复选框是一次显式的“勾选/取消当前列表可见可操作行”动作；提供“选择范围”菜单的页面由用户显式点击“全选当前筛选结果”才扩大勾选，不默认全选。
- 操作成功后只清除“本次参与”对应的勾选；筛选外已勾选保持原状（用户清空筛选后仍可见并可继续处理）。

#### 各入口定义

| 入口 | 可见/当前筛选范围 | 本次参与（批量动作对象） | 筛选外已勾选处理 | 调整后的批量动作 |
| --- | --- | --- | --- | --- |
| 账号页（表格与卡片） | 当前搜索 + 条件筛选 + 列筛选命中的全部页账号；分页只影响显示，不缩小范围 | 当前筛选结果中已勾选的账号 | 保留勾选，显示“筛选外已选 Z 个（不参与）”；不进入摘要计数、按钮数量、确认框或请求体 | 刷新所选、强制刷新所选、跳过全量刷新、恢复全量刷新；数量与禁用原因按参与集合中 live 账号计算 |
| 账号配置弹窗 · 文件配置行 | 当前文件标签 + 当前搜索命中的行 | 当前文件与搜索内已勾选、可导入且未导入的行 | 其他文件/被搜索过滤掉的已勾选行保留，标注不参与 | 仅保留“应用所选（Y）”（改为确认后导入选中行）；移除“导入全部”“导入所选（直导）”“应用配置变更（全部+待移除）”；逐行“导入”保留 |
| 账号配置弹窗 · 待移除账号 | 当前搜索命中的待移除账号 | 当前搜索内已勾选的待移除账号 | 被搜索过滤掉的已勾选账号保留并标注不参与 | 仅“移除所选（Y）”；移除“移除全部”；逐行“移除”保留 |
| 账号配置弹窗 · 批量粘贴预览 | 当前搜索命中的校验结果行 | 当前搜索内已勾选且为 `create/update` 的行 | 被搜索过滤掉的已勾选行保留并标注不参与 | “应用所选（Y）”；`deduped/unchanged/invalid` 不可勾选 |
| 账号页“选择范围”菜单 | 菜单自身按当前筛选/分页计数 | 仍是显式勾选动作；菜单摘要同步显示本次参与数与筛选外不参与数 | 提供“仅选当前筛选结果（M）”替换掉筛选外勾选；不自动执行 | 菜单项动作语义不变，不直接触发批量动作 |

- 账号页“刷新所选/跳过/恢复”在当前筛选内没有已勾选 live 账号但筛选外仍有勾选时：批量条继续显示，主按钮禁用并给出可见原因“当前筛选内没有已勾选的真实账号；筛选外已勾选不参与本次操作”；用户可清除筛选或显式“仅选当前筛选结果”。
- 账号页筛选变化不清空已选（sessionStorage 当前标签页持久化语义保持），但批量动作对象即时收窄为“筛选内已勾选”；切换筛选后旧动作确认框关闭/失效（强制刷新确认框按当前参与集合重新打开）。
- 自然路径验收：只输入搜索/筛选条件，不点“清空/反选”辅助按钮，勾选目标行后直接提交，断言请求体/同步任务/移除对象/CSV 变更与批量条、主按钮、确认框数量完全一致；未勾选行与筛选外已勾选行不变。

### 界面与复用

#### 参考实现与复用清单（表格门禁）

| 复用项 | 参考实现 | 本设计用法与差异 |
| --- | --- | --- |
| 粘贴校验结果预览表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `ImportRawTable`、`ConfigAccountsTable`；[`table-prefs.ts`](../../apps/web/src/lib/table-prefs.ts) 的 `REMOVED_ACCOUNT_COLUMNS` | 使用 `.table-card.import-table-card`、`.table-scroll.import-table-wrap`、`.data-table`、`table-layout: fixed`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths("account-import-dialog:paste-preview")`、`tableMinWidth`、`.th-label`、`.col-check`（44px 粘左）、`.import-cell-text`、`ProviderBadge`；列配置集中到 `ACCOUNT_PASTE_COLUMNS`（选择、行号、注册商、账号、显示名、结果、目标文件、说明），不新增私有表格 CSS；与参考差异：无操作列、无 `.col-actions`，包含长说明列，窄容器只在表格自身横滚 |
| 粘贴输入网格 | 第三方 `AccountPasteGrid` 适配层 | 仅用于可编辑电子表格式输入；不使用共享数据表列宽协议（它是录入控件而非结果预览表），样式只经适配层消费项目语义令牌，不写一次性表格类 |
| 弹窗与内嵌视图切换 | `AccountImportDialog` 的 `uploadOpen`/`rowEditor`/确认视图；`Dialog` | 在同一 `Dialog` 内新增 `pasteOpen` 视图，不叠第二个弹窗；沿用 `closeDisabled`、忙碌关闭保护、`.remove-confirm-view`/`.remove-body`/`.remove-account-list` 确认模板与 `useToast` |
| 账号页批量条与选择 | [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、`BulkActionBar`、`ActionLimitButton`、`SelectionScopeMenu`、`summarizeSelection` | 复用现有 `.bulk-bar`/`.glass-dock`、`BulkActionBar` 与动作按钮；只将参与集合从“全部已选”收窄为“筛选内已选”并调整文案/计数/禁用原因/清除范围 |
| 状态与徽标 | `ProviderBadge`、共享状态样式/`StatusBadge` | 粘贴预览的“新建/更新/未变化/已去重/已跳过”使用语义状态文本/徽标，不以单一颜色作为唯一提示 |

#### 粘贴视图布局与交互

- 2027-01-01 按 [SPEC-0065](../specs/0065-account-config-add-flow.md) / [账号配置“新增账号配置”入口与单账号/批量双页签设计](account-config-add-flow.md) 调整入口：顶部独立“批量粘贴…”按钮移除，各文件页签工具栏的“新增配置行”改为“新增账号配置”，点击后在同弹窗“新增账号配置”视图的“批量模式”页签中承载批量粘贴（与“单个账号添加”并列，默认选中“单个账号添加”）；批量模式内部流程、网格、校验预览、勾选、确认与失败恢复保持本文既有规则不变。
- 原主视图路径行操作区在“导入账号配置…”之后增加“批量粘贴…”次按钮的设计已由上述入口取代；批量模式打开后标题随所属“新增账号配置”视图，确认/应用阶段显示“确认应用粘贴导入”并隐藏页签条，副标题说明“在标准字段表格中粘贴或编辑 → 校验预览 → 只应用勾选行 → 合并写回 CSV 并更新本地账号；覆盖前自动备份，不测试连接、不同步域名”。
- `edit` 状态：
  - 说明条说明打开即标准字段表格：选中单元格后 `Ctrl+V` 粘贴单列/多行多列/含表头表格（首行字段名/别名自动映射），可逐格编辑，空列在预览/应用时自动忽略；`label` 仅显示名，Mock 不参与。
  - 顶部默认注册商下拉（仅列出现有支持导入的 7 家）与“撤销 / 重做”工具栏并排，工具栏带 `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` 提示与不可用原因；快捷键在编辑阶段生效并拦截原生输入框撤销，避免与统一历史冲突。
  - 网格内部保存 10 个标准字段，默认只显示 `provider` + 当前默认注册商相关字段（如 Hostinger=`provider/account/label/api_token`），数据出现非空值的字段自动补列，工具栏“显示全部字段”可展开全部 10 列（2027-01-01 按 [SPEC-0067](../specs/0067-account-paste-smart-columns.md) 调整）；默认 5 个空白行；网格高度随弹窗可用空间测量调整并在较矮视口保持内部纵向滚动，确保行数多时可滚到底部行（按 SPEC-0066 修复）。工具栏显示“行 · 列”数量、当前选中范围与“添加一行”“删除选中行/末行”“清空表格”。网格仅按需加载，加载中显示占位与失败重试。
  - 粘贴成功在网格下方显示 `role="status"` 摘要（如“已识别表头并映射 6 列（...），从第 1 行开始写入 2 行”），解析失败显示 `role="alert"` 错误并保留网格；底部主按钮“校验并预览（N 行）”（N 为非空数据行数），无有效数据时禁用并说明原因。
  - 移除逐字段输入框、整表文本框、“生成可编辑表格”按钮与“按列粘贴/整表粘贴”模式切换。
- `preview` 状态：
  - 顶部摘要：总行数、可新建、可更新（只覆盖明确填写字段）、未变化、已去重、已跳过、目标文件与备份提示；批次错误/目标冲突用警告块列出。
  - 粘贴校验结果表复用共享协议；校验完成后自动勾选全部可应用行（新建与更新，2027-01-01 按 SPEC-0067 调整），用户可手动取消/调整、重新校验重新勾选；表头复选框只切换当前筛选内可应用行；搜索框过滤预览行并显示清除筛选。
  - 页脚显示 `已选 X · 当前筛选内 Y 参与本次 · 筛选外 Z 不参与`（无筛选外已选时省略后半），以及“清除选择”“返回编辑”“重新校验”“应用所选（Y）”。`Y=0` 时主按钮禁用并显示原因。
- `confirm` 状态使用 `.remove-confirm-view`：列出将写入的目标文件（覆盖/新建、备份名）、新建/更新数量与“更新只覆盖明确填写的非空字段，未提供字段保留本地值，并保留账号 ID、域名缓存与上次同步时间；凭据变化时状态重置为未检查”的说明；不展示凭据值。确认按钮写“应用所选（Y）”；`applying` 中禁用返回/关闭并显示进度文案。
- 成功后关闭粘贴视图回到主视图，`setData(result.list)` 并刷新账号/域名/统计查询，顶部提示/Toast 汇总新建、更新、目标文件与备份名，保持“导入后未测试/未同步”的既有约定。
- 失败状态：校验/应用请求失败保留网格、校验结果与勾选；`CONFIG_CHANGED` 显示“配置已变化，未写入任何文件”并提供重新校验；应用写文件/数据库失败显示可读错误，网格可继续编辑或重试。
- 既有弹窗文件预览表只调整底部动作与选择范围摘要：不再渲染“导入全部”“移除全部”“应用配置变更（全部）”；“应用所选（Y）”确认视图只列出选中的导入行，移除动作只在待移除页签单独确认。
- 可访问性：网格/预览表/按钮全程键盘可达，网格有可访问名且工具栏显示当前选中范围，Tab 不落入不可见单元格；Esc/关闭按状态层级返回并回焦触发按钮；错误与摘要使用 `role="alert"`/`status`；凭据列在确认/预览表中不显示明文，离开视图清空状态。

### 失败与回滚

- 粘贴解析失败、表头缺失/重复、行数/列数/单元格超限：不调用写入、不生成备份、不改 CSV/数据库，保留输入并就地提示。
- 目录不存在/不可读：`404 CONFIG_NOT_FOUND`，保留网格与选择；目录无目标文件或规范名冲突：逐文件错误与批次错误，不写入任何文件。
- 校验后配置被其他程序修改或目标被创建/删除：`409 CONFIG_CHANGED`，不备份不写入；前端保留输入，用户重新校验。
- 备份写入失败或任一目标文件写入失败：中止本批，不修改数据库，按上传覆盖的原子回滚逻辑用本批备份恢复已覆盖文件、删除本批新建文件；回滚失败日志记录目标与备份名（不含凭据）。
- 文件写入成功但数据库事务失败：数据库回滚，随后用本批备份恢复文件/删除新建文件；恢复失败仅记录目标与备份名，界面报告失败，不显示成功。
- 部分失败不允许出现“CSV 已改但账号未更新”或相反半完成状态；整个应用是全有或全无。
- 用户误覆盖可从同目录 `.bak` 手工恢复旧 CSV 后重新读取；不提供自动恢复界面。

### 验证计划

- 服务端单测/集成：
  - 身份与标签：`provider + account` 规范化匹配、大小写/空白、缺 `account`、重复 account、label 省略/更新；既有 CSV 解析/上传校验/行编辑/待移除推断回归；改名启发式移除。
  - 粘贴校验：TSV/CSV 表头与行校验、各注册商凭据、跨注册商同 account、表内后行覆盖、无效行不覆盖、unchanged、本地多 live 重复、Mock 完全忽略（含本地只有 Mock 时仍 create/update）。
  - 合并写入：新文件、已有文件保留原名/表头追加列/未触及行原样、更新只覆盖明确字段并保留未提供旧列、重复身份去重、BOM/CRLF、备份命名、目录变化 `409 CONFIG_CHANGED`、写失败回滚、数据库失败回滚、凭据不出现在响应/日志。
  - 仅选中行：未勾选行不写 CSV/不改库；选中子集只校验/写入其目标文件与哈希；`applied` 数量与调用一致。
- 前端纯函数/组件逻辑：网格剪贴板解析（单列/多列 TSV、CSV 已知表头、BOM/CRLF/引号/单元格内换行/空行保留、单列逗号保留、表头别名映射、未知/重复/空表头列、列数不一致、越界、超长、引号未闭合、空内容）；`buildPastedAccountTable`（空行/空列忽略、provider 默认与逐行覆盖、缺 account/缺 provider 行号）；撤销/重做历史栈（提交/合并连续输入/粘贴独立步骤/撤销/重做/50 步上限/重做分支清空）；账号页/导入弹窗/粘贴预览“筛选内已选/筛选外不选”划分与数量；弹窗状态机/关闭保护/错误保留；`ACCOUNT_PASTE_COLUMNS` 列配置。
- 隔离实例端到端增补：打开即 10 列可横向滚动网格、默认 5 行、无表单中转；选中单元格单列粘贴/无表头填充/多列粘贴/表头别名映射/单列逗号保留；默认注册商变化与错误表头/越界报错可撤销/重做且错误不修改网格；单元格编辑、多格粘贴、增删行、清空表格撤销/重做；校验预览/应用结果、空列不写 CSV、CSV 合并/备份/本地账号保留/ Mock 忽略；回归既有 21 项流程与 `CONFIG_CHANGED`。
- 构建与质量：`pnpm openapi:generate`、`pnpm check`（含 Biome/类型/全部测试）、`pnpm build`（首屏入口预算 ≤400 kB min / ≤130 kB gzip；粘贴网格为按需 chunk 并记录体积）。
- 隔离实例端到端（临时数据目录与临时账号 CSV）：从 Excel 风格 TSV 粘贴多注册商重复/冲突/无效/Mock 行 → 校验预览 → 仅勾选部分行 → 确认应用 → 核对 CSV 合并、备份、本地账号 ID/缓存保留、未勾选行不变；再次验证筛选后筛选外勾选不参与、仅当前筛选内勾选生效；验证 `CONFIG_CHANGED`、写入失败回滚；浏览器控制台/服务日志无凭据。
- 实际入口（默认 `http://127.0.0.1:8765/`）只读走查：在账号配置弹窗查看新入口与布局、粘贴网格主题/键盘/响应式与表格量测；真实配置写入仅在用户明确确认后执行。账号页使用真实筛选走查勾选摘要与禁用原因（不执行真实同步/修改）；必要时用隔离实例验证真实提交。
- 实际页面/表格验收记录逐项列出通过/失败/未执行/不适用，包含 1280 与更宽视口默认/最小列宽量测、表头文案与把手不重叠、单元格边界、截图与控制台/日志检查。

### 验证记录（2026-12-31）

- 自动化与构建：
  - `pnpm openapi:generate` 更新 `docs/design/openapi.json`（新增 `POST /api/v1/import/accounts/paste/validate`、`POST /api/v1/import/accounts/paste/apply` 与共享粘贴 schema）。
  - `pnpm check` 通过：typecheck、Biome、shared 14 文件/83 测试、server 73 文件/535 通过 + 2 既有跳过、desktop 5 文件/21 测试、web 57 文件/297 测试、ops 30、windows 5、electron 6。
  - `pnpm build` 通过：首屏入口 `assets/index-*.js` 394.79 kB minified / 121.63 kB gzip（≤400 kB / ≤130 kB）；`react-datasheet-grid` 按需 chunk `AccountPasteGrid-*.js` 116.87 kB / 32.83 kB gzip + CSS 15.45 kB / 1.67 kB，未进入首屏入口预算。
- 服务端（`apps/server/test/account-paste.test.ts` 与既有导入回归）：身份改为“注册商 + 规范化 `account`”、大小写/首尾空白匹配、`label` 仅显示名与省略保留旧名、缺 `account`/重复 `account`/同身份多 live 冲突、移除同凭据改名启发式；粘贴校验覆盖 TSV/CSV 表头、各注册商凭据、跨注册商同 `account`、表内有效重复后行覆盖（更早行 `deduped`）、后出现无效行不覆盖有效行、`unchanged`、本地多 live 重复、Mock 完全忽略（本地只有 Mock 仍 `create`）、目标冲突批次错误与凭据不泄漏；粘贴应用覆盖仅选中行、已有 CSV 保留原名/追加缺失表头列/未触及行原样/重复旧身份删除并在首次位置写入合并行/新身份追加、BOM/CRLF、`.bak` 同日递增、仅资料/显示名变化保留状态、账号 ID/域名缓存/上次同步保留、Mock 不变、`CONFIG_CHANGED` 不写入、写文件失败与数据库失败整体回滚（含备份清理与日志无凭据）。
- 前端（web 测试 + 组件）：`parsePastedAccountTable` 覆盖 TSV/CSV、BOM、CRLF、引号转义与单元格内换行、全空行、列数不符、重复/缺失表头、超限、标准模板；`partitionSelection` 覆盖作用域内/外划分；`ACCOUNT_PASTE_COLUMNS` 列配置与表头安全宽度；`AccountPastePreviewTable` 复用 `.data-table`/`.col-check`/`.import-cell-text`/`ProviderBadge` 与不可应用行禁用。
- 隔离实例端到端（临时数据目录/临时账号 CSV，`http://127.0.0.1:18765/`，Playwright Chromium）：21 项检查通过 + 额外 `CONFIG_CHANGED` UI 检查通过；覆盖文件配置行仅应用“当前文件 + 搜索”勾选行并保留筛选外已选、待移除仅移除“当前搜索”勾选行并保留筛选外已选、粘贴网格加载/编辑/增删行/暗色主题、校验预览去重/无效/Mock 忽略/目标与备份提示、预览搜索筛选内参与与筛选外不参与、仅应用选中行并核对 CSV/备份/本地账号 ID/域名缓存/上次同步、第二轮多目标合并（保留原表头追加列、未触及行原样、重复旧行删除、新身份追加、同日 `-2` 备份）、Mock 未修改、`CONFIG_CHANGED` 保留网格与预览且不写入；账号页筛选后刷新/强制确认/跳过/恢复只提交当前筛选内已勾选 live 账号（拦截请求体断言），成功后仅清参与勾选并保留筛选外已选，Mock-only 筛选给出禁用原因。隔离实例服务端日志无 error、无凭据值；浏览器控制台与未捕获错误为 0。
- 实际入口只读走查（`http://127.0.0.1:8765/accounts`，Edge 扩展已登录会话，1594×903）：确认“账号配置”主视图新入口“批量粘贴…”与底部“应用所选（0）”；打开粘贴视图粘贴 `spaceship/readonly_probe` 示例并生成网格、校验预览（只读 POST），未点击应用、未修改真实配置目录；预览表默认宽度 68/140/200/160/100/160/240、表头文案与列宽把手重叠面积 0、表头无溢出、单元格越界 0、粘性选择列背景不透明、表格自身横向溢出 0、页面横向溢出 0；截图 `actual-account-dialog-final.png`、`actual-paste-preview-final.png`（同时清理了本次走查在浏览器 localStorage 写入的 `account-import-dialog:paste-preview` 宽度测试键）。
- 表格与主题量测（隔离实例）：1280、1440 与暗色主题下默认宽度 68/140/200/160/100/160/240 与账号列最小宽度 180 均无表头文案/把手重叠、无单元格越界、无页面横向溢出；长显示名/说明在内容盒内省略并保留 `title`；方向键 +8px 只改目标列、Home 到最小宽度、Enter 恢复默认并保持持久化；粘性选择列背景不透明；浅/深色截图均已人工查看。证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-paste-e2e/evidence/`（`paste-grid-1280.png`、`paste-grid-dark-1280.png`、`paste-preview-scope-1280.png`、`paste-preview-1280.png`、`paste-preview-dark-1280.png`、`paste-preview-1440.png`、`paste-preview-selected-1280.png`、`paste-confirm-1280.png`、`paste-confirm-round2-1280.png`、`accounts-scope-1280.png`、`accounts-scope-mock-1280.png`、`actual-account-dialog-final.png`、`actual-paste-preview-final.png`）。
- 常驻服务：最终重启后 `pnpm ops status --json` 为 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 46328 `MainWindowHandle=0`，`webBuildId=mybc3aze-r2usyt12` 与最新 `apps/web/dist/index.html` 一致；服务端日志 `data/server-live.err.log` 无 error。
- 未执行/边界：真实配置目录写入与真实注册商同步未执行（按用户规则仅只读走查；写入/回滚通过隔离实例与服务端故障注入验证）；写文件失败/数据库失败回滚未在浏览器 UI 中触发，由服务端测试覆盖；真实入口账号页筛选批量动作仅验证了文案/禁用原因与隔离实例请求体，未在真实数据上触发同步/修改。

### 验证记录（2026-12-31 增补：直接 Excel 风格网格与撤销/重做）

- 自动化与构建：
  - `pnpm check` 通过：typecheck、Biome（仅既有 lint 警告共 300 warnings/2 infos，不阻断；本次改动文件无新增诊断）、shared 14 文件/83 测试、server 73 文件/535 通过 + 2 既有跳过、desktop 5/21、web 58 文件/308 测试、ops 30、windows 5、electron 6。
  - `pnpm build` 通过：首屏入口 `assets/index-*.js` 395.37 kB minified / 121.89 kB gzip（≤400 kB / ≤130 kB）；`react-datasheet-grid` 按需 chunk `AccountPasteGrid-*.js` 119.06 kB / 33.73 kB gzip + CSS 15.45 kB / 1.67 kB，未进入首屏入口预算。
- 前端（web 测试）：`account-paste.test.ts` 覆盖默认 5 行/10 列、字段别名映射、单列无表头从选中位置填充与扩行、单列逗号保留、单列/多列表头映射（别名、BOM、CRLF、引号内换行、内部空行）、CSV 已知表头、未知/重复表头、只有表头、空表头列带/不带数据、长短行、越界、引号未闭合、空内容、超长单元格、`buildPastedAccountTable` 空行/空列裁剪、默认与覆盖注册商、缺 account/缺 provider 行号；`account-paste-history.test.ts` 覆盖 `providerDefault + rows` 快照提交、连续单元格编辑合并、粘贴独立步骤、撤销/重做、重做分支清空与 50 步上限。
- 隔离实例端到端（临时数据目录/临时账号 CSV，`http://127.0.0.1:18765/`，Playwright Chromium，`e2e-grid.py`）：11 项检查全部通过——打开即 10 列 5 行网格、无表单中转/生成按钮、横向可滚动且页面溢出 0；注册商下拉 8 项（空默认 + 7 家可导入）；默认注册商变化与工具栏/快捷键撤销重做；单列无表头从选中单元格填充与扩行、撤销/重做；表头映射单列贴错列仍落到正确字段并撤销/重做；增删行、单元格编辑、多格无表头粘贴、清空表格（保留默认注册商）撤销/重做；表头别名多列粘贴（`registrar`/`apiKey`/`apiSecret`）写入 2 行并保留空 provider 由默认回退；校验预览仅 2 行、应用后核对 `namesilo.csv` 更新（保留 BOM/未触及行/原表头）、`spaceship.csv` 仅 6 列（空列 `account_id`/`endpoint`/`domains` 未追加）、两份 `.bak`、live 账号 ID/域名缓存/上次同步保留与 Mock 不变；重开重置网格/历史/默认注册商，只有表头/未知表头/越界粘贴显示错误且不修改网格、不产生历史步骤；浏览器控制台与页面错误 0。既有 `e2e.py` 21 项整表/作用域/账号页检查与 `e2e-config-changed.py` UI 检查同步回归通过；隔离服务日志无 error 与凭据泄漏。
- 实际入口只读走查（`http://127.0.0.1:8765/accounts`，Edge 扩展已登录会话，1594×907）：确认“批量粘贴”打开即“5 行 · 10 列”直接网格（`provider`…`domains` 10 列），无字段粘贴框/整表文本框/“生成可编辑表格”按钮，注册商下拉 8 项，网格自身横向可滚动（`clientWidth=1141`、`scrollWidth=1640`），页面横向溢出 0；将默认注册商选为 `spaceship` 后 `Ctrl+Z` 恢复空值、`Ctrl+Shift+Z` 重做；用示例表头别名 `registrar/account/label/password/apiKey/apiSecret` 粘贴 2 行（`readonly_alice` 的 provider 单元格为 `namesilo`、`readonly_bob` 留空由顶部默认注册商回退，未执行校验/应用），显示“已识别表头并映射 6 列…写入 2 行”与“校验并预览（2 行）”；工具栏 `Ctrl+Z` 清空、`Ctrl+Shift+Z` 恢复；再粘贴未知表头 `bogus` 显示就地错误且网格内容不变、无新历史步骤；未点击“校验并预览”或“应用所选”，未写入真实配置目录；取消/关闭后无残留网格与存储键，浏览器控制台错误 0；临时标签页已关闭。截图 `actual-grid-initial.png`、`actual-grid-pasted.png`、`actual-grid-error.png`。
- 常驻服务：最终保模式重启后 `pnpm ops status --json` 为 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 45232 `MainWindowHandle=0`，`webBuildId=mybe39g6-ij0prxew` 与最新 `apps/web/dist/index.html` 一致；服务端日志 `data/server-live.err.log` 无 error。
- 增补证据：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-paste-e2e/evidence/` 下 `grid-direct-1280.png`、`grid-direct-dark-1280.png`、`grid-error-1280.png`、`actual-grid-initial.png`、`actual-grid-pasted.png`、`actual-grid-error.png`；截图已人工查看（含选区半透明底色下单元格文字可读、暗色主题下拉箭头正常）。
- 未执行/边界：真实配置目录写入与真实注册商同步未执行；直接网格写回/回滚由隔离实例与服务端既有故障注入测试覆盖；写文件失败/数据库失败回滚未在浏览器 UI 触发。

### 验证记录（2027-01-01，SPEC-0066 修订）

- 批量网格高度、缺字段补齐/跳过、CSV 保留未映射凭据列、默认注册商取当前文件页签的测试/隔离 E2E/实际入口只读走查记录见 [批量粘贴网格滚动与缺字段行补齐/跳过设计](account-paste-skip-and-grid.md) 与 [SPEC-0066](../specs/0066-account-paste-skip-and-grid.md)；原有批量校验/应用/去重/Mock/作用域流程由本轮 16 项隔离 E2E 与全部回归测试覆盖。
- “只更新明确填写字段”与保留本地旧值的判定、CSV/DB 写回、凭据补齐及验证记录见 [批量粘贴只更新明确填写字段设计](account-paste-provided-fields.md) 与 [SPEC-0068](../specs/0068-account-paste-provided-fields.md)。
- 预览页底栏“重新校验”左侧的“不检查完整性并保存”滑动开关与 info 按需说明（仅放宽新账号缺凭据）、仅缺凭据新账号判定、空凭据本地账号创建、缺凭据外部操作拦截及验证记录见 [批量粘贴缺少凭据强制保存设计](account-paste-force-save-missing-credentials.md) 与 [SPEC-0069](../specs/0069-account-paste-force-save-missing-credentials.md)。

### 替代方案与取舍

- 独立“批量导入”只写本地账号：步骤更少，但会破坏“CSV 是账号真源”，账号会在下次配置同步进入待移除；不采用。
- 粘贴后只写 CSV 不更新本地：保留上传覆盖的两步心智，但用户粘贴后还要再找“应用配置变更”，与便捷导入目标不符；不采用。
- 身份继续用“注册商 + 标签”：无需改既有导入，但标签语义混杂、用户无法解释同名/改名；按用户确认改为“注册商 + account”，label 纯显示。
- 同批重复保留第一行：现有行为但不符合“新的替代旧的”；改为最后有效行胜出，无效行不参与替换。
- 只把“账号配置”的导入全部改为勾选、不改账号页：无法解决账号页筛选外已勾选仍被同步/跳过/恢复的问题；本次两处统一为“当前筛选内已勾选”。
- 引入完整工作簿组件（FortuneSheet/Handsontable）：功能远超需求且体积/许可成本更高；选用按需加载的轻量可编辑网格库，结果预览表继续使用项目共享表格协议。
- 按列粘贴文本框/整表粘贴文本框 + “生成可编辑表格”中转：上一轮曾按该方式实现，但用户反馈仍需表单中转、不是直接 Excel 操作；改为打开即固定 10 列网格并在网格内选中粘贴与表头自动映射，减少步骤且保留单列逗号与空列忽略规则。
