CREATE TABLE provider_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  mode TEXT NOT NULL,
  credentials_ciphertext TEXT NOT NULL,
  capabilities_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'unknown',
  last_checked_at INTEGER,
  last_list_sync_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE domains (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES provider_accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  name TEXT NOT NULL,
  unicode_name TEXT,
  tld TEXT NOT NULL,
  status_raw TEXT NOT NULL,
  status_norm TEXT NOT NULL,
  lifecycle TEXT,
  expires_at INTEGER,
  renewal_at INTEGER,
  auto_renew INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  privacy INTEGER NOT NULL DEFAULT 0,
  nameservers_json TEXT NOT NULL DEFAULT '[]',
  flags_json TEXT NOT NULL DEFAULT '{}',
  raw_json TEXT NOT NULL DEFAULT '{}',
  last_synced_at INTEGER NOT NULL,
  detail_synced_at INTEGER,
  sync_error TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX domains_name_unique ON domains(name);
--> statement-breakpoint
CREATE UNIQUE INDEX domains_account_name_unique ON domains(account_id, name);
--> statement-breakpoint
CREATE INDEX domains_status_norm_idx ON domains(status_norm);
--> statement-breakpoint
CREATE INDEX domains_expires_at_idx ON domains(expires_at);
--> statement-breakpoint
CREATE INDEX domains_provider_idx ON domains(provider);
--> statement-breakpoint
CREATE INDEX domains_tld_idx ON domains(tld);
--> statement-breakpoint
CREATE TABLE nameserver_previews (
  id TEXT PRIMARY KEY NOT NULL,
  domain_ids_json TEXT NOT NULL,
  target_nameservers_json TEXT NOT NULL,
  items_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
--> statement-breakpoint
CREATE TABLE operations (
  id TEXT PRIMARY KEY NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL,
  preview_id TEXT REFERENCES nameserver_previews(id) ON DELETE SET NULL,
  idempotency_key TEXT,
  request_id TEXT,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  summary_json TEXT NOT NULL DEFAULT '{}',
  error TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX operations_idempotency_unique ON operations(idempotency_key);
--> statement-breakpoint
CREATE TABLE operation_items (
  id TEXT PRIMARY KEY NOT NULL,
  operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
  domain_id TEXT REFERENCES domains(id) ON DELETE SET NULL,
  domain_name TEXT NOT NULL,
  status TEXT NOT NULL,
  before_json TEXT NOT NULL DEFAULT '{}',
  after_json TEXT NOT NULL DEFAULT '{}',
  readback_json TEXT,
  error_code TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  provider_request_id TEXT
);
--> statement-breakpoint
CREATE INDEX operation_items_operation_idx ON operation_items(operation_id, status);
--> statement-breakpoint
CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL DEFAULT 'local',
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
