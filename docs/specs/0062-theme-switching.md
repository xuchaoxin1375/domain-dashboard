## SPEC-0062 面板主题切换（浅色 / 深色 / 跟随系统）

- 状态：Implemented（2026-12-30 用户确认：顶栏主题菜单、跟随系统默认 + 本机 `localStorage` 持久化、提供“跟随系统 / 浅色 / 深色”三项；实现与自验完成，AC-01..AC-05 VERIFIED，2026-12-30 用户验收通过）
- 日期：2026-12-30
- 关联：[主题切换设计说明](../design/theme-switching.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0017](0017-anchored-popover-panels.md)、[SPEC-0061](0061-secondary-popup-glass.md)、[SPEC-0063](0063-theme-switch-reveal.md)（后续主题切换扩散动画）

### 目标与用户结果

- 目标：为本地域名控制台增加浅色/深色主题支持，默认跟随系统外观，手动选择持久化在本机浏览器；全站所有页面与浮层共用同一套语义令牌切换。
- 用户/角色：在桌面浏览器、局域网手机/浏览器或 Electron 窗口中使用本地域名控制台的单一用户。
- 成功结果：顶栏右侧出现主题图标按钮，点击展开“跟随系统 / 浅色 / 深色”三项锚定菜单；选“深色”立即切换为完整可读的深色界面，选“浅色”回到当前浅色界面，选“跟随系统”按系统外观实时生效；刷新与同浏览器其他标签页保持偏好；不出现浅色残留区域、不可读文字、横向溢出或主题切换破坏交互状态。

### 范围

- 包含：
  - 新增主题偏好模型与本地存储 `domain-dashboard.theme.v1`（取值 `system`/`light`/`dark`、默认 `system`、非法/异常回退、跨标签页 `storage` 同步、`prefers-color-scheme` 实时监听、渲染前应用 `html[data-theme]` 与 `color-scheme`）。
  - 新增顶栏 `ThemeMenu` 图标触发器与 `AnchoredPopover` 三项单选菜单（`role="menu"`、`menuitemradio`/`aria-checked`、当前勾选、键盘/焦点/关闭/回焦、共享毛玻璃预设）。
  - `styles.css` 浅色令牌补齐与 `:root[data-theme="dark"]` 深色令牌覆盖，覆盖按钮前景、告警、状态徽标、表格行状态、骨架、代码块、开发面板、到期分布图与下拉箭头；`table-lab.css` 颜色改用语义令牌；`DashboardPage` 图表色块引用主题令牌。
  - `main.tsx` 渲染前初始化主题、`index.html` `color-scheme` 改为 `light dark`、图标库新增 `sun`/`moon`/`monitor`、Electron 主窗口初始底色跟随系统深浅以避免闪底。
  - 同步更新 `DESIGN.md`、`README.md`、`docs/specs/README.md`、设计说明与规格验证记录，并新增 `apps/web/test/theme.test.ts`。
- 不包含：
  - 不新增后端接口、设置表字段、数据库迁移、跨设备同步、登录/权限/CSRF 变化或桌面离线错误页主题。
  - 不做自定义主题色、逐组件覆盖、主题切换动画（主题切换圆形扩散动画由后续 [SPEC-0063](0063-theme-switch-reveal.md) 扩展）、对比度/透明度分档；不改变表格、筛选、选择作用域、导出、同步、弹窗动作与持久化协议。
  - 桌面离线错误页 `apps/desktop/static/error.html` 保持现有浅色静态页；供应商品牌标记与原始响应代码块保持固定配色。
- 后续阶段：无。
- 支持范围：本地 Web 控制台与 Electron 主窗口的 Web 内容（Chromium/Electron 及项目既有现代浏览器）；验证主视口 1280 与窄屏 390/320，含浅色/深色/跟随系统与系统浅/深设置。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 偏好只存在 `localStorage`，不写 URL、不写服务端、不改动任何既有偏好键/选择持久化键；有效值仅 `system|light|dark`。
  - 当前生效主题写入 `<html data-theme="light|dark">`，`style.colorScheme` 与 `color-scheme` 同步；`:root` 浅色默认不变，`:root[data-theme="dark"]` 覆盖深色令牌与阴影；`index.html` meta 为 `light dark`。
  - `initializeTheme()` 在 `main.tsx` 的 React 渲染前执行，覆盖登录/加载/错误等非 `AppShell` 页面；`storage` 事件只处理本键；`matchMedia` 变化仅在 `system` 偏好下改变生效主题。
  - 深色下正文/次要/辅助文字对实际表面 ≥4.5:1；主按钮前景使用 `--c-on-primary`（深色 7.84:1 / hover 9.54:1）、危险按钮使用 `--c-on-danger`（7.59:1）不再固定白字；状态徽标与告警前景对底色 ≥4.5:1 且保留既有文字/图标；`--c-border-strong` 深色对 `surface` ≥3:1（3.50:1）。浅色令牌值与既有外观保持。
  - 玻璃表面继续由唯一 `.glass-panel`/`.glass-panel-arrow`/`.glass-dock` 预设与主题派生的 `--glass-*` 提供；不新增模糊预设，不破坏无 `backdrop-filter`/减少透明/高对比实色回退。
- 错误与恢复：
  - 存储不可用/写入失败/读取抛错不崩溃：读取回退 `system`，写入失败当前会话仍生效，下次加载按系统默认；损坏值规范化 `system`。
  - 菜单点外/失焦关闭不抢焦点，Esc 与选择后关闭回焦触发按钮；选择只写一次、只应用一次；触发按钮保持挂载与可访问名。
  - 偏离主题的旧值不迁移、不清理其他键；回滚仅移除菜单接线与深色覆盖，旧版本忽略未识别存储键。
- 质量目标：`pnpm check`、`pnpm build`（含首屏预算）通过；新增主题单测通过；1280 与 390/320 两主题走查无页面横向溢出、无浅色残留、无控制台错误与意外服务端错误；`ops status --json` 保持原运行模式并加载最新构建。
- 正确结果依据：2026-12-30 用户请求“为面板提供主题切换支持(支持深色和浅色模式)”；随后的确认选择：入口为顶栏主题菜单（“跟随系统 / 浅色 / 深色”），默认跟随系统并实时响应，手动选择保存 localStorage、不改后端；`frontend-design` 深浅主题与对比度规则、`admin-console-design` 令牌与锚定菜单/毛玻璃规范、项目 `AGENTS.md` UI 验收与常驻服务保护。

### 验收条件

- AC-01 [MUST] Given 无存储偏好（或存储读取失败/非法值）且系统分别为浅色/深色，When 打开任意页面（含登录/加载/错误页），Then 偏好回退为 `system`，`<html data-theme>` 与 `color-scheme` 在渲染前设为对应浅/深生效值，令牌整体生效，页面可读且无崩溃；`prefers-color-scheme` 实时变化时跟随系统模式的生效主题随之更新，显式浅/深不受系统变化影响。
- AC-02 [MUST] Given 顶栏主题菜单，When 点击或键盘打开，Then 触发器有完整可访问名、`aria-haspopup="menu"`/`aria-expanded`/`aria-controls` 与当前主题图标；`AnchoredPopover` 在按钮下方（不足时翻转上方、视口夹取）展开 `role="menu"` 面板，含“跟随系统”“浅色”“深色”三个 `menuitemradio` 项，当前偏好项 `aria-checked="true"` 且有可见勾选图标，头部显示当前生效浅/深；打开聚焦选中项，方向键/Home/End 循环，Esc 与选择后关闭并回焦触发器，点外/失焦关闭不抢焦点。
- AC-03 [MUST] Given 菜单选择“浅色”“深色”或“跟随系统”，When 选择、刷新页面、切换路由或打开同源另一标签页，Then 选择立即全站生效并只写入 `domain-dashboard.theme.v1` 一次，菜单关闭回焦；刷新/新开页面恢复同一偏好与生效色，同源其他标签页通过 `storage` 事件同步；选择“跟随系统”后恢复实时系统跟随；写入失败时当前会话仍生效且无异常提示阻塞操作。
- AC-04 [MUST] Given 浅色与深色主题，When 走查登录/加载/错误、概览（含到期分布图/图例/账号健康）、域名（表格/卡片/筛选气泡/详情抽屉/批量条）、账号（表格/卡片/批量条/账号配置弹窗）、注册局查询/历史、名称服务器批次、设置页、锚定气泡/Toast/弹窗/抽屉，Then 所有主题相关色值来自语义令牌：浅色与改动前一致，深色表面/文字/边框/阴影/按钮前景/告警/状态徽标/图表色完整生效，无浅色残留；正文/辅助文字/按钮/徽标实际对比满足阈值，必要控件边界可辨；玻璃、减少透明度/高对比回退与既有交互/状态不回归，1280 与 390/320 无页面横向溢出。
- AC-05 [MUST] Given 实现完成，When 运行门禁与真实入口验收，Then `pnpm check` 与 `pnpm build` 通过，新增 `theme.test.ts` 覆盖偏好规范化/解析/存储异常/应用属性/主题菜单 SSR 契约；`DESIGN.md`、`README.md`、`docs/specs/README.md`、设计说明与规格记录同步；实际 `http://127.0.0.1:8765/` 按原 `lan`/`password` 模式重启并加载最新构建（`running=ok`、`buildChanged=false`），健康接口与页面渲染正常、控制台/服务端日志无意外错误；辅助回环实例走查浅/深/系统切换、刷新/跨标签页、1280/390/320 证据存仓库外并在规格登记。

### 风险与恢复边界

- 影响面：仅前端样式令牌、主题外部状态模块、顶栏组件、图标库与入口/构建 meta；Electron 仅调整主窗口初始背景色；不触及后端、数据库、API、设置、认证或运行模式。
- 风险等级：L2（跨全站样式与顶栏交互的主题改造）。风险来自硬编码浅色值遗漏、深色对比度/状态色不足、菜单焦点与顶栏窄屏拥挤；通过全量色值扫描、成对令牌对比核算、共享浮层交互与 1280/390/320 真实渲染走查控制。
- 恢复边界：无需数据迁移；回滚移除 `ThemeMenu` 接线、`theme.ts` 初始化与 `:root[data-theme="dark"]`/新增令牌覆盖即可恢复单浅色；已写入存储键对旧版本无影响。

### 设计说明

详见 [面板主题切换设计（浅色 / 深色 / 跟随系统）](../design/theme-switching.md)（含参考实现与复用清单、深色令牌成对值与对比度、菜单交互规格、机制图、状态边界与验证计划）。用户 2026-12-30 确认：顶栏主题菜单（跟随系统/浅色/深色三项）、默认跟随系统实时响应、手动选择存本机 `localStorage` 不改后端。

### 任务

- T-01：主题偏好模块、渲染前初始化与单测
  - AC：AC-01、AC-03、AC-05
  - 依赖：无
  - 范围：`apps/web/src/lib/theme.ts`、`apps/web/src/main.tsx`、`apps/web/index.html`、`apps/web/test/theme.test.ts`、`apps/desktop/src/main.ts`；不改后端
  - 完成：规范化/解析/存储/初始化/跨标签页/系统监听/useTheme；主窗口初始底色跟随系统；单测通过；入口渲染前应用
  - 验证：`theme.test.ts`、typecheck、Biome
  - 证据：`apps/web/test/theme.test.ts`；`pnpm check` 通过；隔离实例验证 `results-probe.json`/`results-edge.json`
  - 状态：VERIFIED
- T-02：语义令牌与全站深色覆盖
  - AC：AC-01、AC-04
  - 依赖：T-01
  - 范围：`apps/web/src/styles.css`、`apps/web/src/pages/table-lab.css`、`apps/web/src/pages/DashboardPage.tsx`、`apps/web/src/lib/icons.tsx`
  - 完成：`:root` 浅色令牌补齐、`:root[data-theme="dark"]` 覆盖、所有主题色值迁移/扫描无遗漏、图表/下拉箭头/阴影/代码块/状态与告警可读
  - 验证：色值扫描、对比度计算、两主题真实渲染走查
  - 证据：令牌扫描无缺失；对比度扫描 `results-contrast.json`（0 失败）；截图 `pages/`、`narrow/`、`shots/`
  - 状态：VERIFIED
- T-03：顶栏主题菜单与文档验收
  - AC：AC-02、AC-03、AC-04、AC-05
  - 依赖：T-01、T-02
  - 范围：`apps/web/src/components/ThemeMenu.tsx`、`apps/web/src/components/AppShell.tsx`、菜单样式、`DESIGN.md`、`README.md`、`docs/specs/README.md`、设计/规格记录
  - 完成：菜单交互/键盘/焦点/响应式；文档同步；`pnpm check`/`pnpm build` 通过；1280/390/320 浅/深/系统真实入口与隔离实例走查及证据记录
  - 验证：自动门禁、实际入口走查、截图与日志核对
  - 证据：`pnpm check`/`pnpm build` 通过；`results-*.json` 与截图目录；实际 8765 `ops status --json`（mode=lan/port=8765/authMode=password/buildChanged=false）
  - 状态：VERIFIED
  - 下一步：无（2026-12-30 用户验收通过，按仓库规范提交并同步）

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认跟随系统；`frontend-design` 深色规则 | `src/lib/theme.ts`、`main.tsx`、`styles.css` | `theme.test.ts` + 浏览器切换/模拟系统 | `results-probe.json`/`results-edge.json`/`results-narrow-light.json`；登录/错误/加载暗色截图 | VERIFIED |
| AC-02 | 用户确认顶栏主题菜单；`admin-console-design` 锚定菜单 | `ThemeMenu.tsx`、`AppShell.tsx`、菜单 CSS | SSR 单测 + 1280/390 浏览器键盘/焦点走查 | `theme.test.ts`、`results-probe.json`、`menu-390-dark.png` | VERIFIED |
| AC-03 | 用户确认 localStorage；`admin-console-design` 主题缓存 | `theme.ts`、`ThemeMenu.tsx` | 单测 + 浏览器刷新/跨标签页/存储异常 | `results-probe.json`、`results-edge.json` | VERIFIED |
| AC-04 | `frontend-design` 对比度/深色规则；现有设计令牌 | `styles.css`、`table-lab.css`、`DashboardPage.tsx` | 色值扫描/对比度核算 + 两主题页面/浮层截图走查 | 令牌扫描、`results-contrast.json`、`results-pages.json`、`pages/`/`narrow/` 截图 | VERIFIED |
| AC-05 | 项目 Spec/AGENTS 验收与常驻服务门禁 | 全量变更、文档与测试 | `pnpm check`、`pnpm build`、实际入口与隔离实例走查 | 门禁输出；`ops status --json`；`data/server-live-20261230-theme.*.log`；`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-theme-verify/` | VERIFIED |

### 规格变更记录

- 2026-12-30：初始规格，合并设计方向确认（顶栏主题菜单；默认跟随系统实时响应；本机 localStorage；三选项跟随系统/浅色/深色）；实现后按实际验证证据回写状态。
- 2026-12-30：实现与自验完成；补充窄屏顶栏收起规则（≤768px 实例文案、≤480px 胶囊）与深色输入边界 `--c-border-strong` 覆盖；按 `pnpm check`/`pnpm build`、隔离实例走查与实际 8765 重启证据将 AC-01..AC-05 标为 VERIFIED，整体状态 Implemented（待用户验收）。实际 8765 登录后的交互走查因无登录密码未执行，已记录未执行项。
- 2026-12-30：用户验收通过；状态收口为 Implemented（已验收），按仓库规范提交并同步。
- 2026-12-30：后续扩展 [SPEC-0063](0063-theme-switch-reveal.md) 为主题菜单切换补充圆形扩散动画；本规格的主题模型、存储键、令牌、菜单/焦点语义与既有验收结论不变。
