import type { AccountSummary } from "@domain-dashboard/shared";
import { useEffect, useRef, useState } from "react";
import { useNamesiloBilling, useNamesiloOrderDetail } from "../api/queries.js";
import { formatDateTime, formatUsdAmount } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import {
  formatOrderDate,
  formatYearsQty,
  namesiloBillingErrorMessage,
  namesiloOrderLineItems,
} from "../lib/namesilo-billing.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import { NAMESILO_ORDER_COLUMNS } from "../lib/table-prefs.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { Dialog } from "./Dialog.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

const ORDER_ACTIONS_WIDTH = 76;
const STACKED_LAYOUT_QUERY = "(max-width: 899px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function NamesiloBillingDialog({
  account,
  onClose,
}: {
  account: AccountSummary;
  onClose: () => void;
}) {
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(null);
  const [detailRevision, setDetailRevision] = useState(0);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement>(null);
  const columns = NAMESILO_ORDER_COLUMNS;
  const { widths, setWidth } = useColumnWidths("namesilo-billing:orders", columns);
  const overviewQuery = useNamesiloBilling(account.id);
  const detailQuery = useNamesiloOrderDetail(account.id, selectedOrderNumber, detailRevision);
  const overview = overviewQuery.data;
  const orders = overview?.orders ?? [];
  const detailItemRows = detailQuery.data ? namesiloOrderLineItems(detailQuery.data.items) : [];
  const initialLoading = !overview && overviewQuery.isFetching;

  useEffect(() => {
    if (!selectedOrderNumber) return;
    if (typeof window === "undefined" || !window.matchMedia(STACKED_LAYOUT_QUERY).matches) return;
    detailRef.current?.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia(REDUCED_MOTION_QUERY).matches ? "auto" : "smooth",
    });
  }, [selectedOrderNumber]);

  async function refresh() {
    setRefreshError(null);
    try {
      const result = await overviewQuery.refetch();
      if (result.error) {
        setRefreshError(namesiloBillingErrorMessage(result.error));
        return;
      }
      setSelectedOrderNumber(null);
      setDetailRevision((value) => value + 1);
    } catch (error) {
      setRefreshError(namesiloBillingErrorMessage(error));
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="NameSilo 账单"
      subtitle={`「${account.label}」 · 只读查询：不会充值、下单或修改域名。`}
      width={1000}
      className="billing-dialog"
    >
      <div className="billing-account-line">
        <ProviderBadge provider="namesilo" />
        <span
          className="billing-account-label import-cell-text"
          title={`${account.label}（${account.id}）`}
        >
          账号：{account.label}
        </span>
      </div>

      {initialLoading ? (
        <div className="billing-state" role="status">
          <Icon name="loader" size={16} className="spin" /> 正在查询账户余额与订单…
        </div>
      ) : overviewQuery.isError && !overview ? (
        <div className="alert alert-danger" role="alert">
          <Icon name="alertCircle" size={16} />
          <div>
            <strong>账单加载失败</strong>
            <br />
            {namesiloBillingErrorMessage(overviewQuery.error)}
          </div>
          <button
            className="btn btn-secondary btn-sm alert-action"
            type="button"
            onClick={() => void refresh()}
            disabled={overviewQuery.isFetching}
          >
            <Icon name="refresh" size={13} /> 重试
          </button>
        </div>
      ) : overview ? (
        <>
          <section className="billing-summary" aria-label="账户余额">
            <div className="billing-summary-main">
              <span className="billing-label">账户余额</span>
              <strong className="billing-balance">
                {formatUsdAmount(overview.balance)} <span className="billing-currency">USD</span>
              </strong>
              <span className="billing-meta">
                查询时间 {formatDateTime(overview.fetchedAt)} · 共{" "}
                {overview.orders.length.toLocaleString("zh-CN")} 笔订单
              </span>
            </div>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => void refresh()}
              disabled={overviewQuery.isFetching}
            >
              {overviewQuery.isFetching ? (
                <Icon name="loader" size={14} className="spin" />
              ) : (
                <Icon name="refresh" size={14} />
              )}
              {overviewQuery.isFetching ? "刷新中" : "刷新"}
            </button>
          </section>

          {refreshError ? (
            <div className="alert alert-danger billing-refresh-error" role="alert">
              <Icon name="alertCircle" size={16} />
              <div>
                <strong>刷新失败</strong>
                <br />
                {refreshError}
              </div>
              <button
                className="btn btn-secondary btn-sm alert-action"
                type="button"
                onClick={() => void refresh()}
                disabled={overviewQuery.isFetching}
              >
                重试
              </button>
            </div>
          ) : null}

          <div className="billing-layout">
            <section className="billing-orders" aria-label="订单列表">
              <div className="billing-section-head">
                <h3>历史订单</h3>
                <span className="billing-section-note">按下单时间倒序</span>
              </div>
              {orders.length === 0 ? (
                <div className="billing-empty" role="status">
                  <Icon name="search" size={18} />
                  <div>
                    <strong>暂无订单记录</strong>
                    <span>该 NameSilo 账号当前没有历史订单。</span>
                  </div>
                </div>
              ) : (
                <div className="table-card">
                  <section
                    className="table-scroll"
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable
                    tabIndex={0}
                    aria-label="NameSilo 订单列表，可横向滚动"
                  >
                    <table
                      className="data-table"
                      style={{
                        minWidth: tableMinWidth(columns, widths, ORDER_ACTIONS_WIDTH),
                      }}
                    >
                      <caption className="sr-only">NameSilo 历史订单列表，按下单时间倒序</caption>
                      <ResizableColgroup
                        columns={columns}
                        widths={widths}
                        trailingWidth={ORDER_ACTIONS_WIDTH}
                      />
                      <thead>
                        <tr>
                          {columns.map((column, index) => (
                            <th
                              key={column.key}
                              scope="col"
                              className="data-col"
                              style={{ width: widths[column.key] }}
                            >
                              <span className="th-label" title={column.label}>
                                {column.label}
                              </span>
                              <ColumnResizer
                                label={column.label}
                                width={widths[column.key]}
                                min={column.min}
                                max={column.max}
                                defaultWidth={column.width}
                                onChange={(value) => setWidth(column.key, value)}
                                isLast={index === columns.length - 1}
                              />
                            </th>
                          ))}
                          <FillerHeaderCell />
                          <th scope="col" className="col-actions">
                            <span className="sr-only">操作</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.map((order) => {
                          const selected = order.orderNumber === selectedOrderNumber;
                          return (
                            <tr
                              key={order.orderNumber}
                              className={selected ? "is-active" : undefined}
                            >
                              <td>
                                <span className="import-cell-text mono" title={order.orderNumber}>
                                  {order.orderNumber}
                                </span>
                              </td>
                              <td>
                                <span
                                  className="import-cell-text"
                                  title={`${formatOrderDate(order.orderDate)}（NameSilo 返回时间，未做时区换算）`}
                                >
                                  {formatOrderDate(order.orderDate)}
                                </span>
                              </td>
                              <td>
                                <span
                                  className="import-cell-text"
                                  title={order.method || undefined}
                                >
                                  {order.method || "—"}
                                </span>
                              </td>
                              <td>
                                <span
                                  className="import-cell-text mono"
                                  title={formatUsdAmount(order.total)}
                                >
                                  {formatUsdAmount(order.total)}
                                </span>
                              </td>
                              <FillerBodyCell />
                              <td className="col-actions">
                                <button
                                  className="btn btn-secondary btn-sm"
                                  type="button"
                                  aria-label={`查看订单 ${order.orderNumber} 明细`}
                                  onClick={() => setSelectedOrderNumber(order.orderNumber)}
                                >
                                  查看
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </section>
                </div>
              )}
            </section>

            <aside
              ref={detailRef}
              className="billing-detail"
              aria-label="订单明细"
              aria-busy={Boolean(selectedOrderNumber) && detailQuery.isFetching}
            >
              {!selectedOrderNumber ? (
                <div className="billing-detail-placeholder">
                  <Icon name="info" size={16} />
                  <span>选择一笔订单查看明细</span>
                </div>
              ) : detailQuery.isPending ? (
                <div className="billing-state" role="status">
                  <Icon name="loader" size={16} className="spin" /> 正在加载订单明细…
                </div>
              ) : detailQuery.isError && !detailQuery.data ? (
                <div className="billing-detail-error" role="alert">
                  <strong>订单明细加载失败</strong>
                  <p>{namesiloBillingErrorMessage(detailQuery.error)}</p>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => void detailQuery.refetch()}
                    disabled={detailQuery.isFetching}
                  >
                    {detailQuery.isFetching ? (
                      <>
                        <Icon name="loader" size={13} className="spin" /> 重试中
                      </>
                    ) : (
                      "重试"
                    )}
                  </button>
                </div>
              ) : detailQuery.data ? (
                <div className="billing-detail-content">
                  <div className="billing-section-head">
                    <h3>订单明细</h3>
                    <span className="billing-section-note mono">
                      {detailQuery.data.orderNumber}
                    </span>
                  </div>
                  <dl className="billing-detail-summary">
                    <div>
                      <dt>下单时间</dt>
                      <dd>
                        <span title="NameSilo 返回时间，未做时区换算">
                          {formatOrderDate(detailQuery.data.orderDate)}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>支付方式</dt>
                      <dd>
                        <span
                          className="import-cell-text"
                          title={detailQuery.data.method || undefined}
                        >
                          {detailQuery.data.method || "—"}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>订单金额</dt>
                      <dd>{formatUsdAmount(detailQuery.data.total)}</dd>
                    </div>
                  </dl>
                  <h4 className="billing-items-title">行项目</h4>
                  {detailQuery.data.items.length === 0 ? (
                    <p className="billing-detail-empty">该订单没有明细行项目。</p>
                  ) : (
                    <ul className="billing-items">
                      {detailItemRows.map(({ key, item }) => (
                        <li className="billing-item" key={key}>
                          <div className="billing-item-head">
                            <strong
                              className="import-cell-text"
                              title={item.description || undefined}
                            >
                              {item.description || "—"}
                            </strong>
                            <span className="billing-item-amount">
                              {formatUsdAmount(item.subtotal)}
                            </span>
                          </div>
                          <div className="billing-item-meta">
                            <span>年限 {formatYearsQty(item.yearsQty)}</span>
                            <span>单价 {formatUsdAmount(item.price)}</span>
                            <span
                              className="kind-badge"
                              title={item.status ? `状态：${item.status}` : undefined}
                            >
                              {item.status || "—"}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </aside>
          </div>
        </>
      ) : (
        <div className="billing-state" role="status">
          <Icon name="loader" size={16} className="spin" /> 正在查询账户余额与订单…
        </div>
      )}
    </Dialog>
  );
}
