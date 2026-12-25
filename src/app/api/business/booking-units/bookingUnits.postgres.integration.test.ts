import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import NodeModule from "node:module";
import { test } from "node:test";
import { NextRequest } from "next/server";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
assert.match(url.protocol, /^postgres(ql)?:$/);
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && (
  (url.port === "5434" && url.pathname === "/mamago_birthday_it") ||
  (url.port === "55483" && url.pathname === "/mamago_booking_units_it")
), "Use the disposable booking units PostgreSQL database");

test("business resource lifecycle with optional offers and protected bookings", async () => {
  // Mock Next's request context only. Authentication, membership and DB writes use real code.
  let token: string | null = null;
  const moduleLoader = NodeModule as unknown as {
    _load: (request: string, ...rest: unknown[]) => unknown;
  };
  const load = moduleLoader._load;
  moduleLoader._load = function (request, ...rest) {
    if (request === "server-only") return {};
    if (request === "next/headers") return { cookies: async () => ({ get: () => token ? { value: token } : undefined }) };
    return load.apply(this, [request, ...rest]);
  };
  const { prismaBase: db } = await import("@/lib/prisma");
  try {
    const { createSession } = await import("@/lib/auth/session");
    const { GET: list, POST: create } = await import("./route");
    const { GET: detail, PUT: update } = await import("./[id]/route");
    const { POST: block } = await import("./[id]/blocks/route");
    const { POST: createOffer } = await import("../offers/route");
    const baseUrl = "http://localhost/api/business/booking-units";
    const request = (method: string, data: unknown, path = "") =>
      new NextRequest(baseUrl + path, { method, body: JSON.stringify(data) });
    const fixture = async () => {
      const key = randomUUID();
      const user = await db.user.create({ data: { email: `${key}@example.test`, status: "ACTIVE" } });
      const business = await db.business.create({
        data: { name: key, ownerUserId: user.id, operationalStatus: "ACTIVE", verificationStatus: "APPROVED" },
      });
      await db.businessMember.create({
        data: { businessId: business.id, userId: user.id, role: "OWNER", isActive: true },
      });
      return { user, business, token: await createSession(user.id) };
    };
    const owner = await fixture();
    const outsider = await fixture();
    const base = {
      name: "Зал", offerIds: [] as string[],
      prepMinutes: 15, cleanupMinutes: 10,
      rules: [{ weekday: 2, startMinutes: 600, endMinutes: 720 }],
    };

    assert.equal((await create(request("POST", base))).status, 401);
    token = owner.token;
    assert.deepEqual(await (await list()).json(), { units: [] });
    assert.equal(await db.offer.count({ where: { place: { ownerBusinessId: owner.business.id } } }), 0);
    const created = await create(request("POST", base));
    assert.equal(created.status, 201);
    const { unit: { id } } = await created.json();
    const context = { params: Promise.resolve({ id }) };
    const read = () => detail(new NextRequest(baseUrl + "/" + id), context);
    const put = (body: unknown) => update(request("PUT", body, "/" + id), context);
    const stored = await db.bookingUnit.findUniqueOrThrow({ where: { id }, include: { offers: true } });
    assert.equal(stored.placeId, null);
    assert.deepEqual(stored.offers, []);
    assert.equal((await (await list()).json()).units[0].id, id);
    const closedDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const edit = {
      ...base, name: "Зал с расписанием", status: "ACTIVE",
      expectedUpdatedAt: (await (await read()).json()).unit.updatedAt,
      exceptions: [{ date: closedDate, kind: "CLOSED", startMinutes: null, endMinutes: null }],
    };
    assert.equal((await put(edit)).status, 200);
    assert.equal((await put(edit)).status, 409, "stale resource version");
    let current = (await (await read()).json()).unit;
    assert.deepEqual(current.offers, []);
    assert.equal(current.exceptions[0].date.slice(0, 10), closedDate);

    const blockStart = new Date(Date.now() + 172_800_000);
    const blockEnd = new Date(blockStart.getTime() + 3_600_000);
    const blockRequest = () => block(request("POST", { blockStart, blockEnd }, "/" + id + "/blocks"), context);
    assert.equal((await blockRequest()).status, 201);
    assert.equal((await blockRequest()).status, 409, "overlapping manual block");
    const paused = await createOffer(request("POST", {}));
    assert.equal(paused.status, 403);
    assert.equal((await paused.json()).code, "BUSINESS_OFFER_CREATION_PAUSED");

    async function seedOffer(f: typeof owner) {
      const place = await db.place.create({
        data: { title: "Тестовая площадка", shortDesc: "Fixture", ownerBusinessId: f.business.id,
          createdByUserId: f.user.id, activityTypes: [], ageTags: [], visitFormats: [] },
      });
      return db.offer.create({
        data: { title: "Тестовая услуга", kind: "SERVICE", productType: "PARTY_SERVICE", placeId: place.id },
      });
    }
    const ownOffer = await seedOffer(owner);
    const foreignOffer = await seedOffer(outsider);
    const link = { ...edit, expectedUpdatedAt: current.updatedAt, offerIds: [ownOffer.id] };
    assert.equal((await create(request("POST", { ...base, offerIds: [ownOffer.id, foreignOffer.id] }))).status, 403);
    assert.equal((await put({ ...link, offerIds: [ownOffer.id, foreignOffer.id] })).status, 403);
    assert.equal((await put(link)).status, 200);
    current = (await (await read()).json()).unit;
    assert.deepEqual(current.offers, [{ offerId: ownOffer.id }]);
    assert.equal(current.prepMinutes, 15);
    assert.equal(current.cleanupMinutes, 10);

    token = outsider.token;
    assert.deepEqual(await (await list()).json(), { units: [] });
    assert.equal((await read()).status, 404);
    assert.equal((await put(link)).status, 404);
    token = owner.token;
    await db.business.update({ where: { id: owner.business.id }, data: { operationalStatus: "DISABLED" } });
    assert.equal((await create(request("POST", base))).status, 403);
    assert.equal((await put(link)).status, 403);
    await db.business.update({ where: { id: owner.business.id }, data: { operationalStatus: "ACTIVE" } });

    const bookingStart = new Date(blockEnd.getTime() + 3_600_000);
    const bookingEnd = new Date(bookingStart.getTime() + 3_600_000);
    const booking = await db.bookingRequest.create({
      data: {
        businessId: owner.business.id, publicationType: "OFFER", offerId: ownOffer.id, status: "CONFIRMED",
        customerName: "Тестовый клиент", customerPhone: "+375291112233",
      },
    });
    const allocation = await db.bookingAllocation.create({
      data: {
        bookingUnitId: id, bookingRequestId: booking.id, status: "CONFIRMED",
        blockStart: bookingStart, blockEnd: bookingEnd,
      },
    });
    assert.equal((await put({ ...edit, expectedUpdatedAt: current.updatedAt })).status, 409);
    assert.deepEqual((await (await read()).json()).unit, current);
    assert.equal((await db.bookingAllocation.findUniqueOrThrow({ where: { id: allocation.id } })).status, "CONFIRMED");

    // After release, clearing the final offer link is allowed without deleting booking history.
    await db.bookingAllocation.update({ where: { id: allocation.id }, data: { status: "RELEASED" } });
    assert.equal((await put({ ...edit, expectedUpdatedAt: current.updatedAt })).status, 200);
    assert.deepEqual((await (await read()).json()).unit.offers, []);
    assert.equal(await db.bookingAllocation.count({ where: { bookingUnitId: id } }), 1);

    // Hall media: own resource only, safe URLs, independent of bookings and of the schedule lock.
    const { PUT: saveMedia } = await import("./[id]/media/route");
    const media = (body: unknown) => saveMedia(request("PUT", body, "/" + id + "/media"), context);
    const before = await db.bookingUnit.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } });
    await db.bookingAllocation.update({ where: { id: allocation.id }, data: { status: "CONFIRMED" } });
    const saved = await media({
      coverImage: "/api/media/file/hall-cover.webp",
      galleryImages: ["/api/media/file/hall-cover.webp", "https://cdn.example.test/hall-2.jpg"],
      videoUrls: ["https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    });
    assert.equal(saved.status, 200);
    const stored2 = await db.bookingUnit.findUniqueOrThrow({ where: { id },
      select: { coverImage: true, galleryImages: true, videoUrls: true, updatedAt: true } });
    assert.equal(stored2.coverImage, "/api/media/file/hall-cover.webp");
    assert.deepEqual(stored2.galleryImages, ["https://cdn.example.test/hall-2.jpg"], "cover is not repeated in the gallery");
    assert.deepEqual(stored2.videoUrls, ["https://www.youtube.com/watch?v=dQw4w9WgXcQ"]);
    assert.equal(stored2.updatedAt.toISOString(), before.updatedAt.toISOString(), "schedule lock version unchanged");
    const listed = (await (await list()).json()).units.find((unit: { id: string }) => unit.id === id);
    assert.equal(listed.coverImage, "/api/media/file/hall-cover.webp");
    assert.equal((await media({ coverImage: "javascript:alert(1)", galleryImages: [], videoUrls: [] })).status, 422);
    assert.equal((await media({ coverImage: null, galleryImages: ["data:image/png;base64,AA"], videoUrls: [] })).status, 422);
    assert.equal((await media({ coverImage: null, galleryImages: [], videoUrls: ["https://vimeo.com/1"] })).status, 422);
    assert.equal((await media({ coverImage: null, galleryImages: [], videoUrls: [], extra: 1 })).status, 422);
    assert.equal((await media({ coverImage: null, galleryImages: [], videoUrls: [] })).status, 200);
    assert.equal((await db.bookingUnit.findUniqueOrThrow({ where: { id } })).coverImage, null);
    // Order window of the offer (lead time and horizon): own party offer only, fixed option values.
    const { GET: readWindow, PUT: saveWindow } = await import("../offers/[id]/booking-window/route");
    const windowCtx = (offerId: string) => ({ params: Promise.resolve({ id: offerId }) });
    const putWindow = (offerId: string, body: unknown) =>
      saveWindow(new NextRequest("http://localhost/api/business/offers/" + offerId + "/booking-window", { method: "PUT", body: JSON.stringify(body) }), windowCtx(offerId));
    const getWindow = (offerId: string) =>
      readWindow(new NextRequest("http://localhost/api/business/offers/" + offerId + "/booking-window"), windowCtx(offerId));
    assert.deepEqual(await (await getWindow(ownOffer.id)).json(), { leadTimeHours: 24, horizonDays: 60 }, "defaults without a booking row");
    assert.equal((await putWindow(ownOffer.id, { leadTimeHours: 72, horizonDays: 90 })).status, 200);
    const savedWindow = await db.offerBooking.findUniqueOrThrow({ where: { offerId: ownOffer.id }, select: { leadTimeHours: true, horizonDays: true } });
    assert.deepEqual(savedWindow, { leadTimeHours: 72, horizonDays: 90 });
    // Submission follows the same window as the public preview.
    const { assertPartyOrderWindow } = await import("@/server/birthday/partyOrderWindow.service");
    const windowNow = new Date();
    const inHours = (hours: number) => new Date(windowNow.getTime() + hours * 3_600_000);
    // Without a calendar resource there is no public preview, so only the platform rule applies.
    await db.bookingUnitOffer.deleteMany({ where: { offerId: ownOffer.id } });
    await assertPartyOrderWindow(db, ownOffer.id, inHours(48), windowNow);
    await db.bookingUnitOffer.create({ data: { bookingUnitId: id, offerId: ownOffer.id } });
    await assert.rejects(assertPartyOrderWindow(db, ownOffer.id, inHours(48), windowNow), /не позже чем за 72/);
    await assert.rejects(assertPartyOrderWindow(db, ownOffer.id, inHours(91 * 24), windowNow), /не дальше чем на 90/);
    await assertPartyOrderWindow(db, ownOffer.id, inHours(80), windowNow);
    assert.equal((await putWindow(ownOffer.id, { leadTimeHours: 12, horizonDays: 90 })).status, 422, "below what submission accepts");
    assert.equal((await putWindow(ownOffer.id, { leadTimeHours: 72, horizonDays: 45 })).status, 422);
    assert.equal((await putWindow(ownOffer.id, { leadTimeHours: 72, horizonDays: 90, extra: 1 })).status, 422);
    assert.equal((await putWindow(foreignOffer.id, { leadTimeHours: 72, horizonDays: 90 })).status, 404, "another business's offer");
    assert.equal((await db.offerBooking.count({ where: { offerId: foreignOffer.id } })), 0);
    token = null;
    assert.equal((await putWindow(ownOffer.id, { leadTimeHours: 72, horizonDays: 90 })).status, 401);
    token = outsider.token;
    assert.equal((await putWindow(ownOffer.id, { leadTimeHours: 24, horizonDays: 30 })).status, 404);
    assert.equal((await media({ coverImage: null, galleryImages: [], videoUrls: [] })).status, 404);
    token = null;
    assert.equal((await media({ coverImage: null, galleryImages: [], videoUrls: [] })).status, 401);
  } finally {
    moduleLoader._load = load;
    await db.$disconnect();
  }
});
