// Tests for the deployment and operations CLI (run with `pnpm test:ops`).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
  copyDataDir,
  deleteMockData,
  findActiveService,
  isInside,
  isLoopbackHost,
  isSupportedNodeVersion,
  isSupportedPnpmVersion,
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
  assert.throws(() => parseStartOptions({ lan: true, host: "127.0.0.1" }), /--lan/);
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
});

test("ops help documents start CLI options", () => {
  const script = fileURLToPath(new URL("./ops.mjs", import.meta.url));
  const help = spawnSync(process.execPath, [script, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--lan/);
  assert.match(help.stdout, /--host/);
  assert.match(help.stdout, /--port/);
  assert.match(help.stdout, /cleanup-mock/);
  assert.match(help.stdout, /--backup-out/);
});
