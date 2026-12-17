import {
  type NamesiloBillingOverview,
  type NamesiloOrderDetail,
  type NamesiloOrderLine,
  type NamesiloOrderSummary,
  namesiloBillingOverviewSchema,
  namesiloOrderDetailSchema,
} from "@domain-dashboard/shared";
import type { Credentials } from "../../security/credentials.js";
import { NamesiloApiError, type NamesiloReply, namesiloRequest } from "./api.js";

const DEFAULT_DELAY_MS = 1000;
const DECIMAL_RE = /^-?\d+(?:\.\d+)?$/;
const ORDER_NUMBER_RE = /^\d{1,20}$/;

interface NamesiloBalanceReply extends NamesiloReply {
  balance?: unknown;
}

interface NamesiloOrdersReply extends NamesiloReply {
  order?: unknown;
}

interface NamesiloOrderDetailReply extends NamesiloReply {
  order_number?: unknown;
  order_date?: unknown;
  method?: unknown;
  total?: unknown;
  order_details?: unknown;
}

function requestDelayMs(): number {
  const value = Number(process.env.NAMESILO_DETAIL_DELAY_MS ?? DEFAULT_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DELAY_MS;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let queueTail: Promise<void> = Promise.resolve();
let lastRequestStartedAt = 0;

/**
 * 账单请求进程内串行，按 NameSilo 每 IP 每秒 1 次请求的保守间隔节流。
 * 间隔沿用 NAMESILO_DETAIL_DELAY_MS，测试可设为 0。
 */
async function pacedNamesiloRequest<T extends NamesiloReply>(
  credentials: Credentials,
  operation: string,
  params: Record<string, string | number | undefined> = {},
): Promise<T> {
  const run = queueTail.then(async () => {
    const wait = lastRequestStartedAt + requestDelayMs() - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestStartedAt = Date.now();
    try {
      return await namesiloRequest<T>(credentials, operation, params);
    } catch (error) {
      if (
        error instanceof NamesiloApiError &&
        credentials.apiKey &&
        error.message.includes(credentials.apiKey)
      ) {
        throw new NamesiloApiError(
          error.code,
          error.apiCode,
          error.message.replaceAll(credentials.apiKey, "[redacted]"),
          error.httpStatus,
        );
      }
      throw error;
    }
  });
  queueTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function shapeError(message: string): NamesiloApiError {
  return new NamesiloApiError("PROVIDER_ERROR", null, message, 200);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asList(value: unknown): unknown[] | null {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "object") return [value];
  return null;
}

function textFrom(value: unknown): string | null {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function decimalFrom(value: unknown): string | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    const text = String(value);
    return DECIMAL_RE.test(text) ? text : null;
  }
  if (typeof value === "string") {
    const text = value.trim();
    return DECIMAL_RE.test(text) ? text : null;
  }
  return null;
}

function optionalDecimal(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  return decimalFrom(value);
}

function optionalQuantity(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const number =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function normalizeOrder(raw: unknown): NamesiloOrderSummary {
  const record = asRecord(raw);
  if (!record) throw shapeError("NameSilo 返回了无法识别的订单数据。");
  const orderNumber = textFrom(record.order_number);
  const orderDate = textFrom(record.order_date);
  const method = textFrom(record.method) ?? "";
  const total = decimalFrom(record.total);
  if (!orderNumber || !orderDate || total === null) {
    throw shapeError("NameSilo 返回了无法识别的订单数据。");
  }
  return { orderNumber, orderDate, method, total };
}

function normalizeOrderLine(raw: unknown): NamesiloOrderLine {
  const record = asRecord(raw);
  if (!record) throw shapeError("NameSilo 返回了无法识别的订单明细。");
  return {
    description: textFrom(record.description) ?? "",
    yearsQty: optionalQuantity(record.years_qty),
    price: optionalDecimal(record.price),
    subtotal: optionalDecimal(record.subtotal),
    status: textFrom(record.status) ?? "",
  };
}

function compareOrders(a: NamesiloOrderSummary, b: NamesiloOrderSummary): number {
  const byDate = b.orderDate.localeCompare(a.orderDate);
  if (byDate !== 0) return byDate;
  if (/^\d+$/.test(a.orderNumber) && /^\d+$/.test(b.orderNumber)) {
    const left = BigInt(a.orderNumber);
    const right = BigInt(b.orderNumber);
    return left === right ? 0 : right > left ? 1 : -1;
  }
  return b.orderNumber.localeCompare(a.orderNumber);
}

export async function getBillingOverview(
  accountId: string,
  credentials: Credentials,
): Promise<NamesiloBillingOverview> {
  const balanceReply = await pacedNamesiloRequest<NamesiloBalanceReply>(
    credentials,
    "getAccountBalance",
  );
  const balance = decimalFrom(balanceReply.balance);
  if (balance === null) throw shapeError("NameSilo 返回了无法识别的账户余额。");

  const ordersReply = await pacedNamesiloRequest<NamesiloOrdersReply>(credentials, "listOrders");
  const rawOrders = asList(ordersReply.order);
  if (!rawOrders) throw shapeError("NameSilo 返回了无法识别的订单列表。");
  const orders = rawOrders.map(normalizeOrder).sort(compareOrders);

  const parsed = namesiloBillingOverviewSchema.safeParse({
    accountId,
    provider: "namesilo",
    currency: "USD",
    balance,
    fetchedAt: new Date().toISOString(),
    orders,
  });
  if (!parsed.success) throw shapeError("NameSilo 返回了无法识别的账单数据。");
  return parsed.data;
}

export async function getOrderDetail(
  accountId: string,
  credentials: Credentials,
  orderNumber: string,
): Promise<NamesiloOrderDetail> {
  if (!ORDER_NUMBER_RE.test(orderNumber)) {
    throw new NamesiloApiError("PROVIDER_REJECTED", null, "订单号格式无效。", 400);
  }

  let reply: NamesiloOrderDetailReply;
  try {
    reply = await pacedNamesiloRequest<NamesiloOrderDetailReply>(credentials, "orderDetails", {
      order_number: orderNumber,
    });
  } catch (error) {
    if (error instanceof NamesiloApiError && error.apiCode === 210) {
      throw new NamesiloApiError(
        "PROVIDER_REJECTED",
        210,
        "订单不存在，或不属于当前 NameSilo 账号。",
        error.httpStatus,
      );
    }
    throw error;
  }

  const record = asRecord(reply);
  if (!record) throw shapeError("NameSilo 返回了无法识别的订单明细。");
  const orderDate = textFrom(record.order_date);
  const total = decimalFrom(record.total);
  const rawItems = asList(record.order_details);
  if (!orderDate || total === null || !rawItems) {
    throw shapeError("NameSilo 返回了无法识别的订单明细。");
  }

  const parsed = namesiloOrderDetailSchema.safeParse({
    accountId,
    provider: "namesilo",
    currency: "USD",
    orderNumber: textFrom(record.order_number) || orderNumber,
    orderDate,
    method: textFrom(record.method) ?? "",
    total,
    items: rawItems.map(normalizeOrderLine),
    fetchedAt: new Date().toISOString(),
  });
  if (!parsed.success) throw shapeError("NameSilo 返回了无法识别的订单明细。");
  return parsed.data;
}
