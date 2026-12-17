import type { AccountImportCredentialKind, AccountImportRow } from "@domain-dashboard/shared";

export function accountImportActionLabel(action: AccountImportRow["action"]): string {
  if (action === "update") return "更新";
  if (action === "create") return "新建";
  if (action === "unchanged") return "未变化";
  if (action === "conflict") return "冲突";
  return "缺少凭据";
}

export function accountImportCredentialLabel(kind: AccountImportCredentialKind): string {
  if (kind === "username-password") return "用户名/密码";
  if (kind === "token") return "API Token";
  return "Key/Secret";
}

export function accountImportModeLabel(mode: AccountImportRow["mode"]): string {
  return mode === "read_write" ? "可写" : "只读";
}
