import type { AccountSummary, SyncRunItem } from "@domain-dashboard/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  type AccountCardField,
  type AccountCardFieldKey,
  accountCardMoreKeys,
  accountCardSummaryKeys,
  buildAccountCardFields,
  DETAILED_ACCOUNT_CARD_FIELD_KEYS,
} from "../lib/account-card-fields.js";
import type { CardDisplayMode } from "../lib/card-display-mode.js";
import { Icon } from "../lib/icons.js";
import { supportsNamesiloBilling } from "../lib/namesilo-billing.js";
import { supportsOpenproviderBilling } from "../lib/openprovider-billing.js";
import type { AccountColumnConfig } from "../lib/table-prefs.js";
import { AccountStatusCell } from "./AccountStatusCell.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { CardDetailPanel } from "./table/CardDetailPanel.js";

function AccountCardFieldValue({
  account,
  field,
}: {
  account: AccountSummary;
  field: AccountCardField;
}) {
  if (field.kind === "provider") return <ProviderBadge provider={account.provider} />;
  if (field.kind === "domainCount") {
    return (
      <Link
        className="domain-count-link"
        to={`/domains?accountId=${encodeURIComponent(account.id)}&bucket=all`}
        aria-label={`查看 ${account.label} 的全部 ${account.domainCount} 个域名`}
      >
        {account.domainCount}
        <Icon name="chevronRight" size={13} />
      </Link>
    );
  }
  return <>{field.value}</>;
}

function AccountCardFields({
  account,
  fields,
  className,
}: {
  account: AccountSummary;
  fields: readonly AccountCardField[];
  className: string;
}) {
  return (
    <dl className={`detail-pairs ${className}`}>
      {fields.map((field) => (
        <div key={field.key} style={{ display: "contents" }}>
          <dt>{field.label}</dt>
          <dd className={field.className} title={field.title}>
            <AccountCardFieldValue account={account} field={field} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function AccountCardActions({
  account,
  runItem,
  testing,
  syncBusy,
  pausePending,
  skipPending,
  itemPending,
  onSync,
  onTest,
  onBilling,
  onEdit,
  onRemove,
  onToggleSkip,
}: {
  account: AccountSummary;
  runItem: SyncRunItem | null;
  testing: boolean;
  syncBusy: boolean;
  pausePending: boolean;
  skipPending: boolean;
  itemPending: boolean;
  onSync: (account: AccountSummary) => void;
  onTest: (account: AccountSummary) => void;
  onBilling: (account: AccountSummary) => void;
  onEdit: (account: AccountSummary) => void;
  onRemove: (account: AccountSummary) => void;
  onToggleSkip: (account: AccountSummary, skip: boolean) => void;
}) {
  const authBlocked = account.lastErrorCode === "PROVIDER_AUTH";
  const skipChecked = account.syncPaused || authBlocked;
  const skipTitle = authBlocked
    ? "上次同步认证失败（401/403），已自动跳过全量刷新。取消勾选可清除阻断并在下次全量刷新重试。"
    : account.syncPaused
      ? "已手动跳过全量刷新。取消勾选恢复；单账号“同步”始终强制执行。"
      : "勾选后全量刷新跳过该账号；单账号“同步”仍会强制执行。";
  const billingSupported = supportsNamesiloBilling(account) || supportsOpenproviderBilling(account);

  return (
    <div className="data-card-actions">
      {account.kind === "live" ? (
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          disabled={syncBusy}
          title={runItem ? "同步任务进行中，请等待完成或先取消" : undefined}
          onClick={() => onSync(account)}
        >
          {runItem?.status === "running" ? (
            <>
              <Icon name="loader" size={13} className="spin" /> 同步中
            </>
          ) : runItem?.status === "queued" ? (
            "排队中"
          ) : (
            "同步"
          )}
        </button>
      ) : null}
      <button
        className="btn btn-secondary btn-sm"
        type="button"
        disabled={testing}
        onClick={() => onTest(account)}
      >
        {testing ? (
          <>
            <Icon name="loader" size={13} className="spin" /> 测试中
          </>
        ) : (
          "测试连接"
        )}
      </button>
      {billingSupported ? (
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          onClick={() => onBilling(account)}
        >
          账单
        </button>
      ) : null}
      <label className="sync-skip-toggle" title={skipTitle}>
        <input
          type="checkbox"
          checked={skipChecked}
          disabled={skipPending || syncBusy || pausePending}
          onChange={(event) => onToggleSkip(account, event.target.checked)}
          aria-label={`全量刷新跳过 ${account.label}`}
        />
        {authBlocked ? (
          <span className="sync-skip-flag">认证失败</span>
        ) : account.syncPaused ? (
          <span className="sync-skip-flag">手动</span>
        ) : (
          <span>跳过全量</span>
        )}
      </label>
      <button
        className="icon-btn icon-btn-sm"
        type="button"
        aria-label={`编辑 ${account.label}`}
        title="在账号配置中编辑"
        onClick={() => onEdit(account)}
      >
        <Icon name="pencil" size={15} />
      </button>
      <button
        className="icon-btn icon-btn-sm icon-btn-danger"
        type="button"
        disabled={itemPending}
        aria-label={`移除 ${account.label}`}
        title={itemPending ? "账号正在同步中，暂不可移除" : "移除账号（删除本地账号与域名缓存）"}
        onClick={() => onRemove(account)}
      >
        <Icon name="trash" size={15} />
      </button>
    </div>
  );
}

/**
 * 账号卡片视图：窄屏单列、宽屏响应式多列网格；简洁/详细两种显示密度。
 * 简洁卡片不内联展开，“更多字段与操作”打开共享 CardDetailPanel
 * （桌面 >800px 推开式右侧抽屉，≤800px 模态底部弹窗）。
 */
export function AccountCardList({
  items,
  selectedIds,
  visibleColumns,
  cardDisplayMode,
  runItemByAccount,
  testingAccountId,
  syncBusy,
  pausePending,
  skipPendingAccountIds,
  onToggleSelect,
  onSync,
  onTest,
  onEdit,
  onRemove,
  onBilling,
  onToggleSkip,
  onCopyId,
}: {
  items: readonly AccountSummary[];
  selectedIds: ReadonlySet<string>;
  visibleColumns: readonly AccountColumnConfig[];
  cardDisplayMode: CardDisplayMode;
  runItemByAccount: ReadonlyMap<string, SyncRunItem>;
  testingAccountId: string | null;
  syncBusy: boolean;
  pausePending: boolean;
  skipPendingAccountIds: ReadonlySet<string>;
  onToggleSelect: (accountId: string) => void;
  onSync: (account: AccountSummary) => void;
  onTest: (account: AccountSummary) => void;
  onEdit: (account: AccountSummary) => void;
  onRemove: (account: AccountSummary) => void;
  onBilling: (account: AccountSummary) => void;
  onToggleSkip: (account: AccountSummary, skip: boolean) => void;
  onCopyId: (account: AccountSummary) => void;
}) {
  const [moreAccountId, setMoreAccountId] = useState<string | null>(null);
  const detailed = cardDisplayMode === "detailed";
  const { summaryKeys, moreKeys } = useMemo(() => {
    const visibleKeys = new Set<string>(visibleColumns.map((column) => column.key));
    const optionalVisibleKeys = visibleColumns
      .filter((column) => !column.required)
      .map((column) => column.key as AccountCardFieldKey);
    return {
      summaryKeys: accountCardSummaryKeys((key) => visibleKeys.has(key)),
      moreKeys: accountCardMoreKeys(optionalVisibleKeys),
    };
  }, [visibleColumns]);
  const moreAccount = moreAccountId
    ? (items.find((account) => account.id === moreAccountId) ?? null)
    : null;
  const moreFields = moreAccount ? buildAccountCardFields(moreAccount, moreKeys) : [];
  const moreRunItem = moreAccount ? (runItemByAccount.get(moreAccount.id) ?? null) : null;
  const moreTesting = moreAccount !== null && testingAccountId === moreAccount.id;

  return (
    <>
      <div className="data-cards" data-display-mode={cardDisplayMode}>
        {items.map((account) => {
          const testing = testingAccountId === account.id;
          const runItem = runItemByAccount.get(account.id) ?? null;
          const itemPending = runItem?.status === "running" || runItem?.status === "queued";
          const summaryFields = buildAccountCardFields(account, summaryKeys);
          const detailFields = detailed
            ? buildAccountCardFields(account, DETAILED_ACCOUNT_CARD_FIELD_KEYS)
            : [];
          return (
            <article
              className={`data-card${selectedIds.has(account.id) ? " is-selected" : ""}`}
              data-display-mode={cardDisplayMode}
              data-account-id={account.id}
              key={account.id}
            >
              <div className="data-card-head">
                <input
                  className="row-check"
                  type="checkbox"
                  aria-label={`选择账号 ${account.label}`}
                  checked={selectedIds.has(account.id)}
                  onChange={() => onToggleSelect(account.id)}
                  style={{ marginTop: 3 }}
                />
                <div className="data-card-main">
                  <div className="data-card-title">
                    <span className="avatar" style={{ width: 28, height: 28, fontSize: 10 }}>
                      {account.label.slice(0, 1)}
                    </span>
                    <div className="account-name-copy">
                      <strong title={account.label}>{account.label}</strong>
                      <span title={account.id}>{account.id}</span>
                    </div>
                  </div>
                  <div className="data-card-badges">
                    <AccountStatusCell
                      account={account}
                      runItem={runItem}
                      testing={testing}
                      showScope
                    />
                    <span className={`kind-badge ${account.kind}`}>
                      {account.kind === "live" ? "真实" : "Mock"}
                    </span>
                  </div>
                  {detailed ? null : (
                    <AccountCardFields
                      account={account}
                      fields={summaryFields}
                      className="data-card-fields"
                    />
                  )}
                </div>
              </div>
              <AccountCardActions
                account={account}
                runItem={runItem}
                testing={testing}
                syncBusy={syncBusy}
                pausePending={pausePending}
                skipPending={skipPendingAccountIds.has(account.id)}
                itemPending={itemPending}
                onSync={onSync}
                onTest={onTest}
                onBilling={onBilling}
                onEdit={onEdit}
                onRemove={onRemove}
                onToggleSkip={onToggleSkip}
              />
              {detailed ? (
                <div className="data-card-details">
                  <AccountCardFields
                    account={account}
                    fields={detailFields}
                    className="data-card-detail-pairs"
                  />
                  <div className="data-card-detail-actions">
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onEdit(account)}
                    >
                      编辑账号配置
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={() => onCopyId(account)}
                    >
                      <Icon name="copy" size={13} /> 复制账号 ID
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="data-card-expand"
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={moreAccountId === account.id}
                  onClick={() => setMoreAccountId(account.id)}
                >
                  <span>更多字段与操作</span>
                  <Icon name="chevronRight" size={14} />
                </button>
              )}
            </article>
          );
        })}
      </div>
      {moreAccount ? (
        <CardDetailPanel
          title={`${moreAccount.label} · 更多字段`}
          closeLabel="关闭更多字段"
          badges={
            <>
              <AccountStatusCell
                account={moreAccount}
                runItem={moreRunItem}
                testing={moreTesting}
                showScope
              />
              <span className={`kind-badge ${moreAccount.kind}`}>
                {moreAccount.kind === "live" ? "真实账号" : "Mock 账号"}
              </span>
            </>
          }
          fields={moreFields.map((field) => ({
            key: field.key,
            label: field.label,
            className: field.className,
            title: field.title,
            content: <AccountCardFieldValue account={moreAccount} field={field} />,
          }))}
          actions={[
            {
              id: "copy-id",
              label: "复制账号 ID",
              icon: "copy",
              variant: "secondary",
              closeOnSelect: false,
              onSelect: () => onCopyId(moreAccount),
            },
            {
              id: "edit-account",
              label: "编辑账号配置",
              variant: "primary",
              onSelect: () => onEdit(moreAccount),
            },
          ]}
          onClose={() => setMoreAccountId(null)}
        />
      ) : null}
    </>
  );
}
