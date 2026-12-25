"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Buyer } from "@/lib/billing/documents";
import { BUSINESS_BILLING_DOCUMENTS_HREF, BUSINESS_BILLING_REQUISITES_HREF } from "@/lib/business/navigation";

const ERRORS: Record<string, string> = {
  REQUISITES_INCOMPLETE: "Заполните реквизиты плательщика.",
  TERMS_CHANGED: "Цена или условия изменились. Обновите страницу и проверьте их ещё раз.",
  TOO_MANY_OPEN: "У вас уже есть пять неоплаченных счетов. Оплатите один из них или напишите в поддержку.",
  TOO_MANY_REQUESTS: "Слишком много попыток. Повторите через минуту.",
};

type Offer = { code: string; price: string; period: string; description: string | null };
type Terms = { sellerVersionId: string; offerVersionId: string; buyer: Buyer | null; missing: string[] };

export function ProInvoiceForm({ offers, terms }: { offers: Offer[]; terms: Terms }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<{ id: string; number: string } | null>(null);
  // A retry after a lost response returns the same invoice.
  const requestKey = useRef<string | null>(null);
  const offer = offers[index];

  async function submit() {
    if (pending || !offer) return;
    setPending(true);
    setError("");
    try {
      requestKey.current ??= crypto.randomUUID();
      const response = await fetch("/api/business/billing/invoices", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestKey: requestKey.current, planCode: offer.code, price: offer.price,
          sellerVersionId: terms.sellerVersionId, offerVersionId: terms.offerVersionId, accepted: true,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(ERRORS[result.error] ?? "Не удалось выставить счёт. Попробуйте ещё раз.");
        return;
      }
      requestKey.current = null;
      setAccepted(false);
      setIssued(result);
      router.refresh();
    } catch {
      setError("Нет ответа сервера. Нажмите ещё раз, не обновляя страницу: второй счёт не появится.");
    } finally {
      setPending(false);
    }
  }

  if (issued) return (
    <section role="status" className="space-y-3 rounded-2xl border bg-white p-5">
      <h2 className="text-lg font-semibold">Счёт № {issued.number} готов</h2>
      <p className="text-sm">PRO включим, когда оплата поступит на расчётный счёт.</p>
      <div className="flex flex-wrap gap-4 text-sm">
        <a className="underline" target="_blank" rel="noreferrer" href={`/api/billing/documents/invoice/${issued.id}`}>Открыть счёт</a>
        <Link className="underline" href={BUSINESS_BILLING_DOCUMENTS_HREF}>Все документы</Link>
      </div>
    </section>
  );

  const { buyer } = terms;
  return (
    <section className="space-y-4 rounded-2xl border bg-white p-5">
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-3 text-lg font-semibold">Выберите срок PRO</legend>
        {offers.map((item, i) => (
          <label key={item.code} className="cursor-pointer rounded-xl border p-4 has-[:checked]:border-stone-900">
            <input type="radio" name="period" checked={index === i} onChange={() => { setIndex(i); requestKey.current = null; setError(""); }} />
            <strong className="ml-2">{item.period} · {item.price.replace(".", ",")} BYN</strong>
            <span className="block text-sm">{item.description}</span>
          </label>
        ))}
      </fieldset>
      {buyer ? (
        <div className="break-words text-sm">
          <p className="font-semibold">Плательщик</p>
          <p>{buyer.name}, УНП {buyer.unp}</p>
          <p>{buyer.address}</p>
          <Link className="underline" href={BUSINESS_BILLING_REQUISITES_HREF}>Изменить реквизиты</Link>
        </div>
      ) : (
        <p className="text-sm">Для счёта не хватает данных: {terms.missing.join(", ")}. <Link className="underline" href={BUSINESS_BILLING_REQUISITES_HREF}>Заполнить реквизиты</Link></p>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" disabled={pending || !buyer} checked={accepted} onChange={event => setAccepted(event.target.checked)} />
        <span>Реквизиты верны, принимаю условия <a className="underline" target="_blank" rel="noreferrer" href={`/api/billing/documents/offer/${terms.offerVersionId}`}>публичной оферты</a></span>
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="button" disabled={pending || !buyer || !accepted} onClick={submit} className="rounded-xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? "Готовим счёт…" : "Получить счёт"}
      </button>
    </section>
  );
}
