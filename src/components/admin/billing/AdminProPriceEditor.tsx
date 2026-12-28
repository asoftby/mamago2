"use client";

import { proTerm } from "@/lib/billing/proTerms";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ProPricePlan = {
  id: string;
  code: string;
  price: string;
  updatedAt: string;
  isActive: boolean;
};

function PriceForm({ plan }: { plan: ProPricePlan }) {
  const router = useRouter();
  const [committed, setCommitted] = useState({ price: plan.price, updatedAt: plan.updatedAt });
  const [price, setPrice] = useState(plan.price);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = pending || refreshing;
  const [conflict, setConflict] = useState(false);
  const label = "PRO на " + (proTerm(plan.code)?.period.toLowerCase() ?? plan.code);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict) return;
    setPending(true);
    try {
      const response = await fetch("/api/admin/billing/pro-pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: plan.id, expectedPrice: committed.price, expectedUpdatedAt: committed.updatedAt, price: price.trim().replace(",", "."), reason }),
      });
      if (response.status === 409) {
        setConflict(true);
        toast.error("Цена уже изменена. Обновите данные перед сохранением.");
        return;
      }
      if (!response.ok) throw new Error("Не удалось сохранить цену. Проверьте сумму и основание.");
      const result = await response.json();
      // The response is the authoritative optimistic token, even before RSC refresh.
      setCommitted({ price: result.price, updatedAt: result.updatedAt });
      setPrice(result.price);
      setReason("");
      toast.success(result.changed ? "Цена сохранена" : "Цена не изменилась");
      // Keep submission disabled while a new prop version may remount this form.
      startTransition(() => router.refresh());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">{label}{!plan.isActive && " (неактивен)"}</h3>
      <p className="text-sm text-gray-600">Текущая цена: {committed.price} BYN</p>
      <label className="block space-y-1 text-sm">
        <span>Новая цена, BYN</span>
        <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required disabled={busy || conflict} />
      </label>
      <label className="block space-y-1 text-sm">
        <span>Основание изменения</span>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required disabled={busy || conflict} />
      </label>
      {conflict ? (
        <Button type="button" disabled={busy} onClick={() => startTransition(() => router.refresh())}>Обновить данные</Button>
      ) : (
        <Button type="submit" disabled={busy || !reason.trim() || !price.trim()}>{pending ? "Сохраняем..." : refreshing ? "Обновляем данные..." : "Сохранить цену"}</Button>
      )}
    </form>
  );
}

export function AdminProPriceEditor({ plans }: { plans: ProPricePlan[] }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6 space-y-4">
      <h2 className="text-lg font-semibold">Подписка mamaGo PRO</h2>
      <p className="text-sm text-gray-600">Цены для новых покупок и продлений. Оплаченные периоды не меняются.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {plans.map((plan) => <PriceForm key={plan.id + ":" + plan.updatedAt} plan={plan} />)}
      </div>
      {plans.length < 2 && <p className="text-sm text-amber-800">Не все планы PRO настроены в базе данных.</p>}
    </section>
  );
}
