import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AccountImportError,
  buildColumns,
  directoryFingerprint,
  type ExistingImportAccount,
  findRemovedAccounts,
  freshImportPreview,
  type ParsedImportFile,
  type ParsedImportRow,
  parseProfileFields,
  publicImportFile,
  type RemovableAccountRow,
  readImportDirectory,
  readImportRow,
  removeAccountConfigRow,
} from "../src/import/account-directory.js";
import {
  appendCsvDataRow,
  parseCsv,
  replaceCsvDataRow,
  serializeCsvRecord,
} from "../src/import/csv.js";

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
    profile: { loginName: "user@example.com", email: null, name: null, externalId: null },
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

  it("maps the hostiginer.csv typo and api_token column", () => {
    write(
      "hostiginer.csv",
      "account,password,api_token\nuser@example.com,account-pass,token-123\n",
    );
    const files = readImportDirectory(directory, [
      existing({
        id: "hostinger-1",
        providerId: "hostinger",
        label: "Chenzhan1111",
        profile: { loginName: "user@example.com", email: null, name: null, externalId: null },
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

  it("maps namesilo.csv api_key only and ignores login password", () => {
    write("namesilo.csv", "account,password,api_key\nnamesilo-user,login-secret,api-key-123\n");
    const files = readImportDirectory(directory, []);
    const file = fileAt(files);
    const row = rowAt(file);
    expect(file.provider).toBe("namesilo");
    expect(file.error).toBeNull();
    expect(row.label).toBe("namesilo-user");
    expect(row.action).toBe("create");
    expect(row.credentialKind).toBe("token");
    expect(row.credentials).toEqual({ apiKey: "api-key-123", apiSecret: "" });
    const publicFile = publicImportFile(file);
    expect(publicFile.preview.maskedColumns).toEqual([1, 2]);
    const serialized = JSON.stringify(publicFile);
    expect(serialized).not.toContain("api-key-123");
    expect(serialized).not.toContain("login-secret");
  });

  it("maps Spaceship account/api_key/api_secret and ignores extra columns", () => {
    write(
      "spaceship.csv",
      "account,api_key,api_secret,email,email_password,password\nA,key-a,secret-a,a@example.com,mail-pass,login-pass\nB,key-b,secret-b,b@example.com,mail-pass,login-pass\n",
    );
    const files = readImportDirectory(directory, [
      existing({
        id: "s1",
        providerId: "spaceship",
        label: "A",
        profile: { loginName: "A", email: null, name: null, externalId: null },
      }),
      existing({
        id: "s2",
        providerId: "spaceship",
        label: "B",
        profile: { loginName: "B", email: null, name: null, externalId: null },
      }),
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
    expect(fileAt(files).rows.map((row) => [row.label, row.action])).toEqual([
      ["New One", "create"],
      ["New Two", "create"],
    ]);
  });

  it("allows the same label across providers but blocks mock and same-provider duplicates", () => {
    write("openprovider.csv", "account,password\nuser@example.com,pass\n");
    const crossProvider = firstRow(
      readImportDirectory(directory, [
        existing({ id: "wix-1", providerId: "wix", label: "user@example.com" }),
      ]),
    );
    expect(crossProvider.label).toBe("user@example.com");
    expect(crossProvider.action).toBe("create");
    expect(crossProvider.existingAccountId).toBeNull();

    const mockConflict = firstRow(
      readImportDirectory(directory, [existing({ kind: "mock", label: "user@example.com" })]),
    );
    expect(mockConflict.action).toBe("conflict");
    expect(mockConflict.message).toContain("Mock");

    write("openprovider.csv", "label,account,password\nDup,user1,pass1\nDup2,user1,pass2\n");
    const duplicateFile = fileAt(readImportDirectory(directory, []));
    expect(rowAt(duplicateFile, 0).action).toBe("create");
    expect(rowAt(duplicateFile, 1).action).toBe("conflict");
    expect(rowAt(duplicateFile, 1).message).toContain("账号重复");

    write("openprovider.csv", "label,account,password\nDup,user1,pass1\nOther,user2,pass2\n");
    const sameLabel = fileAt(readImportDirectory(directory, []));
    expect(sameLabel.rows.map((row) => row.action)).toEqual(["create", "create"]);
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
    expect(row.message).toBeNull();
  });

  it("marks matching credentials and label as unchanged instead of update", () => {
    write("spaceship.csv", "label,account,api_key,api_secret\nAlpha,a,key-a,secret-a\n");
    const alpha = existing({
      id: "s1",
      providerId: "spaceship",
      label: "Alpha",
      credentials: { apiKey: "key-a", apiSecret: "secret-a" },
      profile: { loginName: "a", email: null, name: null, externalId: null },
    });
    const unchanged = rowAt(fileAt(readImportDirectory(directory, [alpha])));
    expect(unchanged.action).toBe("unchanged");
    expect(unchanged.existingAccountId).toBe("s1");
    expect(unchanged.message).toContain("无需导入");

    write(
      "spaceship.csv",
      "label,account,api_key,api_secret,mode\nAlpha,a,key-a,secret-a,read_only\n",
    );
    const modeIgnored = rowAt(fileAt(readImportDirectory(directory, [alpha])));
    expect(modeIgnored.action).toBe("unchanged");

    const credentialChanged = rowAt(
      fileAt(
        readImportDirectory(directory, [
          {
            ...alpha,
            credentials: { apiKey: "key-a", apiSecret: "secret-old" },
          },
        ]),
      ),
    );
    expect(credentialChanged.action).toBe("update");
  });

  it("updates the display label when provider and account identity match", () => {
    write("spaceship.csv", "label,account,api_key,api_secret\nAlpine,a,key-a,secret-a\n");
    const file = fileAt(
      readImportDirectory(directory, [
        existing({
          id: "s1",
          providerId: "spaceship",
          label: "Alpha",
          credentials: { apiKey: "key-a", apiSecret: "secret-a" },
          profile: { loginName: "a", email: null, name: null, externalId: null },
        }),
      ]),
    );
    const row = rowAt(file);
    expect(row.action).toBe("update");
    expect(row.existingAccountId).toBe("s1");
    expect(row.renamedFrom).toBeNull();
    expect(row.label).toBe("Alpine");
    expect(row.message).toContain("显示名");
    expect(publicImportFile(file).rows[0]?.renamedFrom).toBeNull();
  });

  it("matches by normalized account, treats account changes as new and flags duplicate live accounts", () => {
    const alpha = existing({
      id: "s1",
      providerId: "spaceship",
      label: "Alpha",
      credentials: { apiKey: "key-a", apiSecret: "secret-a" },
      profile: { loginName: "a", email: null, name: null, externalId: null },
    });
    write("spaceship.csv", "label,account,api_key,api_secret\nAlpine, A ,key-z,secret-z\n");
    const changed = rowAt(fileAt(readImportDirectory(directory, [alpha])));
    expect(changed.action).toBe("update");
    expect(changed.existingAccountId).toBe("s1");
    expect(changed.renamedFrom).toBeNull();

    write("spaceship.csv", "label,account,api_key,api_secret\nAlpha,b,key-a,secret-a\n");
    const accountChanged = rowAt(fileAt(readImportDirectory(directory, [alpha])));
    expect(accountChanged.action).toBe("create");
    expect(accountChanged.existingAccountId).toBeNull();
    expect(accountChanged.renamedFrom).toBeNull();

    write("spaceship.csv", "label,account,api_key,api_secret\nAlpha,a,key-a,secret-a\n");
    const duplicateAccounts = [
      alpha,
      existing({
        id: "s2",
        providerId: "spaceship",
        label: "Beta",
        credentials: { apiKey: "key-b", apiSecret: "secret-b" },
        profile: { loginName: "a", email: null, name: null, externalId: null },
      }),
    ];
    const ambiguousAccounts = rowAt(fileAt(readImportDirectory(directory, duplicateAccounts)));
    expect(ambiguousAccounts.action).toBe("conflict");
    expect(ambiguousAccounts.message).toContain("多个同注册商同账号");
  });

  it("computes fresh import preview and a stable directory fingerprint", () => {
    write(
      "spaceship.csv",
      "label,account,api_key,api_secret\nAlpha,a,key-a,secret-a\nBroken,b,,\n",
    );
    const files = readImportDirectory(directory, []);
    const preview = freshImportPreview(files);
    expect(preview).toEqual({ importableCount: 1, skippedCount: 1, blockedReason: null });
    const fingerprint = directoryFingerprint(files);
    expect(fingerprint).toMatch(/^[a-f0-9]{16}$/);

    write(
      "spaceship.csv",
      "label,account,api_key,api_secret\nAlpha,a,key-a,secret-a\nBroken,b,,\nGamma,c,key-c,secret-c\n",
    );
    const changed = directoryFingerprint(readImportDirectory(directory, []));
    expect(changed).not.toBe(fingerprint);

    write("unknown.csv", "account,password\nuser,pass\n");
    const broken = freshImportPreview(readImportDirectory(directory, []));
    expect(broken.importableCount).toBe(0);
    expect(broken.blockedReason).toContain("unknown.csv");
  });

  it("ignores CSV mode columns and treats rows as writable", () => {
    write("spaceship.csv", "account,api_key,api_secret,mode\nExisting,key,secret,read_only\n");
    const row = firstRow(
      readImportDirectory(directory, [
        existing({
          providerId: "spaceship",
          label: "Existing",
          credentials: { apiKey: "key", apiSecret: "secret" },
          profile: { loginName: "Existing", email: null, name: null, externalId: null },
        }),
      ]),
    );
    expect(row.action).toBe("unchanged");
  });

  it("parses whitelisted profile columns, trims, truncates and reports only profile changes", () => {
    write(
      "spaceship.csv",
      "label,account,email,email_password,name,account_id,password,address,phone,api_key,api_secret\n" +
        "Alpha,  login-user  , owner@example.com ,mail-secret, Example Studio , ext-001 ,login-secret,1 Road,12345,key-a,secret-a\n",
    );
    const files = readImportDirectory(directory, [
      existing({
        id: "s1",
        providerId: "spaceship",
        label: "Alpha",
        credentials: { apiKey: "key-a", apiSecret: "secret-a" },
        profile: { loginName: "login-user", email: null, name: null, externalId: null },
      }),
    ]);
    const file = fileAt(files);
    const row = rowAt(file);
    expect(row.profile).toEqual({
      loginName: "login-user",
      email: "owner@example.com",
      name: "Example Studio",
      externalId: "ext-001",
    });
    expect(row.profileOnly).toBe(true);
    expect(row.action).toBe("update");
    expect(row.message).toContain("仅账号资料变化");
    const publicFile = publicImportFile(file);
    expect(publicFile.rows[0]).not.toHaveProperty("profile");
    expect(publicFile.rows[0]).not.toHaveProperty("profileOnly");
    const serialized = JSON.stringify(publicFile);
    expect(serialized).not.toContain("mail-secret");
    expect(serialized).not.toContain("login-secret");
    expect(serialized).not.toContain("key-a");
    expect(serialized).not.toContain("secret-a");
    expect(file.preview.columns).toEqual([
      "label",
      "account",
      "email",
      "email_password",
      "name",
      "account_id",
      "password",
      "address",
      "phone",
      "api_key",
      "api_secret",
    ]);
    expect(file.preview.maskedColumns).toEqual([3, 6, 9, 10]);

    expect(
      parseProfileFields(
        [" login@example.com ", "mail-secret", "  Display Name  ", "  ", "  x  "],
        buildColumns(["email", "email_password", "name", "account_id", "max_value"]),
      ),
    ).toEqual({
      loginName: "login@example.com",
      email: "login@example.com",
      name: "Display Name",
      externalId: null,
    });
    expect(
      parseProfileFields(
        ["login-name", "mail-secret", "fallback@example.com", "", "ext-2", "ignored"],
        buildColumns(["username", "email_password", "email", "name", "account_id", "max_value"]),
      ),
    ).toEqual({
      loginName: "login-name",
      email: "fallback@example.com",
      name: null,
      externalId: "ext-2",
    });
    expect(parseProfileFields(["secret"], buildColumns(["password"]))).toEqual({});

    const longValue = `${"a".repeat(320)}tail`;
    write(
      "spaceship.csv",
      `account,name,api_key,api_secret\n${longValue},${longValue},key,secret\n`,
    );
    const truncated = firstRow(readImportDirectory(directory, [])).profile;
    expect(truncated.loginName).toHaveLength(320);
    expect(truncated.name).toHaveLength(320);
    expect(truncated).not.toHaveProperty("email");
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

  it("serializes, replaces and appends CSV rows while preserving surrounding format", () => {
    expect(serializeCsvRecord(["a", "b,c", 'say "hi"', "line\nbreak"])).toBe(
      'a,"b,c","say ""hi""","line\nbreak"',
    );
    const original = "\uFEFFaccount,password,api_key\r\nold,pass,key\r\nkeep,pass2,key2\r\n";
    const replaced = replaceCsvDataRow(original, 1, ["new", "p,2", "key-new"]);
    expect(replaced).toBe(
      '\uFEFFaccount,password,api_key\r\nnew,"p,2",key-new\r\nkeep,pass2,key2\r\n',
    );
    const appended = appendCsvDataRow(original, ["extra", "", "key3"]);
    expect(appended.endsWith("\r\nextra,,key3\r\n")).toBe(true);
    expect(parseCsv(appended)).toHaveLength(4);
    const noTrailing = "account,api_key\nold,key";
    expect(appendCsvDataRow(noTrailing, ["next", "key2"])).toBe(
      "account,api_key\nold,key\nnext,key2",
    );
  });

  it("treats a recognizable header-only CSV as a zero-account file", () => {
    write("spaceship.csv", "account,api_key,api_secret\n");
    const files = readImportDirectory(directory, []);
    const file = fileAt(files);
    expect(file.provider).toBe("spaceship");
    expect(file.error).toBeNull();
    expect(file.rows).toEqual([]);
    expect(file.preview.columns).toEqual(["account", "api_key", "api_secret"]);

    const accounts: RemovableAccountRow[] = [
      {
        id: "gone",
        providerId: "spaceship",
        kind: "live",
        label: "Gone",
        status: "unknown",
        accountBlocked: false,
        lastListSyncAt: null,
        domainCount: 3,
      },
      {
        id: "manual",
        providerId: "spaceship",
        kind: "live",
        label: "Manual",
        status: "connected",
        accountBlocked: false,
        lastListSyncAt: null,
        domainCount: 2,
      },
      {
        id: "mock",
        providerId: "spaceship",
        kind: "mock",
        label: "Mock",
        status: "connected",
        accountBlocked: false,
        lastListSyncAt: null,
        domainCount: 60,
      },
    ];
    const result = findRemovedAccounts(files, accounts);
    expect(result.removalBlockedReason).toBeNull();
    expect(result.removedAccounts).toEqual([
      {
        accountId: "gone",
        provider: "spaceship",
        label: "Gone",
        status: "unknown",
        accountBlocked: false,
        domainCount: 3,
        lastListSyncAt: null,
      },
      {
        accountId: "manual",
        provider: "spaceship",
        label: "Manual",
        status: "connected",
        accountBlocked: false,
        domainCount: 2,
        lastListSyncAt: null,
      },
    ]);
  });

  it("suppresses removed-account inference for empty directories or broken files", () => {
    const accounts: RemovableAccountRow[] = [
      {
        id: "a1",
        providerId: "spaceship",
        kind: "live",
        label: "A",
        status: "connected",
        accountBlocked: false,
        lastListSyncAt: null,
        domainCount: 1,
      },
    ];
    const empty = findRemovedAccounts([], accounts);
    expect(empty.removedAccounts).toEqual([]);
    expect(empty.removalBlockedReason).toContain("没有 CSV 文件");

    write("unknown.csv", "account,password\nuser,pass\n");
    const broken = findRemovedAccounts(readImportDirectory(directory, []), accounts);
    expect(broken.removedAccounts).toEqual([]);
    expect(broken.removalBlockedReason).toContain("unknown.csv");

    writeFileSync(path.join(directory, "spaceship.csv"), "", "utf8");
    const emptyFile = findRemovedAccounts(readImportDirectory(directory, []), accounts);
    expect(emptyFile.removedAccounts).toEqual([]);
    expect(emptyFile.removalBlockedReason).toContain("spaceship.csv");
  });

  it("keeps same-label accounts from different providers independent", () => {
    write("openprovider.csv", "label,account,password\nMixed,user@example.com,pass\n");
    const files = readImportDirectory(directory, [
      existing({ id: "spaceship-1", providerId: "spaceship", label: "Mixed" }),
    ]);
    const row = rowAt(fileAt(files));
    expect(row.action).toBe("create");
    expect(row.existingAccountId).toBeNull();
    const result = findRemovedAccounts(files, [
      {
        id: "spaceship-1",
        providerId: "spaceship",
        kind: "live",
        label: "Mixed",
        status: "connected",
        accountBlocked: false,
        lastListSyncAt: null,
        domainCount: 1,
      },
    ]);
    expect(result.removalBlockedReason).toBeNull();
    expect(result.removedAccounts.map((item) => item.accountId)).toEqual(["spaceship-1"]);
  });

  it("allows the same email in wix.csv and ultahost.csv without a label column", () => {
    write(
      "wix.csv",
      "account,password,api_key,account_id,domains\nshared@example.com,pass,wix-key,11111111-2222-3333-4444-555555555555,example.com\n",
    );
    write("ultahost.csv", "account,password,api_key\nshared@example.com,pass,sk_live_key\n");
    const files = readImportDirectory(directory, []);
    const wix = files.find((file) => file.name === "wix.csv");
    const ultahost = files.find((file) => file.name === "ultahost.csv");
    if (!wix || !ultahost) throw new Error("Missing expected import files.");
    expect(wix.rows[0]).toMatchObject({
      label: "shared@example.com",
      provider: "wix",
      action: "create",
    });
    expect(ultahost.rows[0]).toMatchObject({
      label: "shared@example.com",
      provider: "ultahost",
      action: "create",
      credentialKind: "token",
    });
  });

  it("removes a matched CSV row while preserving BOM, CRLF and untouched rows", () => {
    const original =
      '\uFEFFaccount,api_key,api_secret\r\nA,key-a,secret-a\r\n"B,quoted",key-b,secret-b\r\nC,key-c,secret-c\r\n';
    write("spaceship.csv", original);
    const existingAccounts = [
      existing({
        id: "s-a",
        providerId: "spaceship",
        label: "A",
        profile: { loginName: "A", email: null, name: null, externalId: null },
      }),
      existing({
        id: "s-b",
        providerId: "spaceship",
        label: "B,quoted",
        profile: { loginName: "B,quoted", email: null, name: null, externalId: null },
      }),
      existing({
        id: "s-c",
        providerId: "spaceship",
        label: "C",
        profile: { loginName: "C", email: null, name: null, externalId: null },
      }),
    ];
    const result = removeAccountConfigRow(directory, existingAccounts, "s-b", "spaceship");
    expect(result).toEqual({ removed: true, file: "spaceship.csv", row: 2 });
    expect(readFileSync(path.join(directory, "spaceship.csv"), "utf8")).toBe(
      "\uFEFFaccount,api_key,api_secret\r\nA,key-a,secret-a\r\nC,key-c,secret-c\r\n",
    );

    const missing = removeAccountConfigRow(directory, existingAccounts, "s-b", "spaceship");
    expect(missing).toEqual({ removed: false, file: null, row: null });
  });

  it("locates a single Hostinger account by its resolved label when deleting the CSV row", () => {
    write("hostiginer.csv", "\uFEFFaccount,password,api_token\r\nuser@example.com,pass,token\r\n");
    const existingAccounts = [
      existing({
        id: "hostinger-1",
        providerId: "hostinger",
        label: "Chenzhan1111",
        profile: { loginName: "user@example.com", email: null, name: null, externalId: null },
      }),
    ];
    const result = removeAccountConfigRow(directory, existingAccounts, "hostinger-1", "hostinger");
    expect(result).toEqual({ removed: true, file: "hostiginer.csv", row: 1 });
    expect(readFileSync(path.join(directory, "hostiginer.csv"), "utf8")).toBe(
      "\uFEFFaccount,password,api_token\r\n",
    );
    expect(removeAccountConfigRow(directory, existingAccounts, "hostinger-1", "hostinger")).toEqual(
      { removed: false, file: null, row: null },
    );
  });
});
