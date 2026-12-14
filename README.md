## domain-dashboard

本地单用户域名控制台，用 Cloudflare-inspired 面板统一管理多家注册商的域名资产、状态与 **NS(Name Server, 域名服务器) 委派变更**。

当前版本已完成 Phase 0 的本地可验收链路，并接入 **Spaceship、Hostinger 与 OpenProvider 真实 API**：账号测试、域名同步、列表/详情/导出使用真实数据；三家注册商的 NS 变更走同一适配器。账号默认开放写权限，可在编辑弹窗切回只读；真实注册商写入路径已实现，但尚未用真实域名做变更测试。

### 快速开始

```bash
pnpm install
pnpm build
pnpm start
```

打开 <http://127.0.0.1:8765/>。默认 `DD_AUTH_MODE=off`，只监听回环地址，打开即进入，不需要创建密码；数据写入被 `.gitignore` 排除的 `data/`。需要密码登录时设置 `DD_AUTH_MODE=password` 后启动。开发模式使用 `pnpm dev`，完整检查使用 `pnpm check`。

### 局域网访问

默认只监听 `127.0.0.1`。需要从同一局域网的手机或电脑访问时，先停止已有实例，再在 PowerShell 中设置：

```powershell
$env:DD_LAN_ACCESS = "1"
pnpm start
```

`DD_LAN_ACCESS=1` 会绑定 `0.0.0.0` 并强制密码模式。启动日志会打印实际局域网地址，例如 `http://192.168.0.104:8765/`。

- 首次设置密码只能在服务器本机打开 `http://127.0.0.1:8765/` 完成；在局域网地址上会提示“首次设置需要在服务器本机完成”。密码只要求非空，不强制长度或复杂度。
- 如果其他设备无法连接，以管理员身份添加仅限本地子网的防火墙规则：

  ```powershell
  New-NetFirewallRule -DisplayName "Domain Dashboard LAN (TCP 8765)" `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 `
    -Profile Public,Private -RemoteAddress LocalSubnet
  ```

- 局域网模式使用 HTTP，密码和会话在传输中不加密。只在可信局域网使用，不要做端口转发或暴露到公网。
- 也可以显式指定 `HOST=192.168.0.104` 和 `DD_AUTH_MODE=password`；IP 变化后需要改配置。
- 不设置 `DD_LAN_ACCESS` 时仍保持仅回环、免密。

### 已实现

- 默认免密本地访问；可选密码模式（scrypt 哈希、HttpOnly 会话 Cookie、登录限流）与局域网访问（`DD_LAN_ACCESS=1`，强制密码，首次设密限本机）。两种模式都保留 CSRF 校验。
- Mock 账号能力保留；新增账号时可勾选“创建 Mock 演示账号”，不访问真实注册商并导入 60 个演示域名。当前数据库已删除种子 Mock 账号与 1,000 条演示域名（2026-12-14）。凭据 AES-256-GCM 加密保存，前端不可见。
- Spaceship 真实接入：API Key/Secret 连接测试、分页同步全部域名、账号级手动同步、状态/到期/NS/锁定/隐私映射。
- Hostinger 真实接入：单个 API Token、域名列表 + 活跃域名详情同步、状态/到期/NS/锁定/隐私映射；NS 写入最多 4 个。
- OpenProvider 真实接入：用户名/密码或 API Token 两种凭据；用户名/密码自动换 48 小时 token 并在进程内缓存；同步全部域名、状态/到期/自动续费/NS/锁定/隐私；NS 变更通过 `PUT /v1/domains/{id}` 写入 `name_servers`，写入后回读；授权码不入库、不展示。
- 概览：状态指标、需要关注、账号健康、到期与注册商分布。
- 域名：服务端分页/筛选/排序、底部批量条、详情抽屉（双击行或行内编辑按钮打开）、CSV 导出。
- 表格：精确列宽（拖动/键盘/双击重置/持久化）、填充列吸收剩余宽度、拖动只改被拖列、常驻短分隔线、列显隐与可选列顺序。
- 外壳：展开 248/图标轨 56，实例行与导航之间用分隔线，悬停/聚焦 peek 只覆盖内容不推挤；底部固定/收起按钮与 `[` 快捷键，Esc 收起；收起态保留实例状态与分组分隔线。
- 账号：新增/编辑、默认可写（可切回只读）、连接测试、Spaceship/Hostinger/OpenProvider 真实同步、Mock 演示账号、目录批量导入（默认 `~/Desktop/deploy_configs/domain_accounts`，按文件名或 `provider` 列识别注册商，支持测试、更新同名账号并立即同步）。
- 批量刷新：账号页“同步全部”逐个同步所有 live 账号并显示进度，避免只看到旧数据。
- NS 变更：域名详情抽屉打开即进入 NS 编辑态（可写账号），保存前展示一次确认与风险；批量仍走三步向导。两种入口都复用预览 diff、幂等键、逐域名回读、部分失败与重试入口；Spaceship、Hostinger 与 OpenProvider 写入后都调用详情接口回读。OpenProvider 使用 NS 分组的域名会先清空分组再写入自定义 NS。
- 窄屏：侧栏抽屉、表格转卡片、卡片保留排序/列显隐/全选/分页等价入口。

### 本轮边界

- Spaceship、Hostinger、OpenProvider 已接真实读取；三家 NS 写入路径已实现并有 fixture 测试，但尚未用真实域名执行变更与回读。OpenProvider 的 `ns_group` 清空路径同样未实测。
- OpenProvider 已接真实同步（2026-12-14 实测 21 个域名）；NS 写入已实现，自动续费/锁定/隐私等写操作未实现。西部数码、Truehost 未接入。OpenProvider、Truehost 的 API 调研与阻塞点见 [域名注册商 API 接入状态与限制](docs/provider-api-notes.md)。
- 2026-12-14 起新建账号与目录导入默认可写；已有 live 只读账号已通过数据库迁移改为可写。需要只读保护时在账号编辑弹窗切回只读，NS 向导会跳过只读账号的域名。
- 域名详情抽屉已支持直接编辑 NS；DNS 记录（A/AAAA/CNAME/MX/TXT 等）仍未实现，记为后续缺口。
- Hostinger 不返回自动续费状态，列表与详情显示 `—`，CSV 导出留空；Spaceship 返回该字段。
- 同步任务中心、定时同步、完整审计页、设置页、深色模式、DNS 记录、通知、续费/注册/转移/删除未实现。
- 西部数码与 Truehost 在账号页显示为待接入，需要代理/Reseller 资格。
- Mock 账号不访问真实注册商；真实账号的同步与 NS 变更只作用于对应注册商。

### 工程

- 全 TypeScript pnpm workspace：`apps/server`、`apps/web`、`packages/shared`。
- Fastify + SQLite/Drizzle + React/Vite/Tailwind；Zod 契约在 `packages/shared`。
- 服务默认只监听 `127.0.0.1:8765`；可选 `DD_LAN_ACCESS=1` 开启局域网访问，强制密码认证。运行时数据、会话密钥与主密钥均在 `data/`，不进入版本库。
- 真实注册商凭据依赖 `data/master.key` 加密；丢失该文件后旧凭据无法解密，需要重新录入。备份数据库时同时备份 `master.key`。
- 账号凭据目录默认 `~/Desktop/deploy_configs/domain_accounts`，可用 `DD_ACCOUNTS_DIR` 覆盖；CSV 含明文凭据，不应提交到仓库。
- 表格设计实验：`/design/table-lab`，对比 Cloudflare Kumo 与自研组件，以及基础/查找/操作/工作台四档；正式页当前继续使用自研精确列宽组件，Kumo 首轮迁移暂缓，恢复条件见 ADR-0003。
- 验证：`pnpm check` 覆盖类型检查、Biome、shared/server 测试；生产构建后从实际入口走查。

### 文档

- [重设计规格](docs/design/console-redesign.md)
- [Spaceship 真实接入](docs/design/spaceship-live.md)
- [Hostinger 真实接入](docs/design/hostinger-live.md)
- [OpenProvider 真实接入](docs/design/openprovider-live.md)
- [账号目录导入与批量同步](docs/design/account-directory-import.md)
- [域名注册商 API 接入状态与限制](docs/provider-api-notes.md)
- [本地认证模式](docs/design/auth-mode.md)
- [局域网访问](docs/design/lan-access.md)
- [API 契约](docs/design/api-contract.md)
- [设计令牌与组件规则](DESIGN.md)
- [表格组件复用说明](apps/web/src/components/table/README.md)
- [多注册商域名管理面板调研报告](docs/multi-registrar-domain-panel-research.md)
- [ADR-0001：全 TypeScript 本地域名管理面板技术栈](docs/adr/0001-tech-stack.md)
- [ADR-0002：表格正式基线采用自研精确列宽组件](docs/adr/0002-table-baseline.md)
- [ADR-0003：Cloudflare 风格页面优先使用 Kumo](docs/adr/0003-kumo-first.md)
- [ADR-0004：账号默认可写，保留账号级只读安全阀](docs/adr/0004-default-writable-accounts.md)
- [域名管理面板架构设计](docs/architecture.md)
- [HTML 原型说明](prototype/README.md)

### License

[MIT](LICENSE)
