export function formatPublicReviewDate(value: string | Date) {
  return new Date(value).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Minsk" });
}

/** Presentation only; callers must enforce public eligibility before rendering. */
export function EventFeedbackReviewCard({ text, date, rating }: { text: string; date: string; rating: number }) {
  return (
    <article className="space-y-3 rounded-2xl border border-border p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <div aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted font-medium">М</div>
        <div className="min-w-0">
          <p className="text-sm font-semibold">Пользователь mamaGo</p>
          <p className="text-xs text-muted-foreground">{date}</p>
        </div>
      </div>
      <p className="text-sm font-medium" aria-label={`Оценка ${rating} из 5`}><span aria-hidden>★</span> {rating}/5</p>
      {text ? <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{text}</p> : null}
    </article>
  );
}
