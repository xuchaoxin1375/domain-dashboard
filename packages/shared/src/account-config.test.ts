import { describe, expect, it } from "vitest";
import {
  accountImportListSchema,
  accountImportResetRequestSchema,
  accountImportResetResultSchema,
  accountImportRowCreateRequestSchema,
  accountImportRowSaveResultSchema,
  accountImportRowUpdateRequestSchema,
  accountImportUploadApplyRequestSchema,
  accountImportUploadApplyResultSchema,
  accountImportUploadValidateRequestSchema,
  accountImportUploadValidationSchema,
  accountRemovalCandidateSchema,
  accountRemoveRequestSchema,
  accountRemoveResultSchema,
} from "./schemas.js";

describe("account config sync contracts", () => {
  it("defaults account removal requests to local-only removal", () => {
    expect(accountRemoveRequestSchema.parse({})).toEqual({});
    expect(accountRemoveRequestSchema.parse({ removeConfigRow: true })).toEqual({
      removeConfigRow: true,
    });
    expect(accountRemoveRequestSchema.parse({ verifyConfigAbsent: true })).toEqual({
      verifyConfigAbsent: true,
    });
    expect(
      accountRemoveRequestSchema.safeParse({ removeConfigRow: true, verifyConfigAbsent: true })
        .success,
    ).toBe(false);
    expect(accountRemoveRequestSchema.safeParse({ removeConfigRow: "true" }).success).toBe(false);
  });

  it("validates removal results and import list additions", () => {
    expect(
      accountRemoveResultSchema.parse({
        accountId: "account-1",
        label: "Alpha",
        provider: "spaceship",
        domainCount: 3,
        configRow: { removed: true, file: "spaceship.csv", row: 2 },
      }),
    ).toMatchObject({ configRow: { removed: true, row: 2 } });
    expect(
      accountRemoveResultSchema.parse({
        accountId: "account-1",
        label: "Alpha",
        provider: "spaceship",
        domainCount: 3,
        configRow: { removed: true, file: "spaceship.csv", row: 2 },
      }),
    ).not.toHaveProperty("origin");

    const candidate = {
      accountId: "account-2",
      provider: "hostinger",
      label: "Beta",
      status: "error",
      accountBlocked: true,
      domainCount: 12,
      lastListSyncAt: null,
    } as const;
    const list = accountImportListSchema.parse({
      directory: "/data/accounts",
      files: [
        {
          name: "hostiginer.csv",
          fileHash: "hash-1",
          provider: "hostinger",
          rows: [],
          preview: { columns: ["account", "api_token"], rows: [], maskedColumns: [1] },
          error: null,
        },
      ],
      removedAccounts: [candidate],
      removalBlockedReason: null,
      fingerprint: "abc123",
      resetPreview: { importableCount: 0, skippedCount: 0, blockedReason: null },
      localSummary: {
        accounts: 1,
        configAccounts: 1,
        mockAccounts: 0,
        domains: 12,
      },
    });
    expect(list.removedAccounts).toHaveLength(1);
    expect(list).not.toHaveProperty("unmanagedAccounts");
    expect(list.localSummary).not.toHaveProperty("manualAccounts");
    expect(list.files[0]?.fileHash).toBe("hash-1");
    expect(list.removalBlockedReason).toBeNull();
    expect(list.fingerprint).toBe("abc123");
    expect(accountImportResetRequestSchema.safeParse({ fingerprint: "abc123" }).success).toBe(true);
    expect(accountImportResetRequestSchema.safeParse({ fingerprint: "" }).success).toBe(false);
    expect(
      accountImportResetResultSchema.parse({
        importedCount: 2,
        skippedCount: 1,
        clearedAccounts: 3,
        clearedDomains: 5,
      }),
    ).toMatchObject({ importedCount: 2, clearedAccounts: 3 });
    expect(
      accountRemovalCandidateSchema.safeParse({
        accountId: "account-2",
        provider: "hostinger",
        label: "Beta",
        status: "error",
        accountBlocked: false,
        domainCount: -1,
        lastListSyncAt: null,
      }).success,
    ).toBe(false);
  });

  it("validates CSV row editing and row save results", () => {
    expect(
      accountImportRowCreateRequestSchema.safeParse({
        file: "namesilo.csv",
        fileHash: "hash-a",
        values: ["account", "", "key"],
      }).success,
    ).toBe(true);
    expect(
      accountImportRowUpdateRequestSchema.safeParse({
        file: "namesilo.csv",
        fileHash: "hash-a",
        row: 0,
        values: ["account", "", "key"],
      }).success,
    ).toBe(false);
    expect(
      accountImportRowUpdateRequestSchema.safeParse({
        file: "namesilo.csv",
        fileHash: "hash-a",
        row: 1,
        values: [],
      }).success,
    ).toBe(false);

    const list = accountImportListSchema.parse({
      directory: "/data/accounts",
      files: [],
      removedAccounts: [],
      removalBlockedReason: null,
      fingerprint: "abc123",
      resetPreview: { importableCount: 0, skippedCount: 0, blockedReason: null },
      localSummary: { accounts: 0, configAccounts: 0, mockAccounts: 0, domains: 0 },
    });
    expect(
      accountImportRowSaveResultSchema.parse({
        list,
        saved: { file: "namesilo.csv", row: 1, action: "created", accountId: "account-1" },
      }),
    ).toMatchObject({ saved: { row: 1, action: "created", accountId: "account-1" } });
    expect(
      accountImportRowSaveResultSchema.safeParse({
        list,
        saved: { file: "namesilo.csv", row: 1, action: "unchanged", accountId: null },
      }).success,
    ).toBe(true);
    expect(
      accountImportRowSaveResultSchema.safeParse({
        list,
        saved: { file: "namesilo.csv", row: 1, action: "deleted", accountId: null },
      }).success,
    ).toBe(false);
  });

  it("validates account configuration upload requests and results", () => {
    expect(
      accountImportUploadValidateRequestSchema.safeParse({
        uploads: [{ name: "spaceship.csv", contentBase64: "YSxiCg==" }],
      }).success,
    ).toBe(true);
    expect(accountImportUploadValidateRequestSchema.safeParse({ uploads: [] }).success).toBe(false);
    expect(
      accountImportUploadValidateRequestSchema.safeParse({
        uploads: [{ name: "spaceship.csv", contentBase64: "x".repeat(6_000_001) }],
      }).success,
    ).toBe(false);

    const applyRequest = {
      uploads: [{ name: "spaceship.csv", contentBase64: "YSxiCg==" }],
      expectedTargets: [{ file: "spaceship.csv", fileHash: null }],
    };
    expect(accountImportUploadApplyRequestSchema.safeParse(applyRequest).success).toBe(true);
    expect(
      accountImportUploadApplyRequestSchema.safeParse({
        ...applyRequest,
        expectedTargets: [],
      }).success,
    ).toBe(false);
    expect(
      accountImportUploadApplyRequestSchema.safeParse({
        ...applyRequest,
        expectedTargets: [
          { file: "spaceship.csv", fileHash: null },
          { file: "spaceship.csv", fileHash: "hash-a" },
        ],
      }).success,
    ).toBe(false);

    expect(
      accountImportUploadValidationSchema.parse({
        directory: "/data/accounts",
        valid: false,
        files: [
          {
            sourceName: "spaceship.csv",
            provider: "spaceship",
            targetFile: "spaceship.csv",
            targetExists: true,
            targetFileHash: "abc123",
            backupFile: "spaceship.csv.2026-12-21.bak",
            rowCount: 1,
            columns: ["account", "api_key", "api_secret"],
            valid: false,
            errors: [{ row: 1, message: "缺少 api_key 或 api_secret。" }],
          },
        ],
        errors: [],
      }),
    ).toMatchObject({ valid: false, files: [{ provider: "spaceship" }] });

    expect(
      accountImportUploadApplyResultSchema.parse({
        applied: [
          {
            sourceName: "spaceship.csv",
            provider: "spaceship",
            targetFile: "spaceship.csv",
            backupFile: null,
            rows: 0,
            created: true,
          },
        ],
        list: {
          directory: "/data/accounts",
          files: [],
          removedAccounts: [],
          removalBlockedReason: null,
          fingerprint: "abc123",
          resetPreview: { importableCount: 0, skippedCount: 0, blockedReason: null },
          localSummary: {
            accounts: 0,
            configAccounts: 0,
            mockAccounts: 0,
            domains: 0,
          },
        },
      }),
    ).toMatchObject({ applied: [{ created: true }] });
  });
});
