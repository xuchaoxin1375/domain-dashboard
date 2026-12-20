import {
  type AccountSummary,
  LIST_PAGE_SIZE_OPTIONS,
  type ListPageSize,
  type OpenproviderInvoiceList,
  type OpenproviderPaymentList,
  type OpenproviderTransactionList,
} from "@domain-dashboard/shared";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useState } from "react";
import { getOpenproviderBilling } from "../api/client.js";
import {
  fetchOpenproviderBillingList,
  type OpenproviderBillingResource,
  openproviderBillingListQueryKey,
  openproviderBillingSummaryQueryKey,
  useOpenproviderBillingList,
  useOpenproviderBillingSummary,
  useSettings,
} from "../api/queries.js";
import { formatCurrencyAmount, formatCurrencyValue, formatDateTime } from "../lib/format.js";
import { Icon } from "../lib/icons.js";
import { parseListPageSize, resolveDefaultListPageSize } from "../lib/list-page-size.js";
import {
  formatOpenproviderDate,
  OPENPROVIDER_DATE_HINT,
  openproviderBillingErrorMessage,
  openproviderRecordKeys,
} from "../lib/openprovider-billing.js";
import { tableMinWidth } from "../lib/table-geometry.js";
import {
  type BaseColumnConfig,
  OPENPROVIDER_INVOICE_COLUMNS,
  OPENPROVIDER_PAYMENT_COLUMNS,
  OPENPROVIDER_TRANSACTION_COLUMNS,
} from "../lib/table-prefs.js";
import { useColumnWidths } from "../lib/use-column-widths.js";
import { Dialog } from "./Dialog.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { ColumnResizer } from "./table/ColumnResizer.js";
import { FillerBodyCell, FillerHeaderCell, ResizableColgroup } from "./table/TableParts.js";

const INVOICE_ACTIONS_WIDTH = 76;
const VIEW_DEFINITIONS: Array<{ resource: OpenproviderBillingResource; label: string }> = [
  { resource: "transactions", label: "交易记录" },
  { resource: "payments", label: "支付记录" },
  { resource: "invoices", label: "发票" },
];

interface ViewState {
  page: number;
  pageSize: ListPageSize | null;
}

type ViewStates = Record<OpenproviderBillingResource, ViewState>;

function initialViewStates(): ViewStates {
  return {
    transactions: { page: 1, pageSize: null },
    payments: { page: 1, pageSize: null },
    invoices: { page: 1, pageSize: null },
  };
}

function emptyStateLabel(resource: OpenproviderBillingResource): string {
  if (resource === "transactions") return "暂无交易记录";
  if (resource === "payments") return "暂无支付记录";
  return "暂无发票记录";
}

function listSectionLabel(resource: OpenproviderBillingResource): string {
  if (resource === "transactions") return "交易记录";
  if (resource === "payments") return "支付记录";
  return "发票";
}

function BillingTable<K extends string>({
  columns,
  widths,
  onResize,
  trailingWidth = 0,
  ariaLabel,
  caption,
  footer,
  children,
}: {
  columns: Array<BaseColumnConfig<K>>;
  widths: Record<K, number>;
  onResize: (key: K, value: number) => void;
  trailingWidth?: number;
  ariaLabel: string;
  caption: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="table-card billing-table-card">
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: horizontally scrollable table region must be keyboard reachable */}
      <section className="table-scroll" tabIndex={0} aria-label={ariaLabel}>
        <table
          className="data-table"
          style={{ minWidth: tableMinWidth(columns, widths, trailingWidth) }}
        >
          <caption className="sr-only">{caption}</caption>
          <ResizableColgroup columns={columns} widths={widths} trailingWidth={trailingWidth} />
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
                    onChange={(value) => onResize(column.key, value)}
                    isLast={index === columns.length - 1}
                  />
                </th>
              ))}
              <FillerHeaderCell />
              {trailingWidth > 0 ? (
                <th scope="col" className="col-actions">
                  <span className="sr-only">操作</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </section>
      {footer}
    </div>
  );
}

function TransactionsTable({
  data,
  widths,
  onResize,
  footer,
}: {
  data: OpenproviderTransactionList;
  widths: Record<(typeof OPENPROVIDER_TRANSACTION_COLUMNS)[number]["key"], number>;
  onResize: (key: (typeof OPENPROVIDER_TRANSACTION_COLUMNS)[number]["key"], value: number) => void;
  footer?: ReactNode;
}) {
  const rows = openproviderRecordKeys(data.items);
  return (
    <BillingTable
      columns={OPENPROVIDER_TRANSACTION_COLUMNS}
      widths={widths}
      onResize={onResize}
      ariaLabel="OpenProvider 交易记录列表，可横向滚动"
      caption="OpenProvider 交易记录列表"
      footer={footer}
    >
      {rows.map(({ key, item }) => (
        <tr key={key}>
          <td>
            <span
              className="import-cell-text"
              title={`${formatOpenproviderDate(item.creationDate)}（${OPENPROVIDER_DATE_HINT}）`}
            >
              {formatOpenproviderDate(item.creationDate)}
            </span>
          </td>
          <td>
            <span className="import-cell-text" title={item.action || undefined}>
              {item.action || "—"}
            </span>
          </td>
          <td>
            <span className="import-cell-text" title={item.objectType || undefined}>
              {item.objectType || "—"}
            </span>
          </td>
          <td>
            <span className="import-cell-text" title={item.subject || undefined}>
              {item.subject || "—"}
            </span>
          </td>
          <td>
            <span
              className="import-cell-text mono"
              title={item.quantity === null ? undefined : String(item.quantity)}
            >
              {item.quantity === null ? "—" : item.quantity.toLocaleString("zh-CN")}
            </span>
          </td>
          <td>
            <span
              className="import-cell-text mono"
              title={formatCurrencyAmount(item.total, item.currency)}
            >
              {formatCurrencyAmount(item.total, item.currency)}
            </span>
          </td>
          <FillerBodyCell />
        </tr>
      ))}
    </BillingTable>
  );
}

function PaymentsTable({
  data,
  widths,
  onResize,
  footer,
}: {
  data: OpenproviderPaymentList;
  widths: Record<(typeof OPENPROVIDER_PAYMENT_COLUMNS)[number]["key"], number>;
  onResize: (key: (typeof OPENPROVIDER_PAYMENT_COLUMNS)[number]["key"], value: number) => void;
  footer?: ReactNode;
}) {
  const rows = openproviderRecordKeys(data.items);
  return (
    <BillingTable
      columns={OPENPROVIDER_PAYMENT_COLUMNS}
      widths={widths}
      onResize={onResize}
      ariaLabel="OpenProvider 支付记录列表，可横向滚动"
      caption="OpenProvider 支付记录列表"
      footer={footer}
    >
      {rows.map(({ key, item }) => (
        <tr key={key}>
          <td>
            <span className="import-cell-text mono" title={String(item.id)}>
              {item.id}
            </span>
          </td>
          <td>
            <span
              className="import-cell-text"
              title={`${formatOpenproviderDate(item.creationDate)}（${OPENPROVIDER_DATE_HINT}）`}
            >
              {formatOpenproviderDate(item.creationDate)}
            </span>
          </td>
          <td>
            <span className="import-cell-text" title={item.method || undefined}>
              {item.method || "—"}
            </span>
          </td>
          <td>
            <span
              className="import-cell-text mono"
              title={formatCurrencyAmount(item.amount, item.currency)}
            >
              {formatCurrencyAmount(item.amount, item.currency)}
            </span>
          </td>
          <td>
            <span className="kind-badge" title={item.status || undefined}>
              {item.status || "—"}
            </span>
          </td>
          <FillerBodyCell />
        </tr>
      ))}
    </BillingTable>
  );
}

function InvoicesTable({
  data,
  widths,
  onResize,
  footer,
}: {
  data: OpenproviderInvoiceList;
  widths: Record<(typeof OPENPROVIDER_INVOICE_COLUMNS)[number]["key"], number>;
  onResize: (key: (typeof OPENPROVIDER_INVOICE_COLUMNS)[number]["key"], value: number) => void;
  footer?: ReactNode;
}) {
  const rows = openproviderRecordKeys(data.items);
  return (
    <BillingTable
      columns={OPENPROVIDER_INVOICE_COLUMNS}
      widths={widths}
      onResize={onResize}
      trailingWidth={INVOICE_ACTIONS_WIDTH}
      ariaLabel="OpenProvider 发票列表，可横向滚动"
      caption="OpenProvider 发票列表"
      footer={footer}
    >
      {rows.map(({ key, item }) => {
        const href = item.invoiceUrl ?? item.attachmentUrl;
        const invoiceLabel = item.invoiceNumber || String(item.id);
        return (
          <tr key={key}>
            <td>
              <span className="import-cell-text mono" title={invoiceLabel}>
                {item.invoiceNumber || "—"}
              </span>
            </td>
            <td>
              <span
                className="import-cell-text"
                title={`${formatOpenproviderDate(item.creationDate)}（${OPENPROVIDER_DATE_HINT}）`}
              >
                {formatOpenproviderDate(item.creationDate)}
              </span>
            </td>
            <td>
              <span
                className="import-cell-text mono"
                title={formatCurrencyAmount(item.amount, item.currency)}
              >
                {formatCurrencyAmount(item.amount, item.currency)}
              </span>
            </td>
            <FillerBodyCell />
            <td className="col-actions">
              {href ? (
                <a
                  className="btn btn-secondary btn-sm"
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`打开发票 ${invoiceLabel}`}
                >
                  查看
                </a>
              ) : (
                <span className="subtle">—</span>
              )}
            </td>
          </tr>
        );
      })}
    </BillingTable>
  );
}

export function OpenproviderBillingDialog({
  account,
  onClose,
}: {
  account: AccountSummary;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const settingsQuery = useSettings();
  const defaultListPageSize = resolveDefaultListPageSize(settingsQuery.data);
  const [activeResource, setActiveResource] = useState<OpenproviderBillingResource>("transactions");
  const [viewStates, setViewStates] = useState<ViewStates>(initialViewStates);
  const [totals, setTotals] = useState<Partial<Record<OpenproviderBillingResource, number>>>({});
  const [dataRevision, setDataRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const viewGroupName = useId();
  const transactionWidths = useColumnWidths(
    "openprovider-billing:transactions",
    OPENPROVIDER_TRANSACTION_COLUMNS,
  );
  const paymentWidths = useColumnWidths(
    "openprovider-billing:payments",
    OPENPROVIDER_PAYMENT_COLUMNS,
  );
  const invoiceWidths = useColumnWidths(
    "openprovider-billing:invoices",
    OPENPROVIDER_INVOICE_COLUMNS,
  );
  const currentView = viewStates[activeResource];
  const currentPageSize = currentView.pageSize ?? defaultListPageSize;
  const offset = (currentView.page - 1) * currentPageSize;
  const summaryQuery = useOpenproviderBillingSummary(account.id, dataRevision);
  const listQuery = useOpenproviderBillingList(
    account.id,
    activeResource,
    currentPageSize,
    offset,
    dataRevision,
    !settingsQuery.isPending,
  );
  const summary = summaryQuery.data;
  const listData = listQuery.data;
  const currentTotal = listData?.total ?? totals[activeResource] ?? 0;
  const totalPages = Math.max(1, Math.ceil(currentTotal / currentPageSize));
  const start = currentTotal === 0 ? 0 : (currentView.page - 1) * currentPageSize + 1;
  const end = Math.min(currentView.page * currentPageSize, currentTotal);
  const pageNumbers = Array.from({ length: Math.min(5, totalPages) }, (_, index) => {
    return Math.max(1, Math.min(totalPages - 4, currentView.page - 2)) + index;
  }).filter((candidate) => candidate <= totalPages);
  const busy = refreshing || listQuery.isFetching;

  useEffect(() => {
    return () => {
      queryClient.removeQueries({ queryKey: ["openprovider-billing", account.id] });
    };
  }, [account.id, queryClient]);

  useEffect(() => {
    queryClient.removeQueries({
      queryKey: ["openprovider-billing", account.id],
      predicate: (query) => {
        const key = query.queryKey;
        const revision = key[2] === "summary" ? key[3] : key[5];
        return revision !== dataRevision;
      },
    });
  }, [account.id, dataRevision, queryClient]);

  useEffect(() => {
    if (!listData) return;
    setTotals((current) =>
      current[listData.resource] === listData.total
        ? current
        : { ...current, [listData.resource]: listData.total },
    );
  }, [listData]);

  useEffect(() => {
    if (!listData) return;
    const maxPage = Math.max(1, Math.ceil(listData.total / currentPageSize));
    if (currentView.page > maxPage) {
      setViewStates((current) => ({
        ...current,
        [activeResource]: { ...current[activeResource], page: maxPage },
      }));
    }
  }, [listData, activeResource, currentView.page, currentPageSize]);

  function changePage(page: number) {
    if (busy || page < 1 || page > totalPages) return;
    setViewStates((current) => ({
      ...current,
      [activeResource]: { ...current[activeResource], page },
    }));
  }

  function changePageSize(value: string) {
    if (busy) return;
    const pageSize = parseListPageSize(value);
    if (!pageSize) return;
    setViewStates((current) => ({
      ...current,
      [activeResource]: { page: 1, pageSize },
    }));
  }

  async function refresh() {
    if (refreshing) return;
    setRefreshError(null);
    setRefreshing(true);
    const pageSize = currentPageSize;
    const nextRevision = dataRevision + 1;
    try {
      const [nextSummary, nextList] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: openproviderBillingSummaryQueryKey(account.id, nextRevision),
          queryFn: () => getOpenproviderBilling(account.id),
          staleTime: 0,
        }),
        queryClient.fetchQuery({
          queryKey: openproviderBillingListQueryKey(
            account.id,
            activeResource,
            pageSize,
            0,
            nextRevision,
          ),
          queryFn: () => fetchOpenproviderBillingList(account.id, activeResource, pageSize, 0),
          staleTime: 0,
        }),
      ]);
      queryClient.setQueryData(
        openproviderBillingSummaryQueryKey(account.id, nextRevision),
        nextSummary,
      );
      queryClient.setQueryData(
        openproviderBillingListQueryKey(account.id, activeResource, pageSize, 0, nextRevision),
        nextList,
      );
      setTotals({ [activeResource]: nextList.total });
      setViewStates((current) => ({
        ...current,
        [activeResource]: { page: 1, pageSize: current[activeResource].pageSize },
      }));
      setDataRevision(nextRevision);
    } catch (error) {
      setRefreshError(openproviderBillingErrorMessage(error));
    } finally {
      setRefreshing(false);
    }
  }

  function renderFooter() {
    if (currentTotal <= 0) return null;
    return (
      <div className="table-footer billing-table-footer">
        <span>
          第 {start}–{end} 条，共 {currentTotal.toLocaleString("zh-CN")} 条
        </span>
        <div className="billing-pagination-controls">
          <label className="page-size">
            每页
            <select
              className="select"
              value={currentPageSize}
              disabled={busy}
              onChange={(event) => changePageSize(event.target.value)}
            >
              {LIST_PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <nav className="pagination" aria-label="账单记录分页">
            <button
              className="page-btn"
              type="button"
              aria-label="上一页"
              disabled={busy || currentView.page <= 1}
              onClick={() => changePage(currentView.page - 1)}
            >
              <Icon name="chevronLeft" size={13} />
            </button>
            {pageNumbers.map((candidate) => (
              <button
                className="page-btn"
                type="button"
                key={candidate}
                aria-current={candidate === currentView.page ? "page" : undefined}
                disabled={busy}
                onClick={() => changePage(candidate)}
              >
                {candidate}
              </button>
            ))}
            <button
              className="page-btn"
              type="button"
              aria-label="下一页"
              disabled={busy || currentView.page >= totalPages}
              onClick={() => changePage(currentView.page + 1)}
            >
              <Icon name="chevronRight" size={13} />
            </button>
          </nav>
        </div>
      </div>
    );
  }

  function renderListRegion() {
    if (!listData && listQuery.isError) {
      return (
        <div className="alert alert-danger" role="alert">
          <Icon name="alertCircle" size={16} />
          <div>
            <strong>{listSectionLabel(activeResource)}加载失败</strong>
            <br />
            {openproviderBillingErrorMessage(listQuery.error)}
          </div>
          <button
            className="btn btn-secondary btn-sm alert-action"
            type="button"
            onClick={() => void listQuery.refetch()}
            disabled={listQuery.isFetching}
          >
            <Icon name="refresh" size={13} /> 重试
          </button>
        </div>
      );
    }
    if (!listData) {
      return (
        <div className="billing-state" role="status">
          <Icon name="loader" size={16} className="spin" /> 正在加载
          {listSectionLabel(activeResource)}…
        </div>
      );
    }
    if (listData.items.length === 0) {
      return (
        <div className="billing-empty" role="status">
          <Icon name="search" size={18} />
          <div>
            <strong>{emptyStateLabel(activeResource)}</strong>
            <span>该 OpenProvider 账号当前没有{listSectionLabel(activeResource)}。</span>
          </div>
        </div>
      );
    }
    if (listData.resource === "transactions") {
      return (
        <TransactionsTable
          data={listData}
          widths={transactionWidths.widths}
          onResize={transactionWidths.setWidth}
          footer={renderFooter()}
        />
      );
    }
    if (listData.resource === "payments") {
      return (
        <PaymentsTable
          data={listData}
          widths={paymentWidths.widths}
          onResize={paymentWidths.setWidth}
          footer={renderFooter()}
        />
      );
    }
    return (
      <InvoicesTable
        data={listData}
        widths={invoiceWidths.widths}
        onResize={invoiceWidths.setWidth}
        footer={renderFooter()}
      />
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="OpenProvider 账单"
      subtitle={`「${account.label}」 · 只读查询：不会充值、下单或修改域名。`}
      width={1000}
      className="billing-dialog"
    >
      <div className="billing-account-line">
        <ProviderBadge provider="openprovider" />
        <span
          className="billing-account-label import-cell-text"
          title={`${account.label}（${account.id}）`}
        >
          账号：{account.label}
        </span>
      </div>

      {!summary && summaryQuery.isPending ? (
        <div className="billing-state" role="status">
          <Icon name="loader" size={16} className="spin" /> 正在查询账户余额与记录…
        </div>
      ) : !summary && summaryQuery.isError ? (
        <div className="alert alert-danger" role="alert">
          <Icon name="alertCircle" size={16} />
          <div>
            <strong>账单加载失败</strong>
            <br />
            {openproviderBillingErrorMessage(summaryQuery.error)}
          </div>
          <button
            className="btn btn-secondary btn-sm alert-action"
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
          >
            {refreshing ? (
              <>
                <Icon name="loader" size={13} className="spin" /> 重试中
              </>
            ) : (
              <>
                <Icon name="refresh" size={13} /> 重试
              </>
            )}
          </button>
        </div>
      ) : summary ? (
        <>
          <section className="billing-summary" aria-label="账户余额">
            <div className="billing-summary-main">
              <span className="billing-label">账户余额</span>
              <strong className="billing-balance">
                {formatCurrencyValue(summary.balance, summary.currency)}{" "}
                <span className="billing-currency">{summary.currency}</span>
              </strong>
              <span className="billing-meta">
                预留余额 {formatCurrencyAmount(summary.reservedBalance, summary.currency)} ·
                查询时间 {formatDateTime(summary.fetchedAt)}
              </span>
            </div>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing || listQuery.isFetching}
            >
              {refreshing ? (
                <Icon name="loader" size={14} className="spin" />
              ) : (
                <Icon name="refresh" size={14} />
              )}
              {refreshing ? "刷新中…" : "刷新"}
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
                disabled={refreshing}
              >
                {refreshing ? "重试中…" : "重试"}
              </button>
            </div>
          ) : null}

          <fieldset className="segmented" aria-label="账单记录视图">
            <legend className="sr-only">账单记录视图</legend>
            {VIEW_DEFINITIONS.map((view) => {
              const count = totals[view.resource];
              return (
                <label key={view.resource}>
                  <input
                    type="radio"
                    name={viewGroupName}
                    value={view.resource}
                    checked={activeResource === view.resource}
                    disabled={refreshing}
                    onChange={() => setActiveResource(view.resource)}
                  />
                  {view.label}
                  {count !== undefined ? `（${count.toLocaleString("zh-CN")}）` : ""}
                </label>
              );
            })}
          </fieldset>

          <section className="billing-list" aria-label={`${listSectionLabel(activeResource)}列表`}>
            {renderListRegion()}
          </section>
        </>
      ) : (
        <div className="billing-state" role="status">
          <Icon name="loader" size={16} className="spin" /> 正在查询账户余额与记录…
        </div>
      )}
    </Dialog>
  );
}
