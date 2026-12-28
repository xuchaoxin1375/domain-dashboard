import { normalizeDomainSearch } from "./domains.js";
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
import type { DomainSummary } from "./schemas.js";
import {
  DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  DOMAIN_ACCOUNT_STATUS_LABELS,
  DOMAIN_EXPIRY_FILTERS,
  type DomainAccountDisplayStatus,
  type DomainExpiryFilter,
  matchesDomainExpiry,
  NORMALIZED_STATUSES,
  type NormalizedStatus,
  PROVIDER_LABELS,
  PROVIDERS,
  type ProviderId,
  resolveDomainAccountDisplayStatus,
  STATUS_LABELS,
} from "./status.js";

export const DOMAIN_FILTER_FIELDS = [
  "domain",
  "status",
  "accountStatus",
  "provider",
  "account",
  "expiry",
] as const;
export type DomainFilterField = (typeof DOMAIN_FILTER_FIELDS)[number];

export const DOMAIN_FILTER_OPERATORS = FILTER_CONDITION_OPERATORS;
export type DomainFilterOperator = FilterConditionOperator;

export const DOMAIN_FILTER_MATCHES = FILTER_CONDITION_MATCHES;
export type DomainFilterMatch = FilterConditionMatch;

export const MAX_DOMAIN_FILTER_CONDITIONS = MAX_FILTER_CONDITIONS;
export const MAX_DOMAIN_FILTER_TEXT_LENGTH = MAX_FILTER_TEXT_LENGTH;
const MAX_DOMAIN_ACCOUNT_FILTER_LENGTH = 80;

export type DomainFilterCondition = FilterCondition<DomainFilterField>;
export type DomainFilterState = FilterConditionState<DomainFilterField>;

export const EMPTY_DOMAIN_FILTER_STATE: DomainFilterState = {
  match: "all",
  conditions: [],
};

export type DomainFilterOption = FilterConditionOption;
export type DomainFilterFieldConfig = FilterConditionFieldConfig<DomainFilterField>;

export const DOMAIN_FILTER_OPERATOR_LABELS: Readonly<Record<DomainFilterOperator, string>> = {
  contains: "包含",
  equals: "等于",
  startsWith: "开头是",
  endsWith: "结尾是",
};

export const DOMAIN_EXPIRY_FILTER_LABELS: Record<DomainExpiryFilter, string> = {
  expired: "已过期",
  "7d": "7 天内",
  "14d": "14 天内",
  "30d": "30 天内",
  grace: "宽限期",
  redemption: "赎回期",
};

const DOMAIN_FILTER_OPERATORS_BY_KIND: Record<"text" | "enum", readonly DomainFilterOperator[]> = {
  text: DOMAIN_FILTER_OPERATORS,
  enum: ["equals"],
};

export const DOMAIN_FILTER_FIELD_CONFIGS: readonly DomainFilterFieldConfig[] = [
  {
    field: "domain",
    label: "域名",
    kind: "text",
    defaultOperator: "contains",
    operators: DOMAIN_FILTER_OPERATORS_BY_KIND.text,
    placeholder: "域名、Unicode 名称或网址",
    options: [],
    maxLength: MAX_DOMAIN_FILTER_TEXT_LENGTH,
  },
  {
    field: "status",
    label: "域名状态",
    kind: "enum",
    defaultOperator: "equals",
    operators: DOMAIN_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择域名状态",
    options: filterOptionsFromEnum(NORMALIZED_STATUSES, STATUS_LABELS),
  },
  {
    field: "accountStatus",
    label: "账号状态",
    kind: "enum",
    defaultOperator: "equals",
    operators: DOMAIN_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择账号状态",
    options: filterOptionsFromEnum(DOMAIN_ACCOUNT_DISPLAY_STATUSES, DOMAIN_ACCOUNT_STATUS_LABELS),
  },
  {
    field: "provider",
    label: "注册商",
    kind: "enum",
    defaultOperator: "equals",
    operators: DOMAIN_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择注册商",
    options: filterOptionsFromEnum(PROVIDERS, PROVIDER_LABELS),
  },
  {
    field: "account",
    label: "账号",
    kind: "enum",
    defaultOperator: "equals",
    operators: DOMAIN_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择账号",
    options: [],
    maxLength: MAX_DOMAIN_ACCOUNT_FILTER_LENGTH,
    allowUnlistedValues: true,
  },
  {
    field: "expiry",
    label: "到期时间",
    kind: "enum",
    defaultOperator: "equals",
    operators: DOMAIN_FILTER_OPERATORS_BY_KIND.enum,
    placeholder: "选择到期时间",
    options: filterOptionsFromEnum(DOMAIN_EXPIRY_FILTERS, DOMAIN_EXPIRY_FILTER_LABELS),
  },
];

export const DOMAIN_FILTER_FIELD_MAP = Object.fromEntries(
  DOMAIN_FILTER_FIELD_CONFIGS.map((config) => [config.field, config]),
) as Record<DomainFilterField, DomainFilterFieldConfig>;

export const DOMAIN_FILTER_SPEC = createFilterConditionSpec<DomainFilterField>(
  DOMAIN_FILTER_FIELD_CONFIGS,
  {
    maxConditions: MAX_DOMAIN_FILTER_CONDITIONS,
    operatorLabels: DOMAIN_FILTER_OPERATOR_LABELS,
  },
);

export function isDomainFilterField(value: string): value is DomainFilterField {
  return isFilterConditionField(value, DOMAIN_FILTER_SPEC);
}

export function isDomainFilterOperator(value: string): value is DomainFilterOperator {
  return isFilterConditionOperator(value);
}

export function domainFilterFieldLabel(field: DomainFilterField): string {
  return filterConditionFieldLabel(field, DOMAIN_FILTER_SPEC);
}

export function domainFilterOperatorLabel(operator: DomainFilterOperator): string {
  return filterConditionOperatorLabel(operator, DOMAIN_FILTER_SPEC);
}

export function domainFilterValueLabel(field: DomainFilterField, value: string): string {
  return filterConditionValueLabel(field, value, DOMAIN_FILTER_SPEC);
}

export function domainFilterConditionSummary(condition: DomainFilterCondition): string {
  if (condition.field !== "domain") return filterConditionSummary(condition, DOMAIN_FILTER_SPEC);
  const search = normalizeDomainSearch(condition.value);
  if (!search.normalized) return filterConditionSummary(condition, DOMAIN_FILTER_SPEC);
  const summary = filterConditionSummary({ ...condition, value: search.term }, DOMAIN_FILTER_SPEC);
  return `${summary}（由 ${search.raw} 规范化）`;
}

export function domainFilterConditionKey(condition: DomainFilterCondition): string {
  return filterConditionKey(condition);
}

/** 解析单个 URL/API 条件字符串；非法格式、字段、操作符或值返回 null。 */
export function parseDomainFilterCondition(raw: string): DomainFilterCondition | null {
  return parseFilterCondition<DomainFilterField>(raw, DOMAIN_FILTER_SPEC);
}

/** 严格校验域名筛选条件字符串，返回可读错误；合法时返回 null。 */
export function validateDomainFilterCondition(raw: string): string | null {
  return validateFilterCondition(raw, DOMAIN_FILTER_SPEC);
}

/** 规范化生效状态：去空值/非法行、限制最多 5 条，有效条件不超过 1 条时 match 归一为 all。 */
export function normalizeDomainFilterState(state: DomainFilterState): DomainFilterState {
  return normalizeFilterConditionState(state, DOMAIN_FILTER_SPEC);
}

/** 生成 URL/导出用的规范查询值：all 省略，仅 any 且有效条件 ≥2 条时输出 match=any。 */
export function domainFilterQueryValues(state: DomainFilterState): {
  match: "any" | undefined;
  condition: string[];
} {
  return filterConditionQueryValues(state, DOMAIN_FILTER_SPEC);
}

/** 从 URL/API 查询输入解析条件状态（宽松模式，非法项忽略）。 */
export function domainFilterStateFromQueryInput(
  input: FilterConditionQueryInput,
): DomainFilterState {
  return filterConditionStateFromQueryInput(input, DOMAIN_FILTER_SPEC);
}

export function hasDomainFilterConditions(state: DomainFilterState): boolean {
  return normalizeDomainFilterState(state).conditions.length > 0;
}

function matchesDomainCondition(domain: DomainSummary, condition: DomainFilterCondition): boolean {
  switch (condition.field) {
    case "domain": {
      const needle = normalizeDomainSearch(condition.value).term;
      if (!needle) return false;
      return (
        matchesFilterText(domain.name, condition.operator, needle) ||
        (domain.unicodeName
          ? matchesFilterText(domain.unicodeName, condition.operator, needle)
          : false)
      );
    }
    case "status":
      return domain.statusNorm === (condition.value as NormalizedStatus);
    case "accountStatus": {
      const displayStatus = resolveDomainAccountDisplayStatus(
        domain.accountStatus,
        domain.accountBlocked,
      );
      return displayStatus === (condition.value as DomainAccountDisplayStatus);
    }
    case "provider":
      return domain.provider === (condition.value as ProviderId);
    case "account":
      return domain.accountId === condition.value;
    case "expiry":
      return matchesDomainExpiry(
        domain.statusNorm,
        domain.expiresAt,
        condition.value as DomainExpiryFilter,
      );
  }
}

/** 客户端与服务端共用的条件层匹配：AND（默认）或 OR（≥2 条且 match=any）。 */
export function matchesDomainConditionState(
  domain: DomainSummary,
  state: DomainFilterState,
  nowMs = Date.now(),
): boolean {
  const normalized = normalizeDomainFilterState(state);
  return filterConditionStateMatches(
    normalized,
    (condition) => {
      if (condition.field === "expiry") {
        return matchesDomainExpiry(
          domain.statusNorm,
          domain.expiresAt,
          condition.value as DomainExpiryFilter,
          nowMs,
        );
      }
      return matchesDomainCondition(domain, condition);
    },
    DOMAIN_FILTER_SPEC,
  );
}
