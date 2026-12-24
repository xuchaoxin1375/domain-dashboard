import {
  createFilterConditionSpec,
  DOMAIN_ACCOUNT_DISPLAY_STATUSES,
  DOMAIN_BUCKET_FILTERS,
  DOMAIN_EXPIRY_FILTERS,
  DOMAIN_FILTER_FIELD_CONFIGS,
  DOMAIN_FILTER_OPERATOR_LABELS,
  DOMAIN_FILTER_SPEC,
  DOMAIN_SORTS,
  type DomainAccountDisplayStatus,
  type DomainBucketFilter,
  type DomainExpiryFilter,
  type DomainFilterField,
  type DomainFilterState,
  type DomainListQuery,
  type DomainSort,
  type DomainSummary,
  domainFilterQueryValues,
  domainFilterStateFromQueryInput,
  type FilterConditionFieldConfig,
  type FilterConditionSpec,
  type ListPageSize,
  MAX_DOMAIN_FILTER_CONDITIONS,
  matchesDomainConditionState,
  matchesDomainExpiry,
  NORMALIZED_STATUSES,
  PROVIDERS,
  type SortOrder,
} from "@domain-dashboard/shared";
import { parseListPageSize } from "./list-page-size.js";

export const DOMAIN_COLUMN_FILTERS = [
  {
    key: "status",
    param: "status",
    columnLabel: "域名状态",
    chipLabel: "标准状态",
    facetKey: "status",
  },
  {
    key: "accountStatus",
    param: "accountDisplayStatus",
    columnLabel: "账号状态",
    chipLabel: "账号状态",
    facetKey: "accountDisplayStatus",
  },
  {
    key: "provider",
    param: "provider",
    columnLabel: "注册商",
    chipLabel: "注册商",
    facetKey: "provider",
  },
  {
    key: "account",
    param: "accountId",
    columnLabel: "账号",
    chipLabel: "账号",
    facetKey: "accountId",
  },
] as const;

export type DomainColumnFilterKey = (typeof DOMAIN_COLUMN_FILTERS)[number]["key"];
export type DomainColumnFilterMetadata = (typeof DOMAIN_COLUMN_FILTERS)[number];
export type DomainFilterParamKey = DomainColumnFilterMetadata["param"];
export type DomainFacetKey = DomainColumnFilterMetadata["facetKey"];

const CHIP_ORDER: readonly DomainColumnFilterKey[] = [
  "provider",
  "account",
  "accountStatus",
  "status",
];

export function isDomainColumnFilterKey(value: string): value is DomainColumnFilterKey {
  return DOMAIN_COLUMN_FILTERS.some((filter) => filter.key === value);
}

export function getDomainColumnFilter(key: DomainColumnFilterKey): DomainColumnFilterMetadata {
  const found = DOMAIN_COLUMN_FILTERS.find((filter) => filter.key === key);
  if (!found) throw new Error(`Unknown domain column filter: ${key}`);
  return found;
}

export function getChipOrder(): readonly DomainColumnFilterKey[] {
  return CHIP_ORDER;
}

function readEnumList<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T[] | undefined {
  const seen = new Set<T>();
  for (const raw of params.getAll(key)) {
    if (!raw) continue;
    if ((allowed as readonly string[]).includes(raw)) seen.add(raw as T);
  }
  const ordered = allowed.filter((value) => seen.has(value));
  return ordered.length > 0 ? ordered : undefined;
}

function readExpiryList(params: URLSearchParams): DomainExpiryFilter[] | undefined {
  const seen = new Set<DomainExpiryFilter>();
  for (const raw of params.getAll("expiry")) {
    if (!raw || raw === "all") continue;
    if ((DOMAIN_EXPIRY_FILTERS as readonly string[]).includes(raw)) {
      seen.add(raw as DomainExpiryFilter);
    }
  }
  const ordered = DOMAIN_EXPIRY_FILTERS.filter((value) => seen.has(value));
  return ordered.length > 0 ? ordered : undefined;
}

function readStringList(params: URLSearchParams, key: string): string[] | undefined {
  const values = [...new Set(params.getAll(key).filter(Boolean))];
  return values.length > 0 ? values : undefined;
}

function readBucket(params: URLSearchParams): DomainBucketFilter | undefined {
  const value = params.get("bucket");
  return DOMAIN_BUCKET_FILTERS.includes(value as DomainBucketFilter)
    ? (value as DomainBucketFilter)
    : undefined;
}

function readSort(params: URLSearchParams): DomainSort {
  const value = params.get("sort");
  return DOMAIN_SORTS.includes(value as DomainSort) ? (value as DomainSort) : "name";
}

function readOrder(params: URLSearchParams): SortOrder {
  const value = params.get("order");
  return value === "desc" ? "desc" : "asc";
}

/** 从 URL 读取域名页查询状态；重复键与旧单值均解析为去重后的数组。 */
export function readDomainFilters(
  params: URLSearchParams,
  defaultPageSize: ListPageSize,
): DomainListQuery {
  const conditionState = domainFilterStateFromQueryInput({
    condition: params.getAll("condition"),
    match: params.get("match") ?? undefined,
  });
  const conditionValues = domainFilterQueryValues(conditionState);
  return {
    q: params.get("q") ?? "",
    provider: readEnumList(params, "provider", PROVIDERS),
    accountId: readStringList(params, "accountId"),
    accountDisplayStatus: readEnumList(
      params,
      "accountDisplayStatus",
      DOMAIN_ACCOUNT_DISPLAY_STATUSES,
    ),
    status: readEnumList(params, "status", NORMALIZED_STATUSES),
    expiry: readExpiryList(params),
    attention: (params.get("attention") as DomainListQuery["attention"]) ?? undefined,
    bucket: readBucket(params),
    condition: conditionValues.condition.length > 0 ? conditionValues.condition : undefined,
    match: conditionValues.match,
    sort: readSort(params),
    order: readOrder(params),
    page: Math.max(1, Number(params.get("page") ?? "1") || 1),
    pageSize: parseListPageSize(params.get("pageSize")) ?? defaultPageSize,
  };
}

export function readDomainFilterState(
  filters: Pick<DomainListQuery, "condition" | "match">,
): DomainFilterState {
  return domainFilterStateFromQueryInput({
    condition: filters.condition,
    match: filters.match,
  });
}

export function domainFilterStateQueryValues(state: DomainFilterState): {
  condition: string[] | undefined;
  match: "any" | undefined;
} {
  const values = domainFilterQueryValues(state);
  return {
    condition: values.condition.length > 0 ? values.condition : undefined,
    match: values.match,
  };
}

export function domainFilterStateTouchesField(
  state: DomainFilterState,
  field: DomainFilterField,
): boolean {
  return state.conditions.some((condition) => condition.field === field);
}

export function countActiveConditionFilters(
  filters: Pick<DomainListQuery, "condition" | "match">,
): number {
  return readDomainFilterState(filters).conditions.length;
}

export function hasActiveConditionFilters(
  filters: Pick<DomainListQuery, "condition" | "match">,
): boolean {
  return countActiveConditionFilters(filters) > 0;
}

const COLUMN_TO_CONDITION_FIELD: Record<DomainColumnFilterKey, DomainFilterField> = {
  status: "status",
  accountStatus: "accountStatus",
  provider: "provider",
  account: "account",
};

export function columnFilterConditionField(key: DomainColumnFilterKey): DomainFilterField {
  return COLUMN_TO_CONDITION_FIELD[key];
}

export function hasOverlappingConditionForColumn(
  filters: Pick<DomainListQuery, "condition" | "match">,
  key: DomainColumnFilterKey,
): boolean {
  return domainFilterStateTouchesField(
    readDomainFilterState(filters),
    columnFilterConditionField(key),
  );
}

export const CONDITION_PANEL_COLUMN_OVERLAP_NOTE =
  "列筛选也会同时生效，结果需同时满足列筛选与条件筛选。";

export function columnConditionOverlapNote(columnLabel: string): string {
  return `条件筛选也在约束“${columnLabel}”字段，结果需同时满足两层条件。`;
}

/**
 * 生成域名条件面板/摘要使用的字段配置：账号字段选项来自账号列表，并保留
 * 当前生效/草稿中不在列表的账号 ID（显示原始 ID），避免链接或临时刷新丢值。
 */
export function createDomainFilterSpec(
  accounts: readonly { id: string; label: string }[],
  extraAccountIds: readonly string[] = [],
): FilterConditionSpec<DomainFilterField> {
  const accountValues = new Set<string>();
  const options = accounts
    .filter((account) => {
      if (accountValues.has(account.id)) return false;
      accountValues.add(account.id);
      return true;
    })
    .map((account) => ({ value: account.id, label: account.label }));
  for (const id of extraAccountIds) {
    const value = id.trim();
    if (!value || accountValues.has(value)) continue;
    accountValues.add(value);
    options.push({ value, label: `${value}（不在当前账号列表）` });
  }
  const fields: FilterConditionFieldConfig<DomainFilterField>[] = DOMAIN_FILTER_FIELD_CONFIGS.map(
    (config) => (config.field === "account" ? { ...config, options } : config),
  );
  return createFilterConditionSpec(fields, {
    maxConditions: MAX_DOMAIN_FILTER_CONDITIONS,
    operatorLabels: DOMAIN_FILTER_OPERATOR_LABELS,
  });
}

export { DOMAIN_FILTER_SPEC, type DomainFilterField, type DomainFilterState };

/** 写入重复 query 参数；空值/空数组会删除该参数，其余情况按数组顺序 append。 */
export function setDomainFilterParam(
  params: URLSearchParams,
  key: string,
  value: string | readonly string[] | undefined,
): void {
  params.delete(key);
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item) params.append(key, item);
    }
    return;
  }
  if (typeof value === "string" && value) params.set(key, value);
}

/** 切换单个值并按给定选项顺序规范化；取消最后一个值后返回 undefined 以删除 URL 参数。 */
export function toggleOrderedFilterValue(
  current: readonly string[] | undefined,
  value: string,
  order: readonly string[],
): string[] | undefined {
  const next = new Set(current ?? []);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return normalizeOrderedFilterValues([...next], order);
}

/** 按选项顺序规范化选中值并去重；空集合返回 undefined 以删除 URL 参数。 */
export function normalizeOrderedFilterValues(
  values: readonly string[] | undefined,
  order: readonly string[],
): string[] | undefined {
  const present = new Set(values ?? []);
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const candidate of order) {
    if (present.has(candidate) && !seen.has(candidate)) {
      ordered.push(candidate);
      seen.add(candidate);
    }
  }
  for (const candidate of values ?? []) {
    if (present.has(candidate) && !seen.has(candidate)) {
      ordered.push(candidate);
      seen.add(candidate);
    }
  }
  return ordered.length > 0 ? ordered : undefined;
}

export function summarizeFilterValues(
  labels: readonly string[],
  limit = 2,
): { text: string; title: string } {
  const title = labels.join("、");
  if (labels.length <= limit) return { text: title, title };
  return { text: `${labels.slice(0, limit).join("、")} 等 ${labels.length} 项`, title };
}

const ATTENTION_STATUSES = new Set([
  "expired",
  "expiring",
  "suspended",
  "redemption",
  "grace",
  "pending_verification",
]);

/** 客户端“仅看已选”筛选：字段内 OR、字段间 AND，与服务端多值过滤口径一致。 */
export function matchesDomainClientFilters(
  domain: DomainSummary,
  filters: DomainListQuery,
  ignoreAuthFailedAccounts: boolean,
  now: number = Date.now(),
): boolean {
  if (filters.q) {
    const query = filters.q.toLowerCase();
    const name = domain.name.toLowerCase();
    const unicode = domain.unicodeName?.toLowerCase() ?? "";
    if (!name.includes(query) && !unicode.includes(query)) return false;
  }
  if (
    filters.provider &&
    filters.provider.length > 0 &&
    !filters.provider.includes(domain.provider)
  ) {
    return false;
  }
  if (
    filters.accountId &&
    filters.accountId.length > 0 &&
    !filters.accountId.includes(domain.accountId)
  ) {
    return false;
  }
  if (filters.accountDisplayStatus && filters.accountDisplayStatus.length > 0) {
    const displayStatus = resolveAccountDisplayStatus(domain);
    if (!filters.accountDisplayStatus.includes(displayStatus)) return false;
  }
  const bucket = filters.bucket ?? (ignoreAuthFailedAccounts ? "active" : "all");
  if (bucket === "active" && domain.accountBlocked) return false;
  if (bucket === "account_blocked" && !domain.accountBlocked) return false;
  if (bucket === "stopped") {
    if (!domain.stopped) return false;
    if (ignoreAuthFailedAccounts && domain.accountBlocked) return false;
  }
  if (filters.status && filters.status.length > 0 && !filters.status.includes(domain.statusNorm)) {
    return false;
  }
  if (filters.attention && !ATTENTION_STATUSES.has(domain.statusNorm)) return false;
  if (filters.expiry && filters.expiry.length > 0) {
    const matched = filters.expiry.some((window) =>
      matchesDomainExpiry(domain.statusNorm, domain.expiresAt, window, now),
    );
    if (!matched) return false;
  }
  const conditionState = domainFilterStateFromQueryInput({
    condition: filters.condition,
    match: filters.match,
  });
  if (!matchesDomainConditionState(domain, conditionState, now)) return false;
  return true;
}

function resolveAccountDisplayStatus(domain: DomainSummary): DomainAccountDisplayStatus {
  if (domain.accountBlocked) return "auth_failed";
  if (domain.accountStatus === "error") return "error";
  if (domain.accountStatus === "unknown") return "unknown";
  return "normal";
}

export function hasActiveColumnFilters(
  filters: Pick<
    DomainListQuery,
    "provider" | "accountId" | "accountDisplayStatus" | "status" | "expiry"
  >,
): boolean {
  return Boolean(
    filters.provider?.length ||
      filters.accountId?.length ||
      filters.accountDisplayStatus?.length ||
      filters.status?.length ||
      filters.expiry?.length,
  );
}

/** 计数窄屏筛选入口的可编辑列筛选；`expiry` 已无界面入口，不在此计数（URL 过滤与 chip 仍保留）。 */
export function countSelectedColumnFilterValues(
  filters: Pick<DomainListQuery, "provider" | "accountId" | "accountDisplayStatus" | "status">,
): number {
  return (
    (filters.provider?.length ?? 0) +
    (filters.accountId?.length ?? 0) +
    (filters.accountDisplayStatus?.length ?? 0) +
    (filters.status?.length ?? 0)
  );
}
