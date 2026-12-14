# 启动、配置与数据运维

- 适用版本：`0.2.0`
- 验证基线：Windows 11、Node `24.21.0`、pnpm `12.4.1`，验证日期 2026-12-14
- 读者：在本机或可信局域网部署、重启和备份这个控制台的人
- 相关：[README](../README.md)、[局域网访问](design/lan-access.md)、[本地认证模式](design/auth-mode.md)

## 前提

- Node.js 使用项目基线 `24.x`；低于 24 的版本未验证。用 `node -v` 确认。
- pnpm 使用 `12.x`；仓库 `packageManager` 固定为 `pnpm@12.4.1`。未安装时执行 `npm i -g pnpm@12`，用 `pnpm -v` 确认。
- 所有命令都在仓库根目录执行。`pnpm dev` 会在 `apps/server` 下启动服务，但配置和静态资源路径仍按仓库根解析。
- 默认端口 `8765`；首次启动会在根目录创建 `data/`（已在 `.gitignore` 中排除）。
- Windows 原生 PowerShell 已实测；macOS/Linux 使用相同 pnpm 命令，但本仓库尚未实测。

## 启动

### 本地开发

```powershell
pnpm install
pnpm dev
```

`pnpm dev` 会先构建 `packages/shared`，再以 watch 模式构建前端并启动服务端。打开 <http://127.0.0.1:8765/>；首次运行会在根目录创建 `data/`、会话密钥和主密钥。

### 本地生产模式

```powershell
pnpm install
pnpm start
```

`pnpm start` 会先执行完整构建，再用 Node 启动 `apps/server/dist/index.js`。适合日常使用；每次启动都会重新构建。

### 停止、重启与端口

- 前台运行时按 `Ctrl+C` 停止；等待进程退出后再启动新实例。
- 端口被占用时先确认占用进程：

  ```powershell
  Get-NetTCPConnection -LocalPort 8765 -State Listen |
    Select-Object LocalAddress, LocalPort, OwningProcess
  ```

  确认是该项目的旧实例后，用 `Stop-Process -Id <PID>` 停止。
- 不要在 `pnpm dev` 还在运行时再执行 `pnpm start`，两者会争用 `8765`。

### 验证启动

```powershell
Invoke-RestMethod http://127.0.0.1:8765/api/v1/health
Invoke-RestMethod http://127.0.0.1:8765/api/v1/auth/status
```

- 健康接口返回 `status: "ok"`、`database: "ok"`。
- 页面能打开，浏览器控制台无资源加载错误。
- 日志出现 `Server listening at http://127.0.0.1:8765`；局域网模式还会打印局域网地址。

## 配置

### `.env` 的加载方式

- 仓库根目录的 `.env` 会被 `pnpm dev` 和 `pnpm start` 自动加载；示例见 [.env.example](../.env.example)。
- 已存在的进程环境变量优先于 `.env`；修改 `.env` 后需要重启服务。
- `.env` 已被 `.gitignore` 排除，不会进入版本库。
- 配置中的相对路径按仓库根目录解析，而不是按当前终端目录。

### 常用变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址。局域网模式通常不设置，交给 `DD_LAN_ACCESS` 绑定 `0.0.0.0` |
| `PORT` | `8765` | HTTP 端口；无效值会回退到 8765 |
| `DD_DATA_DIR` | `./data` | SQLite、`master.key`、会话密钥的目录 |
| `DD_DB_PATH` | `<DD_DATA_DIR>/domain-dashboard.sqlite` | 单独指定数据库文件时使用 |
| `DD_AUTH_MODE` | `off` | `off` 仅允许回环地址且免密；`password` 启用登录 |
| `DD_LAN_ACCESS` | 未设置 | 设为 `1` 时绑定 `0.0.0.0`；未显式设置认证模式时自动切到 `password` |
| `LOG_LEVEL` | `info` | Fastify 日志级别：`trace`、`debug`、`info`、`warn`、`error`、`fatal` |
| `DD_ACCOUNTS_DIR` | `~/Desktop/deploy_configs/domain_accounts` | 账号导入对话框的默认 CSV 目录 |
| `DD_SPACESHIP_CONFIG` | `~/Desktop/deploy_configs/spaceship_config.csv` | 旧版 Spaceship 凭据 CSV，兼容用 |

### 组合规则

- `DD_LAN_ACCESS=1` + 未设置 `DD_AUTH_MODE`：绑定 `0.0.0.0`，自动使用密码模式。
- `DD_LAN_ACCESS=1` + `HOST=127.0.0.1`：启动失败。要么删除 `HOST`，要么设置为 `0.0.0.0`。
- 非回环 `HOST` + `DD_AUTH_MODE=off`：启动失败。共享接口必须使用密码模式。
- `DD_LAN_ACCESS=1` + 显式 `DD_AUTH_MODE=off`：启动失败；不要只改 LAN 开关而保留旧的 `off` 配置。
- 固定 `HOST=<局域网 IP>` 只适用于**已经设置密码**的实例；首次设密请看下一节。

## 局域网访问

推荐用 `.env` 持久化配置，避免每次打开终端都重设环境变量。

1. 停止正在运行的实例。
2. 如果还没有 `.env`，复制模板：`Copy-Item .env.example .env`。
3. 编辑 `.env`：注释掉 `HOST=127.0.0.1`，取消注释 `DD_LAN_ACCESS=1`，并确保没有设置 `DD_AUTH_MODE=off`。
4. 启动：

   ```powershell
   pnpm start
   ```

5. 在**服务器本机**打开 <http://127.0.0.1:8765/> 完成首次设密（已设过密码则登录）；日志会同时打印局域网地址。
6. 在其他设备打开 `http://<服务器局域网 IP>:8765/`，用同一密码登录。

如果不想创建 `.env`，也可以只为当前 PowerShell 会话设置：

```powershell
Remove-Item Env:DD_AUTH_MODE -ErrorAction SilentlyContinue
$env:DD_LAN_ACCESS = "1"
pnpm start
```

- **首次设密必须在服务器本机完成**。局域网请求会看到“首次设置需要在服务器本机完成”，这是防止局域网内其他人抢先设置管理员密码。
- **不要用固定 `HOST=<局域网 IP>` 做首次启动**。服务只绑定该 IP，`127.0.0.1:8765` 不会监听，而首次设密又只接受回环请求，结果无法完成设密。先在 `DD_LAN_ACCESS=1` 下完成设密，再考虑固定 `HOST`。
- 其他设备连不上时，依次检查：服务器和客户端在同一子网、服务器监听 `0.0.0.0:8765`、Windows 防火墙允许 TCP 8765 且只限本地子网、客户端使用当前局域网 IP。
- 防火墙规则（管理员 PowerShell）：

  ```powershell
  New-NetFirewallRule -DisplayName "Domain Dashboard LAN (TCP 8765)" `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 `
    -Profile Public,Private -RemoteAddress LocalSubnet
  ```

- 恢复仅本机：注释掉 `DD_LAN_ACCESS`，设置 `HOST=127.0.0.1`，重启；密码哈希会保留，但本机默认仍按 `DD_AUTH_MODE` 决定是否免密。
- 局域网模式使用 HTTP，密码和会话在传输中不加密。只在可信局域网使用，不要做端口转发或暴露到公网。

## 数据、备份与恢复

### 数据目录

`data/` 默认包含：

- `domain-dashboard.sqlite`：域名、账号、设置、审计与操作记录。
- `master.key`：加密注册商凭据的主密钥。
- `session-secret`：会话 Cookie 签名密钥；删除后旧会话失效。
- `domain-dashboard.sqlite-wal` / `-shm`：SQLite 运行期文件，备份时不要单独挑主库文件。

`master.key` 与数据库必须成对保留。只恢复数据库、不恢复对应 `master.key`，账号凭据将无法解密，需要重新录入。

### 备份

推荐停服后复制整个 `data/` 到仓库外的备份目录：

```powershell
# 先按 Ctrl+C 停止服务
$backupRoot = "<备份根目录>"   # 例如外置盘或仓库外目录
Copy-Item data "$backupRoot/domain-dashboard-$(Get-Date -Format yyyyMMdd-HHmmss)" -Recurse
```

- 运行中只复制 `.sqlite` 可能拿到不一致快照；需要热备份时使用 SQLite 的一致性备份方式，并同时备份 `master.key`。
- 备份放到仓库外，避免误提交；仓库内的 `data/` 已在 `.gitignore` 中排除。

### 恢复

1. 停止服务。
2. 备份当前 `data/`（即使要覆盖，也先留一份）。
3. 用备份替换 `data/`，确保 `domain-dashboard.sqlite` 与 `master.key` 来自同一份备份。
4. 启动服务，检查健康接口、账号列表、域名列表，并测试一个账号连接或同步，确认凭据可解密。

### 更新

1. 先备份 `data/`。
2. 拉取代码并重新安装依赖：

   ```powershell
   git pull
   pnpm install
   ```

3. 用 `pnpm start` 重新构建并启动，或先 `pnpm build` 再用现有方式启动。
4. 走查健康接口与主要页面。
5. 数据库迁移随启动执行；升级前没有自动回滚。需要回退时同时回退代码和 `data/` 备份。

## 故障排查

| 现象 | 先查 | 处理 |
| --- | --- | --- |
| 打开页面 404 或空白 | 访问端口是否为 `8765`；服务是否已完成构建并开始监听；是否访问了其他端口 | 用 `pnpm start` 验证生产模式；确认命令在仓库根执行；检查启动日志 |
| 启动报端口占用 | `Get-NetTCPConnection -LocalPort 8765 -State Listen` | 停止旧实例或换 `PORT`；不要同时跑 dev 和 start |
| `DD_LAN_ACCESS=1 cannot be combined with a loopback HOST` | 环境或 `.env` 中的 `HOST` | 删除 `HOST` 或设为 `0.0.0.0` |
| `DD_AUTH_MODE=off only supports a loopback HOST` | `DD_AUTH_MODE` 与 `HOST` | 删除 `off` 配置，或改回 `127.0.0.1` |
| 局域网设备连不上 | 监听地址、防火墙、IP 是否变化 | 绑定 `0.0.0.0`；添加仅本地子网的防火墙规则；用日志中的当前 IP |
| 局域网页面提示只能本机设密 | 是否在服务器本机访问；是否从不存在的回环端口访问 | 先在服务器本机打开 `http://127.0.0.1:8765/` 设密 |
| 改了 `.env` 不生效 | 文件是否在仓库根；是否重启 | 重启 `pnpm dev` / `pnpm start`；进程环境变量会覆盖 `.env` |
| 恢复后账号提示凭据无法解密 | `master.key` 是否与数据库匹配 | 换回同一份备份中的 `master.key`；否则重新录入凭据 |
| `pnpm` 或 Node 版本错误 | `node -v`、`pnpm -v` | 使用 Node 24.x 与 pnpm 12.x；不要在仓库内混用其他包管理器 |

## 安全边界

- 默认只监听 `127.0.0.1`，免密模式不能绑定共享地址。
- 局域网模式必须使用密码认证，但仍使用 HTTP；只在可信局域网使用。
- 公网部署、TLS 终止、多用户与角色权限不在当前范围。
- 不要提交 `.env`、`data/`、CSV 凭据或 `master.key`。
