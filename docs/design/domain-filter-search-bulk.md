# 域名筛选器统一搜索与全选/反选设计

- 状态：Implemented（2026-12-23 用户查看效果并验收通过）；2026-12-24 后续按 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) 对齐原型：桌面列头气泡增加可排序列升序/降序条、搜索+原序/名称/计数选项排序、重复项/唯一项与说明浮层、导出菜单（计数 CSV/筛选结果）；窄屏改为原生 `<dialog>` 模态底部抽屉、字段页签、左滑“仅看此项”及 Tab 聚焦等价入口，不再使用锚定分组面板与窄屏宽度持久化。
- 日期：2026-12-23
- 关联：[域名列表列头多选筛选设计](domain-column-filters.md)、[SPEC-0028](../specs/0028-domain-column-filters.md)、[SPEC-0030](../specs/0030-domain-filter-bulk-actions.md)、[域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md)、[SPEC-0031](../specs/0031-filter-popover-fixed-frame.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`FilterOptionList.tsx`](../../apps/web/src/components/table/FilterOptionList.tsx) 的复选值清单、值搜索与加载/错误/空态；[`ColumnFilterPopover.tsx`](../../apps/web/src/components/table/ColumnFilterPopover.tsx) 与 [`FilterGroupTabsPanel.tsx`](../../apps/web/src/components/table/FilterGroupTabsPanel.tsx) 的锚定气泡三段式；[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的 URL 多值写入与 facets 刷新 |
| 复用原语 | `AnchoredPopover`、`.column-filter-search*`、`.filter-option-list`/`.filter-option*`、`.panel-actions`、`.btn btn-secondary btn-sm`、`setDomainFilterParam`、`toggleOrderedFilterValue`、`useDomainFacets` 的 `placeholderData` |
| 新增/扩展共享层 | `FilterOptionList` 移除 `searchableThreshold`，始终渲染搜索框；提供三态全选 checkbox、反选与 `onSelectionChange(ids)` 批量回调；`ColumnFilterPopover`/`DomainFilterGroup` 透传 `onSelectionChange`；`domain-filters.ts` 新增 `normalizeOrderedFilterValues` 供批量结果一次规范化写入。2026-12-23 布局增强将批量控件迁入固定图标化操作栏 `.filter-option-actions`，新增行级“仅看此项”、窄屏字段页签与固定 380px 外框，详见 [域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md)；反馈修订又将操作栏收敛为“全选(N)/反选”两列，清除筛选移至共享底栏左下角（`FilterPopoverFooter`），并增加筛选弹窗宽度调整与导出计数入口 |
| 与参考实现的差异 | 搜索框不再按候选数量决定显隐，所有列头筛选与窄屏分组筛选统一始终显示；全选/反选只操作当前搜索过滤后可见的选项，搜索外已选值保留；批量动作只触发一次 URL 更新，不影响原有单行勾选、清空、chips、facets 计数与关闭回焦语义 |

## 目标与用户结果

- 目标：统一域名页复选清单型筛选器的查找与选择体验。无论候选值多少，列头筛选气泡与 ≤800px 窄屏筛选分组都显示同一个搜索框；值清单上方提供“全选”复选框（全选/部分/未选三态）与“反选”按钮。
- 用户结果：候选很少（如域名状态/账号状态）时也能直接看到并使用搜索框，位置与样式一致、不随筛选刷新或候选数量变化插入移除；条目多时可用“全选”一次勾选当前搜索结果，或用“反选”切换当前显示项的选中状态；搜索外已经选中的值不被批量动作误删，底栏已选计数、chips、列表与 facets 计数立即更新。

## 非目标

- 不改账号页“筛选”面板（4 个单值下拉、草稿/应用模型）；不把单值下拉改造成多选清单。
- 不改显示选项、列宽/列顺序、表格滚动条、批量条、行右键菜单或域名详情抽屉。
- 不改服务端查询、facets、导出与 URL 契约；仍使用重复 query 参数、字段内 OR、字段间 AND。
- 不实现完整 Excel 面板（条件/颜色筛选、面板内排序、导出当前筛选、分组折叠等）。

## 交互与实现规格

### 搜索框统一

- `FilterOptionList` 删除 `searchableThreshold` 参数与 `options.length > 6` 条件；搜索框在加载、错误、空态、无匹配与正常列表状态下始终渲染在值清单上方，样式沿用 `.column-filter-search`（搜索图标、输入框、清除按钮）。
- 搜索按选项 `label` 与 `id` 忽略大小写匹配；查询词保留在组件状态，输入时即时过滤当前可见选项；清除按钮保持可在有查询词时一键清空并回焦输入框。
- 筛选 facets 后台刷新保留上一份计数（`placeholderData`）与原有“首次无数据才显示加载提示、不渲染兜底全量选项”的行为；搜索框始终存在，不再随候选数量或 `loading` 状态插入/移除造成布局跳动。

### 全选与反选

- 顶部固定图标化操作栏 `.filter-option-actions`（搜索框上方，不随值清单滚动），两列等宽：
  - 左侧为原生 checkbox + 文字 `全选(N)`：仅当当前可见选项（搜索过滤后）全部选中时为 `checked`，部分选中时为 `indeterminate`，无可见选项时为未选中并禁用；可访问名称与 `title` 说明作用于当前显示的选项（含字段名称与数量）。
  - 右侧为带 `swap` 图标的“反选”按钮，点击切换当前所有可见选项的选中状态；无可见选项时禁用，`title` 说明作用于当前显示的 N 项。
  - 清除动作不在此操作栏：统一由底栏左下角“清除筛选”提供（FilterPopoverFooter），列头清当前字段、窄屏清全部字段；无选择时禁用，点击后保持面板打开。原右侧 `trash`“清空”按钮已移除。
- 作用域固定为“当前可见选项”（`visibleOptions`）：搜索词为空时等同于当前字段全部可选值；搜索有词时只影响匹配项，**搜索外已选值保持不变**。全选在部分选中时点击会选中全部可见项；全部已选时点击取消全部可见项（原生 checkbox 标准三态行为）。
- 当首次加载中时操作栏仍占位并禁用，显示 `全选(…)`；查询无匹配时禁用全选/反选并显示“没有匹配的选项”；有选中值时底栏“清除筛选”仍可用。
- 单行仍由 `onToggle(option.id)` 处理；批量动作在 `FilterOptionList` 内计算新的选中 ID 集合，调用 `onSelectionChange(ids)` 一次性提交。父页面 `DomainsPage` 用 `normalizeOrderedFilterValues(ids, columnFilterOptionOrder(key))` 规范化并在一次 `updateParams(..., { preservePopovers: true })` 中写入 URL（`replace`、`page=1`），避免逐项更新造成多次请求/闪烁。行悬停/键盘聚焦的“仅看此项”通过 `onSelectionChange([option.id])` 同样一次写入，只保留该字段该值。
- 焦点与面板：点击全选/反选/“仅看此项”或底栏“清除筛选”后焦点留在原控件（清除后焦点留在底栏按钮，清空使按钮禁用时按原生按钮禁用规则处理），面板保持打开；已选计数（`sr-only` 实时播报）、漏斗 `aria-pressed`、chips、列表与 facets 计数同步更新；关闭/清除/回焦语义不变。

### 状态与边界

- URL/API 不变：字段内选中的多个值仍按重复查询参数输出、按固定顺序规范化；清空最后一个值删除参数；旧单值与 `expiry` 兼容逻辑不变。
- facets 首次加载中：搜索框可见、操作栏禁用并显示 `全选(…)`、列表区显示加载提示；出错时保留错误提示与重试按钮及可勾选兜底清单，操作栏可继续操作；计数不伪造。搜索/操作栏/底栏固定在滚动区外，外框统一 380px 不跳动。
- 窄屏面板：顶部 4 个字段页签替代标题，一次只显示当前字段的 `FilterOptionList`（两列操作栏 + 始终搜索 + 唯一滚动清单），底栏左下角“清除筛选”清所有字段、右侧“导出 N”+ 主按钮“完成”固定；页签带已选计数徽标；390/320 无横向溢出，320 下页签为 2×2 网格；筛选弹窗宽度可调并持久化（360–760px，`<=640px` 隐藏把手）。

## 机制图

```mermaid
flowchart TB
  U["用户打开列头筛选或窄屏分组筛选"] --> S["FilterOptionList 始终渲染搜索框<br/>不再按候选数决定是否显示"]
  S --> Q["输入搜索词：按 label / id 过滤 visibleOptions"]
  Q --> B["固定图标化操作栏：全选(N) / 反选<br/>全选三态，反选只作用于 visibleOptions"]
  B -->|点击全选/反选/仅看此项/底栏清除筛选| N["计算新的选中 ID 集合<br/>搜索外已选值保留（仅看此项只保留该值）"]
  N --> W["onSelectionChange(ids)<br/>normalizeOrderedFilterValues 后一次写入 URL（replace，page=1）"]
  W --> R["列表与 facets 重新请求（保留上一份计数）<br/>chips、漏斗状态、已选计数同步"]
  S --> C["单行 checkbox / 清空 / 关闭"]
  C --> W
```

## 关键决策与替代方案

- **统一始终显示搜索框，而不是继续按数量阈值**：按用户反馈“不用根据数量决定搜索框，简单点也行，统一”；所有列头筛选与窄屏分组外观一致，也避免加载/刷新时候选框插入/移除造成布局跳动；搜索框固定占位，少量选项时也便于用户直接输入定位。
- **全选/反选作用于当前可见选项**：用户确认；与 Excel 筛选后全选的直觉一致，搜索时不会误改搜索外已选值；搜索为空时等价全部选项。
- **每次批量动作一次 URL 更新**：若对每个选项逐一调用 `onToggle`，会触发 N 次路由参数替换、列表查询与 facets 请求，造成闪烁和性能问题；在共享层计算目标集合、父层一次写入可保持即时生效与稳定性。
- **“全选”用复选框 + “反选”用按钮**：全选是有状态的聚合选择（三态 checkbox 能表达部分选中）；反选是无状态动作用按钮更准确，也避免把复选语义与动作混为同一控件。

## 失败与回滚

- 不涉及后端、数据库或持久化迁移；回退只需恢复 `FilterOptionList` 旧的搜索阈值与移除批量行/批量回调，并还原 `DomainsPage` 的批量写入与文档。
- 批量写入失败或 facets 失败时沿用现有列表错误/facets 就地错误与重试，不伪造计数；`onSelectionChange` 为空 id 时规范化返回 `undefined` 删除参数。
- 已知边界：面板关闭后搜索词不保留（与现有行为一致）；选项列表仅包含当前范围内出现次数 >0 或已选值，批量动作不包含未加载出的隐藏值。

## 验收

- `pnpm check`、`pnpm build`（首屏预算）通过；`normalizeOrderedFilterValues` 有单元测试。
- 实际入口 `http://127.0.0.1:8765/` 走查 1280 与 390：4 个列头筛选（含候选很少的域名状态/账号状态）与窄屏 4 个分组始终显示搜索框；搜索过滤、无匹配禁用全选/反选、全选三态、取消全选、反选与搜索外已选保留；批量动作只更新一次 URL 且面板保持打开；底栏左下角清除筛选、右侧导出计数/完成与宽度调整持久化；关闭回焦回归；控制台与服务端日志无错误；用户验收。
