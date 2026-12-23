## SPEC-0031 筛选器弹窗固定外框与图标化操作布局

- 状态：Implemented（2026-12-23 已完成实现、门禁、隔离 38/38、加载态与实际入口走查，用户查看效果并验收通过；同步任务完成后已按原 `lan + password` 模式重启 8765，复核 `buildChanged=false`、最终 `webBuildId` 与隐藏窗口进程正常。2026-12-23 用户反馈修订：筛选弹窗宽度调整与持久化、底栏左下角清除筛选/右侧导出计数与完成、顶部操作栏收敛为全选/反选）
- 日期：2026-12-23
- 关联：[设计说明（域名筛选器固定外框与图标化操作布局）](../design/filter-popover-fixed-frame.md)、[域名列表列头多选筛选设计](../design/domain-column-filters.md)、[域名筛选器统一搜索与全选/反选设计](../design/domain-filter-search-bulk.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[SPEC-0028](0028-domain-column-filters.md)、[SPEC-0030](0030-domain-filter-bulk-actions.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：统一域名列头筛选气泡与 ≤800px 窄屏分组筛选面板的固定高度、固定操作区和图标化布局；移除重复标题，用高频操作替代；把搜索、全选/反选/清空、字段页签与底栏固定在不滚动区域，只让值清单纵向滚动；同时更新 skills 中筛选器气泡的现代设计规范。
- 用户结果：打开任何域名筛选器都是同样的 380px 外框（视口不足时夹取），切换字段、搜索、勾选、加载、错误或无匹配都不改变外框高度；长列表滚动到底部仍可操作全选/反选/清空、搜索与底栏；窄屏通过 4 个字段页签一次处理一个字段；行悬停/键盘聚焦可直接“仅看此项”收窄到单值；筛选 chips 或账号作用域条引起布局位移时气泡重新定位不越出视口。

### 范围

- 包含：`FilterOptionList` 固定图标化操作栏（三态全选 + 计数、反选、清空）与搜索框、唯一滚动值清单、行级“仅看此项”快捷动作、加载/错误/无匹配状态、搜索回顶与清除回焦；`ColumnFilterPopover` 去除标题、底栏已选摘要与带图标“完成”；`DomainFilterPanel` 去除标题、4 个字段页签（带已选计数徽标、方向键/Home/End、≤360px 2×2 网格）、当前字段操作栏与固定底栏；`useAnchoredPopover` 观察文档/正文尺寸变化处理布局位移；`styles.css`、`icons.tsx`（新增 `swap` 图标）；SPEC/设计/表格/组件/DESIGN/README 文档与 skills 规范同步；隔离实例、实际入口走查与证据。
- 不包含：账号页 `FilterPanel`（4 个单值下拉、草稿/应用模型、标题“筛选账号”）改造；筛选语义、URL/API、facets 口径、导出、服务端分页、数据库迁移；WPS 参考中的排序、颜色/条件筛选、重复项/唯一项、协作可见性、导出当前筛选或取消/确认模型；显示选项、列宽/列顺序、横向滚动条、右键菜单与详情抽屉。

### 约束与正确结果依据

- 不变量：URL 仍使用重复 query 参数（字段内 OR、字段间 AND），勾选/批量/清空/“仅看此项”仍一次规范化写入并保持面板与焦点；`onSelectionChange([option.id])` 只影响当前字段；全选/反选只作用于当前搜索可见选项并保留搜索外已选值；`FilterOptionList` 加载中禁用操作栏并显示 `全选(…)`，错误态保留重试与兜底清单，无匹配禁用全选/反选；仅 `.filter-option-body` 纵向滚动，操作栏、搜索、页签、底栏固定；账号页筛选不变。
- 正确结果依据：用户确认的固定高度/统一高度偏好、固定全选等控件不滚出视野、标题替换为有用功能按钮、参考 WPS 在线表格筛选面板样式与图标化按钮；项目既有 `AnchoredPopover` 三段式、`FilterOptionList`、`DomainFilterPanel` 与 `admin-console-design` / `frontend-design` 气泡规范。
- 质量目标：`pnpm check` 与 `pnpm build` 通过；隔离实例与实际入口走查通过；1280×800（含筛选 chips）、1440×900、390×844 下筛选面板高度统一 380px，320×720 在视口内且无页面横向溢出；控制台与服务端日志无意外错误。

### 验收条件

- AC-01 [MUST] Given 域名页桌面 1280×800 与 1440×900，When 打开任一列头筛选气泡，Then 面板宽 320px、高 380px（含筛选 chips 导致表格下移后仍保持统一高度），不渲染重复标题；顶部为三列等宽图标化操作栏（三态全选 + 可见项计数、反选、清空），下方搜索框与“已选摘要 + 完成”底栏固定；只有值清单 `.filter-option-body` 纵向滚动，长列表滚到底部时操作栏、搜索框与底栏位置不变；加载时外框高度不变且操作栏禁用显示 `全选(…)`，错误保留重试与兜底清单，无匹配显示“没有匹配的选项”并禁用全选/反选。
- AC-02 [MUST] Given 列头筛选气泡，When 依次执行单行勾选、全选/取消全选、搜索后全选/反选、清空、搜索清除与悬停“仅看此项”，Then 三态全选与 `全选(N)` 随可见项更新，全选/反选只改可见项并保留搜索外已选值且一次 URL 更新，清空只清当前字段，搜索变化时列表回到顶部且清除按钮回焦搜索框，悬停/键盘聚焦显示的“仅看此项”只保留该字段该值；底栏完成与 Esc 关闭回焦漏斗，点外关闭不抢焦点。
- AC-03 [MUST] Given 域名页 ≤800px 窄屏，When 打开工具栏“筛选”面板并切换字段页签，Then 面板固定高 380px（视口不足夹取）且不渲染重复标题；顶部 4 个字段页签（带已选计数徽标）支持点击与左右方向键/Home/End，一次只显示当前字段面板，每个面板复用固定操作栏 + 搜索 + 唯一滚动值清单，底栏固定“已选摘要 + 清空全部 + 完成”；切换页签保留各字段选择与搜索词，字段“清空”只清当前字段、“清空全部”清所有字段，页签/操作栏/搜索/底栏在列表滚动后位置不变；出现单账号作用域条导致锚点下移时面板重新定位并保持在视口内；390×844 与 320×720 无页面横向溢出，≤360px 页签为 2×2 网格且无页签横向滚动。
- AC-04 [MUST] Given 交付门禁，When 完成实现与验证，Then `pnpm check`、`pnpm build` 通过；隔离实例与实际入口 `http://127.0.0.1:8765/` 走查 AC-01 至 AC-03 并实际查看截图，浏览器控制台与服务端日志无意外错误；项目文档与 skills 规范同步；实际服务保持原运行模式，用户验收。

### 风险与恢复边界

- 影响面：`FilterOptionList`、`ColumnFilterPopover`、`DomainFilterPanel`、`useAnchoredPopover`、`styles.css`、`icons.tsx`、文档与 skills（仅新增共享视觉/交互原语，不涉及服务端、数据库、API 或账号页筛选）。
- 风险等级：L1（前端筛选共享原语与窄屏入口的响应式/交互布局改造；主要风险为固定高度在极矮视口下挤压列表、页签键盘与计数徽标、布局位移后的锚点重定位、悬停快捷动作与复选点击冲突）。
- 恢复边界：回退上述前端组件/样式、`useAnchoredPopover` 文档尺寸观察与相关文档即可回到 SPEC-0030 状态；无数据或持久化迁移。

### 设计说明

详细布局、交互、机制图、关键决策与回滚见 [域名筛选器固定外框与图标化操作布局设计](../design/filter-popover-fixed-frame.md)。

### 任务

- T-01：实现统一固定外框、图标化操作栏、行级“仅看此项”、窄屏字段页签与布局位移重定位，并更新 skills 规范。
  - AC：AC-01、AC-02、AC-03
  - 依赖：无
  - 范围：`apps/web/src/components/table/FilterOptionList.tsx`、`ColumnFilterPopover.tsx`、`DomainFilterPanel.tsx`、`apps/web/src/components/useAnchoredPopover.ts`、`apps/web/src/lib/icons.tsx`、`apps/web/src/styles.css`、`skills-for-developer` 的 `admin-console-design` 与 `frontend-design` 相关参考
  - 完成：共享组件、样式、skills 更新与静态检查通过
  - 验证：`pnpm --filter @domain-dashboard/web typecheck`、`pnpm exec biome check ...`、`pnpm --filter @domain-dashboard/web build`
  - 证据：`FilterOptionList.tsx` 重构为固定图标操作栏（三态全选 + 计数、`swap` 反选、`trash` 清空）+ 固定搜索 + 唯一滚动 `.filter-option-body` + 行级“仅看此项” + 加载/错误/无匹配状态；`ColumnFilterPopover.tsx` 去除标题、底栏已选摘要 + 完成；`DomainFilterPanel.tsx` 4 个字段页签替代标题并透传 `onClear`；`useAnchoredPopover.ts` 增加 `documentElement`/`body` ResizeObserver；`icons.tsx` 新增 `swap`；`styles.css` 增加 `--filter-popover-height: 380px`、`.filter-option-actions`/`.filter-option-action*`、`.filter-option-row`/`.filter-option-only`、`.domain-filter-tabs`/`.domain-filter-tabpanel` 与响应式规则；skills 更新 `admin-console-design/references/table-operation-styles.md`、`feature-patterns.md` 与 `frontend-design/references/modal-window.md`
  - 状态：VERIFIED
- T-02：项目文档同步、隔离/实际入口走查、证据落盘与用户验收。
  - AC：AC-01 至 AC-04
  - 依赖：T-01
  - 范围：`docs/design/filter-popover-fixed-frame.md`、`domain-column-filters.md`、`domain-filter-search-bulk.md`、`anchored-popover-panels.md`、`frontend-table-design.md`、`apps/web/src/components/table/README.md`、`DESIGN.md`、`README.md`、`docs/specs/README.md`、SPEC-0028/0030 变更说明
  - 完成：文档一致、门禁通过、隔离/实际入口走查与用户验收完成
  - 验证：`pnpm check`、`pnpm build`、隔离实例 8771 与 8765 实际入口走查
  - 证据：文档同步完成；`pnpm check` 通过（shared 43、server 428+2 skipped、desktop 21、web 95、ops 30、windows 5、electron 6，退出码 0）；`pnpm build` 通过（首屏 `370.25 kB minified / 114.04 kB gzip`）；隔离实例 `http://127.0.0.1:8771`（独立数据目录，已停止）主走查 38/38 通过，覆盖 1280×800/1440×900 四列筛选统一 380px、无标题、三列图标操作栏与固定搜索/底栏、长账号列表滚动前后控件位置不变、搜索回顶与清除回焦、无匹配/加载/错误状态、悬停“仅看此项”收窄到单值、Esc/完成回焦与点外关闭、账号页筛选保持不变、390 字段页签与键盘/计数徽标/单账号作用域条布局位移重定位/滚动固定/字段清空与清空全部、320 2×2 页签与视口内夹取无横向溢出；加载态独立验证（延迟 facets 响应）外框 380px、操作栏三控件禁用并显示 `全选(…)`、列表显示加载提示，数据到达后外框与位置不变且恢复 `全选(5)`；实际入口 `http://127.0.0.1:8765/`（用户已登录 Edge 后台标签，只读核对后关闭，不切认证模式）桌面：注册商筛选 320×380px、无标题、操作栏 `全选(5)`/反选/清空、底栏“未选择值/完成”；账号筛选 320×380px、`scrollTop=947` 长列表滚动后操作栏/搜索/底栏 top 值保持不变；390 窄屏：面板 338×380px、4 字段页签、切换“注册商”后勾选 Spaceship URL 变为 `?provider=spaceship&page=1`、页签徽标 1、底栏“已选 1 项”、页面无横向溢出；实际服务端日志无 error 行；隔离/主流程控制台仅 1 条预期 facets 500 网络错误（错误态用例）无其他错误。证据目录（仓库外）`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-filter-popover-evidence/`（`check_filter_popover.py`、`results.json`、`final-*.png`）。注意：最终 `pnpm build` 后服务端 dist 时间戳更新导致 `ops status.buildChanged=true`；按授权执行同模式停止时检测到 1 个运行中同步任务并拒绝，用户选择等同步完成后重启，因此最终构建重启复核与服务验收仍待完成；skills 真源改动 3 文件，`check-links.py` 与 `link-skills.ps1 -VerifyOnly` 通过，`check-skills.py --no-harness --strict` 因既有无关警告 `scripting-best-practices` 未引用 `references/progress-and-logs.md` 返回失败
  - 状态：VERIFIED
  - 证据补充：同步任务结束后 `ops stop` 成功停止旧 PID 24128，使用隐藏窗口启动器以原 `lan + password` 模式启动最终构建（新 PID 10552，`startedAt=2026-12-23T10:23:50.082Z`，`MainWindowHandle=0`）；独立复核 `ops status` 为 `running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，`/auth/status` 返回 `authMode=password`、`authenticated=false`，页面 `web-build-id` 与 `apps/web/dist/index.html` 一致为 `mxzyn7ts-wwdehvzd`，仅 8765 监听，服务端日志无 error；用户已登录 Edge 最终复核实际入口页面标题、域名表加载、注册商筛选气泡无标题/图标操作栏 `全选(5)`/反选/清空/底栏“未选择值/完成”；随后关闭临时标签页，实际服务保持运行

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认固定 380px 统一高度与固定操作区 | `FilterOptionList.tsx`、`ColumnFilterPopover.tsx`、`styles.css` | 隔离浏览器实测 + 实际入口核对 | PASS | 隔离 38/38：1280×800/1440×900 四列筛选均 380px、无标题、图标操作栏与固定搜索/底栏、账号列表滚动控件不动、加载/错误/无匹配状态；实际入口注册商/账号筛选 320×380px；证据见 T-02 |
| AC-02 | 既有批量/搜索/即时生效契约与用户确认的“仅看此项” | `FilterOptionList.tsx`、`ColumnFilterPopover.tsx`、`DomainsPage.tsx` | 隔离浏览器实测 | PASS | 隔离 38/38：单行/全选/取消/搜索后全选与反选/清空/搜索回顶与回焦/无匹配禁用/悬停“仅看此项”仅保留 Hostinger/完成与 Esc 回焦/点外不抢焦点；证据见 T-02 |
| AC-03 | 用户确认窄屏字段页签与固定操作区 | `DomainFilterPanel.tsx`、`FilterOptionList.tsx`、`useAnchoredPopover.ts`、`styles.css` | 隔离浏览器实测 + 实际入口核对 | PASS | 隔离 38/38：390 四页签+键盘+徽标+滚动固定+作用域条重定位+字段清空/清空全部、320 2×2 页签无横向溢出；实际入口 390 面板 338×380px、注册商勾选与 URL/徽标/摘要同步；证据见 T-02 |
| AC-04 | 项目门禁、文档与 skills 同步、用户验收 | 文档、skills、实际入口 | `pnpm check`、`pnpm build`、实际入口走查、用户验收 | PASS | `pnpm check` 与 `pnpm build` 通过，文档与 skills 已同步，隔离/实际入口主流程走查通过；用户已查看效果并验收通过并同意提交 skills 本次 3 个文件；同步完成后已同模式重启 8765 清除 `buildChanged`（`buildChanged=false`、最终 `webBuildId=mxzyn7ts-wwdehvzd`、`lan + password` 保持、PID 10552 隐藏窗口运行、日志无 error） |

### 规格变更记录

- 2026-12-23：新建 SPEC-0031；用户确认统一固定高度 380px、固定操作区、窄屏字段页签、标题替换为图标化功能按钮，并参考 WPS 在线表格筛选面板样式（含图标化按钮与行悬停快捷筛选）；同步更新 skills 规范。
- 2026-12-23（用户反馈修订，R2）：在既有固定外框上增加筛选弹窗宽度调整与持久化（列头默认 320px/280–720px，窄屏与账号筛选默认 520px/360–760px，拖动/方向键/Home/End/Enter/双击恢复，`<=640px` 隐藏把手）；顶部操作栏收敛为“全选(N) + 反选”，底栏统一为左下角“清除筛选”+ 右侧“导出 N”与主按钮“完成”（列头清当前字段、窄屏清全部字段；已选摘要保留为 `sr-only` `aria-live`）；“导出 N”显示当前筛选结果总数，点击关闭面板并打开既有导出范围弹层预选当前筛选与 XLSX，不新增后端接口或导出列。原 AC-01/02/03 中“顶部三列操作栏/清空”和“底栏已选摘要/清空全部”等口径由本修订取代；固定 380px 高度、单滚动区、即时 URL/筛选语义、加载/错误/无匹配与回焦规则保持不变。

### R2 验收条件

- AC-05 [MUST] Given 域名页列头筛选气泡打开，When 拖动右缘把手或聚焦把手使用方向键/Shift/Home/End/Enter/双击，Then 面板宽度在 280–720px 内变化、实时受视口夹取，刷新/重开后保持已保存宽度，Enter/双击恢复 320px 并清除保存值，拖动中 Esc/取消恢复拖动前宽度，`<=640px` 不显示把手；窄屏分组筛选（520px/360–760px）与账号页筛选（520px/360–760px）具备同样行为并按各自存储键持久化；高度仍固定 380px（窄屏/账号面板不改变既有限高）。
- AC-06 [MUST] Given 列头筛选气泡或窄屏字段页签面板打开，When 查看底栏与执行清除，Then 底栏单行左侧为“清除筛选”（无已选时禁用；列头清当前字段、窄屏清全部字段，保持面板打开且焦点/计数/chips/URL 同步）、右侧为“导出 N”与主按钮“完成”；顶部操作栏仅保留“全选(N)”与“反选”（两列等宽）；已选摘要通过 `sr-only` `aria-live` 播报；390/320 与 1280 下底栏按钮均位于面板内且无页面横向溢出。
- AC-07 [MUST] Given 当前筛选结果总数为 N，When 点击底栏“导出 N”，Then 按钮显示的 N 与 `filtered` 导出范围总数一致（0 时禁用并给出可读原因），点击后面板关闭并打开既有“导出域名”范围弹层，预选“全部域名（当前筛选）”与 XLSX，可切换 CSV；取消不发起导出请求；窄屏面板导出同样可用。
- AC-08 [MUST] Given 修订完成，When 运行 `pnpm check` 与 `pnpm build` 并在隔离实例与实际入口 `http://127.0.0.1:8765/` 走查，Then 类型检查、Biome、既有测试、构建与首屏预算通过；实际查看 1280/390 截图与宽度调整/清除/导出/回焦/点外关闭，控制台与服务端日志无新增异常；文档、组件说明与 SPEC 同步，实际服务保持原 `lan + password` 模式与 `buildChanged=false`。

### R2 任务与证据

- T-03：实现可选宽度调整、底栏共享组件、顶部两列操作栏与导出计数接线。
  - 范围：`apps/web/src/lib/popover-width.ts`、`apps/web/src/components/PopoverResizeHandle.tsx`、`AnchoredPopover.tsx`、`FilterPanel.tsx`、`DomainFilterPanel.tsx`、`components/table/ColumnFilterPopover.tsx`、`FilterOptionList.tsx`、`FilterPopoverFooter.tsx`、`DomainsPage.tsx`、`styles.css`、`apps/web/test/popover-width.test.ts`。
  - 验证：`pnpm --filter @domain-dashboard/web typecheck`、`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`；隔离实例 8771 与 8765 实际入口走查。
- 文档：`docs/design/filter-popover-fixed-frame.md`、`domain-column-filters.md`、`domain-filter-search-bulk.md`、`anchored-popover-panels.md`、`frontend-table-design.md`、`apps/web/src/components/table/README.md`、`DESIGN.md`、`README.md`。
- 证据：`pnpm check` 退出 0（shared 48、server 454 通过 + 2 跳过、desktop 21、web 101、ops 30、windows 5、electron 6；Biome 0 error，仅既有 warning）；`pnpm build` 通过（首屏 `index-Sv4KvIIv.js` 371.30 kB minified / 114.33 kB gzip）；隔离实例 `http://127.0.0.1:8771`（独立数据目录副本，已停止）浏览器走查 57/57 通过（47 项覆盖 1280/1440/768/390 列头与窄屏面板的 380px 外框、两列操作栏、底栏单行左下角清除筛选/右侧导出 N/主按钮完成、导出弹层预选筛选+XLSX 且取消不请求、宽度拖动/方向键/Shift/Home/End/Enter/双击恢复/刷新持久化、390/320 无溢出与 320 的 2×2 页签/紧凑底栏、空结果导出禁用说明；10 项覆盖 320 窄屏完整交互与账号页筛选 520px 宽度调整/持久化/恢复）；控制台 0 错误、无 5xx。实际入口 `http://127.0.0.1:8765/` 已按原 `lan + password` 模式重启（PID 39192，`MainWindowHandle=0`），独立复核 `ops status --json` 为 `running=true`、`status=ok`、`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`；`/domains` 返回 200 且页面 `web-build-id=my04p8qx-fsqsbftd` 与 `apps/web/dist/index.html` 一致，登录页渲染正常、控制台 0 错误、无 5xx，实际服务保持运行。由于实际入口为密码模式且无可用登录会话，实际 8765 登录后的弹窗交互走查未执行；已使用同一数据库副本在隔离实例完成等价只读走查并保留截图（`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-filter-popover-followup-evidence/`：`r2-*.png`、`actual-r2-8765-login-1280.png`、`r2-results.json`、`r2-part2-results.json`），待用户在实际入口登录复核并验收。
- 状态：实现、门禁、隔离与实际入口公开层验证完成，用户验收通过；实际入口登录后的弹窗交互复核由用户在已登录浏览器确认，相关限制已记录。
