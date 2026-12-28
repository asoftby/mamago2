-- Занятия: возраст у группы, языки и направления, три новых раздела. Только добавление.
ALTER TABLE "OfferClassGroup" ADD COLUMN "ageGroups" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Offer" ADD COLUMN "classLanguages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Offer" ADD COLUMN "classDirections" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Разделы занятий — это DiscoveryClassChip; категории class-* создаются из них кодом.
INSERT INTO "DiscoveryClassChip" ("id", "title", "slug", "sortOrder", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'Языки', 'languages', 100, now()),
  (gen_random_uuid()::text, 'Наука', 'science', 110, now()),
  (gen_random_uuid()::text, 'IT', 'it', 120, now())
ON CONFLICT ("slug") DO NOTHING;
