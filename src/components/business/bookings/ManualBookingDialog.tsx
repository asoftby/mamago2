"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Input } from "@/components/ui/input";
import { PhoneInputByMask } from "@/components/phone/PhoneInputByMask";
import { ToneChips } from "@/components/business/shared/ToneChips";
import { FIELD, LABEL, SELECT, SUBMIT } from "@/components/business/shared/modalFields";
import { RsStepper } from "@/components/request/requestSheetKit";
import { formatHHMM } from "@/lib/formatters/date";
import { buildManualPlaceReservation, manualPlaceDurationChoices } from "./manualPlaceReservation";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Publication = { id: string; title: string; offerBooking?: { id: string } | null };
type OfferSlot = { startsAt: string; endsAt: string; unitIds: string[] };
type Tariff = { id: string; label: string };
type OfferDetails = { id: string; timezone: string; tariffs: Tariff[]; units: Record<string, string>; groups: { id: string; title: string; tariffs: Tariff[] }[] };
type Type = "EVENT" | "PLACE" | "OFFER";
type PlaceUnit = {
  id: string;
  name: string;
  timezone: string;
  minDurationMinutes: number | null;
  prepMinutes: number;
  cleanupMinutes: number;
  stepMinutes: number;
};
function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours} ч${rest ? ` ${rest} мин` : ""}` : `${rest} мин`;
}
function dateTimeLabel(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("ru-BY", {
    timeZone: timezone, day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date);
}
/** «28 декабря» из «2026-12-28». */
const dayLabel = (date: string) => new Date(date + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
type Availability = {
  mode: "REQUEST_ONLY" | "USE_PUBLICATION_SLOTS" | "USE_PUBLICATION_DATES";
  dates: string[];
  slots: { id: string; date: string; time: string }[];
};

const TYPES = [{ value: "EVENT", label: "Событие" }, { value: "PLACE", label: "Место" }, { value: "OFFER", label: "Предложение" }] as const;
const STATUSES = [
  { value: "CONFIRMED", label: "Подтверждена", tone: "success" },
  { value: "NEW", label: "Ждёт ответа", tone: "muted" },
] as const;
/** Сервер отдаёт не больше стольких публикаций: только тогда нужен поиск. */
const LIST_LIMIT = 30;
const endpoint = "/api/business/bookings/manual";

export function ManualBookingDialog({ onClose, onCreated }: {
  onClose: () => void;
  onCreated: (booking: { bookingId: string; status: string; date?: string }) => void;
}) {
  const [type, setType] = useState<Type>("EVENT");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [list, setList] = useState<{ key: string; items: Publication[] }>();
  const [publicationId, setPublicationId] = useState("");
  const [availability, setAvailability] = useState<{ id: string; value: Availability }>();
  const [groupId, setGroupId] = useState("");
  const [offerDate, setOfferDate] = useState("");
  const [offerSlots, setOfferSlots] = useState<{ key: string; choices: OfferSlot[] }>();
  const [offerChoiceIndex, setOfferChoiceIndex] = useState("");
  const [offerDetails, setOfferDetails] = useState<OfferDetails>();
  const [placeResourceList, setPlaceResourceList] = useState<{ placeId: string; units: PlaceUnit[] }>();
  const [placeResourceError, setPlaceResourceError] = useState("");
  const [reservePlaceResource, setReservePlaceResource] = useState(false);
  const [placeResourceId, setPlaceResourceId] = useState("");
  const [placeDate, setPlaceDate] = useState("");
  const [placeTime, setPlaceTime] = useState("");
  const [placeDuration, setPlaceDuration] = useState(60);
  const [phone, setPhone] = useState("");
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [bookingStatus, setBookingStatus] = useState<"NEW" | "CONFIRMED">("CONFIRMED");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ key: string; intent: string } | null>(null);
  const inFlight = useRef(false);
  const listKey = type + ":" + search;
  const items = list?.key === listKey ? list.items : undefined;
  const options = availability?.id === publicationId ? availability.value : undefined;
  const scheduledOffer = type === "OFFER" && Boolean(items?.find(({ id }) => id === publicationId)?.offerBooking);
  const offerKey = publicationId + ":" + groupId + ":" + offerDate;
  const choices = offerSlots?.key === offerKey ? offerSlots.choices : undefined;
  const choice = offerChoiceIndex && choices ? choices[Number(offerChoiceIndex)] : undefined;
  const details = offerDetails?.id === publicationId ? offerDetails : undefined;
  const unitIds = choice?.unitIds ?? [];
  const hasGroups = Boolean(details?.groups.length);
  const selectedGroup = details?.groups.find((group) => group.id === groupId);
  const tariffs = hasGroups ? selectedGroup?.tariffs : details?.tariffs;
  const placeUnits = placeResourceList?.placeId === publicationId ? placeResourceList.units : undefined;
  const selectedPlaceUnit = placeUnits?.find((unit) => unit.id === placeResourceId) ??
    (placeUnits?.length === 1 ? placeUnits[0] : undefined);
  const durations = selectedPlaceUnit ? manualPlaceDurationChoices(selectedPlaceUnit.minDurationMinutes) : [];
  const selectedDuration = durations.includes(placeDuration) ? placeDuration : (durations[0] ?? 0);
  const placeReservation = reservePlaceResource && selectedPlaceUnit
    ? buildManualPlaceReservation({
        bookingUnitId: selectedPlaceUnit.id, date: placeDate, time: placeTime,
        timezone: selectedPlaceUnit.timezone, durationMinutes: selectedDuration,
        prepMinutes: selectedPlaceUnit.prepMinutes, cleanupMinutes: selectedPlaceUnit.cleanupMinutes,
      }) : null;
  const placeStart = placeReservation ? new Date(placeReservation.resourceReservation.startsAt) : null;
  const placeResourceReady = !reservePlaceResource || (
    type === "PLACE" && bookingStatus === "CONFIRMED" &&
    Boolean(placeReservation && placeStart && placeStart > new Date())
  );
  // Беларусь — ровно 9 цифр после кода; другие страны — полный международный номер.
  const phoneReady = /^\+(375\d{9}|(?!375)\d{10,15})$/.test(phone);
  const ready = phoneReady && placeResourceReady && (!scheduledOffer || Boolean(choice)) && Boolean(publicationId &&
    (type !== "EVENT" || (options &&
      (options.mode === "REQUEST_ONLY" || options.slots.length || options.dates.length))));

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ type, q: search });
    fetch(endpoint + "?" + params, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { items } = await response.json() as { items: Publication[] };
        setList({ key: listKey, items });
      })
      .catch(() => { if (!controller.signal.aborted) setError("Не удалось загрузить публикации"); });
    return () => controller.abort();
  }, [type, search, listKey]);

  useEffect(() => {
    if (type !== "EVENT" || !publicationId) return;
    const controller = new AbortController();
    fetch(endpoint + "?" + new URLSearchParams({ type, eventId: publicationId }), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setAvailability({ id: publicationId, value: await response.json() as Availability });
      })
      .catch(() => { if (!controller.signal.aborted) setError("Не удалось загрузить расписание"); });
    return () => controller.abort();
  }, [type, publicationId]);

  useEffect(() => {
    if (!scheduledOffer || !offerDate || !details || (hasGroups && !groupId)) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ type: "OFFER", offerId: publicationId, date: offerDate, groupId });
    fetch(endpoint + "?" + params, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { slots } = await response.json() as { slots: OfferSlot[] };
        setOfferSlots({ key: offerKey, choices: slots });
      })
      .catch(() => { if (!controller.signal.aborted) setError("Не удалось загрузить слоты предложения"); });
    return () => controller.abort();
  }, [scheduledOffer, publicationId, offerDate, offerKey, details, hasGroups, groupId]);

  useEffect(() => {
    if (type !== "PLACE" || !publicationId || !reservePlaceResource) return;
    const controller = new AbortController();
    setPlaceResourceError("");
    fetch(endpoint + "?" + new URLSearchParams({ type: "PLACE", placeId: publicationId }), {
      signal: controller.signal,
      cache: "no-store",
    }).then(async (response) => {
      if (!response.ok) throw new Error("Не удалось загрузить ресурсы");
      return response.json() as Promise<{ units: PlaceUnit[] }>;
    }).then(({ units }) => {
      if (!Array.isArray(units)) throw new Error("Резервирование ресурсов недоступно");
      if (!controller.signal.aborted) setPlaceResourceList({ placeId: publicationId, units });
    }).catch(() => {
      if (!controller.signal.aborted) setPlaceResourceError("Не удалось загрузить ресурсы. Повторите выбор места.");
    });
    return () => controller.abort();
  }, [type, publicationId, reservePlaceResource]);

  const needsResourcePicker = unitIds.length > 1;
  useEffect(() => {
    if (!scheduledOffer || !publicationId) return;
    const controller = new AbortController();
    fetch(endpoint + "?" + new URLSearchParams({ type: "OFFER", offerId: publicationId }), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const metadata = await response.json() as Omit<OfferDetails, "id">;
        setOfferDetails({ ...metadata, id: publicationId });
      })
      .catch(() => { if (!controller.signal.aborted) setError("Не удалось загрузить параметры предложения"); });
    return () => controller.abort();
  }, [scheduledOffer, publicationId]);

  const resetPlace = () => {
    setReservePlaceResource(false); setPlaceResourceId(""); setPlaceDate(""); setPlaceTime("");
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || inFlight.current) return;
    const data = new FormData(event.currentTarget);
    const slot = options?.slots.find(({ id }) => id === data.get("slot"));
    const requestedDate = (scheduledOffer ? offerDate : slot?.date) || String(data.get("date") ?? "") || undefined;
    const intent = {
      publicationType: type, publicationId,
      selectedSessionId: slot?.id,
      resourceReservation: reservePlaceResource ? placeReservation?.resourceReservation : undefined,
      offerSlot: choice ? {
        startsAt: choice.startsAt, endsAt: choice.endsAt, groupId: groupId || undefined,
        tariffId: String(data.get("tariff") ?? "") || undefined,
        unitId: choice.unitIds.length === 1 ? choice.unitIds[0] : String(data.get("unit") ?? "") || undefined,
      } : undefined,
      requestedDate,
      requestedTime: slot?.time || String(data.get("time") ?? "") || undefined,
      customerName: String(data.get("name")),
      customerPhone: phone,
      customerEmail: String(data.get("email") ?? "").trim() || undefined,
      customerComment: String(data.get("comment") ?? "").trim() || undefined,
      adultsCount: adults,
      childrenCount: children,
      status: bookingStatus,
    };
    const serialized = JSON.stringify(intent);
    if (request.current?.intent !== serialized) request.current = { key: crypto.randomUUID(), intent: serialized };
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...intent, requestKey: request.current.key }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Не удалось сохранить запись");
      onCreated({ bookingId: result.bookingId, status: result.status, date: requestedDate });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Не удалось сохранить запись");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const searchable = Boolean(search) || (items?.length ?? 0) >= LIST_LIMIT;

  return (
    <ResponsiveOverlay
      open
      onOpenChange={(open) => { if (!open && !inFlight.current) onClose(); }}
      a11yTitle="Новая запись"
      title="Новая запись"
      dismissible={!busy}
      showCloseButton={!busy}
      sheetContentClassName="bg-[#FBF8F4]"
      dialogContentClassName="bg-[#FBF8F4]"
      footer={
        <div className="p-3">
          <button type="submit" form="manual-booking" disabled={!ready || busy} className={SUBMIT}>
            {busy ? "Сохраняем…" : "Добавить запись"}
          </button>
        </div>
      }
    >
      <form id="manual-booking" onSubmit={submit} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-3">
          <SegmentedControl aria-label="Что бронируем" className="[&_button]:px-0 [&_button]:text-[15px]" options={TYPES} value={type} onChange={(next) => {
            setType(next); setPublicationId(""); setSearch(""); setQuery(""); setError(""); resetPlace();
          }} />
          {searchable ? (
            <div className="flex min-w-0 gap-2">
              <Input aria-label="Поиск по названию" placeholder="Поиск по названию" className={FIELD}
                value={query} onChange={(e) => setQuery(e.target.value)} maxLength={100} />
              <Button type="button" variant="outline" className="h-14 rounded-2xl" onClick={() => {
                if (query.trim() !== search) { setSearch(query.trim()); setPublicationId(""); setError(""); }
              }}>Найти</Button>
            </div>
          ) : null}
          <select aria-label="Публикация" className={SELECT} required value={publicationId} onChange={(e) => {
            setPublicationId(e.target.value); setOfferDate(""); setGroupId(""); setOfferChoiceIndex(""); setError(""); resetPlace();
          }}>
            <option value="">{!items ? "Загружаем…" : items.length ? "Выберите публикацию" : "Публикаций нет"}</option>
            {items?.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
          </select>
            {type === "EVENT" && publicationId && !options && !error ? <p role="status">Загружаем расписание…</p> : null}
            {options?.mode === "USE_PUBLICATION_SLOTS" ? (
              <label className={LABEL} key={publicationId}>Дата и время
                <select className={SELECT} name="slot" required defaultValue="">
                  <option value="">{options.slots.length ? "Выберите слот" : "Доступных слотов нет"}</option>
                  {options.slots.map((slot) => <option key={slot.id} value={slot.id}>{dayLabel(slot.date)} · {slot.time}</option>)}
                </select>
              </label>
            ) : null}
            {options?.mode === "USE_PUBLICATION_DATES" ? (
              <label className={LABEL} key={publicationId}>Дата
                <select className={SELECT} name="date" required defaultValue="">
                  <option value="">{options.dates.length ? "Выберите дату" : "Доступных дат нет"}</option>
                  {options.dates.map((date) => <option key={date} value={date}>{dayLabel(date)}</option>)}
                </select>
              </label>
            ) : null}
            {scheduledOffer && !details && !error ? <p role="status">Загружаем параметры предложения…</p> : null}
            {scheduledOffer && details ? (
              <>
                {hasGroups ? <label className={LABEL}>Группа
                  <select className={SELECT} required value={groupId} onChange={(event) => {
                    setGroupId(event.target.value); setOfferChoiceIndex(""); setError("");
                  }}>
                    <option value="">Выберите группу</option>
                    {details.groups.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
                  </select>
                </label> : null}
                {(!hasGroups || groupId) ? <label className={LABEL}>Дата
                  <Input type="date" required className={FIELD} value={offerDate}
                    onChange={(event) => { setOfferDate(event.target.value); setOfferChoiceIndex(""); setError(""); }} />
                </label> : null}
                {offerDate && (!hasGroups || groupId) ? <label className={LABEL}>Время
                  <select className={SELECT} required value={offerChoiceIndex} onChange={(event) => setOfferChoiceIndex(event.target.value)}>
                    <option value="">{!choices ? "Загружаем…" : choices.length ? "Выберите слот" : "Доступных слотов нет"}</option>
                    {choices?.map((option, index) => (
                      <option value={index} key={option.startsAt + option.endsAt}>
                        {formatHHMM(option.startsAt, details.timezone)}–{formatHHMM(option.endsAt, details.timezone)}
                      </option>
                    ))}
                  </select>
                </label> : null}
                {choice && tariffs?.length ? <label className={LABEL} key={"tariff:" + offerChoiceIndex}>Тариф
                  <select className={SELECT} required name="tariff" defaultValue="">
                    <option value="">Выберите тариф</option>
                    {tariffs.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label> : null}
                {needsResourcePicker ? <label className={LABEL} key={"unit:" + offerChoiceIndex}>Ресурс
                  <select className={SELECT} required name="unit" defaultValue="">
                    <option value="">Выберите ресурс</option>
                    {unitIds.map((id, index) => <option key={id} value={id}>{details?.units[id] ?? `Ресурс ${index + 1}`}</option>)}
                  </select>
                </label> : null}
              </>
            ) : null}
            {type === "PLACE" && publicationId ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <label className={LABEL}>Дата<Input type="date" name="date" className={FIELD} required={reservePlaceResource}
                    value={placeDate} onChange={(event) => setPlaceDate(event.target.value)} /></label>
                  <label className={LABEL}>Время<Input type="time" name="time" className={FIELD} required={reservePlaceResource}
                    value={placeTime} onChange={(event) => setPlaceTime(event.target.value)} /></label>
                </div>
                {bookingStatus === "CONFIRMED" ? (
                  <label className="flex min-h-14 items-center gap-3 rounded-2xl bg-white px-4 py-3 text-[16px] text-[#141210]">
                    <input type="checkbox" className="h-5 w-5 shrink-0 accent-[#0369A1]"
                      checked={reservePlaceResource} onChange={(event) => setReservePlaceResource(event.target.checked)} />
                    Занять время исполнителя или зала
                  </label>
                ) : null}
                {!reservePlaceResource ? (
                  <p className="text-[13px] text-[#6F675F]">Без этого запись появится в списке и календаре, но время останется свободным для других.</p>
                ) : placeResourceError ? <p role="alert" className="text-sm text-destructive">{placeResourceError}</p>
                : !placeUnits ? <p role="status">Загружаем ресурсы…</p>
                : placeUnits.length === 0 ? (
                  <p role="alert" className="text-[13px] text-[#6F675F]">У этого места нет ресурсов. Создайте исполнителя или зал в разделе «Ресурсы и расписание».</p>
                ) : (
                  <>
                    <label className={LABEL}>Исполнитель или зал
                      <select className={SELECT} required value={selectedPlaceUnit?.id ?? ""} onChange={(event) => setPlaceResourceId(event.target.value)}>
                        <option value="">Выберите ресурс</option>
                        {placeUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                      </select>
                    </label>
                    {selectedPlaceUnit ? <label className={LABEL}>Продолжительность
                      <select className={SELECT} required value={selectedDuration} onChange={(event) => setPlaceDuration(Number(event.target.value))}>
                        {durations.map((minutes) => <option key={minutes} value={minutes}>{durationLabel(minutes)}</option>)}
                      </select>
                    </label> : null}
                    {selectedPlaceUnit && placeReservation ? (
                      <p className="text-[13px] text-[#6F675F]">
                        {placeResourceReady
                          ? `Займём с ${dateTimeLabel(placeReservation.blockStart, selectedPlaceUnit.timezone)} до ${dateTimeLabel(placeReservation.blockEnd, selectedPlaceUnit.timezone)}, вместе с подготовкой и уборкой.`
                          : "Это время уже прошло. Выберите другое."}
                      </p>
                    ) : null}
                  </>
                )}
              </>
            ) : null}
            {type === "OFFER" && publicationId && !scheduledOffer ? (
              <div className="grid grid-cols-2 gap-2">
                <label className={LABEL}>Дата<Input type="date" name="date" className={FIELD} /></label>
                <label className={LABEL}>Время<Input type="time" name="time" className={FIELD} /></label>
              </div>
            ) : null}
          <Input name="name" aria-label="Имя клиента" placeholder="Имя клиента" required minLength={2} maxLength={120} className={FIELD} />
          <PhoneInputByMask valueE164={phone} onChangeE164={setPhone} aria-label="Телефон" className={FIELD} />
          {([["Взрослые", adults, setAdults], ["Дети", children, setChildren]] as const).map(([label, value, set]) => (
            <div key={label} className="flex h-14 items-center justify-between rounded-2xl bg-white pl-4 pr-2 text-[16px] text-[#141210]">
              {label}
              <RsStepper soft label={label} value={value} onChange={set} min={0} max={100} />
            </div>
          ))}
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-[#0369A1]">
              Email и комментарий
            </summary>
            <div className="grid gap-3 pt-1">
              <Input name="email" type="email" aria-label="Email" placeholder="Email" maxLength={254} className={FIELD} />
              <Textarea name="comment" aria-label="Комментарий" placeholder="Комментарий" maxLength={500} className={cn(FIELD, "h-24 py-3")} />
            </div>
          </details>
          <ToneChips label="Статус записи" options={STATUSES} value={bookingStatus} onChange={(next) => {
            setBookingStatus(next);
            // Время ресурса занимает только подтверждённая запись.
            if (next !== "CONFIRMED") setReservePlaceResource(false);
          }} />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        </fieldset>
      </form>
    </ResponsiveOverlay>
  );
}
