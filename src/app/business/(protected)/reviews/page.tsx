"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ReviewReplyDialog } from "@/components/business/reviews/ReviewReplyDialog";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ReviewStars } from "@/components/ui/stars";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

interface Review {
  id: string;
  placeId: string;
  source: "MAMAGO" | "GOOGLE";
  authorName: string;
  rating: number;
  text: string | null;
  status: "PENDING" | "PUBLISHED" | "HIDDEN";
  createdAt: string;
  ownerReplyText: string | null;
  ownerReplyAuthorName: string | null;
  ownerReplyCreatedAt: string | null;
  targetType: "PLACE" | "OFFER";
  target: { title: string; href: string | null };
}

const FILTERS = [
  { value: "all", label: "Все" },
  { value: "false", label: "Без ответа" },
  { value: "true", label: "С ответом" },
] as const;

type Filter = (typeof FILTERS)[number]["value"];

const SOURCES = [
  { value: "all", label: "Все источники" },
  { value: "mamago", label: "mamaGo" },
  { value: "google", label: "Google" },
] as const;
const STATUSES = [
  { value: "all", label: "Любой статус" },
  { value: "published", label: "Опубликованы" },
  { value: "hidden", label: "Скрыты" },
] as const;

const ACTION = "inline-flex min-h-11 items-center rounded-full bg-[#F6F1E9] px-4 text-[14px] font-semibold text-[#141210] disabled:opacity-60";
const date = (value: string) => new Date(value).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

export default function BusinessReviewsPage() {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [stats, setStats] = useState({ total: 0, withoutReply: 0, averageRating: 0 });
  const [filter, setFilter] = useState<Filter>("all");
  const [source, setSource] = useState("all");
  const [status, setStatus] = useState("all");
  const narrowed = source !== "all" || status !== "all";
  const [failed, setFailed] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [replyReview, setReplyReview] = useState<Review | null>(null);

  const loadReviews = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (filter !== "all") params.set("hasReply", filter);
      if (source !== "all") params.set("source", source);
      if (status !== "all") params.set("status", status);
      const response = await fetch(`/api/business/reviews${params.size ? `?${params}` : ""}`);
      const data = await response.json();
      if (!data.success) throw new Error("reviews");
      setReviews(data.data.reviews);
      setStats(data.data.stats);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [filter, source, status]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  async function deleteReply(reviewId: string) {
    if (!confirm("Удалить ответ?")) return;
    setDeleting(reviewId);
    try {
      const response = await fetch(`/api/business/reviews/place-reviews/${reviewId}/reply`, { method: "DELETE" });
      if (!response.ok) throw new Error("delete");
      await loadReviews();
    } catch {
      toast.error("Не удалось удалить ответ");
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <BusinessSectionHeader title="Отзывы" />

      {stats.total > 0 ? (
        <p className="text-[15px] text-[#6F675F]">
          <span className="text-[28px] font-bold text-[#141210]">{stats.averageRating.toFixed(1)}</span>
          <span aria-hidden className="ml-1 text-[20px] text-[#F5B301]">★</span>
          <span className="ml-3">Отзывов: {stats.total}</span>
        </p>
      ) : null}

      <div role="group" aria-label="Какие отзывы показать" className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((option) => (
          <button key={option.value} type="button" aria-pressed={filter === option.value}
            onClick={() => { setReviews(null); setFilter(option.value); }}
            className={cn("min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold", filter === option.value ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#141210]")}>
            {option.label}
            {option.value === "false" && stats.withoutReply > 0 ? ` ${stats.withoutReply}` : ""}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {([["Источник", SOURCES, source, setSource], ["Статус", STATUSES, status, setStatus]] as const).map(([label, options, value, change]) => (
          <Select key={label} value={value} onValueChange={(next) => { setReviews(null); change(next); }}>
            <SelectTrigger aria-label={label} className="min-h-11 w-auto min-w-[160px] flex-1 rounded-full border-0 bg-[#F6F1E9] px-4 text-[15px] font-semibold text-[#141210] sm:flex-none"><SelectValue /></SelectTrigger>
            <SelectContent>
              {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
            </SelectContent>
          </Select>
        ))}
      </div>

      {failed ? <p role="alert" className="py-10 text-center text-[15px] text-[#9B1C31]">Не удалось загрузить отзывы. Обновите страницу.</p> : null}
      {!failed && !reviews ? <p className="py-10 text-center text-[15px] text-[#8a8179]">Загружаем…</p> : null}
      {!failed && reviews?.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-[#8a8179]">
          {narrowed ? "По этим фильтрам отзывов нет." : filter === "all" ? "Отзывов пока нет. Они появятся здесь." : filter === "false" ? "На все отзывы отвечено." : "Ответов пока нет."}
        </p>
      ) : null}

      <ul className="divide-y divide-[#EFE9DF]">
        {!failed && reviews?.map((review) => {
          const answerable = review.source === "MAMAGO" && review.status === "PUBLISHED";
          return (
            <li key={review.id} className="space-y-2 py-4">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-[16px] font-semibold text-[#141210]">{review.authorName}</span>
                <ReviewStars rating={review.rating} />
              </div>
              <p className="text-[13px] text-[#8a8179]">
                {review.target.href ? (
                  <Link href={review.target.href} target="_blank" className="underline-offset-2 hover:underline">{review.target.title}</Link>
                ) : review.target.title}
                {review.targetType === "OFFER" ? " · Предложение" : ""}
                {" · "}{date(review.createdAt)}
                {review.source === "GOOGLE" ? " · Google" : ""}
                {review.status === "HIDDEN" ? " · Скрыт модератором" : review.status === "PENDING" ? " · На модерации" : ""}
              </p>
              {review.text ? <p className="whitespace-pre-line text-[15px] leading-snug text-[#141210]">{review.text}</p> : null}
              {review.ownerReplyText ? (
                <div className="rounded-[20px] bg-[#F6F1E9] p-4">
                  <p className="text-[13px] font-semibold text-[#0369A1]">Ваш ответ</p>
                  <p className="mt-1 whitespace-pre-line text-[15px] leading-snug text-[#141210]">{review.ownerReplyText}</p>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2 pt-1">
                {answerable && !review.ownerReplyText ? (
                  <button type="button" onClick={() => setReplyReview(review)} className="inline-flex min-h-11 items-center rounded-full bg-[#0369A1] px-5 text-[14px] font-semibold text-white">Ответить</button>
                ) : null}
                {answerable && review.ownerReplyText ? (
                  <>
                    <button type="button" onClick={() => setReplyReview(review)} className={ACTION}>Изменить</button>
                    <button type="button" disabled={deleting === review.id} onClick={() => void deleteReply(review.id)} className={cn(ACTION, "bg-transparent text-[#9B1C31]")}>Удалить ответ</button>
                  </>
                ) : null}
                {review.source === "GOOGLE" ? (
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(review.target.title)}`} target="_blank" rel="noopener noreferrer" className={ACTION}>Ответить в Google</a>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      {replyReview ? (
        <ReviewReplyDialog review={replyReview} onClose={() => setReplyReview(null)} onSaved={() => { setReplyReview(null); void loadReviews(); }} />
      ) : null}
    </div>
  );
}
