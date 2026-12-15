import {
  domainWhoisLookupRequestSchema,
  whoisJobCreateRequestSchema,
  whoisJobResponseSchema,
  whoisJobSchema,
  whoisLookupRequestSchema,
  whoisLookupResultSchema,
} from "@domain-dashboard/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { domains } from "../db/schema.js";
import { HttpError } from "../http/errors.js";
import { whoisCsvFilename, whoisJobCsv } from "../whois/csv.js";
import type { WhoisJobManager } from "../whois/jobs.js";
import type { WhoisService } from "../whois/lookup.js";

type WhoisRouteService = Pick<WhoisService, "lookup">;

export function registerWhoisRoutes(
  app: FastifyInstance,
  database: AppDatabase,
  whoisService: WhoisRouteService,
  whoisJobs: WhoisJobManager,
): void {
  app.post("/whois/lookup", async (request) => {
    const parsed = whoisLookupRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Invalid WHOIS lookup request.",
        parsed.error.issues,
      );
    }
    const result = await whoisService.lookup(parsed.data.domain, {
      forceRefresh: parsed.data.refresh === true,
    });
    return whoisLookupResultSchema.parse(result);
  });

  app.post("/domains/:id/whois", async (request) => {
    const parsed = domainWhoisLookupRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Invalid WHOIS lookup request.",
        parsed.error.issues,
      );
    }
    const id = (request.params as { id: string }).id;
    const row = database.db
      .select({ name: domains.name })
      .from(domains)
      .where(eq(domains.id, id))
      .get();
    if (!row) throw new HttpError(404, "NOT_FOUND", "Domain not found.");
    const result = await whoisService.lookup(row.name, {
      forceRefresh: parsed.data.refresh === true,
    });
    return whoisLookupResultSchema.parse(result);
  });

  app.post("/whois/jobs", async (request, reply) => {
    const parsed = whoisJobCreateRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Invalid WHOIS job request.",
        parsed.error.issues,
      );
    }
    const job = whoisJobs.createJob(parsed.data.domains);
    return reply.code(202).send(whoisJobSchema.parse(job));
  });

  app.get("/whois/jobs/current", async () =>
    whoisJobResponseSchema.parse({ job: whoisJobs.current() }),
  );

  app.get("/whois/jobs/:id", async (request) => {
    const job = whoisJobs.get((request.params as { id: string }).id);
    if (!job) throw new HttpError(404, "NOT_FOUND", "WHOIS job not found.");
    return whoisJobSchema.parse(job);
  });

  app.post("/whois/jobs/:id/retry", async (request, reply) => {
    const job = whoisJobs.retry((request.params as { id: string }).id);
    return reply.code(202).send(whoisJobSchema.parse(job));
  });

  app.get("/whois/jobs/:id/export.csv", async (request, reply) => {
    const job = whoisJobs.get((request.params as { id: string }).id);
    if (!job) throw new HttpError(404, "NOT_FOUND", "WHOIS job not found.");
    if (job.status === "running") {
      throw new HttpError(409, "WHOIS_JOB_RUNNING", "任务仍在运行，完成后才能导出 CSV。");
    }
    const filename = whoisCsvFilename();
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="${filename}"`)
      .send(whoisJobCsv(job));
  });
}
