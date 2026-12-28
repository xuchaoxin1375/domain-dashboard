/**
 * Build the external website URL for a stored domain name.
 *
 * Uses the stored host (usually punycode) without stripping `www.` or
 * subdomains, and only accepts a bare multi-label hostname. The protocol is
 * always HTTPS so user-controlled values can never select another scheme.
 */
export function domainWebsiteUrl(name: string): string | null {
  const host = name.trim().replace(/\.$/, "");
  if (!host || host.length > 253) return null;
  if (/[\s/\\?#@:]/.test(host)) return null;
  if (host.startsWith(".") || host.endsWith(".") || host.includes("..")) return null;
  try {
    const url = new URL(`https://${host}/`);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (url.pathname !== "/" || url.search || url.hash) return null;
    const labels = url.hostname.split(".");
    if (labels.length < 2) return null;
    if (labels.some((label) => !label || label.startsWith("-") || label.endsWith("-"))) {
      return null;
    }
    if (labels.some((label) => label.length > 63)) return null;
    return url.href;
  } catch {
    return null;
  }
}
