import os from "node:os";

function urlHost(host: string): string {
  if (host.includes(":") && !host.startsWith("[")) return `[${host}]`;
  return host;
}

export function lanUrls(host: string, port: number): string[] {
  if (!["0.0.0.0", "::", "[::]"].includes(host)) {
    return [`http://${urlHost(host)}:${port}/`];
  }

  const urls = new Set<string>();
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      if (entry.address.startsWith("169.254.")) continue;
      urls.add(`http://${entry.address}:${port}/`);
    }
  }
  return [...urls];
}
