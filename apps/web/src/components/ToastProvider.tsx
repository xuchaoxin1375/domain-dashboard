import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Icon } from "../lib/icons.js";

type ToastKind = "ok" | "bad" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}

interface NotifyOptions {
  /** 相同 key 的 toast 更新内容并重置自动关闭计时，而不是叠加一条新提示。 */
  key?: string;
  durationMs?: number;
}

interface ToastContextValue {
  notify: (kind: ToastKind, title: string, message?: string, options?: NotifyOptions) => void;
  dismiss: (key: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const DEFAULT_DURATION_MS = 5200;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const sequence = useRef(0);
  const timers = useRef(new Map<number, number>());
  const keyToId = useRef(new Map<string, number>());

  const dismissById = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    for (const [key, mappedId] of keyToId.current) {
      if (mappedId === id) keyToId.current.delete(key);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const dismiss = useCallback(
    (key: string) => {
      const id = keyToId.current.get(key);
      if (id !== undefined) dismissById(id);
    },
    [dismissById],
  );

  const notify = useCallback(
    (kind: ToastKind, title: string, message?: string, options?: NotifyOptions) => {
      const key = options?.key;
      let id = key ? keyToId.current.get(key) : undefined;
      if (id === undefined) {
        id = sequence.current++;
        if (key) keyToId.current.set(key, id);
      } else {
        const existingTimer = timers.current.get(id);
        if (existingTimer !== undefined) {
          window.clearTimeout(existingTimer);
          timers.current.delete(id);
        }
      }
      const toastId = id;
      setToasts((current) => {
        const next: ToastItem = { id: toastId, kind, title, message };
        if (current.some((toast) => toast.id === toastId)) {
          return current.map((toast) => (toast.id === toastId ? next : toast));
        }
        return [...current, next];
      });
      timers.current.set(
        toastId,
        window.setTimeout(() => dismissById(toastId), options?.durationMs ?? DEFAULT_DURATION_MS),
      );
    },
    [dismissById],
  );

  useEffect(() => {
    const currentTimers = timers.current;
    const currentKeyToId = keyToId.current;
    return () => {
      for (const timer of currentTimers.values()) window.clearTimeout(timer);
      currentTimers.clear();
      currentKeyToId.clear();
    };
  }, []);

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div className={`toast ${toast.kind}`} key={toast.id}>
            <Icon
              name={toast.kind === "ok" ? "checkCircle" : toast.kind === "bad" ? "xCircle" : "info"}
              size={16}
            />
            <div>
              <strong>{toast.title}</strong>
              {toast.message ? <div className="muted">{toast.message}</div> : null}
            </div>
            <button
              className="toast-close"
              type="button"
              aria-label="关闭提示"
              onClick={() => dismissById(toast.id)}
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside ToastProvider");
  return value;
}
