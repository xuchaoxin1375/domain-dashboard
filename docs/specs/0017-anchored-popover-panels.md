## SPEC-0017：锚定气泡面板规范化与可复用三段式

- 状态：Implemented（2026-12-20 第四轮共享锚定气泡外壳与筛选气泡规范化已实现并验证；第五轮修订补充推开式抽屉避让与点击外部/Esc 关闭并验证通过；AC-01–AC-09 通过，AC-07 仅保留域名表既有 OpenProvider 徽标越界 4 项基线例外；第四轮项目改动已提交 `416813d`、skills 真源提交 `3708f41` 并推送；第五轮项目与 skills 真源改动已验收通过并同意提交）
- 日期：2026-12-20
- 关联：[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[表格显示选项页签分组设计](../design/display-options-tabs.md)、[SPEC-0016：显示选项页签分组](0016-display-options-tabs.md)、[账号筛选与批量同步操作设计](../design/account-sync-filters-bulk.md)、[SPEC-0015：账号筛选与批量同步操作](0015-account-sync-filters-bulk.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)

### 目标与用户结果

- 目标：把完成后反馈中遗漏的“筛选”弹窗与“显示选项”统一为同一套非模态锚定气泡规范：以触发按钮为锚点、带指向箭头、视口夹取与上下翻转、固定三段式与唯一滚动正文；抽成可复用共享外壳，并把三段式 + 可选页签的设计落入项目开发指导文档与对应 skills。
- 用户/角色：在账号表、域名表使用“筛选”或“显示选项”的本地控制台用户，以及在后续页面复用工具栏气泡设计的开发者/Agent。
- 成功结果：
  - 点击“筛选”或“显示选项”都在各自触发按钮旁显示带箭头气泡，空间不足时翻到上方，窄屏不溢出；标题/页签（如有）与底栏固定，只有正文滚动。
  - 筛选面板保持草稿/应用/取消、URL 还原、生效 chips 语义，取消与应用后焦点回到筛选触发按钮；显示选项现有三页签与底栏恢复行为不回归。
  - 共享 `AnchoredPopover` + `useAnchoredPopover` + `.popover-panel` / `.popover-arrow` / `.popover-body` 成为后续气泡面板的参考实现；筛选与显示选项共用该外壳。
  - 项目文档记录三段式气泡与页签可复用规范；`frontend-design`、`admin-console-design` skill 的对应参考同步收录该设计。

### 范围

- 包含：
  - 新增 [useAnchoredPopover.ts](../../apps/web/src/components/useAnchoredPopover.ts)、[AnchoredPopover.tsx](../../apps/web/src/components/AnchoredPopover.tsx)，把原 `DisplayPanel` 的锚定/箭头/翻转/夹取/最大高度逻辑抽为共享能力；新增 [FilterPanel.tsx](../../apps/web/src/components/FilterPanel.tsx) 共享筛选气泡外壳（固定标题、`.popover-body` 字段区、`.panel-actions` 取消/应用筛选底栏）。
  - [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx) 改用 `AnchoredPopover`；共享页签/信息卡/底栏与所有交互保持不变。
  - [AccountsPage.tsx](../../apps/web/src/pages/AccountsPage.tsx)、[DomainsPage.tsx](../../apps/web/src/pages/DomainsPage.tsx) 的“筛选”触发按钮增加 `ref` 与 `aria-haspopup="dialog"`；筛选面板改用 `FilterPanel`，取消与应用后回焦触发按钮；业务字段、草稿状态、URL 参数与 chips 不变。
  - [styles.css](../../apps/web/src/styles.css) 新增共享 `.popover-panel` / `.popover-arrow` / `.popover-body`，`.filter-panel` 与 `.display-panel` 复用；移除旧 `.display-arrow` 与移动端相对卡片定位覆盖。
  - 新增 [popover-position.ts](../../apps/web/src/lib/popover-position.ts) 纯函数与 [popover-position.test.ts](../../apps/web/test/popover-position.test.ts) 单元测试：计算视口与推开式抽屉边界的水平夹取/宽度收缩；[AnchoredPopover.tsx](../../apps/web/src/components/AnchoredPopover.tsx) 处理面板外 `pointerdown` 与 `Escape` 关闭并回调原因。
  - 文档：新增 [anchored-popover-panels.md](../design/anchored-popover-panels.md) 与本规格；更新 [DESIGN.md](../../DESIGN.md)、[frontend-table-design.md](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[display-options-tabs.md](../design/display-options-tabs.md)、[account-sync-filters-bulk.md](../design/account-sync-filters-bulk.md)、[README.md](../../README.md) 索引与 [规格清单](README.md)。
  - Skills 真源：在 `frontend-design` 与 `admin-console-design` 的对应 reference 中补充“锚定气泡面板：三段式 + 可选页签”的可复用规则、几何与验收（具体落点见任务 T-03）。
- 不包含：
  - 不改变筛选字段、筛选口径、URL 参数解析、表头排序、选择/批量、显示选项偏好存储键或表格协议。
  - 不把筛选/显示选项改为模态 dialog/抽屉，不新增遮罩或焦点陷阱；第五轮修订补充点击外部/Esc 关闭与推开式抽屉避让，不提升气泡层级覆盖抽屉。
  - 不修改 `/design/table-lab` 实验页、其他 Dialog 组件、服务端/API/数据库/认证或导出。
  - 不新增第三方浮层依赖。
- 支持范围：现有 Windows/Linux/macOS Web 与 Electron 共享前端、现有浏览器与局域网/密码/免密模式；覆盖当前账号页/域名页筛选与账号/域名/WHOIS 三张表显示选项。

### 约束与正确结果依据

- 气泡几何与定位不变量：
  - 触发按钮设置 `aria-haspopup="dialog"` 与 `aria-expanded`，面板 `role="dialog"` 且 `aria-label` 为“显示选项”“筛选账号”或“筛选域名”。
  - 桌面宽度：显示选项 360px、筛选 520px；左缘优先对齐触发按钮左缘并夹取在视口左右 `12px` 内；`<=640px` 统一相对工具栏卡片左右各 `8px`（390 宽约 348px、320 宽约 278px）。
  - 气泡在按钮下方间隔 `12px`；下方可用高度 `<300px` 且上方空间更大时翻到按钮上方间隔 `12px`；最大高度受触发按钮与视口/顶栏之间空间约束。
  - 箭头为 12×12px 旋转方形（可见边线），水平中心指向触发按钮中心并限制在气泡左右 `18px` 内；位于气泡上/下沿外，整块（含箭头）在视口内。
  - 触发按钮或工具栏卡片尺寸变化与窗口 resize 时重定位；无锚点时 `data-anchored="false"` 隐藏箭头并回退。
- 三段式与滚动不变量：
  - 面板自身 `overflow: visible` 且不是滚动容器；`.popover-body` 是唯一纵向滚动区（`min-height: 0; overflow-y: auto`）；标题/页签条与 `.panel-actions` 固定，不随正文滚动。
  - 顺序列表、筛选字段网格均不在内部再产生纵向滚动；限高时正文可滚到最后一个字段/项，头尾位置在滚动前后保持不变。
  - 筛选底栏固定“取消/应用筛选”；显示选项底栏保留列顺序/列宽页签专属恢复（左）与“恢复全部默认/完成”（右），320px 折行按钮仍在面板/底栏内。
- 筛选交互不变量：
  - 字段与既有配置一致：账号页 5 字段（注册商/账号类型/权限模式/账号状态/全量刷新），域名页 5 字段（注册商/账号/账号状态/标准状态/到期时间）。
  - 修改草稿不改变 URL/结果；取消丢弃草稿并关闭，焦点回到“筛选”按钮；应用筛选写入 URL（回第 1 页）并关闭，chips 更新，焦点回到“筛选”按钮；重新打开从已应用值重建草稿。
  - 打开显示选项会收起筛选气泡；打开筛选会收起显示选项；同一时间只存在一个气泡。
- 显示选项不回归：
  - 三页签默认“显示列”、固定头/页签/底栏、单一正文滚动、恢复/关闭回焦、`aria-live`、属性持久化、气泡锚定/箭头/翻转/320 折行全部保持通过；点击外部/Esc、完成或再次点击触发按钮关闭并保留即时偏好，Esc/完成回焦而点外不抢焦点。
- 错误与恢复：
  - 无服务端/存储变更；组件或样式回退可直接恢复原筛选卡片/显示选项外观，偏好与 URL 状态不受影响。
  - 无锚点或旧浏览器缺 `ResizeObserver` 时仍可操作，不阻塞打开/关闭或页面渲染。
- 质量目标：
  - 不引入新依赖；`pnpm check`、`pnpm build`（含首屏预算）通过；首屏 JS 预算不明显增长。
  - 浏览器控制台 0 错误，服务端日志 0 新增异常；页面无横向溢出。
- 正确结果依据：
  - 用户对显示选项底栏与锚定气泡的第三轮确认后，追加反馈：“筛选点击后的弹窗没有遵循新的气泡弹窗规范，一并规范化。并且将这个设计落入开发指导文档，skills 中对应的部分。弹窗的三段式和页签的设计我也挺满意，可以一并纳入可复用参考的设计。”
  - 用户 2026-12-20 第五轮反馈：域名页右侧推开式详情抽屉打开时，“显示选项”气泡被右侧抽屉遮挡，点击空白也不能关闭弹窗/取消；经交互式确认选择“气泡避让抽屉（不提升到抽屉上层）”“点空白和 Esc 都关闭（筛选等同取消、显示选项保留即时偏好）”“全部共享气泡生效”，并要求将设计细节继续纳入开发指导与 skills。
  - 既有 [display-options-tabs.md](../design/display-options-tabs.md)、[account-sync-filters-bulk.md](../design/account-sync-filters-bulk.md)、[DESIGN.md](../../DESIGN.md) 的弹窗/表格/无障碍约束与 `admin-console-design` skill 的 `references/cloudflare-filter.md` 筛选器锚定面板要求。

### 验收条件

- AC-01 [MUST]：Given 账号页或域名页已加载，When 点击带 `aria-haspopup="dialog"` 的“筛选”按钮，Then 出现 `.filter-panel.popover-panel` 气泡（`role="dialog"`、`aria-label` 为“筛选账号/筛选域名”），以该按钮为锚点：桌面宽 520px、左缘对齐并视口夹取，`<=640px` 相对工具栏卡片两侧 8px；位于按钮下方间隔 12px，空间不足且上方更大时翻到上方间隔 12px；箭头可见、指向按钮中心并位于面板沿外；标题、字段正文、底栏“取消/应用筛选”为三段式，正文是唯一滚动区且可滚到全部字段，头尾固定；320px 不产生页面横向溢出。
- AC-02 [MUST]：Given 打开筛选气泡，When 修改字段后取消或应用，Then 修改草稿不改变 URL/结果；取消丢弃草稿、关闭面板并回焦“筛选”触发按钮；应用写入 URL（重置第 1 页）、更新生效 chips/结果、关闭面板并回焦“筛选”触发按钮；重新打开时按已应用值重建草稿；账号页字段与域名页既有字段标签保持（域名页列头筛选后续调整为 4 个字段，到期筛选入口已移除，见 [SPEC-0028](0028-domain-column-filters.md) 变更记录）；打开显示选项会关闭筛选气泡且反之互斥。
- AC-03 [MUST]：Given 打开显示选项或筛选气泡，When 窗口缩放或触发按钮/工具栏卡片尺寸变化，Then 气泡按同一 `useAnchoredPopover` 逻辑重定位（宽度、水平夹取、上下翻转、最大高度、箭头位置），保持整块在视口内；短视口（如 1280×560）触发按钮靠近底部时两处气泡均翻到按钮上方，无锚点时隐藏箭头回退。
- AC-04 [MUST]：Given 显示选项面板改造完成，When 执行原有三表显示选项功能与表格回归走查，Then 三页签默认“显示列”、固定三段式、底栏恢复按钮分组、320px 折行、显隐/列顺序/列宽恢复/全局恢复、持久化、键盘/`aria-live`/完成回焦与点外/Esc 不关闭全部保持通过；三张表表头/列宽/单元格协议量测保持现状（域名表既有 OpenProvider 徽标越界仍为基线例外并如实记录）。
- AC-05 [MUST]：Given 交付前检查文档，When 查看开发指导与可复用设计，Then [anchored-popover-panels.md](../design/anchored-popover-panels.md) 记录气泡几何、三段式骨架、页签模式、参考实现/复用清单、机制图、决策/回滚与验证计划；[DESIGN.md](../../DESIGN.md) 组件规则、[frontend-table-design.md](../design/frontend-table-design.md)、[表格组件 README](../../apps/web/src/components/table/README.md)、[display-options-tabs.md](../design/display-options-tabs.md)、[account-sync-filters-bulk.md](../design/account-sync-filters-bulk.md)、[README.md](../../README.md) 文档索引与 [规格清单](README.md) 同步且相互一致。
- AC-06 [MUST]：Given 需要把该设计沉淀到 skills，When 核对 skills 真源（`skills-for-developer` 仓库），Then `frontend-design`（`references/modal-window.md` 与 SKILL 入口说明）与 `admin-console-design`（`references/feature-patterns.md`、`references/cloudflare-filter.md`、`references/tables.md` 对应部分）包含“锚定气泡面板：三段式 + 可选页签”的可复用规范、几何/结构/验收要点与参考实现示意，不含本机绝对路径；真源仓库校验（`check-skills.py --no-harness --strict`、`check-links.py` 与链接脚本 `-VerifyOnly`）通过，未提交 skill 变更前已向用户展示差异并征得提交同意。
- AC-07 [MUST]：Given 实现完成，When 运行 `pnpm check`、`pnpm build` 并在实际入口 `http://127.0.0.1:8765/` 加载最新构建，Then 类型检查、lint、既有测试、构建与首屏预算通过；在账号/域名/WHOIS 页面和 1440/1280/1700/900/390/320 视口完成显示选项与筛选气泡走查（含短视口翻转、320px 换行、取消/应用/草稿/URL/chips/回焦、互斥、键盘与播报），控制台 0 错误、服务端日志无新增异常；证据与 RTM 回写，未执行项如实记录。
- AC-08 [MUST]：Given 域名页在 ≥1200px 视口打开右侧推开式详情抽屉（`dialog.drawer.drawer-push[open]`），When 打开“显示选项”或“筛选”气泡（含抽屉开关引起主内容宽度变化），Then 气泡右缘停在抽屉左缘左侧并保持 12px 间距，必要时左移或收缩宽度；1200/1280 视口下显示选项宽 360px、筛选宽 520px 可完整容纳；面板右缘可被 `elementFromPoint` 命中、抽屉左缘内容不被气泡覆盖；抽屉关闭后气泡恢复视口夹取，`z-index` 仍低于抽屉。
- AC-09 [MUST]：Given 任一共享气泡（账号/域名页筛选，账号/域名/WHOIS 显示选项）已打开，When 点击面板与触发按钮之外的页面空白、表格/标题区域或推开式抽屉，或按 Esc，或列宽拖动中按 Esc，Then 点击外部或 Esc 均关闭当前气泡；筛选等同取消并丢弃未应用草稿、不改 URL/chips，显示选项保留已即时生效偏好；Esc 与取消/应用/完成回焦触发按钮，点外关闭不抢焦点（焦点留在实际点击目标）；内部控件已取消的 Esc（列宽拖动）不关闭面板；再次点击触发按钮自身仍只切换一次开合；筛选与显示选项互斥，点击其中另一个触发按钮不会先被外部关闭再重开。

### 风险与恢复边界

- 影响面：共享前端组件与样式（`AnchoredPopover`、`useAnchoredPopover`、`popover-position`、`FilterPanel`、`DisplayPanel`）、账号页/域名页的筛选触发按钮与面板渲染及关闭回调、项目设计/规格文档、相邻 skills 真源仓库参考文档；无服务端/共享 schema/数据库/存储键/依赖变更。
- 风险等级：L2（T2，共享前端组件与两个弹出面板表现/定位/关闭交互重构，跨页面但无数据、接口或权限契约变化；需浏览器验证几何与回归）。
- 恢复边界：无数据迁移和不可逆操作；回退组件、页面接线与样式即可恢复原筛选卡片/显示选项实现；筛选 URL 与显示偏好格式不变；skills 文档变更独立可回退。

### 设计说明

见 [锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)，包含背景与问题、目标/非目标、共享气泡几何与三段式规范、页签模式、参考实现/复用清单、交互状态契约、机制图、关键决策与替代方案、失败/回滚与验证计划。

### 任务

- T-01：抽取共享气泡外壳与定位 hook，改造显示选项并规范化筛选面板
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：无
  - 范围：`apps/web/src/components/{AnchoredPopover.tsx,useAnchoredPopover.ts,FilterPanel.tsx,DisplayPanel.tsx}`、`apps/web/src/pages/{AccountsPage.tsx,DomainsPage.tsx}`、`apps/web/src/styles.css` 的 popover/filter/display 部分；不修改筛选字段/URL 语义、表格协议与偏好存储
  - 完成：两处气泡共用 `AnchoredPopover`/`useAnchoredPopover` 与 `.popover-panel`/`.popover-arrow`/`.popover-body`；筛选面板三段式固定头尾、正文单滚动、触发按钮 ref + `aria-haspopup`、取消/应用回焦；显示选项回归保持；取消/应用草稿行为与 URL/chips 不变
  - 验证：`pnpm check`、`pnpm build`；Playwright 账号/域名筛选 5 视口 + 短视口翻转 + 900 水平夹取 + 草稿/取消/应用/互斥/回焦；原显示选项全量走查回归
  - 证据：E1、E2、E3、E4
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：把三段式气泡与页签设计落入项目开发指导文档
  - AC：AC-05
  - 依赖：T-01
  - 范围：新增 `docs/design/anchored-popover-panels.md` 与本规格；更新 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/display-options-tabs.md`、`docs/design/account-sync-filters-bulk.md`、`README.md`、`docs/specs/README.md`
  - 完成：可复用规范/参考实现/验收与既有文档、索引、规格登记一致
  - 验证：文档核对与链接/表格检查
  - 证据：E5
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：同步 skills 真源对应参考文档
  - AC：AC-06
  - 依赖：T-02
  - 范围：`skills-for-developer` 真源 `skills/frontend-design/{SKILL.md,references/modal-window.md}`、`skills/admin-console-design/{SKILL.md 如需,references/feature-patterns.md,references/cloudflare-filter.md,references/tables.md}` 及 README 索引（如语义变化）
  - 完成：记录锚定气泡三段式 + 可选页签的可复用规范、几何/结构/验收与参考示意；无本机绝对路径；展示 diff 后等待用户确认提交
  - 验证：`python scripts/check-skills.py --no-harness --strict`、`python scripts/check-links.py`、`scripts/link-skills.ps1 -Harness all -VerifyOnly`
  - 证据：E6
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：验证、回写证据与验收交付
  - AC：AC-07（并复核 AC-01–AC-06）
  - 依赖：T-01、T-02、T-03
  - 范围：测试日志、实际入口截图/量测、本规格/设计文档与证据
  - 完成：`pnpm check`、`pnpm build`、实际入口全量走查通过（仅域名表既有 OpenProvider 徽标基线例外），证据、RTM、状态与变更记录回写；等待用户验收，不提前提交
  - 验证：`pnpm check`、`pnpm build`、Playwright 全量走查、截图实际查看、控制台/服务端日志
  - 证据：E1–E7
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：实现推开式抽屉避让与共享气泡点外/Esc 关闭
  - AC：AC-04、AC-08、AC-09
  - 依赖：无
  - 范围：`apps/web/src/lib/popover-position.ts`、`apps/web/src/components/{AnchoredPopover.tsx,useAnchoredPopover.ts,FilterPanel.tsx,DisplayPanel.tsx}`、`apps/web/src/pages/{AccountsPage.tsx,DomainsPage.tsx}`、`apps/web/test/popover-position.test.ts`；不改筛选/显示选项业务数据、URL 语义、表格协议与存储格式
  - 完成：推开式抽屉打开时气泡按抽屉左缘夹取/收缩；共享外壳处理外部点击与 Esc 并按原因回调；筛选点外/Esc 等同取消且 Esc 回焦、点外不抢焦点；显示选项点外/Esc 关闭保留偏好且 Esc 回焦、点外不抢焦点；触发按钮自身点击不先触发外部关闭；内部已处理 Esc 与其他 dialog 内 Esc 不重复关闭
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm check`、`pnpm build`；实际入口 Playwright 走查域名页 1280/1200 抽屉+两气泡避让、点外/Esc、焦点、防重开与账号页回归
  - 证据：E8、E9、E10、E11
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-06：同步项目文档与 skills 真源中的气泡避让/关闭规则
  - AC：AC-05、AC-06
  - 依赖：T-05
  - 范围：`DESIGN.md`、`docs/design/{anchored-popover-panels.md,frontend-table-design.md,display-options-tabs.md,account-sync-filters-bulk.md}`、`apps/web/src/components/table/README.md`、`docs/specs/{0016-display-options-tabs.md,0017-anchored-popover-panels.md}`、`README.md`；skills 真源 `frontend-design` 与 `admin-console-design` 对应 references
  - 完成：项目规范/设计/规格中旧“点外/Esc 不关闭”描述更新为第五轮契约并保留历史记录；补齐推开式抽屉避让、点外/Esc 关闭语义与焦点规则；skills 真源同步可复用原则与验收项；已向用户展示 skills diff 并获提交同意
  - 验证：文档/相对链接检查；`check-skills.py --no-harness --strict`、`check-links.py`、`link-skills.ps1 -Harness all -VerifyOnly`
  - 证据：E12、E13
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户反馈与锚定气泡规范；[anchored-popover-panels.md](../design/anchored-popover-panels.md) 的通用气泡几何与三段式结构 | `AnchoredPopover.tsx`、`useAnchoredPopover.ts`、`FilterPanel.tsx`、`styles.css`、`AccountsPage.tsx`、`DomainsPage.tsx` | manual/量测 | E3(账号/域名筛选 5 视口：1440/1280 宽 520 锚定触发按钮、900 水平夹取 left=368、390 宽 348/320 宽 278 相对工具栏卡片 8px、箭头中心对齐触发按钮、下方/上方间隔 12px、三段式固定头尾正文单滚动、字段与底栏按钮完整、页面无横向溢出) | PASS |
| AC-02 | 既有筛选草稿/应用/URL/chips 契约与 [SPEC-0015](0015-account-sync-filters-bulk.md) AC-01/AC-13 | `AccountsPage.tsx`、`DomainsPage.tsx`、`FilterPanel.tsx` | manual | E3(账号页 5 字段、域名页 5 字段；草稿改 provider 不改 URL；取消关闭/丢弃草稿/回焦筛选按钮；重新打开按已应用值重置；应用写 URL+chips+回焦；筛选与显示选项互斥且仅一个气泡 aria-expanded=true) | PASS |
| AC-03 | 共享外壳重定位与短视口翻转要求 | `useAnchoredPopover.ts`、`AnchoredPopover.tsx`、`FilterPanel.tsx`、`DisplayPanel.tsx` | manual/量测 | E3/E4(筛选 1280×560 触发按钮靠下翻到上方 panel bottom 473.77 与 trigger top 485.77 间隔 12、箭头 bottom 482.25；900×800 水平夹取；三表显示选项各视口 resize 1100×720 后重定位通过；无锚点 data-anchored=false 隐藏箭头由实现覆盖) | PASS |
| AC-04 | [SPEC-0016](0016-display-options-tabs.md)、[display-options-tabs.md](../design/display-options-tabs.md)、[frontend-table-design.md](../design/frontend-table-design.md) 交付验收 | `DisplayPanel.tsx`、`AnchoredPopover.tsx`、`styles.css`、三张表页面 | manual/量测 | E1/E2/E4(第四轮历史走查：三页签、底栏分组/320 折行、恢复/持久化/播报/回焦、跨视口气泡/箭头/翻转/夹取；旧“点外/Esc 不关闭”已由第五轮取代)、E10(第五轮回归：点外/Esc/完成/再次点击关闭、点外不抢焦点、Esc/完成回焦、显示选项保留即时偏好；账号/WHOIS 表几何通过，域名表仅保留既有 OpenProvider 徽标基线 4 项失败) | PASS（业务无回归，见 E4 基线例外） |
| AC-05 | 项目文档同步约定与可复用参考要求 | 文档集合 | 文档核对 | E5(第四轮设计说明/规格与索引登记及多份规范同步)、E12(第五轮同步 DESIGN、前端表格规范、table README、anchored-popover-panels、display-options-tabs、account-sync-filters-bulk、README、SPEC-0016/0017，更新旧关闭行为并保留历史记录；本地相对链接检查 386 条 0 缺失) | PASS |
| AC-06 | 用户要求沉淀到 skills；skill-authoring-sync 规范 | skills 真源对应文件 | 文档核对/脚本校验 | E6(第四轮两 skill 入口与 references/README 更新并提交 `3708f41`)、E13(第五轮更新 frontend-design 与 admin-console-design 对应 references/SKILL：推开式抽屉避让、点外/Esc 关闭语义、点外不抢焦点与 Esc/明确按钮回焦、内部 Esc/触发按钮切换；`check-skills.py --no-harness --strict` 56 个 skill 通过、`check-links.py` 1586 链接 0 问题、`link-skills.ps1 -Harness all -VerifyOnly` 六 harness 链接正常；skills diff 已展示并获用户明确提交同意) | PASS |
| AC-07 | [AGENTS.md](../../AGENTS.md) 交付与常驻服务规则；现有门禁命令 | 实现文件、文档与 skills 真源 | build/manual/量测 | E1/E2/E3/E4(第四轮历史证据)、E8(`pnpm check` 退出 0)、E9(`pnpm build` 与首屏预算通过)、E10(实际入口 1280/1440/1200 走查 22+4 项检查全部通过，控制台 0 错误、服务端日志 0 异常)、E11(强制重叠探针：面板左移避让且箭头仍指向触发按钮；截图已实际查看)、E13(skills 校验通过) | PASS（4 项既有基线例外见 E4） |
| AC-08 | 用户第五轮确认“气泡避让抽屉”；[anchored-popover-panels.md](../design/anchored-popover-panels.md) 的综合气泡几何与推开式抽屉边界规则 | `popover-position.ts`、`useAnchoredPopover.ts`、`AnchoredPopover.tsx` | test/量测/manual | E10/E11(1280 与 1200 抽屉打开时显示选项 360px/筛选 520px 停在抽屉左侧且两者可命中；强制触发按钮位于抽屉附近时面板左移到 468..828、抽屉左缘 840、间距 12px、箭头中心 766 对齐触发按钮中心 765；抽屉关闭恢复视口夹取；`z-index` 面板 30 < 抽屉 45；单测 7 项覆盖视口/抽屉边界/窄屏/回退) | PASS |
| AC-09 | 用户第五轮确认“点空白和 Esc 都关闭”“全部共享气泡生效”；[anchored-popover-panels.md](../design/anchored-popover-panels.md) 的关闭/焦点契约 | `AnchoredPopover.tsx`、`FilterPanel.tsx`、`DisplayPanel.tsx`、`AccountsPage.tsx`、`DomainsPage.tsx` | test/manual | E10(域名页筛选/显示选项、账号页筛选/显示选项、WHOIS 显示选项：点外关闭、Esc 关闭并回焦触发按钮、筛选点外/Esc 取消草稿且不改 URL、重开重置草稿、显示选项点外保留即时偏好、点外不抢焦点、点击抽屉关闭气泡而抽屉保留、再次点击触发按钮只切换一次；E8 包含 7 项水平边界单测) | PASS |

### 验证证据

- E1（测试与检查）：`pnpm check` 退出码 0（2026-12-20，日志 `check-popover3.log`）。typecheck 通过；Biome 检查 287 文件，0 error、224 warnings + 2 infos（均为既有文件）；shared 8 文件/29 测试；server 50 文件/371 通过 + 2 跳过；desktop 5 文件/21 测试；web 9 文件/39 测试；ops 30；package-windows 5；package-electron 6。
- E2（构建）：`pnpm build` 退出码 0（2026-12-20，日志 `build-popover3.log`）。web 4933 modules transformed；首屏预算检查通过：`assets/index-CWCn-Rd0.js` 360.92 kB minified / 111.68 kB gzip；CSS `assets/index-C8RuY-eO.css` 118.83 kB / 20.91 kB gzip；server build 完成。
- E3（筛选气泡实际入口走查）：实际入口 `http://127.0.0.1:8765/` 运行最新构建（临时 `--no-lan` + `DD_AUTH_MODE=off`，`startedAt=2026-12-20T03:33:52.103Z`，`buildChanged=false`，页面加载 `index-CWCn-Rd0.js` + `index-C8RuY-eO.css`）。Playwright 全量走查（`run_all.py`、`verify_results.json`、`run-popover-final2.log`，目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\dd-display-tabs\`）：筛选专项 121 项全部通过（120 项 filter 前缀 + 显示选项/筛选互斥 1 项）。覆盖账号/域名页 1440×900/1280×900/900×800/390×844/320×700：筛选按钮 `aria-haspopup="dialog"`、`aria-expanded=true`，面板 `.filter-panel.popover-panel` `role=dialog` 名称“筛选账号/筛选域名”；1440/1280 宽 520 左缘对齐触发按钮（如 1440 accounts left=661=trigger left），900×800 因空间不足翻到上方且水平夹取 left=368（期望 368）；390 宽 348、320 宽 278，相对工具栏卡片左右各 8px；箭头可见、中心对齐触发按钮（accounts 1440 箭头中心约 699 对应按钮中心 698；320 域名上方模式箭头中心 63 对应筛选按钮中心 62）且位于面板沿外；三段式标题/`.popover-body`/`.panel-actions` 固定，正文为唯一滚动区（320 accounts 可滚 194px 到末尾字段且头尾不动）；底栏“取消/应用筛选”居中且在面板内；页面无横向溢出。短视口 1280×560 触发按钮靠下时筛选气泡翻到上方：panel bottom 473.77 与 trigger top 485.77 间隔 12，箭头 bottom 482.25 指向按钮，面板 top 112.53 在视口内；账号页验证草稿改 provider 不改 URL、取消丢弃并回焦“筛选”按钮、重开重置草稿、应用后 URL `provider=hostinger&page=1` 与 chips 出现并回焦按钮、筛选与显示选项互斥只保留一个气泡且唯一 `aria-expanded=true`；域名页应用 provider+expiry 写 URL 并更新 chips；控制台 0 错误，服务端日志 `bad=0`（4174 条解析记录，`parseErrors=0`，仅既有 `DD_AUTH_MODE=off` 启动提示，无 warn/error/4xx/5xx），错误日志无非 ops 行。
- E4（显示选项与表格回归）：同一全量走查中显示选项与表格协议检查继续通过（1354 项检查 1350 通过，4 项失败全部为域名表既有 OpenProvider 徽标基线越界，见 [SPEC-0016](0016-display-options-tabs.md) E4：默认 112px 越界 2.59px / 最小 100px 越界 14.59px，未在本规格修改）。三页签默认“显示列”、固定头/页签/底栏、底栏左侧恢复与右侧全局/完成、320px 折行、显隐/顺序/列宽/全局恢复、持久化、键盘与 `aria-live`、完成回焦、点外部/Esc 不关闭、三表×5 视口锚定/箭头/翻转/夹取均保持通过；账号/WHOIS 表默认/最小宽度几何通过，域名表表头/粘性列/宽度通过。
- E5（项目文档同步）：新增 [anchored-popover-panels.md](../design/anchored-popover-panels.md) 与本规格并登记到 [规格清单](README.md) 与 [README.md](../../README.md) 文档索引；更新 [DESIGN.md](../../DESIGN.md) 的锚定气泡组件规则/验收与账号、域名页筛选描述，更新 [frontend-table-design.md](../design/frontend-table-design.md) 的共享外壳/筛选气泡规则、[表格组件 README](../../apps/web/src/components/table/README.md) 的 `AnchoredPopover`/`FilterPanel`/`DisplayPanel` 条目、[display-options-tabs.md](../design/display-options-tabs.md) 的第四轮抽取与参考实现、[account-sync-filters-bulk.md](../design/account-sync-filters-bulk.md) 的筛选气泡描述、[table-filter-bulk-gap-inventory.md](../design/table-filter-bulk-gap-inventory.md) 的筛选入口说明、[README.md](../../README.md) 的表格特性摘要、[SPEC-0016](0016-display-options-tabs.md) 的共享样式命名同步；文档表格检查、相对链接检查 0 问题。
- E6（skills 真源同步）：在 `skills-for-developer` 真源更新 `skills/frontend-design/SKILL.md` 与 `references/modal-window.md`（新增“锚定气泡面板（非模态 Popover）：三段式 + 可选页签”与验收条目），更新 `skills/admin-console-design/SKILL.md` 区域入口、`references/feature-patterns.md`（新增“锚定气泡面板（工具栏筛选 / 显示选项）”）、`references/cloudflare-filter.md`（锚定面板三段式/箭头/三段式尺寸与轻量版说明）、`references/tables.md`（Display options 页签气泡参考模式）及 `README.md` 两处检索行；`python -X utf8 scripts/check-skills.py --no-harness --strict`（55 个 skill 全部通过）、`python -X utf8 scripts/check-links.py`（1579 个内部链接 0 问题）、`powershell scripts/link-skills.ps1 -Harness all -VerifyOnly`（六个 harness 链接全部 OK）通过，未发现新增本机绝对路径；真源 diff（7 文件 +28/-6）已向用户展示并获明确提交同意，提交 `3708f41 docs(skills): 补充锚定气泡三段式与页签参考` 已推送 github/gitee/origin（推送前先对齐远端 `81a2f4d`）。
- E7（截图与日志查看）：实际查看最终截图 `filter-bubble-accounts-1440.png`、`filter-bubble-domains-320.png`，并查看同代码探针/走查截图 `filter-bubble-domains-390.png`、`filter-bubble-accounts-390.png`、`filter-bubble-accounts-1280x560-above.png`、`filter-bubble-accounts-900.png` 及显示选项回归截图 `layout-accounts-1440-order.png`、`layout-accounts-1440-widths.png`、`layout-domains-1440-widths.png`、`layout-accounts-320-order.png`、`layout-accounts-320-widths.png`、`layout-domains-320-order.png`、`layout-whois-390-widths.png`、`layout-accounts-390-columns.png`、`layout-whois-1440-order.png`；确认气泡箭头、固定底栏、窄屏折行/上下翻转与字段滚动表现正常。
- E8（测试与检查，第五轮）：`pnpm check` 退出码 0（2026-12-20，日志 `check-popover-fix.log`）。typecheck 全部通过；Biome 检查 302 文件，0 error、240 warnings + 2 infos（均为既有文件与配置提示）；shared 8 文件/32 测试；server 51 文件/375 通过 + 2 跳过；desktop 5 文件/21 测试；web 15 文件/70 测试（含新增 `popover-position.test.ts` 7 项）；ops 30；package-windows 5；package-electron 6。
- E9（构建，第五轮）：`pnpm build` 退出码 0（2026-12-20，日志 `build-popover-fix.log`）。web 4940 modules transformed；首屏预算检查通过：`assets/index-4tDSM3d4.js` 366.01 kB minified / 113.00 kB gzip（CSS `assets/index-BheuK6EB.css` 121.69 kB / 21.33 kB gzip）；server build 完成。
- E10（实际入口走查，第五轮）：实际入口 `http://127.0.0.1:8765/` 运行最新构建（临时 `--no-lan` + `DD_AUTH_MODE=off`，`startedAt=2026-12-20T10:24:11.776Z`，`buildChanged=false`，`webBuildId=mxvp7y4t-8kd0a3bg`，页面加载 `assets/index-4tDSM3d4.js` + `assets/index-BheuK6EB.css`）。Playwright 走查（`popover_fix_verify.py` → `popover-fix-results.json`、`popover-fix-run.log`；`popover_fix_whois.py` → `popover-fix-whois-results.json`；目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\dd-display-tabs\`）：22 项 + 4 项检查全部通过，浏览器控制台/页面错误 0，服务端日志 `parsed=226 / parseErrors=0 / badCount=0`、错误日志无非 ops 行。覆盖域名页 1280/1200/1440、账号页 1440、WHOIS 页 1440：抽屉打开时显示选项 360px（1280 实测 left=375/right=735，抽屉 left=896）与筛选 520px（1280 实测 left=293/right=813，抽屉 left=896；1200 实测 left=293/right=813，抽屉 left=840）均位于主内容区且抽屉与面板边界可命中；`z-index` 面板 30、抽屉 45；点击页面标题空白/推开式抽屉、按 Esc 与点击“完成”均按契约关闭；筛选点外/Esc 丢弃草稿且 URL 不出现 `provider=hostinger`、重开值恢复为空；显示选项点外不抢焦点、点外/Esc 保留已勾选偏好；触发按钮再次点击只切换一次；抽屉关闭后恢复视口夹取。
- E11（强制重叠探针与截图查看）：在 1200×800 域名页打开推开式抽屉并把“显示选项”触发按钮临时右移到 left=715/right=815（越过抽屉左缘 840 的可用范围），打开面板后实测气泡左移到 left=468/right=828、抽屉 left=840、间距 12px、箭头中心 766 对齐触发按钮中心 765，`elementFromPoint` 命中面板右缘与抽屉左缘，截图 `popover-fix-domains-drawer-forced-clamp-1200.png` 已实际查看；其余实际查看截图 `popover-fix-domains-drawer-display-1280.png`、`popover-fix-domains-drawer-filter-1280.png`、`popover-fix-domains-drawer-filter-1200.png`、`popover-fix-accounts-1440.png` 确认无重叠、无遮挡且箭头/底栏/主内容布局正常。
- E12（项目文档同步，第五轮）：更新 [DESIGN.md](../../DESIGN.md) 的 Display/锚定气泡规则与验收、[frontend-table-design.md](../design/frontend-table-design.md)、[表格组件 README](../../apps/web/src/components/table/README.md)、[anchored-popover-panels.md](../design/anchored-popover-panels.md)（背景、目标/非目标、几何/层叠/关闭/焦点、参考实现、状态契约、机制图、决策、失败回滚与验证计划）、[display-options-tabs.md](../design/display-options-tabs.md)、[account-sync-filters-bulk.md](../design/account-sync-filters-bulk.md)、[README.md](../../README.md) 及 [SPEC-0016](0016-display-options-tabs.md)（保留历史并注明第五轮取代）；本地相对链接检查 386 条 0 缺失。
- E13（skills 真源同步，第五轮）：在 `skills-for-developer` 真源更新 `frontend-design/references/modal-window.md`（锚定/几何的推开式抽屉避让、关闭与焦点、验收清单），`admin-console-design/SKILL.md` 与 `references/{feature-patterns.md,cloudflare-filter.md,tables.md,table-operation-styles.md}`（抽屉边界避让、点外/Esc 关闭语义、点外不抢焦点、Esc/明确按钮回焦、内部 Esc 与触发按钮切换、验收项，并更新 domain-dashboard 参考状态）；`python -X utf8 scripts/check-skills.py --no-harness --strict`（56 个 skill 全部通过）、`python -X utf8 scripts/check-links.py`（1586 个内部链接 0 问题）、`powershell scripts/link-skills.ps1 -Harness all -VerifyOnly`（六 harness 链接全部 OK）通过；未发现新增本机绝对路径；diff（6 文件 +13/-13）已向用户展示并获明确同意提交/推送。

### 规格变更记录

- 2026-12-20：用户验收显示选项第三轮改动时追加反馈：筛选弹窗未遵循新的气泡弹窗规范，需一并规范化；将该设计落入开发指导文档与 skills 对应部分，并将弹窗三段式与页签设计纳入可复用参考。据此新建 SPEC-0017 与设计说明，范围覆盖共享 `AnchoredPopover`/`useAnchoredPopover`、`FilterPanel`、显示选项回归、项目文档与 skills 真源同步；未改变筛选业务语义、偏好存储或表格协议。
- 2026-12-20：实现与验证完成：新增共享外壳/定位 hook 与筛选气泡，显示选项/筛选统一三段式气泡并修复筛选面板无锚定/箭头/固定底栏；`pnpm check` 退出 0（287 文件 0 error）、`pnpm build` 通过（`index-CWCn-Rd0.js` 360.92 kB minified / 111.68 kB gzip）；实际入口 1354 项检查 1350 通过，筛选专项 121 项全通过，4 项失败均为域名表既有 OpenProvider 徽标基线例外；控制台/服务端日志无异常。项目文档与 skills 真源更新完成并通过校验；T-01–T-04 与 RTM 已回写。
- 2026-12-20：用户验收通过并同意提交/推送：项目提交 `416813d feat: normalize filter and display option popovers`；skills 真源提交 `3708f41 docs(skills): 补充锚定气泡三段式与页签参考` 并推送 github/gitee/origin；服务恢复 `--lan` 密码模式（端口 8765，`127.0.0.1:8765` / `192.168.1.23:8765`，健康检查 ok）。
- 2026-12-20：用户第五轮反馈：域名页右侧推开式详情抽屉打开时，“显示选项”气泡被抽屉遮挡；点击空白不能关闭弹窗/取消。经交互式确认：气泡避让到抽屉左侧主内容区（不提升到抽屉上层）；点击空白与 Esc 都关闭；全部共享气泡生效；设计细节纳入开发指导与 skills。据此修订综合气泡规范、新增 `popover-position.ts` 与单测、共享外壳接入 `onDismiss(outside|escape)`、筛选/显示选项接入关闭原因与焦点规则；新增 AC-08/AC-09 与任务 T-05/T-06，旧“点外/Esc 不关闭”证据作为历史记录保留。
- 2026-12-20：第五轮实现与验证完成：`pnpm check`（302 文件 0 error，web 15/70 测试）与 `pnpm build`（`index-4tDSM3d4.js` 366.01 kB minified / 113.00 kB gzip）通过；实际入口 22+4 项检查全部通过、强制重叠探针 12px 间距避让通过、控制台/服务端日志无异常；项目文档与 skills 真源同步并校验通过；服务恢复 `--lan` 密码模式（端口 8765，`127.0.0.1:8765` / `192.168.1.23:8765`，健康检查 ok）。第五轮项目与 skills 改动已获用户验收通过并同意提交。
