"use client";

import { BetaTipMobile } from "@/components/shared/BetaTip";
import { MobileBottomNav } from "@/components/mobile/MobileBottomNav";

/** Everything pinned to the bottom of a phone screen: the beta tip rides above the bottom bar. */
export function MobilePlanBottomStack() {
  return (
    <>
      <BetaTipMobile />
      <MobileBottomNav />
    </>
  );
}
