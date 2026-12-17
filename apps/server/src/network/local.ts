export function isLoopbackAddress(ip: string): boolean {
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

const LOOPBACK_HOSTNAMES = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function normalizeAddress(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  if (!trimmed) return null;
  return trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
}

function parseHostHeader(header: string | undefined): string | null {
  if (typeof header !== "string") return null;
  const trimmed = header.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(`http://${trimmed}`);
    if (
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) {
      return null;
    }
    return parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return null;
  }
}

export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname.trim().toLowerCase());
}

export function isLoopbackHostHeader(header: string | undefined): boolean {
  const hostname = parseHostHeader(header);
  return hostname !== null && isLoopbackHostname(hostname);
}

export interface LocalRequestInfo {
  remoteAddress?: string;
  localAddress?: string;
  hostHeader?: string;
}

// Ops control requests must originate from this machine. A loopback client and a
// client connecting to the host's own fixed LAN address are both local; a remote
// LAN client has a different remote address than the socket's local address.
export function isSameHostRequest(info: LocalRequestInfo): boolean {
  const remote = normalizeAddress(info.remoteAddress);
  const local = normalizeAddress(info.localAddress);
  const hostname = parseHostHeader(info.hostHeader);
  if (!remote || !hostname) return false;
  const hostAddress = normalizeAddress(hostname);
  const remoteIsLoopback = isLoopbackAddress(remote);
  const localIsLoopback = local !== null && isLoopbackAddress(local);
  const sameHost = remoteIsLoopback
    ? local === null || localIsLoopback || local === remote
    : local !== null && remote === local;
  if (!sameHost) return false;
  if (isLoopbackHostname(hostname)) return true;
  if (local === null) return false;
  return hostAddress === local;
}
