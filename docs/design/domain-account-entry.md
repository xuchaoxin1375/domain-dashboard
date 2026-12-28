# 域名列表页账号入口与上下文配置快捷设计

- 状态：Implemented（2026-12-28 已实现并完成自动化、隔离实例与 8765 实际入口验证；用户已验收）
- 日期：2026-12-28
- 关联：[SPEC-0052](../specs/0052-domain-account-entry.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)、[账号 CSV 配置编辑与移除读写模式设计](account-csv-config-editing.md)、[账号列表卡片视图、卡片详情与工具栏自适应设计](account-list-card-view.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 的“账号配置”打开方式与 `AccountImportDialog` 接线；[`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的 `focusAccountId` 定位（账号页卡片详情“编辑账号配置”已在使用）；[`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 现有 `PageHeader` 操作区与 `.scope-banner`/`.scope-actions`；[`DomainDrawer.tsx`](../../apps/web/src/components/DomainDrawer.tsx) 的“账号”区；[`SplitButton.tsx`](../../apps/web/src/components/SplitButton.tsx) 与 `.split-btn` 贴合式主/次按钮视觉 |
| 复用原语 | `PageHeader`、`Link`、`Icon`（`users`/`sliders`/`pencil`）、`.btn.btn-secondary` + `.split-btn`/`.split-btn-main`/`.split-btn-toggle`；`AccountImportDialog`（原样复用，通过 `focusAccountId` 定位、`onImported` 刷新）；`invalidateAccountConfigQueries`（从账号页现有 `handleImported` 抽取的共享查询失效函数）；`DomainDrawer` 新增 `onEditAccountConfig` 回调；`.scope-actions` 与共享 `.drawer-section-actions` |
| 与参考实现的差异 | 页头主按钮是路由链接（`<Link to="/accounts">`）而非按钮；贴合次按钮直接打开弹窗，不声明 `aria-haspopup="menu"`、不弹出菜单；不搬运账号表或账号卡片；域名页的 `onImported` 额外刷新 `domain-facets` 与当前详情抽屉的 `domain` 查询，并与账号页共用同一刷新函数；不新增页面、路由、接口、数据库字段或表格样式 |

## 目标与范围

- 在 `/domains` 页头提供就近的“账号”页入口，并在当前列表处于单账号语境时提供“编辑账号配置”直达，避免用户查看域名时因想起账号配置问题而丢失筛选、选择与滚动位置。
- 页头入口组：主按钮 **账号** → `/accounts`；贴合图标次按钮 **账号配置** → 打开现有 `AccountImportDialog`（通用配置，不预选账号）。
- 单账号作用域条（URL 恰含一个存在的 `accountId`）：在“返回账号列表”“查看全部域名”旁增加 **编辑账号配置**，打开同一弹窗并以该账号 ID 调用 `focusAccountId`。
- 域名详情抽屉“账号”区：存在账号信息时增加 **编辑账号配置**，打开同一弹窗并定位该域名所属账号。
- 非目标：不新增独立账号页路由或简化版账号表单，不修改 `AccountImportDialog` 内部流程，不改变账号页默认行为、域名筛选/选择/导出/同步语义、服务端与 API、数据库或本地偏好键。

## 交互与状态

- 页头操作顺序保持主操作“变更名称服务器”不变；在其后加入贴合式账号入口组，最后保留既有“导出 XLSX”Split Button。窄屏沿用 `.page-actions` 换行规则，不新增私有布局。
- 2026-12-28 后续调整（[SPEC-0055](../specs/0055-domain-bulk-nameserver-change.md)）：页头“变更名称服务器”主按钮已移除，批量变更入口统一在域名列表批量条弹窗；账号入口组保留在“导出 XLSX”之前，其余交互不变。
- 入口组使用 `fieldset.split-btn`（`aria-label="账号入口"`，原生 group 语义，仅对 `fieldset.split-btn` 重置边框/内边距/外边距）+ `.btn.btn-secondary`：高度 36px、左侧主按钮图标 `users` + 文本“账号”，右侧 34px 图标按钮 `sliders`、`aria-label="账号配置"`、`title="账号配置"`；两个按钮均可 Tab 聚焦，Enter/Space 原生触发。
- `AccountImportDialog` 在域名页保持挂载，通过 `open`/`focusAccountId` 控制；每次打开都由弹窗现有 `loadLatest(false)` 重读配置目录并重置焦点定位状态，关闭后 `focusAccountId` 清空。
- 作用域条仅在 `scopedAccount` 存在时显示“编辑账号配置”；账号不存在或加载失败时保持既有警告与“返回账号列表”，不显示可定位按钮。
- 域名抽屉按钮放在账号卡片下方独立操作行，不挤占 Provider、账号标签/ID 与状态徽标的横向空间；抽屉已有的 NS/DNSSEC/WHOIS 状态不变。
- 弹窗可叠加在推开式或窄屏模态详情抽屉之上；关闭弹窗后回到触发按钮，抽屉保持打开。点击页头“账号”导航到 `/accounts` 时由现有面包屑与侧栏提供回退路径。

### 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant H as 域名页头/作用域条/详情抽屉
  participant D as AccountImportDialog
  participant Q as React Query 缓存
  participant S as SyncRunProvider
  U->>H: 点击“账号配置”/“编辑账号配置”
  H->>D: open=true，focusAccountId=null|accountId
  D->>D: 读取配置目录并在需要时定位配置行/待移除账号
  U->>D: 编辑/新增配置行、应用变更或移除账号
  D->>Q: onImported → invalidateAccountConfigQueries
  Q-->>H: 刷新 accounts/domains/domain-facets/stats/domain/account-import-list
  H-->>U: 留在原 URL，保留筛选/排序/分页/勾选/滚动；标签与计数更新
  opt 新建账号后点击“同步新增账号域名”
    D->>S: startSync(accountIds, force=false)
    S-->>Q: 同步完成后刷新 accounts/domains/stats，域名列表与统计更新
  end
  U->>D: 关闭/Esc/完成
  D-->>H: 回焦触发按钮，清空 focusAccountId
```

## 关键决策与替代方案

- **页头入口组 + 上下文配置（采用）**：主按钮保留账号页的完整管理能力（状态、测试、同步、跳过、移除）；贴合次按钮让“临时想起要改配置”不用离开域名页；作用域条与详情抽屉再提供带账号定位的上下文入口。
- **只加“账号”文字按钮（不采用）**：页头更轻，但改配置必须离开列表，返回后勾选等临时状态丢失，且新建/调整账号要两步。
- **页头并排两个文字按钮（不采用）**：动作更直白，但页头操作增加到 4 个，1280 宽度下说明文案被压缩换行，且没有“定位当前账号”的上下文入口。
- **复用完整 `AccountImportDialog` 而非另写轻量表单（采用）**：账号配置唯一真源是配置目录 CSV；行编辑、导入覆盖、待移除、全新导入与错误恢复均已封装在弹窗内，多入口必须共享同一数据源、校验、阻断与风险提示。
- **共享缓存失效函数（采用）**：账号页与域名页都在配置变更后刷新相同数据；抽到 `api/queries.ts` 的 `invalidateAccountConfigQueries`，统一刷新 `accounts`、`domains`、`domain-facets`、`stats`、`domain`、`account-import-list`，避免两处列表漂移。
- **不改变弹窗内流程与自动同步（采用）**：配置保存后仍由现有“同步新增账号域名（N）”提示决定是否同步；账号配置本身不测试连接、不同步域名、不修改名称服务器。

## 失败与回滚

- 账号配置读取、行保存、导入、移除失败时保持弹窗现有行为：留在当前弹窗视图、保留输入与错误信息，不关闭弹窗，不错误刷新或清空列表。
- 配置成功但列表刷新失败时沿用 React Query 现有行为：保留上一次列表数据并显示既有加载/错误状态，不跳转、不清空选择；用户可在域名页重试或重新打开弹窗。
- 无服务端、数据库、权限或存储改动；回退时移除页头入口组、作用域条与抽屉按钮、弹窗接线、共享刷新函数调用及新增文案/样式即可恢复原状。

## 验收要点

- 1280/1440 桌面与 390/320 窄屏：入口组、作用域条、详情抽屉账号区无横向溢出、无文字截断，Tab 顺序与焦点环可见。
- 页头“账号”跳转 `/accounts`；贴合次按钮打开 `账号配置` 通用弹窗；作用域条与详情抽屉入口分别聚焦到对应账号；关闭/Esc 后回焦正确，页面查询参数、勾选与滚动保持。
- 隔离实例写入验证：新增/编辑配置行或移除账号后，`accounts`/`domains`/`domain-facets`/`stats`/`domain`/`account-import-list` 刷新，作用域条与列表更新；失败路径留在弹窗并保留输入。
- `pnpm check`、`pnpm build`、改动文件 Biome、实际入口 `http://127.0.0.1:8765/` 保模式重启加载与日志/控制台检查；证据与逐项 AC 状态记录在 SPEC-0052。
