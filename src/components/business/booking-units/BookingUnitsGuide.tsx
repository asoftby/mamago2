"use client";

import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";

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
        className="flex min-h-11 items-center gap-2 rounded-full text-[15px] font-semibold text-[#0369A1] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]">
        <CircleHelp className="size-5" aria-hidden="true" />
        Как это работает
      </button>
      <ResponsiveOverlay open={open} onOpenChange={setOpen} a11yTitle="Как пользоваться ресурсами" title="Ресурсы и расписание"
        sheetContentClassName="bg-[#FBF8F4]" dialogContentClassName="bg-[#FBF8F4]">
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 text-sm leading-6 text-[#3A342E] sm:p-5">
          <section className="space-y-2">
            <h2 className="font-semibold text-[#141210]">Что такое ресурс?</h2>
            <p>
              Ресурс — это то, что нужно для проведения услуги: зал, игровая
              комната, кабинет или конкретный исполнитель. Например, один зал
              может использоваться для разных праздников, но не может быть
              забронирован на два праздника одновременно.
            </p>
            <p>
              <strong className="font-semibold text-[#141210]">Режим работы места</strong> показывает,
              когда открыто заведение. <strong className="font-semibold text-[#141210]">Расписание ресурса</strong> —
              когда доступен конкретный зал или исполнитель. Эти часы могут отличаться.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold text-[#141210]">Как добавить ресурс</h2>
            <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-[#5C544B]">
              <li>Нажмите «Добавить ресурс» и укажите понятное название, например «Игровой зал №1».</li>
              <li>
                При необходимости задайте вместимость, минимальную длительность,
                шаг записи и время на подготовку до начала и уборку после окончания.
              </li>
              <li>Настройте рабочие дни и интервалы времени для этого ресурса.</li>
              <li>
                Если предложение уже создано, привяжите его к ресурсу.
                Можно сохранить ресурс и без предложений, а связать их позднее.
              </li>
              <li>Нажмите «Создать ресурс». Он появится в списке «Мои ресурсы».</li>
            </ol>
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold text-[#141210]">Как управлять ресурсом</h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong className="font-semibold text-[#141210]">Изменить:</strong> откройте ресурс,
                чтобы обновить его настройки, рабочие часы и связанные предложения.
              </li>
              <li>
                <strong className="font-semibold text-[#141210]">Закрытые даты:</strong> после
                создания ресурса через «Изменить» добавьте выходной или исключение
                на конкретную дату.
              </li>
              <li>
                <strong className="font-semibold text-[#141210]">Закрыть время:</strong> в блоке
                «Занятость и ручные блокировки» укажите будущий интервал,
                например для ремонта или частного мероприятия.
              </li>
              <li>
                <strong className="font-semibold text-[#141210]">Проверить занятость:</strong> там
                же отображаются действующие резервы, подтверждённые бронирования
                и ручные блокировки. Свои ручные блокировки можно удалить.
              </li>
            </ul>
          </section>

          <div className="rounded-[18px] bg-white px-4 py-3 text-sm leading-6 text-[#3A342E]">
            <p className="font-semibold text-[#141210]">Важно знать</p>
            <p className="mt-1">
              Ресурс без связанного предложения можно настраивать, но клиенты
              пока не смогут записаться на него. Сейчас в этом разделе доступны
              для привязки предложения детских праздников. Подтверждённую запись
              нельзя удалить простой блокировкой времени; заявки и их статусы
              обрабатываются в разделе «Записи и заказы». Если у ресурса есть
              будущая бронь или действующий резерв, изменение его настроек
              может быть недоступно для защиты записи.
            </p>
          </div>
        </div>
      </ResponsiveOverlay>
    </>
  );
}
