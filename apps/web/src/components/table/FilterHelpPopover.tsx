import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../lib/icons.js";

type HelpPopoverPosition = { top: number; left: number; width: number };

export function FilterHelpPopover({
  onClose,
  portal = false,
  anchorRef,
}: {
  onClose: () => void;
  portal?: boolean;
  anchorRef?: RefObject<HTMLElement | null>;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<HelpPopoverPosition | null>(null);

  useLayoutEffect(() => {
    if (!portal) return;
    function updatePosition() {
      const anchor = anchorRef?.current;
      const popover = popoverRef.current;
      if (!anchor || !popover) return;
      const rect = anchor.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(260, viewportWidth - 16);
      const popoverHeight = popover.offsetHeight || 0;
      const margin = 8;
      const left = Math.min(
        Math.max(rect.right - width, margin),
        Math.max(margin, viewportWidth - width - margin),
      );
      let top = rect.bottom + 4;
      if (top + popoverHeight > viewportHeight - margin && rect.top - 6 - popoverHeight >= margin) {
        top = rect.top - 6 - popoverHeight;
      }
      top = Math.min(
        Math.max(top, margin),
        Math.max(margin, viewportHeight - popoverHeight - margin),
      );
      setPosition((previous) =>
        previous && previous.top === top && previous.left === left && previous.width === width
          ? previous
          : { top, left, width },
      );
    }
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [portal, anchorRef]);

  const popover = (
    <div
      ref={popoverRef}
      className="filter-help-pop glass-panel"
      role="dialog"
      aria-label="操作说明"
      style={
        portal
          ? position
            ? {
                position: "fixed",
                top: position.top,
                left: position.left,
                right: "auto",
                bottom: "auto",
                width: position.width,
                maxWidth: "none",
                zIndex: 100,
              }
            : {
                position: "fixed",
                top: 0,
                left: 0,
                right: "auto",
                bottom: "auto",
                visibility: "hidden",
                zIndex: 100,
              }
          : undefined
      }
    >
      <div className="filter-help-head">
        <strong>操作说明</strong>
        <button
          className="filter-help-close"
          type="button"
          aria-label="关闭操作说明"
          title="关闭操作说明"
          onClick={onClose}
        >
          <Icon name="x" size={12} />
        </button>
      </div>
      <p>
        悬停或键盘聚焦条目可点「仅看此项」，把当前字段收窄为该值；窄屏向左滑动条目，或按 Tab
        聚焦该操作。
      </p>
      <p>
        全选、反选、重复项和唯一项只作用于当前搜索可见选项：重复项为出现次数大于 1
        的值，唯一项为出现次数等于 1 的值。
      </p>
      <p>「原序」保留字段默认顺序；名称与计数排序再次点击可反转方向。</p>
    </div>
  );
  return portal && typeof document !== "undefined" ? createPortal(popover, document.body) : popover;
}
