"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { CakeIcon, ChevronRightIcon, CloseIcon } from "@/components/icons/solar";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { upcomingBirthday } from "../lib/homeFamily";

const noop = () => () => {};
function wasDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

/** The nearest child birthday: one tap to the party builder. Dismissed once per child and year. */
export function HomeBirthdayBanner({ citySlug }: { citySlug: string }) {
  const family = useFamilyPersona();
  const [closed, setClosed] = useState<string | null>(null);
  const birthday = family?.menuUser ? upcomingBirthday(family.personas, new Date()) : null;
  const stored = useSyncExternalStore(noop, () => (birthday ? wasDismissed(birthday.dismissKey) : false), () => false);
  if (!birthday || stored || closed === birthday.dismissKey) return null;

  return (
    <div className="relative mt-5 overflow-hidden rounded-[20px] bg-[#FFE8DC] text-[#A84A22] lg:mt-0 lg:w-[380px] lg:shrink-0">
      {/* Square-family party scene with the child drawn over it; SVGs stop moving under «reduce motion». */}
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element -- an animated SVG must not be optimised. */}
        <img src="/home/birthday-party.svg" alt="" width={960} height={400} className="block h-auto w-full" />
        {/* eslint-disable-next-line @next/next/no-img-element -- same. */}
        <img src={`/home/birthday-party-${birthday.girl ? "girl" : "boy"}.svg`} alt="" className="absolute inset-0 h-full w-full" />
      </div>
      <Link href={`/${citySlug}/birthday`} className="flex min-h-16 min-w-0 items-center gap-3 rounded-[20px] py-2.5 pl-4 pr-4">
        <CakeIcon className="h-7 w-7 shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* Same type as offer cards: title and meta line. */}
          <span className="text-[15px] font-semibold leading-[1.3] tracking-[-0.01em]">{birthday.title}</span>
          <span className="text-[12px] leading-[1.5]">Собрать улётный праздник</span>
        </span>
        <ChevronRightIcon className="h-5 w-5 shrink-0" />
      </Link>
      {/* 44px target, a small cream circle over the picture. */}
      <button type="button" aria-label="Закрыть уведомление" className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full"
        onClick={() => {
          try { localStorage.setItem(birthday.dismissKey, "1"); } catch { /* closed for this visit */ }
          setClosed(birthday.dismissKey);
        }}>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFF8F2]">
          <CloseIcon className="h-4 w-4" />
        </span>
      </button>
    </div>
  );
}
