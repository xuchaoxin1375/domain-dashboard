# 批量粘贴只更新明确填写字段

- 状态：Accepted（2027-01-01 用户确认“只比较明确填写的非空字段、空值保留旧值、大小写差异不算资料变化；明确填写的密码/Token/endpoint 差异视为有意更新”；同日实现并验收通过）
- 日期：2027-01-01
- 关联：[SPEC-0068](../specs/0068-account-paste-provided-fields.md)、[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)、[批量粘贴网格滚动与缺字段行补齐/跳过设计](account-paste-skip-and-grid.md)、[批量粘贴动态字段列与可应用行自动勾选设计](account-paste-smart-columns.md)

## 背景与问题

批量粘贴预览按“身份匹配 + 字段比较”区分新建、更新与未变化，但原实现把粘贴表中**存在且留空**的资料列当成“明确清空”，并在更新时按整行替换写回 CSV。实际使用 OpenProvider 批量粘贴时出现两类误伤：

- 本地账号的邮箱与 OpenProvider 客户 ID 来自 API 同步，比配置文件更完整；粘贴只带账号/密码时，若粘贴表里出现过 `account_id` 列（其他行有值），留空行的 `externalId` 被比较为 `null`，预览显示“更新”，应用后清空本地客户 ID 与 CSV 对应列。
- 账号身份匹配忽略大小写，但登录名资料与 OpenProvider 用户名/密码凭据按原字符串比较；只差大小写也显示“更新”。
- 更新写回 CSV 是整行替换：未映射、未提供或留空的目标列会被写空（例如 `email`、`account_id`、`endpoint`），与“老字段可以保留”的预期冲突。

## 目标与用户结果

- 只把用户**明确填写（非空）**的字段视为新信息；留空、未提供或该注册商不适用的字段一律保留本地值。
- 只有明确填写的值与本地不同（或凭据确实变化）时才显示“更新”；只重复已有信息的行显示“未变化”，默认不勾选。
- 更新应用时只写明确提供的字段；CSV 与数据库中的旧邮箱、客户 ID、endpoint、显示名、凭据与账号 ID 等保留。
- 明确填写的密码、Token、endpoint 差异仍按用户意愿更新，不被静默忽略。

## 非目标

- 不改变账号身份规则（注册商 + 规范化 `account`，忽略首尾空白与大小写）。
- 不改变文件导入、逐行 CSV 编辑的“空单元格即清空”语义；这些入口仍以文件内容为完整真源。
- 不新增 `AccountPasteAction` 枚举、不修改 API 形状、数据库结构或迁移。
- 不为真正的显式差异增加“补充”等额外状态；更新与未变化的二分保持现状。

## 判定模型

| 粘贴单元格 | 本地已有值 | 结果 |
| --- | --- | --- |
| 非空且与本地一致 | 有 | 未变化 |
| 非空且与本地不同 | 有 | 更新（只覆盖该字段） |
| 非空、本地没有 | 无 | 更新（补充该字段） |
| 留空 / 列未提供 | 有 | 保留旧值；若其余字段也无差异则为未变化 |
| 留空 / 列未提供 | 无 | 不写空值，不产生差异 |

补充规则：

- 登录名与邮箱按大小写不敏感比较；账号大小写差异不构成资料变化。
- OpenProvider 用户名/密码登录时，用户名（`apiKey`）大小写差异不构成凭据变化；Token 仍大小写敏感。
- 显示名 `label` 属于用户可见文本，大小写变化按真实更新处理。
- 未填写的凭据字段由本地凭据补齐，包括粘贴表**整列未提供**的情况；缺少的凭据列只在内存中临时补列，不改变请求表头或 CSV 表头。
- OpenProvider 在密码与 Token 之间切换时，最终凭据方式以明确填写的一方为准；写回 CSV 时清空与最终方式冲突的旧凭据列，保留 endpoint 与非凭据资料列。
- 其他注册商的密码/Token 列若不被该注册商使用，按普通旧列保留，避免无依据清空用户数据。

## 机制

```mermaid
flowchart TD
  A["粘贴数据行"] --> B["只解析非空资料/凭据字段"]
  B --> C{"按 provider + account 匹配唯一 live 账号？"}
  C -- 否 --> D["create：按明确填写字段新建"]
  C -- 是 --> E["用本地凭据补齐未提供的凭据字段"]
  E --> F{"明确字段与本地不同？<br/>大小写差异除外"}
  F -- 否 --> G["unchanged：不勾选、不写 CSV/DB"]
  F -- 是 --> H["update：预览显示更新与原因"]
  H --> I["apply：CSV 只覆盖明确字段<br/>未提供列保留旧值"]
  I --> J["DB 只写明确资料/凭据<br/>保留账号 ID、域名缓存、同步时间"]
```

### 服务端比较与写回

- `parseProvidedProfileFields` 只收集非空的 `loginName`/`email`/`name`/`externalId`；`account_id` 留空不再产生 `externalId: null`。
- `pasteProfileDiffers` 逐项比较明确提供的资料键；`loginName`、`email` 忽略大小写，其他资料按值比较。
- `mergeExistingCredentialValues` 在身份匹配且本地有凭据时补齐未填字段；缺少列时向临时值表追加规范列名，保证 `credentialsFor` 得到完整凭据，同时保持请求表头/CSV 表头不变。
- `credentialKey` 对 OpenProvider 用户名/密码凭据的 `apiKey` 忽略大小写；Token 凭据保持原值。
- `replacementValues` 对 `update` 行以“明确值优先”初始化后，把未提供或留空的旧列值写回；若目标列是该注册商的凭据列且与最终凭据方式冲突，则清空该列。
- 数据库更新复用 `applyParsedImportRow`：仅资料/显示名变化走 profile-only，保留连接状态、错误记录与同步时间；凭据变化只写明确凭据与明确资料，未提供资料不覆盖。

### 前端呈现

- 预览徽标、摘要与自动勾选沿用既有“新建/更新/未变化/已去重/已跳过”状态；判定修正后误报“更新”的行自动落到“未变化”，不再被默认勾选。
- 批量预览底部说明补充“更新只覆盖明确填写的非空字段，留空或未提供的字段保留本地已有值”。
- 字段说明同步：`password`、`account_id`、`endpoint`、`domains` 说明留空保留本地值；编辑视图移除已不存在的“网格工具栏字段说明”引用，改为指向表头 `ⓘ`。

## 失败与恢复

- 显式填写非法凭据（如不支持的 endpoint 主机、缺失配对 Secret）仍标为 `invalid`，不写入；不会因为“保留旧值”而静默替换为合法旧凭据。
- CSV 写回沿用既有 `.bak` 备份、原子替换、全批失败回滚；数据库写入失败回滚 CSV。
- 本改动不新增持久化状态或迁移；回退代码即可恢复原判定与写回行为。

## 验证记录（2027-01-01）

- 服务端：`apps/server/test/account-paste.test.ts` 18 项通过（新增最少字段/留空 `account_id`、仅大小写差异、显式 `account_id` 更新、仅显示名更新、缺列凭据补齐、OpenProvider 密码↔Token、NameSilo 替代 Token 列清理）；server 全量 73 文件 / 545 通过 + 2 skipped。
- 全仓：`pnpm check` 通过（typecheck、Biome、UI 一致性扫描、shared 83、server 545+2 skipped、desktop 21、web 318、ops 30、windows 5、electron 6；Biome 仅既有 300 warnings/2 infos）。
- Web：全量 59 文件 / 318 项通过；web 与 server typecheck 通过；`pnpm build` 通过（首屏 395.65 kB min / 122.02 kB gzip），构建 `mycg0mfy-pq3oa5kx`。
- 隔离实例 E2E 4 项通过：含留空 `account_id` 列的最少字段预览为 2 个未变化且 0 更新、字段说明含“留空保留本地值，不会清空”；仅大小写差异为未变化；仅显示名更新后 CSV 邮箱/客户 ID/密码/endpoint 与 DB profile 保留；浏览器控制台/页面错误 0；隔离日志无 error/凭据。
- 实际入口只读走查（Edge 已登录会话，构建 `mycg0mfy-pq3oa5kx`）：OpenProvider 批量模式默认注册商 `openprovider`，粘贴 2 个真实账号（`account_id` 一空一显式相同）后摘要“0 个更新 / 2 个未变化”，未变化行不可勾选，说明含“更新只覆盖明确填写的非空字段，留空或未提供的字段保留本地已有值”；未点击应用、未写入真实配置；控制台错误 0。截图 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-add-config-e2e/evidence/actual-provided-fields-final-1280.png`（当前模型无法读取图片，未做像素级视觉复核；本次仅文案与数据判定变更）。
- 常驻服务：保模式重启后 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 19000 `MainWindowHandle=0`。

## 验证计划

- 服务端定向测试：OpenProvider 最少字段（含留空 `account_id` 列）为 `unchanged`；账号仅大小写差异为 `unchanged`；显式 `account_id` 更新时 CSV 邮箱/endpoint/旧列保留；仅显示名更新时本地 `externalId` 与 CSV `account_id` 保留；只填一个凭据字段时从本地补齐另一字段并写回；OpenProvider 密码→Token 切换清空冲突旧密码列；显式非法 endpoint 仍 `invalid`。
- Web 测试与类型检查：既有粘贴列/预览/勾选测试通过；字段说明文案更新不破坏现有测试。
- 构建：`pnpm build` 首屏预算通过。
- 隔离实例：用临时 CSV 与临时数据库完成一次“粘贴最少字段 → 预览未变化 → 用显式字段触发更新 → 应用 → 核对 CSV 与 DB 旧值保留”，并检查日志无凭据。
- 实际入口：只读打开批量模式，查看预览状态与说明；不在真实配置上应用。

## 关键决策与替代方案

- 选择“非空才算提供”，而不是新增“补充”状态：判断更简单，用户最关心的误报消失；状态集合与勾选/确认流程不变。
- 选择“更新只覆盖明确字段”，而不是继续整行替换：符合“老字段可以保留”，并避免 API 同步资料被最少粘贴覆盖；代价是用户无法通过批量粘贴显式清空某个字段，需要清空时走逐行 CSV 编辑。
- 选择“显式凭据差异算更新”，而不是优先保留本地凭据：密码轮换与 Token 切换是合理操作，静默忽略会误导用户；冲突旧凭据列只清空与最终方式不兼容的一列，其他资料照常保留。
