"use client";

import { addDaysLocal, getLocalDateKey } from "@/lib/date/localDateKey";
import { DayTiles, LABEL, PILL, PRIMARY, choice } from "@/components/activity/sheetUi";
import { BookingWindow, CommentField, ContactFields, FIELD, FIELD_ERROR, NOTE, PHONE_ERROR, isBookingPhone } from "@/components/request/bookingForm";
import { RequestSent } from "@/components/request/RequestSent";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import type { ClassCard } from "@/lib/offers/classCard";
import { pluralRu } from "@/lib/offers/classDisplay";
import { classSlotKey } from "@/lib/offers/classSlotLabel";
import type { ClassSlot } from "@/lib/offers/classUpcoming";
import { ClassTariffChoice } from "./ClassTariffChoice";

type Child = { id: string; name: string | null; age: number | null };
type Prefill = {
  authenticated: boolean;
  user: { displayName: string | null; email: string | null; phone: string | null } | null;
  children: Child[];
};
const OTHER_CHILD = "other";
/** На сколько дней вперёд можно выбрать, когда расписания нет. */
const DAYS_AHEAD = 90;

/** Окно записи на занятие по заявке: день и сеанс, группа, тариф, ребёнок и контакты. */
export function ClassRequestOverlay({ open, onOpenChange, card, groupId: initialGroupId, slot = null }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  card: ClassCard;
  /** Группа, из панели которой открыли окно. */
  groupId: string | null;
  /** День, выбранный на странице. */
  slot?: ClassSlot | null;
}) {
  return (
    <BookingWindow open={open} onOpenChange={onOpenChange} title="Запись на занятие" heading="Когда идём?"
      ticket={{ title: card.title, imageUrl: card.imageUrl, venue: card.place?.name ?? null, address: card.place?.address ?? null }}>
      {open ? <RequestForm key={initialGroupId ?? ""} card={card} initialGroupId={initialGroupId} initialSlot={slot} onClose={() => onOpenChange(false)} /> : null}
    </BookingWindow>
  );
}

function RequestForm({ card, initialGroupId, initialSlot, onClose }: {
  card: ClassCard; initialGroupId: string | null; initialSlot: ClassSlot | null; onClose: () => void;
}) {
  const [groupId, setGroupId] = useState(initialGroupId ?? (card.groups.length === 1 ? card.groups[0].id : null));
  const group = card.groups.find((item) => item.id === groupId) ?? null;
  const onlyTariff = (id: string | null) => {
    const tariffs = card.groups.find((item) => item.id === id)?.tariffs ?? [];
    return tariffs.length === 1 ? tariffs[0].id : "";
  };
  const [tariffId, setTariffId] = useState(() => onlyTariff(groupId));
  const [pickedSlot, setPickedSlot] = useState(initialSlot);
  const slots = group?.upcoming ?? [];
  // Без явного выбора — ближайший день выбранной группы.
  const slot = slots.find((item) => pickedSlot && classSlotKey(item) === classSlotKey(pickedSlot)) ?? slots[0] ?? null;
  // Без расписания родитель называет удобный день сам.
  const today = getLocalDateKey();
  const anyDays = Array.from({ length: DAYS_AHEAD }, (_, index) => addDaysLocal(today, index));
  const [day, setDay] = useState<string | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [authenticated, setAuthenticated] = useState(false);
  const [childId, setChildId] = useState("");
  const [childName, setChildName] = useState("");
  const [childAge, setChildAge] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestNumber, setRequestNumber] = useState<number | null>(null);
  // Один ключ на одинаковую отправку: повтор после обрыва сети не создаёт вторую заявку.
  const intent = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/public/bookings/camp-shift/prefill", { signal: controller.signal, credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as Prefill;
        if (controller.signal.aborted) return;
        setAuthenticated(data.authenticated);
        setChildren(data.children);
        if (data.children.length === 1) setChildId(data.children[0].id);
        setName((previous) => previous || data.user?.displayName || "");
        setPhone((previous) => previous || data.user?.phone || "");
        setEmail(data.user?.email ?? null);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const adultOnly = group?.adultOnly ?? false;
  const manualChild = !adultOnly && (children.length === 0 || childId === OTHER_CHILD);
  const age = /^\d{1,2}$/.test(childAge) && Number(childAge) <= 18 ? Number(childAge) : null;
  const childReady = adultOnly || (manualChild ? age !== null : childId !== "");
  const needsGroup = card.groups.length > 0 && !group;
  const hint = needsGroup ? "Выберите группу"
    : group && group.tariffs.length > 0 && !tariffId ? "Выберите тариф"
      : card.hasPublishedSchedule && !slot ? "Нет доступных сеансов"
        : !slot && !day ? "Выберите день"
      : !childReady ? (manualChild ? "Укажите возраст ребёнка" : "Выберите ребёнка")
        : !isBookingPhone(phone) ? PHONE_ERROR
          : null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (hint || submitting) return;
    setSubmitting(true);
    setError(null);
    const payload = {
      ...(group?.id ? { classGroupId: group.id } : {}),
      ...(tariffId ? { classTariffId: tariffId } : {}),
      ...(slot ? { requestedDate: slot.date, requestedTime: slot.time } : { requestedDate: day! }),
      ...(adultOnly ? {} : manualChild
        ? { childAge: age!, ...(childName.trim() ? { childName: childName.trim() } : {}) }
        : { childId }),
      customerName: name.trim(),
      customerPhone: phone.trim(),
      ...(email ? { customerEmail: email } : {}),
      ...(comment.trim() ? { customerComment: comment.trim() } : {}),
    };
    const signature = JSON.stringify(payload);
    if (intent.current?.signature !== signature) intent.current = { signature, key: crypto.randomUUID() };
    try {
      const response = await fetch(`/api/public/offers/${encodeURIComponent(card.id)}/class-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, idempotencyKey: intent.current.key }),
      });
      const result = await response.json().catch(() => null) as { requestNumber?: number; error?: string } | null;
      if (!response.ok || typeof result?.requestNumber !== "number") throw new Error(result?.error || "Не удалось отправить заявку");
      setRequestNumber(result.requestNumber);
    } catch (reason) {
      setError(reason instanceof Error && reason.name !== "TypeError" ? reason.message : "Нет связи. Попробуйте ещё раз");
    } finally {
      setSubmitting(false);
    }
  }

  if (requestNumber !== null) {
    return <RequestSent requestNumber={requestNumber} authenticated={authenticated} onClose={onClose} />;
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3">
      {card.groups.length > 1 ? (
        <div className="space-y-2">
          <label htmlFor="class-request-group" className={"block " + LABEL}>Группа</label>
          <select id="class-request-group" required value={groupId ?? ""} className={FIELD}
            onChange={(event) => { const id = event.target.value || null; setGroupId(id); setTariffId(onlyTariff(id)); }}>
            <option value="">Выберите группу</option>
            {card.groups.map((item) => (
              <option key={item.id} value={item.id}>{[item.title, item.schedule].filter(Boolean).join(" · ")}</option>
            ))}
          </select>
        </div>
      ) : group ? (
        <p className="text-[16px]"><span className="font-semibold">{group.title}</span>
          {group.schedule ? <span className="block text-muted-foreground">{group.schedule}</span> : null}</p>
      ) : null}
      {slot ? (
        <div>
          <DayTiles options={[...new Set(slots.map((item) => item.date))]} value={slot.date}
            onPick={(iso) => setPickedSlot(slots.find((item) => item.date === iso) ?? null)} />
          <h3 className={LABEL}>Сеанс</h3>
          <div role="group" aria-label="Сеанс" className="flex flex-wrap gap-2.5">
            {slots.filter((item) => item.date === slot.date).map((item) => (
              <button key={classSlotKey(item)} type="button" aria-pressed={item.time === slot.time} onClick={() => setPickedSlot(item)}
                className={cn(PILL, choice(item.time === slot.time))}>{item.time}</button>
            ))}
          </div>
        </div>
      ) : card.hasPublishedSchedule ? <p className={NOTE}>Нет доступных сеансов.</p>
        : <DayTiles options={anyDays} value={day} onPick={setDay} />}
      {group ? <ClassTariffChoice key={group.id} tariffs={group.tariffs} value={tariffId} onChange={setTariffId} /> : null}
      {!adultOnly && children.length > 0 ? (
        <fieldset className="space-y-2">
          <legend className={LABEL}>Кто идёт?</legend>
          <div className="flex flex-wrap gap-2">
            {[...children.map((child) => ({ id: child.id, label: [child.name || "Ребёнок", child.age !== null ? pluralRu(child.age, "год", "года", "лет") : ""].filter(Boolean).join(" · ") })),
              { id: OTHER_CHILD, label: "Другой ребёнок" }].map((option) => (
              <button key={option.id} type="button" aria-pressed={childId === option.id} onClick={() => setChildId(option.id)}
                className={cn(PILL, choice(childId === option.id))}>{option.label}</button>
            ))}
          </div>
        </fieldset>
      ) : null}
      {manualChild ? (
        <div className="grid grid-cols-[92px_1fr] gap-2">
          <input inputMode="numeric" required maxLength={2} placeholder="Возраст" aria-label="Возраст ребёнка" className={FIELD}
            value={childAge} onChange={(event) => setChildAge(event.target.value.replace(/\D/g, ""))} />
          <input maxLength={80} placeholder="Имя ребёнка" aria-label="Имя ребёнка" className={FIELD} value={childName} onChange={(event) => setChildName(event.target.value)} />
        </div>
      ) : null}
      <div className="space-y-2">
        <ContactFields phone={phone} onPhone={setPhone}
          name={{ required: true, maxLength: 150, value: name, onChange: (event) => setName(event.target.value) }} />
        <CommentField placeholder="Вопросы организатору" maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
      </div>
      {error ? <p role="alert" className={FIELD_ERROR}>{error}</p> : null}
      <button type="submit" className={PRIMARY} disabled={submitting || hint !== null}>{submitting ? "Отправляем…" : hint ?? "Отправить заявку"}</button>
      <p className={NOTE}>Организатор увидит ваше имя, телефон{adultOnly ? "" : ", имя и возраст ребёнка"}. Это ещё не подтверждённая запись.</p>
    </form>
  );
}
