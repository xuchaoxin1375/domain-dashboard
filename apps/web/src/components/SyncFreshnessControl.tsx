import { MAX_SKIP_FRESH_MINUTES, skipFreshMinutesSchema } from "@domain-dashboard/shared";
import { useEffect, useRef, useState } from "react";
import { useSettings, useUpdateSettings } from "../api/queries.js";
import { useSyncRunContext } from "./SyncRunProvider.js";
import { useToast } from "./ToastProvider.js";

function parseDraft(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = skipFreshMinutesSchema.safeParse(Number(trimmed));
  return parsed.success ? parsed.data : null;
}

export function SyncFreshnessControl({ disabled = false }: { disabled?: boolean }) {
  const { run, starting } = useSyncRunContext();
  const settingsQuery = useSettings();
  const updateSettings = useUpdateSettings();
  const { notify } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const skipCommitRef = useRef(false);
  const saved = settingsQuery.data?.sync.skipFreshMinutes;
  const [draft, setDraft] = useState(() => (saved === undefined ? "" : String(saved)));

  useEffect(() => {
    if (saved === undefined || updateSettings.isPending) return;
    if (document.activeElement !== inputRef.current) setDraft(String(saved));
  }, [saved, updateSettings.isPending]);

  const busy = Boolean(run && run.status === "running") || starting || updateSettings.isPending;
  const unavailable = settingsQuery.isPending || settingsQuery.isError;
  const controlDisabled = disabled || busy || unavailable;
  const title = settingsQuery.isError
    ? "设置读取失败，请打开设置页重试。"
    : settingsQuery.isPending
      ? "正在读取设置…"
      : "仅对全量刷新生效；0 表示不跳过。保存后对本实例所有设备生效；单账号同步与失败重试始终强制执行。";

  async function commit() {
    if (skipCommitRef.current) {
      skipCommitRef.current = false;
      return;
    }
    if (saved === undefined) return;
    const next = parseDraft(draft);
    if (next === null) {
      setDraft(String(saved));
      notify("bad", "阈值未保存", `请输入 0–${MAX_SKIP_FRESH_MINUTES} 的整数分钟。`);
      return;
    }
    if (next === saved) {
      setDraft(String(saved));
      return;
    }
    try {
      await updateSettings.mutateAsync({ sync: { skipFreshMinutes: next } });
      setDraft(String(next));
    } catch (error) {
      setDraft(String(saved));
      notify("bad", "阈值未保存", error instanceof Error ? error.message : "请稍后重试。");
    }
  }

  return (
    <label className="sync-freshness" title={title}>
      <span>跳过</span>
      <input
        ref={inputRef}
        type="number"
        min={0}
        max={MAX_SKIP_FRESH_MINUTES}
        step={5}
        inputMode="numeric"
        value={unavailable ? "" : draft}
        placeholder={unavailable ? "—" : undefined}
        disabled={controlDisabled}
        aria-busy={updateSettings.isPending || undefined}
        aria-label="跳过最近多少分钟内已同步的账号"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            skipCommitRef.current = true;
            if (saved !== undefined) setDraft(String(saved));
            event.currentTarget.blur();
          }
        }}
      />
      <span>分钟内已同步</span>
    </label>
  );
}
