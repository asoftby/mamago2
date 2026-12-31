"use client";

import { useState } from "react";
import { CircleHelp } from "@/components/icons/solar";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";

const HEADING = "t-card text-[#141210]";
const STRONG = "font-semibold text-[#141210]";

const STEPS = [
  ["Добавьте ресурс", "Нажмите «Добавить ресурс» и назовите его, например «Игровой зал»."],
  ["Укажите, когда он свободен", "Выберите дни и часы. Они могут отличаться от часов работы места."],
  ["Привяжите праздник и нажмите «Создать ресурс»", "Без привязки клиенты не смогут записаться. Сделать это можно и позже."],
] as const;

const CHANGES = [
  ["Другие часы или праздник", "Поменяйте и нажмите «Сохранить»"],
  ["Выходной в один из дней", "«Закрытые даты»"],
  ["Ремонт или занято на пару часов", "«Закрыть время вручную»"],
] as const;

/**
 * In-context help for the resource manager. Keep this copy aligned with the
 * business-only BookingUnit create/edit and manual-block flows.
 *
 * Deliberately read-only: the guide must not change schedule or booking state.
 */
export function BookingUnitsGuide() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        className="flex min-h-11 items-center gap-2 rounded-full text-sm font-semibold text-[#0369A1] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]">
        <CircleHelp className="size-5" aria-hidden="true" />
        Как это работает
      </button>
      <ResponsiveOverlay open={open} onOpenChange={setOpen} a11yTitle="Как работают ресурсы" title="Как это работает"
        sheetContentClassName="bg-[#FBF8F4]" dialogContentClassName="bg-[#FBF8F4]">
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 text-sm leading-6 text-[#3A342E] sm:p-5">
          <p>
            <strong className={STRONG}>Ресурс — это зал, комната или мастер.</strong> Его нельзя занять дважды:
            если зал забронирован на 12:00, второй праздник на это время не запишется.
          </p>

          <section className="space-y-3">
            <h2 className={HEADING}>Три шага</h2>
            <ol className="space-y-3">
              {STEPS.map(([title, text], index) => (
                <li key={title} className="flex gap-3">
                  <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#0369A1] text-xs font-semibold text-white">{index + 1}</span>
                  <p><strong className={STRONG}>{title}.</strong> {text}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="space-y-2">
            <h2 className={HEADING}>Если что-то изменилось</h2>
            <p>Нажмите на ресурс в списке, дальше по ситуации:</p>
            <dl className="divide-y divide-[#EFE9DF] rounded-[18px] bg-white px-4">
              {CHANGES.map(([when, what]) => (
                <div key={when} className="py-2.5 sm:flex sm:gap-4">
                  <dt className="text-[#6F675F] sm:w-56 sm:shrink-0">{when}</dt>
                  <dd className={STRONG}>{what}</dd>
                </div>
              ))}
            </dl>
          </section>

          <p className="text-[#6F675F]">
            Подтверждённую запись так не отменить: это делается в разделе «Записи и заказы».
            Пока на ресурс есть записи, часть настроек может быть недоступна.
          </p>
        </div>
      </ResponsiveOverlay>
    </>
  );
}
