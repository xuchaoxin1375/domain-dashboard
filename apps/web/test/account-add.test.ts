import { describe, expect, it } from "vitest";
import {
  buildSingleAccountTable,
  createEmptySingleAccountForm,
  SINGLE_ACCOUNT_PROVIDERS,
  singleAccountExtraFields,
  validateSingleAccountForm,
} from "../src/lib/account-add.js";
import { ACCOUNT_PASTE_TEMPLATE_COLUMNS } from "../src/lib/account-paste.js";

function filled(provider: string, patch: Record<string, string> = {}) {
  return {
    ...createEmptySingleAccountForm(provider),
    account: "alice",
    ...patch,
  };
}

describe("account add field rules", () => {
  it("lists only available import providers and defaults valid provider", () => {
    expect(SINGLE_ACCOUNT_PROVIDERS).toEqual([
      "spaceship",
      "hostinger",
      "openprovider",
      "namesilo",
      "wix",
      "ultahost",
      "dynadot",
    ]);
    expect(createEmptySingleAccountForm("namesilo").provider).toBe("namesilo");
    expect(createEmptySingleAccountForm("westcn").provider).toBe("");
    expect(createEmptySingleAccountForm().provider).toBe("");
  });

  it("exposes provider-specific extra fields and requirements", () => {
    expect(
      singleAccountExtraFields("spaceship").map((item) => [item.field, item.requirement]),
    ).toEqual([
      ["api_key", "required"],
      ["api_secret", "required"],
    ]);
    expect(singleAccountExtraFields("hostinger").map((item) => item.field)).toEqual(["api_token"]);
    expect(singleAccountExtraFields("namesilo").map((item) => item.field)).toEqual(["api_key"]);
    expect(singleAccountExtraFields("ultahost").map((item) => item.field)).toEqual(["api_key"]);
    expect(singleAccountExtraFields("dynadot").map((item) => item.field)).toEqual([
      "api_key",
      "api_secret",
    ]);
    expect(singleAccountExtraFields("wix").map((item) => [item.field, item.requirement])).toEqual([
      ["api_key", "required"],
      ["account_id", "required"],
      ["domains", "optional"],
    ]);
    expect(
      singleAccountExtraFields("openprovider").map((item) => [item.field, item.requirement]),
    ).toEqual([
      ["password", "one-of"],
      ["api_token", "one-of"],
      ["endpoint", "optional"],
    ]);
    expect(singleAccountExtraFields("")).toEqual([]);
  });

  it("validates common fields and provider credential rules", () => {
    expect(validateSingleAccountForm(createEmptySingleAccountForm())).toEqual({
      provider: "请选择注册商。",
      account: "请填写账号。",
    });
    expect(
      validateSingleAccountForm(
        filled("namesilo", { account: "a".repeat(321), label: "b".repeat(81) }),
      ),
    ).toEqual({
      account: "账号不能超过 320 个字符。",
      label: "显示名不能超过 80 个字符。",
      api_key: "请填写 API Key。",
    });
    expect(validateSingleAccountForm(filled("spaceship"))).toEqual({
      api_key: "请填写 API Key。",
      api_secret: "请填写 API Secret。",
    });
    expect(validateSingleAccountForm(filled("hostinger"))).toEqual({
      api_token: "请填写 API Token。",
    });
    expect(validateSingleAccountForm(filled("wix", { api_key: "key" }))).toEqual({
      account_id: "请填写 Wix Account ID。",
    });
    expect(
      validateSingleAccountForm(filled("wix", { api_key: "key", account_id: "acc", domains: "" })),
    ).toEqual({});
    expect(validateSingleAccountForm(filled("openprovider"))).toEqual({
      password: "请填写密码，或填写 API Token（二者填写其一）。",
    });
    expect(
      validateSingleAccountForm(filled("openprovider", { password: "p", api_token: "t" })),
    ).toEqual({
      password: "密码与 API Token 只能填写其中一种。",
    });
    expect(validateSingleAccountForm(filled("openprovider", { password: "p" }))).toEqual({});
    expect(validateSingleAccountForm(filled("openprovider", { api_token: "t" }))).toEqual({});
    expect(validateSingleAccountForm({ ...filled("namesilo"), provider: "westcn" })).toMatchObject({
      provider: "请选择受支持的注册商。",
    });
  });
});

describe("buildSingleAccountTable", () => {
  it("builds one-row table with only current provider fields and omits empty optional columns", () => {
    const result = buildSingleAccountTable(
      filled("spaceship", {
        label: " 主账号 ",
        api_key: " key-1 ",
        api_secret: " secret-1 ",
        api_token: "hidden-token",
        password: "hidden-password",
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rowCount).toBe(1);
    expect(result.table.columns).toEqual(["provider", "account", "label", "api_key", "api_secret"]);
    expect(result.table.rows).toEqual([["spaceship", "alice", "主账号", "key-1", "secret-1"]]);
  });

  it("drops empty optional label/domains/endpoint and keeps one-of openprovider token", () => {
    const wix = buildSingleAccountTable(
      filled("wix", { api_key: "key", account_id: "acc", domains: "" }),
    );
    expect(wix.ok).toBe(true);
    if (wix.ok) {
      expect(wix.table.columns).toEqual(["provider", "account", "api_key", "account_id"]);
      expect(wix.table.rows).toEqual([["wix", "alice", "key", "acc"]]);
    }
    const tokenOnly = buildSingleAccountTable(
      filled("openprovider", { api_token: "token-1", endpoint: "" }),
    );
    expect(tokenOnly.ok).toBe(true);
    if (tokenOnly.ok) {
      expect(tokenOnly.table.columns).toEqual(["provider", "account", "api_token"]);
      expect(tokenOnly.table.rows).toEqual([["openprovider", "alice", "token-1"]]);
    }
    const passwordOnly = buildSingleAccountTable(
      filled("openprovider", {
        password: "pass-1",
        endpoint: "https://api.sandbox.openprovider.nl/v1",
      }),
    );
    expect(passwordOnly.ok).toBe(true);
    if (passwordOnly.ok) {
      expect(passwordOnly.table.columns).toEqual(["provider", "account", "password", "endpoint"]);
      expect(passwordOnly.table.rows).toEqual([
        ["openprovider", "alice", "pass-1", "https://api.sandbox.openprovider.nl/v1"],
      ]);
    }
  });

  it("ignores hidden fields from other providers and requires provider/account", () => {
    const result = buildSingleAccountTable(
      filled("namesilo", {
        api_key: "key",
        api_secret: "stale",
        api_token: "stale",
        domains: "x.com",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.table.columns).toEqual(["provider", "account", "api_key"]);
      expect(result.table.rows).toEqual([["namesilo", "alice", "key"]]);
    }
    const hostinger = buildSingleAccountTable(
      filled("hostinger", { api_token: "t", endpoint: "https://api.openprovider.eu/v1" }),
    );
    expect(hostinger.ok).toBe(true);
    if (hostinger.ok) {
      expect(hostinger.table.columns).toEqual(["provider", "account", "api_token"]);
    }
    expect(ACCOUNT_PASTE_TEMPLATE_COLUMNS).toContain("endpoint");
    const missingAccount = buildSingleAccountTable({ ...filled("namesilo"), account: "  " });
    expect(missingAccount.ok).toBe(false);
  });
});
