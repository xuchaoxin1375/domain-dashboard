import net from "node:net";
import os from "node:os";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import {
  assertHostBindable,
  checkHostBindable,
  hostBindingErrorMessage,
  listLocalIPv4Addresses,
  type NetworkInterfaceMap,
} from "../src/network/host-bind.js";
import { listenWithFallback } from "../src/startup.js";

const interfaces = {
  lo: [
    {
      address: "127.0.0.1",
      netmask: "255.0.0.0",
      family: "IPv4",
      mac: "00:00:00:00:00:00",
      internal: true,
      cidr: "127.0.0.1/8",
    },
  ],
  eth0: [
    {
      address: "192.168.1.23",
      netmask: "255.255.255.0",
      family: "IPv4",
      mac: "10:ff:e0:5b:b9:ad",
      internal: false,
      cidr: "192.168.1.23/24",
    },
    {
      address: "fe80::1234",
      netmask: "ffff:ffff:ffff:ffff::",
      family: "IPv6",
      mac: "10:ff:e0:5b:b9:ad",
      internal: false,
      cidr: "fe80::1234/64",
      scopeid: 3,
    },
  ],
} as unknown as NetworkInterfaceMap;

function unusedLocalAddress(): string {
  const assigned = new Set(
    Object.values(os.networkInterfaces())
      .flatMap((entries) => entries ?? [])
      .map((entry) => entry.address),
  );
  for (const candidate of ["198.51.100.10", "203.0.113.10", "192.0.2.10"]) {
    if (!assigned.has(candidate)) return candidate;
  }
  throw new Error("Unable to find an unassigned test address");
}

describe("host binding check", () => {
  it("allows wildcard, loopback, hostname and local interface addresses", () => {
    expect(checkHostBindable("0.0.0.0", interfaces).kind).toBe("wildcard");
    expect(checkHostBindable("::", interfaces).kind).toBe("wildcard");
    expect(checkHostBindable("[::]", interfaces).kind).toBe("wildcard");
    expect(checkHostBindable("127.0.0.1", interfaces).kind).toBe("loopback");
    expect(checkHostBindable("localhost", interfaces).kind).toBe("loopback");
    expect(checkHostBindable("panel.local", interfaces).kind).toBe("hostname");
    expect(checkHostBindable("192.168.1.23", interfaces).kind).toBe("local");
    expect(checkHostBindable("FE80::1234", interfaces).kind).toBe("local");
    expect(checkHostBindable("fe80::1234%3", interfaces).kind).toBe("local");
  });

  it("rejects a concrete IP that is not assigned to a local interface", () => {
    const result = checkHostBindable("192.168.1.22", interfaces);
    expect(result.ok).toBe(false);
    expect(result.kind).toBe("nonlocal");
    expect(result.localAddresses).toEqual(["192.168.1.23"]);
    expect(listLocalIPv4Addresses(interfaces)).toEqual(["192.168.1.23"]);
    const message = hostBindingErrorMessage("192.168.1.22", interfaces);
    expect(message).toContain("192.168.1.22");
    expect(message).toContain("192.168.1.23");
    expect(message).toContain("--lan");
    expect(() => assertHostBindable("192.168.1.22", interfaces)).toThrow(/不属于本机/);
    expect(() => assertHostBindable("192.168.1.23", interfaces)).not.toThrow();
  });

  it("excludes link-local addresses from the current IPv4 list", () => {
    const withLinkLocal = {
      ...interfaces,
      extra: [
        {
          address: "169.254.10.20",
          netmask: "255.255.0.0",
          family: "IPv4",
          mac: "00:00:00:00:00:01",
          internal: false,
          cidr: "169.254.10.20/16",
        },
      ],
    } as unknown as NetworkInterfaceMap;
    expect(listLocalIPv4Addresses(withLinkLocal)).toEqual(["192.168.1.23"]);
  });

  it("rejects a non-local fixed listener before listening", async () => {
    const app = Fastify();
    const host = unusedLocalAddress();
    expect(net.isIP(host)).not.toBe(0);
    try {
      await expect(
        listenWithFallback(app, { host, preferredPort: 0, auto: false }),
      ).rejects.toThrow(/不属于本机/);
      expect(app.server.listening).toBe(false);
    } finally {
      await app.close().catch(() => undefined);
    }
  });
});
