## Spec 开发规范

本仓库采用**规格驱动开发**(Specification-Driven Development, SDD)：涉及功能或行为变化时，先写清可观察的**验收条件**(Acceptance Criteria, AC)和正确结果依据，再拆分任务、实现，并用实际证据验证。交付门禁与风险等级沿用 `ai-verified-delivery` 的等级矩阵；本文件只约定仓库内的落点、文件结构和裁剪规则。

### 何时需要 spec

- **必须写 spec**：新功能模块；跨数据、接口、权限、配置或部署边界的改动；跨会话、多切片或需要证据追踪的改动。
- **可裁剪**：小修、普通缺陷修复、纯文案或样式微调，不新建 spec 文件，但要在任务记录或交付说明中写明目标、验收条件与验证方式，并注明裁剪理由。
- **已有材料优先**：已有设计文档、工单、评审材料或既有规格可作为规格依据时，在原位补齐缺少的 AC、正确结果依据、任务与追踪字段，不另抄一份；已有稳定编号继续使用。
- **规格变化时**：行为契约变化要更新 spec 并记录变更；相关输入变化后旧证据失效，需要重验。

### 与设计文档、ADR 的分工

| 文档 | 回答的问题 | 落点 |
| --- | --- | --- |
| Spec | 要交付什么可观察结果、如何证明 | `docs/specs/NNNN-<slug>.md` |
| 设计说明 | 方案如何落地：接口与数据、机制图、关键决策、失败与回滚 | `docs/design/` |
| **ADR**(Architecture Decision Record，架构决策记录) | 为什么做不可逆或高代价的取舍 | `docs/adr/` |

- 新功能模块或跨数据/接口/权限边界的改动，实现前仍按 [AGENTS.md](../../AGENTS.md) 先写设计说明(含 Mermaid 机制图)。
- Spec 与设计说明可以互相链接，也可以合并为一份文档，只要同时保留两边字段；合并时在文档头部注明“兼任 spec 与设计说明”。
- 存量 `docs/design/` 文档保持现状，不批量迁移；只有新改动才按本规范写 spec。

### 文件与登记

- 命名：`docs/specs/NNNN-<slug>.md`，`NNNN` 为四位递增编号，`<slug>` 使用小写字母和连字符。
- 模板：复制 [_template.md](_template.md) 后填写；删除不适用的小节时在文中说明原因。
- 登记：新建 spec 后在本文档的“规格清单”追加一行；仓库根 [README.md](../../README.md) 的文档索引只登记本规范入口。
- 整体目标与分期：用户目标大于单个 spec 或需要分期时，先更新 [路线图与阶段待办](../roadmap.md) 记录完整目标的分期（目标结果、优先级、粗略排期或启动条件、依赖、状态与续接入口）。单个 spec 只承诺本阶段范围；“不包含”区分永久边界与后续阶段，后续阶段不得只写进非目标后失去追踪。阶段完成时更新路线图与 spec，交付摘要与验收简报先说明“本阶段完成、整体目标尚未完成”，列出未执行阶段与下一步入口，再请求本阶段验收。
- 状态：`Draft`(待确认)、`Accepted`(已确认，作为实现约束)、`Implemented`(必需 AC 已全部 `VERIFIED`，仅表示本规格范围完成)、`Superseded`(被新规格取代)。术语约定：“草稿”只指供方案选择的前端设计稿（如 HTML 稿）；规格、功能设计与实施计划不使用“草稿”作为状态名或代称。
- 未经确认的规格与设计不进入实现；确认事实与日期写入文档头部的“状态”行。

### 工作流程

1. **识别与定级**：写清目标、用户结果、影响面与风险等级；分级沿用 `ai-verified-delivery` 的唯一等级矩阵，不按代码行数定级，影响扩大后重新定级。
2. **写规格**：在模板中填写目标、非目标、范围、约束与正确结果依据、编号 AC(用 Given/When/Then 描述，覆盖正常、边界和关键失败路径)、风险与恢复边界。正确结果依据(Test Oracle)来自需求、协议或确认样例，不从实现输出反推。
3. **映射设计与任务**：每个必需 AC 都要有实现归属与验证方式；任务按可演示或可验证的用户结果纵切，不按 UI、API、数据库横切；新功能模块或跨边界改动同步产出设计说明与机制图。

   **交互作用域 AC**：涉及筛选、选择、批量、同步、导出或删除范围的 AC，必须从用户任务路径写起（例如“按注册商筛选后只同步筛选出的账号”），明确筛选是仅影响可见列表还是也改变作用范围、默认选择、主按钮/摘要显示的数量与最终请求或实际作用对象。未经用户确认的实现现状（如“筛选变化不清空已选”“筛选后仍全选”）不得写成 AC 或正确结果依据；验收记录把它记为 `PASS` 时要按规格/门禁缺陷纠正并重验，不能继续当作已验收证据。
4. **实现与验证**：一次推进一个切片；实际运行 `pnpm check`、`pnpm build` 及受影响入口验证，界面、表格与常驻服务改动按 [AGENTS.md](../../AGENTS.md) 的验收清单执行；记录真实命令、退出码与证据位置。作用域动作须走用户自然路径（只筛选后直接提交，不依赖清空/反选等隐藏步骤）并断言最终请求体、任务项、导出内容或删除对象与可见摘要、主按钮一致；纯函数单测或可见行数不能替代该证据。
5. **复核与回写**：对照 AC 逐项判断充分、不充分或缺失；未满足必需 AC 或存在阻断缺陷时不得标记 `VERIFIED`；交付后把实际行为回写到规格基线，任务清单可归档。

### 状态与证据

- 任务状态：`PLANNED` → `IN_PROGRESS` → `IMPLEMENTED` → `VERIFIED`，另有 `BLOCKED`、`FAILED`；没有实际证据不能标 `VERIFIED`。
- 验证状态：`PASS`、`FAIL`、`NOT_RUN`、`BLOCKED`、`SKIPPED`、`N/A`；`N/A` 需写明适用性理由，跳过不等于通过。
- 交付结论：`VERIFIED`、`PARTIAL`、`BLOCKED`、`FAILED`；未运行的检查写 `NOT_RUN` 及原因，禁止用推测或任务勾选代替执行。
- 证据产物(截图、日志、导出文件、测试报告)默认不入库，放在仓库外证据目录并在 RTM(Requirements Traceability Matrix，需求追踪矩阵)记录位置；仓库只保留规格、源码与测试。
- 跨会话任务在任务条目保留“范围、完成、下一步、阻塞”四个交接字段；同一时间只保留一个 `IN_PROGRESS` 任务。

### 规格清单

| 编号 | 主题 | 状态 | 日期 | 关联设计与 ADR |
| --- | --- | --- | --- | --- |
| [SPEC-0001](../design/mock-data-policy.md) | Mock 数据默认关闭与清理策略 | Implemented | 2026-12-16 | [设计说明（兼任 spec）](../design/mock-data-policy.md)、[electron-desktop](../design/electron-desktop.md) |
| [SPEC-0002](0002-domain-export-formats.md) | 域名导出改为默认 XLSX 并保留 CSV 选项 | Implemented | 2026-12-16 | [设计说明（兼任 spec）](0002-domain-export-formats.md) |
| [SPEC-0003](0003-domain-export-detail-fields.md) | 域名导出补充状态细项、关键属性与派生列 | Implemented | 2026-12-16 | [设计说明（兼任 spec）](0003-domain-export-detail-fields.md) |
| [SPEC-0004](0004-account-directory-picker.md) | 账号配置文件目录选择与实时校验 | Implemented | 2026-12-16 | [设计说明](../design/account-directory-picker.md) |
| [SPEC-0005](0005-account-config-reconcile.md) | 账号配置对齐闭环与全新导入 | Implemented | 2026-12-16 | [设计说明](../design/account-config-sync.md) |
| [SPEC-0006](0006-sync-scope-selection.md) | 按注册商与指定账号刷新域名 | Implemented | 2026-12-25 | [设计说明](../design/sync-scope-selection.md) |
| [SPEC-0007](0007-namesilo-live.md) | NameSilo 真实接入 | Implemented | 2026-12-17 | [设计说明](../design/namesilo-live.md) |
| [SPEC-0008](0008-namesilo-billing.md) | NameSilo 账单查询 | Implemented | 2026-12-17 | [设计说明](../design/namesilo-billing.md) |
| [SPEC-0009](0009-openprovider-billing.md) | OpenProvider 账单查询 | Implemented | 2026-12-17 | [设计说明](../design/openprovider-billing.md) |
| [SPEC-0010](0010-local-ops-completion.md) | 本地运维命令收尾 | Implemented | 2026-12-17 | [设计说明](../design/local-ops-experience.md) |
| [SPEC-0011](0011-wix-live.md) | Wix 真实接入（受限） | Accepted | 2026-12-18 | [设计说明](../design/wix-live.md) |
| [SPEC-0012](0012-ultahost-live.md) | Ultahost 真实接入 | Implemented | 2026-12-18 | [设计说明](../design/ultahost-live.md) |
| [SPEC-0013](0013-registry-ns-reference.md) | 注册局名称服务器参考 | Implemented | 2026-12-18 | [设计说明](../design/registry-ns-reference.md) |
| [SPEC-0014](../design/lan-host-stability.md) | 局域网固定监听地址校验与失效恢复 | Implemented | 2026-12-19 | [设计说明（兼任 spec）](../design/lan-host-stability.md) |
| [SPEC-0015](0015-account-sync-filters-bulk.md) | 账号筛选与批量同步操作 | Implemented | 2026-12-19 | [设计说明](../design/account-sync-filters-bulk.md)、[表格筛选与批量操作差距清单与方案](../design/table-filter-bulk-gap-inventory.md) |
| [SPEC-0016](0016-display-options-tabs.md) | 显示选项页签分组 | Implemented | 2026-12-20 | [设计说明](../design/display-options-tabs.md) |
| [SPEC-0017](0017-anchored-popover-panels.md) | 锚定气泡面板规范化与可复用三段式 | Implemented | 2026-12-20 | [设计说明](../design/anchored-popover-panels.md) |
| [SPEC-0018](0018-nameserver-batch-feedback.md) | 名称服务器批次执行反馈与故障处理改进 | Accepted | 2026-12-20 | [设计说明](../design/nameserver-batch-execution.md) |
| [SPEC-0019](0019-frontend-build-recovery.md) | 前端构建版本检测与资源加载失败恢复 | Implemented | 2026-12-20 | [设计说明](../design/frontend-build-recovery.md) |
| [SPEC-0020](0020-default-list-page-size.md) | 设置页开放默认列表项目数 | Implemented | 2026-12-20 | [设计说明（兼任 spec）](0020-default-list-page-size.md)、[设置页面设计](../design/settings-page.md) |
| [SPEC-0021](0021-whois-history-concurrency.md) | 注册局查询并发状态与查询历史 | Implemented | 2026-12-20 | [设计说明](../design/whois-history-concurrency.md) |
| [SPEC-0022](0022-api-contract-tooling.md) | API 契约工具链与文档一致性治理 | Implemented | 2026-12-21 | [设计说明（兼任 spec）](0022-api-contract-tooling.md)、[API 契约](../design/api-contract.md) |
| [SPEC-0023](0023-dnssec-control.md) | DNSSEC 控制与 NS 变更防护 | Implemented | 2026-12-21 | [设计说明](../design/dnssec-control.md) |
| [SPEC-0024](0024-account-csv-config-editing.md) | 账号 CSV 配置编辑与移除读写模式 | Accepted | 2026-12-21 | [设计说明](../design/account-csv-config-editing.md)、[ADR-0005](../adr/0005-account-csv-source-and-no-mode.md) |
| [SPEC-0025](0025-initial-sync-shortcut.md) | 新增账号快速同步域名 | Implemented | 2026-12-25 | [设计说明](../design/initial-sync-shortcut.md) |
| [SPEC-0026](0026-account-config-upload.md) | 账号配置更名与客户端导入覆盖备份 | Implemented | 2026-12-21 | [设计说明](../design/account-config-upload.md) |
| [SPEC-0027](0027-account-config-direct-import.md) | 账号配置移除未纳入 CSV 与行保存直接导入 | Implemented | 2026-12-21 | [设计说明](../design/account-config-direct-import.md) |
| [SPEC-0028](0028-domain-column-filters.md) | 域名列表列头多选筛选 | Implemented | 2026-12-23 | [设计说明](../design/domain-column-filters.md) |
| [SPEC-0029](0029-table-sticky-horizontal-scrollbar.md) | 表格吸底横向滚动条 | Implemented | 2026-12-23 | [设计说明](../design/table-sticky-horizontal-scrollbar.md) |
| [SPEC-0030](0030-domain-filter-bulk-actions.md) | 域名筛选器统一搜索与全选/反选 | Implemented | 2026-12-23 | [设计说明](../design/domain-filter-search-bulk.md) |
| [SPEC-0031](0031-filter-popover-fixed-frame.md) | 筛选器弹窗固定外框与图标化操作布局 | Implemented | 2026-12-23 | [设计说明](../design/filter-popover-fixed-frame.md) |
| [SPEC-0032](0032-account-profile-and-export.md) | 账号资料字段、列表列与导出 | Implemented | 2026-12-23 | [设计说明](../design/account-profile-and-export.md) |
| [SPEC-0033](0033-account-profile-config-prefill.md) | 账号资料配置预填充与来源标记 | Implemented | 2026-12-23 | [设计说明](../design/account-profile-config-prefill.md) |
| [SPEC-0034](0034-account-cloudflare-filters.md) | 账号页 Cloudflare 风格条件筛选 | Implemented | 2026-12-24 | [设计说明](../design/account-cloudflare-filters.md) |
| [SPEC-0035](0035-wix-premium-assets.md) | Wix 账号域名资产自动发现与到期续费接入 | Implemented | 2026-12-24 | [设计说明](../design/wix-premium-assets.md) |
| [SPEC-0036](0036-dual-filter-entry.md) | 域名列表双筛选入口与可复用筛选原语 | Implemented | 2026-12-24 | [设计说明](../design/dual-filter-entry.md) |
| [SPEC-0037](0037-domain-list-registry-nameservers.md) | 域名列表注册局名称服务器兜底与缓存 | Implemented | 2026-12-24 | [设计说明](../design/domain-list-registry-nameservers.md) |
| [SPEC-0038](0038-account-dual-filter-entry.md) | 账号列表双筛选入口（双入口高标准） | Implemented | 2026-12-24 | [设计说明](../design/account-dual-filter-entry.md) |
| [SPEC-0039](0039-filter-popover-prototype-alignment.md) | 列头值筛选弹窗原型对齐与窄屏底部抽屉 | Implemented | 2026-12-24 | [设计说明](../design/filter-popover-prototype-alignment.md) |
| [SPEC-0040](0040-domain-list-sticky-header.md) | 域名列表吸顶工具栏与表头 | Implemented | 2026-12-25 | [设计说明](../design/domain-list-sticky-header.md) |
| [SPEC-0041](0041-dynadot-live.md) | Dynadot 真实接入（基于官方文档，未用真实账号验证） | Accepted（AC-09 待复跑 pnpm check） | 2026-12-25 | [设计说明](../design/dynadot-live.md) |
| [SPEC-0042](0042-account-list-sticky-header.md) | 账号列表吸顶工具栏与表头 | Implemented | 2026-12-25 | [设计说明](../design/account-list-sticky-header.md) |
| [SPEC-0043](0043-registry-domain-fallback.md) | 注册局基本信息兜底与对比（仅 R-01，已验收；整体目标见 [路线图](../roadmap.md#注册局基本信息兜底)） | Implemented（仅 R-01，已验收） | 2026-12-26 | [设计说明](../design/registry-domain-fallback.md) |
| [SPEC-0044](0044-unlisted-domain-registry-reference.md) | 本地未收录域名的注册局参考（R-02，已验收；整体目标见 [路线图](../roadmap.md#注册局基本信息兜底)） | Implemented（仅 R-02，已验收） | 2026-12-26 | [设计说明](../design/unlisted-domain-registry-reference.md) |
| [SPEC-0045](0045-sync-rate-limit-optimization.md) | 注册商同步节流与并发优化 | Implemented | 2026-12-26 | [设计说明](../design/sync-rate-limit-optimization.md) |
| [SPEC-0046](0046-domain-dedup-stats.md) | 域名去重统计与重复域名 KPI | Implemented | 2026-12-26 | [设计说明](../design/domain-dedup-stats.md) |
| [SPEC-0047](0047-whois-result-table-standards.md) | 注册局查询结果表规范升级（分页、查找与所选操作） | Implemented | 2026-12-27 | [设计说明](../design/whois-result-table-standards.md) |
| [SPEC-0048](0048-domain-view-switch.md) | 域名列表卡片视图与表格视图切换 | Accepted | 2026-12-27 | [设计说明](../design/domain-view-switch.md) |
| [SPEC-0049](0049-domain-card-display-mode.md) | 域名卡片显示模式（简洁 / 详细）与更多字段侧边抽屉/浮层 | Implemented | 2026-12-27 | [设计说明](../design/domain-card-display-mode.md) |
| [SPEC-0050](0050-domain-toolbar-adaptive.md) | 域名列表工具栏自适应露出常用操作 | Implemented | 2026-12-27 | [设计说明](../design/domain-toolbar-adaptive.md) |
| [SPEC-0051](0051-account-list-card-view.md) | 账号列表卡片视图、卡片详情与工具栏自适应（共享卡片原语泛化） | Implemented | 2026-12-27 | [设计说明](../design/account-list-card-view.md) |
| [SPEC-0052](0052-domain-account-entry.md) | 域名列表页账号入口与上下文配置快捷 | Implemented | 2026-12-28 | [设计说明](../design/domain-account-entry.md) |
| [SPEC-0053](0053-domain-quick-actions.md) | 域名列表快捷操作与悬停操作气泡（复制域名 / 打开网站 / 编辑名称服务器） | Implemented（待用户验收） | 2026-12-28 | [设计说明](../design/domain-quick-actions.md) |
| [SPEC-0054](0054-domain-search-normalization.md) | 域名搜索词与条件筛选输入规范化 | Implemented（待用户验收） | 2026-12-28 | [设计说明](../design/domain-search-normalization.md) |
| [SPEC-0055](0055-domain-bulk-nameserver-change.md) | 域名列表批量变更名称服务器弹窗 | Implemented | 2026-12-28 | [设计说明](../design/domain-bulk-nameserver-change.md) |
| [SPEC-0056](0056-table-selection-scope.md) | 表格选择作用域与当前筛选结果跨页选择 | Implemented | 2026-12-29 | [设计说明](../design/table-selection-scope.md) |
| [SPEC-0057](0057-toolbar-more-popover.md) | 更多操作桌面锚定气泡与悬停触发 | Implemented | 2026-12-29 | [设计说明](../design/toolbar-more-popover.md) |
| [SPEC-0058](0058-table-column-fit-bulk-dock.md) | 表格列宽自适应与批量操作浮条主题材质 | Implemented（待用户验收） | 2026-12-29 | [设计说明](../design/table-column-fit-bulk-dock.md) |
| [SPEC-0059](0059-table-selection-persistence.md) | 表格批量勾选在当前标签页持久化 | Implemented（已验收） | 2026-12-30 | [设计说明](../design/table-selection-persistence.md) |
| [SPEC-0060](0060-mobile-bulk-action-dock.md) | 手机端批量操作浮条紧凑化与按需动作菜单 | Implemented（已验收） | 2026-12-30 | [设计说明](../design/mobile-bulk-action-dock.md) |
| [SPEC-0061](0061-secondary-popup-glass.md) | 二级菜单与锚定浮层毛玻璃材质 | Implemented（已验收：2027-01-01 按用户选择改为 Glassmorphism 共享预设、修复嵌套菜单模糊并通过验收） | 2026-12-30 | [设计说明](../design/glass-secondary-popups.md) |
| [SPEC-0062](0062-theme-switching.md) | 面板主题切换（浅色 / 深色 / 跟随系统） | Implemented（已验收） | 2026-12-30 | [设计说明](../design/theme-switching.md) |
| [SPEC-0063](0063-theme-switch-reveal.md) | 主题切换圆形扩散动画 | Implemented（已验收，扩散 800ms） | 2026-12-30 | [设计说明](../design/theme-switching.md) |
| [SPEC-0064](0064-account-batch-paste-import.md) | 账号批量粘贴导入（直接 Excel 网格、撤销/重做）、去重覆盖与筛选勾选作用域 | Implemented（已验收） | 2026-12-31 | [设计说明](../design/account-batch-paste-import.md) |
| [SPEC-0065](0065-account-config-add-flow.md) | 账号配置“新增账号配置”入口与单账号/批量双页签 | Implemented | 2027-01-01 | [设计说明](../design/account-config-add-flow.md) |
| [SPEC-0066](0066-account-paste-skip-and-grid.md) | 批量粘贴网格滚动与缺字段行补齐/跳过 | Implemented | 2027-01-01 | [设计说明](../design/account-paste-skip-and-grid.md) |
| [SPEC-0067](0067-account-paste-smart-columns.md) | 批量粘贴智能字段列、表头字段说明与可应用行自动勾选 | Implemented | 2027-01-01 | [设计说明](../design/account-paste-smart-columns.md) |
| [SPEC-0068](0068-account-paste-provided-fields.md) | 批量粘贴只更新明确填写字段并保留本地旧值 | Implemented | 2027-01-01 | [设计说明](../design/account-paste-provided-fields.md) |
| [SPEC-0069](0069-account-paste-force-save-missing-credentials.md) | 批量粘贴“不检查完整性并保存”滑动开关（仅放宽缺凭据） | Implemented | 2027-01-01 | [设计说明](../design/account-paste-force-save-missing-credentials.md) |
| [SPEC-0070](0070-table-bulk-mode.md) | 表格批量操作模式、常驻入口与复选框显隐 | Implemented | 2027-01-01 | [设计说明](../design/table-bulk-mode.md) |
