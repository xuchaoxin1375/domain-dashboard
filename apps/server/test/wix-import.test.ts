import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type ExistingImportAccount,
  publicImportFile,
  readImportDirectory,
} from "../src/import/account-directory.js";

const ACCOUNT_ID = "24db35a2-25b0-4445-80cb-df801c3a3540";
let directory = "";

beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), "domain-dashboard-wix-import-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function write(name: string, content: string) {
  writeFileSync(path.join(directory, name), content, "utf8");
}

function existing(overrides: Partial<ExistingImportAccount> = {}): ExistingImportAccount {
  return {
    id: "w1",
    providerId: "wix",
    kind: "live",
    label: "demo",
    credentials: { apiKey: "wix-key", apiSecret: "", accountId: ACCOUNT_ID },
    domainInventory: ["example.com", "shop.example.net"],
    profile: { loginName: "demo", email: null, name: null, externalId: ACCOUNT_ID },
    ...overrides,
  };
}

describe("Wix CSV import", () => {
  it("parses account_id and domains, ignores password and masks sensitive columns", () => {
    write(
      "wix.csv",
      "account,password,api_key,account_id,domains\n" +
        `demo,login-pass,wix-key,${ACCOUNT_ID},Example.COM; shop.example.net\n`,
    );
    const files = readImportDirectory(directory, []);
    expect(files).toHaveLength(1);
    const file = files[0];
    if (!file) throw new Error("Missing Wix import file result.");
    expect(file.provider).toBe("wix");
    expect(file?.error).toBeNull();
    const row = file?.rows[0];
    expect(row?.action).toBe("create");
    expect(row?.credentialKind).toBe("account-id-token");
    expect(row?.credentials).toEqual({
      apiKey: "wix-key",
      apiSecret: "",
      accountId: ACCOUNT_ID,
    });
    expect(row?.domainInventory).toEqual(["example.com", "shop.example.net"]);
    expect(file?.preview.columns).toEqual([
      "account",
      "password",
      "api_key",
      "account_id",
      "domains",
    ]);
    expect(file?.preview.rows[0]).toEqual([
      "demo",
      "••••••",
      "••••••",
      ACCOUNT_ID,
      "Example.COM; shop.example.net",
    ]);
    expect(file?.preview.maskedColumns).toEqual([1, 2]);

    const publicFile = publicImportFile(file);
    expect(JSON.stringify(publicFile)).not.toContain("login-pass");
    expect(JSON.stringify(publicFile)).not.toContain("wix-key");
    expect(publicFile.rows[0]).not.toHaveProperty("domainInventory");
  });

  it("imports wix.csv without requiring a domains column or value", () => {
    write("wix.csv", `account,api_key,account_id\nno-domains,wix-key,${ACCOUNT_ID}\n`);
    const file = readImportDirectory(directory, [])[0];
    expect(file?.error).toBeNull();
    expect(file?.rows[0]?.action).toBe("create");
    expect(file?.rows[0]?.domainInventory).toEqual([]);
    expect(file?.rows[0]?.credentials).toEqual({
      apiKey: "wix-key",
      apiSecret: "",
      accountId: ACCOUNT_ID,
    });
    expect(file?.preview.columns).toEqual(["account", "api_key", "account_id"]);
  });

  it("marks rows missing required Wix fields as missing with readable reasons", () => {
    write(
      "wix.csv",
      "account,api_key,account_id,domains\n" +
        "no-id,wix-key,,example.com\n" +
        "no-domain,wix-key," +
        `${ACCOUNT_ID},\n` +
        "bad-domain,wix-key," +
        `${ACCOUNT_ID},https://example.com\n`,
    );
    const file = readImportDirectory(directory, [])[0];
    expect(file?.rows.map((row) => row.action)).toEqual(["missing", "create", "missing"]);
    expect(file?.rows[0]?.message).toContain("account_id");
    expect(file?.rows[1]?.message).toBeNull();
    expect(file?.rows[1]?.domainInventory).toEqual([]);
    expect(file?.rows[2]?.message).toContain("无效域名");
    expect(file?.rows[0]?.credentials).toBeNull();
    expect(file?.rows[2]?.credentials).toBeNull();
  });

  it("detects credential, account id and inventory changes and label renames", () => {
    write(
      "wix.csv",
      "account,api_key,account_id,domains\n" +
        `demo,wix-key,${ACCOUNT_ID},example.com;shop.example.net\n`,
    );
    const unchanged = readImportDirectory(directory, [existing()])[0]?.rows[0];
    expect(unchanged?.action).toBe("unchanged");

    write(
      "wix.csv",
      `account,api_key,account_id,domains\ndemo,wix-key,${ACCOUNT_ID},example.com\n`,
    );
    const inventoryChanged = readImportDirectory(directory, [existing()])[0]?.rows[0];
    expect(inventoryChanged?.action).toBe("update");

    write(
      "wix.csv",
      "account,api_key,account_id,domains\n" +
        "demo,wix-key,11111111-2222-3333-4444-555555555555,example.com;shop.example.net\n",
    );
    const accountChanged = readImportDirectory(directory, [existing()])[0]?.rows[0];
    expect(accountChanged?.action).toBe("update");

    write(
      "wix.csv",
      `account,label,api_key,account_id,domains\ndemo,Demo Wix,wix-key,${ACCOUNT_ID},example.com;shop.example.net\n`,
    );
    const renamed = readImportDirectory(directory, [existing()])[0]?.rows[0];
    expect(renamed?.action).toBe("update");
    expect(renamed?.existingAccountId).toBe("w1");
    expect(renamed?.renamedFrom).toBeNull();
    expect(renamed?.label).toBe("Demo Wix");
    expect(renamed?.message).toContain("显示名");
  });
});
