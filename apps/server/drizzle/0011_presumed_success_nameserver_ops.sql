-- 2026-12-24: 兼容“写入未报错但回读为空”的旧 NS 操作记录：由 unknown 转为 presumed_success，
-- 并重算受影响 operation 的汇总与顶层状态，使既有记录与新语义一致（不修改其他操作或字段）。
UPDATE operation_items
SET status = 'presumed_success'
WHERE status = 'unknown'
  AND error_code = 'READBACK_UNVERIFIED'
  AND readback_json IS NOT NULL
  AND json_valid(readback_json)
  AND json_extract(readback_json, '$.verified') = 0
  AND json_array_length(readback_json, '$.nameservers') = 0
  AND operation_id IN (SELECT id FROM operations WHERE action = 'nameservers.update');
--> statement-breakpoint
UPDATE operations
SET summary_json = (
      SELECT json_object(
        'total', COUNT(*),
        'succeeded', SUM(CASE WHEN status IN ('succeeded', 'presumed_success') THEN 1 ELSE 0 END),
        'failed', SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END),
        'unknown', SUM(CASE WHEN status = 'unknown' THEN 1 ELSE 0 END),
        'skipped', SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END)
      )
      FROM operation_items
      WHERE operation_id = operations.id
    ),
    status = (
      SELECT CASE
        WHEN COUNT(*) > 0
          AND SUM(CASE WHEN status IN ('succeeded', 'presumed_success') THEN 1 ELSE 0 END) = COUNT(*)
          AND SUM(CASE WHEN status = 'presumed_success' THEN 1 ELSE 0 END) > 0
          THEN 'presumed_success'
        WHEN COUNT(*) > 0
          AND SUM(CASE WHEN status = 'succeeded' THEN 1 ELSE 0 END) = COUNT(*)
          THEN 'succeeded'
        WHEN SUM(CASE WHEN status IN ('succeeded', 'presumed_success') THEN 1 ELSE 0 END) > 0
          THEN 'partial'
        ELSE 'failed'
      END
      FROM operation_items
      WHERE operation_id = operations.id
    )
WHERE action = 'nameservers.update'
  AND status IN ('failed', 'partial', 'succeeded')
  AND EXISTS (
    SELECT 1
    FROM operation_items
    WHERE operation_id = operations.id AND status = 'presumed_success'
  );
