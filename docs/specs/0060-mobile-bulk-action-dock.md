## SPEC-0060 手机端批量操作浮条紧凑化与按需动作菜单

- 状态：Implemented（2026-12-30 用户验收通过；用户确认手机端默认“摘要 + 操作按钮”、点击在浮条上方展开锚定菜单，不默认展开全部动作或全屏抽屉/弹窗）
- 日期：2026-12-30
- 关联：[设计说明（手机端批量操作浮条紧凑化与按需动作菜单设计）](../design/mobile-bulk-action-dock.md)、[SPEC-0056](0056-table-selection-scope.md)、[SPEC-0058](0058-table-column-fit-bulk-dock.md)、[SPEC-0059](0059-table-selection-persistence.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：手机端（≤800px）四条批量操作浮条不再默认把全部动作按钮换行铺开占据大块屏幕，改为默认紧凑摘要 + 单个“操作”按钮；用户按需点击在浮条上方展开锚定动作菜单。
- 用户/角色：在手机或窄窗口使用本地域名管理控制台，勾选域名/账号/注册局查询结果/查询历史后执行批量动作的单用户。
- 成功结果：默认紧凑浮条只占一行左右高度（通常 56–76px），动作按钮不默认直接展示；点击“操作”才展开完整动作菜单，动作、数量、禁用原因、上限提示、重试与弹窗交接与桌面端一致；桌面端 >800px 保持原横向批量条不变。

### 范围

- 包含：
  - 新增共享 [`BulkActionBar.tsx`](../../apps/web/src/components/table/BulkActionBar.tsx)：统一 `.bulk-bar` 摘要结构、桌面 `.bulk-actions` 插槽、≤800px 紧凑“操作”触发器与按需 `AnchoredPopover` 动作菜单（`role="menu"`、方向键/Home/End、Esc/点外/失焦关闭与回焦、禁用项可见原因）。
  - 域名页、账号页、注册局查询结果、注册局查询历史四条批量浮条接入共享组件；拆分动作在窄屏菜单中拆成独立动作项，`ActionLimitButton` 上限原因在菜单项内直接展示；保留既有动作处理器、顺序、计数、禁用/重试状态与成功清空规则。
  - 共享 CSS：`.bulk-summary`/`.bulk-summary-sep`、`.bulk-menu-trigger`、`.bulk-action-menu`（复用 `.selection-scope-panel`/`.selection-scope-*`/`.row-context-menu-*` 行模板）、≤800px 紧凑浮条布局（固定/卡内 sticky 两态）、页面级底部预留收紧与 Toast 避让；移除旧 ≤768/≤640 多行动作换行规则。
  - 同步更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-pagination-bottom-dock.md`、`docs/design/table-column-fit-bulk-dock.md`、`docs/specs/README.md` 与根 `README.md`。
- 不包含：
  - 不新增后端接口、数据库迁移、设置项、认证/运行模式或持久化键；不改变选择作用域、筛选内/外计数、动作上限值（域名查询 500/名称服务器 500、账号 200、历史删除 500）、请求体/导出内容/确认框集合与既有成功清空规则。
  - 不改变桌面 >800px 的批量浮条布局、动作集合/顺序、`ActionLimitButton` 提示气泡与毛玻璃材质令牌；不改动选择持久化（SPEC-0059）与窄屏其他弹窗/工具栏“更多操作”底部抽屉。
  - 不把手机端动作菜单做成默认展开的抽屉/模态弹窗，不新增滑动/长按发现。
- 后续阶段：无。
- 支持范围：本地 Web 控制台（Chromium/Electron 与既有支持浏览器）；验证视口 1280 桌面与 390/320 手机，覆盖四张主表及域名/账号卡片视图。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 断点为视口 `≤800px`（与既有卡片视图、工具栏“更多操作”一致）：窄屏只渲染摘要与“操作”按钮（不渲染桌面 `.bulk-actions`），桌面 >800px 不渲染“操作”按钮与菜单并保持原 `.bulk-actions`；展开期间跨过 800px 自动关闭菜单。
  - 浮条保留 `role="toolbar"` 与页面可访问名、纯白经典毛玻璃材质与停靠位置：域名/账号/查询结果为 `.table-card` 内 sticky（停靠吸底表尾上方 12px），历史为页面级 fixed 底部；窄屏宽度与左右留白沿用共享规则，无页面横向溢出。
  - 摘要保留已选计数、既有筛选内/外计数及恢复/忙碌/失败状态文本，不截断为省略号；结果/历史保留 `sr-only` `role="status"` 播报；不新增误导性计数。
  - 菜单通过 `AnchoredPopover` portal 优先在浮条上方展开，`role="menu"`、`aria-label` 使用当前批量操作名；菜单顶部显示完整摘要；动作项顺序与各页桌面端一致，拆分动作（域名导出 XLSX/CSV、账号刷新所选/强制刷新所选…）拆为独立菜单项；`aria-disabled="true"` 项保留可聚焦并显示禁用原因/上限原因，点击不执行；非禁用项点击/Enter/Space 关闭菜单、回焦触发按钮并只执行一次动作；需要弹窗的动作在关闭菜单后打开既有弹窗/确认框。
  - 键盘：打开聚焦首个可用项（全部禁用时首项），ArrowDown/ArrowUp/Home/End 循环/跳转，Esc 关闭并回焦触发按钮，点外/失焦关闭且不抢焦点；菜单项触控高度 ≥44px；菜单不使用遮罩、不锁背景滚动。
  - 桌面端保持原动作按钮/拆分按钮/`ActionLimitButton` 提示气泡/顺序与命令行为不变；四张主表的选择作用域、筛选内外计数、动作上限与成功清空规则不变；选择持久化键与恢复行为不受影响。
- 错误与恢复：
  - 动作执行导致已选清空或浮条卸载时，菜单同步卸载且不保留过期状态；导出/刷新/重试进行中菜单重新打开可见“正在…”与禁用原因；禁用项原因缺失时仍安全不执行。
  - `useMediaQuery` 缺少环境（测试 SSR）时回退桌面呈现；“操作”菜单打开状态不写入 URL/localStorage/sessionStorage；回滚只需移除共享组件接线与新增媒体规则。
- 质量目标：`pnpm check`、`pnpm build`（含首屏预算）与改动文件 Biome 通过；1280/390/320 实际入口走查无横向溢出，紧凑浮条/菜单/表尾/Toast 不互相遮挡，控制台错误 0、服务端日志无 error/4xx/5xx；紧凑浮条默认高度显著低于旧多行布局（390/320 实测记录）。
- 正确结果依据：2026-12-30 用户反馈“手机端的批量操作浮条应为屏幕宽度有限容易占据手机端大部分面积.考虑不默认展开完整的抽屉或弹窗(不必直接展示所有功能按钮,用户按需拉开菜单)”及随后确认的两项选择（浮条上方锚定菜单；默认摘要 + 操作按钮）；项目 `AGENTS.md` 界面/表格验收与筛选选择作用域门禁；SPEC-0056/0058/0059 的既有契约。

### 验收条件

- AC-01 [MUST] Given 视口 ≤800px 且四张主表（域名、账号、注册局查询结果、注册局查询历史，含域名/账号卡片视图）存在已选项，When 渲染批量浮条，Then 默认只显示紧凑摘要（已选计数与筛选内外/恢复/忙碌状态，完整可读不省略）和单个 44px 高“操作”按钮，不显示桌面动作按钮，不默认出现动作菜单、抽屉、弹窗或遮罩；浮条保持毛玻璃材质、`role="toolbar"`、可访问名、原停靠位置与无横向溢出；默认高度较旧多行布局明显降低（记录 390/320 实测）。
- AC-02 [MUST] Given 手机端紧凑浮条，When 点击“操作”（触屏或键盘），Then 通过共享 `AnchoredPopover` 在浮条上方展开非模态 `role="menu"` 动作菜单（视口不足时夹取/内部滚动），顶部显示完整摘要，列出该表全部动作且顺序与桌面一致；域名导出拆为 XLSX/CSV 两项、账号拆为刷新所选/强制刷新所选…两项；每项标签/计数与对应动作处理器一致；菜单打开时触发按钮 `aria-expanded=true` 且有 `aria-controls`。
- AC-03 [MUST] Given 四张主表在恢复中/失败/忙碌/超限/运行中/导出/重试等状态，When 打开手机端动作菜单查看并尝试禁用/上限项，Then 禁用项可聚焦、`aria-disabled="true"` 并显示可读原因（含 500/200 上限、正在导出/重试/校验、恢复失败、无可重试项等），点击不触发动作；可用项点击/Enter/Space 只执行一次原动作并关闭菜单；清除选择、导出、刷新、重试、清空成功规则与历史删除确认集合/域名导出参数/账号请求范围与桌面端一致。
- AC-04 [MUST] Given 手机端动作菜单已打开，When 使用方向键/Home/End/Esc/点击面板外/焦点移出/选择动作/打开弹窗类动作/跨过 800px 断点，Then 焦点进入首个可用项（或首项）并按约定移动；Esc 关闭并回焦“操作”按钮，点外/失焦关闭不抢焦点；选择动作后关闭并回焦触发按钮再执行，打开既有弹窗/确认框时焦点由弹窗接管并在关闭后回到触发按钮（若仍存在）；清除选择或浮条卸载时菜单同步关闭；跨 800px 自动关闭并回到桌面呈现。
- AC-05 [MUST] Given 桌面视口 >800px，When 查看四张主表批量浮条，Then 保持现有横向按钮/拆分按钮布局、顺序、`ActionLimitButton` 悬停/聚焦/点击上限气泡、停靠与表尾/Toast 避让行为不变，不出现手机端“操作”按钮或菜单；SPEC-0059 选择持久化与恢复状态回归通过。
- AC-06 [MUST] Given 实现完成，When 运行门禁并在实际入口走查，Then `pnpm check` 与 `pnpm build`（首屏预算）通过；新增共享组件/menu 单测覆盖触发器语义、菜单摘要/动作/禁用与上限原因及桌面/窄屏呈现；同步更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-pagination-bottom-dock.md`、`docs/design/table-column-fit-bulk-dock.md`、`docs/specs/README.md` 与 `README.md`；实际入口 `http://127.0.0.1:8765/` 保持原运行/认证模式加载最新构建，在 1280/390/320 走查四表与卡片视图（含默认紧凑布局、菜单展开/滚屏/禁用原因/键盘/弹窗交接/跨断点/清除后卸载），页面无横向溢出且控制台/服务端日志无意外错误；证据记录在仓库外并在本规格记录命令与证据位置。

### 风险与恢复边界

- 影响面：前端共享 `BulkActionBar`、共享 CSS 与四张主表批量条接线；不涉及后端、数据库、API、设置、认证或运行模式。
- 风险等级：L1–L2（UI 交互与响应式改造）。风险来自菜单与既有弹窗/确认框焦点交接、禁用原因一致性、窄屏停靠/表尾/Toast 遮挡与桌面回归；通过共享组件集中映射、真实入口 1280/390/320 走查与现有测试/构建门禁控制。
- 恢复边界：无数据迁移；回滚移除共享组件与新增媒体规则即可恢复旧多行窄屏布局，不影响选择持久化键与批量动作契约。

### 设计说明

详见 [手机端批量操作浮条紧凑化与按需动作菜单设计](../design/mobile-bulk-action-dock.md)（含参考实现/复用清单、布局与交互规格、四表动作映射、机制图、状态边界与验证计划）。用户 2026-12-30 确认：手机端默认摘要 + 操作按钮，点击在浮条上方展开锚定菜单，不默认展开全部动作或全屏抽屉/弹窗。

### 任务

- T-01：共享 `BulkActionBar`/菜单原语与样式
  - AC：AC-01、AC-02、AC-04、AC-06
  - 依赖：无
  - 范围：`apps/web/src/components/table/BulkActionBar.tsx`、`styles.css` 共享浮条/菜单规则与测试；不改后端/设置/持久化
  - 完成：窄屏紧凑触发器与菜单交互/键盘/焦点闭环、桌面插槽；单测通过；`styles.css` 清理旧窄屏多行动作规则
  - 验证：`bulk-action-bar.test.ts`、Biome、typecheck
  - 状态：VERIFIED
- T-02：四张主表接入与动作/禁用原因映射
  - AC：AC-01、AC-02、AC-03、AC-04、AC-05
  - 依赖：T-01
  - 范围：`DomainsPage.tsx`、`AccountsPage.tsx`、`WhoisResultPanel.tsx`、`WhoisHistoryPanel.tsx`
  - 完成：四表桌面动作不变、窄屏菜单动作/顺序/文案/计数/禁用与上限原因/重试/弹窗交接与既有行为一致；选择/批量动作/持久化回归
  - 验证：typecheck、web 测试、实际入口 1280/390/320 走查与交互断言
  - 状态：VERIFIED
- T-03：文档同步、门禁与整体验收
  - AC：AC-06
  - 依赖：T-01、T-02
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-pagination-bottom-dock.md`、`docs/design/table-column-fit-bulk-dock.md`、`docs/specs/README.md`、`README.md`、本规格/设计说明验证记录
  - 完成：文档与实现一致；`pnpm check`、`pnpm build` 通过；实际入口保模式加载最新构建并截图/检查日志；证据归档仓库外
  - 验证：`pnpm check`、`pnpm build`、实际入口走查与日志检查
  - 状态：VERIFIED

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认默认摘要 + 操作按钮；项目响应式/无障碍门禁 | `BulkActionBar.tsx`、`styles.css`、四表接线 | 单测 + 实际入口 390/320 量测与截图 | E1（`bulk-action-bar.test.ts` 5 项：窄屏紧凑仅摘要+触发器/无桌面动作/无默认菜单、桌面插槽）；E3（390/320 域名紧凑浮条高 62px、无 `.bulk-actions`/无默认菜单/无抽屉、`overflowX=0`；320 历史紧凑高 62px、宽 286px；390 账号/域名卡片视图紧凑高 62px；四表 390 布局与截图） | PASS |
| AC-02 | 用户确认浮条上方锚定菜单；SPEC-0056 动作集合 | `BulkActionBar.tsx`、四表动作映射 | 单测 + 实际入口四表菜单走查 | E1（菜单渲染单测：`.popover-panel.selection-scope-panel.bulk-action-menu`、`role=menu`、摘要、动作、禁用原因、无 `<dialog>`/`filter-sheet`）；E3（390/320 菜单 `placement=above`、无 dialog/遮罩、悬浮在浮条上方；域名菜单顺序 仅看已选/清除选择/注册局查询/变更名称服务器/导出已选 XLSX/导出已选 CSV；账号 刷新所选/强制刷新所选…/跳过全量刷新/恢复全量刷新/清除选择；结果 清除选择/导出所选 CSV（1）；历史 清除选择/删除所选（2）) | PASS |
| AC-03 | 项目选择/动作范围与上限门禁 | 四表动作映射与共享菜单禁用展示 | 实际入口禁用/上限/重试/导出/确认集合断言 | E3（2082 已选域名菜单：注册局查询（2082）`aria-disabled=true` 显示“一次最多查询 500 个域名，请缩小选择范围”、键盘聚焦 Enter 不执行且菜单保持；变更名称服务器显示“已选超过 500 个域名，可打开弹窗查看阻断原因”且可打开既有弹窗；服务端模拟不可达时恢复失败菜单：重试可用，仅看已选/注册局查询/变更名称服务器显示“恢复已选域名失败，请重试”且禁用，恢复服务后点击重试成功关闭菜单并恢复选择；域名/账号强制确认/历史删除确认均打开既有弹窗并取消未执行；清除选择后浮条与菜单同步卸载；结果/历史动作集合与既有处理器一致） | PASS |
| AC-04 | 共享锚定菜单/键盘焦点约定 | `BulkActionMenu`、`AnchoredPopover`、四表交接 | 单测 + 实际入口键盘/点外/弹窗/跨断点走查 | E3（打开聚焦首个可用项；ArrowDown→清除选择、End→导出已选 CSV、Home→仅看已选；Esc 关闭并回焦“操作”；Enter 打开菜单；点击页面标题等面板外关闭且焦点不停留于触发按钮；变更名称服务器与强制刷新确认打开对话框、Esc 关闭后焦点回到“操作”；菜单打开期间跨 800px 关闭由 `useEffect` 与组件卸载处理，单测/代码核对；菜单项最小高度 44px） | PASS |
| AC-05 | 桌面端既有契约不回归（SPEC-0056/0058/0059） | 桌面 `.bulk-actions` 插槽与原组件 | 单测 + 实际入口 1280 走查 + 回归测试 | E1（`bulk-action-bar.test.ts` 桌面插槽与无触发器/菜单；全量 web 50 文件/256 项含选择作用域、持久化、表格原语回归）；E3（1280 域名/账号/结果/历史四条浮条均无 `.bulk-menu-trigger` 与菜单，域名/账号/结果/历史保持原按钮/拆分按钮/顺序与材质，域名浮条高 52px、账号含 `.split-btn`、结果含 `sr-only` 状态；历史接入 `useStickyFooterHeight` 后页面级浮条停在吸底表尾上方） | PASS |
| AC-06 | 项目交付门禁 | 测试、文档、实际入口与证据记录 | `pnpm check`、`pnpm build`、文档核对与日志 | E1（`pnpm check` 退出码 0：typecheck、lint 466 文件 0 error/283 既有 warning、shared 14/83、server 72/527+2 skipped、desktop 5/21、web 50/256、ops 30、windows 5、electron 6；`pnpm build` 退出码 0，预算通过 `assets/index-Dp9ecwmL.js` 373.94 kB minified / 114.99 kB gzip）；E2/E3（实际入口 `http://127.0.0.1:8765/` 保持 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，最新构建 `my9k84h0-2apv9u3s` 复核紧凑+菜单；文档同步；服务端日志无 error/4xx/5xx；截图见 E4） | PASS |

### 验证记录

- 自动化（E1）：`pnpm check` 退出码 0（typecheck 通过；Biome 检查 466 文件 0 error、283 条既有 warning；shared 14 文件/83 项、server 72 文件/527 通过 + 2 skipped、desktop 5 文件/21 项、web 50 文件/256 项含新增 `apps/web/test/bulk-action-bar.test.ts` 5 项、ops 30、windows 5、electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-Dp9ecwmL.js` 373.94 kB minified / 114.99 kB gzip）；改动 TS/TSX/测试文件 Biome 通过；日志见仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-mobile-bulk-evidence/pnpm-check-final.log`、`pnpm-build-final.log`。
- 实际入口（E2/E3）：`http://127.0.0.1:8765/` 保持原运行/认证模式；`node scripts/ops.mjs status --json` 最终返回 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 30488 `MainWindowHandle=0`（隐藏 VBS 启动器脱离工具 shell），页面 `meta web-build-id=my9k84h0-2apv9u3s` 加载最新构建并再次走查紧凑浮条与上方菜单；服务端 `data/server-live-20261230-mobile-bulk.out.log` 无 error/4xx/5xx，err 日志仅 ops 启动行；无新增下载文件。
- 手机端走查（E3/E4）：
  - 390 域名页：紧凑浮条 62px 高（宽 338、左右 21，页面无横向溢出），仅摘要 + 44px“操作”按钮，无桌面动作/默认菜单；打开菜单在上方展开（`role=menu`，无 dialog/遮罩），列出 6 项动作，焦点进入“仅看已选”，方向键/Home/End/Esc/点外/Enter 焦点行为通过；仅看已选/退出已选、清除选择后浮条与菜单卸载且 `sessionStorage` 键移除；变更名称服务器菜单项关闭菜单并打开既有全屏弹窗，Esc 后焦点回“操作”。
  - 390 域名恢复失败（停服务后同 SPA 上下文切回域名）：紧凑摘要显示“恢复已选域名失败，请重试”，菜单首项“重试”聚焦可用，仅看已选/注册局查询/变更名称服务器 `aria-disabled=true` 且显示失败原因；恢复服务后点击重试成功关闭菜单并回到正常已选摘要。
  - 2082 已选域名：刷新后单次解析恢复（与 SPEC-0059 一致），390 紧凑摘要“已选 2082 个域名”；菜单显示注册局查询（2082）禁用及 500 上限原因、变更名称服务器说明；键盘 Enter 对禁用项无动作且菜单保持。
  - 390 账号页：紧凑浮条 62px 高，菜单列出刷新所选（2）/强制刷新所选…/跳过全量刷新（2）/恢复全量刷新（2）/清除选择；强制刷新确认弹窗关闭后焦点回“操作”；清除选择移除存储键与浮条。账号卡片视图恢复 2 个已选项并渲染 62px 紧凑浮条。
  - 390 注册局查询结果（历史详情 a87）：紧凑浮条仅摘要 + 操作按钮，菜单列出清除选择/导出所选 CSV（1），`placement=above`，无横向溢出；320 下菜单 281.7px 宽在视口内、无横向溢出。
  - 390 注册局查询历史：接入 `useStickyFooterHeight` 后页面级浮条停在 120px 吸底表尾上方（间距约 12px），无重叠；菜单列出清除选择/删除所选（2）；删除确认弹窗显示“将删除所选 2 条… / 删除 2 条记录”，Esc 取消未删除；320 紧凑浮条 62px 高、菜单宽 286px 且在视口内。
  - 域名/账号卡片视图（390）：勾选卡片后紧凑浮条 62px 高、无横向溢出、菜单与动作顺序正确；卡片显示细节保持。
  - 桌面 1280 回归：域名/账号/结果/历史四条浮条均为原横向布局（高 52px），无“操作”按钮/菜单；域名动作含仅看已选/清除选择/注册局查询/变更名称服务器/导出已选 XLSX SplitButton，账号保留 `.split-btn` 与刷新/强制刷新/跳过/恢复/清除，结果/历史保留原按钮与 `sr-only` 状态；无横向溢出。
- 截图（E4，仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-mobile-bulk-evidence/`，已实际查看关键截图）：`domains-390-compact.png`、`domains-390-menu.png`、`accounts-390-menu.png`、`accounts-390-compact.png`、`domains-320-compact.png`、`domains-320-menu.png`、`domains-390-2082-menu.png`、`domains-390-restore-failed-menu.png`、`whois-history-390-compact-2.png`、`whois-history-390-menu.png`、`whois-history-320-menu.png`、`whois-result-390-menu.png`、`whois-result-320-menu.png`、`domains-card-390-compact.png`、`accounts-card-390-compact-visible.png`、`domains-1280-desktop.png`、`accounts-1280-desktop.png`、`whois-result-1280-desktop.png`、`whois-history-1280-desktop.png`、`domains-390-final-build-menu.png`。
- 未运行项与边界：无真实触屏设备实测（使用 390/320 视口与键盘自动化）；未在 Firefox/Safari 实测；未执行破坏性同步/删除动作（仅验证确认框与集合后取消）；走查产生的浏览器标签组已关闭，无残留下载文件；恢复失败验证期间服务短暂停止后已按原模式重启并独立复核。

### 规格变更记录

- 2026-12-30：新建 SPEC-0060。用户反馈手机端批量操作浮条占据屏幕过大，提议不默认展开完整抽屉/弹窗、按需拉开菜单；经确认选择“浮条上方锚定菜单”与默认“摘要 + 操作按钮”，进入实现。
- 2026-12-30：实现、自动化门禁与实际入口自验完成，RTM 全部 PASS，状态改为 Implemented（待用户验收）。
- 2026-12-30：用户验收通过，状态改为 Implemented（已验收）。
