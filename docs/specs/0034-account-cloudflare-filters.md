## SPEC-0034 账号页 Cloudflare 风格条件筛选

- 状态：Implemented（2026-12-24 用户确认规格并纳入 T-05；全部必需 AC 已验证，用户验收通过，生产 8765 已按原模式重启并加载最新构建）
- 日期：2026-12-24
- 关联：[设计说明（账号页 Cloudflare 风格条件筛选）](../design/account-cloudflare-filters.md)、[账号筛选与批量同步操作设计](../design/account-sync-filters-bulk.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[API 契约](../design/api-contract.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：将账号页筛选按 Cloudflare 完整版标准实现为工具栏 `筛选` 按钮 + 锚定面板内的“字段 / 操作符 / 值”条件行构建器，草稿与应用分离，生效条件以可编辑/可移除 chips 呈现；移除 Excel 列头漏斗/值清单/窄屏底部抽屉方向，并移除账号页 Mock/账号类型展示与筛选入口。
- 用户/角色：在桌面与窄屏浏览器管理多家注册商账号的本地管理员；需要在真实账号列表中按账号、注册商、连接状态与全量刷新规则组合条件，并明确区分草稿与已生效条件。
- 成功结果：点击 `筛选` 在锚定面板中逐行构造字段/操作符/值条件，点击 `应用筛选` 后 URL、chips、表格结果与导出结果一致；关闭/Esc/点外不静默应用；表头只保留排序/帮助/列宽；窄屏同一面板两行条件布局且无横向溢出；账号页不再出现 Mock 徽标、提示与账号类型筛选入口；域名页列头筛选的共享行悬停“仅看此项”改为行内推开计数且保持计数可见。

### 范围

- 包含：`packages/shared` 账号筛选条件模型（字段/操作符/枚举配置、规范化、URL/query 解析与序列化、摘要、本地匹配、旧单值兼容）；`accountExportQuerySchema` 与导出路由接线（新 `condition`/`match` 严格校验、旧单值兼容、OpenAPI/契约更新）；`apps/web` 账号页工具栏 `筛选` 按钮计数徽标、锚定条件面板、草稿/应用、生效 chips 编辑/移除/清除全部、旧链接解析、导出 query；共享 `FilterConditionsPanel` / `FilterConditionChips` 与 `.filter-condition-*` 样式、窄屏两行条件布局、焦点/回焦/Esc/点外；账号页移除 Mock 徽标/提示/账号类型字段；当前实例 `cleanup-mock` 预览（如发现 Mock 再另行确认停服清理）；共享 `FilterOptionList` / `FilterOptionRow` 桌面悬停推开计数修复及域名表回归（T-05）；文档、测试与验收。
- 不包含：Excel 列头漏斗筛选、值清单/出现次数/全选/反选/仅看此项（账号页）、底部抽屉与左滑；服务端账号筛选端点或 facets 接口；数值/日期/范围/嵌套条件与分组；账号数据模型、导出列/文件名/格式、同步任务、CSV 配置导入或 Mock 后端能力删除；域名页现有列头筛选入口与交互模型（仅修复共享行悬停推开计数）；skills 真源提交（按 `skill-authoring-sync` 单独展示 diff 并经用户确认）。
- 支持范围：项目现有桌面与移动 Chrome 浏览器验收（Windows PowerShell 运行门禁）；本地单用户控制台；不改变运行模式、认证或端口。

### 约束与正确结果依据

- 状态/数据不变量：生效状态为 `{ match: "all" | "any", conditions: Array<{ field, operator, value }> }`，稳定标识序列化；默认最多 5 条条件，草稿至少保留 1 行；`match` 在有效条件 ≤1 条时规范化为 `all`；打开复制生效状态为草稿，修改字段/操作符/值、增删行、切换 AND/OR 只改草稿；`应用筛选`（或文本框非 composition Enter）才写 URL、重置 `page=1`、关闭并回焦；关闭/Esc/点外丢弃草稿不改 URL/chips/结果；chips 文本编辑打开面板并聚焦对应行；chip × 移除、面板 `清除全部`、chips `清除全部`立即改生效状态并重置 `page=1`（面板若打开保持打开）；顶部搜索 `q` 独立序列化，结果按“搜索 AND 条件”匹配。
- 字段与匹配：`account` 文本（包含/等于/开头是/结尾是；忽略大小写匹配账号标签或 ID 任一）；`provider` 枚举等于；`status` 枚举等于（`normal/auth_failed/error/unknown/attention`，`attention` 命中认证失败或需要处理）；`sync` 枚举等于（`participating/paused/auth_blocked/fresh`，按 `accountSkipPreview` 与 `sync.skipFreshMinutes` 判定，阈值为 0 时 `fresh` 不匹配并显示可见说明）；字段切换重置默认操作符并清空值；枚举必须显式选择。
- URL/API 契约：URL 写入可选 `match=any` 与重复 `condition=field:operator:value`（`all` 省略；值首尾去空、内部字符保留、冒号只分割前两段），旧单值 `provider`/`status`/`sync` 在无 `condition` 时映射为 `equals` 条件；应用/清除时移除旧 `provider`/`kind`/`status`/`sync`；非法/空/未知/超长/超 5 条 URL 条件忽略；`GET /api/v1/export/accounts.csv|xlsx` 接受新参数并对非法格式/字段/操作符/枚举/空值/超长/超 5 条/非法 `match` 返回 `400 VALIDATION_ERROR`，无 `condition` 时兼容旧单值 `provider`/`status`/`sync`，导出结果与页面共享匹配/排序一致。
- Mock 处置：账号页不出现 Mock 徽标/提示/账号类型筛选入口；后端 `kind` 数据与 Mock 能力保留；`node scripts/ops.mjs cleanup-mock` 预览结果为 0 个 Mock 账号（2026-12-24），无需停服/备份/删除；若未来有 Mock 则按现有 ops 流程另行确认。
- T-05 行悬停规范：共享 `FilterOptionList`/`FilterOptionRow` 桌面行悬停或键盘 `:focus-visible` 时在行内展开蓝色“仅看此项”（宽度 0→58px、左间距 6px、约 180ms ease-out），按钮占用行内空间将计数向左推开且保持计数可见，不覆盖/隐藏计数或标签；鼠标移出恢复；按钮不嵌套在 `<label>` 内；`prefers-reduced-motion` 过渡收敛；触屏不常显；点击“仅看此项”只保留该字段单值并保持面板打开。
- 正确结果依据：用户确认采用 Cloudflare 完整版标准（工具栏 Filters + 字段/操作符/值三段式条件行 + 草稿/应用 + chips，表头只保留排序/列宽；窄屏同一面板两行布局）；用户确认最小字段集（账号文本 + 注册商/连接状态/全量刷新枚举，去掉账号类型）、移除账号页 Mock 展示并预览清理、按 CF 标准草稿/应用分开，并将共享 `FilterOptionList` 悬停推开计数修复纳入 T-05；`admin-console-design` 的 `references/cloudflare-filter.md` 与 `fable5.1-high` 参考实现；项目 `AnchoredPopover` 外壳与现有导出契约。
- 错误与恢复：磁盘/网络只读导出失败沿用现有 toast 与错误处理，不清空草稿/生效条件；面板无有效条件时 Apply 禁用并显示原因；URL 非法条件忽略并规范化；导出非法条件 400 且不写文件；`fresh` 阈值 0 时显示说明且不伪造匹配；关闭丢弃草稿可重新从生效状态打开。
- 质量目标：`pnpm typecheck`、全量 `pnpm test`、目标文件 Biome、`pnpm build`（首屏预算）与相关 OpenAPI 生成/校验通过；`pnpm check` 的未跟踪既有原型 lint 阻塞按用户确认记录；隔离实例与生产实际入口（保持 `lan + password`、隐藏窗口、`buildChanged=false`）实测通过；表格回归无破坏。

### 验收条件

- AC-01 [MUST] Given 账号页存在旧单值链接（如 `/accounts?status=attention`、`/accounts?provider=openprovider`、`/accounts?sync=fresh`）或无筛选链接，When 解析并渲染筛选状态，Then 旧单值映射为 `equals` 条件并显示可移除 chip，未知/空/非法旧参数忽略；新 `condition`/`match` URL 可解析为条件并展示规范 chips（两条以上显示全部/任一满足），`match` 缺省为 all、≤1 条时规范化为 all；`q`、`sort`、`order`、`pageSize` 保持不变。
- AC-02 [MUST] Given 桌面视口打开账号页筛选，When 点击工具栏 `筛选`（显示生效条件数徽标、`aria-haspopup/expanded/controls`）并使用字段/操作符/值条件行，Then 面板锚定按钮、默认宽 560px、带箭头/视口夹取/上下翻转、三段式固定标题/唯一滚动条件区/固定底栏；默认 4 个字段可选（账号/注册商/连接状态/全量刷新），字段类型对应操作符与控件，切换字段重置操作符并清空值，枚举必须显式选择；最多 5 条（添加禁用并显示原因）、至少 1 行（移除禁用并显示原因）；两行及以上显示 `全部满足 (AND)` / `任一满足 (OR)` 切换且文字/可访问名同步；无有效条件时 Apply 禁用并显示原因；文本框 Enter（非中文输入法 composition）应用。
- AC-03 [MUST] Given 筛选面板草稿已修改，When 点击关闭/Esc/点击外部/关闭按钮，Then 草稿丢弃，URL、chips、表格结果与计数不变，Esc/关闭回焦 `筛选` 按钮、点外不抢焦点；重新打开时从生效条件重建草稿。When 点击 `应用筛选`，Then 规范化草稿（去空行/非法行、≤1 条归一 all），一次写入 `condition` 重复参数与必要 `match=any`、移除旧参数、重置 `page=1`、保留 `q`/排序/`pageSize`，关闭并回焦，chips、计数、表格结果与导出 query 一致。
- AC-04 [MUST] Given 已有生效条件，When 点击条件 chip 文本、chip × 移除、面板 `清除全部`、chips `清除全部` 或空态“清除搜索与筛选”，Then 文本 chip 打开面板编辑并聚焦对应行；移除/清除立即写 URL、重置 `page=1`、更新 chips/结果/计数（面板若打开保持打开）；`清除全部` 不误清搜索，搜索 chip 独立移除；无条件时清除按钮禁用并说明原因；空态清除同时清搜索与条件。
- AC-05 [MUST] Given 账号页筛选字段与匹配语义，When 使用账号文本四种操作符、注册商、连接状态（含 attention）、全量刷新（participating/paused/auth_blocked/fresh）以及 AND/OR 组合并叠加搜索 `q`，Then 结果与 `filterAccounts` 匹配一致（文本忽略大小写匹配标签/ID 任一；attention 命中认证失败或需要处理；fresh 遵循 `skipFreshMinutes`，阈值 0 时显示可见说明且不匹配）；`GET /api/v1/export/accounts.csv|xlsx` 接受相同 `condition`/`match` 并导出与页面一致的账号、排序和 16 列格式，非法条件/枚举/`match`/超 5 条/空值/超长值返回 `400 VALIDATION_ERROR`，旧单值 `provider`/`status`/`sync` 兼容。
- AC-06 [MUST] Given 窄屏视口（393×852、320×720）与桌面视口，When 打开同一 Cloudflare 筛选面板，Then 窄屏条件行重排为两行网格（字段/操作符/移除 + 值整行、值控件最小可读）、底栏动作可换行不溢出、无页面横向溢出、无 Excel 底部抽屉/左滑残留；隐藏 Enter 提示仍保留禁用原因；焦点/关闭/应用/回焦与表格/列宽无破坏（表头只保留排序/帮助/列宽，不出现漏斗）。
- AC-07 [MUST] Given 账号页与当前实例数据，When 加载最新构建并检查账号页与 `cleanup-mock` 预览，Then 账号页不出现账号类型筛选、Mock/真实种类徽标、Mock 批量提示或配置弹窗 Mock 计数文案（相关落点按设计）；账号表与导出仍正常显示真实账号；`cleanup-mock` 预览 0 个 Mock（若发现则记录并另行确认），后端 Mock 能力与数据不被删除；实际入口、隔离实例控制台与服务端日志无新增异常。
- AC-08 [MUST] Given 实现与验证完成，When 运行 `pnpm typecheck`、全量 `pnpm test`、目标文件 Biome、`pnpm build`、OpenAPI 生成/校验并在隔离实例/实际入口走查，Then 全部通过（`pnpm check` 的未跟踪既有原型 lint 阻塞按用户确认记录）；文档（DESIGN、README、表格规范/组件说明、API 契约/OpenAPI、设计说明/SPEC 索引）同步；测试证据与截图保存在仓库外证据目录；用户验收通过后再提交，实际入口保持原 `lan + password` 模式、隐藏窗口与 `buildChanged=false`。
- AC-09 [MUST] Given 域名页列头筛选或窄屏字段筛选打开 `FilterOptionList`，When 在桌面悬停或键盘聚焦值清单行并点击“仅看此项”，Then 蓝色按钮从 0 展开至 58px 并带 6px 左间距（约 180ms ease-out），计数保持可见并被向左推开，不覆盖或隐藏计数/标签；鼠标移出恢复折叠；点击只保留当前字段单值且面板保持打开；`prefers-reduced-motion` 下过渡时长收敛且最终布局可用；触屏不常显；域名筛选无控制台/页面错误。

### 风险与恢复边界

- 影响面：`packages/shared` 筛选类型/解析/匹配/导出 schema；`apps/server` 导出路由与导出测试、OpenAPI 快照；`apps/web` 账号页、新增共享条件面板/chips/样式、账号页 Mock 展示清理、共享值清单行悬停样式、shared 测试；文档与契约；skills `admin-console-design` 按单独授权处理。
- 风险等级：L2（跨共享数据契约、URL/query、导出 API 与主要筛选交互；面板焦点/窄屏布局为交互高风险点，通过共享纯函数测试、OpenAPI 校验、隔离/实际入口走查收敛）。
- 恢复边界：无数据库迁移、无数据写入、无外部 API；回退共享条件模型/页面/组件/样式/导出 schema/路由/测试与文档即可恢复原状态（旧 `provider/status/sync` 单值 URL 与新实现兼容）；不触碰用户未跟踪的 `docs/references/` 与 `prototype/filter-popover-draft.html`。

### 设计说明

参考实现/复用清单、字段与语义、URL/API 契约、Mock 处置、交互与焦点、机制图、关键决策、失败回滚与验证计划见 [账号页 Cloudflare 风格条件筛选设计](../design/account-cloudflare-filters.md)。T-05 共享 `FilterOptionList` 桌面悬停推开计数修复已按用户确认纳入；skills `admin-console-design` 补强按 `skill-authoring-sync` 单独展示 diff 经确认后提交。

### 任务

- T-01：共享条件筛选模型与导出/URL 契约（AC-01、AC-05）。
  - 依赖：无。
  - 范围：`packages/shared/src/account-filters.ts`、`packages/shared/src/accounts.ts`、`packages/shared/src/index.ts`、`packages/shared/src/schemas.ts`、`apps/server/src/routes/export.ts`、shared/server 测试、`docs/design/openapi.json`、`docs/design/api-contract.md`。
  - 完成：字段/操作符/枚举配置、规范化、URL/query 解析序列化、匹配、摘要、旧单值兼容、导出严格校验与契约快照更新。
  - 验证：shared `account-filters.test.ts` / `accounts.test.ts`、server `account-export.test.ts`、`pnpm openapi:generate`。
  - 证据：shared 11 个测试文件 56 项通过；server `account-export.test.ts` 5 项通过；OpenAPI 已重新生成并包含 `match`/`condition` 查询参数且移除导出 `kind` 参数。
  - 状态：VERIFIED
- T-02：账号页 Cloudflare 条件面板与 chips（AC-02、AC-03、AC-04）。
  - 依赖：T-01。
  - 范围：`apps/web/src/components/table/FilterConditionsPanel.tsx`、`FilterConditionChips.tsx`、`AnchoredPopover.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/lib/account-filters.ts`、`apps/web/src/styles.css`、web 测试。
  - 完成：工具栏筛选触发计数、锚定面板三段式、字段/操作符/值条件行、草稿/应用、chips 编辑/移除/清除、焦点与关闭策略。
  - 验证：web 单测/typecheck、隔离实例桌面 1280/1440 走查。
  - 证据：`account-filters.test.ts` 与 web 全量测试通过；隔离实例 `account-results.json` 51/51 通过（面板 560px/三段式/草稿应用/回焦/点外/芯片编辑与移除/旧链接/清除/短视口滚动/表格几何），截图 `cf-desktop-open.png`、`cf-desktop-applied.png`、`cf-desktop-1440-applied.png`。
  - 状态：VERIFIED
- T-03：窄屏条件布局与账号页 Mock 展示清理（AC-06、AC-07）。
  - 依赖：T-01、T-02。
  - 范围：条件面板样式窄屏规则、`AccountsPage.tsx` Mock 展示清理、`AccountImportDialog.tsx` 相关 Mock 计数文案、`cleanup-mock` 预览记录；不删除后端能力。
  - 完成：393/320 两行条件布局与底栏换行、无溢出；Mock 徽标/提示/计数清理；预览记录 0 Mock。
  - 验证：隔离实例 393×852/320×720 走查、`node scripts/ops.mjs cleanup-mock` 预览、类型检查。
  - 证据：`account-results.json` 窄屏断言通过，`extra-results.json` 账号配置弹窗与 fresh 警告断言通过；截图 `cf-mobile-393.png`、`cf-mobile-320.png`、`cf-mobile-320-tight.png`、`cf-fresh-warning.png`；`cleanup-mock` 输出“未发现 Mock 账号（数据库: data/domain-dashboard.sqlite）”。
  - 状态：VERIFIED
- T-04：文档、门禁、实际入口走查与用户验收（AC-08）。
  - 依赖：T-01、T-02、T-03、T-05。
  - 范围：所有受影响文档、skills `admin-console-design`（单独 git diff 确认）、隔离实例与生产 8765 最终验证。
  - 完成：typecheck/全量测试/目标 Biome/build/OpenAPI 校验通过（记录 `pnpm check` 既有原型 lint 阻塞）；隔离与生产实际入口走查截图/断言无异常；实际服务同模式重启保持 `lan + password`、隐藏窗口、`buildChanged=false`；用户验收通过后提交。
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm exec biome check <目标文件>`、`pnpm build`、OpenAPI 校验、`node scripts/ops.mjs status --json`、浏览器走查。
  - 证据：隔离实例最终走查 `account-results.json` 51/51、`extra-results.json` 18/18、`t05-results.json` 15/15 通过；`pnpm typecheck`、全量 `pnpm test`（shared 56、server 454 passed/2 skipped、desktop 21、web 104、ops 30、windows 5、electron 6）、`pnpm build`（首屏预算 371.27 kB / 114.31 kB gzip）与目标文件 Biome 通过；`pnpm check` 仅在 lint 阶段因未跟踪既有 `prototype/filter-popover-draft.html` 的 8 条 Biome 错误失败（保留不动）。经用户确认已按原模式重启生产 8765（PID 19160、隐藏窗口 `MainWindowHandle=0`、`lan + password`、`0.0.0.0:8765`、`buildChanged=false`、`webBuildId=my1918xn-lm088pu1`），实际入口 `/accounts` 加载最新静态资源 `index-DKbVqLzt.js` 且控制台 0 错误（未登录显示登录页，截图 `prod-entry-current.png`）；用户于 2026-12-24 验收通过。skills 补强已单独提交 `91da820` 并推送 github/gitee。
  - 状态：VERIFIED
- T-05：共享 `FilterOptionList` / `FilterOptionRow` 桌面悬停“仅看此项”改为行内推开计数并回归域名表列头筛选（AC-09）。
  - 依赖：无。
  - 范围：`apps/web/src/components/table/FilterOptionList.tsx`、`FilterOptionRow.tsx`、`apps/web/src/styles.css`、域名表验证。
  - 完成：按 `admin-console-design` 列头值筛选标准实现行内推开计数（0→58px、6px 间距、180ms ease-out、计数保持可见、reduced-motion 收敛、触屏不常显），域名筛选行为回归通过。
  - 验证：隔离/实际入口域名表 1280 悬停/键盘实测 + 截图/样式断言。
  - 证据：`t05-results.json` 15/15 通过（悬停宽度 58px/margin 6px/计数左移且保持可见/移出折叠/键盘 focus-visible/Enter 应用单值/清除恢复/reduced-motion 0.00001s/触屏不常显/无控制台错误），截图 `t05-domain-hover.png`、`t05-domain-hover-popover.png`、`t05-domain-touch.png`。
  - 状态：VERIFIED

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认 CF 标准 + 旧链接兼容要求 | T-01/T-02 共享解析与账号页 | shared/web 单测 + 浏览器 URL 走查 | shared `accounts.test.ts`/`account-filters.test.ts`；`account-results.json` 旧链接/非法参数项 | VERIFIED |
| AC-02 | CF 标准三段式 + `fable5.1-high` 参考实现 | T-01/T-02 | web 单测 + 隔离桌面走查 | `account-results.json` 面板几何/默认行/字段联动/匹配切换/焦点项；`cf-desktop-open.png` | VERIFIED |
| AC-03 | CF 标准草稿/应用契约 + 用户确认 | T-02 | web 单测 + 隔离桌面走查 | `account-results.json` 草稿不应用/Esc/关闭/点外/应用/回焦项 | VERIFIED |
| AC-04 | CF 标准 chips/清除契约 + 用户确认 | T-02 | 浏览器走查 + 单测 | `account-results.json` chip 编辑/移除/清除/搜索共存/空态项 | VERIFIED |
| AC-05 | 用户确认最小字段集/移除 Mock + 现有导出契约 | T-01 | shared/server 测试 + 导出走查 | shared/web 单测、server `account-export.test.ts`、`extra-results.json` 组合/Enter/fresh 项 | VERIFIED |
| AC-06 | CF 标准窄屏两行布局 + 项目表格规范 | T-02/T-03 | 隔离 393/320 走查 + 表格回归 | `account-results.json` 393/320/表格几何项；`extra-results.json` 320 无裁切项；`cf-mobile-320-tight.png` | VERIFIED |
| AC-07 | 用户确认移除账号页 Mock 展示并预览清理 | T-03 | 浏览器走查 + cleanup-mock 预览 | `account-results.json` 无漏斗/种类徽标；`extra-results.json` 账号页/配置弹窗无 Mock 文案；`cleanup-mock` 0 Mock | VERIFIED |
| AC-08 | 项目交付门禁与常驻服务保护规则 | T-04 | typecheck/test/biome/build/OpenAPI/实际入口走查/用户验收 | 自动化、隔离验证、生产 8765 同模式重启（`buildChanged=false`、隐藏窗口）与用户验收均通过 | VERIFIED |
| AC-09 | 用户确认 T-05 纳入 + 列头值筛选标准 | T-05 | 浏览器 1280 悬停/键盘 + reduced-motion/触屏走查 | `t05-results.json` 15/15；`t05-domain-hover-popover.png`、`t05-domain-touch.png` | VERIFIED |

### 验证证据

- 仓库外证据目录：`%TEMP%/opencode/dd-account-cf-evidence/`（含 `account-results.json`、`extra-results.json`、`t05-results.json` 与桌面/窄屏/touch/reduced-motion 截图、隔离实例日志；脚本与产物不入库）。
- 自动化：`pnpm typecheck` 通过；全量 `pnpm test` 通过（shared 11 文件/56 项、server 62 文件/454 passed + 2 skipped、desktop 5 文件/21 项、web 24 文件/104 项、ops 30 项、windows 5 项、electron 6 项）；`account-export.test.ts` 5 项通过；目标文件 Biome 通过；`pnpm openapi:generate` 已更新 `docs/design/openapi.json`；`pnpm build` 与首屏预算检查通过。`pnpm check` 执行至 lint 因未跟踪既有 `prototype/filter-popover-draft.html` 的 8 条 Biome 错误失败（按用户确认保留不动并记录为既有阻塞），typecheck 已通过；日志见证据目录 `pnpm-test-final.log`、`pnpm-build-final.log`、`pnpm-check-final.log`、`openapi-final.log`。
- 隔离实例：`127.0.0.1:8799` + 独立数据目录（复制数据），桌面 1280/1440、短视口 1280×400、393×852、320×720 与域名 1280/touch 走查，控制台与页面错误 0；最终日志 `verify-accounts-final.log`、`verify-extra-final.log`、`verify-t05-final.log`；数据目录与生产 8765 未修改。
- 用户验收：2026-12-24 用户确认账号页 Cloudflare 条件筛选、Mock 展示清理与共享列头筛选悬停修复验收通过；生产 8765 已保持 `lan + password`、`0.0.0.0:8765`、隐藏窗口重启并加载最新构建，`buildChanged=false`。

### 规格变更记录

- 2026-12-24：新建 SPEC-0034，记录账号页 Cloudflare 风格条件筛选（替代此前未提交且验收被否决的账号筛选器多选与窄屏抽屉方案）。
- 2026-12-24：用户确认规格并确认将共享 `FilterOptionList` 桌面悬停推开计数修复纳入 T-05；完成 T-01/T-02/T-03/T-05 实现与隔离验证；经用户确认同模式重启生产 8765 并加载最新构建，用户验收通过；SPEC 状态更新为 Implemented。
