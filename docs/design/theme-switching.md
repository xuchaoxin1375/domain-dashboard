## 面板主题切换设计（浅色 / 深色 / 跟随系统）

- 状态：Implemented（2026-12-30 用户确认：顶栏主题菜单提供“跟随系统 / 浅色 / 深色”三项；未选择时跟随系统并实时响应系统深浅，手动选择保存到本机浏览器 `localStorage`；不新增服务端设置；实现与自验完成，2026-12-30 用户验收通过；同日补充主题切换圆形扩散动画，见 [SPEC-0063](../specs/0063-theme-switch-reveal.md)，实现与自验完成，2026-12-30 用户验收通过；同日按用户反馈将扩散时长调慢并经用户指定为 800ms（独立令牌 `--dur-theme-reveal`），实现与自验完成，2026-12-30 用户验收通过）
- 日期：2026-12-30
- 关联：[SPEC-0062](../specs/0062-theme-switching.md)、[SPEC-0063](../specs/0063-theme-switch-reveal.md)、[设计令牌与组件规则](../../DESIGN.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[二级菜单与锚定浮层毛玻璃材质设计](glass-secondary-popups.md)、[设置页面设计](settings-page.md)

## 背景与问题

- 面板目前为“浅色单主题”：`styles.css` 的 `:root` 只有浅色语义令牌，`index.html` 固定 `color-scheme=light`，`color-scheme` 也只声明浅色。
- 虽然多数组件已使用 `--c-*` 语义变量，但告警、状态徽标、表格行 hover/选中、主/危险按钮前景、骨架屏、代码块、开发面板与到期分布图仍存在直接写死的浅色值（如 `#fff`、`#fbfbfc`、`#146c32`、`#e9f6ed`、`#f2c4c4`、`#6f4b00`）；若只加一组深色变量，这些局部仍会保持浅色或在深底上不可读。
- 面板没有主题偏好入口与持久化机制；系统处于深色外观时无法跟随，用户也无法手动切换。

## 目标与用户结果

- 在顶栏右侧新增主题菜单：一个主题图标按钮，点击展开锚定菜单，提供“跟随系统 / 浅色 / 深色”三项；当前项带勾选图标与 `aria-checked`，菜单头显示当前生效的浅色/深色。
- 默认“跟随系统”：浏览器系统 `prefers-color-scheme` 为深色时显示深色，为浅色时显示浅色；系统外观实时变化时，处于跟随系统模式的页面立即跟随，无需刷新。
- 手动选择“浅色”或“深色”后立即全站生效，并作为显式覆盖保存到本机浏览器 `localStorage`；刷新、重开页面与本机其他标签页保持该选择。显式选择时系统外观变化不再覆盖。
- 主题令牌与应用覆盖面板全部页面与浮层（含登录/首次设置、加载屏、错误兜底、设置页、四张主表/卡片视图、弹窗/抽屉、锚定气泡、批量浮条、Toast、状态徽标、告警与图表），浅色外观保持现状，深色下文字/控件/状态可辨且页面无横向溢出。

## 非目标

- 不新增服务端设置、`GET/PATCH /api/v1/settings` 字段、SQLite 键、CSRF/认证边界或数据库迁移；主题偏好按浏览器本地保存，不做跨设备同步。
- 不提供自定义主题色、对比度分档、自动按时间段切换、逐组件主题覆盖或用户 CSS。
- 不修改桌面离线错误页 `apps/desktop/static/error.html` 的主题；该页仅在本地服务未启动时由 Electron 直接加载，不共享 Web 主题控制器与存储。Electron 主窗口底色按系统外观取浅/深初始值，仅用于避免启动瞬间的浅色闪底。
- 不改变既有导航、筛选、选择作用域、表格列宽/持久化、弹窗交接、玻璃材质与减少动效/透明度/高对比回退语义；深色下沿用既有机制，不重写这些交互。
- 不为供应商品牌标记（Spaceship/Hostinger/OpenProvider 等的固定品牌色方块）和原始响应代码块引入主题化色表；前者保持固定品牌色，后者保持深色代码底。

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`AppShell.tsx`](../../apps/web/src/components/AppShell.tsx) 顶栏右侧操作区与 `.topbar-user` 图标按钮；[`SelectionScopeMenu.tsx`](../../apps/web/src/components/table/SelectionScopeMenu.tsx) 的 `AnchoredPopover` + `role="menu"` + 方向键/Home/End + Esc/点外/失焦/回焦模式；[`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx) 与 [`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts) 的锚定/翻转/夹取/箭头定位；[`glass-secondary-popups.md`](glass-secondary-popups.md) 的唯一毛玻璃预设 |
| 复用原语 | `AnchoredPopover`（portal、箭头、下方优先/视口夹取与点外/Esc 关闭）、`.selection-scope-panel`/`.selection-scope-content` 紧凑菜单外壳、`.row-context-menu-header`/`.row-context-menu-item`/`.row-context-menu-icon` 行模板、`.icon-btn[aria-expanded="true"]` 展开态、`Icon` 图标组件、`useSyncExternalStore` 外部状态订阅、既有 `--c-*` 语义令牌与 `:root` 令牌块 |
| 新增共享层 | [`ThemeMenu.tsx`](../../apps/web/src/components/ThemeMenu.tsx)（顶栏触发器与三项单选菜单）、[`theme.ts`](../../apps/web/src/lib/theme.ts)（偏好读写、系统监听、跨标签页同步、`useTheme` 订阅与 `initializeTheme` 应用入口）、`.theme-menu-*` 菜单/选中/当前态样式、`--c-on-primary`/`--c-on-danger`/`--c-row-*`/`--c-badge-*`/`--c-*-text`/`--c-chart-expiry-*` 等语义令牌与 `:root[data-theme="dark"]` 覆盖块 |
| 与参考实现的差异 | 菜单是 `role="menu"` 下的三项 `menuitemradio` 单选，不是动作/禁用项菜单；打开后聚焦当前选中项而非首个可用项；选中后立即应用主题、关闭并回焦触发器；入口位于顶栏右侧状态区，不进入用户菜单；不新增服务端设置项或设置页分组；不使用宽度把手/三段式 dialog 外壳 |

## 关键决策

### 主题模型与持久化

- 偏好枚举：`system | light | dark`，默认 `system`。`system` 解析为当前 `prefers-color-scheme`：`dark` 映射深色，否则浅色；显式 `light`/`dark` 直接映射。
- 存储键：`domain-dashboard.theme.v1`，值只写 `system`/`light`/`dark`。读取失败、存储被禁用、值缺失或非法均回退 `system`，不抛错；写入失败时当前会话仍按新偏好生效，仅下次加载回到 `system`，不阻塞操作。
- 生效主题始终写入 `<html data-theme="light|dark">` 并同步 `style.colorScheme`；CSS 以 `:root` 为浅色默认、`:root[data-theme="dark"]` 为深色覆盖，`color-scheme: dark` 让原生控件/滚动条跟随。`index.html` 的 `color-scheme` meta 改为 `light dark`。
- 首屏尽早生效：`main.tsx` 在任何 React 渲染之前调用 `initializeTheme()`，覆盖登录页、加载屏、根级/路由级错误页与所有路由，不依赖 `AppShell` 挂载；受既有 CSP（`script-src 'self'`）限制不在 `<head>` 引入内联脚本。
- 跨标签页：监听 `storage` 事件；其他标签页修改同一键时重新解析、应用并通知订阅者。`matchMedia` 变化时更新系统值，仅在偏好为 `system` 时改变生效主题；显式浅/深不受影响。

### 视觉令牌

浅色令牌保持现有取值与外观；深色按“中性阶整体下移 + 强调色提亮一度 + 成对前景/背景”定义，不直接反色。主要语义成对令牌与深色值如下（完整值以 `styles.css` 为准）：

| 用途 | 浅色 | 深色 |
| --- | --- | --- |
| `--c-bg` / `--c-surface` / `--c-surface-2` / `--c-surface-3` | `#f5f6f7` / `#ffffff` / `#f6f7f8` / `#eceef0` | `#0f1114` / `#17191d` / `#1d2126` / `#252b33` |
| `--c-text` / `--c-text-2` / `--c-text-3` | `#1d1f23` / `#4a4f57` / `#626872` | `#e8eaed` / `#b8bec7` / `#9aa1ab` |
| `--c-border` / `--c-border-strong` | `#dde0e4` / `#c3c7cd` | `#343a43` / `#66707d` |
| `--c-primary` / `--c-primary-hover` / `--c-primary-soft` / `--c-primary-text` | `#0051c3` / `#003f99` / `#e8f0fc` / `#0051c3` | `#6ea8ff` / `#8dbaff` / `#16233a` / `#8dbaff` |
| `--c-on-primary` / `--c-on-danger` | `#ffffff` / `#ffffff` | `#0f1114` / `#1a0b0b` |
| `--c-brand` / `--c-brand-soft` | `#f6821f` / `#fff3e6` | `#f6821f` / `#33230f` |
| `--c-success` / `--c-success-soft` / `--c-success-border` / `--c-success-text` | `#1a7f37` / `#e6f4ea` / `#bfe3c8` / `#145c2a` | `#4cc275` / `#142a1e` / `#2b5638` / `#7ee2a0` |
| `--c-warning` / `--c-warning-bg` / `--c-warning-border` / `--c-warning-text` / `--c-warning-text-strong` | `#9a6700` / `#fff8e5` / `#f1d58a` / `#6f4b00` / `#5c3d00` | `#e3b341` / `#2c2314` / `#5c4a24` / `#f0c36a` / `#ffd98f` |
| `--c-danger` / `--c-danger-hover` / `--c-danger-soft` / `--c-danger-border` / `--c-danger-text` / `--c-danger-text-strong` | `#c62828` / `#a51f1f` / `#fdeaea` / `#f2c4c4` / `#7a1f1f` / `#661a1a` | `#ff7b72` / `#ff958e` / `#351b1b` / `#6a3230` / `#ff9b93` / `#ffc0ba` |
| `--c-info-bg` / `--c-info-border` / `--c-info-text` / `--c-info-text-strong` | `#eaf2fd` / `#b9d3f5` / `#123f7a` / `#0d3366` | `#16263d` / `#2f4f7f` / `#9cc4ff` / `#c2dcff` |
| `--c-row-hover` / `--c-row-active-hover` | `#fbfbfc` / `#dbe7fa` | `#1b1f25` / `#1d3050` |
| `--c-badge-success-fg/bg` | `#146c32` / `#e9f6ed` | `#7ee2a0` / `#142a1e` |
| `--c-badge-warning-fg/bg` | `#8a5a00` / `#fff4d6` | `#f0c36a` / `#2c2314` |
| `--c-badge-orange-fg/bg` | `#9a4a00` / `#fff0e1` | `#ffb27a` / `#332114` |
| `--c-badge-danger-fg/bg` | `#a01f1f` / `#fdeaea` | `#ff9b93` / `#351b1b` |
| `--c-badge-neutral-fg/bg/border` | `#5a6069` / `#f0f1f3` / `#c4c8cf` | `#b8bec7` / `#242931` / `#4a515c` |
| `--c-badge-info-fg/bg` | `#164f9e` / `#eaf2fd` | `#9cc4ff` / `#16263d` |
| `--c-focus` | `#0051c3` | `#7fb0ff` |
| `--c-chart-expiry-14/30/90` | `#d19a2a` / `#b58a3a` / `#7c9a63` | `#e0b24c` / `#c69b55` / `#8fae78` |

- 阴影与抬升：`--elev-1/2/3`、`--elev-up`、`--glass-shadow`、`--glass-solid-shadow` 在深色下提高黑色阴影不透明度并降低顶部白色高光；浅色保持原值。玻璃底色渐变由 `--c-surface` 动态派生（浅色 58%→36%→24% 白渐变，深色深灰表面渐变），高光/亮边/阴影在深色块使用更低白色高光与亮边（0.2/0.09、0.18）及更高黑色阴影，仍走同一预设与无滤镜/减少透明/高对比回退，不新增第二套玻璃定义。
- 阴影/装饰边框不当作控件边界；深色下 `--c-border-strong` 对 `surface` 为 3.50:1、对 `surface-2` 为 3.22:1，保留输入/次按钮边界识别。
- 主要色对实测（WCAG 2.x 相对亮度公式）：深色正文 `--c-text` 对 `surface` 14.60:1、`--c-text-2` 9.41:1、`--c-text-3` 6.75:1（对 `surface-3` 5.48:1）；主按钮 `--c-on-primary` 对 `--c-primary` 7.84:1、hover 9.54:1；危险按钮 `--c-on-danger` 对 `--c-danger` 7.59:1；告警文字对软底均 ≥7.8:1；状态徽标前景对底色 7.8–9.6:1；浅色对应色对保持既有实测值（正文 16.50:1、主按钮 7.08:1 等）。

### 顶栏主题菜单

- 触发按钮位于顶栏右侧 `.topbar-right`、用户菜单之前：`.icon-btn.theme-trigger`，32×32，图标随当前生效主题显示太阳/月亮，`aria-label` 包含偏好与当前生效（如“主题设置：跟随系统（当前浅色）”“主题设置：浅色”），`title` 同名，`aria-haspopup="menu"`、`aria-expanded`、打开时 `aria-controls`，展开态背景 `--c-surface-3`。
- 菜单通过共享 `AnchoredPopover` portal 到 `body`，`role="menu"`、可访问名“外观主题”，复用 `.selection-scope-panel` 紧凑外壳（6px 内边距、z-index 60、最大宽 `calc(100vw - 24px)`）并挂 `.glass-panel`/箭头预设；`maxWidth=260`，按钮下方间隔 12px，空间不足翻转上方并按视口夹取，不覆盖推开的抽屉（沿用共享定位边界）。
- 菜单头复用 `.row-context-menu-header`：图标 + “外观主题” + 右侧“当前：浅色/深色”生效摘要（`current` 由生效主题派生，不代替选中项的 `aria-checked`）。
- 三项 `menuitemradio` 纵向排列，复用 `.row-context-menu-item` + `.row-context-menu-icon`：
  - 跟随系统：`monitor` 图标，说明“随系统外观自动切换浅色或深色”；
  - 浅色：`sun` 图标，说明“始终使用浅色界面”；
  - 深色：`moon` 图标，说明“始终使用深色界面”。
- 当前项显示尾部 `check` 图标（不只靠底色/颜色），并设置 `aria-checked="true"`；整行可读区域高度 ≥48px，说明文字使用 `--c-text-2`。
- 打开后聚焦当前选中项；ArrowDown/ArrowUp 循环、Home/End 到首末项；Enter/Space 为原生按钮激活；Esc 与选择后关闭并回焦触发按钮，点外、焦点移出菜单与触发按钮时关闭且不抢焦点；选择后立即调用 `setThemePreference` 并关闭菜单，焦点仍在触发按钮（若仍在 DOM 中）。
- 窄屏保持入口可达：`≤768px` 收起顶栏实例文案（只保留实例状态图标与 `title`，与“窄屏空间不足时收起实例地址”一致），`≤480px` 隐藏顶栏数据/认证模式胶囊（页头 meta 仍显示数据来源）；确保 390/320 主题按钮与用户菜单都在视口内、顶栏不产生横向溢出。

### 令牌接线范围

- 令牌接线范围补充：深色下输入/搜索/下拉边界（`.global-search input`、`.search-field input`、`.select`、`.column-filter-search`、`input.filter-condition-control`、`.page-jump-input`、`.sync-freshness input`）改用 `--c-border-strong`（深色对 `surface` 3.50:1），浅色保持原值；其余表单控件沿用既有 `--c-border-strong`。
- `styles.css` 中所有主题相关的直接色值迁移到语义令牌：`btn-primary`/`page-btn[aria-current]`/`step.active`/`filter-option` 操作等使用 `--c-on-primary`；`btn-danger` 使用 `--c-on-danger`；告警/风险/测试结果/内联错误/强制同步标记使用 `--c-*-text`、`--c-*-border`；状态徽标使用 `--c-badge-*`；表格 hover/选中使用 `--c-row-hover`/`--c-row-active-hover`；骨架使用 `--c-shimmer`；吸底表尾与向导底栏阴影使用 `--elev-up`；原始响应预格式块使用 `--c-code-bg`/`--c-code-text`；`.dev-panel` 改用 `var(--c-surface)` 实色。下拉 `.select` 的 chevron SVG 在深色下用 `--c-text-3` 对应色覆盖（`:root[data-theme="dark"] .select`）。
- 概览到期分布图的三段琥珀/绿色色值改用 `--c-chart-expiry-14/30/90`（DashboardPage 内联 style 引用 CSS 变量），图例色块与分布条共用同一组令牌。
- `pages/table-lab.css` 中的对勾/警告/错误色改用 `--c-success`/`--c-warning`/`--c-danger`，避免设计实验页在深色下出现写死色值；Kumo 独立设计实验页本身不在主面板主题验收范围。
- 供应商品牌标记的固定品牌底色与白色字母保持品牌资产原值，不随主题变化；原始响应代码块在浅色下也保持深色底，作为代码阅读区例外。

### 主题切换扩散动画（2026-12-30 补充）

- 触发范围：仅当用户通过顶栏主题菜单选择会**改变生效主题**的选项时播放（浅色↔深色，或切到跟随系统后生效色变化）；同偏好/同生效色（如系统浅色下从“跟随系统”改选“浅色”）仍更新偏好、关闭菜单并回焦，但不启动动画。初始加载、系统 `prefers-color-scheme` 实时变化、其他标签页 `storage` 同步不走动画（自动变化不应打断用户）。
- 技术选型：**View Transitions API + WAAPI 伪元素 `clip-path` 圆形扩散**（`document.startViewTransition` + `document.documentElement.animate(..., { pseudoElement: "::view-transition-new(root)" })`）。旧快照 `::view-transition-old(root)` 与新快照 `::view-transition-new(root)` 统一 `animation: none; mix-blend-mode: normal`，新快照 `z-index` 高于旧快照；圆形从触发按钮中心 0 半径扩散到覆盖视口最远角，旧主题保持静态、新主题在其上揭示。未选用整页遮罩 DOM 或纯 CSS 交叉淡出：前者要自管层级/滚动/裁切，后者无法表达从触发点扩散的空间来源且更容易露旧色。
- 圆心与半径：圆心取 `.theme-trigger` 的 `getBoundingClientRect()` 中心（视口坐标，夹取到 `0..innerWidth/0..innerHeight`）；半径 `Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))`，保证覆盖离按钮最远的视口角落。圆心/视口无效时直接瞬时切换。
- 时长与缓动：动画读取根元素计算样式的独立令牌 `--dur-theme-reveal`（800ms）与 `--ease-emphasized`（`cubic-bezier(0.22, 1, 0.36, 1)`），缺失时回退 800ms / 同缓动。800ms 是写入项目令牌的显式例外（常规工具界面过渡上限 320ms）：全屏圆形揭示需覆盖视口大半径，用户反馈 280ms 偏快，经 520ms 调整后最终指定 800ms；后续调整只改该令牌，不改组件逻辑。
- 生命周期与一致性：
  - 选择项时先 `flushSync` 同步关闭菜单并回焦触发按钮，再以当前按钮中心启动过渡，避免旧快照带入已关闭菜单的残影；View Transition 更新回调内 `flushSync` 提交 `setThemePreference` 对应的根属性、存储写入与 React 状态，使新快照包含新主题与更新后的触发图标/`aria-*`。
  - 根元素在过渡期间加临时类 `theme-reveal-active`，以 `transition: none !important` 抑制后代普通元素的颜色/背景过渡，保证新快照捕获最终新主题色而非旧色中间态；过渡 `finished`（完成/跳过/拒绝）、动画失败或同步抛错时移除类。并发切换使用递增令牌，旧过渡的清理不误删新过渡的临时类。
  - 动画运行时记录 `prefers-reduced-motion` 的 `change` 监听：运行中切为减少动效时调用 `transition.skipTransition()` 并随 `finished` 移除监听，最终仍落新主题。
- 降级与回退：`prefers-reduced-motion: reduce`、缺少 `startViewTransition`、缺少 `Element.animate`、无效圆心/视口、同步抛错或 `ready` 拒绝均直接或收尾落到新主题终态；主题更新已提交则不阻塞菜单关闭/焦点/存储，不弹错误提示、不抛未处理异常。无伪元素 WAAPI 支持时即使新快照未扩散也由浏览器移除伪树后显示真实 DOM 终态。
- 既有约束不变：不新增 localStorage 键、服务端字段或设置项；`domain-dashboard.theme.v1` 的写入、非法回退、存储失败当前会话生效、跨标签页同步、系统监听、菜单键盘/点外/Esc 与窄屏规则均保持 SPEC-0062；不改变深色令牌、毛玻璃回退或页面布局。全站其余既有动效仍遵循 `prefers-reduced-motion` 的全局 CSS 规则。

```mermaid
flowchart TD
  A["用户在顶栏主题菜单选择一项"] --> B["flushSync 关闭菜单并回焦 .theme-trigger"]
  B --> C{"生效主题会变化？"}
  C -->|"否"| D["直接更新偏好/根主题并通知 React"]
  C -->|"是"| E{"支持 startViewTransition、WAAPI 且未要求减少动效？"}
  E -->|"否"| D
  E -->|"是"| F["根元素加 theme-reveal-active<br/>记录按钮中心与最远角半径"]
  F --> G["startViewTransition 更新回调内 flushSync 应用主题"]
  G --> H["ready：对 ::view-transition-new(root) 执行 clip-path 圆形扩散"]
  H --> I["finished / 跳过 / 失败：移除临时类与 reduce 监听"]
  I --> J["终态：新主题、偏好存储、菜单关闭与焦点一致"]
  F --> K["matchMedia 运行中变为 reduce"] --> L["skipTransition()"] --> I
```

## 机制图

```mermaid
flowchart TD
  A["main.tsx 启动"] --> B["initializeTheme()"]
  B --> C["读取 localStorage<br/>domain-dashboard.theme.v1"]
  C --> D{"值合法？"}
  D -->|"否 / 缺失 / 存储异常"| E["偏好 = system"]
  D -->|"light / dark / system"| F["偏好 = 存储值"]
  E --> G["读取 matchMedia(prefers-color-scheme: dark)"]
  F --> G
  G --> H["resolveEffectiveTheme(preference, systemDark)"]
  H --> I["设置 html[data-theme] 与 style.colorScheme"]
  I --> J["CSS 语义令牌切换（:root / :root[data-theme=dark]）"]

  K["用户在顶栏菜单选择浅色/深色/跟随系统"] --> L["setThemePreference(preference)"]
  L --> M["写入 localStorage（失败不阻塞当前会话）"]
  M --> G

  N["系统外观变化 prefers-color-scheme"] --> O["更新 systemDark"]
  O --> P{"偏好 = system？"}
  P -->|"是"| G
  P -->|"否"| Q["保持显式覆盖，不改变生效主题"]

  R["其他标签页写入同一存储键"] --> S["storage 事件"]
  S --> T["读取 newValue 并规范化"]
  T --> G

  G --> U["更新外部 store 快照"]
  U --> V["useTheme → ThemeMenu 触发图标/菜单当前项"]
```

## 状态与边界

| 场景 | 期望行为 |
| --- | --- |
| 首次访问、无存储值、系统浅色/深色 | 偏好 `system`，分别生效浅色/深色；菜单选中“跟随系统”，显示当前生效色 |
| 选择浅色 / 深色 | 立即切换全部页面与浮层；关闭菜单并回焦触发按钮；刷新/重开页面保持选择 |
| 刷新、跨路由、跨标签页 | `<html>` 属性在渲染前恢复；其他已打开标签页收到 `storage` 事件同步偏好与生效色；系统模式下新标签页按同一系统值生效 |
| 跟随系统下系统外观变化 | 无需刷新立即切换生效主题；显式浅/深不跟随变化 |
| 存储被禁用 / 写入失败 / 值损坏 | 不崩溃；读取回退 `system`；写入失败时当前会话仍生效，下次加载按系统默认；菜单仍可操作 |
| 菜单打开后按 Esc / 点外 / 焦点移出 / 选择项 | Esc 与选择关闭并回焦触发按钮；点外/失焦关闭不抢焦点；选择只写一次偏好并保持焦点稳定 |
| 登录/首次设置/加载屏/错误页 | 共用 `main.tsx` 初始化后的主题，无额外主题入口但颜色一致 |
| 深色下表格、卡片、弹窗、气泡、批量条、Toast、图表 | 表面/文字/边框/阴影/图标来自主题令牌；毛玻璃自动回退与减少动效/透明度/高对比行为保持一致；状态徽标与告警同时有文字/图标，不仅靠颜色 |
| 回滚 | 不涉及数据库/API；移除菜单接线与 `:root[data-theme="dark"]` 覆盖即可恢复浅色单主题；已写入的本地存储键对旧版本无影响（旧版本忽略） |

## 失败与恢复

- 主题是纯本地展示偏好，无网络与服务端依赖；没有会出现部分写入的持久状态。读取/写入存储均用 `try/catch`，失败不弹出阻断性错误；用户可继续通过菜单切换当前会话外观。
- 非法/旧版存储值统一规范为 `system`，不迁移旧键；本设计不新增其他键，也不清理其他偏好键。
- 回滚风险低：仅前端样式、外部状态模块、顶栏组件与索引文案；保留浅色 `:root` 默认，任何未知 `data-theme` 值都按浅色渲染。

## 验证计划

- 单元测试（`apps/web/test/theme.test.ts`）：偏好规范化/非法回退、`resolveEffectiveTheme` 对浅色/深色/跟随系统与系统深浅的组合、存储读写成功/缺失/异常不抛错、`applyTheme` 写入属性与 `color-scheme`、`ThemeMenu` SSR 可访问结构与三选项/当前勾选/按钮 aria 契约。
- 自动化门禁：`pnpm check`（shared/server/desktop/web/脚本测试 + typecheck + Biome）与 `pnpm build`（首屏预算）。
- 浏览器走查：使用与生产一致的最新构建，在 1280 与 390/320 视口分别验证浅色/深色/跟随系统；模拟 `prefers-color-scheme: dark` 验证默认跟随与系统实时切换、显式覆盖不跟随、刷新持久化、跨标签页同步、存储异常回退；检查登录/加载/错误、概览、域名（表格/卡片/筛选/详情抽屉/批量条）、账号（表格/卡片/批量条/配置弹窗）、设置、注册局查询、名称服务器批次、Token 弹窗/气泡/Toast 与图表。
- 深色对比度：核对令牌色对与关键文本/按钮/徽标/输入边界；浏览器内检查实际渲染文字、图标、状态与浮层实际背景；记录自动/人工测量结果，不将未测项标为通过。
- 实际入口：按项目常驻服务规则保持运行模式不变重启加载最新构建，验证 `ops status`、健康接口、改动路由与页面渲染、控制台/服务端日志；隔离验证实例使用独立端口与数据目录，不触碰真实实例。证据存仓库外目录并在 SPEC 验证记录登记。
- 文档同步：更新 `DESIGN.md`、`README.md`、`docs/specs/README.md`、`docs/specs/0062-theme-switching.md` 与本设计；按任务完成后的实际结果回写。

## 验证结果（2026-12-30）

- 自动化门禁：`pnpm check` 通过（typecheck 全包通过；Biome 0 error、仅存量 warning；shared 83、server 527 通过/2 跳过、desktop 21、web 263/51 文件含新增 `theme.test.ts`、ops 30、windows 5、electron 6）；`pnpm build` 通过且 `check-budget` ok（`assets/index-8bcVTlic.js` 388.12 kB minified / 119.61 kB gzip，`assets/index-DHnMI6j_.css` 176.38 kB）。`pnpm --filter @domain-dashboard/web test` 单独复跑 263 项通过。
- 令牌检查：临时脚本扫描 `styles.css` 确认全部 `--c-*` 颜色令牌均在 `:root[data-theme="dark"]` 覆盖；root 块外仅剩品牌标记内阴影与供应商固定品牌底色（按设计例外保留）。token 成对对比度经 WCAG 相对亮度公式核算（深色正文 14.60:1、辅助 6.75:1、主按钮前景 7.84:1、危险按钮前景 7.59:1、`--c-border-strong` 对 surface 3.50:1 等）。
- Playwright（Chromium headless，针对 127.0.0.1:8790 同构建隔离免密实例，临时数据来自复制数据目录并已删除；脚本与结果在仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-theme-verify/`，截图在 `shots/`、`pages/`、`narrow/`、`edge/`）：
  - 初始无存储 + 系统浅色 → `light`；初始无存储 + 系统深色 → `dark`，触发标签“跟随系统（当前深色）”；选择跟随系统后 `emulate_media(color_scheme)` 实时切换浅/深，显式 dark 不受系统浅色影响；非法值 `sepia` 规范为 `system`；覆盖 `Storage.prototype.setItem` 使主题键抛异常时当前会话仍生效（`light`），刷新回退系统默认；跨标签页修改后另一标签页收到 `storage` 同步并更新主题。
  - 菜单：`role="menu"`/`aria-label="主题设置"`、三项 `menuitemradio` 与 `aria-checked`、当前头“当前：浅色/深色”、选中项可见勾选；打开聚焦选中项；ArrowDown/Home/End 导航；Esc 与选择后关闭并回焦 `.theme-trigger`；点外关闭不抢焦点；`aria-expanded`/`aria-controls` 联动；面板 1280 宽 260px、390 视口内 `x=118..378, y=55.5..258.8`。
  - 页面与浮层：概览（含底部到期分布/账号健康）、域名表格 + 选择范围菜单 + 显示选项面板 + 批量浮条 + 行快捷操作气泡 + 详情抽屉、域名卡片视图、账号表格 + 账号配置弹窗、设置页（上/下）、注册局查询（批量/历史）、批次历史、主题菜单（浅/深）；浅色域名/设置与既有外观一致；所有深色页面/浮层无白色面板（页面级“高亮背景”扫描为空）、页面横向溢出 0、控制台错误 0。
  - 文本对比度自动扫描（实际计算前景/合成背景）覆盖深色 overview 195、domains 848、drawer 908、theme menu 857、accounts 880、accounts dialog 923、settings 115，以及浅色 settings 115 个可见文本节点，低于阈值的失败数为 0。
  - 窄屏：390/320 下 overview/domains（默认卡片）/accounts/settings/whois 全部横向溢出 0，顶栏主题按钮与用户菜单可见且在视口内（`topbar-right` 宽 115px，390 时 x=263..378、320 时 x=193..308）；登录/错误/加载屏通过 auth 路由拦截在系统深色下渲染（`.login-card`、`.alert-danger`、`.loader-screen` 均存在，背景 `rgb(15,17,20)`、文字 `rgb(232,234,237)`），控制台错误 0。
- 实际入口（`http://127.0.0.1:8765/`）：使用隐藏窗口脱离启动的 `node scripts/ops.mjs restart`（无选项，保持原模式；日志 `data/server-live-20261230-theme.out.log/err.log`）重启 PID 29024（`MainWindowHandle=0`，父启动器 PID 37692 亦隐藏）；`node scripts/ops.mjs status --json` 为 `running=true`、`status=ok`、`database=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，健康接口 `webBuildId=mya5bhg5-8rsuhx3v`；入口 HTML 引用最新 `assets/index-8bcVTlic.js` 与 `assets/index-DHnMI6j_.css`，`/api/v1/auth/status` 返回 password/lan 且未认证，服务日志无 error。
- 未执行项：实际 `8765` 为局域网密码模式且本轮未持有登录密码，登录后的 `8765` 页面交互走查未执行（由同构建的隔离免密实例 8790 完整覆盖并于验证后停止、删除复制数据）；`8765` 仅验证健康接口、认证状态、路由入口 HTML 与新构建资源加载。桌面离线错误页 `apps/desktop/static/error.html` 与 Electron 安装器实机未走查（按非目标保持原静态浅色页，主窗口底色仅类型检查/构建验证）。

### 主题切换扩散动画验证结果（2026-12-30 补充）

- 自动化门禁：`pnpm check` 通过（typecheck 全包通过；Biome 0 error、仅存量警告；shared 83、server 527 通过/2 跳过、desktop 21、web 271/51 文件含 `theme.test.ts` 新增扩散工具与降级/清理 8 项用例、ops 30、windows 5、electron 6）；`pnpm build` 通过且 `check-budget` ok（`assets/index-Sff2HxQ5.js` 390.36 kB minified / 120.48 kB gzip，`assets/index-Bf_G7vCo.css` 176.91 kB）。`pnpm --filter @domain-dashboard/web test` 单独复跑 271 项通过。
- Playwright（Chromium 153 headless，同构建隔离免密实例 `127.0.0.1:8790`，临时数据在线备份自 `data/` 并于验证后停止、删除；脚本、结果与截图在仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-theme-reveal-verify/`，结果 `results.json` 共 94 项检查 0 失败、截图 `shots/`；800ms 复验）：
  - 1280×900 浅→深：暂停 WAAPI 在 120ms，`::view-transition-new(root)` 关键帧 `circle(0px at 1202px 27.5px)` → `circle(1485.28px at 1202px 27.5px)`，圆心与 `.theme-trigger` 中心一致，半径等于视口最远角；duration 800ms（`--dur-theme-reveal`）、easing `cubic-bezier(0.22, 1, 0.36, 1)`；120ms progress 0.5540（半径 822.86px），截图像素抽样内圈 19,877 点与深色终态 100% 匹配、外圈 41,240 点与浅色旧态 100% 匹配；深→浅方向同参数与 100% 匹配。0ms 截图像素与切换前 100% 匹配、菜单区域（x=1008,y=55.5,260×203.3）100% 匹配，旧快照无菜单残影。
- 状态与清理：点击选择后菜单同步关闭（`menuOpen=false`、`aria-expanded=false`）、焦点回到 `.theme-trigger`，`html[data-theme]`、`localStorage` 与按钮 `aria-label` 在回调内一致更新；过渡期间 `.stat-cell` 的 `transition-property` 从 `background`（0.12s）变为 `none`（0s），结束后恢复；完成后 `theme-reveal-active` 移除、无 `::view-transition-new(root)` 残留、View Transition 记录 `finished=true`，控制台/页面错误 0。
- 跳过与同步：同生效色的“跟随系统→浅色”（系统浅色）与“浅色→跟随系统”只更新存储并关菜单，View Transition 次数不增加；`emulate_media(color_scheme)` 浅→深→浅无新增 VT/临时类；同源第二标签页选深色仅该页播放（VT=1），第一页 `storage` 同步为深色且 VT 次数保持 2、无临时类/残留动画。
- 减弱/降级与并发：`reduced_motion=reduce` 上下文选深色 `vtCount=0`、主题/存储/焦点/菜单正确、无 reveal 类或伪元素动画；运行中由 no-preference 切为 reduce，过渡记录 `skipCalled=true`/`finished=true`，动画被取消且无 `::view-transition-new(root)` 残留；屏蔽 `document.startViewTransition` 时 `vtCount=0` 即时切换；模拟 `startViewTransition` 同步抛错与伪元素 `animate` 抛错均落正确终态、类清理、焦点回触发、控制台错误 0。快速连续切深色→浅色（首个过渡在约 65ms 处被第二个接替）最终为浅色、焦点与存储正确、两个过渡记录均结束且无类/动画残留。
- 窄屏：390×844 与 320×700 下浅/深方向流程正常，暂停中间帧圆心/半径分别为 `(320, 27.5)`/`876.968px`、`(250, 27.5)`/`717.465px`，均与 `.theme-trigger` 中心及最远角吻合；浅/深终态主题、存储、`aria-label`、焦点回触发一致，页面与 body 横向溢出均 0，主题按钮与用户菜单在视口内。关键截图已实际查看：`shots/A-1280-cross-dark-0ms.png`、`A-1280-cross-dark-120ms.png`、`A-1280-cross-light-120ms.png`、`A-1280-dark-final.png`、`A-390-cross-light-120ms.png`、`A-320-cross-light-120ms.png`、`A-390-light-final.png`、`A-390-dark-final.png`、`B-reduced-final-dark.png`、`G-rapid-second-120ms.png`。
- 实际入口（`http://127.0.0.1:8765/`）：用隐藏窗口脱离启动的 `node scripts/ops.mjs restart`（无选项，保持原模式；日志 `data/server-live-20261230-theme-reveal-800.out.log/err.log`）重启 PID 11292（父启动器 PID 25016 亦隐藏，均 `MainWindowHandle=0`）；`ops status --json` 为 `running=true`、`status=ok`、`database=ok`、`mode=lan`、`bindHost=0.0.0.0`、`authMode=password`、`port=8765`、`buildChanged=false`，健康接口 `webBuildId=mya9njf2-zqlx4wdp`；入口 HTML 引用最新 `assets/index-Sff2HxQ5.js` 与 `assets/index-Bf_G7vCo.css`，`/api/v1/auth/status` 为 password/lan 且未认证，err 日志仅两行 ops 重启提示、无错误。
- 未执行项：实际 `8765` 登录后的交互走查因未持有登录密码未执行（由同构建隔离免密实例覆盖，临时数据已删除）；Firefox/Safari 真机未执行（代码为特性检测 + 瞬时回退，单测覆盖无 API/抛错/减弱分支）；Electron 窗口实机未走查；未做 DevTools 10% 慢放或真实设备帧率采样，中间帧通过暂停 WAAPI 120ms 截图与像素核对，正常速度由 Playwright 流程与暂停后恢复播放验证。
