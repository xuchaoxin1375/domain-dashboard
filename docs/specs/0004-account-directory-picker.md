## SPEC-0004：账号配置文件目录选择与实时校验

- 状态：Implemented（2026-12-16 用户确认轻量方案；必需 AC 已全部 VERIFIED；真实 Electron 系统窗口人工点击未执行，见设计说明验证边界）
- 日期：2026-12-16
- 关联：[设计说明](../design/account-directory-picker.md)、[账号目录导入与批量同步](../design/account-directory-import.md)、[设置页面设计](../design/settings-page.md)、[API 契约](../design/api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)
- 范围：设置页“账号配置 → 配置文件目录”与同步账号配置弹窗“更改目录”；新增服务端实时路径校验与 Electron 桌面端系统原生文件夹选择器；不改变 `accounts.directory` 的持久化与规范化语义、CSV 解析/导入/移除逻辑、已有设置项与表格

### 目标与用户结果

- 目标：把两处 `accounts.directory` 的纯文本输入升级为“手动输入 + 实时有效性提示”；Electron 桌面端提供系统原生文件夹选择窗口回填路径；浏览器端保留手动输入 + 实时校验并明确说明浏览器无法提供本机完整路径的限制；采用轻量方案，不实现服务端列目录接口与自绘目录浏览器。
- 用户/角色：使用本机或局域网访问面板的单用户管理员，在设置页或同步账号配置弹窗中指定账号 CSV 配置文件目录。
- 成功结果：桌面端用户可点击“选择目录”调起系统文件夹选择窗口并回填路径；所有用户在输入或失焦后立即看到校验中、目录可用(含 CSV 数量)或不可用原因；无效草稿不能保存且保留输入；有效保存后的行为与现状一致。

### 范围

#### 包含

- 服务端目录检查函数与校验接口 `POST /api/v1/settings/accounts-directory/validate`，并把设置与导入目录保存接口接入同一校验规则。
- 共享 Zod schema、API client、前端实时校验 hook 与校验反馈组件。
- Electron 主进程 `dd:selectDirectory` IPC、预加载桥接 `selectDirectory` 与前端桌面桥接辅助函数及测试。
- 设置页“配置文件目录”字段：桌面端“选择目录”按钮、实时校验、保存阻断与错误回填；浏览器端帮助文案说明限制。
- 同步账号配置弹窗“更改目录”编辑态：桌面端“选择目录”按钮、实时校验、保存阻断与错误回填；浏览器端手动输入说明。
- 服务端与前端测试、`pnpm check`、`pnpm build`、实际入口 `http://127.0.0.1:8765/` 走查与截图证据；同步更新相关设计文档、API 契约与 DESIGN.md。

#### 不包含

- 不实现服务端目录列表接口(`/api/v1/fs/*`)与应用内目录浏览器/自绘选择器弹窗；早期较重原型实现已移除。
- 不采用浏览器目录选择后上传/复制文件到服务端的方案；不改变“配置文件目录是唯一真源”与 CSV 回写/同步架构。
- 不采用浏览器 File System Access API(`showDirectoryPicker()`)展示文件列表的方案：该 API 只能拿到目录句柄/目录名与页面内文件读取权限，不能提供服务端目录路径，若接入需改为上传/复制文件并改变真源、CSV 写回与凭据边界；仅 Chromium 安全上下文可用，局域网 HTTP 访问不满足。评估详见设计说明。
- 不选择文件；不创建、重命名、移动或删除目录；不上传、读取或返回文件内容。
- 不改变 `accounts.directory` 的设置键、默认目录回退、`~` 与相对仓库根路径展开规则；不改变导入预览、CSV 解析、导入与移除账号流程、其他设置分组、数据库结构、权限模型或第三方依赖。

#### 支持范围

- 浏览器 WebUI(本机回环或局域网)：手动输入路径(支持绝对路径、相对仓库根路径与 `~`) + 实时校验；不提供目录选择按钮并显示限制说明。
- Electron 桌面端：系统原生文件夹选择窗口回填路径 + 同一实时校验；沿用受信任渲染页面校验。
- 目录校验与保存接口沿用现有 `/api/v1` 认证、CSRF 规则与全局限流。

### 约束与正确结果依据

- 正确结果依据：用户确认的轻量方案(Electron 系统原生目录对话框 + 浏览器手动输入/实时校验)；两层浏览器目录选择 API(`showDirectoryPicker` 与 `webkitdirectory`)只提供目录句柄或相对选中目录的路径，不能提供服务端可用路径；现有 [账号目录导入与批量同步](../design/account-directory-import.md) 与 [API 契约](../design/api-contract.md) 中的路径规则；[SPEC-0004 设计说明](../design/account-directory-picker.md) 的接口与状态表；项目 [DESIGN.md](../../DESIGN.md) 与表单设计规范中的路径输入建议(原生选择器优先、实时校验、无效阻止保存)。
- 路径规范化与保存语义必须与现状一致：绝对路径、相对仓库根目录路径与 `~` 展开规则不变；保存接口对无效目录继续返回 `404 CONFIG_NOT_FOUND` 且不覆盖已保存目录；保存后设置页与导入弹窗立即生效。
- 校验反馈与保存阻断必须共享同一逻辑，两个入口不能出现一个放行一个阻断；首次进入不提前报错；客户端实时校验不替代服务端保存时的最终校验。
- 校验响应不包含文件内容或凭据；无效校验结果以 `200` 结构化返回，请求体格式非法返回 `400`，并带 `Cache-Control: no-store`。
- Electron 原生选择器只在桥接可用时暴露；取消或异常不得修改已保存设置或静默填入错误路径；选择后仍需用户保存。

### 验收条件

- **AC-01 [MUST]**：Given 用户位于设置页“账号配置 → 配置文件目录”或同步账号配置弹窗“更改目录”编辑态，When 查看路径字段，Then 均可手动输入路径并看到实时校验反馈；Electron 桌面端同时显示“选择目录”按钮，点击后调起系统文件夹选择窗口，确认返回路径后回填草稿并立即校验且不自动保存；取消或异常不改变草稿或已保存设置；浏览器端不显示该按钮并显示浏览器限制说明。
- **AC-02 [MUST]**：Given Electron 渲染页面调用目录选择桥接，When 主进程处理 `dd:selectDirectory`，Then 仅接受受信任渲染页面来源并调用 `dialog.showOpenDialog` 的 `openDirectory` 模式，支持可选 `defaultPath`；取消返回 `null`，确认返回选中目录绝对路径；预加载暴露 `selectDirectory`，前端桥接辅助正确识别可用性、传参并归一化取消/非法返回值。
- **AC-03 [MUST]**：Given 用户输入或选择目录路径，When 输入停顿约 300ms、失焦或原生选择后，Then 显示校验中并调用统一校验接口，随后显示“目录可用，包含 N 个 CSV 文件”/“目录可用，当前没有 CSV 文件”或不可用原因(目录不存在、路径不是目录、无法读取)；输入为 `~` 或相对路径时显示规范化后的实际路径；首次进入不提前报错；快速连续输入时仅最后一次结果生效；空值与超过 4096 字符在本地显示错误；请求失败显示可重试错误。
- **AC-04 [MUST]**：Given 当前路径校验为无效、校验中、请求失败、空值或超过 4096 字符，When 在设置页点击“保存设置”或在导入弹窗点击“保存并读取”/按 Enter，Then 保存流程先等待/执行校验，未通过时不发送保存请求、保留草稿并将焦点定位到路径字段，设置页切回“账号配置”分组；服务端保存时目录已被删除或不可读仍返回 `404 CONFIG_NOT_FOUND` 并在字段就地显示原因。
- **AC-05 [MUST]**：Given 校验有效并保存成功，When 提交设置或导入目录，Then 设置页返回规范化后的目录、更新缓存并提示已保存，导入弹窗返回最新导入列表并刷新文件/待移除内容；两处入口的校验、规范化、阻断和错误映射结果一致，现有设置页与导入弹窗其他功能不回归。
- **AC-06 [MUST]**：Given 未认证请求、缺少 CSRF 的写请求或合法认证请求调用校验接口，When 访问 `POST /api/v1/settings/accounts-directory/validate`，Then 未认证返回 `401`，缺少 CSRF 返回 `403`；校验结果字段、状态枚举、规范化路径与 CSV 数量符合契约；请求体格式错误返回 `400`；响应带 `Cache-Control: no-store`；保存接口继续拒绝不存在、非目录与不可读目录；不新增 `/api/v1/fs/directories` 接口。
- **AC-07 [MUST]**：Given 集成后的设置页与导入弹窗在 1280 宽度与窄屏(如 390)下使用，When 进行键盘与读屏检查，Then 输入框有可见标签与 `aria-describedby`/`aria-invalid` 关联、校验状态有文字与图标、提交失败聚焦字段、页面与弹窗无横向溢出、沿用现有设计令牌；不新增应用内目录选择器弹窗、目录列表或表格专项样式；浏览器限制说明可见。
- **AC-08 [MUST]**：Given 实现与文档更新完成，When 运行 `pnpm check` 与 `pnpm build` 并在实际入口 `http://127.0.0.1:8765/` 重启加载最新构建走查，Then 类型检查、lint、单测与首屏预算均通过；实际查看两处入口的手动输入、实时校验、保存阻断与成功保存流程及截图，浏览器控制台与服务端日志无新增错误；Electron 类型检查/构建与桥接测试通过；DESIGN.md、API 契约、账号目录导入设计与本规格/设计文档状态同步。

### 风险与恢复边界

- 影响面：服务端新增只读目录校验路由并复用保存校验；前端设置页、同步账号配置弹窗、共享校验 hook/反馈组件、API client 与共享 schema；Electron 主进程 IPC 与预加载桥接新增一个目录选择方法。
- 风险等级：L2(跨前后端校验接口与 Electron IPC，不涉及数据库迁移与文件写入；应用内目录浏览器与列目录接口已移除，信息暴露面仅保留目录存在性/CSV 数量校验)。
- 恢复边界：校验接口与原生选择器均不修改文件系统；回滚可移除校验路由/组件与 Electron IPC，已保存 `accounts.directory` 设置与数据不受影响。桌面桥接口为向后兼容的可选方法，旧客户端/纯浏览器不显示选择按钮。
- 兼容性：`GET/PATCH /settings` 与 `GET/PATCH /import/accounts*` 的路径规范化和成功响应不变；仅对“目录存在但不可读取”的保存请求由原先可能通过 `stat` 改为明确拒绝，属于与实时校验一致的正确性修正。

### 设计说明

实现方案、接口响应、状态机、复用清单、机制图与失败恢复见 [账号配置文件目录选择与实时校验设计](../design/account-directory-picker.md)。

### 任务

- T-01：实现服务端目录检查函数、共享 schema 与校验接口，并把设置与导入目录保存接入同一校验；补服务端测试。
  - AC：AC-06
  - 依赖：无
  - 范围：`packages/shared/src/directory.ts`、`apps/server/src/settings/directory.ts`、`apps/server/src/routes/settings.ts`、`routes/import.ts` 及对应测试
  - 完成：校验接口与保存校验按契约工作，认证/CSRF/状态码/CSV 计数有测试覆盖
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`、`pnpm typecheck`
  - 证据：仓库外证据目录中的测试输出与接口核对记录
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现前端共享校验 hook、校验反馈组件、API client，以及 Electron 原生目录选择桥接辅助与测试。
  - AC：AC-02、AC-03、AC-04、AC-05
  - 依赖：T-01
  - 范围：`apps/web/src/api/client.ts`、`apps/web/src/lib/use-account-directory-validation.ts`、`apps/web/src/lib/desktop-directory.ts`、`apps/web/src/components/DirectoryValidationFeedback.tsx`、`apps/desktop/src/main.ts`、`apps/desktop/static/preload.cjs`
  - 完成：防抖/失焦/立即校验、过期响应丢弃、各状态展示、服务端错误映射与原生桥接辅助可在两处入口复用
  - 验证：`pnpm --filter @domain-dashboard/web test`、`pnpm typecheck`、`pnpm build`
  - 证据：`pnpm check`/`pnpm build` 通过；web `desktop-directory.test.ts` 8 项通过；desktop `directory-dialog.test.ts` 21 项通过
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：在设置页“账号配置”接入实时校验、保存阻断与 Electron 原生选择按钮，在浏览器显示限制说明。
  - AC：AC-01、AC-03、AC-04、AC-05、AC-07
  - 依赖：T-02
  - 范围：`apps/web/src/pages/SettingsPage.tsx`、相关样式
  - 完成：设置页支持手动输入、实时校验、桌面原生选择与保存阻断，既有草稿/预览/离开保护不回归
  - 验证：实际入口走查设置页与截图
  - 证据：实际入口 8765 实测与仓库外截图 `dd-directory-light-settings-browser.png`、`dd-directory-light-settings-invalid-1280.png`、`dd-directory-light-settings-390.png`；Electron stub 桥接走查
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：在同步账号配置弹窗“更改目录”接入实时校验、保存阻断与 Electron 原生选择按钮，在浏览器显示限制说明。
  - AC：AC-01、AC-03、AC-04、AC-05、AC-07
  - 依赖：T-02
  - 范围：`apps/web/src/components/AccountImportDialog.tsx`、相关样式
  - 完成：编辑态支持实时校验与桌面原生选择，保存/Esc/取消行为正确，不新增嵌套弹窗
  - 验证：实际入口走查导入弹窗与截图
  - 证据：实际入口 8765 实测与仓库外截图 `dd-directory-light-import-edit-1280.png`、`dd-directory-light-import-edit-390.png`；Electron stub 桥接走查
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-05：同步文档、执行完整检查与实际入口验收并回写规格状态/证据。
  - AC：AC-08
  - 依赖：T-01、T-02、T-03、T-04
  - 范围：`DESIGN.md`、`docs/design/api-contract.md`、`docs/design/account-directory-import.md`、本规格与设计说明、`README.md` 索引
  - 完成：`pnpm check`、`pnpm build` 通过；8765 实际入口重启加载最新构建走查通过，控制台/服务端日志无新增错误，证据与 RTM 更新
  - 验证：`pnpm check`、`pnpm build`、实际入口走查
  - 证据：`pnpm check` 退出码 0、`pnpm build` 退出码 0(首屏预算 352.51 kB minified / 109.12 kB gzip)；实际入口 8765 重启后浏览器实测、控制台 0 errors、服务端日志无新增错误；文档已同步
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户确认轻量方案 | 设置页与导入弹窗路径字段、桌面桥接 | manual/test | 8765 浏览器实测(无按钮+限制文案+手动/实时校验)；Electron stub 桥接走查两处入口显示按钮/回填/取消/异常；`pnpm check` 通过 | VERIFIED |
| AC-02 | Electron dialog API 与受信任来源约束 | 主进程 IPC、预加载、`desktop-directory.ts` | test/build | `apps/desktop/test/directory-dialog.test.ts`(选项/取消/不可信来源拒绝/调用参数)、`apps/web/test/desktop-directory.test.ts`、desktop build 通过 | VERIFIED |
| AC-03 | 设计说明校验状态机 | 共享校验 hook 与校验接口 | manual/test | 8765 实测无效/有效/解析路径提示/失焦/选择；web 共享契约与服务端测试；截图 `dd-directory-light-settings-invalid-1280.png` | VERIFIED |
| AC-04 | 设计说明保存阻断 | 设置页/导入弹窗保存函数与保存接口 | test/manual | 8765 两处无效保存阻断、聚焦输入框、保留草稿；服务端 PATCH 校验测试 | VERIFIED |
| AC-05 | 现有设置页与导入契约 | 两处保存成功路径 | test/manual | 8765 设置保存归一化路径+toast；导入目录更新返回 3 文件/25 行并刷新；既有 `account-import`/设置测试通过 | VERIFIED |
| AC-06 | API 契约与设计说明 | 服务端目录 helper、路由与测试 | test | `apps/server/test/accounts-directory.test.ts`(401/403/200 状态/规范化/CSV 计数/保存拒绝)；`packages/shared/src/directory.test.ts` | VERIFIED |
| AC-07 | DESIGN.md 无障碍与样式规则 | 前端组件与样式、实际入口 | manual/量测 | 8765 1280 与 390 宽度 `scrollWidth <= innerWidth`、无横向溢出；截图与实际查看；浏览器控制台 0 errors | VERIFIED |
| AC-08 | 项目交付门禁 | 全量检查、文档与入口走查 | test/build/manual | `pnpm check` 通过(shared 23/server 240+2 skipped/desktop 21/web 8/脚本 18+5+6)；`pnpm build` 通过并满足首屏预算；实际入口 8765 重启加载最新构建走查；服务端日志无新增错误 | VERIFIED |

### 规格变更记录

- 2026-12-16：创建规格并确认实现；最初按应用内目录选择器实现，随后按用户反馈改为轻量方案：保留实时校验，Electron 桌面端使用系统原生文件夹对话框，浏览器端保留手动输入与限制说明；移除自绘目录选择器与服务端列目录接口。补充 File System Access API(`showDirectoryPicker()`) 适用性评估：其只能提供目录句柄/页面内文件读取，不能作为服务端路径选择器，不采用。相关 AC 与证据已按轻量方案重新验证。
