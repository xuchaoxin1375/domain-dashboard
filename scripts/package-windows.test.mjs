// Tests for the Windows portable package builder and launcher (run with `pnpm test:windows`).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  artifactBaseName,
  cmdScriptContent,
  parsePackageArgs,
  validatePayload,
} from "./package-windows.mjs";
import { parseLauncherArgs } from "./windows-launcher.mjs";

test("parsePackageArgs handles defaults, help and runtime validation", () => {
  const defaults = parsePackageArgs([]);
  assert.equal(defaults.help, false);
  assert.equal(defaults.runtime, "bundled");
  assert.equal(defaults.nodeZip, null);
  assert.equal(defaults.skipBuild, false);
  assert.match(defaults.outDir, /dist[\\/]windows$/);

  const system = parsePackageArgs(["--runtime", "system", "--skip-build", "--out", "out"]);
  assert.equal(system.runtime, "system");
  assert.equal(system.skipBuild, true);
  assert.equal(system.outDir, path.resolve("out"));

  assert.equal(parsePackageArgs(["--help"]).help, true);
  assert.throws(() => parsePackageArgs(["--runtime", "other"]), /--runtime/);
  assert.throws(
    () => parsePackageArgs(["--runtime", "system", "--node-zip", "node.zip"]),
    /--node-zip/,
  );
  assert.throws(() => parsePackageArgs(["extra"]), Error);
});

test("artifact names and cmd wrappers reflect the selected runtime", () => {
  assert.equal(artifactBaseName("0.2.0", "bundled"), "domain-dashboard-0.2.0-win-x64");
  assert.equal(artifactBaseName("0.2.0", "system"), "domain-dashboard-0.2.0-win-x64-system-node");

  const bundled = cmdScriptContent("start", "bundled");
  assert.match(bundled, /"%~dp0runtime\\node\.exe" "%~dp0scripts\\windows-launcher\.mjs" start/);
  assert.ok(bundled.endsWith("\r\n"));

  const system = cmdScriptContent("stop", "system");
  assert.match(system, /^node "%~dp0scripts\\windows-launcher\.mjs" stop$/m);
  assert.ok(system.includes("chcp 65001 >nul"));
});

test("parseLauncherArgs validates commands and help", () => {
  assert.deepEqual(parseLauncherArgs(["--help"]), { command: null, help: true });
  assert.deepEqual(parseLauncherArgs(["start"]), { command: "start", help: false });
  assert.deepEqual(parseLauncherArgs(["stop"]), { command: "stop", help: false });
  assert.throws(() => parseLauncherArgs([]), /缺少命令/);
  assert.throws(() => parseLauncherArgs(["restart"]), /未知命令/);
  assert.throws(() => parseLauncherArgs(["start", "extra"]), Error);
});

test("validatePayload requires runtime files and rejects secrets or data", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dd-package-test-"));
  try {
    assert.throws(() => validatePayload(temp), /缺少必要文件/);
    const files = [
      "apps/server/dist/index.js",
      "apps/server/drizzle/0000_init.sql",
      "apps/server/package.json",
      "apps/web/dist/index.html",
      "node_modules/better-sqlite3/prebuilds/win32-x64.node",
      "node_modules/@domain-dashboard/shared/dist/index.js",
      "scripts/ops.mjs",
      "scripts/windows-launcher.mjs",
      "start.cmd",
      "stop.cmd",
      "README.txt",
      "LICENSE",
    ];
    for (const relativePath of files) {
      const fullPath = path.join(temp, relativePath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, "");
    }
    validatePayload(temp, "system");
    fs.writeFileSync(path.join(temp, "master.key"), "secret");
    assert.throws(() => validatePayload(temp, "system"), /禁止文件/);
    fs.rmSync(path.join(temp, "master.key"));
    fs.mkdirSync(path.join(temp, "data"));
    assert.throws(() => validatePayload(temp, "system"), /禁止目录/);
    assert.throws(() => validatePayload(temp, "bundled"), /runtime\/node\.exe/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("package CLI help and usage errors use documented exit codes", () => {
  const script = fileURLToPath(new URL("./package-windows.mjs", import.meta.url));
  const help = spawnSync(process.execPath, [script, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /package-windows\.mjs/);
  assert.equal(help.stderr, "");

  const bad = spawnSync(process.execPath, [script, "--runtime", "invalid"], {
    encoding: "utf8",
  });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--runtime/);
});
