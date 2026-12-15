-- 2026-12-15: 账号级全量刷新跳过与认证失败阻断。
-- sync_paused 由用户显式勾选；last_error_* 保存最近一次同步失败，
-- 其中 PROVIDER_AUTH（401/403）会在下一次全量刷新时默认跳过。
ALTER TABLE provider_accounts ADD COLUMN sync_paused INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN last_error_code TEXT;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN last_error_message TEXT;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN last_error_at INTEGER;
