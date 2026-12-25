"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatAdminDateTime } from "@/lib/admin/formatRu";

export type AdminProPlan = { id: string; label: string; price: string };
export type AdminOpenInvoice = { id: string; number: string; planId: string; amount: string; label: string };
export type AdminProTerm = { trial: boolean; until: string } | null;

const ERRORS: Record<string, string> = {
  NOT_FOUND: "Бизнес не найден или отключён.",
  INVALID_REQUEST: "Проверьте заполнение полей.",
  FUTURE_DOCUMENT: "Дата платёжного документа ещё не наступила.",
  PLAN_UNAVAILABLE: "Тариф PRO недоступен. Проверьте раздел «Тарифы».",
  AMOUNT_MISMATCH: "Сумма не совпадает с ценой в счёте или тарифе. PRO не включён.",
  ACCOUNT_UNAVAILABLE: "Финансовый счёт бизнеса закрыт.",
  INVOICE_UNAVAILABLE: "Счёт уже оплачен или отменён. Обновите страницу.",
  CONFLICT: "Этот документ или запрос уже учтён с другими данными.",
};

type Confirmation = { path: "pro-payment" | "pro-grant"; body: object; lines: string[]; success: string };

export function AdminProControl({ businessId, term, plans, invoices }: {
  businessId: string; term: AdminProTerm; plans: AdminProPlan[]; invoices: AdminOpenInvoice[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"payment" | "grant" | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [invoiceId, setInvoiceId] = useState("");
  const [amount, setAmount] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentDate, setDocumentDate] = useState("");
  const [days, setDays] = useState("30");
  const [reason, setReason] = useState("");
  // A retry after a lost response must repeat the same request, not add more days.
  const grantRequest = useRef<{ id: string; key: string } | null>(null);
  const busy = pending || refreshing;
  const invoice = invoices.find(item => item.id === invoiceId);
  // The plan of an invoice may no longer be sold, its label and price come from the invoice.
  const plan = invoice ? { id: invoice.planId, label: invoice.label } : plans.find(item => item.id === planId);

  function open(next: typeof mode) {
    setInvoiceId(next === "payment" ? invoices[0]?.id ?? "" : "");
    setMode(next);
    setConfirmation(null);
    setError("");
  }

  function reviewPayment(event: FormEvent) {
    event.preventDefault();
    if (!plan) return;
    const normalized = amount.trim().replace(",", ".");
    const number = documentNumber.trim();
    setError("");
    setConfirmation({
      path: "pro-payment",
      body: { businessId, planId: plan.id, amount: normalized, documentNumber: number, documentDate, ...(invoice ? { invoiceId: invoice.id } : {}) },
      lines: [
        invoice ? `Счёт № ${invoice.number}`
          : invoices.length ? "Без счёта. Выставленные счета останутся неоплаченными, потом привязать этот платёж нельзя." : "Без счёта",
        `Тариф: ${plan.label}`, `Получено: ${normalized} BYN`,
        `Платёжный документ № ${number} от ${documentDate.split("-").reverse().join(".")}`,
        term ? `Новый период начнётся ${formatAdminDateTime(term.until)}, после окончания текущего.` : "PRO начнёт действовать сразу.",
      ],
      success: "Оплата подтверждена, PRO действует до",
    });
  }

  function reviewGrant(event: FormEvent) {
    event.preventDefault();
    const input = { businessId, days: Number(days), reason: reason.trim() };
    const key = JSON.stringify(input);
    if (grantRequest.current?.key !== key) grantRequest.current = { id: crypto.randomUUID(), key };
    setError("");
    setConfirmation({
      path: "pro-grant",
      body: { ...input, requestId: grantRequest.current.id },
      lines: [`Бесплатно: ${input.days} дн.`, `Основание: ${input.reason}`, "Оплата и рекламный баланс не меняются."],
      success: "Доступ выдан, PRO действует до",
    });
  }

  async function submit() {
    if (!confirmation || busy) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/billing/${confirmation.path}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(confirmation.body),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(ERRORS[result.error] ?? "Не удалось сохранить изменения.");
        return;
      }
      const until = formatAdminDateTime(result.paidUntil ?? result.until);
      toast.success(result.replay ? `Уже учтено ранее, период был до ${until}` : `${confirmation.success} ${until}`);
      grantRequest.current = null;
      setAmount("");
      setDocumentNumber("");
      setDocumentDate("");
      setReason("");
      open(null);
      startTransition(() => router.refresh());
    } catch {
      setError("Результат неизвестен. Повторите отправку с теми же данными: повтор не создаст второй период.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-4 rounded-lg border border-gray-200 bg-white p-6" aria-labelledby="admin-pro-title">
      <div>
        <h2 id="admin-pro-title" className="text-lg font-semibold">Тариф PRO</h2>
        <p className="mt-1 text-sm text-gray-600">
          {term ? `${term.trial ? "Бесплатный доступ" : "Оплаченный доступ"} до ${formatAdminDateTime(term.until)}` : "Сейчас действует FREE."}
        </p>
      </div>

      {plans.length === 0 && invoices.length === 0 ? (
        <p className="text-sm text-amber-800">Тарифы PRO не настроены в базе данных.</p>
      ) : mode === null ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy} onClick={() => open("payment")}>Подтвердить оплату</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => open("grant")}>
            {term ? "Продлить бесплатно" : "Выдать бесплатно"}
          </Button>
        </div>
      ) : confirmation ? (
        <div className="space-y-3 rounded-lg border p-4">
          <h3 className="font-semibold">Проверьте данные</h3>
          <ul className="space-y-1 break-words text-sm">{confirmation.lines.map(line => <li key={line}>{line}</li>)}</ul>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy} onClick={submit}>
              {pending ? "Сохраняем..." : confirmation.path === "pro-payment" ? "Подтвердить оплату" : "Выдать доступ"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setConfirmation(null); setError(""); }}>Изменить</Button>
          </div>
        </div>
      ) : mode === "payment" ? (
        <form onSubmit={reviewPayment} className="space-y-3 rounded-lg border p-4">
          {invoices.length > 0 && (
            <label className="block space-y-1 text-sm">
              <span>Счёт</span>
              <select className="block w-full max-w-md rounded-md border bg-white px-3 py-2" value={invoiceId} onChange={event => setInvoiceId(event.target.value)}>
                {invoices.map(item => <option key={item.id} value={item.id}>№ {item.number}, {item.label}, {item.amount} BYN</option>)}
                <option value="">Оплата без счёта</option>
              </select>
            </label>
          )}
          {!invoice && <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Оплаченный тариф</legend>
            {plans.map(item => (
              <label key={item.id} className="flex items-center gap-2 text-sm">
                <input type="radio" name="pro-plan" value={item.id} checked={item.id === planId} onChange={() => setPlanId(item.id)} />
                {item.label}, {item.price} BYN
              </label>
            ))}
          </fieldset>}
          <div className="grid gap-3 md:grid-cols-3">
            <label className="block space-y-1 text-sm">
              <span>Сумма по выписке, BYN</span>
              <Input inputMode="decimal" pattern="\d{1,7}([.,]\d{1,2})?" title="Например, 59 или 59,00" required value={amount} onChange={event => setAmount(event.target.value)} />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Номер платёжного документа</span>
              <Input maxLength={40} required value={documentNumber} onChange={event => setDocumentNumber(event.target.value)} />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Дата документа</span>
              <Input type="date" required value={documentDate} onChange={event => setDocumentDate(event.target.value)} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Проверить данные</Button>
            <Button type="button" variant="outline" onClick={() => open(null)}>Отмена</Button>
          </div>
        </form>
      ) : (
        <form onSubmit={reviewGrant} className="space-y-3 rounded-lg border p-4">
          <label className="block max-w-xs space-y-1 text-sm">
            <span>Срок, дней</span>
            <Input type="number" min={1} max={365} step={1} required value={days} onChange={event => setDays(event.target.value)} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Основание</span>
            <Textarea maxLength={500} required value={reason} onChange={event => setReason(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!reason.trim()}>Проверить данные</Button>
            <Button type="button" variant="outline" onClick={() => open(null)}>Отмена</Button>
          </div>
        </form>
      )}
    </section>
  );
}
