import type { AccountProfileSource } from "@domain-dashboard/shared";

export const PREFILLED_PROFILE_HINT = "来自配置文件预填充";

export interface AccountProfileCellDisplay {
  prefilled: boolean;
  title: string | undefined;
  ariaLabel: string | undefined;
}

/** 仅非空的 config 来源字段显示浅色与来源提示；api/历史值保持正常展示。 */
export function accountProfileCellDisplay(
  value: string | null,
  source: AccountProfileSource | null,
): AccountProfileCellDisplay {
  const prefilled = value !== null && source === "config";
  if (value === null) return { prefilled: false, title: undefined, ariaLabel: undefined };
  if (!prefilled) return { prefilled: false, title: value, ariaLabel: undefined };
  const annotated = `${value}（${PREFILLED_PROFILE_HINT}）`;
  return { prefilled: true, title: annotated, ariaLabel: annotated };
}
