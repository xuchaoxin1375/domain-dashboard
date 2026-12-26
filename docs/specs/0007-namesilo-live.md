## SPEC-0007：NameSilo 真实接入

- 状态：Implemented（2026-12-17 已实现并验证；NS 写入仅 fixture 验证，未对真实域名执行）
- 日期：2026-12-17
- 关联：[设计说明（兼任机制图）](../design/namesilo-live.md)、[API 契约](../design/api-contract.md)、[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[账号目录导入与批量同步](../design/account-directory-import.md)

### 目标与用户结果

- 目标：把 NameSilo 接入现有真实注册商框架，让账号页可以测试/保存 NameSilo API Key、从 `namesilo.csv` 导入账号、同步全部域名并补全状态、到期、NS、锁定、隐私与自动续费，同时支持 NS 变更与写入后回读。
- 用户/角色：在本地控制台维护多家注册商域名的单用户管理员。
- 成功结果：账号页出现可用的 NameSilo 选项与徽标；`namesilo.csv` 能被导入并只使用 `api_key`；同步后域名列表/概览/详情/导出使用真实 NameSilo 数据；可写账号的域名可通过现有 NS 抽屉或批量向导提交 `changeNameServers`，结果逐域名可见并回读。

### 范围

- 包含：
  - 共享 provider 元数据：`PROVIDERS`、标签/短字、可用性、live 集成、凭证类型、自动续费已知、能力矩阵。
  - 服务端 NameSilo 适配器：`listDomains`、`getDomainInfo`、`changeNameServers`、错误映射、节流与回读。
  - 同步任务 NameSilo lane 并发 1；现有同步面板、账号状态、错误与重试逻辑复用。
  - 账号目录导入识别 `namesilo` 文件名/`provider` 列，CSV 列 `account,password,api_key`，只导入 `api_key`。
  - 账号页注册商选项、徽标色、列表说明与“API Key”字段文案；复用现有账号表与表格原语，不新增表格结构。
  - 导出 `registration_date` 使用 NameSilo 注册日期；`auto_renew` 使用真实值。
  - 单元/集成测试、文档、实际入口只读验证与日志检查。
- 不包含：
  - 注册、续费、转移、删除、WHOIS 联系人、DNS 记录、域名转发、DNSSEC 管理。
  - 对真实域名执行 NS 写入；本轮只用 fixture 验证写入路径。
  - 数据库迁移、定时同步、后台任务中心、断点续跑。
  - 改动现有账号表、域名表、同步范围弹窗的表格结构与列宽协议。

### 约束与正确结果依据

- 数据不变量：
  - NameSilo 使用单个 API Key：`apiKey` 存 key，`apiSecret` 为空字符串；`account`/`password` 不进入凭据。
  - 自动化调用使用 `https://www.namesilo.com/apibatch`，所有请求 `GET`，统一带 `version=1&type=json&key=...`。
  - 成功业务码为 `300`；业务错误可能伴随 HTTP 200/401，必须先解析 `reply.code`。
  - 同步必须同时拉取列表与逐域名详情；列表-only 域名只能作为详情失败的降级结果，并标记 `flags.detailMissing` 与 `syncError`。
  - 认证、限流、服务不可用错误必须终止同步，不能降级为列表-only 后仍标记账号成功。
  - NS 写入成功后必须回读；回读失败不得显示成功。
  - API Key 不得出现在前端响应、导出、日志或错误消息中。
- 错误与恢复：
  - `PROVIDER_AUTH`：账号状态置为 `error`，全量刷新可按现有规则自动跳过；更新 key 后可重试。
  - `PROVIDER_RATE_LIMITED`：记录失败事件，不自动重试；等待后由用户手动重试。
  - 详情级 `DOMAIN_NOT_FOUND` 或可容忍的域名级错误：保留列表字段，继续其他域名。
  - 同步失败不删除旧域名缓存；账号可编辑/移除。
- 正确结果依据：NameSilo 官方 API Reference（请求格式、`listDomains`、`getDomainInfo`、`changeNameServers`、响应码）、NameSilo 官方 API Automated Batch Processing 政策、官方 WHMCS 模块的状态列表，以及 2026-12-17 本机只读实测（余额、列表、详情、无效 key 401/110）。

### 验收条件

- AC-01 [MUST]：Given 打开账号页新增/编辑弹窗，When 选择 NameSilo，Then 注册商选项显示“NameSilo（真实 API）”，凭据字段显示“API Key”且不要求 API Secret；保存 live 账号前必须测试连接成功；账号表显示 NameSilo 徽标与标签。
- AC-02 [MUST]：Given 提供有效 NameSilo API Key，When 测试连接，Then 调用 `listDomains?pageSize=1&page=1` 并返回成功与账号域名总数；Given key 无效（HTTP 401 + `reply.code=110`），Then 返回可读的认证失败信息且不回显 key。
- AC-03 [MUST]：Given 账号下有多个域名，When 同步账号，Then 先分页拉取 `listDomains`（`pageSize=1000`），再逐域名调用 `getDomainInfo` 补全状态、到期、NS、锁定、隐私与自动续费；请求按默认 1000ms 间隔节流；详情失败保留列表字段并写 `syncError`/`flags.detailMissing`，认证/限流/服务错误终止同步。
- AC-04 [MUST]：Given `getDomainInfo` 返回 `Active`、`Expired (grace period)`、`Expired (restore period)`、`Expired (pending delete)`、`Pending Outbound Transfer`、`Suspended (...)`、`Inactive` 或 `External Domain`，When 映射状态，Then 分别得到 `active/expiring/expired`、`grace`、`redemption`、`pending_delete`、`transferring`、`suspended`、`unknown`（`Inactive` 到期日已过为 `expired`）；`auto_renew/locked/private` 的 `Yes` 映射为 `true`，`nameservers` 兼容对象/数组/单字符串形态并小写去尾点。
- AC-05 [MUST]：Given 配置目录存在 `namesilo.csv`（表头 `account,password,api_key`），When 读取导入列表，Then 文件识别为 `namesilo`、行凭据为 `{ apiKey: <api_key>, apiSecret: "" }`、`password` 不进入凭据、`api_key` 列在预览中掩码；无法识别注册商时的错误提示包含 `namesilo`。
- AC-06 [MUST]：Given 可写 NameSilo 账号的域名与 2–6 个目标 NS，When 执行 NS 变更，Then 调用 `changeNameServers` 并展开 `ns1..nsN`，成功后等待节流间隔回读 `getDomainInfo`，按小写去尾点集合比较并返回回读 NS；回读失败返回空数组由上层标记 `unknown`；业务非 300 或 HTTP 错误返回失败，不自动重试。
- AC-07 [MUST]：Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 类型检查、lint、shared/server/desktop/web 测试与首屏预算通过；实际入口 `http://127.0.0.1:8765/` 重启加载最新构建后，导入 `namesilo.csv`、测试连接并同步真实域名，账号页/域名页/详情/导出显示真实数据；浏览器控制台与服务端日志无错误且不出现 API Key；NS 写入仅 fixture 验证并明确标注未对真实域名执行。
- AC-08 [MUST]：Given NameSilo 域名参与导出，When 生成 CSV/XLSX，Then `registration_date` 使用 `flags.registrationDate`（回退 `raw.created`），`auto_renew` 为真实布尔值，`ns_provider` 可显示 `namesilo`，其余不支持字段保持留空。

### 风险与恢复边界

- 影响面：共享 provider 元数据、服务端 provider 适配器与同步 lane、账号目录导入、账号路由凭据文案、导出注册日期、账号页文案/徽标、测试与文档；不修改数据库表结构。
- 风险等级：L3（新增外部 API 写路径与凭据接入；通过官方批量基址、节流、错误映射、写入回读、fixture 测试与真实只读验证收敛；真实写入未执行）。
- 恢复边界：代码回滚不改变数据格式；已导入账号可通过账号页移除并清理凭据/域名缓存；`NAMESILO_API_BASE` 可指向测试替身。

### 设计说明

实现方案、API 映射、机制图、状态与错误映射、失败与回滚见 [NameSilo 真实接入](../design/namesilo-live.md)。

### 任务

- T-01：实现共享 provider 元数据、NameSilo API 客户端、映射与适配器。
  - AC：AC-01、AC-02、AC-03、AC-04、AC-06、AC-08
  - 依赖：无
  - 范围：`packages/shared/src/status.ts`、`apps/server/src/providers/namesilo/`、`apps/server/src/providers/index.ts`、`apps/server/src/accounts/sync-runs.ts`、`apps/server/src/export/domain-export.ts` 及测试
  - 完成：适配器按契约工作，fixture 覆盖正常、边界与失败路径
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：`namesilo-map.test.ts`、`namesilo-provider.test.ts`、`domain-export.test.ts`、`status.test.ts`；实现覆盖状态/字段/NS 形态、分页与详情、详情降级、认证/限流错误、NS 写入回读与失败、导出映射。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：接入账号目录导入与账号页文案/徽标。
  - AC：AC-01、AC-05
  - 依赖：T-01
  - 范围：`apps/server/src/import/account-directory.ts`、`apps/server/src/routes/accounts.ts`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/styles.css`、相关测试
  - 完成：导入识别、凭据映射、掩码、账号页选项与 API Key 文案正确
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：`account-directory.test.ts` 的 `namesilo.csv` 用例；实际入口添加账号弹窗显示“NameSilo（真实 API）”“API Key”且无 API Secret；导入预览掩码 `password`/`api_key`，导入后账号表显示 `N NameSilo` 徽标。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：同步文档、执行完整检查与实际入口只读验收并回写证据。
  - AC：AC-07
  - 依赖：T-01、T-02
  - 范围：`docs/design/namesilo-live.md`、`docs/provider-api-notes.md`、`docs/design/api-contract.md`、`docs/design/account-directory-import.md`、`docs/specs/README.md`、`README.md`、`DESIGN.md`
  - 完成：文档与实现一致，证据完整，未执行项明确标注
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：E1–E5（见下）。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认完整接入；现有 provider UI 规则 | `status.ts`、`AccountsPage.tsx`、`ProviderBadge`、`styles.css` | test/manual | E1、E3（添加账号弹窗选中 NameSilo 显示“NameSilo（真实 API）”，字段仅“API Key”且占位“NameSilo API Key”，无 API Secret，测试前保存禁用；账号表显示 `N NameSilo`） | PASS |
| AC-02 | NameSilo API Reference；2026-12-17 只读实测 | `providers/namesilo/api.ts`、`namesilo.ts` | test/manual | E1（成功与 401/110 映射、错误不回显 key）；E3（实际测试连接返回“凭据有效，账号下共 1 个域名。”） | PASS |
| AC-03 | NameSilo API Reference；官方批量政策 | `providers/namesilo/namesilo.ts` | test/manual | E1（分页、每域名详情、详情 code=200 降级、认证错误终止）；E3（真实同步 1 个域名约 2 秒，状态/到期/NS/锁定/隐私/自动续费入库） | PASS |
| AC-04 | NameSilo WHMCS 模块状态列表；`getDomainInfo` 实测 | `providers/namesilo/map.ts` | test | E1（`namesilo-map.test.ts` 覆盖全部状态与 Yes 字段、NS 对象/数组/单字符串、列表降级）；E3（真实域名 `Active`/锁定/隐私/NS/注册日期） | PASS |
| AC-05 | 配置目录 CSV 现状；现有导入规则 | `import/account-directory.ts` | test/manual | E1（`namesilo.csv` 映射 `api_key`、忽略 `password`、掩码、错误提示含 `namesilo`）；E3（导入弹窗 `namesilo.csv` 预览 `password`/`api_key` 掩码并导入账号 `zqymgm9898`） | PASS |
| AC-06 | NameSilo `changeNameServers` 文档；现有回读协议 | `providers/namesilo/namesilo.ts` | test | E1（`namesilo-provider.test.ts`：展开 `ns1..nsN`、节流后回读、回读失败返回 `[]`、数量边界、业务非 300 失败且不重试）；仅 fixture，未对真实域名执行 | PASS |
| AC-07 | 项目交付门禁 | 全量检查、实际入口、文档 | test/build/manual | E1、E2、E3、E4、E5；实际运行实例入口为 `http://192.168.1.22:8765/`（`--lan --host 192.168.1.22 --port 8765`），`127.0.0.1:8765` 未监听 | PASS |
| AC-08 | 现有导出契约；NameSilo `created` 字段 | `export/domain-export.ts`、`map.ts` | test/manual | E1（`domain-export.test.ts` flags 优先与 `raw.list.created` 回退、`auto_renew`/`ns_provider`）；E3（真实 CSV 行 `registration_date=2026-12-15`、`auto_renew=false`、`ns_provider=namesilo`，XLSX 返回 200 合法文件） | PASS |

### 验证证据

- E1：`pnpm check` 退出码 0。shared 7/7 文件、24/24 测试；server 34/34 文件、271 通过 + 2 跳过；desktop 5/5 文件、21/21；web 3/3 文件、15/15；ops 20、package-windows 5、package-electron 6；Biome 0 error（213 条既有 warning）。
- E2：`pnpm build` 退出码 0。首屏预算检查通过（`index-C3-lkY0m.js` 352.77 kB minified / 109.19 kB gzip）；CSS `index-BF3LH2Lq.css` 110.55 kB。
- E3：实际入口 `http://192.168.1.22:8765/`（当前运行模式 `--lan --host 192.168.1.22 --port 8765`；`pnpm ops restart` 保持原监听与认证模式，健康接口 200，PID 32244）：
  - 账号页添加账号：注册商下拉选 NameSilo 后显示“NameSilo（真实 API）”，字段为“API Key”（占位“NameSilo API Key”），无 API Secret，测试连接前保存按钮禁用；账号表徽标 DOM 为 `.provider-badge.provider-namesilo`（`N NameSilo`）。
  - 账号配置：`namesilo.csv` 标签 1 行，预览列为 `account / password（掩码）/ api_key（掩码）`，行 `zqymgm9898` 导入后动作变为“已导入”；账号页新增可写 live 账号，状态未检查。
  - 测试连接：toast 显示“连接正常 凭据有效，账号下共 1 个域名。”，账号状态变为正常。
  - 同步：点击同步后 toast“强制同步完成：1/1 个账号 成功账号刷新 1 个域名 · 耗时 2 秒”，账号域名数 1、状态正常。
  - 域名页（账号筛选）：`agrarhaustierde.com` 正常、到期 `2027-12-16`（364 天后）、`N NameSilo`、账号 `zqymgm9898`、`ns1.dnsowl.com +2`、自动续费关闭、已锁。
  - 详情抽屉：续费时间 `—`、自动续费关闭、转移锁已锁、隐私保护开启、生命周期 `Active`、原始状态 `Active`、3 个 NS（`ns1..ns3.dnsowl.com`）、原始字段含 `registrationDate: "2026-12-15"`；`GET /api/v1/domains/1bdd8c18-27ae-42ba-8eee-97febc7be6f2` 返回同一数据且 `syncError=null`。
  - 导出：`GET /api/v1/export/domains.csv?bucket=all&accountId=...` 行含 `namesilo`、`auto_renew=false`、`locked=true`、`privacy=true`、`registration_date=2026-12-15`、`ns_provider=namesilo`；XLSX 返回 200、正确 content-type 与文件名。
  - 浏览器控制台 0 error（仅 2 条既有 Origin-Agent-Cluster warning）；服务端日志 310 行，0 条 warn/error level、0 条 4xx/5xx；账号/域名/导出响应不含 `apiKey`/`apiSecret`/`credentials`/`key=`；读取配置目录 key 比对服务端输出与 `data/*.log` 均无命中。
- E4：NS 写入仅 fixture 验证（`namesilo-provider.test.ts`：参数展开 `ns1/ns2` 且无 `ns3`、等待节流后 `getDomainInfo` 回读小写去尾点、回读失败返回 `{ ok: true, nameservers: [] }`、少于 2 或多于 13 个前置拒绝、业务码 108 返回 `PROVIDER_REJECTED` 且不重试）；未对任何真实域名执行 `changeNameServers`。
- E5：文档已同步：`README.md`、`DESIGN.md`、`docs/design/namesilo-live.md`、`docs/provider-api-notes.md`、`docs/design/api-contract.md`、`docs/design/account-directory-import.md`、`docs/specs/README.md`、本规格。验收证据为本次会话实际命令与浏览器走查记录；按项目规则，界面交付待用户验收后再提交 Git。

### 规格变更记录

- 2026-12-17：创建规格并确认完整接入范围；实现前以本规格与 [NameSilo 真实接入设计](../design/namesilo-live.md) 为约束。
- 2026-12-17：实现与只读验收完成；`pnpm check`、`pnpm build` 与实际入口走查通过；NS 写入保持 fixture 验证、未对真实域名执行；状态更新为 Implemented。
- 2026-12-26：按 [SPEC-0045](0045-sync-rate-limit-optimization.md) 将 NameSilo 所有请求（同步列表/详情、账单、写入与回读）并入进程级 `namesilo:ip` 共享节流队列，按请求开始时间默认 1000ms 间隔、首请求不额外等待；lane 并发仍为 1，每 IP 每秒最多 1 次与所有字段/错误语义不变，原“每条先等待 1000ms”实现与相关耗时证据由本变更更新。
