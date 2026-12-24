-- 2026-12-24: 域名列表的注册局名称服务器长期缓存；只保存公开、确定性的紧凑结论，
-- 不设过期时间，仅在用户通过域名详情手动刷新或详情查询得到新结果时覆盖。
CREATE TABLE IF NOT EXISTS registry_nameserver_cache (
  domain TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  nameservers_json TEXT NOT NULL DEFAULT '[]',
  source TEXT,
  fetched_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
