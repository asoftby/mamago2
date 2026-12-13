import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const schema = read("prisma/schema.prisma").match(/model PlaceRevision \{[\s\S]*?\n\}/)?.[0] ?? "";
for (const field of ["primaryCategoryId", "subcategoryIds", "categoryEdited", "priceItems", "priceEdited", "faqEdited", "instagramEdited"]) {
  assert.match(schema, new RegExp("\\b" + field + "\\b"));
}
const service = read("src/server/services/placeRevision.service.ts");
assert.match(service, /const allowedFields = \[/);
assert.doesNotMatch(service, /data:\s*\{\s*\.\.\.revisionData\b/);
assert.match(service, /validDataFiltered\.categoryEdited = true/);
assert.match(service, /validDataFiltered\.priceEdited = true/);
assert.match(service, /validDataFiltered\.instagramEdited = true/);
assert.match(service, /validatePlaceCategories\(revision\)/);
assert.match(service, /revision\.categoryEdited \? \{ primaryCategoryId/);
assert.match(service, /tx\.placeSubcategory\.createMany/);
assert.match(service, /priceFrom: normalizedPrice\.min/);
assert.match(service, /faqEdited \? \{ faqItems/);
const loader = read("src/lib/content-editor/loadPlaceForWizard.ts");
assert.match(loader, /activeRevision\.categoryEdited/);
assert.match(loader, /activeRevision\.priceEdited/);
for (const path of ["src/app/api/business/places/[id]/revision/route.ts", "src/app/api/business/places/[id]/revision/submit/route.ts"]) {
  const route = read(path);
  assert.match(route, /Не удалось сохранить изменения/);
  assert.doesNotMatch(route, /return NextResponse\.json\(\{ error: message \}, \{ status: 400 \}\);\s*\}\s*catch/);
}
// FAQ is applied on approval only when the revision edited it, so preview and
// moderation must show the live FAQ otherwise.
assert.match(read("src/app/(public)/me/places/[id]/preview/page.tsx"), /activeRevision\?\.faqEdited \? activeRevision\.faqItems : place\.faqItems/);
assert.match(read("src/components/admin/PlaceRevisionModerationView.tsx"), /revision\.faqEdited \? revision\.faqItems : place\.faqItems/);
// Decisions are bound to the place in the path and to the loaded row.
const moderationRoute = read("src/app/api/admin/moderation/places/[id]/revision/route.ts");
assert.equal(moderationRoute.match(/\{ placeId \}\)/g)?.length, 3);
assert.equal(service.match(/await claimPendingRevision\(tx, revision/g)?.length, 3);
console.log("Place revision field contract: OK");
