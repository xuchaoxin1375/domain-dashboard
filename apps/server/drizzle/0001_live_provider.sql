ALTER TABLE provider_accounts ADD COLUMN kind TEXT NOT NULL DEFAULT 'mock';
--> statement-breakpoint
DROP INDEX IF EXISTS domains_name_unique;
