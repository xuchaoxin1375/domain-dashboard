# 域名列表行右键上下文菜单设计

- 状态：Accepted（2026-12-20 用户确认原型并授权实现；按用户反馈收敛为单条编辑/查看等动作，待重新验收）
- 日期：2026-12-20
- 关联：[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)、原型 [context-menu.html](../../prototype/context-menu.html)
- 参考实现：`apps/web/src/components/DomainTable.tsx` 的桌面行结构与 `.is-active` / `.is-selected` 样式、`apps/web/src/pages/DomainsPage.tsx` 的行操作与批量条动作、`apps/web/src/components/table/` 共享原语；视觉与交互参照 `prototype/context-menu.html`。
- 复用原语：`Icon`、`ToastProvider`、`useNavigate`、`copyDomain`、`openDrawer`、`toggleSelect` 与现有 `DESIGN.md` 令牌。
- 与参考实现的差异：仅在桌面域名表行启用右键菜单；移动端卡片保留现有显式“查看详情 / 复制域名”按钮与批量条；菜单项全部复用既有能力，不新增仅右键可见的动作或后端接口。

## 目标与范围

- 桌面端域名表（容器宽度大于 800px）支持在数据行上右键打开上下文菜单，为单条域名操作提供快捷入口。
- 菜单动作：编辑（只读账号显示“查看详情”，均打开原详情抽屉）、注册局查询（跳转 `/whois?domain=<name>` 并预填单域名查询）、复制域名、勾选或取消勾选此域名。
- 单个域名的名称服务器变更仍在详情抽屉内编辑；右键菜单不提供“变更名称服务器”或批量向导入口，避免把批量/写操作入口放错层级。
- 不新增数据库字段、服务端接口、路由或持久化偏好；不改变列宽、列顺序、显隐、导出、批量条与移动端卡片行为。

## 机制与交互

```mermaid
sequenceDiagram
  actor U as 用户
  participant T as 域名表行
  participant M as RowContextMenu
  participant P as DomainsPage 既有动作
  U->>T: 右键行 / 聚焦行内控件后 Shift+F10 或 ContextMenu
  T->>T: 忽略输入框、链接、表单控件与选中文本
  T->>M: 传入目标域名、指针坐标、焦点模式和菜单项
  M->>M: 视口内翻转/夹取定位，焦点进入菜单
  U->>M: ↑↓/Home/End 移动，Enter/Space 执行，Esc 关闭
  M->>P: 调用既有回调（编辑/查看详情、注册局查询、复制、勾选）
  M-->>T: 关闭并回焦原控件或行内焦点元素
```

- 菜单容器使用 `role="menu"` 与 `aria-label="{域名} 操作"`；菜单项使用原生 `button role="menuitem"`；分组使用 `role="separator"`；禁用项保留 `disabled`、`title` 与可见原因标签。
- 键盘：不增加表格行的 Tab 停靠点；监听行内冒泡的 `keydown`，在聚焦行内控件时按 `ContextMenu` 或 `Shift+F10` 打开菜单。菜单内支持 `↑/↓/Home/End` 循环启用项、`Enter/Space` 执行、`Esc` 关闭并回焦原控件、`Tab` 关闭并回焦。
- 关闭：点击菜单外部、页面或表格滚动、窗口 `resize` 时关闭；点击菜单项先关闭再执行动作。
- 定位：固定的 portal 菜单按指针坐标定位，右侧/下方空间不足时向指针左侧/上方翻转并夹取在视口内；打开/关闭不改变行高、列宽、滚动位置或勾选。
- 视觉：248px 白底菜单、1px 边框、8px 圆角、`--elev-3` 阴影；顶部显示当前目标域名（等宽字体），菜单项 36px 高、16px 图标、悬停/聚焦 `--c-surface-2`、按压 `--c-surface-3`；目标行使用 `--c-primary-soft` 背景与 3px 左侧主色内阴影；`prefers-reduced-motion` 下关闭动效。

## 动作与既有能力对应

| 菜单项 | 既有能力 | 说明 |
|---|---|---|
| 编辑 / 查看详情 | `DomainsPage.openDrawer` | 可写账号显示“编辑”，只读账号显示“查看详情”；均打开原详情抽屉，单个域名的名称服务器在抽屉内编辑 |
| 注册局查询 | 跳转 `/whois?domain=<name>`（与详情抽屉“在工具页打开”一致） | 预填单域名查询 |
| 复制域名 | `DomainsPage.copyDomain` | 复用既有无障碍复制与 toast |
| 勾选此域名 / 取消勾选此域名 | `DomainsPage.toggleSelect` | 与表头复选框、批量条保持同步 |

## 实现分层

- `apps/web/src/lib/context-menu.ts`：纯函数 `positionContextMenu`，处理视口翻转、夹取与最小边距，并附单元测试。
- `apps/web/src/components/table/RowContextMenu.tsx`：共享 portal 菜单组件，负责定位、焦点、键盘、外部点击/滚动/resize 关闭与可访问角色。
- `apps/web/src/components/DomainTable.tsx`：桌面行绑定 `onContextMenu` / `onKeyDown`，维护当前目标行高亮并渲染菜单；移动端卡片不启用。
- `apps/web/src/pages/DomainsPage.tsx`：构造域名菜单项并复用现有动作回调（只包含编辑/查看详情、注册局查询、复制域名、勾选或取消勾选）。
- `apps/web/src/styles.css`：共享 `.row-context-menu*` 浮层与 `.is-context-target` 行高亮样式，复用设计令牌。
- 文档：`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`README.md` 索引与本文；UI-only 交互改动按 Spec 规范裁剪，不新建 spec，验收条件如下。

## 验收条件

- AC-01：桌面表格行右键打开该行菜单，菜单顶部显示当前域名，目标行高亮；菜单仅含编辑/查看详情、注册局查询、复制域名、勾选或取消勾选，不出现“变更名称服务器”、批量向导入口或其他行动作。
- AC-02：在行内输入框、链接、表单控件或已有选中文本上右键时，不拦截浏览器原生菜单。
- AC-03：可写账号菜单首项为“编辑”，只读账号首项为“查看详情”，均打开原详情抽屉；菜单不提供名称服务器向导入口。
- AC-04：键盘聚焦行内控件后 `Shift+F10`/`ContextMenu` 可打开菜单，`↑/↓/Home/End` 移动、`Enter/Space` 执行、`Esc` 关闭并回焦原控件；点击外部/滚动/resize 关闭。
- AC-05：菜单在四边翻转并限制在视口内；打开/关闭不改变行高、列宽、滚动位置与勾选。
- AC-06：既有行点击、编辑按钮、勾选框、列宽/列顺序/显隐、导出、批量条、注册局查询预填与移动端卡片行为不变。
- AC-07：`pnpm check`、`pnpm build` 通过；实际入口 8765 走查与用户验收通过。

## 验证结果

- 自动化：`pnpm check` 通过（shared 32、server 373 通过/2 跳过、desktop 21、web 53 包含新增 `context-menu.test.ts` 6 项、ops 30、windows 5、electron 6；Biome 0 error / 既有 warning）；`pnpm build` 通过（首屏预算 `assets/index-BhUgaf1n.js` 361.23 kB minified / 111.76 kB gzip）。
- 临时回环免密实例（当前构建 + 数据库副本）实际浏览器走查：
  - AC-01：桌面域名表右键 `accessoireheritagemeta.com` 行打开 `role="menu"` 菜单，`aria-label="accessoireheritagemeta.com 操作"`，顶部显示目标域名，目标行获得 `.is-context-target` 高亮；最终菜单项严格为“编辑 / 注册局查询 / 复制域名 / 勾选此域名”，无分隔线、无“变更名称服务器”或批量向导入口；右键后行高保持 44px、各 `<th>` 宽度与滚动位置不变，菜单在 1700 视口内完整可见。
  - AC-02：对搜索框、行内 checkbox、选中文本派发 `contextmenu` 均未调用 `preventDefault`，保留浏览器原生菜单；对行数据单元格右键被接管。
  - AC-03：在临时数据库副本将 `Yu004` 账号改为只读后：可写行首项为“编辑”，只读行（`accessorielettro.com`）首项为“查看详情”，均无禁用项；点击“编辑”打开原详情抽屉并更新 URL `?domain=<id>`；菜单无名称服务器向导入口。
  - AC-04：聚焦域名按钮后按 `Shift+F10` 打开菜单并聚焦首项，`ArrowDown` 移动到目标项并 `Enter` 执行，勾选同步到批量条，菜单关闭且焦点回到原域名按钮；`Escape` 关闭并移除行高亮（键盘逻辑与组件在同构建前一轮已走查，菜单项收敛后复验首项与执行路径）。
  - AC-05：在视口右下角派发右键后菜单定位自动向指针左上翻转，`withinViewport: true`；点击外部、滚动表格后菜单关闭且目标行高亮移除；打开/关闭前后行高、列宽与滚动位置无额外变化。
  - AC-06：实测“编辑”打开原详情抽屉并更新 URL；`注册局查询` 跳转 `/whois?domain=accessoireheritagemeta.com` 并预填“单域名查询”；复制域名显示既有 toast“已复制”；勾选同步批量条；既有行点击/编辑按钮/表格布局/列宽偏好未改动。
  - 浏览器控制台 0 错误；临时服务 `stderr` 0 错误（仅 `DD_AUTH_MODE=off` 预期提示），临时实例、数据库副本与临时原型预览服务已清理。
- 实际入口 `http://127.0.0.1:8765/` 已重启加载最新构建（`buildChanged: false`，`DomainsPage` 资源 `DomainsPage-Cjzbn8Xw.js` 包含 `row-context-menu`；当前为局域网密码模式，待用户登录后在页面验收）。
