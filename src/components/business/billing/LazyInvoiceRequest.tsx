"use client";

import { useCallback, useEffect, useState } from "react";
import { loadInvoiceContext } from "@/app/business/(protected)/billing/invoiceActions";
import { InvoiceRequest } from "./InvoiceRequest";

/** То же окно счёта, что в «Тариф и оплата», с загрузкой данных при открытии. */
export function LazyInvoiceRequest({ pro }: { pro?: boolean }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadInvoiceContext>>>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => loadInvoiceContext().then(
    (next) => { setData(next); setFailed(!next); },
    () => setFailed(true),
  ), []);
  useEffect(() => { void load(); }, [load]);

  const note = "py-6 text-center text-sm text-[#6F675F]";
  if (failed) return <p role="alert" className={note}>Не получилось загрузить. Закройте окно и попробуйте ещё раз.</p>;
  if (!data) return <p role="status" className={note}>Загружаем…</p>;
  if (!pro && data.suspended) return <p className={note}>Счёт приостановлен. Напишите в поддержку.</p>;
  const { businessId, offers, payer, invoicing, terms } = data;
  return <InvoiceRequest businessId={businessId} offers={pro ? offers : undefined} payer={payer} invoicing={invoicing} terms={terms} onStale={load} />;
}
