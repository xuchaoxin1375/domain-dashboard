-- 2026-12-15: 服务端批次历史。批次清单、进度与子 operation 关联；
-- 逐域名结果继续保存在 operations / operation_items。
CREATE TABLE nameserver_batches (
  id TEXT PRIMARY KEY NOT NULL,
  status TEXT NOT NULL,
  target_nameservers_json TEXT NOT NULL,
  domain_ids_json TEXT NOT NULL,
  batch_size INTEGER NOT NULL,
  total_batches INTEGER NOT NULL,
  next_batch_index INTEGER NOT NULL DEFAULT 0,
  current_operation_id TEXT REFERENCES operations(id) ON DELETE SET NULL,
  current_batch_index INTEGER,
  pause_code TEXT,
  pause_message TEXT,
  stop_requested INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT NOT NULL DEFAULT '{}',
  idempotency_key TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER
);
--> statement-breakpoint
CREATE UNIQUE INDEX nameserver_batches_idempotency_unique ON nameserver_batches(idempotency_key);
--> statement-breakpoint
CREATE INDEX nameserver_batches_status_idx ON nameserver_batches(status);
--> statement-breakpoint
CREATE INDEX nameserver_batches_created_idx ON nameserver_batches(created_at);
--> statement-breakpoint
CREATE TABLE nameserver_batch_operations (
  batch_id TEXT NOT NULL REFERENCES nameserver_batches(id) ON DELETE CASCADE,
  batch_index INTEGER NOT NULL,
  operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (batch_id, batch_index)
);
--> statement-breakpoint
CREATE UNIQUE INDEX nameserver_batch_operations_operation_unique ON nameserver_batch_operations(operation_id);
