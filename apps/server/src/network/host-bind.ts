import net from "node:net";
import os from "node:os";
import { isLoopbackHostname } from "./local.js";

export type NetworkInterfaceMap = ReturnType<typeof os.networkInterfaces>;

export type HostBindingKind = "wildcard" | "loopback" | "hostname" | "local" | "nonlocal";

export interface HostBindingCheck {
  ok: boolean;
  kind: HostBindingKind;
  localAddresses: string[];
}

function normalizeIp(value: string): string {
  const trimmed = value
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  const zoneIndex = trimmed.indexOf("%");
  return zoneIndex >= 0 ? trimmed.slice(0, zoneIndex) : trimmed;
}

function localInterfaceAddresses(interfaces: NetworkInterfaceMap): Set<string> {
  const addresses = new Set<string>();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      const address = normalizeIp(entry.address);
      if (!address) continue;
      addresses.add(address);
      if (address.startsWith("::ffff:")) addresses.add(address.slice(7));
    }
  }
  return addresses;
}

export function listLocalIPv4Addresses(
  interfaces: NetworkInterfaceMap = os.networkInterfaces(),
): string[] {
  const addresses = new Set<string>();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      if (entry.address.startsWith("169.254.")) continue;
      addresses.add(entry.address);
    }
  }
  return [...addresses].sort();
}

export function checkHostBindable(
  host: string,
  interfaces: NetworkInterfaceMap = os.networkInterfaces(),
): HostBindingCheck {
  const trimmed = host.trim();
  const normalized = normalizeIp(trimmed);
  const localAddresses = listLocalIPv4Addresses(interfaces);
  if (normalized === "0.0.0.0" || normalized === "::") {
    return { ok: true, kind: "wildcard", localAddresses };
  }
  if (isLoopbackHostname(trimmed)) {
    return { ok: true, kind: "loopback", localAddresses };
  }
  if (net.isIP(normalized) === 0) {
    return { ok: true, kind: "hostname", localAddresses };
  }
  const local = localInterfaceAddresses(interfaces);
  if (local.has(normalized)) {
    return { ok: true, kind: "local", localAddresses };
  }
  return { ok: false, kind: "nonlocal", localAddresses };
}

export function hostBindingErrorMessage(
  host: string,
  interfaces: NetworkInterfaceMap = os.networkInterfaces(),
): string {
  const { localAddresses } = checkHostBindable(host, interfaces);
  const current = localAddresses.length > 0 ? localAddresses.join("、") : "无";
  return `监听地址 ${host.trim()} 不属于本机任何网络接口（当前本机 IPv4: ${current}）。Windows 可能允许绑定非本机地址，但请求会发往局域网中持有该地址的设备；请改用 --lan 或 DD_LAN_ACCESS=1 绑定 0.0.0.0（IP 变更后仍可访问），或改用当前本机 IP。`;
}

export function assertHostBindable(
  host: string,
  interfaces: NetworkInterfaceMap = os.networkInterfaces(),
): void {
  const check = checkHostBindable(host, interfaces);
  if (!check.ok) {
    throw new Error(hostBindingErrorMessage(host, interfaces));
  }
}
