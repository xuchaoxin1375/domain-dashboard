import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { accountCreateSchema } from "@domain-dashboard/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AccountImportError,
  type ExistingImportAccount,
  type ParsedImportFile,
  type ParsedImportRow,
  publicImportFile,
  readImportDirectory,
  readImportRow,
} from "../src/import/account-directory.js";

let directory: string;

function fileAt(files: ParsedImportFile[], index = 0): ParsedImportFile {
  const file = files[index];
  if (!file) throw new Error(`missing import file at index ${index}`);
  return file;
}

function rowAt(file: ParsedImportFile, index = 0): ParsedImportRow {
  const row = file.rows[index];
  if (!row) throw new Error(`missing import row at index ${index}`);
  return row;
}

function firstRow(files: ParsedImportFile[]): ParsedImportRow {
  return rowAt(fileAt(files));
}

function existing(overrides: Partial<ExistingImportAccount> = {}): ExistingImportAccount {
  return {
    id: "account-1",
    providerId: "openprovider",
    kind: "live",
    label: "OpenProvider",
    mode: "read_only",
    ...overrides,
  };
}

function write(name: string, content: string) {
  writeFileSync(path.join(directory, name), content, "utf8");
}

beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "domain-dashboard-import-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe("account directory import", () => {
  it("parses OpenProvider username/password and updates the single existing account", () => {
    write(
      "openprovider.csv",
      "account,password,endpoint\nuser@example.com,pass-word,api.openprovider.eu/v1/auth/login\n",
    );
    const files = readImportDirectory(directory, [existing()]);
    expect(files).toHaveLength(1);
    const file = fileAt(files);
    expect(file.provider).toBe("openprovider");
    expect(file.error).toBeNull();
    const row = rowAt(file);
    expect(row.label).toBe("OpenProvider");
    expect(row.action).toBe("update");
    expect(row.credentialKind).toBe("username-password");
    expect(row.credentials).toEqual({
      apiKey: "user@example.com",
      apiSecret: "pass-word",
      endpoint: "https://api.openprovider.eu/v1",
    });
    expect(publicImportFile(file).rows[0]).not.toHaveProperty("credentials");
  });

  it("handles the hostiginer.csv typo and api_token column", () => {
    write(
      "hostiginer.csv",
      "account,password,api_token\nuser@example.com,account-pass,token-123\n",
    );
    const files = readImportDirectory(directory, [
      existing({
        id: "hostinger-1",
        providerId: "hostinger",
        label: "Chenzhan1111",
      }),
    ]);
    const file = fileAt(files);
    const row = rowAt(file);
    expect(file.provider).toBe("hostinger");
    expect(row.label).toBe("Chenzhan1111");
    expect(row.action).toBe("update");
    expect(row.credentialKind).toBe("token");
    expect(row.credentials).toEqual({ apiKey: "token-123", apiSecret: "" });
  });

  it("maps Spaceship account/api_key/api_secret and ignores extra columns", () => {
    write(
      "spaceship.csv",
      "account,api_key,api_secret,email,email_password,password\nA,key-a,secret-a,a@example.com,mail-pass,login-pass\nB,key-b,secret-b,b@example.com,mail-pass,login-pass\n",
    );
    const files = readImportDirectory(directory, [
      existing({ id: "s1", providerId: "spaceship", label: "A" }),
      existing({ id: "s2", providerId: "spaceship", label: "B" }),
    ]);
    const file = fileAt(files);
    const rows = file.rows;
    expect(file.provider).toBe("spaceship");
    expect(rows.map((row) => row.label)).toEqual(["A", "B"]);
    expect(rows.map((row) => row.action)).toEqual(["update", "update"]);
    expect(rowAt(file).credentials).toEqual({ apiKey: "key-a", apiSecret: "secret-a" });
    const publicFile = publicImportFile(file);
    expect(publicFile.preview.columns).toEqual([
      "account",
      "api_key",
      "api_secret",
      "email",
      "email_password",
      "password",
    ]);
    expect(publicFile.preview.maskedColumns).toEqual([1, 2, 4, 5]);
    expect(publicFile.preview.rows[0]).toEqual([
      "A",
      "••••••",
      "••••••",
      "a@example.com",
      "••••••",
      "••••••",
    ]);
    expect(JSON.stringify(publicFile)).not.toContain("secret-a");
    expect(JSON.stringify(publicFile)).not.toContain("key-a");
  });

  it("creates multiple accounts when explicit labels are provided and no account exists", () => {
    write("openprovider.csv", "label,account,password\nNew One,user1,pass1\nNew Two,user2,pass2\n");
    const files = readImportDirectory(directory, []);
    expect(fileAt(files).rows.map((row) => [row.label, row.action, row.mode])).toEqual([
      ["New One", "create", "read_write"],
      ["New Two", "create", "read_write"],
    ]);
  });

  it("marks provider conflicts, mock conflicts and duplicate labels", () => {
    write("openprovider.csv", "label,account,password\nOpenProvider,user,pass\n");
    const providerConflict = firstRow(
      readImportDirectory(directory, [existing({ providerId: "spaceship" })]),
    );
    expect(providerConflict.action).toBe("conflict");
    expect(providerConflict.message).toContain("同名账号属于");

    const mockConflict = firstRow(readImportDirectory(directory, [existing({ kind: "mock" })]));
    expect(mockConflict.action).toBe("conflict");
    expect(mockConflict.message).toContain("Mock");

    write("openprovider.csv", "label,account,password\nDup,user1,pass1\nDup,user2,pass2\n");
    const duplicateFile = fileAt(readImportDirectory(directory, []));
    expect(rowAt(duplicateFile, 0).action).toBe("create");
    expect(rowAt(duplicateFile, 1).action).toBe("conflict");
    expect(rowAt(duplicateFile, 1).message).toContain("标签重复");
  });

  it("marks missing credentials and invalid endpoints", () => {
    write("openprovider.csv", "account,password\nuser@example.com,\n");
    const missing = firstRow(readImportDirectory(directory, []));
    expect(missing.action).toBe("missing");
    expect(missing.hasCredentials).toBe(false);

    write(
      "openprovider.csv",
      "account,password,endpoint\nuser@example.com,pass,evil.example.com\n",
    );
    const invalidEndpoint = firstRow(readImportDirectory(directory, []));
    expect(invalidEndpoint.action).toBe("missing");
    expect(invalidEndpoint.message).toContain("不受支持");
  });

  it("supports OpenProvider token mode and honors explicit read_write", () => {
    write(
      "openprovider.csv",
      "provider,label,account,api_token,mode\nopenprovider,OP,user@example.com,token-abc,read_write\n",
    );
    const row = firstRow(readImportDirectory(directory, []));
    expect(row.credentialKind).toBe("token");
    expect(row.credentials).toEqual({
      apiKey: "token-abc",
      apiSecret: "",
      endpoint: "https://api.openprovider.eu/v1",
    });
    expect(row.mode).toBe("read_write");
    expect(row.message).toBeNull();
  });

  it("keeps an existing account mode when the CSV does not specify one", () => {
    write("spaceship.csv", "account,api_key,api_secret\nExisting,key,secret\n");
    const row = firstRow(
      readImportDirectory(directory, [
        existing({ providerId: "spaceship", label: "Existing", mode: "read_only" }),
      ]),
    );
    expect(row.action).toBe("update");
    expect(row.mode).toBe("read_only");
  });

  it("reports unknown provider files and rejects path traversal", () => {
    write("unknown.csv", "account,password\nuser,pass\n");
    const file = fileAt(readImportDirectory(directory, []));
    expect(file.error).toContain("无法识别注册商");
    expect(file.rows).toHaveLength(0);

    expect(() => readImportRow(directory, [], "../openprovider.csv", "hash", 1)).toThrow(
      AccountImportError,
    );
  });

  it("detects a changed file between listing and applying", () => {
    write("openprovider.csv", "account,password\nuser,pass\n");
    const row = firstRow(readImportDirectory(directory, []));
    write("openprovider.csv", "account,password\nother,pass\n");
    expect(() => readImportRow(directory, [], "openprovider.csv", row.fileHash, 1)).toThrow(
      /已变化/,
    );
  });

  it("re-reads the latest CSV content on every directory read", () => {
    write("spaceship.csv", "account,api_key,api_secret\nOld,key-old,secret-old\n");
    const before = firstRow(readImportDirectory(directory, []));
    expect(before.label).toBe("Old");
    expect(before.credentials).toEqual({ apiKey: "key-old", apiSecret: "secret-old" });

    write(
      "spaceship.csv",
      "account,api_key,api_secret\nNew A,key-a,secret-a\nNew B,key-b,secret-b\n",
    );
    const afterFile = fileAt(readImportDirectory(directory, []));
    expect(afterFile.rows.map((row) => row.label)).toEqual(["New A", "New B"]);
    expect(rowAt(afterFile, 1).credentials).toEqual({ apiKey: "key-b", apiSecret: "secret-b" });
    expect(rowAt(afterFile, 0).fileHash).not.toBe(before.fileHash);
  });

  it("defaults new accounts to read_write", () => {
    const parsed = accountCreateSchema.parse({ provider: "spaceship", label: "Default" });
    expect(parsed.mode).toBe("read_write");
    expect(accountCreateSchema.parse({ provider: "spaceship", label: "Read only" }).mode).toBe(
      "read_write",
    );
    expect(
      accountCreateSchema.parse({ provider: "spaceship", label: "Locked", mode: "read_only" }).mode,
    ).toBe("read_only");
  });
});
