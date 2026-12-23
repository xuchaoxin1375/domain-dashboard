## SPEC-0028：域名列表列头多选筛选

- 状态：Implemented（2026-12-23 用户验收通过；2026-12-23 后续筛选器布局与底栏修订见 [SPEC-0031](0031-filter-popover-fixed-frame.md) R2：操作栏移除“清空”并由底栏左下角“清除筛选”承担，筛选弹窗支持宽度调整与导出计数入口）
- 日期：2026-12-23
- 关联：[设计说明（域名列表列头多选筛选）](../design/domain-column-filters.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[表格筛选与批量操作差距清单与方案](../design/table-filter-bulk-gap-inventory.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：把域名管理页（`/domains`）现有筛选维度迁移为简化版 Excel 轻量级列头筛选——对应列表头提供漏斗按钮，点击打开锚定小面板，以复选值清单 + 值搜索 + 出现次数多选并即时生效，同时支持单列清空与工具栏生效 chips 清除。（2026-12-23 后续调整：界面保留域名状态/账号状态/注册商/账号 4 个筛选入口；到期列移除漏斗与窄屏分组项，保留排序与兼容 `expiry` URL/API 过滤及可移除 chip。）
- 用户/角色：在桌面或窄屏上按列核对和交叉排除域名集合的本地控制台管理员。
- 成功结果：桌面不再需要先打开工具栏“筛选”大面板再提交；在“域名状态 / 账号状态 / 注册商 / 账号”列头直接点漏斗选择多个值，列表、URL、chips 与导出立即反映筛选；顶部全局搜索、域名分类下拉、排序、显示选项、批量操作和窄屏卡片筛选入口仍可用；到期列无界面筛选入口，概览“查看即将到期”跳转的 `expiry` 条件仍可生效并可移除其 chip。

### 范围

- 包含：`packages/shared` 域名查询 schema 多值参数与 facets 响应契约；`apps/server` 域名列表/统计/导出多值过滤、`GET /api/v1/domains/facets` 计数与测试；`apps/web` 域名页 API 客户端/查询、URL 多值解析与写回、列头漏斗与 `ColumnFilterPopover`、窄屏分组多选筛选面板、chips 汇总、导出/仅看已选/空态适配、表头命中区与列宽配置、共享样式与文档；`docs/design/openapi.json`、`API 契约`、表格/气泡/差距清单/`DESIGN.md`/README/USAGE 与测试。
- 不包含：完整 Excel 面板（颜色/条件/重复项/面板内排序/导出当前筛选）、TLD/自动续费/锁定/隐私/最后同步/名称服务器等新筛选维度、域名列头文本条件构建器、服务端筛选偏好持久化、数据库迁移、账号页筛选面板改造、其他表格改造。（2026-12-23 增强：搜索框统一始终显示与作用于当前可见选项的全选/反选由 [SPEC-0030](0030-domain-filter-bulk-actions.md) 扩展，本规格原“不做全选/反选”边界随之调整。）
- 支持范围：WebUI 与 Electron 共用同一 API；查询参数兼容旧单值链接；桌面表格（>800px）与 ≤800px 卡片视图（工具栏筛选入口）；真实注册商写入不涉及。

### 约束与正确结果依据

- 状态/权限/数据不变量：同一筛选字段多值按 OR 匹配，不同字段/搜索/分类/`attention`/忽略认证失败账号口径之间 AND；旧单值 query 等价为单元素数组，非法枚举返回 `400 VALIDATION_ERROR`，重复值去重，`expiry=all` 视为未筛选；列表、导出（`scope=filtered`）、`/stats/summary` 与客户端“仅看已选”筛选口径一致；facets 的每个字段计数在当前其他条件（含 `q/bucket/attention/忽略设置/其他列筛选`）下统计且排除该字段自身值，仅返回 `count > 0`，不伪造计数；不新增写接口、不改数据库结构。
- 错误与恢复：facets 失败在面板内显示错误与重试，保留已选与可操作 checkbox，不显示假计数；列表加载失败保留筛选并允许重试；筛选 URL 非法/未知值容错忽略；列隐藏、重排、刷新、浏览器返回均不丢已生效筛选，chips 可移除；可选列（账号）隐藏后保留筛选，重新显示可编辑。
- 质量目标：`pnpm check` 与 `pnpm build`（首屏预算）通过；共享/服务端/前端测试覆盖多值与 facets；表头默认/最小列宽下文案、排序、状态帮助、漏斗与列宽把手命中区互不重叠且文案不溢出；表格容器内横滚、页面 1280/1024/390 无横向溢出；气泡定位/翻转/抽屉避让/关闭回焦与既有锚定气泡规范一致；不新增一次性表格 CSS。
- 正确结果依据：用户确认的三项选择（多选值清单 Excel 轻量版、桌面移除顶部“筛选”按钮并保留搜索/分类与窄屏替代入口、即时生效）；`admin-console-design` 的表格操作风格参考“Excel 轻量版（yacd 类列头筛选）”与混用规则；现有列表/导出/URL 契约与项目设计规范。

### 验收条件

- AC-01 [MUST] Given 桌面域名表（>800px 表格视图），When 查看“域名状态 / 账号状态 / 注册商 / 账号”列头，Then 每个可筛选列都有独立漏斗按钮（到期列不提供漏斗）（`aria-label` 含列名、`aria-haspopup="dialog"`、`aria-expanded`、激活时 `aria-pressed="true"` 与已选计数可访问文本），排序/状态帮助/漏斗/列宽把手命中区互不重叠且列拖动从漏斗不启动；点击漏斗打开锚定该按钮的三段式气泡（固定标题、可选值搜索、唯一滚动 `.popover-body`、固定底栏清空），同一时间只开一个气泡，打开列筛选会收起显示选项/窄屏筛选。
- AC-02 [MUST] Given 列筛选气泡打开且 facets 已加载，When 查看值清单，Then 列出该列当前范围内出现次数 >0 或已选的值（固定选项顺序、右对齐计数，搜索框始终显示并增加作用于当前可见选项的全选/反选，见 SPEC-0030），已选但当前计数为 0 的值仍显示；勾选/取消立即以重复 query 参数写入 URL（`replace`、`page=1`）并刷新列表、chips、漏斗激活态与其他列计数，面板保持打开且焦点留在 checkbox；同一字段多选 OR、字段间 AND；点击“清空”清除该列全部值；URL/API `expiry` 条件仍按“已过期/7 天内/14 天内/30 天内”等重叠到期窗口并集生效（界面入口已移除，概览跳转进入时显示可移除“到期时间”chip）。
- AC-03 [MUST] Given 顶部工具栏与桌面/窄屏布局，When 桌面打开 `/domains`，Then 工具栏不再显示“筛选”按钮与旧的 5 字段草稿/应用 `FilterPanel`，保留域名分类下拉、全局搜索（250ms 防抖）、显示选项、按清单勾选、排序、计数与既有 chips；每个生效列筛选显示一个字段级汇总 chip（值多时显示摘要与完整 `title`）可单独移除，搜索/分类/attention/仅看已选/到期兼容 chip 与“清除全部”保持；≤800px 卡片视图工具栏显示“筛选”按钮（激活时显示计数），打开 4 组多选面板复用同一选项/计数/搜索/即时生效语义，支持“清空全部/完成”，390/320 无横向溢出。
- AC-04 [MUST] Given 多值 URL、刷新/返回与兼容链接，When 打开 `?status=active&status=expiring&provider=spaceship` 或旧单值 `?status=active`，Then 筛选与面板已选状态还原，重复值去重、无效值忽略、`expiry=all` 忽略；刷新/浏览器返回保持已应用筛选、页码夹取与 chips；隐藏“账号”列后已生效 `accountId` 筛选保留且可通过 chip 清除，重新显示可编辑；仅恰选 1 个账号时保留账号作用域条且“查看全部域名”清空账号筛选，多账号筛选不显示单账号作用域条。
- AC-05 [MUST] Given `GET /api/v1/domains`、`/stats/summary`、`/export/domains.csv|xlsx?scope=filtered` 或 `/domains/facets`，When 传入重复筛选参数、单值参数或非法枚举，Then 单值与重复参数均按字段内 OR/字段间 AND 过滤与导出，旧单值行为不变，非法值返回 `400 VALIDATION_ERROR`；facets 返回 `provider/accountId/accountDisplayStatus/status/expiry` 计数，每个字段计数遵循其他当前条件并排除自身字段、仅含 `count > 0`，与列表/导出口径一致；响应 schema、OpenAPI 快照、API 契约文档与契约测试同步更新。
- AC-06 [MUST] Given 面板状态边界，When facets/账号列表加载中、失败或值搜索无匹配、当前范围无值，Then 分别显示加载提示、可重试错误（不显示假计数、已选保留、checkbox 仍可操作）、“没有匹配的选项”或“当前范围内没有可选值”；Esc/点外/再次点击漏斗关闭（Esc 回焦漏斗、点外不抢焦点），关闭不回滚已生效选择；隐藏当前列或切换窄屏/桌面关闭不再适用的气泡；推开式抽屉打开时气泡避让到抽屉左侧 12px，不覆盖抽屉。
- AC-07 [MUST] Given 表格协议与文档同步，When 实施与验收，Then 复用 `ResizableColgroup`/`ColumnResizer`/`useColumnOrderDrag`/`DisplayPanel`/`RowContextMenu`/批量条及现有单元格模板，不新增近似表格或私有单元格 CSS；按新增漏斗与 32px 命中区重测并更新 `table-prefs` 默认/最小列宽（已存宽度自动夹取），默认与最小列宽下表头文案不溢出、文本/按钮/把手矩形不重叠；`DESIGN.md`、`frontend-table-design.md`、`anchored-popover-panels.md`、`table-filter-bulk-gap-inventory.md`、`components/table/README.md`、`api-contract.md`、`README.md` 文档索引与相关特性/使用说明同步更新。
- AC-08 [MUST] Given 交付验证，When 运行 `pnpm openapi:generate`、`pnpm check`、`pnpm build` 并在实际入口 `http://127.0.0.1:8765/` 重启加载最新构建，Then 全部门禁通过且 OpenAPI 快照无漂移；实际入口在 1280+ 与 390（必要时 1024/1440）走查 AC-01 至 AC-06 主路径与边界（含多选即时更新、清空单列/全部、chips、隐藏账号列、导出筛选、列宽/列顺序/排序/右键/批量条回归、窄屏分组面板），实际查看截图并核对浏览器控制台与服务端日志无错误；用户验收确认。

### 风险与恢复边界

- 影响面：`packages/shared` 查询/响应 schema 与类型；`apps/server` 域名查询/统计/导出/新增 facets 路由与契约测试；`apps/web` 域名页、共享列头筛选组件与样式、表格列宽配置；OpenAPI 与项目文档。
- 风险等级：L2（跨公开查询 API 契约、导出与列表口径变化，需保持旧链接兼容；无数据库迁移、无注册商写入、不改账号/权限；通过 schema 变换、服务端/前端测试、契约门禁与隔离/实际入口走查控制）。
- 恢复边界：代码整体回退即可恢复单值查询与工具栏筛选；无数据迁移或持久化状态需清理；浏览器 localStorage 列宽偏好在回退后仍按列 id 读取。

### 设计说明

详细方案、交互语义、API 字段、机制图、替代方案与失败回滚见 [域名列表列头多选筛选设计](../design/domain-column-filters.md)。

### 任务

- T-01：扩展共享查询契约（重复参数多值、单值兼容、facets schema）并更新 API 契约/OpenAPI 生成。
  - AC：AC-05
  - 依赖：无
  - 范围：`packages/shared/src/status.ts`、`schemas.ts` 及测试；`docs/design/api-contract.md`、`docs/design/openapi.json`
  - 完成：单值/重复参数/去重/非法值/`expiry=all` 行为确定，facets 响应 schema 导出；`pnpm openapi:generate` 更新快照
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm openapi:generate`、`pnpm check`
  - 证据：`pnpm --filter @domain-dashboard/shared test`：10 文件 43 通过（新增 `domain-filters.test.ts` 覆盖单值/重复键/去重/非法值/`expiry=all`/facets schema）；`pnpm openapi:generate` 更新 `docs/design/openapi.json`；`pnpm check` exit=0
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现服务端多值查询/导出与 `GET /domains/facets` 计数及测试。
  - AC：AC-05
  - 依赖：T-01
  - 范围：`apps/server/src/domains/query.ts`、`routes/domains.ts`、`routes/stats.ts` 及 server 测试；不改数据库结构与其他模块
  - 完成：列表/统计/导出多值 OR+AND 正确，facets 按字段排除自身且遵循其他条件/分类/忽略设置；补服务端测试并更新既有测试查询类型
  - 验证：`pnpm --filter @domain-dashboard/server test`、`pnpm check`
  - 证据：新增 `apps/server/test/domain-filters.test.ts` 5 项（字段内 OR/字段间 AND、多值导出、facets 排除自身并遵循其他条件/分类/忽略设置、重叠到期窗口、账号状态分桶）与 `api.test.ts` 重复参数/facets/导出/非法枚举测试；`pnpm --filter @domain-dashboard/server test`：58 文件 428 通过、2 跳过；`pnpm check` exit=0
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：实现前端列头筛选、多值状态、窄屏替代入口、chips 与表格列宽/命中区适配。
  - AC：AC-01、AC-02、AC-03、AC-04、AC-06、AC-07
  - 依赖：T-01、T-02
  - 范围：`apps/web/src/api/client.ts`、`queries.ts`、`pages/DomainsPage.tsx`、`components/DomainTable.tsx`、新增共享列头筛选组件、`lib/table-prefs.ts`、样式与 web 测试/文档
  - 完成：桌面列头漏斗与即时多选气泡、窄屏分组面板、chips 汇总、URL 兼容与导出/仅看已选一致；表格原语复用与列宽/命中区量测通过
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`
  - 证据：`apps/web/test/domain-filters.test.ts` 6 项覆盖 URL 多值/旧单值/无效/`expiry=all`、重复键写入、有序切换、chip 汇总、客户端仅看已选 OR/AND 与到期窗口；`apps/web/test` 19 文件 86 通过；`pnpm build` exit=0（首屏 `370.02 kB` minified / `113.94 kB` gzip，预算 400/130）；隔离实例走查 `desktop_results.json` 40/40、`narrow_results.json` 11/11、`geometry_results.json` 15/15、`extra_results.json` 11/11，截图见证据目录
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：文档同步、实际入口 8765 走查与用户验收。
  - AC：AC-07、AC-08
  - 依赖：T-03
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`anchored-popover-panels.md`、`table-filter-bulk-gap-inventory.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/USAGE.md` 等；重启实际入口并只读/筛选走查（不向真实注册商写入）
  - 完成：文档一致、门禁通过、实际入口走查与截图/量测证据齐全；等待用户验收后提交
  - 验证：`pnpm check`、`pnpm build`、实际入口 8765 走查、用户验收
  - 证据：`DESIGN.md`、`frontend-table-design.md`、`anchored-popover-panels.md`、`table-filter-bulk-gap-inventory.md`、`components/table/README.md`、`api-contract.md`、`README.md` 与 `openapi.json` 同步；实际入口 `http://127.0.0.1:8765/` 重启加载最新构建（`buildChanged=false`，`webBuildId=mxzp28aw-06qhjfng`），临时回环绕过密码只读走查 `actual_results.json` 23/23（1280/390，无控制台错误），随后恢复原 lan/password 模式；截图 `actual-1280-*.png`、`actual-390-filter-panel.png`；隔离实例日志无错误
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认 + Excel 轻量版列头漏斗规范 | `DomainTable.tsx`、`ColumnFilterPopover`、样式 | web test + 实际入口量测 | 隔离/实际入口走查：5 个漏斗、激活 `aria-pressed`/计数、320px 锚定三段式、单面板互斥、排序/帮助/漏斗/把手命中区 0 重叠 | PASS |
| AC-02 | 用户确认多选值清单 + 即时生效 | `DomainsPage.tsx`、`ColumnFilterPopover`、`useDomainFacets`、API | web test + server/API test + 实际入口 | `domain-filters.test.ts`、server facets tests；隔离多选/清空/搜索/重叠窗口与计数排除自身、实际入口 provider 多选即时生效且面板保持；`desktop_results.json` | PASS |
| AC-03 | 用户确认保留搜索/分类并移桌面筛选按钮 | `DomainsPage.tsx`、窄屏分组面板、chips | web test + 390/1280 走查 | 隔离 40/40、窄屏 11/11 与实际入口 23/23：桌面无工具栏筛选、保留搜索/分类/显示选项/排序/chips；390 分组面板与无横向溢出 | PASS |
| AC-04 | 既有 URL/选择/作用域规则 + 多值兼容 | `lib/domain-filters.ts`、`DomainsPage.tsx` | web test + 实际入口刷新/返回走查 | web 单测 6 项；隔离覆盖旧单值/非法/`expiry=all`/隐藏账号列保留 chip/单账号作用域与多账号无单条/导出重复参数；实际入口单账号作用域与清空 chip | PASS |
| AC-05 | 现有列表/统计/导出口径 + facets 计数约束 | `packages/shared`、`apps/server`、OpenAPI | shared/server/contract test + openapi:generate | shared 43 通过；server 428 通过/2 跳过；`pnpm openapi:generate` 更新快照；`pnpm check` 契约门禁 exit=0 | PASS |
| AC-06 | 锚定气泡面板规范 + 状态反馈要求 | `AnchoredPopover`、`useAnchoredPopover`、`ColumnFilterPopover`、窄屏面板 | web test + 实际入口 Esc/点外/抽屉/错误态走查 | 隔离覆盖 Esc/点外/回焦/抽屉 12px 避让/500 错误重试无假计数/无匹配空态/窄屏搜索；实际入口 Esc 回焦与清空/完成；走查无控制台错误（仅刻意拦截 500） | PASS |
| AC-07 | 前端表格设计规范 + 表格改动门禁 | 复用原语、`table-prefs.ts`、文档更新 | `pnpm check`/`pnpm build` + 表头/单元格矩形量测 | `geometry_results.json` 15/15（默认/min 列宽、文案不溢出、控制与把手不重叠、拖拽忽略漏斗、表头拖动仍可用）；`pnpm check` exit=0；`pnpm build` exit=0；文档与 OpenAPI 同步 | PASS |
| AC-08 | 项目验收门禁 + 用户验收 | 全仓 | `pnpm check`、`pnpm build`、实际入口 8765 走查、用户验收 | `pnpm check` exit=0、`pnpm build` exit=0、实际入口 8765 `actual_results.json` 23/23 且恢复 lan/password 模式 `buildChanged=false`；用户验收通过 | PASS |

### 规格变更记录

- 2026-12-23：新建 SPEC-0028 草案；依据用户确认：采用多选值清单（Excel 轻量版）、保留顶部搜索与域名分类并移除桌面工具栏筛选按钮（窄屏卡片保留替代入口）、列头面板即时生效。
- 2026-12-23：用户确认按草案实现（Accepted）；完成共享/服务端/前端实现与文档同步，`pnpm check`、`pnpm build`、隔离实例与实际入口 8765 只读走查通过；用户验收通过，标记 Implemented/VERIFIED。
- 2026-12-23：修复列头筛选勾选即时刷新的瞬态闪烁：`useDomainFacets` 刷新期间保留上一份出现次数（`placeholderData`）；`FilterOptionList` 仅在首次无数据时显示加载提示且不渲染回退全选值，数据就绪后一次性显示最终清单，错误态保留可勾选兜底清单与重试。验证：延迟 300ms 按帧采样隔离实例 `stability_iso_results.json` 172/172 通过（5 个列筛选首次/再次勾选、反选、快速连续勾选、错误重试与 390 分组面板无加载行/选项集合/搜索框/行位置闪现）；实际入口 `http://127.0.0.1:8765/` 回环只读走查 `actual_results.json` 23/23 与 `actual_stability_results.json` 71/71 通过，无控制台错误，随后恢复 lan/password 模式（`buildChanged=false`，`webBuildId=mxzqp1si-f9hy33j1`）；`pnpm check` exit=0（shared 43、server 428+2 skipped、desktop 21、web 86、ops 30、windows 5、electron 6），`pnpm build` exit=0（首屏 `370.04 kB` minified / `113.95 kB` gzip）。
- 2026-12-23 后续调整：按用户确认仅移除到期时间界面筛选入口（`DOMAIN_COLUMN_FILTERS` 移除 `expiry`、到期列无漏斗、窄屏分组 4 项、`countSelectedColumnFilterValues` 不计 `expiry`），保留到期排序、URL/API `expiry` 查询与可移除“到期时间”chip（概览“查看即将到期”仍可用）。验收更新：隔离实例 33/33 项通过（分页首尾页/省略号/跳页与非法/越界输入、到期漏斗移除与 4 组窄屏面板、域名/账号 1280 与 390 批量条停靠在吸底表尾上方且无重叠/无横向溢出），`pnpm check` 与 `pnpm build` 通过；相关共享分页与停靠实现见 [表格分页与底部批量条停靠设计](../design/table-pagination-bottom-dock.md)。
- 2026-12-23 增强：搜索框统一始终显示（移除候选 >6 阈值）并增加作用于当前可见选项的全选/反选与批量 URL 写入；实现与验收见 [SPEC-0030](0030-domain-filter-bulk-actions.md) 与 [域名筛选器统一搜索与全选/反选设计](../design/domain-filter-search-bulk.md)。
- 2026-12-23 布局增强：固定 380px 统一高度、去除重复标题改为图标化操作栏/窄屏字段页签、固定操作区与底栏、行级“仅看此项”，见 [SPEC-0031](0031-filter-popover-fixed-frame.md) 与 [域名筛选器固定外框与图标化操作布局设计](../design/filter-popover-fixed-frame.md)。
