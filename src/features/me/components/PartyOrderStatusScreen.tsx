"use client";

import { PartyRequestChat } from "./PartyRequestChat";
import { PartyPackageBrief } from "@/components/birthday/PartyPackageBrief";
import type { PackageChangeScope } from "@/lib/birthday/packageChangeScope";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { AccountPage } from "@/components/account/AccountPage";
import { pluralRu } from "@/lib/text/pluralRu";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PartyTimeline, type PartyTimelineItem, type PartyTone } from "./PartyTimeline";
import { PartyScenarioShare } from "./PartyScenarioShare";
import { PartyCancelRequest } from "./PartyCancelRequest";
import { PartyInvite } from "./PartyInvite";
import { PartyAlternativePicker } from "./PartyAlternativePicker";
import { cn } from "@/lib/utils";

type PartyScreenRequest = {
  chatThreadId?: string | null;
  canStartChat?: boolean;
  id: string;
  partyStage: string | null;
  packageScope?: PackageChangeScope | null;
  /** D-09: the performer cancelled a confirmed booking and wrote why. */
  businessCancelReason?: string | null;
  quote: {
    id: string;
    version: number;
    status: string;
    priceByn: string | null;
    includes: string | null;
    changeReason?: string | null;
    declineReason?: string | null;
    declineComment?: string | null;
    prepaymentTerms: string | null;
    cancellationTerms: string | null;
    validUntil: string | null;
    canAccept: boolean;
  } | null;
};

export type PartyOrderScreenData = {
  id: string;
  childName: string;
  citySlug?: string;
  status: string;
  /** Set for a draft the builder can reopen. */
  continueHref?: string | null;
  version: number;
  /** Why the parent cannot cancel at once (confirmed services); null when cancellation is allowed. */
  cancelBlocker: string | null;
  /** Confirmed performers to contact about changes or cancellation. */
  contacts?: Array<{ title: string; phone: string | null }>;
  /** Why the plan cannot be confirmed yet; null when it can (only while ANCHOR_CONFIRMED). */
  planBlocker?: string | null;
  date: string | null;
  time: string | null;
  /** Known cost after submission: confirmed money, live quotes and catalogue prices apart. */
  cost?: {
    confirmedByn: number; expectedQuoteByn: number; catalogueByn: number;
    unknownCount: number; unresolvedCount: number; minimumByn: number;
  } | null;
  /** Set only when the wishlist feature is on (resolved on the server). */
  giftsHref?: string | null;
  /** Path of the scenario the parent can forward. */
  sharePath?: string | null;
  savedOffers?: Array<{ id: string; title: string; href: string }>;
  items: Array<{
    id: string;
    title: string;
    role: string;
    status: string;
    /** Set when the performer marked the prepayment as received. */
    prepaidAt?: string | null;
    category?: string;
    performer?: string | null;
    address?: string | null;
    image?: string | null;
    /** Public booking phone, shown once the performer confirmed. */
    phone?: string | null;
    /** Program the business published for the offer, one step per line. */
    program?: string[];
    /** Parts of a package, performed by the same company. */
    includes?: string[];
    /** CHOOSE: pick one other performer (a package is replaced as a whole). */
    alternative?: "CHOOSE" | null;
    request: PartyScreenRequest | null;
    /** Live offers from other companies for the same service. */
    otherOffers?: Array<PartyScreenRequest & { title: string }>;
  }>;
};

const stageLabels: Record<string, string> = {
  SENT: "Ожидаем ответ исполнителя",
  QUOTED: "Есть предложение",
  AWAITING_RECONFIRM: "Условия приняты — ждём подтверждения",
  CONFIRMED: "Подтверждено исполнителем",
  DECLINED: "Исполнитель отказал",
  EXPIRED: "Срок ответа истёк",
  NOT_ACCEPTED: "Предложение закрыто",
  CANCELLED: "Отменено",
};

const CARD = "rounded-[20px] bg-[#F6F1E9] p-4";

function toneOf(stage: string | null | undefined, itemStatus: string): PartyTone {
  if (stage === "CONFIRMED") return "done";
  if (stage === "SENT" || stage === "QUOTED" || stage === "AWAITING_RECONFIRM") return "wait";
  if (stage || itemStatus === "NEEDS_DECISION") return "problem";
  return "idle";
}

const orderNotices: Record<string, string> = {
  ANCHOR_PENDING: "Заявка отправлена. На ответ — 2 рабочих часа (с 9:00 до 21:00), а если до праздника меньше трёх дней, то 1 час. Остальным исполнителям напишем после подтверждения.",
  NEEDS_ALTERNATIVE: "Основная услуга не подтверждена. Можно выбрать другой вариант или отменить праздник.",
  CANCELLED: "Праздник отменён. Заявки исполнителям закрыты.",
  AGREED: "План праздника подтверждён. Все выбранные исполнители подтвердили свои услуги.",
  COMPLETED: "Праздник прошёл.",
};

export function PartyOrderStatusScreen({ party }: { party: PartyOrderScreenData }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelled = party.status === "CANCELLED";

  const cancelParty = async () => {
    if (pending || !window.confirm("Отменить праздник? Все неподтверждённые заявки исполнителям будут закрыты.")) return;
    setPending("cancel");
    setError(null);
    try {
      const res = await fetch(`/api/parent/parties/${encodeURIComponent(party.id)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: party.version }),
      });
      if (!res.ok) {
        const result = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(result.error || "Не удалось отменить праздник");
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отменить праздник");
    } finally {
      setPending(null);
    }
  };

  const agreePlan = async () => {
    if (pending) return;
    setPending("agree");
    setError(null);
    try {
      const res = await fetch(`/api/parent/parties/${encodeURIComponent(party.id)}/agree-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: party.version }),
      });
      if (!res.ok) {
        const result = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(result.error || "Не удалось подтвердить план");
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось подтвердить план");
    } finally {
      setPending(null);
    }
  };

  const showPlanSummary = party.status === "ANCHOR_CONFIRMED";
  const services = party.items.filter((item) => item.role !== "INCLUDED");

  const accept = async (requestId: string, quoteId: string, expectedVersion: number, decision = "accept") => {
    if (pending) return;
    setPending(quoteId);
    setError(null);
    try {
      const res = await fetch(
        `/api/parent/parties/${encodeURIComponent(party.id)}/quotes/${encodeURIComponent(quoteId)}/${decision}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId, expectedVersion }),
        },
      );
      if (!res.ok) {
        const result = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(result.error || "Не удалось принять предложение");
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось принять предложение");
    } finally {
      setPending(null);
    }
  };

  return (
    <AccountPage
      backHref="/me/birthdays"
      backLabel="← Мои праздники"
      title={`Праздник ${party.childName}`}
      lead={<>
        {party.date ? new Date(party.date + "T12:00:00Z").toLocaleDateString("ru-RU", {
          weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
        }) : "Дата уточняется"}{party.time ? " · " + party.time : ""}
        <span className="mt-2 block">
          {party.status === "DRAFT" ? "Это черновик: заявки исполнителям ещё не отправлены." :
            "Бронирование считается завершённым только после подтверждения исполнителем."}
        </span>
      </>}
    >
      <div className="space-y-7">
        {orderNotices[party.status] ? (
          <p role="status" className="rounded-[20px] bg-[#FFF4E0] p-4 text-[15px] text-[#8A4B00]">
            {orderNotices[party.status]}
          </p>
        ) : null}
        {party.continueHref ? (
          <Link href={party.continueHref}
            className="inline-flex h-[52px] items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-white">
            Продолжить в конструкторе
          </Link>
        ) : null}
        {error ? <p role="alert" className="rounded-[20px] bg-[#FDECEB] p-4 text-sm text-[#B3261E]">{error}</p> : null}
        <PartyTimeline time={party.time} items={services.map((item): PartyTimelineItem => {
            const stage = item.request?.partyStage;
            const quote = item.request?.quote;
            const isAvailable = !cancelled && stage === "QUOTED" && quote?.canAccept === true;
            // An offer past its validity is closed by the server shortly; say so instead of
            // showing an offer the parent cannot accept.
            const offerExpired = stage === "QUOTED" && quote?.canAccept !== true;
            const confirmed = stage === "CONFIRMED";
            const status = offerExpired ? "Срок предложения истёк" : confirmed && item.prepaidAt ? "Забронировано, предоплата получена" :
              stage ? stageLabels[stage] ?? "Ожидаем действий" :
              item.status === "PLANNED" ? "Отправим после подтверждения площадки" :
                item.status === "NEEDS_DECISION" ? "Нужен новый выбор" : "В подготовке";
            return {
              id: item.id, title: item.title, performer: item.performer, image: item.image, address: item.address,
              phone: item.phone, program: item.program, includes: item.includes, status,
              tone: offerExpired ? "problem" : toneOf(stage, item.status),
              price: quote?.priceByn ? Number(quote.priceByn).toLocaleString("ru-RU") + " BYN" : null,
              children: <>
                {item.request?.packageScope ? <PartyPackageBrief scope={item.request.packageScope} /> : null}
                {stage === "CANCELLED" && item.request?.businessCancelReason ? <p className="text-sm text-muted-foreground">
                  Исполнитель отменил бронь. Причина: {item.request.businessCancelReason}
                </p> : null}
                {stage === "DECLINED" && quote ? <p className="text-sm text-muted-foreground">
                  Причина отказа: {quote.declineComment || ({ DATE_BUSY: "Дата занята", BUDGET: "Не подходит бюджет", FORMAT: "Не подходит формат", NOT_ENOUGH_TIME: "Недостаточно времени на подготовку", OTHER: "Другие условия" } as Record<string, string>)[quote.declineReason ?? ""] || "Уточните у исполнителя"}
                </p> : null}
                {quote && (isAvailable || stage === "AWAITING_RECONFIRM" || confirmed) ? (
                  <div className="space-y-2 rounded-[16px] bg-white p-3 text-sm">
                    {quote.changeReason ? <p><span className="font-medium">Изменения исполнителя:</span> {quote.changeReason}</p> : null}
                    {quote.includes ? <p><span className="font-medium">Включено:</span> {quote.includes}</p> : null}
                    {quote.prepaymentTerms ? <p><span className="font-medium">Предоплата:</span> {quote.prepaymentTerms}</p> : null}
                    {confirmed ? <p className="text-muted-foreground">{item.prepaidAt
                      ? "Исполнитель отметил предоплату " + new Date(item.prepaidAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long" }) + "."
                      : "Исполнитель ещё не отметил предоплату. Договоритесь об оплате напрямую по его условиям."}</p> : null}
                    {quote.cancellationTerms ? <p><span className="font-medium">Отмена:</span> {quote.cancellationTerms}</p> : null}
                    {isAvailable && quote.validUntil ? (
                      <p className="text-muted-foreground">
                        Предложение действительно до {new Date(quote.validUntil).toLocaleString("ru-RU")}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {isAvailable && item.request && quote ? (
                  <div className="flex flex-wrap gap-2"><button
                    type="button"
                    disabled={Boolean(pending)}
                    className={cn("inline-flex h-[52px] items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-white",
                      "hover:opacity-90 disabled:opacity-50")}
                    onClick={() => void accept(item.request!.id, quote.id, quote.version)}
                  >
                    {pending === quote.id ? "Принимаем…" : "Принять предложение"}
                  </button>
                  <Button type="button" variant="ghost" className="inline-flex h-[46px] items-center justify-center rounded-full bg-white px-5 text-[15px] font-semibold text-[#141210] hover:bg-[#ECE6DD]" disabled={Boolean(pending)}
                    onClick={() => void accept(item.request!.id, quote.id, quote.version, "reject")}>Отклонить предложение</Button></div>
                ) : null}
                {item.request && (item.request.chatThreadId || item.request.canStartChat) ? (
                  <PartyRequestChat requestId={item.request.id} threadId={item.request.chatThreadId ?? null} />
                ) : null}
                {!cancelled ? item.otherOffers?.map((other) => other.quote ? (
                  <div key={other.id} className="space-y-2 border-t border-border pt-3 text-sm">
                    <p className="flex flex-wrap justify-between gap-2 font-medium text-foreground">
                      <span className="min-w-0">Ещё предложение: {other.title}</span>
                      {other.quote.priceByn ? <span className="shrink-0 tabular-nums">
                        {Number(other.quote.priceByn).toLocaleString("ru-RU")} BYN</span> : null}
                    </p>
                    {other.quote.changeReason ? <p><span className="font-medium">Изменения исполнителя:</span> {other.quote.changeReason}</p> : null}
                    {other.quote.includes ? <p><span className="font-medium">Включено:</span> {other.quote.includes}</p> : null}
                    {other.quote.prepaymentTerms ? <p><span className="font-medium">Предоплата:</span> {other.quote.prepaymentTerms}</p> : null}
                    {other.quote.cancellationTerms ? <p><span className="font-medium">Отмена:</span> {other.quote.cancellationTerms}</p> : null}
                    {other.quote.validUntil ? <p className="text-muted-foreground">
                      Предложение действительно до {new Date(other.quote.validUntil).toLocaleString("ru-RU")}</p> : null}
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" className="h-[46px] rounded-full px-5" disabled={Boolean(pending)}
                        onClick={() => void accept(other.id, other.quote!.id, other.quote!.version)}>
                        {pending === other.quote.id ? "Принимаем…" : "Принять это предложение"}</Button>
                      <Button type="button" variant="ghost" className="inline-flex h-[46px] items-center justify-center rounded-full bg-white px-5 text-[15px] font-semibold text-[#141210] hover:bg-[#ECE6DD]" disabled={Boolean(pending)}
                        onClick={() => void accept(other.id, other.quote!.id, other.quote!.version, "reject")}>Отклонить</Button>
                    </div>
                  </div>
                ) : null) : null}
                {!cancelled && item.alternative === "CHOOSE" && item.category ? (
                  <PartyAlternativePicker partyId={party.id} itemId={item.id} category={item.category} version={party.version} />
                ) : null}
              </>,
            };
          })} />
        {party.sharePath && !cancelled ? <PartyScenarioShare path={party.sharePath} /> : null}
        {party.cost && !cancelled ? <PartyCostCard cost={party.cost} /> : null}
        {showPlanSummary ? (
          <section aria-label="Итоговый план" className={"space-y-3 " + CARD}>
            <h2 className="t-section text-foreground">Итоговый план</h2>
            {party.planBlocker ? (
              <p className="text-sm text-muted-foreground">{party.planBlocker}. План можно будет подтвердить после этого.</p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Все выбранные исполнители подтвердили услуги. Проверьте состав и подтвердите план: после этого
                  новые заявки не отправляются, а оплата остаётся по условиям каждого исполнителя.
                </p>
                <button type="button" disabled={Boolean(pending)} onClick={() => void agreePlan()}
                  className="inline-flex h-[52px] items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-white disabled:opacity-50">
                  {pending === "agree" ? "Подтверждаем…" : "Подтвердить план"}
                </button>
              </>
            )}
          </section>
        ) : null}
        {party.savedOffers && party.savedOffers.length > 0 ? (
          <section className="space-y-3 rounded-[20px] bg-[#F6F1E9] p-4">
            <h2 className="t-section text-[#141210]">Идеи для сценария</h2>
            <p className="text-sm text-muted-foreground">
              Сохранённые предложения не забронированы и не включены в стоимость праздника.
            </p>
            <div className="space-y-2">
              {party.savedOffers.map(offer => (
                <Link key={offer.id} href={offer.href}
                  className="block rounded-[16px] bg-white px-4 py-3.5 text-[15px] font-medium hover:bg-[#ECE6DD]">
                  {offer.title}
                </Link>
              ))}
            </div>
          </section>
        ) : null}
        {/* Зовём гостей, когда основной исполнитель уже подтвердил праздник. */}
        {["ANCHOR_CONFIRMED", "AGREED"].includes(party.status) ? (
          <PartyInvite childName={party.childName === "ребёнка" ? null : party.childName}
            date={party.date ?? null} time={party.time ?? null} place={party.contacts?.[0]?.title ?? null} />
        ) : null}
        {!cancelled && party.status !== "COMPLETED" ? (
          <section className="space-y-2 border-t border-border pt-5">
            {party.cancelBlocker ? (
              <PartyCancelRequest partyId={party.id} blocker={party.cancelBlocker} contacts={party.contacts ?? []} />
            ) : (
              <button
                type="button"
                disabled={Boolean(pending)}
                onClick={() => void cancelParty()}
                className="inline-flex h-[46px] items-center justify-center rounded-full bg-[#F6F1E9] px-5 text-[15px] font-semibold text-[#B3261E] hover:bg-[#FDECEB] disabled:opacity-50"
              >
                {pending === "cancel" ? "Отменяем…" : "Отменить праздник"}
              </button>
            )}
          </section>
        ) : null}
        {!cancelled && party.giftsHref ? (
          <section className="space-y-2 rounded-[20px] bg-[#FFE8DC] p-4">
            <h2 className="t-section text-[#141210]">Подарки</h2>
            <p className="text-sm text-muted-foreground">
              Составьте список желаний и отправьте ссылку гостям: каждый отметит, что принесёт, без регистрации.
            </p>
            <Link
              href={party.giftsHref}
              className="inline-flex h-[46px] items-center justify-center rounded-full bg-white px-5 text-[15px] font-semibold text-[#141210] hover:bg-[#ECE6DD]"
            >
              Список желаний
            </Link>
          </section>
        ) : null}
      </div>
    </AccountPage>
  );
}

const money = (value: number) => value.toLocaleString("ru-RU") + " BYN";

/** Total known so far. Confirmed money, an unconfirmed quote and open prices are never merged into one claim. */
function PartyCostCard({ cost }: { cost: NonNullable<PartyOrderScreenData["cost"]> }) {
  const open = cost.unknownCount;
  return (
    <section aria-label="Стоимость праздника" className="rounded-[20px] bg-[#F6F1E9] p-4 text-[15px]">
      <p className="text-[#6F675F]">Стоимость на сейчас</p>
      <p className="mt-1 text-2xl font-semibold tracking-[-0.015em]">
        {cost.minimumByn > 0 ? money(cost.minimumByn) : open > 0 ? "Стоимость уточняется" : "Бесплатно"}
        {open > 0 && cost.minimumByn > 0 ? " + " + open + " " + pluralRu(open, "услуга", "услуги", "услуг") + " по запросу" : ""}
      </p>
      <ul className="mt-2 space-y-0.5 text-[#6F675F]">
        <li>Подтверждено исполнителями: {money(cost.confirmedByn)}</li>
        {cost.expectedQuoteByn > 0 ? <li>Предложения, которые ещё не подтверждены: {money(cost.expectedQuoteByn)}</li> : null}
        {cost.catalogueByn > 0 ? <li>По ценам каталога, без предложения: {money(cost.catalogueByn)}</li> : null}
        {cost.unresolvedCount > 0 ? <li>Ждут нового выбора и пока не считаются: {cost.unresolvedCount}</li> : null}
      </ul>
    </section>
  );
}
