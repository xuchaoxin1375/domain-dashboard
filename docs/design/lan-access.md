# 局域网访问

- 状态：Accepted
- 日期：2026-12-14
- 关联：[本地认证模式](auth-mode.md)、[API 契约](api-contract.md)、[架构设计](../architecture.md)

## 目标与非目标

目标：允许同一局域网内的手机或电脑通过密码访问单用户控制台，默认仍只监听回环地址。

非目标：公网部署、多用户、角色权限、TLS 终止、端口转发、mDNS 自动发现。局域网模式使用 HTTP，只适用于可信网络。

## 决策

- `DD_LAN_ACCESS=1` 时绑定 `0.0.0.0`；如果显式设置 `HOST`，优先使用 `HOST`，但不能是回环地址。
- 非回环绑定必须使用 `password` 模式。`DD_LAN_ACCESS=1` 且未显式设置 `DD_AUTH_MODE` 时自动启用 `password`；显式设置 `off` 会在启动阶段失败。
- 首次设密只允许从回环地址完成。`/auth/status` 返回 `setupAllowed`；局域网请求为 `false`，`POST /auth/setup` 从非回环地址返回 `403 SETUP_LOCAL_ONLY`，避免局域网内其他人抢先设置管理员密码。
- 密码只要求非空、最长 200 个字符，不强制长度或复杂度；局域网场景仍建议使用足够强的密码。
- 会话增加 `authenticated` 标志，只有登录或设密成功后才为 `true`。从免密模式切换到密码模式后，旧的免密会话不能继续访问受保护 API。
- 启动日志打印 `local` 和 `lan` 地址，方便直接复制到其他设备。
- Windows 防火墙规则只允许本地子网访问 TCP 8765，不使用“允许所有来源”。
- 仍然不提供 HTTPS。密码和会话在局域网上是明文传输；跨不可信网络时应使用 VPN 或 HTTPS 反向代理，这不在本功能范围内。
- 局域网模式会关闭 Helmet 的 HSTS、COOP 和 CSP `upgrade-insecure-requests`。否则浏览器会把 HTTP 页面里的资源升级到 HTTPS，导致局域网页面空白或资源加载失败。

## 机制

```mermaid
flowchart TD
  A["启动"] --> B{"DD_LAN_ACCESS=1 或非回环 HOST?"}
  B -- "否" --> L["127.0.0.1 + 现有认证模式"]
  B -- "是" --> H["绑定 0.0.0.0 或指定 HOST"]
  H --> M{"认证模式"}
  M -- "显式 off" --> X["启动失败"]
  M -- "password / 未设置" --> P["password 模式"]
  P --> S{"已设置密码?"}
  S -- "否" --> O["仅 localhost 可 setup"]
  S -- "是" --> Q["局域网登录"]
```

## 失败与回退

- 局域网地址提示“首次设置需要在服务器本机完成”：在服务器本机打开 `http://127.0.0.1:8765/` 完成设置。
- 其他设备连不上：检查 Windows 防火墙是否允许 TCP 8765 且仅限本地子网，并确认服务器当前局域网 IP。
- 想恢复仅本机：不设置 `DD_LAN_ACCESS`，或设置 `HOST=127.0.0.1` 后重启。
- 想恢复免密：使用回环 `HOST` 并设置 `DD_AUTH_MODE=off`；非回环地址不允许免密。
- 忘记密码：当前没有改密界面；停止服务后删除 settings 中的 `auth.password_hash` 并清空 `sessions` 表，再启动。只删除密码哈希不会让旧会话失效。

## 验证

- 默认启动仍为 `127.0.0.1`、`DD_AUTH_MODE=off`。
- `DD_LAN_ACCESS=1` 启动后：本机 `/auth/status` 的 `setupAllowed=true`；局域网地址的 `setupAllowed=false`；局域网 `POST /auth/setup` 返回 `403 SETUP_LOCAL_ONLY`。
- 本机完成首次设密后，局域网地址可以登录；未登录访问受保护 API 返回 `401 AUTH_REQUIRED`。
- `pnpm check` 与生产构建通过；实际入口从本机和局域网 IP 各走查一次。
- 2026-12-14 实测：启动日志打印 `http://192.168.0.104:8765/`；本机 `/auth/status` 的 `setupAllowed=true`，局域网地址为 `false`；局域网 `POST /auth/setup` 返回 `403 SETUP_LOCAL_ONLY`；局域网页面显示“首次设置需要在服务器本机完成”，且无控制台错误。
