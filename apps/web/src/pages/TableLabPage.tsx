import { Table } from "@cloudflare/kumo/components/table";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { ColumnResizer } from "../components/table/ColumnResizer.js";
import {
  FillerBodyCell,
  FillerHeaderCell,
  ResizableColgroup,
} from "../components/table/TableParts.js";
import { Icon } from "../lib/icons.js";
import { clampColumnWidth, defaultColumnWidths, tableMinWidth } from "../lib/table-geometry.js";
import "./table-lab.css";

type Variant = "kumo" | "custom";
type Profile = "base" | "find" | "operate" | "workbench";
type Status = "active" | "expiring" | "expired";
type ColumnKey =
  "domain" | "status" | "expiry" | "provider" | "account" | "nameservers" | "autoRenew" | "locked";

interface LabRow {
  id: string;
  name: string;
  status: Status;
  expiresAt: string;
  days: number;
  provider: string;
  account: string;
  nameservers: string[];
  autoRenew: boolean;
  locked: boolean;
  readOnly: boolean;
}

interface LabColumn {
  key: ColumnKey;
  label: string;
  width: number;
  min: number;
  max: number;
  sortKey?: "name" | "expiresAt" | "provider";
}

const PAGE_SIZE = 8;
const SELECT_WIDTH = 44;
const ACTIONS_WIDTH = 76;

const COLUMNS: LabColumn[] = [
  { key: "domain", label: "域名", width: 230, min: 160, max: 420, sortKey: "name" },
  { key: "status", label: "状态", width: 108, min: 90, max: 160 },
  { key: "expiry", label: "到期", width: 116, min: 100, max: 180, sortKey: "expiresAt" },
  { key: "provider", label: "注册商", width: 112, min: 100, max: 180, sortKey: "provider" },
  { key: "account", label: "账号", width: 140, min: 110, max: 240 },
  { key: "nameservers", label: "名称服务器", width: 180, min: 140, max: 320 },
  { key: "autoRenew", label: "自动续费", width: 88, min: 76, max: 120 },
  { key: "locked", label: "锁定", width: 78, min: 70, max: 110 },
];

const NAMES = [
  "amber-cloud.net",
  "amber-house.org",
  "amber-hub.com",
  "amber-labs.com",
  "amber-network.com",
  "amber-path.com",
  "amber-stack.net",
  "amber-systems.com",
  "amber-systems.org",
  "amber-ventures.io",
  "amber-works.com",
  "amber-zone.com",
  "arc-co.io",
  "arc-design.net",
  "arc-digital.com",
  "arc-field.net",
  "arc-group.org",
  "arc-labs.net",
  "arc-partners.co",
  "arc-point.com",
  "arc-stack.net",
  "arc-supply.com",
  "arc-ventures.com",
  "arc-zone.com",
];

const PROVIDERS = ["Spaceship", "OpenProvider", "Hostinger"];
const ACCOUNTS = ["个人主账号", "投资组合", "建站项目"];
const STATUS_LABELS: Record<Status, string> = {
  active: "正常",
  expiring: "即将到期",
  expired: "已过期",
};

const ROWS: LabRow[] = NAMES.map((name, index) => {
  const status: Status = index % 9 === 4 ? "expiring" : index % 11 === 8 ? "expired" : "active";
  return {
    id: `lab-${index}`,
    name,
    status,
    expiresAt:
      index % 11 === 8
        ? "2026-10-13"
        : `2027-${String((index % 9) + 1).padStart(2, "0")}-${String((index % 24) + 1).padStart(2, "0")}`,
    days: status === "expired" ? 61 : status === "expiring" ? 6 : 88 + index * 17,
    provider: PROVIDERS[index % PROVIDERS.length] ?? "Spaceship",
    account: ACCOUNTS[index % ACCOUNTS.length] ?? "个人主账号",
    nameservers: [
      index % 3 === 0
        ? "ns1.olddns.net"
        : index % 3 === 1
          ? "ns1.northwind-dns.com"
          : "ns1.edgehost.net",
      "ns2.northwind-dns.com",
    ],
    autoRenew: index % 4 !== 2,
    locked: index % 5 !== 3,
    readOnly: index === 3 || index === 13,
  };
});

const PROFILE_META: Record<
  Profile,
  {
    label: string;
    subtitle: string;
    description: string;
    capabilities: string[];
    omitted: string[];
    checks: string[];
  }
> = {
  base: {
    label: "基础表",
    subtitle: "高性能只读",
    description: "只保留必要列、行分隔和表内横滚；不挂选择、批量、列宽。",
    capabilities: ["语义 table / th scope", "空态、错误态、加载态", "表内横向滚动"],
    omitted: ["搜索与筛选", "复选框与批量条", "列宽、列显隐与列顺序"],
    checks: ["数据正确，页面不横溢", "行高稳定，长域名可截断", "不实例化选择与列宽状态"],
  },
  find: {
    label: "查找表",
    subtitle: "日常列表",
    description: "在基础表上增加搜索、筛选、排序、分页和结果计数。",
    capabilities: ["搜索与状态筛选", "排序与当前页高亮", "分页与结果计数"],
    omitted: ["复选框与批量条", "列宽与列显隐", "行内编辑"],
    checks: ["搜索/筛选后结果与计数一致", "查询变化回第 1 页", "排序状态有 aria-sort"],
  },
  operate: {
    label: "操作表",
    subtitle: "批量任务",
    description: "增加选择、粘性选择列、粘性操作列和底部批量条。",
    capabilities: ["复选框与部分选中", "粘性选择/操作列", "批量条与范围说明"],
    omitted: ["列宽与列显隐", "行内编辑与草稿", "虚拟化"],
    checks: ["本页/全部匹配范围清楚", "只读行禁用选择并说明原因", "批量条不推动行、不遮最后一行"],
  },
  workbench: {
    label: "工作台表",
    subtitle: "高密度操作",
    description: "在操作表上增加精确列宽、列显隐和高密度操作。",
    capabilities: ["精确列宽 + 填充列", "列显隐", "粘性操作列与行操作"],
    omitted: ["行内编辑与草稿（当前数据量不需要）", "虚拟化（1,000 行以内不做）", "保存视图"],
    checks: [
      "拖动只改被拖列，其他列 delta 为 0",
      "刷新后宽度与存储值一致",
      "列显隐不丢选择与分页状态",
    ],
  },
};

function columnsFor(profile: Profile, optional: Record<string, boolean>): LabColumn[] {
  const keys: ColumnKey[] = ["domain", "status", "expiry", "provider"];
  if (profile !== "base") keys.push("account");
  if (profile === "operate" || profile === "workbench") keys.push("nameservers");
  if (profile === "workbench") {
    if (optional.nameservers) {
      if (!keys.includes("nameservers")) keys.push("nameservers");
    } else {
      const index = keys.indexOf("nameservers");
      if (index >= 0) keys.splice(index, 1);
    }
    if (optional.autoRenew) keys.push("autoRenew");
    if (optional.locked) keys.push("locked");
  }
  return keys.flatMap((key) => {
    const column = COLUMNS.find((item) => item.key === key);
    return column ? [column] : [];
  });
}

function statusClass(status: Status) {
  return status === "active" ? "is-active" : status === "expiring" ? "is-expiring" : "is-expired";
}

function CellValue({ row, column }: { row: LabRow; column: LabColumn }) {
  switch (column.key) {
    case "domain":
      return <span className="lab-domain">{row.name}</span>;
    case "status":
      return (
        <span className={`lab-status ${statusClass(row.status)}`}>{STATUS_LABELS[row.status]}</span>
      );
    case "expiry":
      return (
        <span className="lab-expiry">
          {row.expiresAt}
          <small>{row.status === "expired" ? `已过期 ${row.days} 天` : `${row.days} 天后`}</small>
        </span>
      );
    case "provider":
      return <span className="lab-provider">{row.provider}</span>;
    case "account":
      return <span className="lab-muted">{row.account}</span>;
    case "nameservers":
      return (
        <span className="lab-mono" title={row.nameservers.join(", ")}>
          {row.nameservers[0]}
          <span className="lab-muted"> +{row.nameservers.length - 1}</span>
        </span>
      );
    case "autoRenew":
      return <span className="lab-bool">{row.autoRenew ? "开启" : "关闭"}</span>;
    case "locked":
      return <span className="lab-bool">{row.locked ? "已锁" : "未锁"}</span>;
  }
  return null;
}

function SortMark({ active, direction }: { active: boolean; direction: "asc" | "desc" }) {
  if (!active) return <span className="lab-sort-mark">↕</span>;
  return <span className="lab-sort-mark is-active">{direction === "asc" ? "↑" : "↓"}</span>;
}

function Toolbar({
  profile,
  query,
  status,
  onQuery,
  onStatus,
  count,
  optional,
  onOptional,
}: {
  profile: Profile;
  query: string;
  status: Status | "all";
  onQuery: (value: string) => void;
  onStatus: (value: Status | "all") => void;
  count: number;
  optional: Record<string, boolean>;
  onOptional: (key: string, value: boolean) => void;
}) {
  if (profile === "base") return null;
  return (
    <div className="lab-toolbar">
      <label className="lab-search">
        <Icon name="search" size={14} />
        <span className="sr-only">搜索域名</span>
        <input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="搜索域名"
        />
      </label>
      <select
        className="lab-select"
        aria-label="筛选状态"
        value={status}
        onChange={(event) => onStatus(event.target.value as Status | "all")}
      >
        <option value="all">全部状态</option>
        <option value="active">正常</option>
        <option value="expiring">即将到期</option>
        <option value="expired">已过期</option>
      </select>
      {profile === "workbench" ? (
        <fieldset className="lab-optional">
          <legend className="sr-only">可见列</legend>
          <span>列</span>
          {(["nameservers", "autoRenew", "locked"] as const).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={optional[key] ?? false}
                onChange={(event) => onOptional(key, event.target.checked)}
              />
              {key === "nameservers" ? "名称服务器" : key === "autoRenew" ? "自动续费" : "锁定"}
            </label>
          ))}
        </fieldset>
      ) : null}
      <span className="lab-count">共 {count} 个域名</span>
    </div>
  );
}

function Pager({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="lab-pager">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ‹
      </button>
      <span>
        {page} / {totalPages}
      </span>
      <button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        ›
      </button>
    </div>
  );
}

function KumoResizeHandle({
  column,
  width,
  onChange,
}: {
  column: LabColumn;
  width: number;
  onChange: (value: number) => void;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  return (
    <Table.ResizeHandle
      aria-label={`调整${column.label}列宽`}
      title={`拖动调整${column.label}列宽`}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (drag.current) onChange(drag.current.width + event.clientX - drag.current.x);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        if (drag.current) onChange(drag.current.width);
        drag.current = null;
      }}
    />
  );
}

function KumoTable({
  rows,
  columns,
  widths,
  profile,
  selected,
  allSelected,
  someSelected,
  onTogglePage,
  onToggleRow,
  onWidth,
  sort,
  onSort,
  onOpen,
}: {
  rows: LabRow[];
  columns: LabColumn[];
  widths: Record<ColumnKey, number>;
  profile: Profile;
  selected: Set<string>;
  allSelected: boolean;
  someSelected: boolean;
  onTogglePage: () => void;
  onToggleRow: (id: string) => void;
  onWidth: (key: ColumnKey, value: number) => void;
  sort: { key: "name" | "expiresAt" | "provider"; direction: "asc" | "desc" } | null;
  onSort: (key: "name" | "expiresAt" | "provider") => void;
  onOpen: (row: LabRow) => void;
}) {
  const selection = profile === "operate" || profile === "workbench";
  const actions = selection;
  const resizable = profile === "workbench";
  const fixedWidth = (selection ? SELECT_WIDTH : 0) + (actions ? ACTIONS_WIDTH : 0);
  return (
    <div className="lab-kumo-scroll">
      <Table layout="fixed" style={{ minWidth: tableMinWidth(columns, widths, fixedWidth) }}>
        <ResizableColgroup
          columns={columns}
          widths={widths}
          leadingWidth={selection ? SELECT_WIDTH : undefined}
          trailingWidth={actions ? ACTIONS_WIDTH : undefined}
        />
        <Table.Header>
          <Table.Row>
            {selection ? (
              <Table.CheckHead
                checked={allSelected}
                indeterminate={someSelected && !allSelected}
                onCheckedChange={onTogglePage}
                label="选择本页可变更域名"
              />
            ) : null}
            {columns.map((column) => {
              const active = column.sortKey === sort?.key;
              return (
                <Table.Head
                  key={column.key}
                  aria-sort={
                    active ? (sort?.direction === "asc" ? "ascending" : "descending") : undefined
                  }
                >
                  {column.sortKey ? (
                    <button
                      type="button"
                      className="lab-sort"
                      onClick={() => {
                        if (column.sortKey) onSort(column.sortKey);
                      }}
                    >
                      {column.label}
                      <SortMark active={active} direction={sort?.direction ?? "asc"} />
                    </button>
                  ) : (
                    column.label
                  )}
                  {resizable ? (
                    <KumoResizeHandle
                      column={column}
                      width={widths[column.key]}
                      onChange={(value) => onWidth(column.key, value)}
                    />
                  ) : null}
                </Table.Head>
              );
            })}
            <Table.Head className="lab-filler" />
            {actions ? (
              <Table.Head sticky="right">
                <span className="sr-only">操作</span>
              </Table.Head>
            ) : null}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row key={row.id} variant={selected.has(row.id) ? "selected" : "default"}>
              {selection ? (
                <Table.CheckCell
                  checked={selected.has(row.id)}
                  onCheckedChange={() => onToggleRow(row.id)}
                  label={`选择 ${row.name}`}
                  disabled={row.readOnly}
                />
              ) : null}
              {columns.map((column) => (
                <Table.Cell key={column.key}>
                  <CellValue row={row} column={column} />
                </Table.Cell>
              ))}
              <Table.Cell className="lab-filler" />
              {actions ? (
                <Table.Cell sticky="right" className="lab-actions-cell">
                  <button
                    type="button"
                    className="lab-row-action"
                    aria-label={`查看 ${row.name}`}
                    onClick={() => onOpen(row)}
                  >
                    查看
                  </button>
                  <button
                    type="button"
                    className="lab-row-action"
                    aria-label={`变更 ${row.name} 名称服务器`}
                    disabled={row.readOnly}
                  >
                    NS
                  </button>
                </Table.Cell>
              ) : null}
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
    </div>
  );
}

function CustomTable({
  rows,
  columns,
  widths,
  profile,
  selected,
  allSelected,
  someSelected,
  onTogglePage,
  onToggleRow,
  onWidth,
  sort,
  onSort,
  onOpen,
}: {
  rows: LabRow[];
  columns: LabColumn[];
  widths: Record<ColumnKey, number>;
  profile: Profile;
  selected: Set<string>;
  allSelected: boolean;
  someSelected: boolean;
  onTogglePage: () => void;
  onToggleRow: (id: string) => void;
  onWidth: (key: ColumnKey, value: number) => void;
  sort: { key: "name" | "expiresAt" | "provider"; direction: "asc" | "desc" } | null;
  onSort: (key: "name" | "expiresAt" | "provider") => void;
  onOpen: (row: LabRow) => void;
}) {
  const selection = profile === "operate" || profile === "workbench";
  const actions = selection;
  const resizable = profile === "workbench";
  const fixedWidth = (selection ? SELECT_WIDTH : 0) + (actions ? ACTIONS_WIDTH : 0);
  return (
    <div className="lab-custom-scroll">
      <table
        className="data-table"
        style={{ minWidth: tableMinWidth(columns, widths, fixedWidth) }}
      >
        <caption className="sr-only">域名表格设计实验</caption>
        <ResizableColgroup
          columns={columns}
          widths={widths}
          leadingWidth={selection ? SELECT_WIDTH : undefined}
          trailingWidth={actions ? ACTIONS_WIDTH : undefined}
        />
        <thead>
          <tr>
            {selection ? (
              <th scope="col" className="col-check">
                <input
                  className="page-check"
                  type="checkbox"
                  aria-label="选择本页可变更域名"
                  checked={allSelected}
                  ref={(element) => {
                    if (element) element.indeterminate = someSelected && !allSelected;
                  }}
                  onChange={onTogglePage}
                />
              </th>
            ) : null}
            {columns.map((column) => {
              const active = column.sortKey === sort?.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  className="data-col"
                  aria-sort={
                    active ? (sort?.direction === "asc" ? "ascending" : "descending") : undefined
                  }
                  style={{ width: widths[column.key] }}
                >
                  {column.sortKey ? (
                    <button
                      type="button"
                      className="th-sort"
                      onClick={() => {
                        if (column.sortKey) onSort(column.sortKey);
                      }}
                    >
                      <span>{column.label}</span>
                      <SortMark active={active} direction={sort?.direction ?? "asc"} />
                    </button>
                  ) : (
                    <span className="th-label">{column.label}</span>
                  )}
                  {resizable ? (
                    <ColumnResizer
                      label={column.label}
                      width={widths[column.key]}
                      min={column.min}
                      max={column.max}
                      defaultWidth={column.width}
                      onChange={(value) => onWidth(column.key, value)}
                    />
                  ) : null}
                </th>
              );
            })}
            <FillerHeaderCell />
            {actions ? (
              <th scope="col" className="col-actions">
                <span className="sr-only">操作</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={selected.has(row.id) ? "is-selected" : ""}>
              {selection ? (
                <td className="col-check">
                  <input
                    className="row-check"
                    type="checkbox"
                    aria-label={`选择 ${row.name}`}
                    checked={selected.has(row.id)}
                    disabled={row.readOnly}
                    onChange={() => onToggleRow(row.id)}
                  />
                </td>
              ) : null}
              {columns.map((column) => (
                <td key={column.key}>
                  <CellValue row={row} column={column} />
                </td>
              ))}
              <FillerBodyCell />
              {actions ? (
                <td className="col-actions">
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={`查看 ${row.name}`}
                    title="查看详情"
                    onClick={() => onOpen(row)}
                  >
                    <Icon name="eye" size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={`变更 ${row.name} 名称服务器`}
                    title="变更名称服务器"
                    disabled={row.readOnly}
                  >
                    <Icon name="network" size={15} />
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TableLabPage() {
  const [variant, setVariant] = useState<Variant>("kumo");
  const [profile, setProfile] = useState<Profile>("operate");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status | "all">("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [optional, setOptional] = useState({ nameservers: true, autoRenew: true, locked: true });
  const [widths, setWidths] = useState(() => defaultColumnWidths(COLUMNS));
  const [sort, setSort] = useState<{
    key: "name" | "expiresAt" | "provider";
    direction: "asc" | "desc";
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [detail, setDetail] = useState<LabRow | null>(null);

  const columns = columnsFor(profile, optional);
  const filtered = ROWS.filter(
    (row) =>
      (!query || row.name.toLowerCase().includes(query.toLowerCase())) &&
      (status === "all" || row.status === status),
  );
  const sorted = [...filtered].sort((a, b) => {
    if (!sort) return 0;
    const left = sort.key === "name" ? a.name : sort.key === "expiresAt" ? a.expiresAt : a.provider;
    const right =
      sort.key === "name" ? b.name : sort.key === "expiresAt" ? b.expiresAt : b.provider;
    return sort.direction === "asc" ? left.localeCompare(right) : right.localeCompare(left);
  });
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageRows = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const eligible = pageRows.filter((row) => !row.readOnly);
  const allSelected = eligible.length > 0 && eligible.every((row) => selected.has(row.id));
  const someSelected = eligible.some((row) => selected.has(row.id));
  const profileMeta = PROFILE_META[profile];

  function changeProfile(next: Profile) {
    setProfile(next);
    setPage(1);
    setSelected(new Set());
    setNotice("");
  }

  function changeVariant(next: Variant) {
    setVariant(next);
    setSelected(new Set());
    setNotice("");
  }

  function changeQuery(value: string) {
    setQuery(value);
    setPage(1);
  }

  function changeStatus(value: Status | "all") {
    setStatus(value);
    setPage(1);
  }

  function togglePage() {
    setSelected((current) => {
      const next = new Set(current);
      if (allSelected) {
        eligible.forEach((row) => {
          next.delete(row.id);
        });
      } else {
        eligible.forEach((row) => {
          next.add(row.id);
        });
      }
      return next;
    });
  }

  function toggleRow(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function changeWidth(key: ColumnKey, value: number) {
    const column = COLUMNS.find((item) => item.key === key);
    if (!column) return;
    setWidths((current) => ({
      ...current,
      [key]: clampColumnWidth(column, value),
    }));
  }

  function toggleSort(key: "name" | "expiresAt" | "provider") {
    setSort((current) => {
      if (current?.key !== key) return { key, direction: "asc" };
      return { key, direction: current.direction === "asc" ? "desc" : "asc" };
    });
  }

  return (
    <div className="lab-shell">
      <header className="lab-header">
        <Link to="/" className="lab-back">
          ← 返回控制台
        </Link>
        <div className="lab-title-row">
          <div>
            <p className="lab-eyebrow">Design lab · Table</p>
            <h1>表格设计实验</h1>
            <p className="lab-subtitle">
              同一批数据，切换组件方案与场景档位，观察能力、性能与视觉的取舍。Kumo
              为官方库真实接入，自研为当前控制台组件。
            </p>
          </div>
          <span className="lab-badge">Live prototype</span>
        </div>
      </header>

      <section className="lab-variants" aria-label="组件方案">
        <button
          type="button"
          className={variant === "kumo" ? "lab-variant is-active" : "lab-variant"}
          onClick={() => changeVariant("kumo")}
        >
          <span className="lab-variant-kicker">Official</span>
          <strong>Cloudflare Kumo</strong>
          <span>选择、粘性列、ResizeHandle、固定布局</span>
        </button>
        <button
          type="button"
          className={variant === "custom" ? "lab-variant is-active" : "lab-variant"}
          onClick={() => changeVariant("custom")}
        >
          <span className="lab-variant-kicker">Current</span>
          <strong>自研 Cloudflare-inspired</strong>
          <span>精确列宽、填充列、单列不变式</span>
        </button>
        <div className="lab-variant is-reference">
          <span className="lab-variant-kicker">Reference</span>
          <strong>AG Grid / MUI X</strong>
          <span>完整网格，但视觉语言不是 Cloudflare；本轮不接入</span>
        </div>
      </section>

      <div className="lab-grid">
        <main className="lab-stage">
          <div className="lab-stage-head">
            <div>
              <p className="lab-eyebrow">
                {variant === "kumo" ? "Cloudflare Kumo" : "Custom"} · {profileMeta.label}
              </p>
              <h2>{profileMeta.subtitle}</h2>
              <p>{profileMeta.description}</p>
            </div>
            <div className="lab-stage-meta">
              <span>{profileMeta.label}</span>
              <span>
                {profile === "workbench"
                  ? "列宽可调"
                  : profile === "operate"
                    ? "可批量选择"
                    : "只读/查找"}
              </span>
              {variant === "kumo" && profile === "workbench" ? <span>把手悬停表头出现</span> : null}
            </div>
          </div>

          <Toolbar
            profile={profile}
            query={query}
            status={status}
            onQuery={changeQuery}
            onStatus={changeStatus}
            count={sorted.length}
            optional={optional}
            onOptional={(key, value) => {
              setOptional((current) => ({ ...current, [key]: value }));
              setSelected(new Set());
            }}
          />

          <div className={variant === "kumo" ? "lab-kumo-card" : "table-card lab-custom-card"}>
            {variant === "kumo" ? (
              <KumoTable
                rows={pageRows}
                columns={columns}
                widths={widths}
                profile={profile}
                selected={selected}
                allSelected={allSelected}
                someSelected={someSelected}
                onTogglePage={togglePage}
                onToggleRow={toggleRow}
                onWidth={changeWidth}
                sort={sort}
                onSort={toggleSort}
                onOpen={setDetail}
              />
            ) : (
              <CustomTable
                rows={pageRows}
                columns={columns}
                widths={widths}
                profile={profile}
                selected={selected}
                allSelected={allSelected}
                someSelected={someSelected}
                onTogglePage={togglePage}
                onToggleRow={toggleRow}
                onWidth={changeWidth}
                sort={sort}
                onSort={toggleSort}
                onOpen={setDetail}
              />
            )}
            <div className="lab-footer">
              <span>
                {sorted.length === 0
                  ? "没有匹配的域名"
                  : `第 ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, sorted.length)} 条，共 ${sorted.length} 个域名`}
              </span>
              {profile !== "base" ? (
                <Pager page={page} totalPages={totalPages} onPage={setPage} />
              ) : (
                <span className="lab-muted">基础层示例只展示前 8 条；分页可按需再加</span>
              )}
            </div>
          </div>

          {selected.size > 0 && (profile === "operate" || profile === "workbench") ? (
            <section className="lab-bulk" aria-label="批量操作">
              <div>
                <strong>已选 {selected.size} 个域名</strong>
                <span className="lab-muted"> · 本页 {eligible.length} 条可选；只读行已禁用</span>
              </div>
              <div className="lab-bulk-actions">
                <button type="button" className="lab-link" onClick={() => setSelected(new Set())}>
                  清除选择
                </button>
                <button
                  type="button"
                  className="lab-primary"
                  onClick={() => setNotice("演示：将进入 NS 变更向导，先预览再执行。")}
                >
                  变更名称服务器
                </button>
              </div>
            </section>
          ) : null}

          {notice ? (
            <div className="lab-notice" role="status">
              {notice}
            </div>
          ) : null}

          {detail ? (
            <section className="lab-detail" aria-label={`${detail.name} 详情`}>
              <div>
                <strong>{detail.name}</strong>
                <span className="lab-muted">
                  {" "}
                  · {detail.provider} · {detail.account}
                </span>
              </div>
              <button type="button" className="lab-link" onClick={() => setDetail(null)}>
                关闭
              </button>
            </section>
          ) : null}
        </main>

        <aside className="lab-notes">
          <section className="lab-note-card">
            <p className="lab-eyebrow">Capability ladder</p>
            <h3>场景档位</h3>
            <div className="lab-ladder">
              {(Object.keys(PROFILE_META) as Profile[]).map((key) => {
                const meta = PROFILE_META[key];
                return (
                  <button
                    key={key}
                    type="button"
                    className={profile === key ? "lab-rung is-active" : "lab-rung"}
                    onClick={() => changeProfile(key)}
                  >
                    <span className="lab-rung-dot" />
                    <span>
                      <strong>{meta.label}</strong>
                      <small>{meta.subtitle}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="lab-note-card">
            <p className="lab-eyebrow">Current profile</p>
            <h3>本档能力</h3>
            <ul className="lab-cap-list">
              {profileMeta.capabilities.map((item) => (
                <li key={item}>
                  <span className="lab-tick">✓</span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="lab-note-label">刻意不加</p>
            <ul className="lab-cap-list is-muted">
              {profileMeta.omitted.map((item) => (
                <li key={item}>
                  <span className="lab-dash">—</span>
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section className="lab-note-card">
            <p className="lab-eyebrow">Acceptance</p>
            <h3>这一档怎么验</h3>
            <ul className="lab-check-list">
              {profileMeta.checks.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="lab-note-card is-quiet">
            <p className="lab-eyebrow">Design note</p>
            <p>
              档位是推荐组合，不是硬模板。页面可以少选或多选，但新增能力要对应真实任务；不要因为组件库支持，就把选择、批量、列宽全部挂到基础表上。
            </p>
            <p>
              Kumo 的 ResizeHandle 只提供视觉把手；键盘、ARIA 数值和宽度持久化仍要自接。接入 Kumo
              会让主 CSS 增加约 22KB gzip，生产采用前要把样式按需编译或拆入口。
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
