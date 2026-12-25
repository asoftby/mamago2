-- New class sections: languages, science, IT, general development. Additive: existing rows are not changed,
-- and a section stays hidden in the public catalogue until it has a published class.
INSERT INTO "DiscoveryClassChip" ("id", "title", "slug", "sortOrder", "isActive", "isDefault", "isSystem", "entityType", "surfaceKey", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'Языки', 'languages', 100, true, false, true, 'OFFER', 'CLASSES', now()),
  (gen_random_uuid()::text, 'Наука', 'science', 110, true, false, true, 'OFFER', 'CLASSES', now()),
  (gen_random_uuid()::text, 'IT', 'it', 120, true, false, true, 'OFFER', 'CLASSES', now()),
  (gen_random_uuid()::text, 'Общее развитие', 'development', 130, true, false, true, 'OFFER', 'CLASSES', now())
ON CONFLICT ("slug") DO NOTHING;
