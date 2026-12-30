import {
  type WhoisBatchItem,
  type WhoisHistoryListQuery,
  type WhoisHistoryListResponse,
  type WhoisHistorySelectionQuery,
  type WhoisHistorySummary,
  type WhoisJob,
  type WhoisJobStatus,
  type WhoisSummary,
  whoisBatchItemSchema,
  whoisJobSchema,
  whoisSummarySchema,
} from "@domain-dashboard/shared";
import { and, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { whoisJobItems, whoisJobs } from "../db/schema.js";
import { HttpError } from "../http/errors.js";
import { emptyWhoisBatchItem, summarizeWhoisItems, WHOIS_INTERRUPTED_MESSAGE } from "./model.js";

export interface WhoisJobHistoryRecorder {
  insertJob(job: WhoisJob): void;
  saveItem(job: WhoisJob, position: number, item: WhoisBatchItem): void;
  saveJob(job: WhoisJob): void;
}

function zeroSummary(): WhoisSummary {
  return summarizeWhoisItems([]);
}

function parseSummary(value: string): WhoisSummary {
  try {
    const parsed = whoisSummarySchema.safeParse(JSON.parse(value) as unknown);
    return parsed.success ? parsed.data : zeroSummary();
  } catch {
    return zeroSummary();
  }
}

function serializeItem(item: WhoisBatchItem): string {
  const { raw: _raw, ...safe } = item as WhoisBatchItem & { raw?: unknown };
  return JSON.stringify(safe);
}

function historyFilterWhere(query: { status?: WhoisJobStatus; q?: string }): SQL | undefined {
  const conditions: SQL[] = [];
  if (query.status) conditions.push(eq(whoisJobs.status, query.status));
  const search = query.q?.trim();
  if (search) {
    const pattern = `%${escapeLike(search.toLowerCase())}%`;
    const domainMatch = sql`exists (select 1 from ${whoisJobItems} where ${whoisJobItems.jobId} = ${whoisJobs.id} and lower(${whoisJobItems.domain}) like ${pattern} escape '\\')`;
    const idMatch = sql`lower(${whoisJobs.id}) like ${pattern} escape '\\'`;
    const combined = or(idMatch, domainMatch);
    if (combined) conditions.push(combined);
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

function parseItem(value: string): WhoisBatchItem {
  const parsed = whoisBatchItemSchema.safeParse(JSON.parse(value) as unknown);
  if (!parsed.success) {
    throw new Error("Stored WHOIS history item is invalid.");
  }
  return parsed.data;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function toDate(value: string | null): Date | null {
  return value ? new Date(value) : null;
}

type JobRow = typeof whoisJobs.$inferSelect;

function rowToSummary(row: JobRow): WhoisHistorySummary {
  return {
    id: row.id,
    status: row.status as WhoisJobStatus,
    concurrency: row.concurrency,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    summary: parseSummary(row.summaryJson),
  };
}

export class WhoisHistoryStore implements WhoisJobHistoryRecorder {
  constructor(private readonly database: AppDatabase) {}

  insertJob(job: WhoisJob): void {
    const now = new Date();
    this.database.db.transaction((tx) => {
      tx.insert(whoisJobs)
        .values({
          id: job.id,
          status: job.status,
          concurrency: job.concurrency,
          summaryJson: JSON.stringify(job.summary),
          createdAt: toDate(job.createdAt) ?? now,
          startedAt: toDate(job.startedAt),
          finishedAt: toDate(job.finishedAt),
          updatedAt: now,
        })
        .run();
      for (const [position, item] of job.items.entries()) {
        tx.insert(whoisJobItems)
          .values({
            jobId: job.id,
            position,
            domain: item.domain,
            status: item.status,
            startedAt: toDate(item.startedAt),
            itemJson: serializeItem(item),
          })
          .run();
      }
    });
  }

  saveItem(job: WhoisJob, position: number, item: WhoisBatchItem): void {
    const now = new Date();
    this.database.db.transaction((tx) => {
      tx.update(whoisJobItems)
        .set({
          status: item.status,
          startedAt: toDate(item.startedAt),
          itemJson: serializeItem(item),
        })
        .where(and(eq(whoisJobItems.jobId, job.id), eq(whoisJobItems.position, position)))
        .run();
      tx.update(whoisJobs)
        .set({ summaryJson: JSON.stringify(job.summary), updatedAt: now })
        .where(eq(whoisJobs.id, job.id))
        .run();
    });
  }

  saveJob(job: WhoisJob): void {
    this.database.db
      .update(whoisJobs)
      .set({
        status: job.status,
        concurrency: job.concurrency,
        summaryJson: JSON.stringify(job.summary),
        startedAt: toDate(job.startedAt),
        finishedAt: toDate(job.finishedAt),
        updatedAt: new Date(),
      })
      .where(eq(whoisJobs.id, job.id))
      .run();
  }

  list(query: WhoisHistoryListQuery): WhoisHistoryListResponse {
    const where = historyFilterWhere(query);
    const totalRow = this.database.db
      .select({ count: sql<number>`count(*)` })
      .from(whoisJobs)
      .where(where)
      .get();
    const total = Number(totalRow?.count ?? 0);
    const rows = this.database.db
      .select()
      .from(whoisJobs)
      .where(where)
      .orderBy(desc(whoisJobs.createdAt), desc(whoisJobs.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)
      .all();
    return {
      items: rows.map(rowToSummary),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  listSelection(query: WhoisHistorySelectionQuery): { ids: string[]; total: number } {
    const where = historyFilterWhere(query);
    const rows = this.database.db
      .select({ id: whoisJobs.id })
      .from(whoisJobs)
      .where(where)
      .orderBy(desc(whoisJobs.createdAt), desc(whoisJobs.id))
      .all() as Array<{ id: string }>;
    const ids = rows.map((row) => row.id);
    return { ids, total: ids.length };
  }

  listExistingIds(ids: string[]): { ids: string[]; total: number } {
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) return { ids: [], total: 0 };
    const existing = new Set<string>();
    for (let index = 0; index < uniqueIds.length; index += 500) {
      const batch = uniqueIds.slice(index, index + 500);
      const rows = this.database.db
        .select({ id: whoisJobs.id })
        .from(whoisJobs)
        .where(inArray(whoisJobs.id, batch))
        .all() as Array<{ id: string }>;
      for (const row of rows) existing.add(row.id);
    }
    const existingIds = uniqueIds.filter((id) => existing.has(id));
    return { ids: existingIds, total: existingIds.length };
  }

  get(id: string): WhoisJob | null {
    const row = this.database.db.select().from(whoisJobs).where(eq(whoisJobs.id, id)).get();
    if (!row) return null;
    const itemRows = this.database.db
      .select()
      .from(whoisJobItems)
      .where(eq(whoisJobItems.jobId, id))
      .orderBy(whoisJobItems.position)
      .all();
    const candidate = {
      id: row.id,
      status: row.status,
      concurrency: row.concurrency,
      createdAt: row.createdAt.toISOString(),
      startedAt: row.startedAt ? row.startedAt.toISOString() : null,
      finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
      summary: parseSummary(row.summaryJson),
      items: itemRows.map((item) => parseItem(item.itemJson)),
    };
    return whoisJobSchema.parse(candidate);
  }

  delete(id: string): number {
    return this.database.db.transaction((tx) => {
      const row = tx
        .select({ status: whoisJobs.status })
        .from(whoisJobs)
        .where(eq(whoisJobs.id, id))
        .get();
      if (!row) {
        throw new HttpError(404, "NOT_FOUND", "历史记录不存在或已删除。");
      }
      if (row.status === "running") {
        throw new HttpError(409, "WHOIS_JOB_RUNNING", "任务仍在运行，不能删除历史记录。", {
          jobId: id,
        });
      }
      tx.delete(whoisJobItems).where(eq(whoisJobItems.jobId, id)).run();
      tx.delete(whoisJobs).where(eq(whoisJobs.id, id)).run();
      return 1;
    });
  }

  deleteBatch(ids: string[]): number {
    const uniqueIds = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
    if (uniqueIds.length === 0) return 0;
    return this.database.db.transaction((tx) => {
      const rows = tx
        .select({ id: whoisJobs.id, status: whoisJobs.status })
        .from(whoisJobs)
        .where(inArray(whoisJobs.id, uniqueIds))
        .all();
      const running = rows.find((row) => row.status === "running");
      if (running) {
        throw new HttpError(409, "WHOIS_JOB_RUNNING", "所选历史记录包含运行中任务，不能删除。", {
          jobId: running.id,
        });
      }
      if (rows.length === 0) return 0;
      const existingIds = rows.map((row) => row.id);
      tx.delete(whoisJobItems).where(inArray(whoisJobItems.jobId, existingIds)).run();
      tx.delete(whoisJobs).where(inArray(whoisJobs.id, existingIds)).run();
      return existingIds.length;
    });
  }

  clearAll(): number {
    return this.database.db.transaction((tx) => {
      const running = tx
        .select({ id: whoisJobs.id })
        .from(whoisJobs)
        .where(eq(whoisJobs.status, "running"))
        .limit(1)
        .get();
      if (running) {
        throw new HttpError(
          409,
          "WHOIS_JOB_RUNNING",
          "存在运行中的注册局查询任务，不能清理全部历史。",
          {
            jobId: running.id,
          },
        );
      }
      const totalRow = tx.select({ count: sql<number>`count(*)` }).from(whoisJobs).get();
      const total = Number(totalRow?.count ?? 0);
      tx.delete(whoisJobItems).run();
      tx.delete(whoisJobs).run();
      return total;
    });
  }

  recoverInterrupted(now = Date.now()): number {
    const recoveredAt = new Date(now);
    return this.database.db.transaction((tx) => {
      const runningJobs = tx.select().from(whoisJobs).where(eq(whoisJobs.status, "running")).all();
      for (const row of runningJobs) {
        const itemRows = tx
          .select()
          .from(whoisJobItems)
          .where(eq(whoisJobItems.jobId, row.id))
          .orderBy(whoisJobItems.position)
          .all();
        const items: WhoisBatchItem[] = [];
        for (const itemRow of itemRows) {
          let item: WhoisBatchItem;
          try {
            item = parseItem(itemRow.itemJson);
          } catch {
            item = emptyWhoisBatchItem(itemRow.domain);
          }
          if (item.status === "queued" || item.status === "running") {
            item = {
              ...item,
              status: "failed",
              errorCode: "INTERRUPTED",
              errorMessage: WHOIS_INTERRUPTED_MESSAGE,
              fetchedAt: null,
              durationMs: 0,
              cached: false,
            };
            tx.update(whoisJobItems)
              .set({
                status: item.status,
                itemJson: serializeItem(item),
              })
              .where(
                and(eq(whoisJobItems.jobId, row.id), eq(whoisJobItems.position, itemRow.position)),
              )
              .run();
          }
          items.push(item);
        }
        tx.update(whoisJobs)
          .set({
            status: "interrupted",
            summaryJson: JSON.stringify(summarizeWhoisItems(items)),
            finishedAt: recoveredAt,
            updatedAt: recoveredAt,
          })
          .where(eq(whoisJobs.id, row.id))
          .run();
      }
      return runningJobs.length;
    });
  }
}

export function recoverInterruptedWhoisJobs(database: AppDatabase, now = Date.now()): number {
  return new WhoisHistoryStore(database).recoverInterrupted(now);
}
