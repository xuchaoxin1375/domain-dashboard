## SPEC-0022：API 契约工具链与文档一致性治理

- 状态：Implemented（2026-12-21 必需 AC 已实现并通过自动化与构建后验证；等待用户验收后提交）
- 日期：2026-12-21
- 关联：[API 契约](../design/api-contract.md)、[架构设计](../architecture.md)、[ADR-0001](../../docs/adr/0001-tech-stack.md)
- 说明：本文件兼任 spec 与设计说明，验收条件、机制图、任务与 RTM 统一在此维护。

### 目标与用户结果

- 目标：把 API 契约从“Zod 真源 + 1900 多行手工文档”升级为“Zod 真源 + 路由级自动校验/序列化 + 自动生成 OpenAPI + 契约门禁”，消除已发现的文档与运行时漂移。
- 用户/角色：维护本仓库的开发者与后续 agent；本地单用户 WebUI 不增加必须操作。
- 成功结果：
  - 错误码在共享包集中定义并约束服务端抛出的错误，错误表与实际代码一致。
  - 服务端提供机器可读的 OpenAPI 3.1 文档 `GET /api/v1/openapi.json`，且仓库内快照 `docs/design/openapi.json` 与实际路由、Zod schema 同步。
  - 每个 API 路由声明共享 Zod 请求/响应 schema，由 Fastify 统一校验与响应序列化；非法请求继续返回统一的 `VALIDATION_ERROR` 错误信封。
  - 文档中过期的端点表、字段与示例漂移修正；`architecture.md` 不再维护手写端点清单；`api-contract.md` 保留 schema 无法表达的业务约定。
  - `pnpm check` 与 `pnpm build` 通过，现有 API 行为测试保持通过，实际入口 8765 加载最新构建并可访问契约接口。

### 范围

- 包含：
  - 共享错误码常量/类型与 `apiErrorSchema` 收口；服务端 `HttpError`、`sendError`、`errorBody`、`AccountImportError` 使用该类型。
  - `@fastify/type-provider-zod` 与 `@fastify/swagger` 接入；路由级 Zod schema 绑定与 OpenAPI 生成。
  - OpenAPI 快照生成脚本与测试：路由覆盖检查、快照一致性检查、错误码文档一致性检查。
  - `docs/design/api-contract.md` 事实修正与结构更新、`docs/design/openapi.json` 快照、`docs/architecture.md` 端点表替换、README/spec 索引更新。
- 不包含：
  - 不引入 Apifox/YApi/Postman/SwaggerHub 等外部 API 管理平台或云端契约真源。
  - 不重写为 tRPC/GraphQL/gRPC；不生成独立前端 SDK（前端继续复用 `@domain-dashboard/shared` 类型）。
  - 不改变业务 API 的字段语义、认证、CSRF、幂等键、限流、导入/导出格式与数据库结构。
  - 不新增文档 UI（Scalar/Swagger UI）的公开入口；机器可读契约先以 OpenAPI JSON 与仓库快照交付，后续如需要再加本地只读浏览页。
- 支持范围：当前 Fastify 5.12.x + Zod 4.6.x + TypeScript 7 的本地/局域网/Electron 服务；CSV/XLSX 等二进制或文本流式导出不作为 JSON 响应 schema 序列化。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - 每个 `/api/v1/*` 业务路由（除 OpenAPI 元信息自身）在 OpenAPI 中都有唯一 method+path 条目且带 2xx 响应定义；请求体/查询参数/路径参数使用共享或路由 Zod schema。
  - 校验错误继续返回 `{ error: { code: "VALIDATION_ERROR", message, details } }` 与 HTTP 400；`details` 保留可行动的字段问题。
  - 响应序列化失败（服务端返回与响应 schema 不符）不得把畸形数据发给客户端，按 500 `INTERNAL` 处理并记录错误日志。
  - 原始字节/文本导出（域名 CSV/XLSX、WHOIS CSV）响应体逐字节不变，不能经过 JSON serializer。
  - 未声明 body 的可选请求体（如 test、remove、ops shutdown、WHOIS clear-all）保持“省略 body 也合法”的既有行为。
- 错误与恢复：
  - OpenAPI 快照漂移时 `pnpm check` 失败并提示重新生成命令；不静默覆盖。
  - 文档错误表漏码时契约测试失败；共享错误码新增/删除会触发类型检查与文档测试。
  - 路由迁移出现行为差异时按模块回退，不修改数据库与持久化格式。
- 质量目标：首屏前端预算不受影响；`pnpm check` 的 Biome、类型检查与全部测试通过；生成 OpenAPI 不依赖运行时外部网络；快照稳定可重现。
- 正确结果依据：
  - 2026-12-21 用户确认的“按推荐和优先级修复问题和完善”结论；
  - Fastify 与 `@fastify/type-provider-zod` 官方用法（v1.0.4，支持 Fastify ^5.5 + Zod >=4.2）；
  - [API 契约](../design/api-contract.md) 的通用约定、错误信封与既有测试断言。

### 验收条件

- AC-01 [MUST] Given 共享包定义 `ERROR_CODES`/`ApiErrorCode` 与 `apiErrorSchema`，When 服务端抛出任意 `HttpError`/`sendError`/`errorBody` 或 `AccountImportError` 使用未登记码，Then TypeScript 类型检查失败；When 运行契约测试，Then 每个已登记 API 错误码都出现在 `docs/design/api-contract.md` 的错误表中，且文档不再列举未实现的错误码（保留说明性文字除外）。
- AC-02 [MUST] Given 调用 `GET /api/v1/openapi.json`，Then 在已认证会话（免密模式自动会话）下返回 OpenAPI 3.1 JSON，包含所有已注册 `/api/v1` 业务路由的 method、path、参数与响应定义；快照测试比对 `docs/design/openapi.json` 与实际生成文档一致。
- AC-03 [MUST] Given 路由声明的共享 Zod 请求 schema 校验失败，When 请求 API，Then 返回 `400 VALIDATION_ERROR` 且 `details` 为字段问题列表；Given 成功请求，Then 响应经对应 Zod 响应 schema 序列化与原业务语义一致，现有 server 测试全部通过；Given CSV/XLSX 导出，Then 响应字节、Content-Type 与 Content-Disposition 保持不变。
- AC-04 [MUST] Given 文档修正完成，When 阅读 `docs/architecture.md` 与 `docs/design/api-contract.md`，Then 不再存在未注册端点（`POST /api/v1/sync`、`GET /api/v1/operations`、`POST /api/v1/operations/:id/rollback`）或与 schema 矛盾的字段示例；`api-contract.md` 明确 OpenAPI 位置、快照生成命令与真源边界；README 与 spec 索引已登记本规格。
- AC-05 [MUST] Given 实现完成，When 运行 `pnpm check` 与 `pnpm build`，Then 均退出码 0；When 检查实际入口 8765（按当前运行模式重启/加载新构建），Then `/api/v1/health` 正常且 `/api/v1/openapi.json` 可访问（认证模式按登录规则），无新增服务端 error 日志。

### 风险与恢复边界

- 影响面：服务端路由注册与错误处理、共享错误码类型、构建产物依赖、文档与测试；不涉及数据库迁移与前端页面。
- 风险等级：L2（T2，跨所有 API 路由的校验/序列化路径变化，但无数据与外部副作用；可通过停止迁移单个路由或整体回退代码恢复）。
- 恢复边界：代码与生成快照可整体回退；未修改持久化数据结构；OpenAPI 快照是生成物，可重新生成。

### 设计说明

- 契约真源仍为 `packages/shared` 的 Zod schema 与共享常量；`docs/design/openapi.json` 与 `docs/design/api-contract.md` 是派生/补充文档，不再手写第二套字段。
- 服务端在 `buildApp` 安装 `@fastify/type-provider-zod` 的 validator/serializer compiler 与 `@fastify/swagger`，路由通过 shared Zod schema 声明 `body`、`querystring`、`params`、`response`；Zod 校验失败由统一错误处理器转换为现有错误信封（`details` 保留字段 `path`/`message`），Fastify 限流与 400 解析错误映射到 `RATE_LIMITED` / `VALIDATION_ERROR`；响应 schema 不匹配按响应序列化错误转为 500 `INTERNAL`。
- 可选 JSON 请求体（test、remove、ops shutdown、WHOIS clear-all 等）通过 `optionalJsonBody()` 将 `undefined`/`null` 归一为 `{}` 后校验，保持省略 body 合法，不改变既有契约。
- OpenAPI 使用 `createJsonSchemaTransform({ zodToJsonConfig: { target: "draft-2020-12" } })` 生成 3.1 文档，并去掉前缀插件根路由的尾斜杠；`GET /api/v1/openapi.json` 自身隐藏出业务清单，免密模式沿用本地会话，密码/局域网模式继承 API 认证；`decorateOpenApiDocument()` 为 CSV/XLSX 导出补充响应 content 说明。当前生成 59 条路径、65 个业务操作。
- 契约测试：
  - 通过 `onRoute` 钩子收集实际注册路由（测试用回调注入，并注入占位 `opsControl` 覆盖运维关闭路由），与 OpenAPI document 的 path/method 集合双向比对，排除隐藏的 OpenAPI 元路由；同时要求所有非 204 成功响应声明 content。
  - 与提交的 `docs/design/openapi.json` 快照逐对象比对；根目录 `pnpm openapi:generate` 重新生成并覆盖快照；`docs/design/openapi.json` 加入 Biome 忽略列表（生成物）。
  - 解析 `api-contract.md` 错误表与共享 `ERROR_CODES` 逐项比对；服务端 `HttpError`/`sendError`/`errorBody`/`AccountImportError` 使用 `ApiErrorCode`，未登记错误码在类型检查阶段失败。
- 二进制导出路由只声明请求/路径参数与 OpenAPI 说明，不声明 JSON 响应 schema，避免 Fastify serializer 改写 CSV/XLSX；OpenAPI 文档由装饰函数补充 `text/csv` 与 XLSX 响应类型。
- 文档分工：`api-contract.md` 保留总则、错误模型、业务规则、示例与跨接口约束；端点级字段以 OpenAPI/schema 为准；`architecture.md` 的端点表改为指向生成文档，并修正同步流程中的 `/api/v1/sync-runs` 路径。

```mermaid
flowchart LR
  S["packages/shared：Zod schema + ERROR_CODES"] --> R["Fastify 路由 schema（type-provider-zod）"]
  S --> T["服务端响应对象与错误码"]
  R --> V["请求校验：VALIDATION_ERROR 信封"]
  R --> Z["响应序列化：Zod 校验/剥离未知字段"]
  R --> O["@fastify/swagger：OpenAPI 3.1"]
  O --> E["GET /api/v1/openapi.json"]
  O --> F["docs/design/openapi.json 快照"]
  Z --> X["现有 API 响应（JSON / CSV / XLSX）"]
  T --> X
  S --> C["契约测试：错误码表覆盖 / 路由覆盖 / 快照一致"]
  E --> C
  F --> C
  C --> G["pnpm check 门禁"]
```

### 任务

- T-01：共享错误码与错误契约收口，修正文档已知漂移。
  - AC：AC-01、AC-04
  - 依赖：无
  - 范围：`packages/shared/src/errors.ts`（或 `schemas.ts`/`status.ts` 合适位置）、`packages/shared/src/schemas.ts`、`apps/server/src/http/errors.ts`、导入错误类、`docs/design/api-contract.md`、`docs/architecture.md`
  - 完成：错误码联合类型约束服务端；文档字段/示例/错误表修正；新增契约测试。
  - 验证：`pnpm check`、`pnpm --filter @domain-dashboard/server exec vitest run test/contract.test.ts`
  - 证据：E1：`pnpm check` 退出码 0（shared 33、server 392+2 skipped、desktop 21、web 70、ops 30、windows 5、electron 6 通过）；contract.test.ts 6 项通过；错误表与 `ERROR_CODES` 集合一致。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：接入 Fastify Zod 类型提供器与 OpenAPI 生成，完成全路由 schema 绑定与契约门禁。
  - AC：AC-02、AC-03
  - 依赖：T-01
  - 范围：`apps/server/src/app.ts`、`apps/server/src/routes/*.ts`、`apps/server/src/auth/routes.ts`、`apps/server/src/http/*`、`apps/server/package.json`、根 `package.json`、`apps/server/test/contract.test.ts`、`docs/design/openapi.json`
  - 完成：全部业务路由声明 schema；OpenAPI 可访问且快照一致；路由覆盖/错误码测试通过；现有测试通过；CSV/XLSX 测试通过。
  - 验证：`pnpm check`、`pnpm build`
  - 证据：E1：server 全部 54 个测试文件通过（含 contract.test.ts 6 项，覆盖 59 条路径/65 个业务操作与 6 个二进制导出路由响应说明）；CSV/XLSX/WHOIS CSV 既有测试全部通过；`pnpm openapi:generate` 生成 `docs/design/openapi.json`。
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：文档与索引收尾，实际入口验证。
  - AC：AC-04、AC-05
  - 依赖：T-01、T-02
  - 范围：`README.md`、`docs/specs/README.md`、`docs/design/api-contract.md`、`docs/architecture.md`、本 spec
  - 完成：文档索引同步；`pnpm check`/`pnpm build` 通过；实际入口 8765 验证记录。
  - 验证：`pnpm check`、`pnpm build`、实际入口 `/api/v1/health` 与 `/api/v1/openapi.json`
  - 证据：E1：`pnpm check` 退出码 0，`pnpm build` 退出码 0（首屏预算 369.76 kB / 113.79 kB gzip）；E2：按原 LAN+password 模式 `pnpm ops restart` 后 `startedAt=2026-12-21T01:17:28.024Z`、`buildChanged=false`、`webBuildId=mxwl4sox-hwvip1a0`，`GET /api/v1/health` 200、`GET /` 200、`GET /api/v1/openapi.json` 未登录 401 `AUTH_REQUIRED`；`apps/server/dist/app.js` 在临时免密实例中 `/api/v1/openapi.json` 200、OpenAPI 3.1.0、`cache-control: no-store`；重启后服务端日志无 error/异常。
  - 状态：VERIFIED
  - 下一步：等待用户验收后提交
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 本 spec 错误契约 | `packages/shared/src/errors.ts`、`apps/server/src/http/errors.ts`、`apps/server/src/import/account-directory.ts`、`docs/design/api-contract.md` | typecheck/test | E1：`pnpm check` 退出码 0；contract.test.ts 错误表与 `ERROR_CODES` 集合一致（57 个错误码）；新增限流错误映射测试通过 | PASS |
| AC-02 | 本 spec OpenAPI 与路由覆盖 | `apps/server/src/app.ts`、`apps/server/src/http/openapi.ts`、`apps/server/src/generate-openapi.ts`、`docs/design/openapi.json` | test/http | E1/E2：contract.test.ts 路由覆盖、响应 content、快照一致与 OpenAPI 3.1/caching 均通过；实际入口未登录 401、临时免密构建实例返回 200 与 59 paths / 65 个业务操作 | PASS |
| AC-03 | 本 spec 路由校验与响应序列化 | 全部 `apps/server/src/routes/*.ts`、`apps/server/src/auth/routes.ts`、`apps/server/src/http/schemas.ts` | test | E1：server 54 个测试文件全部通过（392 passed/2 skipped），含 `VALIDATION_ERROR` details、CSV/XLSX/WHOIS CSV 字节与响应头断言；非法 query 由统一错误处理器返回 `VALIDATION_ERROR` | PASS |
| AC-04 | 本 spec 文档漂移修正 | `docs/design/api-contract.md`、`docs/architecture.md`、`README.md`、`docs/specs/README.md` | manual/grep | E1/E2：过时端点表已替换为生成契约指针，Mermaid 同步路径改为 `/api/v1/sync-runs`；字段/示例/重复响应/风险码已修正；文档索引已登记 | PASS |
| AC-05 | 项目交付门禁 | 全量变更 | build/manual | E1/E2：`pnpm check` 与 `pnpm build` 退出码均为 0；实际入口 8765 重启后健康/页面/认证边界正常，日志无异常；自动化测试与构建预算通过 | PASS |

### 规格变更记录

- 2026-12-21：创建规格与设计说明；用户确认按推荐与优先级实施。文档界面（Scalar/Swagger UI）列为非目标，先交付 OpenAPI JSON、快照与门禁。
