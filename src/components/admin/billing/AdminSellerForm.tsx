"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Seller } from "@/lib/billing/seller";

const FIELDS: [keyof Seller, string, string?][] = [
  ["name", "Получатель"],
  ["unp", "УНП", "9 цифр"],
  ["address", "Юридический адрес"],
  ["email", "Email для вопросов по счетам"],
  ["bankAccount", "Расчётный счёт (IBAN)", "BY и ещё 26 знаков"],
  ["bankName", "Банк"],
  ["bankCode", "БИК", "8 или 11 знаков"],
];

export function AdminSellerForm({ initial, saved }: { initial: Seller; saved: boolean }) {
  const [form, setForm] = useState(initial);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">(saved ? "saved" : "idle");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setStatus("saving");
    setInvalid([]);
    const response = await fetch("/api/admin/billing/seller", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
    }).catch(() => null);
    if (!response?.ok) setInvalid((await response?.json().catch(() => null))?.fields ?? []);
    setStatus(response?.ok ? "saved" : "failed");
  }

  return (
    <form onSubmit={save} noValidate className="max-w-xl space-y-4">
      {FIELDS.map(([key, label, hint]) => (
        <label key={key} className="block space-y-1 text-sm font-medium">
          {label}
          <Input value={form[key]} placeholder={hint} aria-invalid={invalid.includes(key)}
            className={invalid.includes(key) ? "border-red-500" : undefined}
            onChange={event => { setForm({ ...form, [key]: event.target.value }); setStatus("idle"); }} />
          {invalid.includes(key) && <span className="block font-normal text-red-600">Проверьте поле{hint ? `: ${hint}` : ""}</span>}
        </label>
      ))}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={status === "saving"}>{status === "saving" ? "Сохраняем…" : "Сохранить реквизиты"}</Button>
        <span role="status" className="text-sm text-gray-600">
          {status === "saved" ? "Сохранено" : status === "failed" ? "Не сохранено" : ""}
        </span>
      </div>
    </form>
  );
}
