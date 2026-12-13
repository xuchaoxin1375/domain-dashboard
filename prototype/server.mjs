#!/usr/bin/env node

// prototype/server.mjs — serve the static HTML prototype locally.
// Usage: node prototype/server.mjs [--port 8766] [--host 127.0.0.1]

import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PORT = 8766;
const DEFAULT_HOST = "127.0.0.1";

const HELP = `domain-dashboard prototype server

USAGE
  node prototype/server.mjs [options]

OPTIONS
  -p, --port <number>   Listen port (default: ${DEFAULT_PORT})
      --host <address>  Bind address (default: ${DEFAULT_HOST})
  -h, --help            Show this help

The server is read-only and serves only files inside prototype/.
It is a design preview, not the production application.
`;

const MIME = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".ico", "image/x-icon"],
  [".woff2", "font/woff2"],
]);

function fail(message) {
  console.error(`prototype-server: ${message}`);
  process.exit(1);
}

function usageError(message) {
  console.error(`prototype-server: ${message}`);
  console.error("Try: node prototype/server.mjs --help");
  process.exit(2);
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      port: { type: "string", short: "p" },
      host: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    allowPositionals: false,
  }));
} catch (error) {
  usageError(error instanceof Error ? error.message : String(error));
}

if (values.help) {
  process.stdout.write(HELP);
  process.exit(0);
}

const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  usageError(`invalid port: ${values.port}`);
}

const host = values.host ?? DEFAULT_HOST;
if (!host.trim()) {
  usageError("host must not be empty");
}

function safePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const relative = decoded.replace(/^\/+/, "");
  const resolved = path.resolve(ROOT, relative);
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) return null;
  return resolved;
}

const server = createServer(async (request, response) => {
  if (!request.url) {
    response.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
    response.end("Bad request");
    return;
  }

  const { pathname } = new URL(request.url, `http://${request.headers.host ?? "localhost"}`);
  let filePath = safePath(pathname);
  if (!filePath) {
    response.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    response.end("Forbidden");
    return;
  }

  try {
    let info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = path.join(filePath, "index.html");
      info = await stat(filePath);
    }
    if (!info.isFile()) throw new Error("not a file");

    const body = await readFile(filePath);
    response.writeHead(200, {
      "content-type": MIME.get(path.extname(filePath).toLowerCase()) ?? "application/octet-stream",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    response.end(body);
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
});

server.on("error", (error) => {
  if (error && typeof error === "object" && "code" in error && error.code === "EADDRINUSE") {
    fail(`port ${port} is already in use; choose another with --port`);
  }
  fail(error instanceof Error ? error.message : String(error));
});

server.listen(port, host, () => {
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  console.log(`prototype: http://${host}:${actualPort}/`);
  console.log("prototype: mock data only; production app is not running on this port");
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
