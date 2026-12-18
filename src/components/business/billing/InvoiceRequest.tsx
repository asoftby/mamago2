"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { BUSINESS_BILLING_REQUISITES_HREF } from "@/lib/business/navigation";
import { buildBusinessPath } from "@/lib/routing/surface";

type Offer = { code: string; price: string; period: string; description: string | null };

export function InvoiceRequest({ businessId, offers }: { businessId: string; offers?: Offer[] }) {
  const [thread, setThread] = useState("");
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const key = useRef<string | null>(null);
  const offer = offers?.[index];
  const pending = status === "sending";
  if (status === "sent") return <p role="status">Заявка отправлена. Ответ со счётом ожидайте в разделе <Link className="underline" href={buildBusinessPath("/support?thread=" + encodeURIComponent(thread))}>«Поддержка»</Link>. Деньги не списаны.</p>;
  if (offers && !offer) return <Link className="underline" href={buildBusinessPath("/support")}>Уточнить условия PRO в поддержке</Link>;
  async function send() {
    if (pending) return;
    setStatus("sending");
    try {
      key.current ??= crypto.randomUUID();
      const response = await fetch("/api/support/threads", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId, requestKey: key.current,
          invoice: offer ? { code: offer.code, price: offer.price } : { code: "advertising" },
        }),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!result.id) throw new Error();
      setThread(result.id);
      setStatus("sent");
    } catch { setStatus("failed"); }
  }
  return <section className="space-y-4 rounded-2xl border bg-white p-5">
    {offers && <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-3 text-lg font-semibold">Выберите срок PRO</legend>
      {offers.map((item, i) => <label key={item.code} className="cursor-pointer rounded-xl border p-4 has-[:checked]:border-stone-900">
        <input type="radio" name="period" checked={index === i} onChange={() => { setIndex(i); key.current = null; setStatus("idle"); }} />
        <strong className="ml-2">{item.period} · {item.price.replace(".", ",")} BYN</strong>
        <span className="block text-sm">{item.description}</span>
        {item.code === "business_pro_yearly" && <span className="block text-sm text-emerald-800">+50 BYN на продвижение после оплаты</span>}
      </label>)}
    </fieldset>}
    <p className="text-sm text-stone-600">Проверьте <Link className="underline" href={BUSINESS_BILLING_REQUISITES_HREF}>реквизиты</Link>. Поддержка {offers ? "подготовит счёт. Доступ активируем после подтверждения оплаты." : "уточнит сумму пополнения и подготовит счёт."}</p>
    <button type="button" disabled={pending} onClick={send} className="rounded-xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Отправляем…" : offers ? "Получить счёт" : "Запросить пополнение"}</button>
    {status === "failed" && <p role="alert">Отправку не удалось подтвердить. Проверьте обращения в поддержке или обновите страницу и уточните цену.</p>}
  </section>;
}
