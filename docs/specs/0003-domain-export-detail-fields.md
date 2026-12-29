# SPEC-0003：域名导出补充状态细项、关键属性与派生列

- 状态：Implemented（2026-12-16 用户确认规格并通过验收；必需 AC 已全部 VERIFIED）
- 日期：2026-12-16
- 类型：兼任 spec 与设计说明
- 关联：[SPEC-0002 域名导出格式](0002-domain-export-formats.md)、[API 契约](../design/api-contract.md)、[域名控制台重设计规格](../design/console-redesign.md)、[设计令牌与组件规则](../../DESIGN.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)
- 范围：域名清单导出（CSV 与 XLSX）的字段扩充；不改动导出入口、范围弹层、文件名规则、筛选/排序/分页、同步接口与数据库结构

## 目标与用户结果

- 目标：在保留现有 15 列及顺序不变的前提下，让域名导出包含 Spaceship 等注册商已经采集但尚未导出的状态细节、关键属性和导出时刻派生字段，便于在 Excel 或 CSV 中定位停用/过期原因并筛选。
- 用户/角色：使用域名导出做域名盘点、续费/风险复核与跨注册商对账的本机单用户。
- 成功结果：下载的 CSV 与 XLSX 包含 26 列，旧 15 列位置和值保持不变；新增列在支持的注册商有值时正确填充（如 Spaceship 的停用原因、EPP 状态、验证状态、注册日期、是否溢价、隐私级别、NS 提供商），不支持的注册商留空；`exported_at`、`is_expired`、`days_until_expiry`、`problems` 按同一次导出的时间快照一致计算。

## 范围

### 包含

- 在现有 15 列后追加 11 列，CSV 与 XLSX 列集合、顺序和值口径一致：
  - 状态细项：`suspension_reasons`、`epp_statuses`、`verification_status`
  - 关键属性：`registration_date`、`is_premium`、`privacy_level`、`ns_provider`
  - 派生字段：`is_expired`、`days_until_expiry`、`problems`、`exported_at`
- 导出专用查询读取域名摘要以及 `flags_json`、`raw_json`（均只读且仅按白名单字段提取），不改 `DomainSummary` 列表接口响应结构。
- Spaceship、Hostinger、OpenProvider 的字段映射补齐可用的注册日期来源；未支持字段按注册商留空。
- 服务端导出测试、XLSX 类型与自动筛选范围测试、实际入口下载核对，以及 API 契约、规格与相关说明文档同步。

### 不包含

- 不导出联系人 ID、联系人属性、联系人资料、owner/reseller handle、授权码或任何注册商原始响应整包。
- 不新增自选列、列组开关、导出模板或用户设置；不改变导出弹层、Split Button 与 toast 交互。
- 不改变现有 15 列的顺序、列名、值格式与筛选口径；不改变列表表格列、筛选、排序、分页或 WHOIS 导出。
- 不新增数据库迁移、不新增注册商 API 请求、不改变同步调度与权限模型。

### 支持范围

- 本地 Web/服务端导出的 `GET/POST /api/v1/export/domains.csv` 与 `GET/POST /api/v1/export/domains.xlsx`。
- 支持已接入的 Spaceship、Hostinger、OpenProvider 与 Mock 数据；未接入注册商不适用。
- CSV 与 XLSX 均支持空结果（仅表头）与已选 ID 导出；不设 1,000 条人工上限（2026-12-29 起由 [SPEC-0056](0056-table-selection-scope.md) 调整，仅受服务端 1 MiB JSON 请求体技术边界约束）。

## 约束与正确结果依据

### 列契约

- 总列为 26 列，旧 15 列保持原顺序与口径：

  | 序号 | 列名 | 来源与口径 |
  | --- | --- | --- |
  | 1–15 | `name`、`unicode_name`、`provider`、`account`、`account_blocked`、`stopped`、`status`、`status_raw`、`expires_at`、`renewal_at`、`auto_renew`、`locked`、`privacy`、`nameservers`、`last_synced_at` | 与 SPEC-0002 完全一致 |
  | 16 | `suspension_reasons` | Spaceship `flags.suspensions` 的 `reasonCode`（或 `reason`），去重保序后用 `;` 连接；其他注册商留空 |
  | 17 | `epp_statuses` | Spaceship `flags.eppStatuses`，去重保序后用 `;` 连接；其他注册商留空 |
  | 18 | `verification_status` | Spaceship `flags.verificationStatus`；OpenProvider `flags.verificationEmailStatus`；其他注册商留空 |
  | 19 | `registration_date` | 注册日期，标准化为 `yyyy-mm-dd`；不可用或无法解析留空 |
  | 20 | `is_premium` | Spaceship/OpenProvider `flags.isPremium` 布尔；其他注册商或未知留空 |
  | 21 | `privacy_level` | Spaceship `flags.privacyProtection.level`；其他注册商留空 |
  | 22 | `ns_provider` | `nameservers[].provider` 去重保序后用 `;` 连接；无则留空 |
  | 23 | `is_expired` | 派生布尔，见下方派生规则；每行始终为 `true`/`false` |
  | 24 | `days_until_expiry` | 派生整数或留空，见下方派生规则 |
  | 25 | `problems` | 派生不可用原因标签，`suspended`、`expired` 按该顺序用 `;` 连接；无则留空 |
  | 26 | `exported_at` | 本次导出生成时刻，ISO 8601 UTC 完整时间文本，同一次导出所有行相同 |

### 注册商可用性矩阵

| 字段 | Spaceship | Hostinger | OpenProvider | Mock/其他 |
| --- | --- | --- | --- | --- |
| `suspension_reasons` | `flags.suspensions` | 留空 | 留空 | 留空 |
| `epp_statuses` | `flags.eppStatuses` | 留空 | 留空 | 留空 |
| `verification_status` | `flags.verificationStatus` | 留空 | `flags.verificationEmailStatus` | 留空 |
| `registration_date` | `flags.registrationDate`，回退 `raw.registrationDate` | 新增 `flags.registeredAt`（来自详情 `registered_at`），旧行回退 `raw.detail.registered_at` | 新增 `flags.creationDate`（来自 `creation_date`），旧行回退 `raw.creation_date` | 留空 |
| `is_premium` | `flags.isPremium` | 留空 | `flags.isPremium` | 留空 |
| `privacy_level` | `flags.privacyProtection.level` | 留空 | 留空 | 留空 |
| `ns_provider` | `nameservers[].provider` | `nameservers[].provider` | `nameservers[].provider`（`ns_group`） | 有则输出，无则留空 |

### 派生规则

- 同一次导出只捕获一个 `exportedAt` 时间点；`exported_at` 为该时刻的 `toISOString()`，文件名仍沿用原本地时间戳规则。
- `is_expired`：当 `status === "expired"` 或 `expires_at` 可解析且 `expires_at <= exportedAt` 时为 `true`，否则为 `false`；`grace`/`redemption` 若到期时间已过同样为 `true`。
- `days_until_expiry`：`expires_at` 缺失或无法解析时留空；否则按 `deltaDays = (expiresAt - exportedAt) / 86400000` 计算，`deltaDays >= 0` 时向上取整，`deltaDays < 0` 时向下取整，恰好到期为 `0`。该规则与 `spaceship_api.py` 的 `days_until_expiration` 一致。
- `problems`：`stopped === true` 时加入 `suspended`，`is_expired === true` 时加入 `expired`，按 `suspended;expired` 顺序连接；只表示域名的不可用原因，不替代 `status` 对其他异常状态的展示（例如 `pending_verification` 仍查看 `status`）。
- 派生字段与 `exported_at` 使用同一时间快照，不得逐行取当前时间导致边界行不一致。

### 格式与类型

- CSV：保持 UTF-8 BOM、RFC 4180 转义与表头小写；布尔写 `true`/`false`，空值写空字段，日期写 `yyyy-mm-dd`，整数直接写十进制值。
- XLSX：`registration_date` 为日期单元格（`yyyy-mm-dd`）；`is_premium`、`is_expired` 为布尔单元格，`is_premium` 未知时为空单元格；`days_until_expiry` 为数值单元格；其余新增列为内联字符串或空单元格，不使用公式；表头样式、冻结首行、自动筛选与列宽规则沿用现有写入器，自动筛选覆盖到 `Z` 列。
- 文本字段不使用公式节点，避免公式注入；不得输出凭据、授权码、联系人资料、owner/reseller handle 或原始响应整包。

### 正确结果依据（Test Oracle）

- 字段语义来自 `spaceship_api.py` 的 Spaceship 导出列（`registrationDate`、`isPremium`、`verificationStatus`、`eppStatuses`、`suspensions`、`privacyProtection.level`、`nsProvider`、`problems`、`isExpired`、`daysUntilExpiry`、`exportedAt`）与确认的“增强清单”范围。
- 当前 `apps/server/src/providers/*/map.ts` 中已采集的 `flags`/`raw` 字段与 `apps/server/src/export/domain-export.ts` 的现有 15 列映射。
- 现有 CSV/XLSX 导出契约（SPEC-0002 与 `docs/design/api-contract.md`）作为兼容性基准。

## 验收条件（Acceptance Criteria）

- **AC-01 [MUST]**：Given 任意有数据的导出，When 分别下载 CSV 与 XLSX，Then 两者列头均为上述 26 列且顺序一致；前 15 列名称、顺序和值口径与改动前相同，新增 11 列只追加在末尾。
- **AC-02 [MUST]**：Given 一条 Spaceship 域名带有 `suspensions`（含重复原因）、`eppStatuses`、`verificationStatus`、`registrationDate`、`isPremium`、`privacyProtection.level` 与名称服务器 `provider`，When 导出，Then `suspension_reasons`、`epp_statuses` 去重保序用 `;` 连接，`verification_status`、`privacy_level`、`ns_provider` 正确输出，`registration_date` 规范为 `yyyy-mm-dd`，`is_premium` 为对应布尔值。
- **AC-03 [MUST]**：Given 不支持某字段的注册商或 Mock 行，When 导出，Then 对应字段为空而不报错；`is_premium` 未知为空单元格/空字段，派生列仍正常输出；XLSX 中不出现该列的空字符串单元格。
- **AC-04 [MUST]**：Given 多条域名与同一次导出，When 生成 `exported_at`、`is_expired`、`days_until_expiry`、`problems`，Then 所有行共享同一 `exported_at`；`is_expired` 覆盖 `status=expired`（无到期时间）与 `expires_at <= exportedAt`；`days_until_expiry` 对未到期不足 1 天为 `1`、已过期不足 1 天为 `-1`、恰好到期为 `0`、无日期为空；`problems` 按 `suspended;expired` 顺序输出且正常域名留空。
- **AC-05 [MUST]**：Given 导出 XLSX，When 用标准 OOXML 读取器或核对工作表 XML，Then `registration_date` 为日期单元格、`is_premium`/`is_expired` 为布尔单元格或空、`days_until_expiry` 为数值单元格，文本不以公式存储；表头加粗、首行冻结、`autoFilter` 覆盖 `A1:Z{最后一行}`；空结果返回仅含 26 列的表头且 `autoFilter="A1:Z1"`。
- **AC-06 [MUST]**：Given 现有 GET/POST 导出调用（筛选、bucket、已选 ID、空结果、缺少 ID），When 改动后执行，Then 行集合、范围口径、`400 VALIDATION_ERROR`、Content-Type、Content-Disposition 文件名、UTF-8 BOM 与 gzip 行为保持不变；旧 15 列内容不回退。
- **AC-07 [MUST]**：Given 已同步的 Hostinger/OpenProvider 旧数据（`flags_json` 尚无新映射字段但 `raw_json` 含注册日期），When 导出，Then `registration_date` 能从允许的白名单字段回填；重新同步后 `flags_json` 也写入 `registeredAt`/`creationDate` 并优先使用；Spaceship 已有 `flags.registrationDate` 正常输出。
- **AC-08 [MUST]**：Given 任意导出内容，When 搜索输出文本，Then 不包含联系人 ID/属性、owner/reseller handle、授权码、API 凭据或未白名单化的原始响应内容。
- **AC-09 [MUST]**：Given 本次实现与文档更新，When 运行 `pnpm check` 与 `pnpm build`，Then 类型检查、lint、全部测试与首屏预算通过；实际入口 `http://127.0.0.1:8765/` 重启加载最新构建后导出 CSV/XLSX 可下载，浏览器控制台与服务端日志无新增错误，实际 XLSX 经 `openpyxl` 核对列、类型与派生日志一致。

## 风险与恢复边界

- 影响面：服务端导出查询、导出列映射与 XLSX 写入调用、Spaceship/Hostinger/OpenProvider 的 flags 映射、服务端测试、API 契约与导出相关文档。前端页面与交互不改动。
- 风险等级：L3（对外导出 CSV/XLSX 契约扩展，跨查询与 provider 映射；只读导出、无数据库迁移与数据写入，变更追加在末尾且可快速回退）。
- 恢复边界：不修改数据库结构与已有同步数据；回滚只需还原导出列映射、查询字段与 provider flags 映射改动，已下载文件不受影响。旧 CSV 消费方若严格按 15 列解析会看到额外列，但前 15 列位置与值保持兼容，属于已确认的追加式契约变化。
- 兼容性风险：`raw_json` 仅用于注册日期的旧数据回退读取，必须严格白名单取值，禁止整包写入导出；`is_premium` 未知为空格而非 `false`，避免把不支持误读为“非溢价”。

## 设计说明

### 关键决策

- 导出专用查询：新增只读导出查询函数，在现有 `selectDomain` 结果上附带 `flags_json` 与 `raw_json` 解析结果，供导出模块生成白名单字段；不把 `flags` 加进 `DomainSummary`，避免域名列表/匹配接口响应膨胀与契约变化。
- 追加式列扩展：CSV 与 XLSX 共用同一列定义与行映射，新列统一追加在旧 15 列之后；更新 `autoFilter` 与维度计算，复用现有 XLSX 写入器的数值/日期/布尔能力。
- 统一快照：导出路由生成一次 `exportedAt`，同时传给文件名（沿用本地时间戳）与渲染器；渲染器负责逐行派生，保证所有行共享同一时间基准。
- Provider 字段规范化：导出器按注册商从 `flags` 取白名单字段，不读取完整 raw 对象；注册日期对旧数据回退 `raw` 的单一白名单路径。Hostinger/OpenProvider 同步映射补充注册日期 flag，保证后续同步结果稳定。
- 替代方案与取舍：
  - 允许用户自选导出列：更灵活但需要新增 API 参数、弹层 UI 与偏好持久化，超出本次“增强清单”，暂不做。
  - 直接把 `raw_json` 作为额外列或附工作表：会暴露联系人、授权码风险与不稳定的注册商结构，弃用。
  - 把 `flags` 加入 `DomainSummary`：会让列表与匹配接口承载所有域名的完整补充字段，扩大响应和契约影响，弃用。
  - 仅 XLSX 扩展、CSV 保持 15 列：会造成两种格式字段分叉，用户已选择 CSV/XLSX 同步追加。

```mermaid
flowchart TD
  A["GET/POST /api/v1/export/domains.<format>"] --> B["解析 scope / 筛选 / ids"]
  B --> C["导出专用查询<br/>DomainSummary + flags_json + raw_json"]
  C --> D["白名单提取 provider 字段<br/>与注册日期旧数据回退"]
  C --> E["捕获单一 exportedAt 快照"]
  D --> F["派生 ns_provider / is_expired /<br/>days_until_expiry / problems / exported_at"]
  E --> F
  F --> G{"目标格式"}
  G -->|csv| H["BOM CSV：26 列，旧 15 列前置"]
  G -->|xlsx| I["XLSX：26 列，日期/布尔/数值/文本单元格"]
  H --> J["attachment 下载与原文件名规则"]
  I --> J
```

### 失败与恢复

- 任一注册商字段缺失、类型异常或日期无法解析时，该单元格留空，不使整次导出失败；单个 `suspensions` 条目格式异常时忽略该条目并保留其余合法原因。
- 导出不写数据库、不调用注册商 API，因此不存在远端部分成功或数据污染；若发布后发现兼容问题，回退导出与映射代码即可恢复既有 15 列行为。

### 任务

- T1：导出专用查询与 26 列行映射
  - AC：AC-01、AC-02、AC-03、AC-04、AC-08
  - 依赖：无
  - 范围：`apps/server/src/domains/query.ts`（导出专用查询）、`apps/server/src/export/domain-export.ts`、`apps/server/src/export/xlsx.ts`（如需数值列类型/筛选范围调整）、`apps/server/src/routes/export.ts`；不碰前端页面与同步写入
  - 完成：CSV/XLSX 共用 26 列定义与白名单映射，派生字段按单一快照计算，异常字段留空
  - 验证：新增服务端单元/集成测试 + `pnpm --filter @domain-dashboard/server test`
  - 证据：`apps/server/test/domain-export.test.ts` 7 个用例（6 个映射/XLSX + 1 个导出查询）；`pnpm --filter @domain-dashboard/server exec vitest run` 通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

- T2：Provider 注册日期映射与旧数据回退
  - AC：AC-02、AC-03、AC-07、AC-08
  - 依赖：T1
  - 范围：`apps/server/src/providers/hostinger/map.ts`、`apps/server/src/providers/openprovider/map.ts`、`apps/server/src/providers/openprovider/api.ts` 及对应 map 测试；不改变状态/锁/隐私/NS 写入逻辑
  - 完成：Hostinger/OpenProvider 同步 flags 新增注册日期字段；导出优先 flags、旧数据回退 raw 白名单字段；Spaceship 保持现有 flags 来源
  - 验证：provider map 测试 + 导出测试覆盖 flags 优先、旧 raw 回退与缺失留空
  - 证据：`hostinger-map.test.ts` 与 `openprovider-map.test.ts` 映射断言；`domain-export.test.ts` flags 优先/raw 回退用例
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

- T3：契约、XLSX 兼容与文档同步
  - AC：AC-01、AC-05、AC-06、AC-09
  - 依赖：T1、T2
  - 范围：`docs/design/api-contract.md`、`docs/design/console-redesign.md`、`DESIGN.md`、`README.md`（如涉及导出字段说明）、`docs/specs/README.md` 与本 spec 状态/证据；同步更新现有 `apps/server/test/api.test.ts`、`apps/server/test/xlsx.test.ts` 中旧列数/筛选范围断言
  - 完成：API 契约列列表、类型与空值规则同步；XLSX 兼容断言更新；文档状态用词统一为 Draft/Accepted/Implemented
  - 验证：文档 diff 核对 + `pnpm check` + `pnpm build`
  - 证据：`pnpm check` 退出码 0（server 29 files / 236 tests）；`pnpm build` 退出码 0，首屏预算 `352.29 kB minified / 109.05 kB gzip`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

- T4：实际入口验证与验收收口
  - AC：AC-01、AC-05、AC-06、AC-07、AC-08、AC-09
  - 依赖：T1–T3
  - 范围：实际入口 `http://127.0.0.1:8765/domains` 的导出下载核对与证据记录；不修改其他功能
  - 完成：重启常驻服务加载最新构建，从实际入口下载 CSV/XLSX，用 Python/openpyxl 核对 26 列、类型、Spaceship 字段与派生字段；空结果与已选范围由自动化测试覆盖；控制台与服务端日志无新增错误
  - 验证：`pnpm check`、`pnpm build`、实际入口下载与脚本核对
  - 证据：实际入口下载 `domain-dashboard_domains_2026-12-16_1448.xlsx` 与 `..._1449.csv`，核对脚本 `/path/to/opencode/verify_export_fields.py`（本机 `C:/Users/Administrator/AppData/Local/Temp/opencode/verify_export_fields.py`）；服务端日志 0 条 `>=400`/错误、浏览器控制台 0 错误
  - 状态：VERIFIED
  - 下一步：已完成用户验收，无
  - 阻塞：无

## RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 确认的增强清单 + SPEC-0002 现有 15 列契约 | `apps/server/src/export/domain-export.ts` | 单元/集成测试检查 26 列顺序与旧列值；实际下载核对 | `domain-export.test.ts`；实际 `openpyxl` 880 行 × 26 列 | PASS |
| AC-02 | `spaceship_api.py` 导出列与 Spaceship map flags | `apps/server/src/export/domain-export.ts` | 测试构造 Spaceship flags/nameservers；实际数据核对非空列 | `domain-export.test.ts`；实际 spaceship 785 行有验证状态/隐私级别等 | PASS |
| AC-03 | 注册商可用性矩阵 | `apps/server/src/export/domain-export.ts` | 测试各注册商缺失字段留空且不报错；实际三注册商混合导出 | `domain-export.test.ts`；实际 785 Spaceship / 68 OpenProvider / 26 Hostinger 无报错 | PASS |
| AC-04 | 派生规则与确认快照口径 | `apps/server/src/export/domain-export.ts` | 固定 exportedAt 的边界值测试；实际逐行对本地库复核 | `domain-export.test.ts`；实际 879 行 XLSX/CSV 派生检查通过 | PASS |
| AC-05 | OOXML 现有 XLSX 契约 | `apps/server/src/export/domain-export.ts`、`apps/server/src/export/xlsx.ts` | 解析 sheet XML + 实际文件 openpyxl 核对 | `domain-export.test.ts`；实际 `freeze_panes=A2`、`auto_filter=A1:Z880`、日期/布尔/数值类型与格式 1824 个日期单元格通过 | PASS |
| AC-06 | SPEC-0002 CSV/XLSX 兼容契约 | `apps/server/src/routes/export.ts`、`apps/server/src/domains/query.ts` | 现有与新增 API 回归测试、空结果/已选测试 | `api.test.ts` 等 server 236 tests 通过；实际 26 列 CSV/XLSX 21975 单元格零差异（`exported_at` 因独立导出时刻除外） | PASS |
| AC-07 | 现有 `map.ts` flags/raw 与 provider 类型定义 | `apps/server/src/providers/*/map.ts`、`apps/server/src/export/domain-export.ts` | map 测试 + 导出旧数据回退测试 | `hostinger-map.test.ts`、`openprovider-map.test.ts`、`domain-export.test.ts`；实际注册日期 878/879 行非空 | PASS |
| AC-08 | 安全约束与脱敏约定 | 导出白名单映射与查询 | 测试检查敏感字段不进入输出 | `domain-export.test.ts` 敏感字段泄漏用例 | PASS |
| AC-09 | 项目验证门禁与常驻服务交付规则 | 全部改动与文档 | `pnpm check`、`pnpm build`、实际入口导出与日志检查 | `pnpm check` 退出码 0、`pnpm build` 退出码 0；8765 重启 PID 20268 后 UI 导出 XLSX/CSV 成功；控制台与服务端日志无异常 | PASS |

## 验收状态与验证证据

验证日期：2026-12-16。实际入口 `http://127.0.0.1:8765/domains` 已重启加载最新服务端构建（`node apps/server/dist/index.js --lan`，PID 20268）。

- `pnpm check`：退出码 0；shared 22、server 29 files / 236 tests、desktop 17、web 4，运维/打包脚本测试全部通过。
- `pnpm build`：退出码 0；首屏预算 `352.29 kB minified / 109.05 kB gzip`。
- 通过页头主按钮导出 XLSX：`domain-dashboard_domains_2026-12-16_1448.xlsx`，879 个域名，880 行 × 26 列；`freeze_panes=A2`、`auto_filter=A1:Z880`、表头加粗且浅灰填充。
- 通过页头箭头菜单进入 CSV 导出：`domain-dashboard_domains_2026-12-16_1449.csv`，BOM、879 行数据、26 列。
- `openpyxl` 核对新增列非空计数：`epp_statuses` 485、`verification_status` 785、`registration_date` 878、`is_premium` 853、`privacy_level` 785、`ns_provider` 844、`is_expired` 879、`days_until_expiry` 878、`exported_at` 879；`suspension_reasons` 与 `problems` 当前真实库无停用域名而为 0，映射逻辑由单元测试覆盖。
- 派生字段逐行对照本地库校验 879 行 XLSX 与 879 行 CSV 全部通过；日期单元格 `yyyy-mm-dd` 格式校验 1824 个；CSV 与 XLSX 除各自 `exported_at` 快照外 21975 个单元格值一致。
- 浏览器控制台 0 错误，服务端 `server-current.out.log` 65 行请求无 `>=400`、`server-current.err.log` 为空。
- 证据产物位于仓库外：下载文件位于 `C:/Users/Administrator/Downloads/`，核对脚本位于 `C:/Users/Administrator/AppData/Local/Temp/opencode/verify_export_fields.py`，入口截图位于 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-export-fields-domains.png`。

## 规格变更记录

- 2026-12-16：新建 SPEC-0003，记录“增强清单”范围与 26 列契约，待用户确认后进入实现；确认前所有 AC 为 `NOT_RUN`。
- 2026-12-16：用户确认按“增强清单”实现；完成后全部必需 AC 验证通过，状态更新为 Implemented；用户验收通过，按仓库规范提交并同步远端。
- 2026-12-29：由 [SPEC-0056](0056-table-selection-scope.md) 调整已选 ID 导出限制：移除 1,000 条人工上限，仅保留服务端 1 MiB JSON 请求体技术边界；26 列契约与其余导出语义不变。
