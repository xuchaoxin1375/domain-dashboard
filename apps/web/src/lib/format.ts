const DAY_MS = 24 * 60 * 60 * 1000;

export function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const value = Date.parse(iso);
  if (!Number.isFinite(value)) return null;
  return Math.ceil((value - Date.now()) / DAY_MS);
}

export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function expiryLabel(iso: string | null): string {
  const days = daysUntil(iso);
  if (!days) return formatDate(iso);
  if (days < 0) return `已过期 ${Math.abs(days)} 天`;
  if (days === 0) return "今天到期";
  if (days <= 30) return `${days} 天后到期`;
  return formatDate(iso);
}
