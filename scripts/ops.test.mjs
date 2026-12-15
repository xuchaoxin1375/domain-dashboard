// Tests for the deployment and operations CLI (run with `pnpm test:ops`).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  backupTimestamp,
  checkPortAvailable,
  copyDataDir,
  isInside,
  isSupportedNodeVersion,
  isSupportedPnpmVersion,
  localBaseUrl,
  parseCliArgs,
  parseVersion,
  readRuntimeConfig,
  replaceDataDir,
  UsageError,
} from "./ops.mjs";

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
  assert.equal(defaults.dataDir, path.resolve(root, "data"));
  assert.equal(defaults.dbPath, path.join(defaults.dataDir, "domain-dashboard.sqlite"));

  const lan = readRuntimeConfig(root, {
    DD_LAN_ACCESS: "1",
    PORT: "9999",
    DD_DATA_DIR: "./runtime-data",
    DD_DB_PATH: "./runtime-data/custom.sqlite",
  });
  assert.equal(lan.host, "0.0.0.0");
  assert.equal(lan.port, 9999);
  assert.equal(lan.dataDir, path.resolve(root, "runtime-data"));
  assert.equal(lan.dbPath, path.resolve(root, "runtime-data/custom.sqlite"));

  assert.equal(readRuntimeConfig(root, { PORT: "invalid" }).port, 8765);
  assert.throws(() => readRuntimeConfig(root, { DD_LAN_ACCESS: "maybe" }), /DD_LAN_ACCESS/);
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
    const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1" };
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
});
