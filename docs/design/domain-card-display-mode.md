## 域名卡片显示模式设计（简洁 / 详细）

- 状态：Implemented（2026-12-27 已实现，自动化、构建与 8765 实际入口走查完成）
- 日期：2026-12-27
- 关联：[SPEC-0049](../specs/0049-domain-card-display-mode.md)、[域名列表视图切换设计](domain-view-switch.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)
> 类名迁移说明（2026-12-27 后续）：共享卡片与详情面板已统一为 `.data-cards`/`.data-card*`/`CardDetailPanel`（域名侧 `DomainCardMorePanel` 薄封装）`.card-detail-panel`/`.card-detail-push`/`body.card-detail-pushed`/`--card-detail-drawer-width`；本文中的旧 `.domain-card*`/`domain-card-more-*` 类名指向对应共享类名，行为与验收不变，详见 [SPEC-0051](../specs/0051-account-list-card-view.md)。

### 目标与非目标

- 目标：在 `/domains` 卡片视图提供“简洁 / 详细”两态显示模式。默认简洁保持现有摘要卡片；详细模式在每张卡片内直接展示全部业务字段与原始状态；用户选择写入本地存储并在刷新、切换视图后保持。
- 用户/角色：在桌面与窄屏设备上查看、筛选和操作域名的本地管理员。需要在逐条浏览时无需打开详情即可查看全部列表业务字段。
- 成功结果：
  - 工具栏“更多操作”弹窗的“卡片显示”区提供“简洁 / 详细”切换，所有宽度可达，`aria-pressed` 准确，默认简洁；卡片视图不显示顶部控制条。
  - 详细模式固定展示 12 项业务字段：域名、域名状态、账号状态、到期、注册商、账号、名称服务器、自动续费、转移锁、隐私保护、最后同步、原始状态；即使这些列在“显示选项”中被隐藏也完整展示。
  - 简洁模式不在卡片内展开更多字段，点击“更多字段与操作”打开详情浮层：桌面（`>800px`）为推开式右侧抽屉（主内容收缩让位，不覆盖、不分层、无遮罩），窄屏（`≤800px`）为模态底部弹窗；打开期间卡片自身高度不变，桌面主内容按剩余宽度重排并在关闭后恢复。
  - 浮层内容遵循“显示选项”的列显隐，保留“查看详情”“复制域名”动作；关闭/Esc（窄屏遮罩）后回焦原“更多字段与操作”按钮。
  - 切换显示模式不重置搜索、筛选、排序、页码、每页条数、选择、仅看已选、URL 参数与其他显示偏好，不发起额外请求。
- 非目标：
  - 不改动表格视图、账号页、注册局查询、同步范围弹层等其他列表的字段展示或卡片模板。
  - 不新增列表接口字段，不展示域名 ID、续费时间、生命周期、Unicode 名称、详情同步时间、同步异常或完整注册局参考等非列表业务字段。
  - 不增加 URL 参数、第三态“自动”或独立恢复入口；清除本地存储键即回到简洁默认。
  - 不改变“显示选项”的列显隐、列顺序、列宽协议；详细模式只决定卡片视图的字段展示，不修改该偏好。

### 参考实现与复用清单（动手门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 现有 `.domain-card*` 卡片模板与 `.detail-pairs` 键值字段；[`ViewModeToggle.tsx`](../../apps/web/src/components/table/ViewModeToggle.tsx) + [`view-mode.ts`](../../apps/web/src/lib/view-mode.ts) + [`use-view-mode.ts`](../../apps/web/src/lib/use-view-mode.ts) 的 `fieldset`/`.view-switch` 两态切换与 `localStorage` 持久化模式；[`ToolbarMoreSheet.tsx`](../../apps/web/src/components/table/ToolbarMoreSheet.tsx) 的 `.toolbar-sheet-section` 分区与动作列表；[`StatusHelpButton.tsx`](../../apps/web/src/components/StatusHelpButton.tsx) 的状态判断标准弹窗；[`FilterBottomSheet.tsx`](../../apps/web/src/components/table/FilterBottomSheet.tsx) 原生 `<dialog>` 模态外壳（`toolbar-sheet` 自适应高度） |
| 复用原语 | `.view-switch`/`.view-switch-btn`、`.toolbar-sheet-section`/`.toolbar-sheet-view-switch`/`.toolbar-sheet-select`、`.domain-card-expand`、`.domain-card-details`/`.detail-pairs`/`.domain-card-fields`、`StatusBadge`/`AccountStatusBadge`/`ProviderBadge`、`Icon`、`.filter-sheet`/`.toolbar-sheet` 结构与样式、`useMediaQuery`、`describeDomainListRegistryFallback`、`formatDateShort`/`formatDateTime`/`relativeTime`；推开式布局复用 `DomainDrawer` 的 `.main` 右侧让位与 `domain-drawer-pushed` 同类模式 |
| 新增实现 | [`card-display-mode.ts`](../../apps/web/src/lib/card-display-mode.ts)：`CardDisplayMode`、默认值/非法值解析、存储读写与异常回退；[`use-card-display-mode.ts`](../../apps/web/src/lib/use-card-display-mode.ts)：读取/写入本地偏好并保留内存态；[`CardDisplayModeToggle.tsx`](../../apps/web/src/components/table/CardDisplayModeToggle.tsx)：两态切换控件；[`DomainCardListOptions.tsx`](../../apps/web/src/components/table/DomainCardListOptions.tsx)：卡片视图“更多操作”弹窗内的“排序”与“卡片显示”分区；[`domain-card-fields.ts`](../../apps/web/src/lib/domain-card-fields.ts)：`DETAILED_DOMAIN_CARD_FIELD_KEYS` 与字段值构建（含注册局兜底与未知值）；[`DomainCardMorePanel.tsx`](../../apps/web/src/components/DomainCardMorePanel.tsx)：简洁卡片“更多字段与操作”面板（桌面推开式右侧抽屉 / 窄屏模态底部弹窗）；[`StatusHelpButton.tsx`](../../apps/web/src/components/StatusHelpButton.tsx) 导出受控 `StatusHelpDialog` 供“更多操作”动作项复用 |
| 与参考实现的差异 | 现有卡片只在展开区内联显示更多字段，会把网格同一行及下方内容推高；新实现把简洁模式的更多字段移出卡片，卡片内不再挂载展开区 DOM。桌面 `>800px` 为推开式右侧抽屉（非模态 `<dialog>.show()`、无遮罩、`body.domain-card-more-pushed` 让 `.main` 预留右侧 `--card-more-drawer-width`，不覆盖主内容），`≤800px` 为模态底部弹窗（`showModal()`、带遮罩与拖动条）。抽屉沿用 `FilterBottomSheet` 的 `.filter-sheet*` 样式结构，但推开模式不启用模态遮罩与焦点陷阱，主内容保持可操作；`useAnchoredPopover` 的右边界同时识别推开抽屉，气泡不会压到抽屉上。详细模式在卡片内直接渲染全部 9 组 `dt/dd` 字段，不受列显隐与列顺序影响，并隐藏展开按钮。卡片视图移除顶部状态说明行与控制条，排序、选择本页全部、简洁/详细切换与查看判断标准统一进入所有宽度的“更多操作”弹窗（`DomainCardListOptions` 分区与 `ToolbarMoreSheet` 动作项，复用 `.view-switch` 与既有弹窗外壳），不新增近似按钮或卡片样式 |

### 关键决策

#### 显示模式与持久化

- `CardDisplayMode = "compact" | "detailed"`；存储键 `domain-dashboard.domains-card-display-mode.v1`，值直接为 `"compact"` 或 `"detailed"`。
- 解析顺序：合法存储值直接采用；缺失、非法值或读取异常回退 `compact`；写入异常时保留本次会话内存态，不阻塞列表。
- 偏好独立于视图模式存储：切到表格视图不会清除卡片显示模式，回到卡片视图时恢复；刷新与重新打开同样保持。
- 只影响前端展示分支，不写入 URL、不请求新数据、不改变其他页面或后端契约。

#### “更多操作”弹窗内的卡片控制

- 卡片视图不渲染顶部状态说明行或控制条（无 `.domain-cards-toolbar`/`.domain-cards-controls`）；卡片网格直接从工具栏下方开始，页面横向溢出为 0。
- 所有宽度（桌面、平板、手机）在工具栏“更多操作”弹窗内提供卡片列表头能力，仅 `viewMode=card` 时渲染：
  - `DomainCardListOptions` 的“排序”分区：`select.toolbar-sheet-select`（`aria-label="排序"`，选项与既有卡片排序一致），与表头排序共用 `filters.sort`/`filters.order` 并写入同一 URL 参数；选择后关闭弹窗并回焦“更多”按钮。
  - `DomainCardListOptions` 的“卡片显示”分区：`CardDisplayModeToggle` 使用 `fieldset.view-switch.card-display-switch`、`aria-label="卡片显示模式"`（含 `sr-only` legend），两个原生按钮文字为“简洁”“详细”，`aria-pressed` 反映当前态，`title` 分别说明摘要与详细模式语义（详细模式提示“不受显示选项列显隐影响”）；选择后写入偏好、关闭弹窗并回焦“更多”按钮。`useCardDisplayMode` 提升到 `DomainsPage`，`DomainTable` 接收 `cardDisplayMode` prop。
  - 动作项“选择本页全部域名/取消本页已选”：当前页有域名时渲染，与表头全选共用 `togglePage`，说明当前页数量且不影响其他页已选；执行后关闭弹窗并回焦“更多”按钮。
  - 动作项“查看判断标准”：说明“域名状态 · 账号状态”，选择后先关闭弹窗，下一帧打开受控 `StatusHelpDialog`（复用既有状态判断标准弹窗）；关闭/Esc/遮罩后回焦“更多”按钮。
- 表格视图的“更多操作”弹窗不渲染上述卡片分区与动作，表格视图与工具栏自适应分档保持不变；卡片视图原有“更多字段与操作/原始状态与操作”卡片内触发按钮保留不变。
- 点击“简洁/详细”按钮立即切换目标模式并写入偏好；按钮保持原生键盘可达，不触发页面刷新。

#### 详细模式字段

- 卡片标题展示域名，徽标区展示带“域名：/账号：”范围前缀的状态徽标；其余字段以 `dl.detail-pairs.domain-card-detail-pairs` 固定顺序展示：到期、注册商、账号、名称服务器、自动续费、转移锁、隐私保护、最后同步、原始状态。
- 数据口径复用原卡片与表格语义：到期与名称服务器、转移锁沿用 `describeDomainListRegistryFallback`（有兜底时显示“（注册局参考）”文案与 `title`）；未知自动续费/转移锁显示 `—`；Ultahost/Wix 名称服务器为空时显示原有限制说明；原始状态保留原字符串并使用等宽样式。
- 详细模式忽略“显示选项”的列显隐与列顺序，始终展示全部业务字段；账号与长名称服务器在值列内换行而非截断，避免隐藏完整信息。
- 详细卡片不渲染 `.domain-card-expand`，字段区常驻显示，底部保留“查看详情”“复制域名”操作；该模式会自然增高卡片，但这是用户显式选择的全部字段视图。

#### 简洁模式与“更多字段与操作”面板（桌面推开式抽屉 / 窄屏底部弹窗）

- 简洁卡片只保留原有摘要字段：域名标题、状态徽标、到期、注册商、账号（账号遵循“显示选项”列显隐，沿用截断与 `title` 完整值）。卡片内不再挂载 `.domain-card-details`，不再内联展开或改变卡片自身高度。
- 底部触发按钮沿用 `.domain-card-expand` 外观，文案为“更多字段与操作”（有可选列字段时）或“原始状态与操作”，带 `aria-haspopup="dialog"` 与 `aria-expanded`，右侧为指向浮层的 `chevronRight` 图标。
- 点击后按视口形态打开 `DomainCardMorePanel`（`<dialog class="filter-sheet toolbar-sheet domain-card-more-panel">`）：
  - 桌面 `>800px`（`data-presentation="push"`，`domain-card-more-push`）：非模态 `dialog.show()`，从右侧滑入的推开式抽屉，停靠在固定顶栏下方（`inset: var(--topbar-h) 0 0 auto`）、宽度 `--card-more-drawer-width: clamp(270px, 30vw, 360px)`、满高、左侧 1px 发丝边框、无圆角/无阴影/无遮罩/无拖动条；`body.domain-card-more-pushed` 为 `.main` 预留右侧抽屉宽度，主内容收缩让位并可继续操作（`main` 与抽屉相邻不重叠）；标题与底栏固定、仅正文滚动。因主内容变窄，卡片网格可能由多列重排为单列、页面滚动高度相应增加；关闭后主内容宽度与网格列数恢复。页面标题区与工具栏随剩余空间自适应，锚定气泡右缘限制在抽屉左侧。
  - 窄屏 `≤800px`（`data-presentation="sheet"`）：原生模态 `dialog.showModal()`，带遮罩、拖动条与全宽底部弹窗，`aria-modal="true"`；高度自适应并最高 `min(680px, calc(100dvh - 24px))`，仅正文滚动。
- 面板标题为 `<域名> · 更多字段`（关闭按钮可访问名“关闭更多字段”）；正文先展示带范围前缀的状态徽标，再展示按既有列顺序过滤的更多字段：名称服务器、自动续费、转移锁、隐私保护、最后同步（仅显示在“显示选项”中启用的可选列）与原始状态；固定底栏提供“复制域名”和主操作“查看详情”。
- “查看详情”先关闭面板再调用既有 `onOpen` 打开域名详情抽屉；“复制域名”复用既有复制与 Toast 反馈。关闭按钮或 Esc 关闭后回焦原“更多字段与操作”按钮（窄屏遮罩点击亦关闭）；桌面推开模式下点击主内容不会关闭抽屉，主内容保持可操作，按 Esc 需焦点位于抽屉内。
- 两种形态均不改变卡片自身内容高度、不把展开区塞回卡片；桌面推开式抽屉不覆盖/分层遮挡主内容，窄屏底部弹窗通过模态遮罩阻断背景交互。
- 过渡衔接：桌面推开式抽屉打开 280ms `--ease-emphasized` 从右侧滑入（`card-more-push-in`），关闭按钮/Esc/“查看详情”先进入 `data-state="closing"` 播放 160ms `--ease-in-soft` 向右滑出（`card-more-push-out`），期间保留 DOM、布局与 `body.domain-card-more-pushed`，退出完成后卸载并移除 pushed 类；主内容 `margin-right` 以 280ms 强调缓出收缩/恢复，关闭/Esc 在卸载时回焦原“更多字段与操作”按钮，“查看详情”在退出完成后打开 `DomainDrawer`。窄屏底部弹窗复用 `filter-sheet-up` 280ms / `filter-sheet-down` 160ms 进出场；`prefers-reduced-motion: reduce` 下动画收敛且最终状态与回调不变。

#### 与视图切换、显示选项的关系

| 场景 | 简洁模式 | 详细模式 |
| --- | --- | --- |
| 卡片内展示 | 域名、状态徽标、到期、注册商、账号（按列显隐） | 域名、状态徽标与全部 9 组业务字段（忽略列显隐与列顺序） |
| 更多字段 | 点击详情面板（桌面推开式右侧抽屉 / 窄屏底部弹窗），仅显示已启用的可选列与原始状态 | 已直接在卡片内展示，无展开按钮 |
| 卡片高度 | 摘要高度固定，面板不改变卡片高度；桌面主内容收缩让位可能在网格中重排 | 随全部字段自然增高 |
| 表格视图 | “显示选项”照常控制列显隐与顺序 | 同左；卡片偏好保存，返回卡片视图时恢复 |

### 机制图

```mermaid
flowchart LR
  A["“更多操作”弹窗 · 卡片显示<br>简洁 / 详细"] --> B["写入 localStorage<br>domains-card-display-mode.v1"]
  B --> C{"读取显示模式"}
  C -- "detailed" --> D["详细模式<br>卡片内展示全部字段"]
  C -- "compact / 缺失 / 非法" --> E["简洁模式<br>仅展示摘要字段"]
  E --> F["更多字段与操作<br>桌面推开式抽屉 / 窄屏底部弹窗"]
```

### 失败与恢复边界

- 存储不可用/损坏：读取失败或值非法按简洁模式渲染；写入失败本次会话仍切换并在刷新后回到上次有效值或简洁默认。
- 状态恢复：不改服务端数据；清除 `localStorage` 键 `domain-dashboard.domains-card-display-mode.v1` 即回到简洁默认。
- 回滚：改动限定在前端展示层与文档；回退相关提交即恢复旧卡片内联展开行为，不涉及数据库迁移或用户数据清理。

### 验证计划

- 单元测试：`apps/web/test/card-display-mode.test.ts` 覆盖默认/非法值回退、存储读写与异常、`DomainCardListOptions` 分区渲染、`CardDisplayModeToggle` 分组语义/`aria-pressed`/回调；`apps/web/test/domain-card-detail.test.ts` 覆盖字段顺序、注册局兜底、未知值与 `DomainCardMorePanel` 渲染；`apps/web/test/domain-card-table.test.ts` 覆盖简洁默认、无顶部控制条、无内联详情、浮层触发属性与详细模式在隐藏列下仍展示全部字段。
- 实际入口 `http://127.0.0.1:8765/domains?pageSize=10`：1280、801、390、320 视口验证卡片视图无顶部状态说明行/控制条；所有宽度“更多操作”弹窗内排序、选择本页全部/取消、简洁/详细切换与查看判断标准可用且操作后回焦“更多”按钮；刷新持久化、显示选项隐藏账号与名称服务器后详细模式仍完整、简洁浮层形态（1280/801 推开式右侧抽屉：非模态、主内容让位、无遮罩且与抽屉相邻不重叠；390/320 全宽底部弹窗：模态、带遮罩与拖动条）、Esc/关闭回焦、查看详情跳转、无横向溢出与控制台 0 错误；清除测试偏好恢复默认。
- 自动化：`pnpm typecheck`、`pnpm test`、`pnpm build`（首屏预算）、改动文件 Biome 检查；`pnpm check` 全仓 lint 若仍被既有未跟踪 `prototype/filter-popover-draft.html` 阻塞，记录为既有阻塞且本次文件 0 error。
