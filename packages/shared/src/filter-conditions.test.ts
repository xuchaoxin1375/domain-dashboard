import { describe, expect, it } from "vitest";
import {
  createFilterConditionSpec,
  type FilterConditionFieldConfig,
  type FilterConditionState,
  filterConditionKey,
  filterConditionQueryValues,
  filterConditionStateFromQueryInput,
  filterConditionStateMatches,
  filterConditionSummary,
  filterOptionsFromEnum,
  normalizeFilterConditionState,
  parseFilterCondition,
  validateFilterCondition,
} from "./filter-conditions.js";

type Field = "name" | "state" | "owner";

const fields: FilterConditionFieldConfig<Field>[] = [
  {
    field: "name",
    label: "名称",
    kind: "text",
    defaultOperator: "contains",
    operators: ["contains", "equals", "startsWith", "endsWith"],
    placeholder: "名称",
    options: [],
    maxLength: 10,
  },
  {
    field: "state",
    label: "状态",
    kind: "enum",
    defaultOperator: "equals",
    operators: ["equals"],
    placeholder: "状态",
    options: filterOptionsFromEnum(["open", "closed"] as const, {
      open: "开启",
      closed: "关闭",
    }),
  },
  {
    field: "owner",
    label: "所有者",
    kind: "enum",
    defaultOperator: "equals",
    operators: ["equals"],
    placeholder: "所有者",
    options: [],
    allowUnlistedValues: true,
    maxLength: 8,
  },
];
const spec = createFilterConditionSpec<Field>(fields, { maxConditions: 2 });

describe("generic filter condition core", () => {
  it("parses and validates text, enum and dynamic enum conditions", () => {
    expect(parseFilterCondition("name:startsWith:  Alpha  ", spec)).toEqual({
      field: "name",
      operator: "startsWith",
      value: "Alpha",
    });
    expect(parseFilterCondition("name:contains:a:b", spec)).toEqual({
      field: "name",
      operator: "contains",
      value: "a:b",
    });
    expect(parseFilterCondition("state:equals:open", spec)).toEqual({
      field: "state",
      operator: "equals",
      value: "open",
    });
    expect(parseFilterCondition("owner:equals:owner-1", spec)).toEqual({
      field: "owner",
      operator: "equals",
      value: "owner-1",
    });

    expect(parseFilterCondition("name:contains:12345678901", spec)).toBeNull();
    expect(parseFilterCondition("owner:equals:123456789", spec)).toBeNull();
    expect(parseFilterCondition("state:equals:other", spec)).toBeNull();
    expect(parseFilterCondition("state:contains:open", spec)).toBeNull();
    expect(parseFilterCondition("missing:equals:open", spec)).toBeNull();
    expect(parseFilterCondition("name:contains:", spec)).toBeNull();

    expect(validateFilterCondition("state:equals:open", spec)).toBeNull();
    expect(validateFilterCondition("state:equals:other", spec)).toBe(
      "筛选字段 state 的值不在允许范围内：other",
    );
    expect(validateFilterCondition("name:bogus:open", spec)).toBe(
      "筛选字段 name 不支持操作符：bogus",
    );
    expect(validateFilterCondition("name:contains:", spec)).toBe("筛选值不能为空");
    expect(validateFilterCondition("name", spec)).toBe("筛选条件格式应为 field:operator:value");
  });

  it("normalizes states, caps conditions and only keeps match=any for multiple conditions", () => {
    expect(
      normalizeFilterConditionState(
        {
          match: "any",
          conditions: [
            { field: "name", operator: "contains", value: "  Alpha " },
            { field: "state", operator: "equals", value: "closed" },
            { field: "owner", operator: "equals", value: "overflow" },
          ],
        },
        spec,
      ),
    ).toEqual({
      match: "any",
      conditions: [
        { field: "name", operator: "contains", value: "Alpha" },
        { field: "state", operator: "equals", value: "closed" },
      ],
    });
    expect(
      normalizeFilterConditionState(
        {
          match: "any",
          conditions: [{ field: "state", operator: "equals", value: "open" }],
        },
        spec,
      ),
    ).toEqual({
      match: "all",
      conditions: [{ field: "state", operator: "equals", value: "open" }],
    });
  });

  it("builds summaries, query values and round-trips query input", () => {
    const state: FilterConditionState<Field> = {
      match: "any",
      conditions: [
        { field: "name", operator: "contains", value: "alpha" },
        { field: "state", operator: "equals", value: "open" },
      ],
    };
    const first = state.conditions[0];
    const second = state.conditions[1];
    if (!first || !second) throw new Error("expected two conditions");
    expect(filterConditionSummary(first, spec)).toBe("名称 包含 alpha");
    expect(filterConditionSummary(second, spec)).toBe("状态 等于 开启");
    expect(filterConditionKey(first)).toBe("name:contains:alpha");
    expect(filterConditionQueryValues(state, spec)).toEqual({
      match: "any",
      condition: ["name:contains:alpha", "state:equals:open"],
    });
    expect(
      filterConditionStateFromQueryInput(
        {
          match: "any",
          condition: ["bogus", "state:equals:closed", "name:contains:alpha"],
        },
        spec,
      ),
    ).toEqual({
      match: "any",
      conditions: [
        { field: "state", operator: "equals", value: "closed" },
        { field: "name", operator: "contains", value: "alpha" },
      ],
    });
    expect(filterConditionStateFromQueryInput({ match: "whatever", condition: [] }, spec)).toEqual({
      match: "all",
      conditions: [],
    });
  });

  it("evaluates AND/OR through a predicate", () => {
    const alpha: FilterConditionState<Field> = {
      match: "all",
      conditions: [
        { field: "name", operator: "contains", value: "alpha" },
        { field: "state", operator: "equals", value: "open" },
      ],
    };
    const matches = (condition: (typeof alpha.conditions)[number]) => condition.field === "name";
    expect(filterConditionStateMatches(alpha, matches, spec)).toBe(false);
    expect(filterConditionStateMatches({ ...alpha, match: "any" }, matches, spec)).toBe(true);
    expect(filterConditionStateMatches({ ...alpha, conditions: [] }, () => false, spec)).toBe(true);
  });
});
