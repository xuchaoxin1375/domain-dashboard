## SPEC-0053 域名列表快捷操作与悬停操作气泡

- 状态：Implemented（2026-12-28 实现、自动化/隔离浏览器走查/实际入口加载完成，AC-01–AC-06 VERIFIED；待用户验收后提交）
- 日期：2026-12-28
- 关联：[域名列表快捷操作与悬停气泡设计](../design/domain-quick-actions.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[域名列表行右键上下文菜单设计](../design/domain-row-context-menu.md)、[锚定气泡面板与可复用三段式设计](../design/anchored-popover-panels.md)、[域名卡片显示模式设计](../design/domain-card-display-mode.md)、[域名搜索词与条件筛选输入规范化设计](../design/domain-search-normalization.md)、[SPEC-0054](0054-domain-search-normalization.md)

### 目标与用户结果

- 目标：在域名列表的表格行与卡片中集中提供可直接发现的单域名快捷动作（复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名），并让复制在局域网 HTTP 等非安全上下文下仍可用；不改变域名/行点击打开内部详情抽屉的既有习惯。
- 用户/角色：在桌面或窄屏 Web 与 Electron 中查看、筛选、管理域名的本地管理员。
- 成功结果：
  - 鼠标悬停或键盘聚焦域名文字时，在域名**右侧**弹出 248px 白底圆角、带侧边箭头的纵向悬浮气泡：顶部提示“点击打开详情，编辑名称服务器”，下方按固定顺序展示带图标与文字的五行操作（复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名）；仅在提示行与操作列表之间保留一条 1px 分组分隔线，操作行彼此之间不画分隔线，按钮不加边框（不滥用分组线）。
  - 气泡为纯悬停/临时展示：不固定/pin；移出域名或气泡关闭，移入气泡继续操作；单击域名仍打开详情抽屉（默认名称服务器编辑态）。
  - 表格操作列保持共享默认 76px 粘右与可见表头“操作”，每行仅保留单个 32px“⋯”操作按钮；鼠标悬停按钮不自动展开，点击、键盘聚焦/Enter/Space、方向键或触屏点按临时展开同一气泡。
  - 卡片头部保留原“复制域名、打开网站、编辑”三个直接图标；详细卡片操作行、简洁卡片“更多字段与操作”面板、详情抽屉标题栏/底栏与行右键菜单既有入口不回退。
  - 右键菜单与气泡共用同一动作集合、顺序与禁用原因；“打开网站”固定 `https://<域名>/` 新标签/系统浏览器打开，非法域名禁用并说明原因“域名格式无效”；复制沿用 Clipboard API 优先 + `execCommand("copy")` 回退。
  - 搜索规范化（顶层 `q` 与条件筛选 `domain`）与选择/批量/导出范围保持既有语义，回归验证无回退。

### 范围

- 包含：
  - `apps/web/src/lib/domain-website.ts`：`domainWebsiteUrl(name)` 纯函数（校验合法多标签主机、保留 `www.`/子域、固定 `https://`、拒绝协议/路径/端口/空白/单标签/凭据）及单测。
  - `apps/web/src/lib/clipboard.ts`：`copyText(text)` 共享剪贴板工具（Clipboard API 优先，不可用/失败时只读隐藏 textarea + `document.execCommand("copy")` 回退，清理节点并做结果判定）及单测；`DomainsPage.tsx`、`DomainDrawer.tsx`、`AccountsPage.tsx` 复制动作共用该工具。
  - `apps/web/src/lib/icons.tsx`：新增 `externalLink`、`ellipsis` 图标。
  - `apps/web/src/components/DomainWebsiteLink.tsx`、`apps/web/src/components/DomainOpenButton.tsx`：统一外链/禁用按钮与非表格域名触发按钮（含 `DOMAIN_OPEN_HINT`）。
  - `apps/web/src/components/AnchoredPopover.tsx`、`useAnchoredPopover.ts`：共享外壳扩展可选 `sidePlacement="right" | "left"`、`role="menu"`、`ariaDescribedBy`、`preferAbove` 与 pointer/focus/key 事件转发，侧边定位优先右侧→左侧→下方/上方回退与侧边箭头坐标，默认工具栏气泡行为不变。
  - `apps/web/src/components/table/RowActionBubble.tsx`：248px 右侧纵向气泡组件（提示行 + 复用 `RowMenuActionItems` 五项动作、portal 到 `body`、`role="menu"`、`aria-label="{域名} 操作"`、键盘导航与关闭回焦）；`apps/web/src/components/table/RowContextMenu.tsx`：抽出共享 `RowMenuActionItems` 行模板，保留右键菜单指针定位/滚动关闭/键盘与回焦。
  - `apps/web/src/components/DomainTable.tsx`：移除行内三图标，恢复 76px 单“操作”按钮与可见表头；实现悬停/键盘聚焦/点击/触屏气泡状态机（150ms 悬停打开、180ms 移出关闭、160ms 失焦关闭、`dialog[open]` 时不弹出、行 `.is-context-target`/卡片 `.is-bubble-target` 高亮）、单操作按钮交互与右键互斥；卡片头部保留三个直接图标并通过 `DomainOpenButton` 接入气泡。
  - `apps/web/src/pages/DomainsPage.tsx`：`buildDomainActions` 统一构造五项动作（复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名），非法主机统一禁用原因“域名格式无效”；向表格/卡片注入 `rowActions`。
  - `apps/web/src/components/DomainCardMorePanel.tsx`、`apps/web/src/components/table/CardDetailPanel.tsx`、`apps/web/src/components/DomainDrawer.tsx`：同步打开网站入口与复制工具（标题栏在域名加载后常驻打开网站图标链接，底栏浏览/完成态保留复制与打开网站）。
  - `apps/web/src/styles.css`：`.row-action-bubble*` 气泡样式（提示行下仅一条分组分隔线，操作行无分隔线/按钮边框）、侧边箭头 `.popover-panel[data-placement="right"|"left"]`、`.data-card.is-bubble-target` 高亮；移除旧 `.ui-tooltip` 与 `.row-action-bubble-actions .row-action-bubble-action + .row-action-bubble-action` 分隔线规则。
  - 自动化测试：`domain-website.test.ts`（2 项）、`clipboard.test.ts`（4 项）、`domain-card-table.test.ts`（单操作按钮/76px、卡片三图标、详细卡片操作行、非法主机禁用）、`domain-card-detail.test.ts`（更多面板动作）及筛选/搜索规范化等既有测试回归。
  - 文档同步：本 spec、设计说明、`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/domain-row-context-menu.md`、`docs/design/anchored-popover-panels.md`、`README.md` 功能摘要与文档索引、`docs/specs/README.md` 规格清单；`docs/specs/0054` 实际入口证据同步。
- 不包含：
  - 不新增后端接口、数据库字段、权限、配置项或部署改动；不修改 Electron 主进程（沿用现有 `setWindowOpenHandler` 与 `will-navigate`）；不改 OpenAPI 契约。
  - 不探测站点、不自动降级 HTTP、不拼接用户提供的协议、不加载 favicon/标题、不做批量打开或批量复制；不实现 pin/固定展开偏好或横向带状操作条。
  - 不改变“点击域名文字/行打开详情抽屉”、复选框选择、列显隐/顺序/用户列宽偏好、筛选、导出、同步、名称服务器编辑或右键菜单既有动作语义；不改变其他表格的 `.col-actions` 宽度；不把操作列纳入列宽持久化。
  - 搜索规范化本身的规则实现属于 [SPEC-0054](0054-domain-search-normalization.md)，本 spec 只负责快捷操作/气泡并与最终走查中的搜索回归交叉核对。
- 后续阶段：无。
- 支持范围：现有 Web 与 Electron 桌面端共用的现代浏览器；桌面 1280/1440 与窄屏 390/320；局域网 HTTP 访问下的剪贴板回退；键盘与触屏操作；无新平台或数据格式。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `domainWebsiteUrl(name)` 只接受合法域名主机（至少两个标签、无空白/路径/端口/凭据/协议），保留存储的 `www.` 与子域，返回 `https://<hostname>/`；非法返回 `null`；不发起任何网络请求。
  - 所有打开网站入口使用同一 URL 校验结果与无障碍文案；合法外链必须带 `target="_blank"` 与 `rel="noopener noreferrer"`；非法时卡片/行内按钮保留 `title="域名格式无效，无法打开网站"` 并禁用，气泡/右键菜单显示禁用项及原因“域名格式无效”，不生成 `href`。
  - 表格操作列固定宽度 76px（`ACTIONS_COLUMN_WIDTH = 76`），`DomainTable` 常量、`ResizableColgroup` `trailingWidth`、`tableMinWidth` 与 `<th>`/`<td>` 内联宽度一致，表头文案“操作”，每行仅一个 32px `.icon-btn.row-action-trigger`（`aria-label="操作 {name}"`、`title="操作"`、`aria-haspopup="menu"`、`aria-expanded`、`aria-controls`）；操作列仍粘右且背景不透明并跟随选中/激活/右键目标状态；不改变其他列宽与持久化。
  - 域名触发：表格与卡片使用原生 `<button class="domain-open">`（`DomainOpenButton`）；悬停域名 150ms 后打开气泡，移出域名/气泡 180ms 后关闭，失焦 160ms 后关闭，移入气泡取消关闭；触屏指针不触发悬停打开；原生 `dialog[open]` 打开时不弹出新气泡；点击域名先关气泡再打开详情抽屉（默认名称服务器编辑态）；气泡打开时对应行 `.is-context-target` 或卡片 `.is-bubble-target` 高亮。
  - 气泡：`RowActionBubble` portal 到 `body`（视口 fixed 坐标，不被 `.table-scroll` 裁剪），`role="menu"`、`aria-label="{域名} 操作"`、`aria-describedby` 关联提示行；宽度 248px、白底、1px 边框、8px 圆角、`--elev-2` 阴影；顶部提示行固定“点击打开详情，编辑名称服务器”；下方纵向五项操作固定顺序“复制域名、打开网站、编辑名称服务器、注册局查询、勾选此域名/取消勾选此域名”，行高 36px，复用 `RowMenuActionItems` 图标+文字+禁用原因模板；仅在提示行与操作列表之间保留一条 1px 分组分隔线，操作行彼此之间不画分隔线，操作按钮四边边框为 0（不滥用分组线）。
  - 定位：`useAnchoredPopover` 的 `sidePlacement="right"` 先在触发元素右侧间隔 12px 弹出（左侧箭头指向触发元素）；右侧空间不足翻到左侧（右侧箭头）；两侧均不足回退到下方/上方并水平夹取视口；垂直居中对齐触发元素并夹取在顶栏下方至视口底部之间，限制 `maxHeight`，溢出仅内容区滚动；滚动/resize/`ANCHORED_POPOVER_REFRESH_EVENT`/尺寸变化时重定位。390/320 下实际回退到下方（或上方），气泡完整位于视口内。
  - 单操作按钮交互：鼠标悬停按钮不自动展开；点击在打开/关闭间切换（`detail=0` 的键盘激活聚焦首项）；键盘 `:focus-visible` 聚焦临时展开；`Enter`/`Space` 进入首项；`ArrowDown`/`ArrowUp` 打开并聚焦首/末项；已展开时 `Tab`/方向键进入首/末项；触屏点按临时展开；点外部、`Esc`、选择动作后关闭；不写入任何固定状态。
  - 键盘与关闭：域名或操作按钮气泡打开后，`Tab`/`ArrowDown`/`ArrowUp` 从触发布进入首/末项；气泡内 `ArrowRight`/`ArrowDown`/`ArrowLeft`/`ArrowUp` 循环跳过禁用项、`Home`/`End` 到首/末项、`Enter`/`Space` 激活（原生锚点 `Space` 触发点击）；`Esc`/`Tab` 关闭气泡并回焦触发元素（焦点在气泡/触发元素内时），选择动作后关闭、回焦触发元素且不因焦点恢复重新打开；点外部关闭不抢焦点；原生 `dialog[open]` 或焦点在其他 dialog 内时不错误关闭/重开。
  - 统一动作源：`DomainsPage.buildDomainActions(domain)` 生成 5 个动作（id `copy`/`website`/`edit`/`registry`/`select`，标签顺序固定）：复制调用 `copyDomain`（`copyText(domain.name)`，成功 Toast“已复制”+ 域名，失败 Toast“复制失败 / 请手动选择文本复制。”）；打开网站合法为 `href="https://<域名>/"` + `target="_blank"` + `rel="noopener noreferrer"`，非法为禁用项 + 原因；编辑名称服务器 `openDrawer(domain.id)`；注册局查询跳转 `/whois?domain=<encoded>`；选择切换 `toggleSelect` 并同步表头/批量条，文案随选择态更新“勾选此域名/取消勾选此域名”。右键菜单与气泡共用该动作数组与 `RowMenuActionItems` 行模板，右键菜单保留目标域名标题、指针坐标定位、滚动/resize 关闭与既有键盘/回焦；右键打开前关闭气泡，气泡与菜单互斥。
  - 卡片与既有入口：简洁/详细卡片头部保留三个直接图标（复制域名/打开网站/编辑）及各自 `aria-label`/`title`；详细卡片详情操作行保留“查看详情/复制域名/打开网站”；简洁卡片“更多字段与操作”底栏保留“复制域名/打开网站/查看详情”（复制保持面板打开，打开网站关闭面板并打开新标签，查看详情退出后打开抽屉）；详情抽屉标题栏在域名数据加载后常驻“打开网站”图标链接（默认名称服务器编辑态可用且不丢草稿），浏览/完成态底栏保留复制并显示“打开网站”；卡片视图不启用右键菜单但域名悬停/聚焦可打开同一右侧气泡。
  - 复制：`copyText` 优先异步 Clipboard API，不可用或拒绝时同步回退只读隐藏 textarea + `document.execCommand("copy")`，清理临时节点并恢复原焦点，最终返回布尔结果；仅成功提示“已复制”，失败提示“复制失败 / 请手动选择文本复制。”；不改写剪贴板之外的状态。`DomainsPage`、`DomainDrawer`、`AccountsPage` 共用该工具。
  - 作用域：动作只针对目标单行/单卡片域名；不改变选择集合、批量条、筛选、分页、导出范围或“导出已选”语义；域名悬停/气泡不写 URL；搜索规范化（SPEC-0054）的 `q`/条件原值与提示行为在本次走查中回归通过。
- 错误与恢复：
  - 非法域名：打开网站禁用并显示原因，不生成 `href`、不跳转、不报网络请求；气泡/菜单其它动作仍可用。
  - 复制失败：保留原界面，Toast 说明失败并提示手动复制；回退路径失败不等于成功，不显示成功 Toast。
  - 气泡定位失败或两侧空间不足：自动回退左侧或下方/上方并夹取视口，不阻断操作，不写入业务状态；无触发元素时隐藏箭头。
  - 浏览器/Electron 外链失败由宿主处理；应用内不得发生导航到外部站点；作业中无真实外部打开、无数据库写入。
- 质量目标：桌面 1280/1440 与窄屏 390/320 无页面横向溢出；表格满足项目表格交付验收清单（76px `<th>`/单元格宽度与默认/持久化一致、表头文案与列宽把手矩形重叠为 0、单元格子元素不越界、粘性列背景不透明）；气泡在桌面右侧/左侧与窄屏上下回退时完整位于视口内、不裁剪、无操作行边框/分隔线；浏览器控制台错误 0、页面异常 0、服务端无本次引入异常。
- 正确结果依据：
  - 2026-12-28 用户最终确认：域名悬停/聚焦时在**域名右侧**弹出纵向悬浮气泡（白底圆角、带箭头、提示行 + 图标文字五项操作），纯悬停临时展示不固定、不做横向带状；保留表格右侧单个「操作」按钮，鼠标悬停按钮不自动展开，点击/键盘/触屏临时展开；卡片头部保留三个直接图标；气泡内按钮不加多余边框/分隔线，不滥用分组；打开网站新标签打开、非法域名说明原因；复制在局域网 HTTP 可回退。
  - 现有共享表格协议 `docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`DESIGN.md`；现有 `AnchoredPopover` 锚定/关闭/重定位契约；现有 Electron `apps/desktop/src/main.ts` 对 http/https 新窗调用 `shell.openExternal`；现有 Toast 文案。

### 验收条件

- AC-01 [MUST]：Given 桌面与窄屏进入表格视图且有域名数据，When 检查某行操作列并交互，Then 操作列固定 76px 粘右，表头文案“操作”，`<th>`/单元格宽度与列宽协议一致（文案与列宽把手重叠 0、单元格子元素不越界、粘性列背景不透明）；每行仅一个 32px“⋯”操作按钮（`aria-label="操作 {域名}"`、`title="操作"`、`aria-haspopup="menu"`、`aria-expanded`/`aria-controls`），鼠标悬停按钮不展开；点击切换展开/关闭，键盘聚焦（`:focus-visible`）/Enter/Space/方向键或触屏点按可临时展开同一气泡；页面无横向溢出。
- AC-02 [MUST]：Given 表格行或卡片有域名，When 鼠标悬停或键盘聚焦域名（或点击操作按钮/触屏点按），Then 在域名右侧弹出 248px 白底圆角纵向气泡（`role="menu"`、`aria-label="{域名} 操作"`、`aria-describedby` 指向提示行），左侧箭头指向触发元素；提示行为“点击打开详情，编辑名称服务器”，下方固定顺序五项图标+文字操作，行高 36px，提示行与操作列表之间仅一条 1px 分组分隔线，操作行彼此之间无分隔线、按钮无边框；右侧空间足够为右侧定位，空间不足翻左，两侧均不足回退下方/上方并完整位于视口内（390/320 实测回退下方且页面无横向溢出）；纯临时展示：移出域名/气泡后关闭，移入气泡保持，单击域名关闭气泡并打开详情抽屉；`Esc`/点外部关闭（点外不抢焦点），原生 `dialog[open]` 打开时不弹出新气泡；目标行/卡片有高亮。
- AC-03 [MUST]：Given 气泡已打开且行/卡片有域名，When 分别触发五项动作，Then 复制域名写入 `domain.name` 原值、显示“已复制”Toast、关闭气泡并回焦触发元素且不重新打开；打开网站在合法域名时为原生锚点 `href="https://<域名>/"`、`target="_blank"`、`rel="noopener noreferrer"`，点击后新标签/系统浏览器打开且不打开详情抽屉；编辑名称服务器打开详情抽屉并进入名称服务器编辑态；注册局查询跳转 `/whois?domain=<域名>` 并预填；勾选/取消勾选同步行复选框与批量条并更新气泡标签；非法域名时打开网站为禁用项、显示原因“域名格式无效”且无 `href`；动作后气泡关闭并回焦触发元素。
- AC-04 [MUST]：Given 域名或操作按钮聚焦/展开气泡，When 使用键盘或右键，Then 键盘 `:focus-visible` 可聚焦按钮临时展开（悬停不自动展开），`Tab`/`ArrowDown`/`ArrowUp`/`Enter`/`Space` 可从触发展开并进入首项/末项；气泡内方向键循环跳过禁用项、`Home`/`End` 到首末项、`Enter`/`Space` 激活（锚点 `Space` 可点击）；`Esc`/`Tab` 关闭并回焦触发元素，焦点恢复不重开、不因点击域名或页面刷新而误开；在表格行右键时关闭气泡并打开菜单，菜单与气泡动作严格为同五项、同顺序、同外链属性与禁用原因；右键菜单键盘、滚动/resize/点外关闭、目标行高亮与定位不回退；气泡与菜单互斥。
- AC-05 [MUST]：Given 表格/卡片视图、简洁/详细卡片、详细卡片操作行、简洁卡片更多面板、详情抽屉（默认编辑态与浏览/完成态）以及 1280/1440/390/320 视口，When 查看并触发复制/打开网站及域名悬停/操作按钮，Then 卡片头部保留“复制域名/打开网站/编辑”三个直接图标；详细卡片操作行有“查看详情/复制域名/打开网站”；更多面板底栏三项动作与关闭/打开新标签行为正确；详情抽屉标题栏域名加载后常驻“打开网站”图标链接并可用于默认编辑态且不丢草稿，底栏浏览/完成态保留复制与打开网站；所有入口使用同一 `domainWebsiteUrl` 校验、非法原因与 `copyText` 反馈（涵盖 Clipboard API 成功、不可用/拒绝回退、两者均失败三种路径，临时节点清理）；320px 卡片三图标不溢出且页面无横向溢出；表格视图搜索规范化（`q` 保留原始 URL、按有效词匹配、搜索/条件 chips 与空态提示、仅看已选）回归通过。
- AC-06 [MUST]：Given 实现与文档完成，When 运行 `pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算）、改动文件 Biome，执行隔离实例浏览器走查，并在保持原运行模式的前提下让实际入口 `http://127.0.0.1:8765/` 加载最新构建，Then 自动化与构建通过、改动文件 0 error（若全仓 `pnpm check` 仍被既有未跟踪草稿阻塞则如实记录）；文档与索引同步且全仓无旧“三图标操作列/108px/操作行分隔线”当前事实；实际入口保持 `running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，health `webBuildId` 与 dist meta 一致、登录页 HTTP 200、密码输入存在、控制台错误 0、无 ≥400 响应、服务端无本次引入异常；未触碰既有未跟踪文件与真实数据；隔离实例已停止；验收前提交待用户确认后按仓库规范收口。

### 风险与恢复边界

- 影响面：域名列表表格/卡片、简洁卡片更多面板、行右键菜单、域名详情抽屉标题栏/底栏、账号页复制工具、共享锚定气泡外壳/定位 hook、共享菜单行模板与样式；不涉及服务端、数据库、权限、API 或部署。
- 风险等级：L1（纯前端呈现、浏览器导航与剪贴板动作；外链有严格协议校验；共享 `AnchoredPopover` 扩展保持默认对话/工具栏气泡行为不变）。
- 恢复边界：按文件回退即可恢复任务前行为；不写入持久化偏好或业务数据，无需迁移；不触碰真实数据库、账号配置或其他表格操作列宽度。

### 设计说明

见 [域名列表快捷操作与悬停气泡设计](../design/domain-quick-actions.md)（含参考实现与复用清单、机制图、气泡定位与交互、动作矩阵、安全边界、决策与失败回滚）。

### 任务

- T-01：共享外链/剪贴板工具、右侧气泡外壳扩展与表格单操作按钮
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：无
  - 范围：`apps/web/src/lib/domain-website.ts`、`apps/web/src/lib/clipboard.ts`、`apps/web/src/lib/icons.tsx`、`apps/web/src/components/DomainWebsiteLink.tsx`、`apps/web/src/components/DomainOpenButton.tsx`、`apps/web/src/components/AnchoredPopover.tsx`、`apps/web/src/components/useAnchoredPopover.ts`、`apps/web/src/components/table/RowActionBubble.tsx`、`apps/web/src/components/table/RowContextMenu.tsx`、`apps/web/src/components/DomainTable.tsx`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/styles.css` 与相关测试
  - 完成：合法/非法 URL 与复制回退单测通过；表格操作列为 76px 单“操作”按钮且悬停不展开；域名悬停/聚焦/操作按钮展开右侧 248px 纵向气泡（提示行 + 无分隔线/无边框的五项动作，右侧→左侧→上下回退）；键盘/触屏/右键互斥与关闭回焦符合契约；删除旧 tooltip/三图标操作列实现与中间文件
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、改动文件 Biome、隔离实例 Playwright 走查
  - 证据：E1（自动化）；E2（隔离浏览器）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：卡片/更多面板/详情抽屉统一动作与右键菜单同源
  - AC：AC-03、AC-04、AC-05
  - 依赖：T-01
  - 范围：`DomainTable.tsx` 卡片区、`DomainCardMorePanel.tsx`、`CardDetailPanel.tsx`、`RowContextMenu.tsx`、`DomainDrawer.tsx`、`DomainsPage.tsx`、`styles.css` 与相关测试
  - 完成：卡片头部保留三个直接图标；详细卡片操作行、简洁卡片更多面板、右键菜单、详情抽屉标题栏/底栏共用同一 `domainWebsiteUrl` 与 `copyText`；右键菜单与气泡共用 `buildDomainActions`（五项同序/同禁用原因），右键打开时关闭气泡且既有定位/键盘/回焦不回退；390/320 无横向溢出；搜索规范化回归通过
  - 验证：web 测试 + 隔离实例 Playwright 走查 1280/1440/390/320 + SPEC-0054 回归
  - 证据：E1（自动化）；E2（隔离浏览器）；E3（文档与交叉回归，见 T-03）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档同步、门禁与实际入口交付验证
  - AC：AC-06
  - 依赖：T-01、T-02
  - 范围：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/domain-row-context-menu.md`、`docs/design/anchored-popover-panels.md`、`docs/design/domain-quick-actions.md`、`README.md`、`docs/specs/README.md`、本 spec 与 SPEC-0054 证据；构建与运行复核
  - 完成：文档与实现一致，全仓当前事实不含“三图标操作列/108px/操作行分隔线与按钮边框”；全量门禁通过或如实记录既有阻塞；实际入口保模式加载最新构建并核对状态/health/登录页/控制台/日志；隔离实例停止；未触碰既有未跟踪文件与真实数据
  - 验证：`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm check`、改动文件 Biome、`node scripts/ops.mjs status --json`、实际入口登录页探针与日志核对、隔离实例 8799 走查
  - 证据：E1：`pnpm typecheck` 退出码 0；`pnpm test` 退出码 0（shared 14 文件/83 项、server 72 文件/523 通过 + 2 skipped、desktop 5 文件/21 项、web 45 文件/218 项、ops 30、windows 5、electron 6）；`pnpm build` 退出码 0，首屏预算通过（`assets/index-45Vb_MkD.js` 373.69 kB minified / 114.95 kB gzip，CSS `assets/index-CcpIBCtY.css`）；改动文件 Biome 0 error；`pnpm check` 退出码 1 仅因既有未修改未跟踪草稿 `prototype/filter-popover-draft.html` 的 8 条 Biome error（7 条 `useValidAnchor` + 1 条 `useAriaPropsSupportedByRole`；typecheck 与全量 test 在 check 与独立运行均通过），日志 `pnpm-typecheck.log`/`pnpm-test.log`/`pnpm-build.log`/`pnpm-check.log`；E2：隔离实例（8799，独立数据库副本，含 `DD_AUTH_MODE=off`）Playwright 最终 108/108 检查通过、console/page/server errors 均为 0（`verify-hover-bubble.py`、`results.json`、`web-build.log`）：覆盖 1280/1440 域名悬停与操作按钮气泡（右侧/左侧/箭头/hint/五项同序/外链属性/提示行下方仅一条分组分隔线且操作行无边框/白底圆角阴影/宽 248 高 229/目标行高亮/不裁剪）、移出关闭/移入保持/复制与 Toast/打开网站新标签/编辑抽屉/注册局查询/勾选与取消勾选/标签更新、Esc/点外/回焦不重开、键盘 Tab/方向键/Home/End/Enter、操作按钮悬停不展开与点击/Enter/方向键展开、右键菜单互斥与五项同源、域名点击仍开抽屉、搜索规范化回归、卡片头部三图标与卡片悬停气泡/复制、详情抽屉（悬停气泡编辑入口与域名点击打开）、390（卡片+表格）与 320（卡片+表格）气泡回退下方且完整可见、无页面横向溢出、触屏点按/触摸气泡保持/点外关闭、非法域名禁用理由；详细卡片操作行、简洁卡片更多面板与详情抽屉标题栏/底栏“打开网站”由自动化 SSR 断言与前序隔离实例走查（`C:\Users\Administrator\AppData\Local\Temp\opencode\domain-quick-search-evidence\results.json` 52/52，对应组件文件此后未再修改）覆盖；关键截图已实际查看：`desktop-1280-domain-hover-bubble.png`、`desktop-1280-action-button-bubble.png`、`desktop-1280-card-hover-bubble.png`、`desktop-1280-hover-bubble-invalid.png`、`desktop-1280-context-menu.png`、`desktop-1280-domains.png`、`desktop-1440-domain-hover-bubble.png`、`desktop-1440-action-button-bubble.png`、`narrow-390-table-hover-bubble.png`、`narrow-320-card-hover-bubble.png`（证据目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\domain-hover-bubble-evidence`）；隔离实例 PID 50568 已停止，8799 不可达；E3：文档已同步为最终右侧纵向气泡 + 单操作按钮 + 提示行下一条分组分隔线/操作行无边框方案，最终一轮 `rg` 检查全仓当前文档无旧“三图标操作列/108px/RowActionMenu/ui-tooltip”当前事实（历史基线/对比说明除外），并记录“仅提示行下一条分组分隔线、操作行无边框”的最终口径；未触碰既有未跟踪 `docs/references/`、`prototype/filter-popover-draft.html` 与真实数据；E4：实际入口 `http://127.0.0.1:8765/` 以原模式（`lan`/`0.0.0.0`/`8765`/`password`）通过隐藏启动器重启加载最新构建（server PID 38200、launcher PID 40988，`MainWindowHandle=0`；日志 `data/server-live-20261228-quick-actions-final.*.log`）：`node scripts/ops.mjs status --json` 为 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，health `webBuildId=my6whnqg-0aye05ku` 与 dist meta 及实际入口 meta 三处一致；实际入口登录页 HTTP 200、密码输入 1、引用 `/assets/index-45Vb_MkD.js` 与 `/assets/index-CcpIBCtY.css`，CSS 含 `.row-action-bubble-hint` 且不含旧操作行分隔线规则，浏览器控制台错误 0、页面异常 0、≥400 响应 0（`prod-entry-check-final.json`、`prod-8765-login-final.png`）；服务端日志仅正常 200 请求与 ops 启停提示，无本次引入异常；完整交互在独立数据库副本走查，未改写真实数据。待用户验收后提交。
  - 状态：VERIFIED
  - 下一步：用户验收后提交并同步推送
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户最终确认单「操作」按钮 + 共享表格协议 | `DomainTable.tsx`、`DomainOpenButton.tsx`、`styles.css`、`domain-card-table.test.ts` | SSR/单测 + 隔离浏览器量测 1280/1440/390/320 | E1/E2 | PASS |
| AC-02 | 用户最终确认右侧纵向悬停气泡、不固定、不做横向带状、不加多余分隔线/边框 | `RowActionBubble.tsx`、`AnchoredPopover.tsx`、`useAnchoredPopover.ts`、`DomainOpenButton.tsx`、`DomainTable.tsx`、`styles.css` | 隔离浏览器右侧/左侧/上下回退、悬停/移出/移入/关闭与截图查看 | E2 | PASS |
| AC-03 | 统一动作矩阵、外链安全与共享剪贴板 | `DomainsPage.tsx`、`RowContextMenu.tsx`、`RowActionBubble.tsx`、`DomainWebsiteLink.tsx`、`domain-website.ts`、`clipboard.ts` | 单测 + 隔离浏览器逐项动作与非法域名 | E1/E2 | PASS |
| AC-04 | 共享 `RowContextMenu` 键盘/定位契约 + 气泡互斥 | `DomainTable.tsx`、`RowActionBubble.tsx`、`RowContextMenu.tsx`、`DomainsPage.tsx` | 隔离浏览器键盘/触屏/右键/互斥走查 | E2 | PASS |
| AC-05 | 卡片/面板/抽屉既有契约与 SPEC-0054 回归 | `DomainTable.tsx`、`DomainCardMorePanel.tsx`、`CardDetailPanel.tsx`、`DomainDrawer.tsx`、`clipboard.ts`、`domain-website.ts`、`styles.css` | SSR/单测 + 浏览器 1280/1440/390/320 + 搜索规范化检查 | E1/E2 | PASS |
| AC-06 | 项目交付门禁与常驻服务规则 | 上述文件与文档 | typecheck/test/build/改动文件 Biome/`pnpm check` 对照/实际入口状态、登录页与日志核对 | E1/E3/E4 | PASS |

### 规格变更记录

- 2026-12-28：新建并记录用户确认的方案（新标签打开网站、行操作列三图标）；用户指示继续，状态更新为 Accepted。
- 2026-12-28（方案修订）：按用户多轮反馈将行内三图标调整为共享 76px 单“操作”按钮，将提示改为域名右侧弹出的纵向气泡（提示行 + 五项图标文字操作，纯悬停临时展示、不固定、不做横向带状）；卡片头部保留三图标，气泡与右键菜单共用同一五项动作与禁用原因。
- 2026-12-28（视觉收敛）：按用户反馈仅保留提示行与操作列表之间的一条 1px 分组分隔线，移除操作行彼此之间的分隔线与操作按钮边框；气泡不滥用分组线；更新走查脚本与截图并重验 108/108。
- 2026-12-28（实现）：完成共享外链/剪贴板、右侧气泡与锚定外壳扩展、单操作按钮、统一 `buildDomainActions`/`RowMenuActionItems`、卡片/菜单/面板/抽屉入口与文档；完成自动化、108 项隔离走查与实际入口加载验证；状态更新为 Implemented，待用户验收后提交。
