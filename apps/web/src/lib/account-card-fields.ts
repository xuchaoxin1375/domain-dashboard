import type { AccountSummary } from "@domain-dashboard/shared";
import type { CardSortOption } from "../components/table/CardListOptions.js";
import { accountProfileCellDisplay } from "./account-profile-display.js";
import { formatDateTime, relativeTime } from "./format.js";

export type AccountCardFieldKey =
  | "provider"
  | "domainCount"
  | "lastSync"
  | "lastChecked"
  | "skipSync"
  | "kind"
  | "loginName"
  | "email"
  | "name"
  | "externalId"
  | "rawStatus"
  | "lastError";

export interface AccountCardField {
  key: AccountCardFieldKey;
  label: string;
  value: string;
  className?: string;
  title?: string;
  kind?: "provider" | "domainCount";
}

/** 详细模式固定顺序：全部业务字段与原始状态/错误信息，不随列显隐或列顺序变化。 */
export const DETAILED_ACCOUNT_CARD_FIELD_KEYS: readonly AccountCardFieldKey[] = [
  "provider",
  "domainCount",
  "lastSync",
  "lastChecked",
  "skipSync",
  "kind",
  "loginName",
  "email",
  "name",
  "externalId",
  "rawStatus",
  "lastError",
];

/** 简洁卡片摘要字段：注册商固定展示；域名数与最后同步遵循显示选项列显隐。 */
export function accountCardSummaryKeys(
  isColumnVisible: (key: AccountCardFieldKey) => boolean,
): AccountCardFieldKey[] {
  const keys: AccountCardFieldKey[] = ["provider"];
  if (isColumnVisible("domainCount")) keys.push("domainCount");
  if (isColumnVisible("lastSync")) keys.push("lastSync");
  return keys;
}

/** 简洁卡片更多字段：其余已启用的可选列 + 原始状态/最近错误/上次检查。 */
export function accountCardMoreKeys(
  optionalVisibleKeys: readonly AccountCardFieldKey[],
): AccountCardFieldKey[] {
  const keys = optionalVisibleKeys.filter((key) => key !== "domainCount" && key !== "lastSync");
  keys.push("lastChecked", "lastError", "rawStatus");
  return keys;
}

function profileField(
  account: AccountSummary,
  key: "loginName" | "email" | "name" | "externalId",
  label: string,
): AccountCardField {
  const value = account.profile[key];
  const source = account.profileSources[key];
  const display = accountProfileCellDisplay(value, source);
  return {
    key,
    label,
    value: value ?? "—",
    className: display.prefilled ? "subtle" : undefined,
    title: display.title,
  };
}

function skipSyncValue(account: AccountSummary): string {
  if (account.lastErrorCode === "PROVIDER_AUTH") return "认证失败，已自动跳过";
  if (account.syncPaused) return "已手动跳过";
  return "参与全量刷新";
}

function lastErrorValue(account: AccountSummary): string {
  if (!account.lastErrorCode && !account.lastErrorMessage) return "—";
  const parts = [account.lastErrorCode, account.lastErrorMessage].filter(Boolean);
  const time = account.lastErrorAt ? `（${formatDateTime(account.lastErrorAt)}）` : "";
  return `${parts.join(" · ")}${time}`;
}

function buildField(account: AccountSummary, key: AccountCardFieldKey): AccountCardField {
  if (key === "provider") {
    return { key, label: "注册商", value: account.provider, kind: "provider" };
  }
  if (key === "domainCount") {
    return {
      key,
      label: "域名数",
      value: account.domainCount.toLocaleString("zh-CN"),
      kind: "domainCount",
    };
  }
  if (key === "lastSync") {
    return {
      key,
      label: "最后同步",
      value: account.lastListSyncAt
        ? `${relativeTime(account.lastListSyncAt)} · ${formatDateTime(account.lastListSyncAt)}`
        : "从未同步",
    };
  }
  if (key === "lastChecked") {
    return {
      key,
      label: "上次检查",
      value: account.lastCheckedAt ? formatDateTime(account.lastCheckedAt) : "未检查",
    };
  }
  if (key === "skipSync") {
    return { key, label: "跳过全量", value: skipSyncValue(account) };
  }
  if (key === "kind") {
    return { key, label: "账号类型", value: account.kind === "live" ? "真实账号" : "Mock 账号" };
  }
  if (key === "loginName") return profileField(account, "loginName", "登录名");
  if (key === "email") return profileField(account, "email", "注册邮箱");
  if (key === "name") return profileField(account, "name", "账号名称");
  if (key === "externalId") {
    const field = profileField(account, "externalId", "外部 ID");
    return { ...field, className: field.className ? `${field.className} mono` : "mono" };
  }
  if (key === "rawStatus") {
    return { key, label: "原始状态", value: account.status, className: "mono" };
  }
  return { key: "lastError", label: "最近错误", value: lastErrorValue(account) };
}

export function buildAccountCardFields(
  account: AccountSummary,
  keys: readonly AccountCardFieldKey[],
): AccountCardField[] {
  return keys.map((key) => buildField(account, key));
}

export type AccountCardSortKey = AccountCardFieldKey | "account" | "status";

const ACCOUNT_SORT_DIRECTION_LABELS: Record<
  AccountCardSortKey,
  readonly [asc: string, desc: string]
> = {
  account: ["账号 A→Z", "账号 Z→A"],
  loginName: ["登录名 A→Z", "登录名 Z→A"],
  email: ["注册邮箱 A→Z", "注册邮箱 Z→A"],
  name: ["账号名称 A→Z", "账号名称 Z→A"],
  externalId: ["外部 ID A→Z", "外部 ID Z→A"],
  provider: ["注册商 A→Z", "注册商 Z→A"],
  status: ["连接状态（正序）", "连接状态（降序）"],
  domainCount: ["域名数（少→多）", "域名数（多→少）"],
  lastSync: ["最后同步（最久优先）", "最后同步（最近优先）"],
  skipSync: ["跳过全量（正序）", "跳过全量（降序）"],
  lastChecked: ["上次检查（最早优先）", "上次检查（最近优先）"],
  kind: ["账号类型（真实优先）", "账号类型（Mock 优先）"],
  rawStatus: ["原始状态（正序）", "原始状态（降序）"],
  lastError: ["最近错误（正序）", "最近错误（降序）"],
};

export function buildAccountCardSortOptions(
  visibleColumns: ReadonlyArray<{ key: AccountCardSortKey; label: string }>,
): CardSortOption[] {
  return visibleColumns.flatMap((column) => {
    const labels = ACCOUNT_SORT_DIRECTION_LABELS[column.key];
    if (!labels) return [];
    return [
      { value: `${column.key}:asc`, label: labels[0] },
      { value: `${column.key}:desc`, label: labels[1] },
    ];
  });
}
