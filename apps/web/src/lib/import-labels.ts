import type {
  AccountImportCredentialKind,
  AccountImportRow,
  AccountPasteAction,
} from "@domain-dashboard/shared";

export function accountImportActionLabel(action: AccountImportRow["action"]): string {
  if (action === "update") return "更新";
  if (action === "create") return "新建";
  if (action === "unchanged") return "未变化";
  if (action === "conflict") return "冲突";
  return "缺少凭据";
}

export function accountPasteActionLabel(action: AccountPasteAction): string {
  if (action === "create") return "新建";
  if (action === "update") return "更新";
  if (action === "unchanged") return "未变化";
  if (action === "deduped") return "已去重";
  return "需修正";
}

export function accountPasteActionTone(action: AccountPasteAction): string {
  if (action === "create") return "create";
  if (action === "update") return "update";
  if (action === "invalid") return "conflict";
  return "neutral";
}

export function accountImportCredentialLabel(kind: AccountImportCredentialKind): string {
  if (kind === "username-password") return "用户名/密码";
  if (kind === "token") return "API Token";
  return "Key/Secret";
}
