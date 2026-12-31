import fs, {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AccountImportUpload, AccountImportUploadValidation } from "@domain-dashboard/shared";
import type { FastifyInstance } from "fastify";
import { strToU8, zipSync } from "fflate";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { type AppDatabase, closeDatabase, openDatabase } from "../src/db/client.js";
import { AccountImportError, readImportDirectory } from "../src/import/account-directory.js";
import {
  applyAccountConfigUpload,
  backupFileNameFor,
  localDateStamp,
  validateAccountConfigUpload,
} from "../src/import/account-upload.js";
import { checkAccountsDirectory } from "../src/settings/directory.js";

function upload(name: string, content: string | Buffer): AccountImportUpload {
  return {
    name,
    contentBase64: Buffer.isBuffer(content)
      ? content.toString("base64")
      : Buffer.from(content, "utf8").toString("base64"),
  };
}

function makeZip(entries: Record<string, string | Buffer>): Buffer {
  const input: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(entries)) {
    input[name] = typeof content === "string" ? strToU8(content) : new Uint8Array(content);
  }
  return Buffer.from(zipSync(input));
}

function centralDirectoryOffset(zip: Buffer): number {
  const signature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  const index = zip.indexOf(signature);
  if (index < 0) throw new Error("central directory not found");
  return index;
}

function eocdOffset(zip: Buffer): number {
  const signature = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const index = zip.lastIndexOf(signature);
  if (index < 0) throw new Error("EOCD not found");
  return index;
}

function firstFileErrors(result: AccountImportUploadValidation): string[] {
  const file = result.files[0];
  if (!file) throw new Error("missing validated file");
  return file.errors.map((error) => error.message);
}

function expectInvalidFile(
  name: string,
  content: string | Buffer,
  pattern: RegExp,
  providerDirectory = "",
): AccountImportUploadValidation {
  const directory = providerDirectory || mkdtempSync(path.join(tmpdir(), "dd-upload-invalid-"));
  try {
    const result = validateAccountConfigUpload(directory, [upload(name, content)]);
    expect(result.valid).toBe(false);
    expect(result.files[0]?.valid).toBe(false);
    expect(firstFileErrors(result).join(" ")).toMatch(pattern);
    return result;
  } finally {
    if (!providerDirectory) rmSync(directory, { recursive: true, force: true });
  }
}

describe("account config upload validation service", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), "dd-account-upload-"));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it("accepts all supported providers, extra columns, header-only files and provider columns", () => {
    const uploads: AccountImportUpload[] = [
      upload(
        "spaceship.csv",
        "account,api_key,api_secret,email,email_password,password,name,address,phone\nA,key-s,secret-s,a@example.com,mail-pass,login-pass,A Name,Addr,123\n",
      ),
      upload("hostiginer.csv", "account,password,api_token\nB,pass-b,token-b\n"),
      upload(
        "openprovider.csv",
        "account,password,endpoint\nC,pass-c,api.openprovider.eu/v1/auth/login\n",
      ),
      upload("namesilo.csv", "account,password,api_key\nD,pass-d,key-d\n"),
      upload(
        "wix.csv",
        "account,password,api_key,account_id,domains\nE,pass-e,key-e,wix-account-1,example.com;shop.example.net\n",
      ),
      upload("ultahost.csv", "account,api_key\n"),
      upload("dynadot.csv", "account,api_key,api_secret\nF,key-f,secret-f\n"),
    ];
    const result = validateAccountConfigUpload(directory, uploads);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.files.map((file) => file.provider)).toEqual([
      "spaceship",
      "hostinger",
      "openprovider",
      "namesilo",
      "wix",
      "ultahost",
      "dynadot",
    ]);
    for (const file of result.files) {
      expect(file.valid).toBe(true);
      expect(file.targetExists).toBe(false);
      expect(file.targetFileHash).toBeNull();
      expect(file.backupFile).toBeNull();
    }
    expect(result.files.find((file) => file.provider === "ultahost")?.rowCount).toBe(0);
    expect(result.files.find((file) => file.provider === "spaceship")?.columns).toContain(
      "email_password",
    );

    const viaProviderColumn = validateAccountConfigUpload(directory, [
      upload(
        "export.csv",
        "provider,label,account,password,api_key\nNameSilo,Label-D,user-d,pass-d,key-d\n",
      ),
    ]);
    expect(viaProviderColumn.valid).toBe(true);
    expect(viaProviderColumn.files[0]).toMatchObject({
      provider: "namesilo",
      targetFile: "namesilo.csv",
      rowCount: 1,
    });
  });

  it("rejects missing required columns, empty headers, duplicate normalized headers and provider conflicts", () => {
    expectInvalidFile("spaceship.csv", "account,api_key\nA,key\n", /缺少必需字段.*api_secret/);
    expectInvalidFile("hostinger.csv", "account,api_secret\nA,secret\n", /缺少必需字段.*api_token/);
    expectInvalidFile(
      "openprovider.csv",
      "account,endpoint\nuser,api.openprovider.eu\n",
      /缺少必需字段.*password 或 api_token/,
    );
    expectInvalidFile("namesilo.csv", "label,password\nLabel,pass\n", /缺少必需字段.*api_key/);
    expectInvalidFile(
      "spaceship.csv",
      "label,api_key,api_secret\nLabel,key,secret\n",
      /缺少必需字段.*account/,
    );
    expectInvalidFile("ultahost.csv", "account,password\nuser,pass\n", /缺少必需字段.*api_key/);
    expectInvalidFile(
      "dynadot.csv",
      "account,api_key\nuser,key-only\n",
      /缺少必需字段.*api_secret/,
    );
    const wixWithoutDomains = validateAccountConfigUpload(directory, [
      upload("wix.csv", "account,api_key,account_id\nuser,key,id\n"),
    ]);
    expect(wixWithoutDomains.valid).toBe(true);
    expect(wixWithoutDomains.files[0]).toMatchObject({
      provider: "wix",
      targetFile: "wix.csv",
      rowCount: 1,
    });
    expectInvalidFile(
      "spaceship.csv",
      "account,,api_key,api_secret\nA,note,key,secret\n",
      /表头第 2 列名称为空/,
    );
    expectInvalidFile(
      "spaceship.csv",
      "account,api_key,apiKey,api_secret\nA,key-a,key-b,secret\n",
      /列名重复/,
    );
    expectInvalidFile(
      "unknown-file.csv",
      "account,api_key,api_secret\nA,key,secret\n",
      /无法识别注册商/,
    );
    expectInvalidFile(
      "spaceship.csv",
      "provider,account,api_key,api_secret\nwix,A,key,secret\n",
      /二者冲突/,
    );
    expectInvalidFile(
      "mixed.csv",
      "provider,account,password,api_key\nnamesilo,A,pass,key\nhostinger,B,pass,token\n",
      /多个注册商/,
    );
    expectInvalidFile(
      "spaceship.csv",
      "provider,account,api_key,api_secret\nmystery,A,key,secret\n",
      /provider 列值不是受支持的注册商/,
    );
    expectInvalidFile("spaceship.csv", "", /CSV 为空或没有表头/);
    expectInvalidFile(
      "spaceship.csv",
      Buffer.from([0x61, 0x2c, 0x62, 0x0a, 0xff, 0xfe]),
      /不是有效的 UTF-8 文本或包含 NUL 字节/,
    );
    expectInvalidFile(
      "spaceship.csv",
      "account,api_key,api_secret\nA,key\u0000x,secret\n",
      /不是有效的 UTF-8 文本或包含 NUL 字节/,
    );
  });

  it("validates rows, row error limits and never leaks cell secrets in validation output", () => {
    expectInvalidFile(
      "spaceship.csv",
      "label,account,api_key,api_secret\nDup,a,key-a,secret-a\nDup2, A ,key-b,secret-b\n",
      /同一文件中账号重复/,
    );
    expectInvalidFile(
      "spaceship.csv",
      `label,account,api_key,api_secret\n${"x".repeat(81)},a,key,secret\n`,
      /账号显示名（label）超过 80 字符/,
    );
    const sameLabelDifferentAccount = validateAccountConfigUpload(directory, [
      upload(
        "spaceship.csv",
        "label,account,api_key,api_secret\nDup,a,key-a,secret-a\nDup,b,key-b,secret-b\n",
      ),
    ]);
    expect(sameLabelDifferentAccount.valid).toBe(true);
    expectInvalidFile(
      "namesilo.csv",
      "account,api_key\nA,key,extra\n",
      /列数与表头不一致.*表头 2 列.*3 列/,
    );
    expectInvalidFile(
      "openprovider.csv",
      "account,password,endpoint\nuser,pass,evil.example.com\n",
      /endpoint 主机不受支持/,
    );
    expectInvalidFile(
      "wix.csv",
      "account,api_key,account_id,domains\nA,key,id,not-a-domain\n",
      /domains 含无效域名/,
    );
    const manyDomains = Array.from({ length: 1001 }, (_, index) => `d${index}.example.com`).join(
      ";",
    );
    expectInvalidFile(
      "wix.csv",
      `account,api_key,account_id,domains\nA,key,id,${manyDomains}\n`,
      /domains 最多支持 1000 个域名/,
    );

    const rows = Array.from({ length: 25 }, (_, index) => `User${index + 1},`).join("\n");
    const capped = validateAccountConfigUpload(directory, [
      upload("namesilo.csv", `account,api_key\n${rows}\n`),
    ]);
    const file = capped.files[0];
    expect(file?.errors).toHaveLength(21);
    expect(file?.errors.slice(0, 20).every((error) => error.row !== null)).toBe(true);
    expect(file?.errors[20]).toEqual({
      row: null,
      message: "另有 5 条行级错误未显示。",
    });

    const withSecrets = validateAccountConfigUpload(directory, [
      upload(
        "spaceship.csv",
        "account,api_key,api_secret,email_password\nAlpha,very-secret-key,very-secret-value,mail-secret\nBeta,another-key,,mail-secret-2\n",
      ),
      upload(
        "openprovider.csv",
        "account,password,endpoint\nuser@example.com,op-secret-password,https://evil.example/login\n",
      ),
    ]);
    expect(withSecrets.valid).toBe(false);
    const serialized = JSON.stringify(withSecrets);
    for (const secret of [
      "very-secret-key",
      "very-secret-value",
      "mail-secret",
      "another-key",
      "op-secret-password",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).not.toContain("Alpha");
  });

  it("handles folder-like names, ZIP archives, ignored entries and archive limits", () => {
    const zip = makeZip({
      "configs/hostinger.csv": "account,password,api_token\nHost,pass,token\n",
      "nested/namesilo.csv": "account,api_key\nSilo,key\n",
      "docs/readme.txt": "ignored",
      "__MACOSX/nested/._namesilo.csv": "ignored resource fork",
      "nested/._spaceship.csv": "account,api_key,api_secret\nIgnored,key,secret\n",
    });
    const result = validateAccountConfigUpload(directory, [upload("bundle.zip", zip)]);
    expect(result.valid).toBe(true);
    expect(result.files.map((file) => file.sourceName)).toEqual([
      "configs/hostinger.csv",
      "nested/namesilo.csv",
    ]);
    expect(result.files.map((file) => file.targetFile)).toEqual(["hostinger.csv", "namesilo.csv"]);

    const folderResult = validateAccountConfigUpload(directory, [
      upload("folder/sub/spaceship.csv", "account,api_key,api_secret\nA,key,secret\n"),
    ]);
    expect(folderResult.valid).toBe(true);
    expect(folderResult.files[0]?.sourceName).toBe("folder/sub/spaceship.csv");
    expect(folderResult.files[0]?.targetFile).toBe("spaceship.csv");

    expect(() =>
      validateAccountConfigUpload(directory, [
        upload("dir1/spaceship.csv", "account,api_key,api_secret\nA,key,secret\n"),
        upload("dir2/spaceship.csv", "account,api_key,api_secret\nB,key,secret\n"),
      ]),
    ).toThrow(/重复的 CSV 文件名/);

    expect(() =>
      validateAccountConfigUpload(directory, [
        {
          name: "spaceship.csv",
          contentBase64: "not valid base64!!!",
        },
      ]),
    ).toThrow(/Base64/);
    expect(() => validateAccountConfigUpload(directory, [upload("notes.txt", "hello")])).toThrow(
      /仅支持 \.csv 文件或 \.zip/,
    );
    expect(() =>
      validateAccountConfigUpload(directory, [
        upload("big.csv", Buffer.alloc(1024 * 1024 + 1, "a")),
      ]),
    ).toThrow(/超过 1 MiB/);
    expect(() =>
      validateAccountConfigUpload(
        directory,
        Array.from({ length: 5 }, (_, index) =>
          upload(`${index}.csv`, Buffer.alloc(900 * 1024, "a")),
        ),
      ),
    ).toThrow(/总大小超过 4 MiB/);
    expect(() =>
      validateAccountConfigUpload(
        directory,
        Array.from({ length: 51 }, (_, index) => upload(`f${index}.csv`, "a\n")),
      ),
    ).toThrow(/最多上传 50 个 CSV/);

    expect(() =>
      validateAccountConfigUpload(directory, [
        upload("big.zip", Buffer.alloc(4 * 1024 * 1024 + 1)),
      ]),
    ).toThrow(/超过 4 MiB/);
    expect(() =>
      validateAccountConfigUpload(directory, [upload("bad.zip", Buffer.from("nope"))]),
    ).toThrow(/ZIP/);
    expect(() =>
      validateAccountConfigUpload(directory, [upload("empty.zip", makeZip({ "readme.txt": "x" }))]),
    ).toThrow(/没有可导入的 CSV/);
    expect(() =>
      validateAccountConfigUpload(directory, [
        upload("escape.zip", makeZip({ "../evil.csv": "account,api_key\nA,k\n" })),
      ]),
    ).toThrow(/不安全/);
    const encryptedZip = makeZip({ "spaceship.csv": "account,api_key,api_secret\nA,k,s\n" });
    const encryptedOffset = centralDirectoryOffset(encryptedZip);
    encryptedZip.writeUInt16LE(
      encryptedZip.readUInt16LE(encryptedOffset + 8) | 0x0001,
      encryptedOffset + 8,
    );
    expect(() =>
      validateAccountConfigUpload(directory, [upload("encrypted.zip", encryptedZip)]),
    ).toThrow(/加密/);
    const zip64 = makeZip({ "spaceship.csv": "account,api_key,api_secret\nA,k,s\n" });
    zip64.writeUInt16LE(0xffff, eocdOffset(zip64) + 10);
    expect(() => validateAccountConfigUpload(directory, [upload("zip64.zip", zip64)])).toThrow(
      /ZIP64/,
    );
    const bomb = makeZip({ "spaceship.csv": "account,api_key,api_secret\nA,k,s\n" });
    bomb.writeUInt32LE(33 * 1024 * 1024, centralDirectoryOffset(bomb) + 24);
    expect(() => validateAccountConfigUpload(directory, [upload("bomb.zip", bomb)])).toThrow(
      /解压后总大小超过限制/,
    );
    const tooManyEntries = makeZip(
      Object.fromEntries(Array.from({ length: 201 }, (_, index) => [`f${index}.txt`, "x"])),
    );
    expect(() =>
      validateAccountConfigUpload(directory, [upload("many.zip", tooManyEntries)]),
    ).toThrow(/条目过多/);
  });

  it("resolves unique existing targets, canonical new targets, conflicts and duplicate batch targets", () => {
    writeFileSync(
      path.join(directory, "hostiginer.csv"),
      "account,password,api_token\nExisting,pass,token\n",
      "utf8",
    );
    const today = localDateStamp();
    const hostinger = validateAccountConfigUpload(directory, [
      upload("hostinger.csv", "account,password,api_token\nNew,pass2,token2\n"),
    ]);
    expect(hostinger.valid).toBe(true);
    expect(hostinger.files[0]).toMatchObject({
      provider: "hostinger",
      targetFile: "hostiginer.csv",
      targetExists: true,
      backupFile: `hostiginer.csv.${today}.bak`,
    });
    const existingFile = readImportDirectory(directory, []).find(
      (file) => file.name === "hostiginer.csv",
    );
    expect(hostinger.files[0]?.targetFileHash).toBe(existingFile?.contentHash);

    writeFileSync(path.join(directory, `hostiginer.csv.${today}.bak`), "older backup", "utf8");
    const secondPrediction = validateAccountConfigUpload(directory, [
      upload("hostinger.csv", "account,password,api_token\nNew,pass2,token2\n"),
    ]);
    expect(secondPrediction.files[0]?.backupFile).toBe(`hostiginer.csv.${today}-2.bak`);

    const fresh = validateAccountConfigUpload(directory, [
      upload("spaceship.csv", "account,api_key,api_secret\nNew,key,secret\n"),
    ]);
    expect(fresh.files[0]).toMatchObject({
      provider: "spaceship",
      targetFile: "spaceship.csv",
      targetExists: false,
      targetFileHash: null,
      backupFile: null,
    });

    writeFileSync(
      path.join(directory, "spaceship.csv"),
      "provider,account,api_key\nwix,A,key\n",
      "utf8",
    );
    const occupied = validateAccountConfigUpload(directory, [
      upload("spaceship.csv", "account,api_key,api_secret\nNew,key,secret\n"),
    ]);
    expect(occupied.valid).toBe(false);
    expect(firstFileErrors(occupied).join(" ")).toMatch(/已被占用/);

    const conflictDir = mkdtempSync(path.join(tmpdir(), "dd-upload-target-"));
    try {
      writeFileSync(
        path.join(conflictDir, "hostinger.csv"),
        "account,password,api_token\nOne,pass,token\n",
        "utf8",
      );
      writeFileSync(
        path.join(conflictDir, "hostiginer.csv"),
        "account,password,api_token\nTwo,pass2,token2\n",
        "utf8",
      );
      const multiple = validateAccountConfigUpload(conflictDir, [
        upload("hostinger.csv", "account,password,api_token\nNew,pass3,token3\n"),
      ]);
      expect(firstFileErrors(multiple).join(" ")).toMatch(/存在多个 Hostinger CSV/);

      writeFileSync(
        path.join(conflictDir, "mixed.csv"),
        "provider,account,password,api_key\nnamesilo,A,pass,key\nhostinger,B,pass,token\n",
        "utf8",
      );
      const mixed = validateAccountConfigUpload(conflictDir, [
        upload("namesilo.csv", "account,api_key\nC,key-c\n"),
      ]);
      expect(firstFileErrors(mixed).join(" ")).toMatch(/包含 NameSilo 行但不是单一/);

      const brokenDir = mkdtempSync(path.join(tmpdir(), "dd-upload-broken-"));
      try {
        writeFileSync(path.join(brokenDir, "wix.csv"), "", "utf8");
        const damaged = validateAccountConfigUpload(brokenDir, [
          upload("wix.csv", "account,api_key,account_id,domains\nA,key,id,example.com\n"),
        ]);
        expect(firstFileErrors(damaged).join(" ")).toMatch(/属于 Wix 但无法解析/);
      } finally {
        rmSync(brokenDir, { recursive: true, force: true });
      }
    } finally {
      rmSync(conflictDir, { recursive: true, force: true });
    }

    const duplicateDir = mkdtempSync(path.join(tmpdir(), "dd-upload-duplicate-"));
    try {
      const duplicate = validateAccountConfigUpload(duplicateDir, [
        upload("first.csv", "provider,account,api_key,api_secret\nspaceship,First,key1,secret1\n"),
        upload(
          "second.csv",
          "provider,account,api_key,api_secret\nspaceship,Second,key2,secret2\n",
        ),
      ]);
      expect(duplicate.valid).toBe(false);
      expect(duplicate.errors.join(" ")).toMatch(/多个上传文件指向同一目标文件 spaceship\.csv/);
      expect(duplicate.files.map((file) => file.targetFile)).toEqual([
        "spaceship.csv",
        "spaceship.csv",
      ]);
    } finally {
      rmSync(duplicateDir, { recursive: true, force: true });
    }
  });

  it("validates read-only, applies exact bytes, keeps backups with day suffixes and ignores .bak files", () => {
    const originalBytes = Buffer.from(
      '\uFEFFaccount,password,api_token\r\nold,user-pass,"old,quoted"\r\n',
      "utf8",
    );
    writeFileSync(path.join(directory, "hostiginer.csv"), originalBytes);
    const targetPath = path.join(directory, "hostiginer.csv");
    const originalMode = statSync(targetPath).mode;
    const nextBytes = Buffer.from(
      '\uFEFFaccount,password,api_token\r\nnew,new-pass,"new,quoted"\r\n',
      "utf8",
    );
    const nextUpload = upload("hostinger.csv", nextBytes);

    const validation = validateAccountConfigUpload(directory, [nextUpload]);
    expect(validation.valid).toBe(true);
    expect(readFileSync(targetPath)).toEqual(originalBytes);
    expect(readdirSync(directory)).toEqual(["hostiginer.csv"]);

    const expectedTargets = validation.files.map((file) => ({
      file: file.targetFile as string,
      fileHash: file.targetFileHash,
    }));
    const applied = applyAccountConfigUpload(directory, {
      uploads: [nextUpload],
      expectedTargets,
    });
    const today = localDateStamp();
    expect(applied).toEqual([
      {
        sourceName: "hostinger.csv",
        provider: "hostinger",
        targetFile: "hostiginer.csv",
        backupFile: `hostiginer.csv.${today}.bak`,
        rows: 1,
        created: false,
      },
    ]);
    expect(readFileSync(targetPath)).toEqual(nextBytes);
    const firstBackup = path.join(directory, `hostiginer.csv.${today}.bak`);
    expect(readFileSync(firstBackup)).toEqual(originalBytes);
    if (process.platform !== "win32") {
      expect(statSync(firstBackup).mode).toBe(originalMode);
    }
    expect(readImportDirectory(directory, []).map((file) => file.name)).toEqual(["hostiginer.csv"]);
    expect(checkAccountsDirectory(directory).csvFileCount).toBe(1);
    expect(readdirSync(directory).sort()).toEqual(
      ["hostiginer.csv", `hostiginer.csv.${today}.bak`].sort(),
    );

    const secondBytes = Buffer.from("account,password,api_token\nthird,p3,t3\n", "utf8");
    const secondValidation = validateAccountConfigUpload(directory, [
      upload("hostinger.csv", secondBytes),
    ]);
    expect(secondValidation.files[0]?.backupFile).toBe(`hostiginer.csv.${today}-2.bak`);
    const secondApplied = applyAccountConfigUpload(directory, {
      uploads: [upload("hostinger.csv", secondBytes)],
      expectedTargets: [
        {
          file: "hostiginer.csv",
          fileHash: secondValidation.files[0]?.targetFileHash as string,
        },
      ],
    });
    expect(secondApplied[0]?.backupFile).toBe(`hostiginer.csv.${today}-2.bak`);
    expect(readFileSync(path.join(directory, `hostiginer.csv.${today}-2.bak`))).toEqual(nextBytes);
    expect(readFileSync(firstBackup)).toEqual(originalBytes);

    const thirdBytes = Buffer.from("account,password,api_token\nfourth,p4,t4\n", "utf8");
    const thirdValidation = validateAccountConfigUpload(directory, [
      upload("hostinger.csv", thirdBytes),
    ]);
    const thirdApplied = applyAccountConfigUpload(directory, {
      uploads: [upload("hostinger.csv", thirdBytes)],
      expectedTargets: [
        {
          file: "hostiginer.csv",
          fileHash: thirdValidation.files[0]?.targetFileHash as string,
        },
      ],
    });
    expect(thirdApplied[0]?.backupFile).toBe(`hostiginer.csv.${today}-3.bak`);
    expect(readFileSync(targetPath)).toEqual(thirdBytes);
    expect(checkAccountsDirectory(directory).csvFileCount).toBe(1);

    const freshDir = mkdtempSync(path.join(tmpdir(), "dd-upload-new-"));
    try {
      const newBytes = Buffer.from("account,api_key,api_secret\nNew,k,s\n", "utf8");
      const newUpload = upload("spaceship.csv", newBytes);
      const newValidation = validateAccountConfigUpload(freshDir, [newUpload]);
      expect(newValidation.files[0]).toMatchObject({
        targetFile: "spaceship.csv",
        targetExists: false,
        targetFileHash: null,
        backupFile: null,
      });
      const newApplied = applyAccountConfigUpload(freshDir, {
        uploads: [newUpload],
        expectedTargets: [{ file: "spaceship.csv", fileHash: null }],
      });
      expect(newApplied).toEqual([
        {
          sourceName: "spaceship.csv",
          provider: "spaceship",
          targetFile: "spaceship.csv",
          backupFile: null,
          rows: 1,
          created: true,
        },
      ]);
      expect(readFileSync(path.join(freshDir, "spaceship.csv"))).toEqual(newBytes);
      expect(readdirSync(freshDir)).toEqual(["spaceship.csv"]);
    } finally {
      rmSync(freshDir, { recursive: true, force: true });
    }
  });

  it("rejects stale expected targets, changes and invalid uploads without writing", () => {
    writeFileSync(
      path.join(directory, "namesilo.csv"),
      "account,password,api_key\nOld,pass,old-key\n",
      "utf8",
    );
    const next = upload("namesilo.csv", "account,password,api_key\nNew,pass,new-key\n");
    const validation = validateAccountConfigUpload(directory, [next]);
    const expectedHash = validation.files[0]?.targetFileHash as string;

    expect(() =>
      applyAccountConfigUpload(directory, {
        uploads: [next],
        expectedTargets: [{ file: "namesilo.csv", fileHash: "stale-hash" }],
      }),
    ).toThrowError(AccountImportError);
    expect(() =>
      applyAccountConfigUpload(directory, {
        uploads: [next],
        expectedTargets: [{ file: "namesilo.csv", fileHash: "stale-hash" }],
      }),
    ).toThrowError(/已变化/);

    const changedContent = "account,password,api_key\nChanged,pass,changed-key\n";
    writeFileSync(path.join(directory, "namesilo.csv"), changedContent, "utf8");
    expect(() =>
      applyAccountConfigUpload(directory, {
        uploads: [next],
        expectedTargets: [{ file: "namesilo.csv", fileHash: expectedHash }],
      }),
    ).toThrowError(/已变化/);
    expect(readFileSync(path.join(directory, "namesilo.csv"), "utf8")).toBe(changedContent);
    expect(readdirSync(directory)).toEqual(["namesilo.csv"]);

    const invalidUpload = upload("namesilo.csv", "account,password,api_key\nNew,,\n");
    expect(() =>
      applyAccountConfigUpload(directory, {
        uploads: [invalidUpload],
        expectedTargets: [
          {
            file: "namesilo.csv",
            fileHash:
              validateAccountConfigUpload(directory, [invalidUpload]).files[0]?.targetFileHash ??
              null,
          },
        ],
      }),
    ).toThrowError(/上传配置校验失败/);
    expect(readFileSync(path.join(directory, "namesilo.csv"), "utf8")).toBe(changedContent);

    const newUpload = upload("spaceship.csv", "account,api_key,api_secret\nA,key,secret\n");
    const newValidation = validateAccountConfigUpload(directory, [newUpload]);
    expect(newValidation.valid).toBe(true);
    writeFileSync(
      path.join(directory, "spaceship.csv"),
      "account,api_key,api_secret\nOther,key,secret\n",
      "utf8",
    );
    expect(() =>
      applyAccountConfigUpload(directory, {
        uploads: [newUpload],
        expectedTargets: [{ file: "spaceship.csv", fileHash: null }],
      }),
    ).toThrowError(/已变化/);
    expect(readFileSync(path.join(directory, "spaceship.csv"), "utf8")).toContain("Other");
  });

  it("rolls back earlier files when a later write fails and does not overwrite on backup failure", () => {
    writeFileSync(path.join(directory, "namesilo.csv"), "account,api_key\nOld,old-key\n", "utf8");
    const namesiloUpload = upload("namesilo.csv", "account,api_key\nNew,new-key\n");
    const spaceshipUpload = upload("spaceship.csv", "account,api_key,api_secret\nNew,key,secret\n");
    const validation = validateAccountConfigUpload(directory, [namesiloUpload, spaceshipUpload]);
    expect(validation.valid).toBe(true);
    const expectedTargets = validation.files.map((file) => ({
      file: file.targetFile as string,
      fileHash: file.targetFileHash,
    }));

    const originalRename = fs.renameSync.bind(fs);
    const renameSpy = vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (String(to) === path.join(directory, "spaceship.csv")) {
        throw Object.assign(new Error("simulated rename failure"), { code: "EACCES" });
      }
      return originalRename(from, to);
    });
    try {
      expect(() =>
        applyAccountConfigUpload(directory, {
          uploads: [namesiloUpload, spaceshipUpload],
          expectedTargets,
        }),
      ).toThrowError(/无法写入配置文件/);
    } finally {
      renameSpy.mockRestore();
    }
    expect(readFileSync(path.join(directory, "namesilo.csv"), "utf8")).toBe(
      "account,api_key\nOld,old-key\n",
    );
    expect(readdirSync(directory)).toEqual(["namesilo.csv"]);

    const originalOpen = fs.openSync.bind(fs);
    const backupSpy = vi.spyOn(fs, "openSync").mockImplementation((...args) => {
      const [target] = args;
      if (String(target).includes(".bak")) {
        throw Object.assign(new Error("simulated backup failure"), { code: "EACCES" });
      }
      return (originalOpen as (...inner: Parameters<typeof fs.openSync>) => number)(...args);
    });
    try {
      expect(() =>
        applyAccountConfigUpload(directory, {
          uploads: [namesiloUpload],
          expectedTargets: [expectedTargets[0] as { file: string; fileHash: string | null }],
        }),
      ).toThrowError(/无法创建备份文件/);
    } finally {
      backupSpy.mockRestore();
    }
    expect(readFileSync(path.join(directory, "namesilo.csv"), "utf8")).toBe(
      "account,api_key\nOld,old-key\n",
    );
    expect(readdirSync(directory)).toEqual(["namesilo.csv"]);

    const logged: Array<{ details: Record<string, unknown>; message: string }> = [];
    const rollbackRename = fs.renameSync.bind(fs);
    let failedTargetWrite = false;
    const firstFailSpy = vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (!failedTargetWrite && String(to).endsWith("spaceship.csv")) {
        failedTargetWrite = true;
        throw Object.assign(new Error("simulated write failure"), { code: "EACCES" });
      }
      if (
        failedTargetWrite &&
        String(from).includes(".tmp") &&
        String(to).endsWith("namesilo.csv")
      ) {
        throw Object.assign(new Error("simulated rollback failure"), { code: "EACCES" });
      }
      return rollbackRename(from, to);
    });
    try {
      const rollbackValidation = validateAccountConfigUpload(directory, [
        namesiloUpload,
        spaceshipUpload,
      ]);
      expect(() =>
        applyAccountConfigUpload(
          directory,
          {
            uploads: [namesiloUpload, spaceshipUpload],
            expectedTargets: rollbackValidation.files.map((file) => ({
              file: file.targetFile as string,
              fileHash: file.targetFileHash,
            })),
          },
          {
            error: (details, message) => logged.push({ details, message }),
          },
        ),
      ).toThrowError(/无法写入配置文件/);
    } finally {
      firstFailSpy.mockRestore();
    }
    expect(logged).toHaveLength(1);
    expect(logged[0]?.message).toBe("Account config upload rollback failed");
    expect(logged[0]?.details).toMatchObject({ targetFile: "namesilo.csv" });
    expect(logged[0]?.details).toHaveProperty("backupFile");
    expect(JSON.stringify(logged)).not.toContain("new-key");
  });

  it("uses the documented backup naming helper", () => {
    const date = new Date(2026, 11, 21, 10, 30, 0);
    expect(backupFileNameFor("spaceship.csv", date, 1)).toBe("spaceship.csv.2026-12-21.bak");
    expect(backupFileNameFor("spaceship.csv", date, 2)).toBe("spaceship.csv.2026-12-21-2.bak");
    expect(backupFileNameFor("spaceship.csv", date, 10)).toBe("spaceship.csv.2026-12-21-10.bak");
  });
});

describe("account config upload routes", () => {
  const root = mkdtempSync(path.join(tmpdir(), "dd-upload-routes-"));
  const accountsDirectory = path.join(root, "accounts");
  const config: AppConfig = {
    host: "127.0.0.1",
    port: 0,
    portAuto: true,
    dataDir: root,
    dbPath: path.join(root, "test.sqlite"),
    sessionSecret: "test-session-secret-test-session-secret",
    masterKey: Buffer.alloc(32, 19),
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
    rmSync(accountsDirectory, { recursive: true, force: true });
    mkdirSync(accountsDirectory, { recursive: true });
    database.sqlite.prepare("DELETE FROM domains").run();
    database.sqlite.prepare("DELETE FROM provider_accounts").run();
  });

  afterAll(async () => {
    await app.close();
    closeDatabase(database);
    rmSync(root, { recursive: true, force: true });
  });

  it("validates read-only, applies via hash-checked request, keeps DB untouched and refreshes list", async () => {
    const original = "account,api_key,api_secret\nOldAccount,old-key-value,old-secret-value\n";
    writeFileSync(path.join(accountsDirectory, "spaceship.csv"), original, "utf8");
    const replacement = "account,api_key,api_secret\nNewAccount,new-key-value,new-secret-value\n";
    const uploads = [upload("spaceship.csv", replacement)];

    const validated = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/validate",
      headers,
      payload: { uploads },
    });
    expect(validated.statusCode).toBe(200);
    expect(validated.headers["cache-control"]).toBe("no-store");
    const validation = validated.json() as AccountImportUploadValidation;
    expect(validation.valid).toBe(true);
    expect(validation.files[0]).toMatchObject({
      provider: "spaceship",
      targetFile: "spaceship.csv",
      targetExists: true,
      rowCount: 1,
    });
    expect(JSON.stringify(validation)).not.toContain("old-secret-value");
    expect(JSON.stringify(validation)).not.toContain("new-secret-value");
    expect(JSON.stringify(validation)).not.toContain("new-key-value");
    expect(readFileSync(path.join(accountsDirectory, "spaceship.csv"), "utf8")).toBe(original);
    expect(readdirSync(accountsDirectory)).toEqual(["spaceship.csv"]);

    const applied = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/apply",
      headers,
      payload: {
        uploads,
        expectedTargets: [
          {
            file: validation.files[0]?.targetFile,
            fileHash: validation.files[0]?.targetFileHash,
          },
        ],
      },
    });
    expect(applied.statusCode).toBe(200);
    expect(applied.headers["cache-control"]).toBe("no-store");
    const body = applied.json() as {
      applied: Array<{
        sourceName: string;
        provider: string;
        targetFile: string;
        backupFile: string | null;
        rows: number;
        created: boolean;
      }>;
      list: {
        files: Array<{
          name: string;
          fileHash: string;
          rows: Array<{ label: string; action: string; row: number }>;
          preview: { rows: string[][] };
        }>;
      };
    };
    const today = localDateStamp();
    expect(body.applied).toEqual([
      {
        sourceName: "spaceship.csv",
        provider: "spaceship",
        targetFile: "spaceship.csv",
        backupFile: `spaceship.csv.${today}.bak`,
        rows: 1,
        created: false,
      },
    ]);
    expect(body.list.files[0]?.name).toBe("spaceship.csv");
    expect(body.list.files[0]?.rows[0]).toMatchObject({
      label: "NewAccount",
      action: "create",
      row: 1,
    });
    expect(body.list.files[0]?.preview.rows[0]).toEqual(["NewAccount", "••••••", "••••••"]);
    expect(readFileSync(path.join(accountsDirectory, "spaceship.csv"), "utf8")).toBe(replacement);
    expect(readFileSync(path.join(accountsDirectory, `spaceship.csv.${today}.bak`), "utf8")).toBe(
      original,
    );
    expect(JSON.stringify(body)).not.toContain("new-key-value");
    expect(JSON.stringify(body)).not.toContain("new-secret-value");
    expect(
      database.sqlite.prepare("SELECT COUNT(*) AS count FROM provider_accounts").get(),
    ).toEqual({ count: 0 });

    const listFile = body.list.files[0];
    if (!listFile) throw new Error("missing applied list file");
    const localApply = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/apply",
      headers,
      payload: { file: listFile.name, fileHash: listFile.fileHash, row: 1 },
    });
    expect(localApply.statusCode).toBe(201);
    expect(
      database.sqlite.prepare("SELECT COUNT(*) AS count FROM provider_accounts").get(),
    ).toEqual({ count: 1 });
  });

  it("returns validation results for invalid uploads and rejects apply without writing", async () => {
    const original = "account,api_key,api_secret\nOld,k,s\n";
    writeFileSync(path.join(accountsDirectory, "spaceship.csv"), original, "utf8");
    const uploads = [upload("spaceship.csv", "account,api_key\nBroken,key\n")];
    const validated = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/validate",
      headers,
      payload: { uploads },
    });
    expect(validated.statusCode).toBe(200);
    const validation = validated.json() as AccountImportUploadValidation;
    expect(validation.valid).toBe(false);
    expect(JSON.stringify(validation)).toContain("缺少必需字段");

    const applied = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/apply",
      headers,
      payload: {
        uploads,
        expectedTargets: [
          {
            file: validation.files[0]?.targetFile,
            fileHash: validation.files[0]?.targetFileHash,
          },
        ],
      },
    });
    expect(applied.statusCode).toBe(422);
    expect(applied.json().error.code).toBe("VALIDATION_ERROR");
    expect(readFileSync(path.join(accountsDirectory, "spaceship.csv"), "utf8")).toBe(original);
    expect(readdirSync(accountsDirectory)).toEqual(["spaceship.csv"]);
  });

  it("returns 409 CONFIG_CHANGED when target changes after validation and 404 for missing directory", async () => {
    writeFileSync(
      path.join(accountsDirectory, "namesilo.csv"),
      "account,api_key\nOld,key\n",
      "utf8",
    );
    const uploads = [upload("namesilo.csv", "account,api_key\nNew,key2\n")];
    const validated = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/validate",
      headers,
      payload: { uploads },
    });
    const validation = validated.json() as AccountImportUploadValidation;
    const expectedTargets = [
      {
        file: validation.files[0]?.targetFile,
        fileHash: validation.files[0]?.targetFileHash,
      },
    ];
    writeFileSync(
      path.join(accountsDirectory, "namesilo.csv"),
      "account,api_key\nChanged,key3\n",
      "utf8",
    );
    const conflict = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/apply",
      headers,
      payload: { uploads, expectedTargets },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe("CONFIG_CHANGED");
    expect(readFileSync(path.join(accountsDirectory, "namesilo.csv"), "utf8")).toContain("Changed");
    expect(readdirSync(accountsDirectory)).toEqual(["namesilo.csv"]);

    rmSync(accountsDirectory, { recursive: true, force: true });
    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/validate",
      headers,
      payload: { uploads },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe("CONFIG_NOT_FOUND");
  });

  it("rejects invalid base64, extension, archive and body size errors with documented codes", async () => {
    const invalidBase64 = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/validate",
      headers,
      payload: { uploads: [{ name: "spaceship.csv", contentBase64: "bad!!!" }] },
    });
    expect(invalidBase64.statusCode).toBe(422);
    expect(invalidBase64.json().error.code).toBe("CONFIG_INVALID");

    const unsupported = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/validate",
      headers,
      payload: { uploads: [upload("notes.txt", "hello")] },
    });
    expect(unsupported.statusCode).toBe(422);
    expect(unsupported.json().error.code).toBe("CONFIG_INVALID");

    const invalidBody = await app.inject({
      method: "POST",
      url: "/api/v1/import/accounts/upload/validate",
      headers,
      payload: { uploads: [] },
    });
    expect(invalidBody.statusCode).toBe(400);
    expect(invalidBody.json().error.code).toBe("VALIDATION_ERROR");
  });
});
