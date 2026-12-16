// Tests for the Electron NSIS package builder (run with `pnpm test:electron`).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  appPackageJson,
  artifactFileName,
  assertFreshDataHasNoMock,
  builderConfig,
  ELECTRON_VERSION,
  parsePackageArgs,
  validateElectronPayload,
} from "./package-electron.mjs";

test("parsePackageArgs handles defaults, help and invalid options", () => {
  const defaults = parsePackageArgs([]);
  assert.equal(defaults.help, false);
  assert.equal(defaults.skipBuild, false);
  assert.equal(defaults.keepWork, false);
  assert.match(defaults.outDir, /dist[\\/]windows$/);

  const custom = parsePackageArgs(["--skip-build", "--keep-work", "--out", "out"]);
  assert.equal(custom.skipBuild, true);
  assert.equal(custom.keepWork, true);
  assert.equal(custom.outDir, path.resolve("out"));

  assert.equal(parsePackageArgs(["--help"]).help, true);
  assert.throws(() => parsePackageArgs(["extra"]), Error);
  assert.throws(() => parsePackageArgs(["--unknown"]), Error);
});

test("artifact and app metadata use the expected names and versions", () => {
  assert.equal(artifactFileName("0.2.0"), "domain-dashboard-0.2.0-win-x64-setup.exe");
  const pkg = appPackageJson("0.2.0");
  assert.equal(pkg.name, "domain-dashboard");
  assert.equal(pkg.productName, "Domain Dashboard");
  assert.equal(pkg.version, "0.2.0");
  assert.equal(pkg.type, "commonjs");
  assert.equal(pkg.main, "dist/main.js");
});

test("builderConfig configures NSIS per-user installer, resources and fuses", () => {
  const config = builderConfig({
    stageRoot: "C:/tmp/stage",
    outputDir: "C:/tmp/out",
    electronDist: "C:/tmp/electron",
  });
  assert.equal(config.appId, "com.domaindashboard.desktop");
  assert.equal(config.electronVersion, ELECTRON_VERSION);
  assert.equal(config.electronDist, "C:/tmp/electron");
  assert.equal(config.asar, true);
  assert.deepEqual(config.electronFuses, {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
  });
  assert.deepEqual(config.win.target, [{ target: "nsis", arch: ["x64"] }]);
  assert.equal(config.win.executableName, "domain-dashboard");
  assert.equal(config.win.requestedExecutionLevel, "asInvoker");
  assert.equal(config.win.icon, path.join("C:/tmp/stage", "build", "icon.ico"));
  assert.equal(config.nsis.oneClick, true);
  assert.equal(config.nsis.perMachine, false);
  assert.equal(config.nsis.deleteAppDataOnUninstall, false);
  assert.equal(config.nsis.createDesktopShortcut, true);
  assert.equal(config.nsis.createStartMenuShortcut, true);
  assert.equal(config.nsis.artifactName, `domain-dashboard-\${version}-win-x64-setup.\${ext}`);
  assert.deepEqual(config.extraResources, [
    {
      from: path.join("C:/tmp/stage", "server"),
      to: "server",
    },
    {
      from: path.join("C:/tmp/stage", "server", "node_modules"),
      to: "server/node_modules",
    },
  ]);
});

test("validateElectronPayload requires app/server files and rejects forbidden content", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-electron-package-test-"));
  try {
    assert.throws(() => validateElectronPayload(temp), /缺少必要文件/);
    const files = [
      "app/package.json",
      "app/dist/main.js",
      "app/dist/preload.cjs",
      "app/dist/error.html",
      "app/dist/icon.ico",
      "build/icon.ico",
      "server/apps/server/dist/index.js",
      "server/apps/server/drizzle/0000_init.sql",
      "server/apps/server/package.json",
      "server/apps/web/dist/index.html",
      "server/node_modules/better-sqlite3/prebuilds/win32-x64.node",
      "server/node_modules/@domain-dashboard/shared/dist/index.js",
      "server/scripts/ops.mjs",
      "server/server-entry.cjs",
      "server/LICENSE",
    ];
    for (const relativePath of files) {
      const fullPath = path.join(temp, relativePath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, "");
    }
    validateElectronPayload(temp);

    fs.writeFileSync(path.join(temp, "server", "master.key"), "secret");
    assert.throws(() => validateElectronPayload(temp), /禁止文件/);
    fs.rmSync(path.join(temp, "server", "master.key"));
    fs.writeFileSync(path.join(temp, "server", "node.exe"), "");
    assert.throws(() => validateElectronPayload(temp), /独立 Node 运行时/);
    fs.rmSync(path.join(temp, "server", "node.exe"));
    fs.mkdirSync(path.join(temp, "server", "data"));
    assert.throws(() => validateElectronPayload(temp), /禁止目录/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("assertFreshDataHasNoMock rejects mock accounts or seed markers in fresh data", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-electron-mock-test-"));
  const dbPath = path.join(temp, "fresh.sqlite");
  try {
    const db = new DatabaseSync(dbPath);
    try {
      db.exec(`
        CREATE TABLE provider_accounts (id TEXT PRIMARY KEY, kind TEXT NOT NULL);
        CREATE TABLE domains (id TEXT PRIMARY KEY, account_id TEXT NOT NULL);
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      `);
    } finally {
      db.close();
    }
    assertFreshDataHasNoMock(dbPath);

    const seeded = new DatabaseSync(dbPath);
    try {
      seeded.exec(
        "INSERT INTO provider_accounts (id, kind) VALUES ('mock-1', 'mock'); INSERT INTO settings (key, value) VALUES ('mock.seed_version', '2');",
      );
    } finally {
      seeded.close();
    }
    assert.throws(() => assertFreshDataHasNoMock(dbPath), /全新数据目录不应自动产生/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("package-electron CLI help and usage errors use documented exit codes", () => {
  const script = fileURLToPath(new URL("./package-electron.mjs", import.meta.url));
  const help = spawnSync(process.execPath, [script, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /package-electron\.mjs/);
  assert.equal(help.stderr, "");

  const bad = spawnSync(process.execPath, [script, "--unknown"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--unknown/);
});
