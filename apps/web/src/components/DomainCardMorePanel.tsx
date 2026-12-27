import type { DomainListItem } from "@domain-dashboard/shared";
import type { DomainCardField } from "../lib/domain-card-fields.js";
import { AccountStatusBadge } from "./AccountStatusBadge.js";
import { ProviderBadge } from "./ProviderBadge.js";
import { StatusBadge } from "./StatusBadge.js";
import { CardDetailPanel } from "./table/CardDetailPanel.js";

/** 域名简洁卡片的“更多字段与操作”面板，复用通用 CardDetailPanel。 */
export function DomainCardMorePanel({
  domain,
  fields,
  onClose,
  onOpen,
  onCopy,
}: {
  domain: DomainListItem;
  fields: readonly DomainCardField[];
  onClose: () => void;
  onOpen: () => void;
  onCopy: () => void;
}) {
  return (
    <CardDetailPanel
      title={`${domain.name} · 更多字段`}
      closeLabel="关闭更多字段"
      badges={
        <>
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
        </>
      }
      fields={fields.map((field) => ({
        key: field.key,
        label: field.label,
        className: field.className,
        title: field.title,
        content:
          field.kind === "provider" ? <ProviderBadge provider={domain.provider} /> : field.value,
      }))}
      actions={[
        {
          id: "copy",
          label: "复制域名",
          icon: "copy",
          variant: "secondary",
          closeOnSelect: false,
          onSelect: onCopy,
        },
        {
          id: "open",
          label: "查看详情",
          variant: "primary",
          onSelect: onOpen,
        },
      ]}
      onClose={onClose}
    />
  );
}
