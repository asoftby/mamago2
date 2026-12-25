"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Seller } from "@/lib/billing/documents";

const ERRORS: Record<string, string> = {
  INVALID_REQUEST: "Проверьте заполнение полей.",
  NOT_FOUND: "Документ не найден или бизнес отключён.",
  CONFLICT: "Уже опубликована другая версия. Обновите страницу.",
  INVOICE_UNAVAILABLE: "Статус счёта изменился. Обновите страницу.",
  PERIOD_NOT_FINISHED: "Акт можно выпустить после окончания оплаченного периода.",
};

const SELLER_FIELDS = [
  ["name", "Название или ФИО с формой собственности"], ["unp", "УНП"], ["address", "Юридический адрес"],
  ["bankName", "Банк"], ["bankCode", "БИК"], ["bankAccount", "Расчётный счёт"],
  ["email", "Email"], ["phone", "Телефон"], ["taxNote", "Отметка об НДС для документов"],
] as const;

export type AdminInvoiceRow = {
  id: string; number: string; issued: string; businessId: string | null; businessName: string;
  service: string; amount: string; status: string; open: boolean; act: string | null; actReady: boolean;
};
type Props = {
  seller: Seller | null;
  offer: { id: string; number: number; published: string } | null;
  invoices: AdminInvoiceRow[];
};

function useDocumentAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  async function run(body: object, success: string) {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/billing/documents", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        setError(ERRORS[result.error] ?? "Не удалось сохранить изменения.");
        return false;
      }
      toast.success(success);
      startTransition(() => router.refresh());
      return true;
    } catch {
      setError("Нет ответа сервера. Обновите страницу и проверьте результат.");
      return false;
    } finally {
      setPending(false);
    }
  }
  return { run, error, busy: pending || refreshing };
}

const card = "space-y-4 rounded-lg border border-gray-200 bg-white p-6";
const Alert = ({ text }: { text: string }) => text ? <p role="alert" className="text-sm text-red-700">{text}</p> : null;

function SellerForm({ seller }: { seller: Seller | null }) {
  const { run, error, busy } = useDocumentAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(SELLER_FIELDS.map(([key]) => [key, String(data.get(key)).trim()]));
    void run({ action: "seller", seller: { ...values, paymentDays: Number(data.get("paymentDays")) } }, "Реквизиты сохранены. Они попадут в новые счета.");
  }
  return (
    <form onSubmit={submit} className={card} aria-labelledby="seller-title">
      <div>
        <h2 id="seller-title" className="text-lg font-semibold">Реквизиты продавца</h2>
        <p className="mt-1 text-sm text-gray-600">Новые данные действуют для новых счетов. Выданные счета и акты по ним не меняются.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {SELLER_FIELDS.map(([key, label]) => (
          <label key={key} className="block space-y-1 text-sm">
            <span>{label}</span>
            <Input name={key} required defaultValue={seller?.[key] ?? ""} type={key === "email" ? "email" : "text"}
              {...(key === "unp" ? { inputMode: "numeric" as const, pattern: "\\d{9}", title: "9 цифр" } : {})} />
          </label>
        ))}
        <label className="block space-y-1 text-sm">
          <span>Срок оплаты счёта, дней</span>
          <Input name="paymentDays" type="number" min={1} max={60} required defaultValue={seller?.paymentDays ?? 5} />
        </label>
      </div>
      <Alert text={error} />
      <Button type="submit" disabled={busy}>Сохранить реквизиты</Button>
    </form>
  );
}

function OfferForm({ offer }: { offer: Props["offer"] }) {
  const { run, error, busy } = useDocumentAction();
  const [text, setText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run({ action: "offer", text, expectedNumber: offer?.number ?? 0 }, "Новая версия оферты опубликована.")) {
      setText("");
      setConfirmed(false);
    }
  }
  return (
    <form onSubmit={submit} className={card} aria-labelledby="offer-title">
      <div>
        <h2 id="offer-title" className="text-lg font-semibold">Публичная оферта</h2>
        <p className="mt-1 text-sm text-gray-600">
          {offer ? <>Действует версия {offer.number} от {offer.published}. <a className="underline" target="_blank" rel="noreferrer" href={`/api/billing/documents/offer/${offer.id}`}>Открыть</a></> : "Оферта ещё не опубликована, бизнес не может получить счёт."}
        </p>
      </div>
      <label className="block space-y-1 text-sm">
        <span>Текст новой версии</span>
        <Textarea required minLength={100} maxLength={100000} rows={8} value={text} onChange={event => setText(event.target.value)} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
        Текст утверждён. После публикации эту версию нельзя изменить или удалить.
      </label>
      <Alert text={error} />
      <Button type="submit" disabled={busy || !confirmed || text.trim().length < 100}>Опубликовать версию {(offer?.number ?? 0) + 1}</Button>
    </form>
  );
}

function InvoiceRow({ invoice }: { invoice: AdminInvoiceRow }) {
  const { run, error, busy } = useDocumentAction();
  const [reason, setReason] = useState<string | null>(null);
  return (
    <li className="space-y-2 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a className="font-semibold underline" target="_blank" rel="noreferrer" href={`/api/billing/documents/invoice/${invoice.id}`}>{invoice.number} от {invoice.issued}</a>
        <span>{invoice.status}</span>
      </div>
      <p className="break-words">
        {invoice.businessId ? <Link className="underline" href={`/admin/b2b/partners/${invoice.businessId}`}>{invoice.businessName}</Link> : invoice.businessName}
        {" · "}{invoice.service} · {invoice.amount}
      </p>
      <div className="flex flex-wrap gap-2">
        {invoice.act && <a className="underline" target="_blank" rel="noreferrer" href={`/api/billing/documents/act/${invoice.id}`}>Акт {invoice.act}</a>}
        {invoice.actReady && <Button type="button" size="sm" disabled={busy} onClick={() => run({ action: "act", invoiceId: invoice.id }, "Акт выпущен.")}>Выпустить акт</Button>}
        {invoice.open && reason === null && <Button type="button" size="sm" variant="outline" onClick={() => setReason("")}>Отменить счёт</Button>}
      </div>
      {invoice.open && reason !== null && (
        <form className="space-y-2" onSubmit={async event => {
          event.preventDefault();
          if (await run({ action: "cancel", invoiceId: invoice.id, reason: reason.trim() }, "Счёт отменён.")) setReason(null);
        }}>
          <label className="block space-y-1"><span>Причина отмены</span>
            <Input required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy || !reason.trim()}>Подтвердить отмену</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setReason(null)}>Не отменять</Button>
          </div>
        </form>
      )}
      <Alert text={error} />
    </li>
  );
}

export function AdminBillingDocuments({ seller, offer, invoices }: Props) {
  return (
    <div className="space-y-6">
      <section className={card} aria-labelledby="invoices-title">
        <div>
          <h2 id="invoices-title" className="text-lg font-semibold">Счета и акты</h2>
          <p className="mt-1 text-sm text-gray-600">Последние 50. Оплату подтверждают в карточке бизнеса.</p>
        </div>
        {invoices.length === 0 ? <p className="text-sm">Счетов пока нет.</p> : (
          <ul className="space-y-3">{invoices.map(invoice => <InvoiceRow key={invoice.id} invoice={invoice} />)}</ul>
        )}
      </section>
      <SellerForm seller={seller} />
      <OfferForm offer={offer} />
    </div>
  );
}
