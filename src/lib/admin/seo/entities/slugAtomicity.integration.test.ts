/** Disposable localhost PostgreSQL only. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { prismaBase as db } from "@/lib/prisma";
import { SlugTakenError } from "@/lib/slug/slugTakenError";
import { applyPlaceSeoUpdate, applyRouteSeoUpdate } from "./applyEntitySeoUpdate";

const url = process.env.DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Disposable localhost PostgreSQL required");
after(() => db.$disconnect());

const marker = randomUUID().slice(0, 8);

async function setup() {
  const owner = await db.user.create({ data: { email: `slug-${randomUUID()}@example.invalid` } });
  const country = (await db.country.findUnique({ where: { isoCode: "BY" } }))
    ?? await db.country.create({ data: { name: "Belarus", slug: `by-${marker}`, isoCode: "BY", isActive: true } });
  const suffix = marker.replace(/[0-9]/g, (d) => String.fromCharCode(103 + Number(d)));
  const city = await db.city.create({ data: { name: "Slug city", slug: `slug-city-${suffix}-${randomUUID().slice(0, 4)}`, countryId: country.id } });
  const place = (slug: string) => db.place.create({
    data: { title: slug, shortDesc: "Synthetic", createdByUserId: owner.id, cityId: city.id, slug },
  });
  return { city, place };
}

const read = async (id: string) => ({
  ...(await db.place.findUniqueOrThrow({ where: { id }, select: { slug: true, seoCanonicalUrl: true, seoTitle: true } })),
  history: (await db.placeSlugHistory.findMany({ where: { placeId: id }, select: { slug: true } })).map((row) => row.slug).sort(),
});

test("returning to a former address keeps saving", async () => {
  const { place } = await setup();
  const { id } = await place(`one-${marker}`);
  for (const slug of ["two", "one", "two", "one"]) await applyPlaceSeoUpdate(id, { slug: `${slug}-${marker}` });
  const state = await read(id);
  assert.equal(state.slug, `one-${marker}`);
  assert.deepEqual(state.history, [`one-${marker}`, `two-${marker}`]);
  assert.ok(state.seoCanonicalUrl?.endsWith(`/places/one-${marker}`));
});

test("a failed metadata write rolls back the address, history and canonical", async () => {
  const { place } = await setup();
  const { id } = await place(`keep-${marker}`);
  await applyPlaceSeoUpdate(id, { slug: `kept-${marker}` });
  const before = await read(id);
  // PostgreSQL refuses NUL, so the write after the slug change fails.
  await assert.rejects(applyPlaceSeoUpdate(id, { slug: `lost-${marker}`, seoTitle: "\u0000" }));
  assert.deepEqual(await read(id), before);
});

test("another place's current or former address is refused without changes", async () => {
  const { place } = await setup();
  const first = await place(`first-${marker}`);
  const second = await place(`second-${marker}`);
  await applyPlaceSeoUpdate(first.id, { slug: `moved-${marker}` });
  const before = await read(second.id);
  for (const slug of [`first-${marker}`, `moved-${marker}`]) {
    await assert.rejects(applyPlaceSeoUpdate(second.id, { slug }), SlugTakenError);
  }
  assert.deepEqual(await read(second.id), before);
});

test("parallel changes keep every address the entity has had", async () => {
  const { place } = await setup();
  const { id } = await place(`start-${marker}`);
  const targets = [`left-${marker}`, `right-${marker}`];
  await Promise.all(targets.map((slug) => applyPlaceSeoUpdate(id, { slug })));
  const state = await read(id);
  assert.ok(targets.includes(state.slug!));
  assert.deepEqual([...state.history, state.slug].sort(), [`start-${marker}`, ...targets].sort());
  assert.ok(state.seoCanonicalUrl?.endsWith(`/places/${state.slug}`));
});

test("route addresses follow the same rules", async () => {
  const route = await db.route.create({ data: { title: "Synthetic route", slug: `route-a-${marker}` } });
  for (const slug of ["route-b", "route-a", "route-b"]) await applyRouteSeoUpdate(route.id, { slug: `${slug}-${marker}` });
  const row = await db.route.findUniqueOrThrow({ where: { id: route.id } });
  assert.equal(row.slug, `route-b-${marker}`);
  assert.ok(row.seoCanonicalUrl?.endsWith(`/routes/route-b-${marker}`));
});
