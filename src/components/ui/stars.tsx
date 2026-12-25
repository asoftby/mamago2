/** Звёзды оценки: один вид и один цвет везде, где оценку ставят или показывают. */
import { StarBoldIcon, StarIcon } from "@/components/icons/solar";

function Star({ on, className }: { on: boolean; className: string }) {
  const Icon = on ? StarBoldIcon : StarIcon;
  return <Icon className={`${className} text-[#FFC412]`} />;
}

const FIVE = [1, 2, 3, 4, 5];

/** Выбор оценки. */
export function StarRating({ value, onChange, disabled }: {
  value: number;
  onChange: (rating: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex justify-center gap-1" role="group" aria-label="Оценка от 1 до 5">
      {FIVE.map((n) => (
        <button key={n} type="button" aria-label={`${n} из 5`} aria-pressed={value === n} disabled={disabled} onClick={() => onChange(n)}
          className="flex h-11 w-11 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]">
          <Star on={n <= value} className="h-8 w-8" />
        </button>
      ))}
    </div>
  );
}

/** Показ оценки в отзыве. */
export function ReviewStars({ rating, size = "h-4 w-4" }: { rating: number; size?: string }) {
  return (
    <span className="flex shrink-0 gap-0.5" role="img" aria-label={`Оценка ${rating} из 5`}>
      {FIVE.map((n) => <Star key={n} on={n <= Math.round(rating)} className={size} />)}
    </span>
  );
}
