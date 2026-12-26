## SPEC-0046 域名去重统计与重复域名 KPI

- 状态：Implemented（2026-12-26 实现、自动化、隔离实例与生产同模式入口核验通过；用户已验收通过并提交）
- 日期：2026-12-26
- 关联：[设计说明](../design/domain-dedup-stats.md)、[域名默认统计口径与忽略认证失败账号设置](../design/domain-default-scope.md)、[域名分类与默认总数口径](../design/domain-buckets.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：域名可能在账号之间发生转移，同一域名可同时存在于多个账号的本地记录中；将现有域名统计 KPI 统一为按唯一域名去重后的结果，新增“重复域名数”KPI，并在发现重复时提醒用户更新相关账号以清理迁移后的旧记录。
- 用户/角色：管理多注册商账号的本地管理员，在概览、侧栏、账号页摘要与域名分类入口查看域名规模与风险，需要避免域名转移/旧账号缓存重复导致的统计虚高，并在发现重复时知道应更新哪些账号。
- 成功结果：
  - 概览指标带、侧栏域名徽标、账号页摘要条、域名分类计数以及状态/到期/注册商/账号/TLD 分布均按唯一域名去重；`active + accountBlocked = total`。
  - 概览新增静态“重复域名”KPI，显示全库出现在 2 个及以上账号下的唯一域名数量。
  - 当存在重复域名时，概览与账号页显示可关闭的持久提示条，说明通常来自迁移后旧账号未同步，并列出涉及账号；点击“更新相关账号（N）”打开同步范围弹层并仅预选相关 live 账号，不自动同步。
  - 概览与相关页面明确说明去重口径；域名列表、筛选、导出、明细、账号表行内域名数与需要关注列表保持原账号域名记录口径不变。

### 范围

- 包含：
  - `packages/shared/src/schemas.ts`：`StatsSummary` 新增 `duplicateDomains: number` 与 `duplicateAccountIds: string[]`；更新共享/服务端契约测试与 OpenAPI 生成。
  - `apps/server/src/domains/query.ts`：`getStats` 与 `countDomainBuckets` 按去重键与代表记录去重；顶层统计按过滤后匹配集去重；`buckets`、`duplicateDomains` 与 `duplicateAccountIds` 为全库去重口径；新增服务端测试。
  - `apps/web/src/pages/DashboardPage.tsx`：指标带新增静态“重复域名”KPI 与口径说明；`/styles.css` 指标带 5 列与静态单元样式、`<=640px` 第五格跨列；去重说明文案。
  - `apps/web/src/components/DuplicateDomainsBanner.tsx`：概览与账号页共用的持久警告提示条（复用 `.pending-sync*` 与 `.alert-warning` 模板类，列出涉及账号、认证失败提醒、可关闭、条件变化重现、同步中禁用原因）；`SyncScopeDialog.tsx` 新增可选 `initialAccountIds` 预选能力；`DashboardPage.tsx` 与 `AccountsPage.tsx` 同区挂载。
  - `apps/web/src/pages/AccountsPage.tsx`：摘要条去重标签；`apps/web/src/pages/DomainsPage.tsx`：分类下拉去重计数说明（不改选项、列表、筛选、导出、明细）。
  - 文档：`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/domain-default-scope.md`、`README.md` 索引、`docs/specs/README.md`、本规格与设计说明。
- 不包含：
  - 不修改数据库表结构、唯一约束或新增迁移；不删除或改写重复账号域名记录。
  - 不修改 `/api/v1/domains` 列表/分页、`/api/v1/domains/facets`、`/api/v1/export/domains.*`、`/api/v1/domains/match`、NS 候选/预览/批次、账号表 `domainCount` 与账号下钻。
  - 不修改概览“需要关注”列表与 `/domains?attention=1` 查询；不改同步、跳过规则、认证失败判定、`domains.ignoreAuthFailedAccounts` 默认值与设置页。
  - 不新增重复域名明细页、重复标记、仅看重复域名筛选、重复域名导出，不新增冗余记录数、重复率、冲突域名数 KPI 或“陈旧账号”推断字段；提示条不自动执行同步、不修改账号配置。
- 后续阶段：无；上述未纳入项仅在需要时另立规格，不默认启动。
- 支持范围：现有 Windows 11 + Node 24.x + pnpm 12.x 与 Chromium 浏览器；现有 `http://127.0.0.1:8765/` 运行模式保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`。

### 约束与正确结果依据

- 去重键：`lower(trim(name))`；同一键下 ≥2 条记录必跨账号。不得用会剥离 `www.`/URL 的 `normalizeDomainName`。
- 代表记录优先级（高到低）：非认证失败账号优先于认证失败账号；账号连接状态 `connected` → `error` → `unknown`；域名 `lastSyncedAt` 较新优先；账号标签 `localeCompare("zh-CN", { numeric: true, sensitivity: "base" })` 较小优先；账号 ID 较小优先；域名记录 ID 较小优先。
- `StatsSummary` 顶层字段：先对账号域名记录应用现有 `domainWhere`（含搜索/列多选/条件层/`attention`/显式或默认 `bucket`/忽略认证失败账号设置），在匹配记录内去重后计算；`total` 为唯一域名数，状态计数、`autoRenewOff`/`lockOff`/`privacyOff`、`byProvider`/`byAccount`/`byTld`、`expiringBuckets`、`expiring7/14/30` 均按代表记录统计；`latestSyncedAt` 取匹配原始记录的最大 `lastSyncedAt`；`byProvider`/`byAccount`/`byTld`/`expiringBuckets` 各自求和等于 `total`。
- `buckets` 始终全库口径、不随筛选或 `bucket` 变化：`total` 为全库唯一域名数；`active` 为全局代表记录非认证失败账号的唯一域名数；`accountBlocked` 为全局代表记录认证失败账号的唯一域名数；`active + accountBlocked = total`；`stopped` 为全局代表记录 `statusNorm = "suspended"` 的唯一域名数，`ignoreAuthFailedAccounts` 开启时仅计非认证失败账号，关闭时计全部。
- `duplicateDomains` 始终全库口径：去重键组内账号域名记录数 ≥2 的唯一域名数；不随查询筛选、`bucket` 或 `ignoreAuthFailedAccounts` 变化；非负整数。
- `duplicateAccountIds` 始终全库口径：至少拥有一条属于重复域名分组记录的账号 ID 去重数组，按账号 ID 字典序升序；包含潜在 Mock/认证失败账号；不随查询筛选、`bucket` 或忽略设置变化。
- 提醒条：仅 `duplicateDomains > 0` 时显示于概览与账号页；持久内联警告，可手动关闭当前重复数量+账号 ID 组合，条件变化或重载后重现；文案说明通常来自迁移后旧账号未同步并提醒更新相关账号，涉及认证失败账号时提示检查凭据/配置；按钮“更新相关账号（N）”只打开 `SyncScopeDialog` 并预选涉及的 live 账号，不自动同步；无 live 涉及账号、同步运行中或启动中时按钮禁用并显示可见原因；默认入口不传预选仍默认全选全部 live 账号。
- 错误与恢复：统计接口只读，无记录时各计数为 0；无新增写接口；回滚代码与契约字段即可恢复原记录口径；无数据库迁移。
- 质量目标：当前 52 账号/2,084 条记录与合成重复集下结果稳定、响应无明显退化；不新增索引/缓存/迁移；`pnpm typecheck`、全量 `pnpm test`、改动文件 Biome、`pnpm build`（首屏预算）通过。
- 正确结果依据：用户 2026-12-26 确认范围（统一到现有 KPI、活跃账号+最新同步优先代表规则、最小范围只新增重复域名数 KPI）；现有 `domain-default-scope.md`、`api-contract.md`、`domain-buckets` 口径与 SQLite 只读核对（当前 2,084 条记录去重后 2,084，无重复）。

### 验收条件

- AC-01 [MUST] Given 同一规范化域名（含大小写/首尾空白差异）在多个账号下各有一条记录，When 选择一个唯一域名代表记录，Then 先取非认证失败账号（即使认证失败账号的记录同步时间更新）；同为非认证失败账号时取 `connected` 优先于 `error` 与 `unknown`；再取 `lastSyncedAt` 较新；仍相同按账号标签 localeCompare zh-CN（numeric、base）与账号 ID/记录 ID 升序稳定兜底，重复执行结果一致且与输入顺序无关。
- AC-02 [MUST] Given 存在跨账号重复记录且通过 `/api/v1/stats/summary` 传入默认/不同 `bucket`/搜索/多选/条件筛选，When 计算顶层统计，Then 在 `domainWhere` 命中记录内去重后计算 `total`、全部状态/到期计数、`autoRenewOff`/`lockOff`/`privacyOff`、`byProvider`、`byAccount`、`byTld`、`expiringBuckets`、`expiring7/14/30`，重复域名只计一次且分布归属代表记录；`byProvider`/`byAccount`/`byTld`/`expiringBuckets` 各自求和等于 `total`；`latestSyncedAt` 为匹配原始记录最大 `lastSyncedAt`。
- AC-03 [MUST] Given 全库存在跨活跃账号、活跃与认证失败账号、仅认证失败账号、停用解析及跨账号同名记录，When 读取 `StatsSummary`，Then `buckets.total`/`active`/`accountBlocked` 为全库唯一域名口径且不随筛选或 `bucket` 变化，`active + accountBlocked = total`；`buckets.stopped` 按代表记录 `suspended` 统计并随 `ignoreAuthFailedAccounts` 开关变化；`duplicateDomains` 为全库记录数 ≥2 的唯一域名数，`duplicateAccountIds` 为至少拥有一条重复分组记录的账号 ID 去重数组（按账号 ID 升序），二者均不随筛选、`bucket` 或忽略设置变化；`statsSummarySchema` 与 API 契约/OpenAPI 包含非负整数与字符串 ID 数组字段。
- AC-04 [MUST] Given 存在跨账号重复记录，When 调用 `/api/v1/domains`、`/api/v1/domains/facets`、`/api/v1/export/domains.csv|xlsx?scope=filtered`、`/api/v1/domains/match`、NS 候选/预览与读取账号 `domainCount`，Then 全部保持原账号域名记录口径与数量、顺序、筛选、导出列与操作语义；概览“需要关注”列表与 `/domains?attention=1` 也保持记录口径；不新增数据库迁移或写入。
- AC-05 [MUST] Given 概览加载去重统计，When 在桌面 1280 与窄屏 390/320 查看，Then `.stat-band` 显示五格：前四格沿用按钮与下钻路径且值为去重 `buckets`，第五格“重复域名”为静态非按钮（无 `button`/下钻箭头/hover 或焦点假交互），值为 `duplicateDomains` 并带 info 图标、`title` 与 `sr-only` 说明“按唯一域名去重、出现在 2 个及以上账号、全库口径”；桌面 5 列等宽，`<=640px` 两列且第五格跨两列，无横向溢出；概览页头与到期/注册商分布副标题说明唯一域名去重与代表规则；账号页摘要条标签带“（去重）”，域名页分类下拉计数带去重说明且选项/列表/筛选/导出/明细保持不变；复用现有 `.stat-band`/`.stat-cell` 模板，不写一次性表格或近似组件样式。
- AC-06 [MUST] Given 全库存在重复域名且存在 live、认证失败或非 live 涉及账号，When 在概览或账号页查看提醒并操作，Then `duplicateDomains > 0` 时两页同区显示持久内联警告提示条，展示重复域名数、涉及账号数量与账号标签（缺失回退 ID，长文本省略并保留完整 `title`）、旧账号未同步说明，涉及认证失败账号时提示检查凭据/配置；提示条不自动消失，可手动关闭当前“重复数量+涉及账号组合”，组合变化或重载后重现；`duplicateDomains = 0` 或相关统计未加载/失败时不显示；按钮“更新相关账号（N）”打开 `SyncScopeDialog` 且仅默认预选涉及的 live 账号（无可用 live 账号、同步运行中或启动中时禁用并显示可见原因），不自动开始同步，弹层内仍可调整范围、筛选、强制同步与取消，取消/关闭回焦按钮；确认提交时最终请求体 `accountIds` 与弹层所选账号一致；默认页头“选择同步范围…”入口仍默认全选全部 live 账号，认证失败账号获选时继续遵循既有跳过规则；复用现有通知布局类与 `SyncScopeDialog`，不新增一次性样式或重复同步逻辑。
- AC-07 [MUST] Given 实现完成并经用户确认规格与设计，When 运行 `pnpm typecheck`、`pnpm test`、改动文件 Biome、`pnpm build`、`pnpm openapi:generate` 并在隔离实例（独立端口/数据目录，注入重复、无重复、空数据）走查桌面与窄屏、接口与页面后，Then 自动化与构建通过（`pnpm check` 若被既有未跟踪文件 lint 阻断则如实记录），接口/页面数值一致、控制台与服务端日志无异常；经用户确认按原运行模式隐藏重启生产 `8765` 加载新构建并复核 `status --json`、健康接口与页面渲染；文档同步且证据存仓库外目录，验收通过后再提交与同步。

### 风险与恢复边界

- 影响面：`packages/shared` 的 `StatsSummary` 响应 schema；`apps/server` 的 `/api/v1/stats/summary` 计算；`apps/web` 概览、账号页摘要条、域名页分类计数说明；API 契约、OpenAPI 与文档。
- 风险等级：L2（跨共享/API 统计契约与主要 KPI 展示；通过纯函数/服务端单测、OpenAPI 校验、隔离实例断言与生产同模式验证收敛）。
- 恢复边界：无数据库迁移、无数据写入、无同步/权限/运行模式变更；回滚共享字段、查询逻辑与页面/文档改动即可恢复原记录口径；旧客户端忽略新增字段，新前端需与后端一并回滚或兼容缺失字段。

### 设计说明

去重键、代表记录规则、顶层/全库口径、页面展示、替代方案与验证计划见 [域名去重统计与重复域名 KPI 设计](../design/domain-dedup-stats.md)；机制图见该文档。

### 任务

- T-01：共享契约与去重口径确认。
  - AC：AC-03
  - 依赖：无
  - 范围：`packages/shared/src/schemas.ts`、相关共享测试与 OpenAPI 生成前置；不改数据库 schema。
  - 完成：`StatsSummary.duplicateDomains` 与 `duplicateAccountIds` schema 与类型更新，契约测试通过。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm typecheck`、`pnpm openapi:generate`。
  - 证据：E1（shared 14 文件/78 项通过；`pnpm typecheck` 通过；`docs/design/openapi.json` 已生成）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：服务端域名去重统计与回归测试。
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：T-01
  - 范围：`apps/server/src/domains/query.ts`、新增/更新 `apps/server/test` 统计测试；不改列表/导出/facets/NS 查询实现。
  - 完成：代表记录比较与去重辅助、`getStats` 顶层去重、`countDomainBuckets` 全库去重、`duplicateDomains`/`duplicateAccountIds` 计算；新增测试覆盖代表规则、过滤集/全库口径、忽略设置、分布求和、记录口径入口不变与空集；既有测试全部通过。
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm typecheck`、`pnpm openapi:generate`。
  - 证据：E1（新增 `domain-dedup-stats.test.ts` 4 项通过；全量 server 71 文件/517 passed + 2 skipped；隔离实例 API 断言 9 项通过）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：概览重复 KPI、提醒条与页面口径说明。
  - AC：AC-05、AC-06
  - 依赖：T-01、T-02
  - 范围：`apps/web/src/pages/DashboardPage.tsx`、`AccountsPage.tsx`、`DomainsPage.tsx`、`apps/web/src/components/DuplicateDomainsBanner.tsx`、`SyncScopeDialog.tsx`、`apps/web/src/styles.css`；不新增近似表格/卡片组件、不改域名列表与导出弹层。
  - 完成：五格指标带（第四格后新增静态重复域名 KPI 与信息说明）、5 列/窄屏跨列布局、静态单元无假交互、概览与分布文案、账号页去重标签、域名页分类计数说明；两页持久重复提示条、涉及账号与认证失败提示、可关闭/条件变化重现、按钮打开弹层预选相关 live 账号且不自动同步、无 live/同步中禁用原因可见。
  - 验证：`pnpm --filter @domain-dashboard/web typecheck`、`pnpm --filter @domain-dashboard/web test`、`pnpm build`、隔离实例浏览器走查与截图。
  - 证据：E2（web 30 文件/152 项通过；`pnpm build` 首屏预算通过；隔离实例浏览器走查 41/41 项通过，含 1280/390/320、预选弹层与请求体、无重复/无 live/同步中状态；截图 `dedup-overview.png`、`dedup-dialog-preset.png`、`dedup-accounts.png`、`dedup-domains.png`、`dedup-overview-390.png`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：文档、全量门禁、实际入口核验与验收收口。
  - AC：AC-07
  - 依赖：T-02、T-03
  - 范围：`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/domain-default-scope.md`、`docs/design/openapi.json`、`README.md`、`docs/specs/README.md`、本规格与设计说明、仓库外证据目录。
  - 完成：文档与实现一致；全量检查/构建与契约生成记录；隔离实例与生产同模式重启（获用户确认后）核验记录；用户验收通过后提交并同步。
  - 验证：`pnpm typecheck`、`pnpm test`、改动文件 Biome、`pnpm build`、`pnpm openapi:generate`、`node scripts/ops.mjs status --json`、隔离浏览器与生产入口探针。
  - 证据：E1/E2 已完成；生产入口已按原模式重启并复核（PID 3764，`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，`/accounts` 返回 200、`webBuildId=my475e2f-oezc11fn` 与健康接口一致、登录页渲染、控制台 0 错误、无 >=400 响应、服务日志无错误）；用户 2026-12-26 验收通过，随后提交并同步
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认“活跃账号 + 最新同步优先”规则；设计说明代表规则 | `apps/server/src/domains/query.ts` | 服务端单测 | E1：`domain-dedup-stats.test.ts` 覆盖非认证失败优先于更新同步的认证失败、connected 优先、最近同步优先、标签/ID 稳定兜底与大小写空白归一 | VERIFIED |
| AC-02 | 设计说明顶层去重口径；现有 `domainWhere` 语义 | `query.ts` `getStats` | 服务端单测 | E1：`domain-dedup-stats.test.ts` 覆盖默认/显式 bucket/provider/accountId/空结果、状态/到期/属性计数、分布求和与 `latestSyncedAt` 原始最大值 | VERIFIED |
| AC-03 | 用户确认只新增重复域名数；设计说明全库 buckets/duplicateDomains/duplicateAccountIds 口径 | `query.ts`、`schemas.ts`、API 契约/OpenAPI | 服务端 schema 测试 + OpenAPI 校验 | E1：`domain-dedup-stats.test.ts` 覆盖 buckets 分区、忽略设置切换、duplicateDomains/duplicateAccountIds 全库不变；OpenAPI 已生成；隔离 API 断言通过 | VERIFIED |
| AC-04 | 用户确认不改域名列表/筛选/导出/明细；现有列表/导出契约 | 未修改的列表/facets/导出/匹配/NS/账号查询 | 服务端回归测试 + 隔离接口断言 | E1/E2：全量 server 测试通过；隔离实例 `/domains` total 2,090、facets 合计 2,090、match 返回 2 条重复记录、导出 CSV 2,090 行、账号 domainCount 54 均保持记录口径 | VERIFIED |
| AC-05 | 用户确认最小范围与现有 `DESIGN.md`/概览模板；响应式与无障碍规则 | `DashboardPage.tsx`、`AccountsPage.tsx`、`DomainsPage.tsx`、`styles.css` | 隔离实例浏览器走查/截图 + 构建 | E2：隔离走查 41/41 通过，五格 KPI/静态第五格/5 列与窄屏跨列/无溢出/文案/账号页标签/域名页说明均通过；截图 `dedup-overview.png`、`dedup-accounts.png`、`dedup-domains.png`、`dedup-overview-390.png` | VERIFIED |
| AC-06 | 用户确认提醒条 + 定位涉及账号/预选同步方案；现有 `PendingInitialSyncNotice`/`SyncScopeDialog` 契约 | `DuplicateDomainsBanner.tsx`、`SyncScopeDialog.tsx`、`DashboardPage.tsx`、`AccountsPage.tsx` | 隔离实例浏览器走查 + 请求体核对 + 组件/逻辑测试 | E2：隔离走查覆盖两页提示条、涉及账号与认证失败提示、关闭/重载重现、预选 4 账号、取消回焦无 POST、调整到 3 账号后提交范围一致、无重复隐藏、无 live/同步中禁用原因；截图 `dedup-dialog-preset.png` | VERIFIED |
| AC-07 | 项目交付门禁与常驻服务验证规则 | 文档、门禁、生产 `8765` 同模式重启 | typecheck/test/Biome/build/openapi/ops/browser/manual | E1/E2：typecheck/test/build/openapi/Biome 通过；隔离 41/41；生产同模式重启 PID 3764、`buildChanged=false`、`/accounts` 200 且 `webBuildId` 一致、控制台 0 错误、日志无异常；用户 2026-12-26 验收通过 | PASS |

### 规格变更记录

- 2026-12-26：新建 SPEC-0046 与设计说明，记录用户确认范围：统一到现有 KPI、活跃账号+最新同步优先代表规则、最小范围只新增“重复域名数”KPI、不改域名列表展示/筛选/导出/明细；状态 Draft，待用户确认后进入实现。
- 2026-12-26：用户补充“域名转移后旧账号未同步应提醒更新相关账号”并要求概览与账号页共用提示条、识别涉及账号并预选同步；新增 `duplicateAccountIds`、`DuplicateDomainsBanner`、`SyncScopeDialog` 可选初始预选与校验要求，新增 AC-06（原交付门禁顺延为 AC-07）；用户确认规格与设计，状态改为 Accepted 并进入实现。
- 2026-12-26：T-01..T-04 完成，自动化、构建、隔离实例 41/41 走查与生产 8765 同模式重启核验通过；用户验收通过，状态更新为 Implemented。
