# 账号目录导入与批量同步

- 状态：Accepted，2026-12-14 已实现并在实际入口验证
- 关联：[OpenProvider 真实接入](openprovider-live.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[API 契约](api-contract.md)

## 目标

把账号凭据从单文件 Spaceship CSV 升级为按注册商分文件的目录导入，并增加一次性拉取全部账号最新数据的入口：

- 默认读取 `~/Desktop/deploy_configs/domain_accounts` 下的 `*.csv`。
- 每个文件可代表一个注册商；也允许用 `provider` 列在一个文件里混合多家。
- 支持 Spaceship、Hostinger、OpenProvider；按列名映射各自的凭据。
- 同名 live 账号更新凭据并立即同步，保留账号 ID 和域名关联。
- 账号页提供“同步全部”，由服务端同步任务批量拉取并显示进度。

## 非目标

- 不监听目录变化、不自动导入；必须手动打开导入弹窗。
- 不接受前端传入任意文件路径；只读取配置目录下的文件。
- 不导出、不回传明文凭据。
- 不自动执行 NS 变更；导入后的账号默认 `read_write`，需要只读时在 CSV 的 `mode` 列写 `read_only`。
- 不把 CSV 文件提交到仓库。

## 目录与文件识别

| 项目 | 规则 |
|---|---|
| 默认目录 | `~/Desktop/deploy_configs/domain_accounts` |
| 覆盖变量 | `DD_ACCOUNTS_DIR` |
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
| Spaceship | `account`、`api_key`、`api_secret` | `account` 是账号标签；`email`、`password` 等附加列忽略 |
| Hostinger | `account` 或 `label`、`api_token` | `api_token` 也接受 `token`/`access_token`；`password` 是登录密码，不用于 API |
| OpenProvider | `account`、`password`，可选 `endpoint` | `account` 是登录邮箱/用户名；也接受 `username`/`email`；`endpoint` 只允许 `api.openprovider.eu` 或 `api.sandbox.openprovider.nl` |

- OpenProvider 也接受 `api_token`/`token` 列；如果同时有 `password`，优先用户名/密码。
- `mode` 接受 `read_only` / `read_write`；OpenProvider 同样支持两种模式，未显式指定时新账号默认 `read_write`。
- 现有文件无需改表头：
  - `hostiginer.csv` 的 `account,password,api_token` 映射为 Hostinger 账号 + API Token。
  - `openprovider.csv` 的 `account,password,endpoint` 映射为 OpenProvider 用户名/密码，`endpoint` 归一为 `https://<host>/v1`。
  - `spaceship.csv` 的 `account,api_key,api_secret` 及附加列按 Spaceship 处理。

## 标签与同名账号

标签按以下顺序解析：

- CSV 的 `label` 列。
- 文件内该注册商只有一行，且数据库里该注册商只有一个 live 账号时，沿用现有账号标签（用于把当前 OpenProvider token 账号直接换成用户名/密码）。
- 否则使用 `account`/`username`/`email`。
- 仍为空时使用 `<注册商> 账号 N`。

动作判定：

| 情况 | 动作 |
|---|---|
| 同名 live 账号、同 provider | `update`：校验新凭据 → 更新密文/mode → 同步域名 |
| 同名 live 账号、不同 provider | `conflict`：不覆盖 |
| 同名 Mock 账号 | `conflict`：不覆盖 |
| 无同名账号 | `create`：创建 live 可写账号并同步 |
| 缺少凭据或 endpoint 非法 | `missing`：不可导入 |
| 同一批导入中标签重复 | 后出现的行为 `conflict` |

导入只更新 live 账号；Mock 账号保留在本地，不会被真实凭据覆盖。

## 导入流程

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant W as 账号页
    participant S as Server
    participant DIR as domain_accounts/*.csv
    participant API as 注册商 API
    participant DB as SQLite

    U->>W: 打开“从配置文件导入”
    W->>S: GET /import/accounts
    S->>DIR: 读取文件、表头、行
    S->>DB: 读取现有账号标签/注册商/mode
    S-->>W: 文件/行 + create/update/conflict/missing
    U->>W: 勾选 OpenProvider 行并测试
    W->>S: POST /import/accounts/test
    S->>API: 登录/列表校验凭据
    API-->>S: 21 个域名
    S-->>W: 连接正常
    U->>W: 导入所选
    W->>S: POST /import/accounts/apply
    alt 同名 live 账号
        S->>API: 校验新凭据
        S->>DB: 更新 AES-256-GCM 密文、mode、状态
    else 新建
        S->>DB: 创建 live 账号
    end
    S->>API: 同步全部域名
    S->>DB: upsert 域名、删除陈旧记录
    S-->>W: account + 域名数 + syncError
```

## 同步全部

账号页的“全量刷新/同步”（以及概览页“全量刷新”）已升级为服务端同步任务（`POST /api/v1/sync-runs`，provider lane 独立队列、真实进度与明细、取消、失败重试与离开恢复；全量刷新支持新鲜度阈值、账号级跳过与认证失败自动阻断），实现细节见 [账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)。创建/更新同名账号时的首次同步仍在导入请求内执行，仍复用各账号的适配器与错误处理；它不受全量刷新跳过规则影响。

## 安全

- 目录在仓库外，CSV 是明文凭据；提醒用户限制文件权限，不提交到 Git。
- 导入列表、测试和结果只返回标签、行号、动作、是否有凭据；密码/Token 不进入前端响应。
- 服务端日志只记录文件、行、账号 ID、动作和同步结果，不记录凭据。
- 凭据用 AES-256-GCM 保存，依赖 `data/master.key`。
- OpenProvider endpoint 只允许官方生产/沙箱主机，避免把凭据发往任意地址。
- 文件哈希绑定列表与导入请求；文件在预览后被修改时返回 `CONFIG_CHANGED`，不导入旧行。

## 验证

- 解析器测试：OpenProvider 用户名/密码、Hostinger 拼写别名 + `api_token`、Spaceship 附加列、创建/更新/冲突/缺少凭据、endpoint 校验、路径穿越、文件变更。
- 真实目录：3 个文件、15 行，全部识别为更新；OpenProvider 行测试连接成功。
- 真实导入：OpenProvider 账号从 API Token 切换为用户名/密码，保留账号 ID，同步 21 个域名。
- 账号同步任务：服务端集成测试与真实入口走查见 [账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)。
- `pnpm check` 通过。

## 已知限制

- 单文件单账号且同注册商只有一个 live 账号时，标签会沿用现有账号；多账号场景应在 CSV 增加 `label` 列，避免歧义。
- 不监听文件变化；编辑 CSV 后需要重新打开导入弹窗。
- OpenProvider 支持可写与只读模式；导入不会自动执行 NS 变更。
- 手动编辑账号表单不会提交 OpenProvider `endpoint`；生产环境会回退默认 `https://api.openprovider.eu/v1`。沙箱账号要改凭据时，建议重新导入 CSV，后续再考虑把 endpoint 暴露到表单。
- CSV 里的明文凭据由用户自行保管；应用只负责读取和加密入库。
- 同步任务只保存在服务端内存，服务重启后丢弃未完成任务；不提供独立同步任务中心、历史任务页或定时同步。
