# 域名列表行右键上下文菜单设计

- 状态：Accepted（2026-12-20 用户确认原型并授权实现；2026-12-28 按 SPEC-0053 增补“打开网站”并与右侧纵向操作气泡统一五项动作，待用户验收）
- 日期：2026-12-20
- 关联：[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、[域名列表快捷操作与悬停气泡设计](domain-quick-actions.md)、[SPEC-0053](../specs/0053-domain-quick-actions.md)、原型 [context-menu.html](../../prototype/context-menu.html)
- 2026-12-28 增补：按 [SPEC-0053](../specs/0053-domain-quick-actions.md) 与 [域名列表快捷操作与悬停气泡设计](domain-quick-actions.md)，菜单与域名悬停/操作按钮右侧气泡共用 `buildDomainActions` 与 `RowMenuActionItems` 五项动作（固定顺序：复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名）；“打开网站”为原生锚点（`href`/`target="_blank"`/`rel="noopener noreferrer"`），非法域名统一禁用原因“域名格式无效”；菜单仍保留目标域名标题、指针定位、滚动/resize 关闭与既有键盘规则；右键打开时关闭当前操作气泡。下方 2026-12-20 验收记录对应当时四项基线。
- 参考实现：`apps/web/src/components/DomainTable.tsx` 的桌面行结构与 `.is-active` / `.is-selected` 样式、`apps/web/src/pages/DomainsPage.tsx` 的行操作与批量条动作、`apps/web/src/components/table/` 共享原语；视觉与交互参照 `prototype/context-menu.html`。
- 复用原语：`Icon`、`ToastProvider`、`useNavigate`、`copyDomain`、`openDrawer`、`toggleSelect` 与现有 `DESIGN.md` 令牌。
- 与参考实现的差异：仅在域名表格视图行启用右键菜单（默认桌面 >800px；窄屏也可主动切换到表格视图）；卡片视图保留显式卡片动作（域名头部“复制域名/打开网站/编辑”直接图标、详细卡片操作行、简洁卡片更多面板、查看详情）与批量条；菜单项全部复用既有能力，不新增仅右键可见的动作或后端接口。

## 目标与范围

- 域名表格视图（默认桌面 >800px；窄屏可主动切换为表格视图）支持在数据行上右键打开上下文菜单，为单条域名操作提供快捷入口；卡片视图不启用。
- 菜单动作（固定顺序，与域名悬停/操作按钮右侧气泡同源）：复制域名、打开网站（外链锚点新标签打开 `https://<name>/`）、编辑名称服务器（打开原详情抽屉并进入名称服务器编辑态）、注册局查询（跳转 `/whois?domain=<name>` 并预填单域名查询）、勾选此域名 / 取消勾选此域名。
- 单个域名的名称服务器变更仍在详情抽屉内编辑；右键菜单不提供“变更名称服务器”或批量变更弹窗入口，避免把批量/写操作入口放错层级。
- 不新增数据库字段、服务端接口、路由或持久化偏好；不改变列宽、列顺序、显隐、导出、批量条与卡片视图行为。

## 机制与交互

```mermaid
sequenceDiagram
  actor U as 用户
  participant T as 域名表行
  participant M as RowContextMenu
  participant P as DomainsPage buildDomainActions
  U->>T: 右键行 / 聚焦行内控件后 Shift+F10 或 ContextMenu
  T->>T: 关闭当前操作气泡；忽略输入框、链接、表单控件与选中文本
  T->>M: 传入目标域名、指针坐标、焦点模式和五项动作
  M->>M: 视口内翻转/夹取定位，焦点进入菜单
  U->>M: ↑↓/Home/End 移动，Enter/Space 执行，Esc 关闭
  M->>P: 调用同源动作（复制域名、打开网站、编辑名称服务器、注册局查询、勾选切换）
  M-->>T: 关闭并回焦原控件或行内焦点元素
```

- 菜单容器使用 `role="menu"` 与 `aria-label="{域名} 操作"`；菜单项使用原生 `button role="menuitem"`，外链项为原生 `a role="menuitem"`（`target="_blank"`、`rel="noopener noreferrer"`）；分组使用 `role="separator"`；禁用项保留 `disabled`、`title` 与可见原因标签（“打开网站”非法时为“域名格式无效”）。与域名悬停/操作按钮右侧气泡共用 `RowMenuActionItems` 行模板与 `.row-context-menu-item` 图标/文案/禁用原因样式。
- 键盘：不增加表格行的 Tab 停靠点；监听行内冒泡的 `keydown`，在聚焦行内控件时按 `ContextMenu` 或 `Shift+F10` 打开菜单。菜单内支持 `↑/↓/Home/End` 循环启用项、`Enter/Space` 执行、`Esc` 关闭并回焦原控件、`Tab` 关闭并回焦。
- 关闭：点击菜单外部、页面或表格滚动、窗口 `resize` 时关闭；点击菜单项先关闭再执行动作。
- 定位：固定的 portal 菜单按指针坐标定位，右侧/下方空间不足时向指针左侧/上方翻转并夹取在视口内；打开/关闭不改变行高、列宽、滚动位置或勾选。
- 视觉（2026-12-30 按 SPEC-0061 改为共享经典毛玻璃）：248px 菜单挂共享 `.glass-panel` 预设，与批量浮条共用唯一毛玻璃定义（`styles.css` 集中管理的 Glassmorphism 配方（透明底 + 58%→36%→24% 主题表面渐变 + 顶部/底部高光 + `blur(16px) saturate(160%)` + 1px 白色亮边 + 双层柔影）、8px 圆角，不按菜单分档）；`.row-context-menu` 自身不声明玻璃背景/边框/阴影/模糊；无 `backdrop-filter`/减少透明/高对比由预设类统一回退不透明实色；可读性最终解释权归用户，agent 仅初步检查并记录风险；详见 [二级菜单与锚定浮层毛玻璃材质设计](glass-secondary-popups.md) 与 [SPEC-0061](../specs/0061-secondary-popup-glass.md)。其余：顶部显示当前目标域名（等宽字体），菜单项 36px 高、16px 图标、悬停/聚焦 `--c-surface-2`、按压 `--c-surface-3`；目标行使用 `--c-primary-soft` 背景与 3px 左侧主色内阴影；`prefers-reduced-motion` 下关闭动效。

## 动作与既有能力对应

| 菜单项 | 既有能力 | 说明 |
|---|---|---|
| 复制域名 | `DomainsPage.copyDomain` + 共享 `copyText`（含非安全上下文回退） | 复用既有无障碍复制与 toast；与气泡共用 `buildDomainActions` |
| 打开网站 | `domainWebsiteUrl` + 原生外链锚点（2026-12-28 增补） | 新标签/Electron 系统浏览器打开 `https://<name>/`；非法域名禁用并显示“域名格式无效” |
| 编辑名称服务器 | `DomainsPage.openDrawer` | 打开原详情抽屉并进入名称服务器编辑态；单个域名的名称服务器在抽屉内编辑 |
| 注册局查询 | 跳转 `/whois?domain=<name>`（与详情抽屉“在工具页打开”一致） | 预填单域名查询 |
| 勾选此域名 / 取消勾选此域名 | `DomainsPage.toggleSelect` | 与表头复选框、批量条保持同步 |

## 实现分层

- `apps/web/src/lib/context-menu.ts`：纯函数 `positionContextMenu`，处理视口翻转、夹取与最小边距，并附单元测试。
- `apps/web/src/components/table/RowContextMenu.tsx`：共享 portal 菜单组件，负责定位、焦点、键盘、外部点击/滚动/resize 关闭与可访问角色；导出 `RowMenuActionItems` 行模板供菜单与右侧操作气泡 `RowActionBubble` 共用。
- `apps/web/src/components/DomainTable.tsx`：表格视图行绑定 `onContextMenu` / `onKeyDown`，维护当前目标行高亮并渲染菜单；右键打开或行内右键命中前关闭当前操作气泡；卡片视图不启用右键菜单。
- `apps/web/src/pages/DomainsPage.tsx`：`buildDomainActions` 统一构造与气泡共用的五项动作（复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名），复用现有动作回调与外链校验。
- `apps/web/src/styles.css`：共享 `.row-context-menu*` 浮层、`.row-action-bubble*` 气泡与 `.is-context-target` / `.is-bubble-target` 目标高亮样式，复用设计令牌。
- 文档：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`README.md` 索引、[域名列表快捷操作与悬停气泡设计](domain-quick-actions.md)、[SPEC-0053](../specs/0053-domain-quick-actions.md) 与本文。

## 验收条件

- AC-01：桌面表格行右键打开该行菜单，菜单顶部显示当前域名，目标行高亮；菜单仅含固定顺序五项动作“复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名”（非法域名时“打开网站”禁用并显示原因“域名格式无效”），不出现“变更名称服务器”、批量变更弹窗入口或其他行动作；右键打开时关闭当前域名操作气泡。
- AC-02：在行内输入框、链接、表单控件或已有选中文本上右键时，不拦截浏览器原生菜单。
- AC-03：菜单“编辑名称服务器”打开原详情抽屉并进入名称服务器编辑态；菜单不提供名称服务器向导入口。
- AC-04：键盘聚焦行内控件后 `Shift+F10`/`ContextMenu` 可打开菜单，`↑/↓/Home/End` 移动、`Enter/Space` 执行、`Esc` 关闭并回焦原控件；点击外部/滚动/resize 关闭。
- AC-05：菜单在四边翻转并限制在视口内；打开/关闭不改变行高、列宽、滚动位置与勾选。
- AC-06：既有行点击、编辑按钮、勾选框、列宽/列顺序/显隐、导出、批量条、注册局查询预填与卡片视图显式动作不回退。
- AC-07：菜单与域名右侧操作气泡的动作集合、顺序、外链属性与禁用原因一致（`buildDomainActions` / `RowMenuActionItems`），气泡与右键菜单互斥（详见 [SPEC-0053](../specs/0053-domain-quick-actions.md)）。
- AC-08：`pnpm typecheck`、`pnpm test`、`pnpm build` 通过（若全仓 `pnpm check` 被既有未跟踪草稿阻塞则如实记录）；实际入口 8765 加载最新构建且用户验收通过。

## 验证结果

> 2026-12-20 基线记录（对应当时四项动作“编辑 / 注册局查询 / 复制域名 / 勾选此域名”）：自动化 `pnpm check` 通过（shared 32、server 373 通过/2 跳过、desktop 21、web 53 包含 `context-menu.test.ts` 6 项、ops 30、windows 5、electron 6；Biome 0 error / 既有 warning）；`pnpm build` 通过（`assets/index-BhUgaf1n.js` 361.23 kB minified / 111.76 kB gzip）。临时回环免密实例走查通过：右键打开菜单显示目标域名与行高亮、输入框/checkbox/选中文本保留原生菜单、`Shift+F10`/`ArrowDown`/`Enter`/`Escape` 键盘路径与回焦、右下角翻转夹取、外部点击/滚动关闭、打开编辑/注册局查询/复制/勾选同步、行高/列宽/滚动位置无额外变化；控制台 0 错误。该记录不再代表当前五项动作，当前行为以 SPEC-0053 与下方增量记录为准。

- 2026-12-28 增量验证（[SPEC-0053](../specs/0053-domain-quick-actions.md)）：隔离实例 Playwright 最终 108/108 检查通过（`C:\Users\Administrator\AppData\Local\Temp\opencode\domain-hover-bubble-evidence\results.json`，consoleErrors/pageErrors/serverErrors 均为 0），其中域名表右键菜单验证：右键时关闭已打开的悬停气泡；菜单与气泡动作严格为“复制域名 / 打开网站 / 编辑名称服务器 / 注册局查询 / 勾选此域名”，顺序、图标、原生外链属性（`href="https://abrasiveandmotionus.com/"`、`target="_blank"`、`rel="noopener noreferrer"`）与禁用原因同源；菜单保留顶部目标域名标题；`desktop-1280-context-menu.png` 已实际查看。既有复制/注册局查询/编辑/勾选与键盘规则在隔离走查和自动化中回归通过。
- 2026-12-28 文档与实际入口：右键菜单设计、DESIGN、前端表格规范、表格组件 README 与 README 索引已同步为最终五项动作；全量自动化与构建结果、实际入口 8765 的保模式加载验证记录见 [SPEC-0053](../specs/0053-domain-quick-actions.md) 任务 T-03；待用户验收后提交。
