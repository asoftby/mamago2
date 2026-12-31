import { AlertTriangle, Check } from "@/components/icons/solar";
import { scoreArticleSeo, type ArticleSeoInput } from "@/features/admin/seo/lib/articleSeoScore";
import { cn } from "@/lib/utils";

/** SEO-оценка статьи: считается в браузере, ничего не сохраняет и не запрашивает. */
export function ArticleSeoScore(input: ArticleSeoInput) {
  const { score, checks } = scoreArticleSeo(input);
  const failed = checks.filter((check) => !check.passed);
  const tone = score >= 80 ? "bg-[var(--success-hover)]" : score >= 50 ? "bg-[var(--warning-hover)]" : "bg-red-600";

  return (
    <div className="space-y-3 rounded-xl bg-muted/25 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">SEO-оценка</p>
        <p className="text-base font-semibold tabular-nums">{score} из 100</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={cn("h-full rounded-full transition-[width]", tone)} style={{ width: `${score}%` }} />
      </div>
      {failed.length ? (
        <ul className="space-y-2">
          {failed.map((check) => (
            <li key={check.id} className="flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-hover)]" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{check.label}</span>
                <span className="block text-xs text-muted-foreground">{check.hint}</span>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">+{check.points}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-sm">
          <Check className="h-4 w-4 text-[var(--success-hover)]" aria-hidden />
          Всё в порядке
        </p>
      )}
    </div>
  );
}
