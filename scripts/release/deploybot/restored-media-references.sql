-- Run ONLY against the isolated restored PostgreSQL database.
-- Canonical managed URLs from every non-deleted MediaAsset; external URLs
-- and legacy aliases are not independent files in the runtime storage volume.
SELECT coalesce(json_agg(DISTINCT ref ORDER BY ref), '[]'::json)
FROM (
  SELECT btrim(candidate.ref) AS ref
  FROM "MediaAsset"
  CROSS JOIN LATERAL (VALUES ("publicUrl"), ("storageKey")) AS candidate(ref)
  WHERE "deletedAt" IS NULL AND "status"::text <> 'DELETED'
) AS assets
WHERE strpos(ref, '/api/media/file/') > 0;
