## 账号配置更名与客户端导入覆盖设计

- 状态：Accepted（2026-12-21 用户确认按设计实现，包含多 CSV/文件夹/ZIP 包、fflate 依赖与同目录按日期 `.bak` 备份）
- 日期：2026-12-21
- 关联：[SPEC-0026：账号配置更名与客户端导入覆盖备份](../specs/0026-account-config-upload.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[API 契约](api-contract.md)、[前端表格设计与开发规范](frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 原功能显示名容易被理解为自动同步注册商数据，实际职责是管理配置目录 CSV 与本地账号配置；现统一使用显示名“账号配置”。
- 当前客户端只能读取和编辑服务端配置目录 `accounts.directory` 下已有的 `*.csv`，浏览器或 Electron 客户端无法选择本机的账号配置文件导入并覆盖服务端旧配置。
- 覆盖配置目录 CSV 属于会丢失旧配置的写入操作，需要覆盖前按日期自动备份，并在写入前校验 CSV 格式、注册商以及字段是否与目标注册商配置对得上，避免错误文件覆盖旧配置。

## 目标

- 将界面与文档中的该功能显示名称统一改为“账号配置”；内部组件名、路由、API 路径、存储键与文件名保持兼容。
- 在“账号配置”弹窗内提供客户端导入入口：支持一次选择一个或多个 `.csv` 文件、一个包含 CSV 的文件夹，或一个 `ZIP` 压缩包；上传到服务端校验后覆盖配置目录中对应注册商的 CSV。
- 服务端校验每个 CSV 的注册商识别、必需字段、行级凭据/endpoint/Wix 可选域名清单与标签规则；任何文件或行不合法都拒绝整批，不修改磁盘。
- 目标注册商在配置目录已有唯一对应 CSV 时覆盖该文件；没有对应文件时按规范文件名新建；存在多个候选、混合/损坏候选或同批重复目标时拒绝并提示手动处理。
- 覆盖已有文件前，同目录自动生成按日期命名的 `.bak` 备份；备份失败不覆盖；`.bak` 不参与 CSV 解析、预览与目录 CSV 计数。
- 覆盖只写配置目录 CSV 并刷新弹窗预览；本地账号仍由用户点击“应用配置变更”或“全新导入”后才更新，不自动测试连接或同步域名。

## 非目标

- 不自动应用到本地账号、不自动清空重建、不触发注册商 API、不测试连接、不同步域名。
- 不删除或清空其他注册商 CSV；不支持从界面删除配置文件或备份文件；不提供备份自动清理与一键恢复界面。
- 不支持 ZIP 加密、分卷或 ZIP64 压缩包；不递归读取配置目录子目录；不读取服务器本机路径或远程 URL 作为导入源。
- 不修改设置页“账号配置”的目录配置与 CSV 预览布局；不改数据库表结构，不新增迁移。
- 不把历史设计/规格文件名、组件名、路由、存储键或 API 路径改为新名称。

## 关键决策

### 更名范围

- 客户端可见文案统一使用“账号配置”，包括账号页页头按钮、空态按钮与说明、行内编辑按钮 `title`、账号页脚注、弹窗标题、设置页说明；文档（README、DESIGN.md、docs/design、docs/specs、架构与 API 接入说明）中该功能显示名统一替换为“账号配置”。
- `AccountImportDialog` 组件名、`/api/v1/import/accounts*` 接口、`accounts.directory` 设置键、`account-import-dialog:*` 列宽存储键与 `docs/design/account-config-sync.md` 等文件路径不变。

### 客户端导入输入与限制

- 弹窗路径行“更改目录 / 重新读取”旁新增次按钮“导入账号配置…”，打开同一弹窗内的导入视图（不叠第二个弹窗），提供三种选择方式：
  - “选择 CSV 文件”：`<input type="file" multiple accept=".csv,text/csv">`，可多选。
  - “选择文件夹”：`<input type="file" multiple webkitdirectory>`，取其中 `.csv` 文件（忽略非 CSV；按 `webkitRelativePath` 读取，目标映射只使用 basename；重复 basename 拒绝）。
  - “选择 ZIP 包”：`<input type="file" accept=".zip,application/zip">`，服务端解包其中的 `.csv` 条目（忽略目录、非 CSV、`__MACOSX/` 与 `._*` 资源文件；不支持加密或 ZIP64，遇到直接拒绝并说明原因）。
- 上传请求体只包含文件名与 Base64 内容，不写临时上传目录；单批最多 50 个 CSV，单个 CSV 解码后不超过 1 MiB，整批 CSV 解码后合计不超过 4 MiB，ZIP 压缩包文件不超过 4 MiB、条目不超过 200 个、解压后总大小不超过 32 MiB（其中 CSV 合计仍不超过 4 MiB）；超限返回可读错误且不写磁盘。`POST /import/accounts/upload/validate` 与 `/upload/apply` 单独设置路由 `bodyLimit` 为 8 MiB，其余路由沿用 1 MiB。
- 服务端使用严格 UTF-8 解码（允许 UTF-8 BOM，拒绝非法 UTF-8 与 NUL 字节），保留原始文本用于覆盖写入，不重新序列化 CSV。
- ZIP 解包使用 `fflate`（纯 JS、体积小、无原生依赖）；解包前先读取中央目录校验条目数量、未压缩总大小与是否加密/ZIP64，防止压缩炸弹或超限解包；不引入流式解包或原生依赖。

### 注册商识别与字段校验

- 每个上传 CSV 只能对应一个注册商，目标注册商按以下顺序识别：
  - `provider`/`registrar` 列存在非空值时：所有非空值归一后必须指向同一个受支持注册商；出现多个注册商直接拒绝。
  - 文件名（去扩展名）可按现有别名映射到注册商（如 `spaceship.csv`、`hostiginer.csv`、`hostinger.csv`）。
  - 两者都存在且指向不同注册商时拒绝，不允许静默以其中一方为准；两者都无法识别时拒绝。
- 表头校验：
  - 表头不能为空，列名去空白后不能为空，归一列名不能重复。
  - 按注册商要求必需语义字段，沿用现有解析列名与别名；附加/忽略列允许保留（如既有 `spaceship.csv` 的 `email`、`email_password`、`password`、`name`、`address`、`phone`，以及 `namesilo.csv`/`ultahost.csv`/`wix.csv` 的 `password`、`mode` 等）。
  - 必需字段：
    - Spaceship：`account`、`api_key`、`api_secret`。
    - Hostinger：`account` 或 `label`，`api_token`（含既有 `token`/`access_token`/`api_key` 等别名）。
    - OpenProvider：`account`（或 `username`/`email` 等既有别名），且存在 `password` 或 API Token 列（`api_token`/`token`/`access_token`）；`endpoint` 可选。
    - NameSilo：`account` 或 `label`，`api_key`（含既有别名）。
    - Wix：`account` 或 `label`，`api_key`、`account_id`；`domains` 可选（兼容字段，不参与自动发现同步）。
    - Ultahost：`account` 或 `label`，`api_key`（含既有别名）。
- 行级校验（跳过全空行，数据行从 1 开始计数；返回的错误只含行号与原因，不含凭据值）：
  - 每行列数必须与表头一致；`provider` 列非空值必须等于该文件注册商。
  - 复用现有凭据解析规则校验必填凭据、OpenProvider `endpoint` 仅允许官方生产/沙箱主机、Wix `account_id` 必填且提供 `domains` 时各项均为有效域名且不超过 1000 个。
  - 标签可解析、非空且不超过 80 字符；同一上传文件内同一注册商标签不得重复。
  - 仅表头、零数据行的文件在表头校验通过时视为合法空配置（可用于清空该注册商账号），覆盖后由现有同步预览列为待移除账号；完全空文件或无表头文件拒绝。
- 校验结果：任一文件或批次存在错误（含无法识别注册商、字段不匹配、行级错误、目标解析冲突）时整批无效，不写任何文件；每个文件最多返回前 20 条行级错误并在错误文案中注明其余错误数量；响应不返回任何单元格凭据值，只返回列名、行数与错误原因。

### 目标文件解析与覆盖规则

- 在配置目录存在且可读的前提下，先按现有导入解析读取目录中 `*.csv`（包含当前注册商解析结果与文件哈希）：
  - 目标注册商已有唯一可解析且 `provider` 为该注册商的 CSV：覆盖该文件并保留其原文件名（例如现有 `hostiginer.csv` 保持原名）。
  - 没有任何对应文件：在配置目录新建规范文件名 `<provider>.csv`（`spaceship.csv`、`hostinger.csv`、`openprovider.csv`、`namesilo.csv`、`wix.csv`、`ultahost.csv`）；若规范文件名已被无法识别为对应注册商的文件占用，拒绝并提示先手动处理。
  - 存在多个对应注册商候选、存在包含该注册商行但不是单一注册商的混合/损坏 CSV、或存在文件名属于该注册商却无法解析的 CSV：拒绝并说明冲突文件，不猜测覆盖目标。
  - 同一上传批次中多个文件解析到同一注册商/同一目标文件：整批拒绝并提示重复。
- 覆盖按目标文件名排序依次写入；不触碰其他注册商 CSV、设置、数据库与备份文件。
- 覆盖后文件内容与客户端上传字节一致（保留 BOM、CRLF/LF、引号与原有表头文本）；不修改上传文件内容。

### 按日期自动备份

- 仅覆盖已存在的目标文件前生成备份：备份位于同一配置目录，名称为 `<原文件名>.<YYYY-MM-DD>.bak`，日期取服务端本地日期；同一天重复覆盖按 `-2`、`-3` 递增避免覆盖旧备份，例如 `spaceship.csv.2026-12-21.bak`、`spaceship.csv.2026-12-21-2.bak`。
- 备份内容为旧文件原始字节的精确副本并保留原文件权限；备份写入失败则中止本次覆盖，不修改目标文件。
- 新建目标文件不产生备份；备份文件不以 `.csv` 结尾，现有目录读取、设置页目录校验 CSV 计数、导入预览、待移除推断均不会读取到 `.bak`；不自动清理备份，由用户自行管理。
- 回滚/恢复：需要恢复旧配置时，用户可将对应 `.bak` 复制/重命名回目标文件名并点击“重新读取”。

### 校验与应用接口

- `POST /api/v1/import/accounts/upload/validate`（请求 `{ uploads: [{ name, contentBase64 }] }`）：
  - 只读校验，不创建备份、不写任何文件、不修改本地账号。
  - 返回 `{ valid, files: [{ sourceName, provider, targetFile, targetExists, targetFileHash, backupFile, rowCount, columns, valid, errors: [{ row, message }] }], errors: string[] }`；`backupFile` 为按当前目录预测的备份文件名（新建时为 `null`），`targetFileHash` 为当前目标文件哈希（新建时为 `null`），`errors` 为批次级错误。文件名与列名可返回，凭据列只返回列名不返回值。
  - 目录不存在返回 `404 CONFIG_NOT_FOUND`；目录不可读沿用 `CONFIG_NOT_FOUND`；上传格式/大小/解包错误返回 `422 CONFIG_INVALID` 或 `422 VALIDATION_ERROR`。
- `POST /api/v1/import/accounts/upload/apply`（请求 `{ uploads: [...], expectedTargets: [{ file, fileHash }] }`）：
  - 服务端重新解包并完整校验，校验失败不写任何文件。
  - 重新解析目标与当前哈希，必须与 `expectedTargets` 完全一致（目标集合、已有文件哈希或新建时 `null`）；不一致或文件在预览后被修改/创建/删除时返回 `409 CONFIG_CHANGED`，不备份也不写文件。
  - 通过后按顺序先写备份再原子替换目标；任一步失败时回滚本批已修改文件（用本批备份恢复已覆盖文件、删除本批新建文件），回滚失败记录服务端日志并保留备份路径供手工恢复，返回 `500 CONFIG_WRITE_FAILED` 或原错误；失败不修改本地数据库。
  - 成功返回 `{ applied: [{ sourceName, provider, targetFile, backupFile, rows, created }], list: AccountImportList }`，`list` 为覆盖后的最新目录预览（沿用现有 `GET /import/accounts` 结构），账户数据库不变。
  - 响应继续使用 `Cache-Control: no-store`；日志只记录源文件名、目标文件名、注册商、行数、备份文件名与动作，不记录 CSV 内容或凭据。
- 不新增错误码，沿用 `CONFIG_NOT_FOUND`、`CONFIG_INVALID`、`VALIDATION_ERROR`、`CONFIG_CHANGED`、`CONFIG_WRITE_FAILED`；OpenAPI 快照与 API 契约同步更新。

### 界面与交互

- 弹窗主视图路径行操作区在“重新读取”后增加“导入账号配置…”按钮，打开同弹窗内的上传视图（`uploadOpen` 状态，不新增弹窗）；标题为“导入账号配置（覆盖旧配置）”，副标题说明从客户端选择 CSV/文件夹/ZIP，校验注册商字段后覆盖配置目录对应文件并自动备份旧文件，只写 CSV、不自动更新本地账号。
- 上传视图状态机：`choose`（选择文件/文件夹/ZIP）→ `validating`（上传校验中）→ `result`（全部合法，展示将覆盖/新建的文件、目标、行数、列、备份名与“覆盖并导入”按钮）或 `invalid`（展示批次级与逐文件/行号错误，仅可重新选择或返回）→ `applying`（防重入）→ 成功后返回主视图并刷新预览。
- 选择后在浏览器读取文件内容为 Base64 并调用校验接口；客户端选择文件夹时只取 `.csv` 文件，若没有 CSV 立即提示；选择 ZIP 时直接上传压缩包由服务端解包校验；同批多个 `.csv` 与文件夹均按多文件上传。
- 结果列表复用现有确认视图的文字列表样式，不新增表格组件或一次性表格 CSS：使用 `.remove-confirm-view`、`.remove-body`、`.remove-account-list`、`.remove-account-item`、`.remove-account-main`、`.remove-account-meta`、`.remove-account-count`、`.alert`、`.import-footer`、`.field-help`、`.inline-error`；每项展示源文件、`ProviderBadge`、目标文件“覆盖/新建”、账号行数、预测备份名与字段列表（长文本 `.import-cell-text` 单行省略并保留 `title`，不展示凭据值）。
- 合法结果使用警示色 `.alert-warning` 说明“将覆盖旧配置并自动备份，不修改本地账号”；主按钮“覆盖并导入（N 个文件）”；应用成功后弹窗主视图高亮并切到首个目标文件，toast/文内提示覆盖文件数、备份文件名与“尚未应用到本地账号，请继续点击应用配置变更或全新导入”，随后由用户手动应用。
- 非法结果显示 `.inline-error`/警告块与逐文件错误；`CONFIG_CHANGED` 时提示配置已变化并提供“重新校验”回到校验；校验/应用失败保留当前选择以便重试；应用/校验中禁用返回、关闭与文件选择并防重入。
- 弹窗关闭/`Esc` 在非忙碌时退出上传视图回到主视图（丢弃当前选择）；忙碌中忽略关闭；不叠第二层弹窗。成功后清空选择状态；弹窗整体关闭后重置。
- 参考实现与复用清单：
  - 参考实现：`AccountImportDialog.tsx` 现有路径行（`.import-path`、`.import-path-actions`）、编辑/确认视图切换（`rowEditor`、`remove-confirm-view`、`.remove-body`、`.remove-account-list`）、`Dialog` 组件、`useToast`、API client `import/accounts` 调用模式、`ProviderBadge`。
  - 复用的共享原语/样式：`Dialog`、`.remove-confirm-view`、`.remove-body`、`.remove-account-list`、`.remove-account-item`、`.remove-account-main`、`.remove-account-meta`、`.remove-account-count`、`.import-footer`、`.field-help`、`.inline-error`、`.alert`、`ProviderBadge`、`.import-cell-text`。
  - 差异：新增文件/文件夹/ZIP 选择与校验结果列表；不新增表格、列宽、选择列、弹窗或路由；列表使用现有确认视图条目模板，不改动现有 CSV 预览表与待移除/未纳入账号表。
  - 验收项：按 DESIGN.md 弹窗与表单规则验证焦点/关闭保护/错误关联/禁用原因；1280 与窄屏无横向溢出、路径行动作可折行；上传视图列表项长文件名/备份名截断并保留 `title`；按钮与弹窗标题文案统一为“账号配置”；无浏览器控制台错误、无凭据明文出现在 DOM、响应或日志。

### 机制图

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant UI as 账号配置弹窗
    participant API as Fastify API
    participant FS as 配置目录 CSV 与 .bak
    participant DB as SQLite

    U->>UI: 点击“导入账号配置…”并选择 CSV/文件夹/ZIP
    UI->>API: POST /import/accounts/upload/validate（uploads）
    API->>FS: 读取目录与现有 CSV 哈希
    API->>API: 解包、识别注册商、校验字段与每一行
    alt 校验失败或目标冲突
        API-->>UI: valid=false + 逐文件/行错误（不含凭据）
        UI-->>U: 显示错误，禁止覆盖
    else 校验通过
        API-->>UI: targetFile + backupFile + rowCount
        UI-->>U: 展示覆盖/新建、备份名与确认按钮
        U->>UI: 点击“覆盖并导入”
        UI->>API: POST /import/accounts/upload/apply（uploads + expectedTargets）
        API->>FS: 重新校验目标哈希
        alt 配置已变化
            API-->>UI: 409 CONFIG_CHANGED，不写文件
        else 一致
            API->>FS: 旧文件写入按日期 .bak 备份
            API->>FS: temp 原子替换/新建目标 CSV
            API->>DB: 不修改账号数据
            API-->>UI: applied + 最新 AccountImportList
            UI-->>U: 刷新预览，提示尚未应用到本地账号
            U->>UI: 手动点击“应用配置变更”或“全新导入”
        end
    end
```

## 替代方案与取舍

- 备份放 `backups/YYYY-MM-DD/` 子目录或应用 `data/` 目录：更集中且不污染配置目录，但用户已选择同目录 `.bak`；`.bak` 不匹配 `*.csv`，现有解析与计数不会误读，且与配置文件放在一起便于手工恢复。
- 严格表头白名单：能更早发现不同注册商文件，但会拒绝用户现有 `spaceship.csv` 等含附加列的文件；采用“必需字段 + 允许既有附加/忽略列 + 行级校验”，同时拒绝文件名与 `provider` 冲突和混合注册商。
- 客户端本地校验或直接覆盖：实现快但无法保证与服务端解析规则一致，也无法原子备份和防并发变化；改为服务端两步校验/应用，并校验目标哈希。
- 覆盖后自动应用或全新导入：会把“改配置”和“改本地账号/清缓存”合并成一次高风险动作，与现有“保存 CSV 后手动应用”语义不一致；保持只覆盖 CSV，由用户继续确认应用。
- 逐文件写入不做整批回滚：多文件时部分成功会造成配置目录半覆盖；采用先全校验、写前校验全部目标哈希、逐文件备份后替换，失败回滚本批已修改文件。

## 失败与回滚

- 校验失败、上传超限、解包失败或目标冲突都不写磁盘、不产生备份、不修改数据库。
- 预览后目录变化（目标哈希/存在性变化）返回 `CONFIG_CHANGED`，不写文件，前端提示返回重新校验。
- 备份写入失败或目标原子替换失败不覆盖目标；多文件中途失败时用本批 `.bak` 恢复已覆盖目标并删除本批新建文件，回滚失败日志记录目标与备份路径（无凭据），用户可手工用 `.bak` 恢复。
- 覆盖成功后没有数据库变更；如误覆盖，可从同目录 `.bak` 手工恢复旧 CSV 并“重新读取”。备份不自动清理。

## 验证计划

- 服务端单元/集成测试：
  - 必需字段与行级校验：每家注册商合法样例、缺失必需列、附加列允许、行级缺少凭据/非法 endpoint/Wix 域名校验、列数与表头不一致、重复/空标签、混合 provider、文件名与 provider 冲突、仅表头空配置、空文件、严格 UTF-8/BOM 保留。
  - 多输入：多 CSV、文件夹相对路径与重复 basename、ZIP 解包与过滤、加密/ZIP64/超限/压缩炸弹边界、大小与数量限制。
  - 目标解析：唯一候选覆盖保留原名（如 `hostiginer.csv`）、无候选新建规范文件名、多候选/混合/损坏文件拒绝、同批重复目标拒绝。
  - 备份：`<name>.<YYYY-MM-DD>.bak` 命名、同日 `-2/-3` 递增、字节与权限保留、备份失败不覆盖、新建不备份、`.bak` 不被导入解析与目录计数读取。
  - 路由：validate 不写文件、apply 哈希变化 409、多文件成功/失败回滚、响应与日志不含凭据、返回最新 AccountImportList、未写数据库；OpenAPI 快照与契约测试通过。
- 前端：组件/逻辑测试校验上传选择与校验结果展示、错误/禁用/关闭行为；`pnpm check`、`pnpm build`（首屏预算）。
- 隔离实例端到端：临时 `DD_DATA_DIR` 与临时配置目录，通过实际页面选择 CSV/文件夹/ZIP 校验并覆盖，核对 `.bak` 内容、原目标被替换、预览刷新且本地账号未变化；随后点击“应用配置变更”确认本地账号更新；再确认旧功能显示名在账号页/弹窗/设置页与现行文档中无残留；临时实例走查不修改真实配置目录。
- 实际入口（`http://127.0.0.1:8765/`）重启加载最新构建，只读打开账号页与“账号配置”弹窗检查更名、导入视图入口与布局、无控制台错误；真实配置目录覆盖写入仅在用户明确确认后执行。
- 文档同步：README、DESIGN.md、账号目录/同步/CSV 编辑设计文档、API 契约、OpenAPI 快照、架构说明与 provider-api-notes 中的显示名和导入说明更新。
