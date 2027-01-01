import fs, {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type {
  AccountPasteApplyResult,
  AccountPasteTable,
  AccountPasteValidation,
} from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createImportedLiveAccount } from "../src/accounts/live.js";
import { listAccountRows } from "../src/accounts/repository.js";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import {
  AccountImportError,
  type ExistingImportAccount,
  existingImportAccountsFromRows,
} from "../src/import/account-directory.js";
import { applyAccountPaste, validateAccountPaste } from "../src/import/account-paste.js";
import { localDateStamp } from "../src/import/account-upload.js";
import { createMockAccount } from "../src/services/seed.js";

const VALIDATION_COLUMNS = [
  "provider",
  "account",
  "label",
  "password",
  "api_key",
  "api_secret",
  "api_token",
  "account_id",
  "domains",
  "endpoint",
];
const APPLY_COLUMNS = [
  "provider",
  "account",
  "label",
  "password",
  "api_key",
  "api_secret",
  "api_token",
];

function tableRow(columns: readonly string[], values: Record<string, string>): string[] {
  return columns.map((column) => values[column] ?? "");
}

function table(columns: readonly string[], rows: string[][]): AccountPasteTable {
  return { columns: [...columns], rows };
}

function live(overrides: Partial<ExistingImportAccount> = {}): ExistingImportAccount {
  return {
    id: "live-1",
    providerId: "spaceship",
    kind: "live",
    label: "Alice Live",
    credentials: { apiKey: "old-key", apiSecret: "old-secret" },
    domainInventory: [],
    profile: { loginName: "alice", email: null, name: null, externalId: null },
    ...overrides,
  };
}

describe("account paste validation", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), "dd-account-paste-validate-"));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it("dedupes with last valid wins, ignores invalid later rows and Mock, and never leaks credentials", () => {
    const rows = [
      tableRow(VALIDATION_COLUMNS, {
        provider: "spaceship",
        account: "alice",
        label: "Alice First",
        password: "login-pass",
        api_key: "key-1",
        api_secret: "secret-1",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "spaceship",
        account: " ALICE ",
        label: "Alice Second",
        password: "login-pass",
        api_key: "key-2",
        api_secret: "secret-2",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "namesilo",
        account: "alice",
        label: "Nina Alias",
        password: "login-pass",
        api_key: "key-n1",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "namesilo",
        account: "alice",
        label: "Nina Duplicate",
        password: "login-pass",
        api_key: "key-n2",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "namesilo",
        account: "nina",
        password: "login-pass",
        api_key: "nina-key",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "spaceship",
        account: "devonly",
        label: "Dev Only",
        api_key: "dev-key",
        api_secret: "dev-secret",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "spaceship",
        account: "bob",
        label: "Broken",
        api_key: "bob-key",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "namesilo",
        account: "alice",
        label: "Bad Later",
        password: "login-pass",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "mystery",
        account: "carol",
        password: "login-pass",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "spaceship",
        password: "login-pass",
        api_key: "key-x",
        api_secret: "secret-x",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "spaceship",
        account: "long-label",
        label: "x".repeat(81),
        api_key: "key-y",
        api_secret: "secret-y",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "openprovider",
        account: "opuser",
        label: "OP",
        password: "op-pass",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "hostinger",
        account: "hostuser",
        label: "Host",
        api_token: "token-h",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "wix",
        account: "wixuser",
        label: "Wix",
        api_key: "wix-key",
        account_id: "wix-account-id",
        domains: "example.com",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "ultahost",
        account: "ultra",
        label: "Ultra",
        api_key: "ultra-key",
      }),
      tableRow(VALIDATION_COLUMNS, {
        provider: "dynadot",
        account: "dyna",
        label: "Dyna",
        api_key: "dd-key",
        api_secret: "dd-secret",
      }),
    ];
    const existing: ExistingImportAccount[] = [
      live({ id: "live-1", label: "Alice Live" }),
      live({
        id: "live-2",
        providerId: "namesilo",
        label: "Nina",
        credentials: { apiKey: "nina-key", apiSecret: "" },
        profile: { loginName: "nina", email: null, name: null, externalId: null },
      }),
      live({
        id: "mock-1",
        kind: "mock",
        label: "Mock Dev",
        credentials: { apiKey: "mock-key", apiSecret: "mock-secret" },
        profile: { loginName: "devonly", email: null, name: null, externalId: null },
      }),
    ];
    const result = validateAccountPaste(directory, table(VALIDATION_COLUMNS, rows), existing);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.summary).toEqual({
      create: 7,
      update: 1,
      unchanged: 1,
      deduped: 2,
      invalid: 5,
    });
    expect(result.rows).toHaveLength(16);

    const byRow = new Map(result.rows.map((row) => [row.row, row]));
    expect(byRow.get(1)).toMatchObject({
      action: "deduped",
      provider: "spaceship",
      account: "alice",
      message: "与第 2 行重复，已由较新的第 2 行替代。",
    });
    expect(byRow.get(2)).toMatchObject({
      action: "update",
      provider: "spaceship",
      account: " ALICE ".trim(),
      label: "Alice Second",
      existingAccountId: "live-1",
      targetFile: "spaceship.csv",
      backupFile: null,
    });
    expect(byRow.get(3)).toMatchObject({
      action: "deduped",
      message: "与第 4 行重复，已由较新的第 4 行替代。",
    });
    expect(byRow.get(4)).toMatchObject({
      action: "create",
      provider: "namesilo",
      label: "Nina Duplicate",
      existingAccountId: null,
      targetFile: "namesilo.csv",
    });
    expect(byRow.get(5)).toMatchObject({
      action: "unchanged",
      label: "Nina",
      existingAccountId: "live-2",
      message: "配置与本地账号一致，无需应用。",
    });
    expect(byRow.get(6)).toMatchObject({
      action: "create",
      label: "Dev Only",
      existingAccountId: null,
      targetFile: "spaceship.csv",
    });
    expect(byRow.get(7)).toMatchObject({
      action: "invalid",
      message: expect.stringContaining("api_secret"),
    });
    expect(byRow.get(8)).toMatchObject({
      action: "invalid",
      message: expect.stringContaining("api_key"),
    });
    expect(byRow.get(9)).toMatchObject({ action: "invalid", provider: null });
    expect(byRow.get(10)).toMatchObject({
      action: "invalid",
      message: expect.stringContaining("缺少账号"),
    });
    expect(byRow.get(11)).toMatchObject({
      action: "invalid",
      message: expect.stringContaining("显示名（label）超过 80 字符"),
    });
    expect(byRow.get(12)).toMatchObject({ action: "create", provider: "openprovider" });
    expect(byRow.get(13)).toMatchObject({ action: "create", provider: "hostinger" });
    expect(byRow.get(14)).toMatchObject({ action: "create", provider: "wix" });
    expect(byRow.get(15)).toMatchObject({ action: "create", provider: "ultahost" });
    expect(byRow.get(16)).toMatchObject({ action: "create", provider: "dynadot" });

    expect(
      result.targets.map((target) => [target.provider, target.file, target.pendingRows]),
    ).toEqual([
      ["dynadot", "dynadot.csv", 1],
      ["hostinger", "hostinger.csv", 1],
      ["namesilo", "namesilo.csv", 1],
      ["openprovider", "openprovider.csv", 1],
      ["spaceship", "spaceship.csv", 2],
      ["ultahost", "ultahost.csv", 1],
      ["wix", "wix.csv", 1],
    ]);
    for (const target of result.targets) {
      expect(target.exists).toBe(false);
      expect(target.fileHash).toBeNull();
      expect(target.backupFile).toBeNull();
    }

    const serialized = JSON.stringify(result);
    for (const secret of [
      "key-1",
      "secret-1",
      "key-2",
      "secret-2",
      "key-n1",
      "key-n2",
      "nina-key",
      "dev-key",
      "dev-secret",
      "op-pass",
      "token-h",
      "wix-key",
      "ultra-key",
      "dd-secret",
      "login-pass",
      "Mock Dev",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("flags duplicate live accounts, column mismatches and malformed table headers", () => {
    const duplicateLive = validateAccountPaste(
      directory,
      table(VALIDATION_COLUMNS, [
        tableRow(VALIDATION_COLUMNS, {
          provider: "spaceship",
          account: "alice",
          api_key: "key-a",
          api_secret: "secret-a",
        }),
      ]),
      [
        live({ id: "live-1" }),
        live({
          id: "live-2",
          label: "Alice Second",
          credentials: { apiKey: "key-b", apiSecret: "secret-b" },
        }),
      ],
    );
    expect(duplicateLive.rows[0]).toMatchObject({
      action: "invalid",
      message: "本地存在多个同身份 live 账号，请先处理重复账号。",
    });
    expect(duplicateLive.targets).toEqual([]);

    const mismatch = validateAccountPaste(
      directory,
      table(
        ["provider", "account", "api_key", "api_secret"],
        [["spaceship", "a", "key", "secret", "extra"]],
      ),
      [],
    );
    expect(mismatch.rows[0]).toMatchObject({
      action: "invalid",
      message: expect.stringContaining("列数与表头不一致"),
    });

    const missingProvider = validateAccountPaste(
      directory,
      table(["account", "password"], [["a", "p"]]),
      [],
    );
    expect(missingProvider.valid).toBe(false);
    expect(missingProvider.errors).toContain("缺少必需列：provider。");

    const missingAccount = validateAccountPaste(
      directory,
      table(["provider", "password"], [["spaceship", "p"]]),
      [],
    );
    expect(missingAccount.valid).toBe(false);
    expect(missingAccount.errors).toContain("缺少必需列：account（账号）。");

    const duplicateHeader = validateAccountPaste(
      directory,
      table(
        ["provider", "account", "apiKey", "api_key", "api_secret"],
        [["spaceship", "a", "k1", "k2", "s"]],
      ),
      [],
    );
    expect(duplicateHeader.valid).toBe(false);
    expect(duplicateHeader.errors.join(" ")).toContain("列名重复");

    const emptyHeader = validateAccountPaste(
      directory,
      table(["provider", "", "account"], [["spaceship", "x", "a"]]),
      [],
    );
    expect(emptyHeader.errors.join(" ")).toContain("表头第 2 列名称为空");

    const noRows = validateAccountPaste(directory, table(["provider", "account"], []), []);
    expect(noRows.valid).toBe(false);
    expect(noRows.errors).toContain("粘贴表没有数据行。");

    const tooManyRows = validateAccountPaste(
      directory,
      table(
        ["provider", "account"],
        Array.from({ length: 10_001 }, () => []),
      ),
      [],
    );
    expect(tooManyRows.errors.join(" ")).toContain("最多支持 10000 行");

    const longCell = validateAccountPaste(
      directory,
      table(["provider", "account", "label"], [["spaceship", "a", "x".repeat(65_536)]]),
      [],
    );
    expect(longCell.valid).toBe(false);
    expect(longCell.errors.join(" ")).toContain("超过 65535 字符");
  });

  it("keeps valid rows applicable when some rows miss required fields", () => {
    const result = validateAccountPaste(
      directory,
      table(
        ["provider", "account", "label", "api_key", "api_token", "api_secret"],
        [
          ["namesilo", "alice", "Alice", "key-1", "", ""],
          ["", "missing-provider", "No Provider", "key-2", "", ""],
          ["namesilo", "", "No Account", "key-3", "", ""],
          ["hostinger", "host-missing-token", "No Token", "", "", ""],
          ["namesilo", "bob", "Bob", "key-4", "", ""],
        ],
      ),
      [],
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.rows.map((row) => row.action)).toEqual([
      "create",
      "invalid",
      "invalid",
      "invalid",
      "create",
    ]);
    expect(result.rows[1]?.message).toContain("缺少注册商");
    expect(result.rows[2]?.message).toContain("缺少账号");
    expect(result.rows[3]?.message).toContain("缺少 api_token");
    expect(result.summary).toMatchObject({ create: 2, invalid: 3 });
  });

  it("reuses existing live credentials for update rows when credential fields are missing", () => {
    const existing = [
      live({
        id: "live-space",
        providerId: "spaceship",
        label: "Alice Live",
        credentials: { apiKey: "old-key", apiSecret: "old-secret" },
        profile: { loginName: "alice", email: null, name: null, externalId: null },
      }),
      live({
        id: "live-op",
        providerId: "openprovider",
        label: "OP Live",
        credentials: { apiKey: "opuser", apiSecret: "old-pass" },
        profile: { loginName: "opuser", email: null, name: null, externalId: null },
      }),
    ];
    const result = validateAccountPaste(
      directory,
      table(
        [
          "provider",
          "account",
          "label",
          "password",
          "api_key",
          "api_secret",
          "api_token",
          "endpoint",
        ],
        [
          ["spaceship", "alice", "Alice Renamed", "", "", "", "", ""],
          ["openprovider", "opuser", "OP Renamed", "", "", "", "", ""],
          ["openprovider", "opuser", "OP Bad", "", "", "", "", "https://evil.example/v1"],
        ],
      ),
      existing,
    );
    expect(result.rows[0]).toMatchObject({
      action: "update",
      message: expect.stringContaining("仅账号显示名变化"),
    });
    expect(result.rows[1]).toMatchObject({
      action: "update",
      message: expect.stringContaining("仅账号显示名变化"),
    });
    expect(result.rows[2]).toMatchObject({
      action: "invalid",
      message: expect.stringContaining("endpoint 主机不受支持"),
    });
    expect(JSON.stringify(result)).not.toContain("old-key");
    expect(JSON.stringify(result)).not.toContain("old-secret");
    expect(JSON.stringify(result)).not.toContain("old-pass");
  });

  it("keeps richer local profile when the paste only repeats identity or leaves profile columns blank", () => {
    writeFileSync(
      path.join(directory, "openprovider.csv"),
      "provider,account,password,email,account_id,label\n" +
        "op1,pass1,op1@example.com,333466,op1\n" +
        "op2,pass2,op2@example.com,333467,op2\n",
      "utf8",
    );
    const existing = [
      live({
        id: "live-op-1",
        providerId: "openprovider",
        label: "op1",
        credentials: {
          apiKey: "op1",
          apiSecret: "pass1",
          endpoint: "https://api.openprovider.eu/v1",
        },
        profile: {
          loginName: "op1",
          email: "op1@example.com",
          name: null,
          externalId: "333466",
        },
      }),
      live({
        id: "live-op-2",
        providerId: "openprovider",
        label: "op2",
        credentials: {
          apiKey: "op2",
          apiSecret: "pass2",
          endpoint: "https://api.openprovider.eu/v1",
        },
        profile: {
          loginName: "op2",
          email: "op2@example.com",
          name: null,
          externalId: "333467",
        },
      }),
    ];
    const columns = ["provider", "account", "password", "account_id", "label"];
    const result = validateAccountPaste(
      directory,
      table(columns, [
        // account_id 列存在但本行留空：不得把本地 API 同步的 externalId 当成被清空。
        tableRow(columns, {
          provider: "openprovider",
          account: "op1",
          password: "pass1",
        }),
        // 明确填写且与本地一致的 account_id 同样是未变化。
        tableRow(columns, {
          provider: "openprovider",
          account: "op2",
          password: "pass2",
          account_id: "333467",
        }),
      ]),
      existing,
    );
    expect(result.rows.map((row) => row.action)).toEqual(["unchanged", "unchanged"]);
    expect(result.rows.map((row) => row.message)).toEqual([
      "配置与本地账号一致，无需应用。",
      "配置与本地账号一致，无需应用。",
    ]);
    expect(result.summary).toMatchObject({ create: 0, update: 0, unchanged: 2 });
  });

  it("does not treat case-only OpenProvider login differences as profile or credential changes", () => {
    writeFileSync(
      path.join(directory, "openprovider.csv"),
      "provider,account,password,email,account_id,label\nop@example.com,pass1,op@example.com,333466,op\n",
      "utf8",
    );
    const existing = [
      live({
        id: "live-op-case",
        providerId: "openprovider",
        label: "op",
        credentials: {
          apiKey: "op@example.com",
          apiSecret: "pass1",
          endpoint: "https://api.openprovider.eu/v1",
        },
        profile: {
          loginName: "op@example.com",
          email: "op@example.com",
          name: null,
          externalId: "333466",
        },
      }),
    ];
    const result = validateAccountPaste(
      directory,
      table(["provider", "account"], [["openprovider", "OP@Example.com"]]),
      existing,
    );
    expect(result.rows[0]).toMatchObject({
      action: "unchanged",
      message: "配置与本地账号一致，无需应用。",
    });
    expect(result.summary).toMatchObject({ update: 0, unchanged: 1 });
  });

  it("marks provider rows invalid and reports batch errors when targets cannot be resolved", () => {
    writeFileSync(
      path.join(directory, "hostinger.csv"),
      "account,password,api_token\nA,p,t\n",
      "utf8",
    );
    writeFileSync(
      path.join(directory, "hostiginer.csv"),
      "account,password,api_token\nB,p,t\n",
      "utf8",
    );
    const result = validateAccountPaste(
      directory,
      table(VALIDATION_COLUMNS, [
        tableRow(VALIDATION_COLUMNS, {
          provider: "hostinger",
          account: "new",
          api_token: "token-new",
        }),
        tableRow(VALIDATION_COLUMNS, {
          provider: "spaceship",
          account: "new",
          api_key: "key-new",
          api_secret: "secret-new",
        }),
      ]),
      [],
    );
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("存在多个 Hostinger CSV");
    expect(result.rows[0]).toMatchObject({
      action: "invalid",
      provider: "hostinger",
      message: expect.stringContaining("存在多个 Hostinger CSV"),
      targetFile: null,
    });
    expect(result.rows[1]).toMatchObject({
      action: "create",
      provider: "spaceship",
      targetFile: "spaceship.csv",
    });
    expect(result.targets.map((target) => target.provider)).toEqual(["spaceship"]);
  });

  it("throws CONFIG_NOT_FOUND when the accounts directory is missing", () => {
    const missing = path.join(directory, "missing");
    expect(() =>
      validateAccountPaste(
        missing,
        table(VALIDATION_COLUMNS, [
          tableRow(VALIDATION_COLUMNS, {
            provider: "spaceship",
            account: "a",
            api_key: "key",
            api_secret: "secret",
          }),
        ]),
        [],
      ),
    ).toThrowError(AccountImportError);
  });
});

describe("account paste apply", () => {
  const root = mkdtempSync(path.join(tmpdir(), "dd-account-paste-apply-"));
  const accountsDirectory = path.join(root, "accounts");
  const config: AppConfig = {
    host: "127.0.0.1",
    port: 0,
    portAuto: true,
    dataDir: root,
    dbPath: path.join(root, "test.sqlite"),
    sessionSecret: "test-session-secret-test-session-secret",
    masterKey: Buffer.alloc(32, 23),
    staticRoot: "",
    logger: false,
    authMode: "off",
    lanAccess: false,
    appShell: "browser",
    lifecycleControl: "off",
    mockEnabled: true,
    accountsDirectory,
  };
  let app: FastifyInstance;
  let database: AppDatabase;
  let headers: Record<string, string> = {};

  function csvPath(name: string): string {
    return path.join(accountsDirectory, name);
  }

  function writeCsv(name: string, content: string): void {
    writeFileSync(csvPath(name), content, "utf8");
  }

  function insertDomain(accountId: string, domainId: string, name: string): void {
    database.sqlite
      .prepare(
        `INSERT INTO domains (
          id, account_id, provider, name, unicode_name, tld, status_raw, status_norm,
          lifecycle, expires_at, renewal_at, auto_renew, locked, privacy, nameservers_json,
          flags_json, raw_json, last_synced_at, detail_synced_at, sync_error
        ) VALUES (?, ?, 'namesilo', ?, NULL, 'com', 'ACTIVE', 'active',
          NULL, NULL, NULL, 0, 0, 0, '[]', '{}', '{}', ?, NULL, NULL)`,
      )
      .run(domainId, accountId, name, Date.now());
  }

  function createLiveAccount(input: {
    provider: "namesilo" | "spaceship" | "hostinger";
    label: string;
    loginName: string;
    credentials: { apiKey: string; apiSecret: string };
    domainInventory?: string[];
  }): string {
    const account = createImportedLiveAccount(database, config, {
      provider: input.provider,
      label: input.label,
      credentials: input.credentials,
      domainInventory: input.domainInventory ?? [],
      profile: { loginName: input.loginName },
    });
    return account.id;
  }

  function createOpenProviderLiveAccount(input: {
    label: string;
    loginName: string;
    password: string;
    email: string;
    externalId: string;
    endpoint?: string;
  }): string {
    const account = createImportedLiveAccount(database, config, {
      provider: "openprovider",
      label: input.label,
      credentials: {
        apiKey: input.loginName,
        apiSecret: input.password,
        ...(input.endpoint ? { endpoint: input.endpoint } : {}),
      },
      domainInventory: [],
      profile: {
        loginName: input.loginName,
        email: input.email,
        externalId: input.externalId,
      },
    });
    return account.id;
  }

  function existingAccounts(): ExistingImportAccount[] {
    return existingImportAccountsFromRows(listAccountRows(database), config.masterKey);
  }

  function expectedTargetsFor(
    validation: AccountPasteValidation,
    selectedRows: readonly number[],
  ): Array<{ file: string; fileHash: string | null }> {
    const files = new Set(
      validation.rows
        .filter((row) => selectedRows.includes(row.row))
        .map((row) => row.targetFile)
        .filter((file): file is string => Boolean(file)),
    );
    return validation.targets
      .filter((target) => files.has(target.file))
      .map((target) => ({ file: target.file, fileHash: target.fileHash }));
  }

  beforeAll(async () => {
    mkdirSync(accountsDirectory, { recursive: true });
    database = openDatabase(config.dbPath);
    app = await buildApp({ config, seed: false, staticRoot: null, database });
    const status = await app.inject({ method: "GET", url: "/api/v1/auth/status" });
    expect(status.statusCode).toBe(200);
    headers = {
      cookie: `dd_session=${status.cookies.find((item) => item.name === "dd_session")?.value ?? ""}`,
      "x-csrf-token": status.json().csrfToken,
    };
  });

  beforeEach(() => {
    database.sqlite.exec("DROP TRIGGER IF EXISTS fail_paste_account_update");
    database.sqlite.exec("DROP TRIGGER IF EXISTS fail_paste_account_insert");
    database.sqlite.prepare("DELETE FROM domains").run();
    database.sqlite.prepare("DELETE FROM provider_accounts").run();
    rmSync(accountsDirectory, { recursive: true, force: true });
    mkdirSync(accountsDirectory, { recursive: true });
  });

  afterAll(async () => {
    await app.close();
    closeDatabase(database);
    rmSync(root, { recursive: true, force: true });
  });

  it("applies only selected rows with CSV merge, header append, backups and live account updates", () => {
    const today = localDateStamp();
    const hostingerOriginal =
      "\uFEFFaccount,password,api_token\r\nold,old-pass,old-token\r\nkeep,keep-pass,keep-token\r\n";
    const namesiloOriginal =
      "\uFEFFlabel,account,password,api_key\r\nOld Label,alice,old-pass,old-key\r\nKeep Label,keep,keep-pass,keep-key\r\nOld Label 2,alice,dup-pass,dup-key\r\n";
    writeCsv("hostiginer.csv", hostingerOriginal);
    writeCsv("namesilo.csv", namesiloOriginal);

    const aliceId = createLiveAccount({
      provider: "namesilo",
      label: "Alice Live",
      loginName: "alice",
      credentials: { apiKey: "old-key", apiSecret: "" },
    });
    const syncedAt = new Date("2026-12-20T08:00:00.000Z").getTime();
    database.sqlite
      .prepare(
        "UPDATE provider_accounts SET status = 'connected', last_checked_at = ?, last_list_sync_at = ?, last_error_code = 'PROVIDER_AUTH', last_error_message = 'auth failed' WHERE id = ?",
      )
      .run(syncedAt, syncedAt, aliceId);
    insertDomain(aliceId, "domain-alice-paste", "alice.example");
    const mock = createMockAccount(database, {
      provider: "spaceship",
      label: "Mock Dev",
      masterKey: config.masterKey,
      credentials: { apiKey: "mock-key", apiSecret: "mock-secret" },
    });
    database.sqlite
      .prepare("UPDATE provider_accounts SET login_name = 'devonly' WHERE id = ?")
      .run(mock.id);
    const mockBefore = database.sqlite
      .prepare("SELECT label, status, credentials_ciphertext FROM provider_accounts WHERE id = ?")
      .get(mock.id) as Record<string, unknown>;

    const tableData = table(APPLY_COLUMNS, [
      tableRow(APPLY_COLUMNS, {
        provider: "hostinger",
        account: "new",
        label: "New Host",
        password: "new-host-pass",
        api_token: "new-host-token",
      }),
      tableRow(APPLY_COLUMNS, {
        provider: "namesilo",
        account: "alice",
        password: "new-alice-pass",
        api_key: "new-alice-key",
      }),
      tableRow(APPLY_COLUMNS, {
        provider: "namesilo",
        account: "bob",
        label: "Unselected Bob",
        password: "bob-pass",
        api_key: "bob-key",
      }),
      tableRow(APPLY_COLUMNS, {
        provider: "spaceship",
        account: "devonly",
        label: "Dev New",
        password: "new-dev-pass",
        api_key: "new-dev-key",
        api_secret: "new-dev-secret",
      }),
    ]);

    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.valid).toBe(true);
    expect(validated.rows.map((row) => row.action)).toEqual([
      "create",
      "update",
      "create",
      "create",
    ]);
    const namesiloTarget = validated.targets.find((target) => target.file === "namesilo.csv");
    expect(namesiloTarget).toMatchObject({
      exists: true,
      backupFile: `namesilo.csv.${today}.bak`,
      pendingRows: 2,
    });
    expect(JSON.stringify(validated)).not.toContain("new-alice-pass");
    expect(JSON.stringify(validated)).not.toContain("new-dev-secret");

    const selectedRows = [1, 2, 4];
    const expectedTargets = expectedTargetsFor(validated, selectedRows);
    expect(expectedTargets.map((item) => item.file).sort()).toEqual([
      "hostiginer.csv",
      "namesilo.csv",
      "spaceship.csv",
    ]);
    const result = applyAccountPaste(database, config, accountsDirectory, {
      table: tableData,
      selectedRows,
      expectedTargets,
    });
    expect(result.applied.created).toBe(2);
    expect(result.applied.updated).toBe(1);
    expect(result.applied.files).toEqual([
      {
        provider: "hostinger",
        targetFile: "hostiginer.csv",
        backupFile: `hostiginer.csv.${today}.bak`,
        rows: 1,
        created: 1,
        updated: 0,
      },
      {
        provider: "namesilo",
        targetFile: "namesilo.csv",
        backupFile: `namesilo.csv.${today}.bak`,
        rows: 1,
        created: 0,
        updated: 1,
      },
      {
        provider: "spaceship",
        targetFile: "spaceship.csv",
        backupFile: null,
        rows: 1,
        created: 1,
        updated: 0,
      },
    ]);
    expect(JSON.stringify(result)).not.toContain("new-alice-pass");
    expect(JSON.stringify(result)).not.toContain("new-alice-key");
    expect(JSON.stringify(result)).not.toContain("new-dev-secret");

    expect(readFileSync(csvPath("hostiginer.csv"), "utf8")).toBe(
      "\uFEFFaccount,password,api_token,provider,label,api_key,api_secret\r\n" +
        "old,old-pass,old-token\r\n" +
        "keep,keep-pass,keep-token\r\n" +
        "new,new-host-pass,new-host-token,hostinger,New Host,,\r\n",
    );
    expect(readFileSync(`${csvPath("hostiginer.csv")}.${today}.bak`, "utf8")).toBe(
      hostingerOriginal,
    );
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(
      "\uFEFFlabel,account,password,api_key,provider,api_secret,api_token\r\n" +
        "Alice Live,alice,new-alice-pass,new-alice-key,namesilo,,\r\n" +
        "Keep Label,keep,keep-pass,keep-key\r\n",
    );
    expect(readFileSync(`${csvPath("namesilo.csv")}.${today}.bak`, "utf8")).toBe(namesiloOriginal);
    expect(readFileSync(csvPath("spaceship.csv"), "utf8")).toBe(
      "provider,account,label,password,api_key,api_secret,api_token\n" +
        "spaceship,devonly,Dev New,new-dev-pass,new-dev-key,new-dev-secret,\n",
    );
    expect(readdirSync(accountsDirectory).sort()).toEqual(
      [
        "hostiginer.csv",
        `hostiginer.csv.${today}.bak`,
        "namesilo.csv",
        `namesilo.csv.${today}.bak`,
        "spaceship.csv",
      ].sort(),
    );

    const accounts = listAccountRows(database);
    const alice = accounts.find((row) => row.id === aliceId);
    expect(alice).toMatchObject({
      id: aliceId,
      label: "Alice Live",
      status: "unknown",
      lastErrorCode: null,
      lastErrorMessage: null,
    });
    expect(alice?.lastListSyncAt?.getTime()).toBe(syncedAt);
    expect(
      database.sqlite
        .prepare("SELECT COUNT(*) AS count FROM domains WHERE account_id = ?")
        .get(aliceId),
    ).toEqual({ count: 1 });
    expect(accounts.some((row) => row.label === "Unselected Bob" || row.loginName === "bob")).toBe(
      false,
    );
    const host = accounts.find((row) => row.providerId === "hostinger" && row.loginName === "new");
    expect(host).toMatchObject({ label: "New Host", status: "unknown", lastListSyncAt: null });
    const dev = accounts.find((row) => row.loginName === "devonly" && row.kind === "live");
    expect(dev).toMatchObject({ providerId: "spaceship", label: "Dev New", status: "unknown" });
    const mockAfter = database.sqlite
      .prepare("SELECT label, status, credentials_ciphertext FROM provider_accounts WHERE id = ?")
      .get(mock.id) as Record<string, unknown>;
    expect(mockAfter).toEqual(mockBefore);
    expect(result.list.localSummary).toMatchObject({
      accounts: 4,
      configAccounts: 3,
      mockAccounts: 1,
      domains: 61,
    });
  });

  it("preserves existing CSV credential columns when updating rows with missing credentials", () => {
    const spaceshipOriginal =
      "account,api_key,api_secret,label\n" + "alice,old-key,old-secret,Alice Live\n";
    const namesiloOriginal = "account,api_key,label\r\n" + "bob,keep-key,Bob Live\r\n";
    writeCsv("spaceship.csv", spaceshipOriginal);
    writeCsv("namesilo.csv", namesiloOriginal);
    const spaceshipId = createLiveAccount({
      provider: "spaceship",
      label: "Alice Live",
      loginName: "alice",
      credentials: { apiKey: "old-key", apiSecret: "old-secret" },
    });
    const namesiloId = createLiveAccount({
      provider: "namesilo",
      label: "Bob Live",
      loginName: "bob",
      credentials: { apiKey: "keep-key", apiSecret: "" },
    });
    const tableData = table(
      ["provider", "account", "label", "api_key"],
      [
        tableRow(["provider", "account", "label", "api_key"], {
          provider: "spaceship",
          account: "alice",
          label: "Alice Renamed",
        }),
        tableRow(["provider", "account", "label", "api_key"], {
          provider: "namesilo",
          account: "bob",
          label: "Bob Renamed",
          api_key: "",
        }),
      ],
    );
    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.rows.map((row) => row.action)).toEqual(["update", "update"]);
    expect(JSON.stringify(validated)).not.toContain("old-key");
    expect(JSON.stringify(validated)).not.toContain("old-secret");
    expect(JSON.stringify(validated)).not.toContain("keep-key");

    const result = applyAccountPaste(database, config, accountsDirectory, {
      table: tableData,
      selectedRows: [1, 2],
      expectedTargets: expectedTargetsFor(validated, [1, 2]),
    });
    expect(result.applied).toMatchObject({ created: 0, updated: 2 });
    expect(readFileSync(csvPath("spaceship.csv"), "utf8")).toBe(
      "account,api_key,api_secret,label,provider\n" +
        "alice,old-key,old-secret,Alice Renamed,spaceship\n",
    );
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(
      "account,api_key,label,provider\r\n" + "bob,keep-key,Bob Renamed,namesilo\r\n",
    );
    const spaceshipRow = database.sqlite
      .prepare("SELECT id, label FROM provider_accounts WHERE id = ?")
      .get(spaceshipId) as { id: string; label: string };
    expect(spaceshipRow).toEqual({ id: spaceshipId, label: "Alice Renamed" });
    const namesiloRow = database.sqlite
      .prepare("SELECT id, label FROM provider_accounts WHERE id = ?")
      .get(namesiloId) as { id: string; label: string };
    expect(namesiloRow).toEqual({ id: namesiloId, label: "Bob Renamed" });
    const existingAfter = existingAccounts();
    expect(existingAfter.find((item) => item.id === spaceshipId)?.credentials).toEqual({
      apiKey: "old-key",
      apiSecret: "old-secret",
    });
    expect(existingAfter.find((item) => item.id === namesiloId)?.credentials).toEqual({
      apiKey: "keep-key",
      apiSecret: "",
    });
  });

  it("updates explicit account profile fields while preserving unprovided CSV and DB values", () => {
    const original =
      "provider,account,password,email,account_id,endpoint,label\n" +
      "openprovider,op,pass1,op@example.com,333466,https://api.openprovider.eu/v1,OP\n";
    writeCsv("openprovider.csv", original);
    const id = createOpenProviderLiveAccount({
      label: "OP",
      loginName: "op",
      password: "pass1",
      email: "op@example.com",
      externalId: "333466",
      endpoint: "https://api.openprovider.eu/v1",
    });
    const columns = ["provider", "account", "password", "account_id", "label"];
    const tableData = table(columns, [
      tableRow(columns, {
        provider: "openprovider",
        account: "op",
        password: "pass1",
        account_id: "999",
      }),
    ]);
    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.rows[0]).toMatchObject({
      action: "update",
      message: expect.stringContaining("仅账号资料变化"),
    });
    const result = applyAccountPaste(database, config, accountsDirectory, {
      table: tableData,
      selectedRows: [1],
      expectedTargets: expectedTargetsFor(validated, [1]),
    });
    expect(result.applied).toMatchObject({ created: 0, updated: 1 });
    expect(readFileSync(csvPath("openprovider.csv"), "utf8")).toBe(
      "provider,account,password,email,account_id,endpoint,label\n" +
        "openprovider,op,pass1,op@example.com,999,https://api.openprovider.eu/v1,OP\n",
    );
    const row = database.sqlite
      .prepare(
        "SELECT id, label, login_name, profile_email, external_id FROM provider_accounts WHERE id = ?",
      )
      .get(id) as {
      id: string;
      label: string;
      login_name: string | null;
      profile_email: string | null;
      external_id: string | null;
    };
    expect(row).toEqual({
      id,
      label: "OP",
      login_name: "op",
      profile_email: "op@example.com",
      external_id: "999",
    });
    expect(existingAccounts().find((item) => item.id === id)?.credentials).toMatchObject({
      apiKey: "op",
      apiSecret: "pass1",
      endpoint: "https://api.openprovider.eu/v1",
    });
  });

  it("keeps local profile and CSV account_id when a label-only update leaves account_id blank", () => {
    const original =
      "provider,account,password,email,account_id,endpoint,label\n" +
      "openprovider,op,pass1,op@example.com,333466,https://api.openprovider.eu/v1,OP\n";
    writeCsv("openprovider.csv", original);
    const id = createOpenProviderLiveAccount({
      label: "OP",
      loginName: "op",
      password: "pass1",
      email: "op@example.com",
      externalId: "333466",
      endpoint: "https://api.openprovider.eu/v1",
    });
    const columns = ["provider", "account", "label", "account_id"];
    const tableData = table(columns, [
      tableRow(columns, {
        provider: "openprovider",
        account: "op",
        label: "OP Renamed",
      }),
    ]);
    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.rows[0]).toMatchObject({
      action: "update",
      message: expect.stringContaining("仅账号显示名变化"),
    });
    const result = applyAccountPaste(database, config, accountsDirectory, {
      table: tableData,
      selectedRows: [1],
      expectedTargets: expectedTargetsFor(validated, [1]),
    });
    expect(result.applied).toMatchObject({ created: 0, updated: 1 });
    expect(readFileSync(csvPath("openprovider.csv"), "utf8")).toBe(
      "provider,account,password,email,account_id,endpoint,label\n" +
        "openprovider,op,pass1,op@example.com,333466,https://api.openprovider.eu/v1,OP Renamed\n",
    );
    const row = database.sqlite
      .prepare("SELECT profile_email, external_id, label FROM provider_accounts WHERE id = ?")
      .get(id) as { profile_email: string | null; external_id: string | null; label: string };
    expect(row).toEqual({
      profile_email: "op@example.com",
      external_id: "333466",
      label: "OP Renamed",
    });
  });

  it("fills missing credential columns from local credentials when updating only one field", () => {
    writeCsv(
      "spaceship.csv",
      "account,api_key,api_secret,label\nalice,old-key,old-secret,Alice Live\n",
    );
    const id = createLiveAccount({
      provider: "spaceship",
      label: "Alice Live",
      loginName: "alice",
      credentials: { apiKey: "old-key", apiSecret: "old-secret" },
    });
    const columns = ["provider", "account", "api_key"];
    const tableData = table(columns, [
      tableRow(columns, { provider: "spaceship", account: "alice", api_key: "new-key" }),
    ]);
    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.rows[0]).toMatchObject({
      action: "update",
      message: expect.stringContaining("凭据有明确变化"),
    });
    const result = applyAccountPaste(database, config, accountsDirectory, {
      table: tableData,
      selectedRows: [1],
      expectedTargets: expectedTargetsFor(validated, [1]),
    });
    expect(result.applied).toMatchObject({ created: 0, updated: 1 });
    expect(readFileSync(csvPath("spaceship.csv"), "utf8")).toBe(
      "account,api_key,api_secret,label,provider\n" +
        "alice,new-key,old-secret,Alice Live,spaceship\n",
    );
    expect(existingAccounts().find((item) => item.id === id)?.credentials).toMatchObject({
      apiKey: "new-key",
      apiSecret: "old-secret",
    });
    const row = database.sqlite
      .prepare("SELECT id, label FROM provider_accounts WHERE id = ?")
      .get(id) as { id: string; label: string };
    expect(row).toEqual({ id, label: "Alice Live" });
  });

  it("clears the old alternative token column when updating the other token field", () => {
    writeCsv("namesilo.csv", "account,api_key,api_token,label\nbob,old-key,old-token,Bob Live\n");
    const id = createLiveAccount({
      provider: "namesilo",
      label: "Bob Live",
      loginName: "bob",
      credentials: { apiKey: "old-key", apiSecret: "" },
    });
    const columns = ["provider", "account", "api_token"];
    const tableData = table(columns, [
      tableRow(columns, {
        provider: "namesilo",
        account: "bob",
        api_token: "new-token",
      }),
    ]);
    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.rows[0]).toMatchObject({
      action: "update",
      message: expect.stringContaining("凭据有明确变化"),
    });
    const result = applyAccountPaste(database, config, accountsDirectory, {
      table: tableData,
      selectedRows: [1],
      expectedTargets: expectedTargetsFor(validated, [1]),
    });
    expect(result.applied).toMatchObject({ created: 0, updated: 1 });
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(
      "account,api_key,api_token,label,provider\n" + "bob,,new-token,Bob Live,namesilo\n",
    );
    expect(existingAccounts().find((item) => item.id === id)?.credentials).toMatchObject({
      apiKey: "new-token",
      apiSecret: "",
    });
  });

  it("switches OpenProvider credentials and clears the conflicting old credential column", () => {
    writeCsv(
      "openprovider.csv",
      "provider,account,password,endpoint,email,account_id,label\n" +
        "openprovider,op,old-pass,https://api.openprovider.eu/v1,op@example.com,333466,OP\n",
    );
    const id = createOpenProviderLiveAccount({
      label: "OP",
      loginName: "op",
      password: "old-pass",
      email: "op@example.com",
      externalId: "333466",
      endpoint: "https://api.openprovider.eu/v1",
    });
    const columns = ["provider", "account", "api_token"];
    const tableData = table(columns, [
      tableRow(columns, { provider: "openprovider", account: "op", api_token: "token-new" }),
    ]);
    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.rows[0]).toMatchObject({
      action: "update",
      message: expect.stringContaining("凭据有明确变化"),
    });
    const result = applyAccountPaste(database, config, accountsDirectory, {
      table: tableData,
      selectedRows: [1],
      expectedTargets: expectedTargetsFor(validated, [1]),
    });
    expect(result.applied).toMatchObject({ created: 0, updated: 1 });
    expect(readFileSync(csvPath("openprovider.csv"), "utf8")).toBe(
      "provider,account,password,endpoint,email,account_id,label,api_token\n" +
        "openprovider,op,,https://api.openprovider.eu/v1,op@example.com,333466,OP,token-new\n",
    );
    expect(existingAccounts().find((item) => item.id === id)?.credentials).toMatchObject({
      apiKey: "token-new",
      apiSecret: "",
      endpoint: "https://api.openprovider.eu/v1",
    });
    const row = database.sqlite
      .prepare("SELECT profile_email, external_id, label FROM provider_accounts WHERE id = ?")
      .get(id) as { profile_email: string | null; external_id: string | null; label: string };
    expect(row).toEqual({ profile_email: "op@example.com", external_id: "333466", label: "OP" });
  });

  it("rejects non-selected-row subsets, stale targets and invalid selections without writing", () => {
    writeCsv("namesilo.csv", "account,password,api_key\nold,pass,old-key\n");
    const tableData = table(APPLY_COLUMNS, [
      tableRow(APPLY_COLUMNS, {
        provider: "namesilo",
        account: "old",
        password: "new-pass",
      }),
      tableRow(APPLY_COLUMNS, {
        provider: "namesilo",
        account: "new",
        password: "new-pass",
        api_key: "new-key",
      }),
    ]);
    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.rows.map((row) => row.action)).toEqual(["invalid", "create"]);
    expect(() =>
      applyAccountPaste(database, config, accountsDirectory, {
        table: tableData,
        selectedRows: [1],
        expectedTargets: expectedTargetsFor(validated, [1]),
      }),
    ).toThrowError(/不可应用/);

    const changedOriginal = "account,password,api_key\nold,pass,changed-key\n";
    writeCsv("namesilo.csv", changedOriginal);
    const staleValidation = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    const staleTarget = expectedTargetsFor(staleValidation, [2]);
    writeCsv("namesilo.csv", "account,password,api_key\nold,pass,old-key\n");
    expect(() =>
      applyAccountPaste(database, config, accountsDirectory, {
        table: tableData,
        selectedRows: [2],
        expectedTargets: staleTarget,
      }),
    ).toThrowError(AccountImportError);
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(
      "account,password,api_key\nold,pass,old-key\n",
    );
    expect(readdirSync(accountsDirectory)).toEqual(["namesilo.csv"]);
    expect(listAccountRows(database)).toHaveLength(0);
  });

  it("rolls back earlier files when a later write fails and rolls back files when the database fails", () => {
    const hostingerOriginal = "\uFEFFaccount,password,api_token\r\nold,old-pass,old-token\r\n";
    const namesiloOriginal = "account,password,api_key\nold,pass,old-key\n";
    writeCsv("hostiginer.csv", hostingerOriginal);
    writeCsv("namesilo.csv", namesiloOriginal);
    const aliceId = createLiveAccount({
      provider: "namesilo",
      label: "Old Label",
      loginName: "old",
      credentials: { apiKey: "old-key", apiSecret: "" },
    });
    const tableData = table(APPLY_COLUMNS, [
      tableRow(APPLY_COLUMNS, {
        provider: "hostinger",
        account: "new-host",
        api_token: "new-host-token",
      }),
      tableRow(APPLY_COLUMNS, {
        provider: "namesilo",
        account: "old",
        password: "new-pass",
        api_key: "new-key",
      }),
      tableRow(APPLY_COLUMNS, {
        provider: "spaceship",
        account: "new-space",
        api_key: "new-space-key",
        api_secret: "new-space-secret",
      }),
    ]);
    const validated = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    expect(validated.valid).toBe(true);
    const expectedTargets = expectedTargetsFor(validated, [1, 2, 3]);

    const originalRename = fs.renameSync.bind(fs);
    const renameSpy = vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (String(to) === csvPath("spaceship.csv")) {
        throw Object.assign(new Error("simulated rename failure"), { code: "EACCES" });
      }
      return originalRename(from, to);
    });
    try {
      expect(() =>
        applyAccountPaste(database, config, accountsDirectory, {
          table: tableData,
          selectedRows: [1, 2, 3],
          expectedTargets,
        }),
      ).toThrowError(/无法写入配置文件/);
    } finally {
      renameSpy.mockRestore();
    }
    expect(readFileSync(csvPath("hostiginer.csv"), "utf8")).toBe(hostingerOriginal);
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(namesiloOriginal);
    expect(fs.existsSync(csvPath("spaceship.csv"))).toBe(false);
    expect(readdirSync(accountsDirectory).sort()).toEqual(["hostiginer.csv", "namesilo.csv"]);
    expect(listAccountRows(database)).toHaveLength(1);

    const freshValidation = validateAccountPaste(accountsDirectory, tableData, existingAccounts());
    database.sqlite.exec(`
      CREATE TRIGGER fail_paste_account_update
      BEFORE UPDATE ON provider_accounts
      BEGIN
        SELECT RAISE(ABORT, 'forced paste account update failure');
      END;
    `);
    let failed: unknown = null;
    try {
      applyAccountPaste(database, config, accountsDirectory, {
        table: tableData,
        selectedRows: [1, 2, 3],
        expectedTargets: expectedTargetsFor(freshValidation, [1, 2, 3]),
      });
    } catch (error) {
      failed = error;
    } finally {
      database.sqlite.exec("DROP TRIGGER IF EXISTS fail_paste_account_update");
    }
    expect(failed).toBeInstanceOf(AccountImportError);
    expect((failed as AccountImportError).code).toBe("CONFIG_WRITE_FAILED");
    expect(String((failed as Error).message)).not.toContain("new-key");
    expect(readFileSync(csvPath("hostiginer.csv"), "utf8")).toBe(hostingerOriginal);
    expect(readFileSync(csvPath("namesilo.csv"), "utf8")).toBe(namesiloOriginal);
    expect(fs.existsSync(csvPath("spaceship.csv"))).toBe(false);
    expect(readdirSync(accountsDirectory).sort()).toEqual(["hostiginer.csv", "namesilo.csv"]);
    const accounts = listAccountRows(database);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.id).toBe(aliceId);
    expect(accounts[0]?.label).toBe("Old Label");
  });

  it("validates and applies through the authenticated no-store routes", async () => {
    const tableData = table(APPLY_COLUMNS, [
      tableRow(APPLY_COLUMNS, {
        provider: "spaceship",
        account: "route-user",
        label: "Route User",
        api_key: "route-key-secret",
        api_secret: "route-secret-secret",
      }),
    ]);
    const validated = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/paste/validate",
      headers,
      payload: { table: tableData },
    });
    expect(validated.statusCode).toBe(200);
    expect(validated.headers["cache-control"]).toBe("no-store");
    expect(validated.body).not.toContain("route-key-secret");
    const validation = validated.json() as AccountPasteValidation;
    expect(validation.rows[0]).toMatchObject({
      action: "create",
      provider: "spaceship",
      targetFile: "spaceship.csv",
    });

    const applied = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/paste/apply",
      headers,
      payload: {
        table: tableData,
        selectedRows: [1],
        expectedTargets: expectedTargetsFor(validation, [1]),
      },
    });
    expect(applied.statusCode).toBe(200);
    expect(applied.headers["cache-control"]).toBe("no-store");
    expect(applied.body).not.toContain("route-key-secret");
    const result = applied.json() as AccountPasteApplyResult;
    expect(result.applied).toMatchObject({ created: 1, updated: 0 });
    expect(result.applied.files[0]).toMatchObject({
      provider: "spaceship",
      targetFile: "spaceship.csv",
      backupFile: null,
      rows: 1,
      created: 1,
      updated: 0,
    });
    expect(result.list.files.map((file) => file.name)).toEqual(["spaceship.csv"]);
    expect(readFileSync(csvPath("spaceship.csv"), "utf8")).toContain("route-user");

    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/paste/validate",
      headers: { cookie: headers.cookie ?? "" },
      payload: { table: tableData },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("CSRF_INVALID");

    const invalidPayload = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/paste/validate",
      headers,
      payload: { table: { columns: [], rows: [] } },
    });
    expect(invalidPayload.statusCode).toBe(400);
    expect(invalidPayload.json().error.code).toBe("VALIDATION_ERROR");

    rmSync(accountsDirectory, { recursive: true, force: true });
    const missingDirectory = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/paste/validate",
      headers,
      payload: { table: tableData },
    });
    expect(missingDirectory.statusCode).toBe(404);
    expect(missingDirectory.json().error.code).toBe("CONFIG_NOT_FOUND");
  });
});
