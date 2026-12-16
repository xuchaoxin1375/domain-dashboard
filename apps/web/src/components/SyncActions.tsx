import { useEffect, useRef, useState } from "react";
import { Icon } from "../lib/icons.js";
import { completedItemCount, isSyncRunActive } from "../lib/sync-runs.js";
import { SplitButton } from "./SplitButton.js";
import { useSyncRunContext } from "./SyncRunProvider.js";
import { SyncScopeDialog } from "./SyncScopeDialog.js";

export function SyncActions({
  hasLiveAccounts,
  buttonClassName,
}: {
  hasLiveAccounts: boolean;
  buttonClassName: string;
}) {
  const { run, starting, start } = useSyncRunContext();
  const activeRun = isSyncRunActive(run) ? run : null;
  const disabled = Boolean(activeRun) || starting || !hasLiveAccounts;
  const [scopeOpen, setScopeOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const wasScopeOpenRef = useRef(false);

  useEffect(() => {
    if (!wasScopeOpenRef.current || scopeOpen) {
      wasScopeOpenRef.current = scopeOpen;
      return;
    }
    wasScopeOpenRef.current = false;
    const frame = window.requestAnimationFrame(() => {
      containerRef.current?.querySelector<HTMLButtonElement>(".split-btn-toggle")?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scopeOpen]);

  const primaryTitle = activeRun
    ? "全量刷新进行中，可在同步面板查看进度或取消"
    : !hasLiveAccounts
      ? "没有可同步的真实账号"
      : starting
        ? "正在启动同步任务"
        : "从所有真实账号拉取最新域名列表，不改动 DNS 或名称服务器";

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
    "全量刷新"
  );

  return (
    <>
      <div className="sync-actions" ref={containerRef}>
        <SplitButton
          label={label}
          icon={activeRun || starting ? undefined : "refresh"}
          onPrimary={() => {
            if (disabled) return;
            void start();
          }}
          items={[
            {
              id: "sync-scope",
              label: "选择同步范围…",
              description: "按注册商或指定账号刷新",
              icon: "filter",
              onSelect: () => setScopeOpen(true),
            },
          ]}
          menuLabel="更多同步方式"
          buttonClassName={buttonClassName}
          primaryTitle={primaryTitle}
          disabled={disabled}
        />
      </div>
      {hasLiveAccounts ? (
        <SyncScopeDialog open={scopeOpen} onClose={() => setScopeOpen(false)} />
      ) : null}
    </>
  );
}
