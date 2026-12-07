-- Only the isolated restored database. Both columns may reference local files.
-- Canonical relative routes and approved production origins; ignore external
-- hosts and markers in query parameters. Return normalized relative URLs.
WITH refs AS (
  SELECT btrim(candidate.ref) AS ref
  FROM public."MediaAsset"
  CROSS JOIN LATERAL (VALUES ("publicUrl"), ("storageKey")) AS candidate(ref)
  WHERE "deletedAt" IS NULL AND "status"::text <> 'DELETED'
), local_refs AS (
  SELECT CASE
    WHEN ref LIKE '/api/media/file/%' THEN ref
    WHEN lower(substring(ref FROM '^[^:]+://[^/?#]+')) IN
      ('https://mamago.by', 'https://www.mamago.by', 'https://mamago.by:443',
       'https://www.mamago.by:443', 'http://mamago.by', 'http://www.mamago.by',
       'http://mamago.by:80', 'http://www.mamago.by:80')
    THEN substring(ref FROM '^[^:]+://[^/?#]+(/.*)$')
    ELSE NULL END AS ref
  FROM refs
)
SELECT coalesce(json_agg(DISTINCT ref ORDER BY ref), '[]'::json)
FROM local_refs WHERE ref LIKE '/api/media/file/%';
