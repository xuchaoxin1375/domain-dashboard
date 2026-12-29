# 域名列表批量变更名称服务器弹窗设计

- 状态：Implemented（2026-12-28 用户确认：移除独立页并重定向、批量条直接按钮 + 弹窗、批次历史新建跳列表、重试预选未成功域名并自动打开弹窗；已实现并完成自动化、隔离实例与实际入口验证，用户已验收）
- 日期：2026-12-28
- 关联：[SPEC-0055](../specs/0055-domain-bulk-nameserver-change.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[名称服务器批量执行与服务端批次历史](nameserver-batch-execution.md)、[DNSSEC 控制与 NS 变更防护](dnssec-control.md)、[域名列表页账号入口与上下文配置快捷设计](domain-account-entry.md)、[域名列表快捷操作与悬停气泡设计](domain-quick-actions.md)

## 参考实现与复用清单

| 项目 | 参考实现 / 复用原语 | 用途与差异 |
| --- | --- | --- |
| 弹窗外壳与三段式 | [`Dialog.tsx`](../../apps/web/src/components/Dialog.tsx)、`.modal`/`.modal-shell`/`.modal-header`/`.modal-body`/`.modal-footer` | 复用原生 `<dialog>`、标题/说明、固定头尾与正文滚动、回焦触发元素；新增作用域类 `.ns-change-dialog` 仅调整弹窗宽度（桌面上限约 1080px）与内嵌布局，不新写弹窗基础样式；`<=640px` 沿用共享全屏模态规则 |
| 目标 NS 与确认计划两步 | [`NameserverWizardPage.tsx`](../../apps/web/src/pages/NameserverWizardPage.tsx) 原第 2、3 步（`validateTargetNameservers`、`PRESETS`、`usePlanNameservers`、`useCreateNameserverBatch`、`batchErrorMessage`、`isDnssecRiskCode`、`createIdempotencyKey`、风险列表、DNSSEC 勾选、`.diff-table` 与 `.diff-scroll`） | 抽取为 [`NameserverChangeDialog.tsx`](../../apps/web/src/components/NameserverChangeDialog.tsx)；保留同一校验、计划请求、DNSSEC 风险确认、确认勾选、幂等创建、错误文案与批次详情跳转；删除原第 1 步域内选择器与独立页面文案，步骤条改为两步“目标名称服务器 / 确认执行计划” |
| 弹窗布局与既有向导原语 | `.stepper`/`.step`、`.wizard-layout`/`.wizard-main`、`.wizard-card-head`/`.wizard-card-body`/`.wizard-card`、`.wizard-summary`/`.summary-metric`、`.wizard-footer-actions`、`.footer-confirm`、`.field`/`.field-error`、`.diff-table` | 弹窗内复用既有表单、风险、摘要与对比表视觉；`.ns-change-dialog` 下取消嵌套卡片边框/阴影与摘要 sticky，底部操作放入共享 `.modal-footer`（不再使用原 `.wizard-card-footer` 吸底）；不新增近似表格、私有单元格样式或 `.data-table` 变体（`.diff-table` 是既有只读对比表，不属于域名列表/选择器表格） |
| 选择来源与批量条 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 的 `selected`/`selectedDetails`/`selectedOnly`、`.bulk-bar`/`.bulk-actions`、行复选框与表头全选、`invertPageSelection`、[`DomainListPasteDialog.tsx`](../../apps/web/src/components/DomainListPasteDialog.tsx)、[`DomainTable.tsx`](../../apps/web/src/components/DomainTable.tsx) 行右键/悬停气泡勾选 | 选择逻辑与批量条布局不变；批量条“变更名称服务器”按钮由跳转 `/nameservers/change` 改为打开弹窗；删除 `startWizard` 与页头“变更名称服务器”主按钮；登录/扫描等无关入口不变 |
| 路由、导航与面包屑 | [`App.tsx`](../../apps/web/src/App.tsx) 懒加载与路由、[`AppShell.tsx`](../../apps/web/src/components/AppShell.tsx) 的 `NAV`/`ROUTE_CRUMBS`、`Navigate` 重定向 | 移除 `NameserverWizardPage` 懒加载与页面；`/nameservers/change` 重定向到 `/domains`；侧栏移除“名称服务器变更”项，保留“批次历史”；删除对应面包屑 |
| 批次历史/详情入口 | [`NameserverBatchesPage.tsx`](../../apps/web/src/pages/NameserverBatchesPage.tsx) 的页头/空态新建按钮、[`NameserverBatchPage.tsx`](../../apps/web/src/pages/NameserverBatchPage.tsx) 的“新建变更/发起新的变更/重试未成功项” | “新建”类链接改为 `/domains`；“重试未成功项（N）”沿用 `failed`/`unknown`/`skipped` 结果过滤与前 500 个截断，改为一次性路由 state 带入域名 ID 并自动打开弹窗（见下文决策），不再拼接 `/nameservers/change?domains=...` |
| 已选域名详情补齐 | [`api/client.ts`](../../apps/web/src/api/client.ts) `getDomain`、`useQueries`（沿用原向导对缺失已选 ID 的单域名查询），`DomainDetail` 扩展 `DomainSummary` | 重试带入等场景下，缺失摘要的已选 ID 按需查询并补入 `selectedDetails`；不新增批量查询接口；详情读取失败只在弹窗内提示与重试，不阻断列表 |
| 选择预览与结果 | 共享 `StatusBadge`、`AccountStatusBadge`、`ProviderBadge`、`Alert`/`callout`、`Icon`、`ToastProvider` | 确认步骤继续复用状态徽标与既有风险/错误样式，不新增状态色或图标族 |

## 目标与范围

- 取消独立的“名称服务器变更”页面与侧栏入口，把批量变更入口放回用户组织操作对象的位置：域名列表。
- 用户先在域名列表中通过任意既有方式勾选一批域名（行复选框、表头全选本页、批量条“选择范围”菜单的反选本页/反选当前筛选结果/全选或仅选当前筛选结果、按清单勾选、行右键或悬停气泡勾选、跨页/跨筛选保留；详见 [SPEC-0056](../specs/0056-table-selection-scope.md)），再从批量条“变更名称服务器”打开两步弹窗：填写目标名称服务器 → 确认执行计划并创建批次。
- 批次创建成功仍跳转 `/nameservers/batches/:id`，批次详情、进度、暂停/停止/继续剩余批次、重试未成功项与历史列表语义全部保持不变。
- 非目标：不修改服务端接口、数据库、批次状态机、DNSSEC 校验与确认码、注册商适配器、权限或配置；不改变域名列表的筛选、排序、分页、选择、导出与注册局查询语义；不改变单域名详情抽屉内的名称服务器编辑与 DNSSEC 关闭；不把“变更名称服务器”加入行右键菜单/悬停气泡或卡片动作。

## 选择与动作作用域

| 维度 | 行为 |
| --- | --- |
| 默认选择 | 空选；未勾选域名时批量条不出现，域名页头不再提供无选择的“变更名称服务器”主按钮 |
| 选择方式 | 行/卡片复选框、表头/卡片本页全选、批量条“选择范围”菜单（反选本页、反选当前筛选结果、全选/取消当前筛选结果、仅选当前筛选结果）、按清单勾选、行右键或悬停气泡勾选；跨页、跨筛选保留已选 |
| 筛选/搜索 | 只缩小可见列表，不清空或改变已选；批量条继续显示“已选 N 个域名 · 当前筛选内 Y 个 · 筛选外 Z 个” |
| 动作范围 | 批量条“变更名称服务器”打开弹窗的作用域恒为全部已选域名（含当前筛选外、当前页外与仅看已选视图中的选中项）；弹窗摘要、`POST /nameservers/plan` 与 `POST /nameservers/batches` 的 `domainIds`、最终批次清单使用同一集合 |
| 默认选择当前筛选结果 | 默认空选；用户通过表头/卡片本页选择或按清单勾选显式选择，需要跨页选择当前筛选结果时使用“更多操作”或批量条“选择范围”菜单的显式动作（保留筛选外已选），需要仅处理当前筛选结果时使用“仅选当前筛选结果（M）”（存在筛选外已选时显示） |
| 上限 | 单次最多 `MAX_NAMESERVER_SELECTION = 500`；列表中勾选超过 500 时仍可打开弹窗查看并看到阻断提示，但“生成执行计划”禁用且不发请求；按清单勾选继续按既有规则阻止超过 500 |
| 重试带入 | 批次详情“重试未成功项（N）”按结果顺序取 `failed`/`unknown`/`skipped` 前 500 个 ID 替换域名页选择并自动打开弹窗；超过 500 时沿用现有提示“已带入前 500 个；其余请分次重试。” |

## 交互与状态

### 入口与关闭

- 域名页仅在 `selected.size > 0` 时渲染批量条；`变更名称服务器` 按钮保持主按钮样式与图标，`aria-haspopup="dialog"`，点击只打开弹窗，不改变 URL、不导航、不清空选择。
- 打开弹窗外壳复用 `Dialog`：标题“变更名称服务器”，说明包含本次已选域名数量与“真实账号会调用注册商 API 并回读结果”；X、取消、Esc（未在请求中）关闭弹窗，焦点回到批量条触发按钮，已选集合与列表筛选/分页/滚动保持。
- 计划生成或批次创建请求进行中通过 `closeDisabled` 禁用 X/遮罩/Esc 关闭，防止重复提交或丢失进行中的请求；错误返回后可正常关闭或修改重试。
- 每次重新打开从第 1 步开始，清空目标 NS 输入、校验错误与旧计划；切换到第 2 步时将弹窗正文滚到顶部并把焦点移到步骤标题，关闭后回焦批量条按钮。

### 第 1 步：目标名称服务器

- 步骤条显示两步：“目标名称服务器”“确认执行计划”。
- 沿用原向导目标输入：默认 2 行，2–6 个合法 FQDN，行内 `field-error` 与底部 `generalError`，可添加/移除行；`validateTargetNameservers` 规则不变（小写、去重、不接受 IP 等）。
- 仅在全部已选域名为 Mock 账号时显示示例预设；存在任一 live 账号域名时隐藏预设并显示既有说明 callout。
- 右侧/顶部影响摘要显示：已选域名（`selected.size`）、可变更（已加载详情数）、目标 NS（非空输入数）、执行批次（`batchCount(可变更数)`）；原有的跨页/跨筛选与读取中/读取失败提示改为弹窗内摘要说明。
- 阻断与加载状态：
  - 已选超过 500：显示危险提示与减少选择指引，禁用“生成执行计划”，不调用 `/nameservers/plan`。
  - 已选域名详情读取中：摘要显示“正在读取已选域名…”，禁用生成计划。
  - 部分已选域名详情读取失败：显示“部分已选域名无法读取”与“重试读取”，禁用生成计划；可关闭弹窗返回列表调整选择。
- 主管道：点击“生成执行计划”调用 `usePlanNameservers`（`{ domainIds: 全部已选 ID, targetNameservers: 校验后的值 }`）；成功后保存计划进入第 2 步并清空确认勾选/DNSSEC 勾选/旧创建错误；失败显示 `batchErrorMessage`，停留第 1 步并保留输入。

### 第 2 步：确认执行计划

- 沿用原确认页：目标 NS 与可变更/跳过数量提示、风险列表（含 DNSSEC 风险码）、无风险成功提示、逐域名对比表（域名、当前 NS、目标 NS、域名状态、账号状态、资格；当前/新增 NS 标记、未知当前 NS 文案与状态徽标不变）。
- 存在 eligible 项 DNSSEC 风险码时显示必选复选框“我已知晓 DNSSEC 可能导致解析中断的风险，并确认已在注册商/DNS 侧完成关闭或密钥迁移准备”；未勾选时禁用创建按钮，提交时携带去重后的 `acknowledgedRiskCodes`。返回修改或重新生成计划清空勾选。
- 底部固定操作区（共享 `.modal-footer`）包含底部确认勾选“我已确认将修改 {eligible} 个域名的名称服务器（共 {selectedCount} 个已选，分 {plannedBatches} 批执行）”、次按钮“上一步修改”与主按钮“创建批次并执行 {eligible} 个变更（{plannedBatches} 批）”。
- 创建按钮仅在确认勾选、DNSSEC 必选勾选（如需要）、`eligible > 0`、存在可执行批次且无请求进行中时可用；禁用时通过文案/`title` 说明原因。
- 创建调用 `useCreateNameserverBatch`（`domainIds: 全部已选 ID`、`targetNameservers: plan.targetNameservers`、按需 `acknowledgedRiskCodes`）并带新建 `Idempotency-Key`；成功显示既有 Toast“批次已创建，正在打开执行详情…”并跳转 `/nameservers/batches/:id`。
- 失败：显示 `batchErrorMessage` 与“打开批次历史”链接；`409 BATCH_RUN_ACTIVE` 同时显示既有“已有活动批次”Toast；停留第 2 步并保留计划与勾选，允许关闭或重试（服务端幂等键与批次状态机保证不重复写入）。

### 批次历史/详情入口衔接

- 批次历史页头与空态“新建名称服务器变更”改为跳转 `/domains`（可通过列表勾选后再从批量条进入弹窗）。
- 批次详情页头“新建变更”、终态“发起新的变更”改跳 `/domains`；不自动预选或打开弹窗。
- “重试未成功项（N）”按原逻辑收集未成功域名 ID（最多 500 个），通过 `navigate("/domains", { state: { selectDomainIds, openNameserverChange: true } })` 跳转；域名页挂载时消费并立即 `replace` 清空该 state：
  - 用去重后的 ID 替换当前选择并自动打开弹窗；缺失项在域名页通过 `getDomain` 补齐详情（弹窗可显示读取中/失败重试）。
  - 刷新页面不会重复触发带入或自动打开弹窗。
- 旧地址 `/nameservers/change` 通过路由 `<Navigate to="/domains" replace />` 重定向到域名列表；不保留旧查询参数解析。
- 侧栏“操作”分组保留“注册局查询 / 批次历史 / 账号”；不再出现“名称服务器变更”。

### 重试带入与创建批次机制图

```mermaid
flowchart TD
  A["域名列表勾选域名（含跨页/筛选外已选）"] --> B{"已选数量 > 0?"}
  B -->|"否"| B0["不渲染批量条，页头无变更名称服务器按钮"]
  B -->|"是"| C["点击批量条「变更名称服务器」"]
  C --> D["打开批量变更弹窗 · 第 1 步 目标名称服务器"]
  D --> E{"已选 ≤ 500 且详情加载完成?"}
  E -->|"否"| E0["显示阻断/加载/错误重试，禁用生成执行计划"]
  E -->|"是"| F["校验 2–6 个 FQDN → POST /nameservers/plan"]
  F -->|"失败"| F0["弹窗内错误，保留输入并停留第 1 步"]
  F -->|"成功"| G["第 2 步 确认执行计划（对比表 / 风险 / DNSSEC / 确认勾选）"]
  G --> H["POST /nameservers/batches + Idempotency-Key"]
  H -->|"失败"| H0["弹窗内错误与批次历史链接，保留计划"]
  H -->|"成功"| I["关闭弹窗并跳转 /nameservers/batches/:id"]
```

```mermaid
sequenceDiagram
  actor U as 用户
  participant B as 批次详情页
  participant D as 域名列表页
  participant Q as GET /domains/:id
  participant S as 服务端
  U->>B: 点击“重试未成功项（N）”
  B->>B: 过滤 failed/unknown/skipped 并截取前 500 个 ID
  B-->>D: navigate('/domains', state={selectDomainIds, openNameserverChange:true})
  D->>D: 读取 state，replace 清空；替换已选集合并打开弹窗
  D->>Q: 对缺失摘要的已选 ID 查询详情
  Q-->>D: 补入 selectedDetails（失败时弹窗内重试）
  U->>D: 填写目标 NS → 生成计划 → 确认执行
  D->>S: POST /nameservers/plan → POST /nameservers/batches
  S-->>D: 批次创建成功
  D-->>U: 跳转 /nameservers/batches/:id，由批次详情驱动执行
```

## 关键决策与替代方案

- **移除独立页并重定向（采用）**：域名页已具备完整选择能力，独立向导第 1 步是重复选择器，且侧栏入口会绕开列表选择；旧地址重定向保证旧书签落到可用入口。替代方案“保留独立页仅隐藏入口”会长期维护两套选择/入口与漂移文案，不采用。
- **批量条直接按钮 + 两步弹窗（采用）**：选择完成后一步打开弹窗，不新增“批量操作”二级菜单，不把已存在的批量动作藏进下拉；弹窗使用共享 `Dialog` 固定头尾，适合目标 NS 与确认计划这类短流程，避免整页跳转丢失列表上下文。替代方案“收敛为批量操作下拉菜单”多一次点击且改动既有批量条；用户确认采用直接按钮。
- **动作范围恒为全部已选（采用）**：与域名页现有批量条、导出已选和注册局查询一致；通过已选总数与“不在当前结果”计数明确作用域，不在弹窗内隐式收窄到当前筛选结果。替代方案“自动只处理当前筛选可见行”会让隐藏已选计数与主按钮文案不一致，不采用。
- **重试带入改用路由 state 一次性交接（采用）**：原 `/nameservers/change?domains=id,...` 在 500 个 UUID 时 URL 约 18KB，超过 Node 默认 16KB 请求头上限，刷新/直达会失败；React Router 同源导航 `location.state` 不进入 URL，域名页消费后立即 `replace` 清空，效果仍为“跳到 `/domains` 并自动预选 + 打开弹窗”。替代方案“继续把 ID 列表放入 URL”存在长 URL 刷新失败，不采用；后续若需要可分享的选择链接应另设计短 token，不列入本规格。
- **复用既有向导校验/计划/DNSSEC/批次创建，不新增 API**：服务端 `plan`/`batches` 契约与批次状态机已验证；前端只重排入口与容器，减少行为漂移。弹窗内复用既有 `.diff-table` 对比表与向导原语，不新建近似表格。
- **长任务控制语义保持不变**：本弹窗只负责目标 NS 与创建前确认，不在弹窗内执行或轮询批次；创建后的暂停/停止/继续剩余批次、重试未成功项仍由现有批次详情页与历史页提供，语义与 SPEC-0018 一致，无新增控制项。
- **详情补齐复用单域名查询**：不为此新增批量详情接口；原向导已对缺失已选 ID 使用 `getDomain`，本次沿用并由域名页统一补齐，保证其他批量动作（如注册局查询）也能取到域名。

## 失败与回滚

- 详情读取失败保留列表与选择，只在弹窗内提示并可重试；生成计划失败保留输入与选择；创建失败保留计划、勾选与选择，可重试或关闭。请求进行中禁止关闭弹窗以防重复提交。
- 关闭/取消弹窗不修改域名列表选择、筛选、排序、分页、视图与滚动位置；仅创建成功跳转批次详情时离开域名页（与旧向导一致）。
- 纯前端入口与容器调整；不改服务端、数据库、权限、注册商写入或本地存储偏好。按文件回退（恢复独立页与链接、移除弹窗组件/路由重定向/state 交接）即可恢复旧行为，无需数据迁移或清理。
- 不触碰既有未跟踪草稿、真实数据库与用户运行模式；验收使用隔离实例，实际入口按原模式加载新构建并复核。

## 验收要点

- 1280/1440 桌面与 390/320 窄屏：弹窗在桌面宽度内居中、头尾固定正文可滚；窄屏沿用共享全屏模态，对比表只在 `.diff-scroll` 内横滚，页面无横向溢出，按钮可达、焦点可见。
- 选择到动作链路：跨页/跨筛选勾选后只点一次批量条按钮即可打开弹窗；摘要已选/可变更/批次计数与最终 `plan`、创建批次请求 `domainIds` 完全一致（含筛选外已选）。
- 阻断与失败路径：超过 500 阻断、详情读取失败重试、校验错误、计划/创建失败、已有活动批次、DNSSEC 风险未勾选与确认未勾选均按契约表现且保留已填内容。
- 旧入口与历史页：侧栏无“名称服务器变更”，`/nameservers/change` 重定向 `/domains`，历史/详情“新建”跳列表，“重试未成功项”自动预选并打开弹窗、刷新不重复触发。
- 自动化与交付：`pnpm check`、`pnpm build`（含首屏预算）、改动文件 Biome、隔离浏览器走查与实际入口 `http://127.0.0.1:8765/` 保模式加载验证；详见 [SPEC-0055](../specs/0055-domain-bulk-nameserver-change.md)。
