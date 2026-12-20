-- 2026-12-20: 注册局批量查询历史。保存任务摘要与结构化公开结果，不含原始响应与完整联系人。
CREATE TABLE whois_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  status TEXT NOT NULL,
  concurrency INTEGER NOT NULL,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX whois_jobs_created_idx ON whois_jobs(created_at);
--> statement-breakpoint
CREATE INDEX whois_jobs_status_idx ON whois_jobs(status);
--> statement-breakpoint
CREATE TABLE whois_job_items (
  job_id TEXT NOT NULL REFERENCES whois_jobs(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  domain TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at INTEGER,
  item_json TEXT NOT NULL,
  PRIMARY KEY (job_id, position)
);
--> statement-breakpoint
CREATE INDEX whois_job_items_job_status_idx ON whois_job_items(job_id, status);
--> statement-breakpoint
CREATE INDEX whois_job_items_domain_idx ON whois_job_items(domain);
