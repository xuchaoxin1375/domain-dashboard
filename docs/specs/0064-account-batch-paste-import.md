## SPEC-0064 账号批量粘贴导入、去重覆盖与筛选勾选作用域

- 状态：Implemented（2026-12-31 用户确认“按此实现”；已实现并通过自动化/隔离实例/实际入口只读走查；同日按用户反馈改为直接 Excel 风格网格与统一撤销/重做并完成验证；2026-12-31 用户验收通过）
- 日期：2026-12-31
- 关联：[设计说明](../design/account-batch-paste-import.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[表格选择作用域与当前筛选结果跨页选择设计](../design/table-selection-scope.md)、SPEC-0005、SPEC-0024、SPEC-0026、SPEC-0027、SPEC-0056

### 目标与用户结果

- 目标：让用户可以在“账号配置”内直接粘贴 Excel/Google Sheets/CSV 风格的账号表格，校验并仅应用勾选行，以“注册商 + account”为唯一身份去重、与本地同身份账号只按明确填写字段更新（2027-01-01 由 [SPEC-0068](0068-account-paste-provided-fields.md) 修订），并把账号页与导入/粘贴预览的批量动作收窄为“当前筛选内已勾选的账号”。
- 用户/角色：本机单用户在账号管理页维护真实注册商账号；从表格/聊天记录复制账号数据时无需先手写 CSV 文件。
- 成功结果：粘贴表格后可编辑、校验预览、只应用勾选行；确认后配置 CSV 与本地 live 账号一致更新（覆盖前备份，失败可回滚），去重与冲突结果清楚可见；筛选后的批量动作、摘要、主按钮、确认框与实际请求完全一致，筛选外已勾选与未勾选行不会被误操作；Mock 不干扰真实导入。

### 范围

- 包含：
  - “账号配置”弹窗内新增“批量粘贴”视图：粘贴含表头表格（TSV/CSV）、可编辑网格（第三方依赖按需加载）、校验预览、勾选应用、确认与结果反馈。
  - 账号唯一身份改为“注册商 + 规范化 `account`”；`label` 仅为显示名；既有配置目录解析、上传校验、逐行导入/行保存与待移除推断统一使用新身份；移除“同凭据识别改名”启发式。
  - 粘贴表内有效重复行后行覆盖前行；与本地已有 live 账号同身份时只按明确填写的非空字段更新并保留未提供旧值、账号 ID、本地域名缓存与上次同步时间（2027-01-01 由 [SPEC-0068](0068-account-paste-provided-fields.md) 修订）；Mock 完全忽略。
  - 新增 `POST /api/v1/import/accounts/paste/validate` 与 `POST /api/v1/import/accounts/paste/apply`，确认后合并写回配置目录 CSV（覆盖前 `.bak` 备份）并在数据库事务中更新选中行对应的 live 账号，失败整体回滚。
  - 账号页批量动作（刷新所选、强制刷新所选、跳过/恢复全量刷新）只作用于当前筛选内已勾选账号；“账号配置”弹窗文件配置行与待移除账号页签的批量动作只作用于当前文件/当前搜索内已勾选行；粘贴预览只作用于当前搜索内已勾选可应用行。
  - 移除“导入全部”“移除全部”“应用配置变更（全部+待移除）”，改为“应用所选（Y）”“移除所选（Y）”“应用所选（Y）”；筛选外已勾选保留但明确标注不参与。
  - 共享契约、OpenAPI、API 契约、设计/组件/表格规范、README 与既有相关文档同步更新。
  - 增补：批量粘贴编辑视图改为打开即显示固定 10 个标准字段列的直接 Excel 风格网格，移除逐字段粘贴框、整表文本框与“生成可编辑表格”中转；支持选中单元格后 `Ctrl+V` 粘贴单列/多行多列/含表头表格，首行匹配字段名或别名时自动按表头映射到标准列；默认显示全部标准列，空列在预览/应用前自动忽略；顶部保留默认注册商，`provider` 列非空值逐行覆盖、空值回退默认。
  - 增补：批量粘贴编辑阶段统一撤销/重做历史（默认注册商、网格单元格编辑、单列/多列/表头粘贴、多格粘贴、增删行、清空表格；`Ctrl+Z`/`Ctrl+Shift+Z`/`Ctrl+Y` 与工具栏按钮）。
- 不包含：
  - 不改变工具栏“导出账号”语义（导出当前筛选与排序的全部匹配账号，不受分页/已选影响）；不改变“全新导入（清空并重建）”的独立破坏性模式。
  - 不改变域名/WHOIS/名称服务器等其他页面的选择作用域；不改变注册商适配器、同步任务、凭据加密、数据库表结构、导出格式。
  - 不新增不使用配置 CSV 的本地账号来源；不修改、提示、计数或清理 Mock 数据（历史 Mock 清理仍走既有 `pnpm ops cleanup-mock` 流程）。
  - 不持久化粘贴草稿与校验结果，不提供自动备份恢复界面。
- 后续阶段：无。
- 支持范围：Windows 本地服务与 Electron 桌面壳共用的 Web 前端/服务端；现有支持的注册商 Spaceship、Hostinger、OpenProvider、NameSilo、Wix、Ultahost、Dynadot；桌面主视口 1280 及更宽，窄屏按项目既有弹窗/表格基线适配。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 账号身份键 = `provider + normalizeAccount(account)`，其中 `normalizeAccount` 为去首尾空白并转小写；`account` 必填、1–320 字符；`label` 为可选显示名（≤80 字符），不参与身份匹配；Wix 仍使用 `account`，`account_id` 保持凭据字段。
  - 粘贴校验对有效行按身份分组，每组只保留最后出现的有效行，更早的有效重复行标为 `deduped`；无效行不参与覆盖；同键本地 live 账号唯一时仅按明确填写的非空字段比较，完全一致（含仅大小写差异）标为 `unchanged`，明确字段有差异标为 `update` 并只覆盖这些字段（2027-01-01 由 [SPEC-0068](0068-account-paste-provided-fields.md) 修订），本地同键 live 账号多于一个标为 `invalid`。
  - Mock 账号不参与粘贴校验/应用/计数/冲突，且不被修改；本地只有 Mock 同键时粘贴行照常按 live `create/update`。
  - `apply` 必须重新校验全部行并确认 `selectedRows` 都是 `create/update`、`expectedTargets` 与选中行目标文件集合及当前哈希/存在性完全一致；只写选中行，整批 CSV 写入与数据库事务全部成功或全部回滚。
  - 写回已有 CSV 前生成同目录 `<原文件名>.<YYYY-MM-DD>.bak`（同日按 `-2` 递增）；新建不备份；保留 BOM/换行/未触及行，表头缺少的粘贴列追加到末尾；`create` 行按映射写入，`update` 行只覆盖明确填写的非空字段并保留未提供/留空旧列（与最终凭据方式冲突的旧凭据列除外；2027-01-01 由 [SPEC-0068](0068-account-paste-provided-fields.md) 修订）；`label` 省略时按规则保留/默认显示名。
  - 选择作用域：筛选/搜索只缩小可见范围，不自动勾选、不改变默认空选；账号页“当前筛选”= 当前搜索/条件/列筛选命中的全部页（不受分页/排序/仅看已选影响）；文件配置行与待移除页签“当前筛选”= 当前文件标签 + 当前搜索；粘贴预览“当前筛选”= 当前搜索。批量动作对象仅为该范围内已勾选的可操作对象；筛选外已勾选保留并明确标注不参与，不计入按钮/摘要/确认/请求。
  - 凭据值、完整粘贴单元格凭据不在校验/应用响应、确认界面、Toast 或日志中返回/记录；离开粘贴视图或关闭弹窗后丢弃网格数据。
  - 直接网格解析剪贴板文本：首行匹配字段名/别名时按表头映射到标准列并忽略该首行，未知/重复表头、只有表头、表头空列带数据、数据行多列时报错且不修改网格；无表头时从选中单元格开始向右/向下填充并按需扩展行，超过 10 列或越界时报错；单列值内逗号保留，CSV 仅在首行是已知字段表头时启用；支持 BOM/CRLF/LF、引号转义、单元格内换行与内部空行；空行忽略，除 `provider` 外全空列不进入请求表头/不写回 CSV；`provider` 列非空覆盖默认、空值回退默认；至少一行 `account`，缺注册商指出数据行号；前端组装表与服务端 `AccountPasteTable` 契约一致。
  - 编辑历史最多 50 步；连续编辑同一网格单元格在短时间窗内合并，粘贴/多格粘贴/表头映射/增删行/清空各自成步；清空表格恢复 5 个空白行并保留默认注册商；撤销/重做后清除过期提示/校验/勾选并同步重置网格；打开/关闭/成功应用重置历史，校验/应用等服务器动作不可撤销。
- 错误与恢复：
  - 解析失败、表头缺失/重复、超限、目录不可用、目标文件冲突不写入文件/数据库，保留输入与错误原因；配置变化返回 `409 CONFIG_CHANGED` 并提供重新校验；写文件失败回滚本批已写文件且不更新数据库；数据库事务失败回滚并恢复 CSV，不显示成功。
  - 账号页筛选/搜索变化后参与集合即时重算，旧确认框不保留过期目标；批量动作成功后只清除参与集合的勾选，筛选外已勾选保留。
- 质量目标：不新增无依据的小上限；粘贴表技术边界 10,000 行/100 列/单格 65,535 字符与 8 MiB 请求体（与既有 4 MiB CSV 上传和浏览器表格可用性匹配）；电子表格库按需加载，首屏入口预算保持 ≤400 kB minified / ≤130 kB gzip；表格预览复用共享协议并完成列宽/单元格量测。
- 正确结果依据：
  - 2026-12-31 用户确认：粘贴入口在“账号配置”内，确认后写 CSV 并更新本地；身份为“同注册商 + 同 account”，`label` 只作显示名；Mock 只在开发阶段使用，粘贴导入完全忽略 Mock；账号列表与导入/粘贴预览批量动作仅作用于当前筛选内已勾选；导入预览的“导入全部/应用配置变更”改为仅应用所选。
  - 用户原始要求：“支持方便的账号批量导入，并且能够去重复；如果有冲突，则以新的代替旧的；筛选出来的账号，只有勾选后的账号才被批量操作作用要定义清楚；可以提供表格式的批量粘贴吗；可以考虑引入第三方依赖。”
  - 既有项目约束：配置目录 CSV 为账号真源、导入只保存本地不测试不同步、覆盖前备份、删除/覆盖前确认、选择作用域须自然路径验证最终请求/实际对象与可见摘要一致（`AGENTS.md`、`DESIGN.md`、SPEC-0024/0026/0027/0056）。

### 验收条件

- AC-01 [MUST] Given 配置目录 CSV、上传文件、行编辑保存或待移除推断中存在 `provider` 与 `account`（含大小写/首尾空白差异），When 解析、匹配或应用，Then 同注册商同规范化 `account` 被视为同一 live 账号并更新原账号（保留 ID、域名缓存、上次同步时间），`label` 变化只更新显示名、省略时已有账号保留旧显示名且新账号默认 `account`；缺少 `account` 的行不可导入并给出原因；不再通过“同凭据”猜测标签改名，`account` 变化按新账号 + 旧账号待移除处理。
- AC-02 [MUST] Given “账号配置”弹窗主视图，When 点击“批量粘贴…”，Then 在同一弹窗内进入“批量粘贴导入”视图（不新增弹窗/路由），直接显示固定 10 个标准字段列的可编辑网格（默认 5 个空白行、可横向滚动），无逐字段输入框/整表文本框/“生成可编辑表格”中转；网格支持单元格编辑、追加/删除行、清空与网格内直接粘贴；解析失败时就地提示且保留网格，不进入校验；粘贴内容不写入浏览器持久化存储。
- AC-03 [MUST] Given 粘贴表包含创建、更新、未变化、重复、缺少凭据/列数不符/未知注册商等行以及本地仅有 Mock 同键账号，When 点击“校验并预览”，Then 服务端返回逐行结果与目标文件/预测备份（不包含任何凭据值）：有效重复行中仅最后一行可应用、更早行标 `deduped` 且不可选；无效行不覆盖有效行；与唯一 live 账号冲突的行标 `update`，完全一致标 `unchanged`，同键多 live 账号标 `invalid`；Mock 不出现在结果、计数或错误中且不阻止 live 创建/更新。
- AC-04 [MUST] Given 粘贴校验结果预览，When 用户搜索/筛选并勾选行，Then 默认不勾选；表头复选框只显式勾选/取消当前筛选内可应用行；`deduped`/`unchanged`/`invalid` 行禁用并显示原因；页脚、主按钮“应用所选（Y）”与确认视图使用“当前筛选内且已勾选”的同一集合与数量；筛选外已勾选保留但标注不参与；未勾选行在后续确认应用后不写入 CSV、不更新本地账号。
- AC-05 [MUST] Given 用户选中部分可应用行并确认，When 调用粘贴应用接口，Then 服务端重新校验并核对选中行集合、目标文件集合/存在性与文件哈希；只合并写入选中行对应的目标文件（已有目标保留原文件名并追加缺失表头列，新目标用规范文件名创建表头，覆盖前生成唯一 `.bak`，未触及行保持原样；`update` 行只覆盖明确填写的非空字段并保留未提供/留空旧列，与最终凭据方式冲突的旧凭据列除外；2027-01-01 由 [SPEC-0068](0068-account-paste-provided-fields.md) 修订）；全部选中行对应的 live 账号在单个数据库事务中按新 CSV 创建/更新；响应与日志只含行/注册商/账号/显示名/文件名/备份名/数量，不含凭据；成功后弹窗关闭粘贴视图、刷新列表与账号/域名/统计查询并提示结果与备份。
- AC-06 [MUST] Given 校验后配置目录被修改/目标文件被创建删除，或备份/写入任一文件失败，或数据库事务失败，When 调用粘贴应用接口，Then 配置变化返回 `409 CONFIG_CHANGED` 且不备份不写文件不改库；写失败回滚本批已覆盖文件并删除本批新建文件、不更新数据库；数据库失败回滚事务并用本批备份恢复文件/删除新建文件；前端保留网格与选择显示错误，不显示成功或半完成状态。
- AC-07 [MUST] Given 账号页存在筛选/搜索/列筛选且勾选集合包含当前筛选内与筛选外账号（含 live 与不可同步账号），When 用户只输入筛选条件（不点清空/反选辅助按钮）勾选目标后执行刷新所选、强制刷新所选、跳过全量刷新或恢复全量刷新，Then 批量条、按钮数量、禁用原因、确认框与最终请求体/同步任务只包含当前筛选内已勾选的 live 账号；未勾选筛选结果与筛选外已勾选不参与；摘要同屏显示本次参与数与筛选外已选不参与数；成功后只清除参与集合的勾选并保留筛选外已选；筛选变化即时重算并使旧确认目标失效。
- AC-08 [MUST] Given “账号配置”弹窗文件配置行页签存在已选行（含其他文件或其他搜索条件外已选行），When 查看/操作批量动作，Then 不渲染“导入全部”“导入所选（直导）”“应用配置变更（全部+待移除）”；仅提供“应用所选（Y）”及逐行“导入”，其中 Y 只为当前文件标签 + 当前搜索内已勾选且可导入且未导入的行；确认视图只列这些行，提交与实际导入只作用于这些行；其他文件/筛选外已选保留并标注不参与。
- AC-09 [MUST] Given 待移除账号页签存在搜索过滤且已选行包含被过滤掉的行，When 查看/操作批量移除，Then 不渲染“移除全部”；“移除所选（Y）”与确认/实际删除只作用于当前搜索内已勾选的待移除账号，Y 与摘要一致；筛选外已选保留并标注不参与；逐行“移除”保留。
- AC-10 [MUST] Given 实现完成，When 运行 `pnpm openapi:generate`、`pnpm check`、`pnpm build`，Then OpenAPI 快照/契约测试/类型检查/Biome/shared/server/desktop/web/脚本测试全部通过，首屏入口预算通过且记录粘贴网格按需 chunk 体积；不新增数据库迁移。
- AC-11 [MUST] Given 隔离实例（临时数据目录与临时账号 CSV），When 走完粘贴含多注册商、重复、冲突 live、无效、Mock 与筛选外勾选的表格 → 校验预览 → 仅勾选部分行 → 确认应用，Then CSV 合并/备份、本地账号保留 ID/缓存/同步时间、未勾选行不变、Mock 不变、结果提示与 `applied` 数量均符合上述规则；另验证 `CONFIG_CHANGED` 与写失败回滚；浏览器控制台与服务端日志无未预期错误且无凭据泄漏。
- AC-12 [MUST] Given 页面与表格交付，When 在 1280 与更宽视口实际打开粘贴视图、校验预览表、确认视图及账号页筛选批量条，Then 粘贴网格与预览表在浅色/深色主题下可读、键盘可完成粘贴/编辑/勾选/确认流程、忙碌关闭保护与错误回读正确；预览表默认/最小列宽下表头文案与列宽把手重叠为 0、单元格不越界、长文本省略并保留完整提示、粘性列背景不透明、无页面横向溢出；实际查看最终构建截图并记录通过/失败/未执行项；常驻实例按既有方式重启加载最新构建且运行模式/端口/认证不变。
- AC-13 [MUST] Given 文档与契约，When 完成实现，Then `docs/design/account-batch-paste-import.md` 状态更新为 Accepted/验证记录，`docs/specs/README.md`、`README.md` 文档索引、`DESIGN.md` 选择作用域/表格规则、`docs/design/frontend-table-design.md` 参考实现表、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/design/account-directory-import.md`、`docs/design/account-config-sync.md` 与 `apps/web/src/components/table/README.md` 中受影响的身份/勾选作用域/导入动作描述已同步，不再保留相冲突的“标签即身份/全部导入默认动作”规则。
- AC-14 [MUST] Given “批量粘贴导入”编辑视图，When 用户打开视图并在网格中操作，Then 直接显示固定 10 个标准字段列（`provider`、`account`、`label`、`password`、`api_key`、`api_secret`、`api_token`、`account_id`、`endpoint`、`domains`）的可编辑网格，默认 5 个空白行、可横向滚动、无按列表单/整表文本框/生成步骤；选中单元格后 `Ctrl+V`：无表头时从选中位置向右/向下填充并按需扩展行；首行匹配字段名或别名（含单列/多列/CSV 已知表头）时自动按表头映射到标准列并忽略该首行；单列值内逗号保留；支持 BOM/CRLF/LF/引号/单元格内换行/内部空行/末尾单换行；未知/重复表头、只有表头、表头空列带数据、数据行多列、越界列、引号未闭合、空内容或超限时给出可读错误且不修改网格；空行忽略、除 `provider` 外全空列自动忽略不进入请求表头/不写回 CSV；顶部默认注册商对整批生效且可被 `provider` 列非空值逐行覆盖、空值回退默认；至少一行 `account`，缺少注册商时指出数据行号；随后复用既有校验预览、勾选、CSV 合并备份与回滚流程，服务端接口与规则不变。
- AC-15 [MUST] Given 粘贴编辑会话中执行了切换默认注册商、单元格编辑、单列/多列/表头粘贴、多格粘贴、增删行或清空表格，When 使用 `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` 或工具栏“撤销/重做”，Then 按统一历史恢复对应快照（最多 50 步，连续编辑同一单元格合并为一步，粘贴/多格粘贴/表头映射/增删行/清空各自成步），清空恢复 5 个空白行并保留默认注册商，网格通过重置同步恢复内容与选区；撤销/重做清除过期提示/校验/勾选/搜索；无步骤或忙碌时按钮禁用且说明原因；校验/确认/应用等服务器动作不可撤销；打开/关闭/成功应用重置，校验失败/应用失败保留历史。
- AC-16 [MUST] Given 增补实现完成，When 运行 `pnpm check`、`pnpm build`、隔离实例端到端与实际入口只读走查，Then 新增前端纯函数测试与既有全部测试/构建预算通过；隔离实例覆盖直接网格（10 列/默认行/横向滚动、单列无表头粘贴、表头自动映射、多列粘贴、单列逗号保留、错误表头/越界不改网格、空列忽略不写 CSV、默认与覆盖注册商）、撤销/重做（默认注册商、单元格编辑、多格粘贴、增删行、清空表格、重开重置）并回归原有粘贴校验/应用/去重/Mock/作用域流程与 `CONFIG_CHANGED`；实际入口保持运行模式/端口/认证不变加载最新构建并完成只读走查；设计与规格/README/DESIGN/表格组件说明同步更新并记录通过/失败/未执行项。

### 风险与恢复边界

- 影响面：`packages/shared` 导入/账号身份契约；`apps/server` 配置目录解析、上传校验、行列保存、待移除推断、新增粘贴校验/应用服务与路由；`apps/web` AccountImportDialog（粘贴视图、文件导入与待移除动作）、AccountsPage 批量动作；OpenAPI/设计文档/测试；`apps/web/package.json` 与锁文件新增按需依赖。
- 风险等级：T3/L3（普通新功能，跨共享契约/服务端/前端/数据写回与敏感凭据边界，改变既有账号身份与批量范围语义）；通过服务端集中校验、全量预检、备份、文件+数据库回滚、隔离实例与自然路径验收控制风险。
- 恢复边界：CSV 覆盖前保留同目录 `.bak`，用户可手工恢复旧 CSV 后重新读取；粘贴应用失败自动回滚文件/数据库；账号身份变化不改数据库结构，现有 live 账号通过 `loginName` 匹配并有 `label` 兼容兜底；回退代码时新增接口/字段为增量、旧数据仍可读取。不自动删除或修改 Mock 数据。

### 设计说明

- 详见 [账号批量粘贴导入与筛选勾选作用域设计](../design/account-batch-paste-import.md)，包含身份/标签规则、粘贴表格与依赖选型、去重冲突矩阵、CSV 合并/应用/回滚机制图、选择作用域矩阵、界面复用清单与验证计划。
- 关键决策：粘贴导入放在“账号配置”内并一步写 CSV + 更新本地；身份统一为“注册商 + 规范化 account”、label 纯显示；同批有效重复后行覆盖、无效行不覆盖；与 live 同身份时只按明确填写字段更新并保留 ID/缓存/同步时间（2027-01-01 由 SPEC-0068 修订）；Mock 完全忽略；账号页/文件配置行/待移除/粘贴预览的批量对象统一为当前筛选内已勾选，筛选外保留但不参与；电子表格输入选用按需加载的 `react-datasheet-grid`（MIT/React 19），结果预览表继续复用共享表格协议。
- 与既有规格的关系：本规格调整 `account-directory-import.md` / `account-config-sync.md` 中“注册商 + 标签为身份/同凭据改名”的规则、调整 `account-config-sync.md` 中“导入全部/应用配置变更/移除全部”的动作，以及把 SPEC-0056 的“已选含筛选外仍参与账号页批量动作”收窄为“仅当前筛选内已勾选参与”；其他表页面维持既有作用域。

### 任务

- T-01：身份与去重基础契约及既有导入路径改接
  - AC：AC-01
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts` 及测试；`apps/server/src/import/account-directory.ts`、`account-upload.ts`、`row-save.ts`、`account-list.ts`、`apps/server/src/import/csv.ts` 及对应测试；不新增数据库迁移
  - 完成：配置目录解析、上传校验、行保存与待移除推断按“注册商 + 规范化 account”工作；label 仅显示；移除同凭据改名启发式；Mock 不参与粘贴校验（后续切片接入）
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`（先补失败样例再改实现）
  - 证据：`packages/shared/src/accounts.ts` 新增 `normalizeAccountIdentifier`/`accountIdentityKey`；`account-directory.ts` 按 provider+规范化 account 匹配、label 仅显示名、移除改名启发式；`account-upload.ts` 上传校验要求 account 列并按身份查重；`row-save.ts`/`live.ts` 支持仅显示名/资料变化保留状态；既有导入/上传/编辑/待移除/重置/资料预填充测试全部更新并通过；`pnpm check` 通过（shared 83、server 535+2 skipped）
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-02：粘贴校验/应用服务端与契约
  - AC：AC-03、AC-05、AC-06（服务端部分）
  - 依赖：T-01
  - 范围：新增 `apps/server/src/import/account-paste.ts`（或等价模块）、`routes/import.ts`、`account-directory.ts` 复用辅助、`packages/shared` 粘贴 schema、OpenAPI 生成与 API 契约测试；复用/抽取 CSV 备份写入回滚辅助
  - 完成：validate 返回逐行结果/目标/备份（无凭据）；apply 按选中行合并 CSV、备份、事务更新本地账号、失败回滚、核对目标哈希
  - 验证：服务端单测/集成（粘贴合并、去重、Mock 忽略、仅选中、CONFIG_CHANGED、写失败/数据库失败回滚、日志无凭据）
  - 证据：新增 `apps/server/src/import/account-paste.ts`、`apps/server/test/account-paste.test.ts`（8 测试覆盖 validate/apply/去重/Mock/仅选中/CSV 合并表头追加与备份/CONFIG_CHANGED/写失败与数据库失败回滚/路由与 CSRF/no-store/目录缺失）；`pnpm openapi:generate` 更新快照；`contract.test.ts` 通过
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-03：前端粘贴视图、预览表与文件配置行/待移除动作收窄
  - AC：AC-02、AC-03、AC-04、AC-05（前端）、AC-06（前端）、AC-08、AC-09、AC-12
  - 依赖：T-02（接口契约可先用约定类型并行）
  - 范围：`apps/web/package.json`/锁文件、`apps/web/src/components/AccountImportDialog.tsx`、新增 `AccountPasteView`/`AccountPasteGrid`/预览表/粘贴解析与选择作用域纯函数、`apps/web/src/lib/table-prefs.ts`、`apps/web/src/api/client.ts`、`apps/web/src/styles.css`（仅共享适配需要的语义样式，不新增一次性表格 CSS）及测试
  - 完成：“账号配置”内粘贴/校验/勾选/确认/成功/失败全流程可用；按需加载网格；文件配置行与待移除页签仅应用/移除当前筛选内已勾选；无“导入全部/移除全部/应用配置变更（全部）”
  - 验证：web 纯函数/组件测试、`pnpm --filter @domain-dashboard/web typecheck`、表格与主题实测量测
  - 证据：新增 `react-datasheet-grid@4.11.6` 按需 chunk（116.87 kB / 32.83 kB gzip + CSS 15.45 kB / 1.67 kB）；新增 `AccountPasteGrid.tsx`/`AccountPasteView.tsx`/`lib/account-paste.ts`/`ACCOUNT_PASTE_COLUMNS`；AccountImportDialog 新增粘贴编辑/预览/确认/成功/失败视图并移除导入全部/移除全部/应用配置变更（全部）；文件配置行与待移除仅保留应用所选/移除所选且只作用当前文件/搜索内勾选；web 测试 57 文件/297 通过；隔离实例 E2E 与表格/暗色量测通过
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-04：账号页筛选内勾选作用域
  - AC：AC-07、AC-12
  - 依赖：无（可与 T-03 并行）
  - 范围：`apps/web/src/pages/AccountsPage.tsx`、相关纯函数/测试与必要 `BulkActionBar`/`SelectionScopeMenu` 摘要文案（不改其他页面作用域）
  - 完成：批量摘要、主按钮、禁用原因、确认框与请求只使用当前筛选内已勾选；筛选外保留并标注不参与；成功后仅清参与勾选
  - 验证：纯函数测试 + 隔离实例/实际页面自然路径走查（筛后勾选直接提交并核对请求/任务）
  - 证据：`AccountsPage.tsx` 仅用当前筛选内已勾选 live 作为批量动作目标；`partitionSelection` 测试；隔离实例拦截 POST `/sync-runs`、`/accounts/sync-paused` 断言只提交当前筛选内已勾选 live，强制刷新确认目标与 Mock-only 禁用原因、成功后仅清参与勾选；实际入口只读走查通过
  - 状态：DONE
  - 下一步：无
  - 阻塞：无
- T-05：隔离端到端、实际入口交付验收与文档收口
  - AC：AC-10、AC-11、AC-12、AC-13
  - 依赖：T-01–T-04
  - 范围：临时数据目录/CSV 隔离实例 E2E、常驻实例保模式重启与只读走查、`pnpm check`/`pnpm build`/`pnpm openapi:generate`、设计与规格状态/验证记录、README/规范/API 文档；验收前不提交
  - 完成：全部必需 AC 有真实证据，交付摘要、截图/预览、未执行项与常驻服务状态齐全，用户验收后再提交
  - 验证：见 AC-10–AC-13
  - 证据：`pnpm openapi:generate`、`pnpm check`、`pnpm build` 通过；隔离实例 21 项 E2E 检查 + CONFIG_CHANGED UI 检查通过；实际入口只读走查与表格/暗色量测通过；常驻实例保模式重启（lan/password/0.0.0.0:8765，`buildChanged=false`）；文档同步更新；证据与截图见[设计验证记录](../design/account-batch-paste-import.md#验证记录2026-12-31)
  - 状态：DONE（已验收）
  - 下一步：已按仓库规范提交并同步
  - 阻塞：无

- T-06：直接 Excel 风格网格与统一编辑撤销/重做（2026-12-31 增补，替代原按列表单迭代）
  - AC：AC-14、AC-15、AC-16
  - 依赖：T-03
  - 范围：`apps/web/src/lib/account-paste.ts` 网格剪贴板解析/表头映射/空列裁剪/组装与测试；`account-paste-history.ts` 历史栈适配 `providerDefault + rows` 与测试；`AccountImportDialog.tsx` 直接网格编辑视图、默认注册商、历史工具栏/快捷键与反馈；`AccountPasteGrid.tsx` 固定 10 列、选区跟踪、自定义粘贴/表头映射与重置；移除 `AccountPasteColumnEditor.tsx` 与对应测试；`styles.css` 仅保留/新增 `.account-paste-*` 语义适配样式；不改服务端与共享粘贴契约
  - 完成：打开即 10 列 Excel 网格且无表单中转；单列/多列/表头映射粘贴、单列逗号保留、错误提示与空列忽略符合 AC-14；统一历史覆盖 AC-15 全部操作与快捷键；文档同步
  - 验证：web 纯函数测试 + typecheck；隔离实例 E2E 直接网格与撤销/重做；实际入口只读走查
  - 证据：`apps/web/src/lib/account-paste.ts` 新增 `applyPastedGridText`/`buildPastedAccountTable`/`createEmptyPasteGridRows` 与别名映射，`account-paste-history.ts` 快照改为 `providerDefault + rows`；`AccountImportDialog.tsx` 直接渲染 `AccountPasteGridLoader`、默认注册商与历史工具栏/快捷键；`AccountPasteGrid.tsx` 固定 10 列、自定义粘贴捕获/表头映射/选区跟踪/重置；移除 `AccountPasteColumnEditor.tsx`；`styles.css` 仅 `.account-paste-*` 适配样式与半透明选区底色；新增/扩展 web 测试（`account-paste.test.ts`、`account-paste-history.test.ts`，web 58 文件/308 通过）；`pnpm check`、`pnpm build` 通过（首屏 395.37 kB / 121.88 kB gzip，网格 chunk 119.06 kB / 33.73 kB gzip + CSS 15.45 kB / 1.67 kB）；隔离实例新增 11 项直接网格 E2E 通过、既有 21 项与 `CONFIG_CHANGED` 回归通过，服务日志无 error/凭据；实际入口只读走查与截图通过；文档同步见设计验证记录
  - 状态：DONE（已验收）
  - 下一步：已按仓库规范提交并同步
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认身份规则 + 既有导入/待移除契约 | shared import schema、account-directory/upload/row-save、前端解析 | server/shared 测试 + 回归 | shared 83、server 535+2 skipped 通过；`account-paste.test.ts` 身份/显示名/Mock/重复用例；既有导入/上传/编辑/待移除/资料预填充回归通过 | PASS |
| AC-02 | 用户确认粘贴入口 + 直接 Excel 网格需求 | AccountImportDialog 粘贴视图、`applyPastedGridText`、AccountPasteGrid | web 测试 + 浏览器走查 | `account-paste.test.ts` 解析/映射/空列用例；E2E 打开即 10 列 5 行可横向滚动网格、无表单中转、网格编辑/增删行/暗色截图；实际入口只读打开粘贴视图与网格 | PASS |
| AC-03 | 去重/冲突/Mock 忽略规则 | paste validate 服务、预览表 | server 集成 + web 组件 + E2E | `account-paste.test.ts` 校验覆盖去重/无效/Mock/目标冲突/无凭据泄漏；`account-paste-preview.test.ts`；E2E 第 1/2 轮预览汇总与行状态断言 | PASS |
| AC-04 | 用户确认粘贴预览仅作用当前筛选内已勾选 | 粘贴预览/选择纯函数/确认视图 | web 测试 + E2E 自然路径 | E2E 搜索 namesilo 后摘要 `已选 2 · 当前筛选内 1 参与本次 · 筛选外 1 不参与`、确认仅 namesilo 行、应用仅更新该行；`partitionSelection` 测试 | PASS |
| AC-05 | 用户确认写 CSV 并更新本地 + 合并/备份规则 | paste apply 服务、CSV 合并/备份/DB 事务 | server 集成 + E2E 核对 CSV/DB | `account-paste.test.ts` 精确断言合并文本/表头追加/未触及行/备份/账号 ID/域名缓存/同步时间；E2E 两轮应用核对三份 CSV、`.bak`/`-2.bak` 与 API 账号状态；写回语义已由 [SPEC-0068](0068-account-paste-provided-fields.md) 修订并另附证据 | PASS |
| AC-06 | 配置变化与写入失败回滚规则 | paste apply 回滚 + 前端错误保留 | server 故障注入测试 + E2E | `account-paste.test.ts` `CONFIG_CHANGED`、写文件失败回滚、数据库失败回滚；隔离 E2E `CONFIG_CHANGED` UI 保留预览/勾选并提示“配置已变化，未写入任何文件” | PASS |
| AC-07 | 用户确认账号页仅当前筛选内已勾选 | AccountsPage 参与集合/批量条/确认 | 纯函数 + 浏览器自然路径核对请求/任务 | 隔离 E2E 拦截 `/sync-runs` 与 `/accounts/sync-paused` 断言只提交当前筛选内已勾选 live；摘要/强制确认/Mock-only 禁用原因/成功后仅清参与勾选；实际入口只读走查 | PASS |
| AC-08 | 用户确认导入预览改为仅应用所选 | AccountImportDialog 文件配置行 footer/confirm | web 测试 + 浏览器走查 | E2E 文件配置行选择 3 行、搜索 old 后仅确认/导入 1 行，筛选外 2 行保留勾选且未导入；无“导入全部/应用配置变更（全部）”按钮 | PASS |
| AC-09 | 用户确认待移除同样仅所选 | AccountImportDialog 待移除 footer | web 测试 + 浏览器走查 | E2E 待移除页签选择 2 个账号、搜索 One 后仅确认/移除 1 个，筛选外保留且按钮禁用；无“移除全部” | PASS |
| AC-10 | 项目统一门禁与预算 | 全仓构建/测试/OpenAPI | `pnpm openapi:generate`、`pnpm check`、`pnpm build` | 三命令通过；首屏 395.37 kB / 121.88 kB gzip；网格 chunk 119.06 kB / 33.73 kB gzip + CSS 15.45 kB / 1.67 kB | PASS |
| AC-11 | 隔离实例全流程与失败恢复 | 隔离 E2E | 临时数据目录/CSV 浏览器 + 文件/DB 断言 | 隔离实例 21 项 E2E + CONFIG_CHANGED UI 检查通过；CSV/备份/DB 精确断言；Mock 不变；服务日志无 error/凭据 | PASS |
| AC-12 | 项目表格/主题/可访问/常驻服务交付门禁 | 前端视图/样式/常驻服务 | 浏览器量测/截图/控制台与服务日志/重启复核 | 1280/1440/暗色量测：表头把手重叠 0、单元格越界 0、页面横向溢出 0、省略+title、粘性列不透明、键盘列宽/最小宽恢复；截图已查看；实际入口只读走查；常驻服务 `buildChanged=false` 保模式运行 | PASS |
| AC-13 | 项目文档与契约一致性要求 | 设计/规格/README/DESIGN/表格规范/API 契约/OpenAPI | 文档核对 + 契约测试 + 旧规则检索 | 已更新设计/规格/README/DESIGN/frontend-table-design/api-contract/openapi/account-directory-import/account-config-sync/table-selection-scope/table README 等；契约测试与 `pnpm check` 通过 | PASS |
| AC-14 | 用户确认直接 Excel 网格 + 选中位置粘贴 + 表头自动映射 + 全部标准列空列忽略 | `applyPastedGridText`/`buildPastedAccountTable`、`AccountPasteGrid`、`AccountImportDialog` | web 纯函数测试 + 隔离 E2E + 实际入口只读 | `account-paste.test.ts` 覆盖单列/多列 TSV/CSV/别名表头/逗号保留/引号换行/BOM/错误与越界/空列裁剪/默认与覆盖注册商；隔离 E2E 覆盖 10 列 5 行横向滚动、单列无表头粘贴、表头映射、多列粘贴、错误不改网格、空列不写 CSV 与应用；既有 21 项回归通过；实际入口确认直接网格与错误提示 | PASS |
| AC-15 | 用户确认统一编辑历史与快捷键 | `account-paste-history.ts`、`AccountImportDialog` 历史工具栏/快捷键、`AccountPasteGrid` resetKey 同步 | 历史纯函数测试 + 隔离 E2E + 实际入口只读 | `account-paste-history.test.ts` 快照合并/撤销/重做/50 步；隔离 E2E 覆盖注册商变化、单列/表头粘贴、增删行、单元格编辑、多格粘贴、清空表格、重开重置；实际入口 `Ctrl+Z`/工具栏撤销/重做与网格内 `Ctrl+Z` 通过 | PASS |
| AC-16 | 增补交付门禁 | 测试/构建/隔离 E2E/实际入口/文档 | `pnpm check`、`pnpm build`、隔离实例、常驻服务重启只读走查、文档核对 | `pnpm check` 通过（shared 83、server 535+2 skipped、desktop 21、web 58 文件/308 测试、ops 30、windows 5、electron 6）；`pnpm build` 预算通过（首屏 395.37 kB/121.88 kB gzip）；隔离实例 11 项直接网格新增 + 21 项回归 + CONFIG_CHANGED 通过、服务日志无 error/凭据；实际入口只读走查、控制台/日志无 error；常驻服务保模式重启 `buildChanged=false`；设计/规格/README/DESIGN/表格 README 同步 | PASS |

### 规格变更记录

- 2026-12-31：创建 Draft；按用户确认的入口/身份/Mock/选择作用域/仅应用所选五项决策冻结验收条件，待确认后进入实现。
- 2026-12-31：用户确认“按此实现”；完成 T-01–T-05，状态更新为 Implemented（待用户验收），RTM 全部 PASS；验收前不提交。
- 2026-12-31：用户反馈增补“按列粘贴”（保留整表粘贴、顶部默认注册商可被 provider 列覆盖、非空列行数一致、首行匹配字段名自动忽略）与统一编辑历史撤销/重做（按列粘贴框 + 网格均支持 Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y）；新增 AC-14–AC-16 与 T-06，进入实现，验收前不提交。
- 2026-12-31：完成 T-06 与全部验证，RTM AC-14–AC-16 PASS；状态保持 Implemented（待用户验收），验收前不提交。
- 2026-12-31：用户反馈“我希望批量粘贴直接提供 excel 风格的操作”，确认三项决策（打开即 Excel 网格、去掉表单中转；选中位置粘贴 + 表头自动映射；显示全部标准列、空列自动忽略）；按列粘贴表单迭代被替代，重写 AC-02/AC-14–AC-16 与 T-06，进入直接网格实现。
- 2026-12-31：完成直接 Excel 网格与统一撤销/重做改造及全部验证，RTM AC-14–AC-16 PASS；状态保持 Implemented（待用户验收），验收前不提交。
- 2026-12-31：用户验收通过，按仓库规范提交并同步。
- 2027-01-01：部分行为由 [SPEC-0066](0066-account-paste-skip-and-grid.md) 与 [SPEC-0067](0067-account-paste-smart-columns.md) 修订：批量网格高度随视口并确保可滚到底部；默认注册商取当前文件页签；`provider`/`account` 始终输出，个别行缺必填字段不再阻止整批；已有账号缺凭据沿用本地原凭据且写回保留未映射凭据列；预览 `invalid` 显示“已跳过”；网格按当前注册商动态显示字段列并提供“显示全部字段”；校验预览后自动勾选全部新建与更新行（用户可手动调整，重新校验重置）。
- 2027-01-01：写回与更新判定由 [SPEC-0068](0068-account-paste-provided-fields.md) 修订：只比较明确填写的非空字段，空值/未提供字段保留本地旧值；仅大小写差异不算资料变化；`update` 行不再整行替换，OpenProvider 密码/Token 切换时清空冲突旧凭据列。AC-05 文本同步更新，旧证据只覆盖修订前的整行替换语义。
