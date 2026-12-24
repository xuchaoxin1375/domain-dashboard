import { type FormEvent, type KeyboardEvent, useEffect, useRef } from "react";
import {
  ACCOUNT_FILTER_FIELD_CONFIGS,
  ACCOUNT_FILTER_FIELD_MAP,
  ACCOUNT_FILTER_OPERATOR_LABELS,
  type AccountFilterDraft,
  type AccountFilterField,
  type AccountFilterOperator,
  type AccountFilterState,
  accountFilterDraftContainsSyncFresh,
  accountFilterStateContainsSyncFresh,
  blankAccountFilterRow,
  changeAccountFilterRowField,
  draftToAccountFilterState,
  MAX_ACCOUNT_FILTER_CONDITIONS,
} from "../../lib/account-filters.js";
import { Icon } from "../../lib/icons.js";
import { AnchoredPopover, type PopoverDismissReason } from "../AnchoredPopover.js";

export const ACCOUNT_FILTER_PANEL_ID = "account-filter-panel";
export const ACCOUNT_FILTER_PANEL_WIDTH = 560;

export type FilterConditionsPanelCloseReason = "close" | PopoverDismissReason;

/**
 * Cloudflare 风格条件筛选面板：固定标题行、唯一滚动条件区、固定底栏。
 * 组件为受控草稿编辑层；URL 写入、生效状态与关闭焦点策略由宿主页面处理。
 */
export function FilterConditionsPanel({
  anchorRef,
  panelId = ACCOUNT_FILTER_PANEL_ID,
  title = "筛选账号",
  draft,
  appliedCount,
  appliedState,
  skipFreshMinutes,
  focusConditionId,
  onChange,
  onApply,
  onClearAll,
  onClose,
}: {
  anchorRef: { readonly current: HTMLElement | null };
  panelId?: string;
  title?: string;
  draft: AccountFilterDraft;
  appliedCount: number;
  appliedState: AccountFilterState;
  skipFreshMinutes: number;
  focusConditionId: number | null;
  onChange: (next: AccountFilterDraft) => void;
  onApply: (next: ReturnType<typeof draftToAccountFilterState>) => void;
  onClearAll: () => void;
  onClose: (reason?: FilterConditionsPanelCloseReason) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const composingRef = useRef(false);
  const titleId = `${panelId}-title`;
  const limitHintId = `${panelId}-limit-hint`;
  const applyHintId = `${panelId}-apply-hint`;
  const clearHintId = `${panelId}-clear-hint`;
  const normalized = draftToAccountFilterState(draft);
  const canApply = normalized.conditions.length > 0;
  const atLimit = draft.conditions.length >= MAX_ACCOUNT_FILTER_CONDITIONS;
  const onlyOne = draft.conditions.length <= 1;
  const canClear = appliedCount > 0 || draft.conditions.some((row) => row.value.trim() !== "");
  const showsFreshWarning =
    skipFreshMinutes <= 0 &&
    (accountFilterDraftContainsSyncFresh(draft) ||
      accountFilterStateContainsSyncFresh(appliedState));

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const target =
        focusConditionId !== null
          ? formRef.current?.querySelector<HTMLElement>(
              `[data-condition-id="${focusConditionId}"] select, [data-condition-id="${focusConditionId}"] input`,
            )
          : formRef.current?.querySelector<HTMLElement>(
              ".filter-condition-row select, .filter-condition-row input",
            );
      target?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusConditionId]);

  function focusRow(conditionId: number | null) {
    window.requestAnimationFrame(() => {
      const scope = conditionId === null ? null : formRef.current;
      const target =
        scope !== null
          ? scope.querySelector<HTMLElement>(
              `[data-condition-id="${conditionId}"] select, [data-condition-id="${conditionId}"] input`,
            )
          : formRef.current?.querySelector<HTMLElement>(
              ".filter-condition-row select, .filter-condition-row input",
            );
      target?.focus();
    });
  }

  function updateRow(id: number, patch: Partial<AccountFilterDraft["conditions"][number]>) {
    onChange({
      ...draft,
      conditions: draft.conditions.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    });
  }

  function handleFieldChange(
    row: AccountFilterDraft["conditions"][number],
    field: AccountFilterField,
  ) {
    const next = changeAccountFilterRowField(row, field);
    onChange({
      ...draft,
      conditions: draft.conditions.map((item) => (item.id === row.id ? next : item)),
    });
  }

  function addCondition() {
    if (atLimit) return;
    const row = blankAccountFilterRow();
    onChange({ ...draft, conditions: [...draft.conditions, row] });
    focusRow(row.id);
  }

  function removeCondition(id: number) {
    if (draft.conditions.length <= 1) return;
    const index = draft.conditions.findIndex((row) => row.id === id);
    if (index < 0) return;
    const next = draft.conditions.filter((row) => row.id !== id);
    const focusTarget = next[index]?.id ?? next[index - 1]?.id ?? next[0]?.id ?? null;
    onChange({ ...draft, conditions: next });
    focusRow(focusTarget);
  }

  function toggleMatch() {
    onChange({ ...draft, match: draft.match === "all" ? "any" : "all" });
  }

  function applyCurrent() {
    if (!canApply) return;
    onApply(normalized);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applyCurrent();
  }

  function handleTextKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || composingRef.current) return;
    event.preventDefault();
    applyCurrent();
  }

  function clearAll() {
    if (!canClear) return;
    onClearAll();
    focusRow(null);
  }

  const matchLabel = draft.match === "all" ? "全部满足 (AND)" : "任一满足 (OR)";
  const nextMatchLabel = draft.match === "all" ? "任一满足 (OR)" : "全部满足 (AND)";

  return (
    <AnchoredPopover
      id={panelId}
      className="account-filter-panel"
      label={title}
      labelledBy={titleId}
      anchorRef={anchorRef}
      maxWidth={ACCOUNT_FILTER_PANEL_WIDTH}
      onDismiss={(reason) => onClose(reason)}
    >
      <form
        ref={formRef}
        className="filter-conditions-form"
        onSubmit={handleSubmit}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={() => {
          composingRef.current = false;
        }}
      >
        <div className="filter-condition-header">
          <div className="filter-condition-heading">
            <h3 id={titleId} className="panel-title filter-condition-title">
              {title}
            </h3>
            {draft.conditions.length >= 2 ? (
              <button
                className="btn btn-ghost btn-sm filter-condition-match"
                type="button"
                aria-label={`匹配方式：${matchLabel}。点击切换为${nextMatchLabel}。`}
                onClick={toggleMatch}
              >
                {matchLabel}
              </button>
            ) : null}
          </div>
          <button
            className="icon-btn filter-condition-close"
            type="button"
            aria-label="关闭筛选"
            title="关闭筛选（不应用草稿）"
            onClick={() => onClose("close")}
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="popover-body filter-condition-body">
          {showsFreshWarning ? (
            <div className="filter-condition-note" role="note">
              <Icon name="info" size={14} />
              <span>未启用全量刷新新鲜度阈值，因此“近期已同步”不会匹配任何账号。</span>
            </div>
          ) : null}
          <div className="filter-condition-rows">
            {draft.conditions.map((row, index) => {
              const config = ACCOUNT_FILTER_FIELD_MAP[row.field];
              const rowNumber = index + 1;
              return (
                <div key={row.id} className="filter-condition-row" data-condition-id={row.id}>
                  <select
                    className="select filter-condition-control filter-condition-field"
                    aria-label={`第 ${rowNumber} 条筛选字段`}
                    value={row.field}
                    onChange={(event) =>
                      handleFieldChange(row, event.target.value as AccountFilterField)
                    }
                  >
                    {ACCOUNT_FILTER_FIELD_CONFIGS.map((fieldConfig) => (
                      <option key={fieldConfig.field} value={fieldConfig.field}>
                        {fieldConfig.label}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select filter-condition-control filter-condition-operator"
                    aria-label={`第 ${rowNumber} 条筛选操作符`}
                    value={row.operator}
                    disabled={config.operators.length === 1}
                    onChange={(event) =>
                      updateRow(row.id, {
                        operator: event.target.value as AccountFilterOperator,
                      })
                    }
                  >
                    {config.operators.map((operator) => (
                      <option key={operator} value={operator}>
                        {ACCOUNT_FILTER_OPERATOR_LABELS[operator]}
                      </option>
                    ))}
                  </select>
                  {config.kind === "enum" ? (
                    <select
                      className="select filter-condition-control filter-condition-value"
                      aria-label={`第 ${rowNumber} 条筛选值`}
                      value={row.value}
                      onChange={(event) => updateRow(row.id, { value: event.target.value })}
                    >
                      <option value="">{config.placeholder}</option>
                      {config.options.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="filter-condition-control filter-condition-value"
                      type="text"
                      aria-label={`第 ${rowNumber} 条筛选值`}
                      placeholder={config.placeholder}
                      maxLength={config.maxLength}
                      autoComplete="off"
                      spellCheck={false}
                      value={row.value}
                      onChange={(event) => updateRow(row.id, { value: event.target.value })}
                      onKeyDown={handleTextKeyDown}
                    />
                  )}
                  <button
                    className="icon-btn filter-condition-remove"
                    type="button"
                    disabled={onlyOne}
                    aria-label={
                      onlyOne
                        ? `移除第 ${rowNumber} 条条件（至少保留 1 条条件）`
                        : `移除第 ${rowNumber} 条条件`
                    }
                    title={onlyOne ? "至少保留 1 条条件" : `移除第 ${rowNumber} 条条件`}
                    onClick={() => removeCondition(row.id)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel-actions filter-condition-footer">
          <div className="filter-condition-footer-leading">
            <button
              className="btn btn-ghost btn-sm filter-condition-add"
              type="button"
              disabled={atLimit}
              aria-describedby={atLimit ? limitHintId : undefined}
              title={atLimit ? `最多 ${MAX_ACCOUNT_FILTER_CONDITIONS} 条条件` : "添加一条筛选条件"}
              onClick={addCondition}
            >
              <Icon name="plus" size={14} /> 添加条件
            </button>
            {atLimit ? (
              <span id={limitHintId} className="filter-condition-hint">
                最多 {MAX_ACCOUNT_FILTER_CONDITIONS} 条条件
              </span>
            ) : onlyOne ? (
              <span className="filter-condition-hint">至少保留 1 条条件</span>
            ) : null}
          </div>
          <div className="filter-condition-footer-trailing">
            {canApply ? (
              <span className="filter-condition-enter-hint">按 Enter 应用</span>
            ) : (
              <span id={applyHintId} className="filter-condition-hint">
                请填写至少一条完整条件
              </span>
            )}
            {!canClear ? (
              <span id={clearHintId} className="sr-only">
                当前没有可清除的筛选条件
              </span>
            ) : null}
            <button
              className="btn btn-ghost btn-sm filter-condition-clear"
              type="button"
              disabled={!canClear}
              aria-describedby={!canClear ? clearHintId : undefined}
              title={
                canClear ? "清除全部已应用条件与草稿（保持面板打开）" : "当前没有可清除的筛选条件"
              }
              onClick={clearAll}
            >
              清除全部
            </button>
            <button
              className="btn btn-primary btn-sm filter-condition-apply"
              type="submit"
              disabled={!canApply}
              aria-describedby={!canApply ? applyHintId : undefined}
            >
              应用筛选
            </button>
          </div>
        </div>
      </form>
    </AnchoredPopover>
  );
}
