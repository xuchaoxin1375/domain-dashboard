import { describe, expect, it } from "vitest";
import { CliUsageError, parseServerArgs, SERVER_HELP } from "../src/cli.js";

describe("server CLI options", () => {
  it("defaults to no overrides", () => {
    expect(parseServerArgs([])).toEqual({ help: false, overrides: {} });
  });

  it("parses --lan, --no-lan, --host and --port including equals syntax", () => {
    expect(parseServerArgs(["--lan"])).toEqual({
      help: false,
      overrides: { lan: true },
    });
    expect(parseServerArgs(["--lan", "--host", "192.168.1.30", "--port", "9100"])).toEqual({
      help: false,
      overrides: { lan: true, host: "192.168.1.30", port: 9100 },
    });
    expect(parseServerArgs(["--no-lan", "--port=9000"])).toEqual({
      help: false,
      overrides: { noLan: true, port: 9000 },
    });
    expect(parseServerArgs(["--no-lan", "--host", "127.0.0.1"])).toEqual({
      help: false,
      overrides: { noLan: true, host: "127.0.0.1" },
    });
    expect(parseServerArgs(["--host=0.0.0.0", "--port=9000"])).toEqual({
      help: false,
      overrides: { host: "0.0.0.0", port: 9000 },
    });
  });

  it("prints help for -h and --help", () => {
    expect(parseServerArgs(["-h"]).help).toBe(true);
    expect(parseServerArgs(["--help"]).help).toBe(true);
    expect(SERVER_HELP).toMatch(/--lan/);
    expect(SERVER_HELP).toMatch(/--no-lan/);
    expect(SERVER_HELP).toMatch(/--host/);
    expect(SERVER_HELP).toMatch(/--port/);
    expect(SERVER_HELP).toMatch(/优先级/);
  });

  it("rejects unknown options, positionals and missing values", () => {
    expect(() => parseServerArgs(["--unknown"])).toThrow(CliUsageError);
    expect(() => parseServerArgs(["extra"])).toThrow(CliUsageError);
    expect(() => parseServerArgs(["--host"])).toThrow(CliUsageError);
    expect(() => parseServerArgs(["--port"])).toThrow(CliUsageError);
  });

  it("rejects invalid host and port values", () => {
    expect(() => parseServerArgs(["--host", "   "])).toThrow(/--host/);
    for (const value of ["0", "65536", "-1", "12.5", "abc", ""]) {
      expect(() => parseServerArgs(["--port", value])).toThrow(/--port/);
    }
  });

  it("rejects --lan with a loopback --host", () => {
    for (const host of ["127.0.0.1", "localhost", "::1", "[::1]"]) {
      expect(() => parseServerArgs(["--lan", "--host", host])).toThrow(/--lan/);
    }
    expect(parseServerArgs(["--lan", "--host", "0.0.0.0"]).overrides).toEqual({
      lan: true,
      host: "0.0.0.0",
    });
  });

  it("rejects --no-lan conflicts with --lan and non-loopback --host", () => {
    expect(() => parseServerArgs(["--lan", "--no-lan"])).toThrow(/互斥/);
    for (const host of ["0.0.0.0", "192.168.1.30", "::"]) {
      expect(() => parseServerArgs(["--no-lan", "--host", host])).toThrow(/--no-lan/);
    }
  });
});
