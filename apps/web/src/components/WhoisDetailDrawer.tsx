import type { WhoisBatchItem } from "@domain-dashboard/shared";
import { useId, useLayoutEffect, useRef } from "react";
import { Icon } from "../lib/icons.js";
import { WhoisDetails } from "./WhoisDetails.js";

export function WhoisDetailDrawer({
  item,
  onClose,
  onOpenInSingle,
}: {
  item: WhoisBatchItem | null;
  onClose: () => void;
  onOpenInSingle: (domain: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const openedAtRef = useRef(0);
  const triggerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (item) {
      if (!dialog.open) {
        triggerRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.showModal();
        openedAtRef.current = Date.now();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [item]);

  function handleDialogClose() {
    const trigger = triggerRef.current;
    if (trigger?.isConnected) trigger.focus();
    triggerRef.current = null;
    onClose();
  }

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby={titleId}
      onClose={handleDialogClose}
      onClick={(event) => {
        if (event.target === event.currentTarget && Date.now() - openedAtRef.current > 300) {
          onClose();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="drawer-shell">
        <div className="drawer-header">
          <div className="drawer-header-main">
            <div className="drawer-title-row">
              <span className="drawer-title" id={titleId}>
                {item?.domain ?? "注册局查询结果"}
              </span>
            </div>
            {item ? (
              <div className="drawer-sub">
                <span>批量查询结果详情</span>
              </div>
            ) : null}
          </div>
          <button
            className="icon-btn"
            type="button"
            aria-label="关闭注册局查询详情"
            onClick={onClose}
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="drawer-body">{item ? <WhoisDetails result={item} /> : null}</div>
        {item ? (
          <div className="drawer-footer">
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => onOpenInSingle(item.domain)}
            >
              <Icon name="search" size={15} /> 在单域名查询中打开
            </button>
            <button className="btn btn-secondary" type="button" onClick={onClose}>
              关闭
            </button>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
