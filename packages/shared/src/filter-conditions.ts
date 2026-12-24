export const FILTER_CONDITION_OPERATORS = ["contains", "equals", "startsWith", "endsWith"] as const;
export type FilterConditionOperator = (typeof FILTER_CONDITION_OPERATORS)[number];

export const FILTER_CONDITION_MATCHES = ["all", "any"] as const;
export type FilterConditionMatch = (typeof FILTER_CONDITION_MATCHES)[number];

export const MAX_FILTER_CONDITIONS = 5;
export const MAX_FILTER_TEXT_LENGTH = 200;

export const FILTER_CONDITION_OPERATOR_LABELS: Readonly<Record<FilterConditionOperator, string>> = {
  contains: "包含",
  equals: "等于",
  startsWith: "开头是",
  endsWith: "结尾是",
};

export interface FilterCondition<Field extends string = string> {
  field: Field;
  operator: FilterConditionOperator;
  value: string;
}

export interface FilterConditionState<Field extends string = string> {
  match: FilterConditionMatch;
  conditions: FilterCondition<Field>[];
}

export interface FilterConditionOption {
  value: string;
  label: string;
}

export interface FilterConditionFieldConfig<Field extends string = string> {
  field: Field;
  label: string;
  kind: "text" | "enum";
  defaultOperator: FilterConditionOperator;
  operators: readonly FilterConditionOperator[];
  placeholder: string;
  options: readonly FilterConditionOption[];
  maxLength?: number;
  /**
   * 动态枚举或历史 ID 字段允许未出现在当前选项列表中的稳定值；
   * 仍要求去首尾空白后非空并满足 maxLength。
   */
  allowUnlistedValues?: boolean;
}

export type FilterConditionFieldMap<Field extends string = string> = Record<
  Field,
  FilterConditionFieldConfig<Field>
>;

export interface FilterConditionSpec<Field extends string = string> {
  fields: readonly FilterConditionFieldConfig<Field>[];
  fieldMap: Readonly<FilterConditionFieldMap<Field>>;
  maxConditions: number;
  operatorLabels: Readonly<Record<FilterConditionOperator, string>>;
}

export function createFilterConditionSpec<Field extends string>(
  fields: readonly FilterConditionFieldConfig<Field>[],
  options: {
    maxConditions?: number;
    operatorLabels?: Readonly<Record<FilterConditionOperator, string>>;
  } = {},
): FilterConditionSpec<Field> {
  const fieldMap = Object.fromEntries(
    fields.map((config) => [config.field, config]),
  ) as FilterConditionFieldMap<Field>;
  return {
    fields,
    fieldMap,
    maxConditions: options.maxConditions ?? MAX_FILTER_CONDITIONS,
    operatorLabels: options.operatorLabels ?? FILTER_CONDITION_OPERATOR_LABELS,
  };
}

export function filterOptionsFromEnum<T extends string>(
  values: readonly T[],
  labels: Record<T, string>,
): FilterConditionOption[] {
  return values.map((value) => ({ value, label: labels[value] }));
}

export function isFilterConditionOperator(value: string): value is FilterConditionOperator {
  return (FILTER_CONDITION_OPERATORS as readonly string[]).includes(value);
}

export function isFilterConditionField<Field extends string>(
  value: string,
  spec: FilterConditionSpec<Field>,
): value is Field {
  return Object.hasOwn(spec.fieldMap, value);
}

export interface FilterConditionParts {
  field: string;
  operator: string;
  value: string;
}

/** 只按前两个冒号切分字段/操作符/值，值内部冒号保留。 */
export function splitFilterCondition(raw: string): FilterConditionParts | null {
  if (typeof raw !== "string") return null;
  const first = raw.indexOf(":");
  if (first <= 0) return null;
  const second = raw.indexOf(":", first + 1);
  if (second <= first + 1) return null;
  return {
    field: raw.slice(0, first),
    operator: raw.slice(first + 1, second),
    value: raw.slice(second + 1),
  };
}

function conditionValueLimit<Field extends string>(
  config: FilterConditionFieldConfig<Field>,
): number | undefined {
  return config.maxLength ?? (config.kind === "text" ? MAX_FILTER_TEXT_LENGTH : undefined);
}

function validateParts<Field extends string>(
  parts: FilterConditionParts,
  spec: FilterConditionSpec<Field>,
): { condition: FilterCondition<Field> } | { error: string } {
  if (!isFilterConditionField(parts.field, spec)) {
    return { error: `未知筛选字段：${parts.field}` };
  }
  const config = spec.fieldMap[parts.field];
  if (!isFilterConditionOperator(parts.operator) || !config.operators.includes(parts.operator)) {
    return { error: `筛选字段 ${parts.field} 不支持操作符：${parts.operator}` };
  }
  const value = parts.value.trim();
  if (!value) return { error: "筛选值不能为空" };
  const maxLength = conditionValueLimit(config);
  if (maxLength !== undefined && value.length > maxLength) {
    return { error: `筛选值不能超过 ${maxLength} 个字符` };
  }
  if (config.kind === "enum") {
    if (parts.operator !== config.defaultOperator) {
      return { error: `筛选字段 ${parts.field} 仅支持 ${config.defaultOperator}` };
    }
    if (!config.allowUnlistedValues && !config.options.some((option) => option.value === value)) {
      return { error: `筛选字段 ${parts.field} 的值不在允许范围内：${value}` };
    }
  }
  return {
    condition: {
      field: parts.field,
      operator: parts.operator,
      value,
    },
  };
}

/** 解析单个 URL/API 条件字符串；非法格式、字段、操作符或值返回 null。 */
export function parseFilterCondition<Field extends string>(
  raw: string,
  spec: FilterConditionSpec<Field>,
): FilterCondition<Field> | null {
  const parts = splitFilterCondition(raw);
  if (!parts) return null;
  const result = validateParts(parts, spec);
  return "error" in result ? null : result.condition;
}

/** 严格校验条件字符串，返回可读错误；合法时返回 null。 */
export function validateFilterCondition<Field extends string>(
  raw: string,
  spec: FilterConditionSpec<Field>,
): string | null {
  if (typeof raw !== "string") return "筛选条件必须是字符串";
  const parts = splitFilterCondition(raw);
  if (!parts) return "筛选条件格式应为 field:operator:value";
  const result = validateParts(parts, spec);
  return "error" in result ? result.error : null;
}

/** 规范化生效状态：去空值/非法行、限制最大条数，有效条件不超过 1 条时 match 归一为 all。 */
export function normalizeFilterConditionState<Field extends string>(
  state: FilterConditionState<Field>,
  spec: FilterConditionSpec<Field>,
): FilterConditionState<Field> {
  const conditions: FilterCondition<Field>[] = [];
  for (const condition of state.conditions ?? []) {
    if (conditions.length >= spec.maxConditions) break;
    if (!condition || typeof condition !== "object") continue;
    if (
      typeof condition.field !== "string" ||
      typeof condition.operator !== "string" ||
      typeof condition.value !== "string"
    ) {
      continue;
    }
    const normalized = parseFilterCondition(
      `${condition.field}:${condition.operator}:${condition.value}`,
      spec,
    );
    if (normalized) conditions.push(normalized);
  }
  return {
    match: conditions.length > 1 && state.match === "any" ? "any" : "all",
    conditions,
  };
}

export function filterConditionFieldLabel<Field extends string>(
  field: Field,
  spec: FilterConditionSpec<Field>,
): string {
  return spec.fieldMap[field].label;
}

export function filterConditionOperatorLabel<Field extends string>(
  operator: FilterConditionOperator,
  spec: FilterConditionSpec<Field>,
): string {
  return spec.operatorLabels[operator];
}

export function filterConditionValueLabel<Field extends string>(
  field: Field,
  value: string,
  spec: FilterConditionSpec<Field>,
): string {
  const config = spec.fieldMap[field];
  if (config.kind === "enum") {
    return config.options.find((option) => option.value === value)?.label ?? value;
  }
  return value;
}

export function filterConditionSummary<Field extends string>(
  condition: FilterCondition<Field>,
  spec: FilterConditionSpec<Field>,
): string {
  return `${filterConditionFieldLabel(condition.field, spec)} ${filterConditionOperatorLabel(
    condition.operator,
    spec,
  )} ${filterConditionValueLabel(condition.field, condition.value, spec)}`;
}

export function filterConditionKey(condition: FilterCondition<string>): string {
  return `${condition.field}:${condition.operator}:${condition.value}`;
}

export interface FilterConditionQueryValues {
  match: "any" | undefined;
  condition: string[];
}

/** 生成 URL/导出用的规范查询值：all 省略，仅 any 且有效条件 ≥2 条时输出 match=any。 */
export function filterConditionQueryValues<Field extends string>(
  state: FilterConditionState<Field>,
  spec: FilterConditionSpec<Field>,
): FilterConditionQueryValues {
  const normalized = normalizeFilterConditionState(state, spec);
  return {
    match: normalized.match === "any" && normalized.conditions.length > 1 ? "any" : undefined,
    condition: normalized.conditions.map(filterConditionKey),
  };
}

export interface FilterConditionQueryInput {
  match?: string;
  condition?: readonly string[];
}

/** 从已校验/已读取的查询输入解析规范化条件状态；非法项忽略，不回溯旧参数。 */
export function filterConditionStateFromQueryInput<Field extends string>(
  input: FilterConditionQueryInput,
  spec: FilterConditionSpec<Field>,
): FilterConditionState<Field> {
  const conditions: FilterCondition<Field>[] = [];
  for (const raw of input.condition ?? []) {
    if (conditions.length >= spec.maxConditions) break;
    const parsed = parseFilterCondition(raw, spec);
    if (parsed) conditions.push(parsed);
  }
  return normalizeFilterConditionState(
    {
      match: input.match === "any" ? "any" : "all",
      conditions,
    },
    spec,
  );
}

export function filterConditionStateMatches<Field extends string>(
  state: FilterConditionState<Field>,
  predicate: (condition: FilterCondition<Field>) => boolean,
  spec: FilterConditionSpec<Field>,
): boolean {
  const normalized = normalizeFilterConditionState(state, spec);
  if (normalized.conditions.length === 0) return true;
  return normalized.match === "any" && normalized.conditions.length > 1
    ? normalized.conditions.some(predicate)
    : normalized.conditions.every(predicate);
}

export function matchesFilterText(
  value: string,
  operator: FilterConditionOperator,
  normalizedNeedle: string,
): boolean {
  const candidate = value.toLowerCase();
  switch (operator) {
    case "equals":
      return candidate === normalizedNeedle;
    case "startsWith":
      return candidate.startsWith(normalizedNeedle);
    case "endsWith":
      return candidate.endsWith(normalizedNeedle);
    case "contains":
      return candidate.includes(normalizedNeedle);
  }
}
