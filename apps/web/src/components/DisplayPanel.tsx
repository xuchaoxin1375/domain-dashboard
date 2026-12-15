import { Icon } from "../lib/icons.js";
import {
  OPTIONAL_COLUMNS,
  type OptionalColumnKey,
  TABLE_COLUMNS,
  type TablePrefsController,
} from "../lib/table-prefs.js";

export function DisplayPanel({
  prefs,
  onClose,
}: {
  prefs: TablePrefsController;
  onClose: () => void;
}) {
  const widthsAreDefault = TABLE_COLUMNS.every(
    (column) => prefs.prefs.widths[column.key] === column.width,
  );

  return (
    <div className="display-panel" role="dialog" aria-label="显示选项">
      <div className="display-head">
        <div className="panel-title">显示选项</div>
      </div>

      <div className="display-list">
        <div className="display-section-label">可见列</div>
        <div className="display-item locked">
          <Icon name="globe" size={14} />
          <span>域名、域名状态、账号状态、到期、注册商</span>
          <span>固定</span>
        </div>
        {OPTIONAL_COLUMNS.map((key: OptionalColumnKey) => {
          const column = TABLE_COLUMNS.find((item) => item.key === key)!;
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
        {prefs.prefs.optionalOrder.map((key, index) => {
          const column = TABLE_COLUMNS.find((item) => item.key === key)!;
          return (
            <div className="order-row" key={key}>
              <span className="order-name">{column.label}</span>
              <span className="order-actions">
                <button
                  className="icon-btn icon-btn-xs"
                  type="button"
                  aria-label={`上移${column.label}`}
                  disabled={index === 0}
                  onClick={() => prefs.moveOptional(key, -1)}
                >
                  <Icon name="chevronUp" size={13} />
                </button>
                <button
                  className="icon-btn icon-btn-xs"
                  type="button"
                  aria-label={`下移${column.label}`}
                  disabled={index === prefs.prefs.optionalOrder.length - 1}
                  onClick={() => prefs.moveOptional(key, 1)}
                >
                  <Icon name="chevronDown" size={13} />
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <p className="field-help">固定列不参与排序；顺序与列宽、显隐分开保存。</p>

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
