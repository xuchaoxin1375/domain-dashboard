# 二级菜单与锚定浮层毛玻璃材质设计

- 状态：Implemented（2026-12-30 用户确认将经典毛玻璃从批量浮条扩展到非模态二级弹窗/衍生功能菜单；实现、自动化与实际入口自验完成，用户验收通过）
- 日期：2026-12-30
- 关联：[SPEC-0061](../specs/0061-secondary-popup-glass.md)、[表格列宽自适应与批量操作浮条主题材质设计](table-column-fit-bulk-dock.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 批量操作浮条已在 SPEC-0058 中复用参考稿经典四层毛玻璃（`surface` 35% 中性半透明底 + `blur(16px) saturate(150%)` + 1px 中性细边 + 单层柔影与顶部内高光），但同页的二级菜单与锚定浮层仍使用不透明 `--c-surface` 与 `--elev-2`/`--elev-3` 阴影，视觉语言与浮条割裂。
- 这些浮层包括批量操作菜单、选择范围菜单、行右键菜单、行快捷操作气泡、拆分按钮菜单、工具栏“更多操作”气泡、显示选项/条件筛选/列头筛选气泡及顶栏管理员菜单；它们与浮条同属浮在页面内容之上的短时功能层。
- 用户明确要求：二级弹窗（主要是衍生功能菜单）也可以引入毛玻璃效果，而不仅仅是浮条本身。模态弹窗和抽屉承载更密集的正文与表单，继续使用不透明主题表面，不纳入本次材质扩展。

## 目标与用户结果

- 非模态二级菜单与锚定浮层统一复用经典毛玻璃材质：单一中性半透明主题表面、`blur(16px) saturate(150%)`、1px 中性细边、单层柔影与 `inset` 顶部高光，`background-image: none`，无渐变/颗粒/装饰伪元素。
- 文字与控件对比度保持可读：浮条继续使用 35% 中性表面；文字更密的二级菜单/浮层使用 50% 中性表面，同一配方仅调整通光不透明度，不掺主题色或灰色 tint。
- 无 `backdrop-filter`、`prefers-reduced-transparency: reduce` 或 `prefers-contrast: more` 时，所有玻璃浮层（含箭头）回退不透明主题实色并移除模糊/背景图；高对比下加强边框。
- 不改变任何浮层的定位、翻转、夹取、层级、关闭与焦点行为，也不改变 DOM 结构、动作集合、禁用原因或选择语义。

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`styles.css`](../../apps/web/src/styles.css) 中已验证的 `.bulk-bar` 经典四层毛玻璃（SPEC-0058/0059/0060）；[`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx) 与 [`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts) 共享外壳 |
| 复用原语 | `:root` 的 `--glass-bg`/`--glass-panel-bg`/`--glass-solid-bg`/`--glass-border`/`--glass-solid-border`/`--glass-shadow`/`--glass-solid-shadow`/`--glass-backdrop`；`.popover-panel`/`.popover-arrow`、`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel`；语义令牌 `--c-surface`、`--c-text`、`--c-text-2`、`--c-text-3`；既有浮层定位、动画、焦点与关闭逻辑不变 |
| 新增共享层 | 仅新增 `:root` 共享毛玻璃令牌，浮条 `--dock-*` 改为别名指向同一组令牌（计算值不变）；不新增组件、不新增私有菜单/表格样式 |
| 与参考实现的差异 | 浮条保持 `surface` 35% 通光；二级菜单/锚定浮层使用 50% 通光以承载更密的说明与禁用原因；统一回退选择器扩展到 `.popover-panel`/`.popover-arrow`/`.row-context-menu`/`.split-btn-menu`/`.row-menu-panel`；模态弹窗、抽屉、底部抽屉、面板内嵌套菜单与 Toast 保持原实色与令牌 |

## 材质与令牌

- `:root` 共享令牌：
  - `--glass-bg: color-mix(in srgb, var(--c-surface) 35%, transparent)`（浮条）
  - `--glass-panel-bg: color-mix(in srgb, var(--c-surface) 50%, transparent)`（二级菜单/锚定浮层）
  - `--glass-solid-bg: var(--c-surface)`；`--glass-border`/`--glass-solid-border: color-mix(in srgb, var(--c-text) 14%, transparent)`
  - `--glass-shadow: 0 8px 32px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.3)`；`--glass-solid-shadow: 0 8px 24px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.3)`
  - `--glass-backdrop: blur(16px) saturate(150%)`
- 容器样式：
  - `.popover-panel` 与 `.popover-arrow`：批量操作菜单、选择范围菜单、行快捷操作气泡、`ActionLimitButton` 原因气泡、工具栏“更多操作”气泡、显示选项、条件筛选、列头筛选气泡；箭头与面板同底色/同边框并共用毛玻璃模糊，保证箭头与面板衔接一致。
  - `.row-context-menu`（右键菜单）、`.split-btn-menu`（拆分按钮菜单）、`.row-menu-panel`（顶栏管理员菜单）直接应用同一四层结构。
- 材质规则：中性半透明底不掺 `--c-primary`/`--c-primary-soft`/`--c-accent` 或灰色 tint；边框/阴影全部中性；不添加渐变、颗粒、伪元素、多层阴影或彩色内阴影；不透出颜色的来源只来自背后真实内容；文字颜色、悬停/聚焦/禁用态与选择态令牌不变。
- `.bulk-bar` 的 `--dock-bg` 等令牌改为引用 `:root` 共享令牌，计算结果仍为 35% 白色中性半透明底，保持 SPEC-0058/0060 验收外观与对比度。

## 回退与边界

- `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))`、`@media (prefers-reduced-transparency: reduce)` 与 `@media (prefers-contrast: more)` 统一切换 `.bulk-bar`、`.popover-panel`、`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel` 为不透明 `--glass-solid-bg`、移除背景图与模糊、使用实色边框与阴影；`.popover-arrow` 同步回退实色底与边框；高对比下边框改为 `--c-text-2`。
- 不纳入本次扩展：模态 `Dialog`（含状态判断标准、批量变更名称服务器、账号配置等）、`DomainDrawer`、`CardDetailPanel` 等抽屉、`FilterBottomSheet`/`.filter-sheet` 底部抽屉、`FilterExportMenu`/`FilterHelpPopover` 等面板内嵌套菜单、Toast。嵌套菜单保持不透明表面，避免玻璃套玻璃造成可读性下降与额外背景采样成本。
- 行为不变量：浮层定位/翻转/水平夹取、portal、层次（抽屉避让）、`role`/可访问名称、点外/Esc/失焦/回焦、禁用项可聚焦与原因、跨断点关闭、390 紧凑菜单在浮条上方展开、清除选择/弹窗交接等均保持不变；本轮不修改任何 TS/TSX 组件逻辑。

## 机制图

```mermaid
flowchart TD
  A["打开非模态二级浮层或菜单"] --> B["共享容器类：popover-panel / row-context-menu / split-btn-menu / row-menu-panel"]
  B --> C["读取 :root 共享毛玻璃令牌"]
  C --> D{"支持 backdrop-filter 且未启用减少透明或增强对比？"}
  D -->|"是"| E["中性半透明表面 + blur(16px) saturate(150%) + 1px 中性边 + 柔影与顶部高光"]
  D -->|"否"| F["回退不透明 surface：无模糊与背景图，保留边框/阴影，高对比加强边框"]
  E --> G["验证真实背景模糊、文字/控件对比度与浮层几何"]
  F --> G
```

## 验证计划与结果

- 自动化：`pnpm check`（typecheck、Biome、shared/server/desktop/web/ops/windows/electron 测试）、`pnpm build`（含首屏预算）；本轮只改 CSS，无组件逻辑改动，无需新增或修改业务单测。
- 实际入口 `http://127.0.0.1:8765/`：保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password` 并在同步任务完成后保模式重启，最终 `buildChanged=false`，加载构建 `my9kz5z8-yyp3u6j6`（CSS `assets/index-DxUbfYk0.css`）。
- 走查范围：1280 桌面覆盖顶栏菜单、拆分导出菜单、选择范围菜单、显示选项、条件筛选、工具栏“更多操作”、列头筛选与嵌套导出菜单、行快捷操作气泡、行右键菜单、模态弹窗、批量条；390 覆盖紧凑批量条与上方操作菜单；账号页覆盖选择范围/显示选项；移动“更多操作”底部抽屉确认保持实色。
- 回退：CSSOM 确认 `@supports not`、`prefers-reduced-transparency`、`prefers-contrast` 三组规则均包含全部毛玻璃容器与 `.popover-arrow`；CDP 模拟 `prefers-reduced-transparency: reduce` 与 `prefers-contrast: more` 实测面板/箭头回退实色、模糊移除、高对比边框加强。
- 对比度：选择范围摘要/副文案对常见承载面（页面底、白底、主色浅底）最差 7.70:1，菜单标签 15.42:1；显示选项标签 7.70:1；右键菜单目标行 7.70:1、动作标签 15.42:1，正文与控件均 ≥4.5:1；实际查看截图确认表格行在浮层后经过时呈现柔和模糊且文字清晰。
- 验证记录与截图（仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-popup-glass-evidence/`）：`results.json`（131 项检查 0 失败）、`extra_results.json`（3 项 0 失败）、`contrast.json`、`pnpm-check.log`、`pnpm-build.log` 及 `*-1280.png`/`*-390.png` 截图；浏览器控制台错误 0、页面异常 0、≥400 响应 0；服务端 `data/server-live-20261230-popup-glass.out.log` 无 error/4xx/5xx，err 日志仅 ops 启动提示。
