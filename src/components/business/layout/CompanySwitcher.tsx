"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { CheckIcon, ChevronDownIcon } from "@/components/icons/solar";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { BUSINESS_BOOKINGS_HREF, BUSINESS_DASHBOARD_HREF, matchesBusinessPath } from "@/lib/business/navigation";
import { useBusinessMenuBadges } from "./BusinessMenuBadges";

export interface CabinetCompanies {
  currentId: string;
  items: Array<{ id: string; name: string }>;
}

const COUNT = "rounded-full bg-[#C2410C] px-2 text-sm leading-5 text-white";

/** Название открытой компании в шапке. Число — заявки, которые ждут ответа в других компаниях. */
export function CompanySwitcher({ companies }: { companies: CabinetCompanies }) {
  const pathname = usePathname();
  const { otherCompanies } = useBusinessMenuBadges();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = companies.items.find((item) => item.id === companies.currentId);
  const waiting = Object.values(otherCompanies).reduce((sum, count) => sum + count, 0);

  const choose = async (businessId: string) => {
    if (businessId === companies.currentId) return setOpen(false);
    setPending(true);
    setFailed(false);
    try {
      const res = await fetch("/api/business/active-company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId }),
      });
      if (!res.ok) throw new Error(String(res.status));
      // Полная загрузка: на экране не должно остаться данных прежней компании.
      window.location.assign(
        matchesBusinessPath(pathname, [BUSINESS_BOOKINGS_HREF]) ? BUSINESS_BOOKINGS_HREF : BUSINESS_DASHBOARD_HREF,
      );
    } catch {
      setPending(false);
      setFailed(true);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Компания: ${current?.name ?? ""}. Сменить${waiting ? `. В других компаниях ждут ответа: ${waiting}` : ""}`}
        onClick={() => setOpen(true)}
        className="flex min-h-11 min-w-0 items-center gap-2 rounded-full text-base font-semibold tracking-tight text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] lg:text-lg"
      >
        <span className="truncate">{current?.name}</span>
        <ChevronDownIcon className="h-5 w-5 shrink-0" aria-hidden />
        {waiting ? <span className={COUNT}>{waiting}</span> : null}
      </button>
      <ResponsiveOverlay open={open} onOpenChange={setOpen} a11yTitle="Компания" title="Компания" heightMode="content">
        <div className="p-2 pb-[max(env(safe-area-inset-bottom),12px)]">
          {companies.items.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === companies.currentId}
              disabled={pending}
              onClick={() => void choose(item.id)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl px-4 text-left text-base font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] disabled:opacity-60"
            >
              <span className="min-w-0 break-words">{item.name}</span>
              {item.id === companies.currentId ? <CheckIcon className="h-6 w-6 shrink-0 text-[#0369A1]" /> : null}
              {otherCompanies[item.id] ? (
                <span className={`${COUNT} shrink-0`} aria-label={`Ждут ответа: ${otherCompanies[item.id]}`}>
                  {otherCompanies[item.id]}
                </span>
              ) : null}
            </button>
          ))}
          {failed ? (
            <p role="alert" className="px-4 py-2 text-sm text-[#9B1C31]">Не удалось сменить компанию. Попробуйте ещё раз.</p>
          ) : null}
        </div>
      </ResponsiveOverlay>
    </>
  );
}
