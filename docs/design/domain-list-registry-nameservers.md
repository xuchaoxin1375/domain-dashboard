# 域名列表注册局名称服务器兜底与缓存

- 状态：Implemented（2026-12-24 用户确认：仅名称服务器列；长期持久缓存，直到用户手动刷新；兜底浅色并说明为上次查询结果；已实现并通过检查、构建与实际入口验证，证据见 `C:/Users/Administrator/Desktop/code_demo/domain-list-registry-ns-evidence-20261224/verification-summary.md`；2026-12-26 由 [SPEC-0043](../specs/0043-registry-domain-fallback.md) 扩展为注册局基本信息快照与对比：字段扩至到期/名称服务器/转移锁三列、新表 `registry_domain_cache` 完整公开快照、接口 `POST /api/v1/domains/registry-snapshots` 与字段 `registryDomain`，旧 `registry_nameserver_cache` 保留只读回退为部分快照）
- 日期：2026-12-24
- 关联：[SPEC-0037](../specs/0037-domain-list-registry-nameservers.md)、[注册局基本信息兜底与对比设计（SPEC-0043）](registry-domain-fallback.md)、[注册局名称服务器参考](registry-ns-reference.md)、[注册局名称服务器参考（SPEC-0013）](../specs/0013-registry-ns-reference.md)、[Wix 账号域名资产自动发现与到期续费接入](wix-premium-assets.md)、[域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

> 本文件记录 2026-12-24 SPEC-0037 当时的“仅名称服务器列 / `registryNameservers` / `POST /api/v1/domains/registry-nameservers`”实现与验证。2026-12-26 起当前实现与契约以 [注册局基本信息兜底与对比设计](registry-domain-fallback.md) 与 [SPEC-0043](../specs/0043-registry-domain-fallback.md) 为准；旧表仍作为只读回退来源保留。

## 背景与目标

Wix（Premium Assets V2）与 Ultahost 的注册商 API 不返回当前委派名称服务器，域名列表的“名称服务器”列一直显示 `—`。现有 [注册局名称服务器参考](registry-ns-reference.md) 只在详情抽屉内按需查询并展示注册局 WHOIS/RDAP 参考；用户希望把这套只读参考扩展到域名列表，并满足：

- 列表中缺少注册商 API 名称服务器的域名，用注册局 RDAP/WHOIS 返回的名称服务器作兜底；不改变主字段、导出、统计、筛选、排序或写入回读语义。
- 兜底值使用更浅的文字颜色，与 API 正常返回的名称服务器区分；同时通过 `title`、可访问名和窄屏卡片文字明确标注“注册局参考”，并说明它是上次查询的结果。
- 结果长期持久化缓存，列表加载只读本地缓存，不自动刷新注册局数据；只有用户主动刷新（详情抽屉“刷新参考/重新查询”）才更新缓存。首次访问或上次查询失败的域名在后台按当前页补齐一次，之后一直使用缓存。

## 非目标

- 不兜底名称服务器以外的字段（到期、状态、锁定、隐私、注册商、注册日期、DNSSEC 等），不改域名详情、导出列、统计口径或筛选选项。
- 不把参考值写入 `domains.nameservers_json`、`flags_json`、NS 预览当前值、编辑输入框、操作结果或 `READBACK_UNVERIFIED` 判定。
- 不在 `GET /api/v1/domains` 请求内同步调用注册局；不为未查看的域名或整库预取注册局数据。
- 不做 TTL 自动过期或后台定时刷新；缓存结果不会因时间推移被自动覆盖。
- 不新增注册商适配器、DNS 解析、第三方 WHOIS 服务或浏览器自动化数据源；不改变 WHOIS 工具页、批量任务与查询历史行为。
- 不改变详情抽屉“注册局参考”的既有布局与手动刷新交互，也不改变“注册局数据”区块查询完整公开字段的能力；自动查询规则调整为“仅无长期缓存时自动查询一次”，已有缓存时直接展示上次查询结果，避免打开详情就绕过长期缓存自动刷新。

## 关键决策与替代方案

### 列表只读本地缓存，缺失由客户端按当前页异步补齐

- 列表 API 只读取 SQLite 中的紧凑缓存并返回；没有缓存时返回 `null`，不阻塞列表响应。
- 前端拿到当前页数据后，仅对 `nameserversKnown === false` 且缓存缺失的域名发起一次批量补齐请求 `POST /api/v1/domains/registry-nameservers`，把结果合并回当前列表查询缓存，不整表重拉。
- 已有缓存（`available` / `empty` / `not_registered`）不再自动请求注册局，无论缓存多久。
- 替代方案 A（在列表接口内同步查询）：首屏与每次翻页/筛选都会被外部 RDAP/WHOIS 延迟与超时拖慢，否决。
- 替代方案 B（前端逐行调用现有 `/domains/:id/whois`）：N 个域名产生 N 个请求，且服务端 1 小时缓存只在内存、重启即失效，列表每次重启后都会重新访问注册局，否决。
- 替代方案 C（服务端后台任务全量预取）：会为未查看的域名放大外部请求并引入任务状态/轮询，超出当前按需范围，否决。

### 长期持久化缓存与手动刷新

- 新表 `registry_nameserver_cache` 以规范化域名为键，只保存紧凑结论：`kind`（`available` / `empty` / `not_registered`）、名称服务器列表、来源（`rdap` / `whois` / `null`）、上次查询时间与更新时间；不保存完整 WHOIS 结果、原始响应或联系人。
- 缓存没有过期时间。同一域名一旦写入确定性结论，后续列表加载、翻页、筛选和批量接口都直接返回该缓存，不访问注册局。
- 只缓存确定性结论（`registered` 有/无 NS、`not_registered`）；超时、限流、网络失败等非确定性结果不写入缓存，列表保持 `—` 或旧值，下次列表加载可重试。
- 打开域名详情时，若该域名已有长期缓存（`registryNameservers` 非空）：详情“注册局参考”直接展示缓存的来源、上次查询时间、host 列表与延迟说明，不自动访问注册局；只有用户点击“刷新参考/重新查询”才以 `refresh: true` 请求 `POST /api/v1/domains/:id/whois` 重新查询。成功后完整结果仍用于详情展示，同时把紧凑结论写入/覆盖持久缓存，并让列表与详情重新读取本地缓存；失败不覆盖旧缓存并保留旧参考。
- 打开域名详情时若尚无长期缓存（或上次查询失败未写入缓存）：沿用既有自动查询规则 `refresh: false` 自动查询一次；得到确定性结果时同步写入长期缓存并刷新列表，失败展示错误与“重新查询”入口。
- “注册局数据”区块仍按需查询完整公开字段；已有长期缓存但未查询完整数据时显示“尚未查询该域名数据”，与紧凑名称服务器参考互不替代。
- 替代方案（TTL 过期后后台刷新）：会在用户未要求时更新参考值，且与“直到用户手动要求刷新”的确认口径冲突，否决。
- 替代方案（仅复用内存缓存）：无法跨重启保留，列表每次重启后会重新访问注册局，否决。

### 批量补齐的边界与去重

- `POST /api/v1/domains/registry-nameservers` 仅接受域名 ID（1–200 个），服务端重新读取域名并只处理 `nameserversKnown === false` 的域名；未知 ID 或名称服务器已知的域名直接忽略。
- 服务端对已有缓存的域名直接返回缓存，不调用注册局；只对缺失缓存的域名调用 `WhoisService.lookup()`，复用现有 RDAP 优先 / WHOIS 回退与超时边界。
- 服务端对同一域名的并发补齐去重；批量内使用小并发（2）访问注册局。
- 批量响应逐域名返回 `registryNameservers`（可为 `null`）与 `errorCode`；单项失败不影响其他项，也不返回 HTTP 5xx。

### 展示与来源区分

- 参考实现：`apps/web/src/components/DomainTable.tsx` 的名称服务器单元格与窄屏卡片详情，以及 `apps/web/src/components/DomainDrawer.tsx` 的“注册局参考”来源文案。
- 复用原语：`.data-table`、现有 `.ns-cell`、`.subtle`、`title`、`formatDateTime()`、`DomainTable` 现行列模板与卡片 `detail-pairs`；不新增列、不新增表格/私有单元格布局。
- 差异：仅当 `nameserversKnown === false`、API `nameservers` 为空且缓存 `kind === "available"` 时，名称服务器单元格显示第一个参考 host（多个时追加 `+N`），增加 `.ns-cell.is-registry-fallback` 使用 `--c-text-3`（API 值仍为 `--c-text-2`）；`title` 与 `aria-label` 写明“注册局参考（非注册商 API 返回）”、来源、上次查询时间与“可能有延迟”，完整 host 列表在 `title` 中，并提示可点开详情查看或刷新；窄屏卡片在值后追加“（注册局参考）”。
- 可访问性：单元格内提供 `sr-only` 文字说明“注册局参考”与上次查询信息；点击行或编辑按钮打开详情抽屉，在那里查看来源、上次查询时间、完整 host 列表、延迟说明并手动刷新。
- 缓存为 `empty` / `not_registered`、查询失败或未命中时保持现有 `—` 与 API 限制说明，不额外堆叠错误文案；详情抽屉仍是刷新与查看完整注册局数据的入口。
- 颜色对比：`--c-text-3`（`#626872`）对白色背景约 5.9:1，满足小字号正文 4.5:1；来源区分不只依赖颜色（`title`、`aria-label`、`sr-only`、窄屏可见文字与详情入口）。

## 数据与接口

- 共享契约（`packages/shared`）：
  - `DomainSummary` 增加 `nameserversKnown: boolean`（由 `flags.nameserversKnown !== false` 计算，服务端 `toSummary` 输出）。
  - 新增 `RegistryNameservers`：`{ kind: "available" | "empty" | "not_registered"; nameservers: string[]; source: "rdap" | "whois" | null; fetchedAt: string }`，`fetchedAt` 即上次查询时间。
  - `DomainListItem = DomainSummary & { registryNameservers: RegistryNameservers | null }`；`GET /api/v1/domains` 的 `items` 使用该结构，`registryNameservers` 仅对 `nameserversKnown === false` 的域名返回缓存值，其余为 `null`。
  - `DomainDetail` 同样增加 `registryNameservers: RegistryNameservers | null`；`GET /api/v1/domains/:id` 读取同一长期缓存，供详情抽屉直接展示上次查询结果并判断是否需要自动查询。
  - 新增批量请求/响应：`POST /domains/registry-nameservers`，请求 `{ domainIds: string[] }`（1–200），响应 `{ items: Array<{ domainId, registryNameservers, errorCode }> }`。
- SQLite 迁移 `0012_registry_nameserver_cache.sql`：

```sql
CREATE TABLE IF NOT EXISTS registry_nameserver_cache (
  domain TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  nameservers_json TEXT NOT NULL DEFAULT '[]',
  source TEXT,
  fetched_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
```

- 服务端新增 `apps/server/src/domains/registry-nameservers.ts`（服务 + 缓存读写 + 批量补齐），在 `app.ts` 创建并注入域名路由与 WHOIS 路由；路由层负责鉴权、参数校验与契约，不直接访问外部注册局。
- `POST /api/v1/domains/:id/whois` 在现有 `WhoisService.lookup()` 返回后，若结果为确定性结论则写入/更新缓存；失败或超时不覆盖旧缓存。详情查询本身仍返回完整 `WhoisLookupResult`，不能用紧凑缓存替代“注册局数据”区块。
- `GET /api/v1/domains` 只读缓存，不触发 `WhoisService.lookup()`；`matchDomains`、详情、统计、导出仍使用既有 `DomainSummary` 字段，`nameservers` 保持原语义。

## 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant L as 域名列表页
  participant API as GET /api/v1/domains
  participant B as POST /domains/registry-nameservers
  participant S as RegistryNameserverService
  participant DB as SQLite registry_nameserver_cache
  participant W as WhoisService
  participant R as 注册局 RDAP/WHOIS
  participant D as 域名详情抽屉

  U->>L: 打开/刷新域名列表
  L->>API: 读取当前页域名
  API->>S: 读取 nameserversKnown=false 域名的本地缓存
  S->>DB: SELECT 缓存
  DB-->>S: 返回已有缓存或无
  API-->>L: items（含 registryNameservers）
  L->>L: 立即展示 API 名称服务器、浅色注册局兜底或 —
  opt 当前页存在无缓存的 NS 限制域名
    L->>B: domainIds（仅无缓存的域名）
    B->>S: resolveMany(domainIds)
    loop 每个域名（并发 2，同域名去重）
      S->>DB: 读取缓存
      alt 已有缓存（长期有效）
        S-->>B: 直接返回缓存，不访问注册局
      else 无缓存
        S->>W: lookup(domain)
        W->>R: RDAP 优先，必要时 WHOIS 回退
        R-->>W: 结果
        alt registered / not_registered（确定性）
          S->>DB: UPSERT 紧凑结论（fetchedAt=查询时间，无过期时间）
        else 超时/失败/限流
          S->>S: 不写缓存，返回 errorCode
        end
      end
    end
    B-->>L: items（registryNameservers / errorCode）
    L->>L: 合并结果到当前列表查询缓存，不整表重拉
  end
  U->>D: 点击行打开详情
  D->>API: GET /api/v1/domains/:id（读取同一缓存）
  alt 已有 registryNameservers 缓存
    D->>D: 直接展示来源、上次查询时间与 hosts；不自动访问注册局
  else 尚无缓存
    D->>W: POST /domains/:id/whois（refresh=false，自动查询一次）
    W->>R: RDAP/WHOIS
    R-->>W: 结果
    W-->>D: 完整 WhoisLookupResult（确定性结果同步写入持久缓存）
  end
  opt 用户点击“刷新参考/重新查询”
    D->>W: POST /domains/:id/whois（refresh=true 绕过内存缓存）
    W->>R: 重新查询注册局
    R-->>W: 新结果
    W-->>D: 完整 WhoisLookupResult
    alt 确定性结果
      W->>S: 写入/更新持久缓存（服务端路由完成）
      D->>L: 失效并重取本地域名详情与列表，浅色兜底与上次查询时间更新
    else 失败/超时/限流
      S->>DB: 保持旧缓存不变；详情保留旧参考并显示刷新失败
    end
  end
```

## 状态矩阵（名称服务器列）

| 域名状态 | 缓存状态 | 列表展示 | 外部请求 |
| --- | --- | --- | --- |
| `nameserversKnown === true` | 不适用 | 现有 API NS（`--c-text-2`），无兜底 | 无 |
| `nameserversKnown === false`，无缓存（从未查询或上次失败） | 无 | 现有 `—` 与限制说明；批量返回后更新 | 当前页触发一次批量补齐；失败不写缓存，下次加载可重试 |
| `nameserversKnown === false`，已有 `available` 缓存 | 有 | 浅色参考 host（`--c-text-3`），`title`/`aria-label` 含来源、上次查询时间、延迟说明；点击行查看详情与手动刷新 | 无（长期不自动刷新） |
| `nameserversKnown === false`，已有 `empty` / `not_registered` 缓存 | 有 | `—` 与现有说明 | 无（长期不自动刷新；详情可手动刷新） |
| 手动刷新成功且为 `available` | 更新 | 浅色参考 host 与新的上次查询时间原位更新 | 仅用户触发 `refresh: true` 一次 |
| 手动刷新失败 | 保留旧值或无 | 保留旧参考与旧查询时间；无缓存则仍为 `—`；错误在详情内展示 | 仅用户触发一次，不自动重试 |
| 打开详情：已有缓存 | 有 | 直接显示“注册局参考”与“上次查询”时间、来源与 hosts；详情自动查询跳过 | 无 |
| 打开详情：无缓存 | 无 | 先显示“正在查询注册局参考…”，自动查询一次；确定性结果写入缓存 | 一次 `refresh: false` 自动查询 |

## 错误、恢复与风险边界

- 注册局限流、超时、网络失败、不支持该 TLD 或返回无效内容时不缓存失败，不覆盖旧缓存，不把参考展示为成功；列表行保持旧值或 `—`。
- 批量接口整体失败（网络/401/校验失败）时不影响已加载列表；下次加载重新尝试，详情抽屉可手动查询与刷新。
- 前端只对当前页无缓存的域名发起一次批量请求；窗口聚焦等触发的列表重取若仍失败且无新状态，不循环重试。
- 删除账号/域名后缓存行不级联删除；缓存以域名为键且只含公开注册局名称服务器摘要，残留不影响其他账号。若同一域名再次出现，可复用缓存，直到用户在详情中手动刷新。
- 迁移只新增表，不修改既有表；回滚代码可保留该表，无破坏性变更。应用到真实实例前备份数据库。

## 验证计划

- 服务端单测与路由测试：列表与详情只读缓存、批量补齐、长期缓存命中不访问注册局、并发去重、失败不缓存且保留旧值、`empty`/`not_registered` 缓存、`nameserversKnown === true` 不参与、跨服务实例持久化（新实例仍命中）、详情 WHOIS 成功更新缓存与失败不覆盖、路由契约与 OpenAPI 快照。
- 前端纯逻辑单测：兜底展示模型（host 列表、`+N`、来源/上次查询时间/延迟 `title`、可访问名）、批量补齐条件（仅无缓存）与结果合并、缓存转换为详情参考块、仅无缓存时自动查询的判断。
- `pnpm check`、`pnpm build`、`pnpm openapi:generate`；记录并行未提交改动导致的既有失败（如存在）与本次文件检查结果。
- 实际入口走查（`http://192.168.1.23:8765/`，保持 `lan`/`password`/`0.0.0.0:8765`）：Wix 账号 10 个域名首次加载后浅色显示注册局参考；刷新/重新进入列表不再产生注册局查询；打开详情直接展示上次查询结果且不自动访问注册局，手动刷新后缓存、详情与列表兜底更新；非 Wix 域名显示 API NS 不变；窄屏卡片与 1280 表格无溢出、控制台与服务端日志无异常；不执行真实 NS 写入。

## 验证结果（2026-12-24）

- 自动检查：`pnpm typecheck` 通过；`pnpm test` 全部通过（shared 66、server 471 通过 + 2 跳过、desktop 21、web 114、ops 30、windows 5、electron 6）；本次修改文件 Biome 0 error；`pnpm openapi:generate` 后契约测试通过；`pnpm build` 通过，首屏 `assets/index-Bck0ZLsH.js` 371.38 kB minified / 114.32 kB gzip。全仓 `pnpm check` 的 lint 阶段仍因并行未提交草稿 `prototype/filter-popover-draft.html` 的 8 个既有 a11y error 退出 1，本次未修改该文件。
- 迁移与长期缓存：`0012_registry_nameserver_cache.sql` 随实际实例重启应用；应用前已备份数据库与 `master.key` 至 `C:/Users/Administrator/Desktop/code_demo/backups/domain-dashboard-pre-registry-ns-20261224-1748`。空缓存首次加载时 10 个 Wix 域名通过一次 `POST /domains/registry-nameservers` 补齐并落库 10 条；重启后重新加载仅 1 个 `GET /domains`，无补齐 POST 与外部查询；随后缓存中按同一机制新增 8 个 Ultahost 域名的补齐记录（最终缓存 18 条，全部 `available`）。
- 详情与手动刷新：已有缓存时打开详情仅 `GET /domains/:id`，无自动 `/whois`，直接显示来源、`缓存命中` 与上次查询时间；点击“刷新参考”后发出 `{"refresh":true}` 的 `POST /whois`，成功后列表与详情时间更新；模拟 503 刷新失败时旧参考、旧 hosts 与旧时间保留并显示“刷新失败 / 模拟刷新失败”。
- 展示与视口：10 行兜底颜色 `rgb(98, 104, 114)`（API NS 为 `rgb(74, 79, 87)`），`+1` 可见且不越界；1700/1280 页面无横向溢出、兜底列宽 180 与表头一致、子元素越界 0；390 卡片显示 `chuck.ns.cloudflare.com, cloe.ns.cloudflare.com（注册局参考）` 且颜色为 `rgb(98, 104, 114)`、页面 390/390 无溢出；Spaceship 账号 50 行 API NS 不变、无兜底与补齐请求；浏览器控制台最终 0 error；当前实例日志 151 条 JSON 中 level≥40 或 status≥400 为 0。未执行真实 NS 写入或 Wix 后台修改。
