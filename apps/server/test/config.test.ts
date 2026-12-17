import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig, repoRoot } from "../src/config.js";

const ENV_KEYS = [
  "HOST",
  "PORT",
  "DD_PORT_AUTO",
  "DD_DATA_DIR",
  "DD_DB_PATH",
  "DD_AUTH_MODE",
  "DD_LAN_ACCESS",
  "DD_ACCOUNTS_DIR",
  "DD_APP_SHELL",
  "DD_LIFECYCLE_CONTROL",
  "DD_ENABLE_MOCK",
] as const;

let directory: string;
let saved: Record<string, string | undefined>;

beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-config-"));
  saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.DD_DATA_DIR = directory;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  rmSync(directory, { recursive: true, force: true });
});

describe("loadConfig LAN access", () => {
  it("keeps loopback and passwordless defaults", () => {
    const config = loadConfig();
    expect(config.host).toBe("127.0.0.1");
    expect(config.authMode).toBe("off");
    expect(config.lanAccess).toBe(false);
    expect(config.portAuto).toBe(true);
    expect(config.dataDir).toBe(directory);
  });

  it("honors DD_PORT_AUTO=0 and rejects invalid values", () => {
    process.env.DD_PORT_AUTO = "0";
    expect(loadConfig().portAuto).toBe(false);
    process.env.DD_PORT_AUTO = "maybe";
    expect(() => loadConfig()).toThrow(/DD_PORT_AUTO/);
  });

  it("normalizes invalid ports and prefers valid PORT", () => {
    process.env.PORT = "9999";
    expect(loadConfig().port).toBe(9999);
    process.env.PORT = "70000";
    expect(loadConfig().port).toBe(8765);
    process.env.PORT = "not-a-port";
    expect(loadConfig().port).toBe(8765);
  });

  it("enables LAN access with password mode by default", () => {
    process.env.DD_LAN_ACCESS = "1";
    const config = loadConfig();
    expect(config.host).toBe("0.0.0.0");
    expect(config.authMode).toBe("password");
    expect(config.lanAccess).toBe(true);
  });

  it("rejects LAN access with auth disabled explicitly", () => {
    process.env.DD_LAN_ACCESS = "1";
    process.env.DD_AUTH_MODE = "off";
    expect(() => loadConfig()).toThrow(/DD_AUTH_MODE=off/);
  });

  it("rejects a non-loopback HOST with auth disabled", () => {
    process.env.HOST = "0.0.0.0";
    expect(() => loadConfig()).toThrow(/DD_AUTH_MODE=off/);
  });

  it("accepts a specific LAN HOST with password mode", () => {
    process.env.HOST = "192.168.1.20";
    process.env.DD_AUTH_MODE = "password";
    const config = loadConfig();
    expect(config.host).toBe("192.168.1.20");
    expect(config.lanAccess).toBe(true);
  });

  it("rejects a loopback HOST when LAN access is requested", () => {
    process.env.DD_LAN_ACCESS = "1";
    process.env.HOST = "127.0.0.1";
    expect(() => loadConfig()).toThrow(/loopback HOST/);
  });

  it("rejects invalid boolean values", () => {
    process.env.DD_LAN_ACCESS = "maybe";
    expect(() => loadConfig()).toThrow(/DD_LAN_ACCESS/);
  });

  it("serves built assets from the repository root", () => {
    const config = loadConfig();
    expect(config.staticRoot).toBe(path.join(repoRoot, "apps/web/dist"));
  });

  it("resolves relative override paths from the repository root", () => {
    process.env.DD_ACCOUNTS_DIR = "./fixtures/accounts";
    const config = loadConfig();
    expect(config.accountsDirectory).toBe(path.join(repoRoot, "fixtures/accounts"));
    expect("spaceshipConfigPath" in config).toBe(false);
  });

  it("defaults app shell and lifecycle control to browser/off", () => {
    const config = loadConfig();
    expect(config.appShell).toBe("browser");
    expect(config.lifecycleControl).toBe("off");
    expect(config.mockEnabled).toBe(false);
  });

  it("enables mock mode only with explicit DD_ENABLE_MOCK and never in Electron", () => {
    process.env.DD_ENABLE_MOCK = "1";
    expect(loadConfig().mockEnabled).toBe(true);

    process.env.DD_APP_SHELL = "electron";
    expect(loadConfig().mockEnabled).toBe(false);

    process.env.DD_ENABLE_MOCK = "maybe";
    expect(() => loadConfig()).toThrow(/DD_ENABLE_MOCK/);
  });

  it("reads app shell and lifecycle control values", () => {
    process.env.DD_APP_SHELL = "webui";
    process.env.DD_LIFECYCLE_CONTROL = "local";
    const local = loadConfig();
    expect(local.appShell).toBe("webui");
    expect(local.lifecycleControl).toBe("local");

    process.env.DD_LIFECYCLE_CONTROL = "managed";
    expect(loadConfig().lifecycleControl).toBe("managed");
  });

  it("rejects invalid app shell or lifecycle control values", () => {
    process.env.DD_APP_SHELL = "unknown";
    expect(() => loadConfig()).toThrow(/DD_APP_SHELL/);
    delete process.env.DD_APP_SHELL;

    process.env.DD_LIFECYCLE_CONTROL = "always";
    expect(() => loadConfig()).toThrow(/DD_LIFECYCLE_CONTROL/);
  });

  it("rejects lifecycle control on LAN or non-loopback hosts", () => {
    process.env.DD_LIFECYCLE_CONTROL = "local";
    process.env.DD_LAN_ACCESS = "1";
    expect(() => loadConfig()).toThrow(/DD_LIFECYCLE_CONTROL=local/);

    delete process.env.DD_LAN_ACCESS;
    process.env.HOST = "192.168.1.20";
    process.env.DD_AUTH_MODE = "password";
    expect(() => loadConfig()).toThrow(/DD_LIFECYCLE_CONTROL=local/);
  });

  it("allows lifecycle control in loopback passwordless mode", () => {
    process.env.DD_APP_SHELL = "webui";
    process.env.DD_LIFECYCLE_CONTROL = "managed";
    const config = loadConfig();
    expect(config.authMode).toBe("off");
    expect(config.host).toBe("127.0.0.1");
    expect(config.lanAccess).toBe(false);
    expect(config.lifecycleControl).toBe("managed");
  });

  it("lets --lan override env host and auth settings for this run", () => {
    process.env.HOST = "127.0.0.1";
    process.env.DD_AUTH_MODE = "off";
    process.env.DD_LAN_ACCESS = "0";
    process.env.PORT = "9999";
    const config = loadConfig({ lan: true });
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(9999);
    expect(config.authMode).toBe("password");
    expect(config.lanAccess).toBe(true);
  });

  it("lets --lan combine with a non-loopback --host", () => {
    process.env.HOST = "127.0.0.1";
    process.env.DD_AUTH_MODE = "off";
    const config = loadConfig({ lan: true, host: "192.168.1.30" });
    expect(config.host).toBe("192.168.1.30");
    expect(config.authMode).toBe("password");
    expect(config.lanAccess).toBe(true);
  });

  it("forces password mode for a non-loopback --host and applies --port", () => {
    process.env.HOST = "127.0.0.1";
    process.env.DD_AUTH_MODE = "off";
    const config = loadConfig({ host: "0.0.0.0", port: 9100 });
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(9100);
    expect(config.authMode).toBe("password");
    expect(config.lanAccess).toBe(true);
  });

  it("uses a loopback --host override ahead of env and auth off", () => {
    process.env.HOST = "0.0.0.0";
    process.env.DD_AUTH_MODE = "off";
    const config = loadConfig({ host: "127.0.0.1" });
    expect(config.host).toBe("127.0.0.1");
    expect(config.authMode).toBe("off");
    expect(config.lanAccess).toBe(false);
  });

  it("rejects conflicting CLI overrides and invalid ports", () => {
    expect(() => loadConfig({ lan: true, host: "127.0.0.1" })).toThrow(/--lan/);
    process.env.DD_LAN_ACCESS = "1";
    expect(() => loadConfig({ host: "127.0.0.1" })).toThrow(/loopback --host/);
    expect(() => loadConfig({ port: 70000 })).toThrow(/--port/);
    expect(() => loadConfig({ port: 12.5 })).toThrow(/--port/);
  });

  it("lets --no-lan override LAN env and HOST without changing auth mode", () => {
    process.env.HOST = "192.168.1.20";
    process.env.DD_LAN_ACCESS = "1";
    process.env.DD_AUTH_MODE = "password";
    const password = loadConfig({ noLan: true });
    expect(password.host).toBe("127.0.0.1");
    expect(password.lanAccess).toBe(false);
    expect(password.authMode).toBe("password");

    process.env.DD_AUTH_MODE = "off";
    const off = loadConfig({ noLan: true });
    expect(off.host).toBe("127.0.0.1");
    expect(off.authMode).toBe("off");
    expect(off.lanAccess).toBe(false);

    expect(loadConfig({ noLan: true, host: "127.0.0.1" }).host).toBe("127.0.0.1");
    expect(() => loadConfig({ lan: true, noLan: true })).toThrow(/互斥/);
    expect(() => loadConfig({ noLan: true, host: "192.168.1.20" })).toThrow(/--no-lan/);
  });

  it("keeps lifecycle control restricted to loopback with CLI overrides", () => {
    process.env.DD_LIFECYCLE_CONTROL = "local";
    expect(() => loadConfig({ lan: true })).toThrow(/DD_LIFECYCLE_CONTROL=local/);
    delete process.env.DD_LIFECYCLE_CONTROL;
    process.env.DD_LIFECYCLE_CONTROL = "managed";
    expect(() => loadConfig({ host: "192.168.1.30" })).toThrow(/DD_LIFECYCLE_CONTROL=managed/);
  });
});
