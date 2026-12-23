-- 2026-12-23: 账号资料字段来源（config / api）；仅新增可空列，不回填旧数据。
ALTER TABLE provider_accounts ADD COLUMN login_name_source TEXT;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN profile_email_source TEXT;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN profile_name_source TEXT;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN external_id_source TEXT;
