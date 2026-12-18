/** Disposable localhost PostgreSQL only. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { prismaBase as db, searchIndexer } from "@/lib/prisma";
import { SlugTakenError } from "@/lib/slug/slugTakenError";
import { findActivityBySlug } from "@/lib/slug/activitySlugService";
import { findArticleBySlug } from "@/lib/slug/articleSlugService";
import { findOfferBySlugInCity } from "@/lib/slug/offerSlugService";
import { findPlaceBySlugInCity } from "@/lib/slug/placeSlugService";
import { findRouteBySlug } from "@/lib/slug/routeSlugService";
import {
  applyActivitySeoUpdate,
  applyArticleSeoUpdate,
  applyOfferSeoUpdate,
  applyPlaceSeoUpdate,
  applyRouteSeoUpdate,
} from "./applyEntitySeoUpdate";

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
  const history = await db.routeSlugHistory.findMany({ where: { routeId: route.id }, select: { slug: true } });
  assert.deepEqual(history.map((entry) => entry.slug).sort(), [`route-a-${marker}`, `route-b-${marker}`]);
  assert.deepEqual(await findRouteBySlug(`route-a-${marker}`), { routeId: route.id, isRedirect: true });
});

test("a failed post-commit search refresh does not fail or roll back the saved address", async (t) => {
  const { place } = await setup();
  const { id } = await place(`index-old-${marker}`);
  const next = `index-new-${marker}`;
  const refreshed = t.mock.method(searchIndexer, "upsertPlace", async () => {
    throw new Error("synthetic index failure");
  });
  const errors = t.mock.method(console, "error", () => {});
  await applyPlaceSeoUpdate(id, { slug: next, seoTitle: "Saved despite index failure" });
  const state = await read(id);
  assert.equal(state.slug, next);
  assert.equal(state.seoTitle, "Saved despite index failure");
  assert.deepEqual(state.history, [`index-old-${marker}`]);
  assert.ok(state.seoCanonicalUrl?.endsWith(`/places/${next}`));
  assert.equal(refreshed.mock.callCount(), 1);
  assert.equal(errors.mock.callCount(), 1);
});

type Lookup = { isRedirect: boolean; id: string } | null;

/**
 * A → B → A → B: the current address resolves directly, the former one redirects to the
 * same entity (so no redirect can point back at itself), and nobody else can take it.
 */
async function assertStableAddresses(kind: {
  create: (slug: string) => Promise<string>;
  rename: (id: string, slug: string) => Promise<void>;
  find: (slug: string) => Promise<Lookup>;
  slugOf: (id: string) => Promise<string | null>;
  conflict: "reject" | "suffix";
}) {
  const tag = randomUUID().slice(0, 6);
  const [a, b] = [`addr-a-${tag}`, `addr-b-${tag}`];
  const id = await kind.create(a);
  for (const slug of [b, a, b]) await kind.rename(id, slug);
  assert.deepEqual(await kind.find(b), { id, isRedirect: false });
  assert.deepEqual(await kind.find(a), { id, isRedirect: true });

  const otherId = await kind.create(`other-${tag}`);
  for (const taken of [a, b]) {
    if (kind.conflict === "reject") {
      const previous = await kind.slugOf(otherId);
      await assert.rejects(kind.rename(otherId, taken), SlugTakenError);
      assert.equal(await kind.slugOf(otherId), previous);
    } else {
      await kind.rename(otherId, taken);
      assert.equal(await kind.slugOf(otherId), `${taken}-2`);
      assert.deepEqual(await kind.find(`${taken}-2`), { id: otherId, isRedirect: false });
    }
    assert.deepEqual(await kind.find(a), { id, isRedirect: true });
    assert.deepEqual(await kind.find(b), { id, isRedirect: false });
  }
  assert.deepEqual(await kind.find(a), { id, isRedirect: true });
  assert.deepEqual(await kind.find(b), { id, isRedirect: false });
}

const found = <K extends string>(key: K, row: ({ isRedirect: boolean } & Record<K, string>) | null): Lookup =>
  row && { id: row[key], isRedirect: row.isRedirect };

test("every entity type keeps one owner per address and its whole history", async (t) => {
  const { city, place } = await setup();
  const owner = await db.user.create({ data: { email: `slug-owner-${randomUUID()}@example.invalid` } });

  await t.test("place", () => assertStableAddresses({
    conflict: "reject",
    create: async (slug) => (await place(slug)).id,
    rename: (id, slug) => applyPlaceSeoUpdate(id, { slug }),
    find: async (slug) => found("placeId", await findPlaceBySlugInCity(city.id, slug)),
    slugOf: async (id) => (await db.place.findUniqueOrThrow({ where: { id } })).slug,
  }));
  await t.test("event", () => assertStableAddresses({
    conflict: "suffix",
    create: async (slug) => (await db.activity.create({ data: {
      slug, title: slug, shortDesc: "Synthetic", type: "EVENT", scheduleMode: "ONE_TIME", ownerUserId: owner.id, cityId: city.id,
    } })).id,
    rename: (id, slug) => applyActivitySeoUpdate(id, { slug }),
    find: async (slug) => found("activityId", await findActivityBySlug(slug)),
    slugOf: async (id) => (await db.activity.findUniqueOrThrow({ where: { id } })).slug,
  }));
  await t.test("offer", () => assertStableAddresses({
    conflict: "suffix",
    create: async (slug) => (await db.offer.create({ data: { slug, title: slug, kind: "SERVICE", cityId: city.id } })).id,
    rename: (id, slug) => applyOfferSeoUpdate(id, { slug }),
    find: async (slug) => found("offerId", await findOfferBySlugInCity(city.id, slug)),
    slugOf: async (id) => (await db.offer.findUniqueOrThrow({ where: { id } })).slug,
  }));
  await t.test("route", () => assertStableAddresses({
    conflict: "suffix",
    create: async (slug) => (await db.route.create({ data: { slug, title: slug } })).id,
    rename: (id, slug) => applyRouteSeoUpdate(id, { slug }),
    find: async (slug) => found("routeId", await findRouteBySlug(slug)),
    slugOf: async (id) => (await db.route.findUniqueOrThrow({ where: { id } })).slug,
  }));
  await t.test("article", () => assertStableAddresses({
    conflict: "suffix",
    create: async (slug) => (await db.article.create({ data: {
      slug, title: slug, status: "PUBLISHED", publishedAt: new Date("2026-01-01T00:00:00Z"), cityId: city.id, geoScope: "CITY", publicationType: "BREAKING_NEWS",
    } })).id,
    rename: (id, slug) => applyArticleSeoUpdate(id, { slug }),
    find: async (slug) => found("articleId", await findArticleBySlug(slug, city.id)),
    slugOf: async (id) => (await db.article.findUniqueOrThrow({ where: { id } })).slug,
  }));
});
