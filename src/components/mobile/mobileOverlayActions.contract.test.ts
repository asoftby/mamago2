import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("primary overlay action keeps the shared style", () => {
  assert.match(source("./MobileOverlayPrimaryAction.tsx"), /rounded-xl bg-\[#EF8759\] px-5 py-3\.5 text-\[15px\] font-semibold/);
});

test("all mobile discovery and filter sheets share reset and show controls", () => {
  const paths = [
    "../discovery/DiscoveryWhoFilter.tsx",
    "../discovery/EventDateRangePicker.tsx",
    "../discovery/FilterSheetParts.tsx",
    "../discovery/MobileFilterSheet.tsx",
    "../filters/MobileDateSheet.tsx",
    "../filters/MobileSelectSheet.tsx",
  ];
  for (const path of paths) {
    const s = source(path);
    assert.match(s, /MobileOverlayResetAction/, path);
    assert.match(s, /MobileOverlayPrimaryAction/, path);
  }
});
