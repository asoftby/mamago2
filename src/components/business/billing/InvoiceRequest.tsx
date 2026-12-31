"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BelarusianRubleIcon, renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { CheckIcon } from "@/components/icons/solar";
import { OfferReader, type CabinetOffer } from "./OfferReader";
import { FIELD, LABEL, SUBMIT } from "@/components/business/shared/modalFields";
import { PRO_TERMS } from "@/lib/billing/proTerms";
import { formatPrice } from "@/lib/formatters/format-price";
import { BUSINESS_BILLING_REQUISITES_HREF } from "@/lib/business/navigation";
import { buildBusinessPath } from "@/lib/routing/surface";
import { cn } from "@/lib/utils";

type Offer = { code: string; price: string; period: string };
export type InvoicePayer = { name: string; organization: boolean } | null;

const LINK = "font-semibold text-[#0369A1]";
const CHOICE = "cursor-pointer rounded-2xl bg-white ring-[#0369A1] has-[:checked]:ring-2 has-[:focus-visible]:ring-2";
const PRESETS = [20, 50, 100];
const MIN_TOP_UP = 5;
/** Only what the paid plan really lifts from the free one. */
const PRO_BENEFITS = ["Предложения без ограничений", "Онлайн-запись на все события"];

const money = (value: number | string) => renderCurrencyText(formatPrice(value, { hideZero: true }), { iconSize: "digit" });

/** One invoice request for both purchases: PRO (with offers) and an advertising top-up. */
export function InvoiceRequest({ businessId, offers, payer, invoicing, terms, onStale }: { businessId: string; offers?: Offer[]; payer: InvoicePayer; invoicing: boolean; terms: CabinetOffer | null; onStale?: () => void }) {
  const pro = Boolean(offers);
  const yearly = offers?.find(item => item.code === "business_pro_yearly");
  const quarter = offers?.find(item => item.code === "business_pro_quarter");
  const giftMonths = quarter && yearly ? Math.floor(12 - Number(yearly.price) / (Number(quarter.price) / 3)) : 0;
  const bonus = PRO_TERMS.business_pro_yearly.adBonus;
  const [code, setCode] = useState((yearly ?? quarter)?.code);
  const [amount, setAmount] = useState("50");
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "sending" | "failed">("idle");
  const key = useRef<string | null>(null);
  const [accepted, setAccepted] = useState(terms?.accepted ? terms.offer : null);
  const [reading, setReading] = useState(false);
  const mustAccept = Boolean(terms) && accepted !== terms?.offer;

  const offer = offers?.find(item => item.code === code);
  const sum = Number(amount.replace(",", "."));
  const valid = offer ? true : /^\d{1,5}([.,]\d{1,2})?$/.test(amount) && sum >= MIN_TOP_UP;
  const pending = status === "sending";
  const choose = (apply: () => void) => { apply(); key.current = null; setStatus("idle"); };

  if (pro && !offer) return <p className="text-base text-[#141210]">Условия PRO подскажет <Link className={LINK} href={buildBusinessPath("/support")}>поддержка</Link>.</p>;

  async function send() {
    if (pending || !valid) return;
    setStatus("sending");
    try {
      key.current ??= crypto.randomUUID();
      const response = await fetch("/api/support/threads", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId, requestKey: key.current,
          invoice: { ...(offer ? { code: offer.code, price: offer.price } : { code: "advertising", price: sum.toFixed(2) }), offer: terms?.offer },
        }),
      });
      // A new price or a new edition of the offer: show it before trying again.
      if (response.status === 409) (onStale ?? (() => router.refresh()))();
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!result.id) throw new Error();
      router.push(buildBusinessPath("/billing/invoice/" + encodeURIComponent(result.id)));
    } catch { setStatus("failed"); }
  }

  return (
    <div className="space-y-4">
      {offers ? (
        <>
          <div>
            <p className="t-page font-semibold leading-tight text-[#141210]">Больше записей без ограничений</p>
            <ul className="mt-3 space-y-2">
              {PRO_BENEFITS.map(title => (
                <li key={title} className="flex items-start gap-3">
                  <CheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#0369A1]" />
                  <span className="text-base font-medium text-[#141210]">{title}</span>
                </li>
              ))}
            </ul>
          </div>
          <fieldset disabled={pending} className="space-y-2">
            <legend className="sr-only">Срок PRO</legend>
            {[yearly, quarter].map(item => item && (
              <label key={item.code} className={cn(CHOICE, "flex items-center gap-3 p-4")}>
                <input type="radio" name="period" checked={code === item.code} onChange={() => choose(() => setCode(item.code))} className="h-4 w-4 accent-[#0369A1]" />
                <span className="min-w-0 flex-1">
                  <strong className="block text-base text-[#141210]">{item.period}</strong>
                  {item === yearly && <span className="block text-sm font-medium text-[#1E7A46]">{giftMonths > 0 ? `${giftMonths} мес. в подарок и ` : ""}+{money(bonus)} на продвижение</span>}
                </span>
                <strong className="shrink-0 text-lg tabular-nums text-[#141210]">{money(item.price)}</strong>
              </label>
            ))}
          </fieldset>
        </>
      ) : (
        <fieldset disabled={pending} className="space-y-2">
          <legend className="mb-2 text-sm text-[#6F675F]">Сумма пополнения</legend>
          <div className="grid grid-cols-3 gap-2">
            {PRESETS.map(value => (
              <label key={value} className={cn(CHOICE, "py-3 text-center text-lg font-semibold text-[#141210]")}>
                <input type="radio" name="amount" checked={sum === value} onChange={() => choose(() => setAmount(String(value)))} className="sr-only" />
                {money(value)}
              </label>
            ))}
          </div>
          <label className={cn(LABEL, "pt-2")}>
            Своя сумма
            <span className="relative block">
              <input inputMode="decimal" value={amount} aria-invalid={!valid} onChange={event => choose(() => setAmount(event.target.value.trim()))} className={cn(FIELD, "pr-12")} />
              <BelarusianRubleIcon className="pointer-events-none absolute right-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#6F675F]" />
            </span>
          </label>
          {!valid && <p className="text-sm text-[#9B1C31]">Введите сумму от {MIN_TOP_UP} BYN</p>}
        </fieldset>
      )}

      <p className="text-sm text-[#6F675F]">
        {payer ? <>Плательщик: <span className="font-medium text-[#141210]">{payer.name}</span>. </> : "Чтобы выставить счёт, обязательно заполните реквизиты. "}
        {payer && <Link className={LINK} href={BUSINESS_BILLING_REQUISITES_HREF}>Изменить</Link>}
      </p>

      {!invoicing ? (
        <p role="status" className="rounded-2xl bg-white p-4 text-center text-sm text-[#6F675F]">Счета пока не выставляются. Скоро откроем.</p>
      ) : payer && mustAccept ? (
        <button type="button" onClick={() => setReading(true)} className={SUBMIT}>Читать оферту</button>
      ) : payer ? (
        <button type="button" disabled={pending || !valid} onClick={send} className={SUBMIT}>
          {pending ? "Готовим счёт…" : "Получить счёт"}
        </button>
      ) : (
        <Link className={cn(SUBMIT, "flex items-center justify-center")} href={BUSINESS_BILLING_REQUISITES_HREF}>Заполнить реквизиты</Link>
      )}
      {terms && !mustAccept && (
        <button type="button" onClick={() => setReading(true)} className={cn(LINK, "w-full text-center text-sm")}>Оферта от {terms.offerDate}</button>
      )}
      {terms && (
        <OfferReader offer={terms} open={reading} onOpenChange={setReading}
          onAccept={mustAccept ? () => { setAccepted(terms.offer); setReading(false); } : undefined} />
      )}
      {status === "failed" && <p role="alert" className="text-sm text-[#9B1C31]">Не получилось создать счёт. Повторите ещё раз.</p>}

      <p className="text-sm text-[#6F675F]">
        {!pro && "Деньги тратятся на продвижение в mamaGo и не сгорают. Возврат остатка — по условиям договора. "}
        {!pro && payer?.organization && "Сбор за рекламу 20% вы платите в бюджет сами, в сумму он не входит."}
      </p>
    </div>
  );
}
