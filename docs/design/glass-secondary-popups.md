# 二级菜单与锚定浮层毛玻璃材质设计

- 状态：Implemented（2026-12-30 经典毛玻璃验收通过；2027-01-01 按用户选择改为唯一 Glassmorphism 玻璃拟态共享预设并修复嵌套菜单模糊，2027-01-01 用户验收通过）
- 日期：2026-12-30（2026-12-31 尝试 50% 中性档；2027-01-01 Glassmorphism 调整）
- 关联：[SPEC-0061](../specs/0061-secondary-popup-glass.md)、[表格列宽自适应与批量操作浮条主题材质设计](table-column-fit-bulk-dock.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 批量操作浮条已在 SPEC-0058 中复用参考稿经典四层毛玻璃；随后二级菜单与锚定浮层扩展为共享预设，并经多轮反馈收口为全站唯一毛玻璃定义（35% → 50% → 85% → 96% → 88% 统一档），禁止不同二级菜单各自设计模糊样式。
- 2026-12-31 用户反馈 88% 版本“接近实色”，按 `frontend-design/references/glass-materials.md` 的统一预设整体调整规则先调到 50% 中性 `surface` + `blur(24px) saturate(180%)`。
- 随后用户以域名列表页为例反馈部分二级菜单透明度与批量浮条明显不一致，希望参考 skill 原型的毛玻璃方案，并明确当前方案仍接近实色。实测定位到：
  - **确定性缺陷**：批量条内“导出已选 XLSX”拆分菜单嵌在 `.bulk-bar`（自身带 `backdrop-filter`）内部，形成玻璃套玻璃；Chromium 下嵌套 `backdrop-filter` 无法对页面内容取样，菜单模糊失效，背后日期与 `OpenProvider` 文字清晰透出。
  - **既有实色边界**：列头筛选内的导出子菜单与操作说明气泡未挂玻璃预设，与浮条外观割裂。
  - **中性白底物理限制**：白/浅灰页面上的中性白玻璃即使降低 alpha 仍显得接近实色。
- 用户要求移除 skill 中“第一个原型”`glass-material-menu-compare`（88% 白色经典毛玻璃，不符合），并在 skill 保留的 `blur-material-showcase` 中选定 **Glassmorphism 玻璃拟态**默认方案作为统一材质；skill 仓库已同步移除旧原型并推送（`70e409a`）。

## 目标与用户结果

- **唯一玻璃拟态定义（全部玻璃表面一致）**：批量浮条、全部非模态二级菜单/锚定浮层及箭头共用同一共享预设，参照 `frontend-design` 的 `blur-material-showcase` 原型 Glassmorphism 默认参数：
  - 透明底色 + 58%→36%→24% 主题 `surface` 渐变填充（`--glass-bg-gradient`）；
  - 顶部径向高光 `radial-gradient(70% 50% at 12% 0%, rgba(255,255,255,0.55) 0%, transparent 70%)` 与底部白色高光 `linear-gradient(180deg, transparent 62%, rgba(255,255,255,0.224) 100%)`（`--glass-highlight`）；
  - `-webkit-backdrop-filter` / `backdrop-filter: blur(16px) saturate(160%)`；
  - 1px 白色亮边 `rgba(255,255,255,0.533)`（箭头仅上/左边框）；
  - 双层柔影 `0 26px 52px -24px rgba(5,10,20,0.55), 0 3px 10px rgba(5,10,20,0.18)`；
  - 无颗粒、无主题色 tint；深色主题使用同一预设从深色 `--c-surface` 派生渐变，并降低白色高光/亮边、提高黑色阴影；文字继续使用主题 `--c-text`/`--c-text-2`/`--c-text-3` 令牌。
- **共享预设统一管理**：`apps/web/src/styles.css` 集中定义 `:root --glass-*` 令牌与 `.glass-panel, .glass-panel-arrow, .glass-dock` 预设；组件只挂预设类，不在业务菜单/浮条类中声明玻璃背景、边框、阴影或 `backdrop-filter`。
- **嵌套玻璃模糊失效修复**：`SplitButton` 菜单改为 portal 到 `document.body` 并以视口 `fixed` 坐标锚定/夹取/上下翻转（保留键盘、Esc 回焦、点外与失焦关闭）；`FilterExportMenu` 与 `FilterHelpPopover` 桌面端同样 portal 到 `document.body` 挂 `.glass-panel` 并按触发按钮固定定位（窄屏仍在 `FilterBottomSheet` 内保持原位），所有非箭头玻璃表面不再位于带 `backdrop-filter` 的祖先内。
- **统一回退**：无 `backdrop-filter`、`prefers-reduced-transparency: reduce` 或 `prefers-contrast: more` 时，由共享预设类统一回退不透明 `--glass-solid-bg`、`background-image: none`、移除模糊，边框切回中性 `--glass-solid-border`（高对比使用 `--c-text-2`），保留实色阴影。
- **可读性最终以用户验收为准**：Glassmorphism 属带渐变/高光的玻璃拟态，skill 提示不适用于密集数据；本面板文字密集区由用户明确选择该方案。agent 仅做初步对比度（按渐变最低 24% 白色填充叠载体估算：摘要/副文案最差 7.43:1、主标签 14.87:1）与真实截图检查并提示风险一次，不反复用保守值覆盖用户决定。
- 不改变任何浮层的定位、翻转、夹取、层级、关闭与焦点语义，也不改变动作集合、禁用原因或选择语义；模态弹窗、抽屉、底部抽屉与 Toast 保持实色。

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | skill `frontend-design` 的 `blur-material-showcase` 原型 Glassmorphism 默认参数（blur 16px / saturate 160% / fill 58% / edge 80 / tint #ffffff）；[`styles.css`](../../apps/web/src/styles.css) 共享预设；[`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx)、[`SplitButton.tsx`](../../apps/web/src/components/SplitButton.tsx)、[`FilterExportMenu.tsx`](../../apps/web/src/components/table/FilterExportMenu.tsx)、[`FilterHelpPopover.tsx`](../../apps/web/src/components/table/FilterHelpPopover.tsx) |
| 复用原语 | `:root` 的 `--glass-bg`、`--glass-bg-gradient`、`--glass-highlight`、`--glass-solid-bg`、`--glass-border`/`--glass-solid-border`、`--glass-shadow`/`--glass-solid-shadow`、`--glass-backdrop`；共享预设 `.glass-panel`/`.glass-panel-arrow`/`.glass-dock`；语义令牌 `--c-surface`、`--c-text`、`--c-text-2`、`--c-text-3`；既有浮层定位、动画、焦点与关闭逻辑不变 |
| 新增共享层 | `styles.css` 的共享预设基础样式完全接管玻璃材质；`SplitButton` 改为 portal 到 `body` 并使用固定定位/滚动重算，`FilterExportMenu`/`FilterHelpPopover` 增加可选 `portal`/`anchorRef` props；不新增业务组件 |
| 与参考实现的差异 | 配色由 `--c-surface`/主题令牌派生（浅色白渐变、深色深灰渐变 + 低白色高光/亮边），不掺主题色或灰色 tint；保留 1px 白色亮边 + 双层柔影，无颗粒；组件布局类只负责定位/尺寸/圆角/动画/文字与交互样式 |

## 材质、令牌与预设

- `:root` 共享令牌（浅色；深色在 `:root[data-theme="dark"]` 成对覆盖 `--glass-highlight`/`--glass-border`/`--glass-shadow`）：
  - `--glass-bg: color-mix(in srgb, var(--c-surface) 58%, transparent)`
  - `--glass-bg-gradient: linear-gradient(150deg, color-mix(in srgb, var(--c-surface) 58%, transparent) 0%, color-mix(in srgb, var(--c-surface) 36%, transparent) 52%, color-mix(in srgb, var(--c-surface) 24%, transparent) 100%)`
  - `--glass-highlight: radial-gradient(70% 50% at 12% 0%, rgba(255, 255, 255, 0.55) 0%, transparent 70%), linear-gradient(180deg, transparent 62%, rgba(255, 255, 255, 0.224) 100%)`（深色 0.2 / 0.09）
  - `--glass-border: rgba(255, 255, 255, 0.533)`（深色 `rgba(255, 255, 255, 0.18)`）；`--glass-solid-border: color-mix(in srgb, var(--c-text) 14%, transparent)`
  - `--glass-shadow: 0 26px 52px -24px rgba(5, 10, 20, 0.55), 0 3px 10px rgba(5, 10, 20, 0.18)`（深色改为黑 0.7 / 0.35）；`--glass-solid-shadow: 0 8px 24px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.3)`
  - `--glass-backdrop: blur(16px) saturate(160%)`
- 预设基础样式（唯一材质声明位置）：
  - `.glass-panel, .glass-panel-arrow, .glass-dock`：`background-color: transparent; background-image: var(--glass-highlight), var(--glass-bg-gradient);` 与共享 `-webkit-backdrop-filter`/`backdrop-filter`。
  - `.glass-panel, .glass-dock`：追加 `border: 1px solid var(--glass-border)` 与 `box-shadow: var(--glass-shadow)`。
  - `.glass-panel-arrow`：仅声明上/左边框方向，底色、模糊与描边颜色来自同一定义。
- 组件挂载（只组合预设，不自写材质）：
  - `AnchoredPopover` 面板 `popover-panel glass-panel`、箭头 `popover-arrow glass-panel-arrow`；覆盖批量操作菜单、选择范围菜单、行快捷操作气泡、`ActionLimitButton` 原因气泡、工具栏“更多操作”气泡、显示选项、条件筛选、列头筛选等。
  - `RowContextMenu` 挂 `row-context-menu glass-panel`（`createPortal` 到 `body`）；`SplitButton` 挂 `split-btn-menu glass-panel` 并经 `createPortal` 到 `body`、固定定位；`AppShell` 顶栏管理员菜单挂 `row-menu-panel glass-panel`。
  - `BulkActionBar` 的 `.bulk-bar` 挂 `bulk-bar glass-dock`。
  - `FilterExportMenu` / `FilterHelpPopover` 挂 `filter-export-menu glass-panel` / `filter-help-pop glass-panel`；桌面端 `portal` 到 `body` 避免继承 `.popover-panel.glass-panel` 的嵌套背景根，窄屏（`FilterBottomSheet` 内）保留原位。
  - `.popover-panel`、`.popover-arrow`、`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel`、`.bulk-bar` 布局类只保留定位/宽高/内边距/圆角/动画/文字与交互样式，不再出现玻璃背景/边框/阴影/`backdrop-filter` 声明。
- 可读性与用户验收规则：
  - 可读性的最终解释权与验收决定归用户；agent/skills 仅做初步对比度测量、真实截图检查与风险提示并记录一次。
  - 文字颜色、悬停/聚焦/禁用态与选择态令牌不变；不靠整体 `opacity` 压低禁用项。
  - Glassmorphism 高光为背景层（位于内容下方），不遮挡文字；不使用颗粒。
- 统一回退：三组规则仅针对预设类，切换 `.glass-panel`/`.glass-dock` 为不透明 `--glass-solid-bg`、`background-image: none`、移除模糊、实色边框与 `--glass-solid-shadow`；`.glass-panel-arrow` 同步移除背景图并回退实色底/边框；高对比下边框改为 `--c-text-2`。

## 回退与边界

- 预设外 `backdrop-filter` 清零：`styles.css` 中仅共享预设类与三组回退（`none`）出现 `backdrop-filter`；`.dev-panel` 无模糊；DOM 不使用 Tailwind backdrop 工具类。
- 不改变模态 `Dialog`（状态判断标准、批量变更名称服务器、账号配置等）、`DomainDrawer`、`CardDetailPanel` 抽屉、`FilterBottomSheet`/`.filter-sheet` 底部抽屉与 Toast 的实色表面与令牌；这些区域不属于非模态玻璃功能层。
- 行为不变量：浮层定位/翻转/水平夹取/视口夹取、portal、层次、`role`/可访问名称、点外/Esc/失焦/回焦、禁用项可聚焦与原因、跨断点关闭、390 紧凑菜单在浮条上方展开、清除选择/弹窗交接等保持不变；`SplitButton` 与筛选内层菜单改为 portal 后仍保留原有键盘、焦点与关闭行为。

## 机制图

```mermaid
flowchart TD
  A["打开批量浮条/二级菜单/锚定浮层"] --> B["组件只挂共享预设类：glass-panel / glass-panel-arrow / glass-dock"]
  B --> C["读取 :root 共享 --glass-*（Glassmorphism 透明底 + 58%/36%/24% 主题表面渐变 + 高光/亮边/双层柔影）"]
  C --> D{"支持 backdrop-filter 且未启用减少透明或增强对比？"}
  D -->|"是"| E["预设统一输出同一玻璃拟态：渐变 + 顶部/底部高光 + blur(16px) saturate(160%) + 1px 亮边 + 双层柔影"]
  D -->|"否"| F["预设统一回退不透明 surface：无背景图与模糊，保留实色边框/阴影，高对比加强边框"]
  E --> G["验证无嵌套 backdrop-filter 祖先、几何与回退，并记录初步对比度/截图"]
  F --> G
  G --> H{"用户验收判断可读性与视觉效果"}
  H -->|"需调整"| I["按用户指定方向在唯一共享预设整体调整并记录"]
  H -->|"通过"| J["完成"]
  I --> J
```

## 验证计划与结果

- 自动化：`pnpm check`（typecheck、Biome、shared/server/desktop/web/ops/windows/electron 测试）与 `pnpm build`（含首屏预算检查）均退出码 0；最终 Biome 487 文件 0 error、300 既有 warning、2 infos。最终 Web 构建 CSS `assets/index-C6ZB48Ng.css`、JS `assets/index-BjNf-_hJ.js`（395.37 kB minified / 121.88 kB gzip，预算通过）。
- 实际入口 `http://127.0.0.1:8765/`：完整 `pnpm build` 后因 `buildChanged=true`，按原模式 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password` 停止旧实例，通过 CIM `Win32_ProcessStartup.ShowWindow=0` + `hidden-spawn.mjs`（`windowsHide: true`）隐藏启动（服务 PID 47628、`MainWindowHandle=0`、父进程为隐藏包装器 node、无 cmd/wscript）；独立调用复核 `running=true`/`status=ok`/`database=ok`/`buildChanged=false`、构建 `mybr2ioc-r1ivn5gv`、健康接口 200，日志无 error/4xx/5xx。
- 2027-01-01 实测与截图（仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-glassmorphism-evidence/`）：`verify_popup_glass.py` 199 项检查 0 失败（`verify-glassmorphism.log`、`results.json`）、`verify_extra.py` 3 项 0 失败（`verify-extra.log`、`extra_results.json`）；所有玻璃表面（顶栏管理员菜单、顶部/批量条拆分导出菜单、选择范围菜单/箭头、显示选项/箭头、条件筛选、工具栏更多/箭头、列头筛选/箭头、列头筛选内导出菜单与操作说明气泡、行快捷气泡/箭头、右键菜单、批量浮条与 390 批量操作菜单/箭头、账号页选择范围/显示选项）计算为透明底色 + 三层 Glassmorphism 渐变/高光、`blur(16px) saturate(1.6)`、1px 白色亮边、双层柔影；全部非箭头玻璃表面 `bfAncestor=null`（无嵌套 backdrop-filter 祖先）；`SplitButton`、`.filter-export-menu`、`.filter-help-pop` 桌面父节点为 `BODY`；模拟减少透明/高对比回退实色并移除背景图/模糊，模态弹窗、移动底部抽屉保持实色；深色主题渐变使用深色表面（0.09/0.098/0.113）且亮边降为 0.18；console/page/badResponses 均为 0。
- 初步可读性与风险提示：`contrast.out`/`contrast.json` 以渐变最低 24% 白色叠最常见载体（含 `primary-soft`）估算，选择范围摘要/副文案与显示面板标签/右键菜单目标最差 7.43:1、主标签 14.87:1（均 ≥4.5:1）；已实际查看 `selection-scope-1280.png`、`bulk-split-1280.png`、`toolbar-more-1280.png`、`bulk-bar-1280.png`、`column-filter-export-1280.png`、`column-filter-help-1280.png`、`row-context-1280.png` 与 `dark-toolbar-more-1280.png`，各二级菜单与批量浮条统一为同一玻璃拟态渐变/高光/阴影，背景文字在菜单后方模糊且不重叠；Glassmorphism 用于密集文字面板的透出风险已提示一次，可读性最终以用户验收为准。
- 上一轮验证证据（88% 已验收档）保留在仓库外 `dd-popup-glass-evidence-88/`；2026-12-31 50% 尝试证据保留在 `dd-popup-glass-evidence-50/`。

## 规格变更记录

- 2026-12-30：经典毛玻璃从批量浮条扩展到非模态二级菜单/锚定浮层并收口为共享唯一预设；经 50% → 85% → 96% → 88% 多轮反馈后，2026-12-30 88% 统一档验收通过。
- 2026-12-31（尝试 50% 中性档）：用户反馈 88% 接近实色，整体调整 `--glass-bg` 50% + `blur(24px) saturate(180%)`；实测发现批量条导出下拉嵌在 `.bulk-bar` 内嵌套 `backdrop-filter` 失效、列头筛选内导出/说明菜单仍为实色。
- 2027-01-01（Glassmorphism 定稿方向）：用户指出部分二级菜单与浮条不一致且当前仍接近实色，要求参考 skill 原型；先移除 skill 中不符合的第一个原型 `glass-material-menu-compare`（skills 提交 `70e409a` 已推送），随后选定保留原型 `blur-material-showcase` 的 Glassmorphism 方案；项目改为唯一 Glassmorphism 共享预设（58%→36%→24% 主题表面渐变 + 顶部/底部高光 + `blur(16px) saturate(160%)` + 1px 白色亮边 + 双层柔影，无颗粒），`SplitButton`/`FilterExportMenu`/`FilterHelpPopover` 桌面 portal 修复嵌套模糊，深色主题成对适配；已完成 `pnpm check`/`pnpm build`、保模式隐藏重启、199+3 项实际入口复验与初步对比度测量，2027-01-01 用户验收通过，状态更新为 Implemented（已验收）。
