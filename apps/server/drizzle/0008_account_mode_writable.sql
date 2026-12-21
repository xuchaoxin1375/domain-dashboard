-- 2026-12-21: 只读/可写模式已彻底移除；保留 mode 列为遗留列，统一规范为 read_write。
UPDATE provider_accounts
SET mode = 'read_write'
WHERE mode <> 'read_write';
