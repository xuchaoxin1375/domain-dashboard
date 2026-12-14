// Check the production web entry budget after `vite build`.
// Budget rationale and review conditions: docs/architecture.md "前端构建与加载预算".
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIST = path.resolve(SCRIPT_DIR, "../dist");
const MAX_ENTRY_RAW_BYTES = 400 * 1000;
const MAX_ENTRY_GZIP_BYTES = 130 * 1000;

const HELP = `check-budget.mjs - verify eager web entry JS is within budget

USAGE
  node scripts/check-budget.mjs [--dist <dir>]

OPTIONS
  --dist <dir>  Production build directory (default: apps/web/dist)
  -h, --help    Show this help

CHECKS
  Sums module scripts and modulepreload JS files referenced by index.html.
  Fails with exit code 1 when minified or gzipped size exceeds the documented budget.
`;

function parseAttributes(tag) {
  const attributes = new Map();
  for (const match of tag.matchAll(/([a-zA-Z-]+)=["']([^"']*)["']/g)) {
    attributes.set(match[1].toLowerCase(), match[2]);
  }
  return attributes;
}

function findEagerEntryAssets(html) {
  const assets = new Set();
  for (const match of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const attributes = parseAttributes(match[0]);
    const isModuleScript =
      match[0].toLowerCase().startsWith("<script") &&
      attributes.get("type")?.toLowerCase() === "module" &&
      attributes.get("src")?.endsWith(".js");
    const isModulePreload =
      match[0].toLowerCase().startsWith("<link") &&
      attributes.get("rel")?.toLowerCase().split(/\s+/).includes("modulepreload") &&
      attributes.get("href")?.endsWith(".js");
    if (isModuleScript) assets.add(attributes.get("src"));
    if (isModulePreload) assets.add(attributes.get("href"));
  }
  return [...assets];
}

function formatKb(bytes) {
  return `${(bytes / 1000).toFixed(2)} kB`;
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      args: process.argv.slice(2),
      options: {
        dist: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    console.error(`check-budget: ${error.message}`);
    console.error(HELP);
    process.exit(2);
  }

  if (values.help) {
    process.stdout.write(HELP);
    return;
  }

  const distDir = path.resolve(values.dist ?? DEFAULT_DIST);
  const indexPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexPath)) {
    console.error(`check-budget: missing ${indexPath}; run vite build first.`);
    process.exit(1);
  }

  const indexHtml = fs.readFileSync(indexPath, "utf8");
  const assetUrls = findEagerEntryAssets(indexHtml);
  if (assetUrls.length === 0) {
    console.error("check-budget: no module scripts or modulepreload assets found in index.html.");
    process.exit(1);
  }

  let rawBytes = 0;
  let gzipBytes = 0;
  const rows = [];
  for (const assetUrl of assetUrls) {
    const relativePath = assetUrl.split(/[?#]/, 1)[0].replace(/^\/+/, "");
    const assetPath = path.resolve(distDir, relativePath);
    if (!assetPath.startsWith(`${distDir}${path.sep}`) || !fs.existsSync(assetPath)) {
      console.error(`check-budget: eager entry asset not found: ${assetUrl}`);
      process.exit(1);
    }
    const content = fs.readFileSync(assetPath);
    const gzipped = gzipSync(content);
    rawBytes += content.length;
    gzipBytes += gzipped.length;
    rows.push(
      `${relativePath}: ${formatKb(content.length)} minified, ${formatKb(gzipped.length)} gzip`,
    );
  }

  const summary = `${rows.join("; ")}; total ${formatKb(rawBytes)} minified / ${formatKb(gzipBytes)} gzip`;
  if (rawBytes > MAX_ENTRY_RAW_BYTES || gzipBytes > MAX_ENTRY_GZIP_BYTES) {
    console.error(
      `check-budget: entry exceeds budget (${formatKb(MAX_ENTRY_RAW_BYTES)} minified / ${formatKb(MAX_ENTRY_GZIP_BYTES)} gzip).`,
    );
    console.error(`check-budget: ${summary}`);
    process.exit(1);
  }
  console.log(`check-budget: ok (${summary})`);
}

main();
