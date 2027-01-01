import { PROVIDER_AVAILABILITY, PROVIDERS, type ProviderId } from "@domain-dashboard/shared";
import {
  ACCOUNT_PASTE_TEMPLATE_COLUMNS,
  type AccountPasteField,
  type BuildPastedAccountTableResult,
  buildPastedAccountTable,
} from "./account-paste.js";

export type SingleAccountFieldValues = Record<AccountPasteField, string>;

export type SingleAccountFieldErrors = Partial<Record<AccountPasteField, string>>;

export type SingleAccountFieldRequirement = "required" | "optional" | "one-of";

export interface SingleAccountFieldSpec {
  field: AccountPasteField;
  label: string;
  requirement: SingleAccountFieldRequirement;
  password: boolean;
  help: string;
  placeholder?: string;
}

export const SINGLE_ACCOUNT_PROVIDERS: readonly ProviderId[] = PROVIDERS.filter(
  (provider) => PROVIDER_AVAILABILITY[provider].available,
);

const MAX_ACCOUNT_LENGTH = 320;
const MAX_LABEL_LENGTH = 80;

export function isSingleAccountProvider(value: string): value is ProviderId {
  return (SINGLE_ACCOUNT_PROVIDERS as readonly string[]).includes(value);
}

export function createEmptySingleAccountForm(providerDefault = ""): SingleAccountFieldValues {
  const values = Object.fromEntries(
    ACCOUNT_PASTE_TEMPLATE_COLUMNS.map((field) => [field, ""]),
  ) as SingleAccountFieldValues;
  if (isSingleAccountProvider(providerDefault)) {
    values.provider = providerDefault;
  }
  return values;
}

function requiredField(
  field: AccountPasteField,
  label: string,
  help: string,
  options: { password?: boolean; placeholder?: string } = {},
): SingleAccountFieldSpec {
  return {
    field,
    label,
    requirement: "required",
    password: options.password ?? false,
    help,
    ...(options.placeholder ? { placeholder: options.placeholder } : {}),
  };
}

function optionalField(
  field: AccountPasteField,
  label: string,
  help: string,
  options: { placeholder?: string } = {},
): SingleAccountFieldSpec {
  return {
    field,
    label,
    requirement: "optional",
    password: false,
    help,
    ...(options.placeholder ? { placeholder: options.placeholder } : {}),
  };
}

function oneOfField(
  field: AccountPasteField,
  label: string,
  help: string,
  options: { password?: boolean; placeholder?: string } = {},
): SingleAccountFieldSpec {
  return {
    field,
    label,
    requirement: "one-of",
    password: options.password ?? false,
    help,
    ...(options.placeholder ? { placeholder: options.placeholder } : {}),
  };
}

const API_KEY_REQUIRED = () =>
  requiredField("api_key", "API Key（api_key）", "在注册商后台生成的 API Key。", {
    password: true,
    placeholder: "请输入 API Key",
  });

const API_SECRET_REQUIRED = () =>
  requiredField("api_secret", "API Secret（api_secret）", "与 API Key 配对的 API Secret。", {
    password: true,
    placeholder: "请输入 API Secret",
  });

/** 按注册商返回除注册商/账号/显示名之外需要填写的标准字段与规则。 */
export function singleAccountExtraFields(provider: string): SingleAccountFieldSpec[] {
  if (!isSingleAccountProvider(provider)) return [];
  switch (provider) {
    case "spaceship":
    case "dynadot":
      return [API_KEY_REQUIRED(), API_SECRET_REQUIRED()];
    case "hostinger":
      return [
        requiredField("api_token", "API Token（api_token）", "Hostinger 后台生成的 API Token。", {
          password: true,
          placeholder: "请输入 API Token",
        }),
      ];
    case "namesilo":
    case "ultahost":
      return [API_KEY_REQUIRED()];
    case "wix":
      return [
        requiredField("api_key", "API Key（api_key）", "Wix 后台生成的 API Key。", {
          password: true,
          placeholder: "请输入 API Key",
        }),
        requiredField("account_id", "Account ID（account_id）", "Wix 账号的 Account ID。", {
          placeholder: "请输入 Wix Account ID",
        }),
        optionalField(
          "domains",
          "Domains（domains）",
          "可选的 Wix 域名清单，用逗号、空格或分号分隔；最多 1000 个有效域名。",
          { placeholder: "例如 example.com, example.net" },
        ),
      ];
    case "openprovider":
      return [
        oneOfField(
          "password",
          "密码（password）",
          "与 API Token 二选一；填写密码时不要填写 Token。",
          {
            password: true,
            placeholder: "OpenProvider 登录密码",
          },
        ),
        oneOfField(
          "api_token",
          "API Token（api_token）",
          "与密码二选一；填写 Token 时不要填写密码。",
          {
            password: true,
            placeholder: "OpenProvider API Token",
          },
        ),
        optionalField(
          "endpoint",
          "Endpoint（endpoint）",
          "可选；留空使用默认生产地址，仅支持 OpenProvider 官方主机。",
          { placeholder: "留空使用默认地址" },
        ),
      ];
    default:
      return [];
  }
}

function trimmed(values: SingleAccountFieldValues, field: AccountPasteField): string {
  return (values[field] ?? "").trim();
}

/** 客户端表单校验：只做必填、长度与 OpenProvider 二选一/互斥提示，最终规则以服务端为准。 */
export function validateSingleAccountForm(
  values: SingleAccountFieldValues,
): SingleAccountFieldErrors {
  const errors: SingleAccountFieldErrors = {};
  const provider = trimmed(values, "provider");
  if (provider === "") {
    errors.provider = "请选择注册商。";
  } else if (!isSingleAccountProvider(provider)) {
    errors.provider = "请选择受支持的注册商。";
  }
  const account = trimmed(values, "account");
  if (account === "") {
    errors.account = "请填写账号。";
  } else if (account.length > MAX_ACCOUNT_LENGTH) {
    errors.account = `账号不能超过 ${MAX_ACCOUNT_LENGTH} 个字符。`;
  }
  if (trimmed(values, "label").length > MAX_LABEL_LENGTH) {
    errors.label = `显示名不能超过 ${MAX_LABEL_LENGTH} 个字符。`;
  }
  if (provider === "spaceship" || provider === "dynadot") {
    if (trimmed(values, "api_key") === "") errors.api_key = "请填写 API Key。";
    if (trimmed(values, "api_secret") === "") errors.api_secret = "请填写 API Secret。";
  } else if (provider === "hostinger") {
    if (trimmed(values, "api_token") === "") errors.api_token = "请填写 API Token。";
  } else if (provider === "namesilo" || provider === "ultahost") {
    if (trimmed(values, "api_key") === "") errors.api_key = "请填写 API Key。";
  } else if (provider === "wix") {
    if (trimmed(values, "api_key") === "") errors.api_key = "请填写 API Key。";
    if (trimmed(values, "account_id") === "") errors.account_id = "请填写 Wix Account ID。";
  } else if (provider === "openprovider") {
    const hasPassword = trimmed(values, "password") !== "";
    const hasToken = trimmed(values, "api_token") !== "";
    if (hasPassword && hasToken) {
      errors.password = "密码与 API Token 只能填写其中一种。";
    } else if (!hasPassword && !hasToken) {
      errors.password = "请填写密码，或填写 API Token（二者填写其一）。";
    }
  }
  return errors;
}

/**
 * 组装单账号请求表：只包含当前注册商相关列与填写的可选值，
 * 复用于现有粘贴校验/应用接口，不把其他注册商的隐藏字段发送到服务端。
 */
export function buildSingleAccountTable(
  values: SingleAccountFieldValues,
): BuildPastedAccountTableResult {
  const row = ACCOUNT_PASTE_TEMPLATE_COLUMNS.map(() => "");
  const setField = (field: AccountPasteField, value: string) => {
    row[ACCOUNT_PASTE_TEMPLATE_COLUMNS.indexOf(field)] = value;
  };
  const provider = trimmed(values, "provider");
  setField("provider", provider);
  setField("account", trimmed(values, "account"));
  const label = trimmed(values, "label");
  if (label !== "") setField("label", label);
  for (const spec of singleAccountExtraFields(provider)) {
    const value = trimmed(values, spec.field);
    if (value !== "") setField(spec.field, value);
  }
  const account = trimmed(values, "account");
  if (provider === "") {
    return { ok: false, error: "请选择注册商。", fieldErrors: { provider: "请选择注册商。" } };
  }
  if (account === "") {
    const message = "请填写账号。";
    return { ok: false, error: message, fieldErrors: { account: message } };
  }
  return buildPastedAccountTable({ providerDefault: "", rows: [row] });
}
