import assert from "node:assert/strict";
import { renderToStaticMarkup as render } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { DEFAULT_ARTICLE_PLACE_SECTIONS } from "@/lib/publications/articleMvp";
import { ArticleLivePlaceBlock } from "./ArticleLivePlaceBlock";
import type { ResolvedArticlePlaceCard } from "@/lib/place/articlePlaceLiveData";
import type { ResolvedPlaceEmbedCard } from "@/lib/place/articlePlaceEmbedData";

const router = { push() {}, replace() {}, prefetch() {}, back() {}, forward() {}, refresh() {}, bfcacheId: "test" };
const renderToStaticMarkup = (node: React.ReactNode) =>
  render(<AppRouterContext.Provider value={router}><AuthProvider initialUser={null}>{node}</AuthProvider></AppRouterContext.Provider>);

const card: ResolvedArticlePlaceCard = {
  kind: "place-live",
  sections: { ...DEFAULT_ARTICLE_PLACE_SECTIONS },
  place: {
    id: "p1", title: "Музей науки", href: "/minsk/places/museum", imageUrl: "/cover.jpg",
    description: "Короткое описание", address: "Минск, ул. Мира, 1",
    contacts: { address: "Минск, ул. Мира, 1", phones: [{ value: "+375291112233" }], website: "https://example.by", socials: [], mapUrl: "https://maps.google.com/?q=1,2" },
    price: { mode: "FROM", currency: "BYN", min: 15, max: null, items: [], note: "" },
    openingHours: { mode: "ALWAYS_OPEN", timezone: "Europe/Minsk", rules: [], exceptions: [] },
  },
};

const embedCard = {
  kind: "place-embed",
  placeId: "p1",
  slug: "museum",
  href: "/minsk/places/museum",
  title: "Музей науки",
  categoryLabel: "Музей",
  logoUrl: null,
  coverImageUrl: "/cover.jpg",
  coverImageCount: 4,
  rating: null,
  isOpenNow: true,
  hoursMessage: "Открыто до 20:00",
  metroName: "Площадь Победы",
  districtName: null,
  ageTags: ["3+"],
  address: "Минск, ул. Мира, 1",
  lat: 53.9,
  lng: 27.56,
  mapsUrl: "https://maps.google.com/?q=53.9,27.56",
  updatedAt: "7 сентября 2026 г.",
  tabs: { afisha: [], visit: [], party: [], promo: [] },
  placeExtra: {
    lat: 53.9,
    lng: 27.56,
    address: "Минск, ул. Мира, 1",
    cityName: "Минск",
    openingHoursSummary: "Открыто до 20:00",
    ageTags: ["3+"],
    activityTypes: [],
    createdAt: new Date("2026-01-01T00:00:00Z"),
    priceData: { items: [], note: "" },
    priceUpdatedAt: new Date("2026-09-01T00:00:00Z"),
  },
} satisfies ResolvedPlaceEmbedCard;

{
  const html = renderToStaticMarkup(<ArticleLivePlaceBlock card={card} />);
  for (const value of ["Музей науки", "Мира", "от 15", "cover.jpg", "/minsk/places/museum"]) assert.ok(html.includes(value), `missing ${value}`);
}

{
  const sections = { ...DEFAULT_ARTICLE_PLACE_SECTIONS, image: false, address: false, price: false };
  const html = renderToStaticMarkup(<ArticleLivePlaceBlock card={{ ...card, sections }} />);
  for (const hidden of ["Мира", "от 15", "cover.jpg"]) assert.ok(!html.includes(hidden), `unexpected ${hidden}`);
}

{
  const withOffers = { ...embedCard, tabs: { afisha: [], visit: [], party: [{ id: "o1", title: "Праздник в музее", href: "/o1", priceLabel: "от 180 BYN" }], promo: [] } };
  const html = renderToStaticMarkup(<ArticleLivePlaceBlock card={{ ...card, place: { ...card.place, embedCard: withOffers as unknown as ResolvedPlaceEmbedCard } }} />);
  for (const value of ["Праздник · 1", "Праздник в музее", "м. Площадь Победы"]) assert.ok(html.includes(value), `missing ${value}`);
}

console.log("ArticleLivePlaceBlock.test.tsx: OK");
