# 本地认证模式

- 状态：Accepted
- 日期：2026-12-13；2026-12-14 增加可选局域网访问；2026-12-17 补齐运行模式切换
- 关联：[架构设计](../architecture.md)、[API 契约](api-contract.md)、[局域网访问](lan-access.md)

## 目标与非目标

目标：去掉开发与验收阶段每次清库后都要新建本地密码的阻塞，同时保留需要时的密码登录。

非目标：公网部署、多用户、角色权限、TLS 终止。应用内置默认与当前部署默认都是面向 `127.0.0.1` 的仅本机免密单用户控制台；可选的密码登录与局域网访问见下文与[局域网访问](lan-access.md)。

## 决策

- 默认 `DD_AUTH_MODE=off`：只绑定回环地址，自动建立本地会话，不渲染登录或首次设密页面；写请求仍要求 CSRF Token。
- `DD_AUTH_MODE=password`：保留首次设密、登录、scrypt 哈希、会话 Cookie 与登录限流。
- `off` 模式启动时若 `HOST` 不是回环地址，直接失败，避免误暴露到局域网。
- `DD_LAN_ACCESS=1` 时绑定 `0.0.0.0`；未显式设置 `DD_AUTH_MODE` 时自动启用 `password`，显式设置 `off` 会在启动阶段失败。首次设密只允许从回环地址完成，局域网请求由 `setupAllowed=false` 和 `403 SETUP_LOCAL_ONLY` 拦截。
- `/auth/status` 返回 `authMode` 与 `setupAllowed`，前端据此隐藏退出登录入口、显示“免密模式”标记或提示到本机完成首次设置。
- 运行模式：默认（内置与当前部署）为仅本机免密（`127.0.0.1` + `DD_AUTH_MODE=off`）；另支持仅本机密码（`HOST=127.0.0.1` + `DD_AUTH_MODE=password`）、局域网（`DD_LAN_ACCESS=1` 或 `--lan`，自动 `password`）与固定局域网 IP（`HOST=<局域网 IP>` + `DD_AUTH_MODE=password`，仅适用于已设密实例）。持久切换在停止服务后修改 `.env` 并重启，临时切换使用命令行选项，完整对照与步骤见 [runbook 的运行模式与切换](../runbook.md#运行模式与切换)。

## 机制

```mermaid
flowchart TD
  R["请求 /api/v1"] --> P{"公开路径?"}
  P -- "是" --> H["处理请求"]
  P -- "否" --> M{"DD_AUTH_MODE"}
  M -- "off" --> S["确保本地会话与 CSRF Token"]
  S --> W{"写请求?"}
  W -- "否" --> H
  W -- "是" --> C{"CSRF 有效?"}
  C -- "否" --> E["403 CSRF_INVALID"]
  C -- "是" --> H
  M -- "password" --> A{"已登录?"}
  A -- "否" --> U["401 AUTH_REQUIRED"]
  A -- "是" --> W
```

## 失败与回退

- 想恢复密码登录：设置 `DD_AUTH_MODE=password` 后重启。已有密码哈希继续生效；没有哈希则进入首次设置。
- 想恢复仅本机：同时移除 `DD_LAN_ACCESS` 并设置 `HOST=127.0.0.1` 后重启；需要免密时再把 `DD_AUTH_MODE` 设为 `off`（或删除该行）。只改其中一项会启动失败。
- 想绑定共享地址：使用 `password` 模式；也可以用 `DD_LAN_ACCESS=1` 自动绑定 `0.0.0.0`，并在未显式设置 `DD_AUTH_MODE` 时自动启用 `password`。显式 `off` 会在启动阶段拒绝非回环 `HOST`。
- 首次启用局域网时不要用固定 `HOST=<局域网 IP>`：服务只绑定该接口，回环地址不可用，而首次设密只接受回环请求；先以 `DD_LAN_ACCESS=1` 完成设密。
- 免密模式只降低登录门槛，不关闭 CSRF、账号只读/可写校验或 NS 变更的幂等与回读。

## 验证

- `auth/status` 在 `off` 模式返回 `authMode: "off"`、`authenticated: true`、`setupAllowed: false` 与 CSRF Token。
- 未携带 Cookie 可读取域名列表；无 CSRF 的写请求仍返回 `403`。
- `password` 模式仍要求首次设置与登录；`off` 模式下 `auth/setup` 与 `auth/login` 返回 `409 AUTH_DISABLED`。
