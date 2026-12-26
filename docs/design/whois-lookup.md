## 域名注册局 WHOIS/RDAP 查询设计

- 状态：Accepted，2026-12-15 已按“独立工具页 + 字段补全”改版实现并在实际入口走查；2026-12-20 扩展查询历史与并发设置（[SPEC-0021](../specs/0021-whois-history-concurrency.md)）；2026-12-26 扩展域名详情长期注册局快照与对比（[SPEC-0043](../specs/0043-registry-domain-fallback.md)，取代 [SPEC-0037](../specs/0037-domain-list-registry-nameservers.md) 的仅名称服务器缓存）；2026-12-26 域名页本地未收录参考入口复用 `/api/v1/whois/lookup`（[SPEC-0044](../specs/0044-unlisted-domain-registry-reference.md)，不写快照或查询历史）
- 日期：2026-12-15
- 关联：[API 契约](api-contract.md)、[注册局查询并发状态与查询历史设计](whois-history-concurrency.md)、[账号同步任务与账号域名入口设计](sync-runs-and-account-domains.md)、[DNSSEC 控制与 NS 变更防护](dnssec-control.md)、[域名管理面板架构设计](../architecture.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)
- 参考实现：`C:/repos/domain-checker` 的核心查询链路、确定性判定规则与历史/并发配置思路；不移植其 Flask 任务中心、暂停/继续、执着模式、查询模式、多主题与 DNS/HTTP 探测。2026-12-20 起批量任务历史、并发配置与重启中断恢复按 [注册局查询并发状态与查询历史设计](whois-history-concurrency.md) 扩展。

### 背景与问题

- 域名控制台现有数据来自注册商 API 同步，看不到注册局或注册商公开的注册数据，无法在面板内核对注册商、注册局、注册/更新/到期/删除时间、EPP 状态及说明、转移锁、Name Servers 与 glue IP、DNSSEC DS 记录、注册商联系方式、WHOIS/RDAP 服务器或查询尝试路径。
- 批量查询最初放在域名页弹窗里，操作空间有限且结果字段较少，不适合作为独立工具长期使用。
- 现有 `domain-checker` 已实现 RDAP(Registration Data Access Protocol, 注册数据访问协议) 优先、WHOIS 回退、超时与未注册判定，但它是独立 Python 应用；在面板内再嵌一个服务会引入第二套进程、数据库与界面。
- 只读统计当前本地库为 `.com` 875 个、`.top` 4 个，两者都有 RDAP；但 IANA(Internet Assigned Numbers Authority, 互联网号码分配局) RDAP Bootstrap 不覆盖 `.cn`、`.io`、`.de` 等常见 TLD(Top-Level Domain, 顶级域)，纯 RDAP 无法覆盖用户可能粘贴的域名。
- 需要在不持久化完整联系人与原始响应的前提下，提供侧边栏可打开的独立 WHOIS 工具页：单域名深查、批量查询、逐项详情、失败或超时重试与 CSV(Comma-Separated Values, 逗号分隔值) 导出，同时保留域名详情抽屉内的按需查询；2026-12-20 扩展了本地查询历史与设置页并发配置。

### 目标

- 新增独立工具页 `/whois`，在侧边栏“操作”分组提供“注册局查询”入口；页面同时承载单域名深查与批量查询、逐域进度、结果筛选、详情抽屉、失败或超时项重试、CSV 导出与内存任务恢复。
- 界面名称统一为“注册局查询”（侧边栏、面包屑、页面标题、批量条、状态文案与无障碍标签）；域名页仅保留批量条“注册局查询（N）”跳转工具页并预填当前勾选域名，工具栏不重复提供入口；详情抽屉保留按需单域名查询，并提供“在工具页打开”。
- 服务端统一封装 RDAP 优先与 WHOIS 回退，并归一化结果；补全 rdapper 可提供的注册局与注册商公开字段，严格区分已注册、未注册、超时、失败与无效，不把空响应、超时或 TLD 不支持误报为未注册。
- 单域名查询结果与服务端内存缓存仅保存在内存；批量任务另按 [注册局查询并发状态与查询历史设计](whois-history-concurrency.md) 将结构化公开结果写入本地 SQLite 查询历史，不保存原始响应、完整联系人或写入 `domains` 表。2026-12-26 起，域名详情查询端点另将任意本地域名的确定性结果写入独立长期快照 `registry_domain_cache`（归一化公开字段，不含 `raw`/`cached` 与完整联系人，供列表兜底与详情对比）；工具页任意域名查询不写快照。

### 非目标

- 不做独立历史任务中心路由、定时查询、跨重启恢复执行中的任务或暂停/继续；查询历史在 `/whois` 的“查询历史”页签查看，服务重启后运行中历史标记为 `interrupted`。
- 不提供暂停、继续、取消、执着模式、查询模式切换或代理配置界面；批量任务并发数由设置页全局配置 `whois.concurrency`（`1–32`，默认 `2`），创建任务时读取并固化，任务运行至完成或服务重启中断。
- 不做 DNS(Domain Name System, 域名系统) 解析检查、A/AAAA 记录查询或 HTTP 可达性探测，也不据此判定“停止解析”；返回状态中的 `clientHold` / `serverHold` 只作为提示展示。
- 不返回或展示完整联系人对象（注册人 / 管理 / 技术 / 账单联系人、vCard、脱敏字段明细 redactions）；仅保留注册商或滥用联系邮箱，保持原隐私边界。
- 不做文件导入或拖拽上传；批量入口只覆盖域名页勾选、工具页多行粘贴与 URL 参数预填。
- 不跟随 RDAP related/entity 链接或抓取注册商网页，不接入第三方 WHOIS API，不提供 WHOIS XML 等多平台选择。
- 不修改注册商同步得到的状态、到期时间或 Name Servers；注册局数据只读展示，不回写 `domains` 表。

### 已确认范围

- 工具页形态：独立页面替换原域名页 WHOIS 批量弹窗（原 `WhoisBatchDialog` 移除）；域名页仅保留批量条“注册局查询（N）”跳转工具页并预填，工具栏不重复提供入口；路由 `/whois`、服务端 API 与 CSV 文件名前缀保持兼容；详情抽屉保留单域名查询并可跳转到工具页。
- 字段补全范围：补全注册局与注册商公开字段到共享 DTO、批量结果表（可显示/隐藏与列宽持久化）、详情抽屉与单域名详情视图；联系人保持仅滥用邮箱的隐私边界。
- 协议与解析：服务端使用 `rdapper`，RDAP 优先、必要时回退 43 端口 WHOIS；锁定精确版本。
- 结果保留：单域名结果与 1 小时缓存仅内存；批量任务结构化公开结果持久化到 `whois_jobs` / `whois_job_items`（不含 `raw`），历史不自动清理，支持手动删除/清理；域名详情确定性结果另保存为 `registry_domain_cache` 完整公开快照（不含 `raw`，长期有效，手动刷新更新），详见 [注册局查询并发状态与查询历史设计](whois-history-concurrency.md) 与 [注册局基本信息兜底与对比设计](registry-domain-fallback.md)。

### 关键决策

#### 模块边界与依赖

服务端沿用 `apps/server/src/whois/`，由路由层调用，不把协议细节泄漏到路由或前端；独立工具页只消费共享 DTO 与新增的单域名查询端点：

| 模块 | 职责 |
|---|---|
| `whois/lookup.ts` | 封装 `rdapper`，维护 IANA RDAP Bootstrap 缓存与结果缓存，负责输入归一化、字段映射、状态判定与错误映射 |
| `whois/jobs.ts` | 单槽内存任务管理器：创建、按任务并发执行、项开始时间、汇总、失败或超时项重试、最近一次任务读取、历史写入回调、测试/关闭清理 |
| `whois/model.ts` | 空批量项、任务汇总与中断失败文案等共享模型 |
| `whois/history.ts` | 查询历史 SQLite 存储：创建/更新任务与项、分页列表与搜索、详情、删除/批量删除/清空、启动恢复中断任务 |
| `whois/csv.ts` | 批量结果 CSV 导出与文件名生成 |
| `routes/whois.ts` | 注册任意域名单查、抽屉单查、批量任务、当前任务、任务读取、重试、历史列表/详情/删除/清理/CSV 导出路由；只做参数校验与响应编排 |
| `packages/shared/src/whois.ts` | 共享常量、Zod 契约与 DTO 类型，经 `packages/shared/src/index.ts` 导出 |

- 依赖：在 `apps/server/package.json` 精确锁定 `rdapper@0.18.0`。设计时其要求 Node.js `>=20`、ESM、MIT 许可，直接依赖仅 `tldts`；项目当前 Node.js 24 与 ESM 形态匹配，依赖只进入服务端，不影响前端构建预算。`rdapper` 仍为 `0.x` 版本，必须通过自有服务封装，升级时以封装层契约测试为准。
- 不在共享包或前端实现协议逻辑；前端只消费共享 DTO 与 API。
- 服务关闭时调用任务管理器 `dispose()`，停止后台调度并用内部中止信号回收在途查询；该信号不暴露为用户取消。
- 前端独立页面拆分为懒加载页面 `apps/web/src/pages/WhoisToolPage.tsx`、共享详情组件 `apps/web/src/components/WhoisDetails.tsx`、结果表组件 `apps/web/src/components/WhoisResultTable.tsx` 与详情抽屉 `apps/web/src/components/WhoisDetailDrawer.tsx`；域名详情抽屉复用 `WhoisDetails`，删除 `WhoisBatchDialog.tsx`。

#### 查询机制

```mermaid
sequenceDiagram
  actor U as 用户
  participant W as WHOIS 工具页
  participant A as WHOIS API
  participant S as WhoisService
  participant R as rdapper
  participant J as WhoisJobManager
  U->>W: 单域名查询或批量粘贴/预填
  alt 单域名查询
    W->>A: POST /api/v1/whois/lookup
    A->>S: lookup(domain, refresh)
    S->>S: 检查内存结果缓存
    S->>R: lookup(domain)
    R-->>S: RDAP 优先，必要时 WHOIS 回退
    S->>S: 映射字段并写入缓存
    S-->>W: 完整结果(含原始响应、尝试路径)
  else 批量查询
    W->>A: POST /api/v1/whois/jobs
    A->>J: 归一化、去重、读取 whois.concurrency 并创建任务
    J->>J: 写入 whois_jobs / whois_job_items（不含 raw）
    J-->>W: 202 任务快照（含 concurrency）
    loop 并发上限 job.concurrency（默认 2），逐域名处理
      J->>S: lookup(domain)
      S->>R: lookup(domain)
      R-->>S: RDAP 优先，必要时 WHOIS 回退
      S-->>J: 映射结果
      J->>J: 更新项终态、startedAt 与任务汇总
    end
    loop 每秒轮询直到完成
      W->>A: GET /api/v1/whois/jobs/:id
      A-->>W: 进度汇总与逐项结果
    end
  end
  U->>W: 查看逐项详情、重试失败或超时项、导出 CSV
```

#### rdapper 调用与 IANA Bootstrap 缓存

- 调用 `rdapper.lookup(domain, options)`，关键选项固定如下：
  - `rdapFollowLinks: false`：注册局 RDAP 响应已包含核心字段，不跟随 related/entity 链接，避免额外请求和外部链接面。
  - `followWhoisReferral: true`、`maxWhoisReferralHops: 2`：保留 WHOIS 注册商 referral 补全。
  - `includeRaw: true`：单域名结果保留原始响应供抽屉与工具页折叠查看；批量任务项不通过 API 返回原始响应，内存任务项与历史记录均不保存 `raw`。
  - `timeoutMs: 8000`：单次网络操作超时；`deadlineMs: 20000`：单域名整体硬上限。
  - `customBootstrapData`：传入服务端缓存的 [IANA RDAP Bootstrap](https://data.iana.org/rdap/dns.json) 数据，避免每个域名重复请求该文件。
- IANA RDAP Bootstrap 缓存只存内存：成功结果 TTL(Time To Live, 存活时间) 24 小时；拉取使用单飞 Promise，避免并发重复请求；刷新失败时保留旧数据继续使用；无任何缓存且拉取失败时进入 5 分钟负缓存。
- 无可用 Bootstrap 数据时，后续查询直接传 `whoisOnly: true`，跳过每域名重复尝试 RDAP，直接查询 IANA WHOIS；Bootstrap 负缓存到期后再重新尝试 RDAP 路径。
- `lookup` 对查询失败返回结果对象而非抛错；封装层仍捕获未预期异常并映射为 `failed`，错误文案不包含堆栈、服务器内部路径或未脱敏原始响应。

#### 输入归一化与缓存

- 输入先复用现有 `normalizeDomainName` 去空白、去协议/路径/端口/开头的 `www.` 并转小写，再通过 `rdapper` 的 `toRegistrableDomain` 归一化为可注册主域；无效域名或裸公共后缀记为 `invalid` 项，不发起网络查询。
- 单域名端点与批量任务共用同一归一化与 `WhoisService` 缓存；单域名输入为空由请求校验返回 `400 VALIDATION_ERROR`，非空但无效返回 `200` 与 `invalid` 结果。
- 批量输入忽略空白行，按归一化后的域名去重并保留首次出现顺序；无效输入保留为 `invalid` 行供用户定位，不静默丢弃。
- 内存结果缓存：
  - 键为归一化后的可注册域名；值为完整结果，包括新增公开字段、原始响应、查询尝试路径、`fetchedAt` 与 `durationMs`。
  - TTL 1 小时，最多 1000 条；写入与读取时惰性清理过期项，超限按插入顺序淘汰最旧项，不启动后台定时器。
  - 只缓存终态 `registered` 与 `not_registered`，不缓存 `invalid`、`timeout`、`failed`。
  - 命中缓存时返回克隆结果并标记 `cached: true`，保留原始 `fetchedAt` 与 `durationMs`；单域名强制刷新与批量重试传 `forceRefresh: true` 绕过并覆盖缓存。
- 原始响应为防异常大包，在 DTO 中最多保留 200000 个字符；截断时追加 `warnings` 说明。批量任务项与 CSV 不包含原始响应。

#### 字段映射与公开边界

- 从 `rdapper` 归一化的 `DomainRecord` 与 `LookupResult.attempts` 映射公开字段；缺失值保持 `null` 或空数组，不伪造数据。
- 新增公开字段：
  - 域名信息：`tld`、`unicodeName`、`punycodeName`。
  - 注册局与经销商：`registry`、`reseller`。
  - 注册商联系方式：`registrarUrl`、`registrarEmail`、`registrarPhone`、`registrarAddress`（由街道、城市、州/省、邮编、国家规范化拼接）。
  - 状态与日期：`statusDetails`（每项含归一化 `status`、原始 `description` 与 `raw`；`statuses` 保留为状态码数组）、`deletionDate`。
  - 锁定与 DNSSEC：`transferLock`（优先取 `record.transferLock`，缺失时从状态码 `clientTransferProhibited` / `serverTransferProhibited` 派生）、`dsRecords`（`keyTag`、`algorithm`、`digestType`、`digest`）。
  - 名称服务器与查询路径：`nameserverDetails`（主机名 + `ipv4` / `ipv6` glue 地址；`nameservers` 保留为主机名数组）、`whoisServer`、`rdapServers`、`attempts`（`phase`、`server`、`ok`、`durationMs`、`errorCode`、`error`、`stage`、`partial`）。
- 隐私边界：不映射完整 `contacts` 联系人对象、`redactions` 明细或注册人/管理/技术/账单联系人字段；`abuseEmail` 仍只取滥用联系人邮箱或注册商邮箱回退。注册商公开的联系方式（网站、邮箱、电话、地址）属于注册商公开字段，不含注册人个人数据。

#### 状态判定与错误映射

| 条件 | `status` | 说明 |
|---|---|---|
| `lookup` 返回 `ok: true` 且 `record.isRegistered: true` | `registered` | 来源取 `record.source`，即 `rdap` 或 `whois` |
| `lookup` 返回 `ok: true` 且 `record.isRegistered: false` | `not_registered` | **唯一**允许判定未注册的路径；保留来源、原始响应与尝试路径作为依据 |
| `lookup` 返回 `ok: false` 且 `errorCode: "timeout"` | `timeout` | 单次超时或整体 `deadlineMs` 到期；不得视为未注册 |
| `lookup` 返回 `ok: false` 的其他错误码 | `failed` | 保留机器可读 `errorCode`、尝试路径，映射为可行动的中文说明 |
| 输入无法归一化为可注册域名 | `invalid` | 不发起网络查询，`errorCode` 为 `INVALID_DOMAIN` |
| 封装层未预期异常 | `failed` | `errorCode` 为 `INTERNAL_LOOKUP_ERROR`，只返回脱敏说明 |

- 空响应、`no_data`、`unparseable`、`rate_limited`、`blocked`、`no_server`、`rdap_unavailable`、`invalid_tld`、`connect_failed`、`http_error` 与未知错误全部归为 `failed` 或 `timeout`，不得归为 `not_registered`。
- 面向用户的主要错误映射：
  - `timeout`：查询超时，无法确认域名状态，请稍后重试。
  - `rate_limited`：注册局限流，请稍后重试。
  - `blocked`：注册局拒绝本机查询。
  - `no_server`、`invalid_tld`、`rdap_unavailable`：该顶级域暂无可用 WHOIS 或 RDAP 服务。
  - `no_data`、`unparseable`：返回内容为空或无法识别，不能判定为未注册。
  - `connect_failed`、`http_error`：网络或注册局服务异常。
  - 其他：查询失败，请稍后重试。
- 使用 `rdapper` 的 `normalizeEppStatus` 归一化状态码，并从状态列表派生 `holdStatuses`(`clientHold` / `serverHold`)；存在时前端展示警示，但顶层状态仍为 `registered`，因为本功能不做 DNS 解析判断。
- 关键日期统一输出 ISO 8601 UTC 字符串；无法解析的日期回退为 `null` 并追加 `warnings`，不伪造日期。

#### 结果 DTO

| 字段 | 类型 | 说明 |
|---|---|---|
| `domain` | `string` | 归一化后的可注册域名；无效项保留清理后的输入 |
| `status` | 枚举 | 单域名结果：`registered` / `not_registered` / `invalid` / `timeout` / `failed`；批量任务项另含 `queued` / `running` |
| `source` | `"rdap" \| "whois" \| null` | 实际产出数据的协议；未注册或失败时可为 `null` |
| `tld` | `string \| null` | 公共后缀，例如 `com`、`co.uk` |
| `unicodeName` / `punycodeName` | `string \| null` | IDN(Internationalized Domain Name, 国际化域名) Unicode 与 Punycode 形式 |
| `registry` / `reseller` | `string \| null` | 注册局运营方与经销商名称 |
| `registrar` / `registrarIanaId` | `string \| null` | 注册商名称与 IANA ID |
| `registrarUrl` / `registrarEmail` / `registrarPhone` / `registrarAddress` | `string \| null` | 注册商公开联系方式与地址拼接 |
| `statuses` | `string[]` | 归一化后的 EPP 状态码 |
| `statusDetails` | `{ status, description, raw }[]` | 状态码及原始描述/原文 |
| `holdStatuses` | `("clientHold" \| "serverHold")[]` | 从状态派生的停止解析提示，不触发 DNS 查询 |
| `createdAt` / `updatedAt` / `expiresAt` / `deletionDate` | `string \| null` | ISO 8601 UTC 时间 |
| `transferLock` | `boolean \| null` | 转移锁；未知时为 `null` |
| `nameservers` | `string[]` | Name Server 主机名列表 |
| `nameserverDetails` | `{ host, ipv4, ipv6 }[]` | Name Server 与 glue 地址 |
| `dnssec` | `boolean \| null` | 是否启用 DNSSEC；未知时为 `null` |
| `dsRecords` | `{ keyTag, algorithm, digestType, digest }[]` | DNSSEC DS 记录 |
| `privacyEnabled` | `boolean \| null` | 隐私保护；未知时为 `null` |
| `abuseEmail` | `string \| null` | 仅注册商或滥用联系邮箱；不返回完整联系人对象 |
| `whoisServer` | `string \| null` | 应答 WHOIS 服务器或 RDAP `port43` 指针 |
| `rdapServers` | `string[]` | 尝试过的 RDAP 基础 URL |
| `attempts` | `{ phase, server, ok, durationMs, errorCode, error, stage, partial }[]` | 查询尝试路径，用于详情展开与排障 |
| `errorCode` / `errorMessage` | `string \| null` | 机器可读错误码与中文用户说明 |
| `warnings` | `string[]` | 非致命警告，如 referral 跳过、日期无法解析、原始响应截断 |
| `fetchedAt` | `string` | 实际网络查询时间，ISO 8601 UTC；缓存命中保留原值 |
| `durationMs` | `number` | 实际查询耗时；缓存命中保留原值 |
| `cached` | `boolean` | 是否命中内存缓存 |
| `raw` | `{ format: "rdap_json" \| "whois_text"; text: string } \| null` | 仅单域名查询响应返回；批量任务项省略该字段 |

批量任务项在以上查询字段之外携带任务状态，不携带 `raw`。`queued` / `running` 项的查询字段为 `null` 或空数组。

`dnssec` 与 `dsRecords` 来自注册局公开的 RDAP/WHOIS 响应，可作为关闭 DNSSEC 后核对注册局 DS 是否已移除的参考，但不等于注册商侧回读结果，也不替代注册商同步状态；字段未提供或无法解析时 `dnssec` 为 `null`、`dsRecords` 为空，界面显示 `—`，不误报为未启用。NS 风险门禁不会自动调用注册局查询，两套数据来源的边界见 [DNSSEC 控制与 NS 变更防护](dnssec-control.md)。

#### API

所有端点沿用全局 `/api/v1` 认证与 CSRF(Cross-Site Request Forgery, 跨站请求伪造) 校验：除公开路径外的 `GET` 需要登录会话，`POST` 需要会话与 `X-CSRF-Token`。错误模型沿用 `{ "error": { "code", "message", "details"? } }`。

- `POST /api/v1/whois/lookup`：工具页任意单域名查询。

  请求体 `{ "domain": "example.com", "refresh": false }`；`domain` 为 1–300 字符字符串，`refresh` 可省略默认 `false`。无效域名仍返回 `200` 与 `status: "invalid"`；成功结果包含完整字段、尝试路径与 `raw`。`refresh: true` 绕过缓存。域名页本地未收录参考空态（[SPEC-0044](../specs/0044-unlisted-domain-registry-reference.md)、[设计说明](unlisted-domain-registry-reference.md)）仅在用户点击后复用该端点，沿用进程内 1 小时缓存，不写任何数据库表、快照或查询历史，也不内联展示 `raw`；原始响应通过 `/whois?domain=...` 工具页查看。

- `POST /api/v1/domains/:id/whois`：查询域名详情抽屉当前本地域名。

  请求体 `{ "refresh": false }`(可省略，默认 `false`)。按域名 ID 读取本地域名名称后同步查询；域名不存在返回 `404 NOT_FOUND`。查询失败、超时与无效结果仍返回 `200`，由 `status` 表达，便于前端统一渲染；响应为包含 `raw` 的完整结果。强制刷新 `refresh: true` 绕过缓存并忽略自动补齐冷却。任意本地域名的确定性结果（`registered` / `not_registered`）同步写入/覆盖完整公开快照 `registry_domain_cache`（不含 `raw`/`cached`）；失败/超时/无效不覆盖旧快照，仅记录尝试时间与错误码。工具页 `POST /api/v1/whois/lookup` 不写快照。

- `POST /api/v1/whois/jobs`：创建批量任务。

  请求体：

  ```json
  {
    "domains": ["example.com", "https://www.example.org/path", "无效输入"]
  }
  ```

  `domains` 为 1–500 个字符串条目；空白行忽略，非空条目超过 500 或全部为空返回 `400 VALIDATION_ERROR`。无运行中任务时返回 `202` 与任务快照；已有运行中任务时返回 `409 WHOIS_JOB_ACTIVE`，`details.jobId` 为当前任务 ID。已完成的最近一次任务会在新任务创建时被替换。

- `GET /api/v1/whois/jobs/current`：返回 `{ "job": WhoisJob | null }`；`job` 为运行中任务或最近一次已完成任务，进程重启后为 `null`。

- `GET /api/v1/whois/jobs/:id`：返回任务快照；任务不存在、已被替换或已随重启丢失时返回 `404 NOT_FOUND`。

- `POST /api/v1/whois/jobs/:id/retry`：重试失败项。

  仅将 `failed` 与 `timeout` 项重置为 `queued`，清空对应查询结果并绕过缓存重新入队；`invalid` 与 `not_registered` 不重试。任务运行中返回 `409 WHOIS_JOB_RUNNING`；没有可重试项返回 `409 NO_RETRYABLE_ITEMS`；成功返回 `202` 更新后的运行中任务快照。

- `GET /api/v1/whois/jobs/:id/export.csv`：导出当前任务全部结果。

  任务运行中返回 `409 WHOIS_JOB_RUNNING`；完成后按输入顺序导出 CSV，`text/csv; charset=utf-8`，带 UTF-8 BOM，文件名格式 `domain-dashboard_whois_<YYYY-MM-DD_HHmm>.csv`。列包含域名、状态、来源、顶级域、注册局、经销商、注册商、IANA ID、注册商网站/邮箱/电话/地址、状态码与状态说明、注册/更新/到期/删除时间、转移锁、名称服务器与 IP、DNSSEC 与 DS 记录、隐私、滥用邮箱、WHOIS 服务器、RDAP 服务器、警告、错误码、错误说明、查询尝试路径摘要、查询时间、耗时与缓存标记；不包含原始响应。对外部来源文本做标准 CSV 引号转义与公式注入防护(以 `= + - @` 开头的文本单元格前置单引号)。

- 查询历史端点（2026-12-20 新增，完整 schema 见 [API 契约](api-contract.md#注册局-whoisrdap-查询)）：
  - `GET /api/v1/whois/history`：分页列表，支持 `page`、`pageSize`、`status` 与 `q`（任务 ID 或域名搜索）。
  - `GET /api/v1/whois/history/:id`：历史任务详情（含 `concurrency`、`items`、`startedAt`，不含 `raw`）。
  - `DELETE /api/v1/whois/history/:id`：删除单条历史与明细；运行中返回 `409 WHOIS_JOB_RUNNING`。
  - `POST /api/v1/whois/history/delete-batch`：批量删除历史（1–500 个 ID）；存在运行中记录时整体拒绝。
  - `POST /api/v1/whois/history/clear-all`：清理全部历史；存在运行中记录时返回 `409`。
  - `GET /api/v1/whois/history/:id/export.csv`：导出历史任务 CSV，格式与当前任务导出一致；运行中返回 `409`。
- `WhoisJob` 新增 `concurrency`，`WhoisBatchItem` 新增 `startedAt`，任务状态新增 `interrupted`；创建任务时读取 `whois.concurrency` 并固化，重试沿用。

任务响应结构：

```json
{
  "id": "uuid",
  "status": "running",
  "createdAt": "2026-12-15T08:00:00.000Z",
  "startedAt": "2026-12-15T08:00:00.000Z",
  "finishedAt": null,
  "summary": {
    "total": 3,
    "completed": 1,
    "queued": 1,
    "running": 1,
    "registered": 1,
    "notRegistered": 0,
    "invalid": 0,
    "timeout": 0,
    "failed": 0,
    "cached": 0
  },
  "items": []
}
```

`summary.completed` 等于终态项数量，`total = completed + queued + running`；`cached` 为当前终态项中命中内存缓存的数量。

#### 批量任务模型

- 进程内单槽任务：同一时间只保留一个任务对象，即当前任务或最近一次已完成任务；任务同时写入本地 SQLite 查询历史并逐项更新，服务重启后内存任务丢失但历史可查。
- 任务状态为 `running`、`completed` 与 `interrupted`：仍有排队或运行项时为 `running`；全部项进入终态后为 `completed`；服务重启恢复时遗留 `running` 记录置为 `interrupted`，未完成项写为 `failed(INTERRUPTED)` 并保留已完成项。即使全部项失败也以 `completed` 结束，由汇总计数表达失败。
- 逐项状态：`queued` → `running` → `registered` / `not_registered` / `invalid` / `timeout` / `failed`；`invalid` 项在创建任务时直接进入终态，不进入执行队列；项新增 `startedAt` 记录开始执行时间。
- 执行并发上限取任务创建时读取的 `whois.concurrency`（`1–32`，默认 `2`），重试沿用任务上的 `concurrency`；每个域名独立捕获错误与超时，单项失败不影响其他项；任务按输入顺序保存项数组，进度与结果均由项数组实时派生。
- 重试只针对 `failed` 与 `timeout`；重试期间任务回到 `running`，完成后可再次重试或导出；历史记录同步更新。
- 离开页面、切换路由或浏览器刷新不停止任务；服务端继续执行至完成。重新进入 `/whois` 通过 `GET /whois/jobs/current` 恢复显示；历史记录通过 `/api/v1/whois/history` 分页查看、详情、导出与删除/清理，详见 [注册局查询并发状态与查询历史设计](whois-history-concurrency.md)。

#### 界面交互

**独立工具页 `/whois`**

- 路由 `/whois`（懒加载页面），侧边栏“操作”分组提供“注册局查询”入口，面包屑为“控制台 / 注册局查询”。页面标题“注册局查询”，说明 RDAP 优先、WHOIS 回退、查询历史保存在本地数据库且不保存原始响应；页面元信息展示“查询历史已保存”“结果缓存 1 小时 · 最多 1000 条”“并发数读取设置”。
- 页内用页签切换“批量查询”与“单域名查询”，切换页签保留各自输入草稿；默认打开“批量查询”。
- URL 参数：
  - `?domains=a,b,c`（域名页批量入口）→ 打开“批量查询”页签并预填多行输入；按逗号或换行拆分。
  - `?domain=example.com`（详情抽屉“在工具页打开”）→ 打开“单域名查询”页签并预填输入，不自动联网。
- 批量查询页签：
  - 输入视图复用 `LineNumberedTextarea`，每行一个域名，支持粘贴 URL；显示非空行计数与“最多 500 个”的限制说明。为空或超过上限时就地显示错误，点击“开始查询”校验失败会聚焦输入框并保留草稿；提交中按钮禁用并显示进度；校验通过后创建任务并进入任务视图。存在已完成最近任务时提供“查看上次结果（N 条）”。
  - 打开页面时若存在运行中任务，自动切到任务视图并提示“已有注册局查询任务进行中”，不创建新任务；无运行中任务时保持输入视图。
  - 任务视图：顶部展示进度条、`已完成 completed / total`、汇总计数与创建/完成时间；运行中每秒轮询，切换页签不额外轮询，页面卸载停止轮询。
  - 工具栏提供状态筛选（全部 / 已注册 / 未注册 / 超时 / 失败 / 无效）、当前显示计数、显示选项（锚定触发按钮的三页签气泡：显示列/列顺序/列宽，默认显示列；列显隐/顺序/列宽/底栏恢复默认）、重试失败项、新建查询与导出 CSV；任务运行中“重试失败项”“新建查询”“导出 CSV”禁用并说明需等待完成。
  - 结果表默认保持输入顺序；筛选无结果时显示明确空态并可清除筛选；表格支持横向滚动但不撑宽页面。
  - 行详情：点击域名按钮或可点击行打开右侧详情抽屉，展示该项全部公开字段、警告、查询尝试路径；详情抽屉底部提供“在单域名查询中打开”和“关闭”。
  - 导出通过受认证的下载请求完成，文件名使用服务端 `Content-Disposition`。
- 单域名查询页签：
  - 单行输入（支持粘贴 URL）与“查询”主按钮；空输入点击查询显示就地错误并聚焦输入框，不靠禁用按钮代替校验；查询中禁用按钮并显示“查询中…”。
  - 调用 `POST /api/v1/whois/lookup { refresh: false }`；已有结果时结果卡片头部提供“重新查询”调用 `refresh: true` 并保留旧结果直到新结果返回。
  - 结果卡片展示域名、状态/来源/缓存徽章、查询时间与耗时、全部公开字段分组、EPP 状态说明、名称服务器与 IP、DS 记录、警告、查询尝试路径折叠与原始响应折叠；失败/超时/无效显示错误说明与错误码，不显示为未注册。
  - 界面错误(网络/API)展示可重试提示；空态说明支持哪些输入。
- 字段展示分组（工具页单查、批量详情抽屉与域名抽屉共用 `WhoisDetails`）：
  - 头部：状态徽章、来源(RDAP/WHOIS)、缓存命中、来源/查询时间/用时元信息；存在 `holdStatuses` 时显示警示条。
  - 注册与状态：注册商、IANA ID、注册局、经销商、顶级域、注册商网站/邮箱/电话/地址（缺失显示 `—`，网址仅允许 http/https）、注册时间、更新时间、到期时间、删除时间、转移锁、DNSSEC 与隐私保护、滥用邮箱、IDN 名称（仅在不同于归一化域名时展示）、WHOIS 服务器、RDAP 服务器、EPP 状态徽章及带描述的说明列表。
  - 名称服务器：主机名与 IPv4/IPv6 glue 地址；DNSSEC DS 记录展开为列表行（keyTag / 算法 / 摘要类型 / 摘要），不另建近似表格。
  - 排障与原始数据：`warnings` 提示；`attempts` 以折叠的结构化有序列表展示阶段、服务器、成功/失败、耗时、错误码/说明与连接/读取阶段；`raw` 存在时以折叠区展示 JSON 或等宽文本。
- 域名详情抽屉：
  - 保留“注册局数据”区块（位于名称服务器之后、账号之前），作为“注册局参考与对比”承载长期快照与实时查询结果：已有本地快照（含旧名称服务器缓存部分快照）直接展示并对比，不自动查询；无快照且为兜底对象（账号 API 不可用、到期缺失、名称服务器未知/为空或注册商不提供转移锁）打开抽屉时自动调用一次 `POST /domains/:id/whois`（`refresh:false`），无快照且字段完整健康的域名不自动查询，可手动“查询注册局数据”；名称服务器区块对缺少注册商 NS 的域名继续显示精简只读参考。对比区展示“一致/有差异/仅注册局提供/仅 API 提供/不可比较”汇总与各字段对比，完整公开字段复用 `WhoisDetails`（长期快照无 `raw` 时不显示原始响应折叠）。手动“刷新注册局数据”以 `refresh:true` 强制查询并忽略冷却；刷新中/失败保留旧快照、旧对比与旧时间并显示脱敏错误。确定性结果写入/更新 `registry_domain_cache` 完整公开快照并同步刷新列表兜底与详情；失败不覆盖旧值。不改变主 NS、导出、统计、筛选/排序或写入回读语义。详见 [注册局基本信息兜底与对比设计](registry-domain-fallback.md)。
  - 查询/重新查询调用 `POST /domains/:id/whois`，已有结果时传 `refresh: true`；标题右侧提供“在工具页打开”链接跳转 `/whois?domain=<name>`。
  - 查询结果复用 `WhoisDetails`，切换或关闭域名时重置并忽略先前请求。
- 域名页批量条：
  - 工具栏不重复提供入口；批量条“注册局查询（N）”跳转 `/whois?domains=...` 并预填当前勾选域名（含只读账号域名）。
  - 原批量弹窗 `WhoisBatchDialog` 移除，不再保留第二套批量界面。

**表格复用要求**

- 已经按仓库门禁加载 `admin-console-design`、`frontend-design`，阅读 [DESIGN.md](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md) 与 [可复用表格组件说明](../../apps/web/src/components/table/README.md)。
- 参考实现：
  - 页面数据表参考 `apps/web/src/pages/DomainTable.tsx` 与 `AccountsPage.tsx` 的 `.data-table`、列宽协议、可点击行、显示选项与列显隐偏好写法；本页结果表的无选择列/操作列布局参考 `AccountImportDialog.tsx` 的 `ImportRawTable`/`RemovedAccountsTable`。
  - 复用 `DisplayPanel`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`、`FillerBodyCell`、`tableMinWidth`、`.data-table`、`.table-card`、`.table-scroll`、`.import-cell-text`、`.domain-open`/`.domain-name`、`WhoisStatusBadge`、`Icon`、`ToastProvider`。
  - 与参考实现的差异：结果表为页面级表格，无选择列与操作列；域名列使用 `.domain-open` 按钮打开详情抽屉；列配置使用 `useWhoisResultTablePrefs` 支持可选列显隐/顺序/列宽持久化，默认展示较完整字段并允许横向滚动；所有数据列可拖动表头整格调整顺序（与域名表/账号表共用 `useColumnOrderDrag`，显示选项“列顺序”页签提供上移/下移与恢复默认列顺序，默认打开“显示列”页签）。
- 列配置集中放入 `apps/web/src/lib/table-prefs.ts`（`WHOIS_RESULT_COLUMNS`、`WHOIS_OPTIONAL_COLUMNS`、`useWhoisResultTablePrefs`），不新增私有表格样式或一次性 `.xxx-table` CSS。
- 所有表格几何与窄屏适配按仓库验收清单执行，包括列宽与 `<th>` 一致、填充列吸收剩余宽度、表头与列宽把手不重叠、长文本省略并提供 `title`/展开、方向键/拖拽/恢复持久化、表头拖动调整列顺序（不误触排序/列宽/状态说明、Esc 取消、刷新持久化与旧偏好迁移）、显隐切换与恢复默认持久化。

### 限制、安全与隐私

| 项目 | 取值或策略 |
|---|---|
| 单次批量上限 | 500 个非空条目，`MAX_WHOIS_BATCH = 500` |
| 单域名输入上限 | 300 字符 |
| 批量并发 | 设置页 `whois.concurrency` 全局配置 `1–32`，默认 `2`；创建任务时读取并固化，重试沿用任务值 |
| 单次网络超时 / 单域名上限 | `8000 ms` / `20000 ms` |
| 结果缓存 | 内存，TTL 1 小时，最多 1000 条，仅缓存已注册与未注册；历史不作为缓存来源 |
| IANA Bootstrap 缓存 | 内存，TTL 24 小时，失败负缓存 5 分钟，失败保留旧值 |
| 原始响应保留 | 仅内存单域名响应；单条上限 200000 字符；批量任务项与 SQLite 历史均不保存 `raw`；不写日志、不进历史与 CSV |
| 查询历史 | 本地 SQLite `whois_jobs` / `whois_job_items`，保存任务摘要与结构化公开结果（不含 `raw` 与完整联系人）；默认保留，支持分页/搜索/筛选/详情/导出/删除/清空；启动时把遗留 `running` 标记为 `interrupted` |
| 注册局快照 | 本地 SQLite `registry_domain_cache`，保存域名详情确定性查询得出的完整归一化公开字段（`registered`/`not_registered`，不含 `raw`/`cached` 与完整联系人）；长期有效、不自动过期、仅手动刷新更新；新表无快照时只读回退旧 `registry_nameserver_cache` 转为 `partial=true` 部分快照 |
| 任务保留 | 内存仅当前或最近一次任务，进程重启后丢失；历史记录持久化，重启后仍可查看，未完成任务显示中断原因 |
| 联系信息 | 仅返回注册商公开联系方式与 `abuseEmail`；不返回完整联系人对象，不落盘 |
| 请求保护 | `POST` 均走全局认证与 CSRF 校验；请求体沿用全局 1 MB 上限 |
| 外部请求安全 | 域名限定为经校验的可注册域名；RDAP 地址只来自 IANA Bootstrap；不跟随 RDAP 链接；WHOIS referral 的主机与解析地址由 `rdapper` 校验 |
| 日志 | 仅记录任务 ID、数量、耗时、归一化错误码与脱敏错误摘要；不记录原始响应、邮箱或完整注册人信息 |

- 服务端不保存或接触任何注册商 API 凭据；本功能不使用 `provider_accounts` 凭据。
- 批量任务中用户可粘贴任意公网域名；不得接受 IP、URL 中的其他协议或带认证信息的地址，归一化失败的一律进入 `invalid` 行，不发起请求。
- 导出的 CSV 对外部来源文本做公式注入防护；浏览器下载成功与否由前端统一提示，失败时展示 `ApiError.message`。

### 失败处理与恢复

- 单域名查询失败、超时或限流只影响该次结果，不写入缓存；用户可重新查询或切到工具页批量重试。
- 批量查询的单域名失败、超时或限流只影响该行，任务继续执行；用户可稍后重试失败或超时项，重试不改变 `not_registered`、`invalid` 或已成功项。
- `rdapper` 的 RDAP 失败会按其策略回退 WHOIS；两者都失败时返回带错误码的 `failed` / `timeout`，不伪造注册数据；`attempts` 保留每一步失败信息供详情排障。
- IANA Bootstrap 不可达时使用旧缓存；无旧缓存时本批直接走 WHOIS，避免每个域名重复等待同样的网络超时。
- 离开工具页、切换页签或刷新页面不影响服务端批量任务；重新进入 `/whois` 读取 `current` 即可恢复。服务重启后内存任务与缓存丢失，前端将 `current: null` 视为无任务，不重放旧请求；历史记录保留，启动恢复把运行中任务标记为 `interrupted` 并为未完成项写入 `INTERRUPTED` 失败原因，已完成结果与历史导出保持可用。
- 服务关闭时 `dispose()` 停止调度并中止在途查询，不把中断写入内存任务状态；历史状态由下次启动恢复统一收敛为 `interrupted`。
- 历史写入失败不使内存查询失败，记录脱敏日志并可继续完成任务；运行中历史记录拒绝删除、批量删除、清空与导出（`409 WHOIS_JOB_RUNNING`）。

### 验收与验证

- 自动化测试不访问外网：通过依赖注入替换 `rdapper` 的 `lookup` 与 Bootstrap 拉取函数，用 fixture 覆盖以下场景：
  - RDAP 已注册、RDAP 明确未注册、RDAP 不可用时 WHOIS 回退、WHOIS 未找到文本、WHOIS 空响应与无法解析。
  - 超时、限流、拒绝访问、无可用服务、无效域名、裸公共后缀、意外异常；断言任何失败或超时都不会映射为 `not_registered`。
  - 字段映射：注册局、经销商、注册商联系方式与地址拼接、状态说明、删除日期、转移锁派生、DNSSEC DS 记录、Name Server IP、WHOIS/RDAP 服务器、IDN 名称、查询尝试路径；断言不返回完整联系人对象。
  - 输入归一化、URL 与 `www.` 处理、去重与输入顺序、非法项保留、500 条上限、空白输入拒绝。
  - 缓存命中、TTL 过期、强制刷新、未缓存失败项、容量上限淘汰；数据库未新增表或迁移。
  - 单任务约束、`WHOIS_JOB_ACTIVE`、进度汇总不变量、重试只重置 `failed`/`timeout`、运行中导出拒绝、CSV 转义、公式注入防护与新增列、重启后 `current` 为 `null`。
  - 路由层认证与 CSRF、`whois/lookup` 的请求校验/缓存/刷新/无效域名、`domains/:id/whois` 的 `404` 与 `200` 失败结果、错误模型结构。
- 手动联网冒烟(不进入自动化测试，也不把结果写入仓库)：构建后在实际入口 [http://127.0.0.1:8765/](http://127.0.0.1:8765/) 走查：
  - 从侧边栏打开注册局查询工具页；单域名查询一个 `.com` 与一个 WHOIS 回退域名(如 `.io`)，核对全部新增字段、EPP 状态说明、Name Server IP、DS 记录、查询尝试路径、原始响应与缓存命中/重新查询。
  - 批量查询多个域名（含无效行），核对进度、汇总、结果表新增列、状态筛选、显示选项显隐/排序/列宽持久化、行详情抽屉与“在单域名查询中打开”。
  - 从域名页批量条进入工具页，验证批量条预填勾选域名且工具栏没有重复入口；在域名详情抽屉查询并点击“在工具页打开”验证预填单域名页签。
  - 关闭/重新进入工具页验证任务恢复；导出 CSV 检查 UTF-8 BOM、新增列与转义；检查浏览器控制台、网络请求与服务端日志无异常，日志不出现原始响应或邮箱；按项目表格验收清单记录列宽、截断、键盘、空态与粘性背景结果。
- 执行 `pnpm check` 与 `pnpm build`；界面改动按仓库要求由用户在实际入口验收后再提交，验收前保留工作区改动。

### 预计涉及文件

- 服务端：`apps/server/package.json`、`pnpm-lock.yaml`、`apps/server/src/whois/lookup.ts`、`apps/server/src/whois/jobs.ts`、`apps/server/src/whois/csv.ts`、`apps/server/src/routes/whois.ts`、`apps/server/src/app.ts`，以及对应测试 `apps/server/test/whois-*.test.ts`。
- 共享契约：`packages/shared/src/whois.ts`、`packages/shared/src/whois.test.ts`、`packages/shared/src/index.ts`。
- 前端：新增 `apps/web/src/pages/WhoisToolPage.tsx`、`apps/web/src/components/WhoisDetails.tsx`、`apps/web/src/components/WhoisResultTable.tsx`、`apps/web/src/components/WhoisDetailDrawer.tsx`；修改 `apps/web/src/components/DomainDrawer.tsx`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/components/AppShell.tsx`、`apps/web/src/App.tsx`、`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/lib/table-prefs.ts`；删除 `apps/web/src/components/WhoisBatchDialog.tsx`；未新增表格样式或私有单元格 CSS。
- 文档：本设计文档、`README.md` 功能说明与文档索引、`docs/design/api-contract.md` 端点契约、`docs/architecture.md` 模块说明、`docs/runbook.md` 出站网络说明、`docs/design/frontend-table-design.md` 与 `apps/web/src/components/table/README.md` 参考入口、`DESIGN.md`。
- 原版不涉及 `apps/server/src/db/schema.ts` 与数据库迁移文件；2026-12-20 扩展新增 `0007_whois_history.sql` 与 `whois_jobs` / `whois_job_items` 表，仍不涉及 `domains` 表字段与注册商凭据。

### 实现结果(2026-12-15 改版)

> 说明：以下为 2026-12-15 当日的实现与验收记录；其中域名页工具栏入口与旧名称已于 2026-12-20 调整，见文末“入口与命名调整”。

- 共享契约扩展：`packages/shared/src/whois.ts` 新增公开字段、嵌套结构（状态说明、DS 记录、Name Server IP、查询尝试路径）与 `whoisLookupRequestSchema`，保留原字段兼容并继续不返回完整联系人对象。
- 服务端：`whois/lookup.ts` 完成新增字段映射与 `transferLock` 派生；`whois/csv.ts` 导出新增列与尝试路径摘要；`routes/whois.ts` 新增 `POST /api/v1/whois/lookup`；`whois/jobs.ts` 空项同步新增字段；测试新增字段映射、失败尝试路径、新端点校验与 CSV 新列断言（server 195 项）。
- 前端：新增懒加载 `pages/WhoisToolPage.tsx`（批量与单域名页签、显示选项、任务恢复、详情抽屉）、`components/WhoisDetails.tsx`、`components/WhoisResultTable.tsx`、`components/WhoisDetailDrawer.tsx`；侧边栏“操作 → WHOIS 查询”与 `/whois` 路由接入；域名页工具栏与批量条跳转工具页并预填勾选域名；详情抽屉复用 `WhoisDetails` 并增加“在工具页打开”；删除 `components/WhoisBatchDialog.tsx`。
- 实际入口 [http://127.0.0.1:8765/](http://127.0.0.1:8765/) 使用新构建的本地回环免密实例（PID 15708）走查，结果如下：
  - 侧边栏“WHOIS 查询”进入 `/whois`；页签切换、跨页签草稿保留与 `?domain=` 单查预填聚焦正常。
  - 单域名查询：`example.com` 真实 RDAP 成功，展示注册商、日期、转移锁、EPP 状态、名称服务器、DNSSEC DS 记录、RDAP 服务器、查询尝试路径与原始响应，ASCII 域名不重复显示 Punycode；`example.io` 真实 WHOIS 回退成功，展示经销商、注册商网站/邮箱/电话、WHOIS 服务器、隐私保护等；`cnnic.cn` 真实 WHOIS 成功，展示中文注册商、WHOIS 服务器与状态；切换到新域名时旧结果清空；`example.io` 缓存命中显示“缓存命中”与原查询时间，强制“重新查询”后缓存标记消失并更新查询时间，referral 读取超时时显示警告且不误判。空输入点击查询显示就地错误并聚焦输入框。
  - 批量查询：`example.org`、`example.io`、`bad input` 完成后显示 3 条结果与新增列（注册局、注册时间、更新时间、名称服务器、域名状态、滥用邮箱、DNSSEC、查询时间、耗时），`invalid` 行的耗时不显示伪耗时；刷新页面后通过“查看上次结果（3 条）”恢复结果；筛选“查询超时（0）”显示空态并可清除；导出 CSV 提示文件名 `domain-dashboard_whois_2026-12-15_2340.csv`；点击行打开详情抽屉并可“在单域名查询中打开”。
  - 域名页：勾选两个域名后批量条“WHOIS 查询（2）”跳转 `/whois?domains=...` 并预填；工具栏“WHOIS 查询”跳转 `/whois`；详情抽屉查询 `accessoireheritagemeta.com` 真实 RDAP 成功，“在工具页打开”跳转 `/whois?domain=accessoireheritagemeta.com` 并预填、聚焦单域名输入。
  - 表格实测量测（1280 视口）：默认 15 列列宽与 `<th>` 渲染宽度一致；默认与全部 15 列最小宽度下表头文案不溢出、与列宽把手重叠面积 0、表头/表体单元格子元素越界 0、截断元素均带 `title`；键盘方向键 +8px、Home 最小、Enter 恢复只改目标列；拖拽 +40px 只改目标列，双击恢复；显示选项切换“WHOIS 服务器”列刷新后保持；隐藏可选列后固定 6 列加填充列吸收容器剩余宽度（1280 视口 8px），`恢复全部默认` 恢复默认列宽与可见列；页面无横向溢出，表格在 `.table-scroll` 容器内横向滚动（1280 容器 966px / 表 2332px；390 模拟视口容器 364px / 表 2332px，页面无溢出）。
  - 浏览器控制台错误 0；服务端输出日志错误级别 0，`data/server-whois.err.log` 0 字节。
- 自动化验证：`pnpm check` 通过（shared 22 项、server 195 项、ops 13 项、windows 打包 5 项）；`pnpm build` 通过并满足首屏预算检查（入口 351.76 kB minified / 108.93 kB gzip）。

### 入口与命名调整（2026-12-20）

- 用户确认：界面名称由“WHOIS 查询”统一调整为“注册局查询”；范围仅改界面与入口，`/whois` 路由、服务端 API、CSV 文件名前缀与表格列/列宽偏好保持不变。
- 入口调整：移除 `DomainsPage.tsx` 工具栏的“WHOIS 查询”按钮（与侧边栏入口重复），保留侧边栏“操作 → 注册局查询”主入口与底部批量条“注册局查询（N）”；批量条跳转 `/whois?domains=...` 并预填勾选域名的行为不变。
- 文案与无障碍：`AppShell.tsx` 侧边栏/面包屑、`WhoisToolPage.tsx` 页面标题/页签组/任务状态与提示/筛选控件、`WhoisResultTable.tsx` 结果表区域与 `caption`、`WhoisDetailDrawer.tsx` 详情抽屉标签、服务端 `WHOIS_JOB_ACTIVE` 冲突提示统一改为“注册局查询”。“WHOIS 服务器”列、“WHOIS”来源徽标与协议尝试阶段“WHOIS 查询”保留原义。
- 文档同步：`DESIGN.md`、`README.md`、`docs/architecture.md` 与本设计文档更新；小范围界面/文案改动按 Spec 规范裁剪，不新建 spec。
- 验证：
  - `pnpm check` 通过（shared 32、server 373 通过/2 跳过、desktop 21、web 47、ops 30、windows 5、electron 6；Biome 0 error / 224 条既有 warning）；`pnpm build` 通过，首屏预算 `assets/index-DwY7g8DV.js` 361.17 kB minified / 111.76 kB gzip。
  - 使用当前构建与数据库副本在临时回环免密实例走查：域名页侧边栏为“注册局查询”、工具栏已无重复入口；勾选 `accesmotofrplus.com` 与 `accessoireheritagemeta.com` 后批量条显示“注册局查询（2）”，点击跳转 `/whois?domains=...` 并预填 2 个域名；开始查询后完成 2/2，进度/筛选/结果表/详情抽屉的无障碍名称与可见标题均为注册局查询，结果仍展示注册局、名称服务器与 EPP 域名状态（`accesmotofrplus.com` 返回 `ns1.ultahost.com` 至 `ns4.ultahost.com` 与 `ok`）；`/whois?domain=...` 单查页签预填正常；浏览器控制台 0 错误，临时服务 stderr 0 错误（仅 `DD_AUTH_MODE=off` 预期提示），临时实例与数据副本已清理。
  - 实际入口 `http://127.0.0.1:8765/` 已通过 `node scripts/ops.mjs restart` 重启，`pnpm ops status --json` 显示 `running: ok`、`buildChanged: false`、局域网密码模式；8765 返回的 `DomainsPage`、`WhoisToolPage` 与入口资源均含“注册局查询”且不含旧批量条文案“WHOIS 查询（”。8765 当前需密码登录，未在已登录页面完成实际入口 UI 走查（已用同一构建的临时免密实例完成），待在用户登录后的实际页面验收确认。

### 并发状态与查询历史扩展结果（2026-12-20）

- 新增设置项 `whois.concurrency`（1–32，默认 2），设置页增加“注册局查询”分组；批量任务 `WhoisJob.concurrency` 固化创建时并发，`WhoisBatchItem.startedAt` 记录项开始时间，重试沿用任务并发。
- 新增 `whois_jobs` / `whois_job_items` 表与迁移 `0007_whois_history.sql`，逐项落库结构化公开结果（不含 `raw` 与完整联系人）；服务启动恢复把遗留 `running` 置为 `interrupted`，未完成项写为 `failed(INTERRUPTED)`，已完成项保留。
- `/whois` 新增“查询历史”页签与并发状态区：任务视图展示并发上限、运行中/排队、当前槽位域名与各自耗时、空闲槽位、整体进度与总耗时；历史页签支持分页、状态筛选、任务 ID/域名搜索、详情（复用结果表/显示选项/行详情抽屉，无原始响应）、CSV 导出、回填域名、单条/批量删除、清理全部与运行中保护；新增接口与错误语义见 [API 契约](api-contract.md)。
- 验证：`pnpm check` 与 `pnpm build` 通过（首屏预算 367.53 kB / 113.26 kB gzip）；实际入口 8765 已重启并验证最新构建资源，完整 UI 走查在临时回环免密实例的同一构建上完成，证据与 1280/1440 量测结果见 [注册局查询并发状态与查询历史设计](whois-history-concurrency.md) 与 [SPEC-0021](../specs/0021-whois-history-concurrency.md)；8765 密码登录后的实际页面待用户验收。
