## domain-dashboard

本地域名管理面板的调研与设计仓库。目标是用一个 WebUI 统一管理多家注册商的域名，核心能力是 **NS(Name Server, 域名服务器) 委派变更** 与 **域名状态统计**。

当前处于设计阶段，尚未创建应用骨架，也不包含真实 API 凭据或生产数据。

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

- 技术栈与架构：`Proposed`，设计保留，暂不实现。
- 登录方式：待定；密码登录为推荐方案。
- 代码骨架：未创建。
- 真实 API 调用：未执行。

### 后续

恢复实现前先确认登录方式与西部数码/Truehost 的接入资格，再从 Phase 0 的 walking skeleton 开始；Phase 0 先使用 Mock Provider，不接触真实账号。

### License

[MIT](LICENSE)
