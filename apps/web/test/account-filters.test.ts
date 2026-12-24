import type { AccountSummary } from "@domain-dashboard/shared";
import { describe, expect, it } from "vitest";
import {
  type AccountFilterState,
  accountFilterDraftContainsSyncFresh,
  accountFilterParamUpdates,
  accountFilterQueryValues,
  accountFilterStateContainsSyncFresh,
  accountFilterStateFromQueryInput,
  blankAccountFilterRow,
  changeAccountFilterRowField,
  createAccountFilterDraft,
  draftToAccountFilterState,
  EMPTY_ACCOUNT_FILTER_STATE,
  filterAccounts,
  parseAccountColumnFilterParams,
  parseAccountFilterParams,
  removeAccountFilterCondition,
} from "../src/lib/account-filters.js";

const RECENT_TIME = "2026-12-16T11:30:00.000Z";
const NOW = Date.parse("2026-12-16T12:00:00.000Z");

function account(
  overrides: Partial<AccountSummary> & Pick<AccountSummary, "id" | "provider" | "label">,
): AccountSummary {
  const { id, provider, label, ...rest } = overrides;
  return {
    id,
    provider,
    label,
    kind: "live",
    profile: { loginName: null, email: null, name: null, externalId: null },
    profileSources: { loginName: null, email: null, name: null, externalId: null },
    status: "connected",
    capabilities: {
      listDomains: true,
      getDomain: true,
      readNameservers: true,
      updateNameservers: true,
      dnsRecords: false,
      renew: false,
    },
    domainCount: 0,
    domainInventory: [],
    syncPaused: false,
    lastErrorCode: null,
    lastErrorMessage: null,
    lastErrorAt: null,
    lastCheckedAt: "2026-12-16T00:00:00.000Z",
    lastListSyncAt: "2026-12-16T09:00:00.000Z",
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T00:00:00.000Z",
    ...rest,
  };
}

const sampleState: AccountFilterState = {
  match: "any",
  conditions: [
    { field: "provider", operator: "equals", value: "spaceship" },
    { field: "account", operator: "contains", value: "alpha" },
  ],
};

describe("account filter draft helpers", () => {
  it("creates a fresh draft from applied conditions or a blank row when empty", () => {
    const empty = createAccountFilterDraft(EMPTY_ACCOUNT_FILTER_STATE);
    expect(empty.match).toBe("all");
    expect(empty.conditions).toHaveLength(1);
    expect(empty.conditions[0]).toMatchObject({
      field: "account",
      operator: "contains",
      value: "",
    });

    const draft = createAccountFilterDraft(sampleState);
    expect(draft.match).toBe("any");
    expect(draft.conditions).toHaveLength(2);
    expect(
      draft.conditions.map(({ field, operator, value }) => ({ field, operator, value })),
    ).toEqual(sampleState.conditions);
    // 每次打开复制新行 id，且不与生效状态共享可变对象。
    expect(draft.conditions[0]?.id).not.toBe(draft.conditions[1]?.id);
    const reopened = createAccountFilterDraft(sampleState);
    expect(reopened.conditions[0]?.id).not.toBe(draft.conditions[0]?.id);
  });

  it("resets operator and value when the field changes, and normalizes on apply", () => {
    const providerRow = blankAccountFilterRow("provider");
    expect(providerRow.operator).toBe("equals");
    const textRow = changeAccountFilterRowField(providerRow, "account");
    expect(textRow).toMatchObject({ field: "account", operator: "contains", value: "" });
    const textRowWithValue = { ...textRow, value: "  alpha  ", operator: "startsWith" as const };
    const backToProvider = changeAccountFilterRowField(textRowWithValue, "provider");
    expect(backToProvider).toMatchObject({ field: "provider", operator: "equals", value: "" });

    const draft = createAccountFilterDraft(EMPTY_ACCOUNT_FILTER_STATE);
    const blank = draft.conditions[0];
    if (!blank) throw new Error("expected one blank draft row");
    const applied = draftToAccountFilterState({
      match: "any",
      conditions: [
        { ...blank, field: "account", operator: "contains", value: "  alpha  " },
        { ...blank, id: blank.id + 1, field: "provider", operator: "equals", value: "" },
        { ...blank, id: blank.id + 2, field: "provider", operator: "equals", value: "spaceship" },
      ],
    });
    expect(applied).toEqual({
      match: "any",
      conditions: [
        { field: "account", operator: "contains", value: "alpha" },
        { field: "provider", operator: "equals", value: "spaceship" },
      ],
    });
    expect(
      draftToAccountFilterState({
        match: "any",
        conditions: [blank],
      }),
    ).toEqual({ match: "all", conditions: [] });
  });

  it("removes conditions and renormalizes match", () => {
    const removed = removeAccountFilterCondition(sampleState, 0);
    expect(removed).toEqual({
      match: "all",
      conditions: [{ field: "account", operator: "contains", value: "alpha" }],
    });
  });

  it("detects sync=fresh in draft and applied state for skipFreshMinutes 0 warning", () => {
    const freshState: AccountFilterState = {
      match: "all",
      conditions: [{ field: "sync", operator: "equals", value: "fresh" }],
    };
    expect(accountFilterStateContainsSyncFresh(freshState)).toBe(true);
    expect(accountFilterStateContainsSyncFresh(sampleState)).toBe(false);
    expect(accountFilterDraftContainsSyncFresh(createAccountFilterDraft(freshState))).toBe(true);
    expect(accountFilterDraftContainsSyncFresh(createAccountFilterDraft(sampleState))).toBe(false);
  });

  it("serializes condition params, removes legacy params and shares filtering semantics", () => {
    expect(accountFilterQueryValues(sampleState)).toEqual({
      match: "any",
      condition: ["provider:equals:spaceship", "account:contains:alpha"],
    });
    expect(accountFilterQueryValues(EMPTY_ACCOUNT_FILTER_STATE)).toEqual({
      match: undefined,
      condition: [],
    });
    expect(accountFilterParamUpdates(EMPTY_ACCOUNT_FILTER_STATE)).toEqual({
      condition: [],
      match: undefined,
    });

    const conditionOnly = parseAccountFilterParams(
      new URLSearchParams("status=attention&kind=mock"),
    );
    expect(conditionOnly).toEqual({ match: "all", conditions: [] });
    expect(
      parseAccountColumnFilterParams(new URLSearchParams("status=attention&kind=mock")),
    ).toEqual({ status: ["attention"] });
    expect(
      accountFilterStateFromQueryInput({
        condition: ["provider:equals:hostinger"],
        match: "any",
      }),
    ).toEqual({
      match: "all",
      conditions: [{ field: "provider", operator: "equals", value: "hostinger" }],
    });

    const rows = [
      account({ id: "s-normal", provider: "spaceship", label: "Space Normal" }),
      account({
        id: "h-auth",
        provider: "hostinger",
        label: "Host Auth",
        status: "error",
        lastErrorCode: "PROVIDER_AUTH",
      }),
      account({
        id: "n-fresh",
        provider: "namesilo",
        label: "Name Fresh",
        lastListSyncAt: RECENT_TIME,
      }),
    ];
    expect(
      filterAccounts(
        rows,
        {
          q: "",
          filter: {
            match: "all",
            conditions: [{ field: "status", operator: "equals", value: "attention" }],
          },
        },
        60,
        NOW,
      ).map((item) => item.id),
    ).toEqual(["h-auth"]);
    expect(
      filterAccounts(
        rows,
        {
          q: "",
          filter: {
            match: "any",
            conditions: [
              { field: "provider", operator: "equals", value: "spaceship" },
              { field: "sync", operator: "equals", value: "fresh" },
            ],
          },
        },
        60,
        NOW,
      ).map((item) => item.id),
    ).toEqual(["s-normal", "n-fresh"]);
    expect(
      filterAccounts(
        rows,
        {
          q: "",
          filter: {
            match: "all",
            conditions: [{ field: "sync", operator: "equals", value: "fresh" }],
          },
        },
        0,
        NOW,
      ),
    ).toEqual([]);
  });
});
