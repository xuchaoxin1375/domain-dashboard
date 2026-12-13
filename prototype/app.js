/* Domain Dashboard prototype
   Plain HTML/CSS/JS. The production implementation will use React + Fastify.
   Mock data and prototype-only state switches are intentionally local. */

/* ------------------------------------------------------------------ utils */

if ("scrollRestoration" in history) history.scrollRestoration = "manual";

const app = document.getElementById("app");
const toastRegion = document.getElementById("toast-region");

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });

const now = new Date();
const iso = (date) => new Date(date).toISOString();
const minutesAgo = (minutes) => iso(now.getTime() - minutes * 60_000);
const daysFromNow = (days) => iso(now.getTime() + days * 86_400_000);
const DAY = 86_400_000;

function formatDateShort(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function formatDateLong(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return `${formatDateLong(date)} ${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
}

function relativeTime(value) {
  if (!value) return "从未";
  const diff = now.getTime() - new Date(value).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.round(hours / 24);
  return `${days} 天前`;
}

function daysUntil(value) {
  if (!value) return null;
  return Math.ceil((new Date(value).getTime() - now.getTime()) / DAY);
}

function todayStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(
    d.getHours(),
  )}${pad(d.getMinutes())}`;
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/* ------------------------------------------------------------------ icons */

const ICONS = {
  dashboard:
    '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  network:
    '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  menu: '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronUp: '<path d="m18 15-6-6-6 6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  download:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
  sliders:
    '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  xCircle: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  alert:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  alertCircle:
    '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  refresh:
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  pencil:
    '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  fileDown:
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/>',
  panelClose:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/>',
  panelOpen:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m14 9 3 3-3 3"/>',
  logout:
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  database:
    '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
  activity:
    '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  rotate: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  server:
    '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
  columns:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  listFilter: '<path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/>',
};

function icon(name, size = 16) {
  const body = ICONS[name] ?? ICONS.info;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* ------------------------------------------------------------------ constants */

const PROVIDERS = {
  spaceship: {
    label: "Spaceship",
    short: "S",
    className: "provider-spaceship",
    available: true,
  },
  hostinger: {
    label: "Hostinger",
    short: "H",
    className: "provider-hostinger",
    available: true,
  },
  openprovider: {
    label: "OpenProvider",
    short: "O",
    className: "provider-openprovider",
    available: true,
  },
  westcn: {
    label: "西部数码",
    short: "西",
    className: "provider-westcn",
    available: false,
    reason: "需要正式代理资格；本轮未接入。",
  },
  truehost: {
    label: "Truehost",
    short: "T",
    className: "provider-truehost",
    available: false,
    reason: "需要 Reseller / WHMCS 资格；本轮未接入。",
  },
};

const PROVIDER_ORDER = ["spaceship", "hostinger", "openprovider", "westcn", "truehost"];

const STATUS_LABELS = {
  active: "正常",
  expiring: "即将到期",
  expired: "已过期",
  grace: "宽限期",
  redemption: "赎回期",
  pending_delete: "待删除",
  suspended: "停用",
  pending_verification: "待验证",
  transferring: "转移中",
  unknown: "未知",
};

const STATUS_ORDER = {
  active: 0,
  expiring: 1,
  grace: 2,
  redemption: 3,
  expired: 4,
  suspended: 5,
  pending_verification: 6,
  transferring: 7,
  pending_delete: 8,
  unknown: 9,
};

const EXPIRY_OPTIONS = [
  { value: "", label: "全部到期状态" },
  { value: "7d", label: "7 天内到期" },
  { value: "14d", label: "14 天内到期" },
  { value: "30d", label: "30 天内到期" },
  { value: "expired", label: "已过期" },
  { value: "grace", label: "宽限期" },
  { value: "redemption", label: "赎回期" },
];

const NAV = [
  {
    group: "监控",
    items: [
      { id: "dashboard", label: "概览", icon: "dashboard", path: "/" },
      { id: "domains", label: "域名", icon: "globe", path: "/domains" },
    ],
  },
  {
    group: "操作",
    items: [
      { id: "wizard", label: "名称服务器变更", icon: "network", path: "/nameservers/change" },
      { id: "accounts", label: "账号", icon: "users", path: "/accounts" },
    ],
  },
];

const TABLE_COLUMNS = [
  { key: "domain", label: "域名", width: 230, min: 160, max: 420, sortKey: "name", required: true },
  {
    key: "status",
    label: "状态",
    width: 108,
    min: 90,
    max: 160,
    sortKey: "status",
    required: true,
  },
  {
    key: "expiry",
    label: "到期",
    width: 116,
    min: 100,
    max: 180,
    sortKey: "expiresAt",
    required: true,
  },
  {
    key: "provider",
    label: "注册商",
    width: 112,
    min: 100,
    max: 180,
    sortKey: "provider",
    required: true,
  },
  { key: "account", label: "账号", width: 140, min: 110, max: 240 },
  { key: "nameservers", label: "名称服务器", width: 180, min: 140, max: 320 },
  { key: "autoRenew", label: "自动续费", width: 88, min: 76, max: 120 },
  { key: "locked", label: "锁定", width: 78, min: 70, max: 110 },
  { key: "privacy", label: "隐私", width: 78, min: 70, max: 110 },
];

const DEFAULT_OPTIONAL_ORDER = ["account", "nameservers", "autoRenew", "locked", "privacy"];
const DEFAULT_COLUMN_WIDTHS = Object.fromEntries(
  TABLE_COLUMNS.map((column) => [column.key, column.width]),
);
const TABLE_PREFS_KEY = "domain-dashboard.prototype.table-prefs.v1";

const NS_PRESETS = [
  { label: "EdgeHost DNS", hosts: ["ns1.edgehost.net", "ns2.edgehost.net"] },
  {
    label: "Northwind DNS",
    hosts: ["ns1.northwind-dns.com", "ns2.northwind-dns.com", "ns3.northwind-dns.com"],
  },
];

const DOMAIN_PREFIXES = [
  "atlas",
  "beacon",
  "blue",
  "cobalt",
  "coral",
  "delta",
  "ember",
  "falcon",
  "forest",
  "harbor",
  "iris",
  "juniper",
  "kite",
  "lumen",
  "maple",
  "nimbus",
  "nova",
  "onyx",
  "opal",
  "orbit",
  "pearl",
  "quartz",
  "raven",
  "solar",
  "terra",
  "vertex",
  "willow",
  "zenith",
  "amber",
  "cedar",
  "drift",
  "echo",
  "fable",
  "granite",
  "haven",
  "indigo",
  "jasper",
  "keystone",
  "linen",
  "meadow",
  "north",
  "oak",
  "pine",
  "quiet",
  "river",
  "summit",
  "tide",
  "umber",
  "valley",
  "wren",
  "yarrow",
  "zephyr",
  "arc",
  "bay",
  "crest",
  "dawn",
];

const DOMAIN_SUFFIXES = [
  "labs",
  "works",
  "studio",
  "media",
  "grid",
  "house",
  "cloud",
  "digital",
  "collective",
  "systems",
  "partners",
  "zone",
  "craft",
  "hub",
  "co",
  "group",
  "network",
  "design",
  "ventures",
  "foundry",
  "supply",
  "market",
  "signal",
  "field",
  "path",
  "stack",
  "point",
];

const TLDS = [
  ["com", 54],
  ["net", 15],
  ["org", 10],
  ["io", 8],
  ["dev", 6],
  ["xyz", 4],
  ["co", 3],
];

const OLD_NS = ["ns1.olddns.net", "ns2.olddns.net"];

/* ------------------------------------------------------------------ mock data */

let randomState = 0x2f6e2b1;
function random() {
  randomState = (randomState + 0x6d2b79f5) >>> 0;
  let t = randomState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}

function pick(list) {
  return list[Math.floor(random() * list.length)];
}

function weightedPick(entries) {
  const total = entries.reduce((sum, entry) => sum + entry[1], 0);
  let roll = random() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return entries[entries.length - 1][0];
}

function rawStatus(provider, statusNorm, lifecycle) {
  if (provider === "spaceship") {
    if (statusNorm === "suspended") return "suspended";
    if (lifecycle === "redemption") return "redemption";
    if (lifecycle?.startsWith("grace")) return lifecycle;
    return "registered";
  }
  if (provider === "hostinger") {
    if (statusNorm === "suspended") return "suspended";
    if (statusNorm === "grace") return "grace_period";
    if (statusNorm === "redemption") return "redemption_period";
    if (statusNorm === "expired") return "expired";
    return "active";
  }
  if (provider === "openprovider") {
    if (statusNorm === "suspended") return "clientHold";
    if (statusNorm === "redemption") return "restorable";
    if (statusNorm === "grace") return "quarantine";
    return "active";
  }
  return statusNorm;
}

const accounts = [
  {
    id: "acc-spaceship",
    provider: "spaceship",
    label: "个人主账号",
    mode: "read_write",
    status: "connected",
    lastCheckedAt: minutesAgo(6),
    createdAt: "2026-10-02T08:00:00.000Z",
  },
  {
    id: "acc-hostinger",
    provider: "hostinger",
    label: "建站项目",
    mode: "read_only",
    status: "connected",
    lastCheckedAt: minutesAgo(12),
    createdAt: "2026-10-08T08:00:00.000Z",
  },
  {
    id: "acc-openprovider",
    provider: "openprovider",
    label: "投资组合",
    mode: "read_write",
    status: "connected",
    lastCheckedAt: minutesAgo(3),
    createdAt: "2026-10-12T08:00:00.000Z",
  },
];

const accountWeights = [
  ["acc-spaceship", 42],
  ["acc-hostinger", 33],
  ["acc-openprovider", 25],
];

const usedNames = new Set();
const domains = [];

function makeName() {
  const prefix = pick(DOMAIN_PREFIXES);
  const suffix = pick(DOMAIN_SUFFIXES);
  const tld = weightedPick(TLDS);
  const base = `${prefix}-${suffix}`;
  let name = `${base}.${tld}`;
  let counter = 2;
  while (usedNames.has(name)) {
    name = `${base}-${counter}.${tld}`;
    counter += 1;
  }
  usedNames.add(name);
  return { name, tld };
}

function makeDomain(index, forcedAccount = null) {
  const accountId = forcedAccount?.id ?? weightedPick(accountWeights);
  const account = forcedAccount ?? accounts.find((item) => item.id === accountId);
  const { name, tld } = makeName();
  const roll = random();
  let statusNorm;
  let lifecycle = null;
  let expiresAt;

  if (roll < 0.055) {
    statusNorm = "expiring";
    expiresAt = daysFromNow(1 + Math.floor(random() * 30));
  } else if (roll < 0.075) {
    statusNorm = "expired";
    expiresAt = daysFromNow(-(1 + Math.floor(random() * 120)));
  } else if (roll < 0.083) {
    statusNorm = "grace";
    lifecycle = "grace1";
    expiresAt = daysFromNow(-(2 + Math.floor(random() * 38)));
  } else if (roll < 0.088) {
    statusNorm = "redemption";
    lifecycle = "redemption";
    expiresAt = daysFromNow(-(35 + Math.floor(random() * 60)));
  } else if (roll < 0.1) {
    statusNorm = "suspended";
    expiresAt = daysFromNow(10 + Math.floor(random() * 250));
  } else if (roll < 0.108) {
    statusNorm = "pending_verification";
    expiresAt = daysFromNow(10 + Math.floor(random() * 250));
  } else if (roll < 0.114) {
    statusNorm = "transferring";
    expiresAt = daysFromNow(30 + Math.floor(random() * 250));
  } else if (roll < 0.128) {
    statusNorm = "unknown";
    expiresAt = null;
  } else {
    statusNorm = "active";
    expiresAt = daysFromNow(31 + Math.floor(random() * 470));
  }

  const autoRenew = random() < 0.78;
  const locked = random() < 0.8;
  const privacy = random() < 0.62;
  const nsRoll = random();
  let nameservers;
  if (nsRoll < 0.18) nameservers = NS_PRESETS[0].hosts;
  else if (nsRoll < 0.34) nameservers = NS_PRESETS[1].hosts;
  else if (nsRoll < 0.9) nameservers = OLD_NS;
  else nameservers = [...OLD_NS, "ns3.olddns.net"];

  const statusRaw = rawStatus(account.provider, statusNorm, lifecycle);
  const lastSyncedAt = minutesAgo(2 + Math.floor(random() * 2880));
  const syncError = random() < 0.025 ? "上次同步失败：注册商限流，稍后自动重试。" : null;

  return {
    id: `dom-${String(index + 1).padStart(4, "0")}`,
    accountId: account.id,
    accountLabel: account.label,
    provider: account.provider,
    name,
    unicodeName: null,
    tld,
    statusRaw,
    statusNorm,
    lifecycle,
    expiresAt,
    renewalAt: autoRenew && expiresAt ? iso(new Date(expiresAt).getTime() - 90 * DAY) : null,
    autoRenew,
    locked,
    privacy,
    nameservers: nameservers.map((host) => ({ host, provider: "mock" })),
    lastSyncedAt,
    detailSyncedAt: random() < 0.86 ? lastSyncedAt : null,
    syncError,
    flags: { source: "mock", providerStatus: statusRaw },
    raw: { accountKey: account.id, status: statusNorm },
  };
}

for (let index = 0; index < 1000; index += 1) {
  domains.push(makeDomain(index));
}

/* ------------------------------------------------------------------ derived state */

function getAccount(accountId) {
  return accounts.find((account) => account.id === accountId) ?? null;
}

function effectiveMode(account) {
  if (!account) return "read_only";
  return state.dev.readOnlyAll ? "read_only" : account.mode;
}

function isSelectable(domain) {
  const account = getAccount(domain.accountId);
  return !!account && effectiveMode(account) === "read_write";
}

function accountDomainCount(accountId) {
  return domains.filter((domain) => domain.accountId === accountId).length;
}

function getStats() {
  const counts = Object.fromEntries(Object.keys(STATUS_LABELS).map((key) => [key, 0]));
  let autoRenewOff = 0;
  let lockOff = 0;
  let privacyOff = 0;
  const byProvider = new Map();
  const byAccount = new Map();
  const byTld = new Map();
  let latestSyncedAt = null;
  const buckets = {
    expired: 0,
    within7: 0,
    within14: 0,
    within30: 0,
    within90: 0,
    beyond90: 0,
    unknown: 0,
  };

  for (const domain of domains) {
    counts[domain.statusNorm] = (counts[domain.statusNorm] ?? 0) + 1;
    if (!domain.autoRenew) autoRenewOff += 1;
    if (!domain.locked) lockOff += 1;
    if (!domain.privacy) privacyOff += 1;
    byProvider.set(domain.provider, (byProvider.get(domain.provider) ?? 0) + 1);
    byAccount.set(domain.accountId, (byAccount.get(domain.accountId) ?? 0) + 1);
    byTld.set(domain.tld, (byTld.get(domain.tld) ?? 0) + 1);
    if (!latestSyncedAt || domain.lastSyncedAt > latestSyncedAt)
      latestSyncedAt = domain.lastSyncedAt;

    const days = daysUntil(domain.expiresAt);
    if (days === null) buckets.unknown += 1;
    else if (days < 0 || ["expired", "grace", "redemption"].includes(domain.statusNorm))
      buckets.expired += 1;
    else if (days <= 7) buckets.within7 += 1;
    else if (days <= 14) buckets.within14 += 1;
    else if (days <= 30) buckets.within30 += 1;
    else if (days <= 90) buckets.within90 += 1;
    else buckets.beyond90 += 1;
  }

  const expiringWithin = (limit) =>
    domains.filter((domain) => {
      if (domain.statusNorm !== "expiring") return false;
      const days = daysUntil(domain.expiresAt);
      return days !== null && days >= 0 && days <= limit;
    }).length;

  return {
    total: domains.length,
    active: counts.active ?? 0,
    expiring7: expiringWithin(7),
    expiring14: expiringWithin(14),
    expiring30: expiringWithin(30),
    expired: counts.expired ?? 0,
    grace: counts.grace ?? 0,
    redemption: counts.redemption ?? 0,
    suspended: counts.suspended ?? 0,
    pendingVerification: counts.pending_verification ?? 0,
    transferring: counts.transferring ?? 0,
    unknown: counts.unknown ?? 0,
    autoRenewOff,
    lockOff,
    privacyOff,
    byProvider: PROVIDER_ORDER.map((provider) => ({
      provider,
      count: byProvider.get(provider) ?? 0,
    })).filter((entry) => entry.count > 0),
    byAccount: accounts.map((account) => ({
      accountId: account.id,
      label: account.label,
      count: byAccount.get(account.id) ?? 0,
    })),
    byTld: [...byTld.entries()]
      .map(([tld, count]) => ({ tld, count }))
      .sort((a, b) => b.count - a.count),
    expiringBuckets: buckets,
    latestSyncedAt,
  };
}

function applyFilters(list, filters) {
  const query = filters.q.trim().toLowerCase();
  let result = list;

  if (query) {
    result = result.filter(
      (domain) =>
        domain.name.toLowerCase().includes(query) ||
        (domain.unicodeName ?? "").toLowerCase().includes(query),
    );
  }
  if (filters.provider) result = result.filter((domain) => domain.provider === filters.provider);
  if (filters.accountId) result = result.filter((domain) => domain.accountId === filters.accountId);
  if (filters.status) result = result.filter((domain) => domain.statusNorm === filters.status);
  if (filters.attention) {
    result = result.filter((domain) =>
      ["expired", "suspended", "pending_verification", "expiring", "grace", "redemption"].includes(
        domain.statusNorm,
      ),
    );
  }
  if (filters.expiry) {
    if (filters.expiry === "expired") {
      result = result.filter(
        (domain) => domain.statusNorm === "expired" || (daysUntil(domain.expiresAt) ?? 1) < 0,
      );
    } else if (filters.expiry === "grace" || filters.expiry === "redemption") {
      result = result.filter((domain) => domain.statusNorm === filters.expiry);
    } else {
      const limit = Number.parseInt(filters.expiry, 10);
      result = result.filter((domain) => {
        const days = daysUntil(domain.expiresAt);
        return domain.statusNorm === "expiring" && days !== null && days >= 0 && days <= limit;
      });
    }
  }

  const dir = filters.order === "desc" ? -1 : 1;
  const sorted = [...result].sort((a, b) => {
    let comparison = 0;
    if (filters.sort === "name") comparison = a.name.localeCompare(b.name);
    else if (filters.sort === "expiresAt") {
      const aTime = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.POSITIVE_INFINITY;
      const bTime = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.POSITIVE_INFINITY;
      comparison = aTime - bTime;
    } else if (filters.sort === "status") {
      comparison = (STATUS_ORDER[a.statusNorm] ?? 99) - (STATUS_ORDER[b.statusNorm] ?? 99);
    } else if (filters.sort === "provider") {
      comparison = a.provider.localeCompare(b.provider);
    } else if (filters.sort === "updatedAt") {
      comparison = a.lastSyncedAt.localeCompare(b.lastSyncedAt);
    }
    if (comparison === 0) comparison = a.name.localeCompare(b.name);
    return comparison * dir;
  });

  return sorted;
}

function filteredDomains() {
  return applyFilters(domains, state.domainFilters);
}

function attentionDomains() {
  const order = ["expired", "expiring", "suspended", "redemption", "grace", "pending_verification"];
  const groups = new Map(order.map((status) => [status, []]));
  for (const domain of domains) {
    const group = groups.get(domain.statusNorm);
    if (group) group.push(domain);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => (daysUntil(a.expiresAt) ?? 9999) - (daysUntil(b.expiresAt) ?? 9999));
  }
  const result = [];
  let round = 0;
  while (result.length < 6) {
    let added = false;
    for (const status of order) {
      const domain = groups.get(status)?.[round];
      if (domain) {
        result.push(domain);
        added = true;
        if (result.length === 6) break;
      }
    }
    if (!added) break;
    round += 1;
  }
  return result;
}

/* ------------------------------------------------------------------ state */

const state = {
  route: "dashboard",
  loggedIn: true,
  sidebarCollapsed: false,
  mobileNavOpen: false,
  devOpen: false,
  drawerDomainId: null,
  modal: null,
  lastFocusKey: null,
  domainFilters: {
    q: "",
    provider: "",
    accountId: "",
    status: "",
    expiry: "",
    attention: false,
    sort: "name",
    order: "asc",
    page: 1,
    pageSize: 25,
  },
  selectedDomainIds: new Set(),
  openCardId: null,
  isNarrow: window.matchMedia("(max-width: 800px)").matches,
  ui: {
    filterOpen: false,
    displayOpen: false,
    displayTab: "columns",
    filterDraft: { provider: "", accountId: "", status: "", expiry: "" },
    columns: {
      account: true,
      nameservers: true,
      autoRenew: true,
      locked: true,
      privacy: false,
    },
    optionalOrder: [...DEFAULT_OPTIONAL_ORDER],
    columnWidths: { ...DEFAULT_COLUMN_WIDTHS },
    density: "comfortable",
    headerLines: "handles",
  },
  wizard: {
    step: 1,
    selectedIds: new Set(),
    search: "",
    targets: [...NS_PRESETS[0].hosts],
    targetErrors: {},
    generalError: "",
    preview: null,
    confirm: false,
    operation: null,
    running: false,
    error: "",
    focusResult: false,
  },
  accounts: accounts,
  domains,
  testingAccountId: null,
  operations: [],
  toasts: [],
  login: {
    mode: "login",
    password: "",
    confirm: "",
    error: "",
  },
  dev: {
    dataMode: "default",
    partialFailure: false,
    readOnlyAll: false,
    accountTestError: false,
  },
};

/* ------------------------------------------------------------------ table prefs */

function clampColumnWidth(key, value) {
  const column = TABLE_COLUMNS.find((item) => item.key === key);
  if (!column) return value;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return column.width;
  return Math.min(column.max, Math.max(column.min, Math.round(numeric)));
}

function saveTablePrefs() {
  try {
    localStorage.setItem(
      TABLE_PREFS_KEY,
      JSON.stringify({
        columns: state.ui.columns,
        optionalOrder: state.ui.optionalOrder,
        columnWidths: state.ui.columnWidths,
        density: state.ui.density,
        headerLines: state.ui.headerLines,
      }),
    );
  } catch {
    /* localStorage may be unavailable */
  }
}

function loadTablePrefs() {
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(TABLE_PREFS_KEY) ?? "null");
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== "object") return;

  if (parsed.columns && typeof parsed.columns === "object") {
    for (const key of DEFAULT_OPTIONAL_ORDER) {
      if (typeof parsed.columns[key] === "boolean") state.ui.columns[key] = parsed.columns[key];
    }
  }

  if (Array.isArray(parsed.optionalOrder)) {
    const allowed = parsed.optionalOrder.filter(
      (key) => DEFAULT_OPTIONAL_ORDER.includes(key) && !state.ui.optionalOrder.includes(key),
    );
    const next = [
      ...state.ui.optionalOrder.filter((key) => parsed.optionalOrder.includes(key)),
      ...allowed,
      ...DEFAULT_OPTIONAL_ORDER.filter((key) => !parsed.optionalOrder.includes(key)),
    ];
    state.ui.optionalOrder = next;
  }

  if (parsed.columnWidths && typeof parsed.columnWidths === "object") {
    for (const column of TABLE_COLUMNS) {
      if (Object.hasOwn(parsed.columnWidths, column.key)) {
        state.ui.columnWidths[column.key] = clampColumnWidth(
          column.key,
          parsed.columnWidths[column.key],
        );
      }
    }
  }

  if (parsed.density === "compact") state.ui.density = "compact";
  if (parsed.headerLines === "full") state.ui.headerLines = "full";
}

function resetTablePrefs() {
  state.ui.columns = {
    account: true,
    nameservers: true,
    autoRenew: true,
    locked: true,
    privacy: false,
  };
  state.ui.optionalOrder = [...DEFAULT_OPTIONAL_ORDER];
  state.ui.columnWidths = { ...DEFAULT_COLUMN_WIDTHS };
  state.ui.density = "comfortable";
  state.ui.headerLines = "handles";
  saveTablePrefs();
}

loadTablePrefs();

/* ------------------------------------------------------------------ hash routing */

function parseHash() {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  return { path: path || "/", params: new URLSearchParams(query) };
}

function applyHash() {
  const { path, params } = parseHash();
  if (!state.loggedIn && path !== "/login") {
    state.route = "login";
    return;
  }
  if (path === "/" || path === "") {
    state.route = "dashboard";
    state.drawerDomainId = null;
  } else if (path === "/domains") {
    state.route = "domains";
    state.drawerDomainId = params.get("domain");
  } else if (path === "/accounts") {
    state.route = "accounts";
    state.drawerDomainId = null;
  } else if (path === "/nameservers/change") {
    state.route = "wizard";
    state.drawerDomainId = null;
  } else if (path === "/login") {
    state.route = "login";
    state.drawerDomainId = null;
  } else {
    state.route = "dashboard";
    state.drawerDomainId = null;
  }
}

function navigate(path, { resetWizard = false } = {}) {
  state.modal = null;
  state.ui.filterOpen = false;
  state.ui.displayOpen = false;
  state.mobileNavOpen = false;
  document.body.classList.remove("mobile-nav-open");
  if (path === "/nameservers/change" && resetWizard && !state.wizard.running) resetWizardState();
  if (`#${path}` === window.location.hash) {
    applyHash();
    render();
    return;
  }
  window.location.hash = path;
}

function openDrawer(domainId) {
  state.drawerDomainId = domainId;
  state.lastFocusKey = `domain-open-${domainId}`;
  const { path } = parseHash();
  if (path === "/domains") {
    history.replaceState(null, "", `#/domains?domain=${encodeURIComponent(domainId)}`);
  }
  render();
}

function closeDrawer() {
  state.drawerDomainId = null;
  history.replaceState(null, "", "#/domains");
  render();
}

/* ------------------------------------------------------------------ toasts */

function showToast(kind, title, message = "") {
  const id = `toast-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  state.toasts.push({ id, kind, title, message });
  renderToasts();
  setTimeout(() => {
    state.toasts = state.toasts.filter((toast) => toast.id !== id);
    renderToasts();
  }, 5200);
}

function renderToasts() {
  toastRegion.innerHTML = state.toasts
    .map(
      (toast) => `
      <div class="toast ${toast.kind}" role="status">
        ${icon(toast.kind === "ok" ? "checkCircle" : toast.kind === "bad" ? "xCircle" : "info", 16)}
        <div><strong>${esc(toast.title)}</strong>${toast.message ? `<div class="muted">${esc(toast.message)}</div>` : ""}</div>
        <button class="toast-close" type="button" aria-label="关闭提示" data-action="dismiss-toast" data-id="${toast.id}">${icon("x", 14)}</button>
      </div>`,
    )
    .join("");
}

/* ------------------------------------------------------------------ focus */

function captureFocus() {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return null;
  const key = active.dataset.focusKey || active.id;
  if (!key) return null;
  const selection =
    active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
      ? { start: active.selectionStart, end: active.selectionEnd }
      : null;
  return { key, selection };
}

function restoreFocus(captured) {
  if (!captured) return;
  const target =
    document.querySelector(`[data-focus-key="${CSS.escape(captured.key)}"]`) ||
    document.getElementById(captured.key);
  if (!(target instanceof HTMLElement)) return;
  target.focus({ preventScroll: true });
  if (
    captured.selection &&
    (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
  ) {
    try {
      target.setSelectionRange(captured.selection.start, captured.selection.end);
    } catch {
      /* selection not supported for this input type */
    }
  }
}

/* ------------------------------------------------------------------ render */

let lastRenderKey = "";

function render() {
  const captured = captureFocus();
  const previousScroll = window.scrollY;
  const renderKey = `${state.route}:${state.wizard.step}:${state.domainFilters.page}:${state.domainFilters.sort}:${state.domainFilters.order}`;
  const viewChanged = renderKey !== lastRenderKey;
  lastRenderKey = renderKey;
  if (state.route === "login" || !state.loggedIn) {
    app.innerHTML = renderLogin();
  } else {
    app.innerHTML = renderShell(renderPage());
  }
  syncDialogs();
  syncCheckboxes();
  restoreFocus(captured);
  if (viewChanged) {
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "auto" });
      setTimeout(() => window.scrollTo({ top: 0, behavior: "auto" }), 0);
    });
  } else {
    window.scrollTo({ top: previousScroll, behavior: "auto" });
  }
  if (state.wizard.focusResult) {
    state.wizard.focusResult = false;
    requestAnimationFrame(() => {
      document.querySelector('[data-focus-key="wizard-result"]')?.focus?.();
    });
  }
}

function renderShell(content) {
  return `
    <div class="app-shell">
      ${renderTopbar()}
      ${renderSidebar()}
      <div class="mobile-overlay" data-action="close-mobile-nav"></div>
      <main class="main" id="main">
        <div class="main-inner">${content}</div>
      </main>
      ${renderDevPanel()}
      ${renderDrawer()}
      ${renderModal()}
    </div>
  `;
}

function renderTopbar() {
  const routeLabel =
    state.route === "dashboard"
      ? "概览"
      : state.route === "domains"
        ? "域名"
        : state.route === "accounts"
          ? "账号"
          : state.route === "wizard"
            ? "名称服务器变更"
            : "";
  const domain = state.drawerDomainId
    ? domains.find((item) => item.id === state.drawerDomainId)
    : null;
  return `
    <header class="topbar">
      <div class="brand-slot">
        <button class="icon-btn mobile-menu" type="button" aria-label="打开导航" data-action="toggle-mobile-nav">${icon("menu", 18)}</button>
        <span class="brand-mark" aria-hidden="true">D</span>
        <div class="brand-copy">
          <div class="brand-name">Domain Dashboard</div>
          <span class="brand-sub">本地域名控制台</span>
        </div>
        <button class="icon-btn brand-toggle" type="button" aria-label="${state.sidebarCollapsed ? "展开侧栏" : "收起侧栏"}" title="${state.sidebarCollapsed ? "展开侧栏" : "收起侧栏"}" data-action="toggle-sidebar">
          ${icon(state.sidebarCollapsed ? "panelOpen" : "panelClose", 16)}
        </button>
      </div>
      <div class="topbar-main">
        <div class="breadcrumbs" aria-label="面包屑">
          <span>控制台</span>
          ${icon("chevronRight", 12)}
          ${
            domain
              ? `<span>域名</span>${icon("chevronRight", 12)}<strong class="mono">${esc(domain.name)}</strong>`
              : `<strong>${routeLabel}</strong>`
          }
        </div>
        <label class="global-search">
          <span class="sr-only">全局搜索域名</span>
          ${icon("search", 15)}
          <input type="search" placeholder="搜索域名…" value="${esc(state.domainFilters.q)}" data-field="global-search" autocomplete="off" />
          <span class="kbd">Ctrl K</span>
        </label>
        <div class="topbar-right">
          <span class="mock-pill"><i></i>Mock 数据</span>
          <span class="topbar-status">${icon("clock", 14)} 最后检查 ${relativeTime(getStats().latestSyncedAt)}</span>
          <button class="dev-top-button" type="button" data-action="toggle-dev" aria-expanded="${state.devOpen}">${icon("sliders", 12)} 原型</button>
          <button class="icon-btn" type="button" aria-label="本地实例状态" title="本地实例：127.0.0.1:8765" data-action="noop">${icon("help", 17)}</button>
          <details class="topbar-user">
            <summary class="icon-btn" aria-label="本地管理员菜单" title="本地管理员">
              <span class="avatar">LA</span>
            </summary>
            <div class="row-menu-panel">
              <div class="user-menu-head">
                <strong>本地管理员</strong>
                <span>单用户 · 127.0.0.1</span>
              </div>
              <button type="button" data-action="logout">${icon("logout", 15)} 退出登录</button>
            </div>
          </details>
        </div>
      </div>
    </header>
  `;
}

function renderSidebar() {
  return `
    <aside class="sidebar" aria-label="主导航">
      <div class="sidebar-inner">
        <div class="mobile-drawer-head">
          <span>导航</span>
          <button class="icon-btn" type="button" aria-label="关闭导航" data-action="close-mobile-nav">${icon("x", 18)}</button>
        </div>
        <div class="local-card">
          <strong><span class="status-dot" style="background:var(--c-success)"></span>本地实例</strong>
          <code>127.0.0.1:8765</code>
          所有数据保存在本机 SQLite
        </div>
        <nav class="nav-scroll" aria-label="控制台导航">
          ${NAV.map(
            (group) => `
            <div class="nav-group">
              <div class="nav-group-label">${group.group}</div>
              ${group.items
                .map((item) => {
                  const active =
                    item.id === state.route ||
                    (item.id === "domains" && state.drawerDomainId) ||
                    (item.id === "wizard" && state.route === "wizard");
                  const badge =
                    item.id === "domains"
                      ? `<span class="nav-badge">${domains.length.toLocaleString("zh-CN")}</span>`
                      : item.id === "accounts"
                        ? `<span class="nav-badge">${accounts.length}</span>`
                        : "";
                  return `
                    <button class="nav-item ${active ? "active" : ""}" type="button" data-action="nav" data-route="${item.path}" ${item.id === "wizard" ? 'data-reset-wizard="true"' : ""} title="${esc(item.label)}">
                      <span class="nav-icon">${icon(item.icon, 18)}</span>
                      <span class="nav-label">${esc(item.label)}</span>
                      ${badge}
                    </button>`;
                })
                .join("")}
            </div>`,
          ).join("")}
        </nav>
        <div class="sidebar-footer">
          <div class="sidebar-footer-row">
            <button class="sidebar-user" type="button" data-action="noop" title="本地管理员">
              <span class="avatar">LA</span>
              <span class="sidebar-user-copy"><strong>本地管理员</strong><span>只读保护由账号控制</span></span>
            </button>
            <button class="icon-btn sidebar-footer-toggle" type="button" aria-label="${state.sidebarCollapsed ? "展开侧栏" : "收起侧栏"}" title="${state.sidebarCollapsed ? "展开侧栏" : "收起侧栏"}" data-action="toggle-sidebar">${icon(state.sidebarCollapsed ? "panelOpen" : "panelClose", 16)}</button>
          </div>
        </div>
      </div>
    </aside>
  `;
}

function renderPage() {
  if (state.route === "domains") return renderDomainsPage();
  if (state.route === "accounts") return renderAccountsPage();
  if (state.route === "wizard") return renderWizardPage();
  return renderDashboardPage();
}

/* ------------------------------------------------------------------ shared render helpers */

function statusBadge(status) {
  return `<span class="status status-${status}"><span class="status-dot"></span>${STATUS_LABELS[status] ?? status}</span>`;
}

function providerBadge(providerId) {
  const provider = PROVIDERS[providerId] ?? PROVIDERS.spaceship;
  return `<span class="provider-badge ${provider.className}"><span class="provider-mark">${esc(provider.short)}</span>${esc(provider.label)}</span>`;
}

function modeBadge(mode) {
  return mode === "read_write"
    ? `<span class="mode-badge write">${icon("key", 12)} 可写</span>`
    : `<span class="mode-badge">${icon("lock", 12)} 只读</span>`;
}

function connectionBadge(account) {
  if (account.status === "connected") {
    return `<span class="connection ok"><span class="status-dot"></span>正常</span>`;
  }
  if (account.status === "error") {
    return `<span class="connection bad"><span class="status-dot"></span>需要处理</span>`;
  }
  return `<span class="connection unknown"><span class="status-dot"></span>未检查</span>`;
}

function expiryCell(domain) {
  const days = daysUntil(domain.expiresAt);
  const cls = days === null ? "" : days < 0 ? "urgent" : days <= 14 ? "soon" : "";
  const relative =
    days === null
      ? "无到期数据"
      : days < 0
        ? `已过期 ${Math.abs(days)} 天`
        : days === 0
          ? "今天到期"
          : `${days} 天后`;
  return `<span class="expiry-cell ${cls}">${formatDateShort(domain.expiresAt)}<span class="expiry-relative">${relative}</span></span>`;
}

function boolCell(value, onLabel, offLabel) {
  return `<span class="bool-cell ${value ? "" : "off"}">${value ? onLabel : offLabel}</span>`;
}

function splitDomain(domain) {
  const suffix = `.${domain.tld}`;
  const base = domain.name.endsWith(suffix) ? domain.name.slice(0, -suffix.length) : domain.name;
  return { base, suffix };
}

function sortButton(label, sortKey, currentSort, currentOrder) {
  const active = currentSort === sortKey;
  const nextOrder = active ? (currentOrder === "asc" ? "desc" : "asc") : "asc";
  const ariaSort = active ? (currentOrder === "asc" ? "ascending" : "descending") : "none";
  return `
    <th scope="col" aria-sort="${ariaSort}">
      <button class="th-sort" type="button" data-action="sort" data-sort="${sortKey}" aria-label="按${esc(label)}${nextOrder === "asc" ? "升序" : "降序"}排序">
        <span>${esc(label)}</span>
        <span class="sort-icon ${active ? "active" : ""}">${icon(active ? (currentOrder === "asc" ? "chevronUp" : "chevronDown") : "chevronDown", 13)}</span>
      </button>
    </th>`;
}

function plainTh(label, width, className = "") {
  return `<th scope="col" class="${className}" style="${width ? `width:${width}px` : ""}">${esc(label)}</th>`;
}

function pageHeader(title, description, actions = "", meta = "") {
  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">${esc(title)}</h1>
        <p class="page-desc">${description}</p>
        ${meta ? `<div class="meta-line" style="margin-top:8px">${meta}</div>` : ""}
      </div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ""}
    </div>
  `;
}

/* ------------------------------------------------------------------ dashboard */

function renderDashboardPage() {
  const stats = getStats();
  if (state.dev.dataMode === "loading") return renderDashboardLoading();
  if (state.dev.dataMode === "empty") {
    return `
      ${pageHeader("概览", "本地 SQLite 中的域名资产与委派状态。")}
      <div class="empty-state">
        <span class="empty-icon">${icon("users", 22)}</span>
        <h3>还没有账号</h3>
        <p>先添加一个 Mock 账号，概览才会有可统计的域名与账号健康数据。</p>
        <button class="btn btn-primary" type="button" data-action="open-account" data-mode="create">${icon("plus", 15)} 添加账号</button>
      </div>
    `;
  }
  if (state.dev.dataMode === "error") {
    return `
      ${pageHeader("概览", "本地 SQLite 中的域名资产与委派状态。")}
      <div class="error-state">
        <span class="error-icon">${icon("alertCircle", 20)}</span>
        <h3>概览加载失败</h3>
        <p>本地数据库暂时不可读。检查服务进程后重试；不会影响已保存的数据。</p>
        <button class="btn btn-primary" type="button" data-action="dev-data" data-value="default">${icon("refresh", 15)} 重试</button>
      </div>
    `;
  }

  const attention = attentionDomains();
  const riskCount = stats.expiring7 + stats.suspended + stats.pendingVerification;
  const accountsWithCounts = accounts.map((account) => ({
    ...account,
    domainCount: accountDomainCount(account.id),
  }));
  const maxProvider = Math.max(...stats.byProvider.map((entry) => entry.count), 1);

  return `
    ${pageHeader(
      "概览",
      "本地 SQLite 中的域名资产、生命周期状态与名称服务器配置。",
      `<button class="btn btn-secondary" type="button" data-action="refresh-local">${icon("refresh", 15)} 刷新本地数据</button>`,
      `<span class="mock-pill"><i></i>Mock 数据</span><span>最后检查 ${relativeTime(stats.latestSyncedAt)}</span><span>${accounts.length} 个账号</span>`,
    )}

    ${
      riskCount > 0
        ? `<div class="alert alert-warning dashboard-risk">${icon("alert", 17)}
            <div><strong>${stats.expiring7} 个域名将在 7 天内到期</strong>，${stats.suspended + stats.pendingVerification} 个域名处于停用或待验证状态。先处理高风险项，再执行批量变更。</div>
            <div class="alert-action"><button class="btn-link" type="button" data-action="quick-filter" data-filter="attention">查看需要关注</button></div>
          </div>`
        : ""
    }

    <div class="stat-grid">
      ${statTile("全部域名", stats.total, "来自 3 个 Mock 账号", "all", "")}
      ${statTile("30 天内到期", stats.expiring30, `${stats.expiring7} 个在 7 天内`, "expiring", stats.expiring7 > 0 ? "warn" : "")}
      ${statTile("已过期", stats.expired, `${stats.grace + stats.redemption} 个在宽限/赎回期`, "expired", stats.expired > 0 ? "danger" : "")}
      ${statTile("未知状态", stats.unknown, "缺少注册商状态字段", "unknown", "")}
    </div>

    <div class="dashboard-grid">
      <section class="card">
        <div class="card-header">
          <div><h2 class="card-title">需要关注</h2><p class="card-subtitle">按风险优先级排序，点击行查看域名详情</p></div>
          <button class="btn-link" type="button" data-action="quick-filter" data-filter="attention">查看全部</button>
        </div>
        <div class="attention-list" style="margin-top:8px">
          ${
            attention.length === 0
              ? `<div class="card-body muted">当前没有需要处理的域名。</div>`
              : attention
                  .map(
                    (domain) => `
                      <button class="attention-row" type="button" data-action="open-drawer" data-id="${domain.id}">
                        <span class="attention-domain">${esc(domain.name)}</span>
                        <span>${statusBadge(domain.statusNorm)}</span>
                        <span class="attention-expiry">${expiryCell(domain)}</span>
                        <span class="attention-account">${esc(domain.accountLabel)}</span>
                      </button>`,
                  )
                  .join("")
          }
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div><h2 class="card-title">账号健康</h2><p class="card-subtitle">连接状态与写权限</p></div>
          <button class="btn-link" type="button" data-action="nav" data-route="/accounts">管理账号</button>
        </div>
        <div class="account-health" style="margin-top:8px">
          ${accountsWithCounts
            .map(
              (account) => `
                <div class="account-health-row">
                  <div class="account-health-copy">
                    <strong>${esc(account.label)}</strong>
                    <span>${providerBadge(account.provider)} · ${connectionBadge(account)} · ${modeBadge(account.mode)} · ${relativeTime(account.lastCheckedAt)}</span>
                  </div>
                  <span class="account-health-count">${account.domainCount}</span>
                </div>`,
            )
            .join("")}
        </div>
      </section>
    </div>

    <div class="distribution-grid" style="margin-top:16px">
      <section class="card">
        <div class="card-header">
          <div><h2 class="card-title">到期分布</h2><p class="card-subtitle">按到期时间分组，未知不并入正常</p></div>
          <button class="btn-link" type="button" data-action="quick-filter" data-filter="expiring">查看即将到期</button>
        </div>
        <div class="card-body">
          ${renderDistributionBar(stats.expiringBuckets)}
          <div class="distribution-legend">
            ${legend("已过期", stats.expiringBuckets.expired, "var(--c-danger)")}
            ${legend("7 天内", stats.expiringBuckets.within7, "var(--c-warning)")}
            ${legend("8–14 天", stats.expiringBuckets.within14, "#d19a2a")}
            ${legend("15–30 天", stats.expiringBuckets.within30, "#b58a3a")}
            ${legend("31–90 天", stats.expiringBuckets.within90, "#7c9a63")}
            ${legend("90 天以上", stats.expiringBuckets.beyond90, "var(--c-success)")}
            ${legend("未知", stats.expiringBuckets.unknown, "var(--c-text-3)")}
          </div>
        </div>
      </section>
      <section class="card">
        <div class="card-header">
          <div><h2 class="card-title">注册商分布</h2><p class="card-subtitle">按账号所属注册商统计</p></div>
        </div>
        <div class="card-body provider-list">
          ${stats.byProvider
            .map(
              (entry) => `
                <div class="provider-row">
                  ${providerBadge(entry.provider)}
                  <div class="provider-meter"><span style="width:${Math.round((entry.count / maxProvider) * 100)}%"></span></div>
                  <strong>${entry.count}</strong>
                </div>`,
            )
            .join("")}
        </div>
      </section>
    </div>
  `;
}

function statTile(label, value, hint, filter, tone) {
  return `
    <button class="stat" type="button" data-action="quick-filter" data-filter="${filter}">
      <span class="stat-label">${esc(label)}</span>
      <span class="stat-value">${value.toLocaleString("zh-CN")}</span>
      <span class="stat-hint ${tone}">${esc(hint)}</span>
    </button>
  `;
}

function legend(label, count, color) {
  return `<span class="legend-item"><span class="legend-swatch" style="background:${color}"></span>${esc(label)}<strong>${count}</strong></span>`;
}

function renderDistributionBar(buckets) {
  const total = Object.values(buckets).reduce((sum, value) => sum + value, 0) || 1;
  const parts = [
    ["expired", "var(--c-danger)"],
    ["within7", "var(--c-warning)"],
    ["within14", "#d19a2a"],
    ["within30", "#b58a3a"],
    ["within90", "#7c9a63"],
    ["beyond90", "var(--c-success)"],
    ["unknown", "var(--c-text-3)"],
  ];
  return `<div class="distribution-bar" role="img" aria-label="到期分布">${parts
    .map(
      ([key, color]) =>
        `<span style="width:${(buckets[key] / total) * 100}%;background:${color}" title="${key}: ${buckets[key]}"></span>`,
    )
    .join("")}</div>`;
}

function renderDashboardLoading() {
  return `
    ${pageHeader("概览", "本地 SQLite 中的域名资产与委派状态。")}
    <div class="stat-grid">
      ${[1, 2, 3, 4].map(() => `<div class="stat"><div class="skeleton" style="width:80px;height:12px"></div><div class="skeleton" style="width:110px;height:30px;margin-top:12px"></div><div class="skeleton" style="width:150px;height:10px;margin-top:10px"></div></div>`).join("")}
    </div>
    <div class="dashboard-grid">
      <div class="card"><div class="card-body"><div class="skeleton" style="height:220px"></div></div></div>
      <div class="card"><div class="card-body"><div class="skeleton" style="height:220px"></div></div></div>
    </div>
  `;
}

/* ------------------------------------------------------------------ domains */

function renderDomainsPage() {
  if (state.dev.dataMode === "loading") return renderDomainsLoading();
  if (state.dev.dataMode === "error") {
    return `
      ${pageHeader("域名", "服务端分页与筛选；列表只读取本地缓存。")}
      <div class="error-state">
        <span class="error-icon">${icon("alertCircle", 20)}</span>
        <h3>域名列表加载失败</h3>
        <p>本地查询超时。筛选条件已保留，可以直接重试。</p>
        <button class="btn btn-primary" type="button" data-action="dev-data" data-value="default">${icon("refresh", 15)} 重试</button>
      </div>
    `;
  }
  if (state.dev.dataMode === "empty" || domains.length === 0) {
    return `
      ${pageHeader("域名", "服务端分页与筛选；列表只读取本地缓存。")}
      <div class="empty-state">
        <span class="empty-icon">${icon("globe", 22)}</span>
        <h3>还没有域名</h3>
        <p>先添加一个 Mock 账号。Mock 账号创建后会立即导入演示域名，不需要访问真实注册商。</p>
        <button class="btn btn-primary" type="button" data-action="open-account" data-mode="create">${icon("plus", 15)} 添加账号</button>
      </div>
    `;
  }

  const allFiltered = filteredDomains();
  const total = allFiltered.length;
  const page = Math.min(
    Math.max(1, state.domainFilters.page),
    Math.max(1, Math.ceil(total / state.domainFilters.pageSize)),
  );
  state.domainFilters.page = page;
  const pageSize = state.domainFilters.pageSize;
  const start = (page - 1) * pageSize;
  const pageItems = allFiltered.slice(start, start + pageSize);
  const selectedCount = state.selectedDomainIds.size;
  const hasFilters = Boolean(
    state.domainFilters.q ||
      state.domainFilters.provider ||
      state.domainFilters.status ||
      state.domainFilters.expiry ||
      state.domainFilters.accountId ||
      state.domainFilters.attention,
  );

  return `
    <div class="page ${selectedCount > 0 ? "page-with-bulk" : ""}">
      ${pageHeader(
        "域名",
        "服务端分页与筛选；列表只读取本地缓存，不触发注册商同步。",
        `<button class="btn btn-primary" type="button" data-action="start-wizard">${icon("network", 15)} 变更名称服务器</button>
         <button class="btn btn-secondary" type="button" data-action="open-export">${icon("fileDown", 15)} 导出 CSV</button>`,
        `<span class="mock-pill"><i></i>Mock 数据</span><span>${domains.length.toLocaleString("zh-CN")} 个域名 · ${accounts.length} 个账号</span>`,
      )}

      <div class="toolbar-card">
        <div class="toolbar">
          <label class="search-field">
            <span class="sr-only">搜索域名</span>
            ${icon("search", 15)}
            <input type="search" placeholder="搜索域名或 Unicode 名称" value="${esc(state.domainFilters.q)}" data-field="domain-search" data-focus-key="domain-search" autocomplete="off" />
            ${state.domainFilters.q ? `<button class="search-clear" type="button" aria-label="清除搜索" data-action="clear-search">${icon("x", 14)}</button>` : ""}
          </label>
          <button class="btn btn-secondary" type="button" data-action="toggle-filter" aria-expanded="${state.ui.filterOpen}">${icon("filter", 15)} 筛选</button>
          <button class="btn btn-secondary" type="button" data-action="toggle-display" aria-expanded="${state.ui.displayOpen}">${icon("columns", 15)} 显示选项</button>
          <select class="select mobile-sort" data-field="mobile-sort" aria-label="排序">
            ${[
              ["name:asc", "域名 A→Z"],
              ["name:desc", "域名 Z→A"],
              ["expiresAt:asc", "到期最近"],
              ["expiresAt:desc", "到期最远"],
              ["status:asc", "状态"],
              ["provider:asc", "注册商"],
            ]
              .map(
                ([value, label]) =>
                  `<option value="${value}" ${state.domainFilters.sort + ":" + state.domainFilters.order === value ? "selected" : ""}>${label}</option>`,
              )
              .join("")}
          </select>
          <button class="btn btn-secondary mobile-select-all" type="button" data-action="select-page-all">选择本页可变更</button>
          <div class="toolbar-spacer"></div>
          <span class="toolbar-count">共 ${total.toLocaleString("zh-CN")} 个域名</span>
        </div>
        ${renderFilterChips()}
        ${state.ui.filterOpen ? renderFilterPanel() : ""}
        ${state.ui.displayOpen ? renderDisplayPanel() : ""}
      </div>

      ${state.dev.readOnlyAll ? `<div class="alert alert-info" style="margin-bottom:12px">${icon("info", 16)}<div><strong>原型已强制所有账号只读。</strong>批量变更入口被阻断，取消该开关后可继续。</div></div>` : ""}

      ${total === 0 ? renderNoMatches(hasFilters) : renderDomainTable(pageItems, allFiltered, page, pageSize, total, start)}
      ${renderBulkBar(selectedCount)}
    </div>
  `;
}

function renderFilterChips() {
  const chips = [];
  const filters = state.domainFilters;
  if (filters.q) chips.push(["搜索", filters.q, "q"]);
  if (filters.provider)
    chips.push(["注册商", PROVIDERS[filters.provider]?.label ?? filters.provider, "provider"]);
  if (filters.accountId) {
    const account = getAccount(filters.accountId);
    chips.push(["账号", account?.label ?? filters.accountId, "accountId"]);
  }
  if (filters.attention) chips.push(["视图", "需要关注", "attention"]);
  if (filters.status)
    chips.push(["状态", STATUS_LABELS[filters.status] ?? filters.status, "status"]);
  if (filters.expiry) {
    const option = EXPIRY_OPTIONS.find((item) => item.value === filters.expiry);
    chips.push(["到期", option?.label ?? filters.expiry, "expiry"]);
  }
  if (chips.length === 0) return "";
  return `<div class="chips-row">${chips
    .map(
      ([label, value, key]) =>
        `<span class="chip">${esc(label)}：${esc(value)}<button type="button" aria-label="移除筛选 ${esc(label)}" data-action="remove-filter" data-key="${key}">${icon("x", 11)}</button></span>`,
    )
    .join(
      "",
    )}<button class="btn-link" type="button" data-action="clear-filters" style="margin-left:4px">清除全部</button></div>`;
}

function renderFilterPanel() {
  const draft = state.ui.filterDraft;
  return `
    <div class="filter-panel" role="dialog" aria-label="筛选域名">
      <div class="panel-title">筛选域名</div>
      <div class="filter-grid">
        <div class="field">
          <label for="filter-provider">注册商</label>
          <select id="filter-provider" data-field="filter-provider">
            <option value="">全部注册商</option>
            ${PROVIDER_ORDER.filter((provider) => PROVIDERS[provider].available)
              .map(
                (provider) =>
                  `<option value="${provider}" ${draft.provider === provider ? "selected" : ""}>${PROVIDERS[provider].label}</option>`,
              )
              .join("")}
          </select>
        </div>
        <div class="field">
          <label for="filter-account">账号</label>
          <select id="filter-account" data-field="filter-account">
            <option value="">全部账号</option>
            ${accounts.map((account) => `<option value="${account.id}" ${draft.accountId === account.id ? "selected" : ""}>${esc(account.label)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="filter-status">状态</label>
          <select id="filter-status" data-field="filter-status">
            <option value="">全部状态</option>
            ${Object.entries(STATUS_LABELS)
              .map(
                ([value, label]) =>
                  `<option value="${value}" ${draft.status === value ? "selected" : ""}>${label}</option>`,
              )
              .join("")}
          </select>
        </div>
        <div class="field">
          <label for="filter-expiry">到期窗口</label>
          <select id="filter-expiry" data-field="filter-expiry">
            ${EXPIRY_OPTIONS.map((option) => `<option value="${option.value}" ${draft.expiry === option.value ? "selected" : ""}>${option.label}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="panel-actions">
        <button class="btn btn-ghost" type="button" data-action="cancel-filter">取消</button>
        <button class="btn btn-primary" type="button" data-action="apply-filter">应用筛选</button>
      </div>
    </div>
  `;
}

function renderDisplayPanel() {
  const tab = state.ui.displayTab;
  const columns = state.ui.columns;
  const widthRows = TABLE_COLUMNS.map((column) => {
    const width = state.ui.columnWidths[column.key];
    return `
      <div class="width-row">
        <span class="width-name">${esc(column.label)}</span>
        <button class="icon-btn icon-btn-xs" type="button" aria-label="${esc(column.label)}列宽减 8 像素" data-action="width-step" data-col="${column.key}" data-delta="-8">${icon("minus", 13)}</button>
        <input class="width-input" type="number" min="${column.min}" max="${column.max}" step="8" value="${width}" data-field="width-${column.key}" data-focus-key="width-${column.key}" aria-label="${esc(column.label)}列宽像素" />
        <button class="icon-btn icon-btn-xs" type="button" aria-label="${esc(column.label)}列宽加 8 像素" data-action="width-step" data-col="${column.key}" data-delta="8">${icon("plus", 13)}</button>
      </div>`;
  }).join("");

  const orderRows = state.ui.optionalOrder
    .map((key, index) => {
      const column = columnConfig(key);
      return `
        <div class="order-row">
          <span class="order-name">${esc(column.label)}</span>
          <span class="order-actions">
            <button class="icon-btn icon-btn-xs" type="button" aria-label="上移${esc(column.label)}" data-action="order-move" data-col="${key}" data-direction="-1" data-focus-key="order-${key}-up" ${index === 0 ? "disabled" : ""}>${icon("chevronUp", 13)}</button>
            <button class="icon-btn icon-btn-xs" type="button" aria-label="下移${esc(column.label)}" data-action="order-move" data-col="${key}" data-direction="1" data-focus-key="order-${key}-down" ${index === state.ui.optionalOrder.length - 1 ? "disabled" : ""}>${icon("chevronDown", 13)}</button>
          </span>
        </div>`;
    })
    .join("");

  return `
    <div class="display-panel" role="dialog" aria-label="显示选项">
      <div class="display-head">
        <div class="panel-title">显示选项</div>
        <div class="display-tabs" role="tablist" aria-label="显示选项分区">
          ${[
            ["columns", "显示"],
            ["widths", "列宽"],
            ["order", "顺序"],
          ]
            .map(
              ([key, label]) =>
                `<button class="display-tab ${tab === key ? "active" : ""}" type="button" role="tab" aria-selected="${tab === key}" data-action="display-tab" data-tab="${key}" data-focus-key="display-tab-${key}">${label}</button>`,
            )
            .join("")}
        </div>
      </div>
      ${
        tab === "columns"
          ? `<div class="display-list">
              <div class="display-section-label">密度</div>
              <div class="segmented segmented-sm" role="group" aria-label="表格密度">
                <label><input type="radio" name="density" value="comfortable" data-field="density" ${state.ui.density === "comfortable" ? "checked" : ""} /> 舒适</label>
                <label><input type="radio" name="density" value="compact" data-field="density" ${state.ui.density === "compact" ? "checked" : ""} /> 紧凑</label>
              </div>
              <div class="display-section-label">表头分隔</div>
              <div class="segmented segmented-sm" role="group" aria-label="表头分隔线">
                <label><input type="radio" name="header-lines" value="handles" data-field="header-lines" ${state.ui.headerLines === "handles" ? "checked" : ""} /> 短手柄</label>
                <label><input type="radio" name="header-lines" value="full" data-field="header-lines" ${state.ui.headerLines === "full" ? "checked" : ""} /> 整列线</label>
              </div>
              <div class="display-section-label">可见列</div>
              <div class="display-item locked">${icon("globe", 14)}<span>域名、状态、到期、注册商</span><span>固定</span></div>
              ${state.ui.optionalOrder
                .map(
                  (key) => `
                    <label class="display-item">
                      <input type="checkbox" ${columns[key] ? "checked" : ""} data-field="column-${key}" data-focus-key="column-${key}" />
                      <span>${esc(columnConfig(key).label)}</span>
                    </label>`,
                )
                .join("")}
              <div class="display-divider"></div>
              <button class="btn btn-ghost btn-sm" type="button" data-action="reset-sort">${icon("rotate", 13)} 恢复默认排序</button>
            </div>`
          : tab === "widths"
            ? `<div class="width-list">${widthRows}</div>
               <p class="field-help" style="margin-top:8px">也可拖动表头右缘的分隔线；方向键 8px，Shift 32px，Home/End 到边界，Enter 恢复默认。</p>
               <div class="panel-actions" style="justify-content:flex-start">
                 <button class="btn btn-ghost btn-sm" type="button" data-action="reset-widths">${icon("rotate", 13)} 恢复默认列宽</button>
               </div>`
            : `<div class="order-list">${orderRows}</div>
               <p class="field-help" style="margin-top:8px">固定列不参与排序；顺序与列宽、显隐分开保存。</p>
               <div class="panel-actions" style="justify-content:flex-start">
                 <button class="btn btn-ghost btn-sm" type="button" data-action="reset-order">${icon("rotate", 13)} 恢复默认顺序</button>
               </div>`
      }
      <div class="panel-actions">
        <button class="btn btn-ghost" type="button" data-action="reset-table-prefs">恢复全部默认</button>
        <button class="btn btn-secondary" type="button" data-action="close-display">完成</button>
      </div>
    </div>
  `;
}

function renderNoMatches(hasFilters) {
  return `
    <div class="empty-state">
      <span class="empty-icon">${icon("search", 22)}</span>
      <h3>${hasFilters ? "没有匹配的域名" : "还没有域名"}</h3>
      <p>${hasFilters ? "当前筛选条件没有结果。清除筛选或换一个搜索词再试。" : "先添加一个 Mock 账号，账号创建后会立即导入演示域名。"}</p>
      ${
        hasFilters
          ? `<button class="btn btn-primary" type="button" data-action="clear-filters">清除筛选</button>`
          : `<button class="btn btn-primary" type="button" data-action="open-account" data-mode="create">${icon("plus", 15)} 添加账号</button>`
      }
    </div>
  `;
}

function renderDomainsLoading() {
  return `
    ${pageHeader("域名", "服务端分页与筛选；列表只读取本地缓存。")}
    <div class="toolbar-card"><div class="skeleton" style="height:36px;width:100%"></div></div>
    <div class="table-card skeleton-table">
      ${[1, 2, 3, 4, 5, 6, 7, 8]
        .map(
          () =>
            `<div class="skeleton-row">${[1, 2, 3, 4, 5, 6, 7].map(() => `<span class="skeleton"></span>`).join("")}</div>`,
        )
        .join("")}
    </div>
  `;
}

function columnConfig(key) {
  return TABLE_COLUMNS.find((column) => column.key === key) ?? TABLE_COLUMNS[0];
}

function currentTableColumns() {
  const fixed = TABLE_COLUMNS.filter((column) => column.required);
  const optional = state.ui.optionalOrder
    .map((key) => TABLE_COLUMNS.find((column) => column.key === key))
    .filter((column) => column && state.ui.columns[column.key] !== false);
  return [...fixed, ...optional];
}

function tableMinWidth(columns) {
  return 44 + 76 + columns.reduce((sum, column) => sum + state.ui.columnWidths[column.key], 0);
}

function applyColumnWidthToDom(key) {
  const width = state.ui.columnWidths[key];
  document.querySelectorAll(`col[data-col="${CSS.escape(key)}"]`).forEach((col) => {
    col.style.width = `${width}px`;
  });
  document.querySelectorAll(`[data-resizer="${CSS.escape(key)}"]`).forEach((handle) => {
    handle.setAttribute("aria-valuenow", String(width));
  });
  const table = document.querySelector(".data-table");
  if (table instanceof HTMLTableElement) {
    table.style.minWidth = `${tableMinWidth(currentTableColumns())}px`;
  }
}

function renderColumnResizer(key) {
  const column = columnConfig(key);
  const width = state.ui.columnWidths[key];
  return `<span class="col-resizer" role="separator" aria-orientation="vertical" tabindex="0" aria-label="调整${esc(column.label)}列宽" aria-valuemin="${column.min}" aria-valuemax="${column.max}" aria-valuenow="${width}" data-resizer="${key}" data-focus-key="resize-${key}" title="拖动调整列宽；方向键 8px，Shift 32px，Home 最小，End 最大，Enter 恢复"></span>`;
}

function renderTableHeaderCell(key) {
  const column = columnConfig(key);
  const width = state.ui.columnWidths[key];
  const active = column.sortKey && state.domainFilters.sort === column.sortKey;
  const ariaSort = active
    ? state.domainFilters.order === "asc"
      ? "ascending"
      : "descending"
    : "none";
  const resizer = renderColumnResizer(key);
  if (column.sortKey) {
    const nextOrder = active ? (state.domainFilters.order === "asc" ? "desc" : "asc") : "asc";
    return `
      <th scope="col" class="data-col" aria-sort="${ariaSort}" style="width:${width}px">
        <button class="th-sort" type="button" data-action="sort" data-sort="${column.sortKey}" aria-label="按${esc(column.label)}${nextOrder === "asc" ? "升序" : "降序"}排序">
          <span>${esc(column.label)}</span>
          <span class="sort-icon ${active ? "active" : ""}">${icon(active ? (state.domainFilters.order === "asc" ? "chevronUp" : "chevronDown") : "chevronDown", 13)}</span>
        </button>
        ${resizer}
      </th>`;
  }
  return `
    <th scope="col" class="data-col" style="width:${width}px">
      <span class="th-label">${esc(column.label)}</span>
      ${resizer}
    </th>`;
}

function renderTableBodyCell(key, domain) {
  const account = getAccount(domain.accountId);
  if (key === "domain") {
    const { base, suffix } = splitDomain(domain);
    return `<td><button class="domain-open" type="button" data-action="open-drawer" data-id="${domain.id}" data-focus-key="domain-open-${domain.id}"><span class="domain-name">${esc(base)}<span class="domain-tld">${esc(suffix)}</span></span></button></td>`;
  }
  if (key === "status") return `<td>${statusBadge(domain.statusNorm)}</td>`;
  if (key === "expiry") return `<td>${expiryCell(domain)}</td>`;
  if (key === "provider") return `<td>${providerBadge(domain.provider)}</td>`;
  if (key === "account") {
    return `<td class="truncate" title="${esc(account?.label ?? domain.accountLabel)}">${esc(account?.label ?? domain.accountLabel)}</td>`;
  }
  if (key === "nameservers") {
    return `<td class="ns-cell" title="${esc(domain.nameservers.map((ns) => ns.host).join(", "))}">${esc(domain.nameservers[0]?.host ?? "—")}${domain.nameservers.length > 1 ? ` <span class="subtle">+${domain.nameservers.length - 1}</span>` : ""}</td>`;
  }
  if (key === "autoRenew") return `<td>${boolCell(domain.autoRenew, "开启", "关闭")}</td>`;
  if (key === "locked") return `<td>${boolCell(domain.locked, "已锁", "未锁")}</td>`;
  if (key === "privacy") return `<td>${boolCell(domain.privacy, "开启", "关闭")}</td>`;
  return "<td>—</td>";
}

function renderDomainTableMarkup(pageItems, selected, eligiblePage, allPageSelected, total) {
  const columns = currentTableColumns();
  return `
    <div class="table-scroll" tabindex="0" role="region" aria-label="域名列表，可横向滚动">
      <table class="data-table density-${state.ui.density} header-lines-${state.ui.headerLines}" style="min-width:${tableMinWidth(columns)}px">
        <caption class="sr-only">域名列表，共 ${total.toLocaleString("zh-CN")} 个结果</caption>
        <colgroup>
          <col style="width:44px" />
          ${columns.map((column) => `<col data-col="${column.key}" style="width:${state.ui.columnWidths[column.key]}px" />`).join("")}
          <col style="width:76px" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" class="col-check"><input class="page-check" type="checkbox" aria-label="选择当前页可变更域名" data-field="select-page" data-focus-key="select-page" ${allPageSelected ? "checked" : ""} ${eligiblePage.length === 0 ? "disabled" : ""} /></th>
            ${columns.map((column) => renderTableHeaderCell(column.key)).join("")}
            <th scope="col" class="col-actions"><span class="sr-only">操作</span></th>
          </tr>
        </thead>
        <tbody>
          ${pageItems
            .map((domain) => {
              const selectable = isSelectable(domain);
              const selectedRow = selected.has(domain.id);
              return `
                <tr class="${selectedRow ? "is-selected" : ""}">
                  <td class="col-check">
                    <input class="row-check" type="checkbox" aria-label="选择 ${esc(domain.name)}" data-field="select-row" data-id="${domain.id}" data-focus-key="row-check-${domain.id}" ${selectedRow ? "checked" : ""} ${selectable ? "" : "disabled"} />
                  </td>
                  ${columns.map((column) => renderTableBodyCell(column.key, domain)).join("")}
                  <td class="col-actions">
                    <span class="table-actions">
                      <button class="icon-btn icon-btn-sm" type="button" aria-label="查看 ${esc(domain.name)} 详情" title="查看详情" data-action="open-drawer" data-id="${domain.id}">${icon("eye", 15)}</button>
                      <button class="icon-btn icon-btn-sm" type="button" aria-label="变更 ${esc(domain.name)} 的名称服务器" title="${selectable ? "变更名称服务器" : "账号为只读，不能变更"}" data-action="start-wizard-one" data-id="${domain.id}" ${selectable ? "" : "disabled"}>${icon("network", 15)}</button>
                    </span>
                  </td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderDomainTable(pageItems, allFiltered, page, pageSize, total, start) {
  const selected = state.selectedDomainIds;
  const eligiblePage = pageItems.filter(isSelectable);
  const allPageSelected =
    eligiblePage.length > 0 && eligiblePage.every((domain) => selected.has(domain.id));
  const listMarkup = state.isNarrow
    ? renderDomainCards(pageItems, selected)
    : renderDomainTableMarkup(pageItems, selected, eligiblePage, allPageSelected, total);

  return `
    <div class="table-card">
      ${listMarkup}
      <div class="table-footer">
        <span>第 ${start + 1}–${Math.min(start + pageSize, total)} 条，共 ${total.toLocaleString("zh-CN")} 个域名</span>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <label class="page-size">每页
            <select class="select" data-field="page-size">
              ${[25, 50, 100].map((size) => `<option value="${size}" ${pageSize === size ? "selected" : ""}>${size}</option>`).join("")}
            </select>
          </label>
          ${renderPagination(page, Math.max(1, Math.ceil(total / pageSize)))}
        </div>
      </div>
    </div>
  `;
}

function renderDomainCards(pageItems, selected) {
  return `
    <div class="domain-cards">
      ${pageItems
        .map((domain) => {
          const { base, suffix } = splitDomain(domain);
          const selectable = isSelectable(domain);
          const selectedRow = selected.has(domain.id);
          const open = state.openCardId === domain.id;
          const account = getAccount(domain.accountId);
          const optional = state.ui.optionalOrder.filter(
            (key) => key !== "account" && state.ui.columns[key] !== false,
          );
          const details = optional
            .map((key) => {
              if (key === "nameservers") {
                return `<dt>名称服务器</dt><dd class="mono">${esc(domain.nameservers.map((ns) => ns.host).join(", "))}</dd>`;
              }
              if (key === "autoRenew")
                return `<dt>自动续费</dt><dd>${domain.autoRenew ? "开启" : "关闭"}</dd>`;
              if (key === "locked")
                return `<dt>转移锁</dt><dd>${domain.locked ? "已锁" : "未锁"}</dd>`;
              if (key === "privacy")
                return `<dt>隐私保护</dt><dd>${domain.privacy ? "开启" : "关闭"}</dd>`;
              return "";
            })
            .join("");
          return `
            <article class="domain-card" data-open="${open}">
              <div class="domain-card-head">
                <input class="row-check" type="checkbox" aria-label="选择 ${esc(domain.name)}" data-field="select-row" data-id="${domain.id}" data-focus-key="row-check-${domain.id}" ${selectedRow ? "checked" : ""} ${selectable ? "" : "disabled"} style="margin-top:3px" />
                <div class="domain-card-main">
                  <div class="domain-card-title">
                    <button class="domain-open" type="button" data-action="open-drawer" data-id="${domain.id}">
                      <span class="domain-name">${esc(base)}<span class="domain-tld">${esc(suffix)}</span></span>
                    </button>
                    ${statusBadge(domain.statusNorm)}
                  </div>
                  <div class="domain-card-meta">
                    <span>${expiryCell(domain)}</span>
                    <span>${providerBadge(domain.provider)}</span>
                    ${state.ui.columns.account !== false ? `<span>${esc(account?.label ?? domain.accountLabel)}</span>` : ""}
                  </div>
                </div>
                <div class="table-actions">
                  <button class="icon-btn icon-btn-sm" type="button" aria-label="变更 ${esc(domain.name)} 的名称服务器" title="${selectable ? "变更名称服务器" : "账号为只读，不能变更"}" data-action="start-wizard-one" data-id="${domain.id}" ${selectable ? "" : "disabled"}>${icon("network", 15)}</button>
                </div>
              </div>
              <button class="domain-card-expand" type="button" data-action="toggle-card" data-id="${domain.id}" aria-expanded="${open}">
                <span>${optional.length > 0 ? "更多字段与操作" : "原始状态与操作"}</span>
                ${icon("chevronDown", 14)}
              </button>
              <div class="domain-card-details">
                <dl class="detail-pairs">
                  ${details}
                  <dt>原始状态</dt><dd class="mono">${esc(domain.statusRaw)}</dd>
                </dl>
                <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">
                  <button class="btn btn-secondary btn-sm" type="button" data-action="open-drawer" data-id="${domain.id}">查看详情</button>
                  <button class="btn btn-secondary btn-sm" type="button" data-action="copy-domain" data-id="${domain.id}">${icon("copy", 13)} 复制域名</button>
                </div>
              </div>
            </article>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderPagination(page, totalPages) {
  const pages = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, start + 4);
  for (let index = start; index <= end; index += 1) pages.push(index);
  return `
    <nav class="pagination" aria-label="分页">
      <button class="page-btn" type="button" data-action="set-page" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""} aria-label="上一页">${icon("chevronLeft", 13)}</button>
      ${start > 1 ? `<button class="page-btn" type="button" data-action="set-page" data-page="1">1</button>${start > 2 ? '<span class="subtle">…</span>' : ""}` : ""}
      ${pages.map((index) => `<button class="page-btn" type="button" data-action="set-page" data-page="${index}" ${index === page ? 'aria-current="page"' : ""}>${index}</button>`).join("")}
      ${end < totalPages ? `${end < totalPages - 1 ? '<span class="subtle">…</span>' : ""}<button class="page-btn" type="button" data-action="set-page" data-page="${totalPages}">${totalPages}</button>` : ""}
      <button class="page-btn" type="button" data-action="set-page" data-page="${page + 1}" ${page >= totalPages ? "disabled" : ""} aria-label="下一页">${icon("chevronRight", 13)}</button>
    </nav>
  `;
}

function renderBulkBar(selectedCount) {
  if (selectedCount === 0) return "";
  const selectedDomains = domains.filter((domain) => state.selectedDomainIds.has(domain.id));
  const skipped = selectedDomains.filter((domain) => !isSelectable(domain)).length;
  return `
    <div class="bulk-bar" role="region" aria-label="批量操作">
      <div>
        <span class="bulk-count">已选 ${selectedCount} 个域名</span>
        ${skipped > 0 ? `<span class="bulk-sub"> · ${skipped} 个只读账号域名已跳过</span>` : ""}
      </div>
      <div class="bulk-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-action="clear-selection">清除选择</button>
        <button class="btn btn-primary btn-sm" type="button" data-action="start-wizard-selected">${icon("network", 13)} 变更名称服务器</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="open-export">${icon("fileDown", 13)} 导出所选</button>
      </div>
    </div>
  `;
}

/* ------------------------------------------------------------------ drawer */

function renderDrawer() {
  if (!state.drawerDomainId) return "";
  const domain = domains.find((item) => item.id === state.drawerDomainId);
  if (!domain) return "";
  const account = getAccount(domain.accountId);
  const selectable = isSelectable(domain);
  const operations = state.operations.filter((operation) => operation.domainId === domain.id);
  const { base, suffix } = splitDomain(domain);

  return `
    <dialog class="drawer" data-dialog="drawer" aria-labelledby="drawer-title">
      <div class="drawer-shell">
        <div class="drawer-header">
          <div class="drawer-header-main">
            <div class="drawer-title-row">
              <span class="drawer-title" id="drawer-title">${esc(base)}<span class="domain-tld">${esc(suffix)}</span></span>
              ${statusBadge(domain.statusNorm)}
            </div>
            <div class="drawer-sub">${providerBadge(domain.provider)} <span>·</span> ${esc(account?.label ?? domain.accountLabel)} ${modeBadge(account?.mode ?? "read_only")}</div>
          </div>
          <button class="icon-btn" type="button" aria-label="关闭域名详情" data-action="close-drawer">${icon("x", 18)}</button>
        </div>
        <div class="drawer-body">
          ${domain.syncError ? `<div class="alert alert-warning" style="margin-bottom:16px">${icon("alert", 16)}<div><strong>同步提示</strong><br />${esc(domain.syncError)}</div></div>` : ""}
          ${
            !selectable
              ? `<div class="alert alert-info" style="margin-bottom:16px">${icon("lock", 16)}<div><strong>此账号为只读</strong><br />可以查看域名，但不能通过面板变更名称服务器。需要先在账号页开启写入。</div></div>`
              : ""
          }
          <section class="drawer-section">
            <div class="drawer-section-title">关键信息</div>
            <dl class="fact-grid">
              <div class="fact"><dt>到期时间</dt><dd>${formatDateLong(domain.expiresAt)}</dd></div>
              <div class="fact"><dt>续费时间</dt><dd>${formatDateLong(domain.renewalAt)}</dd></div>
              <div class="fact"><dt>自动续费</dt><dd>${domain.autoRenew ? "开启" : "关闭"}</dd></div>
              <div class="fact"><dt>转移锁</dt><dd>${domain.locked ? "已锁" : "未锁"}</dd></div>
              <div class="fact"><dt>隐私保护</dt><dd>${domain.privacy ? "开启" : "关闭"}</dd></div>
              <div class="fact"><dt>生命周期</dt><dd>${esc(domain.lifecycle ?? "—")}</dd></div>
              <div class="fact"><dt>原始状态</dt><dd class="mono">${esc(domain.statusRaw)}</dd></div>
              <div class="fact"><dt>最后检查</dt><dd>${formatDateTime(domain.lastSyncedAt)}</dd></div>
            </dl>
          </section>
          <section class="drawer-section">
            <div class="drawer-section-title"><span>名称服务器</span><span>${domain.nameservers.length} 条</span></div>
            <div class="ns-list">
              ${domain.nameservers
                .map(
                  (ns) =>
                    `<div class="ns-row"><code>${esc(ns.host)}</code><button class="icon-btn icon-btn-sm" type="button" aria-label="复制 ${esc(ns.host)}" data-action="copy-text" data-text="${esc(ns.host)}">${icon("copy", 14)}</button></div>`,
                )
                .join("")}
            </div>
            <button class="btn-link" type="button" data-action="start-wizard-one" data-id="${domain.id}" ${selectable ? "" : "disabled"} style="margin-top:8px">变更名称服务器</button>
          </section>
          <section class="drawer-section">
            <div class="drawer-section-title">账号</div>
            <div class="account-line">
              ${providerBadge(account?.provider ?? domain.provider)}
              <div class="account-line-copy"><strong>${esc(account?.label ?? domain.accountLabel)}</strong><span>${modeBadge(account?.mode ?? "read_only")} · ${accountDomainCount(domain.accountId)} 个域名</span></div>
            </div>
          </section>
          <section class="drawer-section">
            <div class="drawer-section-title">最近操作</div>
            ${
              operations.length === 0
                ? `<div class="callout">还没有通过本面板变更过这个域名。</div>`
                : `<div class="ops-list">${operations
                    .slice(-3)
                    .reverse()
                    .map(
                      (operation) =>
                        `<div class="op-row"><strong>名称服务器变更</strong><span>${operation.statusLabel} · ${formatDateShort(operation.createdAt)}</span></div>`,
                    )
                    .join("")}</div>`
            }
          </section>
          <section class="drawer-section">
            <details class="raw">
              <summary>原始字段（排障用）</summary>
              <pre>${esc(JSON.stringify({ flags: domain.flags, raw: domain.raw }, null, 2))}</pre>
            </details>
          </section>
        </div>
        <div class="drawer-footer">
          <button class="btn btn-primary" type="button" data-action="start-wizard-one" data-id="${domain.id}" ${selectable ? "" : "disabled"} title="${selectable ? "" : "账号为只读，不能变更"}">${icon("network", 15)} 变更名称服务器</button>
          <button class="btn btn-secondary" type="button" data-action="copy-domain" data-id="${domain.id}">${icon("copy", 15)} 复制域名</button>
        </div>
      </div>
    </dialog>
  `;
}

/* ------------------------------------------------------------------ accounts */

function renderAccountsPage() {
  if (state.dev.dataMode === "loading") {
    return `
      ${pageHeader("账号", "每个账号独立连接与写权限；凭据只存本地密文。")}
      <div class="card"><div class="card-body"><div class="skeleton" style="height:220px"></div></div></div>
    `;
  }
  if (state.dev.dataMode === "error") {
    return `
      ${pageHeader("账号", "每个账号独立连接与写权限；凭据只存本地密文。")}
      <div class="error-state"><span class="error-icon">${icon("alertCircle", 20)}</span><h3>账号列表加载失败</h3><p>本地数据库暂时不可读，重试不会修改已有账号。</p><button class="btn btn-primary" type="button" data-action="dev-data" data-value="default">${icon("refresh", 15)} 重试</button></div>
    `;
  }
  if (state.dev.dataMode === "empty" || accounts.length === 0) {
    return `
      ${pageHeader("账号", "每个账号独立连接与写权限；凭据只存本地密文。")}
      <div class="empty-state"><span class="empty-icon">${icon("users", 22)}</span><h3>还没有账号</h3><p>添加一个 Mock 账号后，就能看到域名清单和 NS 变更入口。</p><button class="btn btn-primary" type="button" data-action="open-account" data-mode="create">${icon("plus", 15)} 添加账号</button></div>
    `;
  }

  const healthy = accounts.filter((account) => account.status === "connected").length;
  const error = accounts.filter((account) => account.status === "error").length;
  const totalDomains = accounts.reduce((sum, account) => sum + accountDomainCount(account.id), 0);

  return `
    ${pageHeader(
      "账号",
      "每个账号独立连接与写权限；凭据只存本地密文，Mock 环境不访问真实注册商。",
      `<button class="btn btn-primary" type="button" data-action="open-account" data-mode="create">${icon("plus", 15)} 添加账号</button>`,
      `<span class="mock-pill"><i></i>Mock 模式</span><span>本轮只接入 3 家 Mock provider</span>`,
    )}

    <div class="summary-strip">
      <div class="summary-item"><strong>${accounts.length}</strong> 个账号</div>
      <div class="summary-item"><strong>${totalDomains.toLocaleString("zh-CN")}</strong> 个域名</div>
      <div class="summary-item"><strong>${healthy}</strong> 正常连接</div>
      <div class="summary-item"><strong>${error}</strong> 需要处理</div>
    </div>

    <div class="alert alert-info" style="margin-bottom:16px">${icon("info", 16)}<div><strong>Mock 模式</strong>：连接测试不会访问真实注册商；新增账号会立即导入 60 个演示域名。真实接入后改为首次同步。</div></div>

    <div class="table-card">
      <div class="table-scroll" tabindex="0" role="region" aria-label="账号列表，可横向滚动">
        <table class="data-table account-table">
          <colgroup><col style="width:200px" /><col style="width:130px" /><col style="width:90px" /><col style="width:120px" /><col style="width:90px" /><col style="width:130px" /><col style="width:150px" /></colgroup>
          <thead><tr><th scope="col">账号</th><th scope="col">注册商</th><th scope="col">模式</th><th scope="col">连接状态</th><th scope="col">域名数</th><th scope="col">最后检查</th><th scope="col" class="col-actions"><span class="sr-only">操作</span></th></tr></thead>
          <tbody>
            ${accounts
              .map((account) => {
                const testing = state.testingAccountId === account.id;
                return `
                  <tr>
                    <td>
                      <div class="account-name">
                        <span class="avatar" style="width:28px;height:28px;font-size:10px">${esc(account.label.slice(0, 1))}</span>
                        <div class="account-name-copy"><strong>${esc(account.label)}</strong><span>${esc(account.id)}</span></div>
                      </div>
                    </td>
                    <td>${providerBadge(account.provider)}</td>
                    <td>${modeBadge(effectiveMode(account))}</td>
                    <td>${testing ? `<span class="testing">${icon("loader", 14)} 测试中…</span>` : connectionBadge(account)}</td>
                    <td class="mono">${accountDomainCount(account.id)}</td>
                    <td class="expiry-cell">${relativeTime(account.lastCheckedAt)}</td>
                    <td class="col-actions">
                      <span class="account-actions">
                        <button class="btn btn-secondary btn-sm" type="button" data-action="test-account" data-id="${account.id}" ${testing ? "disabled" : ""}>${testing ? `${icon("loader", 13)} 测试中` : "测试连接"}</button>
                        <button class="icon-btn icon-btn-sm" type="button" aria-label="编辑 ${esc(account.label)}" title="编辑账号" data-action="open-account" data-mode="edit" data-id="${account.id}">${icon("pencil", 15)}</button>
                      </span>
                    </td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <p class="meta-line" style="margin-top:12px">${icon("shield", 14)} 凭据不会出现在前端响应、日志或导出文件中。只读账号可在编辑弹窗中切换为可写，切换时需要显式确认。</p>
  `;
}

/* ------------------------------------------------------------------ wizard */

function resetWizardState() {
  state.wizard = {
    step: 1,
    selectedIds: new Set(),
    search: "",
    targets: [...NS_PRESETS[0].hosts],
    targetErrors: {},
    generalError: "",
    preview: null,
    confirm: false,
    operation: null,
    running: false,
    error: "",
    focusResult: false,
  };
}

function renderWizardPage() {
  const wizard = state.wizard;
  return `
    ${pageHeader(
      "名称服务器变更",
      "先预览影响，再执行变更。Mock 模式只更新本地演示数据。",
      `<button class="btn btn-secondary" type="button" data-action="nav" data-route="/domains">${icon("arrowLeft", 15)} 返回域名</button>`,
      `<span class="mock-pill"><i></i>Mock 模式</span><span>批量上限 50 个域名</span>`,
    )}
    <div class="wizard-layout">
      <div class="wizard-main">
        ${renderStepper(wizard.step)}
        ${
          wizard.step === 1
            ? renderWizardStepOne()
            : wizard.step === 2
              ? renderWizardStepTwo()
              : wizard.step === 3
                ? renderWizardStepThree()
                : renderWizardResult()
        }
      </div>
      ${renderWizardSummary()}
    </div>
  `;
}

function renderStepper(step) {
  const steps =
    step === 4
      ? ["选择域名", "目标名称服务器", "预览并确认", "执行结果"]
      : ["选择域名", "目标名称服务器", "预览并确认"];
  const displayStep = step;
  return `<ol class="stepper" aria-label="变更步骤">${steps
    .map(
      (label, index) => `
        <li class="step ${index + 1 === displayStep ? "active" : ""} ${index + 1 < displayStep ? "done" : ""}" aria-current="${index + 1 === displayStep ? "step" : "false"}">
          <span class="step-num">${index + 1 < displayStep ? icon("check", 12) : index + 1}</span>
          <span>${label}</span>
        </li>`,
    )
    .join("")}</ol>`;
}

function renderWizardStepOne() {
  const wizard = state.wizard;
  const query = wizard.search.trim().toLowerCase();
  let candidates = domains;
  if (query) {
    candidates = candidates.filter((domain) => domain.name.toLowerCase().includes(query));
  }
  candidates = [...candidates].sort((a, b) => {
    const aSelected = wizard.selectedIds.has(a.id) ? 0 : 1;
    const bSelected = wizard.selectedIds.has(b.id) ? 0 : 1;
    if (aSelected !== bSelected) return aSelected - bSelected;
    return (STATUS_ORDER[a.statusNorm] ?? 99) - (STATUS_ORDER[b.statusNorm] ?? 99);
  });
  const visible = candidates.slice(0, 24);
  const selectedDomains = domains.filter((domain) => wizard.selectedIds.has(domain.id));
  const selectedEligible = selectedDomains.filter(isSelectable);
  const tooLarge = wizard.selectedIds.size > 50;

  return `
    <section class="wizard-card">
      <div class="wizard-card-head">
        <h2 class="wizard-card-title">选择要变更的域名</h2>
        <p class="wizard-card-sub">只读账号的域名会被禁用；异常状态域名可以选，但会在预览中标记风险。</p>
      </div>
      <div class="wizard-card-body">
        <div class="picker-toolbar">
          <label class="search-field" style="flex:1;max-width:360px">
            <span class="sr-only">搜索可变更域名</span>
            ${icon("search", 15)}
            <input type="search" placeholder="搜索域名" value="${esc(wizard.search)}" data-field="wizard-search" data-focus-key="wizard-search" autocomplete="off" />
          </label>
          <button class="btn btn-secondary btn-sm" type="button" data-action="wizard-select-all">全选可变更</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="wizard-clear" ${wizard.selectedIds.size === 0 ? "disabled" : ""}>清除选择</button>
          <span class="toolbar-count" style="margin-left:auto">已选 ${wizard.selectedIds.size} / 50</span>
        </div>
        ${
          tooLarge
            ? `<div class="alert alert-danger" style="margin-bottom:10px">${icon("alert", 15)}<div><strong>超过批量上限</strong><br />一次最多变更 50 个域名，请减少选择后再继续。</div></div>`
            : ""
        }
        <div class="picker-list">
          ${
            visible.length === 0
              ? `<div class="card-body muted">没有匹配的域名。换个搜索词，或返回域名列表重新筛选。</div>`
              : visible
                  .map((domain) => {
                    const selectable = isSelectable(domain);
                    const selected = wizard.selectedIds.has(domain.id);
                    const account = getAccount(domain.accountId);
                    const abnormal = [
                      "suspended",
                      "pending_verification",
                      "grace",
                      "redemption",
                    ].includes(domain.statusNorm);
                    return `
                      <label class="picker-row ${selectable ? "" : "disabled"}">
                        <input class="row-check" type="checkbox" data-field="wizard-domain" data-id="${domain.id}" data-focus-key="wizard-domain-${domain.id}" ${selected ? "checked" : ""} ${selectable ? "" : "disabled"} />
                        <span class="picker-main">
                          <span class="picker-name"><code>${esc(domain.name)}</code>${statusBadge(domain.statusNorm)}</span>
                          <span class="picker-meta">${providerBadge(domain.provider)} · ${esc(account?.label ?? domain.accountLabel)} · ${expiryCell(domain)}${abnormal ? '<span class="picker-reason">异常状态，执行可能失败</span>' : ""}${!selectable ? '<span class="picker-reason">账号只读，不能选择</span>' : ""}</span>
                        </span>
                        <span class="mono subtle">${domain.nameservers.length} NS</span>
                      </label>`;
                  })
                  .join("")
          }
        </div>
        <p class="meta-line" style="margin-top:8px">${icon("info", 13)} 搜索结果只展示前 24 个；最终以已选清单为准。</p>
      </div>
      <div class="wizard-card-footer">
        <button class="btn btn-ghost" type="button" data-action="nav" data-route="/domains">取消</button>
        <button class="btn btn-primary" type="button" data-action="wizard-next" ${selectedEligible.length === 0 || tooLarge ? "disabled" : ""} title="${selectedEligible.length === 0 ? "至少选择一个可变更域名" : tooLarge ? "超过批量上限" : ""}">下一步：填写名称服务器 ${icon("arrowRight", 15)}</button>
      </div>
    </section>
  `;
}

function renderWizardStepTwo() {
  const wizard = state.wizard;
  return `
    <section class="wizard-card">
      <div class="wizard-card-head">
        <h2 class="wizard-card-title">填写目标名称服务器</h2>
        <p class="wizard-card-sub">2–6 个合法 FQDN；小写、去重、不接受 IP。变更后 DNS 托管将切换。</p>
      </div>
      <div class="wizard-card-body">
        <div class="preset-row">
          <span class="preset-label">快速填充</span>
          ${NS_PRESETS.map((preset) => `<button class="preset" type="button" data-action="wizard-preset" data-preset="${esc(preset.label)}">${esc(preset.label)}</button>`).join("")}
        </div>
        <div class="ns-input-list">
          ${wizard.targets
            .map(
              (target, index) => `
                <div class="ns-input-row">
                  <div class="field" style="flex:1">
                    <label for="ns-${index}">名称服务器 ${index + 1}</label>
                    <input id="ns-${index}" type="text" value="${esc(target)}" placeholder="ns1.example.com" data-field="wizard-ns" data-index="${index}" data-focus-key="wizard-ns-${index}" autocomplete="off" spellcheck="false" aria-invalid="${wizard.targetErrors[index] ? "true" : "false"}" ${wizard.targetErrors[index] ? `aria-describedby="ns-error-${index}"` : ""} />
                    ${wizard.targetErrors[index] ? `<span class="field-error" id="ns-error-${index}">${esc(wizard.targetErrors[index])}</span>` : ""}
                  </div>
                  <button class="icon-btn" type="button" aria-label="移除名称服务器 ${index + 1}" data-action="wizard-remove-ns" data-index="${index}" ${wizard.targets.length <= 2 ? "disabled" : ""} style="margin-top:24px">${icon("minus", 15)}</button>
                </div>`,
            )
            .join("")}
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" type="button" data-action="wizard-add-ns" ${wizard.targets.length >= 6 ? "disabled" : ""}>${icon("plus", 13)} 添加一行</button>
          <span class="field-help">最多 6 个；当前 ${wizard.targets.length} 个</span>
        </div>
        ${
          wizard.generalError
            ? `<div class="inline-error">${icon("alert", 15)}<span>${esc(wizard.generalError)}</span></div>`
            : ""
        }
        <div class="callout" style="margin-top:14px">${icon("info", 14)} Mock 模式：执行变更只更新本地演示数据，不会调用真实注册商。只读账号的域名不会进入本次操作。</div>
      </div>
      <div class="wizard-card-footer">
        <button class="btn btn-ghost" type="button" data-action="wizard-back">${icon("arrowLeft", 15)} 上一步</button>
        <button class="btn btn-primary" type="button" data-action="wizard-preview">预览变更 ${icon("arrowRight", 15)}</button>
      </div>
    </section>
  `;
}

function renderWizardStepThree() {
  const wizard = state.wizard;
  const preview = wizard.preview;
  if (!preview) {
    return `<div class="error-state"><span class="error-icon">${icon("alertCircle", 20)}</span><h3>预览已失效</h3><p>请返回上一步重新生成预览。</p><button class="btn btn-primary" type="button" data-action="wizard-back">返回上一步</button></div>`;
  }
  const risks = preview.risks;
  return `
    <section class="wizard-card">
      <div class="wizard-card-head">
        <h2 class="wizard-card-title">预览变更</h2>
        <p class="wizard-card-sub">确认前不会写入。预览有效期 10 分钟；过期后需要重新预览。</p>
      </div>
      <div class="wizard-card-body">
        <div class="alert alert-info" style="margin-bottom:14px">${icon("info", 16)}<div><strong>目标 NS：</strong><span class="mono">${esc(preview.targetNameservers.join(", "))}</span><br />变更后该域名将由新的名称服务器回答 DNS；生效可能延迟。</div></div>
        ${
          risks.length > 0
            ? `<div class="risk-list">${risks
                .map(
                  (risk) =>
                    `<div class="risk-item">${icon("alert", 15)}<div><strong>${esc(risk.title)}</strong><br />${esc(risk.message)}</div></div>`,
                )
                .join("")}</div>`
            : `<div class="alert alert-success" style="margin-bottom:14px">${icon("checkCircle", 16)}<div>没有发现阻断项。确认后将执行变更并逐条回读。</div></div>`
        }
        <div class="diff-scroll">
          <table class="diff-table">
            <thead><tr><th>域名</th><th>当前 NS</th><th>变更</th><th>状态</th><th>资格</th></tr></thead>
            <tbody>
              ${preview.items
                .map(
                  (item) => `
                    <tr>
                      <td><code>${esc(item.name)}</code></td>
                      <td><div class="diff-ns">${item.currentNameservers.map((host) => `<span>${esc(host)}</span>`).join("")}</div></td>
                      <td>
                        <div class="diff-ns">${item.added.map((host) => `<span class="diff-ns add">+ ${esc(host)}</span>`).join("")}${item.removed.map((host) => `<span class="diff-ns remove">- ${esc(host)}</span>`).join("")}${item.added.length === 0 && item.removed.length === 0 ? '<span class="diff-count">无变化</span>' : ""}</div>
                      </td>
                      <td>${statusBadge(item.statusNorm)}</td>
                      <td>${item.eligible ? '<span class="result-state ok">可变更</span>' : '<span class="result-state bad">不可变更</span>'}</td>
                    </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
      <div class="wizard-card-footer">
        <label class="check-row footer-confirm">
          <input type="checkbox" data-field="wizard-confirm" ${wizard.confirm ? "checked" : ""} />
          <span>确认修改 <strong>${preview.summary.eligible}</strong> 个域名的名称服务器</span>
        </label>
        <div class="wizard-footer-actions">
          <button class="btn btn-ghost" type="button" data-action="wizard-back">${icon("arrowLeft", 15)} 上一步修改</button>
          <button class="btn btn-primary" type="button" data-action="wizard-execute" ${!wizard.confirm || preview.summary.eligible === 0 ? "disabled" : ""} title="${!wizard.confirm ? "请先勾选确认" : preview.summary.eligible === 0 ? "没有可变更域名" : ""}">执行 ${preview.summary.eligible} 个变更 ${icon("arrowRight", 15)}</button>
        </div>
      </div>
    </section>
  `;
}

function renderWizardResult() {
  const wizard = state.wizard;
  const operation = wizard.operation;
  if (!operation) {
    return `<div class="error-state"><span class="error-icon">${icon("alertCircle", 20)}</span><h3>没有可显示的操作</h3><p>返回域名列表重新发起一次变更。</p><button class="btn btn-primary" type="button" data-action="nav" data-route="/domains">返回域名</button></div>`;
  }
  const summary = operationSummary(operation);
  const percent =
    operation.items.length === 0
      ? 0
      : Math.round((operation.processed / operation.items.length) * 100);
  return `
    <section class="wizard-card">
      <div class="wizard-card-head">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
          <div>
            <h2 class="wizard-card-title" tabindex="-1" data-focus-key="wizard-result">${wizard.running ? "正在执行变更" : operation.status === "succeeded" ? "变更完成" : operation.status === "partial" ? "部分成功" : "变更失败"}</h2>
            <p class="wizard-card-sub">${wizard.running ? "任务在后台继续，你可以离开页面；返回时按操作 ID 恢复。" : "逐域名结果已保存，失败项可以重试。"}</p>
          </div>
          <span class="status ${operation.status === "succeeded" ? "status-active" : operation.status === "partial" ? "status-expiring" : operation.status === "failed" ? "status-suspended" : "status-pending_verification"}">${wizard.running ? "执行中" : operation.status === "succeeded" ? "成功" : operation.status === "partial" ? "部分成功" : "失败"}</span>
        </div>
      </div>
      <div class="wizard-card-body">
        <div class="result-summary">
          <div class="result-metric"><span>总计</span><strong>${operation.items.length}</strong></div>
          <div class="result-metric ok"><span>成功</span><strong>${summary.succeeded}</strong></div>
          <div class="result-metric bad"><span>失败</span><strong>${summary.failed}</strong></div>
          <div class="result-metric warn"><span>未知</span><strong>${summary.unknown}</strong></div>
        </div>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="变更进度"><span style="width:${percent}%"></span></div>
        <div class="progress-meta"><span>${wizard.running ? `已处理 ${operation.processed} / ${operation.items.length}` : `完成于 ${formatDateTime(operation.finishedAt)}`}</span><span>${percent}%</span></div>

        <div style="overflow-x:auto;margin-top:16px">
          <table class="result-table">
            <thead><tr><th>域名</th><th>结果</th><th>读回 NS</th><th>错误</th></tr></thead>
            <tbody>
              ${operation.items
                .map((item) => {
                  const stateLabel =
                    item.status === "succeeded"
                      ? "成功"
                      : item.status === "failed"
                        ? "失败"
                        : item.status === "unknown"
                          ? "未知"
                          : item.status === "running"
                            ? "执行中"
                            : "排队中";
                  const stateClass =
                    item.status === "succeeded"
                      ? "ok"
                      : item.status === "failed"
                        ? "bad"
                        : item.status === "unknown"
                          ? "unknown"
                          : "running";
                  return `
                    <tr>
                      <td><code>${esc(item.name)}</code></td>
                      <td><span class="result-state ${stateClass}">${item.status === "running" ? icon("loader", 13) : item.status === "succeeded" ? icon("checkCircle", 13) : item.status === "failed" ? icon("xCircle", 13) : item.status === "unknown" ? icon("alertCircle", 13) : icon("clock", 13)}${stateLabel}</span></td>
                      <td><div class="diff-ns">${(item.readback ?? []).map((host) => `<span>${esc(host)}</span>`).join("") || '<span class="subtle">—</span>'}</div></td>
                      <td><div class="result-error">${item.errorMessage ? esc(item.errorMessage) : "—"}</div></td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
      <div class="wizard-card-footer">
        <button class="btn btn-ghost" type="button" data-action="wizard-new">发起新的变更</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${!wizard.running && summary.failed + summary.unknown > 0 ? `<button class="btn btn-secondary" type="button" data-action="wizard-retry-failed">${icon("rotate", 14)} 重试失败项</button>` : ""}
          <button class="btn btn-primary" type="button" data-action="wizard-return">返回域名列表 ${icon("arrowRight", 15)}</button>
        </div>
      </div>
    </section>
  `;
}

function renderWizardSummary() {
  const wizard = state.wizard;
  const selectedDomains = domains.filter((domain) => wizard.selectedIds.has(domain.id));
  const eligible = selectedDomains.filter(isSelectable);
  const readOnly = selectedDomains.length - eligible.length;
  const abnormal = eligible.filter((domain) =>
    ["suspended", "pending_verification", "grace", "redemption"].includes(domain.statusNorm),
  ).length;
  const matching = eligible.filter((domain) => sameNameservers(domain, wizard.targets)).length;
  return `
    <aside class="wizard-summary" aria-label="变更影响摘要">
      <div class="wizard-summary-head">影响摘要</div>
      <div class="wizard-summary-body">
        <div class="summary-metric"><span>已选域名</span><strong>${selectedDomains.length}</strong></div>
        <div class="summary-metric"><span>可变更</span><strong>${eligible.length}</strong></div>
        <div class="summary-metric ${readOnly > 0 ? "warn" : ""}"><span>只读阻断</span><strong>${readOnly}</strong></div>
        <div class="summary-metric ${abnormal > 0 ? "danger" : ""}"><span>异常状态</span><strong>${abnormal}</strong></div>
        <div class="summary-metric"><span>目标 NS</span><strong>${wizard.targets.filter(Boolean).length}</strong></div>
        <div class="summary-metric"><span>已匹配</span><strong>${matching}</strong></div>
        <div class="summary-note">${wizard.step === 1 ? "选择域名后继续。只读账号的域名不会进入变更。" : wizard.step === 2 ? "目标 NS 校验通过后生成 diff 预览。" : wizard.step === 3 ? "确认后执行；部分失败会保留在结果页。" : wizard.running ? "任务在后台继续，离开页面不会中断。" : "任务已完成。失败或未知项可以重试。"}</div>
      </div>
    </aside>
  `;
}

function sameNameservers(domain, targets) {
  const current = domain.nameservers.map((ns) => ns.host.toLowerCase()).sort();
  const next = targets
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)
    .sort();
  return current.length === next.length && current.every((host, index) => host === next[index]);
}

/* ------------------------------------------------------------------ login */

function renderLogin() {
  const login = state.login;
  return `
    <div class="login-shell">
      <main class="login-card">
        <div class="login-brand">
          <span class="brand-mark" aria-hidden="true">D</span>
          <div><strong>Domain Dashboard</strong><span>本地域名控制台</span></div>
        </div>
        <h1>${login.mode === "setup" ? "创建本地密码" : "登录本地控制台"}</h1>
        <p class="login-sub">${login.mode === "setup" ? "首次使用需要设置一个本地密码。密码只保存在本机，使用 scrypt 哈希。" : "使用本地管理员密码访问域名资产与 NS 变更。"}</p>
        <form data-form="login">
          <div class="field">
            <label for="login-password">密码</label>
            <input id="login-password" type="password" value="${esc(login.password)}" data-field="login-password" data-focus-key="login-password" autocomplete="${login.mode === "setup" ? "new-password" : "current-password"}" />
          </div>
          ${
            login.mode === "setup"
              ? `<div class="field"><label for="login-confirm">确认密码</label><input id="login-confirm" type="password" value="${esc(login.confirm)}" data-field="login-confirm" autocomplete="new-password" /></div>`
              : ""
          }
          ${login.error ? `<div class="alert alert-danger login-error">${icon("alertCircle", 15)}<div>${esc(login.error)}</div></div>` : ""}
          <button class="btn btn-primary btn-lg login-submit" type="submit">${login.mode === "setup" ? "创建密码并进入" : "登录"}</button>
        </form>
        <div class="login-note">
          ${login.mode === "setup" ? "密码至少 10 个字符。设置完成后，会话 Cookie 为 HttpOnly + SameSite=Strict。" : "原型：任意密码可登录。连续失败会触发限流提示，不泄露账号是否存在。"}
          <br />${login.mode === "setup" ? "" : `<button class="link-button" type="button" data-action="login-mode">首次设置？创建本地密码</button>`}
          ${login.mode === "setup" ? `<button class="link-button" type="button" data-action="login-mode">返回登录</button>` : ""}
        </div>
      </main>
    </div>
  `;
}

/* ------------------------------------------------------------------ modal */

function renderModal() {
  if (!state.modal) return "";
  if (state.modal.type === "account") return renderAccountModal();
  if (state.modal.type === "export") return renderExportModal();
  return "";
}

function renderAccountModal() {
  const modal = state.modal;
  const form = modal.form;
  const editing = modal.mode === "edit";
  const errors = modal.errors ?? {};
  const writeSelected = form.mode === "read_write";
  const credentialsChanged = form.apiKey.trim() !== "" || form.apiSecret.trim() !== "";
  const testOk = form.testStatus === "ok";
  const saveDisabled =
    !form.label.trim() ||
    (form.mode === "read_write" && !form.writeConfirm) ||
    (!editing && !testOk) ||
    (editing && credentialsChanged && !testOk);

  return `
    <dialog class="modal" data-dialog="modal" aria-labelledby="account-modal-title">
      <form class="modal-shell" data-form="account">
        <div class="modal-header">
          <div class="modal-header-main">
            <h2 class="modal-title" id="account-modal-title">${editing ? "编辑账号" : "添加账号"}</h2>
            <p class="modal-sub">Mock 环境不校验真实密钥；生产环境中凭据只存本地密文。</p>
          </div>
          <button class="icon-btn" type="button" aria-label="关闭" data-action="close-modal">${icon("x", 18)}</button>
        </div>
        <div class="modal-body">
          <div class="form-stack">
            <div class="form-grid">
              <div class="field">
                <label for="account-provider">注册商</label>
                <select id="account-provider" data-field="account-provider" ${editing ? "disabled" : ""}>
                  ${PROVIDER_ORDER.map((provider) => {
                    const info = PROVIDERS[provider];
                    return `<option value="${provider}" ${form.provider === provider ? "selected" : ""} ${info.available ? "" : "disabled"}>${info.label}${info.available ? "" : "（待接入）"}</option>`;
                  }).join("")}
                </select>
                ${!PROVIDERS[form.provider]?.available ? `<span class="field-error">${esc(PROVIDERS[form.provider]?.reason ?? "")}</span>` : ""}
              </div>
              <div class="field">
                <label for="account-label">账号标签</label>
                <input id="account-label" type="text" value="${esc(form.label)}" placeholder="例如：个人主账号" data-field="account-label" data-focus-key="account-label" aria-invalid="${errors.label ? "true" : "false"}" ${errors.label ? 'aria-describedby="account-label-error"' : ""} />
                ${errors.label ? `<span class="field-error" id="account-label-error">${esc(errors.label)}</span>` : ""}
              </div>
            </div>
            <div class="field">
              <span class="field-label">写权限</span>
              <div class="segmented" role="group" aria-label="写权限">
                <label><input type="radio" name="account-mode" value="read_only" data-field="account-mode" ${form.mode === "read_only" ? "checked" : ""} /> 只读</label>
                <label><input type="radio" name="account-mode" value="read_write" data-field="account-mode" ${form.mode === "read_write" ? "checked" : ""} /> 可写</label>
              </div>
              <span class="field-help">只读账号只能查看；可写账号允许执行 NS 变更。</span>
            </div>
            ${
              writeSelected
                ? `<label class="check-row" style="padding:10px;border:1px solid var(--c-warning-border);border-radius:var(--radius-sm);background:var(--c-warning-bg)"><input type="checkbox" data-field="account-write-confirm" ${form.writeConfirm ? "checked" : ""} /><span><strong>我理解此账号可以修改域名名称服务器。</strong><br /><span class="subtle">开启后可写操作会记录 before/after，但仍可能受注册商状态或限流影响。</span></span></label>`
                : ""
            }
            <div class="form-divider"></div>
            <div class="form-grid">
              <div class="field">
                <label for="account-key">API Key</label>
                <input id="account-key" type="password" value="${esc(form.apiKey)}" placeholder="${editing ? "留空表示不修改" : "Mock 环境可填任意非空值"}" data-field="account-apiKey" autocomplete="off" />
              </div>
              <div class="field">
                <label for="account-secret">API Secret</label>
                <input id="account-secret" type="password" value="${esc(form.apiSecret)}" placeholder="${editing ? "留空表示不修改" : "Mock 环境可填任意非空值"}" data-field="account-apiSecret" autocomplete="off" />
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <button class="btn btn-secondary" type="button" data-action="modal-test-account" ${form.testStatus === "testing" ? "disabled" : ""}>${form.testStatus === "testing" ? `${icon("loader", 14)} 测试中…` : "测试连接"}</button>
              <span class="field-help">${editing ? "修改凭据后需要重新测试才能保存。" : "新增账号必须测试成功后才能保存。"}</span>
            </div>
            <div data-test-result>${renderTestResult(form)}</div>
            ${errors.form ? `<div class="inline-error">${icon("alert", 15)}<span>${esc(errors.form)}</span></div>` : ""}
          </div>
        </div>
        <div class="modal-footer">
          <span class="field-help" style="margin-right:auto" data-save-reason>${saveDisabled ? saveReason(form, editing, credentialsChanged) : ""}</span>
          <button class="btn btn-ghost" type="button" data-action="close-modal">取消</button>
          <button class="btn btn-primary" type="button" data-action="save-account" data-save-account ${saveDisabled ? "disabled" : ""}>${editing ? "保存修改" : "保存账号"}</button>
        </div>
      </form>
    </dialog>
  `;
}

function saveReason(form, editing, credentialsChanged) {
  if (!form.label.trim()) return "请填写账号标签。";
  if (form.mode === "read_write" && !form.writeConfirm) return "请勾选可写风险确认。";
  if (!editing && form.testStatus !== "ok") return "请先测试连接。";
  if (editing && credentialsChanged && form.testStatus !== "ok")
    return "凭据已修改，请重新测试连接。";
  return "";
}

function renderTestResult(form) {
  if (form.testStatus === "testing") {
    return `<div class="test-result pending">${icon("loader", 15)}<span>正在测试连接…</span></div>`;
  }
  if (form.testStatus === "ok") {
    return `<div class="test-result ok">${icon("checkCircle", 15)}<span><strong>连接正常</strong> · ${form.testLatency}ms · ${formatDateTime(form.testedAt)}</span></div>`;
  }
  if (form.testStatus === "error") {
    return `<div class="test-result bad">${icon("xCircle", 15)}<span><strong>连接失败</strong><br />${esc(form.testMessage)}</span></div>`;
  }
  return `<div class="test-result">${icon("info", 15)}<span>尚未测试连接。</span></div>`;
}

function renderExportModal() {
  const modal = state.modal;
  const selectedCount = state.selectedDomainIds.size;
  const filteredCount = filteredDomains().length;
  return `
    <dialog class="modal" data-dialog="modal" aria-labelledby="export-modal-title" style="width:min(480px, calc(100vw - 32px))">
      <div class="modal-shell">
        <div class="modal-header">
          <div class="modal-header-main"><h2 class="modal-title" id="export-modal-title">导出域名 CSV</h2><p class="modal-sub">UTF-8 BOM，Excel 可直接打开；文件名带来源与运行时间。</p></div>
          <button class="icon-btn" type="button" aria-label="关闭" data-action="close-modal">${icon("x", 18)}</button>
        </div>
        <div class="modal-body">
          <div class="form-stack">
            <label class="check-row"><input type="radio" name="export-scope" value="filtered" data-field="export-scope" ${modal.scope === "filtered" ? "checked" : ""} /><span><strong>当前筛选结果</strong><br /><span class="subtle">${filteredCount.toLocaleString("zh-CN")} 个域名，不受当前页限制。</span></span></label>
            <label class="check-row"><input type="radio" name="export-scope" value="selected" data-field="export-scope" ${modal.scope === "selected" ? "checked" : ""} ${selectedCount === 0 ? "disabled" : ""} /><span><strong>已选域名</strong><br /><span class="subtle">${selectedCount} 个域名${selectedCount === 0 ? "（先在列表中勾选）" : ""}。</span></span></label>
            <div class="callout">导出内容包含状态、到期、账号、注册商、NS、自动续费、锁定与隐私字段。凭据与原始密钥不会出现在 CSV 中。</div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" type="button" data-action="close-modal">取消</button>
          <button class="btn btn-primary" type="button" data-action="export-confirm" ${modal.exporting ? "disabled" : ""}>${modal.exporting ? `${icon("loader", 14)} 正在生成…` : `${icon("fileDown", 14)} 导出 CSV`}</button>
        </div>
      </div>
    </dialog>
  `;
}

/* ------------------------------------------------------------------ dev panel */

function renderDevPanel() {
  return `
    ${
      state.devOpen
        ? `<div class="dev-panel" role="dialog" aria-label="原型控制">
            <h4>Prototype controls</h4>
            <div class="dev-section">
              <span class="dev-label">页面</span>
              <div class="dev-buttons">
                ${[
                  ["概览", "dashboard"],
                  ["域名", "domains"],
                  ["账号", "accounts"],
                  ["NS 变更", "wizard"],
                  ["登录", "login"],
                ]
                  .map(
                    ([label, page]) =>
                      `<button class="dev-btn ${state.route === page ? "active" : ""}" type="button" data-action="dev-page" data-page="${page}">${label}</button>`,
                  )
                  .join("")}
              </div>
            </div>
            <div class="dev-section">
              <span class="dev-label">数据状态</span>
              <div class="dev-buttons">
                ${[
                  ["默认", "default"],
                  ["加载", "loading"],
                  ["空", "empty"],
                  ["错误", "error"],
                ]
                  .map(
                    ([label, value]) =>
                      `<button class="dev-btn ${state.dev.dataMode === value ? "active" : ""}" type="button" data-action="dev-data" data-value="${value}">${label}</button>`,
                  )
                  .join("")}
              </div>
            </div>
            <div class="dev-section">
              <span class="dev-label">场景开关</span>
              <div class="dev-buttons">
                <button class="dev-btn ${state.dev.partialFailure ? "active" : ""}" type="button" data-action="dev-toggle" data-key="partialFailure">部分失败</button>
                <button class="dev-btn ${state.dev.readOnlyAll ? "active" : ""}" type="button" data-action="dev-toggle" data-key="readOnlyAll">全部只读</button>
                <button class="dev-btn ${state.dev.accountTestError ? "active" : ""}" type="button" data-action="dev-toggle" data-key="accountTestError">连接失败</button>
              </div>
            </div>
            <div class="dev-section">
              <span class="dev-label">重置</span>
              <div class="dev-buttons"><button class="dev-btn" type="button" data-action="dev-reset">重置演示</button></div>
              <div class="dev-note">原型控制不会进入生产实现。窄屏请用浏览器宽度 390 检查；表格在 800 以下转卡片。</div>
            </div>
          </div>`
        : ""
    }
  `;
}

/* ------------------------------------------------------------------ dialogs sync */

function syncDialogs() {
  const drawer = document.querySelector('dialog[data-dialog="drawer"]');
  if (drawer) {
    if (state.drawerDomainId && !drawer.open) {
      drawer.showModal();
      drawer.addEventListener("close", () => {
        if (state.drawerDomainId) {
          state.drawerDomainId = null;
          history.replaceState(null, "", "#/domains");
          render();
        }
      });
    }
  }

  const modal = document.querySelector('dialog[data-dialog="modal"]');
  if (modal) {
    if (state.modal && !modal.open) {
      modal.showModal();
      modal.addEventListener("close", () => {
        if (state.modal) {
          state.modal = null;
          render();
        }
      });
    }
  }

  document.querySelectorAll("dialog[data-dialog]").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        if (dialog.dataset.dialog === "drawer") closeDrawer();
        else {
          state.modal = null;
          render();
        }
      }
    });
  });
}

function syncCheckboxes() {
  const pageCheck = document.querySelector('[data-field="select-page"]');
  if (pageCheck) {
    const allFiltered = filteredDomains();
    const start = (state.domainFilters.page - 1) * state.domainFilters.pageSize;
    const pageItems = allFiltered.slice(start, start + state.domainFilters.pageSize);
    const eligible = pageItems.filter(isSelectable);
    const selected = eligible.filter((domain) => state.selectedDomainIds.has(domain.id));
    pageCheck.indeterminate = selected.length > 0 && selected.length < eligible.length;
  }
}

/* ------------------------------------------------------------------ event handlers */

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const actionTarget = target.closest("[data-action]");
  if (!actionTarget) {
    // close topbar user menu when clicking outside
    document.querySelectorAll(".topbar-user[open]").forEach((details) => {
      if (!details.contains(target)) details.removeAttribute("open");
    });
    return;
  }
  const action = actionTarget.dataset.action;
  if (action === "noop") return;
  event.preventDefault();

  switch (action) {
    case "nav": {
      const path = actionTarget.dataset.route;
      navigate(path, {
        resetWizard: actionTarget.dataset.resetWizard === "true" && state.route !== "wizard",
      });
      break;
    }
    case "toggle-sidebar":
      state.sidebarCollapsed = !state.sidebarCollapsed;
      render();
      break;
    case "toggle-mobile-nav":
      state.mobileNavOpen = !state.mobileNavOpen;
      document.body.classList.toggle("mobile-nav-open", state.mobileNavOpen);
      break;
    case "close-mobile-nav":
      state.mobileNavOpen = false;
      document.body.classList.remove("mobile-nav-open");
      break;
    case "open-drawer": {
      const id = actionTarget.dataset.id;
      if (id) openDrawer(id);
      break;
    }
    case "close-drawer":
      closeDrawer();
      break;
    case "toggle-card":
      state.openCardId =
        state.openCardId === actionTarget.dataset.id ? null : actionTarget.dataset.id;
      render();
      break;
    case "toggle-filter":
      state.ui.filterOpen = !state.ui.filterOpen;
      state.ui.displayOpen = false;
      if (state.ui.filterOpen) {
        state.ui.filterDraft = {
          provider: state.domainFilters.provider,
          accountId: state.domainFilters.accountId,
          status: state.domainFilters.status,
          expiry: state.domainFilters.expiry,
        };
      }
      render();
      break;
    case "cancel-filter":
      state.ui.filterOpen = false;
      render();
      break;
    case "apply-filter": {
      const draft = state.ui.filterDraft;
      state.domainFilters = {
        ...state.domainFilters,
        provider: draft.provider,
        accountId: draft.accountId,
        status: draft.status,
        expiry: draft.expiry,
        attention: false,
        page: 1,
      };
      state.selectedDomainIds.clear();
      state.ui.filterOpen = false;
      render();
      break;
    }
    case "remove-filter": {
      const key = actionTarget.dataset.key;
      state.domainFilters = { ...state.domainFilters, [key]: "", page: 1 };
      if (key === "q") state.domainFilters.q = "";
      state.selectedDomainIds.clear();
      render();
      break;
    }
    case "clear-filters":
      state.domainFilters = {
        q: "",
        provider: "",
        accountId: "",
        status: "",
        expiry: "",
        attention: false,
        sort: "name",
        order: "asc",
        page: 1,
        pageSize: state.domainFilters.pageSize,
      };
      state.ui.filterOpen = false;
      state.selectedDomainIds.clear();
      render();
      break;
    case "clear-search":
      state.domainFilters.q = "";
      state.domainFilters.page = 1;
      state.selectedDomainIds.clear();
      render();
      break;
    case "toggle-display":
      state.ui.displayOpen = !state.ui.displayOpen;
      state.ui.filterOpen = false;
      render();
      break;
    case "close-display":
      state.ui.displayOpen = false;
      render();
      break;
    case "reset-columns":
      state.ui.columns = {
        account: true,
        nameservers: true,
        autoRenew: true,
        locked: true,
        privacy: false,
      };
      saveTablePrefs();
      render();
      break;
    case "display-tab":
      state.ui.displayTab = actionTarget.dataset.tab ?? "columns";
      render();
      break;
    case "width-step": {
      const key = actionTarget.dataset.col;
      const delta = Number(actionTarget.dataset.delta) || 0;
      state.ui.columnWidths[key] = clampColumnWidth(key, state.ui.columnWidths[key] + delta);
      applyColumnWidthToDom(key);
      const input = document.querySelector(`[data-field="width-${key}"]`);
      if (input instanceof HTMLInputElement) input.value = String(state.ui.columnWidths[key]);
      saveTablePrefs();
      break;
    }
    case "reset-widths":
      state.ui.columnWidths = { ...DEFAULT_COLUMN_WIDTHS };
      saveTablePrefs();
      render();
      break;
    case "order-move": {
      const key = actionTarget.dataset.col;
      const direction = Number(actionTarget.dataset.direction) || 0;
      const index = state.ui.optionalOrder.indexOf(key);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= state.ui.optionalOrder.length) break;
      const next = [...state.ui.optionalOrder];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      state.ui.optionalOrder = next;
      saveTablePrefs();
      render();
      break;
    }
    case "reset-order":
      state.ui.optionalOrder = [...DEFAULT_OPTIONAL_ORDER];
      saveTablePrefs();
      render();
      break;
    case "reset-sort":
      state.domainFilters.sort = "name";
      state.domainFilters.order = "asc";
      state.domainFilters.page = 1;
      render();
      break;
    case "reset-table-prefs":
      resetTablePrefs();
      render();
      break;
    case "select-page-all": {
      const allFiltered = filteredDomains();
      const start = (state.domainFilters.page - 1) * state.domainFilters.pageSize;
      const pageItems = allFiltered
        .slice(start, start + state.domainFilters.pageSize)
        .filter(isSelectable);
      for (const domain of pageItems) state.selectedDomainIds.add(domain.id);
      render();
      break;
    }
    case "sort": {
      const key = actionTarget.dataset.sort;
      const current = state.domainFilters;
      if (current.sort === key) {
        state.domainFilters.order = current.order === "asc" ? "desc" : "asc";
      } else {
        state.domainFilters.sort = key;
        state.domainFilters.order = "asc";
      }
      state.domainFilters.page = 1;
      render();
      break;
    }
    case "set-page":
      state.domainFilters.page = Number(actionTarget.dataset.page) || 1;
      render();
      break;
    case "clear-selection":
      state.selectedDomainIds.clear();
      render();
      break;
    case "open-export":
      state.modal = {
        type: "export",
        scope: state.selectedDomainIds.size > 0 ? "selected" : "filtered",
        exporting: false,
      };
      render();
      break;
    case "export-confirm": {
      if (state.modal?.type !== "export" || state.modal.exporting) break;
      state.modal.exporting = true;
      render();
      setTimeout(() => {
        if (!state.modal || state.modal.type !== "export") return;
        const scope = state.modal.scope;
        const list =
          scope === "selected"
            ? domains.filter((domain) => state.selectedDomainIds.has(domain.id))
            : filteredDomains();
        const header = [
          "name",
          "unicode_name",
          "provider",
          "account",
          "status",
          "status_raw",
          "expires_at",
          "renewal_at",
          "auto_renew",
          "locked",
          "privacy",
          "nameservers",
          "last_synced_at",
        ];
        const rows = list.map((domain) =>
          [
            domain.name,
            domain.unicodeName ?? "",
            PROVIDERS[domain.provider]?.label ?? domain.provider,
            getAccount(domain.accountId)?.label ?? domain.accountLabel,
            STATUS_LABELS[domain.statusNorm] ?? domain.statusNorm,
            domain.statusRaw,
            domain.expiresAt ? formatDateShort(domain.expiresAt) : "",
            domain.renewalAt ? formatDateShort(domain.renewalAt) : "",
            domain.autoRenew ? "true" : "false",
            domain.locked ? "true" : "false",
            domain.privacy ? "true" : "false",
            domain.nameservers.map((ns) => ns.host).join("; "),
            domain.lastSyncedAt,
          ]
            .map(csvCell)
            .join(","),
        );
        const csv = `\uFEFF${header.join(",")}\n${rows.join("\n")}\n`;
        downloadFile(`domain-dashboard_domains_${todayStamp()}.csv`, csv, "text/csv;charset=utf-8");
        state.modal = null;
        render();
        showToast(
          "ok",
          `已导出 ${list.length.toLocaleString("zh-CN")} 个域名`,
          "文件名包含来源与运行时间。",
        );
      }, 400);
      break;
    }
    case "test-account": {
      const id = actionTarget.dataset.id;
      if (!id || state.testingAccountId) break;
      const account = getAccount(id);
      if (!account) break;
      state.testingAccountId = id;
      render();
      setTimeout(() => {
        const current = getAccount(id);
        if (!current) return;
        const failed = state.dev.accountTestError;
        current.status = failed ? "error" : "connected";
        current.lastCheckedAt = iso(new Date());
        state.testingAccountId = null;
        render();
        showToast(
          failed ? "bad" : "ok",
          failed ? "连接测试失败" : "连接正常",
          failed
            ? "Mock 模拟：注册商返回 401，凭据无效或已被吊销。"
            : `${current.label} · Mock 响应 128ms`,
        );
      }, 900);
      break;
    }
    case "open-account": {
      const mode = actionTarget.dataset.mode ?? "create";
      const id = actionTarget.dataset.id;
      const account = id ? getAccount(id) : null;
      state.modal = {
        type: "account",
        mode,
        accountId: id ?? null,
        form: {
          provider: account?.provider ?? "spaceship",
          label: account?.label ?? "",
          mode: account?.mode ?? "read_only",
          apiKey: "",
          apiSecret: "",
          writeConfirm: account?.mode === "read_write",
          testStatus: "idle",
          testMessage: "",
          testLatency: 0,
          testedAt: null,
        },
        errors: {},
      };
      state.lastFocusKey = id ? `account-edit-${id}` : "account-create";
      render();
      break;
    }
    case "close-modal":
      state.modal = null;
      render();
      break;
    case "modal-test-account": {
      if (state.modal?.type !== "account") break;
      const form = state.modal.form;
      form.testStatus = "testing";
      form.testMessage = "";
      updateAccountFormChrome();
      setTimeout(() => {
        if (state.modal?.type !== "account") return;
        const failed = state.dev.accountTestError;
        const current = state.modal.form;
        current.testStatus = failed ? "error" : "ok";
        current.testLatency = failed ? 960 : 128;
        current.testedAt = iso(new Date());
        current.testMessage = failed ? "Mock 模拟：注册商返回 401，凭据无效或已被吊销。" : "";
        updateAccountFormChrome();
      }, 850);
      break;
    }
    case "save-account": {
      if (state.modal?.type !== "account") break;
      const modal = state.modal;
      const form = modal.form;
      const editing = modal.mode === "edit";
      const credentialsChanged = form.apiKey.trim() !== "" || form.apiSecret.trim() !== "";
      const errors = {};
      if (!form.label.trim()) errors.label = "请填写账号标签。";
      if (!PROVIDERS[form.provider]?.available)
        errors.form = "该注册商尚未接入，请选择可用 provider。";
      if (form.mode === "read_write" && !form.writeConfirm) errors.form = "请勾选可写风险确认。";
      if (!editing && form.testStatus !== "ok") errors.form = "请先测试连接。";
      if (editing && credentialsChanged && form.testStatus !== "ok")
        errors.form = "凭据已修改，请重新测试连接。";
      if (Object.keys(errors).length > 0) {
        modal.errors = errors;
        render();
        break;
      }
      if (editing) {
        const account = getAccount(modal.accountId);
        if (!account) break;
        account.label = form.label.trim();
        account.mode = form.mode;
        account.lastCheckedAt = iso(new Date());
        domains.forEach((domain) => {
          if (domain.accountId === account.id) domain.accountLabel = account.label;
        });
        state.modal = null;
        render();
        showToast(
          "ok",
          "账号已更新",
          form.mode === "read_write" ? "此账号现在可以执行 NS 变更。" : "此账号现在为只读。",
        );
      } else {
        const account = {
          id: `acc-${Date.now()}`,
          provider: form.provider,
          label: form.label.trim(),
          mode: form.mode,
          status: "connected",
          lastCheckedAt: iso(new Date()),
          createdAt: iso(new Date()),
        };
        accounts.push(account);
        const startCount = domains.length;
        for (let index = 0; index < 60; index += 1) {
          domains.push(makeDomain(startCount + index, account));
        }
        state.dev.dataMode = "default";
        state.modal = null;
        render();
        showToast("ok", "账号已添加", `已导入 60 个 Mock 域名。`);
      }
      break;
    }
    case "quick-filter": {
      const filter = actionTarget.dataset.filter;
      state.domainFilters = {
        q: "",
        provider: "",
        accountId: "",
        status: "",
        expiry: "",
        attention: false,
        sort: "name",
        order: "asc",
        page: 1,
        pageSize: 25,
      };
      if (filter === "expiring") state.domainFilters.expiry = "30d";
      else if (filter === "expired") state.domainFilters.expiry = "expired";
      else if (filter === "unknown") state.domainFilters.status = "unknown";
      else if (filter === "attention") state.domainFilters.attention = true;
      state.selectedDomainIds.clear();
      navigate("/domains");
      break;
    }
    case "refresh-local":
      showToast("info", "已刷新本地数据", "只读取 SQLite，不触发注册商同步。");
      render();
      break;
    case "start-wizard":
      state.wizard = {
        ...state.wizard,
        step: 1,
        selectedIds: new Set(),
        preview: null,
        operation: null,
        confirm: false,
        error: "",
      };
      navigate("/nameservers/change");
      break;
    case "start-wizard-one": {
      const id = actionTarget.dataset.id;
      const domain = domains.find((item) => item.id === id);
      if (!domain || !isSelectable(domain)) break;
      state.wizard = {
        ...state.wizard,
        step: 1,
        selectedIds: new Set([id]),
        preview: null,
        operation: null,
        confirm: false,
        error: "",
      };
      state.drawerDomainId = null;
      navigate("/nameservers/change");
      break;
    }
    case "start-wizard-selected": {
      const ids = new Set(
        [...state.selectedDomainIds].filter((id) => {
          const domain = domains.find((item) => item.id === id);
          return domain && isSelectable(domain);
        }),
      );
      if (ids.size === 0) {
        showToast("bad", "没有可变更域名", "所选域名都属于只读账号。");
        break;
      }
      state.wizard = {
        ...state.wizard,
        step: 1,
        selectedIds: ids,
        preview: null,
        operation: null,
        confirm: false,
        error: "",
      };
      navigate("/nameservers/change");
      break;
    }
    case "wizard-select-all": {
      const query = state.wizard.search.trim().toLowerCase();
      const candidates = domains
        .filter((domain) => !query || domain.name.toLowerCase().includes(query))
        .filter(isSelectable);
      const next = new Set(state.wizard.selectedIds);
      for (const domain of candidates.slice(0, 50)) next.add(domain.id);
      state.wizard.selectedIds = next;
      render();
      break;
    }
    case "wizard-clear":
      state.wizard.selectedIds = new Set();
      render();
      break;
    case "wizard-next": {
      const selected = domains.filter((domain) => state.wizard.selectedIds.has(domain.id));
      const eligible = selected.filter(isSelectable);
      if (eligible.length === 0 || selected.length > 50) break;
      state.wizard.step = 2;
      state.wizard.targetErrors = {};
      state.wizard.generalError = "";
      render();
      break;
    }
    case "wizard-back":
      if (state.wizard.step === 1) break;
      state.wizard.step -= 1;
      state.wizard.targetErrors = {};
      state.wizard.generalError = "";
      render();
      break;
    case "wizard-add-ns":
      if (state.wizard.targets.length >= 6) break;
      state.wizard.targets.push("");
      render();
      break;
    case "wizard-remove-ns": {
      if (state.wizard.targets.length <= 2) break;
      const index = Number(actionTarget.dataset.index);
      state.wizard.targets.splice(index, 1);
      render();
      break;
    }
    case "wizard-preset": {
      const preset = NS_PRESETS.find((item) => item.label === actionTarget.dataset.preset);
      if (!preset) break;
      state.wizard.targets = [...preset.hosts];
      state.wizard.targetErrors = {};
      state.wizard.generalError = "";
      render();
      break;
    }
    case "wizard-preview": {
      const validation = validateNameservers(state.wizard.targets);
      state.wizard.targetErrors = validation.errors;
      state.wizard.generalError = validation.general;
      if (validation.general || Object.keys(validation.errors).length > 0) {
        render();
        break;
      }
      const preview = buildPreview(validation.normalized);
      if (!preview) break;
      state.wizard.preview = preview;
      state.wizard.step = 3;
      state.wizard.confirm = false;
      render();
      break;
    }
    case "wizard-execute": {
      if (!state.wizard.confirm || state.wizard.running) break;
      startOperation();
      break;
    }
    case "wizard-new":
      resetWizardState();
      render();
      break;
    case "wizard-return":
      state.selectedDomainIds.clear();
      navigate("/domains");
      break;
    case "wizard-retry-failed": {
      const failedIds = (state.wizard.operation?.items ?? [])
        .filter((item) => item.status === "failed" || item.status === "unknown")
        .map((item) => item.id);
      if (failedIds.length === 0) break;
      state.wizard.step = 1;
      state.wizard.selectedIds = new Set(failedIds);
      state.wizard.preview = null;
      state.wizard.operation = null;
      state.wizard.confirm = false;
      state.wizard.error = "";
      render();
      break;
    }
    case "copy-domain": {
      const domain = domains.find((item) => item.id === actionTarget.dataset.id);
      if (domain) copyText(domain.name);
      break;
    }
    case "copy-text":
      copyText(actionTarget.dataset.text ?? "");
      break;
    case "login-mode":
      state.login.mode = state.login.mode === "login" ? "setup" : "login";
      state.login.error = "";
      state.login.password = "";
      state.login.confirm = "";
      render();
      break;
    case "logout":
      state.loggedIn = false;
      state.login = { mode: "login", password: "", confirm: "", error: "" };
      navigate("/login");
      render();
      break;
    case "dismiss-toast":
      state.toasts = state.toasts.filter((toast) => toast.id !== actionTarget.dataset.id);
      renderToasts();
      break;
    case "toggle-dev":
      state.devOpen = !state.devOpen;
      render();
      break;
    case "dev-page": {
      const page = actionTarget.dataset.page;
      if (page === "wizard") {
        resetWizardState();
        navigate("/nameservers/change");
      } else if (page === "login") {
        navigate("/login");
      } else {
        navigate(page === "dashboard" ? "/" : `/${page}`);
      }
      break;
    }
    case "dev-data":
      state.dev.dataMode = actionTarget.dataset.value;
      render();
      break;
    case "dev-toggle": {
      const key = actionTarget.dataset.key;
      state.dev[key] = !state.dev[key];
      render();
      break;
    }
    case "dev-reset":
      state.dev = {
        dataMode: "default",
        partialFailure: false,
        readOnlyAll: false,
        accountTestError: false,
      };
      state.domainFilters = {
        q: "",
        provider: "",
        accountId: "",
        status: "",
        expiry: "",
        attention: false,
        sort: "name",
        order: "asc",
        page: 1,
        pageSize: 25,
      };
      state.selectedDomainIds.clear();
      state.openCardId = null;
      state.drawerDomainId = null;
      state.modal = null;
      state.ui.filterOpen = false;
      state.ui.displayOpen = false;
      state.ui.displayTab = "columns";
      resetTablePrefs();
      state.operations = [];
      resetWizardState();
      state.toasts = [];
      renderToasts();
      navigate("/");
      break;
    default:
      break;
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (
    !(
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    )
  )
    return;
  const field = target.dataset.field;
  if (!field) return;

  if (field === "domain-search") {
    state.domainFilters.q = target.value;
    state.domainFilters.page = 1;
    state.selectedDomainIds.clear();
    scheduleSearchRender("domain-search");
    return;
  }
  if (field === "global-search") {
    return;
  }
  if (field === "filter-provider") state.ui.filterDraft.provider = target.value;
  else if (field === "filter-account") state.ui.filterDraft.accountId = target.value;
  else if (field === "filter-status") state.ui.filterDraft.status = target.value;
  else if (field === "filter-expiry") state.ui.filterDraft.expiry = target.value;
  else if (field === "wizard-search") {
    state.wizard.search = target.value;
    scheduleSearchRender("wizard-search");
  } else if (field === "wizard-ns") {
    const index = Number(target.dataset.index);
    state.wizard.targets[index] = target.value;
    state.wizard.targetErrors[index] = "";
    updateNsError(index);
  } else if (field === "account-label") {
    if (state.modal?.type === "account") {
      state.modal.form.label = target.value;
      updateAccountFormChrome();
    }
  } else if (field === "account-apiKey") {
    if (state.modal?.type === "account") {
      state.modal.form.apiKey = target.value;
      state.modal.form.testStatus = "idle";
      state.modal.form.testedAt = null;
      updateAccountFormChrome();
    }
  } else if (field === "account-apiSecret") {
    if (state.modal?.type === "account") {
      state.modal.form.apiSecret = target.value;
      state.modal.form.testStatus = "idle";
      state.modal.form.testedAt = null;
      updateAccountFormChrome();
    }
  } else if (field === "account-provider") {
    if (state.modal?.type === "account") {
      state.modal.form.provider = target.value;
      state.modal.form.testStatus = "idle";
      state.modal.form.testedAt = null;
      updateAccountFormChrome();
    }
  } else if (field === "login-password") {
    state.login.password = target.value;
  } else if (field === "login-confirm") {
    state.login.confirm = target.value;
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
  const field = target.dataset.field;
  if (!field) return;

  if (field === "select-page") {
    const allFiltered = filteredDomains();
    const start = (state.domainFilters.page - 1) * state.domainFilters.pageSize;
    const pageItems = allFiltered
      .slice(start, start + state.domainFilters.pageSize)
      .filter(isSelectable);
    if (target.checked) {
      pageItems.forEach((domain) => {
        state.selectedDomainIds.add(domain.id);
      });
    } else {
      pageItems.forEach((domain) => {
        state.selectedDomainIds.delete(domain.id);
      });
    }
    render();
  } else if (field === "select-row") {
    const id = target.dataset.id;
    if (target.checked) state.selectedDomainIds.add(id);
    else state.selectedDomainIds.delete(id);
    render();
  } else if (field === "page-size") {
    state.domainFilters.pageSize = Number(target.value);
    state.domainFilters.page = 1;
    render();
  } else if (field.startsWith("column-")) {
    const key = field.slice("column-".length);
    if (Object.hasOwn(state.ui.columns, key)) {
      state.ui.columns[key] = target.checked;
      saveTablePrefs();
      render();
    }
  } else if (field === "density") {
    state.ui.density = target.value === "compact" ? "compact" : "comfortable";
    saveTablePrefs();
    render();
  } else if (field === "header-lines") {
    state.ui.headerLines = target.value === "full" ? "full" : "handles";
    saveTablePrefs();
    render();
  } else if (field.startsWith("width-")) {
    const key = field.slice("width-".length);
    state.ui.columnWidths[key] = clampColumnWidth(key, target.value);
    applyColumnWidthToDom(key);
    saveTablePrefs();
  } else if (field === "mobile-sort") {
    const [sort, order] = target.value.split(":");
    state.domainFilters.sort = sort || "name";
    state.domainFilters.order = order === "desc" ? "desc" : "asc";
    state.domainFilters.page = 1;
    render();
  } else if (field === "wizard-domain") {
    const id = target.dataset.id;
    if (target.checked) state.wizard.selectedIds.add(id);
    else state.wizard.selectedIds.delete(id);
    render();
  } else if (field === "wizard-confirm") {
    state.wizard.confirm = target.checked;
    render();
  } else if (field === "account-mode") {
    if (state.modal?.type === "account") {
      state.modal.form.mode = target.value;
      if (target.value === "read_only") state.modal.form.writeConfirm = false;
      render();
    }
  } else if (field === "account-write-confirm") {
    if (state.modal?.type === "account") {
      state.modal.form.writeConfirm = target.checked;
      updateAccountFormChrome();
    }
  } else if (field === "export-scope") {
    if (state.modal?.type === "export") {
      state.modal.scope = target.value;
      render();
    }
  } else if (field === "login-password" || field === "login-confirm") {
    // handled by input
  }
});

document.addEventListener("pointerdown", (event) => {
  const target = event.target instanceof Element ? event.target.closest("[data-resizer]") : null;
  if (!target) return;
  event.preventDefault();
  const key = target.dataset.resizer;
  if (!key) return;
  const startX = event.clientX;
  const startWidth = state.ui.columnWidths[key];
  let currentWidth = startWidth;

  target.focus({ preventScroll: true });
  document.body.classList.add("col-resizing");
  try {
    target.setPointerCapture(event.pointerId);
  } catch {
    /* pointer capture may be unavailable */
  }

  const onMove = (moveEvent) => {
    currentWidth = clampColumnWidth(key, startWidth + moveEvent.clientX - startX);
    state.ui.columnWidths[key] = currentWidth;
    applyColumnWidthToDom(key);
  };
  const finish = () => {
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", finish);
    document.removeEventListener("pointercancel", finish);
    document.body.classList.remove("col-resizing");
    state.ui.columnWidths[key] = clampColumnWidth(key, currentWidth);
    applyColumnWidthToDom(key);
    saveTablePrefs();
    render();
  };

  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", finish);
});

document.addEventListener("keydown", (event) => {
  const resizer = event.target instanceof Element ? event.target.closest("[data-resizer]") : null;
  if (resizer) {
    const key = resizer.dataset.resizer;
    const column = columnConfig(key);
    if (!key || !column) return;
    if (["ArrowLeft", "ArrowRight", "Home", "End", "Enter"].includes(event.key)) {
      event.preventDefault();
      const step = event.shiftKey ? 32 : 8;
      let width = state.ui.columnWidths[key];
      if (event.key === "ArrowLeft") width -= step;
      else if (event.key === "ArrowRight") width += step;
      else if (event.key === "Home") width = column.min;
      else if (event.key === "End") width = column.max;
      else if (event.key === "Enter") width = column.width;
      state.ui.columnWidths[key] = clampColumnWidth(key, width);
      applyColumnWidthToDom(key);
      saveTablePrefs();
      render();
      return;
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    const input = document.querySelector('[data-field="global-search"]');
    if (input instanceof HTMLInputElement) input.focus();
  }
  if (event.key === "Enter") {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.dataset.field === "global-search") {
      event.preventDefault();
      state.domainFilters.q = target.value;
      state.domainFilters.page = 1;
      state.domainFilters.attention = false;
      state.selectedDomainIds.clear();
      navigate("/domains");
    }
  }
  if (event.key === "Escape") {
    if (state.ui.filterOpen || state.ui.displayOpen) {
      state.ui.filterOpen = false;
      state.ui.displayOpen = false;
      render();
    }
    if (state.mobileNavOpen) {
      state.mobileNavOpen = false;
      document.body.classList.remove("mobile-nav-open");
    }
  }
});

document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.dataset.form === "login") {
    event.preventDefault();
    submitLogin();
  }
  if (form.dataset.form === "account") {
    event.preventDefault();
  }
});

window.addEventListener("hashchange", () => {
  applyHash();
  render();
});

/* ------------------------------------------------------------------ helpers */

let searchTimer = null;
function scheduleSearchRender(focusKey) {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const active = document.activeElement;
    const start = active instanceof HTMLInputElement ? active.selectionStart : null;
    render();
    const input = document.querySelector(`[data-focus-key="${focusKey}"]`);
    if (input instanceof HTMLInputElement) {
      input.focus({ preventScroll: true });
      if (start !== null) input.setSelectionRange(start, start);
    }
    void focusKey;
  }, 140);
}

function updateNsError(index) {
  const input = document.querySelector(`[data-field="wizard-ns"][data-index="${index}"]`);
  if (!(input instanceof HTMLInputElement)) return;
  const error = input.parentElement?.querySelector(".field-error");
  if (error) error.textContent = "";
  input.setAttribute("aria-invalid", "false");
}

function updateAccountFormChrome() {
  const modal = state.modal;
  if (modal?.type !== "account") return;
  const form = modal.form;
  const editing = modal.mode === "edit";
  const credentialsChanged = form.apiKey.trim() !== "" || form.apiSecret.trim() !== "";
  const saveDisabled =
    !form.label.trim() ||
    (form.mode === "read_write" && !form.writeConfirm) ||
    (!editing && form.testStatus !== "ok") ||
    (editing && credentialsChanged && form.testStatus !== "ok");
  const saveButton = document.querySelector("[data-save-account]");
  if (saveButton instanceof HTMLButtonElement) saveButton.disabled = saveDisabled;
  const reason = document.querySelector("[data-save-reason]");
  if (reason)
    reason.textContent = saveDisabled ? saveReason(form, editing, credentialsChanged) : "";
  const testResult = document.querySelector("[data-test-result]");
  if (testResult) testResult.innerHTML = renderTestResult(form);
  const testButton = document.querySelector('[data-action="modal-test-account"]');
  if (testButton instanceof HTMLButtonElement) {
    testButton.disabled = form.testStatus === "testing";
    testButton.innerHTML =
      form.testStatus === "testing" ? `${icon("loader", 14)} 测试中…` : "测试连接";
  }
}

function validateNameservers(targets) {
  const errors = {};
  let general = "";
  if (targets.length < 2) general = "至少需要 2 个名称服务器。";
  if (targets.length > 6) general = "最多允许 6 个名称服务器。";
  const seen = new Map();
  const normalized = [];
  targets.forEach((raw, index) => {
    const value = raw.trim().toLowerCase().replace(/\.$/, "");
    if (!value) {
      errors[index] = "请填写名称服务器。";
      return;
    }
    const fqdn = /^(?=.{1,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
    if (!fqdn.test(value)) {
      errors[index] = "请输入合法 FQDN，例如 ns1.example.com；不接受 IP。";
      return;
    }
    if (seen.has(value)) {
      errors[index] = "名称服务器不能重复。";
      return;
    }
    seen.set(value, index);
    normalized.push(value);
  });
  if (normalized.length < 2 && !general) general = "至少需要 2 个合法名称服务器。";
  if (normalized.length > 6) general = "最多允许 6 个名称服务器。";
  return { normalized, errors, general };
}

function buildPreview(targets) {
  const selected = domains.filter((domain) => state.wizard.selectedIds.has(domain.id));
  if (selected.length === 0) return null;
  const targetSet = new Set(targets);
  const items = selected.map((domain) => {
    const current = domain.nameservers.map((ns) => ns.host.toLowerCase());
    const added = targets.filter((host) => !current.includes(host));
    const removed = current.filter((host) => !targetSet.has(host));
    const eligible = isSelectable(domain);
    const riskCodes = [];
    if (!eligible) riskCodes.push("READ_ONLY_ACCOUNT");
    if (["suspended", "pending_verification", "grace", "redemption"].includes(domain.statusNorm)) {
      riskCodes.push("ABNORMAL_STATUS");
    }
    if (added.length === 0 && removed.length === 0) riskCodes.push("ALREADY_MATCHING");
    return {
      domainId: domain.id,
      id: domain.id,
      name: domain.name,
      accountLabel: domain.accountLabel,
      provider: domain.provider,
      statusNorm: domain.statusNorm,
      currentNameservers: current,
      targetNameservers: targets,
      added,
      removed,
      eligible,
      riskCodes,
    };
  });
  const eligibleItems = items.filter((item) => item.eligible);
  const readOnlyItems = items.filter((item) => item.riskCodes.includes("READ_ONLY_ACCOUNT"));
  const abnormalItems = items.filter((item) => item.riskCodes.includes("ABNORMAL_STATUS"));
  const matchingItems = items.filter((item) => item.riskCodes.includes("ALREADY_MATCHING"));
  const risks = [];
  if (readOnlyItems.length > 0) {
    risks.push({
      code: "READ_ONLY_ACCOUNT",
      title: `${readOnlyItems.length} 个域名属于只读账号`,
      message: readOnlyItems.map((item) => item.name).join("、"),
    });
  }
  if (abnormalItems.length > 0) {
    risks.push({
      code: "ABNORMAL_STATUS",
      title: `${abnormalItems.length} 个域名处于异常状态`,
      message: "停用、待验证、宽限或赎回状态的域名可能被注册商拒绝变更。执行结果会逐条标记。",
    });
  }
  if (matchingItems.length > 0) {
    risks.push({
      code: "ALREADY_MATCHING",
      title: `${matchingItems.length} 个域名已经是目标 NS`,
      message: "这些域名仍会进入回读，但不会产生实际变化。",
    });
  }
  return {
    id: `preview-${Date.now()}`,
    expiresAt: iso(Date.now() + 10 * 60_000),
    targetNameservers: targets,
    items,
    summary: {
      requested: items.length,
      eligible: eligibleItems.length,
      ineligible: readOnlyItems.length,
      alreadyMatching: matchingItems.length,
      riskCount: risks.length,
    },
    risks,
  };
}

function startOperation() {
  const preview = state.wizard.preview;
  if (!preview) return;
  const items = preview.items
    .filter((item) => item.eligible)
    .map((item, index) => {
      let failure = null;
      if (["suspended", "pending_verification", "grace", "redemption"].includes(item.statusNorm)) {
        failure = "域名处于异常状态，注册商拒绝修改名称服务器。";
      } else if (state.dev.partialFailure && index === 2) {
        failure = "Mock 模拟：注册商返回 429，已按账号限流。";
      }
      return {
        id: item.id,
        name: item.name,
        status: "queued",
        readback: null,
        errorMessage: null,
        failure,
        unknown: state.dev.partialFailure && index === 4,
        targetNameservers: preview.targetNameservers,
      };
    });

  state.wizard.operation = {
    id: `op-${Date.now()}`,
    status: "running",
    createdAt: iso(new Date()),
    startedAt: iso(new Date()),
    finishedAt: null,
    items,
    processed: 0,
    statusLabel: "执行中",
  };
  state.wizard.step = 4;
  state.wizard.running = true;
  state.wizard.focusResult = true;
  render();
  processOperation(0);
}

function processOperation(index) {
  const operation = state.wizard.operation;
  if (!operation) return;
  if (index >= operation.items.length) {
    const summary = operationSummary(operation);
    operation.status =
      summary.failed === 0 && summary.unknown === 0
        ? "succeeded"
        : summary.succeeded === 0
          ? "failed"
          : "partial";
    operation.statusLabel =
      operation.status === "succeeded"
        ? "成功"
        : operation.status === "partial"
          ? "部分成功"
          : "失败";
    operation.finishedAt = iso(new Date());
    state.wizard.running = false;
    for (const item of operation.items) {
      state.operations.push({
        id: operation.id,
        domainId: item.id,
        status: operation.status,
        statusLabel: operation.statusLabel,
        createdAt: operation.createdAt,
      });
    }
    if (state.route === "wizard") render();
    showToast(
      operation.status === "succeeded" ? "ok" : operation.status === "partial" ? "info" : "bad",
      operation.status === "succeeded"
        ? "名称服务器变更完成"
        : operation.status === "partial"
          ? "变更部分成功"
          : "变更失败",
      operation.status === "succeeded"
        ? `${operation.items.length} 个域名已完成回读。`
        : "查看结果页中的失败项与错误，失败项可以重试。",
    );
    return;
  }

  const item = operation.items[index];
  item.status = "running";
  operation.processed = index;
  if (state.route === "wizard") render();

  setTimeout(() => {
    if (item.failure) {
      item.status = "failed";
      item.errorMessage = item.failure;
    } else if (item.unknown) {
      item.status = "unknown";
      item.errorMessage = "写入后回读超时，结果未知。请到注册商后台核对。";
    } else {
      item.status = "succeeded";
      item.readback = item.targetNameservers;
      const domain = domains.find((candidate) => candidate.id === item.id);
      if (domain) {
        domain.nameservers = item.targetNameservers.map((host) => ({ host, provider: "mock" }));
      }
    }
    operation.processed = index + 1;
    if (state.route === "wizard") render();
    processOperation(index + 1);
  }, 320);
}

function operationSummary(operation) {
  const summary = { succeeded: 0, failed: 0, unknown: 0 };
  for (const item of operation.items) {
    if (item.status === "succeeded") summary.succeeded += 1;
    else if (item.status === "failed") summary.failed += 1;
    else if (item.status === "unknown") summary.unknown += 1;
  }
  return summary;
}

function copyText(text) {
  if (!text) return;
  const done = () => showToast("ok", "已复制", text);
  if (navigator.clipboard?.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(done)
      .catch(() => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}

function fallbackCopy(text, done) {
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand("copy");
    done();
  } catch {
    showToast("bad", "复制失败", "请手动选择文本复制。");
  } finally {
    area.remove();
  }
}

function submitLogin() {
  const login = state.login;
  if (login.mode === "setup") {
    if (login.password.length < 10) {
      login.error = "密码至少需要 10 个字符。";
      render();
      return;
    }
    if (login.password !== login.confirm) {
      login.error = "两次输入的密码不一致。";
      render();
      return;
    }
  }
  state.loggedIn = true;
  state.login = { mode: "login", password: "", confirm: "", error: "" };
  navigate("/");
  showToast("ok", "已登录", "欢迎回到本地域名控制台。");
}

/* ------------------------------------------------------------------ init */

const narrowMedia = window.matchMedia("(max-width: 800px)");
narrowMedia.addEventListener("change", (event) => {
  state.isNarrow = event.matches;
  render();
});

applyHash();
render();
