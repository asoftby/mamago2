/** Responsive contract for the operational Business workspace. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

const shell = read("src/components/business/layout/BusinessShell.tsx");
const bottomNav = read("src/components/business/layout/BusinessBottomNav.tsx");
const bookings = read("src/app/business/(protected)/bookings/BookingsPageClient.tsx");
const balance = read("src/app/business/(protected)/billing/page.tsx");
const history = read("src/app/business/(protected)/billing/history/page.tsx");
const reviews = read("src/app/business/(protected)/reviews/page.tsx");

assert.match(shell, /min-h-dvh/, "Business shell must use the dynamic viewport height");
assert.match(shell, /px-4 py-5 sm:px-6/, "Business content must keep the 16/24px mobile gutter contract");
assert.match(bottomNav, /BOTTOM_BAR/, "Phones get the shared bottom bar");
assert.match(read("src/components/mobile/bottomBar.ts"), /h-\[60px\]/, "Bottom bar tabs keep a touch target over 44px");
assert.match(bookings, /aria-label="Выбор дня месяца"/, "Bookings must provide a month day selector");
assert.match(bookings, /grid grid-cols-7/, "The whole month is visible at once, without horizontal scrolling");
assert.match(bookings, /flex h-12 flex-col items-center/, "Calendar days must keep a touch target over 44px");
assert.match(bookings, /placement=\{isDesktop \? "right" : "responsive"\}/, "Booking details: bottom sheet on phones, right panel on desktop");
assert.match(bookings, /heightMode="tall"/, "Booking details sheet uses the shared tall mobile height");
assert.match(bookings, /flex flex-col gap-1 md:flex-row-reverse/, "Booking detail actions must stack on phones");
assert.match(balance, /break-words text-\[28px\]/, "Long balance values must wrap on phones");
assert.match(history, /divide-y divide-\[#EFE9DF\]/, "Billing history is one list on every width");
assert.doesNotMatch(history, /<table/, "Billing history must not scroll sideways");
assert.match(reviews, /flex gap-2 overflow-x-auto/, "Review filters stay in one row on phones");
// Reply window is the shared dialog: one overlay for the dashboard and the reviews page.
assert.match(reviews, /<ReviewReplyDialog/, "Review reply flow must use the shared dialog");
assert.match(read("src/components/business/reviews/ReviewReplyDialog.tsx"), /<ResponsiveOverlay[\s\S]*?footer=\{/, "Review reply keeps a pinned footer");
assert.doesNotMatch(reviews, /fixed inset-0/, "Review reply must not return to a hand-made modal");
assert.doesNotMatch(reviews, /max-h-\[90vh\]/, "Review modal must not regress to a fixed desktop viewport height");

console.log("businessMobileLayoutContract.test.ts: OK");

// BYN glyph U+E901 is a private-use font glyph: it must never reach the DOM as text in booking prices.
assert.doesNotMatch(
  bookings.replace(/\\uE901/gi, ""),
  //,
  "Booking prices must not embed the raw BYN glyph",
);
assert.match(bookings, /renderCurrencyText\(price/, "Booking price must be rendered through renderCurrencyText");
assert.doesNotMatch(bookings, /\{price \?\? "—"\}|\{formatPriceLabel\(booking\) \?\? "—"\}/, "Raw price strings must not be rendered as text");
