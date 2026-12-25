# 账号资料配置预填充与来源标记设计

- 状态：Accepted（2026-12-23 用户确认按规格实现并验收通过；自动化门禁、实际入口 31/31 项走查完成）
- 日期：2026-12-23
- 关联：[SPEC-0033：账号资料配置预填充与来源标记](../specs/0033-account-profile-config-prefill.md)、[账号资料字段与账号列表/导出设计](account-profile-and-export.md)、[账号目录导入与批量同步](account-directory-import.md)、[设置页面与全量刷新跳过阈值设计](settings-page.md)、[注册商 API 接入状态与限制](../provider-api-notes.md)、[前端表格设计与开发规范](frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与已确认范围

- NameSilo、Spaceship、Hostinger、Wix 的公开 API 无账号资料端点；现有 `AccountProfile` 资料只来自配置 CSV 白名单列（`loginName` 取 `account`/`username`/`user`/`login`/`email` 首个匹配，`email` 取显式 `email`，`name` 取 `name`，`externalId` 取 `account_id`）或 OpenProvider/Ultahost/Dynadot 成功测试/同步后的只读 API 刷新（Dynadot 取 `account_contact.email/name`，保留 `loginName`）。
- 现有资料只有四个值列，无法区分来自配置 CSV 还是 API；读取账号页或导出前也不会主动从配置补全缺失字段。
- 用户已确认：
  - 在“设置 → 账号配置”提供开关，默认开启，用户可关闭。
  - 打开账号页、读取账号列表、账号导出与域名导出前，若开关开启，按配置目录 CSV 补全仍缺失（`null`）的资料字段并落库。
  - 账号表按字段区分来源：来自配置 CSV（含自动预填充与 CSV 导入）的字段用浅色字体显示；API 刷新写入的字段正常显示；API 成功覆盖预填充后恢复正常色。
  - 导出文件不增加来源标记或样式，仍输出字段值。

## 目标与非目标

### 目标

- 账号资料在未执行连接测试/同步前即可从配置目录 CSV 预填充，减少 NameSilo/Spaceship/Hostinger/Wix 等无资料 API 的账号显示 `—`。
- 记录每个资料字段的来源（配置或 API），在账号表中以浅色字体提示预填充/配置来源，避免用户误以为是 API 返回资料。
- 开关关闭后停止自动读取配置补全；已落库资料保持，不自动清除。
- 预填充只写账号资料四列及其来源，不影响凭据、账号状态、同步时间、错误记录或域名清单。

### 非目标

- 不新增或扩展注册商资料 API；不为 Spaceship/Hostinger/NameSilo/Wix 发资料请求。
- 不监听配置目录、不自动执行账号/凭据导入或配置同步；预填充只处理缺失的资料四列。
- 不覆盖已存在的非空资料字段（无论来源为 API、CSV 导入或历史值）。
- 不新增账号资料编辑表单、手动“预填充”按钮或独立资料弹窗。
- 不在导出文件增加来源列或字体样式；不改变账号导出 16 列与域名导出 30 列契约。
- 不修改 CSV 文件；不因配置目录不可用、CSV 损坏或字段空白而让账号列表/导出接口失败。

## 数据模型与契约

### 资料字段来源

- 共享包新增：

```ts
export const accountProfileSourceSchema = z.enum(["config", "api"]);
export const accountProfileSourcesSchema = z.object({
  loginName: accountProfileSourceSchema.nullable(),
  email: accountProfileSourceSchema.nullable(),
  name: accountProfileSourceSchema.nullable(),
  externalId: accountProfileSourceSchema.nullable(),
});
```

- `accountSummarySchema` 增加必填 `profileSources`，四个键始终存在；字段为 `null`（缺失或历史数据）时 UI 按正常色显示，不视为预填充。
- 迁移 `apps/server/drizzle/0010_account_profile_sources.sql` 为 `provider_accounts` 新增四个可空文本列：`login_name_source`、`profile_email_source`、`profile_name_source`、`external_id_source`。仅 `ALTER TABLE ... ADD COLUMN`，不回填、不删除或修改既有数据。已有非空资料保持来源 `NULL`，按正常色展示；新写入统一记录来源。
- 来源不进入 CSV/XLSX 导出行；账号/域名导出值保持不变。

### 来源写入规则

| 操作 | 写入字段 | 来源语义 |
| --- | --- | --- |
| 配置 CSV 导入（新建、常规更新、仅资料更新、行保存、全新导入） | 本行存在的白名单资料列；存在但空白写 `null` | 非空值来源 `config`；清空时来源置 `null`；列不存在保留旧值与旧来源 |
| 配置预填充（本设计） | 仅本地为 `null` 且 CSV 该行有非空白的白名单字段 | 写入值并置来源 `config` |
| OpenProvider / Ultahost API 刷新 | 仅 API 返回的非空字段；保留 `loginName` | 值不同或来源不同时写入，值为 API 返回值且来源置 `api`；即使值与现值相同也把来源更新为 `api`；API 缺失/空白字段保留旧值与旧来源 |
| 历史数据（迁移前已有非空字段） | 不写入 | 来源 `NULL`，正常色展示 |

- 来源置 `null` 的时机还包括本地删除/重置账号（随账号行删除）或以后其他显式清空资料字段的路径；资料清除与来源清除必须同一事务。
- 配置预填充不改 `updatedAt` 以外的任何账号列：保留 `status`、`lastCheckedAt`、`lastErrorCode`、`lastErrorMessage`、`lastErrorAt`、`lastListSyncAt`、标签、凭据密文、域名清单；有字段实际写入时更新 `updatedAt`。

## 配置预填充机制

### 设置项

- 设置键 `accounts.prefillMissingProfileFromConfig`，共享 schema 增加布尔字段，默认值 `true`（缺失或损坏回退 `true`，不回写数据库）。
- `GET /api/v1/settings` 返回 `accounts: { directory, prefillMissingProfileFromConfig }`；`PATCH /api/v1/settings` 接受 `{ accounts: { prefillMissingProfileFromConfig: boolean } }`，与现有设置项共用校验、CSRF 与持久化。
- 设置页“账号配置”分组新增原生复选框“自动从配置文件预填充缺失资料”，默认勾选；复用`domains.ignoreAuthFailedAccounts` 的 `SettingsRow` + `settings-check-control` 参考实现、未保存脏状态与保存/撤销逻辑。搜索关键词加入“预填充 / 配置文件资料 / 来源”。

### 触发入口与读取流程

- 仅在以下读取入口、且设置 `accounts.prefillMissingProfileFromConfig === true` 时尝试预填充：
  - `GET /api/v1/accounts`
  - `GET /api/v1/export/accounts.csv`、`GET /api/v1/export/accounts.xlsx`
  - `GET /api/v1/export/domains.csv`、`GET /api/v1/export/domains.xlsx`、`POST /api/v1/export/domains.csv`、`POST /api/v1/export/domains.xlsx`
- 预填充发生在读取账号/域名数据之前，导出结果包含本次预填充的值；不改变导出列结构。
- 账号没有缺失资料字段（四列均非 `null`）或没有 live 账号时，不读取配置目录。
- 测试连接/域名同步本身不新增配置预填充；OpenProvider/Ultahost/Dynadot 仍只在成功测试/同步后执行既有 API 资料刷新。

```mermaid
sequenceDiagram
  autonumber
  actor U as 用户
  participant UI as 账号页 / 导出客户端
  participant API as Fastify API
  participant SET as settings 表
  participant CSV as 配置目录 *.csv
  participant DB as SQLite provider_accounts

  U->>UI: 打开账号页或点击导出
  UI->>API: GET /accounts 或导出接口
  API->>SET: 读取 accounts.prefillMissingProfileFromConfig
  alt 开关关闭
    API->>DB: 直接读取账号/域名数据
  else 开关开启
    API->>DB: 查询存在 null 资料字段的 live 账号
    alt 无需补全
      API->>DB: 直接读取账号/域名数据
    else 存在缺失字段
      API->>CSV: 读取配置目录并按现有导入规则解析 provider/标签/白名单资料列
      alt 配置读取或解析失败
        API->>API: 忽略预填充并记录不含资料值的安全告警
        API->>DB: 直接读取账号/域名数据
      else 读取成功
        loop 每个缺失字段的 live 账号
          API->>API: 按 provider + 标签匹配 CSV 行，仅取仍为 null 的非空白白名单字段
          API->>DB: 事务写入字段值 + 来源 config + updatedAt（仅实际变化时）
        end
        API->>DB: 读取最新账号/域名数据
      end
    end
  end
  API-->>UI: 账号列表（含 profileSources）或导出文件
```

- 匹配与解析复用现有账号目录导入语义：`*.csv`（UTF-8/UTF-8 BOM）、`provider` 列优先否则文件名、支持 `hostiginer`/`hosting` 别名、标签按 `label`/单行同名账号保留/`account`/生成规则解析；只读取白名单资料列。
- 同一 provider + 标签重复行按导入规则视为冲突，不参与预填充；解析失败的文件跳过，不影响其他有效文件与主响应。
- 配置目录不存在、不可读、无 CSV、文件解析失败属于“尝试失败”，不改变主操作结果、不写 `lastError*`、不回滚已有数据、不输出资料值或凭据。
- 预填充只对 `kind='live'` 账号生效；Mock 账号不读取、不写入。
- 数据库事务按账号或批量原子更新；若并发触发多个读取请求，只写入仍为 `null` 的字段，重复执行幂等。

### 数据来源与展示

- 账号表资料单元格复用现有 `AccountsPage.tsx` 四列渲染与 `.truncate` / `.mono` 模板，不改变表格结构、列配置或列宽协议。
- 当 `account.profileSources[field] === "config"` 时，资料单元格文本使用语义弱化色（`--c-text-3`，满足正文对比度要求），并保留完整值 `title` 与来源提示（如 `title` 含“来自配置文件预填充”或等价可访问说明，不只用颜色表达）。
- 当来源为 `"api"` 或 `null`（历史值/缺失）时维持正常正文色；缺失值继续显示 `—`。
- API 刷新成功写入后 `profileSources[field]` 变为 `"api"`，该字段恢复为正常色；`loginName` 若仅来自配置则继续为 `config` 浅色。

## 失败与回退

- 设置读取失败或配置读取失败按“未预填充”降级处理，列表与导出仍返回本地已有数据。
- 关闭开关立即停止触发配置读取；已预填充或已导入的资料保留，不会被清空；重新开启后下一次读取仅补仍缺失的字段。
- 回滚代码后新增来源列与设置键保留；旧代码忽略它们，资料值仍可读取。需要恢复旧展示时前端忽略 `profileSources` 即可。
- 不需要数据迁移回填；历史值来源为 `NULL`，可从 CSV 重新导入或等待 API 刷新更新来源。

## 验证要点

- 共享包：设置 schema 默认值/校验，`profileSources` schema 与所有 four keys 必填校验。
- 服务端：迁移列与仓库映射；配置预填充开关开启/关闭、只补缺失、来源 `config`、匹配 provider+标签、忽略 Mock/敏感列/空白值、目录或 CSV 失败降级、并发幂等、保留凭据/状态/同步时间/域名清单；账号列表与两类导出入口触发预填充；CSV 导入与 API 刷新来源转换及 API 同值刷新来源为 `api`；OpenAPI 快照更新。
- 前端：设置页复选框默认/修改/保存/撤销；账号表 `config` 来源浅色与来源提示、`api`/`null` 正常色；现有表格几何、列宽与导出检查不回归。
- 实际入口：保持原运行模式重启加载新构建，在 `http://127.0.0.1:8765/` 验证设置开关、账号页预填充与浅色显示、导出包含预填充值、关闭开关不再触发且数据保留、控制台与服务端日志无异常。
