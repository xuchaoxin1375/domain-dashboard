import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseCsv, readSpaceshipConfig } from "../src/import/spaceship-config.js";

const dir = mkdtempSync(path.join(tmpdir(), "domain-dashboard-import-"));

beforeAll(() => {
  writeFileSync(
    path.join(dir, "config.csv"),
    '\uFEFFaccount,api_key,api_secret,email\r\n"Account, One",key-1,secret-1,a@example.com\r\n,key-2,secret-2,\r\n',
    "utf8",
  );
  writeFileSync(path.join(dir, "invalid.csv"), "name,key\nexample,1\n", "utf8");
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("Spaceship config CSV", () => {
  it("parses quoted fields, BOM and CRLF", () => {
    const rows = parseCsv('\uFEFFa,"b,c","d""e"\r\n1,2,3\r\n');
    expect(rows).toEqual([
      ["a", "b,c", 'd"e'],
      ["1", "2", "3"],
    ]);
  });

  it("reads account rows and keeps secrets server-side", () => {
    const rows = readSpaceshipConfig(path.join(dir, "config.csv"));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      row: 1,
      label: "Account, One",
      apiKey: "key-1",
      apiSecret: "secret-1",
    });
    expect(rows[1]?.label).toBe("Spaceship 账号 2");
  });

  it("rejects missing credential columns", () => {
    expect(() => readSpaceshipConfig(path.join(dir, "invalid.csv"))).toThrow(
      "account、api_key 或 api_secret",
    );
  });
});
