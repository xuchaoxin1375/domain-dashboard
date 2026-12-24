import { accountDisplayStatus, accountSkipPreview } from "./accounts.js";
import {
  createFilterConditionSpec,
  FILTER_CONDITION_MATCHES,
  FILTER_CONDITION_OPERATORS,
  type FilterCondition,
  type FilterConditionFieldConfig,
  type FilterConditionMatch,
  type FilterConditionOperator,
  type FilterConditionOption,
  type FilterConditionQueryInput,
  type FilterConditionState,
  filterConditionFieldLabel,
  filterConditionKey,
  filterConditionOperatorLabel,
  filterConditionQueryValues,
  filterConditionStateFromQueryInput,
  filterConditionStateMatches,
  filterConditionSummary,
  filterConditionValueLabel,
  filterOptionsFromEnum,
  isFilterConditionField,
  isFilterConditionOperator,
  MAX_FILTER_CONDITIONS,
  MAX_FILTER_TEXT_LENGTH,
  matchesFilterText,
  normalizeFilterConditionState,
  parseFilterCondition,
  validateFilterCondition,
} from "./filter-conditions.js";
import type { AccountSummary } from "./schemas.js";
import {
  ACCOUNT_STATUS_FILTER_VALUES,
  ACCOUNT_SYNC_FILTER_VALUES,
  type AccountStatusFilter,
  type AccountSyncFilter,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  PROVIDER_LABELS,
  PROVIDERS,
  type ProviderId,
} from "./status.js";

export const ACCOUNT_FILTER_FIELDS = ["account", "provider", "status", "sync"] as const;
export type AccountFilterField = (typeof ACCOUNT_FILTER_FIELDS)[number];

export const ACCOUNT_FILTER_OPERATORS = FILTER_CONDITION_OPERATORS;
export type AccountFilterOperator = FilterConditionOperator;

export const ACCOUNT_FILTER_MATCHES = FILTER_CONDITION_MATCHES;
export type AccountFilterMatch = FilterConditionMatch;

export const MAX_ACCOUNT_FILTER_CONDITIONS = MAX_FILTER_CONDITIONS;
export const MAX_ACCOUNT_FILTER_TEXT_LENGTH = MAX_FILTER_TEXT_LENGTH;

export type AccountFilterCondition = FilterCondition<AccountFilterField>;
export type AccountFilterState = FilterConditionState<AccountFilterField>;

export const EMPTY_ACCOUNT_FILTER_STATE: AccountFilterState = {
  match: "all",
  conditions: [],
};

export type AccountFilterOption = FilterConditionOption;
export type AccountFilterFieldConfig = FilterConditionFieldConfig<AccountFilterField>;

export const ACCOUNT_FILTER_OPERATOR_LABELS: Readonly<Record<AccountFilterOperator, string>> = {
  contains: "包含",
  equals: "等于",
  startsWith: "开头是",
  endsWith: "结尾是",
};

export const ACCOUNT_STATUS_FILTER_LABELS: Record<AccountStatusFilter, string> = {
  ...DOMAIN_ACCOUNT_STATUS_LABELS,
  attention: "异常（认证失败/需要处理）",
};

export const ACCOUNT_SYNC_FILTER_LABELS: Record<AccountSyncFilter, string> = {
  participating: "将参与",
  paused: "手动跳过",
  auth_blocked: "认证失败阻断",
  fresh: "近期已同步",
};

const ACCOUNT_FILTER_OPERATORS_BY_KIND: Record<"text" | "enum", readonly AccountFilterOperator[]> =
  {
    text: ACCOUNT_FILTER_OPERATORS,
    enum: ["equals"],
  };

export const ACCOUNT_FILTER_FIELD_CONFIGS: readonly AccountFilterFieldConfig[] = [
  {
    field: "account",
    label: "账号",
    kind: "text",
    defaultOperator: "contains",
    operators: ACCOUNT_FILTER_OPERATORS_BY_KIND.text,
    placeholder: "账号名称或 ID",
    options: [],
    maxLength: MAX_ACCOUNT_FILTER_TEXT_LENGTH,
  },
  {
    field: "provider",
    label: "注册商",
    kind: "enum",
    defaultOperator: "equals",
    operators: ACCOUNT_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择注册商",
    options: filterOptionsFromEnum(PROVIDERS, PROVIDER_LABELS),
  },
  {
    field: "status",
    label: "连接状态",
    kind: "enum",
    defaultOperator: "equals",
    operators: ACCOUNT_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择连接状态",
    options: filterOptionsFromEnum(ACCOUNT_STATUS_FILTER_VALUES, ACCOUNT_STATUS_FILTER_LABELS),
  },
  {
    field: "sync",
    label: "全量刷新",
    kind: "enum",
    defaultOperator: "equals",
    operators: ACCOUNT_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择全量刷新状态",
    options: filterOptionsFromEnum(ACCOUNT_SYNC_FILTER_VALUES, ACCOUNT_SYNC_FILTER_LABELS),
  },
];

export const ACCOUNT_FILTER_FIELD_MAP = Object.fromEntries(
  ACCOUNT_FILTER_FIELD_CONFIGS.map((config) => [config.field, config]),
) as Record<AccountFilterField, AccountFilterFieldConfig>;

export const ACCOUNT_FILTER_SPEC = createFilterConditionSpec<AccountFilterField>(
  ACCOUNT_FILTER_FIELD_CONFIGS,
  {
    maxConditions: MAX_ACCOUNT_FILTER_CONDITIONS,
    operatorLabels: ACCOUNT_FILTER_OPERATOR_LABELS,
  },
);

export function isAccountFilterField(value: string): value is AccountFilterField {
  return isFilterConditionField(value, ACCOUNT_FILTER_SPEC);
}

export function isAccountFilterOperator(value: string): value is AccountFilterOperator {
  return isFilterConditionOperator(value);
}

export function accountFilterFieldLabel(field: AccountFilterField): string {
  return filterConditionFieldLabel(field, ACCOUNT_FILTER_SPEC);
}

export function accountFilterOperatorLabel(operator: AccountFilterOperator): string {
  return filterConditionOperatorLabel(operator, ACCOUNT_FILTER_SPEC);
}

export function accountFilterValueLabel(field: AccountFilterField, value: string): string {
  return filterConditionValueLabel(field, value, ACCOUNT_FILTER_SPEC);
}

export function accountFilterConditionSummary(condition: AccountFilterCondition): string {
  return filterConditionSummary(condition, ACCOUNT_FILTER_SPEC);
}

export function accountFilterConditionKey(condition: AccountFilterCondition): string {
  return filterConditionKey(condition);
}

export interface ParsedAccountFilterCondition extends AccountFilterCondition {}

/** 解析单个 URL/API 条件字符串；非法格式、字段、操作符或值返回 null。 */
export function parseAccountFilterCondition(raw: string): AccountFilterCondition | null {
  return parseFilterCondition<AccountFilterField>(raw, ACCOUNT_FILTER_SPEC);
}

/** 严格校验导出 API 的条件字符串，返回可读错误；合法时返回 null。 */
export function validateAccountFilterCondition(raw: string): string | null {
  return validateFilterCondition(raw, ACCOUNT_FILTER_SPEC);
}

/** 规范化生效状态：去空值/非法行、限制最多 5 条，有效条件不超过 1 条时 match 归一为 all。 */
export function normalizeAccountFilterState(state: AccountFilterState): AccountFilterState {
  return normalizeFilterConditionState(state, ACCOUNT_FILTER_SPEC);
}

export interface AccountQueryParams {
  get(name: string): string | null;
  getAll?(name: string): string[];
}

function readAllParams(params: AccountQueryParams, key: string): string[] {
  if (typeof params.getAll === "function") return params.getAll(key);
  const value = params.get(key);
  return value === null ? [] : [value];
}

function legacyConditionsFromParams(params: AccountQueryParams): AccountFilterCondition[] {
  const conditions: AccountFilterCondition[] = [];
  const fields: Array<{
    field: "provider" | "status" | "sync";
    options: readonly AccountFilterOption[];
  }> = [
    { field: "provider", options: ACCOUNT_FILTER_FIELD_MAP.provider.options },
    { field: "status", options: ACCOUNT_FILTER_FIELD_MAP.status.options },
    { field: "sync", options: ACCOUNT_FILTER_FIELD_MAP.sync.options },
  ];
  for (const { field, options } of fields) {
    const seen = new Set<string>();
    for (const raw of readAllParams(params, field)) {
      const value = raw.trim();
      if (!value || seen.has(value)) continue;
      if (!options.some((option) => option.value === value)) continue;
      seen.add(value);
      conditions.push({ field, operator: "equals", value });
      if (conditions.length >= MAX_ACCOUNT_FILTER_CONDITIONS) return conditions;
    }
  }
  return conditions;
}

/**
 * 从 URL 读取账号条件筛选（宽松模式）：新 condition 参数优先；没有 condition 时
 * 兼容旧单值 provider/status/sync（映射为 equals 条件），旧 kind 及非法项忽略。
 */
export function parseAccountFilterParams(params: AccountQueryParams): AccountFilterState {
  const rawConditions = readAllParams(params, "condition");
  if (rawConditions.length > 0) {
    return filterConditionStateFromQueryInput(
      {
        condition: rawConditions,
        match: params.get("match") ?? undefined,
      },
      ACCOUNT_FILTER_SPEC,
    );
  }
  return normalizeAccountFilterState({
    match: "all",
    conditions: legacyConditionsFromParams(params),
  });
}

export interface AccountFilterQueryValues {
  match: "any" | undefined;
  condition: string[];
}

/** 生成 URL/导出用的规范查询值：all 省略，仅 any 且有效条件 ≥2 条时输出 match=any。 */
export function accountFilterQueryValues(state: AccountFilterState): AccountFilterQueryValues {
  return filterConditionQueryValues(state, ACCOUNT_FILTER_SPEC);
}

/** 将生效状态序列化为规范查询值；all 省略，只有 any 且条件 ≥2 时输出 match=any。 */
export function serializeAccountFilterParams(state: AccountFilterState): AccountFilterQueryValues {
  return accountFilterQueryValues(state);
}

export interface AccountFilterParamUpdates {
  condition: string[];
  match: "any" | undefined;
  provider: undefined;
  kind: undefined;
  status: undefined;
  sync: undefined;
}

/** 应用/移除/清除条件时写入的 URL 参数集合；显式删除旧单值参数与 kind。 */
export function accountFilterParamUpdates(state: AccountFilterState): AccountFilterParamUpdates {
  const values = accountFilterQueryValues(state);
  return {
    condition: values.condition,
    match: values.match,
    provider: undefined,
    kind: undefined,
    status: undefined,
    sync: undefined,
  };
}

export interface AccountFilterQueryInput extends FilterConditionQueryInput {
  provider?: string | readonly string[];
  status?: string | readonly string[];
  sync?: string | readonly string[];
}

function asValueList(value: string | readonly string[] | undefined): string[] {
  if (value === undefined) return [];
  return typeof value === "string" ? [value] : [...value];
}

function legacyConditionsFromInput(input: AccountFilterQueryInput): AccountFilterCondition[] {
  const conditions: AccountFilterCondition[] = [];
  const fields: Array<{
    field: "provider" | "status" | "sync";
    options: readonly AccountFilterOption[];
    raw: string | readonly string[] | undefined;
  }> = [
    { field: "provider", options: ACCOUNT_FILTER_FIELD_MAP.provider.options, raw: input.provider },
    { field: "status", options: ACCOUNT_FILTER_FIELD_MAP.status.options, raw: input.status },
    { field: "sync", options: ACCOUNT_FILTER_FIELD_MAP.sync.options, raw: input.sync },
  ];
  for (const { field, options, raw } of fields) {
    const seen = new Set<string>();
    for (const entry of asValueList(raw)) {
      const value = entry.trim();
      if (!value || seen.has(value)) continue;
      if (!options.some((option) => option.value === value)) continue;
      seen.add(value);
      conditions.push({ field, operator: "equals", value });
      if (conditions.length >= MAX_ACCOUNT_FILTER_CONDITIONS) return conditions;
    }
  }
  return conditions;
}

/** 从已校验的导出查询输入生成规范化条件状态（兼容旧单值参数）。 */
export function accountFilterStateFromQueryInput(
  input: AccountFilterQueryInput,
): AccountFilterState {
  if (input.condition !== undefined) {
    return filterConditionStateFromQueryInput(
      { condition: input.condition, match: input.match },
      ACCOUNT_FILTER_SPEC,
    );
  }
  return normalizeAccountFilterState({
    match: "all",
    conditions: legacyConditionsFromInput(input),
  });
}

export interface AccountFilterInput {
  q?: string;
  filter: AccountFilterState;
}

export function accountMatchesCondition(
  account: AccountSummary,
  condition: AccountFilterCondition,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): boolean {
  const normalized = parseAccountFilterCondition(
    `${condition.field}:${condition.operator}:${condition.value}`,
  );
  if (!normalized) return true;
  switch (normalized.field) {
    case "account": {
      const needle = normalized.value.toLowerCase();
      return (
        matchesFilterText(account.label, normalized.operator, needle) ||
        matchesFilterText(account.id, normalized.operator, needle)
      );
    }
    case "provider":
      return account.provider === normalized.value;
    case "status": {
      const displayStatus = accountDisplayStatus(account);
      if (normalized.value === "attention") {
        return displayStatus === "auth_failed" || displayStatus === "error";
      }
      return displayStatus === normalized.value;
    }
    case "sync": {
      const reason = accountSkipPreview(account, skipFreshMinutes, nowMs);
      return normalized.value === "participating" ? reason === null : reason === normalized.value;
    }
  }
}

export function accountFilterStateMatches(
  account: AccountSummary,
  state: AccountFilterState,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): boolean {
  return filterConditionStateMatches(
    state,
    (condition) => accountMatchesCondition(account, condition, skipFreshMinutes, nowMs),
    ACCOUNT_FILTER_SPEC,
  );
}

export function hasAccountFilterConditions(state: AccountFilterState): boolean {
  return normalizeAccountFilterState(state).conditions.length > 0;
}

export function hasAccountFilters(input: AccountFilterInput): boolean {
  return Boolean(input.q?.trim() || hasAccountFilterConditions(input.filter));
}

function matchesAccountSearch(account: AccountSummary, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [
    account.label,
    account.id,
    account.provider,
    PROVIDER_LABELS[account.provider as ProviderId] ?? account.provider,
    account.profile.loginName ?? "",
    account.profile.email ?? "",
    account.profile.name ?? "",
    account.profile.externalId ?? "",
  ]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

/** 账号列表与导出共用的筛选入口：顶部搜索命中 AND 条件筛选状态命中。 */
export function filterAccounts(
  accounts: readonly AccountSummary[],
  input: AccountFilterInput,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): AccountSummary[] {
  const normalized = normalizeAccountFilterState(input.filter);
  return accounts.filter(
    (account) =>
      matchesAccountSearch(account, input.q ?? "") &&
      accountFilterStateMatches(account, normalized, skipFreshMinutes, nowMs),
  );
}
