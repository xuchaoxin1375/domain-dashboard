import { describe, expect, it } from "vitest";
import {
  accountDirectoryValidationRequestSchema,
  accountDirectoryValidationSchema,
} from "./directory.js";

describe("shared directory contracts", () => {
  it("validates directory validation request and response shapes", () => {
    expect(accountDirectoryValidationRequestSchema.parse({ directory: " ~/accounts " })).toEqual({
      directory: "~/accounts",
    });
    for (const payload of [{ directory: "" }, { directory: "x".repeat(4097) }, {}]) {
      expect(accountDirectoryValidationRequestSchema.safeParse(payload).success).toBe(false);
    }
    expect(
      accountDirectoryValidationSchema.parse({
        valid: true,
        status: "ok",
        input: "~/accounts",
        directory: "/home/user/accounts",
        message: "目录可用",
        csvFileCount: 2,
      }),
    ).toMatchObject({ valid: true, status: "ok", csvFileCount: 2 });
    expect(
      accountDirectoryValidationSchema.safeParse({
        valid: false,
        status: "missing",
        input: "x",
        directory: "/x",
        message: "x",
        csvFileCount: null,
      }).success,
    ).toBe(false);
  });
});
