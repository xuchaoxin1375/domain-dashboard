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

interface ToastTimer {
  timeoutId: number | null;
  remainingMs: number;
  startedAt: number | null;
}

interface ToastInteraction {
  hovered: boolean;
  focused: boolean;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const DEFAULT_DURATION_MS = 5200;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const sequence = useRef(0);
  const timers = useRef(new Map<number, ToastTimer>());
  const interactions = useRef(new Map<number, ToastInteraction>());
  const keyToId = useRef(new Map<string, number>());

  const dismissById = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer?.timeoutId !== null && timer?.timeoutId !== undefined) {
      window.clearTimeout(timer.timeoutId);
    }
    timers.current.delete(id);
    interactions.current.delete(id);
    for (const [key, mappedId] of keyToId.current) {
      if (mappedId === id) keyToId.current.delete(key);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const isInteracting = useCallback((id: number) => {
    const interaction = interactions.current.get(id);
    return Boolean(interaction && (interaction.hovered || interaction.focused));
  }, []);

  const pauseTimer = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (!timer || timer.timeoutId === null) return;
    window.clearTimeout(timer.timeoutId);
    timer.timeoutId = null;
    if (timer.startedAt !== null) {
      timer.remainingMs = Math.max(0, timer.remainingMs - (Date.now() - timer.startedAt));
      timer.startedAt = null;
    }
  }, []);

  const scheduleTimer = useCallback(
    (id: number) => {
      const timer = timers.current.get(id);
      if (!timer || timer.timeoutId !== null || isInteracting(id)) return;
      if (timer.remainingMs <= 0) {
        dismissById(id);
        return;
      }
      timer.startedAt = Date.now();
      timer.timeoutId = window.setTimeout(() => dismissById(id), timer.remainingMs);
    },
    [dismissById, isInteracting],
  );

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
      }
      const toastId = id;
      const existingTimer = timers.current.get(toastId);
      if (existingTimer?.timeoutId !== null && existingTimer?.timeoutId !== undefined) {
        window.clearTimeout(existingTimer.timeoutId);
      }
      timers.current.set(toastId, {
        timeoutId: null,
        remainingMs: options?.durationMs ?? DEFAULT_DURATION_MS,
        startedAt: null,
      });
      setToasts((current) => {
        const next: ToastItem = { id: toastId, kind, title, message };
        if (current.some((toast) => toast.id === toastId)) {
          return current.map((toast) => (toast.id === toastId ? next : toast));
        }
        return [...current, next];
      });
      scheduleTimer(toastId);
    },
    [scheduleTimer],
  );

  useEffect(() => {
    const currentTimers = timers.current;
    const currentInteractions = interactions.current;
    const currentKeyToId = keyToId.current;
    return () => {
      for (const timer of currentTimers.values()) {
        if (timer.timeoutId !== null) window.clearTimeout(timer.timeoutId);
      }
      currentTimers.clear();
      currentInteractions.clear();
      currentKeyToId.clear();
    };
  }, []);

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  const setInteraction = (id: number, patch: Partial<ToastInteraction>) => {
    const current = interactions.current.get(id) ?? { hovered: false, focused: false };
    interactions.current.set(id, { ...current, ...patch });
  };

  const findToastTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return null;
    const node = target.closest<HTMLElement>(".toast[data-toast-id]");
    if (!node) return null;
    const id = Number(node.dataset.toastId);
    return Number.isInteger(id) ? { id, node } : null;
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="toast-region"
        role="status"
        aria-live="polite"
        onMouseOver={(event) => {
          const target = findToastTarget(event.target);
          if (!target) return;
          if (event.relatedTarget instanceof Node && target.node.contains(event.relatedTarget)) {
            return;
          }
          setInteraction(target.id, { hovered: true });
          pauseTimer(target.id);
        }}
        onMouseOut={(event) => {
          const target = findToastTarget(event.target);
          if (!target) return;
          if (event.relatedTarget instanceof Node && target.node.contains(event.relatedTarget)) {
            return;
          }
          setInteraction(target.id, { hovered: false });
          scheduleTimer(target.id);
        }}
        onFocus={(event) => {
          const target = findToastTarget(event.target);
          if (!target) return;
          setInteraction(target.id, { focused: true });
          pauseTimer(target.id);
        }}
        onBlur={(event) => {
          const target = findToastTarget(event.target);
          if (!target) return;
          if (event.relatedTarget instanceof Node && target.node.contains(event.relatedTarget)) {
            return;
          }
          setInteraction(target.id, { focused: false });
          scheduleTimer(target.id);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          const target = findToastTarget(event.target);
          if (!target) return;
          event.preventDefault();
          event.stopPropagation();
          dismissById(target.id);
        }}
      >
        {toasts.map((toast) => (
          <div className={`toast ${toast.kind}`} key={toast.id} data-toast-id={toast.id}>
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
