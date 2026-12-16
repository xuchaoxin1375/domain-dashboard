# SPEC-0002：域名导出改为默认 XLSX 并保留 CSV 选项

- 类型：兼任 spec 与设计说明
- 状态：Implemented（2026-12-16 用户确认；必需 AC 已全部 VERIFIED）
- 日期：2026-12-16
- 关联：[API 契约](../design/api-contract.md)、[域名控制台重设计规格](../design/console-redesign.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)
- 范围：域名清单导出（页头范围弹层与底部批量条）；不改动 WHOIS 结果导出、数据库结构、同步逻辑与表格列

## 目标与非目标

### 目标

- 域名页页头的“导出 CSV”改为 Split Button：主按钮为“导出 XLSX”，打开现有范围弹层并默认选中 XLSX；右侧箭头展开格式菜单，可选择 XLSX 或 CSV 后进入同一范围弹层并预选对应格式。
- 导出弹层增加格式选择，默认 XLSX，可切换 CSV；范围选择（当前筛选 / 已选域名）与现有口径保持一致。
- 底部批量条的“导出已选”同步改为 Split Button：主按钮直接下载已选域名的 XLSX；右侧箭头菜单可直接导出已选 CSV。两个入口的默认格式统一为 XLSX。
- 服务端新增域名 XLSX 导出接口，与现有 CSV 导出共用筛选、范围与权限契约；CSV 行为、路径与文件名保持兼容。
- XLSX 使用 Excel 原生单元格类型与基础阅读样式：日期列为日期单元格、布尔列为布尔值、表头加粗、冻结首行、启用自动筛选并设置合适列宽。

### 非目标

- 不改变导出字段集合与顺序（仍为 CSV 的 15 列）。
- 不支持自选列、合并单元格、多工作表、公式或图片。
- 不改变 WHOIS 批量结果导出（仍为 CSV）。
- 不新增前端 XLSX 生成依赖；文件由服务端生成并下载。
- 不引入新的数据库迁移、设置项或权限模型。

## 用户结果与正确结果依据

用户可以在域名页用更符合表格处理习惯的 XLSX 默认导出，同时保留 CSV 兼容路径；无论从页头还是批量条进入，默认都是 XLSX，且能明确看到或选择当前格式。

正确结果依据（Test Oracle）：

- XLSX 文件可被标准 OOXML 工作簿读取器打开，包含 1 张工作表 `domains`、与 CSV 相同的 15 个列头与行数据。
- 同一次筛选条件下，XLSX 的数据行数与 CSV 一致；`scope=selected` 仅按 ID 导出，不受查询过滤条件影响。
- 文件名扩展名与实际文件类型、`Content-Type` 一致：XLSX 为 `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`，CSV 保留 `text/csv; charset=utf-8` 与 UTF-8 BOM。
- 导出字段值口径与 CSV 一致：`account_blocked`、`stopped`、`locked`、`privacy` 为布尔；`auto_renew` 仅在注册商支持该字段时给出布尔，否则留空；`expires_at`、`renewal_at` 为日期；`nameservers` 用 `; ` 连接；`last_synced_at` 保留完整 ISO 时间文本。
- 凭据与原始密钥不出现在导出文件中。

## 接口设计

### 路由

| 方法与路径 | 用途 | 说明 |
| --- | --- | --- |
| `GET /api/v1/export/domains.xlsx` | 按筛选导出 XLSX | 查询参数与 `GET /api/v1/export/domains.csv` 相同 |
| `POST /api/v1/export/domains.xlsx` | 已选域名导出 XLSX | 请求体 `{ "ids": string[] }`，与 CSV 的 POST 接口相同 |
| `GET /api/v1/export/domains.csv` | 保留 | 行为、列与响应不变 |
| `POST /api/v1/export/domains.csv` | 保留 | 行为、列与响应不变 |

实现上抽共用查询/行映射：`scope=filtered` 使用 `listAllDomains` 与相同 `bucket` 默认口径，`scope=selected` 使用 `listDomainsByIds`；GET 的 `scope=selected` 缺少 `ids` 与 POST 空 `ids` 继续返回 `400 VALIDATION_ERROR`。

### 响应

- XLSX：`Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`；`Content-Disposition: attachment; filename="domain-dashboard_domains_YYYY-MM-DD_HHmm.xlsx"`；空结果也返回只含表头的工作簿与 `200`。
- CSV：保持现有响应头、UTF-8 BOM、列顺序与文件名规则（`.csv`）。
- 鉴权、CSRF、限流与错误响应沿用现有导出路由中间件。

### 列与单元格

| CSV 列头 | XLSX 单元格类型 | 说明 |
| --- | --- | --- |
| `name`、`unicode_name`、`provider`、`account`、`status`、`status_raw`、`nameservers`、`last_synced_at` | 字符串 | 文本以 `inlineStr` 写入，不以公式解析；XML 特殊字符与非法控制字符转义或剔除 |
| `account_blocked`、`stopped`、`locked`、`privacy` | 布尔 | `t="b"`，值为 `1` / `0` |
| `auto_renew` | 布尔或空 | 仅 `PROVIDER_AUTO_RENEW_KNOWN` 注册商写入布尔，否则留空单元格 |
| `expires_at`、`renewal_at` | 日期或空 | `YYYY-MM-DD` 写入 Excel 日期序列号并使用 `yyyy-mm-dd` 格式；空值留空 |

工作表 `domains`：表头行加粗并使用浅灰填充；冻结首行；`autoFilter` 覆盖表头与数据区域；按列内容计算列宽并限制在可读范围内，超长文本保持单元格内容完整。

## 交互与界面设计

### 复用与视觉约束

- 不为新控件引入 Kumo 或第三方 UI 库；域名页保持现有自研页面视觉与令牌（`DESIGN.md`）。
- 复用的现有原语：`PageHeader`、`Dialog`、`.btn`/`.btn-secondary`/`.btn-primary`/`.btn-sm`、`.form-stack`、`.check-row`、`.row-menu-panel` 的浮层视觉令牌（surface、边框、圆角 6、`--elev-2`）。
- 新增共享 `SplitButton` 组件（`apps/web/src/components/SplitButton.tsx`）与对应样式：主按钮与右侧箭头按钮拼接为同一控件；菜单项为原生 `<button role="menuitem">`，不使用 `div onClick`。
- 这是按钮与导出弹层改动，不涉及表格列、列宽或表格样式；表格相关设计与验收不适用。

### 页头导出 Split Button

- 入口位于域名页头“变更名称服务器”右侧，替换原“导出 CSV”次按钮。
- 主按钮：图标 `fileDown` + 文案“导出 XLSX”；点击打开现有范围弹层，`exportFormat = "xlsx"`。
- 右侧箭头按钮：`chevronDown`，可访问名“选择导出格式”，`aria-haspopup="menu"`、`aria-expanded`、`aria-controls`；点击或按 `↓` 打开格式菜单。
- 菜单项：
  - “导出 XLSX” + 说明“Excel 工作簿（默认）”。
  - “导出 CSV” + 说明“UTF-8 BOM，兼容表格工具”。
- 选择任一菜单项后关闭菜单并打开范围弹层，同时预选该格式。
- 导出进行中主按钮与箭头按钮禁用，文案显示“正在导出…”，防止重复提交；失败时保留弹层并给出可读错误 toast。

### 导出范围弹层

- 标题改为“导出域名”；副标题说明默认导出 XLSX（Excel 工作簿），可选 CSV（UTF-8 BOM），文件名带来源与运行时间。
- 保留现有范围单选：“全部域名（当前筛选）”与“已选域名”，数量、当前分类说明与只读/只读忽略提示保持原口径。
- 增加格式单选（默认 XLSX）：
  - “XLSX（Excel 工作簿，默认）”：原生日期/布尔、冻结表头、自动筛选。
  - “CSV（UTF-8 BOM）”：与现有导出完全一致。
- 弹层内切换格式与从 split 菜单预选的格式保持同一状态；底部主按钮文案随格式显示“导出 XLSX”或“导出 CSV”，提交中显示“正在生成…”。
- 成功后关闭弹层并 toast，包含导出的域名数量、格式与实际文件名；失败不关闭弹层，保留范围与格式选择，可重试。

### 批量条导出已选 Split Button

- 批量条中的“导出已选”改为 Split Button，主按钮文案“导出已选 XLSX”，箭头可访问名“选择导出已选格式”。
- 主按钮直接下载全部已选域名的 XLSX，不弹范围确认，范围仍是明确的已选 ID 列表，不受当前筛选或仅看已选视图影响。
- 箭头菜单向上展开（批量条固定在底部），提供“导出已选 XLSX（默认）”与“导出已选 CSV”；选择后直接下载对应格式。
- 导出进行中禁用两个分段并显示“正在导出…”；成功后 toast 包含数量、格式与文件名，失败给出错误 toast。
- 批量条可访问名、选择计数与只读跳过提示不变。

### 键盘、焦点与响应式

- Tab 可分别聚焦主按钮与箭头按钮；焦点环使用 `--c-focus` 且不被相邻分段遮挡。
- 菜单打开后 `↑`/`↓` 在菜单项间循环，`Home`/`End` 到首尾，`Enter`/`Space` 选择，`Esc` 关闭并把焦点还给箭头按钮，Tab 或焦点移出或点击外部关闭菜单。
- 菜单定位于触发器下方（批量条为上方）右对齐；窄屏下不超出视口，390/320 宽度检查无页面横向溢出。
- 窄屏页头 `.page-actions` 允许换行，保证主操作与 split button 均可达且文字完整。

### 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant H as 页头 SplitButton
  participant B as 批量条 SplitButton
  participant D as 导出范围弹层
  participant C as Web API Client
  participant S as Fastify 导出路由
  participant Z as XLSX/CSV 生成器
  U->>H: 点击主按钮“导出 XLSX”
  H->>D: 打开弹层，format=xlsx，scope=当前筛选或已选
  U->>H: 点击箭头并选择“导出 CSV”
  H->>D: 打开弹层，format=csv，预选格式
  U->>D: 确认范围与格式并提交
  D->>C: exportDomains(filters/ids, format)
  C->>S: GET /export/domains.xlsx?筛选 或 POST /export/domains.xlsx {ids}
  S->>Z: 共用查询行映射
  Z-->>S: 工作簿二进制或 BOM CSV
  S-->>C: attachment 文件与文件名
  C-->>U: 触发下载并 toast 文件名
  U->>B: 主按钮直接导出已选 XLSX，或箭头菜单选择 CSV
  B->>C: POST /export/domains.<format> {ids}
  C->>S: 按显式 ID 导出
  S-->>C: attachment 文件
  C-->>U: 触发下载并 toast
```

```mermaid
flowchart TD
  A["用户触发导出"] --> B{"入口"}
  B -->|页头| C["范围弹层<br>范围：当前筛选 / 已选<br>格式：XLSX 默认 / CSV"]
  B -->|批量条| D{"主按钮或菜单"}
  D -->|主按钮| E["已选 + XLSX"]
  D -->|菜单| F["已选 + 所选格式"]
  C --> G["格式分支"]
  E --> G
  F --> G
  G -->|xlsx| H["GET/POST /export/domains.xlsx<br>工作簿二进制"]
  G -->|csv| I["GET/POST /export/domains.csv<br>BOM CSV"]
  H --> J["下载 .xlsx + toast"]
  I --> K["下载 .csv + toast"]
```

## 技术决策

### XLSX 生成方式

采用服务端无新增依赖的最小 OOXML 工作簿写入器（`apps/server/src/export/xlsx.ts`）：生成 SpreadsheetML XML（workbook、worksheet、styles、rels、content types），使用 Node 内置 `zlib.deflateRawSync` 与 CRC32 组装 ZIP 容器。列定义与行值映射抽到 `apps/server/src/export/domain-export.ts`，CSV 与 XLSX 共用同一数据口径。

替代方案与取舍：

- `exceljs`：功能完整但依赖体积与供应链面较大，本轮只需固定单表的简单类型与基础样式，收益不成比例。
- SheetJS `xlsx`：npm 渠道版本维护与安全公告风险需要额外评估，且仅需固定表格导出。
- 浏览器端生成：需要把全量数据发给前端并增加前端 bundle 体积；现有导出是服务端按筛选查询并返回附件，不改变该边界。

自研写入器只覆盖固定单表，风险由服务端测试（ZIP/XML 结构、日期/布尔/空值、空结果）与本地 `openpyxl` 读取核对共同约束；若后续需要多表、公式或复杂样式，再评估替换为成熟库。

### 前端接口

- `exportDomains` 增加 `format?: "xlsx" | "csv"`（默认 `xlsx`），根据格式请求 `/api/v1/export/domains.<format>`；POST 仍带 CSRF 头与 `{ ids }` 请求体；前端回退文件名扩展名跟随格式。
- `useExportDomains` 的入参类型同步增加 `format`。
- 选择状态与现有 `exportScope` 一样由页面持有；弹层打开时由触发入口写入默认格式与范围。

### 失败、兼容与回滚

- 现有 CSV 路由和响应保持原样，旧调用方与测试无需改动；新接口失败返回现有错误体，前端 toast 显示服务端消息并保留弹层状态。
- 无数据库变更，回滚只需移除 XLSX 路由与 split button 改动并恢复原“导出 CSV”按钮；已下载文件不影响本地数据。
- 兼容性风险：导出内容仍不含凭据；XLSX 文本单元格使用 `inlineStr`，不写入公式节点，避免公式注入。

## 验收条件（Acceptance Criteria）

### 接口与文件

- **AC-01**：Given 已登录用户请求 `GET /api/v1/export/domains.xlsx` 且带筛选参数，When 请求成功，Then 返回 `200`、XLSX Content-Type、`.xlsx` 附件文件名，工作簿可解压读取，工作表 `domains` 的列头与 CSV 的 15 列一致，筛选行数与同条件 CSV 一致。
- **AC-02**：Given 筛选条件省略 `bucket` 或显式传入 `bucket=all`/`bucket=account_blocked`/`bucket=stopped`，When 导出 XLSX，Then 行集合与现有 CSV 同口径保持一致（含 `domains.ignoreAuthFailedAccounts` 设置）。
- **AC-03**：Given 已选域名 ID 列表，When 调用 `GET /export/domains.xlsx?scope=selected&ids=...` 或 `POST /export/domains.xlsx`，Then 仅返回对应域名，不受列表搜索/筛选影响；缺少 ID 或空数组返回 `400 VALIDATION_ERROR`。
- **AC-04**：Given 导出数据包含已知/未知自动续费注册商、空日期、特殊字符与多 NS，When 生成 XLSX，Then 日期列为日期序列号与日期样式、布尔列为布尔单元格、未知自动续费与空日期为空单元格、文本正确转义且不以公式存储；表头加粗、首行冻结、自动筛选覆盖完整区域、列宽可读。
- **AC-05**：Given 空结果，When 导出 XLSX，Then 返回 `200` 与只含表头的工作簿，不返回 404。
- **AC-06**：Given 现有 CSV 导出调用，When 改动后执行，Then 路径、Content-Type、UTF-8 BOM、列顺序、值口径、文件名与压缩行为保持原样。

### 页头与弹层

- **AC-07**：Given 域名页默认状态，When 查看页头操作区，Then 看到“变更名称服务器”主按钮与导出 Split Button（主按钮“导出 XLSX”+ 箭头）；点击主按钮打开弹层且格式默认选中 XLSX、范围默认按现有规则选中“当前筛选”或已选视图的“已选域名”。
- **AC-08**：Given 页头导出 Split Button，When 打开箭头菜单并选择“导出 CSV”，Then 菜单关闭、打开同一弹层且格式预选 CSV；在弹层内切换 XLSX/CSV 时范围与已填状态保留，底部按钮文案随格式变化。
- **AC-09**：Given 弹层中确认导出，When 请求成功，Then 下载文件扩展名与所选格式一致，关闭弹层并 toast 显示数量、格式与文件名；When 请求失败，Then 弹层保持打开且显示可读错误 toast，可重试。
- **AC-10**：Given 导出进行中，When 用户再次点击入口，Then 主按钮与箭头均禁用并显示进行中文案，不产生重复请求。

### 批量条

- **AC-11**：Given 已勾选 N 个域名，When 点击批量条主按钮，Then 直接通过 POST 下载 N 个已选域名的 XLSX，不弹范围确认，不受当前筛选或仅看已选视图影响。
- **AC-12**：Given 已勾选域名，When 打开批量条箭头菜单并选择“导出已选 CSV”，Then 菜单向上展开、直接下载已选 CSV，范围与主按钮一致，成功后 toast 显示数量、格式与文件名。

### 键盘、无障碍与响应式

- **AC-13**：Given 键盘用户聚焦箭头按钮，When 按 `Enter`/`Space`/`↓` 打开菜单、使用方向键与 `Home`/`End`、按 `Esc` 或 Tab 离开，Then 菜单可完整操作、焦点可见且关闭后回到触发器；菜单与分段按钮均有可访问名称与状态属性。
- **AC-14**：Given 1280 桌面视口与 390/320 窄屏视口，When 查看页头与批量条，Then Split Button 文案完整、菜单不超出视口、页面无横向溢出，批量条按钮在窄屏可换行且不遮挡最后一行。
- **AC-15**：Given 本次改动，When 运行 `pnpm check` 与 `pnpm build`，Then 类型检查、lint、共享包/服务端/前端/运维/打包测试与首屏预算检查全部通过。

## 任务与追踪（RTM）

| 任务 | 范围 | 关联 AC | 实现归属 | 验证方式 | 状态 |
| --- | --- | --- | --- | --- | --- |
| T1 服务端导出重构与 XLSX | 共用行映射、XLSX 写入器、GET/POST 路由 | AC-01–AC-06 | `apps/server/src/export/*`、`apps/server/src/routes/export.ts` | Vitest：`apps/server/test/xlsx.test.ts` 与 `apps/server/test/api.test.ts` 新增 XLSX 用例；本地临时服务 + `openpyxl` 读取核对 | VERIFIED |
| T2 Web API 与查询接线 | `format` 参数、路由拼接、回退文件名与 mutation 类型 | AC-03、AC-09、AC-11、AC-12 | `apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts` | `pnpm check`；实际下载验证 | VERIFIED |
| T3 SplitButton 组件与样式 | 主按钮、箭头、菜单、键盘与禁用态、批量条上下文样式 | AC-07–AC-14 | `apps/web/src/components/SplitButton.tsx`、`apps/web/src/styles.css` | 实际入口 1280/390/320 走查；键盘操作；控制台检查 | VERIFIED |
| T4 域名页接入与弹层格式选项 | 页头/批量条替换、弹层格式单选、toast 文件名 | AC-07–AC-12 | `apps/web/src/pages/DomainsPage.tsx` | 实际入口走查与下载文件核对 | VERIFIED |
| T5 文档与验收收口 | API 契约、控制台重设计、DESIGN 文件名、架构文档、规格状态与证据 | AC-01–AC-15 | 对应文档 | 文档 diff 复核；`pnpm check`/`pnpm build` 记录 | VERIFIED |

## 验收状态与验证证据

验证日期：2026-12-16。浏览器实测使用已登录的 Edge 会话，实际入口为 `http://127.0.0.1:8765/domains`；服务按原 `node apps/server/dist/index.js --lan` 方式重启并加载最新构建，浏览器控制台 0 错误，服务端日志 0 条错误、0 个 `>=400` 响应。

| AC | 状态 | 证据摘要 |
| --- | --- | --- |
| AC-01 | PASS | `apps/server/test/api.test.ts` 对比筛选 CSV/XLSX 行数；实际下载 `domain-dashboard_domains_2026-12-16_1407.xlsx` 用 `openpyxl` 打开：`domains` 表 880 行 × 15 列、列头一致、`freeze_panes=A2`、`auto_filter=A1:O880`，ZIP 校验无损坏 |
| AC-02 | PASS | 服务端测试覆盖默认口径、`bucket=all`、`bucket=stopped`、`bucket=account_blocked` 与 CSV 行数一致 |
| AC-03 | PASS | 服务端测试覆盖 GET 缺 ID 返回 `400 VALIDATION_ERROR`、POST 显式 ID 导出；实际勾选 2 个域名导出 XLSX/CSV 均为 3 行（表头 + 2 个已选域名） |
| AC-04 | PASS | `apps/server/test/xlsx.test.ts` 校验日期序列号/样式、布尔 `t="b"`、空单元格、特殊字符转义与无 `<f>` 公式；`openpyxl` 读取实际文件确认表头加粗、浅灰填充、日期 `yyyy-mm-dd`、布尔单元格与未知注册商自动续费留空（26 行） |
| AC-05 | PASS | 服务端测试覆盖空筛选 XLSX 只含表头；`openpyxl` 打开空工作簿为 1 行 × 15 列、`auto_filter=A1:O1` |
| AC-06 | PASS | 既有 CSV 测试全部通过；实际通过页头 CSV 导出确认 `text/csv; charset=utf-8`、gzip、UTF-8 BOM 与 `.csv` 文件名 |
| AC-07 | PASS | 页头截图确认“变更名称服务器”+“导出 XLSX”Split Button；打开弹层默认 `XLSX` 选中、范围默认“全部域名（当前筛选）”且已选单选项禁用 |
| AC-08 | PASS | 箭头菜单选择“导出 CSV”后弹层预选 `CSV`、按钮文案“导出 CSV”；弹层内切换格式保留范围选择 |
| AC-09 | PASS | 页头 XLSX/CSV 成功后关闭弹层并 toast 数量、格式和文件名；模拟服务端 500 后 toast 显示服务端错误，弹层保持打开且格式选择保留 |
| AC-10 | PASS | 延迟导出请求期间，页头与批量条主按钮/箭头按钮均为禁用，批量条文案显示“正在导出…”，菜单不可打开；请求完成后恢复 |
| AC-11 | PASS | 勾选 2 个域名点击批量条主按钮：网络捕获 `POST /api/v1/export/domains.xlsx` 200、`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`，toast 显示已导选 2 个域名与 `.xlsx` 文件名，下载文件核对为 2 个已选域名 |
| AC-12 | PASS | 批量条箭头菜单向上展开且不超出视口；选择“导出已选 CSV”后网络捕获 `POST /api/v1/export/domains.csv` 200、`text/csv; charset=utf-8`，下载文件为 2 个已选域名 + BOM |
| AC-13 | PASS | 键盘实测 `Enter`/`Space`/`↓` 打开并聚焦首项，`↑`/`↓`/`Home`/`End` 导航，`Esc` 关闭并回焦箭头，`Tab` 离开后菜单关闭且焦点进入下一控件；分段按钮具备可访问名与 `aria-haspopup`/`aria-expanded`/`aria-controls` |
| AC-14 | PASS | 1280、390、320 视口页面 `scrollWidth` 等于 `innerWidth`；页头与批量条文案完整；菜单均在视口内；390/320 批量条自动换行，320 滚到底部时最后一张域名卡片底部 275px 小于批量条顶部 488px，不被遮挡（验证中发现旧规则下批量条溢出且底部留白不足，已补 `flex-wrap`、split 弹性规则与 `<=768: 180px` / `<=420: 260px` 底部留白并复验） |
| AC-15 | PASS | `pnpm check` 通过（shared 22、server 228、desktop 17、web 4 与脚本测试全部通过，Biome 0 error）；`pnpm build` 通过，首屏预算 `352.29 kB minified / 109.05 kB gzip`；最终入口加载 `assets/index-C-J24sOS.css` 与 `assets/index-CVNY33Mm.js`，浏览器控制台 0 错误 |

证据产物位于仓库外：截图位于 `/path/to/opencode/dd-export-*.png`（本机为 `C:/Users/Administrator/AppData/Local/Temp/opencode/`），实际导出文件位于浏览器下载目录（本机为 `C:/Users/Administrator/Downloads/domain-dashboard_domains_2026-12-16_1407.xlsx`、`..._1408.csv`、`..._1409.xlsx`、`..._1409.csv`），不进入仓库。

## 风险与恢复边界

- 自研 XLSX 写入器若出现兼容性问题，回退到 CSV 可用路径始终存在；修复期间不删除旧 CSV 路由。
- 界面改动只在 `DomainsPage` 的页头导出与批量条导出区域；若 Split Button 交互出现阻断缺陷，回退为原单按钮与弹层可恢复全部导出能力。
- 不修改既有数据与设置；验证过程中下载的导出文件作为运行证据放在仓库外证据目录，不入库。
