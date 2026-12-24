import {
  ACCOUNT_FILTER_FIELD_MAP,
  type AccountFilterCondition,
  type AccountFilterField,
  type AccountFilterMatch,
  type AccountFilterState,
  accountFilterConditionSummary,
  normalizeAccountFilterState,
} from "@domain-dashboard/shared";

export {
  ACCOUNT_FILTER_FIELD_CONFIGS,
  ACCOUNT_FILTER_FIELD_MAP,
  ACCOUNT_FILTER_FIELDS,
  ACCOUNT_FILTER_MATCHES,
  ACCOUNT_FILTER_OPERATOR_LABELS,
  ACCOUNT_FILTER_OPERATORS,
  ACCOUNT_STATUS_FILTER_LABELS,
  ACCOUNT_SYNC_FILTER_LABELS,
  type AccountFilterCondition,
  type AccountFilterField,
  type AccountFilterFieldConfig,
  type AccountFilterMatch,
  type AccountFilterOperator,
  type AccountFilterOption,
  type AccountFilterState,
  accountFilterConditionKey,
  accountFilterConditionSummary,
  accountFilterFieldLabel,
  accountFilterOperatorLabel,
  accountFilterParamUpdates,
  accountFilterQueryValues,
  accountFilterStateFromQueryInput,
  accountFilterStateMatches,
  accountFilterValueLabel,
  accountMatchesCondition,
  EMPTY_ACCOUNT_FILTER_STATE,
  filterAccounts,
  hasAccountFilterConditions,
  hasAccountFilters,
  MAX_ACCOUNT_FILTER_CONDITIONS,
  MAX_ACCOUNT_FILTER_TEXT_LENGTH,
  normalizeAccountFilterState,
  parseAccountFilterCondition,
  parseAccountFilterParams,
  serializeAccountFilterParams,
} from "@domain-dashboard/shared";

export interface AccountFilterDraftRow extends AccountFilterCondition {
  /** 仅用于草稿行 key 与焦点定位，不进入 URL/API。 */
  id: number;
}

export interface AccountFilterDraft {
  match: AccountFilterMatch;
  conditions: AccountFilterDraftRow[];
}

let nextDraftRowId = 0;

function newDraftRowId(): number {
  nextDraftRowId += 1;
  return nextDraftRowId;
}

export function blankAccountFilterRow(
  field: AccountFilterField = "account",
): AccountFilterDraftRow {
  const config = ACCOUNT_FILTER_FIELD_MAP[field];
  return {
    id: newDraftRowId(),
    field,
    operator: config.defaultOperator,
    value: "",
  };
}

/** 打开面板时从生效条件深拷贝草稿；无生效条件时保留一行默认空白行。 */
export function createAccountFilterDraft(applied: AccountFilterState): AccountFilterDraft {
  const normalized = normalizeAccountFilterState(applied);
  if (normalized.conditions.length === 0) {
    return { match: "all", conditions: [blankAccountFilterRow()] };
  }
  return {
    match: normalized.match,
    conditions: normalized.conditions.map((condition) => ({
      ...condition,
      id: newDraftRowId(),
    })),
  };
}

export function changeAccountFilterRowField(
  row: AccountFilterDraftRow,
  field: AccountFilterField,
): AccountFilterDraftRow {
  const config = ACCOUNT_FILTER_FIELD_MAP[field];
  return {
    ...row,
    field,
    operator: config.defaultOperator,
    value: "",
  };
}

export function draftToAccountFilterState(draft: AccountFilterDraft): AccountFilterState {
  return normalizeAccountFilterState({
    match: draft.match,
    conditions: draft.conditions.map(({ field, operator, value }) => ({
      field,
      operator,
      value,
    })),
  });
}

export function accountFilterDraftContainsSyncFresh(draft: AccountFilterDraft): boolean {
  return draft.conditions.some(
    (row) => row.field === "sync" && row.operator === "equals" && row.value.trim() === "fresh",
  );
}

export function accountFilterStateContainsSyncFresh(state: AccountFilterState): boolean {
  return state.conditions.some(
    (condition) =>
      condition.field === "sync" && condition.operator === "equals" && condition.value === "fresh",
  );
}

export function removeAccountFilterCondition(
  state: AccountFilterState,
  index: number,
): AccountFilterState {
  return normalizeAccountFilterState({
    match: state.match,
    conditions: state.conditions.filter((_, conditionIndex) => conditionIndex !== index),
  });
}

export function accountFilterRowSummary(row: AccountFilterDraftRow): string {
  return accountFilterConditionSummary({
    field: row.field,
    operator: row.operator,
    value: row.value.trim(),
  });
}
