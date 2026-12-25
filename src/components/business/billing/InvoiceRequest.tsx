"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { SUBMIT } from "@/components/business/shared/modalFields";
import { BUSINESS_BILLING_REQUISITES_HREF } from "@/lib/business/navigation";
import { buildBusinessPath } from "@/lib/routing/surface";

type Offer = { code: string; price: string; period: string; description: string | null };

const LINK = "font-semibold text-[#0369A1]";

export function InvoiceRequest({ businessId, offers }: { businessId: string; offers?: Offer[] }) {
  const [thread, setThread] = useState("");
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const key = useRef<string | null>(null);
  const offer = offers?.[index];
  const pending = status === "sending";
  if (status === "sent") return <p role="status" className="text-[16px] text-[#141210]">Заявка отправлена. Счёт придёт в <Link className={LINK} href={buildBusinessPath("/support?thread=" + encodeURIComponent(thread))}>«Поддержку»</Link>. Деньги не списаны.</p>;
  if (offers && !offer) return <p className="text-[16px] text-[#141210]">Условия PRO подскажет <Link className={LINK} href={buildBusinessPath("/support")}>поддержка</Link>.</p>;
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
  return <div className="space-y-3">
    {offers && <fieldset disabled={pending} className="space-y-2">
      <legend className="sr-only">Срок PRO</legend>
      {offers.map((item, i) => <label key={item.code} className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 ring-[#0369A1] has-[:checked]:ring-2">
        <input type="radio" name="period" checked={index === i} onChange={() => { setIndex(i); key.current = null; setStatus("idle"); }} className="mt-1 h-4 w-4 accent-[#0369A1]" />
        <span className="min-w-0">
          <strong className="block text-[16px] text-[#141210]">{item.period} · {item.price.replace(".", ",")} BYN</strong>
          {item.description ? <span className="block text-[13px] text-[#6F675F]">{item.description}</span> : null}
          {item.code === "business_pro_yearly" && <span className="block text-[13px] font-medium text-[#1E7A46]">+50 BYN на продвижение после оплаты</span>}
        </span>
      </label>)}
    </fieldset>}
    <p className="text-[14px] text-[#6F675F]">{offers ? "Пришлём счёт по вашим" : "Поддержка уточнит сумму и пришлёт счёт по вашим"} <Link className={LINK} href={BUSINESS_BILLING_REQUISITES_HREF}>реквизитам</Link>.{offers ? " PRO включится после оплаты." : ""}</p>
    <button type="button" disabled={pending} onClick={send} className={SUBMIT}>{pending ? "Отправляем…" : offers ? "Получить счёт" : "Запросить счёт"}</button>
    {status === "failed" && <p role="alert" className="text-[14px] text-[#9B1C31]">Отправку не удалось подтвердить. Проверьте обращения в поддержке и повторите.</p>}
  </div>;
}
