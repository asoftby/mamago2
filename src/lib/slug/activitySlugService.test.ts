import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { mock } from "node:test";
import { EVENT_LANDING_SLUGS } from "@/lib/discovery/eventLandings";

test("event creation and SEO rename skip reserved slugs while preserving existing claims", async () => {
  const require = createRequire(import.meta.url);
  const Module = require("node:module") as {
    _load: (this: unknown, request: string, ...args: unknown[]) => unknown;
  };
  const load = Module._load;
  let existingSlug: string | null = null;
  const slugLookup = mock.fn<(query: { where: { slug: string } }) => Promise<null>>(async () => null);
  const write = mock.fn(async () => ({}));
  const historyWrite = mock.fn(async () => ({}));
  const db = {
    activity: {
      findFirst: slugLookup,
      findUnique: async () => ({ id: "event-id", cityId: "city-id", slug: existingSlug }),
      update: write,
    },
    activitySlugHistory: { findFirst: async () => null, createMany: historyWrite },
    $queryRaw: async () => [],
    deletedEventUrl: { findFirst: async () => null },
    eventSeoArchive: { findFirst: async () => null },
  };
  Module._load = function (request, ...args) {
    if (request === "@/lib/prisma") {
      const client = { ...db, $transaction: (run: (tx: typeof db) => unknown) => run(db) };
      return { prisma: client, prismaBase: client, searchIndexer: { upsertActivity: async () => {} } };
    }
    if (request === "@/lib/seo/syncEntityCanonical") return { syncActivityCanonical: async () => {} };
    return load.call(this, request, ...args);
  };
  try {
    const { assignActivitySlugIfMissing, updateActivitySlug } = require("./activitySlugService") as
      typeof import("./activitySlugService");
    for (const slug of EVENT_LANDING_SLUGS) {
      existingSlug = null;
      assert.equal(await assignActivitySlugIfMissing("event-id", slug.toUpperCase()), `${slug}-2`);
      existingSlug = "original";
      assert.equal(await updateActivitySlug("event-id", slug.toUpperCase()), `${slug}-2`);
      existingSlug = slug;
      assert.equal(await assignActivitySlugIfMissing("event-id", "Original title"), slug);
      assert.equal(await updateActivitySlug("event-id", slug), slug);
    }
    assert.equal(write.mock.callCount(), 8);
    assert.deepEqual(slugLookup.mock.calls.map(({ arguments: [query] }) => query.where.slug),
      EVENT_LANDING_SLUGS.flatMap((slug) => [`${slug}-2`, `${slug}-2`]));
    assert.equal(historyWrite.mock.callCount(), 8);
  } finally {
    Module._load = load;
  }
});
