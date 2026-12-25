"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { Textarea } from "@/components/ui/textarea";
import type { ClassCard } from "@/lib/offers/classCard";
import { pluralRu } from "@/lib/offers/classDisplay";
import { ClassTariffChoice } from "./ClassTariffChoice";

type Child = { id: string; name: string | null; age: number | null };
type Prefill = {
  authenticated: boolean;
  user: { displayName: string | null; email: string | null; phone: string | null } | null;
  children: Child[];
};
const OTHER_CHILD = "other";

/** Окно записи для занятий «по заявке»: группа, тариф и ребёнок, без выбора времени. */
export function ClassRequestOverlay({ open, onOpenChange, card, groupId: initialGroupId }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  card: ClassCard;
  /** Группа, из панели которой открыли окно. */
  groupId: string | null;
}) {
  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange} a11yTitle="Запись на занятие" variant="framed"
      title="Запись на занятие" subtitle={card.title} heightMode="tall" dialogContentClassName="!max-w-[576px]">
      {open ? <RequestForm key={initialGroupId ?? ""} card={card} initialGroupId={initialGroupId} onClose={() => onOpenChange(false)} /> : null}
    </ResponsiveOverlay>
  );
}

function RequestForm({ card, initialGroupId, onClose }: { card: ClassCard; initialGroupId: string | null; onClose: () => void }) {
  const [groupId, setGroupId] = useState(initialGroupId ?? (card.groups.length === 1 ? card.groups[0].id : null));
  const group = card.groups.find((item) => item.id === groupId) ?? null;
  const onlyTariff = (id: string | null) => {
    const tariffs = card.groups.find((item) => item.id === id)?.tariffs ?? [];
    return tariffs.length === 1 ? tariffs[0].id : "";
  };
  const [tariffId, setTariffId] = useState(() => onlyTariff(groupId));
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
  const hint = !group ? "Выберите группу"
    : group.tariffs.length > 0 && !tariffId ? "Выберите тариф"
      : !childReady ? (manualChild ? "Укажите возраст ребёнка" : "Выберите ребёнка")
        : null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (hint || submitting || !group) return;
    setSubmitting(true);
    setError(null);
    const payload = {
      ...(group.id ? { classGroupId: group.id } : {}),
      ...(tariffId ? { classTariffId: tariffId } : {}),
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
    return (
      <div role="status" className="space-y-3 p-5">
        <h3 className="text-lg font-semibold">Заявка отправлена</h3>
        <p>Организатор свяжется с вами и подтвердит запись.</p>
        <p className="text-sm text-muted-foreground">Заявка № {requestNumber}</p>
        {authenticated ? (
          <Button asChild variant="outline" className="w-full"><Link href="/me/bookings">Мои записи</Link></Button>
        ) : (
          <p className="text-sm text-muted-foreground">Вы не вошли в аккаунт, поэтому сохраните номер заявки.</p>
        )}
        <Button className="w-full" onClick={onClose}>Готово</Button>
      </div>
    );
  }

  const selectClass = "w-full rounded-xl border bg-background p-3 text-sm";
  return (
    <form onSubmit={(event) => void submit(event)} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
      {card.groups.length > 1 ? (
        <div className="space-y-2">
          <label htmlFor="class-request-group" className="text-sm font-medium">Группа</label>
          <select id="class-request-group" required value={groupId ?? ""} className={selectClass}
            onChange={(event) => { const id = event.target.value || null; setGroupId(id); setTariffId(onlyTariff(id)); }}>
            <option value="">Выберите группу</option>
            {card.groups.map((item) => (
              <option key={item.id} value={item.id}>{[item.title, item.schedule].filter(Boolean).join(" · ")}</option>
            ))}
          </select>
        </div>
      ) : group ? (
        <p className="text-sm"><span className="font-medium">{group.title}</span>
          {group.schedule ? <span className="block text-muted-foreground">{group.schedule}</span> : null}</p>
      ) : null}
      {group ? <ClassTariffChoice key={group.id} tariffs={group.tariffs} value={tariffId} onChange={setTariffId} /> : null}
      {!adultOnly && children.length > 0 ? (
        <div className="space-y-2">
          <label htmlFor="class-request-child" className="text-sm font-medium">Для кого занятие</label>
          <select id="class-request-child" required value={childId} className={selectClass} onChange={(event) => setChildId(event.target.value)}>
            <option value="">Выберите ребёнка</option>
            {children.map((child) => (
              <option key={child.id} value={child.id}>
                {[child.name || "Ребёнок", child.age !== null ? pluralRu(child.age, "год", "года", "лет") : ""].filter(Boolean).join(" · ")}
              </option>
            ))}
            <option value={OTHER_CHILD}>Другой ребёнок</option>
          </select>
        </div>
      ) : null}
      {manualChild ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="class-request-age" className="text-sm font-medium">Возраст ребёнка, лет</label>
            <Input id="class-request-age" inputMode="numeric" required maxLength={2} value={childAge} onChange={(event) => setChildAge(event.target.value.replace(/\D/g, ""))} />
          </div>
          <div className="space-y-2">
            <label htmlFor="class-request-child-name" className="text-sm font-medium">Имя ребёнка (необязательно)</label>
            <Input id="class-request-child-name" maxLength={80} value={childName} onChange={(event) => setChildName(event.target.value)} />
          </div>
        </div>
      ) : null}
      <div className="space-y-2">
        <label htmlFor="class-request-name" className="text-sm font-medium">Ваше имя</label>
        <Input id="class-request-name" autoComplete="name" required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} />
        <label htmlFor="class-request-phone" className="text-sm font-medium">Телефон</label>
        <Input id="class-request-phone" type="tel" autoComplete="tel" required minLength={7} maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} />
        <label htmlFor="class-request-comment" className="text-sm font-medium">Комментарий (необязательно)</label>
        <Textarea id="class-request-comment" rows={3} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" className="w-full" disabled={submitting || hint !== null}>{submitting ? "Отправляем…" : "Отправить заявку"}</Button>
      {hint ? <p className="text-center text-xs text-muted-foreground">{hint}</p> : null}
      <p className="text-xs text-muted-foreground">Организатор увидит ваше имя, телефон{adultOnly ? "" : ", имя и возраст ребёнка"}. Заявка ещё не означает подтверждённую запись.</p>
    </form>
  );
}
