"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AdminProControl, type AdminProPlan, type AdminProTerm } from "@/components/admin/business/AdminProControl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminPath } from "@/lib/routing/surface";

type Props = {
  id: string;
  businessId: string;
  /** Null for an invoice issued before it kept its own details: it can only be closed. */
  amount: string | null;
  closed: boolean;
  /** Set for a PRO invoice; otherwise the invoice tops up the advertising balance. */
  pro: { term: AdminProTerm; plan: AdminProPlan } | null;
};

/** Records the money of one invoice through the existing billing operations, then closes it. */
export function InvoicePayment({ id, businessId, amount, closed, pro }: Props) {
  const router = useRouter();
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentDate, setDocumentDate] = useState("");
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState(false);

  async function close() {
    const response = await fetch(`/api/support/threads/${id}/status`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "CLOSED" }),
    }).catch(() => null);
    if (!response?.ok) {
      toast.error("Счёт не закрылся. Нажмите «Закрыть счёт» ещё раз.");
      return;
    }
    leave();
  }

  function leave() {
    router.push(adminPath("/billing/invoices"));
    router.refresh();
  }

  async function topUp() {
    setPending(true);
    try {
      // The key is the invoice itself, so one invoice can never be credited twice.
      const response = await fetch("/api/admin/billing/credit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId, amount: Number(amount), currency: "BYN", idempotencyKey: `invoice-${id}`,
          reason: `Оплата счёта, платёж № ${documentNumber.trim()} от ${documentDate.split("-").reverse().join(".")}`,
        }),
      });
      if (!response.ok) {
        toast.error("Не удалось зачислить деньги. Баланс не изменён или уже был пополнен по этому счёту.");
        return;
      }
      toast.success("Деньги зачислены на баланс");
      await close();
    } catch {
      toast.error("Результат неизвестен. Повторите: повтор не зачислит деньги дважды.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setReview(true);
  }

  if (closed) return <p className="rounded-2xl bg-[#F6F1E9] p-4 text-sm font-semibold text-[#141210]">Счёт закрыт.</p>;

  return (
    <div className="space-y-3">
      {amount === null ? (
        <p className="rounded-2xl bg-[#F6F1E9] p-4 text-sm text-[#141210]">
          В этом счёте не сохранились реквизиты получателя и тариф. Закройте его и попросите бизнес получить новый.
        </p>
      ) : pro ? (
        <AdminProControl businessId={businessId} term={pro.term} plans={[pro.plan]} invoiceId={id} onPaid={leave} />
      ) : (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[#ECE6DD] bg-white p-4">
          <h2 className="t-section t-card text-[#141210]">Зачислить {amount} BYN на баланс</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span>Номер платёжного документа</span>
              <Input maxLength={40} required value={documentNumber} onChange={(event) => { setDocumentNumber(event.target.value); setReview(false); }} />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Дата документа</span>
              <Input type="date" required value={documentDate} onChange={(event) => { setDocumentDate(event.target.value); setReview(false); }} />
            </label>
          </div>
          {review ? (
            <Button key="confirm" type="button" disabled={pending} onClick={topUp}>
              {pending ? "Зачисляем..." : `Подтвердить: ${amount} BYN пришли`}
            </Button>
          ) : (
            <Button key="review" type="submit">Оплата получена</Button>
          )}
        </form>
      )}
      <Button type="button" variant="ghost" disabled={pending} onClick={close}>Закрыть счёт без зачисления</Button>
    </div>
  );
}
