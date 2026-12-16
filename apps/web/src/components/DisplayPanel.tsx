import { useState } from "react";
import { Icon, type IconName } from "../lib/icons.js";
import type { BaseColumnConfig, TablePrefsController } from "../lib/table-prefs.js";

export function DisplayPanel<C extends BaseColumnConfig<string>, O extends string>({
  prefs,
  columns,
  optionalColumns,
  icon = "globe",
  onClose,
}: {
  prefs: TablePrefsController<C, O>;
  columns: readonly C[];
  optionalColumns: readonly O[];
  icon?: IconName;
  onClose: () => void;
}) {
  const widths = prefs.prefs.widths as Record<string, number>;
  const widthsAreDefault = columns.every((column) => widths[column.key] === column.width);
  const orderIsDefault =
    prefs.prefs.columnOrder.length === columns.length &&
    columns.every((column, index) => prefs.prefs.columnOrder[index] === column.key);
  const fixedLabels = columns
    .filter((column) => column.required)
    .map((column) => column.label)
    .join("、");
  const [announcement, setAnnouncement] = useState("");

  function moveColumn(key: C["key"], direction: -1 | 1) {
    const index = prefs.prefs.columnOrder.indexOf(key);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= prefs.prefs.columnOrder.length) return;
    const column = columns.find((item) => item.key === key);
    prefs.moveColumn(key, direction);
    setAnnouncement(
      `已将“${column?.label ?? key}”移动到第 ${targetIndex + 1} 列，共 ${columns.length} 列`,
    );
  }

  return (
    <div className="display-panel" role="dialog" aria-label="显示选项">
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
      <div className="display-head">
        <div className="panel-title">显示选项</div>
      </div>

      <div className="display-list">
        <div className="display-section-label">可见列</div>
        <div className="display-item locked">
          <Icon name={icon} size={14} />
          <span>{fixedLabels}</span>
          <span>固定</span>
        </div>
        {optionalColumns.map((key) => {
          const column = columns.find((item) => item.key === key);
          if (!column) return null;
          return (
            <label className="display-item" key={key}>
              <input
                type="checkbox"
                checked={prefs.prefs.columns[key]}
                onChange={(event) => prefs.setVisible(key, event.target.checked)}
              />
              <span>{column.label}</span>
            </label>
          );
        })}
      </div>

      <div className="display-divider" />
      <div className="display-section-label">顺序</div>
      <div className="order-list">
        {prefs.prefs.columnOrder.map((key, index) => {
          const column = columns.find((item) => item.key === key);
          if (!column) return null;
          const hidden = !column.required && !prefs.prefs.columns[column.key as O];
          return (
            <div className="order-row" key={key}>
              <span className="order-name" title={column.label}>
                {column.label}
                {hidden ? "（隐藏）" : ""}
              </span>
              <span className="order-actions">
                <button
                  className="icon-btn icon-btn-xs"
                  type="button"
                  aria-label={`上移${column.label}`}
                  disabled={index === 0}
                  onClick={() => moveColumn(key, -1)}
                >
                  <Icon name="chevronUp" size={13} />
                </button>
                <button
                  className="icon-btn icon-btn-xs"
                  type="button"
                  aria-label={`下移${column.label}`}
                  disabled={index === prefs.prefs.columnOrder.length - 1}
                  onClick={() => moveColumn(key, 1)}
                >
                  <Icon name="chevronDown" size={13} />
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <div
        className="panel-actions"
        style={{ justifyContent: "flex-start", marginTop: 8, paddingTop: 0, borderTop: "none" }}
      >
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          disabled={orderIsDefault}
          onClick={() => {
            prefs.resetOrder();
            setAnnouncement(`已恢复默认列顺序，共 ${columns.length} 列`);
          }}
        >
          <Icon name="rotate" size={13} /> 恢复默认列顺序
        </button>
      </div>
      <p className="field-help">
        拖动表头或在下方列表调整数据列顺序；选择列与操作列固定；顺序与列宽、显隐分开保存。
      </p>

      <div className="display-divider" />
      <div className="display-section-label">列宽</div>
      <p className="field-help">表头右缘保留 2×20px 短分隔线。拖动调整列宽；双击分隔线恢复该列。</p>
      <div className="panel-actions" style={{ justifyContent: "flex-start" }}>
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          disabled={widthsAreDefault}
          onClick={() => prefs.resetWidths()}
        >
          <Icon name="rotate" size={13} /> 恢复默认列宽
        </button>
      </div>

      <div className="panel-actions">
        <button className="btn btn-ghost" type="button" onClick={() => prefs.reset()}>
          恢复全部默认
        </button>
        <button className="btn btn-secondary" type="button" onClick={onClose}>
          完成
        </button>
      </div>
    </div>
  );
}
