# 域名列表快捷操作、域名悬停气泡与复制/打开网站设计

- 状态：Accepted（2026-12-28 用户确认“新标签打开网站、行操作列保留单个「操作」按钮、悬停/聚焦域名弹出右侧纵向气泡”方案；实现与验证完成，待用户验收）
- 日期：2026-12-28
- 关联：[SPEC-0053](../specs/0053-domain-quick-actions.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[锚定气泡面板与可复用三段式设计](anchored-popover-panels.md)、[域名列表行右键上下文菜单设计](domain-row-context-menu.md)、[域名卡片显示模式设计](domain-card-display-mode.md)、[Electron Windows 桌面应用设计](electron-desktop.md)

## 目标与用户结果

- 在域名列表的表格行与卡片中集中提供单域名快捷动作：复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名；复制在局域网 HTTP 等非安全上下文下仍可用，访问网站入口安全且可预测。
- 鼠标悬停或键盘聚焦域名文字时，在域名右侧弹出经典毛玻璃圆角、带箭头的纵向气泡（材质见 SPEC-0061）：顶部提示“点击打开详情，编辑名称服务器”，下方为带图标与文字的五项操作列表。气泡为纯悬停临时展示，离开或失焦即收起，不保留固定展开态；单击域名仍打开域名详情抽屉（默认名称服务器编辑态）。
- 表格操作列恢复共享默认 76px，表头显示“操作”，每行仅保留一个“⋯”操作按钮；鼠标悬停按钮不自动展开，点击、键盘聚焦/Enter/Space、方向键或触屏点按可临时展开同一气泡，作为触屏与不悬停场景的入口。卡片头部保留原“复制域名、打开网站、编辑”三个直接图标。
- 表格行右键菜单与悬停气泡共用同一动作构造器、顺序、文案与禁用原因；详细卡片操作行、简洁卡片“更多字段与操作”面板与详情抽屉标题栏/底栏继续提供既有复制/打开网站入口。
- 不新增后端接口、数据库字段、权限、配置项或部署改动；不改变域名/行点击打开详情、选择/筛选/批量/导出范围、列宽/列顺序偏好或其他表格的操作列宽度。

## 参考实现与复用清单

| 项目 | 参考实现 / 复用原语 | 用途与差异 |
| --- | --- | --- |
| 表格与单元格协议 | `apps/web/src/components/DomainTable.tsx` 的 `.data-table`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`tableMinWidth`、`.col-check`、`.col-actions`、`.domain-open`/`.domain-name`、`.icon-btn`、`.is-context-target` | 操作列沿用共享 `.col-actions` 76px，不再局部扩为 108px；表头直接显示可见“操作”，单元格内是单个 32px“⋯”图标按钮；不新增近似表格或私有列宽规则 |
| 统一动作源 | `apps/web/src/pages/DomainsPage.tsx` 的 `buildDomainActions`（`DomainListItem → RowContextMenuEntry[]`） | 右键菜单与悬停气泡共用同一组五项动作：复制域名、打开网站、编辑名称服务器、注册局查询、勾选/取消勾选此域名；非法主机统一输出禁用原因“域名格式无效” |
| 多动作菜单行 | `apps/web/src/components/table/RowContextMenu.tsx` 的 `RowMenuActionItems`、`.row-context-menu-item`/`-icon`/`-label`/`-hint`/`-sep`、`.row-context-menu-header` 样式 | 气泡复用同一行模板（图标 + 文案 + 禁用原因、原生外链锚点、`role="menuitem"`）；差异是气泡顶部显示操作提示行，右键菜单顶部仍显示目标域名 |
| 右侧纵向气泡外壳 | `apps/web/src/components/table/RowActionBubble.tsx`、`apps/web/src/components/AnchoredPopover.tsx`、`apps/web/src/components/useAnchoredPopover.ts`、`.popover-panel`/`.popover-arrow` | 在共享锚定外壳上增加可选 `role="menu"`、`ariaDescribedBy` 与 `sidePlacement="right"`：优先在触发元素右侧弹出，左侧箭头指向触发元素；右侧不足自动翻到左侧（右侧箭头），两侧都不足则改为下方/上方弹出；portal 到 `body` 使用视口坐标，复用既有滚动/resize/推开抽屉边界重定位与点外/Esc 关闭 |
| 域名触发按钮 | `apps/web/src/components/DomainOpenButton.tsx` | 表格与卡片共用域名按钮标记与排版；交互状态由 `DomainTable` 统一协调，不再保留独立文字 tooltip |
| 卡片模板与动作 | `apps/web/src/components/DomainCardMorePanel.tsx`、`apps/web/src/components/table/CardDetailPanel.tsx`、`.data-card*` 模板 | 卡片头部继续保留三个直接图标（复制域名/打开网站/编辑）；详细卡片操作行保留“查看详情/复制域名/打开网站”；简洁卡片更多面板底栏保留“复制域名/打开网站/查看详情”；悬停卡片域名同样打开右侧气泡并以 `.is-bubble-target` 标出目标卡片 |
| 外链、剪贴板与图标 | `apps/web/src/components/DomainWebsiteLink.tsx`、`apps/web/src/lib/domain-website.ts`、`apps/web/src/lib/clipboard.ts`、`apps/web/src/lib/icons.tsx`（`externalLink`、`ellipsis`）、`ToastProvider` | 复用固定 HTTPS `https://<域名>/`、`target="_blank"`、`rel="noopener noreferrer"`；复制复用 Clipboard API 优先与 `execCommand("copy")` 回退；沿用既有 Toast 文案 |
| 抽屉与右键菜单 | `apps/web/src/components/DomainDrawer.tsx`、`apps/web/src/components/table/RowContextMenu.tsx` | 详情抽屉标题栏“打开网站”图标与底栏浏览/完成态动作不变；右键菜单保留指针定位、滚动/resize 关闭与图标+文字纵向菜单，仅同步动作顺序/文案并把禁用原因统一为“域名格式无效” |

## 机制与交互

```mermaid
sequenceDiagram
  actor U as 用户
  participant T as 域名触发区
  participant S as DomainTable 气泡状态
  participant B as RowActionBubble
  participant A as buildDomainActions
  U->>T: 悬停/聚焦域名（或点击操作按钮）
  T->>S: 150ms 悬停延迟打开，或立即聚焦/点击打开
  S->>B: 右侧优先弹出气泡（提示行 + 五项操作）
  U->>B: 移入气泡 / Tab 进入首项 / 方向键选择
  U->>B: 点击操作项或按 Enter/Space
  B->>S: 选择动作
  S->>A: 关闭气泡、回焦触发元素并执行既有回调/外链
  A-->>U: 复制 Toast / 打开网站 / 编辑抽屉 / 注册局查询 / 勾选切换
```

```mermaid
flowchart LR
  H[悬停/聚焦域名<br/>或激活操作按钮] --> P{右侧空间足够?}
  P -->|是| R[右侧弹出<br/>左侧箭头指向触发元素]
  P -->|否| L{左侧空间足够?}
  L -->|是| Lf[左侧弹出<br/>右侧箭头指向触发元素]
  L -->|否| V[下方/上方弹出<br/>水平夹取在视口内]
```

### 域名悬停/聚焦与气泡关闭

- 鼠标移入表格或卡片域名文字后延迟 150ms 打开气泡；移出域名后在 180ms 内保持，以便指针跨过 12px 间隙移入气泡；移入气泡取消关闭，移出气泡或域名后关闭。触屏指针不触发悬停打开。
- 键盘 `Tab` 聚焦域名（`:focus-visible`）立即打开气泡；指针点击后不额外触发悬停。域名为原生 `<button>`，鼠标/Enter/Space 单击仍调用既有 `onOpen` 打开详情抽屉并关闭气泡。
- 气泡可见时原生 `dialog[open]`（详情抽屉等）出现后不再弹出新气泡；点击域名前先关闭气泡，避免布局变化导致残留。
- 气泡视口定位与关闭复用 `AnchoredPopover`：点外部关闭且不抢焦点；`Esc` 关闭；`Tab` 关闭并回焦触发元素；气泡内选择操作后关闭并回焦触发元素；`Tab`/`ArrowDown`/`ArrowUp` 从域名按钮或操作按钮进入首项/末项；气泡内 `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End` 在可用项移动，`Enter`/`Space` 激活；禁用项跳过。
- 气泡打开期间对应行获得 `.is-context-target` 高亮，表尾操作按钮 `aria-expanded="true"` 且 `aria-controls` 指向气泡；卡片的域名按钮同样通过 `aria-controls` 关联气泡。

### 气泡内容与动作矩阵

- 气泡为 248px 纵向列表：顶部提示行“点击打开详情，编辑名称服务器”（`aria-describedby` 关联），下方依次为带 16px 图标与文字的五行操作，行高 36px；仅在提示行与操作列表之间保留一条 1px 分组分隔线，五项操作行彼此之间不画分隔线，操作按钮不加边框，靠留白与行高区分（不滥用分组线）；`role="menu"`，`aria-label="{域名} 操作"`。
- 五项动作顺序固定：复制域名、打开网站、编辑名称服务器、注册局查询、勾选此域名/取消勾选此域名；`打开网站` 合法时为原生锚点（`href="https://<域名>/"`、`target="_blank"`、`rel="noopener noreferrer"`），非法时为禁用按钮并显示“域名格式无效”原因与 `title`；`勾选/取消勾选` 文案随当前选择状态更新。
- 首次点击“复制域名”显示既有 Toast“已复制”与被复制域名；复制失败显示“复制失败 / 请手动选择文本复制。”。`编辑名称服务器` 打开详情抽屉并默认进入名称服务器编辑态；`注册局查询` 跳转 `/whois?domain=<name>` 并预填单域名查询；`勾选/取消勾选此域名` 与表头复选框、批量条保持同步。
- 行尾单个“操作”按钮（32px“⋯”图标，`aria-label="操作 {域名}"`、`title="操作"`、`aria-haspopup="menu"`）的交互：鼠标悬停不自动打开；点击在打开/关闭之间切换；键盘聚焦（`:focus-visible`）临时展开，`Enter`/`Space` 保持并进入首项，`ArrowDown`/`ArrowUp` 打开并聚焦首项；触屏点按临时展开；点外部、`Esc`、选择操作后关闭。所有展开均为临时态，不写入固定状态。
- 操作气泡与右键菜单互斥：打开右键菜单或开始右键命中前关闭气泡；右键菜单保留既有指针坐标定位、滚动/resize 关闭与图标行样式，动作列表与禁用原因和气泡同源。
- 卡片头部保留三个直接图标（复制域名/打开网站/编辑）与各自 `aria-label`/`title`；详细卡片详情操作行保留“查看详情/复制域名/打开网站”；简洁卡片“更多字段与操作”底栏保留“复制域名/打开网站/查看详情”（复制保持面板打开，打开网站关闭面板并打开新标签，查看详情退出后打开抽屉）；详情抽屉标题栏在域名数据加载后常驻“打开网站”图标链接（默认名称服务器编辑态亦可用），浏览/完成态底栏保留复制并显示“打开网站”。

### 右侧气泡定位与布局

- 气泡宽度 248px；`useAnchoredPopover` 的 `sidePlacement="right"` 分支先尝试触发元素右侧（`left = anchor.right + 12`），右侧空间不足时翻到左侧（`left = anchor.left - 12 - 248`，箭头在右缘指向触发元素）；两侧均不足时回退到垂直下方/上方并用 `--popover-arrow-x` 夹取在视口内。垂直方向居中对齐触发元素并夹取在顶栏下方至视口底部之间，限制 `maxHeight`，内容溢出时仅气泡内容区滚动。
- 箭头随 `data-placement="right"|"left"|"below"|"above"` 切换方向并指向触发元素中心；气泡只挂共享毛玻璃预设 `.glass-panel` 与箭头 `.glass-panel-arrow`（`styles.css` 集中管理的唯一毛玻璃定义：与批量浮条统一的 Glassmorphism 配方（透明底 + 58%→36%→24% 主题表面渐变 + 顶部径向/底部高光 + `blur(16px) saturate(160%)` + 1px 白色亮边 + 双层柔影），箭头与面板同材质，不按菜单分档）、8px 圆角，组件不自行写玻璃/模糊；无 `backdrop-filter`/减少透明/高对比由预设类统一回退实色；可读性最终解释权归用户，agent 仅初步检查并记录风险；详见 [二级菜单与锚定浮层毛玻璃材质设计](glass-secondary-popups.md) 与 [SPEC-0061](../specs/0061-secondary-popup-glass.md)。表格页气泡通过 portal 挂载到 `body` 并采用视口 `fixed` 坐标，不被 `.table-scroll` 裁剪；悬浮或滚动重定位走共享 `ANCHORED_POPOVER_REFRESH_EVENT`、滚动/resize/尺寸观察。
- 390/320 窄屏下，域名右侧/左侧通常放不下 248px 气泡时自动回退到域名下方（或上方）弹出，五项操作仍为纵向列表且完整位于视口内；卡片头部三图标与页面无横向溢出。
- 表格操作列：`ACTIONS_COLUMN_WIDTH = 76`；`ResizableColgroup` 尾宽、`tableMinWidth`、`<th>`/`<td>` 内联宽度保持一致；粘性操作列背景不透明并跟随 hover/selected/context-target 状态。卡片头部三图标占用既有宽度，不改变卡片模板列数。

### 打开网站的安全与边界

- `domainWebsiteUrl(name)` 使用存储的 `domain.name`（通常是 punycode），保留 `www.` 与子域名，仅去掉可选结尾根点；校验为多标签合法主机名后返回 `https://<hostname>/`。拒绝空值、单标签、空白、路径、端口、凭据、既有协议（如 `javascript:`、`http://`）或无法解析为主机名的值。
- 合法结果在新标签页打开；Electron `apps/desktop/src/main.ts` 的 `setWindowOpenHandler` 继续对 http/https URL 调用 `shell.openExternal` 并拒绝应用内新窗，`will-navigate` 继续阻止应用内跳转，本次不改桌面主进程。
- 非法域名时所有入口不生成 `href`；卡片/行内按钮保留完整 `title="域名格式无效，无法打开网站"`，右键菜单与气泡显示禁用项与原因“域名格式无效”；不探测 HTTPS 可用性、不自动降级 HTTP、不加载 favicon/标题。

### 复制与 Toast

- `apps/web/src/lib/clipboard.ts` 的 `copyText(text)` 优先调用 `navigator.clipboard.writeText`，不可用或被拒绝时用只读隐藏 `textarea` + `document.execCommand("copy")` 回退，清理临时节点并恢复原焦点。
- `DomainsPage.copyDomain`、`DomainDrawer` 的通用复制与 `AccountsPage` 复制账号 ID 共用该工具；成功显示“已复制”与值，失败显示“复制失败 / 请手动选择文本复制。”。非安全局域网 HTTP 下回退仍可完成复制。

## 关键决策与替代方案

- **右侧纵向气泡，不做横向带状操作条**：用户提供的参考图仅用于确认“白底圆角悬浮气泡 + 箭头 + 操作菜单 + 临时悬停展开”的风格；经确认改为域名右侧弹出的纵向气泡（提示行 + 图标文字列表），不采用横向带状布局，也不把气泡固定成常驻面板。
- **悬停/聚焦域名作为主触发，操作按钮作为辅助入口**：悬停域名最贴近用户查看目标的位置，气泡在域名右侧不遮挡域名；保留单个“操作”按钮可覆盖触屏、键盘与不悬停鼠标场景，且不恢复 108px 三图标列。操作按钮悬停不自动打开，避免鼠标经过右侧时误触。
- **纯临时展示，不做固定展开态**：悬停移出、失焦、点外部、Esc、选择操作后均关闭；不增加 pin 状态与额外偏好。
- **不滥用分组线与按钮边框**：气泡内只在提示行与操作列表之间保留一条分组分隔线，五项操作行彼此之间不画分隔线、操作按钮不加边框；提示行用弱化文字与留白区分，其余场景只有确有分组语义的菜单分隔项才使用分隔线。
- **动作源唯一、右键菜单保留**：气泡与右键菜单共用 `buildDomainActions` 与 `RowMenuActionItems` 行模板，避免动作、顺序、禁用原因漂移；右键菜单继续作为桌面快捷入口。
- **详情抽屉与卡片直接动作不回退**：卡片头部三图标与详情抽屉入口在触屏和窄屏上仍一步可达；域名悬停气泡只是增强入口。
- **外链固定 HTTPS 且不探测、剪贴板统一回退**：安全与可预测优先，不引入网络探测或服务端改动。

## 失败与回滚

- 复制失败由 Toast 告知且不修改界面状态；打开网站仅做客户端导航；非法域名不导航、不请求；气泡定位/关闭失败不写入任何业务数据。
- 纯前端改动；回退相关文件即可恢复旧实现，无需数据迁移或状态清理。验证与回滚不触碰真实数据库、账号配置或其他表格操作列。

## 验收条件

见 [SPEC-0053](../specs/0053-domain-quick-actions.md)：覆盖右侧纵向气泡位置/内容与悬停临时行为、单操作按钮、卡片三图标、右键菜单共用动作、外链安全、局域网复制回退、表格/卡片/窄屏布局量测与实际入口交付验证。
