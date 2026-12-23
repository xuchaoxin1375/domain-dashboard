## SPEC-0030：域名筛选器统一搜索与全选/反选

- 状态：Implemented（2026-12-23 用户查看效果并验收通过；2026-12-23 后续筛选器布局与底栏修订见 [SPEC-0031](0031-filter-popover-fixed-frame.md) R2：操作栏移除“清空”并由底栏左下角“清除筛选”承担，筛选弹窗支持宽度调整与导出计数入口）
- 日期：2026-12-23
- 关联：[设计说明（域名筛选器统一搜索与全选/反选）](../design/domain-filter-search-bulk.md)、[域名列表列头多选筛选设计](../design/domain-column-filters.md)、[SPEC-0028](0028-domain-column-filters.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：统一域名列表复选清单型筛选器（桌面列头筛选气泡、≤800px 窄屏分组筛选面板）的搜索与批量选择体验：移除“候选值多于 6 项才显示搜索框”的数量阈值，所有筛选器始终显示搜索框；增加作用于当前可见选项的“全选”三态复选框与“反选”按钮。
- 用户结果：无论候选值多少，列头筛选与窄屏分组筛选都在同一位置显示搜索框；可按当前搜索结果显示项一键全选/取消/反选，搜索外已选值保持不变；批量动作只触发一次 URL 写入与一次刷新，底栏已选计数、chips、漏斗状态、列表与 facets 计数同步更新。

### 范围

- 包含：`FilterOptionList` 始终渲染搜索框并移除 `searchableThreshold`；新增 `.filter-option-bulk` 行、`onSelectionChange` 批量回调与三态全选/反选；`ColumnFilterPopover`/`DomainFilterPanel` 透传回调；`DomainsPage` 批量写入并按选项顺序规范化；`domain-filters.ts` 新增 `normalizeOrderedFilterValues` 及测试；CSS、组件说明、设计/表格/`DESIGN.md` 文档与验证证据。
- 不包含：账号页筛选面板改造；服务端查询/facets/导出/URL 契约变更；显示选项、列宽/列顺序、表格滚动条、右键菜单、详情抽屉；完整 Excel 面板能力（条件/颜色筛选、面板内排序、导出当前筛选等）。

### 约束与正确结果依据

- 不变量：URL 仍使用重复 query 参数（字段内 OR、字段间 AND）；全选/反选不改变服务端语义与清空/关闭回焦规则；每次批量动作仅调用一次 `updateParams`（`replace`、`page=1`、保留气泡）；搜索外已选值不因当前可见选项的批量动作被移除。
- 正确结果依据：用户确认范围（仅域名筛选器）与语义（作用于当前可见选项）；`admin-console-design` 表格操作形态的“简化 Excel 轻量版”与现有 `AnchoredPopover` 三段式规范。
- 质量目标：`pnpm check` 与 `pnpm build` 通过；新增纯函数单测；无新增加重表格或一次性页面样式；1280/390 无横向溢出、无控制台/服务端异常。

### 验收条件

- AC-01 [MUST] Given 域名页 4 个列头筛选气泡与 ≤800px 窄屏 4 个筛选分组，When 打开面板/分组且处于加载、错误、空态、无匹配或正常列表任一状态，Then 搜索框（`.column-filter-search-input`）始终显示且不依赖候选数量阈值；输入搜索词按选项标签/ID 忽略大小写过滤，清除按钮可清空查询；facets 刷新期间搜索框不插入/移除，不破坏 `placeholderData` 稳定性。
- AC-02 [MUST] Given 存在可见选项，When 查看值清单上方批量行，Then 显示三态“全选”checkbox（全部可见选中 checked、部分选中 indeterminate、无可见选项禁用）与“反选”按钮（无可见选项禁用）；点击全选/取消全选/反选只切换当前搜索过滤后可见选项的选中状态，搜索外已选值保持不变；单行 checkbox 与单字段“清空”仍可用；批量动作后焦点保持在触发控件且面板保持打开。
- AC-03 [MUST] Given 执行全选/反选或组合搜索，When 状态写回 URL 与页面，Then 选中 ID 按固定选项顺序规范化并一次写入重复 query 参数（`replace`、`page=1`），只产生一次参数更新；底栏已选计数、漏斗 `aria-pressed`/计数、chips、列表与 facets 计数同步；空结果时规范化返回 undefined 并删除参数；旧单值/`expiry` 兼容语义不变；窄屏分组各自独立维护搜索与批量操作，390/320 无横向溢出。
- AC-04 [MUST] Given 交付门禁，When 完成实现与验证，Then `normalizeOrderedFilterValues` 有单元测试且 `pnpm check`、`pnpm build` 通过；在隔离实例与实际入口 `http://127.0.0.1:8765/` 完成 1280/390 浏览器走查（搜索/无匹配/全选三态/取消全选/反选/搜索外保留/清空/chips/关闭回焦），实际查看截图、控制台与服务端日志无错误；保持实际服务原运行模式，用户验收。

### 风险与恢复边界

- 影响面：`FilterOptionList`、`ColumnFilterPopover`、`DomainFilterPanel`、`DomainsPage`、`domain-filters.ts`、样式与文档；不涉及后端、数据库、API 契约或账号筛选。
- 风险等级：L1（前端共享筛选原语局部增强，可整体回退；主要风险为批量写入多次触发、搜索态与已选集合交互、窄屏分组布局高度）。
- 恢复边界：回退 `FilterOptionList` 搜索条件/批量行与 `onSelectionChange`、恢复页面单值 toggle 写入与 `domain-filters.ts` 规范化辅助函数即可回到改动前；无数据迁移。

### 设计说明

详细方案、机制图、关键决策与回滚见 [域名筛选器统一搜索与全选/反选设计](../design/domain-filter-search-bulk.md)。

### 任务

- T-01：实现共享筛选列表统一搜索与全选/反选批量选择，接入域名页列头与窄屏分组并补纯函数测试。
  - AC：AC-01、AC-02、AC-03
  - 依赖：无
  - 范围：`FilterOptionList.tsx`、`ColumnFilterPopover.tsx`、`DomainFilterPanel.tsx`、`DomainsPage.tsx`、`domain-filters.ts`、`styles.css`、`apps/web/test/domain-filters.test.ts`
  - 完成：共享组件与页面接入完成，静态检查与单测通过
  - 验证：`pnpm check`、`pnpm build`
  - 证据：`FilterOptionList.tsx` 删除 `searchableThreshold` 并始终渲染搜索框，新增 `.filter-option-bulk` 三态全选与反选、`onSelectionChange` 批量回调；`ColumnFilterPopover`/`DomainFilterPanel`/`DomainsPage` 接入一次规范化 URL 写入；新增 `lib/filter-selection.ts` 与 `test/filter-selection.test.ts` 4 项、`domain-filters.test.ts` 新增规范化 1 项；`pnpm --filter @domain-dashboard/web typecheck`、`pnpm check` 通过（shared 43、server 428+2 skipped、desktop 21、web 95、ops 30、windows 5、electron 6）；`pnpm build` 通过（首屏 370.15 kB minified / 114.00 kB gzip）
  - 状态：VERIFIED
- T-02：文档同步、隔离/实际入口走查与用户验收。
  - AC：AC-01 至 AC-04
  - 依赖：T-01
  - 范围：`domain-column-filters.md`、`domain-filter-search-bulk.md`、`frontend-table-design.md`、`components/table/README.md`、`DESIGN.md`、`README.md`、`docs/specs/README.md`、SPEC-0028 变更说明
  - 完成：文档一致、门禁与浏览器走查通过、证据落盘，用户验收
  - 验证：`pnpm check`、`pnpm build`、隔离实例与实际入口 8765 走查
  - 证据：文档同步完成；隔离实例 `http://127.0.0.1:8771`（独立数据目录，已停止）24/24 通过，实际入口 `http://127.0.0.1:8765/` 经用户授权临时回环免密只读走查 24/24 通过（`webBuildId=mxzwmt3i-ekg5yzvu`，资源 `index-BQzieuoG.js` / `index-DRv3KWhU.css`）；覆盖 4 个列头筛选始终显示搜索、provider 搜索过滤、单行勾选后全选三态、全选/取消全选、搜索+全选保留隐藏已选、反选、无匹配禁用、出错兜底、清空保持面板、账号页筛选不变、390 四组始终搜索与全选/反选/清空、无横向溢出、批量动作仅 1 次列表请求；隔离图 `filter-1280-status.png`、`filter-1280-provider-all.png`、`filter-1280-provider-search-invert.png`、`filter-1280-provider-no-match.png`、`filter-1280-provider-error.png`、`filters-390-panel.png`、`filters-390-provider-selected.png` 与实际入口图 `actual/filter-1280-provider-all.png`、`actual/filter-1280-provider-search-invert.png`、`actual/filters-390-provider-selected.png` 已查看；控制台无意外错误（仅刻意拦截 facets 500 产生 1 条预期网络错误）、服务端日志无 error；随后恢复 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，进程 `MainWindowHandle=0`，独立复核健康与端口监听通过；证据目录（仓库外）`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-domain-filter-bulk-evidence/`
  - 状态：VERIFIED

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认统一搜索框 | `FilterOptionList.tsx`、样式、两个筛选容器 | web 单测 + 浏览器实测 | 隔离 24/24 + 实际 24/24：4 个列头筛选均显示 `.column-filter-search-input`（含仅 1 项的状态列），390 四组均显示搜索；错误兜底/无匹配仍显示搜索框；`filter-1280-status.png`、`filter-1280-provider-error.png`、`filters-390-panel.png` | PASS |
| AC-02 | 用户确认动作作用于当前可见选项 | `FilterOptionList.tsx`、`DomainsPage.tsx` | 浏览器实测 + 焦点/状态检查 | 隔离+实际：单行勾选后全选 indeterminate；全选选中全部可见、取消全选清空；搜索 "Ho" 后全选保留隐藏已选 Spaceship，反选仅切换可见项；无匹配禁用全选/反选；面板与焦点保持；`filter-1280-provider-search-invert.png` | PASS |
| AC-03 | 既有 URL 多值/即时生效契约 | `domain-filters.ts`、`DomainsPage.tsx`、`ColumnFilterPopover.tsx`、`DomainFilterPanel.tsx` | 单测 + 浏览器实测 | `filter-selection.test.ts` 4 项、`domain-filters.test.ts` 规范化 1 项；全选一次触发 1 次列表请求、URL 重复参数与 chips 同步；窄屏独立分组搜索/全选/反选/清空；390 无横向溢出；账号页筛选保持 4 个 select | PASS |
| AC-04 | 项目验收门禁与用户验收 | 文档、测试、实际入口走查 | `pnpm check`、`pnpm build`、浏览器实测、用户验收 | `pnpm check`（shared 43、server 428+2 skipped、desktop 21、web 95、ops 30、windows 5、electron 6）、`pnpm build`（370.15/114.00 kB）通过；隔离/实际入口 24/24 且恢复 lan/password `buildChanged=false`；控制台与服务端日志无意外错误；用户查看效果并验收通过 | PASS |

### 规格变更记录

- 2026-12-23：新建 SPEC-0030；用户确认仅增强域名筛选器，搜索框统一始终显示（不按候选数量显隐），全选/反选作用于当前可见选项，账号页筛选保持不变。
- 2026-12-23：实现完成并通过 `pnpm check`、`pnpm build`、隔离实例 24/24、实际入口 24/24；恢复 lan/password 模式；用户验收通过，状态更新为 Implemented。
- 2026-12-23 布局增强：按 [SPEC-0031](0031-filter-popover-fixed-frame.md) 与 [域名筛选器固定外框与图标化操作布局设计](../design/filter-popover-fixed-frame.md) 将搜索/全选/反选迁入固定 380px 外框与图标化操作栏，窄屏改为字段页签 + 单字段面板，新增行级“仅看此项”；2026-12-23 反馈修订（SPEC-0031 R2）将“清空”移至底栏左下角“清除筛选”，顶部操作栏收敛为全选/反选，并增加筛选弹窗宽度调整与底栏“导出 N”计数入口；本规格的搜索/批量语义与证据保持有效，布局与控件位置以 SPEC-0031 为准。
