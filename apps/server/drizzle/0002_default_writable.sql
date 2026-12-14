-- 2026-12-14: 默认开放写权限。已有 live 只读账号一次性改为可写；
-- 之后仍可在账号编辑中切回只读作为安全阀。
UPDATE provider_accounts
SET mode = 'read_write',
    updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE kind = 'live' AND mode = 'read_only';
