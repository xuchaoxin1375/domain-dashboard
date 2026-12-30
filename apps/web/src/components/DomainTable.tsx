import {
  type DomainListItem,
  type DomainSort,
  type DomainSummary,
  PROVIDER_LOCK_KNOWN,
  type SortOrder,
} from "@domain-dashboard/shared";
import {
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { CardDisplayMode } from "../lib/card-display-mode.js";
import {
  buildDomainCardFields,
  DETAILED_DOMAIN_CARD_FIELD_KEYS,
  type DomainCardFieldKey,
  expiryRelative,
} from "../lib/domain-card-fields.js";
import {
  type DomainColumnFilterKey,
  getDomainColumnFilter,
  isDomainColumnFilterKey,
} from "../lib/domain-filters.js";
import {
  daysUntil,
  formatDateShort,
  formatDateTime,
  relativeTime,
  splitDomain,
} from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { describeDomainListRegistryFallback } from "../lib/registry-domain.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import {
  type ColumnConfig,
  type ColumnKey,
  TABLE_COLUMNS,
  type TablePrefsController,
} from "../lib/table-prefs.js";
import type { ListViewMode } from "../lib/view-mode.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { DomainCardMorePanel } from "./DomainCardMorePanel.js";
import { DOMAIN_OPEN_HINT, DomainOpenButton } from "./DomainOpenButton.js";
import { DomainWebsiteLink } from "./DomainWebsiteLink.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { StatusBadge } from "./StatusBadge.js";
import { StatusHelpButton } from "./StatusHelpButton.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { focusRowActionBubbleAction, RowActionBubble } from "./table/RowActionBubble.js";
import {
  RowContextMenu,
  type RowContextMenuEntry,
  type RowContextMenuItem,
} from "./table/RowContextMenu.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";
import { type ColumnOrderDragController, useColumnOrderDrag } from "./table/useColumnOrderDrag.js";

const SELECT_COLUMN_WIDTH = 44;
const ACTIONS_COLUMN_WIDTH = 76;
const BUBBLE_OPEN_DELAY_MS = 150;
const BUBBLE_CLOSE_DELAY_MS = 180;

interface DomainCellHandlers {
  onClick: () => void;
  onPointerEnter: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerLeave: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onFocus: (event: ReactFocusEvent<HTMLButtonElement>) => void;
  onBlur: (event: ReactFocusEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  ariaControls?: string;
}

interface ActionBubbleState {
  domain: DomainListItem;
  anchor: HTMLElement;
  source: "hover" | "focus" | "click";
  focusOnMount: boolean;
  openKey: number;
}

interface HeaderFilterProps {
  activeFilterColumn?: DomainColumnFilterKey | null;
  filterValueCounts?: Partial<Record<DomainColumnFilterKey, number>>;
  onToggleFilter?: (key: DomainColumnFilterKey) => void;
  onFilterButtonRef?: (key: DomainColumnFilterKey, element: HTMLButtonElement | null) => void;
}

function FilterTrigger({
  column,
  activeFilterColumn,
  filterCount,
  onToggleFilter,
  onFilterButtonRef,
}: HeaderFilterProps & { column: ColumnConfig; filterCount: number }) {
  if (!isDomainColumnFilterKey(column.key) || !onToggleFilter) return null;
  const key = column.key;
  const meta = getDomainColumnFilter(key);
  const filterLabel = column.label;
  const active = filterCount > 0;
  return (
    <button
      ref={(element) => onFilterButtonRef?.(key, element)}
      className="th-filter"
      type="button"
      aria-label={active ? `筛选${filterLabel}，已选 ${filterCount} 项` : `筛选${filterLabel}`}
      aria-haspopup="dialog"
      aria-expanded={activeFilterColumn === key}
      aria-pressed={active}
      title={active ? `筛选${filterLabel}（已选 ${filterCount} 项）` : `筛选${filterLabel}`}
      data-filter-key={meta.key}
      onClick={(event) => {
        event.stopPropagation();
        onToggleFilter(key);
      }}
    >
      <Icon name="filter" size={14} />
    </button>
  );
}

function SortHeader({
  column,
  sort,
  order,
  onSort,
  prefs,
  drag,
  isLast,
  activeFilterColumn,
  filterValueCounts,
  onToggleFilter,
  onFilterButtonRef,
  onAutoFit,
}: {
  column: ColumnConfig;
  sort: DomainSort;
  order: SortOrder;
  onSort: (sort: DomainSort) => void;
  prefs: TablePrefsController;
  drag: ColumnOrderDragController<ColumnKey>;
  isLast: boolean;
  onAutoFit?: () => void;
} & HeaderFilterProps) {
  const active = column.sortKey === sort;
  const ariaSort = active ? (order === "asc" ? "ascending" : "descending") : "none";
  const nextOrder = active ? (order === "asc" ? "desc" : "asc") : "asc";
  const filterCount = isDomainColumnFilterKey(column.key)
    ? (filterValueCounts?.[column.key] ?? 0)
    : 0;
  return (
    <th
      scope="col"
      className="data-col"
      aria-sort={ariaSort}
      style={{ width: prefs.prefs.widths[column.key] }}
      {...drag.getHeaderProps(column.key)}
    >
      <div className="th-head">
        <button
          className="th-sort"
          type="button"
          title={column.label}
          onClick={() => onSort(column.sortKey as DomainSort)}
          aria-label={`按${column.label}${nextOrder === "asc" ? "升序" : "降序"}排序`}
        >
          <span className="th-sort-label">{column.label}</span>
          <span className={`sort-icon ${active ? "active" : ""}`}>
            <Icon name={active && order === "asc" ? "chevronUp" : "chevronDown"} size={13} />
          </span>
        </button>
        {column.key === "status" ? <StatusHelpButton /> : null}
        <FilterTrigger
          column={column}
          activeFilterColumn={activeFilterColumn}
          filterCount={filterCount}
          onToggleFilter={onToggleFilter}
          onFilterButtonRef={onFilterButtonRef}
        />
      </div>
      <ColumnResizer
        label={column.label}
        width={prefs.prefs.widths[column.key]}
        min={column.min}
        max={column.max}
        defaultWidth={column.width}
        onChange={(value) => prefs.setWidth(column.key, value)}
        onAutoFit={onAutoFit}
        isLast={isLast}
      />
    </th>
  );
}

function PlainHeader({
  column,
  prefs,
  drag,
  isLast,
  activeFilterColumn,
  filterValueCounts,
  onToggleFilter,
  onFilterButtonRef,
  onAutoFit,
}: {
  column: ColumnConfig;
  prefs: TablePrefsController;
  drag: ColumnOrderDragController<ColumnKey>;
  isLast: boolean;
  onAutoFit?: () => void;
} & HeaderFilterProps) {
  const filterCount = isDomainColumnFilterKey(column.key)
    ? (filterValueCounts?.[column.key] ?? 0)
    : 0;
  const hasFilter = isDomainColumnFilterKey(column.key) && Boolean(onToggleFilter);
  return (
    <th
      scope="col"
      className="data-col"
      style={{ width: prefs.prefs.widths[column.key] }}
      {...drag.getHeaderProps(column.key)}
    >
      <div className="th-head">
        <span className="th-label" title={column.label}>
          {column.label}
        </span>
        {hasFilter ? (
          <FilterTrigger
            column={column}
            activeFilterColumn={activeFilterColumn}
            filterCount={filterCount}
            onToggleFilter={onToggleFilter}
            onFilterButtonRef={onFilterButtonRef}
          />
        ) : null}
      </div>
      <ColumnResizer
        label={column.label}
        width={prefs.prefs.widths[column.key]}
        min={column.min}
        max={column.max}
        defaultWidth={column.width}
        onChange={(value) => prefs.setWidth(column.key, value)}
        onAutoFit={onAutoFit}
        isLast={isLast}
      />
    </th>
  );
}

function expiryClass(expiresAt: string | null): string {
  const days = daysUntil(expiresAt);
  return days === null ? "" : days < 0 ? "urgent" : days <= 14 ? "soon" : "";
}

function BodyCell({
  column,
  domain,
  domainHandlers,
}: {
  column: ColumnConfig;
  domain: DomainListItem;
  domainHandlers: DomainCellHandlers;
}) {
  if (column.key === "domain") {
    const { base, suffix } = splitDomain(domain.name, domain.tld);
    return (
      <td>
        <DomainOpenButton
          base={base}
          suffix={suffix}
          onClick={domainHandlers.onClick}
          onPointerEnter={domainHandlers.onPointerEnter}
          onPointerLeave={domainHandlers.onPointerLeave}
          onFocus={domainHandlers.onFocus}
          onBlur={domainHandlers.onBlur}
          onKeyDown={domainHandlers.onKeyDown}
          aria-controls={domainHandlers.ariaControls}
        />
      </td>
    );
  }
  if (column.key === "status")
    return (
      <td>
        <StatusBadge status={domain.statusNorm} accountBlocked={domain.accountBlocked} />
      </td>
    );
  if (column.key === "accountStatus")
    return (
      <td>
        <AccountStatusBadge status={domain.accountStatus} accountBlocked={domain.accountBlocked} />
      </td>
    );
  if (column.key === "expiry") {
    const fallback = describeDomainListRegistryFallback(domain, "expiry");
    if (fallback) {
      return (
        <td className="is-registry-fallback" title={fallback.title}>
          <span className="expiry-cell is-registry-fallback">
            {formatDateShort(fallback.expiresAt)}
            <span className="expiry-relative">{expiryRelative(fallback.expiresAt)}</span>
          </span>
          <span className="sr-only">{fallback.srText}</span>
        </td>
      );
    }
    return (
      <td>
        <span className={`expiry-cell ${expiryClass(domain.expiresAt)}`}>
          {formatDateShort(domain.expiresAt)}
          <span className="expiry-relative">{expiryRelative(domain.expiresAt)}</span>
        </span>
      </td>
    );
  }
  if (column.key === "provider")
    return (
      <td>
        <ProviderBadge provider={domain.provider} />
      </td>
    );
  if (column.key === "account")
    return (
      <td className="truncate" title={domain.accountLabel}>
        {domain.accountLabel}
      </td>
    );
  if (column.key === "nameservers") {
    const fallback = describeDomainListRegistryFallback(domain, "nameservers");
    if (fallback) {
      return (
        <td className="ns-cell is-registry-fallback" title={fallback.title}>
          <span className="ns-fallback" aria-hidden="true">
            <span className="ns-fallback-host">{fallback.primaryHost}</span>
            {fallback.extraCount > 0 ? (
              <span className="subtle ns-fallback-more"> +{fallback.extraCount}</span>
            ) : null}
          </span>
          <span className="sr-only">{fallback.srText}</span>
        </td>
      );
    }
    const nameserverTitle =
      domain.nameservers.length > 0
        ? domain.nameservers.map((ns) => ns.host).join(", ")
        : domain.provider === "ultahost"
          ? "Ultahost API 不返回当前名称服务器"
          : domain.provider === "wix"
            ? "Wix 账号资产不返回当前名称服务器"
            : undefined;
    return (
      <td className="ns-cell" title={nameserverTitle}>
        {domain.nameservers[0]?.host ?? "—"}
        {domain.nameservers.length > 1 ? (
          <span className="subtle"> +{domain.nameservers.length - 1}</span>
        ) : null}
      </td>
    );
  }
  if (column.key === "autoRenew") {
    const known = domain.autoRenewKnown;
    return (
      <td>
        <span className={`bool-cell ${known && !domain.autoRenew ? "off" : ""}`}>
          {known ? (domain.autoRenew ? "开启" : "关闭") : "—"}
        </span>
      </td>
    );
  }
  if (column.key === "locked") {
    const fallback = describeDomainListRegistryFallback(domain, "locked");
    if (fallback) {
      return (
        <td title={fallback.title}>
          <span className="bool-cell is-registry-fallback">
            {fallback.locked ? "已锁" : "未锁"}
          </span>
          <span className="sr-only">{fallback.srText}</span>
        </td>
      );
    }
    const known = PROVIDER_LOCK_KNOWN[domain.provider];
    return (
      <td>
        <span className={`bool-cell ${known && !domain.locked ? "off" : ""}`}>
          {known ? (domain.locked ? "已锁" : "未锁") : "—"}
        </span>
      </td>
    );
  }
  if (column.key === "privacy")
    return (
      <td>
        <span className={`bool-cell ${domain.privacy ? "" : "off"}`}>
          {domain.privacy ? "开启" : "关闭"}
        </span>
      </td>
    );
  if (column.key === "lastSync") {
    const syncedAt = formatDateTime(domain.lastSyncedAt);
    return (
      <td className="expiry-cell truncate" title={`最后同步：${syncedAt}`}>
        <span>{relativeTime(domain.lastSyncedAt)}</span>
        <span className="expiry-relative">{syncedAt}</span>
      </td>
    );
  }
  return <td>—</td>;
}

export function DomainTable({
  items,
  selected,
  activeId,
  prefs,
  sort,
  order,
  selectAllLabel = "选择本页全部域名",
  onSort,
  onOpen,
  onToggleSelect,
  onTogglePage,
  onCopy,
  viewMode,
  cardDisplayMode,
  rowActions,
  activeFilterColumn,
  filterValueCounts,
  onToggleFilter,
  onFilterButtonRef,
  scrollRef,
  tableRef,
  onAutoFitColumn,
}: {
  items: DomainListItem[];
  selected: Set<string>;
  activeId?: string | null;
  prefs: TablePrefsController;
  sort: DomainSort;
  order: SortOrder;
  selectAllLabel?: string;
  onSort: (sort: DomainSort) => void;
  onOpen: (id: string) => void;
  onToggleSelect: (domain: DomainListItem) => void;
  onTogglePage: () => void;
  onCopy: (domain: DomainSummary) => void;
  viewMode: ListViewMode;
  cardDisplayMode: CardDisplayMode;
  rowActions: (domain: DomainListItem) => RowContextMenuEntry[];
  scrollRef?: Ref<HTMLElement>;
  tableRef?: RefObject<HTMLTableElement | null>;
  onAutoFitColumn?: (key: ColumnKey) => void;
} & HeaderFilterProps) {
  const actionBubbleId = useId();
  const actionBubbleAnchorRef = useRef<HTMLElement | null>(null);
  const actionBubbleRef = useRef<ActionBubbleState | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const bubbleCloseTimerRef = useRef<number | null>(null);
  const bubbleSequenceRef = useRef(0);
  const suppressFocusBubbleRef = useRef<HTMLElement | null>(null);
  const [moreDomainId, setMoreDomainId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    domain: DomainListItem;
    x: number;
    y: number;
    focusMode: "pointer" | "keyboard";
    returnFocus: HTMLElement | null;
  } | null>(null);
  const [actionBubble, setActionBubble] = useState<ActionBubbleState | null>(null);
  const drag = useColumnOrderDrag<ColumnKey>({
    getLabel: (key) => findColumn(key).label,
    onMove: prefs.moveColumnTo,
  });
  const columns = prefs.visibleColumns;
  const lastColumnKey = columns[columns.length - 1]?.key;
  const allSelected = items.length > 0 && items.every((domain) => selected.has(domain.id));
  const someSelected = items.some((domain) => selected.has(domain.id));

  useEffect(
    () => () => {
      if (hoverOpenTimerRef.current !== null) window.clearTimeout(hoverOpenTimerRef.current);
      if (bubbleCloseTimerRef.current !== null) window.clearTimeout(bubbleCloseTimerRef.current);
    },
    [],
  );

  function clearHoverOpenTimer() {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
  }

  function clearBubbleCloseTimer() {
    if (bubbleCloseTimerRef.current !== null) {
      window.clearTimeout(bubbleCloseTimerRef.current);
      bubbleCloseTimerRef.current = null;
    }
  }

  function clearBubbleTimers() {
    clearHoverOpenTimer();
    clearBubbleCloseTimer();
  }

  function canShowActionBubble() {
    return document.querySelector("dialog[open]") === null;
  }

  function updateActionBubble(next: ActionBubbleState | null) {
    actionBubbleRef.current = next;
    if (next) actionBubbleAnchorRef.current = next.anchor;
    setActionBubble(next);
  }

  function suppressNextFocusOpen(anchor: HTMLElement) {
    suppressFocusBubbleRef.current = anchor;
    window.setTimeout(() => {
      if (suppressFocusBubbleRef.current === anchor) suppressFocusBubbleRef.current = null;
    }, 0);
  }

  function closeActionBubble(restoreFocus: boolean) {
    clearBubbleTimers();
    const current = actionBubbleRef.current;
    updateActionBubble(null);
    if (restoreFocus && current?.anchor?.isConnected) {
      suppressNextFocusOpen(current.anchor);
      current.anchor.focus({ preventScroll: true });
    }
  }

  function requestCloseActionBubble(restoreFocus: boolean) {
    if (!restoreFocus) {
      closeActionBubble(false);
      return;
    }
    const current = actionBubbleRef.current;
    const active = document.activeElement;
    const bubbleElement = document.querySelector(".row-action-bubble");
    const focusInside =
      active instanceof HTMLElement &&
      Boolean(
        (bubbleElement && bubbleElement.contains(active)) ||
          (current?.anchor && (current.anchor === active || current.anchor.contains(active))),
      );
    closeActionBubble(focusInside);
  }

  function openActionBubble(
    domain: DomainListItem,
    anchor: HTMLElement,
    source: ActionBubbleState["source"],
    focusOnMount = false,
  ) {
    clearBubbleTimers();
    bubbleSequenceRef.current += 1;
    updateActionBubble({
      domain,
      anchor,
      source,
      focusOnMount,
      openKey: bubbleSequenceRef.current,
    });
  }

  function scheduleActionBubbleClose(delay = BUBBLE_CLOSE_DELAY_MS) {
    clearBubbleCloseTimer();
    bubbleCloseTimerRef.current = window.setTimeout(() => {
      bubbleCloseTimerRef.current = null;
      closeActionBubble(false);
    }, delay);
  }

  function handleDomainPointerEnter(
    domain: DomainListItem,
    anchor: HTMLElement,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (event.pointerType === "touch" || !canShowActionBubble()) return;
    clearBubbleCloseTimer();
    if (actionBubbleRef.current?.anchor === anchor) return;
    clearHoverOpenTimer();
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null;
      if (!canShowActionBubble() || !anchor.isConnected) return;
      openActionBubble(domain, anchor, "hover", false);
    }, BUBBLE_OPEN_DELAY_MS);
  }

  function handleDomainPointerLeave(anchor: HTMLElement) {
    clearHoverOpenTimer();
    const current = actionBubbleRef.current;
    if (current?.anchor === anchor && current.source === "hover") {
      scheduleActionBubbleClose();
    }
  }

  function handleDomainFocus(
    domain: DomainListItem,
    anchor: HTMLElement,
    event: ReactFocusEvent<HTMLButtonElement>,
  ) {
    if (suppressFocusBubbleRef.current === anchor || !canShowActionBubble()) return;
    if (!event.currentTarget.matches(":focus-visible")) return;
    if (actionBubbleRef.current?.anchor === anchor) return;
    openActionBubble(domain, anchor, "focus", false);
  }

  function handleDomainBlur(anchor: HTMLElement) {
    const current = actionBubbleRef.current;
    if (current?.anchor === anchor && current.source === "focus") {
      scheduleActionBubbleClose(160);
    }
  }

  function handleDomainKeyDown(anchor: HTMLElement, event: ReactKeyboardEvent<HTMLButtonElement>) {
    const current = actionBubbleRef.current;
    if (!current || current.anchor !== anchor) return;
    if (event.key === "Tab" || event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      focusRowActionBubbleAction(event.shiftKey || event.key === "ArrowUp" ? "last" : "first");
    }
  }

  function handleActionTriggerFocus(
    domain: DomainListItem,
    anchor: HTMLElement,
    event: ReactFocusEvent<HTMLButtonElement>,
  ) {
    if (suppressFocusBubbleRef.current === anchor || !canShowActionBubble()) return;
    if (!event.currentTarget.matches(":focus-visible")) return;
    if (actionBubbleRef.current?.anchor === anchor) return;
    openActionBubble(domain, anchor, "focus", false);
  }

  function handleActionTriggerBlur(anchor: HTMLElement) {
    const current = actionBubbleRef.current;
    if (current?.anchor === anchor && current.source === "focus") {
      scheduleActionBubbleClose(160);
    }
  }

  function handleActionTriggerClick(
    domain: DomainListItem,
    anchor: HTMLElement,
    event: ReactMouseEvent<HTMLButtonElement>,
  ) {
    event.stopPropagation();
    const current = actionBubbleRef.current;
    if (event.detail === 0) {
      if (current?.anchor === anchor) {
        focusRowActionBubbleAction("first");
      } else {
        openActionBubble(domain, anchor, "click", true);
      }
      return;
    }
    if (current?.anchor === anchor) {
      closeActionBubble(false);
      return;
    }
    openActionBubble(domain, anchor, "click", false);
  }

  function handleActionTriggerKeyDown(
    domain: DomainListItem,
    anchor: HTMLElement,
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) {
    if (event.key !== "Tab" && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const current = actionBubbleRef.current;
    if (current?.anchor === anchor) {
      event.preventDefault();
      event.stopPropagation();
      focusRowActionBubbleAction(event.shiftKey || event.key === "ArrowUp" ? "last" : "first");
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      openActionBubble(domain, anchor, "click", true);
    }
  }

  function handleBubblePointerEnter() {
    clearBubbleCloseTimer();
  }

  function handleBubblePointerLeave() {
    if (actionBubbleRef.current?.source === "hover") scheduleActionBubbleClose();
  }

  function handleBubbleSelect(item: RowContextMenuItem) {
    const current = actionBubbleRef.current;
    clearBubbleTimers();
    updateActionBubble(null);
    if (current?.anchor?.isConnected) {
      suppressNextFocusOpen(current.anchor);
      current.anchor.focus({ preventScroll: true });
    }
    item.onSelect?.();
  }

  function domainCellHandlers(domain: DomainListItem): DomainCellHandlers {
    return {
      onClick: () => {
        closeActionBubble(false);
        onOpen(domain.id);
      },
      onPointerEnter: (event) => handleDomainPointerEnter(domain, event.currentTarget, event),
      onPointerLeave: (event) => handleDomainPointerLeave(event.currentTarget),
      onFocus: (event) => handleDomainFocus(domain, event.currentTarget, event),
      onBlur: (event) => handleDomainBlur(event.currentTarget),
      onKeyDown: (event) => handleDomainKeyDown(event.currentTarget, event),
      ariaControls: actionBubble?.domain.id === domain.id ? actionBubbleId : undefined,
    };
  }

  function openRowContextMenu(event: ReactMouseEvent<HTMLTableRowElement>, domain: DomainListItem) {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("input, textarea, select, a[href], [contenteditable='true']")
    ) {
      return;
    }
    if (window.getSelection()?.toString().trim()) return;
    event.preventDefault();
    closeActionBubble(false);
    setContextMenu({
      domain,
      x: event.clientX,
      y: event.clientY,
      focusMode: "pointer",
      returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    });
  }

  function handleRowContextKeyDown(
    event: ReactKeyboardEvent<HTMLTableRowElement>,
    domain: DomainListItem,
  ) {
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    closeActionBubble(false);
    setContextMenu({
      domain,
      x: Math.min(window.innerWidth - 270, rect.left + 320),
      y: rect.bottom - 4,
      focusMode: "keyboard",
      returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    });
  }

  function closeRowContextMenu(restoreFocus: boolean) {
    const current = contextMenu;
    setContextMenu(null);
    if (restoreFocus && current?.returnFocus?.isConnected) {
      current.returnFocus.focus({ preventScroll: true });
    }
  }

  const actionBubbleNode = actionBubble ? (
    <RowActionBubble
      key={actionBubble.openKey}
      id={actionBubbleId}
      anchorRef={actionBubbleAnchorRef}
      targetLabel={actionBubble.domain.name}
      hint={DOMAIN_OPEN_HINT}
      items={rowActions(actionBubble.domain)}
      focusOnMount={actionBubble.focusOnMount}
      onSelectItem={handleBubbleSelect}
      onClose={requestCloseActionBubble}
      onPointerEnter={handleBubblePointerEnter}
      onPointerLeave={handleBubblePointerLeave}
      onFocus={clearBubbleCloseTimer}
      onBlur={() => scheduleActionBubbleClose(160)}
    />
  ) : null;

  if (viewMode === "card") {
    const detailed = cardDisplayMode === "detailed";
    const compactDetailKeys: DomainCardFieldKey[] = [];
    for (const key of prefs.prefs.columnOrder) {
      if (
        (key === "nameservers" ||
          key === "autoRenew" ||
          key === "locked" ||
          key === "privacy" ||
          key === "lastSync") &&
        prefs.prefs.columns[key]
      ) {
        compactDetailKeys.push(key);
      }
    }
    compactDetailKeys.push("rawStatus");
    const hasCompactMoreFields = compactDetailKeys.some((key) => key !== "rawStatus");
    const moreDomain = moreDomainId
      ? (items.find((domain) => domain.id === moreDomainId) ?? null)
      : null;
    const moreFields = moreDomain ? buildDomainCardFields(moreDomain, compactDetailKeys) : [];
    return (
      <>
        <div className="data-cards" data-display-mode={cardDisplayMode}>
          {items.map((domain) => {
            const { base, suffix } = splitDomain(domain.name, domain.tld);
            const bubbleOpen = actionBubble?.domain.id === domain.id;
            const handlers = domainCellHandlers(domain);
            const summaryKeys: readonly DomainCardFieldKey[] = prefs.prefs.columns.account
              ? ["expiry", "provider", "account"]
              : ["expiry", "provider"];
            const summaryFields = buildDomainCardFields(domain, summaryKeys);
            const detailFields = detailed
              ? buildDomainCardFields(domain, DETAILED_DOMAIN_CARD_FIELD_KEYS)
              : [];
            return (
              <article
                className={`data-card${bubbleOpen ? " is-bubble-target" : ""}`}
                data-active={domain.id === activeId}
                data-display-mode={cardDisplayMode}
                key={domain.id}
              >
                <div className="data-card-head">
                  <input
                    className="row-check"
                    type="checkbox"
                    aria-label={`选择 ${domain.name}`}
                    checked={selected.has(domain.id)}
                    onChange={() => onToggleSelect(domain)}
                    style={{ marginTop: 3 }}
                  />
                  <div className="data-card-main">
                    <div className="data-card-title">
                      <DomainOpenButton
                        base={base}
                        suffix={suffix}
                        onClick={handlers.onClick}
                        onPointerEnter={handlers.onPointerEnter}
                        onPointerLeave={handlers.onPointerLeave}
                        onFocus={handlers.onFocus}
                        onBlur={handlers.onBlur}
                        onKeyDown={handlers.onKeyDown}
                        aria-controls={handlers.ariaControls}
                      />
                    </div>
                    <div className="data-card-badges">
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
                    {detailed ? null : (
                      <dl className="detail-pairs data-card-fields">
                        {summaryFields.map((field) => (
                          <div key={field.key} style={{ display: "contents" }}>
                            <dt>{field.label}</dt>
                            <dd
                              className={
                                [field.className, field.key === "account" ? "truncate" : null]
                                  .filter(Boolean)
                                  .join(" ") || undefined
                              }
                              title={field.key === "account" ? field.value : field.title}
                            >
                              {field.kind === "provider" ? (
                                <ProviderBadge provider={domain.provider} />
                              ) : (
                                field.value
                              )}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                  <div className="table-actions">
                    <button
                      className="icon-btn icon-btn-sm"
                      type="button"
                      aria-label={`复制域名 ${domain.name}`}
                      title="复制域名"
                      onClick={() => onCopy(domain)}
                    >
                      <Icon name="copy" size={15} />
                    </button>
                    <DomainWebsiteLink
                      domainName={domain.name}
                      className="icon-btn icon-btn-sm"
                      ariaLabel={`打开网站 ${domain.name}`}
                    >
                      <Icon name="externalLink" size={15} />
                    </DomainWebsiteLink>
                    <button
                      className="icon-btn icon-btn-sm"
                      type="button"
                      aria-label={`编辑 ${domain.name}`}
                      title="编辑名称服务器"
                      onClick={() => onOpen(domain.id)}
                    >
                      <Icon name="pencil" size={15} />
                    </button>
                  </div>
                </div>
                {detailed ? null : (
                  <button
                    className="data-card-expand"
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={moreDomainId === domain.id}
                    onClick={() => setMoreDomainId(domain.id)}
                  >
                    <span>{hasCompactMoreFields ? "更多字段与操作" : "原始状态与操作"}</span>
                    <Icon name="chevronRight" size={14} />
                  </button>
                )}
                {detailed ? (
                  <div className="data-card-details">
                    <dl className="detail-pairs data-card-detail-pairs">
                      {detailFields.map((field) => (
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
                    <div className="data-card-detail-actions">
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        onClick={() => onOpen(domain.id)}
                      >
                        查看详情
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        onClick={() => onCopy(domain)}
                      >
                        <Icon name="copy" size={13} /> 复制域名
                      </button>
                      <DomainWebsiteLink
                        domainName={domain.name}
                        className="btn btn-secondary btn-sm"
                        ariaLabel={`打开网站 ${domain.name}`}
                      >
                        <Icon name="externalLink" size={13} /> 打开网站
                      </DomainWebsiteLink>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
        {moreDomain ? (
          <DomainCardMorePanel
            domain={moreDomain}
            fields={moreFields}
            onClose={() => setMoreDomainId(null)}
            onOpen={() => {
              const domainId = moreDomain.id;
              setMoreDomainId(null);
              onOpen(domainId);
            }}
            onCopy={() => onCopy(moreDomain)}
          />
        ) : null}
        {actionBubbleNode}
      </>
    );
  }

  return (
    <>
      <section
        ref={scrollRef}
        className="table-scroll domains-table-scroll"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
        tabIndex={0}
        aria-label="域名列表，可横向滚动"
      >
        <span className="sr-only" role="status" aria-live="polite">
          {drag.liveMessage}
        </span>
        <table
          ref={tableRef}
          className="data-table"
          style={{
            minWidth: tableMinWidth(
              columns,
              prefs.prefs.widths,
              SELECT_COLUMN_WIDTH + ACTIONS_COLUMN_WIDTH,
            ),
          }}
        >
          <caption className="sr-only">域名列表</caption>
          <ResizableColgroup
            columns={columns}
            widths={prefs.prefs.widths}
            leadingWidth={SELECT_COLUMN_WIDTH}
            trailingWidth={ACTIONS_COLUMN_WIDTH}
          />
          <thead>
            <tr>
              <th scope="col" className="col-check">
                <input
                  className="page-check"
                  type="checkbox"
                  aria-label={selectAllLabel}
                  title={selectAllLabel}
                  checked={allSelected}
                  ref={(element) => {
                    if (element) element.indeterminate = someSelected && !allSelected;
                  }}
                  disabled={items.length === 0}
                  onChange={onTogglePage}
                />
              </th>
              {columns.map((column) =>
                column.sortKey ? (
                  <SortHeader
                    key={column.key}
                    column={column}
                    sort={sort}
                    order={order}
                    onSort={onSort}
                    prefs={prefs}
                    drag={drag}
                    isLast={column.key === lastColumnKey}
                    activeFilterColumn={activeFilterColumn}
                    filterValueCounts={filterValueCounts}
                    onToggleFilter={onToggleFilter}
                    onFilterButtonRef={onFilterButtonRef}
                    onAutoFit={onAutoFitColumn ? () => onAutoFitColumn(column.key) : undefined}
                  />
                ) : (
                  <PlainHeader
                    key={column.key}
                    column={column}
                    prefs={prefs}
                    drag={drag}
                    isLast={column.key === lastColumnKey}
                    activeFilterColumn={activeFilterColumn}
                    filterValueCounts={filterValueCounts}
                    onToggleFilter={onToggleFilter}
                    onFilterButtonRef={onFilterButtonRef}
                    onAutoFit={onAutoFitColumn ? () => onAutoFitColumn(column.key) : undefined}
                  />
                ),
              )}
              <FillerHeaderCell />
              <th scope="col" className="col-actions" style={{ width: ACTIONS_COLUMN_WIDTH }}>
                操作
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((domain) => {
              const bubbleOpen = actionBubble?.domain.id === domain.id;
              const menuTarget = contextMenu?.domain.id === domain.id || bubbleOpen;
              const handlers = domainCellHandlers(domain);
              return (
                <tr
                  className={`is-clickable ${selected.has(domain.id) ? "is-selected" : ""} ${
                    domain.id === activeId ? "is-active" : ""
                  } ${menuTarget ? "is-context-target" : ""}`.trim()}
                  key={domain.id}
                  onContextMenu={(event) => openRowContextMenu(event, domain)}
                  onKeyDown={(event) => handleRowContextKeyDown(event, domain)}
                  onClick={(event) => {
                    if (
                      (event.target as HTMLElement).closest(
                        "button, a, input, select, textarea, label, summary",
                      )
                    ) {
                      return;
                    }
                    if (window.getSelection()?.toString().trim()) return;
                    closeActionBubble(false);
                    onOpen(domain.id);
                  }}
                >
                  <td className="col-check">
                    <input
                      className="row-check"
                      type="checkbox"
                      aria-label={`选择 ${domain.name}`}
                      checked={selected.has(domain.id)}
                      onChange={() => onToggleSelect(domain)}
                    />
                  </td>
                  {columns.map((column) => (
                    <BodyCell
                      key={column.key}
                      column={column}
                      domain={domain}
                      domainHandlers={handlers}
                    />
                  ))}
                  <FillerBodyCell />
                  <td className="col-actions" style={{ width: ACTIONS_COLUMN_WIDTH }}>
                    <button
                      className="icon-btn row-action-trigger"
                      type="button"
                      aria-label={`操作 ${domain.name}`}
                      title="操作"
                      aria-haspopup="menu"
                      aria-expanded={bubbleOpen}
                      aria-controls={bubbleOpen ? actionBubbleId : undefined}
                      onClick={(event) =>
                        handleActionTriggerClick(domain, event.currentTarget, event)
                      }
                      onFocus={(event) =>
                        handleActionTriggerFocus(domain, event.currentTarget, event)
                      }
                      onBlur={(event) => handleActionTriggerBlur(event.currentTarget)}
                      onKeyDown={(event) =>
                        handleActionTriggerKeyDown(domain, event.currentTarget, event)
                      }
                    >
                      <Icon name="ellipsis" size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {actionBubbleNode}
      {contextMenu ? (
        <RowContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          targetLabel={contextMenu.domain.name}
          ariaLabel={`${contextMenu.domain.name} 操作`}
          items={rowActions(contextMenu.domain)}
          focusMode={contextMenu.focusMode}
          onClose={closeRowContextMenu}
        />
      ) : null}
    </>
  );
}

export function findColumn(key: ColumnKey): ColumnConfig {
  return TABLE_COLUMNS.find((column) => column.key === key) ?? TABLE_COLUMNS[0]!;
}
