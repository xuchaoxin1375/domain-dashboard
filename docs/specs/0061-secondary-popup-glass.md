# SPEC-0061 二级菜单与锚定浮层毛玻璃材质

- 状态：Implemented（2026-12-30 用户验收通过；用户确认将经典毛玻璃从批量浮条扩展到非模态二级弹窗/衍生功能菜单）
- 日期：2026-12-30
- 关联：[设计说明](../design/glass-secondary-popups.md)、[表格列宽自适应与批量操作浮条主题材质设计](../design/table-column-fit-bulk-dock.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0058](0058-table-column-fit-bulk-dock.md)、[SPEC-0060](0060-mobile-bulk-action-dock.md)

### 目标与用户结果

- 目标：把批量浮条已验证的经典四层毛玻璃材质扩展到非模态二级菜单与锚定浮层，让衍生功能菜单与浮条采用同一视觉语言，而不是仅浮条本身使用毛玻璃。
- 用户/角色：在本地域名管理控制台（桌面与手机窄屏）使用选择范围、批量操作、行快捷操作、拆分导出、列头筛选、显示选项等衍生菜单的单用户。
- 成功结果：各非模态二级菜单/锚定浮层呈现同一中性经典毛玻璃（中性半透明底、背景模糊/饱和、1px 中性细边、单层柔影与顶部内高光、无背景图/颗粒/染色）；文字与控件保持可读，正常/减少透明/高对比/无滤镜环境有明确回退；模态弹窗、抽屉、底部抽屉、嵌套菜单与 Toast 保持既有实色与行为，所有交互、焦点、键盘、禁用原因与几何不回归。

### 范围

- 包含：
  - 在 `apps/web/src/styles.css` 的 `:root` 新增共享毛玻璃令牌 `--glass-*`；`.bulk-bar` 的 `--dock-*` 改为引用共享令牌（计算值保持 35% 中性白底、边框、柔影/高光、`blur(16px) saturate(150%)` 不变）。
  - 非模态二级菜单/锚定浮层容器统一应用毛玻璃：`.popover-panel` 与 `.popover-arrow`（批量操作菜单、选择范围菜单、行快捷操作气泡、禁用原因气泡、工具栏“更多操作”气泡、显示选项/条件筛选/列头筛选气泡）、`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel`；其中文字更密的二级浮层使用 50% 中性表面，浮条保持 35%。
  - 统一回退：无 `backdrop-filter`、`prefers-reduced-transparency: reduce`、`prefers-contrast: more` 时上述容器与箭头回退不透明实色、移除背景图与模糊，高对比加强边框。
  - 同步更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/anchored-popover-panels.md`、`docs/design/domain-row-context-menu.md`、`docs/design/domain-quick-actions.md`、`docs/design/mobile-bulk-action-dock.md`、`docs/design/table-column-fit-bulk-dock.md`、`docs/specs/README.md`、根 `README.md` 与 skills 真源对应规范。
- 不包含：
  - 不修改模态 `Dialog`、`DomainDrawer`/`CardDetailPanel` 等抽屉、`FilterBottomSheet`/`.filter-sheet` 底部抽屉、面板内嵌套 `.filter-export-menu`/`.filter-help-pop` 与 Toast 的表面材质或令牌。
  - 不修改任何 TS/TSX 组件逻辑、DOM 结构、定位/翻转/夹取、层次/抽屉避让、portal、键盘/焦点/关闭/回焦、动作集合、禁用原因、选择作用域、持久化、请求或数据。
  - 不新增设置项、接口、数据库迁移、深色主题或新的菜单组件；不引入玻璃套玻璃、渐变、颗粒、主题色染色或额外装饰层。
- 后续阶段：无。
- 支持范围：本地 Web 控制台（Chromium/Electron 与既有支持浏览器）；实际入口验证 1280 桌面与 390 窄屏，320 沿用共享宽度夹取规则。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 所有二级浮层容器使用中性半透明底（通道差为 0；浮条 `color(srgb 1 1 1 / 0.35)`，二级浮层 `color(srgb 1 1 1 / 0.5)`）、`background-image: none`、`backdrop-filter: blur(16px) saturate(150%)`（含 `-webkit-` 前缀）、1px `color(srgb 0.113725 0.121569 0.137255 / 0.14)` 中性细边、单层柔影与 `inset 0 1px 0 rgba(255, 255, 255, 0.3)` 顶部高光；不使用主题色/灰色 tint、渐变、颗粒或彩色内阴影。
  - `.popover-arrow` 与面板使用同一毛玻璃底/边框/模糊，箭头形状、定位与隐藏规则不变；`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel` 保持各自圆角、宽度、定位、动画与选项样式不变。
  - 模态弹窗、抽屉、底部抽屉、嵌套 `.filter-export-menu` 保持不透明表面与无模糊；Toast 令牌不变。
  - 文字颜色与字号不变；菜单主标签使用 `--c-text`、副文案/目标摘要使用 `--c-text-2`/`--c-text-3`；不靠降低容器或整项透明度表达状态。
- 错误与恢复：
  - 无 `backdrop-filter` 或不支持 `-webkit-backdrop-filter` 时通过 `@supports not` 回退实色；减少透明与增强对比偏好通过媒体查询回退实色并移除模糊/背景图；高对比边框使用 `--c-text-2`。
  - 回退样式同时覆盖 `.popover-arrow`，避免箭头残留半透明/模糊；若发生样式层回滚，仅移除共享令牌与容器/回退规则即可恢复原实色浮层，不影响功能。
  - 所有浮层关闭、点击外部、Esc、失焦、回焦、跨断点关闭、390 菜单上方展开与焦点返回沿用原有逻辑，不因材质改动失效或产生控制台/请求错误。
- 质量目标：`pnpm check` 与 `pnpm build`（含首屏预算）退出码 0；改动文件 Biome 无新增 error；实际入口 `http://127.0.0.1:8765/` 保持 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，加载最新构建并完成桌面/窄屏走查；控制台错误、页面异常与服务端 error/4xx/5xx 为 0（或说明既有无关项）。
- 正确结果依据：2026-12-30 用户要求“二级弹窗（主要是衍生功能菜单）也可以引入毛玻璃效果，而不仅仅是浮条本身”并经确认“应用内落地 + 写进 skill”；项目 `AGENTS.md` 界面与表格验收门禁；SPEC-0058 的经典四层毛玻璃配方与回退契约、SPEC-0060 的窄屏紧凑浮条与上方锚定菜单契约；`frontend-design/references/glass-materials.md` 与 `admin-console-design/references/bulk-action-dock.md` 的材质边界（中性配方、文字密集层可提高不透明度、避免玻璃套玻璃、保留实色回退）。

### 验收条件

- AC-01 [MUST] Given 用户打开任一非模态二级菜单/锚定浮层（选择范围、批量操作菜单、行右键菜单、行快捷操作气泡、拆分按钮菜单、工具栏“更多操作”、显示选项、条件筛选、列头筛选、顶栏管理员菜单），When 查看容器样式，Then 使用共享经典毛玻璃：中性半透明底（二级浮层 50%、浮条保持 35%）、`backdrop-filter: blur(16px) saturate(150%)`、1px 中性细边、单层柔影与顶部 `inset` 高光、`background-image: none`，无主题色/灰色 tint、颗粒、渐变或额外装饰层；`.popover-arrow` 与面板同材质与边框。
- AC-02 [MUST] Given 处于无 `backdrop-filter`、`prefers-reduced-transparency: reduce` 或 `prefers-contrast: more` 环境，When 查看 `.bulk-bar`、所有毛玻璃菜单/锚定浮层与 `.popover-arrow`，Then 全部回退不透明主题实色、移除背景图与模糊、保留/切换实色边框与阴影，高对比下边框明显加强；CSSOM 回退规则包含全部目标选择器。
- AC-03 [MUST] Given 材质改动后，When 在同一页面验证浮层几何与交互（打开/关闭、Esc/点外/失焦、首项聚焦与回焦、禁用原因、跨断点、390 上方展开、页面无横向溢出），Then 定位/翻转/夹取/层次/焦点/键盘/禁用与动作行为与改动前一致，浮层完整位于视口内，页面无横向溢出；390 批量操作菜单仍上方展开且不遮挡/不溢出。
- AC-04 [MUST] Given 材质改动前后，When 核对文字与控件可读性，Then 菜单主标签、摘要、副文案与禁用原因对实际浅色承载面（页面底、白底、主色浅底）对比度 ≥4.5:1，真实截图（表格行/徽标从浮层后经过）呈现柔和模糊与干净边缘且文字清晰；不使用玻璃底色与白底的对比度阈值判断磨砂可见性。
- AC-05 [MUST] Given 非目标区域（模态弹窗、抽屉、底部抽屉、面板内嵌套菜单、Toast）与共享行为，When 实际打开状态判断标准弹窗、移动“更多操作”底部抽屉、筛选导出嵌套菜单等，Then 它们保持不透明实色/无模糊或既有令牌与行为，不受本次毛玻璃扩展影响；既有批量条 35% 材质、动作、选择与停靠规则不回归。
- AC-06 [MUST] Given 实现完成，When 运行门禁、实际入口走查与文档同步，Then `pnpm check`、`pnpm build`（首屏预算）通过；实际入口 `http://127.0.0.1:8765/` 保持原运行/认证模式并加载最新构建（`buildChanged=false`），1280/390 走查与日志检查通过；项目文档与 skills 真源同步并记录证据；无组件逻辑/测试回归。

### 风险与恢复边界

- 影响面：仅 `apps/web/src/styles.css` 共享令牌、浮层容器表面/回退规则；不涉及后端、API、数据库、设置、认证、运行模式、组件逻辑或数据。
- 风险等级：L1–L2（共享视觉材质与回退规则）。风险来自文字密集浮层的可读性、嵌套玻璃叠加与回退遗漏；通过 50% 中性表面、嵌套菜单保持实色、统一回退选择器（含箭头）、实际截图/对比度测量及浏览器偏好模拟控制。
- 恢复边界：无数据或存储迁移；回退删除 `:root --glass-*` 令牌、容器材质与新增回退选择器即可恢复旧实色浮层，不影响任何功能与持久化。

### 设计说明

详见 [二级菜单与锚定浮层毛玻璃材质设计](../design/glass-secondary-popups.md)（含参考实现/复用清单、令牌与回退、机制图、验证计划与结果）。用户 2026-12-30 确认：现有 skill 增量提炼近期设计规范；二级弹窗/衍生功能菜单在应用内落地毛玻璃并写进 skill，模态弹窗与抽屉保持现状。

### 任务

- T-01：共享毛玻璃令牌与二级浮层材质接线
  - AC：AC-01、AC-04、AC-05
  - 依赖：无
  - 范围：`apps/web/src/styles.css`（`:root --glass-*`、`.popover-panel`/`.popover-arrow`、`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel`、`.bulk-bar` 别名与回归）
  - 完成：共享令牌与容器材质生效；浮条计算值不变；不修改 TS/TSX 逻辑
  - 验证：构建、实际入口计算样式与截图
  - 状态：VERIFIED
- T-02：回退规则与桌面/窄屏实际入口走查
  - AC：AC-02、AC-03、AC-05、AC-06
  - 依赖：T-01
  - 范围：`@supports not`、`prefers-reduced-transparency: reduce`、`prefers-contrast: more` 回退覆盖全部容器与箭头；实际入口 1280/390 走查与日志
  - 完成：回退实测/规则检查通过，所有浮层打开/关闭/焦点/几何回归通过，模态/底部抽屉/嵌套菜单保持实色
  - 验证：Playwright 实际入口检查、CSSOM、CDP 媒体模拟、截图与控制台/服务端日志
  - 状态：VERIFIED
- T-03：项目文档、skills 真源与交付门禁
  - AC：AC-06
  - 依赖：T-01、T-02
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、相关设计文档与 README/规格索引、本规格/设计说明；skills 真源对应规范增量
  - 完成：项目文档与实现一致；`pnpm check`、`pnpm build` 通过；实际入口保模式加载最新构建并记录证据；skills 真源更新与校验完成（提交前展示差异待确认）
  - 验证：`pnpm check`、`pnpm build`、实际入口日志、skills 检查脚本
  - 状态：VERIFIED

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认扩展毛玻璃到二级菜单；SPEC-0058 经典配方 | `styles.css` `:root --glass-*`、`.popover-panel`/`.popover-arrow`、`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel`、`.bulk-bar` | 计算样式断言 + 实际入口截图 | E1（131 项检查 0 失败：顶栏菜单、拆分导出菜单、选择范围面板/箭头、显示选项/箭头、条件筛选、工具栏更多/箭头、列头筛选/箭头、行快捷气泡/箭头、右键菜单均 `color(srgb 1 1 1 / 0.5)`、`blur(16px) saturate(1.5)`、1px 中性边、柔影+顶部高光、无背景图；浮条保持 0.35；390 批量操作菜单/箭头 0.5 且上方展开；账号页选择范围/显示选项 0.5） | PASS |
| AC-02 | 项目毛玻璃回退约定 | `styles.css` 三组回退规则（含 `.popover-arrow`） | CSSOM + CDP 媒体模拟 + 截图 | E1（CSSOM 三组规则选择器覆盖 `.bulk-bar`/`.popover-panel`/`.row-context-menu`/`.split-btn-menu`/`.row-menu-panel`/`.popover-arrow`；模拟 `prefers-reduced-transparency: reduce` 面板与箭头变实色、`backdrop-filter: none`、背景图 none；模拟 `prefers-contrast: more` 实色且边框变化；截图 `selection-scope-reduced-transparency-1280.png`、`selection-scope-contrast-more-1280.png`） | PASS |
| AC-03 | 既有浮层交互与 SPEC-0060 契约 | 无 TS/TSX 改动；共享容器样式 | 实际入口交互 + 截图 | E1（选择范围打开聚焦首项、Esc 关闭回焦触发按钮；拆分菜单/右键菜单 Esc 关闭；390 批量操作菜单 `placement=above`、首项聚焦、Esc 关闭回焦“操作”；所有检查浮层矩形在视口内、`overflowX=0`；131+3 项 0 失败） | PASS |
| AC-04 | 项目对比度与可读性门禁 | 颜色令牌保持不变；50% 中性表面 | 计算对比度 + 实际截图 | E1（`contrast.json`：选择范围摘要/副文案最差 7.70:1、标签 15.42:1；显示选项标签 7.70:1；右键菜单目标 7.70:1、标签 15.42:1；截图实际查看表格行从浮层后经过呈柔和模糊、文字清晰；无染色/颗粒） | PASS |
| AC-05 | 用户确认模态弹窗与抽屉保持现状；既有浮条/嵌套菜单边界 | 非目标选择器未改动；浮条令牌别名 | 实际入口计算样式 + 回归 | E1（模态状态判断弹窗 `dialog[open]` 实色无模糊并通过截图确认；移动“更多操作”底部抽屉实色无模糊；列头筛选嵌套 `.filter-export-menu` 实色不透明；浮条 1280/390 仍为 0.35 玻璃；既有测试 0 回归） | PASS |
| AC-06 | 项目交付门禁 | 测试、构建、实际入口、文档与 skills | `pnpm check`、`pnpm build`、实际入口检查与日志、文档/skills 校验 | E1（`pnpm check` 退出码 0：Biome 466 文件 0 error/283 warnings/2 infos，shared 14/83、server 72/527+2 skipped、desktop 5/21、web 50/256、ops 30、windows 5、electron 6；`pnpm build` 退出码 0，`assets/index-CLXnWGeO.js` 373.94 kB minified / 114.98 kB gzip）；E2（保模式重启后 `running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 31320 `MainWindowHandle=0`，实际入口构建 `my9kz5z8-yyp3u6j6` 与 CSS `assets/index-DxUbfYk0.css`，服务端日志无 error/4xx/5xx，console/page/badResponses=0）；文档与 skills 真源同步（skills 提交待用户确认） | PASS |

### 验证记录

- 自动化（E1）：最终 `pnpm check` 退出码 0（typecheck；Biome 检查 466 文件 0 error、283 既有 warning、2 infos；shared 14 文件/83 项、server 72 文件/527 通过 + 2 skipped、desktop 5 文件/21 项、web 50 文件/256 项、ops 30、windows 5、electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-CLXnWGeO.js` 373.94 kB minified / 114.98 kB gzip，CSS `assets/index-DxUbfYk0.css`）。首次 `pnpm check` 出现既有 `namesilo-provider.test.ts` 请求间隔断言（20ms < 32ms）的时序抖动，单独重跑全量 `pnpm check` 通过，与本次仅 CSS 改动无关。日志见仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-popup-glass-evidence/pnpm-check.log`、`pnpm-build.log`。
- 实际入口（E2）：`http://127.0.0.1:8765/` 保持 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`；首次尝试重启时检测到 1 个运行中同步任务，未强制中断，待其完成后通过 `ops.mjs stop` 与隐藏 VBS 启动器保模式重启加载最新构建；最终 `node scripts/ops.mjs status --json` 返回 `running=true`/`status=ok`/`database=ok`/`buildChanged=false`，PID 31320 `MainWindowHandle=0`，实际入口页面 `meta web-build-id=my9kz5z8-yyp3u6j6` 且 CSS `assets/index-DxUbfYk0.css` 含 `--glass-panel-bg`；`data/server-live-20261230-popup-glass.out.log` 无 error/4xx/5xx，err 日志仅 ops 启动行。
- 实际入口走查（E3）：重启后再次运行 Playwright 脚本：`verify_popup_glass.py` 131 项检查 0 失败、`verify_extra.py` 3 项 0 失败；浏览器控制台错误 0、页面异常 0、≥400 响应 0。覆盖 1280 下顶栏管理员菜单、拆分导出菜单、选择范围菜单及箭头、显示选项及箭头、条件筛选面板、工具栏“更多操作”及箭头、列头筛选及箭头、嵌套导出菜单（保持实色）、行快捷操作气泡及箭头、右键菜单、模态弹窗（保持实色）、批量条；390 下批量条 35% 与上方批量操作菜单/箭头 50%、`placement=above`、首项聚焦与 Esc 回焦；账号页选择范围/显示选项；390 移动“更多操作”底部抽屉保持实色。所有检查浮层在视口内、页面横向溢出 0。
- 可读性数据：`contrast.json` 记录计算结果——选择范围摘要/副文案最差 7.70:1（对 primary-soft 复合承载面）、标签 15.42:1；显示选项标签 7.70:1；右键菜单目标行 7.70:1、动作标签 15.42:1。已实际查看关键截图：`selection-scope-panel-1280.png`、`display-panel-1280.png`、`column-filter-panel-1280.png`、`row-context-menu-1280.png`、`bulk-action-menu-390.png`、`row-action-bubble-1280.png`、`toolbar-more-panel-1280.png`、`row-menu-panel-1280.png`、`modal-dialog-1280.png`、`selection-scope-reduced-transparency-1280.png`、`selection-scope-contrast-more-1280.png`、`filter-export-menu-1280.png`、`split-btn-menu-1280.png`、`filter-conditions-panel-1280.png`。
- 证据目录（仓库外）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-popup-glass-evidence/`（`verify_popup_glass.py`、`verify_extra.py`、`measure_contrast.py`、`results.json`、`extra_results.json`、`contrast.json`、`pnpm-check.log`、`pnpm-build.log` 与全部截图）。
- 未运行项与边界：无 `backdrop-filter` 通过 CSSOM 规则检查验证，未在真实不支持该属性的旧浏览器中实测；Firefox/Safari 与真实触屏/读屏设备未实测；未执行破坏性同步/删除动作（本轮仅只读打开/关闭浮层）；未在 320 重新跑本轮菜单几何（沿用既有宽度夹取与 SPEC-0060 320 验证；本轮背景材质不改变布局）。

### 规格变更记录

- 2026-12-30：新建 SPEC-0061。用户提出二级弹窗（主要是衍生功能菜单）也可引入毛玻璃而不只是浮条；经确认落点：现有 skill 增量提炼、在 domain-dashboard 应用内落地并把规则写进 skill，模态弹窗与抽屉保持现状。
- 2026-12-30：实现、自动化门禁与实际入口自验完成，RTM 全部 PASS，状态改为 Implemented（待用户验收）。
- 2026-12-30：用户验收通过，状态改为 Implemented（已验收）。
