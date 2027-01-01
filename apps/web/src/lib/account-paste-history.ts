import { createEmptyPasteGridRows } from "./account-paste.js";

/** 批量粘贴编辑会话的统一内容快照：默认注册商与标准字段网格共享同一份历史。 */
export interface AccountPasteEditContent {
  providerDefault: string;
  rows: string[][];
}

export interface AccountPasteEditHistory {
  past: AccountPasteEditContent[];
  present: AccountPasteEditContent;
  future: AccountPasteEditContent[];
  lastCoalesceKey: string | null;
  lastCoalesceAt: number;
}

export const ACCOUNT_PASTE_HISTORY_LIMIT = 50;
export const ACCOUNT_PASTE_COALESCE_WINDOW_MS = 900;

export function createAccountPasteEditContent(providerDefault = ""): AccountPasteEditContent {
  return {
    providerDefault,
    rows: createEmptyPasteGridRows(),
  };
}

export function createAccountPasteEditHistory(providerDefault = ""): AccountPasteEditHistory {
  return {
    past: [],
    present: createAccountPasteEditContent(providerDefault),
    future: [],
    lastCoalesceKey: null,
    lastCoalesceAt: 0,
  };
}

function pushPast(
  past: AccountPasteEditContent[],
  entry: AccountPasteEditContent,
): AccountPasteEditContent[] {
  const next = [...past, entry];
  if (next.length > ACCOUNT_PASTE_HISTORY_LIMIT) {
    next.splice(0, next.length - ACCOUNT_PASTE_HISTORY_LIMIT);
  }
  return next;
}

/**
 * 提交一次编辑快照。相同 coalesceKey 在短时间窗内合并为一步（连续输入）；
 * 传 null 的粘贴/多格粘贴/增删行/清空各自形成独立步骤。
 */
export function commitAccountPasteEdit(
  history: AccountPasteEditHistory,
  next: AccountPasteEditContent,
  options: { coalesceKey?: string | null; now?: number } = {},
): AccountPasteEditHistory {
  const now = options.now ?? Date.now();
  const coalesceKey = options.coalesceKey ?? null;
  if (
    coalesceKey !== null &&
    history.lastCoalesceKey === coalesceKey &&
    now - history.lastCoalesceAt <= ACCOUNT_PASTE_COALESCE_WINDOW_MS
  ) {
    return { ...history, present: next, lastCoalesceAt: now };
  }
  return {
    past: pushPast(history.past, history.present),
    present: next,
    future: [],
    lastCoalesceKey: coalesceKey,
    lastCoalesceAt: now,
  };
}

export function undoAccountPasteEdit(history: AccountPasteEditHistory): AccountPasteEditHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    lastCoalesceKey: null,
    lastCoalesceAt: 0,
  };
}

export function redoAccountPasteEdit(history: AccountPasteEditHistory): AccountPasteEditHistory {
  const next = history.future[0];
  if (!next) return history;
  return {
    past: pushPast(history.past, history.present),
    present: next,
    future: history.future.slice(1),
    lastCoalesceKey: null,
    lastCoalesceAt: 0,
  };
}

export function accountPasteHistoryCanUndo(history: AccountPasteEditHistory): boolean {
  return history.past.length > 0;
}

export function accountPasteHistoryCanRedo(history: AccountPasteEditHistory): boolean {
  return history.future.length > 0;
}
