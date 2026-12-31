# 账号目录导入与批量同步

- 状态：Accepted，2026-12-14 已实现并在实际入口验证；2026-12-21 更新：同步弹窗开放 CSV 行编辑/新增，移除添加/编辑弹窗与只读/可写模式；同日按 [SPEC-0027](../specs/0027-account-config-direct-import.md) 移除“未纳入 CSV”与手动来源分支，编辑/新增配置行保存即导入本地账号；2026-12-23 按 [SPEC-0032](../specs/0032-account-profile-and-export.md) 增加 CSV 白名单账号资料列解析与“仅资料更新”，并按 [SPEC-0033](../specs/0033-account-profile-config-prefill.md) 增加读取/导出前的配置预填充与逐字段来源 `config/api`（详见[账号资料配置预填充与来源标记设计](account-profile-config-prefill.md)）；2026-12-31 按 [SPEC-0064](../specs/0064-account-batch-paste-import.md) 将账号身份统一为“注册商 + 规范化 `account`”、`label` 仅作显示名，新增账号配置内批量粘贴导入与“当前筛选内已勾选”批量动作，详见[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)
- 关联：[OpenProvider 真实接入](openprovider-live.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[API 契约](api-contract.md)、[账号配置同步与移除账号设计](account-config-sync.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号配置移除未纳入 CSV 与行保存直接导入设计](account-config-direct-import.md)、[账号资料字段与账号列表/导出设计](account-profile-and-export.md)、[SPEC-0027](../specs/0027-account-config-direct-import.md)、[SPEC-0032](../specs/0032-account-profile-and-export.md)

## 目标

把账号凭据从单文件 Spaceship CSV 升级为按注册商分文件的目录导入，并增加一次性拉取全部账号最新数据的入口：

- 配置文件目录是账号凭据的唯一真源；默认读取 `~/Desktop/deploy_configs/domain_accounts` 下的 `*.csv`，不保留单文件或内置账号配置副本。
- 每个文件可代表一个注册商；也允许用 `provider` 列在一个文件里混合多家。
- 支持 Spaceship、Hostinger、OpenProvider、NameSilo、Wix、Ultahost、Dynadot；按列名映射各自的凭据与可选 Wix 域名清单。Dynadot 使用 `account`/`label`、`api_key`、`api_secret` 三列（与 Spaceship 类似，缺少任一凭据标记 `missing`）。
- 同注册商同规范化 `account` 的 live 账号仅本地更新凭据、资料或显示名 `label`，保留账号 ID、已有域名和上次同步时间；凭据变化时标记为未测试，仅资料/显示名变化时保留连接状态、同步时间与错误记录；凭据、显示名与本行存在的资料列均一致的既有账号标记为 `unchanged`（未变化），不进入待导入范围；导入不测试、不同步，由用户自行在账号页测试连接或同步。
- 账号页提供“同步全部”，由服务端同步任务批量拉取并显示进度。
- 配置文件中已不存在的本地 live 账号在同步弹窗中列为待移除，确认后移除本地账号与域名缓存；文件配置行与待移除页签的批量动作只作用于“当前文件标签/当前搜索内已勾选”的行，也可切换“全新导入”模式清空全部本地账号与域名缓存后按配置重建；面板移除 live 账号时可同时删除对应 CSV 行，细节见[账号配置同步与移除账号设计](account-config-sync.md)。

## 非目标

- 不监听目录变化、不自动导入；必须手动打开导入弹窗。
- 不按单文件导入；只读取用户指定配置目录下的 `*.csv` 文件（路径由已认证用户在设置页“账号配置”或导入弹窗中指定并校验为目录）。
- 不导出、不回传明文凭据；CSV 预览只返回原始列结构，凭据列统一掩码。面板可写回删除 CSV 行、编辑/新增配置行并在保存时立即导入本地账号；编辑时敏感列不回填原值、留空保持原值，失败时回滚 CSV，响应与日志不返回明文，详见[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)与[账号配置移除未纳入 CSV 与行保存直接导入设计](account-config-direct-import.md)。
- 导入不调用注册商 API，不测试连接也不同步域名；测试与同步由用户在账号页手动触发。
- 不自动执行 NS 变更；账号只读/可写模式已移除，所有账号统一按可写处理，CSV 的 `mode` 列被忽略。
- 不把 CSV 文件提交到仓库。

## 目录与文件识别

| 项目 | 规则 |
|---|---|
| 默认目录 | `~/Desktop/deploy_configs/domain_accounts` |
| 默认覆盖变量 | `DD_ACCOUNTS_DIR` |
| 用户指定路径 | 设置页“账号配置 → 配置文件目录”与导入弹窗“更改目录”写入同一服务端设置 `accounts.directory`；支持绝对路径、相对仓库根目录路径与 `~` 展开；输入停顿/失焦后实时校验并阻止无效保存；Electron 桌面端可用“选择目录”调起系统文件夹对话框回填路径，浏览器端保留手动输入并说明浏览器无法提供本机完整路径的限制 |
| 文件类型 | 仅 `*.csv`，UTF-8 或 UTF-8 BOM |
| 注册商来源 | `provider` 列优先；否则文件名；别名 `hostiginer` / `hosting` 归一为 Hostinger |
| 文件标识 | 文件名 + SHA-256 前 16 位；导入前校验，文件被改动时拒绝旧行 |
| 路径安全 | 只允许目录内的 basename；拒绝 `..`、`/`、`\` 和绝对路径 |

## CSV 模板

推荐一份可兼容多家的模板，空列忽略：

```csv
provider,label,account,password,api_key,api_secret,api_token,endpoint,mode
```

| 注册商 | 使用列 | 说明 |
|---|---|---|
| Spaceship | `account`、`api_key`、`api_secret` | `account` 是账号身份与登录名来源；`label` 仅作显示名；`email`/`name`/`account_id` 按资料白名单解析；`email_password`、`password`、`address`、`phone` 等列忽略 |
| Hostinger | `account`、`api_token` | `api_token` 也接受 `token`/`access_token`；`password` 是登录密码，不用于 API；`label` 可选，仅作显示名 |
| OpenProvider | `account`、`password`，可选 `endpoint` | `account` 是登录邮箱/用户名，也是账号身份；也接受 `username`/`email`；`endpoint` 只允许 `api.openprovider.eu` 或 `api.sandbox.openprovider.nl` |
| NameSilo | `account`、`api_key` | `account` 是账号身份；`api_key` 也接受 `apiKey`/`key`/`api`（归一列名后匹配）；`password` 是登录密码，不进入凭据；`label` 可选，仅作显示名 |
| Wix | `account`、`api_key`、`account_id`，可选 `domains` | `account` 是账号身份；`api_key` 为 API Key、`account_id` 为 Wix Account ID；`domains` 为兼容字段（`;`、`,`、`\|` 或空白分隔，CSV 内逗号需引号），存在时校验、不参与自动发现同步；缺少 `api_key`/`account_id` 或存在无效/超过 1000 个域名时标记 `missing`；`password` 忽略；当前同步见 [SPEC-0035](../specs/0035-wix-premium-assets.md) |
| Ultahost | `account`、`api_key` | `api_key` 为 API Key（`x-api-key`）；`password` 是登录密码，不进入凭据；`account` 是账号身份；缺少 `api_key` 时标记为 `missing`；`label` 可选，仅作显示名 |

- OpenProvider 也接受 `api_token`/`token` 列；如果同时有 `password`，优先用户名/密码。
- `mode` 列已废弃并被忽略；所有账号统一按可写处理。

### 账号资料白名单列

CSV 可附带以下可选列，仅映射到 `AccountSummary.profile` 四个字段；其他列不进入资料、不落库、不返回、不导出：

| 资料字段 | CSV 列匹配顺序 | 规则 |
|---|---|---|
| `loginName` | `account`、`username`、`user`、`login`、`email` 首个匹配列 | 按归一列名匹配；`label` 只决定显示名，不参与身份 |
| `email` | 显式 `email` 列 | 不从 `email_password` 或登录标识自动推断 |
| `name` | `name` 列 | 账号名称/联系人姓名/公司名 |
| `externalId` | `account_id` 列 | Wix Account ID 或其他外部 ID |

- 解析时去除首尾空白、空串归一为 `null`、超过 320 字符截断到 320 字符；CSV 原文件不被修改。`email` 不做格式校验。
- 只比较/写入本行表头存在的资料列：列存在但为空写 `null`；列不存在保留本地旧值（例如 API 已拉取的资料不会因 CSV 缺列被清空）。
- 公开导入预览不新增内部 `profile`/`profileOnly` 字段；仅资料或显示名变化仍返回 `action=update`，`message` 提示“仅账号资料变化”或“仅账号显示名变化”，应用时只更新资料列/显示名与 `updatedAt`，保留状态、错误记录、同步时间、凭据与域名清单；再次读取变为 `unchanged`。
- 全新导入、常规新建/更新与编辑/新增行“保存并导入”同样写入资料列；本行存在字段写入时来源记 `config`，存在但空白清为 `null` 且来源 `null`，缺列保留旧值与旧来源。
- 当设置 `accounts.prefillMissingProfileFromConfig` 开启（默认）时，读取账号列表、账号导出或域名导出前还会按当前配置目录尝试预填充 live 账号仍为 `null` 的资料字段并记来源 `config`；不覆盖已有非空值、不改变凭据/状态/错误/同步时间/域名清单，配置不可用或解析失败安全跳过；关闭开关不清理已落库资料。
- 现有文件无需改表头：
  - `hostiginer.csv` 的 `account,password,api_token` 映射为 Hostinger 账号 + API Token。
  - `openprovider.csv` 的 `account,password,endpoint` 映射为 OpenProvider 用户名/密码，`endpoint` 归一为 `https://<host>/v1`。
  - `spaceship.csv` 的 `account,api_key,api_secret` 及附加列按 Spaceship 处理。
  - `namesilo.csv` 的 `account,password,api_key` 只取 `api_key` 作为单个 API Key，`password` 忽略，`account` 作为账号身份；缺少 `label` 时显示名默认使用 `account`。
  - `wix.csv` 的 `account,password,api_key,account_id,domains` 只取 `api_key`、`account_id` 与规范化后的 `domains` 清单；`password` 忽略；`domains` 变化或 `account_id` 变化会被识别为 `update` 并保留已有域名缓存。
  - `ultahost.csv` 的 `account,password,api_key` 只取 `api_key` 作为单个 API Key，`password` 忽略，`account` 作为账号身份；`api_key` 变化会被识别为 `update` 并保留已有域名缓存。

## CSV 预览

- 设置页“账号配置”和导入弹窗按文件标签打开不同 CSV 的原始内容预览；弹窗表格复用项目 `data-table`、`ResizableColgroup`、`ColumnResizer`、填充列与列宽持久化协议。
- 动态列宽按实际渲染表头文案（含“（掩码）”后缀）加内边距与把手安全区计算默认值和最小值，旧持久化宽度读取时按下限夹取；表头文字在内容盒内单行省略并保留完整 `title`，不得与列宽把手线重叠。
- 服务端返回 `preview.columns`、`preview.rows`、`preview.maskedColumns`；`api_key`、`api_secret`、`password`、`pass`、`token`、`credential` 及中文“密码/密钥/令牌”列替换为 `••••••`，空值保持为空。
- 导入弹窗表头展示 CSV 原始列（凭据列标注“掩码”），另加选择列与操作列（“编辑”图标与“导入/状态”）；工具栏提供“新增配置行”与“批量粘贴…”，选中行可在同一弹窗内按原始列编辑，点击“保存并导入”后原子写回 CSV 并立即更新本地账号；文件配置行底部仅提供“应用所选（Y）”及逐行“导入”，只作用于当前文件标签与当前搜索内已勾选的可导入未导入行；不展示解析后的动作/凭据方式列，也不提供测试入口或测试状态列。

## 账号身份与显示名

- 账号唯一身份为“注册商 + 规范化 `account`”：`normalizeAccount` 去首尾空白并忽略大小写；`account` 必填（1–320 字符），既有 CSV 继续接受 `account`/`username`/`user`/`login`/`email` 别名解析，但语义统一为账号标识。
- `label` 只作显示名，可省略且非空时最多 80 字符；解析顺序为：
  - CSV 显式 `label` 列；
  - 省略时已有同身份 live 账号保留原显示名；
  - 新账号默认使用 `account`；仍为空时使用 `<注册商> 账号 N`。
- 本地 live 匹配通过 `profile.loginName`（规范化后）完成；历史缺少 `loginName` 的 live 账号以其 `label` 作兼容兜底。
- 不同注册商相同 `account` 互不冲突；同一注册商相同 `account`（忽略大小写与首尾空白）视为同一账号。
- `account` 变化视为新账号 + 旧账号进入待移除，不再通过“同凭据唯一配对”猜测标签改名；`renamedFrom` 字段兼容保留但始终为 `null`。仅 `label` 变化按普通更新处理，只更新显示名并保留连接状态、同步时间与错误记录。

动作判定（配置目录/上传路径）：

| 情况 | 动作 |
|---|---|
| 同 provider、同身份 live 账号（凭据/域名清单/资料/显示名有变化） | `update`：凭据变化时更新密文/域名清单与本行存在的资料列，标记未测试并保留已有域名和上次同步时间；仅资料/显示名变化时只更新资料列/显示名与 `updatedAt`，保留状态、错误记录、同步时间、凭据密文与域名清单 |
| 不同 provider、同 `account` live 账号 | 不冲突：按“注册商 + account”独立判定，可 `create` 或更新各自 provider 的账号 |
| 同 provider、同身份 Mock 账号（配置目录/上传路径） | `conflict`：不覆盖；粘贴导入路径完全忽略 Mock |
| 本地存在多个同 provider、同身份 live 账号 | `conflict`：不猜测替换对象，先处理重复账号 |
| 无同 provider 同身份账号 | `create`：仅本地创建 live 账号，状态为未检查/未同步 |
| 缺少 `account`、缺少凭据或 endpoint 非法 | `conflict`/`missing`：不可导入 |
| 同一批配置目录/上传导入中同 provider 同 `account` 重复 | 后出现的行为 `conflict`；粘贴导入批次采用最后出现的有效行覆盖前面有效行（更早有效行标 `deduped`） |

导入只更新 live 账号；Mock 账号保留在本地，不会被真实凭据覆盖。粘贴导入在“账号配置”内按 [账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md) 执行：粘贴表内有效重复后行覆盖前行、无效行不覆盖、Mock 完全忽略、仅应用勾选行，确认后合并写回 CSV（覆盖前备份）并更新本地 live 账号。

## 导入流程

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant W as 账号页
    participant S as Server
    participant DIR as domain_accounts/*.csv
    participant DB as SQLite

    U->>W: 打开“账号配置”
    W->>S: GET /import/accounts
    S->>DIR: 读取文件、表头、行
    S->>DB: 读取现有 live 账号身份（loginName/label）与注册商
    S-->>W: 文件/行 + create/update/unchanged/conflict/missing
    U->>W: 勾选当前文件与搜索内行并点击“应用所选”，或逐行“导入”/编辑/新增行点击“保存并导入”
    W->>S: POST /import/accounts/apply（编辑/新增行为 POST/PATCH /import/accounts/rows）
    alt 同身份 live 账号仅资料或显示名变化
        S->>DB: 只更新本行存在的资料列/显示名与 updatedAt，保留状态/错误/同步时间/凭据/域名清单
    else 同身份 live 账号其他变化
        S->>DB: 更新 AES-256-GCM 密文与资料列；状态置为 unknown，清空上次检查/错误，保留域名和上次同步时间
    else 新建
        S->>DB: 创建状态为 unknown 的 live 账号并写入资料列
    end
    S-->>W: 逐行 account + action / 行保存 { list, saved }（不测试、不同步）
```

## 账号移除与配置同步

- 2026-12-21 起本地 live 账号统一按 CSV 匹配（不再读取 `origin` 列；数据库列仅作遗留保留）：`GET /import/accounts` 不返回 `origin`、`unmanagedAccounts` 或 `manualAccounts`，`configAccounts` 统计全部 live 账号；未匹配 CSV 的 live 账号统一进入 `removedAccounts`，不再提供“未纳入 CSV”标签页与 adopt 写入流程。
- `GET /import/accounts` 额外返回 `removedAccounts` 与 `removalBlockedReason`：列出所有已解析 CSV 中都不存在的本地 live 账号（Mock 不参与）；任一文件解析出错或目录中没有 CSV 文件时不推断待移除账号。
- 同步弹窗的待移除账号列表展示本地域名缓存数，移除前在同一弹窗内切换到确认视图；确认后调用 `POST /accounts/:id/remove` 删除本地账号、凭据密文与级联域名缓存，保留名称服务器操作审计，不影响注册商后台。
- 账号列表可移除任意账号；live 账号（不再区分历史来源）默认勾选同时删除对应 CSV 行，Mock 不显示该选项。写回只删除匹配记录并保留表头、其他行、BOM 与换行格式；文件变化、目录不可用或写入失败时不删除本地账号。
- 不监听文件变化、不自动删除；只有表头且可识别的 CSV 视为零账号文件，以便清空某注册商配置后推断移除；完整契约见[账号配置同步与移除账号设计](account-config-sync.md)。

## 同步全部

账号页的“全量刷新/同步”（以及概览页“全量刷新”）已升级为服务端同步任务（`POST /api/v1/sync-runs`，provider lane 独立队列、真实进度与明细、取消、失败重试与离开恢复；全量刷新支持新鲜度阈值、账号级跳过与认证失败自动阻断），实现细节见 [账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)。导入仅保存本地账号与凭据，不测试连接、不同步域名；新导入或仅更新凭据的账号状态为 `unknown`（未检查），保留已有域名与上次同步时间，由用户在账号页按需点击“测试连接”或“同步”，全量刷新同样由用户手动触发。

## 安全

- 目录在仓库外，CSV 是明文凭据；提醒用户限制文件权限，不提交到 Git。
- 导入列表和结果只返回标签、行号、动作、是否有凭据；密码/Token 不进入前端响应。
- 服务端日志只记录文件、行、账号 ID 和动作，不记录凭据。
- 凭据用 AES-256-GCM 保存，依赖 `data/master.key`。
- OpenProvider endpoint 只允许官方生产/沙箱主机，避免把凭据发往任意地址。
- 文件哈希绑定列表与导入请求；文件在预览后被修改时返回 `CONFIG_CHANGED`，不导入旧行。
- 导入列表接口返回 `Cache-Control: no-store`，前端请求使用 `cache: "no-store"`；每次打开弹窗、切回窗口或点击“重新读取”都重新读取磁盘最新内容。遇到 `CONFIG_CHANGED` 时弹窗自动重读最新列表，不保留旧行状态。

## 验证

- 解析器测试：OpenProvider 用户名/密码、Hostinger 拼写别名 + `api_token`、Spaceship 附加列、创建/更新/冲突/缺少凭据、endpoint 校验、路径穿越、文件变更。
- 真实目录：按配置目录读取最新 CSV（当前 3 个文件、27 行）。
- 路径配置：设置页“账号配置”与弹窗“更改目录”共享 `accounts.directory`，保存后重启仍生效；无效路径不覆盖已保存目录；实时校验、保存阻断与 Electron 桌面原生目录选择器见 [SPEC-0004](../specs/0004-account-directory-picker.md)。
- CSV 预览：设置页与导入弹窗按文件标签渲染原始 CSV 列，凭据列显示掩码且响应中不含明文凭据。
- 导入行为：服务端集成测试验证导入不调用注册商接口（fetch 无调用）、不测试、不同步；新建账号 `status=unknown` 且无同步时间，更新凭据保留账号 ID、已有域名和上次同步时间。导入弹窗仅保留选择与导入操作，无测试入口或测试状态列。
- 账号同步任务：服务端集成测试与真实入口走查见 [账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)。
- 账号资料：`account-profile.test.ts`、`account-directory.test.ts` 覆盖白名单映射、trim/320 截断、空白/缺列、公开预览剥离内部字段、新建/常规更新/全新导入/行保存写入资料与仅资料更新保留状态/错误/同步时间；`pnpm check` 通过。

## 已知限制

- 历史 live 账号缺少 `profile.loginName` 时以 `label` 作为身份兼容兜底；如 CSV 的 `account` 与旧 `label` 不同，需先把账号 `label` 或本地 `loginName` 对齐后再同步，避免被识别为新增 + 待移除。
- 不监听文件变化，也不会自动导入或自动删除；编辑 CSV 后切回“账号配置”弹窗或点击“重新读取”即可刷新导入行、未变化行与待移除账号，移除仍需用户确认。
- `account` 是配置行身份标识；修改 `account` 视为新账号 + 旧账号进入待移除，修改 `label` 只更新显示名并保留原账号 ID、域名缓存与连接状态。
- “全新导入”模式会清空全部本地账号（含配置来源与 Mock）与域名缓存；不影响注册商后台、设置与已有名称服务器操作审计，不调用注册商、不测试、不同步。
- 所有账号统一按可写处理；导入不会自动执行 NS 变更。
- OpenProvider 的 `endpoint` 在 CSV 中维护；在同步弹窗编辑 `openprovider.csv` 行时可直接修改 `endpoint`，保存校验只接受官方生产/沙箱主机。
- CSV 里的明文凭据由用户自行保管；应用只负责读取和加密入库。
- 同步任务只保存在服务端内存，服务重启后丢弃未完成任务；不提供独立同步任务中心、历史任务页或定时同步。
