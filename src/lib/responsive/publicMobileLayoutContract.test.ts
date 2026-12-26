/**
 * Source-level responsive contract for public mobile surfaces.
 *
 * Protects the layout/overlay issues found in the 2026-09 mobile audit:
 * - fixed bottom nav clearance must be applied once, not before and after footer;
 * - refinement sheets must use dynamic viewport units and 44px touch targets;
 * - filter actions must stay reachable above the iOS safe area;
 * - My Plan/mobile menu sheets must keep 44px controls and dynamic heights;
 * - nested sheets must not render duplicate close buttons.
 *
 * Run: pnpm test:responsive-public-mobile
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function read(path: string): string {
  return readFileSync(path, "utf8");
}

const publicLayout = read("src/app/(public)/PublicLayoutBody.tsx");
const refinementModal = read("src/components/discovery/RefinementFiltersModal.tsx");
const eventFilters = read("src/components/discovery/EventAdvancedFilters.tsx");
const secondaryFilters = read("src/components/discovery/SecondaryFiltersForm.tsx");
const myPlanHeader = read("src/features/my-plan/components/MyPlanHeader.tsx");
const mobileMenuSheet = read("src/components/mobile/MobileMenuSheet.tsx");
const planSuggestionsSheet = read("src/features/my-plan/components/PlanSuggestionsSheet.tsx");

assert.match(
  publicLayout,
  /<main className="flex-1">/,
  "Public main content must not add a second mobile bottom-nav clearance",
);
assert.match(
  publicLayout,
  /<div className=\{cn\("bg-\[#F6F2EA\]", hasMobilePlanWidget \? MOBILE_MAIN_BOTTOM/,
  "Footer wrapper must keep the single mobile bottom-nav clearance",
);
assert.doesNotMatch(
  publicLayout,
  /<main[^>]*MOBILE_MAIN_BOTTOM/,
  "Mobile bottom-nav clearance must not be duplicated on <main>",
);

assert.match(
  refinementModal,
  /h-\[92dvh\]/,
  "Refinement filter sheet must size from the dynamic mobile viewport",
);
assert.match(
  refinementModal,
  /size="touch"/,
  "Refinement filter close target must be at least 44px",
);
assert.match(
  refinementModal,
  /min-h-0 flex-1 overflow-y-auto px-6/,
  "Refinement filter sheet must keep a wide 24px mobile content inset",
);
assert.match(
  refinementModal,
  /min-h-0 flex-1 overflow-y-auto[^"]*pb-32/,
  "Refinement filter scroll region must clear the pinned action bar",
);
assert.match(
  refinementModal,
  /window\.requestAnimationFrame\(/,
  "Mobile refinement sheet must stage its entry after mounting",
);
assert.match(
  refinementModal,
  /isEntered \? "translate-y-0" : "translate-y-full"/,
  "Mobile refinement sheet must slide up from below the viewport",
);
assert.match(
  refinementModal,
  /isEntered \? "opacity-100" : "opacity-0"/,
  "Refinement backdrop must fade in together with sheet",
);


assert.match(
  eventFilters,
  /h-11 w-11[^"]*sm:h-9 sm:w-9/,
  "Price slider thumbs must expose 44px mobile touch targets",
);
assert.match(
  eventFilters,
  /fixed bottom-0 left-0 right-0[^"]*safe-area-inset-bottom[^"]*lg:sticky/,
  "Event filter actions must pin to the bottom of the mobile sheet and respect the safe area",
);
assert.match(
  eventFilters,
  /<MobileOverlayPrimaryAction className="h-14 min-w-0 rounded-full px-6 text-\[17px\] shadow-none lg:hidden"/,
  "Event filter mobile primary action must use the shared header-derived button",
);
const mobilePrimaryAction = readFileSync("src/components/mobile/MobileOverlayPrimaryAction.tsx", "utf8");
assert.ok(
  mobilePrimaryAction.includes("rounded-xl bg-[#EF8759] px-5 py-3.5"),
  "Shared mobile primary action must preserve the mobile header button geometry",
);

assert.match(
  secondaryFilters,
  /sticky bottom-0[^"]*safe-area-inset-bottom/,
  "Secondary filter actions must stay sticky above the mobile safe area",
);
assert.match(
  secondaryFilters,
  /min-h-11 min-w-\[8rem\]/,
  "Secondary filter apply action must remain a 44px mobile target",
);

assert.match(
  myPlanHeader,
  /flex h-\[46px\] w-\[46px\] shrink-0 items-center justify-center rounded-full/,
  "My Plan close button must be at least a 44px touch target (46px)",
);

assert.match(
  mobileMenuSheet,
  /max-h-\[80dvh\]/,
  "Mobile menu sheet height must use the dynamic viewport",
);
assert.match(
  mobileMenuSheet,
  /className="h-11 w-11 bg-neutral-100/,
  "Mobile menu close target must be 44px",
);

const planSuggestionCloseOverrides =
  planSuggestionsSheet.match(/showCloseButton=\{false\}/g) ?? [];
assert.ok(
  planSuggestionCloseOverrides.length >= 2,
  "Plan suggestions DialogContent and SheetContent must not render duplicate close buttons",
);
assert.match(
  planSuggestionsSheet,
  /h-\[88dvh\][^"]*100dvh/,
  "Plan suggestions sheet must use the dynamic viewport",
);
assert.match(
  planSuggestionsSheet,
  /pb-\[max\(1rem,env\(safe-area-inset-bottom\)\)\]/,
  "Plan suggestions primary action must clear the iOS safe area",
);
const suggestionNavTargets =
  planSuggestionsSheet.match(/inline-flex h-11 w-11 items-center justify-center/g) ?? [];
assert.ok(
  suggestionNavTargets.length >= 2,
  "Plan suggestions previous/next controls must both be 44px touch targets",
);

// Mobile header has a single search entry, with a search glyph inside the city chip.
const mobileHeader = read("src/components/site/header/MobileHeader.tsx");
const mobileSearchEntry = read("src/components/mobile/MobileSearchEntry.tsx");
assert.doesNotMatch(mobileHeader, /dispatchOpenPublicSearch|aria-label="Поиск"/);
assert.match(mobileHeader, /<MobileSearchEntry[\s\S]*?variant="chip"[\s\S]*?onSearchClick=\{\(\) => setIsSearchSheetOpen\(true\)\}/);
assert.match(mobileSearchEntry, /<Search aria-hidden className="h-5 w-5 shrink-0 text-gray-400"/);
assert.doesNotMatch(mobileSearchEntry, /ChevronDown/);
assert.match(mobileSearchEntry, /aria-label="Поиск, город и спутники"/);

const cityHome = read("src/features/city-home/pages/CityHomePage.tsx");
assert.doesNotMatch(cityHome, /DiscoveryIntentTabs/);

console.log("publicMobileLayoutContract.test.ts: OK");
