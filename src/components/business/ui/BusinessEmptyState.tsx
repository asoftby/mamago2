import Link from "next/link";
import { Plus } from "lucide-react";
import { BusinessSurfaceCard } from "./BusinessSurfaceCard";

interface BusinessEmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  ctaLabel?: string;
  ctaHref?: string;
  secondaryText?: string;
}

export function BusinessEmptyState({
  icon,
  title,
  description,
  ctaLabel,
  ctaHref,
  secondaryText,
}: BusinessEmptyStateProps) {
  return (
    <BusinessSurfaceCard className="border-dashed border-[#CFC8BF]/90 p-10 text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[#ECE6DD] bg-[#FBF8F4] text-[#8B837A]">
        {icon}
      </div>
      <h3 className="mt-5 text-xl font-semibold tracking-tight text-[#141210]">
        {title}
      </h3>
      <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-[#5C544B]">
        {description}
      </p>
      {ctaLabel && ctaHref ? (
        <div className="mt-7">
          <Link
            href={ctaHref}
            className="inline-flex items-center gap-2 rounded-[22px] bg-[#0369A1] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#075985]"
          >
            {ctaLabel}
            <Plus className="h-4 w-4" strokeWidth={2.5} />
          </Link>
        </div>
      ) : null}
      {secondaryText ? (
        <p className="mt-4 text-xs leading-6 text-[#6F675F]">{secondaryText}</p>
      ) : null}
    </BusinessSurfaceCard>
  );
}
