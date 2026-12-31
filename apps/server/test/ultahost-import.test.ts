import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type ExistingImportAccount,
  publicImportFile,
  readImportDirectory,
} from "../src/import/account-directory.js";

let directory = "";

beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), "domain-dashboard-ultahost-import-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function write(name: string, content: string) {
  writeFileSync(path.join(directory, name), content, "utf8");
}

function existing(overrides: Partial<ExistingImportAccount> = {}): ExistingImportAccount {
  return {
    id: "u1",
    providerId: "ultahost",
    kind: "live",
    label: "demo",
    credentials: { apiKey: "sk_live_test_key", apiSecret: "" },
    profile: { loginName: "demo", email: null, name: null, externalId: null },
    ...overrides,
  };
}

describe("Ultahost CSV import", () => {
  it("parses account/password/api_key, ignores password and masks sensitive columns", () => {
    write("ultahost.csv", "account,password,api_key\ndemo,login-pass,sk_live_test_key\n");
    const files = readImportDirectory(directory, []);
    expect(files).toHaveLength(1);
    const file = files[0];
    if (!file) throw new Error("Missing Ultahost import file result.");
    expect(file.provider).toBe("ultahost");
    expect(file.error).toBeNull();
    const row = file.rows[0];
    expect(row?.action).toBe("create");
    expect(row?.credentialKind).toBe("token");
    expect(row?.credentials).toEqual({ apiKey: "sk_live_test_key", apiSecret: "" });
    expect(file.preview.columns).toEqual(["account", "password", "api_key"]);
    expect(file.preview.rows[0]).toEqual(["demo", "••••••", "••••••"]);
    expect(file.preview.maskedColumns).toEqual([1, 2]);

    const publicFile = publicImportFile(file);
    expect(JSON.stringify(publicFile)).not.toContain("login-pass");
    expect(JSON.stringify(publicFile)).not.toContain("sk_live_test_key");
  });

  it("marks missing api_key as missing with a readable reason", () => {
    write("ultahost.csv", "account,password,api_key\ndemo,login-pass,\n");
    const file = readImportDirectory(directory, [])[0];
    expect(file?.rows[0]?.action).toBe("missing");
    expect(file?.rows[0]?.message).toContain("api_key");
    expect(file?.rows[0]?.credentials).toBeNull();
  });

  it("recognizes provider column and alias file naming", () => {
    write("accounts.csv", "provider,account,api_key\nUltraHost,demo,sk_live_key\n");
    expect(readImportDirectory(directory, [])[0]?.provider).toBeNull();
    write("accounts.csv", "provider,account,api_key\nUltahost,demo,sk_live_key\n");
    const file = readImportDirectory(directory, [])[0];
    expect(file?.provider).toBe("ultahost");
    expect(file?.rows[0]?.credentials).toEqual({ apiKey: "sk_live_key", apiSecret: "" });
  });

  it("detects unchanged, credential change and label rename", () => {
    write("ultahost.csv", "account,password,api_key\ndemo,login-pass,sk_live_test_key\n");
    expect(readImportDirectory(directory, [existing()])[0]?.rows[0]?.action).toBe("unchanged");

    write("ultahost.csv", "account,password,api_key\ndemo,login-pass,sk_live_rotated\n");
    expect(readImportDirectory(directory, [existing()])[0]?.rows[0]?.action).toBe("update");

    write(
      "ultahost.csv",
      "account,label,password,api_key\ndemo,Ultahost Demo,login-pass,sk_live_test_key\n",
    );
    const renamed = readImportDirectory(directory, [existing()])[0]?.rows[0];
    expect(renamed?.action).toBe("update");
    expect(renamed?.existingAccountId).toBe("u1");
    expect(renamed?.renamedFrom).toBeNull();
    expect(renamed?.label).toBe("Ultahost Demo");
    expect(renamed?.message).toContain("显示名");
  });
});
