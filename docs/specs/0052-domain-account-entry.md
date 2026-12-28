## SPEC-0052 域名列表页账号入口与上下文配置快捷

- 状态：Implemented（2026-12-28 用户确认“入口组 + 上下文配置”方案并已验收；实现、自动化、隔离走查与实际入口验证完成）
- 日期：2026-12-28
- 关联：[设计说明](../design/domain-account-entry.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[账号 CSV 配置编辑与移除读写模式设计](../design/account-csv-config-editing.md)、[账号列表卡片视图、卡片详情与工具栏自适应设计](../design/account-list-card-view.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：在域名列表页提供就近的“账号”页入口和上下文账号配置快捷方式，解决查看域名时想起账号配置需调整却要离开列表、丢失当前视图状态的问题。
- 用户/角色：在桌面或窄屏上查看、筛选域名并维护本地账号配置的本地管理员。
- 成功结果：
  - 域名页头操作区出现贴合式账号入口组：主按钮 **账号** 进入 `/accounts`，贴合图标次按钮 **账号配置** 直接打开现有账号配置弹窗。
  - 恰选一个存在的账号时，账号作用域条出现 **编辑账号配置**，打开同一弹窗并定位该账号。
  - 域名详情抽屉“账号”区出现 **编辑账号配置**，打开同一弹窗并定位该域名所属账号。
  - 在域名页完成配置保存/导入/移除后停留在当前页面，账号、域名、分面、统计、详情抽屉与账号导入列表缓存刷新；不丢筛选、排序、分页、选择与滚动；失败留在弹窗并保留输入。

### 范围

- 包含：
  - `apps/web/src/pages/DomainsPage.tsx`：页头账号入口组、作用域条“编辑账号配置”、`AccountImportDialog` 状态与回调接线、向 `DomainDrawer` 传入 `onEditAccountConfig`。
  - `apps/web/src/components/DomainDrawer.tsx`：账号区“编辑账号配置”按钮与可选回调 prop。
  - `apps/web/src/api/queries.ts`：共享 `invalidateAccountConfigQueries`；`apps/web/src/pages/AccountsPage.tsx` 改用同一函数。
  - `apps/web/src/styles.css`：仅新增共享 `.drawer-section-actions` 操作行（如确需），复用既有 `.split-btn`/`.btn`/`.scope-actions` 与设计令牌。
  - 文档同步：本 spec、设计说明、`DESIGN.md`、`README.md` 文档索引、`docs/specs/README.md` 规格清单。
- 不包含：
  - 不新增独立账号页/路由、简化版账号配置表单或账号详情页；不改变 `AccountImportDialog` 内部流程与文案。
  - 不改变账号页默认布局与行为、域名筛选/选择/批量/导出/同步语义、名称服务器变更、WHOIS 或服务端 API、数据库、权限与部署。
  - 不新增自动测试连接或自动同步；新建账号后的快速同步仍沿用弹窗现有提示与用户点击。
- 后续阶段：无。
- 支持范围：现有 Windows/Linux/macOS Web 与 Electron 共用前端；现代桌面与窄屏浏览器；沿用现有断点与 `Dialog` 原生对话框行为。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 入口组使用 `fieldset.split-btn`（`aria-label="账号入口"`，原生 group 语义）+ `.btn.btn-secondary`：主入口为 `<Link to="/accounts">`、`users` 图标、文本“账号”；贴合图标次按钮 34px、`sliders` 图标、`aria-label="账号配置"`、`title="账号配置"`，无 `aria-haspopup`/菜单。
  - “编辑账号配置”统一使用现有 `AccountImportDialog` 与 `focusAccountId`（账号作用域条传 `scopedAccount.id`，详情抽屉传 `domain.accountId`，页头通用入口传 `null`）；不复制配置逻辑、不新增表单。
  - 账号配置弹窗可叠加在详情抽屉之上；关闭/Esc 后回到触发按钮并清空 `focusAccountId`，域名抽屉保持打开；点击页头“账号”导航后由既有面包屑与侧栏承担回退。
  - `invalidateAccountConfigQueries(queryClient)` 统一让以下查询失效：`["accounts"]`、`["domains"]`、`["domain-facets"]`、`["stats"]`、`["domain"]`、`["account-import-list"]`；账号页原有 `handleImported` 改为调用该函数，行为不回退。
  - 作用域条按钮仅在 `scopedAccount` 存在时显示；账号不存在或加载中保持既有警告/加载状态，不显示可定位按钮。
  - 不新增 URL 参数、不写入 `localStorage`、不改变筛选/排序/分页/选择/滚动。
- 错误与恢复：
  - 弹窗内读取/保存/导入/移除失败不关闭弹窗、不丢弃输入，沿用现有错误提示与重试入口。
  - 缓存刷新失败沿用 React Query 保留旧数据与错误态，不跳转、不清空当前筛选与选择。
  - 无后端改动，回退前端改动即可恢复；无数据迁移。
- 质量目标：1280/1440/390/320 无页面横向溢出；页头、作用域条与详情抽屉控件不溢出、不遮挡既有操作；控制台错误 0；服务端无本次引入异常；常驻服务继续 `mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`。
- 正确结果依据：
  - 2026-12-28 用户选择“入口组 + 上下文配置（推荐）”方案，明确包括页头「账号」主按钮 + 贴合「账号配置」图标次按钮、单账号作用域条和域名详情账号区的「编辑账号配置」定位入口。
  - 现有 `AccountImportDialog` 的 `focusAccountId` 与 `onImported` 契约（账号页行内编辑与卡片详情“编辑账号配置”已以此工作）；现有 `.split-btn` 贴合按钮视觉与 `.scope-banner` 作用域条结构。

### 验收条件

- AC-01 [MUST]：Given 打开 `/domains`（桌面 1280/1440 与窄屏 390/320），When 查看页头操作区并分别操作入口组，Then 可见贴合式“账号”主按钮（`users` 图标，进入 `/accounts`）与紧贴的“账号配置”图标次按钮（`aria-label`/`title` 为“账号配置”，直接打开 `账号配置` 弹窗且不出现菜单）；两个按钮可 Tab 聚焦并有可见焦点环；页头无横向溢出、不遮挡主操作“变更名称服务器”与导出按钮；控制台错误 0。
- AC-02 [MUST]：Given `/domains` 的 URL 恰含一个存在的 `accountId`（如账号表“域名数”下钻），When 查看单账号作用域条并点击“编辑账号配置”，Then 打开同一 `AccountImportDialog`，自动切到包含该账号的配置页签或“待移除账号”页签并定位/高亮该账号行；关闭/Esc 后焦点回到作用域条按钮，URL 查询参数、列表筛选/排序/分页、勾选与滚动保持；当 `accountId` 无匹配账号时只显示既有警告与“返回账号列表”，不显示“编辑账号配置”。
- AC-03 [MUST]：Given 在域名列表打开某域名的详情抽屉，When 查看“账号”区并点击“编辑账号配置”，Then 打开同一弹窗并以该域名的 `accountId` 定位账号；关闭/Esc 后焦点回到抽屉内按钮且抽屉保持打开，名称服务器/DNSSEC/WHOIS 等既有状态不被重置；抽屉较窄时账号卡片布局不被按钮挤坏。
- AC-04 [MUST]：Given 在域名页通过页头、作用域条或详情抽屉打开账号配置并完成一次成功的配置变更（编辑/新增配置行、应用变更或移除账号），When `onImported` 触发，Then 页面停留在 `/domains` 且当前筛选/排序/分页/勾选/滚动不被重置，`accounts`/`domains`/`domain-facets`/`stats`/`domain`/`account-import-list` 查询失效并刷新（文字标签、作用域条、域名列表、分面计数与已打开详情抽屉同步更新）；配置操作失败时留在弹窗并保留输入与错误；不新增自动测试连接或自动同步，新建账号后仍只显示既有“同步新增账号域名（N）”提示。
- AC-05 [MUST]：Given 实现与文档完成，When 运行 `pnpm typecheck`、`pnpm test`、`pnpm build`（含首屏预算）、改动文件 Biome，并在隔离实例走查 1280/1440/390/320 与写入/失败流程、在实际入口 `http://127.0.0.1:8765/` 保模式重启加载最新构建检查鉴权入口与资源版本，Then 自动化/构建通过与改动文件 0 error（若全仓 `pnpm check` 仍被既有未跟踪草稿阻塞则如实记录）；文档与索引同步；实际入口保持 `running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`；未触碰既有未跟踪文件与真实数据；控制台错误 0、服务端无本次引入异常。

### 风险与恢复边界

- 影响面：域名列表页头/作用域条/详情抽屉、`AccountImportDialog` 挂载实例、账号页配置成功后的查询失效；不涉及服务端、共享包、API、数据库、权限或持久化键。
- 风险等级：L1（纯前端入口与弹窗接线；失败时完整回退到现有账号页配置流程）。
- 恢复边界：按文件回退改动即可；不修改/删除任何持久化数据、账号配置 CSV、本地偏好键或运行模式。

### 设计说明

见 [域名列表页账号入口与上下文配置快捷设计](../design/domain-account-entry.md)（含参考实现/复用清单、机制图、关键决策、失败与回滚）。

### 任务

- T-01：共享刷新与页头/作用域条/抽屉入口接线
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：无
  - 范围：`apps/web/src/api/queries.ts`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/components/DomainDrawer.tsx`、`apps/web/src/styles.css`
  - 完成：入口组、作用域条与抽屉入口可用；弹窗定位与刷新接线完成；账号页复用同一刷新函数
  - 验证：`pnpm --filter @domain-dashboard/web typecheck`、`pnpm --filter @domain-dashboard/web test`
  - 证据：E1：`pnpm --filter @domain-dashboard/web typecheck` 通过；`pnpm --filter @domain-dashboard/web test` 43 文件/209 项通过（新增 `account-config-queries.test.ts` 覆盖 6 个查询键按序失效）；`pnpm build` 通过且首屏预算 373.46 kB minified / 114.89 kB gzip；改动 6 文件 Biome 0 error（仅既有样式等 warning）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：隔离实例与多视口交互走查
  - AC：AC-01、AC-02、AC-03、AC-04
  - 依赖：T-01
  - 范围：构建产物、隔离实例（独立端口/数据目录/账号配置副本）
  - 完成：入口组截图与量测；账号页导航；通用弹窗、作用域条定位、抽屉定位；筛选/勾选/滚动保持；成功与失败写入；390/320 无溢出
  - 验证：Playwright 走查脚本、实际查看截图、控制台/服务端日志
  - 证据：E2：隔离实例（8799，独立数据/SQLite/CSV 副本）Playwright 走查：桌面 49/49（`results.json`；除模拟 500 预期的 1 条控制台错误外 consoleErrors=0、badResponses=0），窄屏 14/14（`narrow-results.json`；consoleErrors=0、badResponses=0）。1280：入口组 `fieldset` 语义 role=group/name=账号入口、主按钮→账号组→导出顺序、两按钮 36px 紧贴、无裁切/重叠/横向溢出、Tab 焦点环可见；次按钮打开通用“账号配置”且无定位高亮，Esc 回焦，URL/勾选/筛选/滚动保持；点击“账号”导航到 `/accounts`。作用域条“编辑账号配置”定位 `namesilo.csv#5`，无匹配账号时仅警告+返回账号列表；抽屉推开式账号区按钮位于账号信息下方，打开弹窗定位行 5，Esc 仅关弹窗回焦抽屉按钮且抽屉/NS 草稿保持。写入 PATCH 200 后活动 accounts/domains/stats/domain/import-list 查询重取、未自动测试/同步、作用域条与抽屉标签同步刷新、URL/勾选保持、回退标签恢复；模拟 PATCH 500 留在弹窗并保留编辑输入/错误，取消/Esc 后标签不变。390/320 无横向溢出，入口组与作用域条不溢出，390 抽屉为模态且弹窗叠层/Esc 仅关弹窗并回焦，320 作用域条入口定位并回焦。关键截图已实际查看：`desktop-1280-domains.png`、`desktop-1280-generic-dialog.png`、`desktop-1280-scope.png`、`desktop-1280-scope-dialog-focus.png`、`desktop-1280-drawer.png`、`desktop-1280-after-save.png`、`desktop-1280-save-failure.png`、`narrow-390-domains.png`、`narrow-320-domains.png`（证据目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\domain-account-entry-evidence`）。`domain-facets` 在域名页未打开列头筛选时不激活，失效键由 E1 单测覆盖
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档、全量门禁与实际入口交付验证
  - AC：AC-05
  - 依赖：T-01、T-02
  - 范围：`DESIGN.md`、`README.md`、`docs/specs/README.md`、本 spec、设计说明
  - 完成：文档与实现一致；`pnpm typecheck`/`test`/`build`、改动文件 Biome、实际入口保模式重启与状态/资源核对完成
  - 验证：`pnpm check`（记录既有未跟踪文件阻塞如适用）、`pnpm build`、`node scripts/ops.mjs status --json`、资源/登录页/健康接口检查
  - 证据：E3：`pnpm test` 退出码 0（shared 14 文件/79 项、server 71 文件/520 项通过且 2 skipped、desktop 5 文件/21 项、web 43 文件/209 项、ops 30、windows 5、electron 6）；`pnpm build` 通过；改动 6 文件 Biome 0 error；`pnpm check` 退出码 1 仅因既有未跟踪 `prototype/filter-popover-draft.html` 的 8 条 Biome 错误（typecheck 与全量 test 已分别通过）；未触碰既有未跟踪 `docs/references/` 与 `prototype/filter-popover-draft.html` 及真实数据/配置。实际入口 `http://127.0.0.1:8765/` 已保模式重启（node PID 23916，父 launcher PID 28912，均 `MainWindowHandle=0`；日志 `data/server-live-20261228-account-entry.*.log`）：`node scripts/ops.mjs status --json` 为 `running=true`/`status=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`（`startedAt=2026-12-28T02:00:44.254Z`）；无会话访问返回登录页（HTTP 200、密码输入 1、`meta[name=web-build-id]` = `my6mn9ir-zbtlt7p0` 与 `apps/web/dist/index.html` 一致、consoleErrors=0、5xx=0；截图 `prod-8765-login.png`），`/api/v1/auth/status` 为 `authMode=password/authenticated=false`；err 日志仅 170 字节 ops 启停提示、无异常；文档已同步 `DESIGN.md`、`README.md`、`docs/specs/README.md`、本 spec 与设计说明
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户选择方案 A；现有 `.split-btn`/`PageHeader` 契约 | `DomainsPage.tsx`、`styles.css` | 单测/构建 + 浏览器 1280/1440/390/320 | E1/E2 | PASS |
| AC-02 | 用户选择方案 A；现有 `.scope-banner` 与 `focusAccountId` | `DomainsPage.tsx`、`AccountImportDialog.tsx` | 隔离实例浏览器走查 | E1/E2 | PASS |
| AC-03 | 用户选择方案 A；`DomainDrawer` 账号区 | `DomainDrawer.tsx`、`DomainsPage.tsx` | 隔离实例浏览器走查 | E2 | PASS |
| AC-04 | 用户选择方案 A；`onImported` 与共享刷新函数 | `queries.ts`、`DomainsPage.tsx`、`AccountsPage.tsx` | 隔离实例写入/失败走查 + 缓存核对 | E1/E2 | PASS |
| AC-05 | 项目交付门禁与常驻服务规则 | 上述文件 + 文档 | typecheck/test/build/Biome/实际入口状态与资源核对 | E1/E3 | PASS |

### 规格变更记录

- 2026-12-28：新建并记录用户确认的方案 A（入口组 + 上下文配置）；待实现与验证。
- 2026-12-28（实现）：页头入口组改用原生 `fieldset.split-btn` 语义分组（替代 `div role=group`，满足语义元素 lint）；完成 T-01–T-03 与证据回填。
- 2026-12-28（验收）：用户验收通过，状态更新为 Implemented（已验收）。
