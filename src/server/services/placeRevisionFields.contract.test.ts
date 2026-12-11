import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const schema = read("prisma/schema.prisma").match(/model PlaceRevision \{[\s\S]*?\n\}/)?.[0] ?? "";
for (const field of ["primaryCategoryId", "subcategoryIds", "categoryEdited", "priceItems", "priceEdited", "faqEdited"]) {
  assert.match(schema, new RegExp("\\b" + field + "\\b"));
}
const service = read("src/server/services/placeRevision.service.ts");
assert.match(service, /const allowedFields = \[/);
assert.doesNotMatch(service, /data:\s*\{\s*\.\.\.revisionData\b/);
assert.match(service, /validDataFiltered\.categoryEdited = true/);
assert.match(service, /validDataFiltered\.priceEdited = true/);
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
console.log("Place revision field contract: OK");
