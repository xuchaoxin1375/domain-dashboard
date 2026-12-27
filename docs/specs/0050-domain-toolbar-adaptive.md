## SPEC-0050 域名列表工具栏自适应露出常用操作

- 状态：Implemented（2026-12-27 已完成实现、自动化/构建与实际入口走查，AC-01–AC-04 VERIFIED）
- 日期：2026-12-27
- 关联：[设计说明](../design/domain-toolbar-adaptive.md)、[SPEC-0048](0048-domain-view-switch.md)、[SPEC-0049](0049-domain-card-display-mode.md)、[域名列表视图切换设计](../design/domain-view-switch.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

### 目标与用户结果

- 目标：在保持域名页工具栏单行的前提下，按工具栏实际宽度简单自适应：桌面/宽屏空白允许时直接露出常用操作（条件筛选、显示选项、表格/卡片视图切换），窄屏与较窄容器继续使用“更多操作”弹窗，动作不丢失且不重复。
- 用户/角色：在桌面、平板与窄屏设备上筛选、切换视图与调整显示选项的本地管理员。
- 成功结果：
  - 工具栏容器宽度 `≥920px`（且视口 `>800px`）时，行内显示“条件筛选”“显示选项”与 `ViewModeToggle`（表格视图/卡片视图）；表格视图仅剩“按清单勾选”一个动作且无附加分区时，该动作回放到行内并隐藏“更多”；卡片视图保留“更多操作”弹窗（列筛选（可用时）、排序/卡片显示分区、选择本页全部域名、查看判断标准与按清单勾选）。
  - 工具栏容器宽度 `740–919px`（且视口 `>800px`）时，行内显示“条件筛选”“显示选项”；“更多操作”弹窗保留列筛选（可用时）、按清单勾选与列表视图切换。
  - 工具栏容器宽度 `<740px` 或视口 `≤800px` 时，保持紧凑工具栏：分类 + 搜索（>800px 内联，≤800px 图标按钮）+ 更多；“更多操作”弹窗包含条件筛选、列筛选（可用时）、显示选项、按清单勾选与列表视图切换。
  - 所有档位保持工具栏单行（高 36px）、标签完整、页面无横向溢出；侧边栏折叠/展开或窗口缩放后档位随之更新，无需刷新。
  - 卡片视图不显示顶部状态说明行或控制条；所有宽度（含窄屏）在“更多操作”弹窗内固定提供 `DomainCardListOptions` 的“排序”“卡片显示”分区，以及“选择本页全部域名/取消本页已选”“查看判断标准”动作项；表格视图不渲染这些卡片专属内容。

### 范围

- 包含：
  - 工具栏档位纯函数与宽度观察 hook：`apps/web/src/lib/use-toolbar-tier.ts`（`ToolbarTier`、`TOOLBAR_MEDIUM_MIN_WIDTH=740`、`TOOLBAR_WIDE_MIN_WIDTH=920`、`resolveToolbarTier`、`useToolbarTier`）。
  - `DomainsPage.tsx` 工具栏接线：行内条件筛选/显示选项按钮、行内 `ViewModeToggle`、按档位过滤的“更多操作”弹窗项与列表视图区；卡片视图弹窗附加的 `DomainCardListOptions` 分区与选择本页/查看判断标准动作项；`actionTriggerRef` 统一锚定与回焦；行内面板切换与视图切换处理；卡片显示模式状态提升至页面。
  - `DomainCardListOptions.tsx` 与 `StatusHelpButton.tsx` 的受控 `StatusHelpDialog`；`DomainTable.tsx` 移除卡片顶部控制条并接收 `cardDisplayMode` prop。
  - `styles.css`：`.toolbar-inline-action` 与 `.toolbar-inline-view-switch` 布局样式；移除 `.domain-cards-toolbar`/`.domain-cards-controls` 等卡片顶部控制条样式；`.toolbar-sheet-extra` 多分区间距与 `.toolbar-sheet-select` 全宽 40px；弹层进出场、内容过渡、目标气泡/模态/抽屉进入动画与 `prefers-reduced-motion` 延迟归零；保持单行与现有窄屏规则。
  - 自动化测试：`apps/web/test/toolbar-tier.test.ts`、`apps/web/test/card-display-mode.test.ts`、`apps/web/test/domain-card-table.test.ts`；实际入口 8765 多宽度走查。
  - 文档同步：`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/domain-view-switch.md`、`docs/design/domain-column-filters.md`、`docs/design/domain-list-sticky-header.md`、`docs/design/dual-filter-entry.md`、`docs/design/domain-status.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md` 与新增设计/规格文档。
- 不包含：
  - 其他页面工具栏的自适应改造；不改变服务器分页、筛选/排序/导出/批量语义与任何 API/数据库契约。
  - 不做按优先级测量/动态计算可见项数的 Priority+ 精细收纳；档位阈值固定，简单可预测。
  - 不改变窄屏搜索弹窗、视图切换持久化、卡片显示模式与更多字段浮层的既有契约（分别见 SPEC-0048、SPEC-0049）。
- 后续阶段：无。
- 支持范围：现有 Windows/Linux/macOS Web 与 Electron 共用前端；现代桌面与窄屏浏览器；`ResizeObserver` 不可用时退化为挂载时读取一次宽度。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `resolveToolbarTier(width)`：非有限数或 `width < 740` → `"compact"`；`740 ≤ width < 920` → `"medium"`；`width ≥ 920` → `"wide"`。`useToolbarTier(ref)` 用 `ResizeObserver` 监听 `.toolbar` 元素 `clientWidth` 并更新档位；不写 URL/本地存储。
  - `showInlineToolbarActions = !isNarrow && tier !== "compact"`；`showInlineViewSwitch = !isNarrow && tier === "wide"`。视口 `≤800px` 始终为紧凑档。
  - 紧凑档：不渲染行内条件筛选/显示选项/视图切换；“更多操作”弹窗包含条件筛选、列筛选（`isNarrow || cardView` 时）、显示选项、按清单勾选与列表视图区 `ViewModeToggle`。
  - 中档：行内渲染“条件筛选”（带生效条件计数徽标与可访问名）与“显示选项”；“更多操作”弹窗移除条件筛选与显示选项，保留列筛选（可用时）、按清单勾选与列表视图区。
  - 宽档：额外行内渲染 `ViewModeToggle`（`className="toolbar-inline-view-switch"`）；表格视图的“更多”只剩“按清单勾选”一个动作且无附加分区，按 `planToolbarOverflow` 用 `ToolbarInlineAction` 回放到行内并隐藏“更多”（点击直接打开粘贴弹窗，关闭后回焦该按钮）；卡片视图保留“更多”，含列筛选（可用时）、排序/卡片显示分区、选择本页全部域名、查看判断标准与按清单勾选。
  - 行内按钮带 `aria-haspopup="dialog"` 与 `aria-expanded`；打开条件面板/显示面板时分别锚定对应行内按钮，点击同一按钮可关闭；Esc/完成/应用后焦点回到触发按钮；从“更多操作”弹窗打开时仍锚定并回焦“更多”按钮。
  - 行内 `ViewModeToggle` 直接调用 `handleViewModeChange`：写入 `domain-dashboard.domains-view-mode.v1`，关闭已打开的条件/显示/列筛选/更多弹窗，不重置筛选/排序/页码/选择；不额外请求。
  - “更多操作”按钮仅在有多个动作或附加分区时渲染：无动作无分区不渲染触发按钮；无附加分区且只剩一个动作时回放行内并隐藏更多；`ToolbarMoreSheet` 支持 `showTrigger=false` 保留已打开弹窗的退出过渡。卡片视图仍保留“更多”（列筛选、排序/卡片显示分区、选择本页与查看判断标准、按清单勾选）；工具栏保持单行（`.toolbar.toolbar-compact { flex-wrap: nowrap }`），行内按钮 `flex: none`、搜索可收缩，无“更多”时行内最后一项右对齐，页面横向溢出 0。
  - 过渡与衔接：`FilterBottomSheet` 打开 280ms `filter-sheet-up`（`--ease-emphasized`）+ 200ms 遮罩淡入 + 内容依次轻微上移淡入（`sheet-content-in`，延迟 0/24/48ms）；`closing=true` 时保持挂载并写 `data-state="closing"`（`pointer-events: none`），播放 160ms `filter-sheet-down`（`--ease-in-soft`）+ 遮罩淡出，动画结束或 240ms 兜底后 `onExited`，宿主卸载并恢复“更多”焦点。`ToolbarMoreSheet` 在 `open=false` 时保留挂载到退出结束；动作列表点击的 `onSelect` 延后至退出卸载、焦点回到“更多”后执行；直接状态变更（排序/卡片显示/视图切换）即时生效并在退出遮挡下露出更新后的列表。目标功能进入：锚定气泡 200ms `popover-in`（按 placement 方向 6px 位移 + 0.985→1 缩放淡入）、FilterGroupTabsPanel/搜索弹窗复用 `filter-sheet-up`、Dialog 200ms `modal-in`（8px 上移 + 0.985→1 缩放淡入）+ 遮罩淡入；`prefers-reduced-motion: reduce` 下延迟归零且最终状态/焦点/回调顺序不变。
  - 卡片视图（所有宽度、所有档位）在“更多操作”弹窗摘要后渲染 `DomainCardListOptions` 两个 `.toolbar-sheet-section`：“排序”（`select.toolbar-sheet-select`、`aria-label="排序"`，写入同一 `sort`/`order` URL 参数）与“卡片显示”（`CardDisplayModeToggle`，写入 `domain-dashboard.domains-card-display-mode.v1`）；选择后关闭弹窗并回焦“更多”按钮。动作列表在卡片视图追加“选择本页全部域名/取消本页已选”（当前页有域名时，说明当前页数量且不影响其他页已选，执行后关闭弹窗）与“查看判断标准”（说明“域名状态 · 账号状态”，关闭弹窗后下一帧打开受控 `StatusHelpDialog`，关闭后回焦“更多”按钮）。卡片视图不渲染 `.domain-cards-toolbar`/`.domain-cards-controls`，表格视图不渲染这些卡片专属分区与动作。
  - 窄屏既有规则保持：`≤800px` 搜索为 `.search-trigger` 图标按钮并打开底部搜索弹窗；`≤360px` “更多”按钮隐藏图标仅保留文字；分类下拉占据剩余宽度。
- 错误与恢复：
  - `ResizeObserver` 不可用或未触发时不抛出异常，档位保持初始 `compact`（所有动作仍在“更多操作”可达）；重新渲染或缩放后再次读取宽度。
  - 无存储键或后端依赖；回退代码即恢复所有次要动作收进“更多操作”弹窗的行为。
- 质量目标：多宽度下工具栏单行、无裁切/无页面横向溢出；1280 下常用操作一键直达且不再出现在“更多操作”弹窗中造成重复；条件/显示面板在视口内且回焦正确；控制台错误 0、服务端日志无本次引入异常。
- 正确结果依据：
  - 2026-12-27 用户补充：“宽屏或桌面端可以不必全部收纳常用按钮，空白可以利用起来”；随后确认“以前讨论过自适应收纳，简单实现即可”。
  - `adaptive-responsive-guide` 的“按容器宽度自适应”与“收纳精度：简化模式”规则：固定分档、只整颗显示/收起、动作不丢、菜单项与宽态同源。
  - 2026-12-27 实测工具栏宽度：1280 展开侧栏 932px、1200 852px、1100 752px、1050 702px、1000 折叠侧栏 844px、900 折叠侧栏 744px、801 折叠侧栏 645px；据此校准 740/920 阈值。

### 验收条件

- AC-01 [MUST]：Given 域名页工具栏，When 在 801/900/1000/1050/1100/1200/1280/1440 视口中缩放（不刷新），Then 按 `.toolbar.clientWidth` 命中紧凑/中档/宽档：`<740px` 或视口 `≤800px` 无行内动作；`740–919px` 行内仅“条件筛选”“显示选项”；`≥920px` 另有“表格视图/卡片视图”切换；宽档表格视图仅剩“按清单勾选”一个动作时回放到行内并隐藏“更多”（不得出现只含一项的“更多操作”）；所有宽度工具栏单行高度 36px、分类/搜索始终存在、页面横向溢出 0、按钮文字完整。
- AC-02 [MUST]：Given 中档或宽档，“更多操作”弹窗内容与行内入口互补不重复：中档含列筛选（可用时）/按清单勾选/列表视图区，不含条件筛选与显示选项；宽档表格视图不渲染“更多”（按清单勾选回放行内），宽档卡片视图“更多”含列筛选（可用时）/按清单勾选/排序与卡片显示分区/选择本页全部域名/查看判断标准，不含条件筛选、显示选项与列表视图区；紧凑档含全部动作与列表视图区；卡片视图所有档位另含“排序”“卡片显示”分区与“选择本页全部域名/取消本页已选”“查看判断标准”动作项（按上面排序/显示模式/选择/查看判断标准语义生效并回焦），且卡片视图无顶部状态说明行/控制条；表格视图不渲染卡片专属分区与动作。
- AC-03 [MUST]：Given 1280 宽档，When 点击行内“条件筛选”/“显示选项”/视图切换，Then 条件面板或显示面板锚定对应行内按钮并保持在视口内，`aria-expanded` 正确，点击同一按钮或 Esc/完成/应用后面板关闭并回焦该行内按钮；视图切换写入本地存储、只挂载目标视图 DOM、关闭已打开面板且焦点留在被点击的视图按钮；从“更多操作”弹窗打开条件筛选/显示选项时仍锚定并回焦“更多”按钮；浏览器控制台错误 0。
- AC-04 [MUST]：Given 实现与文档完成，When 执行 `pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算）、改动文件 Biome 检查并在实际入口 8765 走查，Then 自动化与构建通过（`pnpm check` 若仍仅被既有未跟踪 `prototype/filter-popover-draft.html` 阻塞则如实记录）；相关设计/规格/组件说明与索引同步；服务保持 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password` 与 `buildChanged=false`；用户未跟踪文件 `prototype/filter-popover-draft.html` 与 `docs/references/` 未被触碰。
- AC-05 [MUST]：Given 域名页“更多操作”弹窗与卡片详情面板，When 点击打开、关闭（按钮/Esc/遮罩）或点击“更多操作”中的功能项，Then 实测动画与真实播放：弹窗/面板打开播放 280ms 强调缓出上滑（右侧推开抽屉为 280ms 右滑）且内容分区轻微延迟淡入，关闭/进入功能先写 `data-state="closing"`（仍在 DOM、布局不变、`pointer-events:none`、不重复触发）播放 160ms 柔和缓入退出，退出完成后卸载并恢复触发按钮焦点；条目动作在退出后执行并打开目标锚定气泡/底部抽屉/模态/状态判断标准弹窗且目标各自播放 200ms `popover-in`/`modal-in`+遮罩淡入或 280ms `filter-sheet-up`，关闭状态无残留 dialog 或动画；`prefers-reduced-motion: reduce` 下动画延迟归零且最终状态/焦点/动作顺序正确；浏览器控制台错误 0。

### 风险与恢复边界

- 影响面：`DomainsPage.tsx` 工具栏结构、条件筛选/显示面板锚定 ref、`styles.css` 工具栏行内按钮样式与新增 `use-toolbar-tier.ts`/测试；不涉及服务端、共享包 API、数据库或其他页面。
- 风险等级：L1（前端工具栏展示自适应与焦点锚定；不改变数据、权限或外部接口；异常时回退“更多操作”可达）。
- 恢复边界：改动可按文件回退；不迁移或删除本地偏好键与数据。

### 设计说明

见 [域名列表工具栏自适应露出常用操作设计](../design/domain-toolbar-adaptive.md)（含参考实现/复用清单、档位表、关键决策、机制图与验证计划）。

### 任务

- T-01：工具栏档位纯函数与宽度观察 hook
  - AC：AC-01
  - 依赖：无
  - 范围：`apps/web/src/lib/use-toolbar-tier.ts`、`apps/web/test/toolbar-tier.test.ts`
  - 完成：阈值边界、非法宽度与典型宽度分档覆盖并通过
  - 验证：`pnpm --filter @domain-dashboard/web test -- test/toolbar-tier.test.ts`
  - 证据：E1：`toolbar-tier.test.ts` 3 项通过（`<740` 紧凑、`740–919` 中档、`≥920` 宽档与 852/932/1246 典型宽度）；`pnpm --filter @domain-dashboard/web typecheck` 通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：域名页工具栏自适应接线与行内动作
  - AC：AC-01、AC-02、AC-03
  - 依赖：T-01
  - 范围：`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/styles.css`
  - 完成：按档位渲染行内条件筛选/显示选项/视图切换，更多弹窗互补不重复；行内面板锚定与回焦正确；801–1440 多宽度单行无溢出
  - 验证：`pnpm --filter @domain-dashboard/web typecheck`、`pnpm build`、实际入口 8765 多宽度走查
  - 证据：E2：`DomainsPage` 按 `toolbarTier` 渲染行内动作与互补 More 项；实际入口 801/900/1000/1050/1100/1200/1280/1440 缩放走查工具栏均单行 36px、页面溢出 0（801/1050 紧凑，900/1000/1100/1200 中档，1280/1440 宽档）；1280 行内条件面板 698–1258×277–440、显示面板 866–1226×277–721 均在视口内且 Esc 回焦行内按钮、视图切换写存储并保持焦点；卡片视图无顶部状态说明行/控制条，所有宽度 More 含“排序”“卡片显示”分区与“选择本页全部域名/取消本页已选”“查看判断标准”动作项（1280 宽档另含列筛选/按清单勾选，390 另含列表视图区与条件筛选/列筛选/显示选项/按清单勾选），宽档表格仅含按清单勾选；操作后均关闭弹窗并回焦“更多”按钮；控制台错误 0
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档同步与最终交付验证
  - AC：AC-04
  - 依赖：T-02
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`docs/design/domain-view-switch.md`、`docs/design/domain-column-filters.md`、`docs/design/domain-list-sticky-header.md`、`docs/design/dual-filter-entry.md`、`apps/web/src/components/table/README.md`、`README.md`、`docs/specs/README.md`、`docs/design/domain-toolbar-adaptive.md`、`docs/specs/0050-domain-toolbar-adaptive.md`
  - 完成：文档与实现一致；最终自动化/构建/实际入口/日志/服务模式复核完成
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、实际入口 8765、`node scripts/ops.mjs status --json`
  - 证据：E3：`pnpm typecheck` 通过；`pnpm test` 全量通过（shared 79、server 520 且 2 skipped、desktop 21、web 38 文件/188 项、ops 30、windows 5、electron 6）；`pnpm build` 通过且首屏预算 `373.28 kB` minified / `114.81 kB` gzip；改动文件 Biome 0 error（仅既有 `DomainTable.tsx` non-null assertion 1 条 warning）；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 个 a11y error（typecheck 与全量 test 已分别通过）；实际入口 8765 保持 `mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`（PID 31760 隐藏窗口），日志 `bad=0`/`err_size=0`
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：避免单动作“更多操作”（单动作回放行内 / 空更多隐藏）
  - AC：AC-01、AC-02
  - 依赖：T-02
  - 范围：`ToolbarMoreSheet.tsx`、`toolbar-overflow.ts`、`DomainsPage.tsx`、`styles.css`、`toolbar-more-sheet.test.ts`、`toolbar-overflow.test.ts`
  - 完成：`planToolbarOverflow` 决策无分区单动作回放、无内容隐藏“更多”；`ToolbarInlineAction` 复用行内按钮样式与可访问属性；宽档表格视图按清单勾选回放并隐藏更多；卡片视图保留更多；`ToolbarMoreSheet` 空内容不渲染且支持 `showTrigger=false` 保留退出过渡
  - 验证：`pnpm --filter @domain-dashboard/web test`、web build、实际入口 8765 1280 宽档表格/卡片走查
  - 证据：E5：`toolbar-overflow.test.ts` 4 项与更新后的 `toolbar-more-sheet.test.ts` 7 项通过（web 合计 42 文件/208 项）；实际入口 1280 域名表格视图工具栏宽 942px、高 36px、页面横向溢出 0，行内为分类（184px）/搜索（256px）/条件筛选/显示选项/视图切换/按清单勾选（102px），无“更多”；点击行内“按清单勾选”直接打开“按清单勾选域名”弹窗，Esc 关闭后焦点回到该行内按钮；切到卡片视图后“更多”按钮保留（6 个行内项 + 更多），卡片专属排序/卡片显示/列筛选/选择本页/查看判断标准在弹窗内；中档 900 视口表格视图“更多”保留并含列表视图区 + 按清单勾选；控制台错误 0；全量 `pnpm test` 通过（web 42 文件/208 项，其余包通过）、`pnpm build` 通过（373.28 kB minified / 114.82 kB gzip）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：更多操作弹窗与功能进入过渡衔接
  - AC：AC-05
  - 依赖：T-02
  - 范围：`apps/web/src/components/table/FilterBottomSheet.tsx`、`apps/web/src/components/table/ToolbarMoreSheet.tsx`、`apps/web/src/components/DomainCardMorePanel.tsx`、`apps/web/src/styles.css`
  - 完成：`FilterBottomSheet` 280ms 进入/160ms 退出、遮罩淡入淡出、内容延迟上移淡入；`ToolbarMoreSheet` 退出期间保留挂载、动作项延后到退出卸载与回焦后再执行；目标锚定气泡/底部抽屉/模态/状态弹窗进入衔接；减弱动效收口
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、实际入口 8765 动画中间帧与回调时序走查
  - 证据：E4：1280/390 实际入口触发并读取 `document.getAnimations()` 与计算样式：打开 More 实测 `filter-sheet-up` 280ms + `filter-sheet-backdrop-in` 200ms + 3 组 `sheet-content-in`，中间帧 `translateY` 非零、结束归零；关闭 Esc/动作项先 `data-state="closing"` 播放 `filter-sheet-down` + `filter-sheet-backdrop-out` 160ms（仍在 DOM、布局不变、不重复触发），退出后卸载并回焦“更多”；点击列筛选/状态判断标准/条件筛选时退出期间目标尚未出现，退出完成后分别打开 `filter-sheet-up` 目标底部抽屉、`modal-in`+`modal-backdrop-in` 状态弹窗、`popover-in` 条件气泡并保持回焦；直接打开行内显示选项/条件气泡实测 `popover-in` 200ms；选择本页/排序/显示模式在退出后正确生效且回焦；`prefers-reduced-motion: reduce` 实测动画时长 `1e-05s`、延迟归零，状态弹窗打开延迟 86ms、关闭 15ms，焦点/最终状态正确；控制台错误 0
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户要求宽屏利用空白；简化模式按容器宽度分档 | `use-toolbar-tier.ts`、`DomainsPage.tsx`、`styles.css` | 单测 + 浏览器 801–1440 缩放量测 | E1/E2 | PASS |
| AC-02 | 动作不丢、不重复、菜单与宽态同源；单动作不塞进只含一项的更多弹窗 | `DomainsPage.tsx`、`DomainCardListOptions.tsx`、`ToolbarMoreSheet.tsx`、`toolbar-overflow.ts` | 浏览器 1280/1200/390 弹窗与单动作回放量测 | E2/E5 | PASS |
| AC-03 | 既有锚定/回焦与视图切换持久化协议 | `DomainsPage.tsx` | 浏览器行内条件/显示面板与视图切换走查 | E2 | PASS |
| AC-04 | 项目交付门禁、文档与常驻服务验证 | 上述文件 + 文档 | `pnpm typecheck`/`test`/`build`/Biome/浏览器/日志/ops status | E3 | PASS |
| AC-05 | 用户反馈“更多展开面板过渡不够流畅、点击进入功能缺少衔接” | `FilterBottomSheet.tsx`、`ToolbarMoreSheet.tsx`、`DomainCardMorePanel.tsx`、`styles.css` | 浏览器 `document.getAnimations()`/中间帧/回调时序走查 | E4 | PASS |

### 规格变更记录

- 2026-12-27：新建并实现；用户确认宽屏/桌面端利用空白露出常用操作、采用此前讨论的简单自适应收纳（按工具栏容器宽度三档）；记录 801–1440 多宽度实测与 1280 行内面板/视图切换走查。
- 2026-12-27：用户确认“卡片视图下，列表头的功能也收纳到更多，不必摆出来，尤其是手机端”，并选择所有宽度收进更多；卡片视图移除顶部状态说明行/控制条，排序、卡片显示、选择本页与查看判断标准统一进入所有宽度的“更多操作”弹窗；表格视图与行内自适应分档保持不变，AC-02/AC-04 同步更新。
- 2026-12-27：用户反馈“点击更多展开的面板过渡不够流畅丝滑，点击进入功能同样缺少过渡切换，衔接方面也应当注重体验”；新增 `FilterBottomSheet` 进出场、`ToolbarMoreSheet` 退出挂载与条目动作延后、目标气泡/抽屉/模态进入动效与 `prefers-reduced-motion` 收口，新增 AC-05 与 E4（浏览器实测动画与衔接）。
- 2026-12-27（后续）：用户指出表格视图宽档“更多操作”弹窗只含一个动作不自然；新增共享 `planToolbarOverflow` 与 `ToolbarInlineAction`，无附加分区且只剩一个动作时回放到行内并隐藏“更多”，无内容不渲染“更多”，多项或带附加分区才保留弹窗；宽档表格视图“按清单勾选”改为行内按钮，卡片视图保留“更多”；`ToolbarMoreSheet` 增加空内容不渲染与 `showTrigger=false` 退出过渡支持。新增 T-05/E5 并更新 AC-01/AC-02。

- 2026-12-27（后续）：`useToolbarTier` 支持阈值覆盖且域名默认 740/920 不变；`DomainCardListOptions`/`DomainCardMorePanel` 改为共享原语薄封装；行为与 AC 不变，见 SPEC-0051。
