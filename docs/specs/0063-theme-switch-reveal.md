## SPEC-0063 主题切换圆形扩散动画

- 状态：Implemented（2026-12-30 用户请求“主题切换也可以适当引入动画，例如从开关为中心，扩散效果（涟漪？）”；采用 View Transitions 圆形扩散；实现与自验完成，AC-01..AC-04 VERIFIED，2026-12-30 用户验收通过；同日按用户反馈“动画可以慢一点”调慢扩散时长并经用户指定为 800ms，启用独立令牌 `--dur-theme-reveal`，实现与自验完成，2026-12-30 用户验收通过）
- 日期：2026-12-30
- 关联：[主题切换设计说明](../design/theme-switching.md)、[SPEC-0062](0062-theme-switching.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：在既有顶栏主题菜单切换主题时增加克制的圆形扩散动效，以主题触发按钮为中心揭示新主题，让深浅切换有明确的空间来源与连续感，同时不改变主题语义、持久化、菜单与焦点行为。
- 用户/角色：在桌面浏览器、局域网浏览器或 Electron 窗口中通过顶栏主题菜单切换浅色/深色/跟随系统的单一用户。
- 成功结果：从浅色选深色或从深色选浅色时，菜单先关闭，新主题从顶栏主题按钮中心以圆形涟漪扩散覆盖整页；动画约 800ms，不闪烁、不卡顿、不残留旧主题色块或菜单残影；减少动效或浏览器不支持时瞬时切换且终态正确。

### 范围

- 包含：
  - 仅在用户通过顶栏主题菜单选择会导致**生效主题变化**的选项时启用圆形扩散；以 `.theme-trigger` 中心为圆心，半径覆盖视口最远角。
  - 主题状态/存储与菜单接线：菜单先同步关闭并回焦触发按钮；在 View Transition 更新回调内同步提交偏好/生效主题与 React 状态；动画结束清理临时状态。
  - 动效技术使用 `document.startViewTransition` + `::view-transition-new(root)` 的 `clip-path: circle()` WAAPI 动画，旧快照无动画、新快照在上；时长使用独立令牌 `--dur-theme-reveal`（800ms，全屏揭示作为常规 320ms 过渡上限的显式例外），缓动使用既有 `--ease-emphasized`。
  - 减弱与降级：`prefers-reduced-motion: reduce`、缺少 `startViewTransition` 或动画执行失败时瞬时切换；运行中切到减少动效时跳过过渡并取消动画/清理监听；清理失败/并发过渡不残留临时类。
  - 同步更新 `DESIGN.md`、`README.md`、`docs/specs/README.md`、主题设计说明、本规格与 `apps/web/test/theme.test.ts`。
- 不包含：
  - 不新增动效设置入口、三态动效偏好存储或服务端配置；不改变主题偏好键 `domain-dashboard.theme.v1`、后端/API/数据库/Electron 主进程设置。
  - 不对初始加载、系统 `prefers-color-scheme` 自动变化、其他标签页 `storage` 同步或生效主题未变化的选项启用动画；不做页面路由切换、菜单开关、按钮点击涟漪等其它动效。
  - 不改变主题令牌/深色对比度、玻璃材质与回退、表格/筛选/选择作用域/弹窗交互和响应式布局；不改桌面离线错误页。
- 后续阶段：无。
- 支持范围：本地 Web 控制台与 Electron 主窗口 Web 内容；支持同文档 View Transitions 的现代浏览器走完整动效，不支持时走瞬时降级；验证主视口 1280 与窄屏 390/320，两种主题方向。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 主题偏好仍只写 `localStorage` 键 `domain-dashboard.theme.v1`，值仅 `system|light|dark`；动画不新增存储键、不改变偏好解析/异常回退/跨标签页同步。
  - 动画仅改变临时视觉呈现，不阻塞最终状态：无论动画完成、跳过、失败或不支持，`html[data-theme]`/`style.colorScheme`、菜单关闭、触发按钮焦点与存储值都必须与用户选择一致。
  - 旧快照 `::view-transition-old(root)` 与新快照 `::view-transition-new(root)` 禁用默认交叉淡出与混合模式，新快照裁切扩散且位于旧快照之上；圆心来自触发按钮矩形中心并夹取视口；半径由圆心到视口四个角的最大距离（`hypot(max(x, W-x), max(y, H-y))`）覆盖整页。
  - 动画时长/缓动优先读取 `getComputedStyle(document.documentElement)` 的 `--dur-theme-reveal`/`--ease-emphasized`，缺失时回退 800ms / `cubic-bezier(0.22, 1, 0.36, 1)`；仅新增主题揭示专用时长令牌并记录例外，不改其他动效预算。
  - 仅生效主题变化且由主题菜单触发时调用 View Transition；初始加载/系统变化/`storage` 事件直接更新，不触发动画。相同偏好或生效色不变的选项只更新偏好并关闭菜单，不启动动画。
  - 动画期间临时抑制普通元素颜色/背景过渡（避免新快照抓到旧色中间态），结束/失败/跳过时清理临时状态与减少动效监听；并发触发以最新过渡为准，旧过渡清理不破坏新过渡。
  - 菜单在创建旧快照前同步关闭，避免旧快照带出已关闭菜单残影；焦点仍在触发按钮；主题更新与 React 状态在 View Transition 回调内同步提交。
- 错误与恢复：
  - 无 `startViewTransition`、无 `Element.animate`、无效圆心/视口、`startViewTransition` 同步抛错或 `ready` 拒绝时直接落主题终态并清理临时类，不抛未处理异常，不弹出错误提示。
  - `prefers-reduced-motion: reduce` 初始为真时完全不创建 View Transition/WAAPI 动画；运行中变真时对当前过渡调用跳过并落新主题，清理监听。
  - 快速重复切换/过渡被打断时，最后一次选择决定主题与动画，最终无残留裁剪或 `theme-reveal-active` 类；存储写入失败仍保持既有“当前会话生效”语义。
- 质量目标：1280 与 390/320 主视口下列表/页面无横向溢出；中间帧与结束帧视觉稳定，无闪白/黑块/错层；正常动画期间与结束后无控制台错误、无未处理 Promise 拒绝、服务端日志无意外错误；`pnpm check` 与 `pnpm build`（含首屏预算）通过；实际入口保持原运行模式并加载最新构建。
- 正确结果依据：2026-12-30 用户请求“主题切换也可以适当引入动画，例如从开关为中心，扩散效果（涟漪？）”；`web-animation-guide` 的主题切换涟漪规范（View Transitions 圆形 `clip-path` 从触发点扩散、new 在上/old 无动画、无 API 或 reduced-motion 瞬时切换并保留终态）；`frontend-design` 工具界面动效预算（常规过渡 ≤320ms、不弹跳、减弱偏好保留终态；本次按用户反馈将全屏揭示 800ms 以独立令牌记录为显式例外）；项目 `AGENTS.md` 的 UI 验收与常驻服务保护规则。

### 验收条件

- AC-01 [MUST] Given 浏览器支持同文档 View Transitions 且未要求减少动效，When 通过顶栏主题菜单选择会改变生效主题的选项（浅色↔深色，或切换到跟随系统后生效色变化），Then 菜单在旧快照捕获前关闭并回焦 `.theme-trigger`；以该按钮中心为圆心对 `::view-transition-new(root)` 做 `clip-path: circle(0 → 最远角半径)` 扩散，旧快照保持静态无淡出/混合且新快照在上；动画时长与缓动来自 `--dur-theme-reveal`（800ms）/`--ease-emphasized`，结束后新主题完整生效、临时类与动画清理、无菜单残影；选择后偏好仍只写入一次且终态与无动画时一致。若当前偏好与目标偏好生效色相同（如跟随系统浅色→浅色），Then 不启动动画但仍更新偏好/关闭菜单/回焦。
- AC-02 [MUST] Given `prefers-reduced-motion: reduce` 已生效、浏览器缺少 `startViewTransition` 或动画调用失败、或过渡期间系统切换为减少动效，When 用户选择会改变主题的选项，Then 不创建或立即跳过圆形扩散并直接得到正确主题终态；菜单关闭、焦点回焦、存储值与 `html[data-theme]`/`color-scheme` 正确，不残留 `theme-reveal-active` 类、临时动画或媒体监听，不产生控制台错误/未处理拒绝。动画来源无效或 `startViewTransition` 抛错时同样安全回退。
- AC-03 [MUST] Given 既有主题功能与页面，When 走查初始加载、跟随系统实时变化、其他标签页 `storage` 同步、主题菜单键盘/点外/失焦/Esc 与存储异常，以及 1280/390/320 页面，Then 非菜单触发的主题变化不播放扩散动画；既有偏好、跨标签页、菜单与焦点语义不回归；动画期间临时禁用普通元素颜色过渡并在结束/失败后恢复；浅/深终态与此前验收一致，页面无横向溢出、无浅色残留/错层、无控制台与服务端错误。
- AC-04 [MUST] Given 实现与文档完成，When 运行全套门禁并在同构建隔离免密实例上做浏览器动效证据（暂停中间帧截图、动画参数/圆心/半径/时长、减少动效、无 API 降级、同生效色跳过、快速切换清理、1280/390/320 与两主题方向）并重启实际入口 `http://127.0.0.1:8765/`，Then `pnpm check` 与 `pnpm build` 通过，证据存仓库外并在 RTM 登记，实际入口保持 `lan`/`password`/`port=8765` 与最新构建且日志正常；`DESIGN.md`、`README.md`、`docs/specs/README.md`、设计说明与本规格同步。

### 风险与恢复边界

- 影响面：前端主题状态模块、主题菜单组件、主题切换 CSS 与相关单测/文档；不触及后端、数据库、API、认证、运行模式或桌面主进程。
- 风险等级：L1（局部交互增强，但涉及 View Transition 生命周期、减弱偏好与并发清理）。风险来自不支持环境、减少动效、动画干扰焦点/菜单或临时样式残留；通过能力检测、超时/拒绝兜底、清理令牌与浏览器实测控制。
- 恢复边界：无需数据迁移；移除 `theme-transition.ts` 接线、View Transition CSS 与菜单调用即可回到 SPEC-0062 的瞬时切换；存储键与主题令牌完全不变。

### 设计说明

详见 [面板主题切换设计（浅色 / 深色 / 跟随系统）](../design/theme-switching.md) 的“主题切换扩散动画（2026-12-30 补充）”一节，包含技术选型、圆心/半径计算、生命周期与降级清理、替代方案取舍和 Mermaid 机制图。

### 任务

- T-01：主题扩散工具与单测
  - AC：AC-01、AC-02
  - 依赖：无
  - 范围：`apps/web/src/lib/theme-transition.ts`、`apps/web/test/theme.test.ts`；不改主题令牌与后端
  - 完成：圆心/夹取/半径/解析与运行器；支持、无 API、减少动效、抛错、运行中 reduce 取消动画与清理分支有单测
  - 验证：`pnpm --filter @domain-dashboard/web test`、typecheck、Biome
  - 证据：`apps/web/test/theme.test.ts`（web 271 项通过）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：顶栏菜单接线、同步提交与样式清理
  - AC：AC-01、AC-02、AC-03
  - 依赖：T-01
  - 范围：`apps/web/src/lib/theme.ts`、`apps/web/src/components/ThemeMenu.tsx`、`apps/web/src/styles.css`
  - 完成：菜单选择会变生效色时启动圆形扩散（时长读取 `--dur-theme-reveal` 800ms），先同步关菜单回焦；同生效色/系统/跨标签页不触发；旧/新快照规则、过渡抑制、清理与 reduce 取消生效
  - 验证：单测 + 浏览器暂停帧/参数/像素/状态检查
  - 证据：`dd-theme-reveal-verify/results.json`（94 项检查 0 失败）；`shots/A-1280-cross-*.png`、`shots/G-rapid-second-120ms.png`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：浏览器动效验收、文档同步与实际入口交付
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：T-01、T-02
  - 范围：`DESIGN.md`、`README.md`、`docs/design/theme-switching.md`、`docs/specs/README.md`、本规格；仓库外验证脚本与证据
  - 完成：自动门禁/构建通过；中间帧截图与参数断言、降级/减弱/跳过/快速切换/跨标签页/窄屏 1280/390/320 实测；8765 按原模式重启并加载最新构建；文档同步
  - 验证：`pnpm check`、`pnpm build`、隔离实例 Playwright 走查、8765 重启复核
  - 证据：`pnpm check`/`pnpm build` 输出；`dd-theme-reveal-verify/`；`ops status --json`（mode=lan/port=8765/authMode=password/buildChanged=false）；`data/server-live-20261230-theme-reveal-800.*.log`
  - 状态：VERIFIED
  - 下一步：无（2026-12-30 用户验收通过，按仓库规范提交并同步）
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户请求；`web-animation-guide` 主题涟漪；`frontend-design` 动效预算（全屏揭示显式例外写入项目令牌） | `theme-transition.ts`、`theme.ts`、`ThemeMenu.tsx`、`styles.css` | 单测 + 浏览器暂停中间帧/动画参数/焦点/像素检查 | `theme.test.ts`；`dd-theme-reveal-verify/results.json`（800ms、120ms progress 0.5540、像素 100%/100%）；`shots/A-1280-cross-dark-0ms/120ms.png`、`A-1280-cross-light-120ms.png`、`A-1280-dark-final.png` | VERIFIED |
| AC-02 | `web-animation-guide` 减弱与兼容回退 | `theme-transition.ts`、`theme.ts`、`styles.css` | 单测 + 浏览器 reduce/无 API/运行中 reduce/抛错/并发 | `theme.test.ts`；`results.json` 中 reduced/无 API/throw/animateThrow/runtime_reduce/rapid 检查；`shots/B-reduced-final-dark.png` | VERIFIED |
| AC-03 | 项目 UI/主题回归门禁；SPEC-0062 | `ThemeMenu.tsx`、`theme.ts`、`styles.css` | 浏览器回归/非菜单触发/窄屏/控制台日志 | `results.json` 中 same-effective/system/cross-tab/narrow/probe 检查；`shots/A-390/320-*.png` | VERIFIED |
| AC-04 | 项目 Spec/AGENTS 门禁与常驻服务规则 | 全量变更与文档 | `pnpm check`、`pnpm build`、隔离实例走查与实际入口重启复核 | `pnpm check` 通过；web 271；`pnpm build`（index-Sff2HxQ5.js / index-Bf_G7vCo.css）；`dd-theme-reveal-verify/`；`ops status --json` 与 `data/server-live-20261230-theme-reveal-800.*.log` | VERIFIED |

### 规格变更记录

- 2026-12-30：初始规格。用户请求为主题切换引入适当动画，示例“从开关为中心，扩散效果（涟漪）”；采用 View Transitions 圆形扩散方案；记录 AC/任务/RTM。
- 2026-12-30：实现与自验完成；补充运行中 reduce 同步取消 WAAPI 动画与监听清理、快速切换清理验证；按 `pnpm check`/`pnpm build`、94 项隔离实例检查（0 失败）与实际入口重启证据将 AC-01..AC-04 标为 VERIFIED，整体状态 Implemented（待用户验收）。实际 8765 登录后的交互走查因无登录密码未执行，已记录为未执行项。
- 2026-12-30：用户验收通过；状态收口为 Implemented（已验收），提交并同步。
- 2026-12-30：用户反馈“动画可以慢一点”；将主题扩散时长由 280ms 调至 520ms，新增独立令牌 `--dur-theme-reveal` 并记录全屏揭示的 320ms 常规上限例外；更新单测、94 项浏览器复验、文档与实际入口（构建 index-D6hQF0aW.js / index-D82HciJd.css）；AC-01 证据更新为 520ms，整体自验完成、待用户复验。
- 2026-12-30：用户复验后指定 800ms；将 `--dur-theme-reveal` 调整为 800ms，更新回退默认值、单测、94 项浏览器复验（暂停 120ms 帧）与文档；实际入口重启加载 index-Sff2HxQ5.js / index-Bf_G7vCo.css；整体自验完成、待用户验收。
- 2026-12-30：用户验收通过 800ms 版本；状态收口为 Implemented（已验收），提交并同步。
