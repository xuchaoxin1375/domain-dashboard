# 前端构建版本检测与资源加载失败恢复设计

- 状态：Accepted（2026-12-20 用户确认按完整推荐方案实施）
- 日期：2026-12-20
- 关联：[SPEC-0019](../specs/0019-frontend-build-recovery.md)、[API 契约](api-contract.md)、[本地 WebUI 运维体验与命令行控制](local-ops-experience.md)、[DESIGN.md](../../DESIGN.md)

## 背景与目标

页面路由使用 `React.lazy` 按需加载，Vite 每次构建会清空 `apps/web/dist` 并生成带新哈希的 chunk。已打开的旧标签页不会随构建重新加载 `index.html`，点击某个路由时仍请求旧 chunk；服务端对缺失的 `/assets/...js` 返回 404，动态导入失败没有兜底，最终 React 卸载整棵树并显示空白页。仅修改后端后执行整体构建也会重建前端，因此同样会触发。

目标：

- 页面能识别自身构建与服务器当前前端构建不一致，并提示用户刷新；不因空闲自动刷新丢失未保存输入。
- 旧 chunk 加载失败时自动刷新一次恢复；自动恢复被冷却或存储限制阻止时显示可操作错误页，不再白屏。
- 与现有 `buildChanged` 待重启提示、生命周期重启自动刷新和旧构建兼容。

## 方案与关键决策

### 构建标识

- `apps/web/vite.config.ts` 增加只在构建时生效的 Vite 插件：每次构建在 `index.html` 的 `<head>` 注入 `<meta name="web-build-id" content="...">`，内容为不透明的短版本串，不使用文件路径、IP 或凭据。
- 服务端健康接口新增 `webBuildId: string | null`：每次请求读取当前 `staticRoot/index.html` 中的 meta；目录、文件缺失或旧构建没有 meta 时返回 `null`。原有 `buildChanged` 仍只表示 `apps/server/dist` 相对服务启动时间有更新，语义不变。
- 前端启动时读取当前文档的 `meta[name="web-build-id"]`，与健康接口返回值比较。两者都存在且不同即视为页面过期；任一为 `null`（旧服务端、旧构建、开发环境无 meta）时不提示，兼容旧版本。

### 页面版本提示

- 复用 `useHealthStatus` 现有 30 秒轮询与窗口聚焦刷新，不新增请求频率。
- 过期时在 `AppShell` 顶栏下方显示“页面已有新版本”通知条与“刷新页面”按钮，复用现有 `.restart-notice` 样式与 `lifecycle.reloadPage`（清空查询缓存后重载当前 URL）。通知条说明刷新后加载最新页面且未保存输入不会保留。
- 通知条右侧提供关闭图标按钮（可访问名“关闭新版本提示”）：关闭只在当前标签页隐藏这一次提示，不执行刷新、不清空输入；关闭态按当前服务端 `webBuildId` 记忆，后续出现新的 `webBuildId` 时重新显示（2026-12-21 补充）。
- 不在检测到新版本时无条件自动刷新：用户可能正在编辑表单或弹窗内容。刷新由按钮触发；点击路由遇到资源缺失时由下述自动恢复兜底。

### Chunk 加载失败恢复

- `main.tsx` 启动时安装 `vite:preloadError` 监听。首次失败且距上次自动刷新超过 10 秒冷却期时，写入 `sessionStorage` 标记、`preventDefault()` 并调用 `window.location.reload()` 一次。
- `PageErrorBoundary` 包裹根应用与路由内容：
  - 根级兜底使用现有 `.login-shell` / `.login-card` / `.lifecycle-card` 结构与图标，显示错误原因和“重新加载页面”按钮。
  - 路由级兜底保留顶栏与侧栏，在内容区使用 `.alert.alert-danger` 展示错误与“重新加载页面”按钮；按 `pathname + search` 作为重置键，切换到其他路由后清除错误状态。
  - `componentDidCatch` 遇到 chunk 加载错误时复用同一冷却判定尝试自动刷新；若冷却中或 `sessionStorage` 不可用则不循环刷新，展示兜底页。普通渲染错误不自动刷新，只展示兜底页。
- `sessionStorage` 不可用时视为不允许自动刷新，避免无法记录冷却导致刷新循环。手动点击“重新加载页面”不受冷却限制。

### 静态入口新鲜度

- SPA 回退返回 `index.html` 时显式设置 `Cache-Control: no-store`，避免路由路径刷新读到缓存 HTML；带哈希静态资源仍保持现有静态服务与 gzip/ETag 行为。

## 机制图

```mermaid
flowchart TD
  B["Vite 构建<br>注入 web-build-id meta"] --> I["staticRoot/index.html"]
  I --> H["GET /api/v1/health<br>webBuildId"]
  P["已加载页面<br>读取自身 meta"] --> C{"两者均存在且不同?"}
  H --> C
  C -- "是" --> N["AppShell 显示<br>页面已有新版本 + 刷新页面"]
  C -- "否/缺失" --> O["不显示版本提示"]
  N --> R["点击刷新<br>重载当前 URL"]
  R --> I
```

```mermaid
sequenceDiagram
  participant U as 用户
  participant P as 旧页面
  participant S as Fastify 静态服务
  participant R as 新构建 index.html
  U->>P: 点击 /settings
  P->>S: 请求旧 SettingsPage chunk
  S-->>P: 404
  P->>P: 触发 vite:preloadError / lazy 错误
  alt 冷却期内首次失败
    P->>P: 写入 sessionStorage 标记并 preventDefault
    P->>R: location.reload()
    R-->>P: 新 index.html + 新 chunk
  else 冷却中 / 存储不可用 / 普通渲染错误
    P-->>U: ErrorBoundary 错误页 + 重新加载页面
  end
```

## 失败与兼容边界

| 场景 | 行为 |
| --- | --- |
| 旧标签页未刷新、服务器已有新前端构建 | 健康轮询后显示版本提示；用户可直接点刷新 |
| 旧标签页直接点击路由触发旧 chunk 404 | 10 秒冷却内自动刷新一次并恢复 |
| 自动刷新后仍失败或 10 秒内再次失败 | 不循环刷新，显示错误兜底页与手动重载按钮 |
| 网络中断导致动态导入失败 | 首次可尝试自动刷新；仍失败则错误页提示稍后重试 |
| 普通组件渲染异常 | ErrorBoundary 显示错误兜底页，不自动刷新 |
| 旧服务端无 `webBuildId` 或页面无 meta | 不显示版本提示；不抛错 |
| 刷新时正处前端构建清理窗口 | 可能仍失败，由冷却保护避免循环，稍后手动重试 |

不改变数据库、认证、权限、注册商接入或生命周期接口契约；回滚只需移除插件、健康字段前端消费与 ErrorBoundary/监听代码，旧页面会忽略新增健康字段。

## 界面复用与差异

- 参考现有实现：`AppLifecycleScreen` 的 `.login-shell` / `.login-card` / `.lifecycle-card` / `.lifecycle-actions` 错误阻塞页；`AppShell` 的 `.restart-notice` 通知条；`.alert.alert-danger` 与 `.btn` 按钮。
- 复用原语：`Icon`、`LoadingScreen` 所在内容区、`useHealthStatus`、`lifecycle.reloadPage`。不新增表格或私有表格样式。
- 差异：根级错误页使用现有卡片结构展示错误说明；路由级错误提示复用现有 alert 与 `.alert-action`；页面版本提示复用待重启通知条样式。

## 验证

- 单元测试：构建标识读取/比较、健康接口 `webBuildId` 读取与缺失兜底、chunk 错误判定、冷却与预加载事件处理。
- 构建检查：`pnpm build` 产出 `index.html` 含 `web-build-id`，再次构建标识变化且首屏预算仍通过。
- 浏览器走查实际入口 `http://192.168.1.23:8765/` 与页面构建版本提示、旧 chunk 404 自动恢复、冷却后错误兜底、普通错误兜底与路由重置；覆盖 1280 与窄屏无横向溢出、控制台无新增错误。
- 回归现有 `buildChanged` 待重启提示与 `pnpm check`、`pnpm build`。
