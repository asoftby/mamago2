"use client";

import { useMemo } from "react";
import { CtaStep } from "@/components/business/wizard/shared/CtaStep";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WizardRichTextField } from "@/components/business/wizard/shared/WizardRichTextField";
import {
  PublicationAccessEditor,
  type PublicationAccess,
  type PublicationAccessTimeSlot,
} from "@/features/publication-access";
import type { EventFormData } from "../types";
import type { EventBookingQuotaInfo } from "@/server/services/booking/eventBookingQuota.service";
import { BUSINESS_BILLING_PLAN_HREF } from "@/lib/business/navigation";
import { PriceListEditor } from "@/components/shared/PriceListEditor";
import { BYN_SYMBOL, normalizeRichTextCurrency } from "@/lib/formatters/format-price";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import {
  mapCtaStepValueToEventFormPatch,
  mapEventFormDataToCtaStepValue,
} from "../ctaStepMapper";
import { resolveEventPricingParticipationCtaRenderMode } from "../ctaStepFeatureFlag";
import { buildTimeSlotSuggestionsFromSchedule } from "@/lib/event/buildTimeSlotSuggestionsFromSchedule";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { EVENT_SEAT_MODES, type EventSeatMode } from "@/lib/booking/eventSeatPolicy";

interface Step5PricingParticipationProps {
  data: EventFormData;
  onChange: (updates: Partial<EventFormData>) => void;
  isEditable: boolean;
  eventId?: string;
  ctaStepEnabled?: boolean;
  /** Whether this event has a compatible booking inbox recipient. */
  hasBookingRecipient?: boolean;
  eventBookingQuota?: EventBookingQuotaInfo | null;
}

function needsBookingRecipient(data: EventFormData): boolean {
  return data.participationMode === "time-slots"
    || data.participationMode === "simple-booking"
    || data.participationMode === "request"
    || (data.participationMode === "prebook" && data.prebookMethod === "internal");
}

function flattenEventTimeSlots(
  value: EventFormData["timeSlots"],
): PublicationAccessTimeSlot[] {
  return value.dates.flatMap((date) =>
    date.slots.map((slot) => ({
      id: slot.id,
      date: date.isoDate,
      startTime: slot.startTime,
      endTime: slot.endTime,
      capacity: slot.capacity,
    })),
  );
}

function buildEventTimeSlots(
  timeSlots: PublicationAccessTimeSlot[] | undefined,
): EventFormData["timeSlots"] {
  const byDate = new Map<
    string,
    {
      id: string;
      isoDate: string;
      label: string;
      slots: EventFormData["timeSlots"]["dates"][number]["slots"];
    }
  >();

  for (const slot of timeSlots ?? []) {
    if (!slot.date || !slot.startTime) continue;
    const existing = byDate.get(slot.date);
    const slotRecord = {
      id: slot.id,
      startTime: slot.startTime,
      endTime: slot.endTime ?? slot.startTime,
      capacity: slot.capacity ?? null,
    };

    if (existing) {
      existing.slots.push(slotRecord);
      continue;
    }

    byDate.set(slot.date, {
      id: `date-${slot.date}`,
      isoDate: slot.date,
      label: slot.date,
      slots: [slotRecord],
    });
  }

  return {
    dates: Array.from(byDate.values()).sort((a, b) =>
      a.isoDate.localeCompare(b.isoDate),
    ),
  };
}

function getPublicationAccessFromEvent(data: EventFormData): PublicationAccess {
  if (data.publicationAccess) return data.publicationAccess;

  if (data.participationMode === "external-link") {
    return {
      method: "ticket",
      ticketUrl: data.ticketLink,
    };
  }

  if (data.participationMode === "time-slots") {
    return {
      method: "timeslots",
      timeSlots: flattenEventTimeSlots(data.timeSlots),
    };
  }

  if (data.participationMode === "request") {
    return { method: "request" };
  }

  if (data.participationMode === "prebook") {
    return {
      method: "prebooking",
      prebookingChannel: data.prebookMethod === "link" ? "link" : data.prebookMethod === "phone" ? "phone" : "internal",
      phone: data.prebookPhone,
      externalUrl: data.prebookUrl,
    };
  }

  return {
    method: "details",
  };
}

function buildEventAccessPatch(access: PublicationAccess): Partial<EventFormData> {
  if (access.method === "ticket") {
    return {
      ctaStepDraft: null,
      publicationAccess: access,
      participationMode: "external-link",
      ticketLink: access.ticketUrl ?? "",
    };
  }

  if (access.method === "timeslots") {
    return {
      ctaStepDraft: null,
      publicationAccess: access,
      participationMode: "time-slots",
      timeSlots: buildEventTimeSlots(access.timeSlots),
    };
  }

  if (access.method === "request") {
    return {
      ctaStepDraft: null,
      publicationAccess: access,
      participationMode: "request",
    };
  }

  if (access.method === "prebooking") {
    return {
      ctaStepDraft: null,
      publicationAccess: access,
      participationMode: "prebook",
      prebookMethod: access.prebookingChannel ?? (access.externalUrl?.trim() ? "link" : access.phone?.trim() ? "phone" : "internal"),
      prebookPhone: access.phone ?? "",
      prebookUrl: access.externalUrl ?? "",
    };
  }

  return {
    ctaStepDraft: null,
    publicationAccess: access,
    participationMode: "walk-in",
  };
}

export function Step5PricingParticipation({
  data,
  onChange,
  isEditable,
  eventId,
  ctaStepEnabled,
  hasBookingRecipient,
  eventBookingQuota,
}: Step5PricingParticipationProps) {
  const publicationAccess = useMemo(
    () => getPublicationAccessFromEvent(data),
    [data],
  );
  const showNoRecipientWarning =
    hasBookingRecipient === false && needsBookingRecipient(data);
  const ctaRenderMode = useMemo(
    () => resolveEventPricingParticipationCtaRenderMode(ctaStepEnabled),
    [ctaStepEnabled],
  );
  const ctaStepValue = useMemo(
    () =>
      mapEventFormDataToCtaStepValue(data, {
        id: eventId ?? "event-wizard-draft",
      }),
    [data, eventId],
  );
  // Defaults for «Даты и слоты» come from the schedule step already held in
  // form state: no extra request, recomputed only when the schedule changes.
  const timeSlotSuggestions = useMemo(
    () =>
      buildTimeSlotSuggestionsFromSchedule(data.scheduleItems, {
        today: getLocalDateKey(new Date()),
      }),
    [data.scheduleItems],
  );
  const selectsCalendarBooking =
    ctaStepValue.requestMode === "CALENDAR" || publicationAccess.method === "timeslots";
  const currencyMark = renderCurrencyText(BYN_SYMBOL, { iconSize: "sm" });
  // Placeholder редактора деталей — рич-текст-канон (текст BYN), без PUA-тофу.
  const pricingDetailsExample = normalizeRichTextCurrency(
    "Дети — 30 BYN\nВзрослые — 50 BYN\nСемейный билет — 80 BYN",
  );
  const handleCtaStepChange = (
    nextValue: ReturnType<typeof mapEventFormDataToCtaStepValue>,
  ) => {
    onChange(
      mapCtaStepValueToEventFormPatch(nextValue, {
        id: eventId ?? "event-wizard-draft",
      }),
    );
  };

  // Seat occupancy belongs to the selected booking method, not a
  // standalone wizard section above the action selector.
  const seatModeFields = (
    <section className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50 p-4" aria-labelledby="event-seat-mode-title">
          <h3 id="event-seat-mode-title" className="text-base font-semibold text-stone-900">Кто занимает место?</h3>
          <p className="text-sm text-stone-600">Выберите, чьё участие уменьшает число свободных мест в каждом сеансе. Контактное лицо само по себе не считается участником.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {EVENT_SEAT_MODES.map((mode) => {
              const labels: Record<EventSeatMode, string> = {
                ALL: "Все: взрослые и дети",
                CHILDREN: "Только дети",
                ADULTS: "Только взрослые",
                SEPARATE: "Отдельные лимиты",
              };
              return <label key={mode} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 text-sm">
                <input type="radio" name="eventSeatMode" value={mode} checked={data.eventSeatMode === mode} disabled={!isEditable} onChange={() => onChange({ eventSeatMode: mode })} />
                <span>{labels[mode]}</span>
              </label>;
            })}
          </div>
          {data.eventSeatMode === "SEPARATE" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium">Мест для взрослых
                <Input type="number" min={0} max={10000} required disabled={!isEditable} value={data.adultSeatCapacity ?? ""} onChange={(e) => onChange({ adultSeatCapacity: e.target.value === "" ? null : Number(e.target.value) })} />
              </label>
              <label className="space-y-1 text-sm font-medium">Мест для детей
                <Input type="number" min={0} max={10000} required disabled={!isEditable} value={data.childSeatCapacity ?? ""} onChange={(e) => onChange({ childSeatCapacity: e.target.value === "" ? null : Number(e.target.value) })} />
              </label>
              <p className="sm:col-span-2 text-xs text-stone-600">Эти квоты действуют для каждого сеанса и заменяют общий лимит слота. Учитывайте физическую вместимость помещения.</p>
            </div>
          ) : null}
        </section>
  );

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold mb-2">Стоимость и запись</h2>
        <p className="text-[12px] text-muted-foreground">
          Быстро настройте цену и сценарий участия
        </p>
      </div>

      <div className="space-y-4">
        <h3 className="text-base font-semibold text-gray-900">Стоимость</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          {[
            { value: "free", label: "Бесплатно" },
            { value: "fixed", label: "Фиксированная цена" },
            { value: "from", label: "Цена от" },
            { value: "on_request", label: "По запросу" },
          ].map((mode) => (
            <button
              key={mode.value}
              type="button"
              onClick={() => {
                const pricingMode = mode.value as EventFormData["pricingMode"];
                onChange({
                  pricingMode,
                  ...(pricingMode === "on_request" ? { price: "", priceItems: { items: [], note: "" } } : {}),
                  ...(pricingMode !== "from" ? { priceDetails: "" } : {}),
                });
              }}
              disabled={!isEditable}
              className={`px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                data.pricingMode === mode.value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-white text-gray-700 border-gray-300 hover:border-primary/50"
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {(data.pricingMode === "fixed" || data.pricingMode === "from") && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="price">
                {data.pricingMode === "fixed" ? "Цена (" : "Цена от ("}
                {currencyMark}
                {")"}
              </Label>
              <Input
                id="price"
                type="text"
                value={data.price}
                onChange={(e) => onChange({ price: e.target.value })}
                placeholder={data.pricingMode === "fixed" ? "50" : "30"}
                disabled={!isEditable}
              />
            </div>

            {data.pricingMode === "from" && (
              <div className="space-y-2">
                <WizardRichTextField
                  label="Детали стоимости"
                  helperText="Если есть разные цены или условия, укажите их здесь."
                  value={data.priceDetails}
                  onChange={(value) => onChange({ priceDetails: value })}
                  placeholder={pricingDetailsExample}
                  disabled={!isEditable}
                  minHeight={140}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-gray-900">Детализация цен</h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            Добавьте отдельные строки с ценами для разных категорий участников.
          </p>
        </div>
        <PriceListEditor
          value={data.priceItems}
          onChange={(priceItems) => onChange({ priceItems })}
          disabled={!isEditable}
        />
      </div>

      {showNoRecipientWarning && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[12px] text-amber-950">
          <p className="font-medium">Кнопка записи пока не появится на странице события</p>
          <p className="mt-0.5 text-amber-900/90">
            Событие принадлежит автору, независимо от организатора. Но для встроенной записи
            текущая система должна знать, куда доставлять заявки. У этой публикации
            нет подключённого получателя. Привяжите собственный бизнес автора
            или выберите внешний способ связи до устранения ограничения.
          </p>
        </div>
      )}

      {eventBookingQuota && eventBookingQuota !== "unlimited" && (
        <div role="status" className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {eventBookingQuota === "used" && selectsCalendarBooking ? (
            <>
              <p className="font-medium text-foreground">Бесплатная онлайн-запись уже используется</p>
              <p className="mt-1">Для ещё одного активного события с датами или слотами нужен бизнес-тариф. Можно продолжить с обычной заявкой, телефоном или внешней ссылкой.</p>
              <a href={BUSINESS_BILLING_PLAN_HREF} className="mt-1 inline-block font-medium text-foreground underline underline-offset-2">Условия бизнес-тарифа</a>
            </>
          ) : eventBookingQuota === "existing" ? (
            <p>Онлайн-запись уже подключена к этому событию. Существующие записи сохраняются.</p>
          ) : (
            <p>На бесплатном тарифе онлайн-запись с датами или слотами доступна для одного активного события.</p>
          )}
        </div>
      )}

      {ctaRenderMode === "shared" ? (
        <CtaStep
          value={ctaStepValue}
          source={{
            sourceEntityType: "EVENT",
            sourceEntityId: eventId ?? "event-wizard-draft",
          }}
          disabled={!isEditable}
          onChange={handleCtaStepChange}
          calendarSettings={seatModeFields}
        />
      ) : (
        <PublicationAccessEditor
          entityType="event"
          value={publicationAccess}
          onChange={(value) => onChange(buildEventAccessPatch(value))}
          allowedMethods={["details", "ticket", "timeslots", "prebooking", "request"]}
          timeSlotSuggestions={timeSlotSuggestions}
          timeSlotSettings={seatModeFields}
          disabled={!isEditable}
        />
      )}
    </div>
  );
}
