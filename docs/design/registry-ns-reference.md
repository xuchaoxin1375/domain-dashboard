# 注册局名称服务器参考

- 状态：Implemented（2026-12-18 用户确认规格并实现验证；`pnpm check`/`pnpm build`、实际入口真实 RDAP 参考、缓存、刷新、失败/刷新失败状态与视口量测通过；原始实现未执行真实 NS 写入；2026-12-24 补充 Wix 自动发现路径因 `flags.nameserversKnown=false` 已继承本参考块，并在 Wix 真实 NS 写入后用作人工核对；2026-12-24 按 [SPEC-0037](../specs/0037-domain-list-registry-nameservers.md) 扩展域名列表浅色兜底与长期缓存；2026-12-26 由 [SPEC-0043](../specs/0043-registry-domain-fallback.md) 扩展为通用注册局基本信息快照与对比：列表兜底扩至到期/名称服务器/转移锁三列、缓存改为 `registry_domain_cache` 完整公开快照并保留旧表部分快照回退，详情对比与状态矩阵见 [注册局基本信息兜底与对比设计](registry-domain-fallback.md)）
- 日期：2026-12-18
- 分支：`main`
- 关联：[SPEC-0013](../specs/0013-registry-ns-reference.md)、[域名列表注册局名称服务器兜底与缓存](domain-list-registry-nameservers.md)、[域名列表注册局名称服务器兜底与缓存（SPEC-0037）](../specs/0037-domain-list-registry-nameservers.md)、[注册局基本信息兜底与对比设计（SPEC-0043）](registry-domain-fallback.md)、[Ultahost 真实接入](ultahost-live.md)、[域名注册局 WHOIS/RDAP 查询设计](whois-lookup.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与目标

Ultahost 官方 Client API 不返回当前名称服务器（NS），因此域名列表、详情与导出中的 NS 按未知处理（`—` / 空）。用户仍需要在详情抽屉里获得一个可参考的当前 NS 线索，用于人工核对或变更前判断；用户已确认：

- 参考值来自注册局 WHOIS/RDAP 查询，明确标注“可能有延迟”。
- 仅在域名详情抽屉显示，列表页继续只读取本地缓存。
- 打开缺少注册商 NS 的域名详情时自动查询（命中服务端 1 小时缓存则直接返回），并支持手动刷新。

本改动把现有 `POST /api/v1/domains/:id/whois` 查询结果以精简形式复用到名称服务器区块旁，作为独立只读参考，不改变注册商 NS、导出字段、统计口径或 NS 写入的未知结果语义。

2026-12-24 扩展（[SPEC-0037](../specs/0037-domain-list-registry-nameservers.md)）：用户进一步确认域名列表也对 `nameserversKnown=false` 的域名显示注册局名称服务器兜底。列表项新增 `registryNameservers` 紧凑缓存（SQLite `registry_nameserver_cache`，长期有效、不自动刷新），表格单元格用更浅的 `--c-text-3` 区分非 API 结果并注明“注册局参考”和上次查询时间，窄屏卡片追加“（注册局参考）”；无缓存项由当前页调用 `POST /api/v1/domains/registry-nameservers` 异步补齐。详情抽屉继续作为查看完整来源/时间与手动刷新的入口：已有长期缓存时直接展示缓存并跳过自动查询，仅无缓存时自动查询一次；用户点击“刷新参考”才以 `refresh: true` 重新访问注册局，确定性结果同步更新该缓存并刷新详情与列表。本节以下 2026-12-18 正文保留作当时实现与验证记录，涉及“不改列表”、仅名称服务器缓存字段名 `registryNameservers` 与 `POST /api/v1/domains/registry-nameservers` 的接口范围已由 [SPEC-0043](../specs/0043-registry-domain-fallback.md) 取代（新字段 `registryDomain`、`POST /api/v1/domains/registry-snapshots`、完整公开快照与三列兜底）；旧 `registry_nameserver_cache` 表仍作为只读回退来源保留。

2026-12-26 扩展（[SPEC-0043](../specs/0043-registry-domain-fallback.md)）：将注册局参考升级为通用注册局基本信息快照与对比层；列表到期时间、名称服务器、转移锁三列对 API 缺失、未知或账号 API 不可用的兜底对象显示浅色注册局参考，详情展示 API 与注册局逐字段对比及完整公开字段，状态矩阵、触发条件与数据模型见 [注册局基本信息兜底与对比设计](registry-domain-fallback.md)。

## 非目标

- 不新增后端接口、数据库表/迁移或持久化字段；不修改 `domains` 表、导出或统计口径。
- ~~不改域名列表、移动卡片或列表 NS 列（仍显示 `—` 并带 API 限制说明）。~~（2026-12-18 初版范围；2026-12-24 已由 [SPEC-0037](../specs/0037-domain-list-registry-nameservers.md) 扩展为列表浅色注册局参考与长期缓存，列表仍不改主 NS、导出、统计与写入回读语义。）
- 不把参考值写入 `domain.nameservers`、NS 预览的当前值、操作结果或 `READBACK_UNVERIFIED` 判定。
- 不增加 DNS NS 解析、第三方 WHOIS API 或浏览器自动化作为运行时数据源。
- 不改变其他注册商的详情加载行为；`nameserversKnown !== false` 的域名打开详情不自动查询 WHOIS/RDAP。
- 不改变现有“注册局数据”区块的手动查询能力与完整字段展示；自动查询复用同一结果状态与请求链路。

## 触发条件与数据来源

- 触发条件：域名详情加载完成且 `domain.flags.nameserversKnown === false`（当前为 Ultahost、Wix；Wix 自动发现路径已采用同一标志，自动继承本行为）。
- Wix 继承（2026-12-24）：`WixProvider` 在当前自动发现路径写入 `flags.nameserversKnown=false`，前端未按注册商分支处理，因此打开 Wix 域名详情同样自动查询一次并在 NS 区块显示“注册局参考”，主 NS、导出、统计与写入回读语义不变。使用现有服务端 WHOIS 链路实测 `brithomehardwareuk.com`、`cloudvapetobaccous.com` 返回 `source=rdap` 及 `chuck.ns.cloudflare.com`、`cloe.ns.cloudflare.com`。同日 `epicesensfr.com` 真实 NS 写入（目标 `alexa.ns.cloudflare.com`/`lou.ns.cloudflare.com`）后注册商 API 回读仍 403、当时操作项记录为 `unknown`（现行规则同类结果记 `presumed_success` 推测成功），用同一注册局查询链路得到上述两个目标 NS，验证了“只读参考可用于人工核对、不替代回读”的定位。
- 数据源：复用现有 `useDomainWhoisLookup()` → `POST /api/v1/domains/:id/whois`，请求体 `{ "refresh": false }`；服务端继续使用 RDAP 优先、WHOIS 回退，并沿用 1 小时内存缓存。
- 自动查询：每次打开域名详情（`domainId` 从空变为该域名，或切换到另一域名）最多自动发起一次；同一次打开期间不因渲染或详情刷新重复发起。关闭或切换域名后旧响应必须被丢弃。
- 手动刷新：参考区块与现有“注册局数据”区块共用 `queryWhois(Boolean(whoisResult))`；已有结果时点击“刷新参考/重新查询”传 `refresh: true` 绕过缓存；请求期间保留旧结果并显示刷新中状态。
- 结果共享：自动查询与手动刷新都写入现有 `whoisResult` / `whoisError` / `whoisPending` 状态，因此现有“注册局数据”区块同步显示完整字段，不产生第二次请求。

## 界面与组件设计

### 参考实现与复用

- 参考实现：`apps/web/src/components/DomainDrawer.tsx` 现有“名称服务器”区块与“注册局数据”区块，以及 `apps/web/src/components/WhoisDetails.tsx` 对来源、查询时间、名称服务器列表与失败状态的展示方式。
- 复用原语与组件：`.callout`、`.ns-list`、`.ns-row`、`.kind-badge`、`.meta-line`、`.field-help`、`.btn btn-ghost btn-sm`、`Icon`（`info` / `loader` / `refresh` / `alert`）、现有 `copy()` 复制反馈、`formatDateTime()` 与 `PROVIDER_LABELS`（不新增组件库依赖）。
- 与参考实现的差异：只在 NS 区块内增加紧凑的只读参考块，复用已有 WHOIS 状态，不复制完整 `WhoisDetails`；不新增表格、列宽协议或私有单元格样式；优先使用既有 CSS 类，确需少量布局内联样式时沿用该组件现有写法。
- 变更文件：`apps/web/src/components/DomainDrawer.tsx`、新增纯逻辑辅助（如 `apps/web/src/lib/registry-ns.ts`，用于状态判定与单元测试）；不改服务端与共享契约。

### 展示位置与内容

参考块放在名称服务器区块内、当前 NS 视图/编辑输入/确认内容之后，在 `nameserversKnown === false` 时无论 `view`、`edit`（可写账号默认直接进入编辑态）、`confirm`、`done` 均可见：

- 标题行：信息图标 + **注册局参考** + 来源徽标（`RDAP` / `WHOIS`）+ 状态说明（如“可能有延迟”）+ 右侧“刷新参考”按钮。
- 元信息：`查询于 {formatDateTime(result.fetchedAt)}`；若结果来自缓存可显示“缓存命中”；有查询时间即可判断延迟风险。
- 名称服务器列表：复用 `.ns-list` / `.ns-row`，每个 host 显示 `title` 并带复制按钮（`aria-label` 含 host），长 host 省略且可复制完整值；不展示 IP（完整 IP 在下方注册局数据区块查看）。
- 说明文字：始终可见“来自注册局 WHOIS/RDAP，可能有延迟，不能替代注册商回读或作为写入确认依据。”
- 主值保持未知：现有“当前名称服务器未知（如 `Ultahost API 不返回`、`Wix 当前 API 不返回注册商委派 NS`）”与编辑提示保留；参考块不替换主值、不自动填充编辑输入框、不参与预览差异计算。

### 状态矩阵

| 状态 | 条件 | 展示 | 操作 |
|---|---|---|---|
| 不适用 | `nameserversKnown === true` | 不渲染参考块，不自动查询 | 现有手动 WHOIS 查询不变 |
| 首次加载中 | 自动查询或手动查询进行中且无结果 | `.callout` + loader “正在查询注册局参考…” | 刷新按钮禁用 |
| 可用 | `status === "registered"` 且返回 NS | 来源/缓存徽标、查询时间、host 列表与复制 | “刷新参考” |
| 已注册但无 NS | `status === "registered"` 且无 NS | 元信息 + “注册局参考未返回名称服务器。” | “刷新参考” |
| 未注册 | `status === "not_registered"` | “注册局返回未注册，无法提供名称服务器参考。” | “刷新参考” |
| 查询失败 | `failed` / `timeout` / `invalid` 或本地 API 错误 | warning `.alert`：“注册局参考不可用” + 原因/错误码（安全文本） | “重新查询” |
| 刷新中 | 已有旧结果且 `whoisPending` | 保留旧列表与元信息，标题行显示 loader “正在刷新参考…” | 刷新按钮禁用 |
| 刷新失败 | 已有旧结果且本次刷新失败 | 保留旧参考并展示 warning 错误条，注明旧结果查询时间 | “重新查询” |

- 自动查询只尝试一次；失败后不自动重试，等待用户点击“重新查询”。
- 参考块只在 `nameserversKnown === false` 时渲染；手动 WHOIS 查询结果仍按现有 `WhoisDetails` 完整展示。
- 写操作语义：NS 写入请求未报错但无法回读时按 `presumed_success`（推测成功）/`READBACK_UNVERIFIED` 记录，不等于已验证成功；回读非空但不一致仍为 `unknown`；写入后不自动改写参考块，用户可手动刷新注册局参考。

## 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant D as DomainDrawer
  participant API as POST /domains/:id/whois
  participant W as WhoisService
  participant R as 注册局 RDAP/WHOIS

  U->>D: 打开域名详情
  D->>D: 加载域名详情，检查 flags.nameserversKnown
  alt nameserversKnown === false 且本次打开未查询
    D->>API: { refresh: false }
    API->>W: lookup(domain)
    alt 内存缓存命中（1 小时内）且未要求 refresh
      W-->>API: 缓存结果（cached=true, fetchedAt）
    else 未命中
      W->>R: RDAP 优先，必要时 WHOIS 回退
      R-->>W: nameservers / not_registered / failed / timeout
      W-->>API: WhoisLookupResult
    end
    API-->>D: WhoisLookupResult
    D->>D: 更新 NS 参考块与注册局数据区块
  else nameserversKnown === true
    D->>D: 不自动查询，不显示参考块
  end

  opt 用户点击刷新参考/重新查询
    D->>API: { refresh: true }
    Note over D,API: 保留旧结果并显示刷新中；失败保留旧结果
    API->>W: lookup(domain, refresh=true)
    W->>R: RDAP/WHOIS
    R-->>W: 响应
    W-->>API: WhoisLookupResult
    API-->>D: 新结果
  end

  D-->>U: 主 NS 保持未知；参考 NS 显示来源、查询时间与延迟说明
```

## 关键决策与替代方案

- 复用现有单域名 WHOIS 接口而不是新增“registry NS”接口：现有接口已返回 `source`、`fetchedAt`、`cached`、`nameserverDetails`、失败/超时状态，且已有内存缓存和完整脱敏边界；新增接口会重复契约与缓存逻辑。
- 2026-12-18 初版只在详情抽屉而不是列表：列表加载不得触发外部查询，887+ 域名批量访问注册局会放大请求量并受各 TLD 限流/可用性影响；2026-12-24 用户确认调整为列表仅展示长期缓存的浅色参考、当前页缺失项按需补齐，列表请求本身仍不访问注册局（详见 SPEC-0037）。
- 自动查询而非仅手动：可写 Ultahost 账号打开详情会直接进入 NS 编辑态（主值未知），自动查询能让参考在打开时自然出现；通过一次打开只查一次与 1 小时缓存控制成本。
- 不把参考值作为回写确认：注册局数据可能延迟，且用户在确认界面需要看到明确区分；保持 `unknown` 与导出不变，避免把过期参考误报为生效结果。
- 不采用 DNS 解析：用户要求“来自注册局”，现有 WHOIS/RDAP 链路直接读取注册局数据，避免引入额外的解析缓存语义。

## 错误与恢复

- 网络、TLD 不支持 RDAP/WHOIS、超时、未注册、注册局无 NS 或返回无效内容时，按状态矩阵展示明确原因与重试入口；不显示为“没有 NS”，不修改主 NS 值。
- 切换或关闭域名抽屉时递增请求序号并忽略旧响应；重新打开同一域名可重新自动查询一次（服务端缓存仍可能快速命中）。
- 自动查询失败不形成循环请求；手动“重新查询”失败后保留上一次成功结果并显示错误提示，可继续重试。

## 验证计划

- 纯逻辑单测：状态判定辅助函数覆盖 `registered` 有/无 NS、`not_registered`、`failed`/`timeout`/`invalid`、错误文本与“需要自动查询”条件。
- `pnpm check`、`pnpm build`。
- 实际入口 `http://192.168.1.22:8765/`：打开 `entryhardware24us.com` 详情（Ultahost，`nameserversKnown=false`），验证自动查询只触发一次、参考块显示注册局来源/查询时间/NS 或明确失败状态、主 NS 仍为未知且编辑输入未被自动填充；刷新按钮传 `refresh: true`；打开非 Ultahost 域名不自动触发 WHOIS；切换/关闭抽屉无旧响应覆盖；关闭重开命中缓存。
- 1280 与窄屏抽屉无横向溢出、长 host 不越界、复制按钮可访问名、键盘可操作、控制台 0 错误、服务端日志无异常；不执行真实 NS 写入。

## 验证结果（2026-12-18）

- 单元测试：新增 `apps/web/test/registry-ns-reference.test.ts`（5 个用例）覆盖触发条件、有/无 NS、`not_registered`、`timeout`/`invalid`/无消息默认文案、本地 API 错误与空结果；`pnpm check` 退出码 0（shared 25；server 361 通过 + 2 跳过；desktop 21；web 34；ops 25；windows 5；electron 6；Biome 0 error / 222 条既有 warning）。
- 构建：`pnpm build` 退出码 0；首屏预算通过（`assets/index-BRyamv25.js` 357.13 kB minified / 110.30 kB gzip）。
- 实际入口（`http://192.168.1.22:8765/`）：服务重启后 `pnpm ops status --json` 显示 `running: true`、`status: ok`、`database: ok`、`startedAt: 2026-12-18T10:37:40.140Z`、`buildChanged: false`、`mode: lan`、`authMode: password`。打开 `entryhardware24us.com`（Ultahost，`flags.nameserversKnown=false`）时自动查询 `POST /api/v1/domains/8cecfc29-d2e0-49cc-8230-e877f85fa15c/whois` 一次（`refresh: false`），真实 RDAP 返回 `chuck.ns.cloudflare.com` 与 `cloe.ns.cloudflare.com`；参考块显示来源 `RDAP`、查询时间、host 列表与延迟说明，主 NS 编辑输入保持空白；下方“注册局数据”区块复用同一结果显示完整注册局详情，没有产生第二次请求。
- 刷新与缓存：点击“刷新参考”后请求期间旧参考保留、按钮显示“刷新中…”并禁用；网络抓包确认请求体 `{"refresh":true}`、响应 200，结果更新；关闭并重新打开同一域名时每次打开仅触发一次 `/whois` 请求，服务端缓存命中（响应约 2–5ms），参考块显示“缓存命中”与新的查询时间；额外等待期间无重复请求。
- 非 Ultahost 域名：打开 `accessoireheritagemeta.com`（Spaceship）详情不显示“注册局参考”块，不发起 `/whois` 请求；原“注册局数据”区块仍显示“尚未查询该域名的注册局数据。”并可手动查询。
- 失败与刷新失败状态（在真实页面主世界临时拦截 `/whois` 响应模拟，随后恢复真实 fetch）：`timeout` 结果展示“注册局参考不可用”、错误说明/错误码与“重新查询”按钮（alert 角色），点击“重新查询”后恢复真实 RDAP 结果；刷新时网络失败保留旧参考列表与查询时间并显示“刷新失败 / 查询失败，请稍后重试。”；延迟响应期间关闭抽屉并等待 2 秒后无陈旧数据写入、无 `stale.example.com` 文本。
- 视口、无障碍与日志：1280 视口 `documentElement.clientWidth=scrollWidth=1280`，参考块 `scrollWidth=clientWidth=339`，host 均无溢出且 `title` 为完整值，复制按钮具 `aria-label`；390 视口无页面横向溢出（`clientWidth=scrollWidth=380`，参考块 `scrollWidth=clientWidth=346`），截图检查布局正常；最终走查浏览器控制台 0 错误，服务端日志（411 行）无 warn/error/4xx/5xx 与密钥泄漏。
- 未执行项：真实 Ultahost NS 写入未执行；本改动未修改服务端、数据库、导出、统计或写入语义。
