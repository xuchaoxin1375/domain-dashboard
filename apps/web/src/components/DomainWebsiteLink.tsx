import type { ReactNode } from "react";
import { domainWebsiteUrl } from "../lib/domain-website.js";

/**
 * Shared external link for a domain website. Renders a native anchor in a new
 * tab (handled by Electron's window-open handler on desktop) and a disabled
 * button when the stored hostname is not a valid multi-label host.
 */
export function DomainWebsiteLink({
  domainName,
  className,
  children,
  ariaLabel = `打开网站 ${domainName}`,
  title,
}: {
  domainName: string;
  className?: string;
  children: ReactNode;
  ariaLabel?: string;
  title?: string;
}) {
  const href = domainWebsiteUrl(domainName);
  if (!href) {
    return (
      <button
        className={className}
        type="button"
        disabled
        aria-label={ariaLabel}
        title="域名格式无效，无法打开网站"
      >
        {children}
      </button>
    );
  }
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      title={title ?? `打开网站：${href}`}
    >
      {children}
    </a>
  );
}
