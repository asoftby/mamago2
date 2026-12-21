import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PARTY_COVER_REQUIRED_ERROR,
  PARTY_MEDIA_URL_ERROR,
  PARTY_VIDEO_URL_ERROR,
  PartyOfferMediaError,
  assertPartyOfferPayloadMedia,
  assertPartyOfferSubmittableMedia,
  getPartyMediaRecommendations,
  isSafeOfferMediaUrl,
} from "./partyOfferMedia";

test("safe media URLs: our media route or https only", () => {
  for (const url of [
    "/api/media/file/2026/12/cover.webp",
    "https://cdn.example.by/a.jpg",
    "https://mamago.by/api/media/file/x.jpg",
    "http://localhost:3000/api/media/file/x.jpg",
  ]) assert.equal(isSafeOfferMediaUrl(url), true, url);
  for (const url of [
    "", "   ", "javascript:alert(1)", "data:image/png;base64,AAAA", "http://evil.example/a.jpg",
    "//evil.example/a.jpg", "/api/media/../../etc/passwd", "/uploads/a.jpg", "https://user:pass@x.by/a.jpg",
    "https://x.by/a b.jpg", "ftp://x.by/a.jpg", "cover.jpg",
  ]) assert.equal(isSafeOfferMediaUrl(url), false, url);
});

test("payload check on every save (party only)", () => {
  const bad = (input: Parameters<typeof assertPartyOfferPayloadMedia>[0], message: string) =>
    assert.throws(() => assertPartyOfferPayloadMedia(input), (error: unknown) =>
      error instanceof PartyOfferMediaError && error.message === message);
  bad({ productType: "PARTY_SERVICE", coverImage: "javascript:alert(1)" }, PARTY_MEDIA_URL_ERROR);
  bad({ productType: "PARTY_PACKAGE", gallery: ["/api/media/file/a.jpg", "data:image/png;base64,AA"] }, PARTY_MEDIA_URL_ERROR);
  bad({ productType: "PARTY_SERVICE", videoUrl: "https://vimeo.com/1" }, PARTY_VIDEO_URL_ERROR);
  assert.doesNotThrow(() => assertPartyOfferPayloadMedia({
    productType: "PARTY_SERVICE", coverImage: "/api/media/file/a.jpg", gallery: [],
    videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  }));
  assert.doesNotThrow(() => assertPartyOfferPayloadMedia({ productType: "PARTY_SERVICE" }));
  assert.doesNotThrow(() => assertPartyOfferPayloadMedia({ productType: "REGULAR_ACTIVITY", coverImage: "javascript:x" }));
});

test("submit needs a cover; recommendations never block", () => {
  assert.throws(() => assertPartyOfferSubmittableMedia({ productType: "PARTY_PACKAGE", coverImage: null }),
    (error: unknown) => error instanceof PartyOfferMediaError && error.message === PARTY_COVER_REQUIRED_ERROR);
  assert.throws(() => assertPartyOfferSubmittableMedia({ productType: "PARTY_SERVICE", coverImage: "  " }), PartyOfferMediaError);
  assert.doesNotThrow(() => assertPartyOfferSubmittableMedia({ productType: "PARTY_SERVICE", coverImage: "/api/media/file/a.jpg" }));
  assert.doesNotThrow(() => assertPartyOfferSubmittableMedia({ productType: "CAMP", coverImage: null }));
  assert.equal(getPartyMediaRecommendations({ productType: "PARTY_SERVICE", gallery: ["a", "b"] }).length, 2);
  assert.deepEqual(getPartyMediaRecommendations({
    productType: "PARTY_SERVICE", gallery: ["a", "b", "c"], videoUrl: "https://youtu.be/dQw4w9WgXcQ",
  }), []);
  assert.deepEqual(getPartyMediaRecommendations({ productType: "REGULAR_ACTIVITY", gallery: [] }), []);
});

test("NEXT_PUBLIC_PARTY_STRICT_MEDIA=false switches the rules off (DEV testing)", () => {
  const previous = process.env.NEXT_PUBLIC_PARTY_STRICT_MEDIA;
  try {
    process.env.NEXT_PUBLIC_PARTY_STRICT_MEDIA = "false";
    assert.doesNotThrow(() => assertPartyOfferSubmittableMedia({ productType: "PARTY_SERVICE", coverImage: null }));
    assert.doesNotThrow(() => assertPartyOfferPayloadMedia({ productType: "PARTY_SERVICE", coverImage: "javascript:x" }));
    assert.deepEqual(getPartyMediaRecommendations({ productType: "PARTY_SERVICE", gallery: [] }), []);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_PARTY_STRICT_MEDIA;
    else process.env.NEXT_PUBLIC_PARTY_STRICT_MEDIA = previous;
  }
});

test("hall media input and venue hall cover rule", async () => {
  const { getHallMediaInputError, partyOfferRequiresHallCovers, HALL_MAX_VIDEO_URLS } = await import("./partyOfferMedia");
  const ok = { coverImage: "/api/media/file/h.jpg", galleryImages: ["https://cdn.example.by/1.jpg"], videoUrls: ["https://youtu.be/dQw4w9WgXcQ"] };
  assert.equal(getHallMediaInputError(ok), null);
  assert.equal(getHallMediaInputError({ ...ok, coverImage: null }), null);
  assert.equal(getHallMediaInputError({ ...ok, coverImage: "javascript:x" }), PARTY_MEDIA_URL_ERROR);
  assert.equal(getHallMediaInputError({ ...ok, videoUrls: ["https://vimeo.com/1"] }), PARTY_VIDEO_URL_ERROR);
  assert.ok(getHallMediaInputError({ ...ok, videoUrls: Array(HALL_MAX_VIDEO_URLS + 1).fill("https://youtu.be/dQw4w9WgXcQ") }));
  assert.equal(partyOfferRequiresHallCovers({ productType: "PARTY_SERVICE", category: "VENUE" }), true);
  assert.equal(partyOfferRequiresHallCovers({ productType: "PARTY_SERVICE", category: "ANIMATOR" }), false);
  assert.equal(partyOfferRequiresHallCovers({ productType: "REGULAR_ACTIVITY", category: "VENUE" }), false);
});
