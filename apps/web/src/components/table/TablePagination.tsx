import { type FormEvent, useEffect, useId, useState } from "react";
import { Icon } from "../../lib/icons.js";
import { buildPaginationItems, clampPage } from "../../lib/pagination.js";

export function TablePagination({
  page,
  totalPages,
  onPageChange,
  label = "分页",
  disabled = false,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  label?: string;
  disabled?: boolean;
}) {
  const safeTotal = Math.max(1, Math.floor(totalPages) || 1);
  const safePage = clampPage(page, safeTotal);
  const items = buildPaginationItems(safePage, safeTotal);
  const [jumpValue, setJumpValue] = useState(String(safePage));
  const inputId = useId();

  useEffect(() => {
    setJumpValue(String(safePage));
  }, [safePage]);

  function goTo(target: number) {
    if (disabled) return;
    const next = clampPage(target, safeTotal);
    if (next !== safePage) onPageChange(next);
  }

  function handleJump(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = jumpValue.trim();
    if (!/^\d+$/.test(raw)) {
      setJumpValue(String(safePage));
      return;
    }
    const target = clampPage(Number(raw), safeTotal);
    setJumpValue(String(target));
    if (target !== safePage) onPageChange(target);
  }

  return (
    <nav className="pagination" aria-label={label}>
      <button
        className="page-btn"
        type="button"
        aria-label="上一页"
        disabled={disabled || safePage <= 1}
        onClick={() => goTo(safePage - 1)}
      >
        <Icon name="chevronLeft" size={13} />
      </button>
      {items.map((item) =>
        item.type === "ellipsis" ? (
          <span className="pagination-ellipsis" key={`ellipsis-${item.side}`} aria-hidden="true">
            …
          </span>
        ) : (
          <button
            className="page-btn"
            type="button"
            key={item.page}
            aria-current={item.page === safePage ? "page" : undefined}
            disabled={disabled}
            onClick={() => goTo(item.page)}
          >
            {item.page}
          </button>
        ),
      )}
      <button
        className="page-btn"
        type="button"
        aria-label="下一页"
        disabled={disabled || safePage >= safeTotal}
        onClick={() => goTo(safePage + 1)}
      >
        <Icon name="chevronRight" size={13} />
      </button>
      {safeTotal > 1 ? (
        <form className="pagination-jump" onSubmit={handleJump}>
          <label className="pagination-jump-label" htmlFor={inputId}>
            跳至
          </label>
          <input
            id={inputId}
            className="page-jump-input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label={`跳转到页码（1–${safeTotal}）`}
            value={jumpValue}
            disabled={disabled}
            onChange={(event) => setJumpValue(event.target.value)}
            onBlur={() => {
              if (!/^\d+$/.test(jumpValue.trim())) setJumpValue(String(safePage));
            }}
          />
          <span className="pagination-total">/ {safeTotal} 页</span>
          <button className="page-btn page-jump-btn" type="submit" disabled={disabled}>
            跳转
          </button>
        </form>
      ) : null}
    </nav>
  );
}
