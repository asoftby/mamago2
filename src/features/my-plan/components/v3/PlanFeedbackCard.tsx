"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CloseIcon, HistoryIcon } from "@/components/icons/solar";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ReviewSheet } from "./ReviewSheet";
import { StarRating } from "@/components/ui/stars";
import {
  patchExperienceAttendanceCorrection,
  postExperienceAttendance,
  postExperienceFeedback,
  postPublicReview,
  type PlanExperienceFeed,
} from "./planExperienceApi";

function formatPlannedDay(dateKey: string, todayIso: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(y!, m! - 1, d!);
  const [ty, tm, td] = todayIso.split("-").map(Number);
  const diff = Math.round((new Date(ty!, tm! - 1, td!).getTime() - date.getTime()) / 86400000);
  if (diff === 1) return "Вчера";
  if (diff === 0) return "Сегодня";
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

type Current =
  | { kind: "ask"; planItemId: string; title: string; plannedDate: string; imageUrl?: string | null }
  | {
      kind: "rate";
      experienceId: string;
      title: string;
      plannedDate: string;
      imageUrl?: string | null;
      canCorrectAttendance?: boolean;
    }
  // Завершённая запись: оценка и отзыв уходят одной отправкой из окна отзыва.
  | { kind: "booking"; bookingId: string; title: string; plannedDate: string; imageUrl?: string | null };

export type FeedbackBooking = { id: string; title: string; date: string; imageUrl?: string | null };

async function postBookingFeedback(bookingId: string, rating: number, comment: string): ReturnType<typeof postPublicReview> {
  const failed = { kind: "error" as const, message: "Не удалось отправить отзыв. Попробуйте ещё раз." };
  try {
    const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/feedback`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating, comment: comment || null }),
    });
    // 409 — отзыв по этой записи уже есть.
    if (res.ok || res.status === 409) return { kind: "ok", status: "PENDING" };
    const body = await res.json().catch(() => null) as { code?: string } | null;
    return body?.code === "PHONE_NOT_VERIFIED" ? { kind: "phone" } : failed;
  } catch {
    return failed;
  }
}

const cardId = (card: Current) =>
  card.kind === "rate" ? `r:${card.experienceId}` : card.kind === "ask" ? `a:${card.planItemId}` : `b:${card.bookingId}`;

/** Private reaction stored for a star rating (the plan history keeps three levels). */
function sentimentOf(rating: number) {
  return rating >= 4 ? "LIKE" : rating === 3 ? "NEUTRAL" : "DISLIKE";
}

const LINK = "inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-[13.5px] font-medium text-white/80 underline decoration-white/35 underline-offset-[3px] hover:text-white";

/**
 * «Как вам …?» on the activity cover: a star tap counts the visit; the review is
 * written in ReviewSheet.
 */
function FeedbackCard({
  base,
  feedbackV1,
  todayIso,
  onChanged,
  onDismiss,
}: {
  base: Current;
  feedbackV1: boolean;
  todayIso: string;
  onChanged: () => void;
  onDismiss: (snooze: boolean, activeCardId: string) => void;
}) {
  // После первой звезды визит засчитан: карточка переходит в режим «оценка» без перезагрузки ленты.
  const [override, setOverride] = useState<Current | null>(null);
  const current = override ?? base;
  const counted = current.kind !== "ask";
  const [rating, setRating] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<"PENDING" | "PUBLISHED" | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);

  if (hidden) return null;

  async function rate(value: number) {
    if (busy) return;
    setRating(value);
    if (current.kind === "booking") {
      setReviewOpen(true);
      return;
    }
    // The private reaction is written once (feedback v1 lets it follow the stars).
    if (saved && !feedbackV1) return;
    setBusy(true);
    let experienceId = current.kind === "rate" ? current.experienceId : "";
    if (current.kind === "ask") {
      const experience = await postExperienceAttendance(current.planItemId, "ATTENDED");
      if (!experience) {
        setBusy(false);
        setRating(0);
        toast.error("Не получилось сохранить посещение");
        return;
      }
      if (!experience.canCorrectAttendance) {
        setHidden(true);
        onChanged();
        return;
      }
      experienceId = experience.id;
      setOverride({ kind: "rate", experienceId, title: current.title, plannedDate: current.plannedDate, imageUrl: current.imageUrl, canCorrectAttendance: true });
    }
    const result = await postExperienceFeedback(experienceId, sentimentOf(value), "", value);
    setBusy(false);
    if (result !== "ok") {
      toast.error("Не получилось сохранить оценку. Попробуйте ещё раз.");
      return;
    }
    setSaved(true);
  }

  async function skip() {
    if (current.kind !== "ask" || busy) return;
    setBusy(true);
    const experience = await postExperienceAttendance(current.planItemId, "NOT_ATTENDED");
    setBusy(false);
    if (!experience) {
      toast.error("Не получилось сохранить ответ");
      return;
    }
    setHidden(true);
    toast.success("Хорошо, вопрос убрали");
    onChanged();
  }

  // Own unrated ATTENDED visits can still be corrected before a rating is saved.
  async function correctAttendance() {
    if (current.kind !== "rate" || current.canCorrectAttendance === false || busy || saved) return;
    setBusy(true);
    const ok = await patchExperienceAttendanceCorrection(current.experienceId);
    setBusy(false);
    if (!ok) {
      toast.error("Не получилось изменить посещение. Попробуйте ещё раз.");
      return;
    }
    setHidden(true);
    toast.success("Отметили, что вы не были");
    onChanged();
  }

  return (
    <>
      <section className="relative isolate flex h-full min-h-[300px] flex-col justify-end gap-2 overflow-hidden rounded-[24px] bg-[#4A4A4A] p-4 text-white" aria-label="Как прошло?">
        {current.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- covers may live on hosts outside the Next/Image allowlist.
          <img src={current.imageUrl} alt="" loading="lazy" className="absolute inset-0 -z-20 h-full w-full object-cover" />
        ) : null}
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/45 to-black/25" />
        <button
          type="button"
          aria-label="Закрыть вопрос о посещении"
          title={saved ? "Закрыть" : "Напомнить завтра"}
          disabled={busy}
          onClick={() => onDismiss(!saved, cardId(current))}
          className="absolute right-2.5 top-2.5 flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-white/15 backdrop-blur-md hover:bg-white/25 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <CloseIcon className="h-5 w-5" />
        </button>
        <p className="mb-auto pr-12 pt-1 text-[13px] text-white/80">
          {counted ? "Вы были" : "Были ли вы"} · {formatPlannedDay(current.plannedDate, todayIso).toLowerCase()}
        </p>
        <h4 className="mt-6 text-[19px] font-semibold leading-[1.25] tracking-[-.01em] text-white [text-shadow:0_1px_8px_rgb(0_0_0/.45)]">Как вам {current.title}?</h4>
        <StarRating value={rating} onChange={(value) => void rate(value)} disabled={busy || !!reviewStatus} />

        {reviewStatus ? (
          <p role="status" className="flex items-center gap-2 text-[14px] font-medium">
            <CheckIcon className="h-5 w-5 shrink-0" />
            {current.kind === "booking" ? "Спасибо за оценку" : reviewStatus === "PUBLISHED" ? "Отзыв опубликован" : "Отзыв отправлен на проверку"}
          </p>
        ) : (
          <>
            {saved ? <p role="status" className="text-[13px] text-white/80">Визит засчитан, оценка сохранена</p> : null}
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="h-12 w-full rounded-2xl bg-white/90 px-3.5 text-left text-[15px] text-[#6F675F] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]"
            >
              {current.kind === "booking" ? "Добавить комментарий" : "Написать отзыв"}
            </button>
            <div className="text-center">
              {current.kind === "ask" ? (
                <button type="button" disabled={busy} onClick={() => void skip()} className={LINK}>Мы не ходили</button>
              ) : current.kind === "rate" && !saved && current.canCorrectAttendance !== false ? (
                <button type="button" disabled={busy} onClick={() => void correctAttendance()} className={LINK}>Мы не ходили</button>
              ) : null}
            </div>
          </>
        )}
      </section>
      <ReviewSheet
        open={reviewOpen}
        isPrivate={current.kind === "booking"}
        onClose={() => setReviewOpen(false)}
        title={current.title}
        rating={rating}
        onRate={(value) => void rate(value)}
        busy={busy}
        canSend={rating > 0 && (current.kind === "booking" || (current.kind === "rate" && saved))}
        send={(text) => current.kind === "booking"
          ? postBookingFeedback(current.bookingId, rating, text)
          : postPublicReview({ experienceId: current.kind === "rate" ? current.experienceId : "" }, rating, text)}
        onSent={(status) => {
          setReviewStatus(status);
          hideTimer.current = setTimeout(() => {
            setHidden(true);
            onChanged();
          }, 3000);
        }}
      />
    </>
  );
}

const MAX_CARDS = 5;

/**
 * Лента карточек «Как вам …?» (по одной на визит, ждущий оценки) + карточка «Все визиты».
 * Точки под лентой показывают текущую карточку.
 */
export function PlanFeedbackCard({
  feed,
  todayIso,
  onChanged,
  onOpenVisits,
  bookings = [],
}: {
  /** Завершённые записи без отзыва — в той же ленте. */
  bookings?: FeedbackBooking[];
  feed: PlanExperienceFeed | null;
  todayIso: string;
  onChanged: () => void;
  onOpenVisits: () => void;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const bookingIds = bookings.map((row) => row.id).join(",");
  // A dismissed pending question stays out of the modal for the next 24h.
  useEffect(() => {
    const ids = [
      ...(feed?.awaitingFeedback ?? []).map((row) => `r:${row.id}`),
      ...(feed?.pending ?? []).map((row) => `a:${row.planItemId}`),
      ...bookingIds.split(",").filter(Boolean).map((id) => `b:${id}`),
    ];
    const snoozed = ids.filter((id) => {
      try {
        return Number(window.localStorage.getItem("mamago:plan-feedback-snooze:" + id)) > Date.now();
      } catch {
        return false;
      }
    });
    if (snoozed.length === 0) return;
    const timer = window.setTimeout(() => {
      setHidden((current) => Array.from(new Set([...current, ...snoozed])));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [feed, bookingIds]);
  // Одно посещение спрашиваем один раз: запись важнее отметки из плана.
  const booked = new Set(bookings.map((row) => row.title.trim().toLowerCase()));
  const notBooked = (row: { title: string }) => !booked.has(row.title.trim().toLowerCase());
  const cards: Array<{ id: string; base: Current }> = [
    ...bookings.map((row) => ({
      id: `b:${row.id}`,
      base: { kind: "booking", bookingId: row.id, title: row.title, plannedDate: row.date, imageUrl: row.imageUrl } as Current,
    })),
    ...(feed?.awaitingFeedback ?? []).filter(notBooked).map((row) => ({
      id: `r:${row.id}`,
      base: {
        kind: "rate",
        experienceId: row.id,
        title: row.title,
        plannedDate: row.plannedDate,
        imageUrl: row.imageUrl,
        canCorrectAttendance: row.canCorrectAttendance,
      } as Current,
    })),
    ...(feed?.pending ?? []).filter(notBooked).map((row) => ({
      id: `a:${row.planItemId}`,
      base: { kind: "ask", planItemId: row.planItemId, title: row.title, plannedDate: row.plannedDate, imageUrl: row.imageUrl } as Current,
    })),
  ]
    .filter((card) => !hidden.includes(card.id))
    .slice(0, MAX_CARDS);
  // With no active feedback cards, render nothing. Visit history stays accessible via the plan's history link.
  if (cards.length === 0) return null;
  const feedbackV1 = feed?.feedbackV1Enabled === true;

  return (
    <div className="mb-3">
      <div
        onScroll={(event) => setIndex(Math.round(event.currentTarget.scrollLeft / 310))}
        className="-mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-5 [scrollbar-width:none] md:-mx-0 md:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {cards.map((card) => (
          <div key={card.id} className="w-[300px] shrink-0 snap-start scroll-ml-5">
            <FeedbackCard
              base={card.base}
              feedbackV1={feedbackV1}
              todayIso={todayIso}
              onChanged={() => {
                setHidden((list) => [...list, card.id]);
                onChanged();
              }}
              onDismiss={(snooze, activeCardId) => {
                if (snooze) {
                  try {
                    const until = String(Date.now() + 86400000);
                    // An "ask" card may become a "rate" card after confirming
                    // attendance. Snooze both identities to survive a reload.
                    for (const id of new Set([card.id, activeCardId])) {
                      window.localStorage.setItem("mamago:plan-feedback-snooze:" + id, until);
                    }
                  } catch {
                    // Closing must still work if storage is unavailable.
                  }
                }
                setHidden((list) => [...list, card.id]);
                // Attendance and/or feedback was persisted: update the visits
                // history even if the user closes before auto-hide fires.
                if (activeCardId.startsWith("r:")) onChanged();
              }}
            />
          </div>
        ))}
        <button
          type="button"
          onClick={onOpenVisits}
          className="flex w-[150px] shrink-0 snap-start flex-col items-start justify-center gap-2 rounded-[24px] border border-[var(--mp-line)] bg-[var(--mp-card)] px-[18px] py-4 text-left transition-colors hover:border-[var(--mp-tx)]"
        >
          <span className="flex h-[50px] w-[50px] items-center justify-center rounded-full border border-[var(--mp-line-strong)] bg-white text-[var(--mp-tx)]">
            <HistoryIcon className="h-[22px] w-[22px]" />
          </span>
          <b className="text-[15px] font-semibold text-[var(--mp-tx)]">Все визиты</b>
          <span className="text-[13px] text-[var(--mp-tx2)]">история →</span>
        </button>
      </div>
      {cards.length > 1 ? (
        <div className="mt-3 flex justify-center gap-[5px]" aria-hidden>
          {cards.map((card, i) => (
            <i key={card.id} className={cn("h-1.5 rounded-full transition-all", i === index ? "w-[22px] bg-[var(--mp-tx)]" : "w-1.5 bg-[var(--mp-line-strong)]")} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
