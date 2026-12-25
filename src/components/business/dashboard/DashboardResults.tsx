"use client";

import { usePathname, useRouter } from "next/navigation";
import { DashboardPeriodSwitcher } from "@/components/business/dashboard/DashboardPeriodSwitcher";
import type { DashboardPeriod } from "@/server/services/business/businessWorkspace.service";

export type DashboardResultsData = {
  /** «custom» — свой промежуток из календаря. */
  period: DashboardPeriod | "custom";
  customLabel?: string;
  /** Заявки, полученные за период. */
  requests: number;
  clicks: number;
};

/** Заявки и переходы за выбранный период; он же действует на топ публикаций ниже. */
export function DashboardResults({ data }: { data: DashboardResultsData }) {
  const router = useRouter();
  const pathname = usePathname();
  const show = (query: Record<string, string>) => router.replace(`${pathname}?${new URLSearchParams(query)}`, { scroll: false });

  return (
    <section aria-labelledby="dashboard-results" className="space-y-3">
      <h2 id="dashboard-results" className="text-[21px] font-semibold text-[#141210]">Результаты</h2>
      <DashboardPeriodSwitcher
        value={data.period}
        customLabel={data.customLabel}
        onChange={(period) => show({ period })}
        onCustomRange={(from, to) => show({ period: "custom", from: from.toLocaleDateString("en-CA"), to: to.toLocaleDateString("en-CA") })}
      />
      <dl data-business-tour-target="leads" className="grid grid-cols-2 gap-2">
        {([["Заявки", data.requests], ["Переходы", data.clicks]] as const).map(([label, value]) => (
          <div key={label} className="rounded-[20px] bg-[#F6F1E9] px-4 py-3">
            <dt className="text-[13px] text-[#6F675F]">{label}</dt>
            <dd className="m-0 text-[22px] font-semibold tabular-nums text-[#141210]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
