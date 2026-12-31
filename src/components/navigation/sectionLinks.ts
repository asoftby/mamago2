import { PRIMARY_NAVIGATION_ITEMS } from "@/lib/discovery/discoveryIntentConfig";

/** Available sections for the home chips, «Журнал» last; names and icons come from the navigation config. */
export const SECTION_LINKS = PRIMARY_NAVIGATION_ITEMS.filter((item) => item.navigationEnabled).sort(
  (a, b) => Number(a.id === "journal") - Number(b.id === "journal"),
);
