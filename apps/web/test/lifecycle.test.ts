import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveLifecycleCapabilities } from "../src/lib/lifecycle.js";

const browserRuntime = {
  host: "browser" as const,
  actions: { stopService: false, restartService: false },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveLifecycleCapabilities", () => {
  it("falls back to browser runtime capabilities without a desktop bridge", () => {
    vi.stubGlobal("window", {});
    expect(resolveLifecycleCapabilities(browserRuntime)).toEqual({
      host: "browser",
      actions: { quitApp: false, stopService: false, restartService: false },
      bridge: null,
    });
  });

  it("uses the Electron bridge and hides stopService when it is not exposed", () => {
    const bridge = {
      host: "electron" as const,
      quitApp: vi.fn(),
      restartService: vi.fn(),
    };
    vi.stubGlobal("window", { ddDesktop: bridge });
    const resolved = resolveLifecycleCapabilities(browserRuntime);
    expect(resolved.host).toBe("electron");
    expect(resolved.bridge).toBe(bridge);
    expect(resolved.actions).toEqual({
      quitApp: true,
      stopService: false,
      restartService: true,
    });
  });

  it("keeps server HTTP actions only when no desktop bridge is present", () => {
    vi.stubGlobal("window", {});
    const managedRuntime = {
      host: "webui" as const,
      actions: { stopService: true, restartService: true },
    };
    expect(resolveLifecycleCapabilities(managedRuntime).actions).toEqual({
      quitApp: false,
      stopService: true,
      restartService: true,
    });
    const bridge = { host: "electron" as const, quitApp: vi.fn() };
    vi.stubGlobal("window", { ddDesktop: bridge });
    expect(resolveLifecycleCapabilities(managedRuntime).actions).toEqual({
      quitApp: true,
      stopService: true,
      restartService: true,
    });
  });

  it("rejects malformed desktop bridges", () => {
    vi.stubGlobal("window", { ddDesktop: { host: "electron" } });
    expect(resolveLifecycleCapabilities(browserRuntime).bridge).toBeNull();
    vi.stubGlobal("window", {
      ddDesktop: { host: "webui", quitApp: vi.fn() },
    });
    expect(resolveLifecycleCapabilities(browserRuntime).bridge).toBeNull();
    vi.stubGlobal("window", {
      ddDesktop: { host: "electron", quitApp: vi.fn(), restartService: "no" },
    });
    expect(resolveLifecycleCapabilities(browserRuntime).bridge).toBeNull();
  });
});
