"use client";

import Link from "next/link";
import { Zap } from "@/components/icons/solar";
import { BUSINESS_CTA_SOLID } from "@/components/business/ui/businessCta";
import { CreatePublicationQuickMenu } from "@/components/shared/CreatePublicationQuickMenu";
import { cn } from "@/lib/utils";
import { BUSINESS_DASHBOARD_MVP } from "@/config/businessDashboardMvp";

interface DashboardActionStackProps {
  promotionHref: string;
  hasPublications: boolean;
}

export function DashboardActionStack({
  promotionHref,
  hasPublications,
}: DashboardActionStackProps) {
  return (
    <div className="flex flex-col gap-2.5">
      {/* Primary: Create publication — reuses header + flow */}
      <CreatePublicationQuickMenu
        publicationMode="business"
        trigger={(onClick) => (
          <button
            type="button"
            data-business-tour-target="create-button"
            onClick={onClick}
            className={cn(
              "h-14 w-full px-5 text-base font-semibold transition active:scale-[0.98]",
              BUSINESS_CTA_SOLID,
            )}
          >
            Создать публикацию
          </button>
        )}
      />

      {/* Secondary: Promote */}
      {BUSINESS_DASHBOARD_MVP.businessPaidPromotionUiEnabled && (hasPublications ? (
        <Link
          href={promotionHref}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[22px] border border-[#ECE6DD] bg-white px-5 py-3 text-sm font-semibold text-[#141210] transition hover:bg-[#FBF8F4] hover:border-[#CFC8BF] active:scale-[0.98]"
        >
          <Zap className="h-4 w-4 text-amber-500" />
          История Promotion
        </Link>
      ) : (
        <div className="group relative">
          <button
            type="button"
            disabled
            className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-[22px] border border-[#ECE6DD] bg-[#FBF8F4] px-5 py-3 text-sm font-semibold text-[#8B837A]"
          >
            <Zap className="h-4 w-4 text-[#B5ADA3]" />
            Boost после публикации Offer
          </button>
          <div
            className={cn(
              "pointer-events-none absolute bottom-full left-1/2 mb-2 w-56 -translate-x-1/2 rounded-[18px]",
              "border border-[#ECE6DD] bg-white px-3 py-2.5 text-xs text-[#6F675F] shadow-lg",
              "opacity-0 transition-opacity group-hover:opacity-100",
            )}
          >
            First PROD: платный Boost доступен только для опубликованных Offers
          </div>
        </div>
      ))}
    </div>
  );
}
