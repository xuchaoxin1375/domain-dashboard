# 账号资料字段与账号列表/导出设计

- 状态：Accepted（2026-12-23 用户确认按规格实现并验收通过；自动化门禁、实际入口加载最新构建与 133/133 UI/导出检查完成；2026-12-23 按 [SPEC-0033](../specs/0033-account-profile-config-prefill.md) 扩展配置预填充与逐字段来源，详见[账号资料配置预填充与来源标记设计](account-profile-config-prefill.md)）
- 日期：2026-12-23
- 关联：[SPEC-0032：账号资料字段、列表列与导出](../specs/0032-account-profile-and-export.md)、[账号目录导入与批量同步](account-directory-import.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号配置移除未纳入 CSV 与行保存直接导入设计](account-config-direct-import.md)、[API 契约](api-contract.md)、[注册商 API 接入状态与限制](../provider-api-notes.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与已确认范围

- 现有账号表只有账号标签、注册商、连接状态、域名数、同步时间与跳过全量规则；CSV 中的 `email`、`name`、`account_id` 等附加列导入时被忽略，OpenProvider 与 Ultahost 的账号资料已由只读 API 返回但未落库。
- 配置目录实况：`spaceship.csv` 中 `account` 是登录用户名（如 `dezhe`），`email` 是另一列注册邮箱；OpenProvider 的 `account` 是登录邮箱，`/v1/resellers?with_settings=true` 还会返回 reseller `id`、姓名/公司名、邮箱；Ultahost `get_profile` 返回邮箱、姓名、公司名；其余注册商没有账号资料端点。
- 用户已确认的范围：
  - 数据来源：CSV 附加列 + 可拉取 API（OpenProvider、Ultahost 在连接测试/同步时顺带拉取；无接口的保留 CSV 值或显示 `—`）。
  - 字段：登录名、注册邮箱、账号名称（姓名/公司名）、外部 ID（OpenProvider Reseller ID、Wix Account ID 等）；不保存地址、电话、税号。
  - 列表：账号表新增独立可选列，沿用现有可显隐/调宽/拖动排序/显示选项/窄屏适配的表格协议。
  - 导出：域名导出在 `account` 列后追加账号资料列；新增账号列表导出（XLSX 与 CSV）。

## 目标与非目标

### 目标

- 账号页展示并导出登录名、注册邮箱、账号名称与外部 ID，解决“登录用户名与注册邮箱不同”、OpenProvider Reseller ID、Wix Account ID 等信息在面板内查不到的问题。
- CSV 作为配置真源时，仅解析白名单资料列；OpenProvider/Ultahost 成功连接测试或同步后自动刷新白名单资料字段。
- 域名 CSV/XLSX 导出与新增账号 CSV/XLSX 导出使用同一份落库资料，不泄露凭据、地址、电话、税号或内部用户/订单/订阅 ID。

### 非目标

- 不保存或导出地址、城市、邮编、国家、电话、税号、币种、信用额度、账户状态、创建/更新时间等资料；不调用任何注册商写接口。
- 不新增账号资料编辑表单、账号详情弹窗或独立“刷新资料”按钮；资料更新来自 CSV 行或连接测试/同步。
- 不新增地址/电话/税号字段，不扩展注册商资料 API；Spaceship、Hostinger、NameSilo、Wix 不新增账号资料请求。
- 不改变凭据、域名同步、名称服务器、DNSSEC、统计与现有域名筛选/排序/分页行为。
- 不新增账号列表筛选字段、已选账号导出、自选列导出模板或后台定时拉取；不监听配置文件变化。
- 不改变 Mock 账号创建、种子与清理策略；Mock 账号资料字段为空。

## 数据模型与契约

### AccountProfile

共享包新增：

```ts
export const accountProfileSchema = z.object({
  loginName: z.string().min(1).max(320).nullable(),
  email: z.string().min(1).max(320).nullable(),
  name: z.string().min(1).max(320).nullable(),
  externalId: z.string().min(1).max(320).nullable(),
});
export type AccountProfile = z.infer<typeof accountProfileSchema>;
```

- `accountSummarySchema` 增加必填字段 `profile: accountProfileSchema`；所有账号（含 Mock、未导入资料的历史账号）始终返回四个键，值缺失时为 `null`，不省略字段。
- 解析时去除首尾空白，空字符串归一为 `null`；超过 320 字符的文本在解析/刷新时截断到 320 字符，保留原始 CSV 文件不变。`email` 不做格式校验（CSV 兼容优先，只做字符串展示与导出）。
- SPEC-0032 初版不记录来源；SPEC-0033 已新增逐字段来源（`profileSources`: `config`/`api`/历史 `null`）与迁移 `0010_account_profile_sources.sql`，配置 CSV 写入来源 `config`、OpenProvider/Ultahost API 刷新写入来源 `api`（同值也更新来源），账号表按来源浅色/正常色展示，导出不增加来源列。详见[账号资料配置预填充与来源标记设计](account-profile-config-prefill.md)。
- 资料字段不进入日志；账号列表返回、账号导出与域名导出按本设计输出。

### SQLite 与仓库层

- 新增迁移 `apps/server/drizzle/0009_account_profile.sql`，为 `provider_accounts` 增加四个可空列：`login_name`、`profile_email`、`profile_name`、`external_id`。迁移仅 `ALTER TABLE ... ADD COLUMN`，不回填、不删除、不修改其他表。
- `apps/server/src/db/schema.ts` 同步列定义；`apps/server/src/accounts/repository.ts` 的 `toAccountSummary` 读取四列并映射为 `profile`。
- 旧库升级后已有账号四列为 `NULL`，API 立即返回 `profile` 全 `null`；随后由配置同步的“仅资料更新”或 OpenProvider/Ultahost 连接测试/同步回填。
- 新建/更新 live 账号、移除账号、级联删除域名与审计保留等既有事务语义不变。

## 数据来源与字段映射

### CSV 附加列（导入与行保存）

解析函数新增白名单映射，大小写/非字母数字归一规则沿用 `normalize(value)`：

| 资料字段 | CSV 列（按顺序取首个匹配列） | 说明 |
| --- | --- | --- |
| `loginName` | `account`、`username`、`user`、`login`、`email` | 与现有隐式标签来源顺序一致；存在 `label` 列时 `label` 只决定账号标签，不覆盖 `loginName` |
| `email` | `email` | 只取显式 `email` 列；不把登录标识自动当注册邮箱，也不从 `email_password` 取值 |
| `name` | `name` | 账号名称/联系人姓名/公司名 |
| `externalId` | `account_id` | Wix 必填 Account ID，也允许其他 CSV 显式提供外部 ID |

- 只解析以上列；`email_password`、`password`、`pass`、`api_key`、`api_secret`、`api_token`、`address`、`phone` 等其他列不进入资料字段。
- `existingImportAccountsFromRows`、`ExistingImportAccount` 带上当前 `profile`；`ParsedImportRow` 内部携带解析后的 `profile` 与“本行存在的资料列键集合”，`publicImportFile` 在返回前剥离这些内部字段，公开导入预览 schema 不增加字段；CSV 原始预览仍按原列展示与掩码。
- 导入创建/正常更新：只写入本行存在的资料列（存在但为空写 `null`；列不存在则保留旧值，不覆盖 API 已拉取的资料）。
- 资料变化识别：
  - 凭据、标签、Wix 域名清单与既有 live 账号一致，且本行存在的资料列都与本地值一致 → 保持 `unchanged`。
  - 只有本行存在的资料列不同 → 保持 `update`，内部标记 `profileOnly`，`message` 说明“仅账号资料变化，保存后只更新资料并保留连接状态、同步时间与错误记录”。
  - `profileOnly` 行应用时只更新四个资料列对应的本行存在列与 `updatedAt`，不重新加密/替换凭据，不重置 `status`、`lastCheckedAt`、`lastErrorCode`、`lastErrorMessage`、`lastErrorAt`、`lastListSyncAt`、标签或域名清单；逐行保存、导入全部、导入所选与统一应用走同一路径。
  - 凭据或标签变化、改名识别、常规 `update` 与 `create` 仍按既有规则处理，同时写入本行存在资料列。
- 升级后首次打开“账号配置”：既有账号的 `loginName`（以及 CSV 中已有的 `email`/`name`/`account_id`）与本地 `null` 不同，相关行显示为 `update`（仅资料变化）；应用一次后资料落库且状态不变，再次读取恢复 `unchanged`。SPEC-0033 起，默认开启的 `accounts.prefillMissingProfileFromConfig` 会在打开账号页或导出前自动尝试从配置 CSV 补全仍为 `null` 的字段并记来源 `config`；手动“账号配置”应用仍可覆盖资料值。

### 注册商 API 资料刷新

适配器接口新增可选能力：

```ts
export interface ProviderAccountProfile {
  email?: string | null;
  name?: string | null;
  externalId?: string | null;
}

interface ProviderAdapter {
  fetchAccountProfile?(ctx: ProviderContext): Promise<ProviderAccountProfile>;
}
```

| 注册商 | 请求 | 字段映射（白名单） | 明确排除 |
| --- | --- | --- | --- |
| OpenProvider | `GET /resellers?with_settings=true`（复用 `openProviderRequest` 认证、基础地址、超时与错误映射） | `id` → `externalId`（字符串）；`email` → `email`；`name.full_name`，否则 `first_name` + `last_name`，否则 `company_name` → `name` | 地址、电话、locale、状态、创建时间、余额、settings、其他字段 |
| Ultahost | `GET ?action=get_profile`（复用 `ultahostRequest`、代理、Cloudflare 与错误映射） | `data.email` → `email`；`firstname` + `lastname`，否则 `companyname` → `name` | `id`、`uuid`、地址、城市、邮编、国家、电话、`tax_id`、币种、`credit`、账户状态、语言、时间、认证方式；不写入 `externalId` |
| Spaceship / Hostinger / NameSilo / Wix | 无 | — | 不新增请求 |
| Mock | 无 | — | 资料保持 `null` |

- API 刷新只更新其支持的键；解析结果为空/缺失的键不覆盖本地已有值（例如 UI 保留 CSV 回退值）。`loginName` 始终由 CSV 提供，API 不改写。
- 若 CSV 同时为 OpenProvider/Ultahost 提供同名字段，最近一次成功的 CSV 导入会写入该值，下一次成功的 API 刷新再以非空 API 值覆盖；实际 `openprovider.csv`、`ultahost.csv` 无 `email`/`name` 列，CSV 重读不会清空 API 值。
- OpenProvider 账单摘要接口 `getBillingSummary` 与响应 `OpenproviderBillingSummary` 保持不变，仍只返回余额/预留余额/币种/时间，不返回或序列化姓名/邮箱；既有测试“摘要 JSON 不含 reseller 邮箱”继续成立。资料由适配器单独刷新并只写入 SQLite 资料列。
- 不新增独立资料 API 端点；`GET /api/v1/accounts` 已返回最新资料。

### 刷新触发、失败与合并

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant UI as 账号页
    participant API as Fastify API
    participant P as ProviderAdapter
    participant REG as 注册商只读 API
    participant DB as SQLite

    rect rgb(240, 248, 255)
    note over U,DB: 连接测试成功时顺带刷新资料
    U->>UI: 点击行内“测试连接”
    UI->>API: POST /api/v1/accounts/:id/test
    API->>P: testConnection(ctx)
    P->>REG: 既有连接测试只读请求
    alt 连接测试失败
        API->>DB: 更新 status=error、lastCheckedAt、错误字段
        API-->>UI: 返回失败结果（不请求资料）
    else 连接测试成功
        API->>P: fetchAccountProfile?(ctx)
        alt 资料成功
            P->>REG: GET 资料端点（OpenProvider /resellers 或 Ultahost get_profile）
            REG-->>P: 白名单字段
            P-->>API: { email?, name?, externalId? }
            API->>DB: 更新状态为 connected 并合并非空资料列（保留 loginName）
        else 资料失败
            P-->>API: 抛出错误（认证/限流/畸形/网络）
            API->>API: 忽略失败，仅记录不含资料/凭据的安全日志
            API->>DB: 仍更新状态为 connected，保留旧资料
        end
        API-->>UI: 返回连接测试结果
    end
    end

    rect rgb(245, 255, 245)
    note over U,DB: 同步成功时顺带刷新资料
    U->>API: 同步任务/单账号同步
    API->>P: listDomains(ctx)
    P->>REG: 既有域名同步请求
    REG-->>P: 域名数据
    P-->>API: 域名集合
    API->>DB: 事务写入域名、移除陈旧记录
    alt 同步成功且适配器支持资料
        API->>P: fetchAccountProfile?(ctx)
        alt 资料成功
            P->>REG: 只读资料请求
            REG-->>P: 白名单字段
            P-->>API: { email?, name?, externalId? }
            API->>DB: 与 connected 状态同次更新合并非空资料列
        else 资料失败
            P-->>API: 错误
            API->>API: 忽略，可发安全警告事件/日志（不含值）
            API->>DB: 仍按域名同步成功更新为 connected，保留旧资料
        end
    else 同步失败或取消
        API->>DB: 按既有逻辑更新失败状态或保持取消语义；不请求资料
    end
    end
```

- 资料刷新是只读辅助步骤：连接测试或域名同步的主结果成功时，资料请求失败不改变账号 `connected` 状态，不写入 `lastError*`，不使接口返回失败；主操作失败或取消时不请求资料。
- 资料请求不增加自动重试；沿用 OpenProvider 遇 401 清缓存重登一次与 Ultahost 网络/Cloudflare/限流映射。直接重定向其他请求的代理配置不受影响。
- 服务端日志与同步事件只记录账号 ID、注册商、错误码与耗时等安全字段，不记录资料值或响应正文；同步事件可写“账号资料刷新失败，保留已有资料。”
- 连接测试每次成功增加 1 次只读资料请求；域名同步每次成功增加 1 次只读资料请求（均仅在适配器实现该能力时）。

## 账号列表界面

### 复用与参考实现清单

| 复用项 | 参考实现 | 本次用法与差异 |
| --- | --- | --- |
| 账号主表与列宽/顺序/填充列 | [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`table-prefs.ts`](../../apps/web/src/lib/table-prefs.ts) 的 `ACCOUNT_TABLE_COLUMNS` | 在现有账号表追加四个可选资料列，沿用 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useAccountTablePrefs`、`useColumnOrderDrag`、`tableMinWidth`、`.toolbar` 与分页/横向滚动条；不新增表格组件、私有表格类或一次性列宽逻辑 |
| 显示选项与排序/筛选 | [`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx)、`useAccountTablePrefs` | 四个新列自动出现在“显示列 / 列顺序 / 列宽”页签；支持显隐、拖动列头排序、方向键调宽与持久化；不新增显示选项控件或筛选字段 |
| 单元格模板 | 现有账号表 `.account-name-copy`、`ProviderBadge`、`AccountStatusBadge`、`.truncate`/`.mono` | 新资料列使用普通 `<td className="truncate">`（ID 值可加 `mono`）并保留完整 `title`；空值显示 `—`；超长文本在内容盒内省略，不新增私有单元格样式 |
| 导出按钮 | [`SplitButton.tsx`](../../apps/web/src/components/SplitButton.tsx)、域名页导出 Split Button | 账号工具栏新增“导出账号 XLSX”主按钮 + 箭头菜单（XLSX/CSV）；复用既有按钮样式、菜单键盘行为与焦点管理，不新增菜单组件 |
| 导出文件生成 | [`domain-export.ts`](../../apps/server/src/export/domain-export.ts)、[`xlsx.ts`](../../apps/server/src/export/xlsx.ts)、[`routes/export.ts`](../../apps/server/src/routes/export.ts) | 新增账号导出渲染器与路由，沿用 CSV UTF-8 BOM、XLSX 冻结表头/自动筛选/列宽与 `Content-Disposition` 机制；不另写 XLSX 库 |
| 弹窗子表 | [`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `ImportRawTable`/`RemovedAccountsTable` | 不改弹窗表格结构；CSV 原始列预览保持不变，只更新资料解析与仅资料更新的提示文案 |

### 列配置

| key | 表头 | 默认宽度 | 最小 | 最大 | 默认显示 | 可排序 | 说明 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `loginName` | 登录名 | 160 | 140 | 260 | 是 | 是 | CSV 登录标识；长值省略并保留 `title` |
| `email` | 注册邮箱 | 220 | 184 | 320 | 是 | 是 | CSV 显式邮箱或 API 资料邮箱 |
| `name` | 账号名称 | 152 | 128 | 260 | 是 | 是 | 姓名/公司名 |
| `externalId` | 外部 ID | 140 | 120 | 260 | 是 | 是 | OpenProvider Reseller ID、Wix Account ID 等 |

- 宽度最终值按 `headerFitWidth(label)` 与表头/把手安全区核对后固定到 `ACCOUNT_TABLE_COLUMNS`（`headerFitWidth` 分别约 74/88/88/77px，默认与最小值均大于表头需求）；默认宽度不小于表头完整显示所需宽度，最小宽度仍保证表头文案与列宽把手不重叠。实际入口 DOM 量测（1280/1440/1700）记录：四列默认渲染宽度与存储宽度一致（160/220/152/140px），最小/最大夹取 140/260px 生效，表头文案与列宽把手重叠为 0、文案不溢出；验收见 SPEC-0032 E4/E5。
- 默认列顺序：`account`、`loginName`、`email`、`name`、`externalId`、`provider`、`status`、`domainCount`、`lastSync`、`skipSync`。已有本地持久化偏好的用户：新列追加在已保存的 `columnOrder` 末尾（`loadColumnOrder` 既有迁移逻辑），宽度/显隐按默认值补齐；不重置旧列宽、旧顺序或旧显隐。
- 四个新列属于 `ACCOUNT_OPTIONAL_COLUMNS`，存储键仍为 `domain-dashboard.account-table-prefs.v1`，按列 key 持久化。
- 排序：排序键 `sort` 使用列 key，`compareAccountField` 对四个资料字段按 `localeCompare("zh-CN", { numeric: true, sensitivity: "base" })` 降级为空字符串比较；空值仍显示 `—`。默认排序保持 `provider asc`。
- 搜索：`filterAccounts` 的关键词匹配扩展 `profile.loginName`、`profile.email`、`profile.name`、`profile.externalId`，与现有 label/ID/注册商匹配 OR 组合；筛选面板不新增字段。
- 行渲染：资料列使用 AccountSummary.profile 值；空值 `—`；长文本单行省略且 `title` 提供完整值；不把完整表数据复制到按钮或多余元素中。
- 工具栏新增导出 Split Button，位于计数文字之前；`filteredAccounts.length === 0` 或导出请求进行中时禁用并保留原因文案（`title`/可访问说明），不新增布局容器或 CSS 表格变体。

## 导出设计

### 域名导出新增账号资料列

- 域名 CSV/XLSX 导出在 `account`（账号标签）之后插入 4 个文本列，顺序固定，共 30 列：

| 序号 | 列头 | 来源 | 空值 |
| --- | --- | --- | --- |
| 1–4 | `name`、`unicode_name`、`provider`、`account` | 保持不变 | 不变 |
| 5 | `account_login` | `AccountProfile.loginName` | 空字段/空单元格 |
| 6 | `account_email` | `AccountProfile.email` | 空字段/空单元格 |
| 7 | `account_name` | `AccountProfile.name` | 空字段/空单元格 |
| 8 | `account_external_id` | `AccountProfile.externalId` | 空字段/空单元格 |
| 9–30 | 原 `account_blocked` 至 `exported_at`（22 列） | 顺序与值口径保持不变 | 不变 |

- `DomainExportRecord` 增加账号资料快照（`accountProfile`）；域名导出专用查询（`listAllDomainsForExport`、`listDomainsByIdsForExport`）在 `providerAccounts` 联表结果中读取四个资料列并填入，不修改 `DomainSummary` 或普通域名列表接口。
- CSV 与 XLSX 列集合/顺序/值一致；空资料写空字段/空单元格，不写 `null` 或 `—`；XLSX `autoFilter` 范围更新为 30 列（`A1:AD{最后一行}`，空结果 `A1:AD1`）。
- 既有 26 列的列值口径、日期/布尔/数值类型、派生列与同一 `exported_at` 快照规则不变；列位置因中间插入 4 列整体后移，属于已确认的导出契约变化。

### 账号列表导出

#### 接口

| 方法与路径 | 用途 | 查询参数 |
| --- | --- | --- |
| `GET /api/v1/export/accounts.xlsx` | 导出当前筛选/排序的全部账号 XLSX（默认入口） | `q`、`provider`、`kind`、`status`、`sync`、`sort`、`order` |
| `GET /api/v1/export/accounts.csv` | 导出当前筛选/排序的全部账号 CSV | 同上 |

- 查询参数与账号页当前 URL 过滤/排序语义一致：`q` 关键词、`provider`、`kind`（live/mock）、`status`（账号展示状态值含 `attention`）、`sync`（参与/手动跳过/认证失败阻断/近期已同步）、`sort`（`ACCOUNT_TABLE_COLUMNS` 任一列 key，默认 `provider`）、`order`（`asc`/`desc`，默认 `asc`）。省略或空值表示不筛选；非法枚举/排序返回 `400 VALIDATION_ERROR`。
- 服务端复用账号列表的筛选/排序纯函数（下沉到共享包，账号页与导出路由共用），读取当前 `sync.skipFreshMinutes` 设置与请求时刻计算“近期已同步”；不在前端临时拼装 CSV，也不受当前页 `page`/`pageSize`、已选账号或表格列显隐影响。
- 响应：`Content-Type` 与域名导出一致；`Content-Disposition: attachment; filename="domain-dashboard_accounts_YYYY-MM-DD_HHmm.xlsx|.csv"`（沿用本地时间戳规则）；`Cache-Control: no-store`。空结果仍返回仅含表头的文件与 `200`。
- 新增共享 `accountExportQuerySchema`；路由注册在 `routes/export.ts`，OpenAPI 由现有生成流程更新。

#### 列与单元格

| 序号 | 列头 | 来源/类型 | 说明 |
| --- | --- | --- | --- |
| 1 | `id` | 文本 | 本地账号 UUID |
| 2 | `account` | 文本 | 账号标签 `label` |
| 3 | `login_name` | 文本/空 | `profile.loginName` |
| 4 | `email` | 文本/空 | `profile.email` |
| 5 | `name` | 文本/空 | `profile.name` |
| 6 | `external_id` | 文本/空 | `profile.externalId` |
| 7 | `provider` | 文本 | ProviderId |
| 8 | `kind` | 文本 | live/mock |
| 9 | `status` | 文本 | connected/error/unknown |
| 10 | `account_blocked` | 布尔 | `status === "error" && lastErrorCode === "PROVIDER_AUTH"` |
| 11 | `sync_paused` | 布尔 | `syncPaused` |
| 12 | `domain_count` | 数值 | 本地域名缓存数 |
| 13 | `last_checked_at` | 文本/空 | ISO 8601 UTC |
| 14 | `last_list_sync_at` | 文本/空 | ISO 8601 UTC |
| 15 | `last_error_code` | 文本/空 | 仅错误码，不导出错误自由文本 |
| 16 | `exported_at` | 文本 | 同一次导出共用的 ISO 8601 UTC 时间 |

- CSV：UTF-8 BOM，字段按 RFC 4180 转义，布尔 `true/false`，空值空字段，数值十进制文本。
- XLSX：工作表名 `accounts`；`account_blocked`、`sync_paused` 为布尔单元格，`domain_count` 为数值单元格，其余为文本或空单元格；沿用生成器加粗冻结表头、自动筛选 `A1:P{最后一行}`（空结果 `A1:P1`）与列宽计算；不写公式。
- 导出范围包含 Mock 账号与认证失败账号；Mock 资料列与空时间/错误码按空值输出。同一筛选/排序条件下导出数量与账号页 `filteredAccounts.length` 一致（忽略分页）。

#### 账号页导出交互

- 工具栏计数前新增共享 `SplitButton`：主按钮图标 `fileDown`，文案“导出账号 XLSX”，点击调用 `GET /export/accounts.xlsx` 下载；箭头按钮 `aria-label="选择导出账号格式"`，菜单提供“导出账号 XLSX（Excel 工作簿，默认）”与“导出账号 CSV（UTF-8 BOM）”两项，显示当前筛选账号数量说明。
- 请求携带当前 `filters.q/provider/kind/status/sync/sort/order`（不含 `page`/`pageSize`）；导出中主按钮和箭头禁用并防重复提交，失败用既有 toast 显示可读错误，成功后关闭菜单并 toast 显示文件名与导出账号数。
- 当前筛选结果为 0 时按钮禁用并给出原因（`title`/可访问说明），不发起请求；键盘与焦点行为复用 `SplitButton` 既有实现（主按钮与箭头分别可聚焦、菜单方向键/Home/End/Enter/Space/Esc/外部点击）。
- 不提供已选账号导出；需要按筛选导出时先使用现有搜索/筛选/排序。

## 安全与隐私

- 仅落库四个白名单字段：`loginName`、`email`、`name`、`externalId`。地址、电话、税号、`email_password`、`password`、`userid`、`orderid`、`subscriptionid`、`uuid`、`credit`、`notes` 等不解析、不入库、不写日志、不返回、不导出。
- 凭据仍仅以 AES-256-GCM 密文保存；资料列是明文可读元数据，账号导出与域名导出会包含邮箱/名称，下载文件由用户自行保管。导出响应加 `Cache-Control: no-store`；新增资料不进入 OpenAPI 示例中的凭据字段。
- 请求日志与错误只记录账号 ID、注册商、错误码与耗时；不记录资料值、注册商响应正文、凭据、代理 URL 或 Cookie。
- 资料解析在服务端完成；前端不直接请求注册商 API。导出不含 `lastErrorMessage` 自由文本，只含结构化错误码。

## 失败与回滚

- 资料刷新失败不改变连接测试/域名同步主结果；账号保持原状态与已保存资料，服务端/同步事件只留安全告警。修复网络、限流或凭据后再次测试/同步即可补全。
- CSV 解析与“仅资料更新”不修改凭据与连接状态；校验失败或文件变化不应用资料。CSV 行保存失败仍按既有回滚机制恢复原文件，回滚日志不含资料/凭据。
- `pnpm openapi:generate` 更新快照；`pnpm check` 会拦截契约漂移与错误码缺失。
- 回滚：新迁移只增加可空列，回退代码后旧版本忽略这些列，数据库与其他功能保持可用；恢复旧版导出列后新下载文件回到旧列集合。已保存资料列保留在库中，重新部署新版本可继续使用，不自动删除。
- 导出新增账号导出接口为增量端点，旧调用方不受影响；域名导出列插入会使按固定列序解析的旧外部脚本后移，若需回退只需还原导出渲染器与测试。

## 验收与参考复用清单

- 实现前按 [AGENTS.md](../../AGENTS.md) 的界面/表格门禁与 `admin-console-design`、`frontend-design`、`frontend-table-design` 执行；本设计的参考实现与复用清单见上文“账号列表界面—复用与参考实现清单”。
- 必须实际量测账号表（1280、1440、1700 及更宽视口，默认与最小列宽）：四个新列默认/持久化宽度与 `<th>` 渲染宽度一致；表头文案与列宽把手重叠为 0；长邮箱/名称/ID/中文省略并保留完整 `title`；所有表体子元素不越界；方向键/拖拽/恢复/刷新持久化只改目标列；到 min/max 与 Enter/双击恢复默认生效；隐藏列后表格仍由填充列吸收；粘性选择/操作列背景不透明；窄屏卡片与横向滚动条无回归。
- 数据与导出验收：CSV 导入/保存写入资料且不泄凭据/密码/地址/电话；仅资料更新保留状态/错误/同步时间；OpenProvider/Ultahost fixture 验证资料请求成功、失败非致命、响应白名单与日志脱敏；账号导出 CSV/XLSX 列、类型、排序筛选、空结果、无凭据泄漏与快照一致；域名导出 30 列、空值与 XLSX `autoFilter` 正确；实际入口加载最新构建完成页面走查与下载核对，控制台/服务端日志无异常。
- 测试与命令：`pnpm check`、`pnpm build`（含首屏预算）、`pnpm openapi:generate` 后快照校验；证据与逐项结果记录在 SPEC-0032 RTM。
