import { parseArgs } from "node:util";
import { type CliOverrides, isLoopbackHost } from "./config.js";

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}

export type ParsedServerArgs =
  { help: true; overrides: CliOverrides } | { help: false; overrides: CliOverrides };

export const SERVER_HELP = `domain-dashboard 服务入口

用法
  node apps/server/dist/index.js [选项]
  pnpm run start -- [选项]

选项
  --lan                 以局域网模式启动：绑定 0.0.0.0 并强制 password 认证
  --no-lan              强制仅回环地址（127.0.0.1），忽略环境/.env 的 DD_LAN_ACCESS 与 HOST；不改写 DD_AUTH_MODE
  --host <地址>         覆盖本轮监听地址；非回环地址强制局域网模式与 password 认证
  --port <端口>         覆盖本轮首选端口（1-65535 之间的整数）
  -h, --help            显示帮助

说明
  - 命令行选项只影响本次启动，不改写 .env；优先级：命令行 > 进程环境变量 > 仓库根 .env。
  - --lan 单独使用时绑定 0.0.0.0；与 --host 组合时使用指定地址，但不能是回环地址。
  - 固定监听地址（--host / HOST）为非回环、非通配的字面 IP 时，必须是本机当前接口地址，否则启动失败；局域网长期运行建议用 --lan 绑定 0.0.0.0。
  - --no-lan 与 --lan 互斥，也不能与非回环 --host 组合；可与回环 --host 组合，并覆盖环境/.env 中的局域网监听配置。
  - 局域网模式使用密码认证；首次设密只能在服务器本机（回环地址）完成。
  - 局域网模式使用 HTTP，密码与会话在传输中不加密；只在可信局域网使用，不要暴露到公网。
  - 退出码：0 成功，1 运行失败，2 用法错误。

示例
  node apps/server/dist/index.js
  node apps/server/dist/index.js --lan
  node apps/server/dist/index.js --host 0.0.0.0 --port 9000
  node apps/server/dist/index.js --no-lan
  pnpm ops start --lan --port 9000
`;

export function parseServerArgs(argv: string[]): ParsedServerArgs {
  let values: {
    lan?: boolean;
    "no-lan"?: boolean;
    host?: string;
    port?: string;
    help?: boolean;
  };
  try {
    const parsed = parseArgs({
      args: argv,
      options: {
        lan: { type: "boolean" },
        "no-lan": { type: "boolean" },
        host: { type: "string" },
        port: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: false,
      strict: true,
    });
    values = parsed.values;
  } catch (error) {
    throw new CliUsageError(error instanceof Error ? error.message : String(error));
  }

  if (values.help) {
    return { help: true, overrides: {} };
  }

  const overrides: CliOverrides = {};
  const lan = values.lan === true;
  const noLan = values["no-lan"] === true;
  if (lan && noLan) {
    throw new CliUsageError("--lan 与 --no-lan 互斥；请只保留一个选项");
  }
  if (lan) {
    overrides.lan = true;
  }
  if (noLan) {
    overrides.noLan = true;
  }
  if (values.host !== undefined) {
    const host = values.host.trim();
    if (!host) {
      throw new CliUsageError("--host 需要非空地址");
    }
    overrides.host = host;
  }
  if (values.port !== undefined) {
    const raw = values.port.trim();
    if (!/^\d+$/.test(raw)) {
      throw new CliUsageError(`无效的 --port "${values.port}"：需要 1-65535 之间的整数`);
    }
    const port = Number(raw);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new CliUsageError(`无效的 --port "${values.port}"：需要 1-65535 之间的整数`);
    }
    overrides.port = port;
  }
  if (lan && overrides.host !== undefined && isLoopbackHost(overrides.host)) {
    throw new CliUsageError(
      `--lan 不能与回环地址 --host "${overrides.host}" 组合；请省略 --host 或使用非回环地址`,
    );
  }
  if (noLan && overrides.host !== undefined && !isLoopbackHost(overrides.host)) {
    throw new CliUsageError(
      `--no-lan 不能与非回环地址 --host "${overrides.host}" 组合；请省略 --host、使用回环地址或改用 --lan`,
    );
  }
  return { help: false, overrides };
}
