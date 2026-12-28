"use client";

import { useState } from "react";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { REPUTATION_PERIOD_DAYS, REPUTATION_POINTS } from "@/lib/business/reputation";

const RULES = [
  { title: "Заполненность", max: REPUTATION_POINTS.cards, text: "Доля опубликованных мест и событий, где ничего не пропущено." },
  { title: "Скорость ответа", max: REPUTATION_POINTS.speed, text: "До первого ответа, отказ тоже ответ: до 1 часа — 30, до 4 часов — 20, за рабочий день — 10. Считаем только с 9:00 до 21:00." },
  { title: "Подтверждено", max: REPUTATION_POINTS.confirmed, text: "Доля подтверждённых заявок. Свежие (до суток) и отменённые семьёй до ответа не считаются." },
  { title: "Завершено", max: REPUTATION_POINTS.visits, text: "Доля прошедших визитов, где вы отметили итог: состоялся или нет." },
];

export function ReputationRules() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-[14px] font-semibold text-[#0369A1]">Как считается</button>
      <ResponsiveOverlay open={open} onOpenChange={setOpen} a11yTitle="Как считается репутация" title="Как считается" heightMode="content"
        dialogContentClassName="sm:max-w-md bg-[#FBF8F4]" sheetContentClassName="bg-[#FBF8F4]" bodyClassName="px-4 pb-6 pt-4">
        <div className="space-y-2">
          {RULES.map((rule) => (
            <div key={rule.title} className="rounded-2xl bg-white p-4">
              <p className="flex justify-between gap-3 text-[16px] font-semibold text-[#141210]">{rule.title}<span className="shrink-0 tabular-nums">{rule.max}</span></p>
              <p className="mt-1 text-[14px] text-[#5C544B]">{rule.text}</p>
            </div>
          ))}
          <p className="pt-2 text-[14px] text-[#6F675F]">
            Заявки берём за последние {REPUTATION_PERIOD_DAYS} дней, их количество баллов не даёт, а внесённые вами вручную и заказы праздников не считаются. Серебро — от 45, золото — от 75.
            Чем выше оценка, тем немного выше ваши карточки в подборках.
          </p>
        </div>
      </ResponsiveOverlay>
    </>
  );
}
