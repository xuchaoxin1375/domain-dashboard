## SPEC-0013：注册局名称服务器参考

- 状态：Implemented（2026-12-18 用户确认规格并实现；AC-01–AC-08 已验证；真实 NS 写入未执行；2026-12-24 列表展示范围由 [SPEC-0037](0037-domain-list-registry-nameservers.md) 扩展，详情参考块行为保持）
- 日期：2026-12-18
- 关联：[设计说明（兼任机制图）](../design/registry-ns-reference.md)、[SPEC-0012 Ultahost 真实接入](0012-ultahost-live.md)、[域名注册局 WHOIS/RDAP 查询设计](../design/whois-lookup.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0037 域名列表注册局名称服务器兜底与缓存](0037-domain-list-registry-nameservers.md)

### 目标与用户结果

- 目标：为缺少注册商 NS 的域名（当前为 Ultahost）在域名详情抽屉中展示来自注册局 RDAP/WHOIS 的只读 NS 参考，明确标注可能有延迟；复用现有单域名 WHOIS 接口与 1 小时内存缓存，不新增后端接口、存储或写操作语义。
- 用户/角色：本地单用户域名管理员，在详情抽屉查看或准备变更 Ultahost 域名的名称服务器，需要人工核对当前可能生效的 NS 线索。
- 成功结果：打开 Ultahost 域名详情时自动查询注册局参考，在名称服务器区块旁看到来源（RDAP/WHOIS）、查询时间、NS 列表与“可能有延迟，不能作为回读确认”说明；可手动刷新；查询失败、未注册或无 NS 时有明确状态和重试入口；主 NS 仍显示未知，列表、导出、统计与 NS 写入的 `unknown` 结果不变。

### 范围

- 包含：
  - 域名详情抽屉 `apps/web/src/components/DomainDrawer.tsx`：在 `domain.flags.nameserversKnown === false` 时自动调用现有 `POST /api/v1/domains/:id/whois`（`refresh: false`）一次，并把结果/错误/刷新状态接入现有 `whoisResult`、`whoisError`、`whoisPending` 状态。
  - NS 区块内新增紧凑“注册局参考”块，覆盖查看、编辑、确认、完成模式；复用既有 `.callout`、`.ns-list`、`.ns-row`、`.kind-badge`、`.meta-line`、按钮与复制反馈。
  - 参考块展示来源、查询时间、缓存/延迟说明、NS 列表（可复制）以及加载、空、未注册、失败、刷新中、刷新失败状态；提供“刷新参考/重新查询”入口（已有结果时 `refresh: true`）。
  - 纯逻辑辅助与单测（如 `apps/web/src/lib/registry-ns.ts` + `apps/web/test/registry-ns-reference.test.ts`），覆盖查询条件与结果状态判定。
  - 文档同步：`DESIGN.md` 详情规则、`docs/design/ultahost-live.md`、`docs/design/whois-lookup.md`、`docs/provider-api-notes.md`、`README.md` 索引与 `docs/specs/README.md` 规格清单。
- 不包含：
  - 域名列表、移动卡片或列表 NS 列展示参考值；列表加载不触发 WHOIS/RDAP。
  - 新增后端路由、共享 DTO 字段、数据库表/迁移、持久化缓存或修改注册商适配器。
  - 把参考值写入 `domain.nameservers`、NS 预览当前值、编辑输入框、导出、统计或操作结果；不把 `unknown` / `READBACK_UNVERIFIED` 改成成功。
  - 运行时 DNS NS 解析、浏览器自动化、第三方 WHOIS 服务或变更其他注册商详情加载行为。
  - 真实 Ultahost NS 写入验证。
- 支持范围：Windows 11 + Node 24.x + pnpm 12.x（既有支持矩阵）；Web 与桌面端共用同一前端与现有 WHOIS 接口；依赖现有外部 RDAP/WHOIS 可用性，失败时展示明确错误。

### 约束与正确结果依据

- 数据不变量：
  - 触发条件仅为 `domain.flags.nameserversKnown === false`；`nameserversKnown === true` 时打开详情不自动调用 `/whois`，不渲染参考块。
  - 参考数据只来自现有 `POST /api/v1/domains/:id/whois` 的 `WhoisLookupResult`；不改变 `domain.nameservers`、`nameserversKnown`、`locked` 或任何 DB 字段。
  - 同一次打开期间自动查询最多一次；关闭/切换域名后旧响应不得覆盖新域名；重新打开同一域名可再自动查询一次，服务端缓存可命中。
  - 主 NS 仍显示 `—` 与“当前名称服务器未知（Ultahost API 不返回）”；编辑输入框不被参考值自动填充；预览/执行/导出/统计语义不变。
  - 参考块始终标注来源与查询时间，并说明“可能有延迟，不能替代注册商回读或作为写入确认依据”。
  - 失败、超时、无效或未注册结果不得显示为“无名称服务器”或成功。
- 错误与恢复：
  - 自动查询失败只展示一次错误和“重新查询”入口，不自动重试、不形成循环请求。
  - 手动刷新已有结果时保留旧参考与查询时间；刷新中禁用重入；刷新成功替换；刷新失败保留旧结果并显示错误提示。
  - `registered` 但无 NS 显示“注册局参考未返回名称服务器”；`not_registered` 显示无法提供参考；`failed`/`timeout`/`invalid` 与本地 API 错误展示原因/错误码与重试入口。
- 质量目标：不新增后端请求类型与前端重型依赖；不改变首屏 JS 预算（仅抽屉局部逻辑与少量文案）；外部查询每次打开抽屉最多一次且命中 1 小时内存缓存；不影响域名列表加载性能。
- 正确结果依据：用户 2026-12-18 确认的范围（仅详情抽屉、打开详情自动查询、注册局 WHOIS/RDAP 参考、标注可能延迟）；现有 WHOIS/RDAP 设计中的字段与状态判定；现有 Ultahost `nameserversKnown=false` 与 `unknown` 写入语义；`DESIGN.md` 抽屉/组件/无障碍规则。

### 验收条件

- AC-01 [MUST]：Given 已加载一个 `nameserversKnown === false` 的域名详情（如 Ultahost），When 打开详情抽屉，Then 自动发起恰好一次 `POST /api/v1/domains/:id/whois`（`refresh: false`）；加载期间 NS 区块显示“正在查询注册局参考…”且刷新按钮禁用；响应到达后展示参考内容；同一次打开不重复请求。
- AC-02 [MUST]：Given 注册局查询返回 `registered` 且有名称服务器，When 结果展示，Then 名称服务器区块内显示全部参考 host（长值省略且 `title` 保留完整值、带复制按钮并复用现有复制反馈）、来源徽标（RDAP/WHOIS）、查询时间与“可能有延迟/不能作为回读确认”说明；主 NS 仍为未知，编辑输入框、预览当前值、导出与统计不变。
- AC-03 [MUST]：Given 域名 `nameserversKnown === true`（如 Spaceship/NameSilo 等），When 打开详情抽屉，Then 不自动调用 `/whois`，不显示“注册局参考”块；原“注册局数据”区块仍可通过按钮手动查询/重新查询并显示完整信息。
- AC-04 [MUST]：Given 自动查询或手动查询得到 `registered` 但无 NS、`not_registered`、`failed`/`timeout`/`invalid`，或本地 API 请求失败，When 展示参考块，Then 分别显示“注册局参考未返回名称服务器”“注册局返回未注册，无法提供名称服务器参考”或“注册局参考不可用 + 原因/错误码（安全文本）”，提供“重新查询”且不误报为无 NS/成功。
- AC-05 [MUST]：Given 参考块已有成功结果，When 点击“刷新参考/重新查询”，Then 使用 `refresh: true` 重新请求；请求期间保留旧参考与查询时间并显示刷新中状态、禁止重复点击；成功替换结果；失败保留旧参考并显示 warning 错误；全程不修改主 NS 或 NS 写入操作状态。
- AC-06 [MUST]：Given 自动查询或刷新请求进行中，When 关闭抽屉或切换到另一域名，Then 旧响应/错误被忽略，不覆盖新域名状态；重新打开同一域名可再次自动查询一次并正确展示（含缓存命中）。
- AC-07 [MUST]：Given 1280 与窄屏视口查看详情抽屉，When 展示参考块的加载/成功/失败/刷新状态，Then 抽屉无横向溢出、长 host 不越界、刷新与复制按钮有可访问名且可键盘操作、加载与错误有可读文本、不形成焦点陷阱；浏览器控制台 0 错误。
- AC-08 [MUST]：Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 类型检查、lint、shared/server/desktop/web/脚本测试与首屏预算全部通过；实际入口 `http://192.168.1.22:8765/` 加载最新构建后，打开 Ultahost 测试域名验证自动查询、参考/失败状态、刷新、缓存重开与主值不变；服务端日志无异常；真实 NS 写入不执行（如需真实验证须另行确认域名与目标 NS）。

### 风险与恢复边界

- 影响面：仅前端域名详情抽屉、相关纯逻辑辅助与单测、文档；复用现有 WHOIS 路由与缓存，不改 API 契约、数据库、导出、统计、注册商适配器或列表/表格协议。
- 风险等级：L1（只读前端展示与自动外部查询复用；可能出现注册局延迟/限流/失败，但已有缓存、手动刷新与明确错误状态；不涉及写入或数据迁移）。
- 恢复边界：可回退前端提交与文档；无数据库迁移；外部查询失败不影响本地域名数据与写操作；1 小时服务端缓存沿用现有 WHOIS 逻辑。

### 设计说明

见 [注册局名称服务器参考](../design/registry-ns-reference.md)，内含触发条件、状态矩阵、组件复用清单、机制图、失败恢复与验证计划。

### 任务

- T-01：实现详情抽屉参考块与自动查询主路径
  - AC：AC-01、AC-02、AC-03、AC-07
  - 依赖：无
  - 范围：`apps/web/src/components/DomainDrawer.tsx`、`apps/web/src/lib/registry-ns.ts`（如需）、相关单测；复用现有 WHOIS hook 与 CSS 原语
  - 完成：打开 Ultahost 详情自动查询一次，NS 区块显示参考来源/时间/NS/延迟说明；其他注册商不自动查询；布局与无障碍通过
  - 验证：新增/更新 web 单测；实际入口 Ultahost 与非 Ultahost 域名走查
  - 证据：E1、E2、E3（`pnpm check`/`pnpm build` 通过；`registry-ns-reference.test.ts` 5 个用例；实际入口真实 RDAP 参考、主 NS 不变、非 Ultahost 不自动查询、1280/390 无溢出）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：覆盖失败/刷新/切换边界并收口文档与验证证据
  - AC：AC-04、AC-05、AC-06、AC-08
  - 依赖：T-01
  - 范围：失败/刷新/切换逻辑与单测、文档同步与索引、实际入口验证
  - 完成：状态矩阵全部覆盖，刷新与切换无竞态；文档更新；`pnpm check`、`pnpm build` 与实际入口走查通过并回写证据
  - 验证：`pnpm check`、`pnpm build`、实际入口走查与日志/控制台检查
  - 证据：E1、E2、E3（失败/未注册/刷新失败状态与重试恢复，`refresh: true` 请求体，关闭重开缓存命中，请求进行中关闭后旧响应忽略，文档同步，日志/控制台 0 错误；真实 NS 写入未执行）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认的仅详情/自动查询范围；现有 WHOIS 接口 | `DomainDrawer.tsx`、`registry-ns.ts` | test/manual | E1（触发条件与状态辅助单测）；E3（打开 Ultahost 详情自动发 1 次 `/whois`，加载态“正在查询注册局参考…”/按钮禁用，随后展示真实 RDAP 参考；等待期间无重复请求） | PASS |
| AC-02 | 现有 `WhoisLookupResult` 字段；Ultahost `nameserversKnown=false` 语义 | `DomainDrawer.tsx`、`registry-ns.ts` | test/manual | E1（参考状态映射与 host 列表单测）；E3（展示 RDAP 来源、查询时间、`chuck.ns.cloudflare.com`/`cloe.ns.cloudflare.com`、延迟/非回读说明与复制按钮；主 NS 编辑输入保持空白；无导出/统计变更） | PASS |
| AC-03 | 现有手动 WHOIS 区块契约 | `DomainDrawer.tsx` | test/manual | E1（触发条件单测）；E3（打开 Spaceship 域名 `accessoireheritagemeta.com` 不显示参考块、不新增 `/whois` 请求，原注册局区块仍显示未查询并保留手动查询按钮） | PASS |
| AC-04 | 现有 WHOIS 状态枚举与失败语义；用户确认的延迟参考边界 | `DomainDrawer.tsx`、`registry-ns.ts` | test/manual | E1（empty/not_registered/timeout/invalid/无消息默认文案/本地错误映射单测）；E3（页面拦截模拟 `timeout`：显示“注册局参考不可用”、原因/错误码与“重新查询”，恢复 fetch 后重试成功） | PASS |
| AC-05 | 现有 `refresh` 参数与缓存行为；写入 `unknown` 语义 | `DomainDrawer.tsx` | test/manual | E3（点击刷新期间保留旧列表与查询时间、按钮“刷新中…”禁用；网络抓包请求体 `{"refresh":true}`；模拟刷新网络失败保留旧结果并显示“刷新失败”提示；恢复后成功刷新；未触发任何 NS 写入） | PASS |
| AC-06 | 现有 `whoisRequestRef` 竞态处理与 1 小时缓存 | `DomainDrawer.tsx` | test/manual | E3（关闭重开同一域名每次仅新增 1 次请求且命中缓存显示“缓存命中”；延迟响应期间关闭抽屉并等待 2 秒后无 `stale.example.com` 等旧数据写入） | PASS |
| AC-07 | `DESIGN.md` 抽屉、无障碍与响应式规则 | `DomainDrawer.tsx` | manual | E3（1280 无横向溢出、参考块 `scrollWidth=clientWidth=339`，host 无溢出且有 `title`，复制按钮有 `aria-label`，错误为 alert/刷新中为 status；390 视口 `clientWidth=scrollWidth=380`、参考块 `346` 无溢出；控制台 0 错误；复制在 LAN HTTP 非安全上下文下沿用现有“复制失败/手动复制”提示） | PASS |
| AC-08 | 项目交付门禁与用户确认的实际入口 | 全量检查、构建、浏览器走查、文档 | test/build/manual | E1（`pnpm check` 退出码 0：shared 25、server 361+2 skip、desktop 21、web 34、ops 25、windows 5、electron 6；Biome 0 error/222 warning）；E2（`pnpm build` 退出码 0，首屏预算 `assets/index-BRyamv25.js` 357.13 kB/110.30 kB gzip）；E3（实际入口重启后 `buildChanged=false`、真实 RDAP 参考/缓存/刷新/失败恢复/非 Ultahost 走查、服务端日志 411 行无 warn/error/4xx/5xx/密钥；未执行真实 NS 写入） | PASS |

### 规格变更记录

- 2026-12-18：新建 SPEC-0013（注册局 NS 参考）；用户确认仅域名详情抽屉展示、打开详情自动查询、参考来自注册局 WHOIS/RDAP 且标注可能延迟、不作为写入回读确认。
- 2026-12-18：用户确认规格后实现并验证；AC-02 的复制能力明确为复用现有复制反馈（当前 LAN HTTP 非安全上下文下按现有逻辑提示手动复制，未在剪贴板成功路径作独立验证）；E1/E2/E3 证据回写。
- 2026-12-24：Wix 自动发现路径设置 `flags.nameserversKnown=false`，已按本文触发条件自动继承域名详情抽屉的“注册局参考”；仅同步设计/文档口径与补充实测（见 [SPEC-0035](0035-wix-premium-assets.md)），无代码/接口变更。
- 2026-12-24：Wix 真实 NS 写入（`epicesensfr.com` 目标 `alexa.ns.cloudflare.com`/`lou.ns.cloudflare.com`）后注册商回读 403，使用本规格注册局参考核对得到上述两个目标 NS；仅验证记录，无代码/接口变更。
- 2026-12-24：共享 NS 写入语义修订（写请求未报错但回读为空记 `presumed_success`/推测成功，保留 `READBACK_UNVERIFIED`；回读非空不一致仍为 `unknown`）；参考块不自动写入操作结果或替代回读的边界保持不变。`registry-ns-reference` 相关界面代码仅同步文案，无接口变更。
- 2026-12-24：新建 [SPEC-0037](0037-domain-list-registry-nameservers.md)，扩展域名列表名称服务器列的浅色注册局参考与长期缓存；本规格中“仅详情抽屉、不改列表”的范围由 SPEC-0037 取代，详情块查看/刷新规则继续有效。

### 验证证据

- E1（测试与检查）：`pnpm check` 退出码 0（2026-12-18）。shared 7 文件/25 测试；server 48 文件/361 通过 + 2 跳过；desktop 5 文件/21 测试；web 7 文件/34 测试（新增 `apps/web/test/registry-ns-reference.test.ts` 5 个用例）；`pnpm test:ops` 25；`package-windows` 5；`package-electron` 6；Biome 0 error（222 条既有 warning）。
- E2（构建）：`pnpm build` 退出码 0（2026-12-18）；首屏预算通过（`assets/index-BRyamv25.js`：357.13 kB minified / 110.30 kB gzip）。
- E3（实际入口与浏览器验证）：`http://192.168.1.22:8765/`（`pnpm ops restart --lan --host 192.168.1.22 --port 8765`；`pnpm ops status --json`：`running:true`、`status:ok`、`database:ok`、`startedAt=2026-12-18T10:37:40.140Z`、`buildChanged:false`、`mode:lan`、`authMode:password`）。打开 `entryhardware24us.com`（Ultahost，`nameserversKnown=false`）自动请求 `/api/v1/domains/8cecfc29-d2e0-49cc-8230-e877f85fa15c/whois` 一次并返回真实 RDAP `chuck.ns.cloudflare.com`/`cloe.ns.cloudflare.com`，参考块显示 RDAP、查询时间与延迟说明；主 NS 编辑输入保持空白。点击“刷新参考”时网络抓包请求体为 `{"refresh":true}`、状态 200，刷新期间保留旧结果并禁用按钮；关闭重开每次只新增一次请求并命中缓存（UI 显示“缓存命中”，服务端约 2–5ms 返回）。打开 Spaceship 域名 `accessoireheritagemeta.com` 不显示参考块且不新增 `/whois` 请求。在主世界临时拦截 `/whois` 模拟 `timeout` 与网络失败，分别验证“注册局参考不可用 + 重新查询”和“刷新失败保留旧结果”，恢复 fetch 后重试真实 RDAP 成功；延迟响应期间关闭抽屉后无陈旧 DOM 泄漏。1280 视口 `clientWidth=scrollWidth=1280`、参考块 `339/339`，390 视口无页面横向溢出（`380/380`，参考块 `346/346`），host 无溢出且有 `title`、复制按钮具 `aria-label`；最终走查控制台 0 错误，服务端日志 411 行无 warn/error/4xx/5xx 与密钥。真实 NS 写入未执行。
