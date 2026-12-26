import { Table } from "@cloudflare/kumo/components/table";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link } from "react-router";
import { ColumnResizer } from "../components/table/ColumnResizer.js";
import {
  FillerBodyCell,
  FillerHeaderCell,
  ResizableColgroup,
} from "../components/table/TableParts.js";
import { Icon } from "../lib/icons.js";
import { invertSelectionIds } from "../lib/selection.js";
import { clampColumnWidth, defaultColumnWidths, tableMinWidth } from "../lib/table-geometry.js";
import "./table-lab.css";

type Variant = "kumo" | "custom";
type Profile = "base" | "find" | "operate" | "workbench";
type Status = "active" | "expiring" | "expired";
type ColumnKey =
  "domain" | "status" | "expiry" | "provider" | "account" | "nameservers" | "autoRenew" | "locked";
type FilterField =
  "domain" | "status" | "provider" | "account" | "nameservers" | "autoRenew" | "locked";
type FilterOperator = "contains" | "equals" | "startsWith" | "is" | "isNot";

interface FilterRule {
  id: string;
  field: FilterField;
  operator: FilterOperator;
  value: string;
}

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

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  contains: "包含",
  equals: "等于",
  startsWith: "开头是",
  is: "是",
  isNot: "不是",
};

interface FilterFieldConfig {
  label: string;
  kind: "text" | "enum" | "boolean";
  operators: FilterOperator[];
  defaultOperator: FilterOperator;
  defaultValue: string;
  options?: Array<{ value: string; label: string }>;
}

const FILTER_FIELDS: Record<FilterField, FilterFieldConfig> = {
  domain: {
    label: "域名",
    kind: "text",
    operators: ["contains", "equals", "startsWith"],
    defaultOperator: "contains",
    defaultValue: "",
  },
  status: {
    label: "状态",
    kind: "enum",
    operators: ["is", "isNot"],
    defaultOperator: "is",
    defaultValue: "active",
    options: (Object.keys(STATUS_LABELS) as Status[]).map((value) => ({
      value,
      label: STATUS_LABELS[value],
    })),
  },
  provider: {
    label: "注册商",
    kind: "enum",
    operators: ["is", "isNot"],
    defaultOperator: "is",
    defaultValue: PROVIDERS[0] ?? "Spaceship",
    options: PROVIDERS.map((value) => ({ value, label: value })),
  },
  account: {
    label: "账号",
    kind: "enum",
    operators: ["is", "isNot"],
    defaultOperator: "is",
    defaultValue: ACCOUNTS[0] ?? "个人主账号",
    options: ACCOUNTS.map((value) => ({ value, label: value })),
  },
  nameservers: {
    label: "名称服务器",
    kind: "text",
    operators: ["contains", "equals", "startsWith"],
    defaultOperator: "contains",
    defaultValue: "",
  },
  autoRenew: {
    label: "自动续费",
    kind: "boolean",
    operators: ["is", "isNot"],
    defaultOperator: "is",
    defaultValue: "true",
    options: [
      { value: "true", label: "开启" },
      { value: "false", label: "关闭" },
    ],
  },
  locked: {
    label: "锁定",
    kind: "boolean",
    operators: ["is", "isNot"],
    defaultOperator: "is",
    defaultValue: "true",
    options: [
      { value: "true", label: "已锁" },
      { value: "false", label: "未锁" },
    ],
  },
};

const FILTER_FIELD_KEYS: FilterField[] = [
  "domain",
  "status",
  "provider",
  "account",
  "nameservers",
  "autoRenew",
  "locked",
];

let filterSeq = 0;

function nextFilterId() {
  filterSeq += 1;
  return `filter-${filterSeq}`;
}

function defaultFilterRule(field: FilterField = "domain"): FilterRule {
  const config = FILTER_FIELDS[field];
  return {
    id: nextFilterId(),
    field,
    operator: config.defaultOperator,
    value: config.defaultValue,
  };
}

function matchesFilter(row: LabRow, rule: FilterRule): boolean {
  const value = rule.value.trim().toLowerCase();
  if (!value) return true;
  switch (rule.field) {
    case "domain": {
      const target = row.name.toLowerCase();
      if (rule.operator === "equals") return target === value;
      if (rule.operator === "startsWith") return target.startsWith(value);
      return target.includes(value);
    }
    case "status": {
      const match = row.status === value;
      return rule.operator === "isNot" ? !match : match;
    }
    case "provider": {
      const match = row.provider.toLowerCase() === value;
      return rule.operator === "isNot" ? !match : match;
    }
    case "account": {
      const match = row.account.toLowerCase() === value;
      return rule.operator === "isNot" ? !match : match;
    }
    case "nameservers": {
      const targets = row.nameservers.map((item) => item.toLowerCase());
      if (rule.operator === "equals") return targets.includes(value);
      if (rule.operator === "startsWith") return targets.some((item) => item.startsWith(value));
      return targets.some((item) => item.includes(value));
    }
    case "autoRenew": {
      const match = String(row.autoRenew) === value;
      return rule.operator === "isNot" ? !match : match;
    }
    case "locked": {
      const match = String(row.locked) === value;
      return rule.operator === "isNot" ? !match : match;
    }
  }
  return true;
}

function ruleSummary(rule: FilterRule) {
  const config = FILTER_FIELDS[rule.field];
  const value = config.options?.find((option) => option.value === rule.value)?.label ?? rule.value;
  return `${config.label} ${OPERATOR_LABELS[rule.operator]} ${value}`;
}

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
    description: "只保留必要列、行分隔、表内横滚，以及基础的表头分隔线和可拖动列宽。",
    capabilities: ["语义 table / th scope", "表头分隔线 + 可拖动列宽", "空态、错误态、加载态"],
    omitted: ["搜索与筛选", "复选框与批量条", "列显隐与列顺序"],
    checks: ["数据正确，页面不横溢", "表头分隔线可见，拖动只改被拖列", "不实例化选择与批量状态"],
  },
  find: {
    label: "查找表",
    subtitle: "日常列表",
    description: "在基础表上增加搜索、单条件状态筛选、排序、分页和结果计数。",
    capabilities: ["搜索 + 单条件状态筛选", "排序与当前页高亮", "分页与结果计数"],
    omitted: ["多条件筛选器", "复选框与批量条", "列显隐与列顺序"],
    checks: ["搜索/筛选后结果与计数一致", "查询变化回第 1 页", "排序状态有 aria-sort"],
  },
  operate: {
    label: "操作表",
    subtitle: "批量任务",
    description: "增加选择、粘性选择列、粘性操作列和底部批量条。",
    capabilities: ["复选框与部分选中", "粘性选择/操作列", "批量条与范围说明"],
    omitted: ["列显隐与列顺序", "行内编辑与草稿", "虚拟化"],
    checks: ["本页/全部匹配范围清楚", "只读行禁用选择并说明原因", "批量条不推动行、不遮最后一行"],
  },
  workbench: {
    label: "工作台表",
    subtitle: "高密度操作",
    description:
      "在操作表上增加多条件筛选器、列显隐、列顺序和高密度操作；列宽与分隔线已是基础配置。",
    capabilities: ["多条件筛选器 + 生效 chips", "列显隐与列顺序", "粘性操作列与行操作"],
    omitted: ["行内编辑与草稿（当前数据量不需要）", "虚拟化（1,000 行以内不做）", "保存视图"],
    checks: [
      "筛选草稿关闭不生效，应用后计数与结果一致",
      "单删 chip 后结果立即更新，空态可清除搜索与筛选",
      "拖动只改被拖列；列显隐不丢分页状态",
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
  children,
}: {
  profile: Profile;
  query: string;
  status: Status | "all";
  onQuery: (value: string) => void;
  onStatus: (value: Status | "all") => void;
  count: number;
  optional: Record<string, boolean>;
  onOptional: (key: string, value: boolean) => void;
  children?: ReactNode;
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
      {profile !== "workbench" ? (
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
      ) : null}
      {children}
      {profile === "workbench" ? (
        <fieldset className="lab-optional">
          <legend className="sr-only">可见列</legend>
          <span>
            <Icon name="columns" size={12} /> 列
          </span>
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

function FilterControl({
  applied,
  draft,
  open,
  anchorRef,
  onToggle,
  onClose,
  onChange,
  onAdd,
  onApply,
  onClear,
}: {
  applied: FilterRule[];
  draft: FilterRule[];
  open: boolean;
  anchorRef: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onClose: () => void;
  onChange: (rules: FilterRule[]) => void;
  onAdd: () => void;
  onApply: () => void;
  onClear: () => void;
}) {
  return (
    <div className="lab-filter-wrap">
      <button
        ref={anchorRef}
        type="button"
        className={open ? "lab-filter-btn is-open" : "lab-filter-btn"}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="lab-filter-panel"
        onClick={onToggle}
      >
        <Icon name="filter" size={14} />
        筛选
        {applied.length > 0 ? <span className="lab-filter-badge">{applied.length}</span> : null}
      </button>
      {open ? (
        <FilterPanel
          draft={draft}
          appliedCount={applied.length}
          anchorRef={anchorRef}
          onChange={onChange}
          onAdd={onAdd}
          onApply={onApply}
          onClear={onClear}
          onClose={onClose}
        />
      ) : null}
    </div>
  );
}

function FilterPanel({
  draft,
  appliedCount,
  anchorRef,
  onChange,
  onAdd,
  onApply,
  onClear,
  onClose,
}: {
  draft: FilterRule[];
  appliedCount: number;
  anchorRef: RefObject<HTMLButtonElement | null>;
  onChange: (rules: FilterRule[]) => void;
  onAdd: () => void;
  onApply: () => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    firstFieldRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;

    function place() {
      if (!anchor || !panel) return;
      const rect = anchor.getBoundingClientRect();
      const stage = anchor.closest(".lab-stage");
      const stageRight = stage?.getBoundingClientRect().right ?? window.innerWidth;
      const maxRight = Math.min(window.innerWidth - 16, stageRight - 12);
      const width = Math.min(560, maxRight - 16);
      const height = panel.offsetHeight;
      const left = Math.max(16, Math.min(rect.left, maxRight - width));
      const below = rect.bottom + 6;
      const above = rect.top - height - 6;
      const top =
        below + height <= window.innerHeight - 16 || above < 16
          ? Math.max(16, Math.min(below, window.innerHeight - height - 16))
          : above;
      panel.style.width = `${width}px`;
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
    }

    place();
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef]);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [anchorRef, onClose]);

  const validCount = draft.filter((rule) => rule.value.trim() !== "").length;
  const canClear = appliedCount > 0 || draft.some((rule) => rule.value.trim() !== "");

  function updateRule(id: string, patch: Partial<FilterRule>) {
    onChange(draft.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  }

  function changeField(id: string, field: FilterField) {
    const config = FILTER_FIELDS[field];
    updateRule(id, {
      field,
      operator: config.defaultOperator,
      value: config.defaultValue,
    });
  }

  return (
    <div
      id="lab-filter-panel"
      ref={panelRef}
      className="lab-filter-panel"
      role="dialog"
      aria-label="筛选域名"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="lab-filter-head">
        <strong>筛选域名</strong>
        <button type="button" className="lab-icon-btn" aria-label="关闭筛选面板" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      <p className="lab-filter-hint">条件按 AND 组合；关闭面板不会应用草稿。</p>
      <div className="lab-filter-rows">
        {draft.map((rule, index) => {
          const config = FILTER_FIELDS[rule.field];
          return (
            <div className="lab-filter-row" key={rule.id}>
              <select
                ref={index === 0 ? firstFieldRef : undefined}
                className="lab-filter-field"
                aria-label={`第 ${index + 1} 条筛选字段`}
                value={rule.field}
                onChange={(event) => changeField(rule.id, event.target.value as FilterField)}
              >
                {FILTER_FIELD_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {FILTER_FIELDS[key].label}
                  </option>
                ))}
              </select>
              <select
                className="lab-filter-op"
                aria-label={`第 ${index + 1} 条筛选运算符`}
                value={rule.operator}
                onChange={(event) =>
                  updateRule(rule.id, { operator: event.target.value as FilterOperator })
                }
              >
                {config.operators.map((operator) => (
                  <option key={operator} value={operator}>
                    {OPERATOR_LABELS[operator]}
                  </option>
                ))}
              </select>
              {config.kind === "text" ? (
                <input
                  className="lab-filter-value"
                  aria-label={`第 ${index + 1} 条筛选值`}
                  value={rule.value}
                  placeholder="输入值"
                  onChange={(event) => updateRule(rule.id, { value: event.target.value })}
                />
              ) : (
                <select
                  className="lab-filter-value"
                  aria-label={`第 ${index + 1} 条筛选值`}
                  value={rule.value}
                  onChange={(event) => updateRule(rule.id, { value: event.target.value })}
                >
                  {config.options?.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="lab-icon-btn lab-filter-remove"
                aria-label={`删除第 ${index + 1} 条筛选`}
                disabled={draft.length === 1}
                onClick={() => onChange(draft.filter((item) => item.id !== rule.id))}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="lab-filter-add">
        <button type="button" className="lab-link" disabled={draft.length >= 6} onClick={onAdd}>
          <Icon name="plus" size={13} /> 添加筛选
        </button>
      </div>
      <div className="lab-filter-foot">
        <button type="button" className="lab-link" disabled={!canClear} onClick={onClear}>
          清除
        </button>
        <button type="button" className="lab-primary" disabled={validCount === 0} onClick={onApply}>
          应用
        </button>
      </div>
    </div>
  );
}

function FilterChips({
  rules,
  onRemove,
  onClear,
}: {
  rules: FilterRule[];
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="lab-applied" aria-live="polite">
      <span className="lab-applied-label">已筛选 · {rules.length} 个条件</span>
      {rules.map((rule) => (
        <span className="lab-chip" key={rule.id}>
          <span>{ruleSummary(rule)}</span>
          <button
            type="button"
            className="lab-icon-btn"
            aria-label={`移除筛选：${ruleSummary(rule)}`}
            onClick={() => onRemove(rule.id)}
          >
            <Icon name="x" size={12} />
          </button>
        </span>
      ))}
      <button type="button" className="lab-link" onClick={onClear}>
        清除筛选
      </button>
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
                  <KumoResizeHandle
                    column={column}
                    width={widths[column.key]}
                    onChange={(value) => onWidth(column.key, value)}
                  />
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
  const fixedWidth = (selection ? SELECT_WIDTH : 0) + (actions ? ACTIONS_WIDTH : 0);
  const lastColumnKey = columns[columns.length - 1]?.key;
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
                  <ColumnResizer
                    label={column.label}
                    width={widths[column.key]}
                    min={column.min}
                    max={column.max}
                    defaultWidth={column.width}
                    onChange={(value) => onWidth(column.key, value)}
                    isLast={column.key === lastColumnKey}
                  />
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
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const [filters, setFilters] = useState<FilterRule[]>([]);
  const [draftFilters, setDraftFilters] = useState<FilterRule[]>(() => [defaultFilterRule()]);
  const [filterOpen, setFilterOpen] = useState(false);

  const columns = columnsFor(profile, optional);
  const filtered = ROWS.filter((row) => {
    if (query && !row.name.toLowerCase().includes(query.toLowerCase())) return false;
    if (profile !== "workbench" && status !== "all" && row.status !== status) return false;
    if (profile === "workbench" && !filters.every((rule) => matchesFilter(row, rule))) return false;
    return true;
  });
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
  const hasLookup =
    query.trim() !== "" || status !== "all" || (profile === "workbench" && filters.length > 0);

  function changeProfile(next: Profile) {
    setProfile(next);
    setQuery("");
    setStatus("all");
    setFilters([]);
    setDraftFilters([defaultFilterRule()]);
    setFilterOpen(false);
    setPage(1);
    setSelected(new Set());
    setNotice("");
  }

  function changeVariant(next: Variant) {
    setVariant(next);
    setFilterOpen(false);
    setSelected(new Set());
    setNotice("");
  }

  function changeQuery(value: string) {
    setQuery(value);
    setPage(1);
    setSelected(new Set());
  }

  function changeStatus(value: Status | "all") {
    setStatus(value);
    setPage(1);
    setSelected(new Set());
  }

  function toggleFilters() {
    if (filterOpen) {
      closeFilters();
      return;
    }
    setDraftFilters(
      filters.length > 0 ? filters.map((rule) => ({ ...rule })) : [defaultFilterRule()],
    );
    setFilterOpen(true);
  }

  function closeFilters() {
    setFilterOpen(false);
    filterButtonRef.current?.focus();
  }

  function applyFilters() {
    const next = draftFilters.filter((rule) => rule.value.trim() !== "");
    if (next.length === 0) return;
    setFilters(next);
    setFilterOpen(false);
    setPage(1);
    setSelected(new Set());
    filterButtonRef.current?.focus();
  }

  function clearFilters() {
    setFilters([]);
    setDraftFilters([defaultFilterRule()]);
    setPage(1);
    setSelected(new Set());
  }

  function removeFilterRule(id: string) {
    setFilters((current) => current.filter((rule) => rule.id !== id));
    setPage(1);
    setSelected(new Set());
  }

  function clearLookup() {
    setQuery("");
    setStatus("all");
    setFilters([]);
    setDraftFilters([defaultFilterRule()]);
    setFilterOpen(false);
    setPage(1);
    setSelected(new Set());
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

  function invertPageSelection() {
    if (eligible.length === 0) return;
    setSelected((current) =>
      invertSelectionIds(
        current,
        eligible.map((row) => row.id),
      ),
    );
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
                {profile === "operate" || profile === "workbench" ? "可批量选择" : "只读/查找"}
              </span>
              <span>列宽可调</span>
              {profile === "workbench" ? <span>多条件筛选</span> : null}
              {variant === "kumo" ? <span>把手悬停表头出现</span> : null}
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
          >
            {profile === "workbench" ? (
              <FilterControl
                applied={filters}
                draft={draftFilters}
                open={filterOpen}
                anchorRef={filterButtonRef}
                onToggle={toggleFilters}
                onClose={closeFilters}
                onChange={setDraftFilters}
                onAdd={() =>
                  setDraftFilters((current) =>
                    current.length >= 6 ? current : [...current, defaultFilterRule()],
                  )
                }
                onApply={applyFilters}
                onClear={clearFilters}
              />
            ) : null}
          </Toolbar>

          {profile === "workbench" && filters.length > 0 ? (
            <FilterChips rules={filters} onRemove={removeFilterRule} onClear={clearFilters} />
          ) : null}

          <div className={variant === "kumo" ? "lab-kumo-card" : "table-card lab-custom-card"}>
            {sorted.length === 0 ? (
              <div className="lab-empty" role="status">
                <Icon name={profile === "workbench" ? "filter" : "search"} size={20} />
                <strong>没有匹配的域名</strong>
                <p>{hasLookup ? "当前搜索或筛选条件没有结果。" : "当前没有可展示的域名。"}</p>
                {hasLookup ? (
                  <button type="button" className="lab-primary" onClick={clearLookup}>
                    清除搜索和筛选
                  </button>
                ) : null}
              </div>
            ) : variant === "kumo" ? (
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
                  ? "共 0 个域名"
                  : `第 ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, sorted.length)} 条，共 ${sorted.length} 个域名`}
              </span>
              {profile === "base" ? (
                <span className="lab-muted">基础层示例只展示前 8 条；分页可按需再加</span>
              ) : sorted.length > 0 ? (
                <Pager page={page} totalPages={totalPages} onPage={setPage} />
              ) : null}
            </div>
          </div>

          {selected.size > 0 && (profile === "operate" || profile === "workbench") ? (
            <section className="lab-bulk" aria-label="批量操作">
              <div>
                <strong>已选 {selected.size} 个域名</strong>
                <span className="lab-muted"> · 本页 {eligible.length} 条可选；只读行已禁用</span>
              </div>
              <div className="lab-bulk-actions">
                <button
                  type="button"
                  className="lab-link"
                  disabled={eligible.length === 0}
                  title={
                    eligible.length === 0
                      ? "当前页没有可选择的域名"
                      : `切换当前页 ${eligible.length} 个域名的勾选状态，其他页已选保持不变`
                  }
                  onClick={invertPageSelection}
                >
                  反选当前页（{eligible.length}）
                </button>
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
              工作台档的多条件筛选器采用草稿/应用分离：关闭面板不应用，只有“应用”后的条件才进入
              chips 和结果；查找表保留单条件状态筛选。
            </p>
            <p>
              Kumo 的 ResizeHandle 只提供视觉把手，默认仅悬停表头可见；键盘、ARIA
              数值和宽度持久化仍要自接。本项目要求分隔线常驻，采用 Kumo
              时需要覆盖这一层，或直接换用自研 ColumnResizer。
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
