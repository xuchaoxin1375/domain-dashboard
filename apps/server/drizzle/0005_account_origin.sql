-- 2026-12-15: 区分配置文件来源账号与手动/Mock 账号。
-- 既有 live 账号按配置文件来源处理，便于识别已从 CSV 删除但仍留在本地的账号；
-- 之后手动添加与 Mock 账号使用默认 manual，不参与配置同步推断移除。
ALTER TABLE provider_accounts ADD COLUMN origin TEXT NOT NULL DEFAULT 'manual';
--> statement-breakpoint
UPDATE provider_accounts SET origin = 'config' WHERE kind = 'live';
