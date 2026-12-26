import type { DomainListItem } from "@domain-dashboard/shared";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { DomainCardField } from "../lib/domain-card-fields.js";
import { Icon } from "../lib/icons.js";
import { useMediaQuery } from "../lib/use-media.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { StatusBadge } from "./StatusBadge.js";

const PUSH_CARD_MORE_QUERY = "(min-width: 801px)";

/**
 * 简洁卡片的“更多字段与操作”面板：
 * 桌面（>800px）为推开式右侧抽屉（非模态，主内容收缩让位、不覆盖分层）；
 * 窄屏（≤800px）为原生模态底部弹窗；两种形态都不改变卡片高度或撑开网格行。
 */
export function DomainCardMorePanel({
  domain,
  fields,
  onClose,
  onOpen,
  onCopy,
}: {
  domain: DomainListItem;
  fields: readonly DomainCardField[];
  onClose: () => void;
  onOpen: () => void;
  onCopy: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const isPush = useMediaQuery(PUSH_CARD_MORE_QUERY);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const pendingActionRef = useRef<"close" | "open" | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  function requestClose(action: "close" | "open" = "close") {
    if (closingRef.current) return;
    closingRef.current = true;
    pendingActionRef.current = action;
    setClosing(true);
  }

  useLayoutEffect(() => {
    if (!closing) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      if (action === "open") onOpenRef.current();
      else onCloseRef.current();
    };
    const handleAnimationEnd = (event: AnimationEvent) => {
      if (event.target !== dialog) return;
      if (
        event.animationName === "filter-sheet-down" ||
        event.animationName === "card-more-push-out"
      ) {
        finish();
      }
    };
    dialog.addEventListener("animationend", handleAnimationEnd);
    const timer = window.setTimeout(finish, 240);
    return () => {
      window.clearTimeout(timer);
      dialog.removeEventListener("animationend", handleAnimationEnd);
    };
  }, [closing]);

  useLayoutEffect(() => {
    if (!isPush) return;
    document.body.classList.add("domain-card-more-pushed");
    return () => document.body.classList.remove("domain-card-more-pushed");
  }, [isPush]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;
    if (!dialog.open) {
      if (isPush) dialog.show();
      else dialog.showModal();
    }
    dialog.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [isPush]);

  return (
    <dialog
      ref={dialogRef}
      className={`filter-sheet toolbar-sheet domain-card-more-panel${
        isPush ? " domain-card-more-push" : ""
      }`}
      data-presentation={isPush ? "push" : "sheet"}
      data-state={closing ? "closing" : "open"}
      aria-labelledby={titleId}
      aria-modal={isPush ? undefined : "true"}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (isPush || closingRef.current || event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        ) {
          requestClose();
        }
      }}
    >
      {isPush ? null : (
        <div className="filter-sheet-handle-wrap" aria-hidden="true">
          <span className="filter-sheet-handle" />
        </div>
      )}
      <div className="filter-sheet-header">
        <h2 id={titleId}>{domain.name} · 更多字段</h2>
        <button
          className="filter-sheet-close"
          type="button"
          aria-label="关闭更多字段"
          title="关闭更多字段"
          onClick={() => requestClose()}
        >
          <Icon name="x" size={17} />
        </button>
      </div>
      <div className="filter-sheet-body">
        <div className="domain-card-badges domain-card-more-badges">
          <StatusBadge
            status={domain.statusNorm}
            accountBlocked={domain.accountBlocked}
            showScope
          />
          <AccountStatusBadge
            status={domain.accountStatus}
            accountBlocked={domain.accountBlocked}
            showScope
          />
        </div>
        {fields.length > 0 ? (
          <dl className="detail-pairs domain-card-detail-pairs domain-card-more-fields">
            {fields.map((field) => (
              <div key={field.key} style={{ display: "contents" }}>
                <dt>{field.label}</dt>
                <dd className={field.className} title={field.title}>
                  {field.kind === "provider" ? (
                    <ProviderBadge provider={domain.provider} />
                  ) : (
                    field.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      <div className="filter-sheet-footer">
        <button className="btn btn-secondary btn-sm" type="button" onClick={onCopy}>
          <Icon name="copy" size={13} /> 复制域名
        </button>
        <button
          className="btn btn-primary btn-sm"
          type="button"
          onClick={() => requestClose("open")}
        >
          查看详情
        </button>
      </div>
    </dialog>
  );
}
