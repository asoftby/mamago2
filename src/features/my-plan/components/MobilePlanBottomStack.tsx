"use client";

import { usePathname } from "next/navigation";
import { BetaTipMobile } from "@/components/shared/BetaTip";
import { MobileBottomNav } from "@/components/mobile/MobileBottomNav";
import { useScrollDirection } from "@/hooks/useScrollDirection";

/** Everything pinned to the bottom of a phone screen: the beta tip rides above the bottom bar. */
export function MobilePlanBottomStack() {
  // Один сигнал на двоих: прокрутка вниз убирает бар, а плашка съезжает на его место.
  const hidden = useScrollDirection({ resetKey: usePathname() });
  return (
    <>
      <BetaTipMobile tucked={hidden} />
      <MobileBottomNav hidden={hidden} />
    </>
  );
}
