import { afterEach, describe, expect, it, vi } from "vitest";
import { hasDesktopDirectoryPicker, pickDesktopDirectory } from "../src/lib/desktop-directory.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("desktop directory picker bridge", () => {
  it("reports unavailable in a regular browser page", async () => {
    vi.stubGlobal("window", {});
    expect(hasDesktopDirectoryPicker()).toBe(false);
    expect(await pickDesktopDirectory("C:/accounts")).toBeNull();
  });

  it("requires the Electron bridge and a selectDirectory function", () => {
    vi.stubGlobal("window", {
      ddDesktop: { host: "electron", quitApp: vi.fn(), selectDirectory: "nope" },
    });
    expect(hasDesktopDirectoryPicker()).toBe(false);
  });

  it("passes defaultPath and returns the selected absolute path", async () => {
    const selectDirectory = vi.fn(async () => "C:/Users/Example/accounts");
    vi.stubGlobal("window", {
      ddDesktop: { host: "electron", quitApp: vi.fn(), selectDirectory },
    });
    expect(hasDesktopDirectoryPicker()).toBe(true);
    expect(await pickDesktopDirectory(" C:/Users/Example ")).toBe("C:/Users/Example/accounts");
    expect(selectDirectory).toHaveBeenCalledWith({ defaultPath: "C:/Users/Example" });
    expect(await pickDesktopDirectory()).toBe("C:/Users/Example/accounts");
    expect(selectDirectory).toHaveBeenLastCalledWith({});
  });

  it("returns null for cancellation and non-string results", async () => {
    const selectDirectory = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("  ")
      .mockResolvedValueOnce({ path: "C:/x" });
    vi.stubGlobal("window", {
      ddDesktop: { host: "electron", quitApp: vi.fn(), selectDirectory },
    });
    expect(await pickDesktopDirectory()).toBeNull();
    expect(await pickDesktopDirectory()).toBeNull();
    expect(await pickDesktopDirectory()).toBeNull();
  });
});
