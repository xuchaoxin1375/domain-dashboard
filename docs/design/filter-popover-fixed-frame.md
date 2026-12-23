# 域名筛选器固定外框与图标化操作布局设计

- 状态：Implemented（2026-12-23 用户确认固定 380px 统一高度、窄屏改为字段页签、头部标题替换为图标化功能按钮，并参考 WPS 在线表格筛选面板样式；实现与隔离 38/38、加载态及实际入口桌面/390 走查完成，用户验收通过；同步任务结束后已同模式重启 8765，清除 `buildChanged` 并加载最终构建）
- 日期：2026-12-23
- 关联：[域名列表列头多选筛选设计](domain-column-filters.md)、[域名筛选器统一搜索与全选/反选设计](domain-filter-search-bulk.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0031](../specs/0031-filter-popover-fixed-frame.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | 项目内 [`FilterOptionList.tsx`](../../apps/web/src/components/table/FilterOptionList.tsx)、[`ColumnFilterPopover.tsx`](../../apps/web/src/components/table/ColumnFilterPopover.tsx)、[`DomainFilterPanel.tsx`](../../apps/web/src/components/DomainFilterPanel.tsx)、[`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts) 与 [`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx) 的页签/三段式；外部样式参考用户提供的 [WPS 在线表格筛选面板](https://www.kdocs.cn/l/csU1hRED7aEA) 的布局与图标化按钮风格（仅观察结构与交互，不复制数据与视觉资产） |
| 复用原语 | `AnchoredPopover`/`useAnchoredPopover`（定位、翻转、抽屉避让、外部与 Esc 关闭）、`.popover-panel`/`.popover-body`/`.panel-actions`、`.column-filter-search*`、`.filter-option-list`/`.filter-option*`、`.import-tabs`/`.import-tab`/`.import-tab-count`、`.btn`/`.btn-secondary btn-sm`、`.icon-btn`、`applyFilterSelection`、`normalizeOrderedFilterValues`、`setDomainFilterParam` |
| 新增/扩展共享层 | `--filter-popover-height: 380px` 固定外框；`.filter-option-actions` 图标化分段操作栏（三态全选、反选、清空）；`.filter-option-body` 唯一滚动清单与 `scrollbar-gutter: stable`；`.filter-option-row`/`.filter-option-only` 悬停/键盘焦点快捷按钮“仅看此项”；`.domain-filter-tabs`/`.domain-filter-tabpanel` 字段页签；`FilterOptionList` 新增 `onClear` 并固定操作栏与搜索框在滚动区外；`DomainFilterPanel` 单字段页签容器；`useAnchoredPopover` 观察 `documentElement`/`body` 尺寸变化处理页面布局位移 |
| 与参考实现的差异 | WPS 面板包含升序/降序/颜色排序、按颜色/按条件页签、重复项/唯一项、协作可见性与导出，本应用只保留高频轻量筛选能力，不重复表头排序；固定高度按本应用密度取 380px（视口不足时由锚定可用高度夹取），面板宽 320px、窄屏最宽 520px；不包含颜色/条件筛选、面板内排序、重复项/唯一项、导出当前筛选与协作选项 |

## 目标与用户结果

- 目标：把域名列头筛选气泡与窄屏分组筛选面板改成统一固定高度的现代筛选面板：头部不再放重复标题，改为图标化的高频操作；搜索、全选/反选/清空、页签与底栏固定不随列表滚动；只有选项列表是纵向滚动区。
- 用户结果：打开任何域名筛选器都是同一高度与稳定外框，切换字段、搜索、勾选、加载、出错或无匹配时面板不跳动；长列表滚动到底部时全选/反选/清空、搜索框与底栏始终可达；窄屏通过字段页签一次只处理一个字段，不再在 4 组堆叠中来回滚动；每行悬停或键盘聚焦可直接“仅看此项”收窄到单一值。

## 非目标

- 不改变筛选语义、URL/API、facets 计数口径、清空/chips/批量动作写入方式或服务端分页。
- 不改造账号页 `FilterPanel`（仍为 4 个单值下拉、草稿/应用模型，保留标题“筛选账号”）。
- 不增加 WPS 参考中的排序、颜色/条件筛选、重复项/唯一项、协作可见性、导出当前筛选或“取消/确认”草稿模型；域名筛选继续勾选即时生效。
- 不复制外部文档的真实业务数据、账号信息或视觉资产；不修改后端与数据库。

## 布局与交互规格

### 固定外框与滚动归属

- `.column-filter-panel` 与 `.domain-filter-panel` 共用 `--filter-popover-height: 380px`，并沿用 `useAnchoredPopover` 写入的视口可用 `max-height`：普通视口统一为 380px；视口更矮（如 320×720 或上方翻转）时按可用高度夹取，不越出视口。1280×800 出现筛选 chips 后表格下移，可用高度仍大于 380px，四列筛选保持同高。
- 结构固定为：顶部操作区（列头气泡为全选/反选/清空操作栏；窄屏为字段页签 + 当前字段操作栏）→ 搜索框 → 错误提示（如有）→ 唯一纵向滚动 `.popover-body.filter-option-body` → 固定底栏 `.panel-actions`。`.filter-option-body` 使用 `min-height: 0`、`overscroll-behavior: contain` 与 `scrollbar-gutter: stable`，不出现第二层纵向滚动。
- 背景 facets 刷新保留上一份计数与清单，外观与滚动位置不变；首次加载时外框仍为 380px，操作栏显示 `全选(…)` 并禁用全选/反选/清空，搜索框可见，列表区显示“正在加载出现次数…”；错误态保留错误提示与重试及可勾选兜底清单；无匹配显示“没有匹配的选项”并禁用全选/反选。

### 列头筛选气泡

- 头部不再显示“筛选 · 字段名”标题；`role="dialog"` 的可访问名与锚定箭头承担字段说明。顶部直接是图标化分段操作栏 `.filter-option-actions`（三列等宽、外框圆角、用细分隔线分隔）：
  - 全选：原生三态 checkbox + `全选(N)`，N 为当前搜索可见选项数；全部可见选中为 checked、部分选中为 indeterminate、无可见选项或首次加载时禁用。
  - 反选：`swap` 图标 + “反选”，只切换当前可见选项，无可见选项或首次加载时禁用。
  - 清空：`trash` 图标 + “清空”，只清空当前字段已选值，无选择或首次加载时禁用。
- 操作栏下方是始终显示的搜索框（搜索图标、输入框、清除按钮）；搜索按标签/ID 忽略大小写过滤，搜索词变化时列表滚动位置回到顶部；点清除按钮恢复完整列表并把焦点还给输入框。输入搜索不改变搜索外已选值。
- 值清单每行是复选框 + 标签（省略并保留 `title`）+ 右对齐出现次数。鼠标悬停或键盘焦点（`:focus-visible`）落在行内时，右侧出现蓝色“仅看此项”按钮并暂时隐藏计数；点击通过 `onSelectionChange([option.id])` 一次写入，仅保留该字段的该值（其他字段筛选不变），面板保持打开与焦点。触屏（`hover: none`）直接显示快捷按钮。
- 底栏左侧显示“已选 N 项/未选择值”（`aria-live="polite"`），右侧是带 `check` 图标的“完成”按钮；点击/ Esc/再次点击漏斗关闭，保留已生效选择并按既有规则回焦漏斗，点外关闭不抢焦点。
- 面板宽 320px、高 380px；值清单滚动时操作栏、搜索框与底栏位置不变，所有控件始终在面板与视口内。

### 窄屏分组筛选面板

- 顶部标题“筛选域名”移除，改为 4 个字段页签（`.import-tabs.domain-filter-tabs`：域名状态 / 账号状态 / 注册商 / 账号），激活页签用主色下划线与加粗文字；已有选择的页签显示计数徽标。页签使用 `role="tablist"`/`tab`/`tabpanel`、`aria-selected`、`aria-controls`、`aria-labelledby`、`hidden` 与 roving `tabIndex`，支持左右方向键、Home、End 切换并回焦页签。
- 一次只显示当前字段页签面板（其余面板 `hidden` 且 CSS 隐藏）；每个面板复用同一 `FilterOptionList`：顶部图标化操作栏（全选/反选/清空当前字段）→ 搜索框 → 唯一滚动值清单。底栏固定显示所有字段已选总数、带 `trash` 图标的“清空全部”与带 `check` 图标的“完成”。切换页签保留各字段已选值与搜索词，当前页签内的字段“清空”只清该字段，底栏“清空全部”清所有字段。
- 面板与列头气泡同为 380px 固定高度（视口不足时夹取）。≤360px 视口下字段页签切换为 2×2 网格，不出现页签横向滚动条与页面横向溢出。

### 锚点重定位与布局位移

- `useAnchoredPopover` 在原有触发按钮与容器 `ResizeObserver` 之外观察 `document.documentElement` 与 `document.body` 尺寸变化：筛选 chips 撑高工具栏、窄屏选择单个账号出现账号作用域条等导致锚点下移时，气泡在下一帧重新测量可用空间并翻转/收缩到视口内，不再停留在旧位置越出视口。
- 所有既有几何规则保持：桌面左缘对齐并限制在视口与推开式抽屉左侧、≤640px 相对工具栏卡片两侧 8px、下方不足且上方更大时翻转、箭头指向按钮中心并在面板边缘内夹取、表格横滚时跟随锚点。

## 机制图

```mermaid
flowchart TB
  U["打开列头或窄屏域名筛选器"] --> F["统一 380px 外框（视口不足时夹取）<br/>操作栏 / 搜索 / 页签 / 底栏固定，仅值清单滚动"]
  F --> B["图标化操作栏：全选(N) / 反选 / 清空<br/>行悬停或聚焦：仅看此项"]
  B --> W["onSelectionChange 一次规范化写入重复 URL 参数<br/>列表与 facets 刷新，保留面板与焦点"]
  N["窄屏：4 个字段页签替代标题<br/>一次只显示当前字段，页签带已选计数"] --> F
  L["chips 或账号作用域条引起布局位移"] --> R["ResizeObserver 观察文档尺寸变化<br/>重算锚点、翻转并按视口夹取"]
```

## 关键决策与替代方案

- **统一固定 380px 高度而不是按内容自适应**：用户明确偏好统一高度；固定外框避免不同字段、加载/错误/无匹配切换时面板长高变矮与控件位移。380px 在 1280×800 出现筛选 chips 后仍能完整容纳（可用高度约 394px），在 390×844 同样保持 380px，在 320×720 由视口可用高度夹取并翻转。
- **标题替换为图标化高频操作**：列头已由箭头和列头漏斗表明来源，重复标题占用头部空间；改为分段式操作栏（全选三态 checkbox、反选与清空图标 + 文案），风格对齐参考面板的图标化按钮，同时保留原生 checkbox 的三态与可访问语义。列头气泡底栏保留已选摘要与“完成”，与窄屏底栏一致。
- **窄屏用字段页签替代 4 组堆叠**：4 组同时堆叠时搜索/全选/反选会随正文滚出视野或需要在同一滚动区反复寻找；页签一次只渲染当前可见字段，搜索与操作栏固定，计数徽标保留跨字段状态感知；320px 用 2×2 网格避免横向滚动条。
- **搜索与批量动作固定在滚动区外，而不是在滚动容器内做 `position: sticky`**：固定兄弟节点不需要处理 sticky 层级、遮挡与底部分隔线抖动，且天然满足“唯一纵向滚动区”；页面滚动/列表滚动互不干扰。
- **“仅看此项”作为行级快捷动作**：参考面板在悬停行提供“仅筛选项”，对“想从多选快速收窄到单个值”很实用；用 `onSelectionChange([id])` 复用现有单次 URL 写入，不引入新的筛选参数或后端能力。
- **文档级 ResizeObserver 而非持续 rAF 轮询**：仅在外部布局尺寸变化时重算，成本低且能覆盖作用域条/chips 等真实场景；不引入第三方浮层库。

## 失败与回滚

- 不涉及后端、数据库、URL 参数或持久化迁移；回退范围是 `FilterOptionList`、`ColumnFilterPopover`、`DomainFilterPanel`、`useAnchoredPopover`、`styles.css` 与相关文档/测试。
- 首次 facets 加载/错误/无匹配均保留 380px 外框与固定操作区；错误时显示重试与兜底勾选，不伪造计数；搜索清空回焦输入框，面板关闭按既有 Esc/点外/完成规则保留已生效选择。
- 若文档尺寸观察导致重定位过频，可降级为仅观察触发按钮、容器与 `window.resize`；功能路径不依赖该观察，极端窄矮视口仍由 `max-height` 与 `overflow` 保证按钮可达。

## 验收

- 统一高度：1280×800（含筛选 chips）、1440×900 下 4 个列头筛选与 390×844 窄屏面板均为 380px；320×720 面板在视口内翻转/夹取且无页面横向溢出。
- 固定操作区：长账号/注册商/账号列表滚动到底部时，列头气泡的操作栏、搜索框与底栏位置不变；窄屏页签、当前字段操作栏、搜索框与底栏位置不变且面板保持在视口内（含单账号作用域条出现后的重定位）。
- 交互：三态全选与 `全选(N)`、反选（仅可见项、保留搜索外已选）、清空当前字段、悬停“仅看此项”仅保留该值、搜索回顶与清除回焦、无匹配/加载/错误状态、页签方向键/Home/End 与计数徽标、底栏完成/Esc 回焦、账号页筛选保持不变。
- 门禁：`pnpm check`、`pnpm build`、隔离实例走查与实际入口走查通过；实际查看截图、浏览器控制台与服务端日志无意外错误；用户验收。
