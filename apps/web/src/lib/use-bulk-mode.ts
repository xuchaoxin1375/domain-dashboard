import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import {
  type BulkEntryOrigin,
  resolveBulkEntryFocusTarget,
  resolveBulkModeState,
} from "./bulk-mode.js";

/**
 * 主数据表批量模式的瞬态状态：零选中打开引导浮条、收起、清空/成功后回焦入口。
 * guideOpen 只保存在页面内存，不写 URL、localStorage、sessionStorage 或服务端。
 */
export function useBulkMode({
  selectedCount,
  inlineTriggerRef,
  moreTriggerRef,
}: {
  selectedCount: number;
  inlineTriggerRef?: RefObject<HTMLButtonElement | null>;
  moreTriggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const [guideOpen, setGuideOpen] = useState(false);
  const dockRef = useRef<HTMLElement>(null);
  const originRef = useRef<BulkEntryOrigin | null>(null);
  const pendingFocusRef = useRef(false);
  const { active: batchActive, guide: guideMode } = resolveBulkModeState({
    guideOpen,
    selectedCount,
  });
  const batchActiveRef = useRef(batchActive);
  batchActiveRef.current = batchActive;

  const focusEntry = useCallback(() => {
    window.requestAnimationFrame(() => {
      const inline = inlineTriggerRef?.current ?? null;
      const more = moreTriggerRef?.current ?? null;
      const targetName = resolveBulkEntryFocusTarget({
        origin: originRef.current,
        inlineConnected: Boolean(inline?.isConnected),
        moreConnected: Boolean(more?.isConnected),
      });
      const target = targetName === "more" ? more : targetName === "inline" ? inline : null;
      if (target?.isConnected) target.focus({ preventScroll: true });
    });
  }, [inlineTriggerRef, moreTriggerRef]);

  const focusDock = useCallback(() => {
    window.requestAnimationFrame(() => {
      dockRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const open = useCallback(
    (origin: BulkEntryOrigin) => {
      originRef.current = origin;
      if (batchActiveRef.current) {
        focusDock();
        return;
      }
      pendingFocusRef.current = true;
      setGuideOpen(true);
    },
    [focusDock],
  );

  useEffect(() => {
    if (!batchActive || !pendingFocusRef.current) return;
    pendingFocusRef.current = false;
    dockRef.current?.focus({ preventScroll: true });
  }, [batchActive]);

  const collapse = useCallback(() => {
    setGuideOpen(false);
    focusEntry();
  }, [focusEntry]);

  const reset = useCallback(() => {
    setGuideOpen(false);
  }, []);

  const resetAfterEmpty = useCallback(() => {
    setGuideOpen(false);
    focusEntry();
  }, [focusEntry]);

  return {
    guideOpen,
    guideMode,
    batchActive,
    dockRef,
    open,
    collapse,
    reset,
    resetAfterEmpty,
  };
}
