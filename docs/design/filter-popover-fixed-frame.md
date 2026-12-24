# 域名筛选器固定外框与图标化操作布局设计

- 状态：Implemented（2026-12-23 用户确认固定 380px 统一高度、窄屏改为字段页签、头部标题替换为图标化功能按钮，并参考 WPS 在线表格筛选面板样式；实现与隔离 38/38、加载态及实际入口桌面/390 走查完成，用户验收通过；同步任务结束后已同模式重启 8765，清除 `buildChanged` 并加载最终构建。2026-12-23 反馈修订：筛选弹窗支持宽度调整并持久化；弹窗底栏改为左侧“清除筛选”、右侧“导出 N”与主按钮“完成”，补齐导出计数入口；隔离实例 57/57 走查通过，实际入口 8765 已同模式重启并加载最新构建，用户验收通过；2026-12-24 按 [SPEC-0036](../specs/0036-dual-filter-entry.md) 将组件泛化为共享 `ColumnFilterPopover`/`FilterPopoverFooter`/`FilterGroupTabsPanel` 并保留域名配置与存储键，域名页新增独立 Cloudflare 条件层（两层 AND），详见 [dual-filter-entry.md](dual-filter-entry.md)）；2026-12-24 后续按 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) 对齐原型：桌面列头气泡增加可排序列升序/降序条、搜索+原序/名称/计数选项排序、重复项/唯一项与说明浮层、导出菜单（计数 CSV/筛选结果）；窄屏改为原生 `<dialog>` 模态底部抽屉、字段页签、左滑“仅看此项”及 Tab 聚焦等价入口，不再使用锚定分组面板与窄屏宽度持久化。
- 日期：2026-12-23
- 关联：[域名列表列头多选筛选设计](domain-column-filters.md)、[域名筛选器统一搜索与全选/反选设计](domain-filter-search-bulk.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[SPEC-0031](../specs/0031-filter-popover-fixed-frame.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | 项目内 [`FilterOptionList.tsx`](../../apps/web/src/components/table/FilterOptionList.tsx)、[`ColumnFilterPopover.tsx`](../../apps/web/src/components/table/ColumnFilterPopover.tsx)、[`FilterGroupTabsPanel.tsx`](../../apps/web/src/components/table/FilterGroupTabsPanel.tsx)、[`FilterPopoverFooter.tsx`](../../apps/web/src/components/table/FilterPopoverFooter.tsx)、[`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts) 与 [`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx) 的页签/三段式；宽度调整沿用 [`ColumnResizer.tsx`](../../apps/web/src/components/table/ColumnResizer.tsx) 的拖动/键盘/双击/Enter/Esc 语义并抽为 [`PopoverResizeHandle.tsx`](../../apps/web/src/components/PopoverResizeHandle.tsx) 与 [`popover-width.ts`](../../apps/web/src/lib/popover-width.ts)；外部样式参考用户提供的 [WPS 在线表格筛选面板](https://www.kdocs.cn/l/csU1hRED7aEA) 的布局与图标化按钮风格（仅观察结构与交互，不复制数据与视觉资产） |
| 复用原语 | `AnchoredPopover`/`useAnchoredPopover`（定位、翻转、抽屉避让、外部与 Esc 关闭、可选宽度调整）、`.popover-panel`/`.popover-body`/`.panel-actions`、`.column-filter-search*`、`.filter-option-list`/`.filter-option*`、`.import-tabs`/`.import-tab`/`.import-tab-count`、`.btn`/`.btn-primary`/`.btn-secondary btn-sm`/`.btn-ghost`、`.icon-btn`、`applyFilterSelection`、`normalizeOrderedFilterValues`、`setDomainFilterParam` |
| 新增/扩展共享层 | `--filter-popover-height: 380px` 固定外框；`.filter-option-actions` 图标化分段操作栏（三态全选、反选两项）；`.filter-option-body` 唯一滚动清单与 `scrollbar-gutter: stable`；`.filter-option-row`/`.filter-option-only` 悬停/键盘焦点快捷按钮“仅看此项”；`.filter-group-tabs`/`.filter-group-tabpanel` 字段页签；`FilterPopoverFooter` 共享底栏（左侧清除筛选、右侧导出计数与完成）；`AnchoredPopover` 可选 `resize` 配置与 `PopoverResizeHandle`、`.popover-resize-handle`、`popover-width.ts` 纯函数（读取/夹取/保存/清除宽度）；`useAnchoredPopover` 观察 `documentElement`/`body` 尺寸变化处理页面布局位移 |
| 与参考实现的差异 | WPS 面板包含升序/降序/颜色排序、按颜色/按条件页签、重复项/唯一项、协作可见性与导出到新表，本应用只保留高频轻量筛选能力，不重复表头排序；固定高度按本应用密度取 380px（视口不足时由锚定可用高度夹取），宽度默认列头 320px、窄屏字段页签面板 520px，用户可拖动或键盘调整并持久化（列头 280–720、窄屏 360–760）；不包含颜色/条件筛选、面板内排序、重复项/唯一项、协作选项；导出按钮打开页面既有导出范围弹层（预选当前筛选与 XLSX），不新建导出管线、不直接下载 |

## 目标与用户结果

- 目标：把域名列头筛选气泡与 ≤800px 窄屏分组筛选面板改成统一固定高度的现代筛选面板：头部不再放重复标题，改为图标化的高频操作；搜索、全选/反选、页签与底栏固定不随列表滚动；只有选项列表是纵向滚动区；底栏左侧放“清除筛选”，右侧放导出计数与“完成”。
- 用户结果：打开任何域名筛选器都是同一 380px 高度与稳定外框，切换字段、搜索、勾选、加载、出错或无匹配时高度不跳动；长列表滚动到底部时全选/反选、搜索框与底栏始终可达；标签/账号值过长时可拖动筛选面板右缘或聚焦把手用方向键加宽，刷新后保持，Enter/双击恢复默认宽度；底栏左下角可直接清除筛选，右下角可直接看到当前筛选结果数量并点击“导出 N”进入导出范围弹层；窄屏通过 4 个字段页签一次只处理一个字段；每行悬停或键盘聚焦在行内展开“仅看此项”（0→58px、6px 间距、180ms ease-out）并将计数向左推开且保持计数可见（reduced-motion 收敛、触屏不常显）；筛选 chips 或账号作用域条引起布局位移时面板重新定位不越出视口。

## 非目标

- 不改变筛选语义、URL/API、facets 计数口径、清空/chips/批量动作写入方式或服务端分页。
- 不改造账号页筛选器的字段/草稿/应用模型与底栏（账号页采用 Cloudflare 完整版条件构建器，见 [账号页 Cloudflare 风格条件筛选设计](account-cloudflare-filters.md) 与 [SPEC-0034](../specs/0034-account-cloudflare-filters.md)）；不修改显示选项、列宽/列顺序、横向滚动条、右键菜单与详情抽屉。
- 不增加 WPS 参考中的排序、颜色/条件筛选、重复项/唯一项、协作可见性；导出复用既有导出范围弹层，不新增服务端导出接口、不改变导出列或文件名规则。
- 不复制外部文档的真实业务数据、账号信息或视觉资产；不修改后端与数据库。

## 布局与交互规格

### 固定外框与滚动归属

- `.column-filter-panel` 与 `.filter-group-panel` 共用 `--filter-popover-height: 380px`，并沿用 `useAnchoredPopover` 写入的视口可用 `max-height`：普通视口统一为 380px；视口更矮（如 320×720 或上方翻转）时按可用高度夹取，不越出视口。1280×800 出现筛选 chips 后表格下移，可用高度仍大于 380px，四列筛选保持同高。
- 结构固定为：顶部操作区（列头气泡为全选/反选操作栏；窄屏为字段页签 + 当前字段操作栏）→ 搜索框 → 错误提示（如有）→ 唯一纵向滚动 `.popover-body.filter-option-body` → 固定底栏 `.filter-popover-footer`。`.filter-option-body` 使用 `min-height: 0`、`overscroll-behavior: contain` 与 `scrollbar-gutter: stable`，不出现第二层纵向滚动。
- 背景 facets 刷新保留上一份计数与清单，外观与滚动位置不变；首次加载时外框仍为 380px，操作栏显示 `全选(…)` 并禁用全选/反选，搜索框可见，列表区显示“正在加载出现次数…”；错误态保留错误提示与重试及可勾选兜底清单；无匹配显示“没有匹配的选项”并禁用全选/反选。

### 宽度调整

- `AnchoredPopover` 新增可选 `resize` 配置（`storageKey`、`label`、`defaultWidth`、`minWidth`、`maxWidth`）；启用时在面板右缘渲染 `role="separator"` 的 `.popover-resize-handle`（2px 竖线，悬停/聚焦/拖动变主色），宽度经 `clampPopoverWidth` 夹取后交给 `useAnchoredPopover` 的 `maxWidth`，继续受视口、工具栏容器与推开式抽屉右边界夹取，不产生页面横向溢出。
- 筛选弹窗宽度与持久化键：列头筛选 `domain-dashboard.filter-popover-width:column`，默认 320px，范围 280–720px；窄屏分组筛选 `:group`，默认 520px，范围 360–760px；账号页筛选 `:account`，默认 520px，范围 360–760px。存储值为像素数；无值、非法值或越界值回退默认/夹取到范围内；`localStorage` 不可用时仍可调整但仅保留当前会话。
- 交互沿用表格列宽协议：拖动右缘实时预览并在松手时持久化；方向键 8px、Shift+方向键 32px、Home 最小、End 最大；Enter 或双击恢复默认并清除持久化值；拖动中 Esc / 指针取消 / 丢失捕获 / 页面隐藏时恢复到拖动前宽度；拖动期间为 `body.popover-resizing`（`ew-resize`、禁止选中文本），不触发外部点击关闭。`<=640px` 隐藏宽度把手（窄屏宽度始终由工具栏卡片可用宽度夹取）。
- 已保存的较宽列头筛选面板在视口变窄时自动夹取到视口内；关闭重开、刷新页面或切换不同筛选字段后保持已保存宽度。

### 列头筛选气泡

- 头部不再显示“筛选 · 字段名”标题；`role="dialog"` 的可访问名与锚定箭头承担字段说明。顶部为两列等宽图标化分段操作栏 `.filter-option-actions`（全选、反选；外框圆角、用细分隔线分隔）：
  - 全选：原生三态 checkbox + `全选(N)`，N 为当前搜索可见选项数；全部可见选中为 checked、部分选中为 indeterminate、无可见选项或首次加载时禁用。
  - 反选：`swap` 图标 + “反选”，只切换当前可见选项，无可见选项或首次加载时禁用。
- 操作栏下方是始终显示的搜索框（搜索图标、输入框、清除按钮）；搜索按标签/ID 忽略大小写过滤，搜索词变化时列表滚动位置回到顶部；点清除按钮恢复完整列表并把焦点还给输入框。输入搜索不改变搜索外已选值。
- 值清单每行是复选框 + 标签（省略并保留 `title`）+ 右对齐出现次数。鼠标悬停或键盘焦点（`:focus-visible`）落在行内时，右侧出现蓝色“仅看此项”按钮并暂时隐藏计数；点击通过 `onSelectionChange([option.id])` 一次写入，仅保留该字段的该值（其他字段筛选不变），面板保持打开与焦点。触屏（`hover: none`）直接显示快捷按钮。
- 底栏 `.filter-popover-footer` 固定为左侧幽灵按钮“清除筛选”（带 `trash` 图标，无已选值禁用；点击仅清空当前字段并保持面板打开）与右侧带 `fileDown` 图标的“导出 N”（N 为当前筛选结果总数，0 时禁用并说明原因；点击关闭面板并打开导出范围弹层，预选“当前筛选”与 XLSX）与主按钮“完成”（带 `check` 图标，点击关闭并回焦漏斗）。已选数量保留为底栏内 `.sr-only` 的 `aria-live="polite"` 摘要供读屏播报，不再占用底栏可见行宽；`320px` 默认宽度下底栏保持单行，清除筛选位于左下角。
- 面板宽默认 320px、高 380px；值清单滚动时操作栏、搜索框与底栏位置不变，所有控件始终在面板与视口内。

### 窄屏分组筛选面板

- 顶部标题“筛选域名”移除，改为 4 个字段页签（`.import-tabs.filter-group-tabs`：域名状态 / 账号状态 / 注册商 / 账号），激活页签用主色下划线与加粗文字；已有选择的页签显示计数徽标。页签使用 `role="tablist"`/`tab`/`tabpanel`、`aria-selected`、`aria-controls`、`aria-labelledby`、`hidden` 与 roving `tabIndex`，支持左右方向键、Home、End 切换并回焦页签。
- 一次只显示当前字段页签面板（其余面板 `hidden` 且 CSS 隐藏）；每个面板复用同一 `FilterOptionList`：顶部图标化操作栏（全选/反选当前可见选项）→ 搜索框 → 唯一滚动值清单。切换页签保留各字段已选值与搜索词。
- 底栏固定为左侧“清除筛选”（无任何字段已选时禁用；点击清空所有字段筛选并保持面板打开）与右侧“导出 N”（当前筛选结果总数；点击关闭面板并打开导出范围弹层，预选“当前筛选”与 XLSX）与主按钮“完成”。面板默认 520px，支持与列头相同的宽度调整；`<=360px` 视口下字段页签切换为 2×2 网格，不出现页签横向滚动条与页面横向溢出。

### 锚点重定位、宽度与布局位移

- `useAnchoredPopover` 在原有触发按钮与容器 `ResizeObserver` 之外观察 `document.documentElement` 与 `document.body` 尺寸变化：筛选 chips 撑高工具栏、窄屏选择单个账号出现账号作用域条等导致锚点下移时，气泡在下一帧重新测量可用空间并翻转/收缩到视口内，不再停留在旧位置越出视口；宽度调整后也重算左缘、抽屉避让边界与箭头位置。
- 所有既有几何规则保持：桌面左缘对齐并限制在视口与推开式抽屉左侧、`<=640px` 相对工具栏卡片两侧 8px、下方不足且上方更大时翻转、箭头指向按钮中心并在面板边缘内夹取、表格横滚时跟随锚点。

### 导出计数复用既有范围弹层

- `DomainsPage` 将当前筛选结果 `total` 与 `exportFilteredFromPopover` 传给两个域名筛选面板：后者关闭筛选气泡、以 `filtered` 范围与 XLSX 默认格式打开既有“导出域名”弹层；用户仍可在弹层内切换 XLSX/CSV 或选择已选范围（有已选时），导出请求、列结构、文件名与 toast 均复用现有实现。当前筛选结果为 0 时按钮禁用并说明“当前筛选结果没有可导出的域名”。

## 机制图

```mermaid
flowchart TB
  U["打开列头或窄屏域名筛选器"] --> F["统一 380px 外框（视口不足时夹取）<br/>操作栏 / 搜索 / 页签 / 底栏固定，仅值清单滚动"]
  F --> B["图标化操作栏：全选(N) / 反选<br/>行悬停或聚焦：仅看此项"]
  B --> W["onSelectionChange 一次规范化写入重复 URL 参数<br/>列表与 facets 刷新，保留面板与焦点"]
  F --> RS["右缘宽度把手：拖动 / 方向键 / Home / End / Enter / 双击<br/>localStorage 持久化，按视口与抽屉边界夹取"]
  F --> FT["底栏左下角：清除筛选 → 清空当前字段或全部字段并保持打开<br/>右下角：导出 N（打开既有导出范围弹层预选筛选+XLSX）+ 完成"]
  N["窄屏：4 个字段页签替代标题<br/>一次只显示当前字段，页签带已选计数"] --> F
  L["chips 或账号作用域条引起布局位移"] --> R["ResizeObserver 观察文档尺寸变化<br/>重算锚点、翻转并按视口夹取"]
```

## 关键决策与替代方案

- **统一固定 380px 高度而不是按内容自适应**：用户明确偏好统一高度；固定外框避免不同字段、加载/错误/无匹配切换时面板长高变矮与控件位移。380px 在 1280×800 出现筛选 chips 后仍能完整容纳（可用高度约 394px），在 390×844 同样保持 380px，在 320×720 由视口可用高度夹取并翻转。
- **筛选弹窗支持宽度调整并持久化**：默认宽度沿用列头 320px / 窄屏与账号筛选 520px；用户反馈长账号/注册商值被截断时希望加宽，因此在共享 `AnchoredPopover` 增加可选 resize 能力，复用表格列宽的拖动/键盘/恢复语义与 localStorage 方案；不改为自适应撑开或全局固定更宽，避免改变默认布局与遮挡表格。
- **底栏左侧清除筛选、右侧导出计数与完成**：用户偏好参考稿底栏布局并明确“清除筛选放左下角”；因此将清除操作从顶部三列操作栏移至底栏左侧，顶部操作栏收敛为两列（全选/反选），清除后保持面板打开且即时生效。列头清当前字段，窄屏清全部字段；已选摘要保留为屏幕阅读器实时播报，不再在默认 320px 宽度下挤占按钮行。
- **导出入口复用既有导出范围弹层并在按钮上显示计数**：用户反馈可提供导出计数；按钮显示当前筛选结果总数，点击只关闭气泡并打开已有导出弹层（预选 `filtered` + XLSX），不复制导出请求逻辑、不绕过格式/范围选择，也不改变后端契约。
- **标题替换为图标化高频操作**：列头已由箭头和列头漏斗表明来源，重复标题占用头部空间；改为分段式操作栏（全选三态 checkbox、反选），风格对齐参考面板的图标化按钮，同时保留原生 checkbox 的三态与可访问语义。
- **窄屏用字段页签替代 4 组堆叠**：4 组同时堆叠时搜索/全选/反选会随正文滚出视野或需要在同一滚动区反复寻找；页签一次只渲染当前可见字段，搜索与操作栏固定，计数徽标保留跨字段状态感知；320px 用 2×2 网格避免横向滚动条。
- **搜索与批量动作固定在滚动区外，而不是在滚动容器内做 `position: sticky`**：固定兄弟节点不需要处理 sticky 层级、遮挡与底部分隔线抖动，且天然满足“唯一纵向滚动区”；页面滚动/列表滚动互不干扰。
- **“仅看此项”作为行级快捷动作**：参考面板在悬停行提供“仅筛选项”，对“想从多选快速收窄到单个值”很实用；用 `onSelectionChange([id])` 复用现有单次 URL 写入，不引入新的筛选参数或后端能力。
- **文档级 ResizeObserver 而非持续 rAF 轮询**：仅在外部布局尺寸变化时重算，成本低且能覆盖作用域条/chips 等真实场景；不引入第三方浮层库。

## 失败与回滚

- 不涉及后端、数据库、URL 参数或导出契约变更；回滚范围是 `AnchoredPopover`、`PopoverResizeHandle`、`popover-width.ts`、`FilterPopoverFooter`、`FilterOptionList`、`ColumnFilterPopover`、`FilterGroupTabsPanel`、`FilterPanel`、`DomainsPage`、`styles.css` 与相关文档/测试。
- 宽度 localStorage 缺失/损坏/越界时回退默认并夹取；拖动取消/页面隐藏恢复拖动前宽度；视口或抽屉边界变窄时自动夹取面板宽度并保持按钮在面板内；点外部/Esc 关闭不受宽度调整影响。
- 首次 facets 加载/错误/无匹配均保留 380px 外框与固定操作区；错误时显示重试与兜底勾选，不伪造计数；搜索清空回焦输入框，面板关闭按既有 Esc/点外/完成规则保留已生效选择。
- 导出结果为空时按钮禁用并说明原因；导出弹层保持既有失败/取消/重试行为；筛选清空不关闭面板、不改变其他字段筛选（列头清当前字段，窄屏清全部字段）。
- 若文档尺寸观察导致重定位过频，可降级为仅观察触发按钮、容器与 `window.resize`；功能路径不依赖该观察，极端窄矮视口仍由 `max-height` 与 `overflow` 保证按钮可达。

## 验收

- 统一高度：1280×800（含筛选 chips）、1440×900 下 4 个列头筛选与 390×844 窄屏面板均为 380px；320×720 面板在视口内翻转/夹取且无页面横向溢出。
- 宽度调整：拖动/键盘调整只改变目标面板宽度，Home/End/Enter/双击恢复边界与默认；刷新/重开保持；视口/抽屉边界夹取；`<=640px` 隐藏把手；列头默认 320px、窄屏与账号默认 520px。
- 底栏与导出：列头与窄屏底栏均为左下角“清除筛选”、右下角“导出 N”+“完成”单行，无已选值时清除禁用，`N` 与 `filtered` 导出总数一致；点击导出关闭气泡并打开既有范围弹层且预选当前筛选/XLSX/CSV 可切换；0 结果禁用导出；清空只清对应筛选并保持面板打开；Esc/完成回焦、点外不抢焦点。
- 交互回归：三态全选与 `全选(N)`、反选（仅可见项、保留搜索外已选）、清空当前字段/全部字段、悬停“仅看此项”仅保留该值、搜索回顶与清除回焦、无匹配/加载/错误状态、页签方向键/Home/End 与计数徽标、账号页筛选宽度调整与既有字段/应用/取消行为。
- 门禁：`pnpm check`、`pnpm build`、隔离实例走查与实际入口走查通过；实际查看截图、浏览器控制台与服务端日志无意外错误；用户验收。
