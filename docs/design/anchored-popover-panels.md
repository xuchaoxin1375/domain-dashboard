## 锚定气泡面板与可复用三段式设计

- 状态：Accepted，2026-12-20 已实现并在实际入口验证；第五轮修订补充推开式抽屉避让、点击外部与 Esc 关闭（证据见 [SPEC-0017](../specs/0017-anchored-popover-panels.md)）；2026-12-23 补充域名列头多选筛选与窄屏筛选复用本外壳（即时生效、滚动重定位，见 [SPEC-0028](../specs/0028-domain-column-filters.md)）；2026-12-23 补充域名筛选固定外框与图标化操作布局（380px 统一高度、标题由操作栏/字段页签替代、行级“仅看此项”、文档尺寸观察重定位，见 [域名筛选器固定外框与图标化操作布局设计](filter-popover-fixed-frame.md) 与 [SPEC-0031](../specs/0031-filter-popover-fixed-frame.md)）；2026-12-24 账号页筛选改为 Cloudflare 完整版条件构建器（560px 固定三段式、窄屏同一面板两行条件布局），见 [账号页 Cloudflare 风格条件筛选设计](account-cloudflare-filters.md) 与 [SPEC-0034](../specs/0034-account-cloudflare-filters.md)；2026-12-24 同一通用 560px 条件面板与紧凑列头/分组外壳用于域名双入口（两层 AND、统一摘要与重叠说明），见 [域名列表双筛选入口与可复用筛选原语设计](dual-filter-entry.md) 与 [SPEC-0036](../specs/0036-dual-filter-entry.md)；2026-12-24 账号页升级为双入口高标准，列头气泡与窄屏字段页签面板复用同一外壳并按账号页独立宽度键持久化，根级/非定位祖先挂载时定位退化为视口 `fixed` 坐标，见 [账号列表双筛选入口设计](account-dual-filter-entry.md) 与 [SPEC-0038](../specs/0038-account-dual-filter-entry.md)）；2026-12-24 后续按 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) 对齐原型：桌面列头气泡增加可排序列升序/降序条、搜索+原序/名称/计数选项排序、重复项/唯一项与说明浮层、导出菜单（计数 CSV/筛选结果）；窄屏改为原生 `<dialog>` 模态底部抽屉、字段页签、左滑“仅看此项”及 Tab 聚焦等价入口，不再使用锚定分组面板与窄屏宽度持久化；2026-12-25 域名列表吸顶工具栏/表头偏移变化时通过 `ANCHORED_POPOVER_REFRESH_EVENT` 触发重定位，见 [域名列表吸顶工具栏与表头设计](domain-list-sticky-header.md) 与 [SPEC-0040](../specs/0040-domain-list-sticky-header.md)；2026-12-28 共享外壳扩展可选侧边定位与菜单语义（`sidePlacement="right"|"left"`、`role="menu"`、`ariaDescribedBy`、`preferAbove` 与 pointer/focus/key 事件转发）供域名悬停/操作按钮右侧纵向气泡 `RowActionBubble` 复用，右侧优先→左侧→上下回退，默认工具栏气泡行为不变，见 [域名列表快捷操作与悬停气泡设计](domain-quick-actions.md) 与 [SPEC-0053](../specs/0053-domain-quick-actions.md)；2026-12-29 共享外壳扩展可选 `portal`（portal 到 `body`，避开 `.table-card { overflow: clip }`）与 `role="tooltip"`，供 `ActionLimitButton` 超限原因气泡使用（锚定整条批量条、隐藏箭头），随后 `SelectionScopeMenu` 复用 `AnchoredPopover` portal + `role="menu"` 作为各表工具栏“选择范围”锚定菜单（`className="selection-scope-panel"`、z-index 60、内部内容滚动，动作后/Esc 回焦触发按钮），默认工具栏气泡行为不变；2026-12-29 共享外壳外层补 `tabIndex={-1}` 供对话框容器程序化聚焦，并供 `ToolbarMoreSheet` 桌面锚定气泡复用（portal、`role="dialog"`、360px、固定头部 + 唯一滚动正文 + `.toolbar-sheet-*` 内容模板，悬停/点击/焦点/回焦见 [更多操作桌面锚定气泡与悬停触发设计](toolbar-more-popover.md) 与 [SPEC-0057](../specs/0057-toolbar-more-popover.md)）。
- 日期：2026-12-20
- 关联：[SPEC-0017](../specs/0017-anchored-popover-panels.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)、[表格显示选项页签分组设计](display-options-tabs.md)、[账号筛选与批量同步操作设计](account-sync-filters-bulk.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 背景与问题

- “显示选项”面板已完成三轮改造：三页签（显示列/列顺序/列宽）、固定三段式（标题与页签 / 单一滚动正文 / 固定底栏）、锚定“显示选项”按钮的带箭头气泡，以及底栏左侧页签专属恢复、右侧全局恢复与完成。
- “筛选”面板此前仍是直接放在工具栏卡片内的普通下拉卡片：`.filter-panel` 以工具栏卡片为定位上下文（`top: calc(100% - 6px)`、`left: 12px`，无箭头、无上下翻转与视口可用高度约束），字段区与底栏没有作为独立可滚动正文/固定底栏；与“显示选项”的气泡归属感与窄屏空间利用不一致。
- 两处气泡都需要相同的触发按钮锚定、箭头、窗口 resize 重定位与上下翻转逻辑；若在页面里各自复制，后续维护容易分叉。因此抽出共享 `AnchoredPopover`（含 `useAnchoredPopover` 定位与 `.popover-panel` / `.popover-arrow` / `.popover-body` 样式），显示选项与筛选面板都复用该外壳，并把这套三段式与页签设计沉淀为可复用参考。
- 第五轮用户反馈：域名页右侧推开式详情抽屉打开时，“显示选项”气泡右侧被抽屉遮挡；点击面板外空白与按 Esc 不能关闭筛选/显示选项。经交互式确认：气泡避让到抽屉左侧主内容区，保持推开式抽屉与主内容并列的空间关系；点击面板外与按 Esc 对全部共享气泡都关闭：账号页草稿型筛选等同取消并丢弃草稿，显示选项与域名列头即时筛选保留已生效状态。
- 进一步核对关闭与焦点契约：点击外部关闭不把焦点抢回触发按钮，Esc 与“完成/取消/应用”等明确动作回焦触发按钮；气泡仍不加遮罩或焦点陷阱，不改成模态 `dialog`。

### 目标与用户结果

- 工具栏锚定气泡统一为同一套“触发按钮锚点 + 指针箭头 + 固定三段式 + 标准关闭”体验：
  - “筛选”与“显示选项”都由各自触发按钮通过 `ref` 锚定，`aria-haspopup="dialog"`、`aria-expanded`、`role="dialog"` + 可访问名称一一对应。
  - 气泡优先在按钮下方间隔 12px 弹出，水平方向优先对齐按钮左缘并限制在视口与推开式抽屉左侧的主内容区内；下方可用高度不足且上方更大时翻到按钮上方。
  - 气泡宽度由使用场景配置（显示选项 360px、筛选面板默认 520px、列头筛选默认 320px）；桌面列头筛选在 `AnchoredPopover` 可选 `resize` 下可按右缘把手拖动/方向键调整宽度并持久化（列头 280–720px；窄屏列筛选按 SPEC-0039 改为全宽原生底部抽屉，不再使用锚定/宽度持久化；Home/End 到最小/最大，Enter/双击恢复默认，Esc 取消拖动），实际宽度继续受视口与抽屉边界夹取；`<=640px` 统一相对工具栏卡片左右各留 8px 并隐藏把手，320px 不横向溢出。
  - 标题（可含页签条）固定、正文是唯一纵向滚动区、底栏操作固定；窄屏/矮视口只滚正文，底栏按钮始终可见。
  - 点击面板外任意区域或按 Esc 关闭气泡；筛选等同取消并丢弃未应用草稿，显示选项保留已即时生效的偏好；Esc 与明确按钮关闭回焦触发按钮，点击外部关闭不抢焦点。
  - 推开式抽屉打开时，气泡水平位置随主内容区收缩重算，右缘停在抽屉左侧并留 12px 间距，不覆盖抽屉，也不被抽屉遮挡。
- 筛选面板（账号页、域名页）保留全部既有字段、草稿/应用分离、URL 还原、生效 chips 与“取消/应用筛选”行为；取消、应用与 Esc 后焦点回到“筛选”触发按钮，点击外部关闭不应用草稿且不抢焦点。
- 显示选项保留三页签、即时生效、持久化、`aria-live` 播报、底栏恢复按钮分组、完成回焦及非模态关闭方式；完成或 Esc 关闭回焦触发按钮，点击外部或再次点击触发按钮关闭不额外抢焦点。
- 该设计可作为项目内后续工具栏气泡/三段式面板的参考模板，并同步到 `frontend-design` 与 `admin-console-design` 的对应参考文档。

### 非目标

- 不把筛选面板或显示选项改为模态 `<dialog>`、抽屉、遮罩式弹窗或焦点陷阱；不因推开式抽屉遮挡而把气泡 `z-index` 提升到抽屉上层，也不改变抽屉与主内容并列的空间关系。
- 不改变筛选字段集合、筛选语义、URL 参数、草稿/应用边界、表头排序、选择/批量、显示选项存储键或偏好格式。
- 不修改 `/design/table-lab` 实验页的筛选面板；不修改表格协议、列宽/列顺序拖动、单元格模板、工具栏排列或服务端行为。
- 不要求每个气泡都带页签：简单表单类气泡只使用标题 + 正文 + 底栏；页签用于并列任务分组（如显示列/列顺序/列宽）。

### 可复用规范

- **材质（2026-12-30，SPEC-0061）**：非模态锚定气泡 `.popover-panel` 与 `.popover-arrow` 只挂共享毛玻璃预设 `.glass-panel` / `.glass-panel-arrow`（与批量浮条 `.glass-dock` 共用唯一毛玻璃定义，不按浮条/菜单/位置分档），由 `styles.css` 集中管理 `:root --glass-*` Glassmorphism 玻璃拟态配方（参照 skill `blur-material-showcase` 原型默认值）——透明底色叠加 58%→36%→24% 主题 `surface` 渐变填充、顶部径向高光 `radial-gradient(70% 50% at 12% 0%, rgba(255,255,255,0.55) 0%, transparent 70%)` 与底部白色高光、`backdrop-filter: blur(16px) saturate(160%)`、1px 白色亮边 `rgba(255,255,255,0.533)`（深色主题 0.18）与双层柔影 `0 26px 52px -24px rgba(5,10,20,0.55), 0 3px 10px rgba(5,10,20,0.18)`，无颗粒；箭头与面板同背景/同边/同模糊。组件不自行声明玻璃背景/边框/阴影/模糊，也不新增预设外 `backdrop-filter`。无 `backdrop-filter`、`prefers-reduced-transparency: reduce`、`prefers-contrast: more` 时由预设类统一回退不透明主题实色并移除模糊/背景图（高对比加强边框）。**可读性最终解释权归用户**：agent/skills 仅初步测量对比度与查看真实截图、把背景文字透出等风险提示一次并记录，用户确认的统一预设/档位不反复修改，最终以用户验收为准。模态弹窗、抽屉、`FilterBottomSheet`/`.filter-sheet` 底部抽屉与 Toast 保持实色；面板内 `.filter-export-menu`/`.filter-help-pop` 桌面 portal 到 `body` 共用 `.glass-panel`（窄屏留在底部抽屉内），避免嵌套带 `backdrop-filter` 的玻璃面板导致模糊失效；不改变本文所有几何、层级、关闭、焦点与动作语义。详见 [二级菜单与锚定浮层毛玻璃材质设计](glass-secondary-popups.md) 与 [SPEC-0061](../specs/0061-secondary-popup-glass.md)。

#### 1. 通用气泡外壳与几何

| 项 | 规范 |
| --- | --- |
| 组件/钩子 | [`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx) + [`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts) + [`popover-position.ts`](../../apps/web/src/lib/popover-position.ts)；页面传 `anchorRef`、`fallbackAnchorRef?`、`maxWidth`、`className`、`label`、`role?`（默认 `dialog`，可设 `menu`/`tooltip`）、`portal?`（默认 `false`，设 `true` 时 portal 到 `body`）、`ariaDescribedBy?`、`preferAbove?`、`sidePlacement?`（`right`/`left`）、`onDismiss?`、可选 pointer/focus/key 事件转发与内容 |
| 共享样式 | `.popover-panel`（定位/卡片/纵向 flex/`overflow: visible`）、`.popover-arrow`（12×12 旋转箭头，向上/向下随 `data-placement` 切换）、`.popover-body`（`flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain`）、`.panel-actions` 固定底栏 |
| 触发按钮 | 传入 `ref`；设置 `aria-haspopup="dialog"` 与 `aria-expanded`；图标 + 文本 + 可选计数，例如“筛选（1）” |
| 水平定位 | 桌面（>640px）左缘优先对齐触发按钮左缘，并夹取在视口左侧 `margin=12px` 至可用右边界内；推开式抽屉打开时可用右边界为抽屉左缘，气泡右缘与抽屉保持 `margin=12px` 间距，必要时左移或收缩宽度；`<=640px` 宽度为工具栏卡片内容宽减 16px、相对卡片左右各留 `narrowInset=8px`；宽度上限由 `maxWidth` 配置 |
| 垂直定位 | 默认在触发按钮下方 `gap=12px`；`spaceBelow < flipThreshold(300px)` 且 `spaceAbove > spaceBelow` 时翻到按钮上方；最大高度取触发按钮与视口/顶栏之间的可用空间，正文在限高内滚动 |
| 箭头 | 旋转方形边线与面板边框同色，水平中心指向触发按钮中心并限制在气泡左右 18px 内；下方弹出时位于上沿外，上方弹出时位于下沿外；无触发按钮/无法取得锚点时 `data-anchored="false"` 隐藏箭头并回退到工具栏卡片下方 |
| 重定位 | 监听 `window.resize`、捕获阶段 `scroll`（表格容器横滚时锚点会相对定位容器移动）、`ANCHORED_POPOVER_REFRESH_EVENT`（粘顶表头偏移变化/工具栏高度变化），并用 `ResizeObserver` 观察触发按钮、定位容器及 `documentElement`/`body`（筛选 chips 撑高工具栏、账号作用域条出现等外部布局位移时重新测量，气泡翻转/收缩到视口内）；使用 rAF 合并更新；上方弹出使用 `bottom` 固定面板下缘，内容变矮/变高时始终贴着触发按钮；推开式抽屉开关引起主内容/工具栏卡片宽度变化时同步重算右边界 |
| 层叠 | 面板位于真实定位祖先（如 `.toolbar-card`、`.domains-table-region` 的 `position: relative`）内时按容器内绝对坐标定位；挂载在 `.page` 根级、`offsetParent` 为 `body`/静态祖先时退化为视口 `fixed` 坐标，避免绝对定位参照初始包含块跑到视口外。面板 `z-index: 30`，保持在顶栏(50)、侧栏(40)与推开式抽屉(45)之下；靠几何避让而非提升层级处理抽屉重叠，不锁 body 滚动，默认不引入 portal 或遮罩；`portal` 由需要避开 `.table-card { overflow: clip }` 或位于工具栏卡片的轻量浮层显式启用：`.action-limit-popover`（`z-index: 65`、无箭头、pointer-events: none）与 `.selection-scope-panel`（`z-index: 60`、保留箭头、`role="menu"`、内容区滚动） |
| 关闭与焦点 | 共享外壳在 `pointerdown` 捕获阶段检测面板与触发按钮之外的目标，在 `document` 的 `keydown` 冒泡阶段处理 Esc（`defaultPrevented`、输入法组合 `isComposing`、焦点在其他已打开 `dialog` 内时跳过），向使用方回调 `onDismiss(reason)`（`outside` / `escape`）。点击触发按钮自身由按钮 `click` 切换开合，不触发外部关闭。 |

#### 2. 三段式结构

```text
.popover-panel（纵向 flex，padding 14px，overflow 只对箭头可见）
├─ 标题行 / 页签条 / 固定操作区（flex: none，固定；域名筛选以图标化操作栏/字段页签替代标题）
├─ .popover-body（唯一纵向滚动区：min-height: 0; overflow-y: auto）
│  └─ 表单字段 / 页签内容 / 列表 / 操作说明信息卡
├─ .panel-actions（flex: none，固定底栏，border-top 分隔）
└─ .popover-arrow（绝对定位装饰，aria-hidden）
```

- 标题与底栏必须在滚动容器之外；不要把整个面板设为 `overflow-y: auto`，也不要让内层列表/页签内容再出现第二个纵向滚动条。桌面列头筛选气泡头部不放重复标题，以排序条/搜索行/批量行替代；固定高度 380px、视口不足时夹取，排序/搜索/批量/说明与底栏都在滚动区外固定；窄屏列筛选不在本外壳内，使用 `FilterBottomSheet` 原生 `<dialog>` 模态底部抽屉（标题、关闭、字段页签、唯一滚动清单、固定底栏）；只有选项列表滚动；底栏左下角为“清除筛选”，右侧为“导出 N”与主按钮“完成”。
- 面板 `overflow: visible` 只为箭头溢出边框；只要内容仍在 `.popover-body` 内并设置 `min-height: 0`，限高时正文会自动收缩并滚动。
- 底栏主次操作仍用 `.btn`：条件面板为幽灵“取消” + 主按钮“应用筛选”；显示选项为底栏左侧当前页签恢复（幽灵，默认禁用），右侧“恢复全部默认”（幽灵）与“完成”（次按钮），宽度不足时允许换行但按钮保持在面板内；桌面列头筛选底栏复用 `FilterPopoverFooter`：左侧“清除筛选”（幽灵，无选择禁用）与“导出 N ▾”菜单（导出计数 CSV / 导出筛选结果），右侧“完成”（主按钮），默认 320px 单行不换行、极窄允许折行且按钮保持面板内；窄屏底部抽屉复用同一底栏（按钮高 36px）。
- 可选的 `aria-live="polite"` 播报区放在面板内、不在滚动正文里；关闭后的焦点按关闭方式约定：筛选的取消/应用/Esc、显示选项的完成/Esc 将焦点送回触发按钮；点击面板外关闭不抢焦点，让焦点留在实际点击目标。

#### 3. 页签分组（参考显示选项）

- 页签条复用 `.import-tabs` / `.import-tab` 视觉与 `.display-tabs` 布局，位于固定标题（或域名筛选的图标化操作栏/字段页签头）下方、正文上方；使用 `role="tablist"`、`role="tab"`、`aria-selected`、`aria-controls`、`role="tabpanel"`、`aria-labelledby` 与 `hidden`。
- 默认激活首个页签（“显示列”），每次打开重置为默认页签但不重置持久化偏好；同一次打开内切换只切换视口，不改变表格或数据状态。
- roving `tabIndex`：激活页签 `0`，其余 `-1`；聚焦页签时 `ArrowLeft`/`ArrowRight` 循环切换并激活目标，`Home`/`End` 激活首/末项；未激活页签内容不可聚焦。
- 页签内容只保留当前页签的滚动正文：默认页签不占用其他页签内容高度；隐藏页签不渲染可见高度；切页时底栏的页签专属动作随当前页签切换。
- 说明内容使用共享信息卡（`.display-guide` + 标题 + 分点 + 加粗标签）与键帽（`.display-key`）等已沉淀的视觉语言，不重复页签同名标题。

#### 4. 参考实现与复用清单

| 用途 | 参考实现 | 复用原语/样式 | 差异与边界 |
| --- | --- | --- | --- |
| 通用外壳与定位 | [`AnchoredPopover.tsx`](../../apps/web/src/components/AnchoredPopover.tsx)、[`useAnchoredPopover.ts`](../../apps/web/src/components/useAnchoredPopover.ts)、[`popover-position.ts`](../../apps/web/src/lib/popover-position.ts)、[`styles.css`](../../apps/web/src/styles.css) 的 `.popover-panel` / `.popover-arrow` / `.popover-body` | `panelRef` 由外壳持有；`maxWidth` 配置尺寸；定位属性写入 `data-placement` / `data-anchored` 与 `--popover-arrow-x`（侧边定位使用 `--popover-arrow-y`）；纯函数计算水平视口与抽屉边界夹取；外壳统一处理外部点击与 Esc 关闭；可选 `sidePlacement` 启用侧边定位并依次回退左侧/下方/上方，`role="menu"` 与 `ariaDescribedBy` 供菜单型气泡使用 | 回调只携带 `outside`/`escape` 原因，不直接决定业务关闭语义；无触发按钮时隐藏箭头并回退；默认未传 `sidePlacement` 时保持下方/上方与宽度夹取行为 |
| 域名悬停/操作按钮右侧气泡 | [`RowActionBubble.tsx`](../../apps/web/src/components/table/RowActionBubble.tsx)、[`RowContextMenu.tsx`](../../apps/web/src/components/table/RowContextMenu.tsx)（`RowMenuActionItems`）、调用方 [`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) | `AnchoredPopover`（`maxWidth=248`、`sidePlacement="right"`、`role="menu"`、`ariaDescribedBy` 关联提示行、pointer/focus 事件转发）、`.row-action-bubble*`、`.row-context-menu-item` 行模板、portal 到 `body` 使用视口 `fixed` 坐标、`.popover-panel[data-placement="right"|"left"]` 侧边箭头 | 248px 经典毛玻璃圆角纵向气泡（材质按 SPEC-0061），顶部提示行“点击打开详情，编辑名称服务器”+ 五项动作（复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名），与右键菜单共用 `buildDomainActions`/`RowMenuActionItems`；右侧放不下翻左、两侧不足回退下方/上方并水平夹取视口；纯悬停/临时展示，Esc/点外/选择关闭与回焦由 `DomainTable` 协调；详见 [域名列表快捷操作与悬停气泡设计](domain-quick-actions.md) 与 [SPEC-0053](../specs/0053-domain-quick-actions.md) |
| 通用条件面板（Cloudflare 完整版，账号页/域名条件层） | [`FilterConditionsPanel.tsx`](../../apps/web/src/components/table/FilterConditionsPanel.tsx)、[`FilterConditionChips.tsx`](../../apps/web/src/components/table/FilterConditionChips.tsx)，调用页 [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) | `AnchoredPopover`（默认 560px 固定宽）、`.filter-conditions-panel`、`.filter-condition-*`（固定标题/AND-OR 切换、唯一滚动条件区、固定底栏与桌面 `120px 120px minmax(160px,1fr) 32px` 条件行，≤640px 两行网格）、`.chips-row`/`.filter-condition-chip` | 字段/操作符/值条件行、草稿/应用分离、枚举显式选择、最多 5 条至少 1 行；chips 文本编辑聚焦对应行、独立 × 立即移除、清除全部只清条件不清搜索；Apply/关闭/Esc 回焦触发按钮，点外不抢焦点，关闭丢弃草稿；窄屏同一面板两行条件布局，不用底部抽屉/左滑 |
| 列头多选筛选气泡 | [`ColumnFilterPopover.tsx`](../../apps/web/src/components/table/ColumnFilterPopover.tsx)、[`FilterOptionList.tsx`](../../apps/web/src/components/table/FilterOptionList.tsx)，调用页 [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、表头 [`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) | `AnchoredPopover`（默认 320px，可调 280–720px 并按页面独立键持久化）、固定 380px `.column-filter-panel`、`.resize-handle`/`.popover-resize-handle`、`.filter-option-actions`/`.filter-option-action*`、`.filter-option-body`、`.filter-option-only`、`.panel-actions`、`.filter-popover-footer`、`.th-filter` | 列头漏斗按钮锚定；无重复标题，顶部两列图标化操作栏为三态全选(N)/反选，固定搜索框与唯一滚动复选清单，行悬停/键盘聚焦“仅看此项”，底栏左下角清除筛选、右侧导出 N（当前筛选结果总数，域名页打开既有导出范围弹层预选筛选与 XLSX，账号页直接按当前筛选结果导出 XLSX）+ 主按钮完成（已选摘要为 `sr-only` `aria-live`）；即时生效且面板保持打开，勾选/清空直接写 URL；没有应用/取消；Esc/点外/再次点击关闭保留已生效选择，Esc/完成回焦漏斗、点外不抢焦点；右缘把手拖动/方向键/Home/End/Enter/双击恢复默认宽度并持久化；`useAnchoredPopover` 捕获滚动事件与文档尺寸变化，使表格横滚或 chips 布局位移时跟随并留在视口内 |
| 通用多字段底部抽屉（域名/账号列筛选层） | [`FilterGroupTabsPanel.tsx`](../../apps/web/src/components/table/FilterGroupTabsPanel.tsx) 与 [`FilterBottomSheet.tsx`](../../apps/web/src/components/table/FilterBottomSheet.tsx)，调用页 [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) | 原生 `<dialog>` 模态底部抽屉 `FilterBottomSheet`（≤800px 全宽贴底、桌面卡片视图 `>=801px` 为 560px 居中贴底、`height: min(660px, calc(100dvh - 24px))`、遮罩、拖动条、标题/关闭、焦点圈定与回焦；不再使用 `AnchoredPopover` 或窄屏宽度持久化）、`.filter-group-tabs`/`.filter-group-tabpanel`、`FilterOptionList`（排序条/搜索+原序·名称·计数/批量行/说明/左滑 84px 裁剪揭示与 Tab 等价入口/唯一滚动清单）、`FilterPopoverFooter` | 域名卡片视图（任意宽度）与 ≤800px 窄屏工具栏“列筛选”入口、账号窄屏工具栏“列筛选”入口与表头漏斗（单字段 `ColumnFilterPopover narrow`）；顶部 4 字段页签（域名 4 字段；账号 4 字段：账号/注册商/连接状态/跳过全量，均带已选计数徽标、方向键/Home/End、≤360px 2×2 网格）一次只显示当前字段；底栏固定跨字段“清除筛选”、导出菜单与“完成”；行高 44px、底栏按钮 36px，关闭/遮罩/Esc/完成回焦触发入口，Esc 先关导出菜单/说明；即时生效语义不变；详见 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) |
| 显示选项气泡 | [`DisplayPanel.tsx`](../../apps/web/src/components/DisplayPanel.tsx)，调用页 [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`WhoisToolPage.tsx`](../../apps/web/src/pages/WhoisToolPage.tsx) | `AnchoredPopover`（`maxWidth=360`）、`.display-panel`、`.display-tabs`/`.import-tab`、`.popover-body`、`.display-body`、`.display-footer`、`.display-guide`、`.display-key`、`.panel-actions` | 三页签、即时生效与偏好持久化；`TablePrefsController` 不变；点外部/Esc/完成/再次点击关闭，显示选项保留即时偏好；Esc/完成回焦，点外不抢焦点 |
| 工具栏“选择范围”菜单 | [`SelectionScopeMenu.tsx`](../../apps/web/src/components/table/SelectionScopeMenu.tsx)，调用页 [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx)、[`WhoisResultPanel.tsx`](../../apps/web/src/components/WhoisResultPanel.tsx)、[`WhoisHistoryPanel.tsx`](../../apps/web/src/components/WhoisHistoryPanel.tsx) | `AnchoredPopover`（portal、`role="menu"`、`maxWidth=320`）、`.selection-scope-panel`/`.selection-scope-*`、`.row-context-menu*` 动作行 | 由 `SelectionScopeTrigger` 锚定，未选中也可打开；菜单动作含全选/取消当前筛选结果、反选本页、反选当前筛选结果与 Z>0 时的仅选当前筛选结果；打开聚焦首个可用项、方向键/Home/End、Esc/动作后回焦触发按钮、点外不抢焦点；从“更多操作”打开时锚定并回焦“更多”按钮；详见 [表格选择作用域设计](table-selection-scope.md) |
| 工具栏“更多操作”桌面气泡 | [`ToolbarMoreSheet.tsx`](../../apps/web/src/components/table/ToolbarMoreSheet.tsx)，调用页 [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx)、[`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) | `AnchoredPopover`（portal、`role="dialog"`、`maxWidth=360`、`tabIndex={-1}`）、`.toolbar-more-panel`/`.toolbar-more-head`/`.toolbar-more-body`/`.toolbar-more-close`、`.toolbar-sheet-*` 内容模板 | 仅 `>800px` 桌面使用，悬停约 120ms 展开/移出约 200ms 收起与点击切换；标题/关闭固定、仅正文滚动；点击/键盘打开焦点进面板，Esc/关闭/选择回焦“更多”，点外/失焦不抢焦点；`≤800px` 继续用 `FilterBottomSheet` 底部抽屉，见 [SPEC-0057](../specs/0057-toolbar-more-popover.md) |
| 表格页集成 | `AccountsPage.tsx` / `DomainsPage.tsx` 的工具栏 `.toolbar-card` 定位上下文，`WhoisToolPage.tsx` 的结果工具栏卡片 | 现有工具栏按钮、`.chips-row`/`.chip`、表单 `.field` 与底栏按钮 | 不新增第二个筛选/显示选项入口，不改变表格协议与页面其他操作 |

### 交互与状态契约

| 场景 | 触发 | 期望结果 |
| --- | --- | --- |
| 打开筛选气泡 | 点击“筛选” | 面板按触发按钮定位（下方/上方、夹取）并显示箭头；标题、字段正文、底栏“取消/应用筛选”可见；`aria-expanded=true`；打开显示选项会收起筛选气泡 |
| 取消筛选 | 点击“取消” | 关闭面板，不应用草稿、不改 URL/结果；焦点回到“筛选”触发按钮 |
| 应用筛选 | 点击“应用筛选” | 写入 URL 可还原参数并应用结果/chips；关闭面板；焦点回到“筛选”触发按钮；再次打开看到已应用值 |
| 点击外部或按 Esc | 在筛选/显示选项气泡打开时点击面板与触发按钮之外的任意区域（含推开式抽屉、页面空白、表格行），或按 Esc | 关闭当前气泡；筛选等同取消并丢弃未应用草稿、不改 URL/结果，显示选项保留已即时生效的偏好；Esc 回焦对应触发按钮，点外关闭让焦点留在实际点击目标；若 Esc 已被内部控件取消（`defaultPrevented`，如列宽拖动）或焦点位于其他已打开 `dialog` 内则不关闭；再次点击触发按钮自身仍可切换开合，且不会先按外部关闭再重开 |
| 推开式抽屉开关 | 域名页打开/关闭右侧推开式详情抽屉，或气泡打开期间抽屉状态变化 | 主内容区宽度变化触发 `ResizeObserver` 重算；气泡右缘停在抽屉左侧 12px，必要时左移或收缩宽度，不覆盖抽屉也不被抽屉遮挡；抽屉关闭后恢复仅按视口夹取 |
| 打开显示选项 | 点击“显示选项” | 气泡锚定该按钮，默认“显示列”；打开筛选会收起显示选项 |
| 切换/操作显示选项 | 页签/复选框/上移下移/恢复按钮 | 即时生效与持久化；底栏与 `aria-live` 同步；关闭方式为“完成”、再次点击显示选项、点击外部或按 Esc；完成/Esc 回焦触发按钮，点外不抢焦点 |
| 视口变化 | 窗口缩放、触发按钮或工具栏卡片尺寸变化 | rAF 重定位宽度/水平位置/上下翻转/最大高度/箭头位置；不产生页面横向溢出 |
| 极窄视口（320px） | 打开任一气泡 | 气泡相对工具栏卡片左右各 8px；正文可滚动到底、头尾固定；底栏折行时按钮全部在面板内；无横向滚动 |
| 域名列头筛选 | 点击列头漏斗 → 勾选/清空 → 点外/Esc/再次点击 | 气泡锚定漏斗并带箭头；勾选/清空立即写 URL（重复键）并保持面板与焦点；关闭不回滚已生效选择；表格横滚或推开式抽屉开关时重算位置并避让抽屉 |
| 域名操作气泡 | 悬停/键盘聚焦域名，或点击/键盘/触屏操作按钮 | 右侧优先弹出 248px 纵向气泡（右侧不足翻左，两侧不足回退下方/上方并夹取视口），带侧边箭头、提示行与五项动作；纯悬停/临时展示，移入保持、移出/失焦/点外/Esc/选择后关闭并符合回焦规则；操作按钮悬停不自动展开；右键菜单与气泡互斥；详见 [SPEC-0053](../specs/0053-domain-quick-actions.md) |

### 机制图

```mermaid
flowchart TB
  A["点击工具栏触发按钮<br>筛选 / 显示选项"] --> B["记录 anchorRef<br>aria-haspopup=dialog / aria-expanded"]
  B --> C["挂载 AnchoredPopover<br>共享 .popover-panel + .popover-arrow"]
  C --> D["测量按钮、工具栏卡片<br>与推开式抽屉右边界"]
  D --> E["计算宽度、视口与抽屉边界夹取<br>上下翻转、最大高度、箭头位置"]
  E --> F["固定标题或图标操作栏/字段页签 + 固定操作区 + 单一滚动 .popover-body + 固定底栏"]
  F --> G{"关闭或操作"}
  G -->|筛选| H["草稿修改；应用写入 URL<br>取消/点外/Esc 丢弃草稿"]
  G -->|显示选项| I["显隐/顺序/列宽即时生效并持久化<br>完成/再次点击/点外/Esc 关闭"]
  H --> J["Esc/取消/应用回焦触发按钮<br>点外不抢焦点"]
  I --> K["Esc/完成回焦触发按钮<br>点外不抢焦点"]
  J --> L["resize / ResizeObserver 重算<br>抽屉开关后避让边界"]
  K --> L
```

### 关键决策与替代方案

- **抽出共享外壳而不是继续各写一份定位**：两处气泡的锚定、箭头、翻转、夹取与重算逻辑完全一致，只有宽度、内容与底栏动作不同；共享 `AnchoredPopover` 降低 JS/CSS 分叉与回归成本。定位仍只用项目已有 React/CSS 与 `ResizeObserver`，不引入第三方浮层库，避免首屏体积与样式覆盖成本。
- **账号条件面板使用 560px 固定宽度**：Cloudflare 完整版条件行（字段/操作符/值/移除）需要固定标题/唯一滚动条件区/固定底栏的宽松布局，按标准取 560px；轻量固定字段面板仍可用 520px；桌面列头筛选默认 320px 并支持 280–720px 可调宽；窄屏列筛选按 SPEC-0039 使用全宽原生 `<dialog>` 模态底部抽屉，不再使用锚定分组面板或宽度持久化。共享外壳的 `maxWidth`/`resize` 配置不受影响。
- **保留两种任务语义但统一关闭入口**：筛选是草稿/应用模型，关闭（取消、点外、Esc、应用）都不把草稿写入生效状态；显示选项是即时偏好模型，关闭保留已生效偏好。两类气泡都支持点击外部与 Esc，仍不新增遮罩或焦点陷阱；Esc 属于键盘退出并回焦触发按钮，点外关闭不抢焦点。内部控件已处理的 Esc（如列宽拖动取消）与其他已打开 `dialog` 内的 Esc 不重复触发关闭。
- **气泡避让推开式抽屉而不是提升层级**：推开式详情抽屉与主内容同层并列，抽屉是用户正在对照的上下文；把气泡 `z-index` 提到抽屉之上会临时覆盖抽屉内容，破坏同层空间模型。共享定位把可用右边界设为抽屉左缘并保持 12px 间距，必要时左移或收缩宽度，`z-index` 仍低于抽屉；1200px 起域名筛选 520px 与显示选项 360px 均可完整容纳，账号条件面板同样按可用边界夹取。
- **账号页条件面板与列头筛选共存**：2026-12-24 起账号页以工具栏“条件筛选”+ 560px 锚定三段式条件面板承载条件层（字段/操作符/值条件行、草稿/应用分离、AND/OR 切换、chips 编辑/移除/清除全部），顶部搜索 `q` 独立序列化并与条件按 AND 组合；窄屏同一条件面板条件行两行布局，不使用底部抽屉/左滑。按 [SPEC-0038](../specs/0038-account-dual-filter-entry.md) 升级为双入口高标准后，新增“账号/注册商/连接状态/跳过全量”列头漏斗层，按 [列头值筛选弹窗原型对齐设计](filter-popover-prototype-alignment.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md) 提供桌面排序/选项排序/批量说明/导出菜单，以及窄屏原生模态底部抽屉、左滑揭示与 Tab 等价入口；两层 AND、统一摘要/清除与同字段重叠说明保持不变。详见 [账号列表双筛选入口设计](account-dual-filter-entry.md)、[账号页 Cloudflare 风格条件筛选设计](account-cloudflare-filters.md)、[SPEC-0034](../specs/0034-account-cloudflare-filters.md) 与 [SPEC-0039](../specs/0039-filter-popover-prototype-alignment.md)。域名页列头筛选同按 SPEC-0039 提供桌面增强与窄屏底部抽屉；显示选项继续使用三页签锚定气泡。
- **侧边定位作为共享外壳的可选扩展，不替换默认上下定位**：域名悬停/操作气泡需要贴在域名右侧且不被 `.table-scroll` 裁剪，因此 `RowActionBubble` portal 到 `body` 并复用 `AnchoredPopover`/`useAnchoredPopover` 的视口定位、重定位和关闭逻辑；只有显式传 `sidePlacement` 才启用右侧→左侧→上下回退与 `--popover-arrow-y` 侧边箭头，工具栏筛选/显示选项/列头气泡保持原有下方/上方定位、宽度夹取和抽屉避让行为不变。

### 失败与回滚

- 无服务端、数据库、存储键或偏好格式变更；回滚只需恢复对应组件/样式/触发按钮接线，筛选与显示选项现有行为与数据不受影响。
- 无法取得触发按钮（未传 `anchorRef` 或节点已卸载）时：`data-anchored="false"` 隐藏箭头并回退为工具栏卡片下方布局，面板内容仍可操作；无推开式抽屉时右边界回退为视口宽度，与旧行为一致。侧边气泡两侧空间均不足时自动回退为下方/上方并水平夹取在视口内，窄屏 390/320 不产生页面横向溢出；定位失败不影响关闭或业务动作，无持久化状态需清理。
- 气泡内容超长或视口极窄时由 `.popover-body` 单一滚动保证所有字段/操作可达；若浏览器不支持 `ResizeObserver` 或 CSS 自定义属性则回退到窗口 `resize` 与默认变量值，不阻塞打开/关闭；可用边界窄于气泡最大宽度时按可用宽度收缩（最小为 0），由正文滚动与底栏折行兜底。
- 筛选草稿在关闭/取消/点外/Esc 时丢弃、应用时才写入 URL 的既有语义不变；显示选项偏好即时写入的既有语义不变。
- 抽屉或弹出面板的层级不变，回滚共享定位/关闭逻辑即可恢复旧定位；无服务端、数据库或存储格式变更。

### 验证计划

- 运行 `pnpm check` 与 `pnpm build`（含首屏预算检查）。
- 实际入口 `http://127.0.0.1:8765/` 加载最新构建，既有走查显示选项三页签气泡（3 表 × 视口）与筛选气泡（账号/域名页）回归，并新增：
  - 推开式抽屉打开时，域名页“显示选项”360px 与“筛选”520px 在 1280 与 1200 视口均停在抽屉左侧并以 12px 间距避让；用 `elementFromPoint` 与截图确认面板右缘可见、抽屉左缘未被覆盖；抽屉关闭后恢复视口夹取。
  - 点击页面空白、表格/标题区域或推开式抽屉，当前气泡关闭；筛选草稿不写入 URL，重开恢复已应用草稿；显示选项已勾选偏好保留；点外关闭不把焦点抢回触发按钮。
  - 按 Esc 关闭筛选/显示选项并回焦触发按钮；列宽拖动中 Esc 只取消拖动不关闭面板；触发按钮自身再次点击关闭不会先触发外部关闭再重开。
  - 筛选草稿修改不写 URL，取消丢弃并回焦筛选按钮；应用写入 URL、生效 chips、回焦筛选按钮；筛选与显示选项互斥且打开另一个时收起当前气泡。
  - 短视口（如 1280×560）触发按钮靠下时筛选与显示选项均翻到按钮上方，箭头位于面板下沿外；窄屏 390/320 与既有锚定/翻转/折行不回归。
  - 截图实际查看、浏览器控制台与服务端日志检查；证据写入 [SPEC-0017](../specs/0017-anchored-popover-panels.md) 与 RTM。
