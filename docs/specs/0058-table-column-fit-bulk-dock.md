## SPEC-0058 表格列宽自适应与批量操作浮条主题材质

- 状态：Implemented（2026-12-29 用户确认范围：本次落地 skills `851a7e3` 列宽自适应与 `63c36cb` 批量操作浮条材质；列宽自适应覆盖域名、账号、注册局查询结果三张带显示选项的主表，其他可调列表格保留双击恢复默认；2026-12-30 用户从三版浅色毛玻璃对比稿选定 B 云蓝可见浅色配方并应用。实现、自动化与 8765 实际入口自验完成，待用户验收）
- 日期：2026-12-29
- 关联：[设计说明](table-column-fit-bulk-dock.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：把新表格规范中的“最适合列宽”与“批量操作浮条主题化材质”应用到本项目的三张主数据表和四条批量浮条，补齐 Windows/浏览器实际入口验收与文档。
- 用户/角色：在本地域名管理控制台中对域名、账号、注册局查询结果三张表调整列宽、切换视图/筛选、勾选后执行批量动作的单用户。
- 成功结果：显示选项列宽页签可逐列“最适合”或一次“全部自适应”；双击可见列宽分隔线自适应当前列；隐藏列/卡片视图/加载中禁用并显示可见原因；结果即时写入现有列宽偏好并播报。批量浮条改为与浅色主题一致的可见磨砂 Dock（B 云蓝着色底 76%，白底复合色 `#e0eaf9`、与白底对比 1.22:1），无磨砂/减少透明/高对比环境回退不透明实色，文本与按钮保持可读对比度。

### 范围

- 包含：
  - 共享 `column-fit.ts` 自然宽度测量与 `useColumnAutoFit.ts` 自适应控制器；`ColumnResizer` 可选 `onAutoFit`（未传时保留双击恢复默认）；`DisplayPanel` 列宽页签“全部自适应”、每列“最适合”、隐藏标注与禁用原因、`aria-live` 播报与 `.display-width-*`/`.display-fit-*` 共享样式。
  - 域名表（`DomainsPage`/`DomainTable`）、账号表（`AccountsPage`）、注册局查询结果表（`WhoisResultPanel`/`WhoisResultTable`，批量任务与历史详情共用）的 `tableRef`、列宽自适应控制器与禁用原因接线；域名/账号卡片视图与加载/空数据原因。
  - 四条批量浮条（域名页、账号页、注册局查询结果、注册局查询历史）统一主题化浅色可见磨砂 `.bulk-bar` 材质（B 云蓝着色底 76%、白底复合色 `#e0eaf9` 与白底对比 1.22:1）、主题按钮/禁用态、回退（无 backdrop-filter、`prefers-reduced-transparency: reduce`、`prefers-contrast: more`）与 `role="toolbar"`/可访问名。
  - 同步更新 `DESIGN.md`、`AGENTS.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/display-options-tabs.md`（取代关系说明）、根 `README.md` 与规格清单；新增共享单测。
- 不包含：
  - 不推广到注册局历史表、同步范围弹层、账号导入两表、导入预览、Openprovider/NameSilo 账单弹窗、名称服务器批次结果表或 `TableLabPage`；这些表格未传 `onAutoFit` 时继续双击恢复默认。
  - 不新增“自动宽度”偏好字段/存储键，不修改列宽、列显隐、列顺序持久化格式或默认宽度；不新增列宽数值输入框、±8 步进或离屏测量隐藏列/卡片视图。
  - 不修改后端、API 契约、数据库、设置、认证/运行模式，不引入深色主题；不改变批量条动作集合/顺序/作用域/请求语义（不恢复“反选当前页”，不改变同步范围弹层或列头筛选语义）。
- 后续阶段：无。
- 支持范围：本地 Web 控制台（Chromium/Electron 与项目既有支持浏览器）；实际入口验证 1280 桌面与 390 窄屏，320 沿用既有共享面板约束。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 最优列宽按当前表格表头与当前页已渲染数据行自然宽度取最大值、向上取整并夹取该列 `min/max`；只读 DOM，不改默认宽度；结果通过现有 `setWidth` 写入 `widths` 偏好并立即反映到表头/列组/表格 `min-width`/面板当前宽度值；重复触发不漂移。
  - 单列“最适合”只改目标可见列；全部自适应只改当前渲染的可见列；隐藏列保留原宽度/显隐/顺序；固定列（选择/填充/操作）不参与；不请求接口、不计入其他页/筛选外数据。
  - 隐藏列在列宽页签标注“（隐藏）”且该列按钮禁用；卡片视图、加载中、无表格数据时所有自适应入口禁用并在面板内显示可见原因，禁用态不测量、不改宽；未接 `fit` 时显示“当前表格不支持自适应列宽”；无可见表格或测量失败不写宽度并播报。
  - 双击分隔线自适应当前列（需 `onAutoFit`），焦点留在分隔线且不误触排序/列序拖动；`Enter` 恢复默认列宽；底栏“恢复默认列宽/恢复全部默认”保持；未传 `onAutoFit` 的表格保持双击恢复默认。
  - 四条 `.bulk-bar` 使用 `role="toolbar"` 与可访问名称；主题化浅色可见磨砂材质使用语义令牌派生，着色底在白底复合后与白面可辨（本项目 76% 淡蓝底复合 `#e0eaf9`、对比 1.22:1，判据 ≥1.15:1），正文/辅助文本/按钮/禁用态对比度满足可读性；无磨砂/减少透明/高对比时回退不透明主题实色并移除背景图/模糊；Toast 令牌不改；动作与停靠行为不变。
- 错误与恢复：
  - 表格未挂载、`tableRef` 断开/不可见、列未渲染或测量结果缺失时 `fitColumn` 返回 `null`/`fitVisible` 返回 `0`，不写宽度并给出状态播报；存储不可用按既有持久化忽略策略保留内存态；回滚移除自适应入口即可恢复旧双击恢复默认与只读列宽页签，无数据迁移。
- 质量目标：首屏预算继续通过；`pnpm typecheck`、`pnpm test`、`pnpm build` 与改动文件 Biome 通过（全仓 `pnpm check` 如被既有未跟踪 `prototype/filter-popover-draft.html` 阻断则如实记录）；实际入口加载最新构建并保持原运行模式。
- 正确结果依据：skills `admin-console-design` 表格规范（`tables.md` 列宽概念与术语/最适合列宽、`table-baseline.md` 列宽自适应契约、`bulk-action-dock.md` 材质与回退）、`frontend-design` 玻璃材质参考的可见浅色配方（白底复合色与白面可辨判据 ≥1.15:1）、2026-12-29 用户确认的范围（列宽自适应 + 批量浮条材质；三张带显示选项主表）与 2026-12-30 用户选定 B 云蓝浅色方案；项目既有 `DESIGN.md`、前端表格规范与组件说明、`SPEC-0056`/`SPEC-0057` 契约。

### 验收条件

- AC-01 [MUST] Given 域名表、账号表或注册局查询结果表处于表格视图且当前页已渲染，When 打开“显示选项 → 列宽”点击某列“最适合”或顶部“全部自适应”，Then 目标列/所有当前可见列按表头与当前页已渲染行自然宽度取最大值、向上取整并夹取列 `min/max` 后写入现有宽度偏好；表头/列组/表格 `min-width`/面板当前宽度值与 localStorage 一致；单列只改目标列，全部自适应只改可见列；重复触发结果一致；播放 `aria-live` 结果；默认列宽仍可由 `Enter` 或底栏恢复动作还原。
- AC-02 [MUST] Given 三张主表表格视图存在可见列分隔线，When 双击分隔线，Then 该列按 AC-01 口径自适应且与同列“最适合”结果一致，焦点留在分隔线且不触发排序/列序拖动；按 `Enter` 仍恢复该列默认宽度；既有拖动/方向键/Shift/Home/End/Esc 取消/刷新持久化保持；未传 `onAutoFit` 的其他表格仍双击恢复默认。
- AC-03 [MUST] Given 列宽页签存在隐藏列，或当前为卡片视图/加载中/无表格数据，When 查看或点击自适应入口，Then 隐藏列标注“（隐藏）”且该列“最适合”禁用并显示/关联原因、宽度不变；顶部“全部自适应”仍只处理可见列；卡片视图、加载中或无表格数据时全部与单列自适应禁用并在面板内显示可见原因（如“当前为卡片视图，切换到表格视图后可用”“正在读取域名，加载完成后可用”“当前没有可调整列宽的表格数据”），点击不测量、不改宽度；切换到表格或加载完成后恢复可用；无表格/测量失败不写宽度并播报。
- AC-04 [MUST] Given 用户勾选域名/账号/注册局查询结果/注册局查询历史条目，When 查看批量浮条，Then 四条浮条使用同一主题化浅色可见磨砂材质（B 云蓝淡蓝着色半透明底 76%，白底复合色 `#e0eaf9` 与白底对比 ≥1.15:1、背景模糊与饱和度、顶部高光与细颗粒、细描边与层级阴影，非反相黑条或近白微调），`role="toolbar"` 与可访问名称存在；正文/辅助文本/主次按钮/禁用态对比度可读；无 `backdrop-filter`、`prefers-reduced-transparency: reduce`、`prefers-contrast: more` 下回退不透明主题实色并移除背景图与模糊；Toast 令牌不变；现有动作集合、顺序、文案、选择作用域、停靠与窄屏换行不回归。
- AC-05 [MUST] Given 交付验收，When 运行 `pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算）、改动文件 Biome 与 `pnpm check`（如被既有未跟踪 `prototype/filter-popover-draft.html` 阻断则记录），Then 自动化通过；实际入口 `http://127.0.0.1:8765/` 保模式加载最新构建（`running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，独立调用复核存活与健康），1280 实际走查三张主表列宽自适应/双击/隐藏/卡片禁用/恢复/持久化与四条批量浮条材质/回退/对比度/窄屏，390 不回归；实际查看截图、浏览器控制台错误 0、服务端日志无 error；`DESIGN.md`、`AGENTS.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/display-options-tabs.md`、`docs/design/table-column-fit-bulk-dock.md`、`README.md` 与规格清单同步；证据记录在仓库外并在本规格记录位置。

### 风险与恢复边界

- 影响面：`apps/web/src/components/table/column-fit.ts`、`useColumnAutoFit.ts`、`ColumnResizer.tsx`、`DisplayPanel.tsx`、`DomainTable.tsx`、`AccountsPage.tsx`、`DomainsPage.tsx`、`WhoisResultPanel.tsx`、`WhoisResultTable.tsx`、`WhoisHistoryPanel.tsx`、`apps/web/src/styles.css`、`apps/web/src/lib/icons.tsx` 与相关测试/文档；不动服务端、schema、数据库、设置与其他页面。
- 风险等级：L1。纯前端共享表格交互与样式变更，复用既有列宽偏好/表头/浮层与批量条停靠协议；主要回归点为克隆测量是否影响原表格与列宽持久化、双入口结果一致性、禁用原因与回退样式，以及批量条按钮对比度/布局。
- 恢复边界：回滚上述前端文件与文档即可恢复原有双击恢复默认、只读列宽页签与深色批量条；既有列宽/显隐/顺序偏好与选择/筛选/批量数据不受影响，无持久化清理或迁移。

### 设计说明

详见 [表格列宽自适应与批量操作浮条主题材质设计](table-column-fit-bulk-dock.md)（含测量/夹取/写回机制图、禁用原因、宿主接线、材质令牌与回退、复用清单与回滚）。

### 任务

- T-01：共享列宽测量与自适应控制器、`ColumnResizer`/`DisplayPanel` 入口与禁用原因/样式、三张主表接线与单测
  - AC：AC-01、AC-02、AC-03
  - 依赖：无
  - 范围：`column-fit.ts`、`useColumnAutoFit.ts`、`ColumnResizer.tsx`、`DisplayPanel.tsx`、`DomainTable.tsx`、`DomainsPage.tsx`、`AccountsPage.tsx`、`WhoisResultPanel.tsx`、`WhoisResultTable.tsx`、`styles.css`、`icons.tsx` 与单测；不改列宽持久化结构、其他表格或业务动作
  - 完成：三张主表列宽页签每列/全部自适应、双击自适应、隐藏/卡片/加载禁用原因、播报与持久化通过；其他表格兼容双击恢复默认；文档同步
  - 验证：单测/静态渲染；`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome；实际入口 1280/390 走查与截图
  - 证据：E1（`pnpm typecheck` 退出 0；`pnpm test` 退出 0：shared 83、server 526 通过 + 2 skipped、desktop 21、web 241（含 `display-panel-fit.test.ts` 4 项）、ops 30、windows 5、electron 6；`pnpm build` 退出 0，首屏预算通过 `assets/index-mCSCAaUe.js` 373.66 kB / 114.94 kB gzip；改动文件（含 `styles.css`）Biome 0 error（仅既有 warning）；全仓 `pnpm check` 退出 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 8 条 Biome error，日志 `dd-column-fit-dock-evidence/pnpm-test.log`、`pnpm-check.log`、`biome-check.log`）；E2（8765 实际入口 `meta web-build-id=my9ee33u-jkyjm25a`，列宽自适应 74/74 + 补充 7/7 检查通过：`column-fit-results.json`、`column-fit-extra-results.json`、`narrow-panel-results.json`；覆盖三表单列/全部/双击/Enter/隐藏/卡片/加载/空数据/持久化/恢复与 390 面板边界；consoleErrors/pageErrors/badResponses 0、非 GET 请求 0；截图见证据目录）
  - 状态：VERIFIED
  - 下一步：待用户验收
  - 阻塞：全仓 `pnpm check` 仍被既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome error 阻断；本任务改动文件与自验均通过
- T-02：批量操作浮条主题化材质、回退与语义/对比度验收
  - AC：AC-04
  - 依赖：无
  - 范围：`styles.css` `.bulk-bar`/`--dock-*` 与回退、`DomainsPage.tsx`/`AccountsPage.tsx`/`WhoisResultPanel.tsx`/`WhoisHistoryPanel.tsx` 的 `role="toolbar"`/可访问名；不改动作语义、停靠布局或 Toast
  - 完成：四条批量浮条主题化材质与三种回退生效、对比度可读、语义与既有动作/停靠不回归；文档同步
  - 验证：实际入口 1280/390 走查、浏览器强制媒体/不支持模拟、对比度计算与截图
  - 证据：E2（8765 实际入口四条浮条 + 390 域名卡片视图 54/54 项检查通过：`bulk-dock-results.json`；role=toolbar 与可访问名、B 云蓝淡蓝着色底 76%（白底复合 `#e0eaf9`、与白底对比 1.22:1）/`blur(18px) saturate(1.7)`/高光颗粒/描边阴影、非反相黑条；`prefers-reduced-transparency`/`prefers-contrast` 实际回退实色与 `@supports not` 回退规则存在；域名/账号底部滚到末尾浮条位于吸底表尾上方不重叠；最差背景对比度 `extra-contrast.json`：已选计数 7.24、主按钮 7.08、次按钮 16.5、辅助文字 5.62、禁用 5.23；console/page error 与 ≥400 响应 0、非 GET 请求 0；截图见证据目录）
  - 状态：VERIFIED
  - 下一步：待用户验收
  - 阻塞：无
- T-03：文档同步、全量门禁与实际入口自验
  - AC：AC-05
  - 依赖：T-01、T-02
  - 范围：`DESIGN.md`、`AGENTS.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/display-options-tabs.md`、`README.md`、`docs/specs/README.md`、本设计与 SPEC；证据仓库外
  - 完成：文档与实际行为一致、自动化/构建/实际入口 8765 走查与日志检查通过并记录证据；用户验收前不提交
  - 验证：`pnpm check`（如实记录既有未跟踪原型阻塞）、`pnpm build`、8765 保模式加载与 Playwright 走查、截图检查
  - 证据：E1（同 T-01 自动化/检查日志）；E2（实际入口 8765 自验：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 18400 `MainWindowHandle=0`，独立调用复核存活与健康；Playwright 列宽 74/74 + 补充 7/7 + 浮条 54/54 通过，console/page error 与 ≥400 响应 0、非 GET 请求 0，服务端 err/out 日志无错误；已查看关键截图）；E3（`DESIGN.md`、`AGENTS.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/display-options-tabs.md`、`README.md`、`docs/specs/README.md`、设计说明与本 SPEC 同步；未触碰既有未跟踪 `docs/references/` 与 `prototype/filter-popover-draft.html`）
  - 状态：VERIFIED（待用户验收后提交）
  - 下一步：用户验收通过后按仓库提交规范提交并同步
  - 阻塞：全仓 `pnpm check` 被既有未跟踪 `prototype/filter-popover-draft.html` 阻断

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | skills `tables.md` 列宽概念与最适合列宽；用户确认三张主表 | `column-fit.ts`、`useColumnAutoFit.ts`、`DisplayPanel.tsx`、三张主表宿主 | 单测 + 实际入口量测 | E1（`display-panel-fit.test.ts`）；E2（三表单列/全部/宽度同步/稳定/持久化/恢复，`column-fit-results.json`） | PASS |
| AC-02 | skills `table-baseline.md` 列宽自适应契约；用户确认 | `ColumnResizer.tsx`、`useColumnAutoFit.ts`、三张主表表头 | 单测 + 实际入口双击/Enter | E1（`ColumnResizer` 回退/自适应 title 测试）；E2（双击与按钮一致、焦点保持、排序/列序不变、Enter 恢复默认，`column-fit-results.json`） | PASS |
| AC-03 | skills 列宽自适应禁用与失败规则；用户确认三张主表范围 | `DisplayPanel.tsx`、`column-fit.ts`、三张主表禁用原因 | 单测 + 实际入口卡片/隐藏/加载/空数据/390 | E1（隐藏/不可用/无 fit 静态渲染测试）；E2（隐藏列禁用、卡片禁用原因、加载延迟原因与恢复、空数据禁用原因、390 面板边界，`column-fit-results.json`/`column-fit-extra-results.json`/`narrow-panel-results.json`） | PASS |
| AC-04 | skills `bulk-action-dock.md` 与 `frontend-design` 可见浅色配方；用户确认材质范围与 B 云蓝方案 | `styles.css`、四条批量浮条宿主 | 实际入口材质/回退/可见着色/对比度 | E2（54/54：role/label、B 云蓝着色底 76% 与白底复合 `#e0eaf9` 对比 1.22:1、回退、对比度 5.23–16.5、底部不遮挡表尾、390 无溢出，`bulk-dock-results.json`/`extra-contrast.json`） | PASS |
| AC-05 | 仓库交付门禁与实际入口验证约定 | 改动文件与文档集合 | 命令、构建预算、8765 走查、日志 | E1/E2/E3（`pnpm check` 仅受既有未跟踪原型文件阻断；typecheck/test/build/Biome 改动文件与实际入口自验通过；服务保模式运行 PID 18400 `MainWindowHandle=0`；文档同步） | PASS（`pnpm check` 受既有未跟踪文件阻断，其余门禁通过） |

### 规格变更记录

- 2026-12-29：新建规格，记录用户确认范围（列宽自适应 + 批量操作浮条主题化材质；列宽自适应仅三张带显示选项主表，其他可调列宽表格保留双击恢复默认兼容）。
- 2026-12-29（实现与自验）：新增共享测量/自适应控制器、三表接线与四条浮条主题材质；实际入口 8765 自验通过并记录证据；待用户验收后提交。
- 2026-12-30（材质标准改进）：用户反馈原 70% 近白浮条在白色表格上不明显；在真实页面出三版浅色对比稿（A 冷雾灰 / B 云蓝 / C 深钢蓝），用户选定 B 云蓝；按“可见浅色磨砂”配方与判据（白底复合色与白面 ≥1.15:1）应用到四条浮条，重新构建、保模式重启 8765 并复验；skill 标准改动按用户要求暂不提交。
