import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { canOptimizeWithNextImage } from "@/lib/media/nextImagePolicy";
import { ReputationLine } from "@/components/reputation/ReputationLine";
import { DISCUSSIONS_COUNT } from "@/features/discussions/count";

export function JournalCard({ href, title, imageUrl, categoryLabel, tone = 0, homeCard = false }: {
  href: string; title: string; imageUrl?: string | null; categoryLabel?: string | null; geographyLabel?: string | null;
  readTime?: number | null; tone?: number; homeCard?: boolean;
}) {
  return (
            <Link
              href={href}
              className={cn(
                "block transition-colors group",
                homeCard ? "bg-transparent" : "rounded-2xl bg-white p-3 hover:bg-neutral-50/80",
              )}
            >
              <div
                className={cn(
                  "relative w-full mb-3 overflow-hidden bg-gradient-to-br",
                  homeCard ? "rounded-[18px]" : "aspect-square rounded-xl",
                  [
                    "from-[#F2C8A7] to-[#E89460]",
                    "from-[#CDE3D6] to-[#9CC1AC]",
                    "from-[#F6D567] to-[#E8B935]",
                    "from-[#E6DBC8] to-[#C9BCA0]",
                  ][tone % 4],
                )}
                style={homeCard ? { aspectRatio: "1 / 1" } : undefined}
              >
                {imageUrl && canOptimizeWithNextImage(imageUrl) ? (
                  <Image
                    src={imageUrl}
                    alt={title}
                    fill
                    sizes="(min-width: 1600px) 320px, (min-width: 1024px) 26vw, (min-width: 640px) 44vw, 78vw"
                    quality={85}
                    className="object-cover"
                  />
                ) : imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- unknown external hosts are intentionally outside the Next/Image allowlist.
                  <img
                    src={imageUrl}
                    alt={title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </div>
              <div className="mb-1.5 flex items-center gap-2">
                {categoryLabel && (
                  <p className="min-w-0 truncate text-[10px] font-medium uppercase tracking-[0.14em] text-[rgba(20,18,16,0.55)]">
                    {categoryLabel}
                  </p>
                )}
              </div>
              <p className={cn(
                  "font-semibold text-neutral-900 transition-colors duration-150 group-hover:text-primary",
                  homeCard
                    ? "line-clamp-2 text-[15px] leading-[1.3] tracking-[-0.01em]"
                    : "line-clamp-3 text-sm leading-snug",
                )}>
                {title}
              </p>
              <ReputationLine compact discussionsCount={DISCUSSIONS_COUNT} className="mt-1.5" />
            </Link>
  );
}

const JOURNAL_TONES = [
  "from-[#F2C8A7] to-[#E89460]",
  "from-[#CDE3D6] to-[#9CC1AC]",
  "from-[#F6D567] to-[#E8B935]",
  "from-[#E6DBC8] to-[#C9BCA0]",
];

/** Phone list row: square 120px cover on the left, text on the right (home «Статьи и обзоры»). No reading time on phones. */
export function JournalListRow({ href, title, imageUrl, categoryLabel, tone = 0 }: {
  href: string; title: string; imageUrl?: string | null; categoryLabel?: string | null; tone?: number;
}) {
  return (
    <Link href={href} className="group flex items-start gap-4 py-4">
      <div className={cn("relative h-[120px] w-[120px] shrink-0 overflow-hidden rounded-[14px] bg-gradient-to-br", JOURNAL_TONES[tone % 4])}>
        {imageUrl && canOptimizeWithNextImage(imageUrl) ? (
          <Image src={imageUrl} alt="" fill sizes="120px" quality={80} className="object-cover" />
        ) : imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- unknown external hosts are intentionally outside the Next/Image allowlist.
          <img src={imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        {categoryLabel ? (
          <p className="mb-1.5 truncate text-[10px] font-medium uppercase tracking-[0.14em] text-[rgba(20,18,16,0.55)]">
            {categoryLabel}
          </p>
        ) : null}
        <p className="line-clamp-3 text-[16px] font-semibold leading-[1.3] tracking-[-0.01em] text-neutral-900 transition-colors duration-150 group-hover:text-primary">
          {title}
        </p>
        <ReputationLine compact discussionsCount={DISCUSSIONS_COUNT} className="mt-1.5" />
      </div>
    </Link>
  );
}
