## SPEC-0023：DNSSEC 控制与 NS 变更防护

- 状态：Implemented（2026-12-21 必需 AC 已实现并通过自动化、隔离实例浏览器走查与实际入口重启验证；用户已验收通过并提交 `3059701`；真实 OpenProvider 关闭写入仍为 `NOT_RUN`，等待授权测试域名）
- 日期：2026-12-21
- 关联：[DNSSEC 控制与 NS 变更防护设计](../design/dnssec-control.md)、[OpenProvider 真实接入](../design/openprovider-live.md)、[名称服务器批量执行与服务端批次历史](../design/nameserver-batch-execution.md)、[API 契约](../design/api-contract.md)、[域名注册局 WHOIS/RDAP 查询设计](../design/whois-lookup.md)、[DESIGN.md](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)

### 目标与用户结果

- 目标：解决把域名接入 Cloudflare（新增 Zone 并切换名称服务器）时，因注册商侧启用 DNSSEC 导致校验失败、解析中断的问题；在面板内提供 DNSSEC 状态查看、OpenProvider 单域名关闭，以及名称服务器变更前的 DNSSEC 警告与额外确认。
- 用户/角色：使用本实例 WebUI 的本地管理员；在域名详情查看 DNSSEC 状态并关闭 OpenProvider 域名的 DNSSEC；在域名详情抽屉或批量向导执行名称服务器变更时看到风险并显式确认。
- 成功结果：
  - 域名详情显示 DNSSEC 状态（开启 / 关闭 / 未知）与来源/限制说明；仅 OpenProvider 可读状态，其他注册商明确显示未知与 API 不支持说明。
  - OpenProvider 可写真实账号可在域名详情内单域名关闭 DNSSEC，经确认、实时读取、写入、回读后更新本地状态；失败/未确认有清晰反馈且不谎报成功；成功关闭后提示等待 DS 缓存过期再切换 NS。
  - 名称服务器预览（详情抽屉与批量向导共用）对已启用、状态未知与最近 24 小时关闭过 DNSSEC 的域名显示风险；存在 DNSSEC 风险时提交前必须额外勾选确认，服务端拒绝未确认的提交。
  - 操作记录出现在域名详情“最近操作”，服务重启后遗留未完成操作标为已中断且不重放；不新增数据库表或迁移。

### 范围

- 包含：
  - 共享 DNSSEC 状态枚举、provider 支持映射、状态解析、风险码常量与最近关闭窗口常量；`DomainDetail.dnssec`；`recentOperations[].action` 扩展；错误码 `DNSSEC_UNSUPPORTED`、`DNSSEC_ACK_REQUIRED`；NS apply/批次创建请求的 `acknowledgedRiskCodes`。
  - 服务端 OpenProvider 适配器 DNSSEC 读取/关闭/回读；`POST /api/v1/domains/:id/dnssec/disable`（幂等、权限/能力校验、本地缓存更新、operations 审计与启动恢复）；NS 预览 DNSSEC 风险计算与确认码校验；OpenProvider 映射器保留 `is_dnssec_enabled`/`dnssec` 空值。
  - 前端域名详情抽屉 DNSSEC 区块与内联确认/结果反馈；NS 确认步骤与批量向导的 DNSSEC 风险警告与额外确认复选框；最近操作标签扩展。
  - 文档与契约同步：设计说明、spec 索引、README、`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/provider-api-notes.md`、相关 OpenProvider/名称服务器设计说明。
- 不包含：
  - 重新开启、编辑或提交 DNSSEC DNSKEY；接入 Cloudflare API 获取密钥；修改 Cloudflare 侧 DNSSEC 配置。
  - OpenProvider 以外注册商的 DNSSEC 读取或写入（NameSilo、Wix、Spaceship、Hostinger、Ultahost 等保持不可读/不可写）。
  - 批量关闭 DNSSEC、自动组合“关闭 DNSSEC + 切换 NS”、自动轮询注册局 DS 或在写入后等待 24 小时。
  - 域名列表/导出新增 DNSSEC 列或统计口径；WHOIS/RDAP 工具页与域名详情“注册局数据”区块改动。
  - 新数据库表、迁移、独立 DNSSEC 操作历史页、操作日志导出；修改注册商凭据或账号能力模型。
- 支持范围：桌面与窄屏 WebUI、Electron 壳与浏览器共用同一服务端；既有 OpenProvider live（用户名/密码或 API Token）与只读账号；非 OpenProvider 域名只读展示未知；Mock 账号不支持关闭。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `resolveDomainDnssecStatus`：非支持 provider 返回 `unknown`；OpenProvider `isDnssecEnabled === true` 或 `dnssec === "signedDelegation"` 为 `enabled`；`isDnssecEnabled === false` 且 `dnssec` 为 `"unsigned"`/`null`/缺省为 `disabled`；字段冲突或缺失为 `unknown`（冲突保守触发启用级风险）；`DomainDetail.dnssec.supported` 等于 `PROVIDER_DNSSEC_SUPPORTED[provider] && accountKind === "live"`；`canDisable` 仅当 supported、`status === "enabled"`、账号 `read_write` 时为 true；Mock 账号 `supported=false`、`canDisable=false`。
  - 关闭 DNSSEC 仅允许 OpenProvider 可写 live 账号；只读账号返回 `409 INELIGIBLE_DOMAIN`；非 OpenProvider 或 Mock 返回 `422 DNSSEC_UNSUPPORTED`；域名不存在 `404 NOT_FOUND`；这些前置失败不创建 operation、不调用注册商写接口。
  - 同一幂等键同域名同 action 重复请求返回首次记录结果且不重复调用注册商；同一键用于不同域名或其他 action 返回 `409 IDEMPOTENCY_CONFLICT`；缺少/非法 `Idempotency-Key` 或 `confirmed !== true` 返回 `400 VALIDATION_ERROR`。
  - OpenProvider 写入前先实时读取：已关闭时不发 PUT，返回 `status = succeeded, changed = false` 并同步本地为关闭；启用/未知时提交 `PUT /v1/domains/{id}` body `{ is_dnssec_enabled: false, dnssec_keys: [] }` 并 `GET` 回读。
  - 仅当回读明确为关闭（`is_dnssec_enabled === false` 且 `dnssec !== "signedDelegation"`）才返回 `succeeded` 并更新本地 `flagsJson`/`rawJson`/`detailSyncedAt`；回读失败返回 `unknown` + `READBACK_UNVERIFIED`；回读仍为开启/未知返回 `unknown` + `READBACK_MISMATCH`；PUT 被注册商拒绝返回 `failed`；PUT 网络超时/不可用返回 `unknown` + `PROVIDER_UNAVAILABLE`；`failed`/`unknown` 均不把本地标记为关闭、不自动重试。
  - operations 记录：`action = "dnssec.disable"`，item `beforeJson`/`afterJson`/`readbackJson` 记录 DNSSEC 状态与验证结果，`status` 为 `succeeded`/`unknown`/`failed`；启动恢复把遗留 `running`/`queued` 的 `dnssec.disable` 置为 operation `interrupted`、item `unknown(INTERRUPTED)`，不重放写入。`GET /operations/:id` 保持只服务 `nameservers.update`；不记录凭据、完整 DNSKEY 公钥或敏感授权码到日志。
  - NS 预览风险：所有 preview/plan/批次预览对 live 账号域名按同一规则产生 `DNSSEC_ENABLED`、`DNSSEC_STATUS_UNKNOWN`、`DNSSEC_RECENTLY_DISABLED`，不改变 `eligible` 判定；Mock 账号不产生 DNSSEC 风险；最近关闭窗口为最近 24 小时内存在 `succeeded` 的 `dnssec.disable` 操作且当前非 `enabled`；风险分组包含对应 `domainIds`，`summary.riskCount` 与实际风险分组数一致。
  - 确认码校验：`POST /nameservers/apply` 校验已保存预览 eligible 项的必需 DNSSEC 风险码，`POST /nameservers/batches` 按重新计算的 plan eligible 项校验；缺少任一必需码返回 `409 DNSSEC_ACK_REQUIRED` 且 `details.riskCodes` 为缺少的风险码，不创建 operation/批次；全部携带后行为与既有流程一致；无 DNSSEC 风险时省略字段保持兼容。批次后续批内部预览沿用创建时授权，不要求前端再次提供确认码。
  - 错误码 `DNSSEC_UNSUPPORTED`、`DNSSEC_ACK_REQUIRED` 同时登记到共享 `ERROR_CODES` 与 `docs/design/api-contract.md` 错误表；`docs/design/openapi.json` 与生成文档一致。
  - 数据来源边界：域名详情 DNSSEC 区块来自注册商 API 同步与关闭回读；`/whois` 注册局查询与域名详情“注册局数据”来自注册局公开 RDAP/WHOIS 响应，仅作人工核对参考，`dnssec=null` 或 `dsRecords` 为空不代表未启用；NS 风险计算与 `acknowledgedRiskCodes` 校验不自动调用注册局查询或 `dig`。
- 错误与恢复：
  - 前端提交失败保留确认/结果上下文与可行动原因，失败/未确认可重试；只读或 Mock 不显示可点击按钮但显示可见原因；取消确认不发请求；切换域名/关闭抽屉重置 DNSSEC 状态。
  - 未勾选 DNSSEC 额外确认时提交按钮禁用；后端仍拒绝绕过；收到 `DNSSEC_ACK_REQUIRED` 显示可行动错误并保留已选/计划。
  - 回读未确认时本地状态保持原状，提示用户到 OpenProvider 后台核对或重新同步；不显示成功。NS 预览风险在最近关闭 24 小时后自动消失。
- 质量目标：不新增外部依赖；不突破首屏构建预算；不新增或修改表格、列宽、导出格式；`pnpm check` 与 `pnpm build` 通过；1280 视口下域名抽屉与 NS 向导无页面级横向溢出、控制台与服务端日志无新增异常。
- 正确结果依据：
  - 2026-12-21 用户确认的三项范围：查看 + 关闭 + 警告、NS 变更警告并额外确认、仅 OpenProvider；
  - [Cloudflare DNSSEC 文档](https://developers.cloudflare.com/dns/dnssec/)关于先关闭 DNSSEC、等待 DS TTL（常见 24–48 小时）再切 NS 的要求；
  - OpenProvider 官方 [DNSSEC 更新与转移](https://openprovider.help/books/dns/page/dnssec-updates-and-transfers)、[第三方 DNS 的 DNSSEC 管理](https://openprovider.help/books/dns/page/how-to-manage-dnssec-for-domains-that-are-pointed-to-third-party-dns) 与 v1 Domain API 字段定义；
  - 本机只读快照（OpenProvider 218 个域名中 9 个已启用）与 [DNSSEC 控制与 NS 变更防护设计](../design/dnssec-control.md) 的状态、接口与界面契约；
  - 既有 [API 契约](../design/api-contract.md)、[DESIGN.md](../../DESIGN.md) 与既有 NS 变更失败/回读约定。

### 验收条件

- AC-01 [MUST] Given live 域名属于 OpenProvider，When `flags` 为启用（`isDnssecEnabled=true` 或 `dnssec=signedDelegation`）、关闭（`isDnssecEnabled=false` 且 `dnssec=unsigned`/空）或字段缺失/冲突，When 调用 `GET /api/v1/domains/:id`，Then `dnssec.status` 分别为 `enabled`、`disabled`、`unknown`，`supported=true`；`canDisable` 仅当状态 `enabled` 且账号 `read_write` 时为 true，只读时为 false；Given 域名属于其他注册商或 Mock 账号，Then `dnssec = { status: "unknown", supported: false, canDisable: false }`（Mock OpenProvider 账号同样 supported=false）；域名列表、导出与 `DomainSummary` 字段不受影响。
- AC-02 [MUST] Given 可写 live OpenProvider 域名实时状态为启用，When 调用 `POST /api/v1/domains/:id/dnssec/disable` 携带合法 `Idempotency-Key` 与 `{ confirmed: true }`，Then 服务端先 `GET /v1/domains/{id}`，再 `PUT /v1/domains/{id}` 且 body 含 `is_dnssec_enabled: false` 与 `dnssec_keys: []`，再 `GET` 回读；Given 回读明确关闭，Then 返回 `200`、`status = succeeded`、`changed = true`、`readbackStatus = disabled`，本地 `flagsJson`/`rawJson` 更新为关闭并更新 `detailSyncedAt`，operations 存在 `action = dnssec.disable`、item `succeeded` 的记录，`GET /domains/:id` 的 `recentOperations` 含该操作且 action 为 `dnssec.disable`；响应与日志不含凭据或完整 DNSKEY 公钥。
- AC-03 [MUST] Given 实时状态已关闭，When 调用关闭接口，Then 不发出 `PUT /v1/domains/{id}`，返回 `200`、`status = succeeded`、`changed = false`、`beforeStatus = disabled`、`readbackStatus = disabled`，本地状态同步为关闭并记录成功审计；Given 同一幂等键同域名再次请求，Then 直接返回首次记录结果且不新增注册商请求；Given 同一幂等键用于其他域名或 `nameservers.update` 操作，Then 返回 `409 IDEMPOTENCY_CONFLICT`。
- AC-04 [MUST] Given OpenProvider 场景出现以下失败：PUT 被拒绝（认证、限流或业务拒绝）、PUT 网络超时/不可用、PUT 成功但回读失败、PUT 成功但回读仍显示开启/未知，When 调用关闭接口，Then 分别返回 `failed`（保留 provider 错误）、`unknown + PROVIDER_UNAVAILABLE`、`unknown + READBACK_UNVERIFIED`、`unknown + READBACK_MISMATCH`；后三种情况与所有失败情况均不把本地 DNSSEC 标记为关闭、不自动重试、返回可行动错误信息并记录对应 operations/item 状态；Given 只读账号、非 OpenProvider 或 Mock 账号、域名不存在、缺少/非法幂等头或 `confirmed !== true`，Then 分别返回 `409 INELIGIBLE_DOMAIN`、`422 DNSSEC_UNSUPPORTED`、`404 NOT_FOUND`、`400 VALIDATION_ERROR`，不创建 operation 且不调用注册商接口。
- AC-05 [MUST] Given 打开 OpenProvider 域名详情抽屉，When 状态为开启且账号可写 live，Then 显示“开启”、风险说明与“关闭 DNSSEC…”按钮；点击后展开内联确认（说明移除 DNSKEY/注册局 DS、不修改 NS、等待 DS 缓存过期约 24–48 小时、回读未确认需核对），默认焦点在取消，取消不发请求；确认后提交中防重入并显示进度；Given 返回 `succeeded`（含 `changed=false`）、`unknown`、`failed`，Then 分别显示成功与等待 DS 提示、未确认警告且本地状态不显示为关闭、失败原因与重试入口；只读/Mock/已关闭/未知/非 OpenProvider 域名显示对应状态与可见限制原因，不出现可点击的关闭按钮；切换域名或关闭抽屉重置状态；域名详情不新增弹窗、不破坏既有 NS 编辑与底部操作。
- AC-06 [MUST] Given 调用单域名预览、批量计划或批次创建，When live 域名分别为 OpenProvider 已启用、已关闭、未知/字段缺失，或其他注册商，Then 预览风险分别包含 `DNSSEC_ENABLED`、不含启用级 DNSSEC 风险、`DNSSEC_STATUS_UNKNOWN`、`DNSSEC_STATUS_UNKNOWN`；Given 域名为 Mock 账号，Then 不产生任何 DNSSEC 风险；Given 某域名在最近 24 小时内存在 `succeeded` 的 `dnssec.disable` 操作且当前非 enabled，Then 预览包含 `DNSSEC_RECENTLY_DISABLED`，超过 24 小时后不再包含；风险写入 item `riskCodes` 与 `risks[]` 分组并带正确 `domainIds`，`summary.riskCount` 与实际风险分组数一致，`eligible` 判定不变。
- AC-07 [MUST] Given 预览或计划对 eligible 项产生任一种 DNSSEC 风险码，When 调用 `POST /api/v1/nameservers/apply` 或 `POST /api/v1/nameservers/batches` 未携带全部必需 `acknowledgedRiskCodes`，Then 返回 `409 DNSSEC_ACK_REQUIRED` 且 `details.riskCodes` 为缺少的风险码，不创建 operation/批次、不调用注册商写入；Given 携带全部必需码，Then apply 返回 `202` 并按既有流程写入，批次返回 `201` 且后续批内部预览/apply 可正常推进；Given 预览/计划无 DNSSEC 风险，Then 省略 `acknowledgedRiskCodes` 仍按既有行为成功。
- AC-08 [MUST] Given 域名详情确认 NS 变更时预览含 DNSSEC 风险，Then 显示警告与必选复选框，未勾选时“确认执行”禁用，勾选后提交携带对应风险码；取消返回修改、重新预览或切换域名后复选框清空；Given 批量向导计划含 eligible 且带 DNSSEC 风险的域名，Then 除既有确认外显示 DNSSEC 额外复选框，未勾选禁用创建，勾选后提交携带风险码，重新生成计划重置勾选；无 DNSSEC 风险时不显示额外复选框；Given 服务端返回 `DNSSEC_ACK_REQUIRED`，Then 界面显示可行动中文错误并保留选择/计划。
- AC-09 [MUST] Given 服务进程在 `dnssec.disable` 操作执行中退出并重启，When 启动恢复运行，Then 遗留 `running`/`queued` 的 `dnssec.disable` operation 变为 `interrupted`、item 变为 `unknown(INTERRUPTED)`，不重放注册商写入；域名详情最近操作包含“名称服务器变更”与“关闭 DNSSEC”两类标签，状态与时间正确；既有 `nameservers.update` 操作与恢复行为不变。
- AC-10 [MUST] Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 退出码均为 0 且首屏预算检查通过；OpenAPI 快照与错误码表一致，新增错误码与端点出现在生成契约；When 在实际入口 `http://127.0.0.1:8765/` 加载最新构建走查状态展示、确认面板取消、NS 预览风险与额外确认（不提交真实写入），Then 检查项逐项记录且无控制台/服务端日志异常；真实 OpenProvider 关闭写入仅在用户提供并明确授权测试域名后执行，未执行时 RTM 标记 `NOT_RUN` 并保留原因；文档（设计说明、spec 索引、README、`DESIGN.md`、API 契约、OpenAPI 快照、provider-api-notes 与相关设计说明）与实际行为一致。

### 风险与恢复边界

- 影响面：共享 DNSSEC 模型与 schema/错误码、域名详情 API、OpenProvider 适配器、新增 DNSSEC 关闭服务与路由、NS 预览/apply/批次创建契约、域名详情抽屉与 NS 向导、operations 审计与启动恢复；不涉及数据库迁移、表格列、导出格式、认证与同步主流程。
- 风险等级：T3 / L3（新增跨层功能、外部注册商写操作、共享 API 契约与 UI 交互变化；写入经确认、实时读取与回读保护，失败不更新本地状态且可代码回滚）。
- 恢复边界：无数据库迁移与新表，回退代码即可恢复原有行为；已关闭的注册商 DNSSEC 不会随代码回滚自动恢复，需要在 OpenProvider 控制台重新启用；真实写请求不自动重试；未确认/失败不会把本地状态伪造成关闭。测试与验收使用临时数据库/夹具，不污染正式 `data/`；真实写入仅限用户明确授权的测试域名。

### 设计说明

见 [DNSSEC 控制与 NS 变更防护设计](../design/dnssec-control.md)，其中包含目标与非目标、已确认范围、关键决策与替代方案、关闭 DNSSEC 时序图、NS 风险流程图、API 契约、界面与参考实现清单、失败与恢复及验证计划。

### 任务

- T-01：共享 DNSSEC 模型、DomainDetail 与 NS 确认契约扩展。
  - AC：AC-01、AC-06、AC-07
  - 依赖：无
  - 范围：`packages/shared/src/dnssec.ts`、`packages/shared/src/index.ts`、`packages/shared/src/schemas.ts`、`packages/shared/src/errors.ts`、`apps/server/src/domains/query.ts`、`apps/server/src/providers/openprovider/map.ts`、相关 shared/server 测试
  - 完成：共享状态/风险码/错误码与 schema 就绪；`DomainDetail.dnssec` 与 `recentOperations.action` 输出正确；OpenProvider 映射保留空值；旧字段兼容。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：E1：`pnpm check` 中 shared 37 passed（含 `dnssec.test.ts` 4 项）；server 406 passed / 2 skipped（含 `dnssec-control.test.ts` 状态解析、`openprovider-map` 与契约测试）；OpenAPI 快照已重新生成。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：OpenProvider DNSSEC 读取/关闭适配器、关闭服务与路由。
  - AC：AC-02、AC-03、AC-04、AC-09
  - 依赖：T-01
  - 范围：`apps/server/src/providers/types.ts`、`apps/server/src/providers/openprovider/api.ts`、`openprovider.ts`、`apps/server/src/dnssec/service.ts`、`apps/server/src/routes/domains.ts`、`apps/server/src/app.ts`（或路由注册处）、`apps/server/src/nameservers/service.ts`（仅启动恢复部分）、相关 server 测试
  - 完成：OpenProvider 读取/关闭/回读与可选适配器方法；关闭端点幂等、校验、审计、本地更新、启动恢复与错误映射；fixture 覆盖所有失败分支。
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：E1：`openprovider-provider.test.ts` 覆盖 DNSSEC 读取、关闭 PUT 请求体、回读、回读失败、忽略更新、拒绝与网络失败；`dnssec-control.test.ts` 覆盖成功写回读与本地更新、已关闭 no-op、幂等重放与冲突、四类失败不标记关闭、只读/非 OpenProvider/Mock/404/400 前置校验、最近操作与启动恢复；真实 OpenProvider 写入 NOT_RUN（没有用户授权的测试域名）。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：真实写入验证需用户授权测试域名（不阻塞 fixture 实现与界面验收）
- T-03：NS 预览 DNSSEC 风险与确认码服务端校验。
  - AC：AC-06、AC-07
  - 依赖：T-01
  - 范围：`apps/server/src/nameservers/service.ts`、`apps/server/src/nameservers/batches.ts`、`apps/server/src/routes/nameservers.ts`、相关 server 测试
  - 完成：`buildPreview` 生成三类 DNSSEC 风险；apply 与批次创建校验 `acknowledgedRiskCodes` 并返回 `409 DNSSEC_ACK_REQUIRED`；批次内部后续批沿用授权；无 DNSSEC 风险兼容旧请求。
  - 验证：`pnpm --filter @domain-dashboard/server test`
  - 证据：E1：`dnssec-control.test.ts` 覆盖 OpenProvider 已启用/已关闭/未知、其他 live 注册商未知、Mock 无 DNSSEC 风险、最近 24 小时关闭风险及过期边界、apply 与批次创建缺少确认码返回 `409 DNSSEC_ACK_REQUIRED` 且不写入、携带确认码后 apply 成功与批次后续批内部推进成功。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：域名详情抽屉 DNSSEC 区块、最近操作与 NS 额外确认界面。
  - AC：AC-05、AC-08（详情抽屉部分）、AC-09（展示部分）
  - 依赖：T-02、T-03、T-01
  - 范围：`apps/web/src/api/client.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/components/DomainDrawer.tsx`、`apps/web/src/lib/nameservers.ts`（如需共享风险辅助）、`apps/web/src/styles.css`（仅确需共享样式时）、相关 web 测试
  - 完成：DNSSEC 区块状态/限制/内联确认/进度/结果反馈；关闭调用与查询失效；NS 确认额外复选框与 `acknowledgedRiskCodes`；最近操作按 action 显示标签；不新增弹窗或表格。
  - 验证：`pnpm --filter @domain-dashboard/web test`、隔离免密实例浏览器走查
  - 证据：E2：web 70 passed（含 `nameserver-batches.test.ts` 的 `DNSSEC_ACK_REQUIRED` 文案映射）；隔离免密实例（同构建、数据副本，端口 8795）1280/390 走查：OpenProvider 开启/关闭与 Spaceship 未知状态、内联确认默认焦点在取消、取消不发请求、抽屉 NS 预览 DNSSEC 风险与复选框门禁、成功/未确认/失败结果与重试、390 无横向溢出；结果见 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-dnssec-verify/results.json`、`results-focus.json` 与截图 `01-10`；浏览器控制台 0 错误、页面异常 0；无真实写入请求。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：批量向导 DNSSEC 风险警告与额外确认。
  - AC：AC-08（向导部分）
  - 依赖：T-03、T-04
  - 范围：`apps/web/src/pages/NameserverWizardPage.tsx`、`apps/web/src/lib/nameserver-batches.ts`（错误映射）、相关 web 测试
  - 完成：计划含 eligible DNSSEC 风险时显示额外复选框并阻断创建；提交 `acknowledgedRiskCodes`；重新生成计划重置；`DNSSEC_ACK_REQUIRED` 文案映射。
  - 验证：`pnpm --filter @domain-dashboard/web test`、隔离免密实例浏览器走查
  - 证据：E2：`NameserverWizardPage.tsx` 计划含 eligible DNSSEC 风险时显示额外复选框，未勾选时创建按钮禁用；仅勾常规确认仍禁用，勾选 DNSSEC 后启用并提交 `acknowledgedRiskCodes`；截图 `06-wizard-dnssec-confirm-1280.png`；未创建真实批次；`DNSSEC_ACK_REQUIRED` 中文映射有单测。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-06：文档、OpenAPI 快照、全量验证与实际入口验收。
  - AC：AC-10（并复核 AC-01 至 AC-09）
  - 依赖：T-04、T-05
  - 范围：`docs/design/api-contract.md`、`docs/design/openapi.json`、`docs/provider-api-notes.md`、`DESIGN.md`、`README.md`、`docs/design/openprovider-live.md`、`docs/design/nameserver-batch-execution.md`、`docs/specs/README.md`、本 spec；`pnpm check`、`pnpm build`、实际入口走查
  - 完成：文档与契约一致；`pnpm openapi:generate` 更新快照；`pnpm check` 与 `pnpm build` 通过；实际入口 8765 走查并记录证据；真实写入未授权时如实标 `NOT_RUN`；用户验收通过并提交 `3059701`。
  - 验证：`pnpm check`、`pnpm build`、实际入口手工/自动化走查
  - 证据：E3：`pnpm check` 退出码 0（shared 37、server 406 passed/2 skipped、desktop 21、web 70、ops 30、windows 5、electron 6，Biome 0 error；仅既有原型告警）；`pnpm build` 退出码 0 且预算通过（`assets/index-B6qDiCZJ.js` 370.00 kB minified / 113.81 kB gzip）；`pnpm openapi:generate` 已更新 `docs/design/openapi.json`；`docs/design/api-contract.md` 错误表/新端点与 `provider-api-notes.md`、`DESIGN.md`、`README.md`、spec 索引同步。实际入口 8765：经用户确认 `node scripts/ops.mjs restart --force` 重启，`ops status --json` 为 `running: ok`、`buildChanged: false`、`webBuildId: mxwmay08-m7tm5fr0` 与 `index.html` 一致，入口引用 `assets/index-B6qDiCZJ.js` 且产物含“关闭 DNSSEC”；`/api/v1/health` 正常、服务日志无 level>=50 错误；被中断批次按授权归档 50/50 成功为 paused（nextBatchIndex=1，剩余 5 个可继续）。8765 为局域网密码模式，完整界面走查在仓库外同构建免密隔离实例（端口 8795，数据副本）完成，证据见 E2；用户已验收通过并确认提交与同步，提交 `3059701 feat: add DNSSEC controls and nameserver change guardrails` 已推送 `origin/main`。真实 OpenProvider 关闭写入 NOT_RUN（等待用户提供并授权测试域名）。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：真实 OpenProvider 写验证需用户提供并授权测试域名
- 交付约定：本次 UI/交互改动以用户在实际入口验收为完成条件；验收前不提交，验收后按仓库规范提交与同步。

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认范围 / OpenProvider API 字段 / 设计状态解析 | 共享 `dnssec.ts`、`domains/query.ts`、映射器 | shared/server 单测 | E1：shared 37 passed、server `dnssec-control.test.ts` 状态矩阵与 Mock/非 OpenProvider 断言；E2 界面展示开启/关闭/未知 | VERIFIED |
| AC-02 | OpenProvider DNSSEC 文档 / 设计关闭时序 / 用户确认 | OpenProvider 适配器、`dnssec/service.ts`、路由 | server fixture + 隔离实例界面走查；真实写入需授权 | E1：成功请求体 `{is_dnssec_enabled:false,dnssec_keys:[]}`、回读、本地 flags/raw/detailSyncedAt、recentOperations、幂等重放与脱敏断言；E2 成功结果与等待 DS 提示截图；真实写入 NOT_RUN | VERIFIED |
| AC-03 | 设计幂等与无变更语义 | `dnssec/service.ts`、operations 表 | server 单测 | E1：已关闭 no-op 不发 PUT、changed=false、本地同步；同键重放不新增上游调用；跨域名同键 `409 IDEMPOTENCY_CONFLICT` | VERIFIED |
| AC-04 | 设计失败分类与权限边界 / API 契约 | `dnssec/service.ts`、适配器、错误码 | server 单测 | E1：拒绝→failed、网络→unknown+PROVIDER_UNAVAILABLE、回读失败→READBACK_UNVERIFIED、仍开启→READBACK_MISMATCH；本地不标记关闭；只读/不支持/Mock/404/400 不调用上游 | VERIFIED |
| AC-05 | 设计界面与 [DESIGN.md](../../DESIGN.md) | `DomainDrawer.tsx`、`web/api` | 隔离实例浏览器走查 + web 单测 | E2：`results.json`/`results-focus.json` 与截图 `01-04`、`07-10`：状态/限制、内联确认默认焦点取消、取消无请求、成功/未确认/失败反馈、390 无溢出；控制台/页面错误 0 | VERIFIED |
| AC-06 | Cloudflare/OpenProvider 文档 / 设计风险规则 | `nameservers/service.ts` | server 单测 | E1：`dnssec-control.test.ts` 覆盖三类风险、Mock 无风险、24 小时窗口与过期后消失、riskCodes/risks/domainIds | VERIFIED |
| AC-07 | 用户确认“警告并额外确认” / 设计服务端校验 | `nameservers/service.ts`、`batches.ts`、路由 | server 单测 | E1：apply/batch 缺确认码 `409 DNSSEC_ACK_REQUIRED` 且不创建；带码 apply 成功、batch 创建及后续批推进成功；未知状态同规则 | VERIFIED |
| AC-08 | 设计界面与交互链路 / 确认复选框要求 | `DomainDrawer.tsx`、`NameserverWizardPage.tsx` | 隔离实例浏览器走查 + web 单测 | E2：抽屉与向导均显示风险与额外复选框，未勾选禁用、仅常规勾选仍禁用、勾选后允许；无写入提交；web 70 passed；截图 `05`、`06` | VERIFIED |
| AC-09 | 设计启动恢复与最近操作 | `nameservers/service.ts` 恢复逻辑、`DomainDrawer.tsx` | server 单测 + 浏览器走查 | E1：`recoverInterruptedOperations` 将 dnssec.disable 置 interrupted/unknown(INTERRUPTED)；详情 recentOperations action 与标签；E2 界面显示最近操作与操作结果 | VERIFIED |
| AC-10 | Spec 工作流 / 仓库门禁 | 全部改动与文档 | `pnpm check`、`pnpm build`、实际入口走查 | E3：check/build 通过、OpenAPI 与错误表一致；8765 已重启加载 `mxwmay08-m7tm5fr0` / `index-B6qDiCZJ.js`，健康/静态资源/日志正常，产物含 DNSSEC 功能；隔离实例同构建完成界面走查（E2）；用户已验收通过并提交 `3059701`；真实写入 NOT_RUN（无授权测试域名） | VERIFIED |

### 规格变更记录

- 2026-12-21：新建 SPEC-0023 与设计说明；记录用户确认的三项范围；尚未实现。
- 2026-12-21（实现前细化）：明确 Mock 账号不参与 DNSSEC 状态读取/控制与 NS DNSSEC 风险，`supported` 要求 provider 支持且账号为 live；原因：Mock 为本地演示数据，不涉及真实 DNSSEC 解析；影响 AC-01、AC-06 与设计说明，不影响核心范围。
- 2026-12-21（实现与验证）：T-01 至 T-06 完成，AC-01 至 AC-10 均通过自动化/隔离实例走查与实际入口重启验证；真实 OpenProvider 关闭写入因无用户授权测试域名保持 `NOT_RUN`。
- 2026-12-21（验收与提交）：用户验收通过，已提交 `3059701 feat: add DNSSEC controls and nameserver change guardrails` 并推送 `origin/main`；补充注册商侧 DNSSEC 状态与注册局公开 DNSSEC/DS 查询的数据来源边界及交叉链接，明确注册局查询仅作人工核对、不参与 NS 风险门禁与 `acknowledgedRiskCodes` 校验；不改代码。
