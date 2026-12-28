## SPEC-0054 域名搜索词与条件筛选输入规范化

- 状态：Implemented（2026-12-28 实现、自动化/隔离浏览器走查/实际入口加载完成，AC-01–AC-05 VERIFIED；待用户验收后提交）
- 日期：2026-12-28
- 关联：[设计说明](../design/domain-search-normalization.md)、[域名列表双筛选入口与可复用筛选原语设计](../design/dual-filter-entry.md)、[本地未收录域名的注册局参考设计](../design/unlisted-domain-registry-reference.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：让域名顶层搜索与条件筛选的“域名”文本字段支持从链接/URL 形式的输入规范化出有效域名，例如搜索或筛选 `https://www.baidu.com` 时实际查询 `baidu.com`；列表、分面、统计、导出与仅看已选保持一致，并向用户清晰展示实际搜索/匹配词。
- 用户/角色：在域名列表页搜索、粘贴链接、条件筛选、仅看已选或导出域名的本地管理员及 API 使用者。
- 成功结果：
  - 顶层搜索框输入 `https://www.baidu.com/path` 时 URL 仍保留原词，列表等匹配 `baidu.com`（同时匹配 `name` 与 `unicodeName`），chips 显示有效词与来源，窄屏搜索面板实时预览，空态说明实际词。
  - 条件筛选 `域名` 字段的四种操作符都按规范化后的有效词匹配，面板行内提示与 chips 显示有效词和原始值，URL/编辑草稿保留原始值。
  - 普通关键词、大小写、中文/Unicode 名称、`www.com`、`%`/`_` 等边界不被误改写或扩大范围；无效输入按字面回退，不出现误导性的“已规范化”提示。

### 范围

- 包含：
  - `packages/shared/src/domains.ts`：新增并导出 `normalizeDomainSearch(value)`（返回 `{ raw, term, normalized }`）与类型；补充 `domains.test.ts` 覆盖 URL、协议、`www.`、端口、路径、尾点、大小写、Unicode、`www.com`、无效/空白输入与仅大小写变化不标记规范化。
  - `packages/shared/src/domain-filter-conditions.ts`：`domain` 字段匹配（所有操作符）与 `domainFilterConditionSummary` 使用共享规范化 helper；更新 `domain-filter-conditions.test.ts`，保持非结构化字段与账号条件不变。
  - `apps/server/src/domains/query.ts`：`domainWhere` 的 `q` 与 `domainConditionSql` 的域名字段使用共享 helper；顶层 `q` 与域名条件同时匹配 `name`/`unicodeName`，使用字面子串/大小写不敏感比较（`%`/`_` 不通配）；列表/分面/统计/筛选导出通过 `domainWhere` 共享该语义；更新 `apps/server/test/domain-filters.test.ts` 等。
  - `apps/web/src/lib/domain-filters.ts`：`matchesDomainClientFilters` 的 `q` 使用共享 helper，仅看已选与服务端一致；更新 `apps/web/test/domain-filters.test.ts`。
  - `apps/web/src/pages/DomainsPage.tsx`：搜索占位文案、桌面与窄屏反馈、搜索 chips、空态提示、条件 chips/面板提示接线；不重写 URL 原始 `q`/`condition`，不改筛选/选择/分页流程。
  - `apps/web/src/components/table/FilterConditionsPanel.tsx`、`FilterConditionChips.tsx`：增加可选 `describeValueHint` 行内值提示与 `summarizeCondition` 条件摘要回调（默认行为保持通用组件现状，账号页参数与外观不变），同步组件说明/测试。
  - `apps/web/src/styles.css`：仅补充共享 chip 内说明/截断与条件行提示的少量令牌样式，复用 `.chip`、`.filter-condition-*`、`.toolbar-sheet-hint`，不新增一次性表格或贴近表格样式。
  - 文档同步：本 spec、设计说明、`apps/web/src/components/table/README.md`、`docs/design/dual-filter-entry.md`、`DESIGN.md`、`docs/design/frontend-table-design.md`、`README.md` 文档索引与功能摘要、`docs/specs/README.md` 规格清单。
- 不包含：
  - 不新增数据库字段、迁移、API 查询参数或响应字段；不修改 `docs/design/openapi.json` 的契约结构（`q`/`condition` 的语义在既有字段内生效）。
  - 不实现模糊搜索、拼写纠错、分词、相关性排序或额外 Unicode→punycode 转换；不改变 `normalizeDomainName` 既有规则。
  - 不改变列头值筛选（provider/account/status 等）、账号页条件筛选/搜索、账号或域名列表的其他结构化字段过滤。
  - 不把规范化结果写回 URL，不改写搜索框/条件输入草稿，不清理或重置已选/批量/分页状态。
  - 不改变“本地未收录域名的注册局参考”的网络查询规则或空态条件，仅保持其已使用 `normalizeDomainName` 的候选行为兼容。
- 后续阶段：无。
- 支持范围：现有 Web 与 Electron 前端、服务端列表/分面/统计/导出接口与 URL 深链；桌面 1280/1440 与窄屏 390/320；`q` 与条件文本长度上限沿用现有 200 字符。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `normalizeDomainSearch(value)`：`raw = value.trim()`；空输入返回 `{ raw: "", term: "", normalized: false }`；非空先调用 `normalizeDomainName(raw)`，成功则 `term` 为该结果，失败则 `term = raw.toLowerCase()`；`normalized = term !== raw.toLowerCase()`。`normalizeDomainName` 的规则保持不变（去包裹引号、协议/`//`、路径/查询/片段、端口、尾点、转小写、剩余部分含点时去一层 `www.`；`www.com` 保持；普通关键词 `baidu`/`例子` 保持；内部空白/空结果/超长返回 `null`）。
  - 顶层 `q`：`term` 为空不附加条件；否则大小写不敏感地按字面子串同时匹配 `domains.name` 与 `domains.unicodeName`。服务端 SQL、共享条件匹配与客户端 `matchesDomainClientFilters` 对同一关键词得到一致结果；`%`/`_` 作为普通字符，不作为 SQL 通配符。
  - 条件 `domain` 字段：四种操作符（`contains`、`equals`、`startsWith`、`endsWith`）均使用 `normalizeDomainSearch(condition.value).term` 与 `name`/`unicodeName` 做小写比较；服务端 `domainConditionSql` 与共享 `matchesDomainCondition` 使用同一有效值；其他字段按原值/原规则处理。
  - 所有消费方一致：列表与 total、`GET /api/v1/domains/facets`、`GET /api/v1/stats`、筛选导出（XLSX/CSV）与“仅看已选”客户端过滤使用同一套规范化后的 `q` 与条件语义；导出参数仍发送原始 `q`/`condition`。
  - 作用域模型：搜索与条件筛选只收窄可见列表、分面计数、统计与“导出筛选结果”，并参与“仅看已选”的可见集合；不改变已勾选集合，不改变“导出已选”覆盖全部已勾选项的既有范围；搜索/筛选变化后保留已勾选但不在当前结果内的项（由批量条既有提示说明）。界面上可见数量/摘要与实际列表、分面、统计及筛选导出对象一致。
  - URL 与 API 请求保留原始 `q`、`condition`（含 `https://` 等原始值）；界面有效词由共享函数计算；手工构造/旧链接只要包含可规范化的域名值即可直接命中，无需重写 URL。
  - 反馈：桌面搜索 chips 对发生结构变化的搜索显示 `搜索：<有效词>（由 <原始输入> 规范化）`，未变化时保留原格式，仅大小写/首尾空白不提示；窄屏搜索弹窗提示更新并在输入规范化时显示 `将按 <有效词> 搜索（原始输入：<原始输入>）`（`role="status"`）；无结果空态补充实际词与原始输入说明；条件面板对发生结构变化的域名值显示 `将按 <有效词> 匹配（原值：<原始值>）`；条件 chips 显示 `域名 <操作符> <有效词>（由 <原始值> 规范化）`，未变化时保持既有摘要（如“域名 包含 Example”）。长原文在 chip 内截断并通过 `title` 保留全文，不溢出窄屏。
  - 空值/非法值：空白输入不附加约束且不显示规范化提示；`https://`、含内部空白等规范化失败值按原词（小写）字面匹配并显示为空结果，不显示“已规范化”提示，不静默变成无筛选。
- 错误与恢复：
  - 查询/导出失败沿用既有错误提示、重试与保留筛选状态；仅看已选为空沿用现有空态与退出/清除操作。
  - 无数据库写入；输入保持不变；回退代码即可恢复原始查询语义，旧 URL 无需清理。
- 质量目标：规范化 O(n) 纯函数（输入上限 200 字符），不新增网络请求或明显延迟；桌面/窄屏页面与 chips 无横向溢出；既有筛选/表格布局与交互不回退；控制台错误 0，服务端无本次引入异常。
- 正确结果依据：
  - 2026-12-28 用户选择“顶层搜索 + 条件筛选”方案；示例 `https://www.baidu.com` 应尝试查询 `baidu.com` 并清晰反馈。
  - 现有 `normalizeDomainName` 的规则与测试（`packages/shared/src/domains.test.ts`）；现有 `deriveRegistryReferenceCandidate` 已使用同一规范化函数；界面既有文案“搜索域名或 Unicode 名称”；现有双筛选入口的列表/分面/统计/导出/仅看已选共享语义。

### 验收条件

- AC-01 [MUST]：Given 本地列表含 `baidu.com`、`www.baidu.com`、`api.baidu.com` 等域名，When 在桌面或窄屏顶层搜索框输入 `https://www.baidu.com/path?x=1`，Then URL 的 `q` 保留原始输入且搜索框不被改写；列表/total 按 `baidu.com` 匹配并返回相应域名（页码回到 1）；桌面 chips 显示 `搜索：baidu.com（由 https://www.baidu.com/path?x=1 规范化）`，窄屏搜索弹窗显示同义实时 `role="status"` 预览，移除搜索 chip 清除原 `q`；无结果空态说明实际搜索词与原始输入。
- AC-02 [MUST]：Given 数据库包含 ASCII 域名、Unicode 名称与含 `%`/`_` 的名称，When 分别用关键词 `baidu`、中文 `例子`、`www.com`、仅大小写变化 `BAIDU.COM`、非法 `https://`、`two words`、空白输入，以及 `%`/`_` 执行搜索并对比列表/分面/统计/筛选导出/仅看已选，Then 普通关键词与 `www.com` 保持原义；仅大小写变化不显示规范化提示；非法输入按字面回退且不扩大为全部域名；空白不附加关键词约束；`%`/`_` 按字面匹配且服务端与客户端结果一致；服务端顶层 `q` 同时匹配 `name` 与 `unicodeName`，列表、分面计数、统计与筛选导出实际内容与有效词一致。
- AC-03 [MUST]：Given 域名记录 `baidu.com`、`www.baidu.com`、`sub.baidu.com`、`example.com` 与 Unicode 记录，When 对条件筛选 `域名` 字段分别用 `contains`、`equals`、`startsWith`、`endsWith` 输入 `https://www.baidu.com/path`、`WWW.EXAMPLE.COM.` 与普通值，Then 四种操作符均按规范化有效词对 `name`/`unicodeName` 匹配，服务端列表/分面/统计/导出与客户端仅看已选结果一致；条件面板草稿行显示实际匹配词与原值提示，chips 显示有效词与规范化来源，URL 与重新编辑时仍保留原始条件值；非 `domain` 字段与账号页筛选不变。
- AC-04 [MUST]：Given 同时存在顶层 `q`、条件筛选、列头值筛选与分类约束，When 组合应用搜索 `https://www.baidu.com` 与域名条件并切换筛选/分页/仅看已选/清除搜索或条件，Then 各层按既有 AND 规则与规范化后的有效词共同作用；列表、分面计数、统计与导出筛选结果的对象与可见摘要一致；已勾选集合与“导出已选”范围不因搜索或条件改变；手工构造 `?q=https%3A%2F%2Fwww.baidu.com&condition=domain%3Aequals%3Ahttps%3A%2F%2Fwww.baidu.com` 的深链无需重写 URL 即生效；既有本地未收录注册局参考候选仍按同一规范化域名可触发。
- AC-05 [MUST]：Given 实现与文档完成，When 运行 `pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算）、改动文件 Biome，执行隔离实例的 1280/1440/390/320 浏览器走查并在保持原运行模式的前提下让实际入口 `http://127.0.0.1:8765/` 加载最新构建，Then 自动化/构建通过、改动文件 0 error（若全仓 `pnpm check` 仍被既有未跟踪草稿阻塞则如实记录）；文档与索引同步；桌面/窄屏提示与 chips 无溢出、控制台错误 0、服务端无本次引入异常；实际入口保持 `running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`；未触碰既有未跟踪文件与真实数据；验收前提交待用户确认后按仓库规范收口。

### 风险与恢复边界

- 影响面：共享域名/条件匹配、服务端列表/分面/统计/筛选导出查询、客户端仅看已选、域名页搜索/条件提示与共享筛选组件可选回调；不涉及数据库结构、认证权限或网络查询行为。
- 风险等级：L2（跨共享包/服务端/前端查询语义，用户可见结果变化；规则确定且有完整测试与既有 URL 兼容，可整体回退）。
- 恢复边界：按文件回退即可恢复原始搜索/条件语义；不修改 URL、不写数据、不迁移；旧链接与用户输入无需处理。

### 设计说明

见 [域名搜索词与条件筛选输入规范化设计](../design/domain-search-normalization.md)（含参考实现与复用清单、规范化规则表、机制图、作用域模型与失败回滚）。

### 任务

- T-01：共享规范化函数、条件匹配与摘要
  - AC：AC-02、AC-03
  - 依赖：无
  - 范围：`packages/shared/src/domains.ts`、`packages/shared/src/domain-filter-conditions.ts` 与对应测试
  - 完成：`normalizeDomainSearch` 与 `normalizeDomainName` 边界测试通过；条件四种操作符按有效词匹配；摘要保持未变化值原格式并标注变化值来源
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm typecheck`
  - 证据：E1：`pnpm --filter @domain-dashboard/shared test` 14 文件/83 项通过（新增 `normalizeDomainSearch` 3 项与条件规范化测试）；`domainFilterConditionSummary` 对未变化值保持“域名 包含 Example”，对 `https://www.baidu.com/path` 输出“域名 包含 baidu.com（由 https://www.baidu.com/path 规范化）”；四种操作符条件匹配测试通过；`pnpm typecheck` 退出码 0
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：服务端查询与客户端仅看已选一致性
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：T-01
  - 范围：`apps/server/src/domains/query.ts`、`apps/web/src/lib/domain-filters.ts` 与 server/web 测试
  - 完成：`domainWhere` 与 `domainConditionSql` 使用共享有效词并同时匹配 `name`/`unicodeName`；`%`/`_` 字面匹配；列表/分面/统计/筛选导出与客户端结果一致
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm --filter @domain-dashboard/web test`
  - 证据：E2：新增 `apps/server/test/domain-search-normalization.test.ts` 3 项与 `apps/web/test/domain-filters.test.ts` 规范化断言通过：`q=https://www.baidu.com/path?x=1` 在 list/total/facets/stats/筛选导出均为 3 条 baidu 域名；`例子`/`https://例子.测试/path`/punycode 匹配 `name`/`unicodeName`；`https://`、`%`、`_` 返回空且不扩大范围；`condition=domain:equals:https://www.baidu.com/path` 等四种操作符及 q+条件组合过滤、分面/统计/导出一致；客户端仅看已选对 q 与条件使用同一规范化结果；全量 `pnpm test` 退出码 0（server 72 文件/523 通过、2 skipped；web 45 文件/218 项；shared 83；desktop 21；ops 30；windows 5；electron 6）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：搜索/条件界面提示与窄屏布局
  - AC：AC-01、AC-03、AC-04、AC-05
  - 依赖：T-01
  - 范围：`DomainsPage.tsx`、`FilterConditionsPanel.tsx`、`FilterConditionChips.tsx`、`styles.css` 与 web 测试
  - 完成：桌面/窄屏搜索反馈、chips、空态、条件行提示与条件 chips 完整显示且不改变 URL/编辑原值；320/390 无溢出
  - 验证：web 测试 + 隔离实例浏览器走查
  - 证据：E3：隔离实例（8799，独立 SQLite 副本）Playwright 最终 52/52 检查通过、consoleErrors 0、pageErrors 0：输入 `https://www.abrasiveandmotionus.com/path?x=1` 后 URL `q` 与 API 请求保留原始值、列表按 `abrasiveandmotionus.com` 匹配、chips 显示“搜索：abrasiveandmotionus.com（由 https://... 规范化）”；390/320 搜索弹窗实时 `role="status"` 预览与 chip 省略显示通过且无横向溢出；条件面板实时显示“将按 abrasiveandmotionus.com 匹配（原值：...）”，应用后 URL 保留原始 `condition=domain:contains:https://...`、条件 chip 显示有效词+来源；不存在网址空态显示“已按 no-such-domain-zzz-98765.com 搜索（原始输入：https://...）”；普通关键词 `accessoire` 不出现规范化提示；条件 chip 长文本改为单行左对齐尾部省略并保留完整 title；1440 视口同等通过；关键截图已实际查看：`desktop-1280-search-normalized.png`、`desktop-1280-condition-panel-hint.png`、`desktop-1280-condition-applied.png`、`desktop-1280-empty-normalized.png`、`narrow-390-search-preview.png`、`narrow-390-search-results.png`、`narrow-320-condition-hint.png`、`desktop-1440-domains.png`；证据目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\domain-quick-search-evidence`；最终气泡改版构建的隔离走查（`domain-hover-bubble-evidence`，108/108）中 `search normalization regression intact` 再次通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：文档、全量门禁与实际入口交付验证
  - AC：AC-05
  - 依赖：T-01、T-02、T-03
  - 范围：`README.md`、`docs/specs/README.md`、本 spec 与设计说明、组件/筛选设计说明同步；构建与运行复核
  - 完成：文档与实现一致；全量门禁通过或如实记录既有阻塞；实际入口保模式加载最新构建并核对状态、控制台与日志
  - 验证：`pnpm check`、`pnpm test`、`pnpm build`、浏览器走查、`node scripts/ops.mjs status --json`、截图/日志归档
  - 证据：E4：最终代码（含 SPEC-0053 气泡改版）`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0（shared 14 文件/83 项、server 72 文件/523 通过 + 2 skipped、desktop 5 文件/21 项、web 45 文件/218 项、ops 30、windows 5、electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-45Vb_MkD.js` 373.69 kB minified / 114.95 kB gzip，CSS `assets/index-CcpIBCtY.css`）；改动文件 Biome 0 error；`pnpm check` 退出码 1 仅因既有未修改未跟踪草稿 `prototype/filter-popover-draft.html` 的 8 条 Biome error（7 条 `useValidAnchor` + 1 条 `useAriaPropsSupportedByRole`；typecheck/test 在 check 与独立运行均通过，日志在证据目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\domain-hover-bubble-evidence`）；文档已同步 DESIGN、前端表格规范、表格组件 README、双筛选入口设计、README 功能摘要/索引与规格清单；未修改数据库结构/OpenAPI 请求响应结构，未触碰既有未跟踪文件与真实数据；实际入口 `http://127.0.0.1:8765/` 已保模式重启加载最新构建（server PID 38200、launcher PID 40988，均 `MainWindowHandle=0`；日志 `data/server-live-20261228-quick-actions-final.*.log`）：`status --json` 为 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，health `webBuildId=my6whnqg-0aye05ku` 与 dist meta 及实际入口 meta 一致；实际入口登录页 HTTP 200、密码输入 1、引用 `/assets/index-45Vb_MkD.js` 与 `/assets/index-CcpIBCtY.css`、console 错误 0、≥400 响应 0（`prod-entry-check-final.json`、`prod-8765-login-final.png`）；SPEC-0053 隔离走查 108/108 含搜索规范化回归；待用户验收后提交
  - 状态：VERIFIED
  - 下一步：用户验收后提交并同步
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户选择顶层搜索规范化；示例与既有搜索 chip | `domains.ts`、`DomainsPage.tsx`、`FilterBottomSheet` 接线 | 单测 + 浏览器 1280/390 走查 | E1/E3 | PASS |
| AC-02 | `normalizeDomainName` 规则；现有查询/导出契约 | `domains.ts`、`domain-filters.ts`、`query.ts`、`DomainsPage.tsx` | shared/server/web 单测与集成断言 | E1/E2/E3 | PASS |
| AC-03 | 用户选择条件筛选规范化；四操作符契约 | `domain-filter-conditions.ts`、`query.ts`、`FilterConditionsPanel.tsx`、`FilterConditionChips.tsx` | shared/server/web 测试 + 浏览器走查 | E1/E2/E3 | PASS |
| AC-04 | 双筛选入口作用域与仅看已选既有契约 | `domain-filters.ts`、`query.ts`、`DomainsPage.tsx` | 组合筛选集成测试 + 浏览器自然路径走查 | E2/E3 | PASS |
| AC-05 | 项目交付门禁与常驻服务规则 | 上述文件与文档 | typecheck/test/build/Biome/实际入口状态核对 | E4 | PASS |

### 规格变更记录

- 2026-12-28：新建并记录用户确认的方案（顶层搜索 + 条件筛选，URL 保留原始输入并显示清晰提示）；用户指示继续，状态更新为 Accepted。
- 2026-12-28（实现）：完成共享 `normalizeDomainSearch`、服务端/客户端查询与筛选一致性、桌面/窄屏搜索与条件提示、条件 chip 单行省略样式与文档；完成自动化、隔离走查与实际入口加载验证。
- 2026-12-28（联动修订）：SPEC-0053 域名悬停/操作气泡改版重跑全量门禁与隔离走查（108/108，含 `search normalization regression intact`），更新实际入口构建与证据；搜索规范化规则未变。
