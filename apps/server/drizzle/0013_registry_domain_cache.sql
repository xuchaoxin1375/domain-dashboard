-- 2026-12-26: 注册局基本信息长期快照缓存；只保存归一化公开字段（不含 raw 与完整联系人），
-- 不设过期时间；无快照时回退读取旧 registry_nameserver_cache 作为部分快照。
CREATE TABLE IF NOT EXISTS registry_domain_cache (
  domain TEXT PRIMARY KEY NOT NULL,
  snapshot_json TEXT,
  status TEXT,
  source TEXT,
  fetched_at INTEGER,
  last_attempt_at INTEGER,
  last_error_code TEXT,
  updated_at INTEGER NOT NULL
);
