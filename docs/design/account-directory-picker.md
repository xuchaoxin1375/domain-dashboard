## 账号配置文件目录选择与实时校验设计

- 状态：Implemented（2026-12-16 用户确认采用轻量方案并实现；实际入口 8765 已验证，真实 Electron 系统窗口人工点击未执行）
- 日期：2026-12-16
- 关联：[SPEC-0004](../specs/0004-account-directory-picker.md)、[账号目录导入与批量同步](account-directory-import.md)、[设置页面与全量刷新跳过阈值设计](settings-page.md)、[API 契约](api-contract.md)、[设计令牌与组件规则](../../DESIGN.md)

### 背景与问题

`accounts.directory` 目前只在设置页“账号配置 → 配置文件目录”和同步账号配置弹窗“更改目录”中以纯文本输入框暴露。用户必须记住并手输路径，保存时才知道目录是否存在；输错类型、权限不足或路径不存在只能等服务端返回 `404 CONFIG_NOT_FOUND` 或导入预览失败。

项目同时提供浏览器 WebUI 与 Electron 桌面应用，需要区分两类目录选择能力：

- **原生选择器（轻量默认）**：Electron 桌面端主进程可通过 `dialog.showOpenDialog({ properties: ["openDirectory"] })` 直接调起系统文件夹选择窗口并取得真实绝对路径；无需自绘选择器 UI 或新增文件系统浏览接口。纯 Web 浏览器不允许把本机完整路径交给网页，原生目录选择属于较重方案。
- **应用内目录浏览器（较重备选，本次不采用）**：服务端新增只列目录的接口 + 前端自绘面包屑/列表/弹窗。浏览器端也能可视化浏览，但带来目录信息暴露面、接口维护与弹窗交互成本。早期原型实现过该方案，用户反馈偏重后改为轻量方案，本次已移除相关接口与组件；两类风格与默认取舍已记录到 skill 设计指导。

浏览器目录选择 API 也无法作为折中：`showDirectoryPicker()` 只返回 `FileSystemDirectoryHandle`（目录名与受限文件句柄），`<input webkitdirectory>` 只返回相对选中目录的路径；即使允许相对仓库根路径，浏览器也不提供该目录相对于仓库根目录的位置，服务端无法据此定位原目录。因此浏览器端保留手动输入 + 实时校验，并在界面说明边界；需要目录选择时在 Electron 桌面端调用系统窗口。

#### File System Access API 适用性评估（不采用）

浏览器 File System Access API 的 `showDirectoryPicker()` 确实可以“点击按钮选择本地文件夹，并展示文件夹内的文件列表”：返回 `FileSystemDirectoryHandle` 后，页面可在用户授权下遍历子项(`entries()`)并用 `getFile()` 读取文件内容。但它**不适合作为本面板配置文件目录的选择机制**：

- **无法给服务端路径**：句柄只在当前页面上下文有效，只暴露目录名 `.name` 与文件句柄，不暴露绝对路径；`accounts.directory` 需要写入服务端设置并供 Fastify 进程读取，服务端拿不到该句柄，也无法用目录名还原真实位置(桌面凭据目录不在仓库相对路径下)。
- **破坏现有数据流与真源**：本面板的预览、导入、每次打开重读、待移除账号推断与 CSV 行写回都由服务端直接读写磁盘目录；浏览器句柄只能由页面读文件，若要接入就必须把文件内容上传/复制到服务端，改变“原配置目录是唯一真源”，并失去在页面关闭或刷新后继续由服务端同步/写回原目录的能力，Electron 与浏览器行为也会分叉。
- **凭据暴露面扩大**：CSV 内含明文密码与 API Token；现有实现由服务端读取并以掩码返回前端，明文不进入浏览器。浏览器读文件并展示/解析会把明文带入页面内存与上传链路，与本项目既有的前端不接触明文凭据约束冲突。
- **兼容性与可用上下文受限**：仅 Chromium 系浏览器支持，且要求安全上下文(HTTPS 或 localhost)；当前 `--lan` 通过 `http://<局域网IP>:8765` 访问时不可用，Firefox/Safari 也不支持；句柄权限在刷新/重启后通常需要重新授权，不能稳定替代路径设置。

结论：File System Access API 更适合“纯前端本地 CSV 预览/临时读取”这类不保存服务端路径、不回写原文件的独立工具；本面板需要服务端目录路径、持续重读与写回 CSV，因此不采用该能力，浏览器保留手动输入 + 实时校验，Electron 桌面端使用系统原生对话框。该评估同时记录到 skill 设计指导中，避免后续把浏览器目录句柄误当作路径选择器。

### 目标与非目标

- 目标：两处入口共享同一套实时路径校验与保存阻断；输入停顿、失焦或原生选择路径后即时反馈“校验中 / 目录可用（含 CSV 数量）/ 不可用原因”；无效草稿不能保存；Electron 桌面端提供系统原生文件夹选择窗口回填路径，不自动保存。
- 非目标：不新增应用内目录浏览器、服务端目录列表接口或自绘选择器弹窗；不把浏览器目录选择改为上传/复制文件导入（会改变“配置文件目录是唯一真源”、CSV 回写与同步架构）；不创建、重命名、删除目录或读取/返回文件内容；不改变 `accounts.directory` 的规范化规则、持久化键、CSV 解析与导入写入逻辑、数据库结构或权限模型；不监听目录变化。

### 关键决策

#### 服务端统一校验

服务端新增 `apps/server/src/settings/directory.ts`，集中实现目录状态检查，复用 `normalizeAccountsDirectory` 的绝对路径、相对仓库根目录与 `~` 展开规则。设置页、导入弹窗和保存接口共用同一套校验函数，避免各入口规则分叉。

`POST /api/v1/settings/accounts-directory/validate` 用于实时校验，请求体为 `{ "directory": string }`（1–4096 字符，trim 后非空），响应 `200` 返回校验结果；路径本身不存在/不是目录/不可读取属于业务状态，仍返回 `200`，只有请求体格式错误返回 `400 VALIDATION_ERROR`：

```json
{
  "valid": false,
  "status": "not_found",
  "input": "~/Desktop/missing",
  "directory": "C:/Users/…/Desktop/missing",
  "message": "目录不存在：C:/Users/…/Desktop/missing",
  "csvFileCount": null
}
```

- `status` 取值：`ok`、`not_found`、`not_directory`、`unreadable`；`valid` 仅当 `status` 为 `ok` 时为 `true`。
- 校验步骤：规范化 → `stat` 存在且为目录 → `readdir` 可读取并统计当前目录直属 `*.csv` 文件数(不区分大小写，与导入识别一致)。`ENOENT` 归类为 `not_found`，`ENOTDIR` 或非目录归类为 `not_directory`，权限不足或读取失败归类为 `unreadable`。
- `directory` 始终返回规范化后的绝对路径，即使无效也返回，便于前端提示实际解析位置；`csvFileCount` 仅在有效时为数字，否则为 `null`。
- 接入全局 `/api/v1` 认证与 CSRF 校验(写请求)；响应加 `Cache-Control: no-store`；不读取或返回文件内容与凭据。
- `PATCH /api/v1/settings` 与 `PATCH /api/v1/import/accounts/directory` 的目录校验改用同一检查函数，仍以 `404 CONFIG_NOT_FOUND` 与具体原因消息拒绝无效目录，不覆盖已保存目录，保持既有契约与测试预期。
- 不实现 `/api/v1/fs/*` 目录列举接口；前端不提供应用内目录浏览器。

#### Electron 系统原生目录选择

- 主进程新增 IPC `dd:selectDirectory`：仅接受受信任渲染页面调用(`isTrustedSender`)，调用 `dialog.showOpenDialog`，属性 `["openDirectory"]`，标题“选择配置文件目录”；请求可带 `defaultPath` 字符串，取消返回 `null`，确认返回首个选中目录的绝对路径。
- 预加载脚本向 `window.ddDesktop` 暴露 `selectDirectory(options?)`；前端类型 `DesktopBridge` 增加可选方法，保持对不含该方法的旧桥接/纯浏览器环境兼容。
- 前端 `apps/web/src/lib/desktop-directory.ts` 提供 `hasDesktopDirectoryPicker()` 与 `pickDesktopDirectory(defaultPath?)`：校验 `window.ddDesktop.host === "electron"` 且 `selectDirectory` 为函数；取消、非字符串或空字符串统一返回 `null`；桥接调用异常由入口映射为“无法打开系统目录选择窗口，请手动输入路径。”
- 两处入口仅在桌面桥可用时显示“选择目录”次按钮(带 `folder` 图标)；浏览器访问时不渲染按钮，并在说明文案中解释浏览器无法提供本机完整路径，可手动输入或在 Electron 桌面端使用选择窗口。
- 点击原生选择按钮时，`defaultPath` 优先取当前输入已校验通过时的规范化目录，否则取当前已保存目录；返回路径后回填输入草稿并立即触发校验，仍需用户点击保存；取消不改变草稿。选择按钮进行中显示加载样式并禁用重入。
- 原生窗口是 Electron 系统模态，不在页面中新增 Web 弹窗，不产生嵌套 `<dialog>` 问题；导入弹窗编辑态可直接使用，不再切换弹窗视图。

#### 前端共享实时校验

前端抽取共享校验 hook(`useAccountDirectoryValidation`)与反馈组件(`DirectoryValidationFeedback`)，两个入口使用同一状态机和同一 API，不各自实现文案或阻断规则。

| 状态 | 触发 | 展示与保存行为 |
| --- | --- | --- |
| `idle` | 首次进入、未交互、值未改动 | 不显示错误也不显示可用提示；保存时按当前草稿触发校验 |
| `checking` | 输入停顿 300ms、失焦、原生选择路径后立即触发 | 显示“正在校验目录…”；提交时等待本次结果，不发送保存请求 |
| `valid` | 服务端返回 `status=ok` | 显示“目录可用，包含 N 个 CSV 文件”或“目录可用，当前没有 CSV 文件”；输入文本与规范化路径不同时补充“解析为 …” |
| `invalid` | 空值、超过 4096 字符或服务端返回 `not_found` / `not_directory` / `unreadable` | 显示具体原因，输入框 `aria-invalid="true"`；阻止保存并把焦点定位到输入框 |
| `error` | 校验请求失败(网络、5xx) | 显示“无法校验目录，请重试”并提供重试入口；视为未通过校验，阻止保存 |

- 输入变化后 300ms 防抖校验；失焦立即校验当前值；原生选择路径后跳过防抖立即校验。首次加载已保存目录或进入编辑态不主动报错。
- 每次请求带序号，过期响应不得覆盖当前输入的新状态；重置、输入变化或新校验会丢弃旧结果。
- 本地先拦截空值与超长输入，其余交给服务端权威校验；保存接口仍保留服务端最终校验，防止目录在实时校验后、保存前被删除或改权限。
- 校验模型与展示分离：设置页与导入弹窗共享 hook、反馈组件与 `.directory-feedback` 样式；设置页保存前对未通过校验的账号目录阻止整个设置提交，导入弹窗保存并读取前同样阻止，错误映射回同一字段并保留输入。
- 反馈使用现有语义令牌和图标(`loader`、`checkCircle`、`alertCircle`、`refresh`)，不新增图标库；通过 `aria-describedby` 关联说明与反馈，无效时设置 `aria-invalid`，提交失败聚焦输入框；不逐字段使用高频 live 播报。

#### 入口集成

- **设置页“账号配置 → 配置文件目录”**：保留现有路径输入、帮助说明、已保存值提示与预览逻辑；桌面端输入框右侧显示“选择目录”次按钮，点击调用系统原生目录选择窗口；浏览器端不显示按钮并通过帮助文案说明限制。选择结果只写入草稿并立即校验，用户仍需点击“保存设置”才持久化。草稿未保存时下方预览仍显示已保存目录并保留现有提示。保存时若账号目录校验未通过，切回“账号配置”分组、聚焦输入框并显示原因，不发送 `PATCH /settings`；校验中保存栏显示“正在校验配置文件目录…”。
- **同步账号配置弹窗“更改目录”**：编辑态路径输入行保留“保存并读取 / 取消”，桌面端新增“选择目录”按钮；下方显示同一实时校验反馈，替换原先只在保存失败后出现的错误区域(服务端保存错误仍显示在同一位置)。点击“保存并读取”或按 Enter 前先等待校验结果，无效时不调用 `PATCH /import/accounts/directory`；取消/Esc 退出编辑并重置校验状态。浏览器端编辑态显示手动输入说明。
- 两处成功后沿用现有行为：设置页更新查询缓存并 toast 新目录；导入弹窗使用响应中的最新导入列表刷新文件标签与待移除账号。失败时保留草稿、就地显示原因，不覆盖已保存目录。

#### 复用清单与差异

- 参考实现：[`SettingsPage.tsx`](../../apps/web/src/pages/SettingsPage.tsx) 的账号配置字段、吸底保存栏、分组切换与草稿处理；[`AccountImportDialog.tsx`](../../apps/web/src/components/AccountImportDialog.tsx) 的路径行、编辑态按钮、内联错误与页脚；[`Dialog.tsx`](../../apps/web/src/components/Dialog.tsx) 的原生对话框；样式基线位于 [`styles.css`](../../apps/web/src/styles.css) 的 `.settings-field`、`.settings-path-field`、`.import-path`、`.field-help`、`.inline-error`。
- 复用原语与组件：共享 `useAccountDirectoryValidation`、`DirectoryValidationFeedback`、`hasDesktopDirectoryPicker` / `pickDesktopDirectory`、API client 函数与共享 Zod schema；沿用现有按钮、帮助/错误样式与图标。
- 差异：不新增目录选择器弹窗、目录列表或表格/类表格列表，表格列宽、粘性列与列宽持久化协议不适用；不新增 `.xxx-table` 或目录浏览器专用样式。原生选择窗口由 Electron 主进程提供，Web 端不伪造选择能力。无新增数据库字段、设置键或第三方依赖。

#### 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant F as 路径输入与校验
  participant A as 服务端校验 API
  participant D as 本机配置目录
  participant E as Electron 桥接
  U->>F: 输入路径(停顿 300ms 或失焦)
  F->>A: POST /settings/accounts-directory/validate
  A->>D: 规范化、stat、readdir、统计 CSV
  D-->>A: 状态与 CSV 数量
  A-->>F: 200 校验结果
  F-->>U: 校验中 / 目录可用 / 不可用原因
  opt Electron 桌面端
    U->>F: 点击“选择目录”
    F->>E: window.ddDesktop.selectDirectory(defaultPath)
    E->>E: 主进程 dialog.showOpenDialog(openDirectory)
    E-->>F: 选中路径或 null(取消)
    F->>F: 回填草稿并立即校验
    F->>A: POST /settings/accounts-directory/validate
    A-->>F: 校验结果
  end
  U->>F: 点击“保存设置”或“保存并读取”
  F->>F: 等待校验；无效则聚焦字段并阻止保存
  alt 校验有效
    F->>A: PATCH /settings 或 /import/accounts/directory
    A->>D: 再次校验并写入设置
    A-->>F: 最新设置或导入列表
  else 校验无效或请求失败
    F-->>U: 保留草稿并显示原因
  end
```

### 失败与恢复边界

| 场景 | 行为 |
| --- | --- |
| 目录不存在/不是目录/无法读取 | 实时校验显示对应原因；保存被阻止；服务端保存接口仍返回 `404 CONFIG_NOT_FOUND`，不覆盖已保存目录 |
| 校验请求失败或超时 | 显示可重试错误；不把未知状态当作有效；保存前重试校验 |
| 输入快速变化 | 旧请求结果被忽略，以最后一次输入为准 |
| 浏览器访问 | 不显示“选择目录”按钮，帮助文案说明浏览器限制；保留手动输入、相对路径/`~` 与实时校验 |
| Electron 原生对话框取消 | 不改变草稿；保留原校验状态与输入 |
| Electron 原生对话框异常 | 字段就地显示“无法打开系统目录选择窗口，请手动输入路径。”，保留输入 |
| 目录中没有 CSV 文件 | 校验与保存仍有效，提示当前没有 CSV 文件；预览与导入行为沿用现有空结果 |
| 选择/校验后目录被删除 | 保存接口拒绝，错误就地显示并保留草稿与输入 |

### 验证与已知边界

- 自动化门禁：`pnpm check` 通过(shared 23 项、server 240 项通过/2 项 POSIX 权限用例跳过、desktop 21 项、web 8 项、脚本测试 18+5+6 项；类型检查与 lint 通过，仅有既有非阻断警告)；`pnpm build` 通过，首屏预算 `352.51 kB minified / 109.12 kB gzip`。
- 实际入口 `http://127.0.0.1:8765/` 已重启加载最新构建并在浏览器实测：两处入口无“选择目录”按钮且显示浏览器限制说明；无效路径实时报错、保存被阻止并聚焦输入框、保留草稿与预览；有效路径显示 CSV 数量与规范化路径，保存后更新为规范化目录并 toast；导入弹窗目录更新后刷新文件/行列表；浏览器控制台 0 errors，服务端日志无新增错误。1280 与 390 宽度下页面/弹窗无横向溢出；截图见仓库外证据 `dd-directory-light-settings-browser.png`、`dd-directory-light-settings-invalid-1280.png`、`dd-directory-light-settings-390.png`、`dd-directory-light-import-edit-1280.png`、`dd-directory-light-import-edit-390.png`。
- Electron：主进程目录对话框 handler、选项构建、取消/非法返回值、不可信来源拒绝有单元测试；预加载与渲染层桥接辅助有单元测试。渲染层在浏览器中用主世界 stub `window.ddDesktop.selectDirectory` 验证了两处入口显示“选择目录”、传参 `defaultPath`、回填后立即校验、取消保持草稿、异常显示字段错误且不自动保存。真实 Electron 桌面应用内系统文件夹窗口的人工点击未执行(本会话未启动桌面 GUI 自动化)，属未执行项。
- 已知边界：浏览器端不提供可视化目录选择，用户手动输入绝对/相对仓库根路径或 `~` 路径并依赖实时校验；Electron 桌面端才有系统原生选择窗口。跨浏览器可视化目录浏览与 File System Access API 评估见上文，本次均不采用。

### 文档同步

已同步更新 [DESIGN.md](../../DESIGN.md) 设置页规则、[account-directory-import.md](account-directory-import.md) 的路径配置说明、[api-contract.md](api-contract.md) 的校验接口与校验语义、[README.md](../../README.md) 文档索引、[specs/README.md](../specs/README.md) 规格清单以及本设计与 [SPEC-0004](../specs/0004-account-directory-picker.md) 的状态和验收证据。
