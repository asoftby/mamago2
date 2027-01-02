"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ClaimReview } from "@/components/admin/claims/ClaimReview";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CHANNEL_LABELS, CHANNELS, salesDay } from "@/features/sales/model";
import { LETTER_MAX, OFFER_REASON_LABELS } from "@/features/sales/offer";
import type { SalesOffer } from "@/server/services/sales/salesOffer";
import { ChipChoice, FormError } from "../_components/fields";
import { salesRequest, useSalesAction } from "../_components/useSalesAction";

const box = "rounded-2xl border border-[#ECE6DD] bg-white p-4";

/** What to do with this client now: write, wait, check the claim or leave alone. */
export function OfferPanel({ clientKey, offer, lostReason, onAddContact, onRefuse }: {
  clientKey: string; offer: SalesOffer; lostReason: string | null; onAddContact: () => void; onRefuse: () => void;
}) {
  const [again, setAgain] = useState(false);
  const { status, letter, channels } = offer;
  if (status === "claim") return <div className="space-y-4">{offer.claims.map((claim) => <ClaimReview key={claim.id} claim={claim} />)}</div>;
  if ((status === "need" || status === "own" || again) && letter && channels.length > 0) {
    return <Letter key={status} clientKey={clientKey} offer={offer} letter={letter} onSent={() => setAgain(false)} />;
  }

  const opened = offer.openedAt ? ` Личную ссылку открыли: ${salesDay(offer.openedAt)}.` : "";
  const view = {
    need: ["Писать пока некуда", "Нет телефона, почты и Instagram. Найдите контакт, и появится письмо."],
    nocontact: ["Писать пока некуда", "Нет телефона, почты и Instagram. Найдите контакт, и появится письмо."],
    own: ["Писать пока некуда", "Добавьте контакт, и появится письмо."],
    wait: ["Ждём ответ", `${offer.lastContactAt ? `Последний контакт: ${salesDay(offer.lastContactAt)}. ` : ""}${offer.remindAt ? `Напомним: ${salesDay(offer.remindAt)}.` : ""}${opened}`],
    talk: ["Общаемся", `Ведите клиента по этапам сделки.${opened}`],
    lost: [lostReason ? `Отказ: ${lostReason.toLowerCase()}` : "Отказ", "Повторно не пишем. Если о клиенте выйдет новая статья, он вернётся в «Нужно предложение»."],
    mute: ["Не беспокоить", "Письма не предлагаем, даже если выйдет новая статья. Строку «Это моё место» на странице тоже не показываем."],
    pro: ["Уже на PRO", "Предлагать нечего."],
  }[status];
  return (
    <section aria-labelledby="sales-offer" className={box}>
      <h2 id="sales-offer" className="t-section text-[#141210]">{view[0]}</h2>
      <p className="mt-1 text-sm text-[#6F675F]">{view[1]}</p>
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {channels.length === 0 && (status === "need" || status === "nocontact" || status === "own")
          ? <Button type="button" size="lg" className="rounded-full" onClick={onAddContact}>Добавить контакт</Button> : null}
        {status === "wait" ? (
          <>
            {letter && channels.length > 0 ? <Button type="button" size="lg" variant="outline" className="rounded-full" onClick={() => setAgain(true)}>Написать ещё раз</Button> : null}
            <Button type="button" size="lg" variant="outline" className="rounded-full" onClick={onRefuse}>Отказ</Button>
          </>
        ) : null}
      </div>
    </section>
  );
}

function Letter({ clientKey, offer, letter, onSent }: { clientKey: string; offer: SalesOffer; letter: string; onSent: () => void }) {
  const { pending, error, setError, run } = useSalesAction();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [text, setText] = useState(letter);
  const [channel, setChannel] = useState(offer.channels[0]!);
  const field = useRef<HTMLTextAreaElement>(null);
  const pro = offer.reason === "PRO";

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Текст скопирован");
    } catch {
      // Without access to the clipboard the text is selected for a manual copy.
      field.current?.select();
      toast.info("Скопируйте выделенный текст");
    }
  }

  function sent() {
    if (!text.trim()) return setError("Напишите текст письма");
    void run(() => salesRequest(`/sales/clients/${clientKey}/offer`, { text, channel, requestKey }), {
      success: "Контакт записан, напомним через 3 дня", onDone: onSent,
    });
  }

  return (
    <section aria-labelledby="sales-offer" aria-busy={pending} className={`${box} space-y-4`}>
      <div>
        <h2 id="sales-offer" className="t-section text-[#141210]">{pro ? "Предложить PRO" : "Письмо готово"}</h2>
        <p className="break-words text-sm text-[#6F675F]">
          Повод: {OFFER_REASON_LABELS[offer.reason].toLowerCase().replace("pro", "PRO")}{offer.article ? `, «${offer.article.title}»` : ""}. Текст можно поправить.
        </p>
      </div>
      <ChipChoice label="Куда отправить" options={CHANNELS.filter((item) => offer.channels.includes(item))} labels={CHANNEL_LABELS} value={channel} onChange={setChannel} />
      <Textarea ref={field} aria-label="Текст письма" value={text} maxLength={LETTER_MAX} rows={12} onChange={(event) => setText(event.target.value)} />
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="lg" className="rounded-full" onClick={() => void copy()}>Скопировать</Button>
        <Button type="button" size="lg" variant="outline" className="rounded-full" disabled={pending} onClick={sent}>{pending ? "Сохраняем…" : "Я отправил"}</Button>
      </div>
      <p className="text-xs text-[#6F675F]">Само письмо не уходит: скопируйте текст и отправьте в {CHANNEL_LABELS[channel]}. «Я отправил» запишет контакт и поставит напоминание через 3 дня.</p>
    </section>
  );
}
