import { useEffect, useRef, useState } from "react";
import { Icon } from "../lib/icons.js";
import { completedItemCount, isSyncRunActive } from "../lib/sync-runs.js";
import { useSyncRunContext } from "./SyncRunProvider.js";
import { SyncScopeDialog } from "./SyncScopeDialog.js";

export function SyncActions({
  hasLiveAccounts,
  buttonClassName,
}: {
  hasLiveAccounts: boolean;
  buttonClassName: string;
}) {
  const { run, starting } = useSyncRunContext();
  const activeRun = isSyncRunActive(run) ? run : null;
  const disabled = Boolean(activeRun) || starting || !hasLiveAccounts;
  const [scopeOpen, setScopeOpen] = useState(false);
  const scopeButtonRef = useRef<HTMLButtonElement>(null);
  const wasScopeOpenRef = useRef(false);

  useEffect(() => {
    if (!wasScopeOpenRef.current || scopeOpen) {
      wasScopeOpenRef.current = scopeOpen;
      return;
    }
    wasScopeOpenRef.current = false;
    const frame = window.requestAnimationFrame(() => {
      scopeButtonRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scopeOpen]);

  const buttonTitle = activeRun
    ? "同步任务进行中，可在同步面板查看进度或取消"
    : !hasLiveAccounts
      ? "没有可同步的真实账号"
      : starting
        ? "正在启动同步任务"
        : "按注册商或指定账号选择同步范围；默认全选所有 live 账号，直接确认即全量刷新";

  const label = activeRun ? (
    <>
      <Icon name="loader" size={15} className="spin" /> 刷新中 {completedItemCount(activeRun)}/
      {activeRun.summary.total}
    </>
  ) : starting ? (
    <>
      <Icon name="loader" size={15} className="spin" /> 启动中…
    </>
  ) : (
    <>
      <Icon name="filter" size={15} /> 选择同步范围…
    </>
  );

  return (
    <>
      <div className="sync-actions">
        <button
          ref={scopeButtonRef}
          className={`btn ${buttonClassName}`}
          type="button"
          title={buttonTitle}
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            setScopeOpen(true);
          }}
        >
          {label}
        </button>
      </div>
      {hasLiveAccounts ? (
        <SyncScopeDialog open={scopeOpen} onClose={() => setScopeOpen(false)} />
      ) : null}
    </>
  );
}
