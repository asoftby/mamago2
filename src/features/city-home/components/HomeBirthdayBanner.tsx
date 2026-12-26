"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { CakeIcon, ChevronRightIcon, CloseIcon } from "@/components/icons/solar";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { PRIMARY_NAVIGATION_ITEMS } from "@/lib/discovery/discoveryIntentConfig";
import { upcomingBirthday } from "../lib/homeFamily";

const noop = () => () => {};
/** While «Праздник» is «Скоро» in the navigation, nothing on the home page leads there. */
const PARTY_OPEN = PRIMARY_NAVIGATION_ITEMS.some((item) => item.id === "birthday" && item.navigationEnabled);

function wasDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

/** Localhost only: `?dr=preview` shows the banner as if it were June 2027. */
function isPreview(): boolean {
  return process.env.NODE_ENV === "development" && typeof window !== "undefined" && window.location.search.includes("dr=preview");
}

/** A child's birthday is close: one tap to the party builder. Dismissed once per child and year. */
export function HomeBirthdayBanner({ citySlug }: { citySlug: string }) {
  const family = useFamilyPersona();
  const [closed, setClosed] = useState<string | null>(null);
  const birthday = family?.menuUser ? upcomingBirthday(family.personas, isPreview() ? new Date(2027, 5, 1) : new Date()) : null;
  const stored = useSyncExternalStore(noop, () => (birthday ? wasDismissed(birthday.dismissKey) : false), () => false);
  if (!(PARTY_OPEN || isPreview()) || !birthday || stored || closed === birthday.dismissKey) return null;

  return (
    <div className="mt-5 overflow-hidden rounded-[20px] bg-[#FFE8DC] text-[#A84A22] lg:mt-0 lg:w-[380px] lg:shrink-0">
      {/* Square-family party scene; the SVG stops moving under «reduce motion». */}
      {/* eslint-disable-next-line @next/next/no-img-element -- an animated SVG must not be optimised. */}
      <img src="/home/birthday-party.svg" alt="" width={960} height={400} className="block h-auto w-full" />
      <div className="flex items-center pr-1">
      <Link href={`/${citySlug}/birthday`} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-[20px] py-2.5 pl-4 pr-1.5">
        <CakeIcon className="h-7 w-7 shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[17px] font-semibold">{birthday.title}</span>
          <span className="text-[15px]">Собрать праздник</span>
        </span>
        <ChevronRightIcon className="h-5 w-5 shrink-0" />
      </Link>
      <button type="button" aria-label="Закрыть уведомление" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
        onClick={() => {
          try { localStorage.setItem(birthday.dismissKey, "1"); } catch { /* closed for this visit */ }
          setClosed(birthday.dismissKey);
        }}>
        <CloseIcon className="h-5 w-5" />
      </button>
      </div>
    </div>
  );
}
