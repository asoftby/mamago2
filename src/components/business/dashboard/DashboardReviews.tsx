"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReviewReplyDialog } from "@/components/business/reviews/ReviewReplyDialog";
import { ReviewStars } from "@/components/ui/stars";
import { DASHBOARD_PILL } from "@/components/business/dashboard/dashboardPill";

export type DashboardReviewsData = {
  total: number;
  averageRating: number;
  items: Array<{ id: string; authorName: string; rating: number; text: string | null; createdAt: Date; canReply: boolean; placeTitle: string }>;
};

const MUTED = "text-[13px] text-[#6F675F]";
const date = (d: Date) => new Date(d).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Minsk" });

/** Три последних отзыва; ответить можно прямо здесь. */
export function DashboardReviews({ data, href }: { data: DashboardReviewsData; href: string }) {
  const router = useRouter();
  const [replyTo, setReplyTo] = useState<DashboardReviewsData["items"][number] | null>(null);

  return (
    <section aria-labelledby="dashboard-reviews">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="dashboard-reviews" className="text-[21px] font-semibold text-[#141210]">
          Отзывы{" "}
          {data.total > 0 ? <small className={`font-normal ${MUTED}`}>{data.averageRating.toFixed(1).replace(".", ",")} из 5 · всего {data.total}</small> : null}
        </h2>
        <Link href={href} className="shrink-0 py-2 text-[15px] font-semibold text-[#0369A1]">Все</Link>
      </div>
      {data.items.length === 0 ? (
        <p className="py-2 text-[15px] text-[#6F675F]">Пока нет отзывов</p>
      ) : (
        <ul className="divide-y divide-[#ECE6DD]">
          {data.items.map((review) => (
            <li key={review.id} className="py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-[15px] font-semibold text-[#141210]">{review.authorName}</span>
                <ReviewStars rating={review.rating} />
              </div>
              <p className={`${MUTED}`}>
                {date(review.createdAt)} · {review.placeTitle}
              </p>
              {review.text ? <p className="mt-1 line-clamp-2 text-[15px] leading-snug text-[#141210]">{review.text}</p> : null}
              {review.canReply ? <button type="button" className={`mt-2 ${DASHBOARD_PILL}`} onClick={() => setReplyTo(review)}>Ответить</button> : null}
            </li>
          ))}
        </ul>
      )}
      {replyTo ? (
        <ReviewReplyDialog review={replyTo} onClose={() => setReplyTo(null)} onSaved={() => { setReplyTo(null); router.refresh(); }} />
      ) : null}
    </section>
  );
}
