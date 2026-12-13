import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

export const providerAccounts = sqliteTable("provider_accounts", {
  id: text("id").primaryKey(),
  providerId: text("provider").notNull(),
  label: text("label").notNull(),
  mode: text("mode").notNull(),
  credentialsCiphertext: text("credentials_ciphertext").notNull(),
  capabilitiesJson: text("capabilities_json").notNull().default("{}"),
  status: text("status").notNull().default("unknown"),
  lastCheckedAt: integer("last_checked_at", { mode: "timestamp_ms" }),
  lastListSyncAt: integer("last_list_sync_at", { mode: "timestamp_ms" }),
  ...timestamps,
});

export const domains = sqliteTable(
  "domains",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => providerAccounts.id, { onDelete: "cascade" }),
    providerId: text("provider").notNull(),
    name: text("name").notNull(),
    unicodeName: text("unicode_name"),
    tld: text("tld").notNull(),
    statusRaw: text("status_raw").notNull(),
    statusNorm: text("status_norm").notNull(),
    lifecycle: text("lifecycle"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    renewalAt: integer("renewal_at", { mode: "timestamp_ms" }),
    autoRenew: integer("auto_renew", { mode: "boolean" }).notNull().default(false),
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    privacy: integer("privacy", { mode: "boolean" }).notNull().default(false),
    nameserversJson: text("nameservers_json").notNull().default("[]"),
    flagsJson: text("flags_json").notNull().default("{}"),
    rawJson: text("raw_json").notNull().default("{}"),
    lastSyncedAt: integer("last_synced_at", { mode: "timestamp_ms" }).notNull(),
    detailSyncedAt: integer("detail_synced_at", { mode: "timestamp_ms" }),
    syncError: text("sync_error"),
  },
  (table) => [
    uniqueIndex("domains_name_unique").on(table.name),
    uniqueIndex("domains_account_name_unique").on(table.accountId, table.name),
    index("domains_status_norm_idx").on(table.statusNorm),
    index("domains_expires_at_idx").on(table.expiresAt),
    index("domains_provider_idx").on(table.providerId),
    index("domains_tld_idx").on(table.tld),
  ],
);

export const nameserverPreviews = sqliteTable("nameserver_previews", {
  id: text("id").primaryKey(),
  domainIdsJson: text("domain_ids_json").notNull(),
  targetNameserversJson: text("target_nameservers_json").notNull(),
  itemsJson: text("items_json").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  consumedAt: integer("consumed_at", { mode: "timestamp_ms" }),
});

export const operations = sqliteTable(
  "operations",
  {
    id: text("id").primaryKey(),
    action: text("action").notNull(),
    status: text("status").notNull(),
    previewId: text("preview_id").references(() => nameserverPreviews.id, { onDelete: "set null" }),
    idempotencyKey: text("idempotency_key"),
    requestId: text("request_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    summaryJson: text("summary_json").notNull().default("{}"),
    error: text("error"),
  },
  (table) => [uniqueIndex("operations_idempotency_unique").on(table.idempotencyKey)],
);

export const operationItems = sqliteTable(
  "operation_items",
  {
    id: text("id").primaryKey(),
    operationId: text("operation_id")
      .notNull()
      .references(() => operations.id, { onDelete: "cascade" }),
    domainId: text("domain_id").references(() => domains.id, { onDelete: "set null" }),
    domainName: text("domain_name").notNull(),
    status: text("status").notNull(),
    beforeJson: text("before_json").notNull().default("{}"),
    afterJson: text("after_json").notNull().default("{}"),
    readbackJson: text("readback_json"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    attempts: integer("attempts").notNull().default(0),
    providerRequestId: text("provider_request_id"),
  },
  (table) => [index("operation_items_operation_idx").on(table.operationId, table.status)],
);

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().default("local"),
  data: text("data").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
