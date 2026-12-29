## 域名列表工具栏自适应露出常用操作设计

- 状态：Implemented（2026-12-27 已实现并完成自动化、构建与 8765 实际入口走查；2026-12-29 按 SPEC-0056 验收后调整，中/宽档行内增加“选择范围”，紧凑/窄屏在“更多操作”提供并锚定“更多”打开同一菜单）
- 日期：2026-12-27
- 关联：[SPEC-0050](../specs/0050-domain-toolbar-adaptive.md)、[SPEC-0048](0048-domain-view-switch.md)、[域名列表视图切换设计](domain-view-switch.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)
> 原语迁移说明（2026-12-27 后续）：`useToolbarTier(ref, thresholds?)` 支持阈值覆盖（域名默认 `740/920` 不变），`DomainCardListOptions`/`DomainCardMorePanel` 改为共享 `CardListOptions`/`CardDetailPanel` 薄封装；域名行为与验收不变，账号页复用见 [SPEC-0051](../specs/0051-account-list-card-view.md)。
> 2026-12-29 按 [SPEC-0057](../specs/0057-toolbar-more-popover.md) 更新：`ToolbarMoreSheet` 在桌面 >800px 改为 360px 锚定气泡（`AnchoredPopover` portal，悬停约 120ms 展开/移出约 200ms 收起、点击切换、Esc/关闭/选择回焦“更多”，点外与失焦关闭不抢焦点），≤800px 仍为 `FilterBottomSheet` 全宽底部抽屉；档位阈值、`planToolbarOverflow`、动作项与交接目标面板语义不变，下文中桌面语境的“更多操作弹窗”按锚定气泡理解。

### 目标与非目标

- 目标：在保持域名页工具栏单行的前提下，按工具栏实际可用宽度分出简洁、中档、宽档三档：宽屏/桌面端在空白允许时直接露出常用操作，窄屏与较窄容器保持“更多操作”弹窗承载；工具栏因侧边栏折叠/展开而变宽或变窄时自动切换档位，不要求用户刷新。
- 用户/角色：在桌面与窄屏设备上筛选、切换视图和调整显示的本地管理员。
- 成功结果：
  - 保持单行工具栏（高度 36px）与页面无横向溢出；分类下拉、搜索与“更多”入口始终存在。
  - `≥920px` 的工具栏容器直接显示“条件筛选”“显示选项”“选择范围”和“表格视图 / 卡片视图”切换；“更多操作”保留列筛选（可用时）、按清单勾选与直接“全选当前筛选结果（当前筛选有结果时）”快捷动作；因存在多个动作而保留“更多”（仅结果为空、只剩按清单勾选时回放行内并隐藏“更多”）。
  - `740–919px` 直接显示“条件筛选”“显示选项”“选择范围”；“更多操作”保留列筛选（可用时）、按清单勾选与列表视图切换。
  - `<740px` 或视口 `≤800px` 保持紧凑工具栏：“更多操作”弹窗包含全部次要动作（含“选择范围”，点击退出弹窗后锚定“更多”按钮打开菜单）与视图切换；视口 `≤800px` 时搜索仍收为图标按钮与底部搜索弹窗。
  - 行内按钮与“更多操作”弹窗动作同源、命名一致；任何宽度动作不丢失、不裁切、不压字号。
- 非目标：
  - 不改动账号页、WHOIS 查询结果/历史等其他页面工具栏。
  - 不实现按优先级动态测量（Priority+）或逐项累加宽度的精细收纳；采用简单、可预测的三档容器宽度阈值（对应 `adaptive-responsive-guide` 的简化模式/按容器宽度自适应）。
  - 不改变搜索防抖、条件筛选/显示选项的业务语义、视图切换持久化协议或任何 API/数据库契约。

### 参考实现与复用清单（动手门禁）

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 单行工具栏、`ToolbarMoreSheet` 动作列表、`ViewModeToggle`、`FilterConditionsPanel`、`DisplayPanel` 与既有锚定/回焦逻辑；skills `adaptive-responsive-guide` 的 `patterns.md`“按容器宽度自适应”与“简化模式” |
| 复用原语 | `.toolbar.toolbar-compact`、`.toolbar-narrow`、`.toolbar-more`/`.toolbar-more-trigger`、`.filter-trigger-count`、`ViewModeToggle`、`ToolbarMoreSheet`、`FilterConditionsPanel`、`DisplayPanel`、`Icon`、`FilterBottomSheet` 搜索弹窗 |
| 新增实现 | [`use-toolbar-tier.ts`](../../apps/web/src/lib/use-toolbar-tier.ts)：`ToolbarTier`、`resolveToolbarTier(width)` 与 `useToolbarTier(ref)`（`ResizeObserver` 读取 `.toolbar` 实际宽度）；`apps/web/test/toolbar-tier.test.ts` |
| 与参考实现的差异 | 上一版在所有宽度把条件筛选/显示选项/视图切换收进“更多操作”弹窗；现在以工具栏容器宽度（非仅视口）分档，宽档与中档把常用动作直接放到工具栏，并从“更多操作”弹窗移除已在行内显示的对应项，避免重复入口；窄屏仍维持单行分类 + 搜索图标 + 更多 |

### 关键决策

#### 档位与阈值

| 工具栏容器宽度（`.toolbar.clientWidth`） | 行内常驻（搜索之后） | “更多操作”弹窗内 |
| --- | --- | --- |
| `< 740px` 或视口 `≤800px` | 分类下拉、搜索（>800px 内联输入框；≤800px 图标按钮）、更多 | 条件筛选、列筛选（窄屏或卡片视图可用时）、显示选项、选择范围、按清单勾选、列表视图切换 |
| `740–919px` | 分类下拉、搜索、条件筛选（带条件计数徽标）、显示选项、选择范围、更多 | 列筛选（可用时）、按清单勾选、列表视图切换 |
| `≥ 920px` | 分类下拉、搜索、条件筛选（带条件计数徽标）、显示选项、选择范围、`ViewModeToggle`（表格视图 / 卡片视图）；表格与卡片视图保留“更多”（结果为空且表格视图仅剩按清单勾选时例外） | 表格视图“更多”含列筛选（卡片视图可用时）、按清单勾选与直接“全选当前筛选结果（M）/取消当前筛选已选（M）”快捷动作（当前筛选有结果时）；仅结果为空、只剩“按清单勾选”一个动作且无附加分区时回放到行内并隐藏“更多”（无空弹窗）；卡片视图“更多”含列筛选（可用时）、按清单勾选、直接筛选切换快捷动作、排序/卡片显示分区、选择本页全部域名与查看判断标准；列表视图切换已在行内时不重复渲染分区 |

- 卡片视图附加规则（所有宽度一致）：卡片视图不再渲染顶部状态说明行/控制条，工具栏“更多操作”弹窗在摘要后、动作列表前固定增加 `DomainCardListOptions` 的“排序”与“卡片显示”（简洁/详细）两个 `.toolbar-sheet-section` 分区，并在动作列表追加“按清单勾选”、紧凑/窄屏“选择范围”（中/宽档行内已有选择范围时保留原直接“全选当前筛选结果/取消当前筛选已选”快捷动作，仅当前筛选有结果时）、“选择本页全部域名/取消本页已选”（当前页有域名时）与“查看判断标准”动作项；表格视图不渲染这些卡片专属内容。卡片视图内“排序/卡片显示”等价于既有卡片控制条能力，与工具栏自适应档位无关，也不改变行内条件筛选/显示选项/选择范围/视图切换的分档。

- 阈值为 2026-12-27 在真实页面按按钮自然宽估算并实测校准：`≥740px` 可容纳条件筛选与显示选项；`≥920px` 再加上 180px 视图切换后仍保持单行。视口 `≤800px` 由 `isNarrow` 强制走紧凑档，保证窄屏搜索弹窗与分类宽度规则不变。
- 典型工具栏宽度实测：1280 展开侧栏为 932px（宽档）；1200 为 852px、1100 为 752px（中档）；1050 展开侧栏为 702px（紧凑档）；1000 折叠侧栏为 844px（中档）；900 折叠侧栏为 744px（中档）；801 折叠侧栏为 645px（紧凑档）。分档取工具栏实际宽度，因此折叠侧栏后可自然利用多出的空白。
- 搜索框保持 `flex: 0 1 300px` 可收缩；SPEC-0056 验收后加入“选择范围”后，1280 展开侧栏（工具栏 932px、宽档）搜索约 177px 仍可用且单行 36px、页面横向溢出 0；其余档位搜索保持可收缩；SPEC-0056 后宽档表格视图在存在当前筛选结果时“更多操作”保留“按清单勾选”与直接“全选当前筛选结果/取消当前筛选已选”两个动作并保留“更多”，仅结果为空时才将唯一的“按清单勾选”回放行内；不压缩按钮字号、不截断按钮文字。
- 极窄视口（`≤360px`）继续隐藏“更多”按钮图标仅保留“更多”文字；分类下拉占据剩余宽度；不渲染行内动作，避免挤压。

#### 行内动作与锚定

- 行内“条件筛选”“显示选项”“选择范围”按钮使用 `.btn.btn-secondary.btn-sm.toolbar-inline-action`（高 36px、`flex: none`）；条件筛选保留生效条件计数徽标与随计数更新的 `aria-label`/`title`，均带 `aria-haspopup="dialog"` 与 `aria-expanded`；显示选项 `title` 为“列显隐、列顺序与列宽”；选择范围由共享 `SelectionScopeTrigger` 提供 `aria-haspopup="menu"`/`aria-expanded`/打开时 `aria-controls`，锚定 `SelectionScopeMenu` portal 菜单，未选中条目也可打开；从“更多操作”打开时先退出弹窗再锚定并回焦“更多”按钮。
- 行内 `ViewModeToggle` 复用 `.view-switch` 与 `handleViewModeChange`：写入 `domain-dashboard.domains-view-mode.v1`，关闭已打开的筛选/显示面板与“更多”弹窗，保持页面状态不重置。
- 引入 `actionTriggerRef` 记录打开条件面板/显示面板的触发按钮：从“更多操作”弹窗打开时指向“更多”按钮，从行内按钮打开时指向对应行内按钮；面板 `anchorRef` 与关闭回焦均使用该按钮，保证锚定箭头指向真实触发按钮、关闭/Esc/应用后回焦正确。点击同一个行内按钮可切换关闭已打开面板，焦点保留在按钮上。
- 收纳决策由共享 `planToolbarOverflow(items, hasSections)` 统一计算，避免“更多操作”弹窗只装一个动作的机械收纳：没有附加分区且只剩一个动作时，使用共享 `ToolbarInlineAction` 把该动作回放到行内并隐藏“更多”（宽档表格视图在当前筛选结果为空、只剩“按清单勾选”时如此，点击直接打开粘贴/导入弹窗，关闭后回焦该行内按钮；有当前筛选结果时因同时提供“全选当前筛选结果”两个动作而保留“更多”）；没有动作也没有分区时不渲染“更多”；只有多个动作或带排序/卡片显示/列表视图等附加分区时才保留“更多”。`ToolbarMoreSheet` 在无内容（`items.length === 0` 且无 children）时不渲染触发按钮，并支持 `showTrigger={false}` 在隐藏触发按钮的同时让已打开的弹窗完成退出过渡。卡片视图在所有宽度保留“更多”（列筛选、排序、卡片显示、选择本页与查看判断标准）；已移到行内显示的项不再在弹窗内重复渲染。无“更多”时，行内最后一项通过 `.toolbar-inline-action:last-child` / `.toolbar-inline-view-switch:last-child` 保持右对齐。
- 卡片视图弹窗内的排序/卡片显示分区与选择本页/查看判断标准动作：排序或显示模式改变后关闭弹窗并回焦“更多”按钮；选择本页在退出过渡完成后切换当前页勾选并回焦“更多”按钮；查看判断标准在退出完成后打开既有 `StatusHelpDialog`，关闭后回焦“更多”按钮。弹窗内容超高时仅正文滚动，视口内可到达全部动作。

#### 过渡与功能衔接

- `FilterBottomSheet` 统一进出场：`[open]` 280ms `--ease-emphasized` 上滑淡入（`filter-sheet-up`），`::backdrop` 200ms 淡入；关闭时保持挂载并写入 `data-state="closing"`（`pointer-events: none`），播放 160ms `--ease-in-soft` 下滑淡出（`filter-sheet-down`）+ 遮罩淡出，动画结束或 240ms 兜底后由 `onExited` 通知宿主卸载并恢复触发按钮焦点。关闭期间保留内容与布局，Esc/关闭/遮罩/动作不重复触发。
- `ToolbarMoreSheet` 在 `open=false` 时保留已挂载弹窗直到退出过渡结束；打开时摘要、分区与动作列表依次轻微上移淡入（`sheet-content-in`，延迟 0/24/48ms）。关闭/进入功能时先播放退出过渡，动作列表点击的 `onSelect` 延后到弹窗卸载、焦点回到“更多”按钮后执行；排序/卡片显示/视图切换等直接状态变更在退出遮挡下即时生效，弹层滑出时露出已更新的列表，避免瞬切。
- 目标功能进入衔接：锚定气泡（`FilterConditionsPanel`/`DisplayPanel`）使用 200ms `popover-in`（按 `data-placement` 从上方或下方 6px 轻微位移 + 0.985→1 缩放淡入）；`FilterGroupTabsPanel`/搜索弹窗复用更新后的 `FilterBottomSheet` 上滑；`StatusHelpDialog`/粘贴/导出等 `Dialog` 使用 200ms `modal-in`（8px 上移 + 0.985→1 缩放淡入）与遮罩淡入；右侧推开抽屉 280ms 强调缓出滑入、160ms 柔和缓入滑出。
- `prefers-reduced-motion: reduce` 下全局动画延迟归零、时长收敛为 0.01ms，最终状态、焦点与回调顺序不变；无存储或服务端改动，回退相关 CSS/状态逻辑即可恢复瞬切。

### 机制图

```mermaid
flowchart LR
  A["工具栏容器宽度<br>ResizeObserver"] --> B{"宽度分档"}
  B -- "< 740px 或 ≤800px 视口" --> C["紧凑档<br>分类 + 搜索 + 更多"]
  B -- "740–919px" --> D["中档<br>+ 条件筛选 / 显示选项"]
  B -- "≥ 920px" --> E["宽档<br>+ 表格 / 卡片视图切换"]
```

### 失败与恢复边界

- `ResizeObserver` 不可用时 `useToolbarTier` 在挂载时读取一次 `clientWidth`；后续窗口缩放仍可由 React 重渲染重新运行或停留在首次档位，不影响动作可达性（“更多”始终存在）。无存储、权限或服务端变更。
- 行内按钮与“更多操作”动作同源，任何档位动作均可达；若某档位判定偏差，可将动作回退到“更多操作”弹窗或调整阈值常量，不涉及数据迁移。
- 回滚：改动限定在 `DomainsPage.tsx`、`styles.css` 与 `use-toolbar-tier.ts`；回退后恢复所有次要动作收进“更多操作”弹窗的旧行为。

### 验证计划

- 单元测试：`apps/web/test/toolbar-tier.test.ts` 覆盖三档阈值边界、非法宽度回退紧凑档与典型宽度（852/932/1246）。
- 实际入口 `http://127.0.0.1:8765/domains?pageSize=10`：在 801/900/1000/1050/1100/1200/1280/1440 视口下缩放（不刷新）量测工具栏单行（36px）、行内动作数量、各档“更多操作”弹窗内容、页面无横向溢出；1280 验证行内条件筛选/显示选项锚定打开与关闭回焦、行内视图切换持久化、表格/卡片视图下弹窗项差异以及卡片视图无顶部控制条、弹窗内排序/选择本页/简洁-详细/查看判断标准流程与回焦；390 验证行内动作为 0、搜索图标、“更多”弹窗包含全部动作且卡片视图新增分区/动作可达可滚；控制台错误 0。
- 动效验证：实际浏览器触发并读取 `document.getAnimations()` 与计算样式，确认 `filter-sheet-up` 280ms、遮罩 200ms、内容 `sheet-content-in`、`filter-sheet-down` 160ms、`popover-in` 200ms、`modal-in`/`modal-backdrop-in` 200ms、`card-more-push-in/out` 280/160ms 实际播放并在结束后归位；更多弹窗点击列筛选/查看判断标准/条件筛选时先 closing 再出现目标面板，退出后回焦“更多”并打开目标；控制台错误 0。
- 自动化：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome 检查与 `node scripts/ops.mjs status --json` 复核。
