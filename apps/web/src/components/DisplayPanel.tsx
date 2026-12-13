import { useState } from "react";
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
  const [tab, setTab] = useState<"columns" | "widths" | "order">("columns");

  return (
    <div className="display-panel" role="dialog" aria-label="显示选项">
      <div className="display-head">
        <div className="panel-title">显示选项</div>
        <div className="display-tabs" role="tablist" aria-label="显示选项分区">
          {(
            [
              ["columns", "显示"],
              ["widths", "列宽"],
              ["order", "顺序"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              className={`display-tab ${tab === key ? "active" : ""}`}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "columns" ? (
        <div className="display-list">
          <div className="display-section-label">密度</div>
          <fieldset className="segmented segmented-sm">
            <legend className="sr-only">表格密度</legend>
            <label>
              <input
                type="radio"
                name="density"
                value="comfortable"
                checked={prefs.prefs.density === "comfortable"}
                onChange={() => prefs.setDensity("comfortable")}
              />{" "}
              舒适
            </label>
            <label>
              <input
                type="radio"
                name="density"
                value="compact"
                checked={prefs.prefs.density === "compact"}
                onChange={() => prefs.setDensity("compact")}
              />{" "}
              紧凑
            </label>
          </fieldset>
          <div className="display-section-label">表头分隔</div>
          <fieldset className="segmented segmented-sm">
            <legend className="sr-only">表头分隔线</legend>
            <label>
              <input
                type="radio"
                name="header-lines"
                value="handles"
                checked={prefs.prefs.headerLines === "handles"}
                onChange={() => prefs.setHeaderLines("handles")}
              />{" "}
              短手柄
            </label>
            <label>
              <input
                type="radio"
                name="header-lines"
                value="full"
                checked={prefs.prefs.headerLines === "full"}
                onChange={() => prefs.setHeaderLines("full")}
              />{" "}
              整列线
            </label>
          </fieldset>
          <div className="display-section-label">可见列</div>
          <div className="display-item locked">
            <Icon name="globe" size={14} />
            <span>域名、状态、到期、注册商</span>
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
      ) : null}

      {tab === "widths" ? (
        <>
          <div className="width-list">
            {TABLE_COLUMNS.map((column) => (
              <div className="width-row" key={column.key}>
                <span className="width-name">{column.label}</span>
                <button
                  className="icon-btn icon-btn-xs"
                  type="button"
                  aria-label={`${column.label}列宽减 8 像素`}
                  onClick={() => prefs.stepWidth(column.key, -8)}
                >
                  <Icon name="minus" size={13} />
                </button>
                <input
                  className="width-input"
                  type="number"
                  min={column.min}
                  max={column.max}
                  step={8}
                  value={prefs.prefs.widths[column.key]}
                  aria-label={`${column.label}列宽像素`}
                  onChange={(event) => prefs.setWidth(column.key, Number(event.target.value))}
                />
                <button
                  className="icon-btn icon-btn-xs"
                  type="button"
                  aria-label={`${column.label}列宽加 8 像素`}
                  onClick={() => prefs.stepWidth(column.key, 8)}
                >
                  <Icon name="plus" size={13} />
                </button>
              </div>
            ))}
          </div>
          <p className="field-help" style={{ marginTop: 8 }}>
            也可拖动表头右缘的分隔线；方向键 8px，Shift 32px，Home/End 到边界，Enter 恢复默认。
          </p>
          <div className="panel-actions" style={{ justifyContent: "flex-start" }}>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => prefs.resetWidths()}
            >
              <Icon name="rotate" size={13} /> 恢复默认列宽
            </button>
          </div>
        </>
      ) : null}

      {tab === "order" ? (
        <>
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
          <p className="field-help" style={{ marginTop: 8 }}>
            固定列不参与排序；顺序与列宽、显隐分开保存。
          </p>
          <div className="panel-actions" style={{ justifyContent: "flex-start" }}>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => prefs.resetOrder()}
            >
              <Icon name="rotate" size={13} /> 恢复默认顺序
            </button>
          </div>
        </>
      ) : null}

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
