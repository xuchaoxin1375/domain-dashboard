## SPEC-0055 域名列表批量变更名称服务器弹窗

- 状态：Implemented（2026-12-28 用户确认：移除独立页并重定向、批量条直接按钮 + 弹窗、批次历史新建跳列表、重试预选未成功域名并自动打开弹窗；实现与验证完成，AC-01–AC-12 VERIFIED；用户已验收）
- 日期：2026-12-28
- 关联：[域名列表批量变更名称服务器弹窗设计](../design/domain-bulk-nameserver-change.md)、[设计令牌与组件规则](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[名称服务器批量执行与服务端批次历史](../design/nameserver-batch-execution.md)、[DNSSEC 控制与 NS 变更防护](../design/dnssec-control.md)

### 目标与用户结果

- 目标：取消独立的“名称服务器变更”页面与侧栏入口，改为在域名列表勾选域名后从批量条打开“批量变更名称服务器”弹窗，完成目标 NS 填写、影响预览、风险确认与批次创建。
- 用户/角色：在桌面或窄屏 Web 与 Electron 中筛选、管理域名的本地管理员。
- 成功结果：
  - 域名页头不再提供无选择的“变更名称服务器”主按钮；侧栏不再显示“名称服务器变更”；访问旧地址 `/nameservers/change` 重定向到 `/domains`。
  - 在域名列表通过任一既有方式勾选一批域名后，批量条出现“变更名称服务器”按钮；点击打开两步弹窗（目标名称服务器 → 确认执行计划），不再跳转独立页面。
  - 弹窗动作范围与当前全部已选域名一致（含跨页、跨筛选与当前结果外已选）；超过 500 个时明确阻断；真实账号仍走注册商 API 写入与回读，批次创建后跳转批次详情。
  - 批次历史/详情页保留；“新建变更”类入口跳转域名列表；“重试未成功项”带入未成功域名并自动打开弹窗。

### 范围

- 包含：
  - `apps/web/src/components/NameserverChangeDialog.tsx`：由原向导第 2、3 步抽取的两步弹窗（目标 NS 校验/预设/Mock 与 live 区分、影响摘要、生成计划、风险与 DNSSEC 确认、确认勾选、对比表、创建批次、错误与请求中防关闭、成功跳转批次详情）；复用共享 `Dialog` 与既有 `.stepper`/`.wizard-*`/`.diff-table`/`.alert`/`.callout` 原语。
  - `apps/web/src/pages/DomainsPage.tsx`：批量条“变更名称服务器”改为打开弹窗；移除页头“变更名称服务器”主按钮与 `startWizard`；接入弹窗选中集合（`selected` 全部 ID 与 `selectedDetails`）与缺失详情补齐；消费一次性路由 state 的预选并自动打开弹窗；请求/计划使用全部已选 ID。
  - `apps/web/src/App.tsx`、`apps/web/src/components/AppShell.tsx`：移除 `NameserverWizardPage` 懒加载与页面路由；`/nameservers/change` 重定向 `/domains`；侧栏“操作”分组移除“名称服务器变更”，删除对应面包屑。
  - `apps/web/src/pages/NameserverBatchesPage.tsx`、`apps/web/src/pages/NameserverBatchPage.tsx`：新建类入口跳 `/domains`；“重试未成功项（N）”通过路由 state `{ selectDomainIds, openNameserverChange: true }` 跳转 `/domains`，保留前 500 截断与既有提示文案。
  - `apps/web/src/styles.css`：新增作用域 `.ns-change-dialog` 仅用于弹窗宽度与内嵌向导布局（取消嵌套卡片边框/摘要 sticky、底栏接入共享 `.modal-footer`），不新增表格/单元格样式；移除仅供独立向导页使用的无引用样式（若确认无其他使用方）。
  - 自动化测试：新增/扩展纯函数与页面测试覆盖重试 state 解析/去重/截断、旧路由重定向或入口清理、弹窗步骤/校验/阻断/请求载荷（以现有测试框架能力为准）；既有测试回归。
  - 文档同步：本 spec、设计说明、`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/console-redesign.md`（如涉及入口/导航当前事实）、`docs/design/nameserver-batch-execution.md`（入口与路径变更说明）、`README.md` 与 `docs/specs/README.md`。
- 不包含：
  - 不修改服务端 API（`/nameservers/plan`、`/nameservers/batches` 等）、数据库表/迁移、批次状态机、节流、DNSSEC 服务端校验、注册商适配器、权限或配置项；不改 OpenAPI 契约。
  - 不改变域名列表筛选/排序/分页/选择/导出/注册局查询/卡片与视图切换语义；不改变单域名详情抽屉内的 NS 编辑与 DNSSEC 关闭。
  - 不在行右键菜单/悬停气泡/卡片动作中新增“变更名称服务器”，不新增“默认全选筛选结果”或新的选择模式；不新增批量详情接口；不设计可分享的选择链接。
  - 不改变批次详情/历史页的暂停、停止、继续剩余批次、重试未成功项的业务语义与页面结构（仅调整入口链接）。
- 后续阶段：无。
- 支持范围：现有 Web 与 Electron 共用的现代浏览器；桌面 1280/1440 与窄屏 390/320；键盘与触屏；局域网 HTTP 与现有认证模式；无新平台或数据格式。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 域名页默认空选；搜索/筛选只缩小可见列表，不清空或改变已选；批量条显示全局已选与不在当前结果数量。弹窗摘要、`POST /nameservers/plan` 与 `POST /nameservers/batches` 的 `domainIds`、最终批次清单使用同一个全部已选集合（含跨页/筛选外已选），不因当前筛选/可见行数改变。
  - 单次选择上限 `MAX_NAMESERVER_SELECTION = 500`；超过时弹窗显示阻断提示并禁用“生成执行计划”，不发 plan/create 请求；按清单勾选沿用既有上限规则。
  - 弹窗步骤固定为两步“目标名称服务器 / 确认执行计划”；目标 NS 校验沿用 `validateTargetNameservers`（2–6 个合法 FQDN，小写、去重、不接受 IP）；存在任一 live 账号域名时隐藏 Mock 示例预设并显示说明，全部为 Mock 时才显示预设。
  - 计划成功后才进入确认步骤；创建按钮仅在确认勾选、存在 DNSSEC 必选风险时已勾选、`eligible > 0`、可执行批次数 > 0 且无请求进行中时可用；提交 `acknowledgedRiskCodes` 仅包含计划中 eligible 项命中的 DNSSEC 风险码；创建请求携带新建 Idempotency-Key。
  - 计划/创建请求进行中禁用弹窗关闭（X/遮罩/Esc）防重入；失败保留输入、计划与勾选并显示可读错误（`BATCH_RUN_ACTIVE` 额外 Toast）；成功 Toast 后跳转 `/nameservers/batches/:id`。
  - `Dialog` 状态：取消/X/Esc 关闭后回焦批量条“变更名称服务器”按钮，保留域名页选择、筛选、排序、分页、视图与滚动；重新打开重置为第 1 步与空目标输入/校验/旧计划；步骤切换正文回顶并聚焦步骤标题。
  - 批次历史/详情新建类链接目标为 `/domains`；重试未成功项保持 `failed`/`unknown`/`skipped` 过滤与结果顺序，截取前 500 个；通过 React Router `location.state` 一次性带入，域名页消费后立即 `replace` 清空，刷新不重复预选/打开；缺失详情用 `getDomain` 补齐，读取中/失败时禁用生成计划并提供重试。
  - `/nameservers/change` 重定向到 `/domains`（`replace`）；侧栏“操作”分组保留“注册局查询 / 批次历史 / 账号”；域名页头不再出现“变更名称服务器”按钮；批量条其他动作与行右键/悬停气泡五项动作不变。
  - `.diff-table` 为既有只读对比表，确认步骤仅在 `.diff-scroll` 内横滚；不新增 `.data-table`、近似表格或私有单元格样式；表格/域名表本身不改列宽、选择列、粘性列或偏好键。
- 错误与恢复：
  - 已选详情读取失败：弹窗内提示“部分已选域名无法读取”与重试入口并禁用生成计划；列表与选择保持，可取消关闭后调整选择。
  - 计划失败停留第 1 步并保留目标输入；创建失败停留第 2 步并保留计划与勾选，可重试或通过“打开批次历史”离开；关闭弹窗不产生任何批次或写入。
  - 旧地址访问重定向到 `/domains`；历史页重试引入的无效/缺失域名不会导致页面崩溃，缺失详情读取失败走弹窗重试路径。
- 质量目标：1280/1440 桌面弹窗完整位于视口内（固定头尾、正文滚动）；390/320 复用共享全屏模态，页面无横向溢出，对比表仅自身容器横滚，底部操作与确认勾选可达；键盘可完成打开/填写/生成/确认/创建/关闭，焦点可见并回焦；浏览器控制台错误 0，服务端无本次引入异常；`pnpm check` 与 `pnpm build`（含首屏预算）通过。
- 正确结果依据：
  - 2026-12-28 用户确认：移除独立页并重定向 `/domains`；域名列表批量条直接按钮打开弹窗（不改为下拉菜单），移除页头主按钮；批次历史/详情“新建”跳列表，“重试未成功项”预选未成功域名并直接打开弹窗。
  - 既有契约：[名称服务器批量执行设计](../design/nameserver-batch-execution.md)、[DNSSEC 控制与 NS 变更防护设计](../design/dnssec-control.md)、共享 `Dialog` 与前端表格规范、域名页既有选择/批量条/`DomainListPasteDialog` 行为。

### 验收条件

- AC-01 [MUST]：Given 打开任意页面（桌面与窄屏），When 检查导航、旧地址与域名页头，Then 侧栏“操作”分组不再出现“名称服务器变更”且保留“注册局查询 / 批次历史 / 账号”；访问 `/nameservers/change`（含带查询参数）重定向到 `/domains`；域名页头不再渲染“变更名称服务器”主按钮，账号入口组与导出按钮保持；域名页未勾选任何域名时不渲染批量条与变更入口，控制台错误 0。
- AC-02 [MUST]：Given 域名列表已勾选 N（N≥1）个域名，When 查看并点击批量条“变更名称服务器”，Then 不改变 URL/不导航，打开复用共享 `Dialog` 的两步弹窗，标题与说明显示已选数量，步骤条为“目标名称服务器 / 确认执行计划”；步骤 1 显示 2 行默认目标 NS 输入与摘要（已选 N、可变更、目标 NS、执行批次）；全部 Mock 时显示示例预设，存在任一 live 账号域名时隐藏预设并显示 live 说明；关闭（X/取消/Esc）后回到域名页并回焦批量条触发按钮，已选集合、筛选、排序、分页、视图与滚动保持。
- AC-03 [MUST]：Given 用户通过筛选、分页、表头全选当前页、按清单勾选、行右键或悬停气泡等方式勾选域名，且已选中包含当前结果外/其他页域名，When 从批量条打开弹窗并填写合法目标 NS 后点击“生成执行计划”，Then `POST /nameservers/plan` 请求体 `domainIds` 与全部已选 ID 集合完全一致（自然路径，不要求先清除/反选已选），目标 NS 与校验值一致；弹窗摘要与批量条“已选 N · 其中 M 不在当前结果”一致；继续确认并创建时 `POST /nameservers/batches` 的 `domainIds` 与批次数/摘要一致；仅筛选可见行不改变动作范围。
- AC-04 [MUST]：Given 已打开弹窗且已选 ≤500 个域名，When 输入非法/重复/为空的数量或格式等目标 NS 并提交，Then 行内错误与/或通用错误按 `validateTargetNameservers` 规则显示、不发 plan 请求、保留输入；When 修正为 2–6 个合法 FQDN 且域名详情加载完成，Then 调用 plan 成功后进入步骤 2，对比表展示所有已选域名的当前 NS、目标 NS、域名状态、账号状态与资格，风险列表与可变更/跳过数量正确；点击“上一步修改”保留目标 NS 输入。
- AC-05 [MUST]：Given plan 中 eligible 项命中 DNSSEC 风险码，When 停留在确认步骤，Then 显示 DNSSEC 必选确认复选框；未勾选或未勾选底部确认时创建按钮禁用并显示原因；勾选后创建请求携带全部必需的 `acknowledgedRiskCodes`。Given 无 DNSSEC 风险，Then 不显示额外复选框，请求省略该字段；未勾选底部确认仍禁用创建；`eligible=0` 无可执行批次时创建按钮禁用。
- AC-06 [MUST]：Given 确认步骤条件均满足且无请求进行中，When 点击创建批次，Then 显示进行中忙态且不可重复提交（X/遮罩/Esc 关闭被禁用），成功显示“批次已创建，正在打开执行详情…”Toast 并跳转 `/nameservers/batches/:id`，批次详情按既有流程驱动执行；Given 创建失败（含 `BATCH_RUN_ACTIVE`、`DNSSEC_ACK_REQUIRED` 或其他错误），Then 停留确认步骤并显示可读错误与“打开批次历史”链接（活动批次同时显示既有 Toast），保留计划与勾选可重试；plan/create 进行中均不能关闭弹窗。
- AC-07 [MUST]：Given 域名列表当前已选超过 500 个域名，When 点击批量条“变更名称服务器”，Then 弹窗显示超过单次上限的危险提示与减少选择指引，“生成执行计划”禁用且不发起 plan/create 请求；按清单勾选仍按既有规则阻止超过 500。
- AC-08 [MUST]：Given 弹窗已打开或已完成计划生成，When 关闭弹窗并重新打开，Then 每次重新打开都从步骤 1 开始且目标 NS 输入为空、无残留校验错误/计划/勾选；步骤切换时正文滚动回顶部且焦点移到步骤标题；请求进行中关闭被禁用；关闭后域名页选择保持不变，Tab 焦点顺序可完成关闭/填写/添加移除行/生成计划/返回/勾选确认/创建，焦点环可见。
- AC-09 [MUST]：Given 在批次历史页或批次详情页，When 点击“新建名称服务器变更”“新建变更”“发起新的变更”，Then 跳转 `/domains` 且不自动预选或打开弹窗。Given 批次详情存在失败/未知/未执行项，When 点击“重试未成功项（N）”，Then 按结果顺序取前 min(N,500) 个 ID 通过路由 state 跳转 `/domains`，自动替换已选集合并打开弹窗，弹窗摘要/后续 plan 请求 `domainIds` 与这些 ID 一致；N>500 时显示既有“已带入前 500 个；其余请分次重试。”提示；域名页消费后清空路由 state，刷新不重复预选或自动打开弹窗。
- AC-10 [MUST]：Given 重试带入或其他方式预选的域名在当前已选详情中缺失，When 打开弹窗，Then 按需调用 `GET /domains/:id` 补齐详情并在读取中显示加载提示、禁用生成计划；读取失败时显示“部分已选域名无法读取”与重试入口且不崩溃、不清空列表或选择；重试成功后恢复可生成计划。
- AC-11 [MUST]：Given 在 1280/1440 桌面与 390/320 窄屏打开弹窗并进入确认步骤（含多行域名对比表），When 检查布局、滚动与可达性，Then 桌面弹窗宽度受视口约束、头尾固定且正文滚动，底部确认勾选与主/次按钮始终可见可操作；窄屏沿用共享全屏模态，弹窗/页面无横向溢出，对比表仅在 `.diff-scroll` 内横向滚动；弹窗内不出现嵌套卡片边框/摘要 sticky 冲突，不新增近似表格/私有单元格样式；键盘 Tab/Shift+Tab 不逃出模态，关闭后回焦批量条按钮，浏览器控制台错误 0。
- AC-12 [MUST]：Given 实现与文档完成，When 运行 `pnpm check`、`pnpm build`（含首屏预算）、改动文件 Biome，并执行隔离实例浏览器走查与实际入口 `http://127.0.0.1:8765/` 保模式加载新构建，Then 自动化与构建通过（若全仓 `pnpm check` 仅被既有未跟踪草稿阻塞则如实记录并单独运行 typecheck/test）；文档/索引同步且不再保留独立向导页当前入口事实；实际入口保持 `running=true`/`status=ok`/`mode`/`bindHost`/`port`/`authMode` 与改动前一致、`buildChanged=false`、health `webBuildId` 与 dist 一致、页面与控制台/服务端日志无本次引入异常；未触碰既有未跟踪文件与真实数据；验收前不提交，待用户验收后按仓库规范收口。

### 风险与恢复边界

- 影响面：域名列表批量条与选择/详情补齐、路由与侧栏导航、批次历史/详情入口链接、弹窗组件与向导样式；不涉及服务端、数据库、权限、API 契约或部署。
- 风险等级：L1（纯前端入口重组与弹窗容器复用，保留既有校验/计划/创建/批处理语义；重试 state 交接为同源 SPA 内部流程，无服务端写入扩大）。
- 恢复边界：按文件回退即可恢复原独立向导页与入口链接；无需数据迁移、清理或偏好键重置；弹窗内 plan 为只读，create 写入沿用既有批次接口与幂等键。

### 设计说明

见 [域名列表批量变更名称服务器弹窗设计](../design/domain-bulk-nameserver-change.md)（含参考实现与复用清单、选择与作用域矩阵、弹窗两步交互与状态、重试交接机制图、关键决策/替代方案与失败回滚）。

### 任务

- T-01：弹窗组件抽取与两步流程实现
  - AC：AC-02、AC-04、AC-05、AC-06、AC-07、AC-08、AC-11
  - 依赖：无
  - 范围：`apps/web/src/components/NameserverChangeDialog.tsx`、`apps/web/src/styles.css`、向导提取相关测试
  - 完成：两步弹窗含目标 NS 校验/预设/摘要/上限阻断/详情加载状态、确认步骤风险/DNSSEC/确认/对比表/创建与错误恢复、与共享 `Dialog` 三段式及回焦/防关闭/焦点切换契约一致
  - 验证：`pnpm check`、`pnpm test`、`pnpm build`、隔离实例浏览器走查 1280/1440/390/320
  - 证据：E1（自动化）、E2（隔离浏览器，`results.json` 46/46、`ac10-results.json` 3/3 与 `ac06-results.json` 5/5）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：域名列表接入与旧入口移除
  - AC：AC-01、AC-02、AC-03、AC-09、AC-10
  - 依赖：T-01
  - 范围：`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/App.tsx`、`apps/web/src/components/AppShell.tsx`、`apps/web/src/pages/NameserverBatchesPage.tsx`、`apps/web/src/pages/NameserverBatchPage.tsx` 与相关测试
  - 完成：批量条打开弹窗并传入全部已选；移除页头按钮/独立页/侧栏项/对应面包屑；`/nameservers/change` 重定向；历史/详情新建跳 `/domains`；重试经路由 state 预选并自动打开弹窗且消费后清空；缺失详情补齐与加载/失败状态
  - 验证：web 测试 + 隔离实例浏览器走查作用域/重试/重定向回归
  - 证据：E1（`nameserver-change.test.ts` 4 项与全量 web 222 项）、E2（隔离浏览器作用域/重试/详情失败重试）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档同步、门禁与实际入口交付验证
  - AC：AC-11、AC-12
  - 依赖：T-01、T-02
  - 范围：本 spec、设计说明、`DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md`、`docs/design/console-redesign.md`、`docs/design/nameserver-batch-execution.md`、`README.md`、`docs/specs/README.md`、验证证据
  - 完成：文档与实现一致且无旧“独立向导页入口”当前事实；全量/受影响门禁通过并记录真实命令与退出码；隔离实例与 8765 实际入口保模式加载检查完成；验收前不提交
  - 验证：`pnpm check`、`pnpm build`、改动文件 Biome、`node scripts/ops.mjs status --json`、实际入口探针与日志核对
  - 证据：E1（`pnpm-test.log` 退出码 0、shared 14/83、server 72/523+2 skipped、desktop 5/21、web 46/222、ops 30/30、windows 5/5、electron 6/6；`pnpm-build.log` 退出码 0、首屏预算通过 `assets/index-OgabJnj8.js` 373.14 kB minified / 114.79 kB gzip、CSS `assets/index-D5gUjjKb.css`；`pnpm-check.log` 退出码 1 仅因既有未跟踪草稿 `prototype/filter-popover-draft.html` 的 8 条 Biome error（7 `useValidAnchor` + 1 `useAriaPropsSupportedByRole`），typecheck 在 check 中通过；改动文件 Biome 0 error）、E2（隔离实例 8799 独立数据/Mock 3 账号 1000 域名：`results.json` 46/46 通过，计划/创建请求体断言含跨筛选隐藏已选 2 个 ID、500 上限阻断 600、DNSSEC 风险 fixture 的必选勾选与 `acknowledgedRiskCodes`、重试预选自动打开弹窗且刷新不重开、1440/390/320 布局与底部按钮不截断且 diff 表仅自身横滚；`ac10-results.json` 3/3 覆盖读取中加载提示/禁用、失败重试错误与恢复；`ac06-results.json` 5/5 覆盖 plan/create 进行中忙态与禁用关闭、`BATCH_RUN_ACTIVE` 停留确认步骤、错误与批次历史链接、既有 Toast、失败后可重试；console/page errors 与预期外 badResponses 均 0（仅显式注入的详情 500 与创建 409 预期资源错误单列）；关键截图 `desktop-1280-dialog-step1.png`、`desktop-1280-dialog-validation.png`、`desktop-1280-dialog-step2.png`、`desktop-1280-dialog-overlimit.png`、`desktop-1440-dialog-step2.png`、`narrow-390-dialog-step2.png`、`narrow-320-dialog-step1.png`、`narrow-320-dialog-step2.png` 已实际查看并据此修复窄屏底栏按钮截断；隔离实例已停止、8799 不可达）、E3（DESIGN/README/frontend-table-design/table README/console-redesign/nameserver-batch-execution/domain-account-entry/domain-row-context-menu 已同步当前事实，旧独立向导仅保留在历史规格/原型记录）、E4（实际入口 `http://127.0.0.1:8765/` 通过隐藏启动器 `launch_restart_final.mjs` 保模式重启：`node scripts/ops.mjs status --json` 为 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，server PID 17904 `MainWindowHandle=0`；`prod-entry-check-final.json` 与 `prod-8765-login-final.png`：health `webBuildId=my70ppvm-b5847cca` 与 dist meta/实际入口 meta 一致，登录页 HTTP 200、密码输入 1、控制台/页面错误 0、≥400 响应 0；CSS 含 `.ns-change-dialog` 且不含旧 `.picker-toolbar`，DomainsPage chunk 含弹窗接线不含旧 `/nameservers/change?domains`；`data/server-live-20261228-ns-dialog-final.*.log` 无 5xx 或 error 级日志；未触碰既有未跟踪 `docs/references/`、`prototype/filter-popover-draft.html` 与真实数据。证据目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\domain-ns-dialog-evidence`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认移除独立页并重定向；既有侧栏导航契约 | `App.tsx`、`AppShell.tsx`、`DomainsPage.tsx` | 单测/静态检查 + 隔离浏览器导航与重定向 | E2 `results.json`（侧栏/页头/重定向/无批量条） | PASS |
| AC-02 | 用户确认批量条直接按钮 + 弹窗；共享 `Dialog` 契约 | `NameserverChangeDialog.tsx`、`DomainsPage.tsx`、`styles.css` | 隔离浏览器打开/关闭/回焦/布局走查 | E2 `results.json`（打开/两步骤/摘要/回焦/重开重置/取消保留选择） | PASS |
| AC-03 | 域名页现有选择语义与项目作用域门禁；plan/batches API 契约 | `DomainsPage.tsx`、`NameserverChangeDialog.tsx` | 隔离浏览器自然路径 + 读取 plan/create 请求体断言 | E2 `results.json`（隐藏已选 2 个 ID 的 plan/create 请求体一致） | PASS |
| AC-04 | `validateTargetNameservers` 与既有计划契约 | `NameserverChangeDialog.tsx`、`lib/nameservers.ts` | 单测 + 隔离浏览器输入错误/修正/返回上一步 | E2 `results.json`（空输入校验无请求/规范化 NS/步骤标题聚焦/diff 两行） | PASS |
| AC-05 | DNSSEC 控制与 NS 变更防护契约、既有确认勾选 | `NameserverChangeDialog.tsx` | 单测/隔离浏览器（有/无 DNSSEC 风险与勾选状态） | E2 `results.json`（无风险省略 ack、风险 fixture 必选勾选与 ack payload） | PASS |
| AC-06 | 批次创建契约与幂等键、既有错误文案 | `NameserverChangeDialog.tsx`、`api/queries.ts` | 隔离浏览器创建成功/失败/活动批次与防重入 | E2 `results.json`（创建成功跳转、幂等键、Mock 批次完成）与 `ac06-results.json` 5/5（plan/create 进行中忙态且禁用关闭、`BATCH_RUN_ACTIVE` 停留确认步骤保留计划/勾选并显示错误与批次历史链接及既有 Toast、失败后可重试） | PASS |
| AC-07 | `MAX_NAMESERVER_SELECTION=500` 上限与按清单规则 | `DomainsPage.tsx`、`NameserverChangeDialog.tsx`、`DomainListPasteDialog.tsx` | 隔离浏览器超过 500 阻断断言 | E2 `results.json`（6 页×100=600，阻断提示且禁用生成、无 plan 请求） | PASS |
| AC-08 | 共享 `Dialog` 焦点/关闭契约；焦点恢复与步骤切换 | `NameserverChangeDialog.tsx`、`Dialog.tsx` | 隔离浏览器键盘/关闭重开/焦点断言 | E2 `results.json`（首焦标题/步骤切换聚焦/Esc 关闭回焦批量条按钮/重开重置） | PASS |
| AC-09 | 用户确认历史/详情衔接与重试带入；既有未成功项过滤逻辑 | `NameserverBatchesPage.tsx`、`NameserverBatchPage.tsx`、`DomainsPage.tsx` | 单测 + 隔离浏览器重试带入/刷新/入口跳转 | E1 `nameserver-change.test.ts` 4 项；E2 `results.json`（历史/详情链接 `/domains`、失败项预选并自动打开、plan IDs 一致、刷新不重开） | PASS |
| AC-10 | `getDomain` 契约与既有缺失详情读取状态 | `DomainsPage.tsx`、`NameserverChangeDialog.tsx` | 隔离浏览器缺失详情加载/失败重试路径 | E2 `ac10-results.json` 3/3（加载提示+禁用、500 失败提示+禁用+重试恢复；仅预期 500 控制台错误） | PASS |
| AC-11 | 共享 `Dialog` 响应式规则、既有 `.diff-table` 与表格规范 | `NameserverChangeDialog.tsx`、`styles.css` | 隔离浏览器 1280/1440/390/320 截图/量测/键盘 | E2 `results.json` 与截图 `desktop-1280/1440-dialog-*.png`、`narrow-390/320-dialog-*.png`（含修复窄屏底栏截断后重验） | PASS |
| AC-12 | 项目交付门禁与常驻服务规则 | 上述文件与文档 | `pnpm check`/`pnpm build`/Biome/实际入口状态与控制台日志核对 | E1/E3/E4（见 T-03 证据；`pnpm check` 仅既有未跟踪原型文件 8 条 Biome error，其余门禁通过；实际入口保模式加载且日志/控制台无异常） | PASS |

### 规格变更记录

- 2026-12-28：新建 Draft；记录用户确认的三项方案（移除独立页并重定向、批量条直接按钮 + 弹窗、历史新建跳列表与重试预选自动打开弹窗）。
- 2026-12-28：用户确认设计说明与 SPEC-0055，状态更新为 Accepted，进入实现。
- 2026-12-28（实现与验收前自验）：完成弹窗组件、域名列表接线、旧入口移除/重定向、历史/详情跳转与重试 state 预选、缺失详情补齐、样式与文档同步；隔离实例 46/46 + AC-10 3/3 通过，修复窄屏底部按钮在 390/320 截断后重验；`pnpm test`/`pnpm build`/改动文件 Biome 与 8765 实际入口保模式加载验证完成；状态更新为 Implemented，待用户验收后提交。
- 2026-12-28（验收）：用户确认验收通过，按仓库规范提交并同步推送。
