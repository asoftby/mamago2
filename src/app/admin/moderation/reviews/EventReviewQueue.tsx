"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EventFeedbackReviewCard, formatPublicReviewDate } from "@/components/event-page/EventFeedbackReviewCard";
import { Button } from "@/components/ui/button";
import type { ReviewAuthor } from "@/server/services/feedback/reviewAuthors";

const AUTHOR_STATUS: Record<string, string> = { LIMITED: "ограничен", SUSPENDED: "приостановлен", BANNED: "заблокирован" };

function AuthorLine({ author }: { author: ReviewAuthor | null }) {
  if (!author) return <p className="text-sm text-muted-foreground">Автор: аккаунт удалён</p>;
  const facts = [
    author.phone,
    `отзывов: ${author.reviews}`,
    author.rejected ? `отклонено: ${author.rejected}` : null,
    author.warnings ? `предупреждений: ${author.warnings}` : null,
    AUTHOR_STATUS[author.status],
  ].filter(Boolean);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm">
      <span className="font-medium">Автор: {author.name}</span>
      <span className="text-muted-foreground">· {facts.join(" · ")}</span>
      <Link href={`/admin/users/${author.id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
        Профиль →
      </Link>
    </p>
  );
}

const STATUS_LABELS = {
  PENDING: "На модерации",
  DRAFT: "Черновики",
  PUBLISHED: "Опубликованные",
  REJECTED: "Отклонённые",
} as const;
type Status = keyof typeof STATUS_LABELS;
type Review = {
  id: string;
  text: string;
  createdAt: string;
  displayDate: string;
  version: string;
  status: Status;
  rating: number;
  rejectionReason: string | null;
  phoneVerified: boolean;
  eventTitle: string;
  author: ReviewAuthor | null;
  visitStatus: "NONE" | "SELF_REPORTED" | "VERIFIED";
};
type Result = { reviews: Review[]; page: number; pageSize: number; total: number; pendingCount: number };

export function EventReviewQueue({ targetType = "EVENT" }: { targetType?: "EVENT" | "PLACE" | "OFFER" }) {
  const [status, setStatus] = useState<Status>("PENDING");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState(false);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function moderate(id: string, version: string, action: "publish" | "reject") {
    if (busy) return;
    setBusy(id); setActionError(false);
    try {
      const res = await fetch(`/api/admin/moderation/reviews/event-reviews/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action === "publish" ? { action, version } : { action, version, reason }) });
      if (!res.ok) throw new Error("moderation");
      setRejectId(null); setReason(""); setData(null); setPage(1); setRetry(n => n + 1);
    } catch { setActionError(true); } finally { setBusy(null); }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/moderation/reviews/event-reviews?status=${status}&page=${page}&targetType=${targetType}`, {
      signal: controller.signal, cache: "no-store",
    }).then(async (res) => {
      if (!res.ok) throw new Error("load");
      const next = await res.json() as Result;
      if (!controller.signal.aborted) setData(next);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [status, page, retry, targetType]);

  function changePage(next: number) {
    setData(null);
    setFailed(false);
    setPage(next);
  }

  return (
    <section className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Публичные оценки и отзывы с подтверждённым телефоном и согласием автора. Личные комментарии не публикуются.
      </p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(STATUS_LABELS) as Status[]).map((key) => (
          <Button key={key} type="button" variant={status === key ? "default" : "outline"} onClick={() => {
            if (key === status) return;
            setData(null);
            setFailed(false);
            setStatus(key);
            setPage(1);
          }}>
            {STATUS_LABELS[key]}{key === "PENDING" && data ? ` (${data.pendingCount})` : ""}
          </Button>
        ))}
      </div>
      {actionError ? <p role="alert" className="text-destructive">Не удалось изменить статус. Обновите список и повторите.</p> : null}
      {failed ? (
        <div role="alert" className="space-y-2">
          <p>Не удалось загрузить отзывы.</p>
          <Button type="button" variant="outline" onClick={() => { setFailed(false); setRetry((n) => n + 1); }}>Повторить</Button>
        </div>
      ) : !data ? <p>Загрузка…</p> : data.reviews.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-muted-foreground">Отзывов с этим статусом нет</p>
      ) : (
        <>
          {data.reviews.map((review) => (
            <article key={review.id} className="space-y-3 rounded-xl border p-4">
              <h2 className="t-section">{review.eventTitle}</h2>
              <p className="text-sm text-muted-foreground">
                {STATUS_LABELS[review.status]} · {review.phoneVerified ? "Телефон подтверждён" : "Телефон не подтверждён"} · {review.visitStatus === "VERIFIED" ? "Визит подтверждён" : review.visitStatus === "SELF_REPORTED" ? "Посещение отмечено пользователем" : "Посещение не подтверждено"}
              </p>
              <AuthorLine author={review.author} />
              <p className="text-xs font-medium text-muted-foreground">Предпросмотр карточки отзыва</p>
              <EventFeedbackReviewCard text={review.text} date={formatPublicReviewDate(review.displayDate)} rating={review.rating} />
              {review.rejectionReason ? <p className="text-sm">Причина: {review.rejectionReason}</p> : null}
              {(review.status === "PENDING" || review.status === "PUBLISHED") ? <div className="flex flex-wrap gap-2">
                {review.status === "PENDING" ? <Button disabled={busy !== null} onClick={() => void moderate(review.id, review.version, "publish")}>Опубликовать</Button> : null}
                <Button variant="outline" disabled={busy !== null} onClick={() => { setRejectId(review.id); setReason(""); }}>{review.status === "PUBLISHED" ? "Снять с публикации" : "Отклонить"}</Button>
                {rejectId === review.id ? <div className="w-full space-y-2"><textarea aria-label="Причина отклонения" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} className="w-full rounded-lg border p-2" /><Button variant="outline" disabled={busy !== null || !reason.trim()} onClick={() => void moderate(review.id, review.version, "reject")}>Подтвердить отклонение</Button></div> : null}
              </div> : null}
            </article>
          ))}
        </>
      )}
      {data && (page > 1 || data.total > page * data.pageSize) && (
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" disabled={page === 1} onClick={() => changePage(page - 1)}>Назад</Button>
          <span className="text-sm">Страница {page}</span>
          <Button type="button" variant="outline" disabled={data.total <= page * data.pageSize} onClick={() => changePage(page + 1)}>Далее</Button>
        </div>
      )}
    </section>
  );
}
