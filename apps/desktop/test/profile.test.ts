import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildServiceEnvironment, resolveProfilePaths } from "../src/profile.js";

describe("resolveProfilePaths", () => {
  it("uses LOCALAPPDATA and keeps all Electron profile paths under the shared root", () => {
    const paths = resolveProfilePaths(
      { LOCALAPPDATA: "C:/Users/Test/AppData/Local" },
      "win32",
      "C:/Users/Test",
    );
    const root = path.join("C:/Users/Test/AppData/Local", "domain-dashboard");
    expect(paths).toEqual({
      rootDir: root,
      dataDir: path.join(root, "data"),
      logDir: path.join(root, "logs"),
      envPath: path.join(root, ".env"),
      electronDir: path.join(root, "electron"),
    });
  });

  it("falls back to the default local data directory when LOCALAPPDATA is absent", () => {
    const windowsPaths = resolveProfilePaths({}, "win32", "C:/Users/Test");
    expect(windowsPaths.rootDir).toBe(
      path.join("C:/Users/Test", "AppData", "Local", "domain-dashboard"),
    );
  });
});

describe("buildServiceEnvironment", () => {
  it("loads profile .env without overriding ambient env and forces Electron host settings", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "dd-desktop-profile-"));
    try {
      const paths = resolveProfilePaths({ LOCALAPPDATA: directory }, "win32", directory);
      fs.mkdirSync(paths.rootDir, { recursive: true });
      fs.writeFileSync(
        paths.envPath,
        [
          "HOST=0.0.0.0",
          "PORT=9000",
          "DD_AUTH_MODE=password",
          "DD_APP_SHELL=webui",
          "DD_LIFECYCLE_CONTROL=managed",
          "DD_DATA_DIR=wrong",
          "ELECTRON_RUN_AS_NODE=1",
        ].join("\n"),
        "utf8",
      );
      const result = buildServiceEnvironment(paths, {
        PORT: "9100",
        PATH: "C:/Windows",
        ELECTRON_RUN_AS_NODE: "1",
      });
      expect(result.profileEnvLoaded).toBe(true);
      expect(result.env.HOST).toBe("0.0.0.0");
      expect(result.env.PORT).toBe("9100");
      expect(result.env.DD_AUTH_MODE).toBe("password");
      expect(result.env.DD_APP_SHELL).toBe("electron");
      expect(result.env.DD_LIFECYCLE_CONTROL).toBe("off");
      expect(result.env.DD_DATA_DIR).toBe(paths.dataDir);
      expect(result.env.PATH).toBe("C:/Windows");
      expect(result.env.ELECTRON_RUN_AS_NODE).toBeUndefined();
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it("works without a profile .env file", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "dd-desktop-profile-"));
    try {
      const paths = resolveProfilePaths({ LOCALAPPDATA: directory }, "win32", directory);
      const result = buildServiceEnvironment(paths, { PORT: "8765" });
      expect(result.profileEnvLoaded).toBe(false);
      expect(result.env.PORT).toBe("8765");
      expect(result.env.DD_DATA_DIR).toBe(paths.dataDir);
      expect(result.env.DD_APP_SHELL).toBe("electron");
      expect(result.env.DD_LIFECYCLE_CONTROL).toBe("off");
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
