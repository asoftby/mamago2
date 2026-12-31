"use client";

import { useRouter } from "next/navigation";
import { DashboardPeriodSwitcher } from "@/components/business/dashboard/DashboardPeriodSwitcher";
import { ADMIN_PERIODS, type ResolvedAdminPeriod } from "@/lib/admin/dashboardPeriod";
import { adminPath } from "@/lib/routing/surface";

const pad = (value: number) => String(value).padStart(2, "0");
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const short = (key: string) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" });

/** Период живёт в адресе: обновление страницы и «назад» его сохраняют. */
export function PeriodChips({ current }: { current: ResolvedAdminPeriod }) {
  const router = useRouter();
  const open = (query: string) => router.push(`${adminPath("/")}${query}`, { scroll: false });

  return (
    <DashboardPeriodSwitcher
      key={`${current.period}:${current.from}:${current.to}`}
      periods={ADMIN_PERIODS}
      value={current.period}
      customText="Свой период"
      customLabel={current.period === "custom" ? `${short(current.from)} — ${short(current.to)}` : undefined}
      accent="bg-[#6F675F] text-white"
      onChange={(period) => open(period === "today" ? "" : `?period=${period}`)}
      onCustomRange={(from, to) => open(`?since=${dayKey(from)}&until=${dayKey(to)}`)}
    />
  );
}
