import {
  ACCOUNT_COLUMN_FILTERS,
  ACCOUNT_CONDITION_PANEL_COLUMN_OVERLAP_NOTE,
  ACCOUNT_FILTER_FIELD_CONFIGS,
  ACCOUNT_FILTER_FIELD_MAP,
  ACCOUNT_FILTER_FIELDS,
  ACCOUNT_FILTER_MATCHES,
  ACCOUNT_FILTER_OPERATOR_LABELS,
  ACCOUNT_FILTER_OPERATORS,
  ACCOUNT_FILTER_SPEC,
  ACCOUNT_STATUS_FILTER_LABELS,
  ACCOUNT_SYNC_FILTER_LABELS,
  type AccountColumnFilterFacets,
  type AccountColumnFilterKey,
  type AccountColumnFilterMetadata,
  type AccountColumnFilterParamKey,
  type AccountColumnFilterParamUpdates,
  type AccountColumnFilterQueryInput,
  type AccountColumnFilterQueryValues,
  type AccountColumnFilterState,
  type AccountFilterCondition,
  type AccountFilterField,
  type AccountFilterFieldConfig,
  type AccountFilterMatch,
  type AccountFilterOperator,
  type AccountFilterOption,
  type AccountFilterState,
  accountColumnConditionOverlapNote,
  accountColumnFilterConditionField,
  accountColumnFilterFacets,
  accountColumnFilterParamKey,
  accountColumnFilterParamUpdates,
  accountColumnFilterQueryValues,
  accountColumnFilterStateFromQueryInput,
  accountColumnFilterValues,
  accountFilterConditionKey,
  accountFilterConditionSummary,
  accountFilterFieldLabel,
  accountFilterOperatorLabel,
  accountFilterParamUpdates,
  accountFilterQueryValues,
  accountFilterStateFromQueryInput,
  accountFilterStateMatches,
  accountFilterStateTouchesColumn,
  accountFilterValueLabel,
  accountMatchesColumnFilterState,
  accountMatchesCondition,
  countSelectedAccountColumnFilterValues,
  EMPTY_ACCOUNT_COLUMN_FILTER_STATE,
  EMPTY_ACCOUNT_FILTER_STATE,
  filterAccounts,
  getAccountColumnFilter,
  hasAccountColumnFilters,
  hasAccountFilterConditions,
  hasAccountFilters,
  isAccountColumnFilterKey,
  MAX_ACCOUNT_FILTER_CONDITIONS,
  MAX_ACCOUNT_FILTER_TEXT_LENGTH,
  normalizeAccountColumnFilterState,
  normalizeAccountFilterState,
  parseAccountColumnFilterParams,
  parseAccountFilterCondition,
  parseAccountFilterParams,
  serializeAccountFilterParams,
} from "@domain-dashboard/shared";
import {
  blankFilterConditionRow,
  changeFilterConditionRowField,
  createFilterConditionDraft,
  draftToFilterConditionState,
  type FilterConditionDraft,
  type FilterConditionDraftRow,
  removeFilterConditionAt,
} from "./filter-conditions.js";

export {
  normalizeOrderedFilterValues,
  summarizeFilterValues,
  toggleOrderedFilterValue,
} from "./filter-values.js";
export {
  ACCOUNT_COLUMN_FILTERS,
  ACCOUNT_CONDITION_PANEL_COLUMN_OVERLAP_NOTE,
  ACCOUNT_FILTER_FIELD_CONFIGS,
  ACCOUNT_FILTER_FIELD_MAP,
  ACCOUNT_FILTER_FIELDS,
  ACCOUNT_FILTER_MATCHES,
  ACCOUNT_FILTER_OPERATOR_LABELS,
  ACCOUNT_FILTER_OPERATORS,
  ACCOUNT_FILTER_SPEC,
  ACCOUNT_STATUS_FILTER_LABELS,
  ACCOUNT_SYNC_FILTER_LABELS,
  type AccountColumnFilterFacets,
  type AccountColumnFilterKey,
  type AccountColumnFilterMetadata,
  type AccountColumnFilterParamKey,
  type AccountColumnFilterParamUpdates,
  type AccountColumnFilterQueryInput,
  type AccountColumnFilterQueryValues,
  type AccountColumnFilterState,
  type AccountFilterCondition,
  type AccountFilterField,
  type AccountFilterFieldConfig,
  type AccountFilterMatch,
  type AccountFilterOperator,
  type AccountFilterOption,
  type AccountFilterState,
  accountColumnConditionOverlapNote,
  accountColumnFilterConditionField,
  accountColumnFilterFacets,
  accountColumnFilterParamKey,
  accountColumnFilterParamUpdates,
  accountColumnFilterQueryValues,
  accountColumnFilterStateFromQueryInput,
  accountColumnFilterValues,
  accountFilterConditionKey,
  accountFilterConditionSummary,
  accountFilterFieldLabel,
  accountFilterOperatorLabel,
  accountFilterParamUpdates,
  accountFilterQueryValues,
  accountFilterStateFromQueryInput,
  accountFilterStateMatches,
  accountFilterStateTouchesColumn,
  accountFilterValueLabel,
  accountMatchesColumnFilterState,
  accountMatchesCondition,
  countSelectedAccountColumnFilterValues,
  EMPTY_ACCOUNT_COLUMN_FILTER_STATE,
  EMPTY_ACCOUNT_FILTER_STATE,
  filterAccounts,
  getAccountColumnFilter,
  hasAccountColumnFilters,
  hasAccountFilterConditions,
  hasAccountFilters,
  isAccountColumnFilterKey,
  MAX_ACCOUNT_FILTER_CONDITIONS,
  MAX_ACCOUNT_FILTER_TEXT_LENGTH,
  normalizeAccountColumnFilterState,
  normalizeAccountFilterState,
  parseAccountColumnFilterParams,
  parseAccountFilterCondition,
  parseAccountFilterParams,
  serializeAccountFilterParams,
};

export type AccountFilterDraftRow = FilterConditionDraftRow<AccountFilterField>;
export type AccountFilterDraft = FilterConditionDraft<AccountFilterField>;

const ACCOUNT_DEFAULT_FIELD = ACCOUNT_FILTER_FIELDS[0];

export function blankAccountFilterRow(
  field: AccountFilterField = ACCOUNT_DEFAULT_FIELD,
): AccountFilterDraftRow {
  return blankFilterConditionRow(field, ACCOUNT_FILTER_FIELD_MAP, ACCOUNT_DEFAULT_FIELD);
}

/** 打开面板时从生效条件深拷贝草稿；无生效条件时保留一行默认空白行。 */
export function createAccountFilterDraft(applied: AccountFilterState): AccountFilterDraft {
  return createFilterConditionDraft(applied, ACCOUNT_FILTER_SPEC);
}

export function changeAccountFilterRowField(
  row: AccountFilterDraftRow,
  field: AccountFilterField,
): AccountFilterDraftRow {
  return changeFilterConditionRowField(row, field, ACCOUNT_FILTER_FIELD_MAP, ACCOUNT_DEFAULT_FIELD);
}

export function draftToAccountFilterState(draft: AccountFilterDraft): AccountFilterState {
  return draftToFilterConditionState(draft, ACCOUNT_FILTER_SPEC);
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
  return removeFilterConditionAt(state, index, ACCOUNT_FILTER_SPEC);
}

export function accountFilterRowSummary(row: AccountFilterDraftRow): string {
  return accountFilterConditionSummary({
    field: row.field,
    operator: row.operator,
    value: row.value.trim(),
  });
}
