import type { ButtonHTMLAttributes } from "react";

export const DOMAIN_OPEN_HINT = "点击打开详情，编辑名称服务器";

/**
 * Domain name trigger shared by the table and card views. Interaction with the
 * floating action bubble is coordinated by the parent; this component keeps the
 * shared button markup and domain name typography stable across both views.
 */
export function DomainOpenButton({
  base,
  suffix,
  ...props
}: {
  base: string;
  suffix: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "type">) {
  return (
    <button className="domain-open" type="button" {...props}>
      <span className="domain-name">
        {base}
        <span className="domain-tld">{suffix}</span>
      </span>
    </button>
  );
}
