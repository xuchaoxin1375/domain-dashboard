// Tests for UI consistency guardrails (run with `pnpm test:ui`).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { scanText, scanWorkspace } from "./check-ui-consistency.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = path.join(SCRIPT_DIR, "check-ui-consistency.mjs");

function runCli(args) {
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
}

function writeFixture(root, relativeFile, content) {
  const absoluteFile = path.join(root, ...relativeFile.split("/"));
  fs.mkdirSync(path.dirname(absoluteFile), { recursive: true });
  fs.writeFileSync(absoluteFile, content, "utf8");
}

test("scanText allows the shared icon component, glass preset and tokenized components", () => {
  assert.deepEqual(
    scanText("apps/web/src/lib/icons.tsx", "export function Icon() { return <svg />; }"),
    [],
  );
  assert.deepEqual(
    scanText(
      "apps/web/src/styles.css",
      [
        ".glass-panel, .glass-dock {",
        "  -webkit-backdrop-filter: var(--glass-backdrop);",
        "  backdrop-filter: var(--glass-backdrop);",
        "}",
        "@supports not (backdrop-filter: blur(1px)) {",
        "  .glass-panel { backdrop-filter: none; }",
        "}",
      ].join("\n"),
    ),
    [],
  );
  assert.deepEqual(
    scanText(
      "apps/web/src/components/Ok.tsx",
      'export function Ok() { return <button className="btn btn-primary">ok</button>; }',
    ),
    [],
  );
});

test("scanText rejects second icon libraries, inline SVG, native dialogs and hardcoded colors", () => {
  const violations = scanText(
    "apps/web/src/components/Bad.tsx",
    [
      'import { X } from "lucide-react";',
      "export const icon = <svg />;",
      'window.alert("boom");',
      'const color = "#ffffff";',
    ].join("\n"),
  );
  assert.deepEqual(
    violations.map((violation) => violation.rule),
    ["icon-library-import", "inline-svg", "native-dialog-alert", "hardcoded-color"],
  );
  assert.deepEqual(
    violations.map((violation) => violation.line),
    [1, 2, 3, 4],
  );
});

test("scanText rejects private blur declarations and viewport zoom locks", () => {
  const outsidePreset = scanText(
    "apps/web/src/components/Bad.css",
    ".x { backdrop-filter: blur(8px); }",
  );
  assert.equal(outsidePreset[0]?.rule, "backdrop-filter-outside-preset");

  const rawValue = scanText("apps/web/src/styles.css", ".x { backdrop-filter: blur(8px); }");
  assert.equal(rawValue[0]?.rule, "private-backdrop-filter");

  const extraPreset = scanText(
    "apps/web/src/styles.css",
    [
      ".glass-panel { -webkit-backdrop-filter: var(--glass-backdrop); backdrop-filter: var(--glass-backdrop); }",
      ".x { backdrop-filter: var(--glass-backdrop); }",
    ].join("\n"),
  );
  assert.equal(extraPreset[0]?.rule, "private-backdrop-filter");
  assert.equal(extraPreset[0]?.line, 2);

  const zoomLock = scanText(
    "apps/web/index.html",
    '<meta name="viewport" content="width=device-width, user-scalable=no" />',
  );
  assert.equal(zoomLock[0]?.rule, "viewport-zoom-lock");
});

test("scanWorkspace and CLI accept valid fixtures and fail with file locations", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dd-ui-consistency-"));
  try {
    writeFixture(root, "apps/web/src/lib/icons.tsx", "export function Icon() { return <svg />; }");
    writeFixture(
      root,
      "apps/web/src/styles.css",
      [
        ".glass-panel, .glass-dock {",
        "  -webkit-backdrop-filter: var(--glass-backdrop);",
        "  backdrop-filter: var(--glass-backdrop);",
        "}",
      ].join("\n"),
    );
    writeFixture(
      root,
      "apps/web/src/components/Ok.tsx",
      'export function Ok() { return <div className="btn btn-secondary">ok</div>; }',
    );

    const valid = scanWorkspace(root);
    assert.equal(valid.filesScanned, 3);
    assert.deepEqual(valid.violations, []);

    const ok = runCli(["--root", root]);
    assert.equal(ok.status, 0);
    assert.match(ok.stdout, /UI 一致性检查通过/);

    writeFixture(
      root,
      "apps/web/src/components/Bad.tsx",
      'import { X } from "lucide-react";\nexport const icon = <svg />;',
    );
    const bad = runCli(["--root", root]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /apps\/web\/src\/components\/Bad\.tsx:1:\d+ \[icon-library-import\]/);
    assert.match(bad.stderr, /apps\/web\/src\/components\/Bad\.tsx:2:\d+ \[inline-svg\]/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("CLI help and invalid arguments follow the documented exit codes", () => {
  const help = runCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /check-ui-consistency\.mjs/);
  assert.match(help.stdout, /--root/);

  const unknown = runCli(["--unknown"]);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /参数错误/);

  const missingRoot = runCli(["--root", path.join(os.tmpdir(), "dd-ui-check-missing-root")]);
  assert.equal(missingRoot.status, 2);
  assert.match(missingRoot.stderr, /扫描根目录不存在/);
});
