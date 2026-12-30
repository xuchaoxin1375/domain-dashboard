# 二级菜单与锚定浮层毛玻璃材质设计

- 状态：Implemented（2026-12-30 用户验收通过；全部玻璃表面统一由 96% 调低为唯一 88% 毛玻璃定义）
- 日期：2026-12-30
- 关联：[SPEC-0061](../specs/0061-secondary-popup-glass.md)、[表格列宽自适应与批量操作浮条主题材质设计](table-column-fit-bulk-dock.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- 批量操作浮条已在 SPEC-0058 中复用参考稿经典四层毛玻璃（当时为 `surface` 35% 中性半透明底 + `blur(16px) saturate(150%)` + 1px 中性细边 + 单层柔影与顶部内高光），同页二级菜单与锚定浮层仍使用不透明 `--c-surface` 与 `--elev-2`/`--elev-3` 阴影，视觉语言割裂。
- 这些浮层包括批量操作菜单、选择范围菜单、行右键菜单、行快捷操作气泡、拆分按钮菜单、工具栏“更多操作”气泡、显示选项/条件筛选/列头筛选气泡及顶栏管理员菜单；它们与浮条同属浮在页面内容之上的短时功能层。
- 首轮扩展把二级菜单/锚定浮层设为 `surface` 50% 中性表面并已验收（提交 `8a3b86a`）；用户使用“导出已选 XLSX”菜单后反馈透明度太高影响可读性，并要求毛玻璃规范统一管理、使用预设基础样式，不允许不同二级菜单各自设计模糊样式。
- 随后用户依次反馈：85% 时不同面板观感不一致、“导出已选 XLSX”菜单仍太透明，要求简化为**一个毛玻璃定义**；中间版本曾统一为 96% 面板但保留 35% 浮条独立档位，用户指出“和批量操作的浮条背景采用一致的样式如何?”、“依然没有统一”，并明确：**可读性最终解释权归用户，skills 和 agent 只是初步判断，否则反复调整保守值浪费时间**。
- 最终按用户要求取消所有分档：批量浮条、全部非模态二级菜单/锚定浮层及其箭头共用**唯一一个**毛玻璃定义。唯一表面统一为 **96% 中性 `surface`**（SPEC-0058 的 35% 浮条档位随之被统一替换，不再是独立档位）并已验收通过；随后用户提出“可以再透明一些，然后再修补到 skills 中”，选定统一调低为 **88% 中性 `surface`**，仍保持唯一预设、不重新分档；agent/skills 只做初步测量与风险记录，最终以用户验收为准。

## 目标与用户结果

- **唯一毛玻璃定义（全部玻璃表面一致）**：批量浮条、全部非模态二级菜单/锚定浮层及其箭头共用同一个毛玻璃定义——`--glass-bg` 88% 中性表面 + `blur(16px) saturate(150%)` + 1px 中性细边 + 单层柔影与 `inset 0 1px 0 rgba(255,255,255,0.3)` 顶部高光，`background-image: none`，不掺主题色或灰色 tint、不加颗粒/渐变/伪元素；`--glass-panel-bg` 面板专用令牌与 35% 浮条档位均已移除，不按浮条/菜单/入口或区域分档。
- **共享预设统一管理**：在 `apps/web/src/styles.css` 集中定义毛玻璃预设基础样式与 `:root --glass-*` 令牌，组件只挂预设类，不再在菜单/浮条类中自行声明玻璃背景/边框/阴影/`backdrop-filter`：
  - `.glass-panel` / `.glass-panel-arrow` / `.glass-dock`：在同一条材质规则中共用 `background: var(--glass-bg)` 与 `backdrop-filter: var(--glass-backdrop)`；`.glass-panel, .glass-dock` 追加四边 1px `var(--glass-border)` 与 `box-shadow: var(--glass-shadow)`，`.glass-panel-arrow` 仅声明上/左边 1px `var(--glass-border)` 形成箭头描边，不定义另一套底色或模糊。
- **可读性最终以用户验收为准**：当前 88% 高不透明中性表面下背景表格行/徽标有轻微透出；agent/skills 只做初步对比度测量、真实承载面截图与风险提示并记录，不反复用保守值覆盖用户选择；如用户后续要求调整档位，按用户决定执行并记录。
- 全仓不再出现预设外的 `backdrop-filter` 模糊声明：移除 `.dev-panel` 调试面板的游离 `blur(8px)`（保持其 97% 实底外观，不影响任何业务页面）；后续新增玻璃表面必须先复用现有唯一定义，确需调整预设时在共享层统一登记令牌、预设类、文档与三组回退。
- 无 `backdrop-filter`、`prefers-reduced-transparency: reduce` 或 `prefers-contrast: more` 时，由预设类统一回退不透明主题实色并移除模糊/背景图；高对比下加强边框。
- 不改变任何浮层的定位、翻转、夹取、层级、关闭与焦点行为，也不改变动作集合、禁用原因或选择语义；模态弹窗、抽屉、底部抽屉、嵌套菜单与 Toast 保持实色。

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`styles.css`](../../apps/web/src/styles.css) 中已验证的 `.bulk-bar` 经典四层毛玻璃（SPEC-0058/0059/0060）；[`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx) 与 [`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts) 共享外壳 |
| 复用原语 | `:root` 的 `--glass-bg`/`--glass-solid-bg`/`--glass-border`/`--glass-solid-border`/`--glass-shadow`/`--glass-solid-shadow`/`--glass-backdrop`；`.popover-panel`/`.popover-arrow`、`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel`、`.bulk-bar` 的定位/尺寸/圆角/动画/文字与交互令牌；语义令牌 `--c-surface`、`--c-text`、`--c-text-2`、`--c-text-3`；既有浮层定位、动画、焦点与关闭逻辑不变 |
| 新增共享层 | `styles.css` 的共享预设基础样式 `.glass-panel`/`.glass-panel-arrow`/`.glass-dock` 统一引用同一 `--glass-bg` 与模糊规则；三组回退只针对预设类；去除 `--dock-bg`/`--dock-border`/`--dock-shadow`/`--dock-solid-*`/`--dock-backdrop` 与 `--glass-panel-bg` 等分档令牌（保留 `--dock-ink`/`--dock-muted`/`--dock-hover` 文字与交互令牌）；组件 JSX 仅增加预设类名，不新增组件、不新增私有菜单/表格样式 |
| 与参考实现的差异 | 全部玻璃表面（含原 35% 浮条）统一为同一 `surface` 88% 中性毛玻璃定义，不再使用 35%/50%/85%/96% 等分档；`.popover-panel`/`.popover-arrow`/`.row-context-menu`/`.split-btn-menu`/`.row-menu-panel`/`.bulk-bar` 只负责布局等非材质样式；模态弹窗、抽屉、底部抽屉、面板内嵌套菜单与 Toast 保持原实色与令牌 |

## 材质、令牌与预设

- `:root` 共享令牌（所有玻璃表面共用，集中管理）：
  - `--glass-bg: color-mix(in srgb, var(--c-surface) 88%, transparent)`（唯一毛玻璃表面，批量浮条与二级菜单/浮层/箭头共用）
  - `--glass-solid-bg: var(--c-surface)`；`--glass-border`/`--glass-solid-border: color-mix(in srgb, var(--c-text) 14%, transparent)`
  - `--glass-shadow: 0 8px 32px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.3)`；`--glass-solid-shadow: 0 8px 24px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.3)`
  - `--glass-backdrop: blur(16px) saturate(150%)`
- 预设基础样式（唯一定义玻璃表面的位置）：
  - `.glass-panel, .glass-panel-arrow, .glass-dock`（同一定义）：共用 `background: var(--glass-bg)` 与 `backdrop-filter: var(--glass-backdrop)`（含 `-webkit-` 前缀）。
  - `.glass-panel, .glass-dock`：追加四边 1px `var(--glass-border)` 与 `box-shadow: var(--glass-shadow)`。
  - `.glass-panel-arrow`：仅声明上/左边 1px `var(--glass-border)` 形成箭头描边，底色与模糊来自同一定义。
- 组件挂载（只组合预设，不自写材质）：
  - `AnchoredPopover` 面板固定挂 `popover-panel glass-panel`，箭头挂 `popover-arrow glass-panel-arrow`；覆盖批量操作菜单、选择范围菜单、行快捷操作气泡、`ActionLimitButton` 原因气泡、工具栏“更多操作”气泡、显示选项、条件筛选、列头筛选与异常/空态提示气泡等。
  - `RowContextMenu` 挂 `row-context-menu glass-panel`（行右键菜单）；`SplitButton` 挂 `split-btn-menu glass-panel`（拆分导出/操作菜单）；`AppShell` 顶栏管理员菜单挂 `row-menu-panel glass-panel`。
  - `BulkActionBar` 的 `.bulk-bar` 挂 `bulk-bar glass-dock`。
  - `.popover-panel`、`.popover-arrow`、`.row-context-menu`、`.split-btn-menu`、`.row-menu-panel`、`.bulk-bar` 布局类只保留定位、宽高、内边距、圆角、动画、文字与交互样式，不再出现背景/边框/阴影/`backdrop-filter` 的玻璃声明。
- 可读性与用户验收规则：
  - 毛玻璃是表现层手段，不是目标；所有玻璃表面统一共用同一 88% 中性表面，不按浮条/菜单/入口或区域分档；用户验收后提出再透明一些/更实一些时，在唯一共享预设上整体调整全部表面同一 alpha，不恢复分档。
  - **可读性最终解释权归用户**：agent/skills 仅做初步对比度测量与真实截图检查，并将背景文字/徽标透出等风险提示一次、记录在验证证据中；用户确认的统一预设或档位不因 agent 保守判断反复修改，最终以用户验收为准。
  - 中性底不掺 `--c-primary`/`--c-primary-soft`/`--c-accent` 或灰色 tint；边框/阴影全部中性；不添加渐变、颗粒、伪元素、多层阴影或彩色内阴影；文字颜色、悬停/聚焦/禁用态与选择态令牌不变。
- 统一回退：
  - `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))`、`@media (prefers-reduced-transparency: reduce)` 与 `@media (prefers-contrast: more)` 统一切换 `.glass-panel`/`.glass-dock` 为不透明 `--glass-solid-bg`、移除背景图与模糊、使用实色边框与阴影；`.glass-panel-arrow` 同步回退实色底与边框；高对比下边框改为 `--c-text-2`。
  - 回退规则只列预设类，不再逐一枚举业务菜单类；新增预设必须同步三组回退。

## 回退与边界

- 预设外 `backdrop-filter` 清零：`styles.css` 中仅 `.glass-panel, .glass-panel-arrow, .glass-dock` 与三组回退（`none`）出现 `backdrop-filter`；`.dev-panel` 删除无主题依据的 `blur(8px)`，保持 97% 实底与虚线边框。Tailwind 生成的 `.backdrop-filter` 工具类未在 DOM 使用，验收脚本审计预设外应用声明并核对 DOM 使用数为 0。
- 不纳入本次扩展：模态 `Dialog`（含状态判断标准、批量变更名称服务器、账号配置等）、`DomainDrawer`、`CardDetailPanel` 等抽屉、`FilterBottomSheet`/`.filter-sheet` 底部抽屉、`FilterExportMenu`/`FilterHelpPopover` 等面板内嵌套菜单、Toast。嵌套菜单保持不透明表面，避免玻璃套玻璃造成可读性下降与额外背景采样成本。
- 行为不变量：浮层定位/翻转/水平夹取、portal、层次（抽屉避让）、`role`/可访问名称、点外/Esc/失焦/回焦、禁用项可聚焦与原因、跨断点关闭、390 紧凑菜单在浮条上方展开、清除选择/弹窗交接等均保持不变；本轮仅改共享样式、预设类接线与对应测试类名断言，不修改组件逻辑。

## 机制图

```mermaid
flowchart TD
  A["打开批量浮条/二级菜单/锚定浮层"] --> B["组件只挂共享预设类：glass-panel / glass-panel-arrow / glass-dock"]
  B --> C["读取 :root 唯一 --glass-bg（88% 中性表面）与共享配方令牌"]
  C --> D{"支持 backdrop-filter 且未启用减少透明或增强对比？"}
  D -->|"是"| E["预设统一输出同一毛玻璃：中性 88% 表面 + blur(16px) saturate(150%) + 1px 中性边 + 柔影与顶部高光"]
  D -->|"否"| F["预设统一回退不透明 surface：无模糊与背景图，保留边框/阴影，高对比加强边框"]
  E --> G["验证预设外无模糊声明、浮层几何与回退，并记录初步对比度/截图"]
  F --> G
  G --> H{"用户验收判断可读性与统一样式"}
  H -->|"需调整"| I["按用户指定档位/定义调整（含统一整体微调）并记录，不反复以保守值覆盖"]
  H -->|"通过"| J["完成"]
  I --> J
```

## 验证计划与结果

- 自动化：`pnpm check`（typecheck、Biome、shared/server/desktop/web/ops/windows/electron 测试）与 `pnpm build`（含首屏预算检查）最终均退出码 0；Biome 466 文件 0 error、283 既有 warning、2 infos。最终 Web 构建 `assets/index-DDtqnEya.css` 与 `assets/index-Ckru4OGg.js`（373.95 kB minified / 114.98 kB gzip，预算通过）。
- 实际入口 `http://127.0.0.1:8765/`：完整 `pnpm build` 后因 `buildChanged=true`，按原模式 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password` 停止并用隐藏窗口启动器重启（PID 17792，`MainWindowHandle=0`），独立调用复核 `running=true`/`status=ok`/`database=ok`/`buildChanged=false`，加载最终构建 `my9newev-u2zvqarr`（CSS `assets/index-DDtqnEya.css`、JS `assets/index-Ckru4OGg.js`），健康接口 200。
- 预设与统一样式实测：1280/390 实际入口覆盖二级菜单、锚定浮层与箭头、浮条、账户页、模态/底部抽屉/嵌套菜单边界；所有玻璃表面（批量浮条、二级菜单/浮层及箭头）统一为 `color(srgb 1 1 1 / 0.88)`、通道差 0、`blur(16px) saturate(150%)`、1px 中性边、柔影与顶部高光、无背景图；预设层仅一条材质规则 `.glass-panel, .glass-panel-arrow, .glass-dock`，无任何分档；`.dev-panel` 无模糊；DOM 无 Tailwind backdrop 工具类；预设外无非 none `backdrop-filter` 声明；三组回退仅覆盖预设类且模拟减少透明/高对比实测回退实色。
- 初步可读性测量与用户验收：`contrast-single88.out`/`contrast.json` 记录面板与浮条同为 `color(srgb 1 1 1 / 0.88)`，选择范围摘要/副文案对 `primary-soft` 复合承载面最差 8.11:1、标签 16.24:1；已实际查看最终 `export-selected-split-menu-1280.png`、`toolbar-more-panel-1280.png` 与 `bulk-bar-1280.png`，更多操作、导出菜单与批量浮条观感一致、菜单文字清晰且背景文字仅轻微透出、不重叠干扰；风险已提示一次，2026-12-30 用户验收通过。
- 验证证据与截图（仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-popup-glass-evidence-88/`）：`verify_popup_glass.py` 162 项检查 0 失败（`verify-popup-single88.log`、`results.json`）、`verify_extra.py` 3 项 0 失败（`extra_results.json`）、`contrast-single88.out`/`contrast.json`、`pnpm-check-preset8.log`、`pnpm-build-preset5.log` 与全部截图；浏览器控制台错误 0、页面异常 0、≥400 响应 0；服务端 `data/server-live-20261230-popup-glass.out.log` 中重启后 PID 17792 日志无 error/4xx/5xx 与 API 错误，err 日志仅 ops 启动提示。上一轮 96% 证据保留在 `dd-popup-glass-evidence/`。

## 规格变更记录

- 2026-12-30：首轮按用户要求将经典毛玻璃从批量浮条扩展到非模态二级菜单/锚定浮层，`surface` 50% 中性表面；验收通过并提交 `8a3b86a`。
- 2026-12-30：用户反馈“导出已选 XLSX”二级菜单透明度太高影响可读性，明确“毛玻璃的使用前提是可读性”，且要求毛玻璃规范统一管理、使用预设基础样式，不允许不同二级菜单各自设计模糊样式。二级菜单/锚定浮层先改为 `.glass-panel` 85% 中性表面；玻璃表面收口为 `.glass-panel`/`.glass-panel-arrow`/`.glass-dock` 预设，组件只挂预设类，三组回退只覆盖预设，移除 `.dev-panel` 游离模糊；同步文档、测试断言与 skills 真源（提交 `dcaa7d3`）。
- 2026-12-30：用户认为不同面板观感不一致、菜单仍太透明，要求简化为一个毛玻璃定义；中间版本将面板统一为 96% 中性表面。
- 2026-12-30（统一后仍反馈不一致）：用户要求与批量操作浮条背景采用统一样式，并明确“可读性最终解释权归用户，skills 和 agent 只是初步判断”；先统一为 35% 浮条档位后用户仍反馈“依然没有统一”，最终将全部玻璃表面（含批量浮条）统一为唯一 96% 中性表面定义，彻底取消 35% 浮条档与所有独立面板档位；重新构建、保模式重启与复验通过；同步文档与 skills 真源，2026-12-30 用户验收通过，状态更新为 Implemented（已验收）。
- 2026-12-30（验收后统一微调透明度与 skills 修补）：用户验收 96% 后提出“可以再透明一些 然后再修补到skills中”，选定 88%；在唯一 `--glass-bg` 上整体调低全部玻璃表面同一 alpha 至 88%，不恢复分档；重新构建、保模式隐藏重启与复验通过；同步文档与 skills 规范（88% 统一示例、验收后统一整体调整规则）；重新构建、保模式隐藏重启与复验通过；2026-12-30 用户验收通过，状态更新为 Implemented（已验收）。
