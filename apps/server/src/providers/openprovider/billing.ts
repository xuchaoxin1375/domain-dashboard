import {
  type OpenproviderBillingSummary,
  type OpenproviderInvoice,
  type OpenproviderInvoiceList,
  type OpenproviderPayment,
  type OpenproviderPaymentList,
  type OpenproviderTransaction,
  type OpenproviderTransactionList,
  openproviderBillingSummarySchema,
  openproviderInvoiceListSchema,
  openproviderPaymentListSchema,
  openproviderTransactionListSchema,
} from "@domain-dashboard/shared";
import type { Credentials } from "../../security/credentials.js";
import { OpenProviderApiError, openProviderRequest } from "./api.js";

const DECIMAL_RE = /^-?\d+(?:\.\d+)?$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

export interface OpenproviderBillingPage {
  limit: number;
  offset: number;
}

interface NormalizedPrice {
  amount: string;
  currency: string;
}

function shapeError(message: string): OpenProviderApiError {
  return new OpenProviderApiError(200, "PROVIDER_ERROR", message);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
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

function currencyFrom(value: unknown): string | null {
  const text = textFrom(value)?.toUpperCase() ?? "";
  return CURRENCY_RE.test(text) ? text : null;
}

function nonNegativeIntegerFrom(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function quantityFrom(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const number =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function normalizedPrice(value: unknown): NormalizedPrice | null {
  const record = asRecord(value);
  if (!record) return null;
  const amount = decimalFrom(record.price);
  const currency = currencyFrom(record.currency);
  if (amount === null || currency === null) return null;
  return { amount, currency };
}

function amountFrom(value: unknown): NormalizedPrice | null {
  const record = asRecord(value);
  if (!record) return null;
  return normalizedPrice(record.reseller) ?? normalizedPrice(record.product);
}

function safeHttpUrl(value: unknown): string | null {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > 2048) return null;
  try {
    const parsed = new URL(text);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? text : null;
  } catch {
    return null;
  }
}

function redactCredentials(message: string, credentials: Credentials): string {
  let redacted = message;
  for (const value of [credentials.apiKey, credentials.apiSecret]) {
    const secret = value.trim();
    if (secret && redacted.includes(secret)) {
      redacted = redacted.replaceAll(secret, "[redacted]");
    }
  }
  return redacted;
}

/**
 * 账单只读请求：复用既有 Bearer 认证缓存与错误分类；上游错误文本若回显凭据则脱敏。
 * 不额外重试；用户名/密码模式的 401 重新登录一次属于既有认证刷新。
 */
async function billingRequest<T>(
  credentials: Credentials,
  accountId: string,
  path: string,
): Promise<T> {
  try {
    return await openProviderRequest<T>(credentials, accountId, path);
  } catch (error) {
    if (error instanceof OpenProviderApiError) {
      const message = redactCredentials(error.message, credentials);
      if (message !== error.message) {
        throw new OpenProviderApiError(error.status, error.code, message);
      }
    }
    throw error;
  }
}

function listEnvelope(data: unknown, label: string): { rawItems: unknown[]; total: number } {
  const record = asRecord(data);
  if (!record) throw shapeError(`OpenProvider 返回了无法识别的${label}。`);
  const total = nonNegativeIntegerFrom(record.total);
  if (total === null) throw shapeError(`OpenProvider 返回了无法识别的${label}。`);
  const results = record.results;
  if (results === undefined || results === null) {
    if (total > 0) throw shapeError(`OpenProvider 返回了无法识别的${label}。`);
    return { rawItems: [], total };
  }
  if (!Array.isArray(results)) throw shapeError(`OpenProvider 返回了无法识别的${label}。`);
  return { rawItems: results, total };
}

function normalizeTransaction(raw: unknown): OpenproviderTransaction {
  const record = asRecord(raw);
  const referenceId = record ? nonNegativeIntegerFrom(record.reference_id) : null;
  const creationDate = record ? textFrom(record.creation_date) : null;
  const total = record ? amountFrom(record.total) : null;
  if (!record || referenceId === null || !creationDate || !total) {
    throw shapeError("OpenProvider 返回了无法识别的交易记录。");
  }
  return {
    referenceId,
    creationDate,
    action: textFrom(record.action) ?? "",
    subject: textFrom(record.subject) ?? "",
    objectType: textFrom(record.object_type) ?? "",
    quantity: quantityFrom(record.quantity),
    total: total.amount,
    currency: total.currency,
  };
}

function normalizePayment(raw: unknown): OpenproviderPayment {
  const record = asRecord(raw);
  const id = record ? nonNegativeIntegerFrom(record.id) : null;
  const creationDate = record ? textFrom(record.creation_date) : null;
  const amount = record ? amountFrom(record.amount) : null;
  if (!record || id === null || !creationDate || !amount) {
    throw shapeError("OpenProvider 返回了无法识别的支付记录。");
  }
  return {
    id,
    creationDate,
    method: textFrom(record.method) ?? "",
    status: textFrom(record.status) ?? "",
    amount: amount.amount,
    currency: amount.currency,
  };
}

function normalizeInvoice(raw: unknown): OpenproviderInvoice {
  const record = asRecord(raw);
  const id = record ? nonNegativeIntegerFrom(record.id) : null;
  const creationDate = record ? textFrom(record.creation_date) : null;
  const amount = record ? amountFrom(record.amount) : null;
  if (!record || id === null || !creationDate || !amount) {
    throw shapeError("OpenProvider 返回了无法识别的发票记录。");
  }
  return {
    id,
    invoiceNumber: textFrom(record.invoice_number) ?? "",
    creationDate,
    amount: amount.amount,
    currency: amount.currency,
    invoiceUrl: safeHttpUrl(record.invoice_url),
    attachmentUrl: safeHttpUrl(record.attachment_url),
  };
}

export async function getBillingSummary(
  accountId: string,
  credentials: Credentials,
): Promise<OpenproviderBillingSummary> {
  const reply = await billingRequest<unknown>(
    credentials,
    accountId,
    "/resellers?with_settings=true",
  );
  const record = asRecord(reply);
  const settings = record ? asRecord(record.settings) : null;
  const currency = settings ? currencyFrom(settings.currency) : null;
  const balance = record ? decimalFrom(record.balance) : null;
  const reservedBalance = record ? decimalFrom(record.reserved_balance) : null;
  if (!record || !currency || balance === null || reservedBalance === null) {
    throw shapeError("OpenProvider 返回了无法识别的账户余额。");
  }
  const parsed = openproviderBillingSummarySchema.safeParse({
    accountId,
    provider: "openprovider",
    currency,
    balance,
    reservedBalance,
    fetchedAt: new Date().toISOString(),
  });
  if (!parsed.success) throw shapeError("OpenProvider 返回了无法识别的账户余额。");
  return parsed.data;
}

export async function listTransactions(
  accountId: string,
  credentials: Credentials,
  page: OpenproviderBillingPage,
): Promise<OpenproviderTransactionList> {
  const reply = await billingRequest<unknown>(
    credentials,
    accountId,
    `/transactions?limit=${page.limit}&offset=${page.offset}`,
  );
  const envelope = listEnvelope(reply, "交易列表");
  const items = envelope.rawItems.map(normalizeTransaction);
  const parsed = openproviderTransactionListSchema.safeParse({
    accountId,
    provider: "openprovider",
    resource: "transactions",
    items,
    total: envelope.total,
    limit: page.limit,
    offset: page.offset,
    fetchedAt: new Date().toISOString(),
  });
  if (!parsed.success) throw shapeError("OpenProvider 返回了无法识别的交易记录。");
  return parsed.data;
}

export async function listPayments(
  accountId: string,
  credentials: Credentials,
  page: OpenproviderBillingPage,
): Promise<OpenproviderPaymentList> {
  const reply = await billingRequest<unknown>(
    credentials,
    accountId,
    `/payments?limit=${page.limit}&offset=${page.offset}`,
  );
  const envelope = listEnvelope(reply, "支付列表");
  const items = envelope.rawItems.map(normalizePayment);
  const parsed = openproviderPaymentListSchema.safeParse({
    accountId,
    provider: "openprovider",
    resource: "payments",
    items,
    total: envelope.total,
    limit: page.limit,
    offset: page.offset,
    fetchedAt: new Date().toISOString(),
  });
  if (!parsed.success) throw shapeError("OpenProvider 返回了无法识别的支付记录。");
  return parsed.data;
}

export async function listInvoices(
  accountId: string,
  credentials: Credentials,
  page: OpenproviderBillingPage,
): Promise<OpenproviderInvoiceList> {
  const reply = await billingRequest<unknown>(
    credentials,
    accountId,
    `/invoices?limit=${page.limit}&offset=${page.offset}`,
  );
  const envelope = listEnvelope(reply, "发票列表");
  const items = envelope.rawItems.map(normalizeInvoice);
  const parsed = openproviderInvoiceListSchema.safeParse({
    accountId,
    provider: "openprovider",
    resource: "invoices",
    items,
    total: envelope.total,
    limit: page.limit,
    offset: page.offset,
    fetchedAt: new Date().toISOString(),
  });
  if (!parsed.success) throw shapeError("OpenProvider 返回了无法识别的发票记录。");
  return parsed.data;
}
