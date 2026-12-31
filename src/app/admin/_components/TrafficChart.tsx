"use client";

import { useState } from "react";
import type { DashboardStats } from "@/server/admin/getDashboardStats";

const count = (value: number) => value.toLocaleString("ru-RU");

function bucketLabel(bucket: string, step: DashboardStats["step"]) {
  if (step === "hour") return `${bucket}:00`;
  const options: Intl.DateTimeFormatOptions = step === "day" ? { day: "numeric", month: "long" } : { month: "long", year: "numeric" };
  return new Date(`${bucket}${step === "month" ? "-01" : ""}T00:00:00Z`).toLocaleDateString("ru-RU", { ...options, timeZone: "UTC" });
}

/** Просмотры страниц за выбранные даты. Без библиотек: столбики, нажатие показывает значение. */
export function TrafficChart({ points, step, dates }: {
  points: DashboardStats["traffic"];
  step: DashboardStats["step"];
  dates: string;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  const current = points[chosen ?? points.length - 1];
  if (!current) return null;
  const max = Math.max(1, ...points.map((item) => item.views));
  const total = points.reduce((sum, item) => sum + item.views, 0);

  return (
    <section aria-labelledby="admin-traffic" className="space-y-3">
      <h2 id="admin-traffic" className="t-section text-[#141210]">Трафик · {dates}</h2>
      <div className="rounded-2xl border border-[#ECE6DD] bg-white p-4">
        <p className="t-page font-semibold tabular-nums text-[#141210]">{count(total)}</p>
        <p className="text-sm text-[#6F675F]">
          просмотров страниц · {bucketLabel(current.bucket, step)}: {count(current.views)}
        </p>
        <div className="mt-3 flex h-28 items-end gap-[2px] border-b border-[#ECE6DD]">
          {points.map((item, index) => (
            <button
              key={item.bucket}
              type="button"
              onClick={() => setChosen(index)}
              aria-label={`${bucketLabel(item.bucket, step)}: ${count(item.views)}`}
              aria-pressed={item === current}
              className="flex h-full min-w-0 max-w-12 flex-1 items-end"
            >
              <span
                className={`block w-full rounded-t-sm ${item === current ? "bg-[#4A453F]" : "bg-[#CFC8BE]"}`}
                style={{ height: `${item.views === 0 ? 0 : Math.max(3, (item.views / max) * 100)}%` }}
              />
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-[#6F675F]">
          <span>{bucketLabel(points[0]!.bucket, step)}</span>
          {points.length > 1 ? <span>{bucketLabel(points[points.length - 1]!.bucket, step)}</span> : null}
        </div>
      </div>
    </section>
  );
}
