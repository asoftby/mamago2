-- Additive, transactional projection. No application request scans source content.
-- The initial population is a one-time migration; subsequent writes refresh only
-- their affected publication, including raw SQL, imports, moderation and cascades.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE TYPE "BusinessContentAssistantPublicationKind" AS ENUM ('PLACE', 'EVENT');
CREATE TABLE "BusinessContentAssistantCandidate" (
  "kind" "BusinessContentAssistantPublicationKind" NOT NULL,
  "publicationId" TEXT NOT NULL,
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "issues" TEXT[] NOT NULL,
  "hasIssues" BOOLEAN NOT NULL,
  "eligibleThrough" TIMESTAMP(3),
  CONSTRAINT "BusinessContentAssistantCandidate_pkey" PRIMARY KEY ("kind", "publicationId"),
  CONSTRAINT "BusinessContentAssistantCandidate_issues_check" CHECK (
    "hasIssues" = (cardinality("issues") > 0) AND
    "issues" <@ ARRAY['description', 'photos', 'hours', 'contacts', 'age']::TEXT[]
  )
);
CREATE INDEX "BusinessContentAssistantCandidate_lookup_idx"
  ON "BusinessContentAssistantCandidate" ("businessId", "kind", "hasIssues", "eligibleThrough", "publicationId");
CREATE INDEX "ActivitySession_assistant_active_start_idx"
  ON "ActivitySession" ("activityId", "withdrawnAt", "startsAt");

-- Match JavaScript trim()/\s (not PostgreSQL's locale-dependent whitespace class).
CREATE FUNCTION mamago_assistant_has_text(value TEXT) RETURNS BOOLEAN
LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
  SELECT COALESCE(translate(value,
    U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF',
    '') <> '', FALSE)
$$;

-- Emptiness contract mirrors stripHtml in src/lib/search/sanitizeSearchText.ts.
-- Other decoded entities (&amp;, &lt;, &gt;, &quot;, &#39;) cannot become empty.
-- The parity regression test exercises both implementations.
CREATE FUNCTION mamago_assistant_has_description(value TEXT) RETURNS BOOLEAN
LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
  SELECT mamago_assistant_has_text(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(value COLLATE "C",
            $re$<script(?![A-Za-z0-9_])[^<]*(?:(?!</script>)<[^<]*)*</script>$re$, ' ', 'gi'),
          $re$<style(?![A-Za-z0-9_])[^<]*(?:(?!</style>)<[^<]*)*</style>$re$, ' ', 'gi'),
        '<[^>]+>', ' ', 'g'),
      '&nbsp;', ' ', 'gi'))
$$;

CREATE FUNCTION mamago_assistant_place_issues(
  description TEXT, gallery BOOLEAN, hours TEXT, contacts TEXT[], policy TEXT, tags TEXT[]
) RETURNS TEXT[] LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN NOT mamago_assistant_has_description(description) THEN 'description' END,
    CASE WHEN NOT gallery THEN 'photos' END,
    CASE WHEN hours IS NULL OR hours = '' THEN 'hours' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM unnest(contacts) c WHERE mamago_assistant_has_text(c)) THEN 'contacts' END,
    CASE WHEN policy = 'UNKNOWN' AND COALESCE(cardinality(tags), 0) = 0 THEN 'age' END
  ], NULL)
$$;

CREATE FUNCTION mamago_assistant_event_issues(
  description TEXT, cover_id TEXT, cover_url TEXT, policy TEXT, tags TEXT[],
  age_min INTEGER, age_max INTEGER, age_label TEXT
) RETURNS TEXT[] LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN NOT mamago_assistant_has_description(description) THEN 'description' END,
    CASE WHEN COALESCE(cover_id, '') = '' AND NOT mamago_assistant_has_text(cover_url) THEN 'photos' END,
    CASE WHEN policy = 'UNKNOWN' AND COALESCE(cardinality(tags), 0) = 0
      AND age_min IS NULL AND age_max IS NULL AND NOT mamago_assistant_has_text(age_label) THEN 'age' END
  ], NULL)
$$;

-- Keep a row even for complete eligible publications. Every refresh locks the
-- parent and versions this row, so overlapping child writes cannot silently
-- overwrite each other's projection under snapshot isolation.
CREATE FUNCTION mamago_assistant_store(
  publication_kind "BusinessContentAssistantPublicationKind", publication_id TEXT,
  business_id TEXT, publication_title TEXT, publication_issues TEXT[], eligible_through TIMESTAMP
) RETURNS VOID LANGUAGE SQL AS $$
  INSERT INTO "BusinessContentAssistantCandidate"
    ("kind", "publicationId", "businessId", "title", "issues", "hasIssues", "eligibleThrough")
  VALUES (publication_kind, publication_id, business_id, publication_title,
    publication_issues, cardinality(publication_issues) > 0, eligible_through)
  ON CONFLICT ("kind", "publicationId") DO UPDATE SET
    "businessId" = EXCLUDED."businessId", "title" = EXCLUDED."title",
    "issues" = EXCLUDED."issues", "hasIssues" = EXCLUDED."hasIssues",
    "eligibleThrough" = EXCLUDED."eligibleThrough"
$$;

CREATE FUNCTION mamago_assistant_refresh_place(publication_id TEXT) RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE
  p "Place"%ROWTYPE;
  r "PlaceRevision"%ROWTYPE;
  issue_list TEXT[];
BEGIN
  SELECT * INTO p FROM "Place" WHERE id = publication_id FOR NO KEY UPDATE;
  IF NOT FOUND OR p."ownerBusinessId" IS NULL OR p.status <> 'PUBLISHED' OR p."archivedAt" IS NOT NULL THEN
    DELETE FROM "BusinessContentAssistantCandidate" WHERE "kind" = 'PLACE' AND "publicationId" = publication_id;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM "PlaceRevision" WHERE "placeId" = p.id AND status IN ('PENDING', 'NEEDS_REVISION')) THEN
    PERFORM mamago_assistant_store('PLACE', p.id, p."ownerBusinessId", p.title, ARRAY[]::TEXT[], NULL);
    RETURN;
  END IF;
  SELECT * INTO r FROM "PlaceRevision"
    WHERE "placeId" = p.id AND status = 'DRAFT'
    ORDER BY "createdAt" DESC, id DESC LIMIT 1;
  IF FOUND THEN
    issue_list := mamago_assistant_place_issues(
      r.description, EXISTS (SELECT 1 FROM "PlaceRevisionImage" WHERE "revisionId" = r.id AND kind = 'GALLERY'),
      COALESCE(r."openingHoursId", p."openingHoursId"),
      ARRAY[r.phone, r.phone2, r.phone3, r.website, r."instagramHandle", r."instagramUrl"],
      r."agePolicy"::TEXT, r."ageTags");
  ELSE
    issue_list := mamago_assistant_place_issues(
      p.description, EXISTS (SELECT 1 FROM "PlaceImage" WHERE "placeId" = p.id AND kind = 'GALLERY'),
      p."openingHoursId", ARRAY[p.phone, p.phone2, p.phone3, p.website, p."instagramHandle", p."instagramUrl"],
      p."agePolicy"::TEXT, p."ageTags");
  END IF;
  PERFORM mamago_assistant_store('PLACE', p.id, p."ownerBusinessId", p.title, issue_list, TIMESTAMP '9999-12-31');
END
$$;

CREATE FUNCTION mamago_assistant_refresh_event(publication_id TEXT) RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE
  a "Activity"%ROWTYPE;
  issue_list TEXT[];
  valid_until TIMESTAMP;
BEGIN
  SELECT * INTO a FROM "Activity" WHERE id = publication_id FOR NO KEY UPDATE;
  IF NOT FOUND OR a."businessId" IS NULL OR a.type <> 'EVENT' OR a.status <> 'PUBLISHED' THEN
    DELETE FROM "BusinessContentAssistantCandidate" WHERE "kind" = 'EVENT' AND "publicationId" = publication_id;
    RETURN;
  END IF;
  issue_list := mamago_assistant_event_issues(a.description, a."coverImageId", a."coverImageUrl",
    a."agePolicy"::TEXT, a."ageTags", a."ageMinMonths", a."ageMaxMonths", a."ageLabel");
  IF cardinality(issue_list) > 0 THEN
    -- Equivalent to getActivityNotExpiredForPublicWhere(now), without a periodic rescan.
    IF a."nextOccurrenceAt" IS NULL AND a."scheduleMode" IN ('ALWAYS', 'ON_DEMAND', 'RECURRING') THEN
      valid_until := TIMESTAMP '9999-12-31';
    ELSE
      valid_until := GREATEST(a."nextOccurrenceAt", (
        SELECT s."startsAt" FROM "ActivitySession" s
        WHERE s."activityId" = a.id AND s."withdrawnAt" IS NULL
        ORDER BY s."startsAt" DESC LIMIT 1
      ));
    END IF;
  END IF;
  PERFORM mamago_assistant_store('EVENT', a.id, a."businessId", a.title, issue_list, valid_until);
END
$$;

CREATE FUNCTION mamago_assistant_place_changed() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(OLD."id", OLD."ownerBusinessId", OLD."status", OLD."archivedAt", OLD."title", OLD."description", OLD."openingHoursId", OLD."phone", OLD."phone2", OLD."phone3", OLD."website", OLD."instagramHandle", OLD."instagramUrl", OLD."agePolicy", OLD."ageTags") IS NOT DISTINCT FROM
       ROW(NEW."id", NEW."ownerBusinessId", NEW."status", NEW."archivedAt", NEW."title", NEW."description", NEW."openingHoursId", NEW."phone", NEW."phone2", NEW."phone3", NEW."website", NEW."instagramHandle", NEW."instagramUrl", NEW."agePolicy", NEW."ageTags") THEN RETURN NULL; END IF;
    IF OLD."id" IS DISTINCT FROM NEW."id" THEN
      PERFORM mamago_assistant_refresh_place(OLD."id");
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM mamago_assistant_refresh_place(OLD."id");
    RETURN NULL;
  END IF;
  PERFORM mamago_assistant_refresh_place(NEW."id");
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_place_changed AFTER INSERT OR UPDATE OF "id", "ownerBusinessId", "status", "archivedAt", "title", "description", "openingHoursId", "phone", "phone2", "phone3", "website", "instagramHandle", "instagramUrl", "agePolicy", "ageTags" OR DELETE
  ON "Place" FOR EACH ROW EXECUTE FUNCTION mamago_assistant_place_changed();

CREATE FUNCTION mamago_assistant_activity_changed() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(OLD."id", OLD."businessId", OLD."status", OLD."type", OLD."title", OLD."description", OLD."coverImageId", OLD."coverImageUrl", OLD."agePolicy", OLD."ageTags", OLD."ageMinMonths", OLD."ageMaxMonths", OLD."ageLabel", OLD."nextOccurrenceAt", OLD."scheduleMode") IS NOT DISTINCT FROM
       ROW(NEW."id", NEW."businessId", NEW."status", NEW."type", NEW."title", NEW."description", NEW."coverImageId", NEW."coverImageUrl", NEW."agePolicy", NEW."ageTags", NEW."ageMinMonths", NEW."ageMaxMonths", NEW."ageLabel", NEW."nextOccurrenceAt", NEW."scheduleMode") THEN RETURN NULL; END IF;
    IF OLD."id" IS DISTINCT FROM NEW."id" THEN
      PERFORM mamago_assistant_refresh_event(OLD."id");
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM mamago_assistant_refresh_event(OLD."id");
    RETURN NULL;
  END IF;
  PERFORM mamago_assistant_refresh_event(NEW."id");
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_activity_changed AFTER INSERT OR UPDATE OF "id", "businessId", "status", "type", "title", "description", "coverImageId", "coverImageUrl", "agePolicy", "ageTags", "ageMinMonths", "ageMaxMonths", "ageLabel", "nextOccurrenceAt", "scheduleMode" OR DELETE
  ON "Activity" FOR EACH ROW EXECUTE FUNCTION mamago_assistant_activity_changed();

CREATE FUNCTION mamago_assistant_placerevision_changed() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(OLD."id", OLD."placeId", OLD."status", OLD."createdAt", OLD."description", OLD."openingHoursId", OLD."phone", OLD."phone2", OLD."phone3", OLD."website", OLD."instagramHandle", OLD."instagramUrl", OLD."agePolicy", OLD."ageTags") IS NOT DISTINCT FROM
       ROW(NEW."id", NEW."placeId", NEW."status", NEW."createdAt", NEW."description", NEW."openingHoursId", NEW."phone", NEW."phone2", NEW."phone3", NEW."website", NEW."instagramHandle", NEW."instagramUrl", NEW."agePolicy", NEW."ageTags") THEN RETURN NULL; END IF;
    IF OLD."placeId" IS DISTINCT FROM NEW."placeId" THEN
      PERFORM mamago_assistant_refresh_place(OLD."placeId");
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM mamago_assistant_refresh_place(OLD."placeId");
    RETURN NULL;
  END IF;
  PERFORM mamago_assistant_refresh_place(NEW."placeId");
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_placerevision_changed AFTER INSERT OR UPDATE OF "id", "placeId", "status", "createdAt", "description", "openingHoursId", "phone", "phone2", "phone3", "website", "instagramHandle", "instagramUrl", "agePolicy", "ageTags" OR DELETE
  ON "PlaceRevision" FOR EACH ROW EXECUTE FUNCTION mamago_assistant_placerevision_changed();

CREATE FUNCTION mamago_assistant_placeimage_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT parent_id FROM (SELECT t."placeId" AS parent_id FROM new_rows t WHERE t.kind = 'GALLERY') changed ORDER BY parent_id LOOP
    PERFORM mamago_assistant_refresh_place(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_placeimage_insert AFTER INSERT ON "PlaceImage"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_placeimage_insert();

CREATE FUNCTION mamago_assistant_placeimage_update() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT parent_id FROM (SELECT t."placeId" AS parent_id FROM old_rows t WHERE t.kind = 'GALLERY' AND NOT EXISTS (SELECT 1 FROM new_rows n WHERE n.id = t.id AND ROW(t."placeId", t."kind") IS NOT DISTINCT FROM ROW(n."placeId", n."kind")) UNION ALL SELECT t."placeId" AS parent_id FROM new_rows t WHERE t.kind = 'GALLERY' AND NOT EXISTS (SELECT 1 FROM old_rows o WHERE o.id = t.id AND ROW(t."placeId", t."kind") IS NOT DISTINCT FROM ROW(o."placeId", o."kind"))) changed ORDER BY parent_id LOOP
    PERFORM mamago_assistant_refresh_place(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_placeimage_update AFTER UPDATE ON "PlaceImage"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_placeimage_update();

CREATE FUNCTION mamago_assistant_placeimage_delete() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT parent_id FROM (SELECT t."placeId" AS parent_id FROM old_rows t WHERE t.kind = 'GALLERY') changed ORDER BY parent_id LOOP
    PERFORM mamago_assistant_refresh_place(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_placeimage_delete AFTER DELETE ON "PlaceImage"
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_placeimage_delete();

CREATE FUNCTION mamago_assistant_placerevisionimage_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT r."placeId" FROM (SELECT t."revisionId" AS parent_id FROM new_rows t WHERE t.kind = 'GALLERY') changed JOIN "PlaceRevision" r ON r.id = changed.parent_id ORDER BY r."placeId" LOOP
    PERFORM mamago_assistant_refresh_place(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_placerevisionimage_insert AFTER INSERT ON "PlaceRevisionImage"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_placerevisionimage_insert();

CREATE FUNCTION mamago_assistant_placerevisionimage_update() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT r."placeId" FROM (SELECT t."revisionId" AS parent_id FROM old_rows t WHERE t.kind = 'GALLERY' AND NOT EXISTS (SELECT 1 FROM new_rows n WHERE n.id = t.id AND ROW(t."revisionId", t."kind") IS NOT DISTINCT FROM ROW(n."revisionId", n."kind")) UNION ALL SELECT t."revisionId" AS parent_id FROM new_rows t WHERE t.kind = 'GALLERY' AND NOT EXISTS (SELECT 1 FROM old_rows o WHERE o.id = t.id AND ROW(t."revisionId", t."kind") IS NOT DISTINCT FROM ROW(o."revisionId", o."kind"))) changed JOIN "PlaceRevision" r ON r.id = changed.parent_id ORDER BY r."placeId" LOOP
    PERFORM mamago_assistant_refresh_place(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_placerevisionimage_update AFTER UPDATE ON "PlaceRevisionImage"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_placerevisionimage_update();

CREATE FUNCTION mamago_assistant_placerevisionimage_delete() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT r."placeId" FROM (SELECT t."revisionId" AS parent_id FROM old_rows t WHERE t.kind = 'GALLERY') changed JOIN "PlaceRevision" r ON r.id = changed.parent_id ORDER BY r."placeId" LOOP
    PERFORM mamago_assistant_refresh_place(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_placerevisionimage_delete AFTER DELETE ON "PlaceRevisionImage"
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_placerevisionimage_delete();

CREATE FUNCTION mamago_assistant_activitysession_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT parent_id FROM (SELECT t."activityId" AS parent_id FROM new_rows t ) changed ORDER BY parent_id LOOP
    PERFORM mamago_assistant_refresh_event(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_activitysession_insert AFTER INSERT ON "ActivitySession"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_activitysession_insert();

CREATE FUNCTION mamago_assistant_activitysession_update() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT parent_id FROM (SELECT t."activityId" AS parent_id FROM old_rows t WHERE NOT EXISTS (SELECT 1 FROM new_rows n WHERE n.id = t.id AND ROW(t."activityId", t."startsAt", t."withdrawnAt") IS NOT DISTINCT FROM ROW(n."activityId", n."startsAt", n."withdrawnAt")) UNION ALL SELECT t."activityId" AS parent_id FROM new_rows t WHERE NOT EXISTS (SELECT 1 FROM old_rows o WHERE o.id = t.id AND ROW(t."activityId", t."startsAt", t."withdrawnAt") IS NOT DISTINCT FROM ROW(o."activityId", o."startsAt", o."withdrawnAt"))) changed ORDER BY parent_id LOOP
    PERFORM mamago_assistant_refresh_event(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_activitysession_update AFTER UPDATE ON "ActivitySession"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_activitysession_update();

CREATE FUNCTION mamago_assistant_activitysession_delete() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE affected TEXT;
BEGIN
  FOR affected IN SELECT DISTINCT parent_id FROM (SELECT t."activityId" AS parent_id FROM old_rows t ) changed ORDER BY parent_id LOOP
    PERFORM mamago_assistant_refresh_event(affected);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER mamago_assistant_activitysession_delete AFTER DELETE ON "ActivitySession"
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION mamago_assistant_activitysession_delete();

-- Only published, business-owned rows need the one-time projection.
-- Installing the triggers and backfilling in one transaction prevents a gap
-- between existing data and new writes. Lock/statement timeouts fail closed.
DO $$
DECLARE publication_id TEXT;
BEGIN
  FOR publication_id IN SELECT id FROM "Place" WHERE status = 'PUBLISHED'
    AND "ownerBusinessId" IS NOT NULL AND "archivedAt" IS NULL ORDER BY id LOOP
    PERFORM mamago_assistant_refresh_place(publication_id);
  END LOOP;
  FOR publication_id IN SELECT id FROM "Activity" WHERE status = 'PUBLISHED'
    AND type = 'EVENT' AND "businessId" IS NOT NULL ORDER BY id LOOP
    PERFORM mamago_assistant_refresh_event(publication_id);
  END LOOP;
END
$$;
COMMIT;
