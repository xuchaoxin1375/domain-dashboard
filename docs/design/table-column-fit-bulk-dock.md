# 表格列宽自适应与批量操作浮条主题材质设计

- 状态：Implemented（2026-12-29 用户确认范围：落地 skills `851a7e3` 列宽自适应与 `63c36cb` 批量操作浮条材质；列宽自适应仅覆盖域名、账号、注册局查询结果三张带显示选项的主表，未接入的其他可调列表格保留双击恢复默认；2026-12-30 按用户反馈先去除玻璃染色/底色对比度阈值，再按用户要求直接复用参考稿经典四层毛玻璃结构、去掉复杂设计；实现、自动化与 8765 实际入口自验完成，待用户验收）
- 日期：2026-12-29
- 关联：[SPEC-0058](../specs/0058-table-column-fit-bulk-dock.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

## 背景与问题

- skills 今日更新两项表格规范：列宽自适应（最适合列宽）与批量操作浮条（Bulk Action Dock）主题化材质。
- 当前三张带显示选项的主表（域名表、账号表、注册局查询结果表）共用 `ColumnResizer` 与 `DisplayPanel`：双击分隔线只恢复默认宽度，显示选项“列宽”页签只有只读宽度值，用户要把含长域名/注册商/说明的列调到“当前页刚好容纳”只能反复拖动。
- 改造前 `.bulk-bar` 使用 `background: var(--c-text)` + 白色文字的深色反相条，与项目浅色单主题的 Cloudflare-inspired 表面不一致，也不满足新规范的主题一致、磨砂/实色回退、文本对比度与 `role="toolbar"` 语义要求。
- 其他可调列宽表格（注册局历史、同步范围弹层、账号导入两表、导入预览、Openprovider/NameSilo 账单、名称服务器批次结果）不在本次列宽自适应范围；`ColumnResizer` 未传 `onAutoFit` 时保留双击恢复默认的兼容行为。

## 目标与用户结果

- 在域名、账号、注册局查询结果三张主表的“显示选项 → 列宽”页签中，可逐列点击“最适合”或顶部“全部自适应”，按表头与当前页已渲染数据行自然内容宽度一次计算并写入现有列宽偏好，立即作用于表格与面板宽度值。
- 双击表格视图可见列的列宽分隔线，按当前页内容自适应为最适合列宽；`Enter` 与底栏“恢复默认列宽/恢复全部默认”仍恢复设计默认宽度。
- 隐藏列在列宽页签标注“（隐藏）”且单列“最适合”禁用；“全部自适应”只处理当前可见列并保持隐藏列原宽度、显隐与顺序；卡片视图与加载中/无表格数据时所有自适应入口禁用并在面板内显示可见原因。
- 四条批量浮条（域名页、账号页、注册局查询结果、注册局查询历史）统一直接复用参考稿经典四层毛玻璃结构（`surface` 35% 半透明白底无染色 + `blur(16px) saturate(150%)` + 1px 中性细边 + 单层柔影与 inset 顶部高光），保留现有动作、选择作用域、停靠位置与回退逻辑；无磨砂能力、减少透明或高对比需求时回退不透明主题实色。玻璃可见性以真实页面中背后内容经过时的模糊与干净边缘判断，不使用玻璃底色与白底的对比度阈值。

## 非目标

- 不改其他可调列宽表格的交互或新增列宽自适应入口；不新增 `TableLabPage` 功能。
- 不新增“自动宽度”偏好字段或存储键，不改列宽、显隐、顺序的持久化结构；不把最适合结果写回默认宽度或列规格。
- 不修改列宽拖动/键盘/取消/排序/列序/选择/筛选/导出/批量业务语义；不修改批量条动作集合与顺序（不重新加入已由 SPEC-0056 移入“选择范围”菜单的“反选当前页”）。
- 不修改后端、API 契约、数据库、设置项、认证或服务运行模式；不引入深色主题或主题切换，沿用项目浅色单主题令牌。

## 参考实现与复用清单（动手门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx) 的三页签显示选项与 `AnchoredPopover` 外壳；[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) / [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) / [`WhoisResultTable.tsx`](../../apps/web/src/components/WhoisResultTable.tsx) 的 `.data-table` + `ResizableColgroup` + `ColumnResizer` + `useColumnOrderDrag` 表头协议；[`styles.css`](../../apps/web/src/styles.css) 的 `.display-*`、`.bulk-bar` 与 `.btn-*` 基线；同级项目 cf_dashboard 的列宽自适应实现作为口径对照（不直接复制其选择器） |
| 复用原语 | `AnchoredPopover`（360px 三段式气泡、箭头、点外/Esc/回焦）、`ColumnResizer`、`ResizableColgroup`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnOrderDrag`（表头已提供 `data-column-key`）、`TablePrefsController` / `useColumnWidths`、`clampColumnWidth`、`Icon`、`.btn` 主题按钮、`.sr-only`、`.display-guide` 信息卡、`aria-live` 状态区；`.bulk-bar`/`.bulk-count`/`.bulk-sub`/`.bulk-actions`/`.page-with-bulk` 停靠与布局保持不变 |
| 新增实现 | 共享 `components/table/column-fit.ts`（离屏自动布局测量，移除固定列/列组/把手后按 `th[data-column-key]` 与当前页行取自然宽度并向上取整）；共享 `components/table/useColumnAutoFit.ts`（`fitColumn(key)` / `fitVisible()`，按列 `min/max` 夹取并调用 `setWidth`）；`ColumnResizer` 可选 `onAutoFit`（未传时双击恢复默认）；`DisplayPanel` 可选 `fit`/`fitUnavailableReason`、列宽页签“全部自适应”/每列“最适合”/隐藏标注/可见禁用原因/播报；`.display-width-*`、`.display-fit-*` 共享样式；`.bulk-bar` 挂载 `.glass-dock` 共享预设、`:root --glass-*` 令牌与预设类统一回退（`@supports not`/`prefers-reduced-transparency`/`prefers-contrast`）；三条主表 Page/Table 接线 `tableRef` 与 `onAutoFit`；四处 `.bulk-bar` 容器的 `role="toolbar"`/可访问名 |
| 与参考实现的差异 | 项目表格固定列为 `.col-check`/`.col-filler`/`.col-actions`（不是参考的 `.check-cell` 等），测量克隆需按项目类名移除固定列；项目列配置与持久化在 `table-prefs.ts` 的 `widths`，不自建偏好；项目是浅色单主题，只定义浅色共享 `--glass-*` 令牌/`.glass-dock` 预设与回退，不引入深色块；域名/账号页存在卡片视图切换与加载占位，`fitUnavailableReason` 由宿主按视图/加载/无表格数据计算并在面板中显示可见原因 |

## 列宽自适应机制

```mermaid
flowchart TD
  U1["用户双击可见列分隔线"] --> CR["ColumnResizer.onAutoFit"]
  U2["用户点击每列“最适合”或顶部“全部自适应”"] --> DP["DisplayPanel 列宽页签"]
  DP -->|"隐藏列单列按钮禁用"| H["不测量、不改宽度，可见原因"]
  DP -->|"卡片/加载/无表格数据"| H
  CR --> FIT["useColumnAutoFit"]
  DP --> FIT
  FIT --> CHECK{"表格 ref 已连接且可见？"}
  CHECK -- "否" --> FAIL["fitColumn 返回 null / fitVisible 返回 0，不写宽度并播报"]
  CHECK -- "是" --> CLONE["克隆当前表格到离屏自动布局容器，移除 caption/colgroup/把手/固定列，重置单元格宽度与定位"]
  CLONE --> MEASURE["按 thead th[data-column-key] 与当前页已渲染单元格取自然宽度最大值并向上取整"]
  MEASURE --> CLAMP["clampColumnWidth 夹取到该列 min/max"]
  CLAMP --> SET["调用 prefs.setWidth 写入现有 widths 偏好"]
  SET --> SYNC["表头/colgroup/表格 min-width/面板当前宽度值与 aria-live 更新"]
```

- **默认列宽与最适合列宽**：默认列宽来自 `TABLE_COLUMNS` / `ACCOUNT_TABLE_COLUMNS` / `WHOIS_RESULT_COLUMNS`；最适合列宽只按表头与当前页已渲染数据行测量一次，向上取整并夹取 `min/max`，结果作为普通像素值写入 `widths`，不新增存储字段、不覆盖列配置默认宽度，也不随筛选/分页/窗口自动重算。
- **测量范围**：只读取当前页 DOM，不请求接口、不计入其他页或筛选外内容；固定列（选择列、填充列、操作列）与隐藏列不参与；克隆前原始表格完全只读，测量容器移除前不修改页面状态。
- **入口分工**：列宽页签每列“最适合”只改目标可见列；顶部“全部自适应”只改当前渲染的可见列；隐藏列保留原宽度、显隐与顺序；双击分隔线与同列按钮共用同一控制器，结果一致，焦点留在分隔线且不误触排序/列序拖动；`Enter` 与底栏恢复动作仍恢复默认列宽。
- **禁用原因**：卡片视图提示“当前为卡片视图，切换到表格视图后可用”；加载中按访问页提示“正在读取域名/账号，加载完成后可用”；无表格数据提示“当前没有可调整列宽的表格数据”；隐藏列行标注“（隐藏）”且该列按钮禁用；未提供 `fit` 时提示“当前表格不支持自适应列宽”。原因显示在面板内 `role="note"` 并通过 `aria-describedby` 关联，不只靠 title 或置灰；禁用态不测量、不改宽。
- **宿主接线**：`DomainTable` 由 `DomainsPage` 持有 `tableRef` 与 `useColumnAutoFit`（`TABLE_COLUMNS`），向表头和 `DisplayPanel` 共享；`AccountsPage` 对 `ACCOUNT_TABLE_COLUMNS` 同理并传卡片/空数据原因；`WhoisResultTable` 由 `WhoisResultPanel` 持有 `tableRef` 与控制器（`WHOIS_RESULT_COLUMNS`），批量查询与历史详情共用同一面板与原因（空结果时禁用）。
- **失败与回滚**：无表格、隐藏/固定列、测量为空或异常时不写宽度；`setWidth` 仍经过既有 `clampColumnWidth`；回滚可移除 `onAutoFit`/`fit` 接线恢复双击恢复默认与只读列宽页签，不动持久化数据。

## 批量操作浮条主题材质

- **适用范围**：域名页 `.bulk-bar`、账号页 `.bulk-bar`、注册局查询结果与注册局查询历史 `.bulk-bar` 共用同一套样式与语义；动作、计数文案、选择作用域、停靠位置、批量条与表尾/Toast 避让关系不变。2026-12-30 后续：[SPEC-0060](../specs/0060-mobile-bulk-action-dock.md) 与 [手机端批量操作浮条紧凑化与按需动作菜单设计](mobile-bulk-action-dock.md) 将窄屏 `≤800px` 的旧多行换行改为紧凑摘要 +“操作”按钮与按需上方锚定菜单；[SPEC-0061](../specs/0061-secondary-popup-glass.md) 与 [二级菜单与锚定浮层毛玻璃材质设计](glass-secondary-popups.md) 将同一经典四层配方扩展至非模态二级菜单/锚定浮层，并把毛玻璃规范统一为**唯一毛玻璃定义**：`.glass-panel, .glass-panel-arrow, .glass-dock` 共用同一 Glassmorphism 玻璃拟态配方（透明底色叠加 58%→36%→24% 主题 `surface` 渐变填充、顶部径向高光 `radial-gradient(70% 50% at 12% 0%, rgba(255,255,255,0.55) 0%, transparent 70%)` 与底部白色高光、`backdrop-filter: blur(16px) saturate(160%)`、1px 白色亮边 `rgba(255,255,255,0.533)`（深色主题 0.18）与双层柔影 `0 26px 52px -24px rgba(5,10,20,0.55), 0 3px 10px rgba(5,10,20,0.18)`，2027-01-01 按用户选择由 50% 中性档改为 Glassmorphism 原型方案），不按浮条/菜单分档（`.bulk-bar`、菜单与箭头只挂预设类，不再保留 `--dock-bg`/`--glass-panel-bg` 等玻璃别名或面板专用令牌），预设类统一回退；本设计的浮条外观、回退与桌面按钮布局不变，可读性最终解释权归用户。本文件后续 35% 外观/对比度验收记录仅代表 SPEC-0058 当时版本，当前实现与验收以 SPEC-0061 / 玻璃拟态设计说明的最终调整记录为准。
- **语义**：四个容器使用 `role="toolbar"` 与可访问名称（保留“批量操作”“账号批量操作”，结果/历史设为“注册局查询结果批量操作”“注册局查询历史批量操作”），保留按钮可访问名与顺序；结果/历史的已选计数继续通过 `sr-only` 状态区或可见摘要提供。
- **直接复用参考稿经典四层配方**：参考 HTML 的经典毛玻璃 `panel--frosted` 只有四项——单一半透明中性底、`backdrop-filter: blur(16px) saturate(150%)`、1px 描边、单层外阴影 + `inset 0 1px 0 rgba(255,255,255,0.30)` 顶部高光，没有额外渐变、伪元素、多层阴影或颗粒。项目直接沿用该结构，仅做浅色主题必需的最小映射并由共享 `.glass-dock` 预设统一应用：`--glass-bg: color-mix(in srgb, var(--c-surface) 35%, transparent)`（计算值 `color(srgb 1 1 1 / 0.35)`，把参考深底上的白 10% 映射为浅底上可读且能透出背后内容的白色 35%）；`--glass-border` 与 `--glass-solid-border` 为 `color-mix(in srgb, var(--c-text) 14%, transparent)`（参考白描边在浅底不可见，换成中性细线）；`--glass-shadow` 为 `0 8px 32px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.3)`（沿用参考 `0 8px 32px` + inset 高光结构，外阴影不透明度按浅底调轻）；`--glass-solid-shadow` 为 `0 8px 24px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.3)`；`--glass-backdrop: blur(16px) saturate(150%)`。`background` 只设单色半透明底、`background-image` 为 `none`；玻璃底不混入 `--c-primary`/`--c-primary-soft` 或灰色 tint，边框/阴影全部中性；透出的颜色仅来自背后真实表格内容。
- **可见性判据**：不在模糊材质上套用“玻璃底复合色与白底对比度 ≥1.15:1”之类阈值，也不为凑阈值给玻璃染色；白底空内容上毛玻璃偏含蓄是正常结果。可见性在真实页面中观察表格行/徽标/选中行从浮条后经过时是否呈现柔和背景模糊与干净玻璃边缘，并对比正常态与 `prefers-reduced-transparency` 回退态的可见差异。对比度只用于核对文字、图标与控件在浅色页面承载面（页面底/白底/主色浅底）与真实页面截图中的可读性，不把模糊材质生搬硬套到单一最差颜色。
- **材质令牌**：材质集中在 `:root --glass-*`（`--glass-bg`、`--glass-bg-gradient`（58%→36%→24% 主题表面渐变）、`--glass-highlight`、`--glass-solid-bg`、`--glass-border`/`--glass-solid-border`、`--glass-shadow`/`--glass-solid-shadow`、`--glass-backdrop: blur(16px) saturate(160%)`）与 `.glass-dock` 预设；`.bulk-bar` 仅保留 `--dock-ink`/`--dock-muted`/`--dock-hover` 文字与交互令牌，不再自行声明玻璃背景/边框/阴影/模糊或 `--dock-bg` 等玻璃别名；不使用 `--dock-tint`/`--dock-grain`/`--dock-sheen`；玻璃拟态背景渐变与高光由共享预设提供，浮条自身不另写背景图或固定反相黑底/白字。
- **对比与按钮**：浮条正文使用 `--c-text`，辅助文本使用 `color-mix(in srgb, var(--c-text) 85%, var(--c-text-2))`（12px 小字对浅色页面承载面实测 13.84:1）；保留 `.btn-primary` 主题蓝底白字（7.08:1）、`.btn-secondary` 白底深字与边框（16.5:1）、禁用态显式使用主题弱底/深色文本且 `opacity: 1`（5.23:1），已选计数 15.10:1，不靠整体透明度压暗文字；自定义 `aria-disabled` 原因气泡沿用 `ActionLimitButton`，不新增原生 `title` 双提示。
- **回退**：`@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))`、`@media (prefers-reduced-transparency: reduce)` 与 `@media (prefers-contrast: more)` 通过共享预设类 `.glass-panel`/`.glass-dock` 与 `.glass-panel-arrow` 统一切换为不透明主题实色背景（`--glass-solid-bg`）、移除背景图与模糊、加实色边框与阴影；高对比下加强边框。Toast 令牌与样式不改动。
- **边界**：保持项目现有批量条动作顺序与集合（本变更不重新加入“反选当前页”；该动作在项目 SPEC-0056 中由工具栏“选择范围”菜单承接），不改变批量动作请求、确认或选择语义；不改变卡片/窄屏停靠规则。

## 验证计划

- 自动化：新增 `column-fit` / `DisplayPanel` 相关单测（测量/夹取/隐藏列与禁用原因渲染；`ColumnResizer` 回退契约）；运行 `pnpm check`、`pnpm build`（含首屏预算）与改动文件 Biome。
- 实际入口 `http://127.0.0.1:8765/`（保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`）：保模式加载最新构建，在 1280 宽实际走查三张主表：列宽页签单列/全部自适应与 hidden 禁用、双击自适应与焦点保持、Enter/底栏恢复默认、刷新持久化、卡片视图禁用与原因；走查四处批量浮条外观/`role="toolbar"`/文本与按钮对比度、无 `--dock` 回退/`prefers-reduced-transparency`/`prefers-contrast`（浏览器模拟）及窄屏/Toast/表尾不遮挡；页面横向溢出 0、浏览器控制台错误 0、服务端日志无 error；截图与量测保存仓库外证据目录。
- 文档：同步 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`AGENTS.md`、`README.md`、`docs/design/display-options-tabs.md`（指示后续取代关系）与 `docs/specs/README.md`。

## 验证记录（2026-12-30，自验完成，待用户验收）

- 自动化（最终参考稿四层毛玻璃 · 35% 通光）：`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0（shared 14 文件/83 项、server 72 文件/526 通过 + 2 skipped、desktop 5 文件/21 项、web 48 文件/241 项（含新增 `display-panel-fit.test.ts` 4 项）、ops 30、windows 5、electron 6）；`pnpm build` 退出码 0，`check-budget` 通过（`assets/index-DsyE8KB7.js` 373.66 kB minified / 114.94 kB gzip）；`styles.css` Biome 0 error（仅既有 warning）；移出仓库内既有未跟踪参考稿后，全仓 `pnpm check` 退出码 0（含 typecheck、全量测试与 Biome），证据 `pnpm-test-white.log`、`pnpm-check-final-clean.log`、`biome-styles-clear.log`、`pnpm-build-clear.log`。
- 实际入口（`http://127.0.0.1:8765/`，`node scripts/ops.mjs restart` 保模式加载最新构建：`running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 46280 `MainWindowHandle=0`，服务端监听 `0.0.0.0:8765`；页面 `meta[name=web-build-id]`=`my9ghubu-tmxgi2km`；`server-live-20261229-column-fit.err.log` 仅 ops 停止/启动记录，当前 PID 46280 的 out 日志无 4xx/5xx 或错误级别）：
  - 列宽自适应 74/74 项检查通过（`column-fit-results.json`，console/page error 与 ≥400 响应 0、非 GET 请求 0），覆盖域名/账号/注册局查询结果三张表：默认列宽与配置一致；单列“最适合”只改目标列并夹取 min/max，隐藏列保持原宽度且行标注“（隐藏）”/按钮禁用；全部自适应同步表格、面板宽度值与 `widths` 存储并只改可见列，重复触发稳定；双击分隔线与同列按钮结果一致且焦点留在分隔线、`aria-sort` 与 `columnOrder` 不变；`Enter` 恢复默认宽度且不影响其他列；刷新持久化；底栏“恢复默认列宽”回到全部默认；域名/账号卡片视图禁用全部自适应入口并显示“当前为卡片视图，切换到表格视图后可用”，禁用态点击不改宽度。实测 fit-all 宽度（双击结果一致）：域名 `domain 210 / status 184 / accountStatus 124 / expiry 120 / provider 132 / account 240 / nameservers 202 / autoRenew 84 / locked 70 / lastSync 136`（隐藏 `privacy 78` 不变）；账号 `account 306 / loginName 256 / email 251 / name 128 / provider 140 / status 148 / domainCount 96 / lastSync 136 / skipSync 148`（经 UI 隐藏 `externalId 140` 不变）；注册局结果 `domain 182 / status 104 / registrar 140 / expiresAt 104 / source 92 / message 180 / registry 140 / createdAt 104 / updatedAt 104 / nameservers 160 / statuses 160 / abuseEmail 160 / dnssec 84 / fetchedAt 152 / durationMs 84`（隐藏 `whoisServer 180` 不变）。
  - 列宽自适应补充 7/7 项通过（`column-fit-extra-results.json`、`narrow-panel-results.json`）：域名页延迟 `/api/v1/domains` 加载时“显示选项 → 列宽”显示“正在读取域名，加载完成后可用”并禁用全部自适应，加载完成后恢复可用（仅隐藏列禁用）；注册局结果搜索无匹配时表格卸载并显示“当前没有可调整列宽的表格数据”，全部自适应禁用；390 视口三张表显示选项面板均在视口内、列宽控件无越界且页面横向溢出 0。
  - 批量操作浮条 54/54 项检查通过（`bulk-dock-results.json`）：域名、账号、注册局查询结果、注册局查询历史四条浮条及 390 域名卡片视图均渲染 `role="toolbar"` 与对应可访问名称，直接复用参考稿的经典四层毛玻璃：`background-image: none`（无渐变/颗粒/伪元素）、纯白半透明底 `color(srgb 1 1 1 / 0.35)`（通道差 0，无着色）、`blur(16px) saturate(1.5)`、1px 中性细边 `color(srgb 0.113725 0.121569 0.137255 / 0.14)`、单层柔影 `0 8px 32px rgba(0,0,0,0.18)` 与 `inset 0 1px 0 rgba(255,255,255,0.3)` 顶部高光（阴影颜色全为中性灰阶），非反相黑条（35% 透明底可透出表格行模糊内容）；浅色承载面对比度实测（`extra-contrast.json`，35% 透明）：已选计数 15.10:1、主按钮 7.08:1、次按钮 16.5:1、辅助文字 13.84:1、禁用按钮 5.23:1，满足正文/按钮 ≥4.5:1；域名/账号滚动到底部时浮条位于吸底表尾上方不重叠；模拟 `prefers-reduced-transparency: reduce` 与 `prefers-contrast: more` 时回退不透明实色、移除背景图与模糊（高对比加强边框）；样式表含 `@supports not` 无 `backdrop-filter` 的 `.bulk-bar` 实色回退规则；既有动作、选择与停靠行为不变，Toast 令牌未改动。可见性不采用玻璃底色与白底的对比度阈值，按真实页面表格行在浮条后透出的模糊与干净边缘验收。
  - 截图（已实际查看，仓库外 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-column-fit-dock-evidence/`）：本轮实际入口截图 `domains-1280-bulk-dock.png`、`accounts-1280-bulk-dock.png`、`whois-result-1280-bulk-dock.png`、`whois-history-1280-bulk-dock.png`、`domains-390-390-bulk-dock.png`、`domains-1280-bulk-dock-reduced-transparency.png` 及列宽截图 `domains-1280-fit-after.png`、`accounts-1280-fit-after.png`、`whois-1280-fit-after.png`、`accounts-1280-card-fit-disabled.png`、`domains-1280-loading-fit-disabled.png`、`whois-1280-empty-fit-disabled.png`、`domains-390-fit-panel.png` 等。
- 未运行项与原因：无 `backdrop-filter` 通过浏览器样式表规则检查验证，未在真实不支持该属性的旧浏览器中实测（当前环境 Chromium 均支持）；Firefox/Safari 与真实触屏/读屏设备未实测。
- 文档：`DESIGN.md`、`AGENTS.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/display-options-tabs.md`、`README.md`、`docs/specs/README.md`、本设计/SPEC-0058 已同步；仓库内既有未跟踪参考稿 `docs/references/` 与 `prototype/filter-popover-draft.html` 已按用户要求移出仓库，备份于仓库外 `dd-removed-docs-references-20261230/` 与 `dd-removed-repo-drafts-20261230/prototype/`。
