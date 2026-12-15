import { useEffect, useState } from "react";
import { useSyncRunContext } from "./SyncRunProvider.js";

const MAX_MINUTES = 1440;

export function SyncFreshnessControl({ disabled = false }: { disabled?: boolean }) {
  const { skipFreshMinutes, setSkipFreshMinutes, run, starting } = useSyncRunContext();
  const [draft, setDraft] = useState(() => String(skipFreshMinutes));

  useEffect(() => {
    setDraft(String(skipFreshMinutes));
  }, [skipFreshMinutes]);

  function commit() {
    const parsed = Number(draft);
    const next = Number.isFinite(parsed)
      ? Math.min(MAX_MINUTES, Math.max(0, Math.round(parsed)))
      : 0;
    setSkipFreshMinutes(next);
    setDraft(String(next));
  }

  return (
    <label
      className="sync-freshness"
      title="仅对全量刷新生效；0 表示不跳过。单账号同步与失败重试始终强制执行。"
    >
      <span>跳过</span>
      <input
        type="number"
        min={0}
        max={MAX_MINUTES}
        step={5}
        inputMode="numeric"
        value={draft}
        disabled={disabled || run?.status === "running" || starting}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setDraft(String(skipFreshMinutes));
            event.currentTarget.blur();
          }
        }}
        aria-label="跳过最近多少分钟内已同步的账号"
      />
      <span>分钟内已同步</span>
    </label>
  );
}
