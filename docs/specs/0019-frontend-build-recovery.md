## SPEC-0019：前端构建版本检测与资源加载失败恢复

- 状态：Implemented（2026-12-20 必需 AC 全部验证，等待用户验收后提交）
- 日期：2026-12-20
- 关联：[设计说明](../design/frontend-build-recovery.md)、[API 契约](../design/api-contract.md)、[本地 WebUI 运维体验与命令行控制](../design/local-ops-experience.md)、[DESIGN.md](../../DESIGN.md)

### 目标与用户结果

- 目标：解决代码重新构建后，已打开的旧标签页点击路由触发旧 chunk 404 导致的白屏，并让用户及时知道页面已有新版本。
- 用户/角色：访问本地/局域网 WebUI 的管理员，在服务器本机或其他设备上使用浏览器，期间服务端或前端可能被重新构建。
- 成功结果：
  - 页面能检测自身前端构建与服务器当前构建不一致并提示刷新；
  - 旧 chunk 加载失败时自动刷新一次恢复，失败时不循环并显示错误兜底页；
  - 任何未捕获渲染错误不再显示空白页。

### 范围

- 包含：
  - Vite 构建注入 `web-build-id` meta；
  - `/api/v1/health` 新增 `webBuildId`（可为 `null`）及共享 schema；
  - AppShell 页面版本提示条与刷新按钮；
  - `vite:preloadError` 监听、`sessionStorage` 冷却与一次自动刷新；
  - 根级与路由级 ErrorBoundary 错误兜底；
  - SPA 回退 `index.html` 返回 `Cache-Control: no-store`；
  - 相关文档、测试与索引同步。
- 不包含：
  - 不实现 Service Worker、离线缓存、WebSocket 推送或新的后台轮询接口；
  - 不在空闲时自动刷新页面，不保存/恢复未提交表单草稿；
  - 不改变 `buildChanged` 服务待重启判定、生命周期重启协议、认证/权限、数据库或注册商接入；
  - 不修改静态资源 gzip/ETag 行为与首屏预算阈值。
- 支持范围：当前桌面/窄屏浏览器与 Electron WebUI；`webBuildId` 缺失时与旧服务端/旧构建兼容。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 构建标识仅作为低敏感版本 token，不包含 IP、文件路径、令牌或凭据。
  - 自动刷新只由页面资源加载失败触发，每 10 秒最多一次；不得因网络或资源持续失败形成刷新循环。
  - 页面版本提示为只读提示与显式刷新按钮，不自动触发页面重载或服务重启。
  - 健康接口新增字段保持向后兼容，缺失/`null` 不导致前端异常。
- 错误与恢复：
  - 冷却期内或 `sessionStorage` 不可用时不自动刷新，由 ErrorBoundary 显示可操作错误页。
  - 普通渲染错误不自动刷新，仅显示兜底页与手动重载按钮。
  - 路由级错误在切换到其他路由后清除，根级错误提供重新加载页面操作。
- 质量目标：不新增外部依赖；不突破 `apps/web` 首屏预算；1280 与窄屏通知条/错误页无页面级横向溢出；控制台无新增未捕获错误。
- 正确结果依据：
  - [设计说明](../design/frontend-build-recovery.md) 的构建标识、提示与恢复机制；
  - Vite 动态导入 `vite:preloadError` 事件与 React ErrorBoundary 语义；
  - 现有健康接口契约 [API 契约](../design/api-contract.md) 与待重启提示规则 [local-ops-experience](../design/local-ops-experience.md)；
  - [DESIGN.md](../../DESIGN.md) 的提示、按钮、颜色与可访问性规则。

### 验收条件

- AC-01 [MUST] Given 执行前端构建，When 检查输出 `apps/web/dist/index.html` 与 `GET /api/v1/health`，Then `index.html` 含 `meta[name="web-build-id"]`，健康响应 `webBuildId` 与当前 `index.html` 一致；再次构建后标识变化；`staticRoot/index.html` 缺失或旧构建无该 meta 时 `webBuildId` 为 `null`，响应不泄露路径、IP 或令牌。
- AC-02 [MUST] Given 页面自身 `web-build-id` 与健康接口 `webBuildId` 均存在且不同，When 健康轮询或窗口聚焦刷新完成，Then AppShell 顶栏下方显示“页面已有新版本”通知条与“刷新页面”按钮并说明未保存输入风险；两者相同或任一缺失时通知条不显示；点击“刷新页面”重新加载当前 URL，加载最新构建后通知条消失。
- AC-03 [MUST] Given 旧标签页点击路由触发 Vite 预加载/动态导入失败，When 距上次自动刷新超过 10 秒冷却期且 `sessionStorage` 可用，Then 阻止默认抛错并自动刷新页面一次；Given 处于冷却期内、存储不可用或自动刷新后仍失败，Then 不再自动刷新，显示错误兜底页与可点击的“重新加载页面”。
- AC-04 [MUST] Given 页面渲染抛出未捕获错误或路由懒加载组件失败，When ErrorBoundary 捕获，Then 根级错误显示品牌错误卡片与重载按钮，路由级错误保留外壳并在内容区显示错误提示与重载按钮；正常内容不出现空白页；路由级错误在导航到其他路由后清除。
- AC-05 [MUST] Given 现有 `buildChanged` 为 `true` 或触发生命周期重启，When 页面显示提示或等待重启恢复，Then 原“服务代码已更新，待重启”通知、重启确认与 `startedAt` 变化后自动刷新行为保持；健康响应新增 `webBuildId` 不破坏 `ops status` 与旧服务端兼容。
- AC-06 [MUST] Given 实现完成，When 运行 `pnpm check`、`pnpm build` 并在实际入口重启加载最新构建验证页签版本提示、旧 chunk 失败自动恢复与错误兜底，Then 检查与构建退出码为 `0`；文档、API 契约与索引同步；未执行项与平台边界如实记录。

### 风险与恢复边界

- 影响面：前端构建配置、共享健康 schema、服务端静态入口/健康路由、AppShell 与根/路由渲染、文档；不涉及数据库迁移、认证、权限与业务 API 数据。
- 风险等级：L2（T1/L1，跨前后端健康字段与全局渲染兜底，可能影响所有页面加载与刷新行为；通过 10 秒冷却、存储失败降级、普通错误不自动刷新与浏览器实测收敛）。
- 恢复边界：纯代码与构建配置改动，可整体回退；无数据迁移，不需要备份；旧前端忽略新增 `webBuildId` 字段。

### 设计说明

实现机制、关键决策、机制图与失败边界见 [前端构建版本检测与资源加载失败恢复设计](../design/frontend-build-recovery.md)。

关键决策：

- 采用构建注入 meta + 健康接口返回当前值的轻量构建标识，避免轮询 `index.html` 本体或新增版本接口；
- 版本变化只提示不自动刷新，避免打断未保存输入；chunk 失败才自动恢复一次；
- 使用 `sessionStorage` 时间戳冷却并在存储不可用时禁用自动刷新，错误页作为最终归宿。

### 任务

- T-01：实现构建标识注入、服务端 `webBuildId` 读取与健康契约扩展。
  - AC：AC-01
  - 依赖：无
  - 范围：`apps/web/vite.config.ts`、`packages/shared/src/schemas.ts`、`apps/server/src/routes/health.ts`、`apps/server/src/app.ts`、相关测试
  - 完成：构建产物含 meta；健康接口读取当前 `index.html` 且缺失返回 `null`；旧构建兼容
  - 验证：`pnpm --filter @domain-dashboard/server test`、构建后检查 `dist/index.html` 与健康响应
  - 证据：E1（health.test.ts 4 项通过）、E2（`pnpm build` 后 `index.html` 含 `web-build-id`；两次构建标识由 `mxvn1qgh-75zyn2vq` 变为 `mxvn431u-910fzvcz`）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现 chunk 加载失败自动恢复与 ErrorBoundary 页。
  - AC：AC-03、AC-04
  - 依赖：无
  - 范围：`apps/web/src/lib/chunk-recovery.ts`、`apps/web/src/lib/build-version.ts`、`apps/web/src/components/PageErrorBoundary.tsx`、`apps/web/src/main.tsx`、`apps/web/src/components/AppShell.tsx`、`apps/web/src/styles.css`、相关测试
  - 完成：预加载失败一次自动刷新、冷却不循环、根/路由错误兜底与提示条；无表格样式新增
  - 验证：`pnpm --filter @domain-dashboard/web test`、浏览器实际入口走查
  - 证据：E1（build-version/chunk-recovery 等 web 60 项通过）、E3（Playwright 8765 走查 34 项通过：版本提示、10 秒冷却自动刷新一次、冷却错误兜底、路由切换重置、手动重载、根级错误卡片、旧待重启提示；截图已查看）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：同步文档、API 契约与索引并完成门禁验证。
  - AC：AC-05、AC-06
  - 依赖：T-01、T-02
  - 范围：`docs/design/frontend-build-recovery.md`、`docs/specs/0019-frontend-build-recovery.md`、`docs/specs/README.md`、`docs/design/api-contract.md`、`docs/design/local-ops-experience.md`、`docs/runbook.md`、`DESIGN.md`、`README.md`
  - 完成：`pnpm check`、`pnpm build` 通过；实际入口重启与浏览器走查记录；文档一致
  - 验证：`pnpm check`、`pnpm build`、`pnpm ops restart`、浏览器验证
  - 证据：E1（`pnpm check` 退出码 0：shared 32、server 375+2 skip、desktop 21、web 60、ops 30、windows 5、electron 6；Biome 0 error）、E2（`pnpm build` 退出码 0，首屏预算 365.89 kB / 112.97 kB gzip）、E3（临时 `--no-lan` + `DD_AUTH_MODE=off` 走查后恢复 `http://192.168.1.23:8765/`：mode=lan、authMode=password、startedAt=2026-12-20T09:26:34.308Z、buildChanged=false、webBuildId=mxvn431u-910fzvcz、`/settings` 200 且 `cache-control: no-store`）
  - 状态：VERIFIED
  - 下一步：等待用户验收
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 设计说明构建标识章节 | `apps/web/vite.config.ts`、`packages/shared/src/schemas.ts`、`apps/server/src/routes/health.ts`、`apps/server/src/app.ts` | test/build/manual | 设计/构建 E1、E2：`health.test.ts` 4 项通过；`index.html` 含 `web-build-id`，两次构建标识变化；健康 `webBuildId` 与当前 meta 一致，缺失/无 meta 返回 `null` | PASS |
| AC-02 | 设计说明页面版本提示章节 | `apps/web/src/lib/build-version.ts`、`apps/web/src/components/AppShell.tsx` | test/manual | E1：build-version 测试通过；E3：Playwright 重建后显示“页面已有新版本”，未自动刷新，1280/390 无横向溢出，点击“刷新页面”后新 meta 生效且提示消失 | PASS |
| AC-03 | 设计说明 chunk 恢复章节 | `apps/web/src/lib/chunk-recovery.ts`、`apps/web/src/main.tsx`、`apps/web/src/components/PageErrorBoundary.tsx` | test/manual | E1：chunk-recovery 测试通过；E3：路由拦截首次 `SettingsPage` 404 后自动刷新并恢复 `/settings`（请求 2 次），冷却中不自动刷新并显示兜底错误页，手动重载可恢复 | PASS |
| AC-04 | 设计说明错误兜底章节 | `apps/web/src/components/PageErrorBoundary.tsx`、`apps/web/src/main.tsx`、`apps/web/src/components/AppShell.tsx` | manual | E3：冷却失败显示路由级 `.alert.alert-danger` 并保留外壳，切换路由后错误清除；模拟渲染异常显示根级品牌错误卡片与重载按钮；截图已查看；控制台无未捕获页面错误 | PASS |
| AC-05 | 现有待重启与生命周期契约 | `apps/server/src/routes/health.ts`、`apps/web/src/components/AppShell.tsx` | test/manual | E1：server/ops/web 既有测试全部通过；E3：更新服务端 dist 后旧“服务代码已更新，待重启”通知条仍显示；实际入口健康 `buildChanged=false`、`ops status` 字段正常 | PASS |
| AC-06 | 项目交付门禁 | 全量变更与文档 | build/manual | E1：`pnpm check` 退出码 0；E2：`pnpm build` 退出码 0（365.89 kB / 112.97 kB gzip）；E3：实际入口 `http://192.168.1.23:8765/` 已恢复 LAN/密码模式并加载最新构建；文档、API 契约与索引已同步 | PASS |

### 验证记录

- 环境：Windows 11 + PowerShell；Playwright Python Chromium headless；仓库外证据目录 `C:/Users/Administrator/AppData/Local/Temp/opencode/dd-build-recovery/`（`verify.py`、`verify_results.json`、`shots/`）。
- E1 全量检查：`pnpm check` 退出码 `0`。shared 32 项通过、server 375 项通过（2 项既有 skip）、desktop 21 项通过、web 60 项通过、ops 30 项通过、windows 5 项通过、electron 6 项通过；Biome 0 error（239 项既有 warning、2 项既有 info，均为存量文件与配置弃用提示）。
- E2 构建：`pnpm build` 退出码 `0`；`apps/web/dist/index.html` 含 `<meta name="web-build-id" content="mxvn431u-910fzvcz">`；首屏预算 `index-BPSxMRCy.js` 365.89 kB / 112.97 kB gzip 通过；构建后健康接口 `webBuildId` 与 meta 一致。
- E3 浏览器走查：临时以 `--no-lan` 与 `DD_AUTH_MODE=off` 在同一端口 `8765` 启动最新构建，34 项检查全部通过、0 失败；服务端日志 338 条解析记录、0 解析错误、0 warn/error/4xx/5xx（排除既有的 `DD_AUTH_MODE=off` 启动提示）。走查覆盖正常加载与 `/settings`、重建后版本提示与刷新、旧 chunk 404 自动刷新恢复、冷却错误兜底/路由重置/手动重载、根级渲染错误卡片、既有待重启通知条；截图已在 1280 与 390 视口实际查看，无页面级横向溢出，正常与版本/自动恢复流程无未预期控制台错误。
- E4 实际入口恢复：`http://192.168.1.23:8765/` 运行最新构建，`startedAt=2026-12-20T09:26:34.308Z`、`mode=lan`、`bindHost=0.0.0.0`、`authMode=password`、`buildChanged=false`、`webBuildId=mxvn431u-910fzvcz`；`/settings` 返回 `200` 且 `cache-control: no-store`。
- 未执行/边界：未在真实局域网密码登录会话中重复 UI 操作（沿用同端口临时免密走查，最终已恢复 LAN/密码实例并核对健康与页面响应）；未单独在 macOS/Linux 与 Electron 壳执行浏览器走查；chunk 404 与根级异常通过请求拦截与模拟存储异常触发，未在真实构建清理窗口内人工竞态复现。未执行项不作为通过依据。

### 规格变更记录

- 2026-12-20：创建规格与设计说明，用户确认采用完整推荐方案（chunk 失败自动恢复 + ErrorBoundary + 前端构建版本提示）。
