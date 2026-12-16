import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(scriptDir, "..");
const staticDir = path.join(packageRoot, "static");
const distDir = path.join(packageRoot, "dist");
const assets = ["preload.cjs", "server-entry.cjs", "error.html", "icon.ico"];

fs.mkdirSync(distDir, { recursive: true });
for (const asset of assets) {
  fs.copyFileSync(path.join(staticDir, asset), path.join(distDir, asset));
}
