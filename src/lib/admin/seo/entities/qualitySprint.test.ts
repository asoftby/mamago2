import assert from "node:assert/strict";
import NodeModule from "node:module";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { buildEntityDiagnostics } from "./buildEntityDiagnostics";
import { resolveSeoEditorCanonical } from "../seoEditorCanonical";
import type { SeoEntityUpdateInput } from "./types";
import { SEO_ROBOTS_STATUS_LABEL, indexationStatusForPublishedEntity, isIndexableForPublishedEntity } from "./utils";

test("SEO diagnostics and preview use the public origin and entity geography", () => {
  const previous = process.env;
  process.env = {
    ...previous,
    APP_PUBLIC_URL: "https://mamago.by/",
    NEXT_PUBLIC_APP_URL: "https://admin.mamago.by",
  };
  try {
    const entity = {
      entityId: "123",
      title: "Тест",
      slug: "test",
      seoCanonicalUrl: null,
      seoRobots: null,
      contentStatus: "PUBLISHED",
    };
    const fixtures = [
      { entityKind: "event", citySlug: "grodno", path: "/grodno/events/test" },
      { entityKind: "place", citySlug: "grodno", path: "/grodno/places/test" },
      { entityKind: "offer", citySlug: "grodno", path: "/grodno/offers/test" },
      { entityKind: "article", citySlug: "grodno", geoScope: "CITY", path: "/grodno/blog/test" },
      { entityKind: "article", citySlug: "grodno", geoScope: "REGION", path: "/blog/test" },
      { entityKind: "article", geoScope: "COUNTRY", path: "/blog/test" },
      { entityKind: "route", path: "/routes/test" },
    ] as const;
    for (const { path, ...placement } of fixtures) {
      const expected = `https://mamago.by${path}`;
      const diagnostics = buildEntityDiagnostics({ ...entity, ...placement });
      assert.equal(diagnostics.absolutePublicUrl, expected);
      assert.deepEqual(resolveSeoEditorCanonical(diagnostics, ""), {
        effectiveUrl: expected, candidateIgnored: false,
      });
      assert.deepEqual(resolveSeoEditorCanonical(diagnostics, expected), {
        effectiveUrl: expected, candidateIgnored: false,
      });
      for (const invalid of [
        `https://admin.mamago.by${path}`, `${expected}?filter=1`,
        "https://mamago.by/minsk/events/test",
      ]) {
        assert.equal(
          buildEntityDiagnostics({ ...entity, ...placement, seoCanonicalUrl: invalid }).issues.length,
          1,
        );
        assert.deepEqual(resolveSeoEditorCanonical(diagnostics, invalid), {
          effectiveUrl: expected, candidateIgnored: true,
        });
      }
    }
    const withoutCity = buildEntityDiagnostics({ ...entity, entityKind: "offer" });
    assert.equal(withoutCity.absolutePublicUrl, null);
    assert.ok(withoutCity.issues.length);
  } finally {
    process.env = previous;
  }
});

test("local robots policy depends on publication and does not check Google", () => {
  assert.equal(indexationStatusForPublishedEntity(false, "index, follow"), "draft");
  assert.equal(isIndexableForPublishedEntity(false, "index, follow"), false);
  assert.equal(indexationStatusForPublishedEntity(true, "NOINDEX, follow"), "noindex");
  const allowed = indexationStatusForPublishedEntity(true, null);
  assert.equal(SEO_ROBOTS_STATUS_LABEL[allowed], "Разрешено страницей");
});

test("SEO PATCH authorizes before parsing and writes only the supplied fields", async () => {
  let role: string | null = null;
  const writes: unknown[] = [];
  let prismaError: Prisma.PrismaClientKnownRequestError | undefined;
  let reindexCalls = 0;
  let renameCalls = 0;
  const patchableModule = NodeModule as typeof NodeModule & {
    _load: (id: string, ...args: unknown[]) => unknown;
  };
  const load = patchableModule._load;
  patchableModule._load = function (id, ...args) {
    if (id === "@/lib/auth/server") {
      return { getCurrentUser: async () => role ? { role } : null };
    }
    if (id === "./service") {
      return { providerForApiRoute: () => ({ updateSeo: updateActivity }) };
    }
    if (id === "@/lib/prisma") {
      const db = { activity: { update: async (query: unknown) => {
        if (prismaError) throw prismaError;
        writes.push(query);
      } } };
      return {
        __esModule: true,
        prismaBase: { ...db, $transaction: (run: (tx: typeof db) => unknown) => run(db) },
        searchIndexer: { upsertActivity: async () => { reindexCalls++; throw new Error("synthetic index failure"); } },
      };
    }
    if (id === "@/lib/slug/activitySlugService") return { updateActivitySlugInTransaction: async () => { renameCalls++; } };
    if (id.startsWith("@/lib/slug/") && id.endsWith("SlugService")) return {};
    if (id === "@/lib/seo/syncEntityCanonical") return { syncActivityCanonical: async () => {} };
    return load.call(this, id, ...args);
  };
  let updateActivity: (id: string, input: SeoEntityUpdateInput) => Promise<void>;
  try {
    const { handleEntitySeoPatch } = await import("./http");
    ({ applyActivitySeoUpdate: updateActivity } = await import("./applyEntitySeoUpdate"));
    const patch = (body: string) => handleEntitySeoPatch(
      new NextRequest("https://admin.mamago.by/api/admin/seo/activity/event-1", {
        method: "PATCH", body,
      }),
      "activity",
      "event-1",
    );

    for (const denied of [null, "USER", "BUSINESS"]) {
      role = denied;
      assert.equal((await patch("{")).status, 403);
    }
    role = "MODERATOR";
    for (const invalid of [
      "{", "null", "[]", '{"seoTitle":42}', '{"status":"PUBLISHED"}',
      '{"seoCanonicalUrl":"javascript:alert(1)"}', '{"seoCanonicalUrl":"https://mamago.by/x?y=z"}',
      '{"seoRobots":false}', '{"seoJsonLdOverride":true}', '{"slug":"???"}',
    ]) {
      assert.equal((await patch(invalid)).status, 400, invalid);
    }
    assert.equal(writes.length, 0);
    assert.equal((await patch("{}")).status, 200);
    assert.equal((await patch('{"slug":null}')).status, 200);
    assert.equal(writes.length, 0);
    assert.equal((await patch('{"seoTitle":" Новое название "}')).status, 200);
    role = "ADMIN";
    assert.equal((await patch('{"seoCanonicalUrl":null,"seoDescription":null,"seoJsonLdOverride":null}')).status, 200);
    assert.deepEqual(writes, [
      { where: { id: "event-1" }, data: { seoTitle: "Новое название" }, select: { id: true } },
      {
        where: { id: "event-1" },
        data: {
          seoCanonicalUrl: null, seoCanonicalSource: "FALLBACK",
          seoDescription: null, seoJsonLdOverride: Prisma.DbNull,
        },
        select: { id: true },
      },
    ]);
    assert.equal(reindexCalls, 0, "metadata-only activity saves must not rebuild search documents");
    const originalError = console.error;
    const logged: unknown[][] = [];
    console.error = (...args: unknown[]) => { logged.push(args); };
    try {
      assert.equal((await patch('{"slug":"renamed-event"}')).status, 200);
      assert.equal(renameCalls, 1);
      assert.equal(reindexCalls, 1);
      assert.equal(logged.length, 1);
    } finally {
      console.error = originalError;
    }
    prismaError = new Prisma.PrismaClientKnownRequestError("missing", {
      code: "P2025", clientVersion: "test",
    });
    assert.equal((await patch('{"seoTitle":null}')).status, 404);
  } finally {
    patchableModule._load = load;
  }
});
