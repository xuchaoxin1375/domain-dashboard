import {
  type AccountFilterState,
  accountFilterConditionKey,
  accountFilterConditionSummary,
} from "../../lib/account-filters.js";
import { Icon } from "../../lib/icons.js";

/**
 * 生效条件 chips：两条及以上先显示匹配方式，每个 chip 文本与移除按钮是两个
 * 独立可聚焦控件，末尾提供只清条件、不清搜索的“清除全部”。
 */
export function FilterConditionChips({
  state,
  onEdit,
  onRemove,
  onClearAll,
}: {
  state: AccountFilterState;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
  onClearAll: () => void;
}) {
  const conditions = state.conditions;
  const hasConditions = conditions.length > 0;
  return (
    <>
      {conditions.length >= 2 ? (
        <span className="filter-match-label">
          {state.match === "all" ? "全部满足 (AND)" : "任一满足 (OR)"}
        </span>
      ) : null}
      {conditions.map((condition, index) => {
        const summary = accountFilterConditionSummary(condition);
        const conditionKey = accountFilterConditionKey(condition);
        const occurrence = conditions
          .slice(0, index)
          .filter((item) => accountFilterConditionKey(item) === conditionKey).length;
        return (
          <span
            className="chip filter-condition-chip"
            key={`${conditionKey}-${occurrence}`}
            title={summary}
          >
            <button
              className="chip-edit"
              type="button"
              aria-label={`编辑筛选：${summary}`}
              title={`编辑筛选：${summary}`}
              onClick={() => onEdit(index)}
            >
              {summary}
            </button>
            <button
              className="chip-remove"
              type="button"
              aria-label={`移除筛选：${summary}`}
              title={`移除筛选：${summary}`}
              onClick={() => onRemove(index)}
            >
              <Icon name="x" size={11} />
            </button>
          </span>
        );
      })}
      <button
        className="btn btn-secondary btn-sm filter-chips-clear"
        type="button"
        disabled={!hasConditions}
        title={hasConditions ? "清除全部条件筛选（不清除搜索）" : "当前没有已应用的筛选条件"}
        onClick={onClearAll}
      >
        <Icon name="x" size={12} /> 清除全部
        {!hasConditions ? <span className="sr-only">（当前没有已应用的筛选条件）</span> : null}
      </button>
    </>
  );
}
