import type { AccountDirectoryValidation } from "@domain-dashboard/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, validateAccountDirectory } from "../api/client.js";

export const DIRECTORY_VALIDATION_DEBOUNCE_MS = 300;

export type DirectoryValidationState =
  | { phase: "idle" }
  | { phase: "checking"; value: string }
  | { phase: "valid"; value: string; result: AccountDirectoryValidation }
  | { phase: "invalid"; value: string; message: string; result?: AccountDirectoryValidation }
  | { phase: "error"; value: string; message: string };

export interface DirectoryValidationOutcome {
  valid: boolean;
  stale?: boolean;
  message?: string;
  result?: AccountDirectoryValidation;
  state?: DirectoryValidationState;
}

const STALE_MESSAGE = "目录路径已修改，请重新校验。";

export function directoryInputError(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return "请输入目录路径。";
  if (trimmed.length > 4096) return "路径长度不能超过 4096 个字符。";
  return null;
}

export function isDirectoryValidationInvalid(state: DirectoryValidationState): boolean {
  return state.phase === "invalid" || state.phase === "error";
}

export function useAccountDirectoryValidation() {
  const [state, setState] = useState<DirectoryValidationState>({ phase: "idle" });
  const stateRef = useRef<DirectoryValidationState>({ phase: "idle" });
  const sequenceRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const applyState = useCallback((next: DirectoryValidationState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const performValidation = useCallback(
    async (rawValue: string, sequence: number): Promise<DirectoryValidationOutcome> => {
      const localError = directoryInputError(rawValue);
      if (localError) {
        if (sequence !== sequenceRef.current) {
          return { valid: false, stale: true, message: STALE_MESSAGE };
        }
        const next: DirectoryValidationState = {
          phase: "invalid",
          value: rawValue,
          message: localError,
        };
        applyState(next);
        return { valid: false, message: localError, state: next };
      }

      if (sequence === sequenceRef.current) {
        applyState({ phase: "checking", value: rawValue });
      }
      try {
        const result = await validateAccountDirectory(rawValue);
        if (sequence !== sequenceRef.current) {
          return { valid: false, stale: true, message: STALE_MESSAGE };
        }
        const next: DirectoryValidationState = result.valid
          ? { phase: "valid", value: rawValue, result }
          : { phase: "invalid", value: rawValue, message: result.message, result };
        applyState(next);
        return { valid: result.valid, message: result.message, result, state: next };
      } catch (error) {
        if (sequence !== sequenceRef.current) {
          return { valid: false, stale: true, message: STALE_MESSAGE };
        }
        const message =
          error instanceof ApiError ? error.message : "无法校验目录，请检查服务连接后重试。";
        const next: DirectoryValidationState = { phase: "error", value: rawValue, message };
        applyState(next);
        return { valid: false, message, state: next };
      }
    },
    [applyState],
  );

  const validateNow = useCallback(
    (rawValue: string): Promise<DirectoryValidationOutcome> => {
      clearTimer();
      const sequence = ++sequenceRef.current;
      return performValidation(rawValue, sequence);
    },
    [clearTimer, performValidation],
  );

  const scheduleValidation = useCallback(
    (rawValue: string) => {
      clearTimer();
      const sequence = ++sequenceRef.current;
      applyState({ phase: "idle" });
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (sequence !== sequenceRef.current) return;
        void performValidation(rawValue, sequence);
      }, DIRECTORY_VALIDATION_DEBOUNCE_MS);
    },
    [applyState, clearTimer, performValidation],
  );

  const reset = useCallback(() => {
    clearTimer();
    sequenceRef.current += 1;
    applyState({ phase: "idle" });
  }, [applyState, clearTimer]);

  useEffect(
    () => () => {
      clearTimer();
      sequenceRef.current += 1;
    },
    [clearTimer],
  );

  return {
    state,
    scheduleValidation,
    validateNow,
    reset,
  };
}
