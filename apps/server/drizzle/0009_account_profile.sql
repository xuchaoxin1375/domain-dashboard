-- 2026-12-23: 账号资料白名单列（来自配置 CSV 或 OpenProvider/Ultahost 只读 API）；仅新增可空列，不回填旧数据。
ALTER TABLE provider_accounts ADD COLUMN login_name TEXT;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN profile_email TEXT;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN profile_name TEXT;
--> statement-breakpoint
ALTER TABLE provider_accounts ADD COLUMN external_id TEXT;
