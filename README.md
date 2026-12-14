## domain-dashboard

本地单用户域名控制台，用 Cloudflare-inspired 面板统一管理多家注册商的域名资产、状态与 **NS(Name Server, 域名服务器) 委派变更**。

当前版本已用 Mock Provider 实现可验收的 Phase 0：默认免密本地访问（可选密码模式）、概览、域名清单/详情、账号管理与连接测试、NS 批量变更（预览/确认/逐域名执行/回读/部分失败）、CSV 导出。真实注册商 API 尚未接入。

### 快速开始

```bash
pnpm install
pnpm build
pnpm start
```

打开 <http://127.0.0.1:8765/>。默认 `DD_AUTH_MODE=off`，只监听回环地址，打开即进入，不需要创建密码；数据写入被 `.gitignore` 排除的 `data/`。需要密码登录时设置 `DD_AUTH_MODE=password` 后启动。开发模式使用 `pnpm dev`，完整检查使用 `pnpm check`。

### 已实现

- 默认免密本地访问；可选密码模式（scrypt 哈希、HttpOnly 会话 Cookie、登录限流）。两种模式都保留 CSRF 校验。
- 3 个 Mock 账号、1,000 条演示域名；凭据 AES-256-GCM 加密保存，前端不可见。
- 概览：状态指标、需要关注、账号健康、到期与注册商分布。
- 域名：服务端分页/筛选/排序、底部批量条、详情抽屉、CSV 导出。
- 表格：精确列宽（拖动/键盘/双击重置/持久化）、填充列吸收剩余宽度、拖动只改被拖列、常驻短分隔线、列显隐与可选列顺序。
- 外壳：展开 248/图标轨 56，实例行与导航之间用分隔线，悬停/聚焦 peek 只覆盖内容不推挤；底部固定/收起按钮与 `[` 快捷键，Esc 收起；收起态保留实例状态与分组分隔线。
- 账号：新增/编辑、只读/可写切换、连接测试、Mock 域名导入。
- NS 变更：三步向导 + 结果页、预览 diff、风险提示、幂等键、逐域名回读、部分失败与重试入口。
- 窄屏：侧栏抽屉、表格转卡片、卡片保留排序/列显隐/全选/分页等价入口。

### 本轮边界

- 真实 Spaceship、Hostinger、OpenProvider、西部数码、Truehost 接入未执行。
- 同步任务中心、完整审计页、设置页、深色模式、DNS 记录、通知、续费/注册/转移/删除未实现。
- 西部数码与 Truehost 在账号页显示为待接入，需要代理/Reseller 资格。
- Mock 模式不访问真实注册商；所有测试连接与 NS 变更只作用于本地 SQLite。

### 工程

- 全 TypeScript pnpm workspace：`apps/server`、`apps/web`、`packages/shared`。
- Fastify + SQLite/Drizzle + React/Vite/Tailwind；Zod 契约在 `packages/shared`。
- 服务只监听 `127.0.0.1:8765`；运行时数据、会话密钥与主密钥均在 `data/`，不进入版本库。
- 表格设计实验：`/design/table-lab`，对比 Cloudflare Kumo 与自研组件，以及基础/查找/操作/工作台四档；新建 Cloudflare 风格页面优先用 Kumo，正式表格采用 Kumo 外壳 + 自研精确列宽层。
- 验证：`pnpm check` 覆盖类型检查、Biome、shared/server 测试；生产构建后从实际入口走查。

### 文档

- [重设计规格](docs/design/console-redesign.md)
- [本地认证模式](docs/design/auth-mode.md)
- [API 契约](docs/design/api-contract.md)
- [设计令牌与组件规则](DESIGN.md)
- [表格组件复用说明](apps/web/src/components/table/README.md)
- [多注册商域名管理面板调研报告](docs/multi-registrar-domain-panel-research.md)
- [ADR-0001：全 TypeScript 本地域名管理面板技术栈](docs/adr/0001-tech-stack.md)
- [ADR-0002：表格正式基线采用自研精确列宽组件](docs/adr/0002-table-baseline.md)
- [ADR-0003：Cloudflare 风格页面优先使用 Kumo](docs/adr/0003-kumo-first.md)
- [域名管理面板架构设计](docs/architecture.md)
- [HTML 原型说明](prototype/README.md)

### License

[MIT](LICENSE)
