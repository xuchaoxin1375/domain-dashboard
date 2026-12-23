# domain-dashboard 项目规则

本文件是 `domain-dashboard` 仓库的项目级入口约定；全局协作、授权与输出默认以本机全局 `AGENTS.md` 为准。项目为本地单用户域名管理控制台（Fastify + SQLite + React/Vite，pnpm workspace），运行与运维说明见 [docs/runbook.md](docs/runbook.md)。

## 界面与表格改动门禁

任何涉及页面、组件、弹窗、表格、类表格列表、导入预览、选择器列表、批量选择、列宽或操作列的改动，动手前必须：

- 按任务加载 `admin-console-design`（后台控制台/管理面板/表格/类表格列表/导入预览/选择器）以及 `frontend-design`（通用界面与组件复用），不要只凭已有记忆开始写界面。
- 阅读 [DESIGN.md](DESIGN.md)、[前端表格设计与开发规范](docs/design/frontend-table-design.md) 与 [可复用表格组件](apps/web/src/components/table/README.md)。
- 在项目内选定最接近的已验收高质量实现作为参考模板（例如 `apps/web/src/pages/AccountsPage.tsx` 的账号表、`apps/web/src/components/AccountImportDialog.tsx` 的 `ImportRawTable`/`RemovedAccountsTable`），并在设计说明或回复中列出：参考实现文件/组件、复用的共享原语与单元格模板、与参考实现的差异、验收项。缺少该清单前不得进入实现或编写新样式。

表格与类表格列表必须复用共享协议：

- `.data-table`、`table-layout: fixed`、`ResizableColgroup`、`ColumnResizer`、`FillerHeaderCell`/`FillerBodyCell`、`useColumnWidths`、`tableMinWidth`；精确列宽与填充列必须按 `docs/design/frontend-table-design.md` 接线。
- 选择列 44px 粘左（`.col-check`），操作列固定宽度粘右（`.col-actions`），两者背景不透明并跟随选中/hover 状态。
- 单元格模板复用 `.account-name-copy`（名称/稳定 ID 省略并保留 `title`）、`.import-cell-text`、`AccountStatusBadge`、`StatusBadge`、`ProviderBadge` 等现有组件与 class。
- 列配置集中在 `apps/web/src/lib/table-prefs.ts` 或 `apps/web/src/lib/csv-columns.ts`，默认/最小列宽满足表头文案与列宽把手安全区；持久化按列 id 而非位置索引。
- 禁止为弹窗子表或局部列表新增近似表格、私有单元格样式或一次性 `.xxx-table` CSS；确需扩展共享能力时先修改共享层并同步更新规范与组件说明。

## 表格交付验收

- 先运行 `pnpm check` 与 `pnpm build`（含首屏预算检查）。
- 在实际入口（默认 `http://127.0.0.1:8765/`）加载最新构建并查看本次页面/弹窗；等待过渡动画结束后在 1280 与更宽视口量测：
  - 默认/持久化列宽与 `<th>` 渲染宽度一致；容器更宽时填充列吸收。
  - 表头文案矩形与列宽把手矩形重叠为 0；文案不溢出内容盒。
  - 所有表体单元格子元素矩形不越过单元格边界，长 ID/URL/中文/徽标在内容盒内省略/换行且完整值可通过 `title` 或展开取得，不跨列重叠或透字。
  - 方向键/拖拽/恢复只改目标列，其他列不变；最小/最大边界生效；关闭重开或刷新持久化保持；Enter/双击恢复默认。
  - 空态、加载、错误、失败重试与选择/批量确认计数一致；粘性列背景不透明。
- 逐项记录通过/失败/未执行/不适用，缺浏览器或未执行不得写成通过；实际查看截图而非只截图，检查浏览器控制台错误与服务端日志异常。
- 涉及常驻服务时按全局规则重启/加载最新构建并验证用户实际入口，只在临时端口、测试进程或 mock 上通过不算完成。

## 常驻服务与运行模式保护

- 正在运行的面板实例及其运行模式（`mode`、`bindHost`、`port`、`authMode`、实际构建）属于用户现场状态。改动代码后必须保持服务最终仍在运行且上述模式与改动前一致；不得用临时端口、隔离数据目录或临时回环免密实例替换真实入口，也不得留下异常或待重启状态。
- 确需停止服务、改变监听地址/端口/认证模式，或临时切换运行模式做验收时，必须先向用户说明原因、影响与恢复步骤并取得明确确认；结束后恢复原模式并重新核验。隔离验证实例使用独立端口与数据目录，不触碰真实实例。
- 交付前在实际入口加载最新构建并验证：`node scripts/ops.mjs status --json` 核对 `running=true`、`status=ok`、`mode`/`bindHost`/`port`/`authMode` 与预期一致及 `buildChanged=false`；访问本次改动路由并检查页面渲染、浏览器控制台错误与服务端错误日志。启动或重启命令退出后必须另有独立调用复核进程仍存活、端口监听、健康接口正常且页面可访问；只在启动同一条命令内检查通过不算交付验证。
- Windows 后台启动不得弹出可见的 `cmd`/`pwsh`/`node` 控制台窗口，并且必须脱离当前 agent/工具 shell 及其作业对象，避免命令结束或会话结束回收进程；使用项目后台启动器、系统进程管理器或无窗口脱离方式，日志写入专用路径（如 `data/server-live-*.out.log`）。仅用 WMI/CIM 脱离 shell 并不够：直接创建 `cmd.exe` 等控制台程序仍可能分配可见控制台窗口；须同时使用隐藏启动器或无窗口标志，并在交付前检查进程树、窗口句柄或可见窗口，确认无关联 `cmd`/控制台窗口。启动失败或被回收时立即恢复并如实报告。

## 设计、文档与变更约定

- 新功能模块或跨数据/接口边界改动先写设计说明（含 Mermaid 机制图），确认后再实现；功能设计文档归入 `docs/design/`，并在 `README.md` 文档索引登记。
- 新功能模块、跨数据/接口/权限边界的改动，动手前先按 [Spec 开发规范](docs/specs/README.md) 写 spec（目标与非目标、编号 AC、正确结果依据、任务与 RTM），经人确认后再实现；小修与纯文案可裁剪并注明理由。Spec 与设计说明可互相链接或合并为一份，存量设计文档不批量迁移。
- 代码、测试与文档保持一致；表格相关改动同步检查 `DESIGN.md`、`docs/design/frontend-table-design.md`、`apps/web/src/components/table/README.md` 是否需要更新。
- 界面或交互改动以用户验收为完成条件，验收前不提交；用户验收通过后再按仓库既有提交与同步规范收口。
