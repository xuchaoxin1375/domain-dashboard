import { describe, expect, it } from "vitest";
import {
  ACCOUNT_PASTE_COALESCE_WINDOW_MS,
  ACCOUNT_PASTE_HISTORY_LIMIT,
  accountPasteHistoryCanRedo,
  accountPasteHistoryCanUndo,
  commitAccountPasteEdit,
  createAccountPasteEditContent,
  createAccountPasteEditHistory,
  redoAccountPasteEdit,
  undoAccountPasteEdit,
} from "../src/lib/account-paste-history.js";

function withAccount(account: string) {
  const next = createAccountPasteEditContent();
  const row = next.rows[0] ?? [];
  row[1] = account;
  next.rows[0] = row;
  return next;
}

describe("account paste edit history", () => {
  it("initializes the default provider for a fresh edit session", () => {
    expect(createAccountPasteEditHistory().present.providerDefault).toBe("");
    expect(createAccountPasteEditContent("namesilo").providerDefault).toBe("namesilo");
    expect(createAccountPasteEditHistory("namesilo").present).toMatchObject({
      providerDefault: "namesilo",
      rows: createAccountPasteEditContent("namesilo").rows,
    });
  });

  it("commits grid snapshots, coalesces continuous typing and keeps paste as separate steps", () => {
    let history = createAccountPasteEditHistory();
    history = commitAccountPasteEdit(history, withAccount("a"), {
      coalesceKey: "grid:0:1",
      now: 1000,
    });
    history = commitAccountPasteEdit(history, withAccount("al"), {
      coalesceKey: "grid:0:1",
      now: 1300,
    });
    expect(history.past).toHaveLength(1);
    expect(history.present.rows[0]?.[1]).toBe("al");

    history = commitAccountPasteEdit(history, withAccount("alice\nbob"), {
      coalesceKey: null,
      now: 1500,
    });
    expect(history.past).toHaveLength(2);
    expect(history.present.rows[0]?.[1]).toBe("alice\nbob");

    history = commitAccountPasteEdit(history, withAccount("alice\nbob\ncarol"), {
      coalesceKey: "grid:0:1",
      now: 1500 + ACCOUNT_PASTE_COALESCE_WINDOW_MS + 1,
    });
    expect(history.past).toHaveLength(3);
  });

  it("undoes and redoes snapshots including provider default, clears redo on new edit and resets coalescing", () => {
    let history = createAccountPasteEditHistory();
    history = commitAccountPasteEdit(
      history,
      { ...withAccount("alice"), providerDefault: "spaceship" },
      { now: 100 },
    );
    history = commitAccountPasteEdit(history, withAccount("bob"), { now: 200 });
    expect(accountPasteHistoryCanUndo(history)).toBe(true);
    expect(accountPasteHistoryCanRedo(history)).toBe(false);

    history = undoAccountPasteEdit(history);
    expect(history.present.rows[0]?.[1]).toBe("alice");
    expect(history.present.providerDefault).toBe("spaceship");
    expect(accountPasteHistoryCanRedo(history)).toBe(true);

    history = undoAccountPasteEdit(history);
    expect(history.present.rows[0]?.[1]).toBe("");
    expect(history.present.providerDefault).toBe("");
    expect(accountPasteHistoryCanUndo(history)).toBe(false);
    expect(undoAccountPasteEdit(history)).toBe(history);

    history = redoAccountPasteEdit(history);
    expect(history.present.rows[0]?.[1]).toBe("alice");
    expect(history.present.providerDefault).toBe("spaceship");

    // undo 后立即输入不应与撤销前的合并窗口合并
    history = commitAccountPasteEdit(history, withAccount("alice2"), {
      coalesceKey: "grid:0:1",
      now: 300,
    });
    expect(history.present.rows[0]?.[1]).toBe("alice2");
    expect(accountPasteHistoryCanRedo(history)).toBe(false);
  });

  it("caps undo history at the configured limit", () => {
    let history = createAccountPasteEditHistory();
    for (let index = 1; index <= ACCOUNT_PASTE_HISTORY_LIMIT + 5; index += 1) {
      history = commitAccountPasteEdit(history, withAccount(`user-${index}`), { now: index });
    }
    expect(history.past).toHaveLength(ACCOUNT_PASTE_HISTORY_LIMIT);
    const initial = history.past[0];
    expect(initial?.rows[0]?.[1]).toBe("user-5");
    expect(history.present.rows[0]?.[1]).toBe(`user-${ACCOUNT_PASTE_HISTORY_LIMIT + 5}`);
  });
});
