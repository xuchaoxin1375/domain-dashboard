## ADR-0001：全 TypeScript 本地域名管理面板技术栈

- 状态：Accepted
- 日期：2026-12-13
- 决策范围：前端、后端、数据库、任务调度、测试与本地部署
- 相关文档：[多注册商域名管理面板调研报告](../multi-registrar-domain-panel-research.md)
- 当前决定：按本记录实现 Phase 0 Mock 可验收面板；真实注册商接入前仍需确认账号、凭据与限流条件。

### 背景

本项目要在一个本地 Web 面板中管理 Spaceship、西部数码、Hostinger、OpenProvider、Truehost 五家注册商的域名，核心操作是 **NS(Name Server, 域名服务器) 委派变更** 与 **域名状态统计**。

已确认的产品约束：

- 默认本机使用，绑定 `127.0.0.1`；可选局域网访问需密码认证且首次设密限制在本机，不开放公网。
- 单用户，预计管理上千个域名。
- 首版技术栈选择 **全 TypeScript**。
- 不引入 Docker、Redis、消息队列或多租户；本机没有安装 Docker。
- 现有 Spaceship Python 客户端作为行为参考与接口资料，不作为运行时依赖。

工程档位按“轻量工具、单人长期自用”处理，但保留长期应用的最小基线：**ADR、数据库迁移、自动化测试、审计日志、凭据加密、失败恢复**。不引入多用户、分布式、SLO 值班和大厂式审批。

### 决策

| 层 | 选择 | 版本基线 | 说明 |
|---|---|---|---|
| 运行时 | Node.js | 24.21.0（本机已安装） | Node 24 仍在支持期；Node 26 LTS 可选，不强制升级 |
| 语言 | TypeScript | 7.0.2 | 当前稳定版；若工具链不兼容，回退 6.x |
| 包管理 | pnpm workspace | 12.x | 本机 12.4.1；提交锁文件 |
| 后端框架 | Fastify | 5.12.x | 插件成熟、Pino 内置、静态资源与 Swagger 支持完整 |
| 参数校验 | Zod | 4.6.x | 前后端共享 schema 与类型 |
| 数据库 | SQLite + Drizzle ORM | Drizzle 0.45.x / drizzle-kit 0.31.x | 单机单用户足够；WAL 模式；迁移可追踪 |
| SQLite 驱动 | better-sqlite3 | 13.2.x | npm 包内含 `win32-x64` 预编译产物；比 `node:sqlite` 的 RC 状态更稳 |
| 日志 | Pino | 10.4.x | 结构化日志、字段脱敏；Fastify 内置 |
| 限流 | Bottleneck | 2.19.x | 按账号独立令牌桶；遵守 `Retry-After` |
| 定时任务 | Croner | 11.1.x | 单进程定时同步；不引入 Redis 队列 |
| 会话与 CSRF | `@fastify/session` + `@fastify/cookie` + `@fastify/csrf-protection` | 11.2.x / 11.1.x / 8.0.x | 本地密码登录、会话 Cookie、写操作 CSRF 防护 |
| Fastify 插件 | `@fastify/static` + `@fastify/helmet` + `@fastify/rate-limit` + `@fastify/compress` | 11.0.x / 13.2.x / 11.3.x / 9.4.x | SPA 静态资源、安全响应头、登录限流、gzip 传输压缩 |
| 前端框架 | React | 19.3.x | 与后台面板模板一致，生态与 AI 资料密度高 |
| 构建 | Vite + `@vitejs/plugin-react` | 8.4.x / 6.3.x | Vite 8 使用 Rolldown；React 插件为官方插件 |
| 样式 | Tailwind CSS + `@tailwindcss/vite` | 4.3.x | CSS-first 令牌；与后台面板模板一致 |
| 路由 | React Router | 8.5.x | 路径路由；Fastify 提供 SPA 回退 |
| 服务端状态 | TanStack Query | 5.108.x | 缓存、失效、轮询任务状态 |
| 表格 | TanStack Table | 9.3.x | 无头表格；配合后台面板模板的列宽与批量条基线 |
| 表单 | React Hook Form + Zod resolver | 7.93.x / 7.0.x | 表单校验与共享 schema |
| 测试 | Vitest + Testing Library + Playwright + MSW | 5.1.x / 16.3.x / 1.66.x / 3.0.x | 单元、组件、端到端、HTTP mock |
| 代码质量 | Biome | 2.6.x | 一个工具完成 lint 与 format；减少配置漂移 |
| 编码转换 | iconv-lite | 0.7.x | 西部数码 GBK/GB2312 响应与请求编码 |
| CSV 导出 | csv-stringify | 6.9.x | 服务端流式导出，避免手工拼接转义 |

### 理由

- **全 TypeScript 是用户已确认的约束**。前后端共享 Zod 契约与领域类型，能减少五家注册商字段差异带来的重复定义；前端表格、批量操作和任务状态也能与后端返回结构直接对齐。
- **Fastify 比 Hono 和 NestJS 更适合当前边界**。Hono 更轻，但静态资源、会话、CSRF、Swagger 等需要自行拼装；NestJS 的依赖注入与模块体系对单用户本地面板过重。Fastify 在能力与复杂度之间更平衡。
- **SQLite 足够支撑上千域名**。域名、状态、账本与审计都是低并发写入；读取以本地查询为主。WAL 模式、合理索引和服务端分页可以覆盖目标规模，不需要 PostgreSQL 的运维成本。
- **better-sqlite3 比 `node:sqlite` 更适合当前阶段**。Node 24 的 `node:sqlite` 仍标记为 Release Candidate；`better-sqlite3` 版本稳定，npm 包内直接包含 Windows x64 预编译产物，安装不需要本机编译工具链。
- **React + 后台面板模板**能直接复用 Cloudflare 风格外壳、表格列宽、批量条与设置页模式；Vue 3 只有外壳候选，完整表格与表单模板较少。
- **本地单进程**避免 Docker、Redis 与反向代理。Fastify 同时提供 API 与构建后的前端静态资源，启动和排障路径最短。

### 放弃的候选

| 候选 | 结论 | 原因 |
|---|---|---|
| Python + React | 不采用 | 能直接复用现有 Spaceship 客户端，但用户已选择全 TypeScript；同时维护两套运行时与类型定义不划算。仅当 TypeScript 移植成本明显失控时重新评估。 |
| 全 TypeScript + Hono | 不采用 | 更轻，但会话、CSRF、静态资源、Swagger 需要更多自行组装；当前没有边缘部署需求。 |
| 全 TypeScript + NestJS | 不采用 | 模块、依赖注入与装饰器对单用户面板过重，样板代码多。 |
| Next.js 全栈 | 不采用 | 本地单机不需要 SSR；Next.js 的服务端运行时与构建复杂度高于 Vite SPA + Fastify。 |
| Bun 运行时 | 不采用 | 原生模块、Playwright 与部分工具链在 Windows 上的确定性不如 Node；本机已安装 Node 24。 |
| Prisma | 不采用 | 迁移与 DX 好，但运行时引擎更重；Drizzle 更贴近 SQL，依赖更少。 |
| `node:sqlite` | 暂不采用 | 当前为 Release Candidate；等稳定后再评估替换 better-sqlite3。 |
| Vue 3 | 不采用 | 后台面板的完整模板与参考实现以 React 为主；Vue 只有外壳候选。 |
| 服务端模板 + HTMX | 不采用 | 首版表格、批量选择、diff 预览和任务轮询交互复杂；少一个构建链的收益不足以抵消 UI 维护成本。 |

### 后果

正面影响：

- 一套语言与一套契约，前后端字段和错误码不容易漂移。
- 前端可以复用后台面板模板，后端可以复用 Fastify 生态。
- 本地部署简单：一个 Node 进程、一个 SQLite 文件、一个数据目录。
- 上千域名的列表、统计和导出可以走服务端分页与流式导出，不把全量数据塞进浏览器。

负面影响与风险：

- **Spaceship Python 客户端不能直接复用**。需要把 P0 所需的分页、状态判定、限流、错误分类和 NS 更新逻辑移植到 TypeScript；P2 的注册、续费、转移、联系人等不移植。
- **原生模块依赖**。`better-sqlite3` 是原生模块，但 npm 包内含 Windows x64 预编译产物；若目标机器架构不同，需要重新验证。
- **TypeScript 7 较新**。若 Vite、Vitest、Drizzle 或 Fastify 类型在 TS 7 下出现兼容问题，先回退 TypeScript 6.x，不改变其他选型。
- **单进程调度**。同步任务与限流器都在一个进程内；进程重启会中断运行中的任务。任务状态与同步游标落库，重启后标记中断并可续跑；会话落 SQLite，重启后仍可保持登录。
- **本地安全不能省**。虽然只绑定回环地址，但 API Key 是高价值资产；必须做密码登录、CSRF、凭据加密、日志脱敏和账号级写保护。默认模式后来由 [ADR-0004](0004-default-writable-accounts.md) 调整为可写，`read_only` 保留为安全阀。

### 关键假设与重选条件

关键假设：

- 本机 Node 24 能稳定运行 Fastify 5、Vite 8、better-sqlite3 与 Playwright。
- 上千域名的列表同步与详情补全可以在后台分批完成，不阻塞页面。
- 五家注册商的 P0 能力都能通过 HTTP API 或 Reseller 模块完成；西部数码需要代理资格，Truehost 需要 Reseller/WHMCS 条件。
- 用户接受本地密码登录，而不是完全无认证。

出现以下情况时回到选型：

- Spaceship P0 移植后发现行为差异不可控，或维护成本明显高于保留 Python sidecar。
- `better-sqlite3` 在目标机器无法安装或运行，且 `node:sqlite` 仍未稳定。
- TypeScript 7 与核心工具链出现无法绕开的兼容问题。
- 需要多用户、远程访问或更高并发，SQLite 与单进程调度不再合适。
- 西部数码或 Truehost 的准入条件无法满足，需要调整覆盖范围或引入 WHMCS。

### 验证状态

- 版本号来自 npm registry 与 Node.js 官方分发列表，核对日期为 2026-12-13。
- 本机已确认 Node `24.21.0`、pnpm `12.4.1`、Git `2.51.0`；Docker 未安装。
- 本机已试跑 `node:sqlite`，可创建内存库并查询；但官方文档仍标记为 Release Candidate。
- 已确认 `better-sqlite3` npm 包包含 `prebuilds/win32-x64.node`。
- 已确认 `@fastify/static`、`@fastify/session`、`@fastify/csrf-protection` 的 Fastify 5 兼容线索。
- **尚未验证**：TypeScript 7 下的完整构建、Vite 8 + React 插件实际启动、better-sqlite3 安装与读写、Playwright 浏览器安装、五家生产 API 调用。
- 上述未验证项放入 walking skeleton 与 Phase 1 的验收，不在本文写成已验证。

### 决策

采用 **Node.js 24 + TypeScript 7 + Fastify 5 + SQLite/Drizzle + React 19/Vite 8/Tailwind 4 + pnpm workspace** 的全 TypeScript 本地单进程架构。

确认本 ADR 后，状态从 `Proposed` 转为 `Accepted`；实现中发现关键假设不成立时，先回到本记录更新选型，不静默改栈。
