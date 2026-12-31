# SPEC-0061 二级菜单与锚定浮层毛玻璃材质

- 状态：Implemented（2026-12-30 用户验收通过；全部玻璃表面统一由 96% 调低为唯一 88% 毛玻璃定义）
- 日期：2026-12-30
- 关联：[设计说明](../design/glass-secondary-popups.md)、[表格列宽自适应与批量操作浮条主题材质设计](../design/table-column-fit-bulk-dock.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0058](0058-table-column-fit-bulk-dock.md)、[SPEC-0060](0060-mobile-bulk-action-dock.md)

> 2027-01-01 后续说明：用户反馈 88%/50% 中性白档“接近实色”，且域名列表页部分二级菜单与批量浮条观感不一致（批量条导出下拉嵌在 `.bulk-bar` 内嵌套 `backdrop-filter` 失效，列头筛选内导出/说明菜单保持实色）；随后从 skill 移除旧的 `glass-material-menu-compare` 原型并选择 `blur-material-showcase` 的 **Glassmorphism 玻璃拟态**默认配方——共享唯一预设 `.glass-panel, .glass-panel-arrow, .glass-dock` 改为透明底 + 58%→36%→24% 主题表面渐变 + 顶部径向/底部高光 + `blur(16px) saturate(160%)` + 1px 白色亮边 + 双层柔影（无颗粒）；`SplitButton`、`.filter-export-menu`、`.filter-help-pop` 桌面 portal 到 `body` 挂 `.glass-panel`（窄屏留在底部抽屉内），消除嵌套模糊失效。本规格以下 88% 数值、验收记录与截图仅代表 2026-12-30 当轮版本；2027-01-01 用户已验收当前 Glassmorphism 方案（实现、初步测量与验证证据见 [二级菜单与锚定浮层毛玻璃材质设计](../design/glass-secondary-popups.md)）。

### 目标与用户结果

- 目标：把批量浮条已验证的经典四层毛玻璃材质扩展到非模态二级菜单与锚定浮层，并把毛玻璃规范收口为共享预设基础样式统一管理；按用户要求面板与批量浮条采用一致的背景样式，最终统一为**唯一的毛玻璃定义**，不允许不同二级菜单各自设计模糊或按区域分档；96% 验收后按用户进一步要求“可以再透明一些”将唯一表面整体调低为 88%。
- 用户/角色：在本地域名管理控制台（桌面与手机窄屏）使用选择范围、批量操作、行快捷操作、拆分导出、列头筛选、显示选项等衍生菜单的单用户。
- 成功结果：批量浮条、全部非模态二级菜单/锚定浮层及箭头只挂共享预设类（`.glass-dock`、`.glass-panel`、`.glass-panel-arrow`），共用同一中性 `surface` 88% 表面（`--glass-bg`，由 96% 按用户后续要求整体调低）+ `blur(16px) saturate(150%)` + 1px 中性细边 + 单层柔影与顶部内高光、无背景图/颗粒/染色；`--glass-panel-bg` 与独立面板档位已移除；全仓预设外无 `backdrop-filter` 模糊声明（`.dev-panel` 游离模糊已移除）；正常/减少透明/高对比/无滤镜环境由预设类统一回退；模态弹窗、抽屉、底部抽屉、嵌套菜单与 Toast 保持既有实色与行为，所有交互、焦点、键盘、禁用原因与几何不回归。**可读性最终解释权归用户**：agent/skills 仅做初步对比度/截图检查与风险提示并记录，用户选定的统一样式/档位不反复被保守值覆盖。

### 范围

- 包含：
  - 在 `apps/web/src/styles.css` 的 `:root` 维护共享毛玻璃令牌 `--glass-*`，仅保留 `--glass-bg` 单一中性表面（88%）；移除 `--glass-panel-bg` 面板专用令牌与 `--dock-*` 玻璃别名（保留 `--dock-ink`/`--dock-muted`/`--dock-hover`）。
  - 预设基础样式中 `.glass-panel, .glass-panel-arrow, .glass-dock` 在同一条规则中共用 `background: var(--glass-bg)` 与 `backdrop-filter: var(--glass-backdrop)`；`.glass-panel, .glass-dock` 追加四边 1px 中性边框与单层柔影/顶部高光；`.glass-panel-arrow` 仅补上/左边框方向，不单独定义材质档位。
  - 非模态容器只挂预设类：`AnchoredPopover` 面板 `popover-panel glass-panel`、箭头 `popover-arrow glass-panel-arrow`（批量操作菜单、选择范围菜单、行快捷操作气泡、禁用原因气泡、工具栏“更多操作”气泡、显示选项/条件筛选/列头筛选气泡）；`RowContextMenu` 的 `.row-context-menu`、`SplitButton` 的 `.split-btn-menu`、`AppShell` 的 `.row-menu-panel` 挂 `glass-panel`；`BulkActionBar` 的 `.bulk-bar` 挂 `glass-dock`。各菜单/浮条布局类不再自行声明玻璃背景、边框、阴影或 `backdrop-filter`。
  - 移除 `.dev-panel` 游离的 `backdrop-filter: blur(8px)`；同步 `bulk-action-bar.test.ts`/`toolbar-more-sheet.test.ts` 的预设类名断言（不新增业务测试）；同步设计说明、`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/anchored-popover-panels.md`、`docs/design/domain-row-context-menu.md`、`docs/design/domain-quick-actions.md`、`docs/design/mobile-bulk-action-dock.md`、`docs/design/table-column-fit-bulk-dock.md`、`docs/specs/README.md`、根 `README.md`、SPEC-0058 令牌引用与 skills 真源对应规范（含 88% 统一示例与验收后整体调整规则）。
- 不包含：
  - 不修改模态 `Dialog`、`DomainDrawer`/`CardDetailPanel` 等抽屉、`FilterBottomSheet`/`.filter-sheet` 底部抽屉、面板内嵌套 `.filter-export-menu`/`.filter-help-pop` 与 Toast 的表面材质或令牌。
  - 不修改组件交互逻辑、DOM 层级、定位/翻转/夹取、层次/抽屉避让、portal、键盘/焦点/关闭/回焦、动作集合、禁用原因、选择作用域、持久化、请求或数据。
  - 不新增设置项、接口、数据库迁移、深色主题或新的菜单组件；不引入玻璃套玻璃、渐变、颗粒、主题色染色或额外装饰层；新增玻璃表面必须先复用现有唯一预设，确需调整/新增预设时在共享层统一登记令牌、预设类、文档与回退，并经用户确认。
- 后续阶段：无。
- 支持范围：本地 Web 控制台（Chromium/Electron 与既有支持浏览器）；实际入口验证 1280 桌面与 390 窄屏，320 沿用共享宽度夹取规则。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 所有玻璃表面（批量浮条 `.bulk-bar`、二级菜单/浮层 `.popover-panel`/`.row-context-menu`/`.split-btn-menu`/`.row-menu-panel` 及箭头 `.popover-arrow`）共用同一个毛玻璃定义：计算样式为中性半透明底 `color(srgb 1 1 1 / 0.88)`（通道差 0）、`background-image: none`、`backdrop-filter: blur(16px) saturate(150%)`（含 `-webkit-` 前缀）、1px `color(srgb 0.113725 0.121569 0.137255 / 0.14)` 中性细边（箭头为上/左边）、单层柔影与 `inset 0 1px 0 rgba(255, 255, 255, 0.3)` 顶部高光；不使用主题色/灰色 tint、渐变、颗粒或彩色内阴影。
  - 玻璃材质只在共享预设中定义：`styles.css` 中非 none 的 `backdrop-filter` 声明只允许出现在 `.glass-panel, .glass-panel-arrow, .glass-dock` 规则；组件布局类与其它页面样式不得自行写 `backdrop-filter: blur(...)` 或等价局部玻璃表面；`.dev-panel` 不再含模糊；Tailwind 生成的 `.backdrop-filter` 工具类未在 DOM 使用。
  - 三组回退（`@supports not`、`prefers-reduced-transparency: reduce`、`prefers-contrast: more`）只针对 `.glass-panel`/`.glass-dock` 与 `.glass-panel-arrow`；减少透明/高对比时回退不透明实色并移除模糊/背景图，高对比边框使用 `--c-text-2`。
  - `.popover-arrow` 与面板共用同一定义，箭头形状、定位与隐藏规则不变；`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel`、`.bulk-bar` 保持各自圆角、宽度、定位、动画、文字与交互样式不变。
  - **可读性权威规则**：可读性的最终解释权与验收决定归用户；agent/skills 只做初步对比度测量、真实截图检查与风险提示，把结果如实记录并提示一次。用户明确要求与批量浮条统一采用同一毛玻璃定义后，按用户决定执行；不得反复用保守不透明度、额外分档或可读性阈值覆盖用户选择。当前统一为 88% 中性表面，初步测量选择范围摘要/副文案对 primary-soft 最差 8.11:1、标签 16.24:1，真实截图中背景文字/徽标有轻微透出、不重叠干扰（风险已提示并记录一次，最终以用户验收为准）。文字颜色与字号不变；菜单主标签使用 `--c-text`、副文案/目标摘要使用 `--c-text-2`/`--c-text-3`；不靠降低容器或整项透明度表达状态。
  - 模态弹窗、抽屉、底部抽屉、嵌套 `.filter-export-menu`/`.filter-help-pop` 保持不透明表面与无模糊；Toast 令牌不变。
- 错误与恢复：
  - 无 `backdrop-filter` 或不支持 `-webkit-backdrop-filter` 时通过 `@supports not` 回退实色；减少透明与增强对比偏好通过媒体查询回退实色并移除模糊/背景图；高对比边框使用 `--c-text-2`。
  - 回退样式同时覆盖 `.glass-panel-arrow`，避免箭头残留半透明/模糊；若发生样式层回滚，仅移除预设类与共享令牌/预设/回退规则并恢复各容器原实色浮层即可，不影响功能。
  - 所有浮层关闭、点击外部、Esc、失焦、回焦、跨断点关闭、390 菜单上方展开与焦点返回沿用原有逻辑，不因材质与预设类改动失效或产生控制台/请求错误。
- 质量目标：`pnpm check` 与 `pnpm build`（含首屏预算）退出码 0；改动文件 Biome 无新增 error；实际入口 `http://127.0.0.1:8765/` 保持 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，加载最新构建并完成桌面/窄屏走查；控制台错误、页面异常与服务端 error/4xx/5xx 为 0（或说明既有无关项）。
- 正确结果依据：2026-12-30 用户首轮要求“二级弹窗（主要是衍生功能菜单）也可以引入毛玻璃效果，而不仅仅是浮条本身”并确认“应用内落地 + 写进 skill”；随后反馈“导出已选xlsx的二级菜单透明度太高影响可读性了.毛玻璃的使用前提是可读性”、“毛玻璃规范也要统一管理(使用预设的基础样式,哪怕有预设几套样式),不要不同的二级菜单随意设计一个模糊样式”、“本面板我想简单点,就用一个毛玻璃定义”、“和批量操作的浮条背景采用一致的样式如何?”；最终明确“可读性最终解释权归用户.skills和agent只是初步判断.否则达不到效果反复调整保守值浪费大量时间,这是不可接受的权威解释问题”。项目 `AGENTS.md` 界面与表格验收门禁；SPEC-0058 的经典四层毛玻璃配方与回退契约、SPEC-0060 的窄屏紧凑浮条与上方锚定菜单契约；`frontend-design/references/glass-materials.md` 与 `admin-console-design/references/bulk-action-dock.md` 的共享预设、可读性用户裁决与回退规则；用户随后提出“可以再透明一些 然后再修补到skills中”并选定全站统一调低至 88%。

### 验收条件

- AC-01 [MUST] Given 用户打开任一玻璃表面（批量操作浮条、选择范围、批量操作菜单、导出已选 XLSX 拆分菜单、行右键菜单、行快捷操作气泡、拆分按钮菜单、工具栏“更多操作”、显示选项、条件筛选、列头筛选、顶栏管理员菜单及其箭头），When 查看元素 class 与计算样式，Then 容器挂共享预设类（面板/菜单 `.glass-panel`、箭头 `.glass-panel-arrow`、浮条 `.glass-dock`），全部共用同一中性 88% 半透明底（`color(srgb 1 1 1 / 0.88)`，通道差 0）、`backdrop-filter: blur(16px) saturate(150%)`、1px 中性细边、单层柔影与顶部 `inset` 高光、`background-image: none`，无主题色/灰色 tint、颗粒、渐变或额外装饰层；不按浮条/菜单/入口或区域分档；组件布局类自身不声明玻璃背景/边框/阴影/模糊。
- AC-02 [MUST] Given 检查全仓样式与回退规则，When 审计 `backdrop-filter` 与三组回退，Then 非 none `backdrop-filter` 只由共享预设规则 `.glass-panel, .glass-panel-arrow, .glass-dock` 声明（Tailwind 生成的 `.backdrop-filter` 工具类未在 DOM 使用，`.dev-panel` 无模糊）；无 `backdrop-filter`、`prefers-reduced-transparency: reduce` 或 `prefers-contrast: more` 环境由预设类统一回退不透明主题实色、移除背景图与模糊、保留/切换实色边框与阴影，高对比下边框明显加强；CSSOM 三组回退规则只包含预设类（含箭头）。
- AC-03 [MUST] Given 材质与预设类改动后，When 在同一页面验证浮层几何与交互（打开/关闭、Esc/点外/失焦、首项聚焦与回焦、禁用原因、跨断点、390 上方展开、页面无横向溢出），Then 定位/翻转/夹取/层次/焦点/键盘/禁用与动作行为与改动前一致，浮层完整位于视口内，页面无横向溢出；390 批量操作菜单仍上方展开且不遮挡/不溢出。
- AC-04 [MUST] Given 用户最终确认面板与批量浮条采用一致的毛玻璃定义，When 核对材质一致性与可读性处理，Then 所有玻璃表面统一为同一 88% 中性表面（无独立面板档位）；agent 记录初步对比度测量（选择范围摘要/副文案最差 8.11:1、标签 16.24:1）与真实截图（更多操作、导出菜单与浮条观感一致、背景文字轻微透出、不重叠干扰；风险已提示一次），**最终可读性判断与档位决定以用户验收为准**，不反复用保守不透明度或额外分档覆盖用户决定。
- AC-05 [MUST] Given 非目标区域（模态弹窗、抽屉、底部抽屉、面板内嵌套菜单、Toast）与共享行为，When 实际打开状态判断标准弹窗、移动“更多操作”底部抽屉、筛选导出嵌套菜单等，Then 它们保持不透明实色/无模糊或既有令牌与行为，不受本次毛玻璃扩展影响；既有批量条动作、选择与停靠规则不回归。
- AC-06 [MUST] Given 实现完成，When 运行门禁、实际入口走查与文档同步，Then `pnpm check`、`pnpm build`（首屏预算）通过；实际入口 `http://127.0.0.1:8765/` 保持原运行/认证模式并加载最新构建（`buildChanged=false`），1280/390 走查与日志检查通过；项目文档与 skills 真源同步并记录证据；无组件逻辑/业务测试回归。

### 风险与恢复边界

- 影响面：仅 `apps/web/src/styles.css` 共享令牌/预设/回退规则、5 处组件预设类名接线、2 个测试的类名断言；不涉及后端、API、数据库、设置、认证、运行模式、组件逻辑或数据。
- 风险等级：L1–L2（共享视觉材质、预设规则与回退）。风险来自全站统一毛玻璃定义时的视觉回归、预设外模糊样式漂移、嵌套玻璃叠加与回退遗漏；通过用户确认的统一 88% 预设、唯一材质声明与审计、嵌套菜单保持实色、预设类统一回退（含箭头）、初步对比度/截图记录与用户最终验收控制。可读性最终以用户验收为准，agent/skill 仅初步判断并记录，不反复以保守值覆盖。
- 恢复边界：无数据或存储迁移；回退移除预设类接线与 `:root --glass-*`/预设/回退规则即可恢复旧实色浮层，不影响任何功能与持久化。

### 设计说明

详见 [二级菜单与锚定浮层毛玻璃材质设计](../design/glass-secondary-popups.md)（含用户反馈与权威规则、参考实现/复用清单、唯一预设与令牌、机制图、验证计划与结果）。用户 2026-12-30 确认：现有 skill 增量提炼近期设计规范；二级弹窗/衍生功能菜单在应用内落地毛玻璃并写进 skill，模态弹窗与抽屉保持现状；最终要求面板与批量浮条采用一致的背景样式，并明确可读性最终解释权归用户；96% 验收后提出“可以再透明一些 然后再修补到skills中”并选定全站统一调低至 88%。

### 任务

- T-01：统一单一毛玻璃预设与二级浮层接线
  - AC：AC-01、AC-02、AC-04、AC-05
  - 依赖：无
  - 范围：`apps/web/src/styles.css`（`:root --glass-*` 仅保留 `--glass-bg`、`.glass-panel, .glass-panel-arrow, .glass-dock` 同一材质规则、移除组件类玻璃声明与 `.dev-panel` 模糊）；`AnchoredPopover.tsx`、`RowContextMenu.tsx`、`SplitButton.tsx`、`AppShell.tsx`、`BulkActionBar.tsx` 仅增加预设类名；`bulk-action-bar.test.ts`/`toolbar-more-sheet.test.ts` 类名断言
  - 完成：共享唯一预设与容器预设类生效；全部玻璃表面统一 88%；预设外无非 none `backdrop-filter`；不修改组件逻辑
  - 验证：构建、实际入口计算样式、预设审计与截图
  - 状态：VERIFIED
- T-02：预设统一回退与桌面/窄屏实际入口走查
  - AC：AC-02、AC-03、AC-05、AC-06
  - 依赖：T-01
  - 范围：`@supports not`、`prefers-reduced-transparency: reduce`、`prefers-contrast: more` 回退仅覆盖预设类（含箭头）；实际入口 1280/390 走查与日志
  - 完成：回退实测/规则与预设审计通过，所有浮层打开/关闭/焦点/几何回归通过，模态/底部抽屉/嵌套菜单保持实色
  - 验证：Playwright 实际入口检查、CSSOM、CDP 媒体模拟、截图与控制台/服务端日志
  - 状态：VERIFIED
- T-03：项目文档、skills 真源与交付门禁
  - AC：AC-06
  - 依赖：T-01、T-02
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、相关设计文档与 README/规格索引、本规格/设计说明、SPEC-0058 令牌引用；skills 真源对应规范增量（含可读性最终解释权归用户、88% 统一示例与验收后整体调整规则）
  - 完成：项目文档与实现一致；`pnpm check`、`pnpm build` 通过；实际入口保模式加载最新构建并记录证据；skills 真源更新与校验完成（提交前展示差异待确认）
  - 验证：`pnpm check`、`pnpm build`、实际入口日志、skills 检查脚本
  - 状态：VERIFIED

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户要求与批量浮条统一单一毛玻璃定义；SPEC-0058 经典配方 | `styles.css` `:root --glass-bg`、`.glass-panel, .glass-panel-arrow, .glass-dock` 同一规则；5 处组件预设类接线 | 计算样式断言 + class 断言 + 实际入口截图 | E1（162 项检查 0 失败：顶栏菜单、拆分导出菜单、批量条导出已选 XLSX 下拉菜单、选择范围面板/箭头、显示选项/箭头、条件筛选、工具栏更多/箭头、列头筛选/箭头、行快捷气泡/箭头、右键菜单均挂 `.glass-panel`/`.glass-panel-arrow` 且为 `color(srgb 1 1 1 / 0.88)`、`blur(16px) saturate(1.5)`、1px 中性边、柔影+顶部高光、无背景图；浮条挂 `.glass-dock` 同为 0.88；390 批量操作菜单/箭头同为 0.88 且上方展开；账号页选择范围/显示选项同为 0.88；无独立面板档位） | PASS |
| AC-02 | 用户要求预设统一管理、禁止各二级菜单随意设计模糊样式 | `styles.css` 唯一预设规则与三组预设选择器回退；`.dev-panel` 移除模糊 | CSSOM 预设审计 + CDP 媒体模拟 + 截图 | E1（预设审计：非 none `backdrop-filter` 仅 `.glass-panel, .glass-panel-arrow, .glass-dock` 一条规则，无应用预设外声明，`.dev-panel` 无模糊，DOM 无 Tailwind backdrop 工具类；三组回退选择器只含预设类；模拟 `prefers-reduced-transparency: reduce` 面板与箭头变实色、`backdrop-filter: none`、背景图 none；模拟 `prefers-contrast: more` 实色且边框变化；截图 `selection-scope-reduced-transparency-1280.png`、`selection-scope-contrast-more-1280.png`） | PASS |
| AC-03 | 既有浮层交互与 SPEC-0060 契约 | 无组件逻辑改动；共享预设类与布局类解耦 | 实际入口交互 + 截图 | E1（选择范围打开聚焦首项、Esc 关闭回焦触发按钮；拆分菜单/右键菜单/导出已选菜单 Esc 关闭；390 批量操作菜单 `placement=above`、首项聚焦、Esc 关闭回焦“操作”；所有检查浮层矩形在视口内、`overflowX=0`；162+3 项 0 失败） | PASS |
| AC-04 | 用户“可读性最终解释权归用户”“与批量操作浮条背景样式统一”及验收后“可以再透明一些” | 唯一 `--glass-bg` 88% 中性表面（由 96% 全站统一调低）；菜单文字令牌保持不变；agent 仅初步测量/风险提示 | 计算对比度 + 实际截图 + 用户验收 | E1（`contrast-single88.out`/`contrast.json`：所有表面 `color(srgb 1 1 1 / 0.88)`，选择范围摘要/副文案最差 8.11:1、标签 16.24:1；已实际查看 `export-selected-split-menu-1280.png` 与 `toolbar-more-panel-1280.png`，更多操作、导出菜单与浮条统一为同一毛玻璃、背景文字轻微透出且不重叠干扰，风险已提示一次，2026-12-30 用户验收通过） | PASS（用户验收通过） |
| AC-05 | 用户确认模态弹窗与抽屉保持现状；既有浮条/嵌套菜单边界 | 非目标选择器未改动；浮条与菜单共用同一 88% 定义 | 实际入口计算样式 + 回归 | E1（模态状态判断弹窗 `dialog[open]` 实色无模糊并通过截图确认；移动“更多操作”底部抽屉实色无模糊；列头筛选嵌套 `.filter-export-menu` 实色不透明；浮条 1280/390 仍为 0.88 玻璃；既有测试 0 业务回归，仅更新预设类名断言） | PASS |
| AC-06 | 项目交付门禁 | 测试、构建、实际入口、文档与 skills | `pnpm check`、`pnpm build`、实际入口检查与日志、文档/skills 校验 | E1（`pnpm check` 退出码 0：typecheck 全通过；Biome 466 文件 0 error/283 既有 warning/2 infos；shared/server/desktop/web/ops/windows/electron 全通过；完整 `pnpm build` 退出码 0，Web 首屏预算通过：`assets/index-Ckru4OGg.js` 373.95 kB / 114.98 kB gzip、CSS `assets/index-DDtqnEya.css`）；E2（`running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 17792，实际入口构建 `my9newev-u2zvqarr` 与 CSS `assets/index-DDtqnEya.css` 含唯一 `.glass-panel, .glass-panel-arrow, .glass-dock` 规则/`--glass-bg` 88%、无 `--glass-panel-bg`；重启后 PID 17792 服务端日志无 error/4xx/5xx/API 错误；console/page/badResponses=0）；文档同步并更新 skills 88% 规范与验收后统一调整规则（用户验收通过后提交） | PASS |

### 验证记录

- 自动化（E1）：制作过程依次经历 50% → 85% → 96% → 统一 35%（用户反馈仍不统一）→ 全部玻璃表面统一 96% 并验收通过 → 验收后按用户要求再透明一些统一调低至 88% 多轮反馈；所有轮次均运行门禁，最终 `pnpm check` 退出码 0（typecheck；Biome 466 文件 0 error、283 既有 warning、2 infos；shared/server/desktop/web/ops/windows/electron 全部通过）。首轮曾修正旧 class 字符串测试断言、并偶发既有 provider 请求间隔时序抖动（`hostinger-provider.test.ts` 31ms < 32ms，与样式/类名改动无关），其后均通过；最终完整 `pnpm build` 退出码 0，Web 首屏预算通过（`assets/index-Ckru4OGg.js` 373.95 kB minified / 114.98 kB gzip，CSS `assets/index-DDtqnEya.css`），shared/server/desktop/web 构建完成。日志见仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-popup-glass-evidence-88/pnpm-check-preset8.log`、`pnpm-build-preset5.log`。
- 实际入口（E2）：完整 `pnpm build` 后 `buildChanged=true`，执行 `node scripts/ops.mjs stop` 停止旧实例（PID 41336），并用隐藏 VBS 启动器执行 `node scripts/ops.mjs start --lan --port 8765` 保持原模式重启（父进程 ops、服务进程 PID 17792 `MainWindowHandle=0`）；独立调用复核 `http://127.0.0.1:8765/` 仍为 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`，`node scripts/ops.mjs status --json` 返回 `running=true`/`status=ok`/`database=ok`/`buildChanged=false`，健康接口 200，实际入口 `meta web-build-id=my9newev-u2zvqarr` 且 CSS `assets/index-DDtqnEya.css` 含 `--glass-bg` 88% 与唯一 `.glass-panel, .glass-panel-arrow, .glass-dock` 规则、无 `--glass-panel-bg`，JS `assets/index-Ckru4OGg.js`。重启后 PID 17792 日志无 error/4xx/5xx 与 API 错误。
- 实际入口走查（E3）：重启加载最终构建 `my9newev-u2zvqarr` 后复跑 `verify_popup_glass.py` 162 项检查 0 失败（`verify-popup-single88.log`、`results.json`）、`verify_extra.py` 3 项 0 失败；浏览器控制台错误 0、页面异常 0、≥400 响应 0。覆盖 1280 下顶栏管理员菜单、拆分导出菜单、批量条导出已选 XLSX 下拉菜单、选择范围菜单及箭头、显示选项及箭头、条件筛选面板、工具栏“更多操作”及箭头、列头筛选及箭头、嵌套导出菜单（保持实色）、行快捷操作气泡及箭头、右键菜单、模态弹窗（保持实色）、批量条；390 下浮条 88% 与上方批量操作菜单/箭头 88%、`placement=above`、首项聚焦与 Esc 回焦；账号页选择范围/显示选项；390 移动“更多操作”底部抽屉保持实色。所有检查浮层在视口内、页面横向溢出 0。
- 预设统一审计（E4）：CSSOM 遍历所有样式表，非 none `backdrop-filter` 仅存在于一条规则 `.glass-panel, .glass-panel-arrow, .glass-dock`；应用预设外无非 none 声明（Tailwind 生成的 `.backdrop-filter` 工具类未在 DOM 使用，DOM 使用计数 0）；`.dev-panel` 无模糊；三组回退仅含预设类。`styles.css` 无 `--glass-panel-bg` 或 `--dock-*` 玻璃别名，组件布局类与组件 TSX 无玻璃材质声明；全部玻璃表面统一 88%，无分档。
- 初步可读性测量与用户裁决（E5）：`contrast-single88.out`/`contrast.json` 记录面板与浮条同为 `color(srgb 1 1 1 / 0.88)`；选择范围摘要/副文案最差 8.11:1（对 primary-soft 复合承载面）、标签 16.24:1；`extra_results.json` 验证账号页选择范围/显示选项同样挂 `.glass-panel` 为 0.88 且移动“更多操作”底部抽屉保持实色。已实际查看最终 `export-selected-split-menu-1280.png`、`toolbar-more-panel-1280.png` 与 `bulk-bar-1280.png`：更多操作、导出菜单与批量浮条统一为同一高不透明中性毛玻璃、边缘与模糊观感一致，背景文字/徽标轻微透出且不重叠干扰；初步测量与风险已记录并提示一次，用户明确“可读性最终解释权归用户，skills 和 agent 只是初步判断”；2026-12-30 用户验收通过。
- 证据目录（仓库外）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-popup-glass-evidence-88/`（`verify_popup_glass.py`、`verify_extra.py`、`measure_contrast.py`、`results.json`、`extra_results.json`、`contrast-single88.out`/`contrast.json`、`verify-popup-single88.log`、`pnpm-check-preset8.log`、`pnpm-build-preset5.log` 与全部截图；上一轮 96% 证据保留在 `dd-popup-glass-evidence/`）。未运行项与边界：无 `backdrop-filter` 通过 CSSOM 规则检查验证，未在真实不支持该属性的旧浏览器中实测；Firefox/Safari 与真实触屏/读屏设备未实测；未执行破坏性同步/删除动作（本轮仅只读打开/关闭浮层）；未在 320 重新跑本轮菜单几何（沿用既有宽度夹取与 SPEC-0060 320 验证；材质与预设类不改变布局）。

### 规格变更记录

- 2026-12-30：新建 SPEC-0061。用户提出二级弹窗（主要是衍生功能菜单）也可引入毛玻璃而不只是浮条；经确认落点：现有 skill 增量提炼、在 domain-dashboard 应用内落地并把规则写进 skill，模态弹窗与抽屉保持现状。
- 2026-12-30：首轮实现（`surface` 50%、共享 `--glass-*` 令牌）、自动化门禁与实际入口自验完成，RTM 全部 PASS，状态改为 Implemented（待用户验收）。
- 2026-12-30：用户验收通过，状态改为 Implemented（已验收）；提交并推送 `8a3b86a`。
- 2026-12-30（可读性与统一预设修正）：用户反馈“导出已选xlsx的二级菜单透明度太高影响可读性了.毛玻璃的使用前提是可读性”，并要求“毛玻璃规范也要统一管理(使用预设的基础样式,哪怕有预设几套样式),不要不同的二级菜单随意设计一个模糊样式”。二级菜单/锚定浮层先改为 85% 中性表面；共享预设收口为 `.glass-panel`/`.glass-panel-arrow`/`.glass-dock`，组件只挂预设类；三组回退只针对预设；移除 `.dev-panel` 游离模糊与 `--dock-*` 玻璃别名；更新测试类名断言、文档与 skills 真源（skills 首轮提交并推送 `dcaa7d3`）。
- 2026-12-30（第二阶段反馈）：用户指出不同面板观感不一致、菜单仍太透明，要求简化为一个毛玻璃定义；中间版本将面板统一为 96% 中性表面。
- 2026-12-30（最终统一与权威规则）：用户提出与批量操作浮条背景采用一致样式，并明确“可读性最终解释权归用户.skills和agent只是初步判断.否则达不到效果反复调整保守值浪费大量时间,这是不可接受的权威解释问题”。取消 `--glass-panel-bg` 与独立面板档位；先统一到 35% 浮条档位后用户仍反馈“依然没有统一”，最终将全部玻璃表面（含批量浮条、二级菜单/浮层及箭头）统一为唯一 `--glass-bg` 96% 中性表面定义，不再保留任何分档；skills 同步补充权威规则与统一预设说明（本轮 skills 改动待用户确认后提交）；重新执行 `pnpm check`/`pnpm build`、保模式隐藏重启、实际入口与预设审计复验均通过，2026-12-30 用户验收通过，状态改为 Implemented（已验收）。
- 2026-12-30（验收后统一微调透明度与 skills 修补）：用户验收 96% 后提出“可以再透明一些 然后再修补到skills中”，选定 88%；在唯一 `--glass-bg` 上整体调低全部玻璃表面同一 alpha 为 88%，不恢复分档；重新执行 `pnpm check`/`pnpm build`、保模式隐藏重启、实际入口与预设审计复验均通过；同步文档与 skills 规范（88% 统一示例、验收后统一整体调整规则）；重新构建、保模式隐藏重启与复验通过；2026-12-30 用户验收通过，状态改为 Implemented（已验收）。
