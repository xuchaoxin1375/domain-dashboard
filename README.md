## domain-dashboard

本地域名管理面板的调研、设计与本地实现仓库。目标是用一个 WebUI 统一管理多家注册商的域名，核心能力是 **NS(Name Server, 域名服务器) 委派变更** 与 **域名状态统计**。

Phase 0 walking skeleton 已实现；尚未接入真实注册商 API，也不包含真实 API 凭据或生产数据。

### 文档

- [多注册商域名管理面板调研报告](docs/multi-registrar-domain-panel-research.md)
- [ADR-0001：全 TypeScript 本地域名管理面板技术栈](docs/adr/0001-tech-stack.md)
- [域名管理面板架构设计](docs/architecture.md)

### 目标范围

- 注册商：Spaceship、西部数码、Hostinger、OpenProvider、Truehost。
- P0：统一域名清单、状态统计、NS 查看与批量变更、账号与凭据管理、同步与审计。
- P1：DNS 记录、到期提醒、锁与隐私。
- P2：续费、注册、转移、删除。

### 当前状态

- 技术栈与架构：`Accepted`；Phase 0 walking skeleton 已实现。
- 登录方式：已实现本地密码登录（scrypt 哈希 + HttpOnly 会话 Cookie）。
- 代码骨架：已创建（pnpm workspace：`apps/server`、`apps/web`、`packages/shared`）。
- 真实 API 调用：未执行；当前使用 Mock Provider 提供 1,000 条演示域名。

### 快速开始

```bash
pnpm install
pnpm dev
```

打开 `http://127.0.0.1:8765`，首次访问先创建本地密码。开发模式会启动 Fastify 与 Vite 构建监听；生产构建使用 `pnpm build` 后运行 `pnpm start`。运行时数据写入被 `.gitignore` 排除的 `data/`。

验证：

```bash
pnpm check
```

### 后续

Phase 0 已使用 Mock Provider 完成本地骨架；Phase 1 真实接入前需确认 Spaceship、Hostinger、OpenProvider 的测试账号与限流额度，西部数码/Truehost 仍需代理或 Reseller 资格。

### License

[MIT](LICENSE)
