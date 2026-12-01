"use client";

import { PartyPackageBrief } from "@/components/birthday/PartyPackageBrief";
import type { PackageChangeScope } from "@/lib/birthday/packageChangeScope";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { AccountPage } from "@/components/account/AccountPage";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCircle2, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";

export type PartyOrderScreenData = {
  id: string;
  childName: string;
  status: string;
  version: number;
  /** Why the parent cannot cancel at once (confirmed services); null when cancellation is allowed. */
  cancelBlocker: string | null;
  /** Why the plan cannot be confirmed yet; null when it can (only while ANCHOR_CONFIRMED). */
  planBlocker?: string | null;
  date: string | null;
  time: string | null;
  /** Set only when the wishlist feature is on (resolved on the server). */
  giftsHref?: string | null;
  savedOffers?: Array<{ id: string; title: string; href: string }>;
  items: Array<{
    id: string;
    title: string;
    role: string;
    status: string;
    request: {
      id: string;
      partyStage: string | null;
      packageScope?: PackageChangeScope | null;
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
    } | null;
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

const orderNotices: Record<string, string> = {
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

  // Services the parent actually agreed with performers, for the plan summary.
  const planServices = party.items.filter((item) => item.role !== "INCLUDED" && item.request?.partyStage === "CONFIRMED");
  const planTotal = planServices.reduce((sum, item) => sum + Number(item.request?.quote?.priceByn ?? 0), 0);
  const showPlanSummary = party.status === "ANCHOR_CONFIRMED";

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
              day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
            }) : "Дата уточняется"}{party.time ? " · " + party.time : ""}
        <span className="mt-2 block">
          Вы можете принимать предложения исполнителей. Бронирование считается завершённым
          только после подтверждения исполнителем.
        </span>
      </>}
    >
      <div className="space-y-7">
        {orderNotices[party.status] ? (
          <p role="status" className="rounded-xl border border-border bg-muted/50 p-3 text-sm text-foreground">
            {orderNotices[party.status]}
          </p>
        ) : null}
        {["ANCHOR_CONFIRMED", "AGREED", "CHANGE_PENDING", "COMPLETED"].includes(party.status) ? (
          <Link href={`/me/birthdays/${encodeURIComponent(party.id)}/plan`}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-border px-5 text-sm font-semibold text-foreground hover:bg-muted/50">
            План праздника
          </Link>
        ) : null}
        {showPlanSummary ? (
          <section aria-label="Итоговый план" className="space-y-3 rounded-[var(--radius-card)] border border-primary/30 bg-card p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-foreground">Итоговый план</h2>
            {planServices.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {planServices.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3">
                    <span>{item.title}</span>
                    {item.request?.quote?.priceByn ? (
                      <span className="tabular-nums">{Number(item.request.quote.priceByn).toLocaleString("ru-RU")} BYN</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {planTotal > 0 ? (
              <p className="text-sm font-semibold">Итого по подтверждённым услугам: {planTotal.toLocaleString("ru-RU")} BYN</p>
            ) : null}
            {party.planBlocker ? (
              <p className="text-sm text-muted-foreground">{party.planBlocker}. План можно будет подтвердить после этого.</p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Все выбранные исполнители подтвердили услуги. Проверьте состав и подтвердите план: после этого
                  новые заявки не отправляются, а оплата остаётся по условиям каждого исполнителя.
                </p>
                <button type="button" disabled={Boolean(pending)} onClick={() => void agreePlan()}
                  className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                  {pending === "agree" ? "Подтверждаем…" : "Подтвердить план"}
                </button>
              </>
            )}
          </section>
        ) : null}
        {error ? <p role="alert" className="rounded-xl border border-destructive/20 p-3 text-sm text-destructive">{error}</p> : null}
        <div className="space-y-4">
          {party.items.filter((item) => item.role !== "INCLUDED").map((item) => {
            const stage = item.request?.partyStage;
            const quote = item.request?.quote;
            const isAvailable = !cancelled && stage === "QUOTED" && quote?.canAccept === true;
            // An offer past its validity is closed by the server shortly; say so instead of
            // showing an offer the parent cannot accept.
            const offerExpired = stage === "QUOTED" && quote?.canAccept !== true;
            const confirmed = stage === "CONFIRMED";
            return (
              <section key={item.id} className="space-y-3 rounded-[var(--radius-card)] border border-border bg-card p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-lg font-semibold text-foreground">{item.title}</h2>
                    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      {confirmed ? <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden /> :
                        <Clock3 className="h-4 w-4" aria-hidden />}
                      {offerExpired ? "Срок предложения истёк" : stage ? stageLabels[stage] ?? "Ожидаем действий" :
                        item.status === "PLANNED" ? "Будет отправлено после подтверждения основной услуги" :
                          item.status === "NEEDS_DECISION" ? "Нужен новый выбор" : "В подготовке"}
                    </p>
                  </div>
                  {quote?.priceByn ? (
                    <span className="shrink-0 font-semibold tabular-nums">
                      {Number(quote.priceByn).toLocaleString("ru-RU")} BYN
                    </span>
                  ) : null}
                </div>
                {item.request?.packageScope ? <PartyPackageBrief scope={item.request.packageScope} /> : null}
                {stage === "DECLINED" && quote ? <p className="text-sm text-muted-foreground">
                  Причина отказа: {quote.declineComment || ({ DATE_BUSY: "Дата занята", BUDGET: "Не подходит бюджет", FORMAT: "Не подходит формат", NOT_ENOUGH_TIME: "Недостаточно времени на подготовку", OTHER: "Другие условия" } as Record<string, string>)[quote.declineReason ?? ""] || "Уточните у исполнителя"}
                </p> : null}
                {quote && (isAvailable || stage === "AWAITING_RECONFIRM" || confirmed) ? (
                  <div className="space-y-2 rounded-xl bg-muted/50 p-3 text-sm">
                    {quote.changeReason ? <p><span className="font-medium">Изменения исполнителя:</span> {quote.changeReason}</p> : null}
                    {quote.includes ? <p><span className="font-medium">Включено:</span> {quote.includes}</p> : null}
                    {quote.prepaymentTerms ? <p><span className="font-medium">Предоплата:</span> {quote.prepaymentTerms}</p> : null}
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
                    className={cn("inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground",
                      "hover:opacity-90 disabled:opacity-50")}
                    onClick={() => void accept(item.request!.id, quote.id, quote.version)}
                  >
                    {pending === quote.id ? "Принимаем…" : "Принять предложение"}
                  </button>
                  <Button type="button" variant="outline" className="min-h-11" disabled={Boolean(pending)}
                    onClick={() => void accept(item.request!.id, quote.id, quote.version, "reject")}>Отклонить предложение</Button></div>
                ) : null}
              </section>
            );
          })}
        </div>
        {party.savedOffers && party.savedOffers.length > 0 ? (
          <section className="space-y-3 rounded-[var(--radius-card)] border border-border bg-card p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-foreground">Идеи для сценария</h2>
            <p className="text-sm text-muted-foreground">
              Сохранённые предложения не забронированы и не включены в стоимость праздника.
            </p>
            <div className="space-y-2">
              {party.savedOffers.map(offer => (
                <Link key={offer.id} href={offer.href}
                  className="block rounded-xl border border-border px-4 py-3 text-sm font-medium hover:bg-muted/50">
                  {offer.title}
                </Link>
              ))}
            </div>
          </section>
        ) : null}
        {!cancelled && party.giftsHref ? (
          <section className="space-y-2 border-t border-border pt-5">
            <h2 className="text-lg font-semibold text-foreground">Подарки</h2>
            <p className="text-sm text-muted-foreground">
              Составьте список желаний и отправьте ссылку гостям: каждый отметит, что принесёт, без регистрации.
            </p>
            <Link
              href={party.giftsHref}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-border px-5 text-sm font-semibold text-foreground hover:bg-muted/50"
            >
              Список желаний
            </Link>
          </section>
        ) : null}
        {!cancelled ? (
          <section className="space-y-2 border-t border-border pt-5">
            {party.cancelBlocker ? (
              <p className="text-sm text-muted-foreground">{party.cancelBlocker}</p>
            ) : (
              <button
                type="button"
                disabled={Boolean(pending)}
                onClick={() => void cancelParty()}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-destructive/40 px-5 text-sm font-semibold text-destructive hover:bg-destructive/5 disabled:opacity-50"
              >
                {pending === "cancel" ? "Отменяем…" : "Отменить праздник"}
              </button>
            )}
          </section>
        ) : null}
      </div>
    </AccountPage>
  );
}
