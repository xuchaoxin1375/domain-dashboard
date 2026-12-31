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
  directory = mkdtempSync(path.join(os.tmpdir(), "domain-dashboard-dynadot-import-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function write(name: string, content: string) {
  writeFileSync(path.join(directory, name), content, "utf8");
}

function existing(overrides: Partial<ExistingImportAccount> = {}): ExistingImportAccount {
  return {
    id: "d1",
    providerId: "dynadot",
    kind: "live",
    label: "demo",
    credentials: { apiKey: "dd_key_sentinel", apiSecret: "dd_secret_sentinel" },
    profile: { loginName: "demo", email: null, name: null, externalId: null },
    ...overrides,
  };
}

describe("Dynadot CSV import", () => {
  it("parses account/api_key/api_secret and masks both credentials", () => {
    write("dynadot.csv", "account,api_key,api_secret\ndemo,dd_key_sentinel,dd_secret_sentinel\n");
    const files = readImportDirectory(directory, []);
    expect(files).toHaveLength(1);
    const file = files[0];
    if (!file) throw new Error("Missing Dynadot import file result.");
    expect(file.provider).toBe("dynadot");
    expect(file.error).toBeNull();
    const row = file.rows[0];
    expect(row?.action).toBe("create");
    expect(row?.credentialKind).toBe("key-secret");
    expect(row?.credentials).toEqual({
      apiKey: "dd_key_sentinel",
      apiSecret: "dd_secret_sentinel",
    });
    expect(file.preview.columns).toEqual(["account", "api_key", "api_secret"]);
    expect(file.preview.rows[0]).toEqual(["demo", "••••••", "••••••"]);
    expect(file.preview.maskedColumns).toEqual([1, 2]);

    const publicFile = publicImportFile(file);
    expect(JSON.stringify(publicFile)).not.toContain("dd_key_sentinel");
    expect(JSON.stringify(publicFile)).not.toContain("dd_secret_sentinel");
  });

  it("marks missing api_key or api_secret as missing with a readable reason", () => {
    write("dynadot.csv", "account,api_key,api_secret\ndemo,dd_key_sentinel,\n");
    const file = readImportDirectory(directory, [])[0];
    expect(file?.rows[0]?.action).toBe("missing");
    expect(file?.rows[0]?.message).toContain("缺少 api_key 或 api_secret");
    expect(file?.rows[0]?.credentials).toBeNull();

    write("dynadot.csv", "account,api_key,api_secret\ndemo,,dd_secret_sentinel\n");
    const second = readImportDirectory(directory, [])[0];
    expect(second?.rows[0]?.action).toBe("missing");
    expect(second?.rows[0]?.message).toContain("缺少 api_key 或 api_secret");
  });

  it("recognizes provider column and credential aliases", () => {
    write(
      "accounts.csv",
      "provider,account,apikey,secret\nDynadot,demo,dd_key_sentinel,dd_secret_sentinel\n",
    );
    const file = readImportDirectory(directory, [])[0];
    expect(file?.provider).toBe("dynadot");
    expect(file?.error).toBeNull();
    expect(file?.rows[0]?.credentials).toEqual({
      apiKey: "dd_key_sentinel",
      apiSecret: "dd_secret_sentinel",
    });
  });

  it("detects unchanged, credential change and label rename", () => {
    write("dynadot.csv", "account,api_key,api_secret\ndemo,dd_key_sentinel,dd_secret_sentinel\n");
    expect(readImportDirectory(directory, [existing()])[0]?.rows[0]?.action).toBe("unchanged");

    write("dynadot.csv", "account,api_key,api_secret\ndemo,dd_key_rotated,dd_secret_sentinel\n");
    expect(readImportDirectory(directory, [existing()])[0]?.rows[0]?.action).toBe("update");

    write(
      "dynadot.csv",
      "account,label,api_key,api_secret\ndemo,Dynadot Demo,dd_key_sentinel,dd_secret_sentinel\n",
    );
    const renamed = readImportDirectory(directory, [existing()])[0]?.rows[0];
    expect(renamed?.action).toBe("update");
    expect(renamed?.existingAccountId).toBe("d1");
    expect(renamed?.renamedFrom).toBeNull();
    expect(renamed?.label).toBe("Dynadot Demo");
    expect(renamed?.message).toContain("显示名");
  });
});
