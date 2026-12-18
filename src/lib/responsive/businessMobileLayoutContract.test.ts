/** Responsive contract for the operational Business workspace. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

const shell = read("src/components/business/layout/BusinessShell.tsx");
const header = read("src/components/business/layout/BusinessHeader.tsx");
const bookings = read("src/app/business/(protected)/bookings/BookingsPageClient.tsx");
const balance = read("src/components/business/billing/HeroBalanceCard.tsx");
const history = read("src/app/business/(protected)/billing/history/page.tsx");
const reviews = read("src/app/business/(protected)/reviews/page.tsx");

assert.match(shell, /min-h-dvh/, "Business shell must use the dynamic viewport height");
assert.match(shell, /px-4 py-5 sm:px-6/, "Business content must keep the 16/24px mobile gutter contract");
assert.match(header, /h-11 w-11[^\n]*lg:hidden/, "Business mobile navigation must expose a 44px target");
assert.match(bookings, /grid grid-cols-2 gap-3 lg:grid-cols-5/, "Booking stats must use a compact two-column mobile layout");
assert.match(bookings, /aria-label="Выбор дня месяца"/, "Bookings must provide a compact mobile day selector");
assert.match(bookings, /selectedMobileDayRef\.current\?\.scrollIntoView/, "Selected mobile booking day must scroll into view");
assert.match(bookings, /inline:\s*"center"/, "Selected mobile booking day should be centered in the rail");
assert.match(bookings, /hidden overflow-hidden[^\n]*sm:block/, "The dense seven-column month grid must be tablet/desktop only");
assert.match(bookings, /min-h-11 shrink-0 snap-start/, "Booking filter rails must keep 44px snap targets");
assert.match(bookings, /side="right"/, "Booking detail sheet must open from the right on every viewport");
assert.match(bookings, /h-dvh w-full !max-w-full/, "Booking detail drawer must use full dynamic viewport height on mobile");
assert.match(bookings, /flex flex-col gap-1 md:flex-row-reverse/, "Booking detail actions must stack on phones");
assert.match(balance, /break-words text-3xl[^\n]*sm:text-5xl/, "Long balance values must wrap and scale on phones");
assert.match(history, /divide-y divide-stone-100 md:hidden/, "Billing history must use operational cards on phones");
assert.match(history, /hidden md:block/, "Billing table must remain available from tablet width");
assert.match(reviews, /grid grid-cols-2 gap-3 md:grid-cols-3/, "Review summary must use a two-column mobile layout");
// The shared right panel owns the dvh height and the safe-area footer padding.
assert.match(reviews, /<ResponsiveOverlay[\s\S]*?placement="right"[\s\S]*?footer=\{/, "Review reply flow must use the shared right panel with a pinned footer");
assert.doesNotMatch(reviews, /fixed inset-0/, "Review reply must not return to a hand-made modal");
assert.doesNotMatch(reviews, /max-h-\[90vh\]/, "Review modal must not regress to a fixed desktop viewport height");

console.log("businessMobileLayoutContract.test.ts: OK");

// BYN glyph U+E901 is a private-use font glyph: it must never reach the DOM as text in booking prices.
assert.doesNotMatch(
  bookings.replace(/\\uE901/gi, ""),
  //,
  "Booking prices must not embed the raw BYN glyph",
);
assert.equal(
  (bookings.match(/renderCurrencyText\(/g) ?? []).length >= 4,
  true,
  "Every booking price must be rendered through renderCurrencyText",
);
assert.doesNotMatch(bookings, /\{price \?\? "—"\}|\{formatPriceLabel\(booking\) \?\? "—"\}/, "Raw price strings must not be rendered as text");
