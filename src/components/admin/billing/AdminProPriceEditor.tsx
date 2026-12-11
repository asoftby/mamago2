"use client";

import { useState } from "react";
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
  const [price, setPrice] = useState(plan.price);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);
  const label = plan.code === "business_pro_yearly" ? "Годовой PRO" : "Ежемесячный PRO";

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || conflict) return;
    setPending(true);
    try {
      const response = await fetch("/api/admin/billing/pro-pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: plan.id, expectedPrice: plan.price, expectedUpdatedAt: plan.updatedAt, price: price.trim().replace(",", "."), reason }),
      });
      if (response.status === 409) {
        setConflict(true);
        toast.error("Цена уже изменена. Обновите данные перед сохранением.");
        return;
      }
      if (!response.ok) throw new Error("Не удалось сохранить цену. Проверьте сумму и основание.");
      const result = await response.json();
      setPrice(result.price);
      setReason("");
      toast.success(result.changed ? "Цена сохранена" : "Цена не изменилась");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">{label}{!plan.isActive && " (неактивен)"}</h3>
      <p className="text-sm text-gray-600">Текущая цена: {plan.price} BYN</p>
      <label className="block space-y-1 text-sm">
        <span>Новая цена, BYN</span>
        <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required disabled={pending || conflict} />
      </label>
      <label className="block space-y-1 text-sm">
        <span>Основание изменения</span>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required disabled={pending || conflict} />
      </label>
      {conflict ? (
        <Button type="button" onClick={() => router.refresh()}>Обновить данные</Button>
      ) : (
        <Button type="submit" disabled={pending || !reason.trim() || !price.trim()}>{pending ? "Сохраняем..." : "Сохранить цену"}</Button>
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
