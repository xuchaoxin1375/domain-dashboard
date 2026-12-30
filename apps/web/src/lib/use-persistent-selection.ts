import { type Dispatch, type SetStateAction, useCallback, useEffect, useState } from "react";
import { readStoredSelectionIds, writeStoredSelectionIds } from "./selection-storage.js";

interface PersistentSelectionState {
  key: string;
  ids: Set<string>;
}

/**
 * 以当前标签页 sessionStorage 初始化的选择集合：
 * 读取损坏/存储不可用时回退空集合；选择变化写回或移除键，写入异常不阻塞页面。
 * 调用方另需在数据加载/解析完成后裁剪失效项。
 */
export function usePersistentSelectionIds(
  storageKey: string,
): [Set<string>, Dispatch<SetStateAction<Set<string>>>] {
  const [state, setState] = useState<PersistentSelectionState>(() => ({
    key: storageKey,
    ids: new Set(readStoredSelectionIds(storageKey)),
  }));
  let active = state;
  if (active.key !== storageKey) {
    active = { key: storageKey, ids: new Set(readStoredSelectionIds(storageKey)) };
    setState(active);
  }
  const setSelectedIds = useCallback<Dispatch<SetStateAction<Set<string>>>>(
    (update) => {
      setState((previous) => {
        const base =
          previous.key === storageKey ? previous.ids : new Set(readStoredSelectionIds(storageKey));
        const next = typeof update === "function" ? update(base) : update;
        if (previous.key === storageKey && next === base) return previous;
        return { key: storageKey, ids: next };
      });
    },
    [storageKey],
  );
  useEffect(() => {
    if (state.key === storageKey) writeStoredSelectionIds(storageKey, state.ids);
  }, [state, storageKey]);
  return [active.ids, setSelectedIds];
}
