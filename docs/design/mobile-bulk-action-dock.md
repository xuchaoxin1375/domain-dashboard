## 手机端批量操作浮条紧凑化与按需动作菜单设计

- 状态：Implemented（2026-12-30 用户确认：手机端默认展示紧凑摘要 + “操作”按钮，点击在浮条上方展开锚定菜单，不默认展开全部动作或全屏抽屉；实现、自动化与实际入口自验完成，用户验收通过）
- 日期：2026-12-30
- 关联：[SPEC-0060](../specs/0060-mobile-bulk-action-dock.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[表格分页与底部批量条停靠设计](table-pagination-bottom-dock.md)、[表格列宽自适应与批量操作浮条主题材质设计](table-column-fit-bulk-dock.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 四条主表批量浮条（域名、账号、注册局查询结果、注册局查询历史）在手机端仍把所有动作按钮换行铺开：域名页在 390px 下有“仅看已选/清除选择/注册局查询/变更名称服务器/导出已选”等多行，320px 实测高度约 202px；账号页有刷新主按钮、强制刷新图标按钮、跳过/恢复全量刷新与清除选择，高度更高。
- 手机屏幕高度和宽度有限，默认铺开全部按钮会占据大块可视区域，遮挡列表并挤压滚动空间；批量动作并非每次都必须一次看完，用户只需先看到已选摘要，再按需展开动作。
- 用户确认方向：不默认展开完整抽屉或弹窗，也不必直接展示所有功能按钮；手机端默认保留摘要与“操作”按钮，用户按需拉开菜单。

## 目标与用户结果

- 窄屏（≤800px，与现有卡片视图、工具栏“更多操作”断点一致）四条批量浮条默认收起为紧凑单行布局：左侧显示已选计数与必要状态/筛选内外摘要，右侧只显示一个“操作”按钮；不再默认渲染多行动作按钮。
- 点击“操作”在浮条上方展开非模态锚定菜单，完整列出当前表的全部批量动作（含域名导出 XLSX/CSV 与账号强刷等拆分动作），保留原有动作顺序、数量、禁用态、可读原因与动作上限提示；选择后菜单关闭并执行对应动作，打开弹窗的动作在关闭菜单后再打开既有弹窗。
- 桌面端 >800px 保持现有横向批量浮条、动作按钮/拆分按钮、停靠位置、提示气泡与视觉材质不变。

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`SelectionScopeMenu.tsx`](../../apps/web/src/components/table/SelectionScopeMenu.tsx) 的 `AnchoredPopover` + `role="menu"` + 方向键/Home/End + Esc/点外/回焦模式；[`ToolbarMoreSheet.tsx`](../../apps/web/src/components/table/ToolbarMoreSheet.tsx) 的 ≤800px 窄屏断点、摘要与动作清单、关闭菜单后再执行目标动作的交接模式；[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`WhoisResultPanel.tsx`](../../apps/web/src/components/WhoisResultPanel.tsx)、[`WhoisHistoryPanel.tsx`](../../apps/web/src/components/WhoisHistoryPanel.tsx) 的既有批量动作与禁用/重试状态 |
| 复用原语 | `.bulk-bar`/`.bulk-count`/`.bulk-sub`/`.bulk-actions` 毛玻璃浮条材质与停靠位置；`AnchoredPopover`（portal、翻转、视口夹取、点外/Esc 关闭）；`.popover-panel`/`.selection-scope-panel`/`.row-context-menu-header`/`.row-context-menu-item`/`.row-context-menu-icon`/`.selection-scope-head`/`.selection-scope-summary`/`.selection-scope-copy`/`.selection-scope-label`/`.selection-scope-desc` 菜单行模板；`Icon`、`.btn`/`.btn-secondary`；桌面端保留 `ActionLimitButton` 与 `SplitButton` 既有交互；`useMediaQuery("(max-width: 800px)")` |
| 新增共享层 | [`BulkActionBar.tsx`](../../apps/web/src/components/table/BulkActionBar.tsx)：`BulkActionBar`（摘要 + 桌面动作插槽/窄屏“操作”触发器 + 菜单状态）、`BulkActionMenuTrigger`、`BulkActionMenu` 与 `BulkActionMenuItem` 类型；共享样式 `.bulk-summary`/`.bulk-summary-sep`、`.bulk-menu-trigger`、`.bulk-action-menu` 与 ≤800px 紧凑浮条媒体规则 |
| 与参考实现的差异 | 菜单锚定到紧凑浮条的“操作”按钮并优先向上展开（`preferAbove`），不是底部抽屉；拆分按钮在窄屏菜单中拆成两条独立动作项（导出 XLSX/CSV、刷新所选/强制刷新所选…）；`ActionLimitButton` 的上限原因在窄屏菜单项中直接作为可见禁用原因展示，不依赖菜单外 portal tooltip；域名/账号/结果/历史四条浮条的动作与禁用原因由各页注入，共享组件只负责呈现、焦点与开合 |

## 布局与交互规格

### 窄屏紧凑浮条（≤800px）

- `BulkActionBar` 通过 `useMediaQuery("(max-width: 800px)")` 切换呈现：窄屏不再渲染桌面 `.bulk-actions`，只渲染摘要与一个 `.bulk-menu-trigger` 按钮；桌面不渲染“操作”按钮与菜单，保持原 `.bulk-actions` DOM。
- 摘要使用共享 `.bulk-summary`：主导出 `.bulk-count`（如“已选 2 个域名”），辅助状态/筛选内外/恢复/忙碌信息在 `.bulk-sub` 中换行显示；窄屏隐藏计数与辅助文字之间的分隔点，允许摘要换行但不截断为省略号；保留原有 `sr-only` `role="status"` 文本（结果/历史）。
- 浮条保持 `.bulk-bar` 现有毛玻璃材质、`role="toolbar"`、停靠位置与叠放层级：域名/账号/结果仍为表卡片内 sticky（停靠吸底表尾上方 12px），历史保持页面级 fixed 底部（距底 12px）；窄屏宽度 `calc(100% - 16px)`（卡内）或左右 12px（fixed），不产生横向溢出。
- 紧凑态默认高度以内容为准，通常一行计数加一行辅助文字加 44px 按钮，约 56–76px；页面级浮条底部预留与 Toast 避让同步按紧凑高度收紧，不再保留 180/260px 旧多行预留。
- “操作”按钮为 44px 高触控目标，带 `Icon sliders` 与完整文字“操作”，使用 `.btn .btn-secondary` 基础样式与 `.bulk-menu-trigger` 共享规则，`aria-haspopup="menu"`、`aria-expanded`、打开时 `aria-controls`，`aria-label` 使用页面浮条可访问名（如“批量操作”“账号批量操作”），展开态高亮。

### 锚定动作菜单

- 点击“操作”切换菜单；菜单通过共享 `AnchoredPopover` portal 到 `body`，`role="menu"`、`aria-label` 为当前批量操作名称，`maxWidth=360`，`preferAbove`，复用 `.selection-scope-panel` 与 `.bulk-action-menu` 样式；真实视口由 `useAnchoredPopover` 夹取宽度与高度并优先放在浮条上方，超出视口高度时菜单正文内部滚动。
- 菜单顶部复用 `.row-context-menu-header.selection-scope-head` 显示完整摘要（与浮条一致的已选计数与辅助状态）；动作列表复用 `.row-context-menu-item.selection-scope-item` 行模板，每项显示图标、完整标签；存在禁用原因时副文案位置显示原因，否则显示可选说明（如导出格式说明、强刷说明、超过名称服务器上限时打开弹窗查看原因）。
- 窄屏菜单项最小高度 44px；禁用项保留可聚焦与 `aria-disabled="true"`，不执行动作但可读出原因；可执行项点击/Enter/Space 后关闭菜单、回焦“操作”按钮（若仍挂载）并执行一次动作；需要打开既有弹窗/确认框的动作在菜单关闭后调用，焦点由既有 `Dialog` 接管并在关闭后回到“操作”按钮（若浮条仍存在）。
- 打开菜单后自动聚焦首个可用项（全部禁用时聚焦首项）；支持 ArrowDown/ArrowUp/Home/End 在菜单项间循环移动，Esc 关闭并回焦触发按钮；点击面板外或焦点移出面板与触发按钮时关闭且不抢焦点。展开期间视口跨过 800px 断点或浮条卸载（清除选择/全部失效清空/切换视图导致选择变化）时自动关闭菜单。
- 菜单不默认打开、不使用遮罩、不锁定背景滚动，不引入底部抽屉或全屏弹窗。

### 四张主表的动作映射

- 域名页：重试（仅恢复失败时）→ 仅看已选/退出已选视图 → 清除选择 → 注册局查询（N）→ 变更名称服务器 → 导出已选 XLSX → 导出已选 CSV；保持恢复中/失败禁用原因、500 条查询上限原因、名称服务器超限说明与导出中禁用。
- 账号页：刷新所选（N）→ 强制刷新所选… → 跳过全量刷新（N）→ 恢复全量刷新（N）→ 清除选择；保持 200 条上限原因、同步/启动/暂停处理中禁用原因与各动作说明。
- 注册局查询结果：清除选择 → 重试所选（N）（仅存在重试入口时）→ 导出所选 CSV（N）；保持运行中/处理中/无可重试项/导出中的禁用原因与进行中文案。
- 注册局查询历史：重试（存在筛选范围读取失败或恢复失败时）→ 清除选择 → 删除所选（N）；保持 500 条删除上限原因、恢复校验中/失败禁用原因与确认框集合不变。
- 桌面端原动作按钮、`SplitButton`、`ActionLimitButton` 提示气泡与顺序保持；窄屏菜单不做任何筛选/选择作用域推断，只调用既有动作处理器。

## 机制图

```mermaid
flowchart TD
  S["用户勾选行/卡片（四条主表）"] --> B["BulkActionBar 渲染 .bulk-bar"]
  B --> M{"视口宽度 ≤800px？"}
  M -->|"否（桌面）"| D["原有 .bulk-actions 按钮/拆分按钮<br/>保持原动作与停靠"]
  M -->|"是（窄屏）"| C["紧凑浮条：摘要 + 「操作」按钮<br/>默认不展示动作按钮"]
  C --> T["点击「操作」"]
  T --> O["AnchoredPopover 上方展开 role=menu<br/>摘要 + 全量动作菜单项（含禁用原因/上限原因）"]
  O --> K{"选择可执行项？"}
  K -->|"否 / Esc / 点外 / 失焦"| X["关闭菜单并回焦「操作」按钮<br/>（点外/失焦不抢焦点）"]
  K -->|"是"| A["关闭菜单 → 回焦触发按钮 → 执行既有动作处理器"]
  A --> Q{"动作需要弹窗/确认框？"}
  Q -->|"是"| G["打开既有 Dialog/确认框<br/>关闭后焦点回到触发按钮（若仍存在）"]
  Q -->|"否"| R["执行导出/同步/删除/清除等既有行为<br/>成功清空规则与选择持久化不变"]
  O --> Z["跨过 800px 或浮条卸载"] --> X
```

## 状态与边界

- 禁用与上限：窄屏菜单项同时检查原 `disabled` 与 `limitReason`/`disabledReason`；只要存在可读原因即显示在标签下方并设置 `aria-disabled="true"`，点击不触发动作；不显示会随菜单关闭消失的悬浮提示。
- 恢复/重试：域名与历史恢复失败时，摘要仍在紧凑浮条与菜单顶部显示失败原因，菜单内“重试”可用；恢复完成前相关动作保持禁用与原因文本；恢复完成后摘要与菜单项即时更新。
- 空/进行中：动作执行导致已选清空时浮条与菜单一起卸载，不保留过期菜单；导出/刷新/重试进行中重新打开菜单可见“正在…”标签与禁用原因；菜单打开时选择状态由外部改变只更新菜单内容，不强制改变用户已打开菜单。
- 视觉：浮条挂 `.glass-dock`，窄屏菜单挂 `.glass-panel` 与箭头 `.glass-panel-arrow`，与全部玻璃表面共用唯一毛玻璃定义（SPEC-0061：透明底 + 58%→36%→24% 主题表面渐变、顶部径向/底部高光、`blur(16px) saturate(160%)`、1px 白色亮边与双层柔影，不按浮条/菜单分档；无滤镜/减少透明/高对比由预设类统一回退实色）；组件不自行声明玻璃/模糊、不新增主题色或一次性表格/私有按钮样式；可读性最终解释权归用户，agent 仅初步检查并记录风险。
- 可访问性：菜单 `role="menu"`/`menuitem`，触发按钮 `aria-haspopup="menu"`/`aria-expanded`/`aria-controls` 与完整可访问名；禁用项可见原因、可聚焦；焦点在关闭/Esc/选择后可预期返回；触控目标 ≥44px；不依赖 hover；`prefers-reduced-motion` 沿用现有动效收敛。
- 回滚：移除 `BulkActionBar` 接线与新增媒体规则即可恢复旧 `.bulk-bar` 多行换行；不动后端、数据库、设置、选择持久化键或批量动作协议。

## 验证计划

- 自动化：新增 `BulkActionBar`/菜单组件单测（触发按钮语义、菜单摘要/动作/禁用原因/上限原因渲染、桌面插槽与窄屏紧凑呈现、拆分动作在菜单中的展开）；运行 `pnpm check`、`pnpm build`（首屏预算）与改动文件 Biome。
- 实际入口 `http://127.0.0.1:8765/`（保持 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`）：加载最新构建，在 390 与 320 视口走查四张主表（含域名/账号卡片视图）默认紧凑浮条高度/无页面横向溢出/无默认对话框或抽屉；“操作”菜单在浮条上方展开、不被视口裁切、可滚动；逐表验证动作标签/顺序/计数/禁用原因/上限原因/重试/导出/打开弹窗交接/清除选择/成功清空规则；验证键盘方向键、Home/End、Esc、点外、选择后回焦与重新打开；验证跨 800px 断点与菜单打开时选择清空；1280 桌面走查四条浮条布局/拆分按钮/ActionLimitButton 提示气泡回归；检查控制台错误 0、服务端日志无 error/4xx/5xx；截图与量测保存仓库外证据目录。
- 文档：同步 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/table-pagination-bottom-dock.md`、`docs/design/table-column-fit-bulk-dock.md`（窄屏换行例外说明）、`docs/specs/README.md` 与根 `README.md`。

## 验证记录（2026-12-30，实现与自验完成，用户验收通过）

- 自动化：`pnpm check` 退出码 0（typecheck；Biome 466 文件 0 error/283 既有 warning；shared 83、server 527+2 skipped、desktop 21、web 256（新增 `bulk-action-bar.test.ts` 5 项）、ops 30、windows 5、electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-Dp9ecwmL.js` 373.94 kB minified / 114.99 kB gzip）。
- 实际入口：最终保模式重启加载构建 `my9k84h0-2apv9u3s`，`node scripts/ops.mjs status --json` 为 `running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 30488 `MainWindowHandle=0`；最新构建下 390 域名页再次实测紧凑浮条 62px 高、无 `.bulk-actions`、菜单上方展开且 6 项动作齐全、`overflowX=0`。
- 390/320 走查要点：四表紧凑浮条均 62px 高，无横向溢出；域名 6 项/账号 5 项/结果 2 项/历史 2 项菜单 `placement=above` 且视口内完整显示；2082 已选域名 500 上限原因/名称服务器说明显示且禁用项不执行；服务不可达模拟恢复失败保留选择并显示“重试”与各动作禁用原因，恢复后重试成功；仅看已选/清除选择/退出视图、弹窗交接与焦点回到“操作”、历史删除确认集合（取消未删）、跨卡片视图、桌面 1280 横向按钮与拆分按钮回归均通过。
- 历史页补接 `useStickyFooterHeight`：390 页面级浮条与 120px 吸底表尾间距约 12px、不重叠；桌面 1280 下浮条亦停在表尾上方。
- 截图与证据目录（仓库外）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-mobile-bulk-evidence/`（含 390/320 紧凑与菜单、2082 上限、恢复失败、卡片视图、桌面 1280 截图及 `pnpm-check-final.log`、`pnpm-build-final.log`）；自建浏览器标签组已关闭，无残留下载文件。
- 未运行项与边界：未在真实触屏设备与 Firefox/Safari 实测；未执行破坏性同步/删除；验证恢复失败期间服务短暂停止后已按原模式恢复并独立复核。
