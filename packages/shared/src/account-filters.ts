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

/**
 * 从 URL 读取账号 Cloudflare 条件层（宽松模式）：只解析 condition 与 match。
 * 旧单值 provider/status/sync 已由列头层承接，由 parseAccountColumnFilterParams 解析。
 */
export function parseAccountFilterParams(params: AccountQueryParams): AccountFilterState {
  const rawConditions = readAllParams(params, "condition");
  return filterConditionStateFromQueryInput(
    {
      condition: rawConditions,
      match: params.get("match") ?? undefined,
    },
    ACCOUNT_FILTER_SPEC,
  );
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
}

/** 应用/移除/清除条件层时写入的 URL 参数集合；不触碰列头层、搜索与排序分页参数。 */
export function accountFilterParamUpdates(state: AccountFilterState): AccountFilterParamUpdates {
  const values = accountFilterQueryValues(state);
  return {
    condition: values.condition,
    match: values.match,
  };
}

/** 从已校验的查询输入生成规范化条件状态（只解析 condition/match）。 */
export function accountFilterStateFromQueryInput(
  input: FilterConditionQueryInput,
): AccountFilterState {
  return filterConditionStateFromQueryInput(
    { condition: input.condition, match: input.match },
    ACCOUNT_FILTER_SPEC,
  );
}

export const ACCOUNT_COLUMN_FILTERS = [
  {
    key: "account",
    param: "accountId",
    columnLabel: "账号",
    chipLabel: "账号",
    conditionField: "account",
  },
  {
    key: "provider",
    param: "provider",
    columnLabel: "注册商",
    chipLabel: "注册商",
    conditionField: "provider",
  },
  {
    key: "status",
    param: "status",
    columnLabel: "连接状态",
    chipLabel: "连接状态",
    conditionField: "status",
  },
  {
    key: "skipSync",
    param: "sync",
    columnLabel: "跳过全量",
    chipLabel: "跳过全量",
    conditionField: "sync",
  },
] as const;

export type AccountColumnFilterMetadata = (typeof ACCOUNT_COLUMN_FILTERS)[number];
export type AccountColumnFilterKey = AccountColumnFilterMetadata["key"];
export type AccountColumnFilterParamKey = AccountColumnFilterMetadata["param"];

export interface AccountColumnFilterState {
  accountId?: string[];
  provider?: ProviderId[];
  status?: AccountStatusFilter[];
  sync?: AccountSyncFilter[];
}

export const EMPTY_ACCOUNT_COLUMN_FILTER_STATE: AccountColumnFilterState = {};

export const ACCOUNT_CONDITION_PANEL_COLUMN_OVERLAP_NOTE =
  "列筛选也会同时生效，结果需同时满足列筛选与条件筛选。";

export function accountColumnConditionOverlapNote(columnLabel: string): string {
  return `条件筛选也在约束“${columnLabel}”字段，结果需同时满足两层条件。`;
}

export function isAccountColumnFilterKey(value: string): value is AccountColumnFilterKey {
  return ACCOUNT_COLUMN_FILTERS.some((meta) => meta.key === value);
}

export function getAccountColumnFilter(key: AccountColumnFilterKey): AccountColumnFilterMetadata {
  const found = ACCOUNT_COLUMN_FILTERS.find((meta) => meta.key === key);
  if (!found) throw new Error(`Unknown account column filter: ${key}`);
  return found;
}

export function accountColumnFilterParamKey(
  key: AccountColumnFilterKey,
): AccountColumnFilterParamKey {
  return getAccountColumnFilter(key).param;
}

export function accountColumnFilterConditionField(key: AccountColumnFilterKey): AccountFilterField {
  return getAccountColumnFilter(key).conditionField;
}

interface AccountColumnFilterStateInput {
  accountId?: readonly string[];
  provider?: readonly string[];
  status?: readonly string[];
  sync?: readonly string[];
}

function normalizeEnumValues<T extends string>(
  values: readonly string[] | undefined,
  order: readonly T[],
): T[] | undefined {
  if (!values || values.length === 0) return undefined;
  const present = new Set<string>();
  for (const raw of values) {
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (value && (order as readonly string[]).includes(value)) present.add(value);
  }
  const ordered = order.filter((value) => present.has(value));
  return ordered.length > 0 ? ordered : undefined;
}

function normalizeAccountIdValues(values: readonly string[] | undefined): string[] | undefined {
  if (!values || values.length === 0) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!value || value.length > 80 || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result.length > 0 ? result : undefined;
}

function normalizeAccountColumnFilterStateInput(
  input: AccountColumnFilterStateInput,
): AccountColumnFilterState {
  const accountId = normalizeAccountIdValues(input.accountId);
  const provider = normalizeEnumValues(input.provider, PROVIDERS);
  const status = normalizeEnumValues(input.status, ACCOUNT_STATUS_FILTER_VALUES);
  const sync = normalizeEnumValues(input.sync, ACCOUNT_SYNC_FILTER_VALUES);
  const normalized: AccountColumnFilterState = {};
  if (accountId) normalized.accountId = accountId;
  if (provider) normalized.provider = provider;
  if (status) normalized.status = status;
  if (sync) normalized.sync = sync;
  return normalized;
}

export function normalizeAccountColumnFilterState(
  state: AccountColumnFilterState,
): AccountColumnFilterState {
  return normalizeAccountColumnFilterStateInput(state);
}

export function parseAccountColumnFilterParams(
  params: AccountQueryParams,
): AccountColumnFilterState {
  return normalizeAccountColumnFilterStateInput({
    accountId: readAllParams(params, "accountId"),
    provider: readAllParams(params, "provider"),
    status: readAllParams(params, "status"),
    sync: readAllParams(params, "sync"),
  });
}

export interface AccountColumnFilterQueryInput {
  accountId?: string | readonly string[];
  provider?: string | readonly string[];
  status?: string | readonly string[];
  sync?: string | readonly string[];
}

function asStringList(value: string | readonly string[] | undefined): string[] {
  if (value === undefined) return [];
  return typeof value === "string" ? [value] : [...value];
}

export function accountColumnFilterStateFromQueryInput(
  input: AccountColumnFilterQueryInput,
): AccountColumnFilterState {
  return normalizeAccountColumnFilterStateInput({
    accountId: asStringList(input.accountId),
    provider: asStringList(input.provider),
    status: asStringList(input.status),
    sync: asStringList(input.sync),
  });
}

export interface AccountColumnFilterQueryValues {
  accountId?: string[];
  provider?: ProviderId[];
  status?: AccountStatusFilter[];
  sync?: AccountSyncFilter[];
}

/** 生成导出用的规范查询值（只包含已生效字段）。 */
export function accountColumnFilterQueryValues(
  state: AccountColumnFilterState,
): AccountColumnFilterQueryValues {
  const normalized = normalizeAccountColumnFilterState(state);
  const values: AccountColumnFilterQueryValues = {};
  if (normalized.accountId) values.accountId = normalized.accountId;
  if (normalized.provider) values.provider = normalized.provider;
  if (normalized.status) values.status = normalized.status;
  if (normalized.sync) values.sync = normalized.sync;
  return values;
}

export interface AccountColumnFilterParamUpdates {
  accountId: string[] | undefined;
  provider: ProviderId[] | undefined;
  status: AccountStatusFilter[] | undefined;
  sync: AccountSyncFilter[] | undefined;
}

/** 写入 URL 的参数集合：未生效字段为 undefined，用于删除对应重复参数。 */
export function accountColumnFilterParamUpdates(
  state: AccountColumnFilterState,
): AccountColumnFilterParamUpdates {
  const normalized = normalizeAccountColumnFilterState(state);
  return {
    accountId: normalized.accountId,
    provider: normalized.provider,
    status: normalized.status,
    sync: normalized.sync,
  };
}

function selectedColumnValues(
  normalized: AccountColumnFilterState,
  key: AccountColumnFilterKey,
): readonly string[] {
  const param = getAccountColumnFilter(key).param;
  return normalized[param] ?? [];
}

export function accountColumnFilterValues(
  state: AccountColumnFilterState,
  key: AccountColumnFilterKey,
): string[] {
  return [...selectedColumnValues(normalizeAccountColumnFilterState(state), key)];
}

export function countSelectedAccountColumnFilterValues(state: AccountColumnFilterState): number {
  const normalized = normalizeAccountColumnFilterState(state);
  return ACCOUNT_COLUMN_FILTERS.reduce(
    (total, meta) => total + selectedColumnValues(normalized, meta.key).length,
    0,
  );
}

export function hasAccountColumnFilters(state: AccountColumnFilterState): boolean {
  return countSelectedAccountColumnFilterValues(state) > 0;
}

export function accountFilterStateTouchesColumn(
  state: AccountFilterState,
  key: AccountColumnFilterKey,
): boolean {
  const field = accountColumnFilterConditionField(key);
  return normalizeAccountFilterState(state).conditions.some(
    (condition) => condition.field === field,
  );
}

function accountMatchesColumnFilterValue(
  account: AccountSummary,
  key: AccountColumnFilterKey,
  value: string,
  skipFreshMinutes: number,
  nowMs: number,
): boolean {
  switch (key) {
    case "account":
      return account.id === value;
    case "provider":
      return account.provider === value;
    case "status": {
      const displayStatus = accountDisplayStatus(account);
      if (value === "attention") {
        return displayStatus === "auth_failed" || displayStatus === "error";
      }
      return displayStatus === value;
    }
    case "skipSync": {
      const reason = accountSkipPreview(account, skipFreshMinutes, nowMs);
      return value === "participating" ? reason === null : reason === value;
    }
  }
}

function accountMatchesNormalizedColumnFilters(
  account: AccountSummary,
  normalized: AccountColumnFilterState,
  skipFreshMinutes: number,
  nowMs: number,
): boolean {
  for (const meta of ACCOUNT_COLUMN_FILTERS) {
    const values = selectedColumnValues(normalized, meta.key);
    if (values.length === 0) continue;
    const matched = values.some((value) =>
      accountMatchesColumnFilterValue(account, meta.key, value, skipFreshMinutes, nowMs),
    );
    if (!matched) return false;
  }
  return true;
}

export function accountMatchesColumnFilterState(
  account: AccountSummary,
  state: AccountColumnFilterState,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): boolean {
  return accountMatchesNormalizedColumnFilters(
    account,
    normalizeAccountColumnFilterState(state),
    skipFreshMinutes,
    nowMs,
  );
}

export interface AccountFilterInput {
  q?: string;
  filter?: AccountFilterState;
  columnFilters?: AccountColumnFilterState;
}

export type AccountColumnFilterFacets = Record<AccountColumnFilterKey, Record<string, number>>;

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
  return Boolean(
    input.q?.trim() ||
      hasAccountFilterConditions(input.filter ?? EMPTY_ACCOUNT_FILTER_STATE) ||
      hasAccountColumnFilters(input.columnFilters ?? EMPTY_ACCOUNT_COLUMN_FILTER_STATE),
  );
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

/**
 * 每个列头字段的出现次数：在当前 q、完整条件层与其他列头字段选择下统计，
 * 只排除当前字段自身的列头选择（与域名 facets 口径一致）。
 */
export function accountColumnFilterFacets(
  accounts: readonly AccountSummary[],
  input: AccountFilterInput,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): AccountColumnFilterFacets {
  const normalizedFilter = normalizeAccountFilterState(input.filter ?? EMPTY_ACCOUNT_FILTER_STATE);
  const normalizedColumns = normalizeAccountColumnFilterState(
    input.columnFilters ?? EMPTY_ACCOUNT_COLUMN_FILTER_STATE,
  );
  const search = input.q ?? "";
  const facets: AccountColumnFilterFacets = {
    account: {},
    provider: {},
    status: {},
    skipSync: {},
  };
  for (const meta of ACCOUNT_COLUMN_FILTERS) {
    const baseState: AccountColumnFilterState = { ...normalizedColumns };
    delete baseState[meta.param];
    const baseAccounts = accounts.filter(
      (account) =>
        matchesAccountSearch(account, search) &&
        accountFilterStateMatches(account, normalizedFilter, skipFreshMinutes, nowMs) &&
        accountMatchesNormalizedColumnFilters(account, baseState, skipFreshMinutes, nowMs),
    );
    const counts = facets[meta.key];
    if (meta.key === "account") {
      const ids = new Set<string>();
      for (const account of accounts) ids.add(account.id);
      for (const id of selectedColumnValues(normalizedColumns, "account")) ids.add(id);
      for (const id of ids) {
        counts[id] = baseAccounts.filter((account) => account.id === id).length;
      }
      continue;
    }
    const values: readonly string[] =
      meta.key === "provider"
        ? PROVIDERS
        : meta.key === "status"
          ? ACCOUNT_STATUS_FILTER_VALUES
          : ACCOUNT_SYNC_FILTER_VALUES;
    for (const value of values) {
      counts[value] = baseAccounts.filter((account) =>
        accountMatchesColumnFilterValue(account, meta.key, value, skipFreshMinutes, nowMs),
      ).length;
    }
  }
  return facets;
}

/** 账号列表与导出共用的筛选入口：顶部搜索命中 AND 列头值筛选 AND 条件筛选状态命中。 */
export function filterAccounts(
  accounts: readonly AccountSummary[],
  input: AccountFilterInput,
  skipFreshMinutes: number,
  nowMs = Date.now(),
): AccountSummary[] {
  const normalizedFilter = normalizeAccountFilterState(input.filter ?? EMPTY_ACCOUNT_FILTER_STATE);
  const normalizedColumns = normalizeAccountColumnFilterState(
    input.columnFilters ?? EMPTY_ACCOUNT_COLUMN_FILTER_STATE,
  );
  return accounts.filter(
    (account) =>
      matchesAccountSearch(account, input.q ?? "") &&
      accountFilterStateMatches(account, normalizedFilter, skipFreshMinutes, nowMs) &&
      accountMatchesNormalizedColumnFilters(account, normalizedColumns, skipFreshMinutes, nowMs),
  );
}
