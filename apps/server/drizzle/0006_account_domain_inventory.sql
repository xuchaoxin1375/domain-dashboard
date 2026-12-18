-- 2026-12-18: Wix 等没有全量域名列表接口的注册商使用外部提供的域名清单。
-- 其他注册商保持默认空数组，不影响既有账号与同步行为。
ALTER TABLE provider_accounts ADD COLUMN domain_inventory_json TEXT NOT NULL DEFAULT '[]';
