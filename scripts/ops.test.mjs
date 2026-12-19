// Tests for the deployment and operations CLI (run with `pnpm test:ops`).
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  backupTimestamp,
  checkPortAvailable,
  classifyListenHost,
  copyDataDir,
  deleteMockData,
  findActiveService,
  hostBindErrorMessage,
  instanceLockPath,
  isInside,
  isLoopbackHost,
  isNonLocalFixedHost,
  isProcessAlive,
  isSupportedNodeVersion,
  isSupportedPnpmVersion,
  listLocalIPv4Addresses,
  listMockAccounts,
  localBaseUrl,
  parseCliArgs,
  parseStartOptions,
  parseVersion,
  portCandidates,
  readRuntimeConfig,
  readRuntimeRecord,
  replaceDataDir,
  runtimePortPath,
  UsageError,
} from "./ops.mjs";

function getFreePortForTest() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address !== "object") {
        server.close();
        reject(new Error("Failed to allocate a free port"));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
  });
}

test("version helpers enforce the supported Node and pnpm majors", () => {
  assert.deepEqual(parseVersion("v24.21.0"), { major: 24, minor: 21, patch: 0 });
  assert.equal(parseVersion("not-a-version"), null);
  assert.equal(isSupportedNodeVersion("24.21.0"), true);
  assert.equal(isSupportedNodeVersion("22.15.0"), false);
  assert.equal(isSupportedPnpmVersion("12.4.1"), true);
  assert.equal(isSupportedPnpmVersion("11.0.0"), false);
});

test("parseCliArgs parses commands, options and help", () => {
  assert.deepEqual(parseCliArgs(["--help"]), { command: null, help: true, options: {} });
  const backup = parseCliArgs(["backup", "--out", "/tmp/backup"]);
  assert.equal(backup.command, "backup");
  assert.equal(backup.options.out, "/tmp/backup");
  const restore = parseCliArgs([
    "restore",
    "--from=/tmp/backup/domain-dashboard-20261215-103000",
    "--safety-out",
    "/tmp/safety",
  ]);
  assert.equal(restore.options.from, "/tmp/backup/domain-dashboard-20261215-103000");
  assert.equal(restore.options["safety-out"], "/tmp/safety");
  const commandHelp = parseCliArgs(["backup", "--help"]);
  assert.equal(commandHelp.help, true);
  const start = parseCliArgs(["start", "--lan", "--host", "192.168.1.30", "--port", "9000"]);
  assert.equal(start.command, "start");
  assert.equal(start.options.lan, true);
  assert.equal(start.options.host, "192.168.1.30");
  assert.equal(start.options.port, "9000");
  const noLan = parseCliArgs(["start", "--no-lan", "--port", "9100"]);
  assert.equal(noLan.command, "start");
  assert.equal(noLan.options["no-lan"], true);
  assert.equal(noLan.options.port, "9100");
  const stop = parseCliArgs(["stop", "--force"]);
  assert.equal(stop.command, "stop");
  assert.equal(stop.options.force, true);
  const status = parseCliArgs(["status", "--json"]);
  assert.equal(status.command, "status");
  assert.equal(status.options.json, true);
  const restart = parseCliArgs(["restart", "--lan", "--host", "192.168.1.30", "--port", "9000"]);
  assert.equal(restart.command, "restart");
  assert.equal(restart.options.lan, true);
  assert.equal(restart.options.host, "192.168.1.30");
  assert.equal(restart.options.port, "9000");
  const restartForce = parseCliArgs(["restart", "--no-lan", "--force"]);
  assert.equal(restartForce.options["no-lan"], true);
  assert.equal(restartForce.options.force, true);
  const cleanup = parseCliArgs(["cleanup-mock", "--apply", "--backup-out", "/tmp/backup"]);
  assert.equal(cleanup.command, "cleanup-mock");
  assert.equal(cleanup.options.apply, true);
  assert.equal(cleanup.options["backup-out"], "/tmp/backup");
});

test("parseCliArgs rejects invalid usage before running commands", () => {
  assert.throws(() => parseCliArgs([]), UsageError);
  assert.throws(() => parseCliArgs(["unknown"]), UsageError);
  assert.throws(() => parseCliArgs(["backup", "--unknown", "value"]), UsageError);
  assert.throws(() => parseCliArgs(["setup", "extra"]), UsageError);
});

test("readRuntimeConfig matches defaults and supports environment overrides", () => {
  const root = path.resolve(os.tmpdir(), "domain-dashboard-config-test");
  const defaults = readRuntimeConfig(root, {});
  assert.equal(defaults.host, "127.0.0.1");
  assert.equal(defaults.port, 8765);
  assert.equal(defaults.portAuto, true);
  assert.equal(defaults.dataDir, path.resolve(root, "data"));
  assert.equal(defaults.dbPath, path.join(defaults.dataDir, "domain-dashboard.sqlite"));

  const lan = readRuntimeConfig(root, {
    DD_LAN_ACCESS: "1",
    DD_PORT_AUTO: "0",
    PORT: "9999",
    DD_DATA_DIR: "./runtime-data",
    DD_DB_PATH: "./runtime-data/custom.sqlite",
  });
  assert.equal(lan.host, "0.0.0.0");
  assert.equal(lan.portAuto, false);
  assert.equal(lan.port, 9999);
  assert.equal(lan.dataDir, path.resolve(root, "runtime-data"));
  assert.equal(lan.dbPath, path.resolve(root, "runtime-data/custom.sqlite"));

  assert.equal(readRuntimeConfig(root, { PORT: "invalid" }).port, 8765);
  assert.equal(readRuntimeConfig(root, { PORT: "70000" }).port, 8765);
  assert.throws(() => readRuntimeConfig(root, { DD_LAN_ACCESS: "maybe" }), /DD_LAN_ACCESS/);
  assert.throws(() => readRuntimeConfig(root, { DD_PORT_AUTO: "maybe" }), /DD_PORT_AUTO/);
});

test("readRuntimeConfig applies start CLI overrides ahead of env", () => {
  const root = path.resolve(os.tmpdir(), "domain-dashboard-config-test");
  const env = { HOST: "127.0.0.1", PORT: "8765", DD_LAN_ACCESS: "0" };
  const lan = readRuntimeConfig(root, env, { lan: true });
  assert.equal(lan.host, "0.0.0.0");
  assert.equal(lan.port, 8765);

  const overridden = readRuntimeConfig(root, env, {
    lan: true,
    host: "192.168.1.30",
    port: 9100,
  });
  assert.equal(overridden.host, "192.168.1.30");
  assert.equal(overridden.port, 9100);

  const host = readRuntimeConfig(root, env, { host: "0.0.0.0", port: 9200 });
  assert.equal(host.host, "0.0.0.0");
  assert.equal(host.port, 9200);

  const noLan = readRuntimeConfig(
    root,
    { HOST: "192.168.1.20", DD_LAN_ACCESS: "1", DD_AUTH_MODE: "off" },
    { noLan: true },
  );
  assert.equal(noLan.host, "127.0.0.1");
  assert.equal(
    readRuntimeConfig(
      root,
      { HOST: "192.168.1.20", DD_LAN_ACCESS: "1" },
      { noLan: true, host: "127.0.0.1" },
    ).host,
    "127.0.0.1",
  );
  assert.throws(() => readRuntimeConfig(root, env, { lan: true, noLan: true }), /互斥/);
  assert.throws(
    () => readRuntimeConfig(root, env, { noLan: true, host: "192.168.1.20" }),
    /--no-lan/,
  );

  assert.throws(
    () => readRuntimeConfig(root, { DD_LAN_ACCESS: "1" }, { host: "127.0.0.1" }),
    /loopback --host/,
  );

  assert.equal(isLoopbackHost("127.0.0.1"), true);
  assert.equal(isLoopbackHost("192.168.1.30"), false);
});

test("parseStartOptions validates and forwards start flags", () => {
  assert.deepEqual(parseStartOptions({ lan: true, host: "192.168.1.30", port: "9000" }), {
    overrides: { lan: true, host: "192.168.1.30", port: 9000 },
    args: ["--lan", "--host", "192.168.1.30", "--port", "9000"],
  });
  assert.deepEqual(parseStartOptions({ host: "127.0.0.1", port: "9000" }), {
    overrides: { host: "127.0.0.1", port: 9000 },
    args: ["--host", "127.0.0.1", "--port", "9000"],
  });
  assert.deepEqual(parseStartOptions({}), { overrides: {}, args: [] });
  assert.deepEqual(parseStartOptions({ "no-lan": true, port: "9000" }), {
    overrides: { noLan: true, port: 9000 },
    args: ["--no-lan", "--port", "9000"],
  });
  assert.deepEqual(parseStartOptions({ "no-lan": true, host: "127.0.0.1" }), {
    overrides: { noLan: true, host: "127.0.0.1" },
    args: ["--no-lan", "--host", "127.0.0.1"],
  });
  assert.throws(() => parseStartOptions({ lan: true, host: "127.0.0.1" }), /--lan/);
  assert.throws(() => parseStartOptions({ lan: true, "no-lan": true }), /互斥/);
  assert.throws(() => parseStartOptions({ "no-lan": true, host: "192.168.1.30" }), /--no-lan/);
  assert.throws(() => parseStartOptions({ host: "   " }), /--host/);
  for (const port of ["0", "65536", "12.5", "abc", ""]) {
    assert.throws(() => parseStartOptions({ port }), /--port/);
  }
});

test("portCandidates builds bounded sequential fallback ports", () => {
  assert.deepEqual(portCandidates(8765, true, 3), [8765, 8766, 8767]);
  assert.deepEqual(portCandidates(8765, false, 3), [8765]);
  assert.deepEqual(portCandidates(65534, true, 20), [65534, 65535]);
  assert.equal(portCandidates(8765, true).length, 20);
});

test("findActiveService resolves a fallback port from the runtime record", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-active-"));
  const server = http.createServer((request, response) => {
    if (request.url === "/api/v1/health") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          service: "domain-dashboard",
          status: "ok",
          database: "ok",
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end();
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const dataDir = path.join(temp, "data");
    fs.mkdirSync(dataDir, { recursive: true });
    const preferredPort = await getFreePortForTest();
    fs.writeFileSync(
      runtimePortPath(dataDir),
      JSON.stringify({
        pid: process.pid,
        host: "127.0.0.1",
        port: address.port,
        startedAt: "2026-12-15T00:00:00.000Z",
      }),
      "utf8",
    );
    assert.equal(readRuntimeRecord(dataDir)?.port, address.port);
    const config = readRuntimeConfig(temp, {
      DD_DATA_DIR: "./data",
      PORT: String(preferredPort),
      HOST: "127.0.0.1",
    });
    const active = await findActiveService(config, 1000);
    assert.ok(active);
    assert.equal(active.config.port, address.port);
    assert.equal(active.health.url, `http://127.0.0.1:${address.port}/api/v1/health`);
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("findActiveService ignores foreign services on the preferred port", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-foreign-"));
  let payload = { status: "ok", database: "ok" };
  const server = http.createServer((request, response) => {
    if (request.url === "/api/v1/health") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(payload));
      return;
    }
    response.writeHead(404);
    response.end();
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const config = readRuntimeConfig(temp, {
      DD_DATA_DIR: "./data",
      PORT: String(address.port),
      HOST: "127.0.0.1",
    });
    assert.equal(await findActiveService(config, 500), null);
    payload = { service: "other-project", status: "ok", database: "ok" };
    assert.equal(await findActiveService(config, 500), null);
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("listen host classification requires fixed IPs to belong to local interfaces", () => {
  const interfaces = {
    lo: [
      { address: "127.0.0.1", family: "IPv4", internal: true },
      { address: "::1", family: "IPv6", internal: true },
    ],
    eth0: [
      { address: "192.168.1.23", family: "IPv4", internal: false },
      { address: "fe80::1234", family: "IPv6", internal: false },
    ],
  };
  assert.equal(classifyListenHost("0.0.0.0", interfaces), "wildcard");
  assert.equal(classifyListenHost("::", interfaces), "wildcard");
  assert.equal(classifyListenHost("[::]", interfaces), "wildcard");
  assert.equal(classifyListenHost("127.0.0.1", interfaces), "loopback");
  assert.equal(classifyListenHost("localhost", interfaces), "loopback");
  assert.equal(classifyListenHost("panel.local", interfaces), "hostname");
  assert.equal(classifyListenHost("192.168.1.23", interfaces), "local");
  assert.equal(classifyListenHost("FE80::1234", interfaces), "local");
  assert.equal(classifyListenHost("fe80::1234%3", interfaces), "local");
  assert.equal(classifyListenHost("192.168.1.22", interfaces), "nonlocal");
  assert.equal(isNonLocalFixedHost("192.168.1.22", interfaces), true);
  assert.deepEqual(listLocalIPv4Addresses(interfaces), ["192.168.1.23"]);
  const message = hostBindErrorMessage("192.168.1.22", interfaces);
  assert.match(message, /192\.168\.1\.22/);
  assert.match(message, /192\.168\.1\.23/);
  assert.match(message, /--lan/);
});

test("URL and path helpers handle loopback, wildcard and containment cases", () => {
  assert.equal(localBaseUrl("127.0.0.1", 8765), "http://127.0.0.1:8765");
  assert.equal(localBaseUrl("0.0.0.0", 8765), "http://127.0.0.1:8765");
  assert.equal(localBaseUrl("::", 8765), "http://[::1]:8765");
  assert.equal(localBaseUrl("::1", 8765), "http://[::1]:8765");
  assert.equal(isInside("/repo/backups", "/repo"), true);
  assert.equal(isInside("/repo", "/repo"), true);
  assert.equal(isInside("/backups", "/repo"), false);
  assert.equal(backupTimestamp(new Date(2026, 11, 15, 10, 30, 5)), "20261215-103005");
});

test("copyDataDir copies data to a timestamped backup outside the repo", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-copy-"));
  try {
    const repoRoot = path.join(temp, "repo");
    const dataDir = path.join(repoRoot, "data");
    const outDir = path.join(temp, "backups");
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, "domain-dashboard.sqlite"), "db");
    fs.writeFileSync(path.join(dataDir, "master.key"), "key");

    const target = copyDataDir({
      dataDir,
      outDir,
      repoRoot,
      now: new Date(2026, 11, 15, 10, 30, 5),
    });
    assert.equal(path.basename(target), "domain-dashboard-20261215-103005");
    assert.equal(fs.readFileSync(path.join(target, "domain-dashboard.sqlite"), "utf8"), "db");
    assert.equal(fs.readFileSync(path.join(target, "master.key"), "utf8"), "key");
    assert.throws(
      () => copyDataDir({ dataDir, outDir: path.join(repoRoot, "backups"), repoRoot }),
      /仓库之外/,
    );
    assert.throws(
      () => copyDataDir({ dataDir: path.join(repoRoot, "missing"), outDir, repoRoot }),
      /不存在/,
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("replaceDataDir swaps data and leaves existing data intact on failure", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-restore-"));
  try {
    const repoRoot = path.join(temp, "repo");
    const dataDir = path.join(repoRoot, "data");
    const sourceDir = path.join(temp, "source");
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(sourceDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, "old.txt"), "old");
    fs.writeFileSync(path.join(sourceDir, "new.txt"), "new");

    replaceDataDir(sourceDir, dataDir);
    assert.equal(fs.existsSync(path.join(dataDir, "old.txt")), false);
    assert.equal(fs.readFileSync(path.join(dataDir, "new.txt"), "utf8"), "new");
    const leftovers = fs.readdirSync(repoRoot).filter((name) => name.includes(".restore-"));
    assert.deepEqual(leftovers, []);

    assert.throws(() => replaceDataDir(path.join(temp, "missing"), dataDir));
    assert.equal(fs.readFileSync(path.join(dataDir, "new.txt"), "utf8"), "new");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("checkPortAvailable detects busy and free ports", async () => {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const busy = await checkPortAvailable("127.0.0.1", address.port);
    assert.equal(busy.available, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  const free = await checkPortAvailable("127.0.0.1", address.port);
  assert.equal(free.available, true);
});

test("CLI backup and restore operate on a temporary repository", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-cli-"));
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;
  await new Promise((resolve) => probe.close(resolve));

  try {
    const repoRoot = path.join(temp, "repo");
    const scriptsDir = path.join(repoRoot, "scripts");
    const dataDir = path.join(repoRoot, "data");
    const backupRoot = path.join(temp, "backups");
    const safetyRoot = path.join(temp, "safety");
    fs.mkdirSync(scriptsDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.copyFileSync(
      fileURLToPath(new URL("./ops.mjs", import.meta.url)),
      path.join(scriptsDir, "ops.mjs"),
    );
    fs.writeFileSync(path.join(dataDir, "domain-dashboard.sqlite"), "original-db");
    fs.writeFileSync(path.join(dataDir, "master.key"), "original-key");
    const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", DD_PORT_AUTO: "0" };
    delete env.DD_DATA_DIR;
    delete env.DD_DB_PATH;
    delete env.DD_LAN_ACCESS;
    const script = path.join(scriptsDir, "ops.mjs");

    const backup = spawnSync(process.execPath, [script, "backup", "--out", backupRoot], {
      encoding: "utf8",
      env,
    });
    assert.equal(backup.status, 0, backup.stderr);
    const backupDirs = fs
      .readdirSync(backupRoot)
      .filter((name) => name.startsWith("domain-dashboard-"));
    assert.equal(backupDirs.length, 1);
    const backupDir = path.join(backupRoot, backupDirs[0]);
    assert.equal(
      fs.readFileSync(path.join(backupDir, "domain-dashboard.sqlite"), "utf8"),
      "original-db",
    );

    fs.writeFileSync(path.join(dataDir, "domain-dashboard.sqlite"), "changed-db");
    const missingSafety = spawnSync(process.execPath, [script, "restore", "--from", backupDir], {
      encoding: "utf8",
      env,
    });
    assert.equal(missingSafety.status, 2);
    assert.match(missingSafety.stderr, /--safety-out/);
    assert.equal(
      fs.readFileSync(path.join(dataDir, "domain-dashboard.sqlite"), "utf8"),
      "changed-db",
    );

    const restore = spawnSync(
      process.execPath,
      [script, "restore", "--from", backupDir, "--safety-out", safetyRoot],
      { encoding: "utf8", env },
    );
    assert.equal(restore.status, 0, restore.stderr);
    assert.equal(
      fs.readFileSync(path.join(dataDir, "domain-dashboard.sqlite"), "utf8"),
      "original-db",
    );
    const safetyDirs = fs
      .readdirSync(safetyRoot)
      .filter((name) => name.startsWith("domain-dashboard-"));
    assert.equal(safetyDirs.length, 1);
    assert.equal(
      fs.readFileSync(path.join(safetyRoot, safetyDirs[0], "domain-dashboard.sqlite"), "utf8"),
      "changed-db",
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

function createMockFixtureDb(dbPath) {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`
      CREATE TABLE provider_accounts (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        kind TEXT NOT NULL,
        origin TEXT NOT NULL,
        label TEXT NOT NULL,
        mode TEXT NOT NULL
      );
      CREATE TABLE domains (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        name TEXT NOT NULL
      );
      INSERT INTO provider_accounts (id, provider, kind, origin, label, mode)
      VALUES
        ('live-1', 'spaceship', 'live', 'config', '真实账号', 'read_write'),
        ('mock-1', 'openprovider', 'mock', 'manual', '演示账号', 'read_only');
      INSERT INTO domains (id, account_id, name)
      VALUES
        ('d-live', 'live-1', 'real.example'),
        ('d-mock-1', 'mock-1', 'demo-one.example'),
        ('d-mock-2', 'mock-1', 'demo-two.example');
    `);
  } finally {
    db.close();
  }
}

test("mock cleanup helpers list and delete only mock accounts and domains", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-mock-"));
  const dbPath = path.join(temp, "test.sqlite");
  try {
    createMockFixtureDb(dbPath);
    const accounts = listMockAccounts(dbPath);
    assert.equal(accounts.length, 1);
    assert.deepEqual(
      accounts.map((account) => ({
        id: account.id,
        label: account.label,
        domainCount: account.domainCount,
      })),
      [{ id: "mock-1", label: "演示账号", domainCount: 2 }],
    );

    const result = deleteMockData(dbPath);
    assert.deepEqual(result, { accountCount: 1, domainCount: 2 });
    assert.equal(listMockAccounts(dbPath).length, 0);

    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      assert.equal(
        Number(db.prepare("SELECT COUNT(*) AS count FROM provider_accounts").get().count),
        1,
      );
      assert.equal(Number(db.prepare("SELECT COUNT(*) AS count FROM domains").get().count), 1);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("CLI cleanup-mock previews by default and requires backup before applying", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-cleanup-cli-"));
  const port = await getFreePortForTest();
  try {
    const repoRoot = path.join(temp, "repo");
    const scriptsDir = path.join(repoRoot, "scripts");
    const dataDir = path.join(repoRoot, "data");
    const backupRoot = path.join(temp, "backups");
    fs.mkdirSync(scriptsDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.copyFileSync(
      fileURLToPath(new URL("./ops.mjs", import.meta.url)),
      path.join(scriptsDir, "ops.mjs"),
    );
    const dbPath = path.join(dataDir, "domain-dashboard.sqlite");
    createMockFixtureDb(dbPath);
    const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", DD_PORT_AUTO: "0" };
    delete env.DD_DATA_DIR;
    delete env.DD_DB_PATH;
    delete env.DD_LAN_ACCESS;
    const script = path.join(scriptsDir, "ops.mjs");

    const preview = spawnSync(process.execPath, [script, "cleanup-mock"], {
      encoding: "utf8",
      env,
    });
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /发现 1 个 Mock 账号，共 2 个域名/);
    assert.match(preview.stdout, /预览完成，数据库未修改/);
    assert.equal(listMockAccounts(dbPath).length, 1);

    const missingBackup = spawnSync(process.execPath, [script, "cleanup-mock", "--apply"], {
      encoding: "utf8",
      env,
    });
    assert.equal(missingBackup.status, 2);
    assert.match(missingBackup.stderr, /--backup-out/);
    assert.equal(listMockAccounts(dbPath).length, 1);

    const applied = spawnSync(
      process.execPath,
      [script, "cleanup-mock", "--apply", "--backup-out", backupRoot],
      { encoding: "utf8", env },
    );
    assert.equal(applied.status, 0, applied.stderr);
    assert.match(applied.stdout, /清理完成: 删除 1 个 Mock 账号与 2 个 Mock 域名/);
    assert.equal(listMockAccounts(dbPath).length, 0);
    const backupDirs = fs
      .readdirSync(backupRoot)
      .filter((name) => name.startsWith("domain-dashboard-"));
    assert.equal(backupDirs.length, 1);
    assert.equal(
      fs.existsSync(path.join(backupRoot, backupDirs[0], "domain-dashboard.sqlite")),
      true,
    );
    assert.equal(
      listMockAccounts(path.join(backupRoot, backupDirs[0], "domain-dashboard.sqlite")).length,
      1,
    );

    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      assert.equal(
        Number(db.prepare("SELECT COUNT(*) AS count FROM provider_accounts").get().count),
        1,
      );
      assert.equal(Number(db.prepare("SELECT COUNT(*) AS count FROM domains").get().count), 1);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("CLI help and usage errors use the documented exit codes", () => {
  const script = fileURLToPath(new URL("./ops.mjs", import.meta.url));
  const help = spawnSync(process.execPath, [script, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /ops\.mjs/);
  assert.equal(help.stderr, "");

  const bad = spawnSync(process.execPath, [script, "unknown-command"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /未知命令/);

  const missing = spawnSync(process.execPath, [script, "backup"], { encoding: "utf8" });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /--out/);

  const badPort = spawnSync(process.execPath, [script, "start", "--port", "bad"], {
    encoding: "utf8",
  });
  assert.equal(badPort.status, 2);
  assert.match(badPort.stderr, /--port/);

  const badLan = spawnSync(process.execPath, [script, "start", "--lan", "--host", "127.0.0.1"], {
    encoding: "utf8",
  });
  assert.equal(badLan.status, 2);
  assert.match(badLan.stderr, /--lan/);

  const badRestartPort = spawnSync(process.execPath, [script, "restart", "--port", "bad"], {
    encoding: "utf8",
  });
  assert.equal(badRestartPort.status, 2);
  assert.match(badRestartPort.stderr, /--port/);

  const badRestartLan = spawnSync(
    process.execPath,
    [script, "restart", "--lan", "--host", "127.0.0.1"],
    { encoding: "utf8" },
  );
  assert.equal(badRestartLan.status, 2);
  assert.match(badRestartLan.stderr, /--lan/);

  const badNoLan = spawnSync(process.execPath, [script, "start", "--lan", "--no-lan"], {
    encoding: "utf8",
  });
  assert.equal(badNoLan.status, 2);
  assert.match(badNoLan.stderr, /互斥/);

  const badNoLanHost = spawnSync(
    process.execPath,
    [script, "restart", "--no-lan", "--host", "0.0.0.0"],
    { encoding: "utf8" },
  );
  assert.equal(badNoLanHost.status, 2);
  assert.match(badNoLanHost.stderr, /--no-lan/);
});

test("ops help documents start/restart/stop/status CLI options", () => {
  const script = fileURLToPath(new URL("./ops.mjs", import.meta.url));
  const help = spawnSync(process.execPath, [script, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /restart/);
  assert.match(help.stdout, /--lan/);
  assert.match(help.stdout, /--no-lan/);
  assert.match(help.stdout, /--host/);
  assert.match(help.stdout, /--port/);
  assert.match(help.stdout, /stop/);
  assert.match(help.stdout, /--force/);
  assert.match(help.stdout, /--json/);
  assert.match(help.stdout, /cleanup-mock/);
  assert.match(help.stdout, /--backup-out/);
});

function fakeServerSource() {
  return `const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const TOKEN = process.env.FAKE_OPS_TOKEN || "fake-ops-token-0123456789abcdef";
function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : undefined;
}
const lan = process.argv.includes("--lan");
const noLan = process.argv.includes("--no-lan");
const legacy = process.env.FAKE_LEGACY === "1";
const busy = process.env.FAKE_BUSY === "1";
const host = noLan
  ? (argValue("--host") || "127.0.0.1")
  : (argValue("--host") || process.env.HOST || (lan ? "0.0.0.0" : "127.0.0.1"));
const port = Number(argValue("--port") || process.env.PORT || "8765");
const dataDir = path.resolve(process.cwd(), process.env.DD_DATA_DIR || "data");
const lanAccess = !new Set(["127.0.0.1", "localhost", "::1", "[::1]"]).has(String(host).toLowerCase());
const authMode = String(process.env.DD_AUTH_MODE || "off").toLowerCase() === "password" ? "password" : "off";
fs.mkdirSync(dataDir, { recursive: true });
const startedAt = new Date().toISOString();
fs.writeFileSync(path.join(dataDir, "server.lock"), JSON.stringify({ pid: process.pid, startedAt }), "utf8");
let shuttingDown = false;
const server = http.createServer((request, response) => {
  if (!legacy && request.method === "POST" && request.url === "/api/v1/system/ops/shutdown") {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; });
    request.on("end", () => {
      response.setHeader("content-type", "application/json");
      response.setHeader("cache-control", "no-store");
      if (request.headers["x-ops-token"] !== TOKEN) {
        response.writeHead(401);
        response.end(JSON.stringify({ error: { code: "OPS_AUTH_REQUIRED", message: "bad token" } }));
        return;
      }
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch {
        response.writeHead(400);
        response.end(JSON.stringify({ error: { code: "VALIDATION_ERROR", message: "bad json" } }));
        return;
      }
      if (busy && body.force !== true) {
        response.writeHead(409);
        response.end(JSON.stringify({
          error: {
            code: "OPS_BUSY",
            message: "busy",
            details: { activeSyncRun: false, activeBatches: 1, runningOperations: 0 }
          }
        }));
        return;
      }
      if (shuttingDown) {
        response.writeHead(409);
        response.end(JSON.stringify({ error: { code: "OPS_IN_PROGRESS", message: "in progress" } }));
        return;
      }
      shuttingDown = true;
      response.writeHead(202, { connection: "close" });
      response.end(JSON.stringify({ accepted: true }), () => {
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 500);
      });
    });
    return;
  }
  if (request.url === "/api/v1/health") {
    response.writeHead(200, { "content-type": "application/json" });
    const body = { status: "ok", service: "domain-dashboard", database: "ok", version: "test", uptimeSeconds: 1 };
    if (!legacy) {
      body.startedAt = startedAt;
      body.buildChanged = false;
    }
    response.end(JSON.stringify(body));
    return;
  }
  if (request.url === "/api/v1/auth/status") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ authMode, lanAccess, setupRequired: false, setupAllowed: false, authenticated: authMode === "off" }));
    return;
  }
  response.writeHead(404);
  response.end();
});
server.listen(port, host, () => {
  fs.writeFileSync(
    path.join(dataDir, "runtime-port.json"),
    JSON.stringify({ pid: process.pid, host, port, startedAt }),
    "utf8",
  );
  if (!legacy) {
    fs.writeFileSync(
      path.join(dataDir, "ops-control.json"),
      JSON.stringify({ pid: process.pid, token: TOKEN }),
      "utf8",
    );
  }
});
process.on("SIGTERM", () => process.exit(0));
process.on("SIGINT", () => process.exit(0));
`;
}

async function waitForHealth(port, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
      if (response.ok) {
        const body = await response.json();
        if (body?.service === "domain-dashboard") return;
      }
    } catch {
      // Keep waiting until the service is ready or the deadline expires.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`服务未在 ${port} 端口就绪`);
}

async function waitForProcessExit(pid, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`进程 ${pid} 未在 ${timeoutMs}ms 内退出`);
}

function prepareFakeOpsRepo(repoRoot) {
  const scriptsDir = path.join(repoRoot, "scripts");
  const serverDir = path.join(repoRoot, "apps", "server", "dist");
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.mkdirSync(serverDir, { recursive: true });
  const script = path.join(scriptsDir, "ops.mjs");
  const fakeServer = path.join(serverDir, "index.js");
  fs.copyFileSync(fileURLToPath(new URL("./ops.mjs", import.meta.url)), script);
  fs.writeFileSync(fakeServer, fakeServerSource(), "utf8");
  return { script, fakeServer };
}

test("CLI restart verifies and stops the current instance before starting with new options", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-restart-"));
  const oldPort = await getFreePortForTest();
  let newPort = await getFreePortForTest();
  while (newPort === oldPort) {
    newPort = await getFreePortForTest();
  }
  const repoRoot = path.join(temp, "repo");
  const dataDir = path.join(repoRoot, "data");
  const { script, fakeServer } = prepareFakeOpsRepo(repoRoot);
  const env = {
    ...process.env,
    DD_DATA_DIR: "./data",
    DD_PORT_AUTO: "0",
    HOST: "127.0.0.1",
    PORT: String(oldPort),
  };
  for (const key of ["DD_DB_PATH", "DD_LAN_ACCESS", "DD_AUTH_MODE"]) {
    delete env[key];
  }
  let oldServer = null;
  let restartProcess = null;
  let newPid = null;
  try {
    oldServer = spawn(
      process.execPath,
      [fakeServer, "--host", "127.0.0.1", "--port", String(oldPort)],
      { cwd: repoRoot, env, stdio: "ignore" },
    );
    await waitForHealth(oldPort);
    const oldRecord = readRuntimeRecord(dataDir);
    assert.equal(oldRecord?.pid, oldServer.pid);

    const lockPath = instanceLockPath(dataDir);
    const lockText = fs.readFileSync(lockPath, "utf8");
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ pid: oldServer.pid + 999999, startedAt: new Date().toISOString() }),
      "utf8",
    );
    const refused = spawnSync(
      process.execPath,
      [script, "restart", "--host", "127.0.0.1", "--port", String(newPort)],
      { cwd: repoRoot, env, encoding: "utf8" },
    );
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /实例锁/);
    assert.equal(isProcessAlive(oldServer.pid), true);
    fs.writeFileSync(lockPath, lockText, "utf8");

    restartProcess = spawn(
      process.execPath,
      [script, "restart", "--host", "127.0.0.1", "--port", String(newPort)],
      { cwd: repoRoot, env, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stderr = "";
    restartProcess.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    await waitForHealth(newPort);
    const newRecord = readRuntimeRecord(dataDir);
    assert.ok(newRecord);
    newPid = newRecord.pid;
    assert.notEqual(newRecord.pid, oldServer.pid);
    assert.equal(newRecord.host, "127.0.0.1");
    assert.equal(newRecord.port, newPort);
    await waitForProcessExit(oldServer.pid);
    assert.match(stderr, /停止当前实例/);
    assert.match(stderr, /启动服务/);
    await assert.rejects(fetch(`http://127.0.0.1:${oldPort}/api/v1/health`));
  } finally {
    for (const child of [restartProcess, oldServer]) {
      if (child && child.exitCode === null) {
        try {
          child.kill("SIGTERM");
        } catch {
          // Process may have exited between the check and the signal.
        }
      }
    }
    if (newPid && isProcessAlive(newPid)) {
      try {
        process.kill(newPid, "SIGTERM");
      } catch {
        // Process may have exited already.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("CLI restart without options preserves host, port and auth mode", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-restart-preserve-"));
  let port = await getFreePortForTest();
  while (port === 8765) {
    port = await getFreePortForTest();
  }
  const repoRoot = path.join(temp, "repo");
  const dataDir = path.join(repoRoot, "data");
  const { script, fakeServer } = prepareFakeOpsRepo(repoRoot);
  const env = {
    ...process.env,
    DD_DATA_DIR: "./data",
    DD_PORT_AUTO: "0",
    HOST: "127.0.0.1",
    PORT: String(port),
    DD_AUTH_MODE: "password",
  };
  for (const key of ["DD_DB_PATH", "DD_LAN_ACCESS"]) {
    delete env[key];
  }
  let oldServer = null;
  let restartProcess = null;
  let newPid = null;
  try {
    oldServer = spawn(
      process.execPath,
      [fakeServer, "--host", "127.0.0.1", "--port", String(port)],
      { cwd: repoRoot, env, stdio: "ignore" },
    );
    await waitForHealth(port);
    restartProcess = spawn(process.execPath, [script, "restart"], {
      cwd: repoRoot,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    restartProcess.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    let newRecord = null;
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const record = readRuntimeRecord(dataDir);
      if (record && record.pid !== oldServer.pid) {
        try {
          const response = await fetch(`http://127.0.0.1:${port}/api/v1/auth/status`);
          if (response.ok) {
            const body = await response.json();
            if (body.authMode === "password") {
              newRecord = record;
              break;
            }
          }
        } catch {
          // Wait for the replacement process to listen.
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(newRecord, stderr);
    newPid = newRecord.pid;
    assert.equal(newRecord.host, "127.0.0.1");
    assert.equal(newRecord.port, port);
    await waitForProcessExit(oldServer.pid);
    assert.match(stderr, /停止当前实例/);
    assert.match(stderr, /启动服务/);
  } finally {
    for (const child of [restartProcess, oldServer]) {
      if (child && child.exitCode === null) {
        try {
          child.kill("SIGTERM");
        } catch {
          // Process may have exited between the check and the signal.
        }
      }
    }
    if (newPid && isProcessAlive(newPid)) {
      try {
        process.kill(newPid, "SIGTERM");
      } catch {
        // Process may have exited already.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  try {
    child.kill("SIGTERM");
  } catch {
    // Ignore races with an already exited child.
  }
  await waitForProcessExit(child.pid, 3000).catch(() => undefined);
}

function makeOpsTestEnv(port, extra = {}) {
  const env = {
    ...process.env,
    DD_DATA_DIR: "./data",
    DD_PORT_AUTO: "0",
    HOST: "127.0.0.1",
    PORT: String(port),
    ...extra,
  };
  for (const key of ["DD_DB_PATH", "DD_LAN_ACCESS", "DD_AUTH_MODE", "FAKE_BUSY", "FAKE_LEGACY"]) {
    if (!(key in extra)) delete env[key];
  }
  return env;
}

function startFakeInstance(repoRoot, env, port) {
  return spawn(
    process.execPath,
    [
      path.join(repoRoot, "apps", "server", "dist", "index.js"),
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    { cwd: repoRoot, env, stdio: "ignore" },
  );
}

test("CLI stop --force recovers a stale-host instance only when records match", async () => {
  const script = fileURLToPath(new URL("./ops.mjs", import.meta.url));
  const staleHost = unusedLocalAddressForTest();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-stale-stop-"));
  const port = await getFreePortForTest();
  const dataDir = path.join(temp, "data");
  const env = { ...process.env, DD_DATA_DIR: dataDir, HOST: "127.0.0.1", PORT: String(port) };
  for (const key of ["DD_DB_PATH", "DD_LAN_ACCESS", "DD_AUTH_MODE"]) delete env[key];
  let dummy = null;
  let mismatch = null;
  try {
    dummy = startIdleProcess();
    writeStaleHostState(dataDir, dummy.pid, staleHost, port);
    assert.equal(isProcessAlive(dummy.pid), true);

    const refused = spawnSync(process.execPath, [script, "stop"], { env, encoding: "utf8" });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /--force/);
    assert.equal(isProcessAlive(dummy.pid), true);
    assert.equal(fs.existsSync(runtimePortPath(dataDir)), true);

    const forced = spawnSync(process.execPath, [script, "stop", "--force"], {
      env,
      encoding: "utf8",
    });
    assert.equal(forced.status, 0, forced.stderr);
    assert.match(forced.stderr, /警告/);
    assert.match(forced.stderr, /--force/);
    assert.match(forced.stdout, /服务已停止/);
    await waitForProcessExit(dummy.pid);
    assert.equal(fs.existsSync(runtimePortPath(dataDir)), false);
    assert.equal(fs.existsSync(instanceLockPath(dataDir)), false);
    assert.equal(fs.existsSync(path.join(dataDir, "ops-control.json")), false);

    mismatch = startIdleProcess();
    writeStaleHostState(dataDir, mismatch.pid, staleHost, port);
    fs.writeFileSync(
      path.join(dataDir, "ops-control.json"),
      JSON.stringify({
        pid: mismatch.pid + 999999,
        token: "stale-host-ops-token-0123456789abcdef",
      }),
      "utf8",
    );
    const mismatchResult = spawnSync(process.execPath, [script, "stop", "--force"], {
      env,
      encoding: "utf8",
    });
    assert.equal(mismatchResult.status, 1);
    assert.match(mismatchResult.stderr, /不一致/);
    assert.equal(isProcessAlive(mismatch.pid), true);
    assert.equal(fs.existsSync(runtimePortPath(dataDir)), true);
    assert.equal(fs.existsSync(instanceLockPath(dataDir)), true);
  } finally {
    if (dummy && isProcessAlive(dummy.pid)) {
      try {
        dummy.kill();
      } catch {
        // Ignore races.
      }
    }
    if (mismatch && isProcessAlive(mismatch.pid)) {
      try {
        mismatch.kill();
      } catch {
        // Ignore races.
      }
    }
    if (dummy) await waitForProcessExit(dummy.pid, 3000).catch(() => undefined);
    if (mismatch) await waitForProcessExit(mismatch.pid, 3000).catch(() => undefined);
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("CLI restart requires --force and an explicit target for a stale-host instance", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-stale-restart-"));
  let port = await getFreePortForTest();
  while (port === 8765) {
    port = await getFreePortForTest();
  }
  const repoRoot = path.join(temp, "repo");
  const dataDir = path.join(repoRoot, "data");
  const { script } = prepareFakeOpsRepo(repoRoot);
  const env = makeOpsTestEnv(port);
  delete env.HOST;
  const staleHost = unusedLocalAddressForTest();
  let dummy = null;
  let restartProcess = null;
  let newPid = null;
  try {
    dummy = startIdleProcess();
    writeStaleHostState(dataDir, dummy.pid, staleHost, port);

    const noOptions = spawnSync(process.execPath, [script, "restart"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(noOptions.status, 1);
    assert.match(noOptions.stderr, /已不属于本机/);
    assert.match(noOptions.stderr, /--lan --force/);
    assert.equal(isProcessAlive(dummy.pid), true);

    const noForce = spawnSync(process.execPath, [script, "restart", "--lan"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(noForce.status, 1);
    assert.match(noForce.stderr, /--force/);
    assert.equal(isProcessAlive(dummy.pid), true);

    const badTarget = spawnSync(
      process.execPath,
      [script, "restart", "--lan", "--host", staleHost, "--force"],
      { cwd: repoRoot, env, encoding: "utf8" },
    );
    assert.equal(badTarget.status, 2);
    assert.match(badTarget.stderr, /不属于本机/);
    assert.equal(isProcessAlive(dummy.pid), true);

    restartProcess = spawn(process.execPath, [script, "restart", "--lan", "--force"], {
      cwd: repoRoot,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    restartProcess.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    await waitForHealth(port);
    const newRecord = readRuntimeRecord(dataDir);
    assert.ok(newRecord);
    newPid = newRecord.pid;
    assert.notEqual(newRecord.pid, dummy.pid);
    assert.equal(newRecord.host, "0.0.0.0");
    assert.equal(newRecord.port, port);
    await waitForProcessExit(dummy.pid);
    assert.match(stderr, /已不属于本机/);
    assert.match(stderr, /启动服务/);
  } finally {
    await stopChild(restartProcess);
    if (newPid && isProcessAlive(newPid)) {
      try {
        process.kill(newPid, "SIGTERM");
      } catch {
        // Ignore races.
      }
    }
    if (dummy && isProcessAlive(dummy.pid)) {
      try {
        dummy.kill();
      } catch {
        // Ignore races.
      }
    }
    await waitForProcessExit(dummy.pid, 3000).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 300));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("CLI stop safely stops a managed instance, cleans state and is idempotent", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-stop-"));
  const port = await getFreePortForTest();
  const repoRoot = path.join(temp, "repo");
  const dataDir = path.join(repoRoot, "data");
  const { script } = prepareFakeOpsRepo(repoRoot);
  const env = makeOpsTestEnv(port);
  let server = null;
  try {
    server = startFakeInstance(repoRoot, env, port);
    await waitForHealth(port);
    assert.equal(fs.existsSync(runtimePortPath(dataDir)), true);
    assert.equal(fs.existsSync(instanceLockPath(dataDir)), true);
    assert.equal(fs.existsSync(path.join(dataDir, "ops-control.json")), true);

    const stopped = spawnSync(process.execPath, [script, "stop"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(stopped.status, 0, stopped.stderr);
    assert.match(stopped.stderr, /停止服务/);
    assert.match(stopped.stdout, /服务已停止/);
    await waitForProcessExit(server.pid);
    assert.equal(fs.existsSync(runtimePortPath(dataDir)), false);
    assert.equal(fs.existsSync(instanceLockPath(dataDir)), false);
    assert.equal(fs.existsSync(path.join(dataDir, "ops-control.json")), false);
    await assert.rejects(fetch(`http://127.0.0.1:${port}/api/v1/health`));

    const again = spawnSync(process.execPath, [script, "stop"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /服务未在运行/);

    const deadPid = server.pid;
    fs.writeFileSync(
      runtimePortPath(dataDir),
      JSON.stringify({
        pid: deadPid,
        host: "127.0.0.1",
        port,
        startedAt: new Date().toISOString(),
      }),
      "utf8",
    );
    fs.writeFileSync(
      instanceLockPath(dataDir),
      JSON.stringify({ pid: deadPid, startedAt: new Date().toISOString() }),
      "utf8",
    );
    fs.writeFileSync(
      path.join(dataDir, "ops-control.json"),
      JSON.stringify({ pid: deadPid, token: "stale-ops-token-0123456789abcdef" }),
      "utf8",
    );
    const stale = spawnSync(process.execPath, [script, "stop"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(stale.status, 0, stale.stderr);
    assert.match(stale.stdout, /已清理过期记录/);
    assert.equal(fs.existsSync(runtimePortPath(dataDir)), false);
    assert.equal(fs.existsSync(instanceLockPath(dataDir)), false);
    assert.equal(fs.existsSync(path.join(dataDir, "ops-control.json")), false);
  } finally {
    await stopChild(server);
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("CLI stop refuses mismatched lock or control token without killing", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-stop-refuse-"));
  const port = await getFreePortForTest();
  const repoRoot = path.join(temp, "repo");
  const dataDir = path.join(repoRoot, "data");
  const { script } = prepareFakeOpsRepo(repoRoot);
  const env = makeOpsTestEnv(port);
  let server = null;
  try {
    server = startFakeInstance(repoRoot, env, port);
    await waitForHealth(port);
    const lockPath = instanceLockPath(dataDir);
    const originalLock = fs.readFileSync(lockPath, "utf8");
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ pid: server.pid + 999999, startedAt: new Date().toISOString() }),
      "utf8",
    );
    const badLock = spawnSync(process.execPath, [script, "stop"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(badLock.status, 1);
    assert.match(badLock.stderr, /实例锁/);
    assert.equal(isProcessAlive(server.pid), true);
    fs.writeFileSync(lockPath, originalLock, "utf8");

    const controlPath = path.join(dataDir, "ops-control.json");
    const originalControl = fs.readFileSync(controlPath, "utf8");
    fs.writeFileSync(
      controlPath,
      JSON.stringify({ pid: server.pid, token: "wrong-ops-token-0123456789abcdef" }),
      "utf8",
    );
    const badToken = spawnSync(process.execPath, [script, "stop"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(badToken.status, 1);
    assert.match(badToken.stderr, /未停止服务/);
    assert.equal(isProcessAlive(server.pid), true);

    fs.writeFileSync(controlPath, originalControl, "utf8");
    const stopped = spawnSync(process.execPath, [script, "stop"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(stopped.status, 0, stopped.stderr);
    await waitForProcessExit(server.pid);
  } finally {
    await stopChild(server);
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("CLI stop respects busy guard and --force", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-stop-busy-"));
  const port = await getFreePortForTest();
  const repoRoot = path.join(temp, "repo");
  const { script } = prepareFakeOpsRepo(repoRoot);
  const opsEnv = makeOpsTestEnv(port);
  let server = null;
  try {
    server = startFakeInstance(repoRoot, { ...opsEnv, FAKE_BUSY: "1" }, port);
    await waitForHealth(port);
    const blocked = spawnSync(process.execPath, [script, "stop"], {
      cwd: repoRoot,
      env: opsEnv,
      encoding: "utf8",
    });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /运行中任务/);
    assert.match(blocked.stderr, /名称服务器批次/);
    assert.match(blocked.stderr, /--force/);
    assert.equal(isProcessAlive(server.pid), true);
    const stillHealthy = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
    assert.equal(stillHealthy.ok, true);

    const forced = spawnSync(process.execPath, [script, "stop", "--force"], {
      cwd: repoRoot,
      env: opsEnv,
      encoding: "utf8",
    });
    assert.equal(forced.status, 0, forced.stderr);
    assert.match(forced.stderr, /警告/);
    assert.match(forced.stderr, /--force/);
    assert.match(forced.stdout, /服务已停止/);
    await waitForProcessExit(server.pid);
  } finally {
    await stopChild(server);
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("CLI stop and restart require --force for legacy instances without ops control", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-stop-legacy-"));
  const port = await getFreePortForTest();
  const repoRoot = path.join(temp, "repo");
  const dataDir = path.join(repoRoot, "data");
  const { script } = prepareFakeOpsRepo(repoRoot);
  const opsEnv = makeOpsTestEnv(port);
  let server = null;
  let restartProcess = null;
  let newPid = null;
  try {
    server = startFakeInstance(repoRoot, { ...opsEnv, FAKE_LEGACY: "1" }, port);
    await waitForHealth(port);
    const blocked = spawnSync(process.execPath, [script, "stop"], {
      cwd: repoRoot,
      env: opsEnv,
      encoding: "utf8",
    });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /不支持本机运维控制通道/);
    assert.match(blocked.stderr, /--force/);
    assert.equal(isProcessAlive(server.pid), true);

    const blockedRestart = spawnSync(
      process.execPath,
      [script, "restart", "--host", "127.0.0.1", "--port", String(port)],
      { cwd: repoRoot, env: opsEnv, encoding: "utf8" },
    );
    assert.equal(blockedRestart.status, 1);
    assert.match(blockedRestart.stderr, /不支持本机运维控制通道/);
    assert.equal(isProcessAlive(server.pid), true);

    const stopped = spawnSync(process.execPath, [script, "stop", "--force"], {
      cwd: repoRoot,
      env: opsEnv,
      encoding: "utf8",
    });
    assert.equal(stopped.status, 0, stopped.stderr);
    assert.match(stopped.stderr, /回退操作系统信号/);
    await waitForProcessExit(server.pid);

    server = startFakeInstance(repoRoot, { ...opsEnv, FAKE_LEGACY: "1" }, port);
    await waitForHealth(port);
    const oldPid = server.pid;
    restartProcess = spawn(
      process.execPath,
      [script, "restart", "--force", "--host", "127.0.0.1", "--port", String(port)],
      { cwd: repoRoot, env: opsEnv, stdio: ["ignore", "ignore", "pipe"] },
    );
    let stderr = "";
    restartProcess.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    let record = null;
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const candidate = readRuntimeRecord(dataDir);
      if (candidate && candidate.pid !== oldPid) {
        record = candidate;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(record, stderr);
    newPid = record.pid;
    await waitForProcessExit(oldPid);
    assert.match(stderr, /警告/);
    assert.match(stderr, /停止当前实例/);
    assert.match(stderr, /启动服务/);
  } finally {
    await stopChild(restartProcess);
    await stopChild(server);
    if (newPid && isProcessAlive(newPid)) {
      try {
        process.kill(newPid, "SIGTERM");
      } catch {
        // Ignore races.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("CLI status reports healthy metadata and stable failure reasons", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-status-"));
  const port = await getFreePortForTest();
  const repoRoot = path.join(temp, "repo");
  const dataDir = path.join(repoRoot, "data");
  const { script } = prepareFakeOpsRepo(repoRoot);
  const env = makeOpsTestEnv(port, { DD_AUTH_MODE: "password" });
  let server = null;
  try {
    server = startFakeInstance(repoRoot, env, port);
    await waitForHealth(port);
    const record = readRuntimeRecord(dataDir);
    assert.ok(record);

    const jsonResult = spawnSync(process.execPath, [script, "status", "--json"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(jsonResult.status, 0, jsonResult.stderr);
    assert.equal(jsonResult.stderr, "");
    const payload = JSON.parse(jsonResult.stdout);
    assert.deepEqual(payload, {
      running: true,
      status: "ok",
      database: "ok",
      version: "test",
      uptimeSeconds: 1,
      startedAt: record.startedAt,
      buildChanged: false,
      mode: "local",
      bindHost: "127.0.0.1",
      port,
      localUrl: `http://127.0.0.1:${port}/`,
      lanUrls: [],
      authMode: "password",
      healthUrl: `http://127.0.0.1:${port}/api/v1/health`,
    });

    const human = spawnSync(process.execPath, [script, "status"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, /运行模式: 仅本机/);
    assert.match(human.stdout, /监听地址: 127\.0\.0\.1:/);
    assert.match(human.stdout, /本机入口: http:\/\/127\.0\.0\.1:/);
    assert.match(human.stdout, /认证模式: 密码/);
    assert.match(human.stdout, /启动时间:/);
    assert.match(human.stdout, /构建状态: 当前/);

    fs.rmSync(runtimePortPath(dataDir), { force: true });
    fs.rmSync(instanceLockPath(dataDir), { force: true });
    const unverifiable = spawnSync(process.execPath, [script, "status", "--json"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(unverifiable.status, 1);
    assert.equal(JSON.parse(unverifiable.stdout).reason, "unverifiable");

    await stopChild(server);
    server = null;
    fs.mkdirSync(dataDir, { recursive: true });
    for (const name of ["runtime-port.json", "server.lock", "ops-control.json"]) {
      fs.rmSync(path.join(dataDir, name), { force: true });
    }

    const notRunning = spawnSync(process.execPath, [script, "status", "--json"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(notRunning.status, 1);
    assert.equal(JSON.parse(notRunning.stdout).reason, "not_running");

    fs.writeFileSync(runtimePortPath(dataDir), "{bad json", "utf8");
    const invalid = spawnSync(process.execPath, [script, "status", "--json"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(invalid.status, 1);
    assert.equal(JSON.parse(invalid.stdout).reason, "invalid_record");

    fs.writeFileSync(
      runtimePortPath(dataDir),
      JSON.stringify({
        pid: 2147483647,
        host: "127.0.0.1",
        port,
        startedAt: new Date().toISOString(),
      }),
      "utf8",
    );
    const stale = spawnSync(process.execPath, [script, "status", "--json"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(stale.status, 1);
    assert.equal(JSON.parse(stale.stdout).reason, "stale_record");

    fs.writeFileSync(
      runtimePortPath(dataDir),
      JSON.stringify({
        pid: process.pid,
        host: "127.0.0.1",
        port,
        startedAt: new Date().toISOString(),
      }),
      "utf8",
    );
    const unreachable = spawnSync(process.execPath, [script, "status", "--json"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });
    assert.equal(unreachable.status, 1);
    assert.equal(JSON.parse(unreachable.stdout).reason, "unreachable");
  } finally {
    await stopChild(server);
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function unusedLocalAddressForTest() {
  const assigned = new Set(
    Object.values(os.networkInterfaces())
      .flatMap((entries) => entries ?? [])
      .map((entry) => entry.address),
  );
  for (const candidate of ["198.51.100.10", "203.0.113.10", "192.0.2.10"]) {
    if (!assigned.has(candidate)) return candidate;
  }
  throw new Error("Unable to find an unassigned test address");
}

function writeStaleHostState(dataDir, pid, host, port) {
  fs.mkdirSync(dataDir, { recursive: true });
  const startedAt = new Date().toISOString();
  fs.writeFileSync(
    runtimePortPath(dataDir),
    JSON.stringify({ pid, host, port, startedAt }),
    "utf8",
  );
  fs.writeFileSync(instanceLockPath(dataDir), JSON.stringify({ pid, startedAt }), "utf8");
  fs.writeFileSync(
    path.join(dataDir, "ops-control.json"),
    JSON.stringify({ pid, token: "stale-host-ops-token-0123456789abcdef" }),
    "utf8",
  );
}

function startIdleProcess() {
  return spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
}

test("CLI rejects non-local fixed listener addresses before starting", () => {
  const script = fileURLToPath(new URL("./ops.mjs", import.meta.url));
  const staleHost = unusedLocalAddressForTest();
  const baseEnv = { ...process.env };
  for (const key of ["HOST", "DD_LAN_ACCESS", "DD_AUTH_MODE", "DD_DATA_DIR", "DD_DB_PATH"]) {
    delete baseEnv[key];
  }

  const badCliHost = spawnSync(process.execPath, [script, "start", "--lan", "--host", staleHost], {
    env: baseEnv,
    encoding: "utf8",
  });
  assert.equal(badCliHost.status, 2);
  assert.match(badCliHost.stderr, /不属于本机/);
  assert.match(badCliHost.stderr, /--lan/);
  assert.match(badCliHost.stderr, /当前本机 IPv4/);

  const badRestartHost = spawnSync(
    process.execPath,
    [script, "restart", "--lan", "--host", staleHost],
    { env: baseEnv, encoding: "utf8" },
  );
  assert.equal(badRestartHost.status, 2);
  assert.match(badRestartHost.stderr, /不属于本机/);

  const badCheck = spawnSync(process.execPath, [script, "check"], {
    env: { ...baseEnv, HOST: staleHost, DD_AUTH_MODE: "password" },
    encoding: "utf8",
  });
  assert.equal(badCheck.status, 1);
  assert.match(badCheck.stdout, /\[fail\].*不属于本机/);
  assert.match(badCheck.stdout, /当前本机 IPv4/);
});

test("CLI status reports host_changed and check flags stale records", async () => {
  const script = fileURLToPath(new URL("./ops.mjs", import.meta.url));
  const staleHost = unusedLocalAddressForTest();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ops-host-changed-"));
  const port = await getFreePortForTest();
  const dataDir = path.join(temp, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const env = { ...process.env, DD_DATA_DIR: dataDir, HOST: "127.0.0.1", PORT: String(port) };
  for (const key of ["DD_DB_PATH", "DD_LAN_ACCESS", "DD_AUTH_MODE"]) delete env[key];
  try {
    writeStaleHostState(dataDir, process.pid, staleHost, port);

    const jsonResult = spawnSync(process.execPath, [script, "status", "--json"], {
      env,
      encoding: "utf8",
    });
    assert.equal(jsonResult.status, 1);
    const payload = JSON.parse(jsonResult.stdout);
    assert.deepEqual(Object.keys(payload).sort(), ["message", "reason", "running"]);
    assert.equal(payload.running, false);
    assert.equal(payload.reason, "host_changed");
    assert.match(payload.message, new RegExp(staleHost.replaceAll(".", "\\.")));
    assert.match(payload.message, /当前本机 IPv4/);
    assert.match(payload.message, /--lan --force/);

    const human = spawnSync(process.execPath, [script, "status"], { env, encoding: "utf8" });
    assert.equal(human.status, 1);
    assert.match(human.stderr, /已不属于本机/);

    const check = spawnSync(process.execPath, [script, "check"], {
      env: { ...env, HOST: "127.0.0.1" },
      encoding: "utf8",
    });
    assert.equal(check.status, 1);
    assert.match(check.stdout, /\[fail\].*运行记录 PID/);
    assert.match(check.stdout, /已不属于本机/);

    writeStaleHostState(dataDir, 2147483647, staleHost, port);
    const deadPid = spawnSync(process.execPath, [script, "status", "--json"], {
      env,
      encoding: "utf8",
    });
    assert.equal(deadPid.status, 1);
    assert.equal(JSON.parse(deadPid.stdout).reason, "stale_record");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
