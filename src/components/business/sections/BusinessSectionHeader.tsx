"use client";

import { BusinessBackButton } from "@/components/business/layout/BusinessBackButton";

interface BusinessSectionHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** Цвет eyebrow: 'default' (серый) или 'primary' */
  eyebrowVariant?: "default" | "primary";
  /** «Назад» в строке заголовка. false — для второго заголовка на том же экране. */
  showBack?: boolean;
  /** @deprecated Ignored — see showBack. */
  backFallbackHref?: string;
}

export function BusinessSectionHeader({
  eyebrow,
  title,
  description,
  actions,
  eyebrowVariant = "default",
  showBack = true,
}: BusinessSectionHeaderProps) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0 max-w-3xl">
        {eyebrow && eyebrowVariant === "primary" ? (
          <p className="mb-1 text-[13px] font-semibold text-[#0369A1]">{eyebrow}</p>
        ) : null}
        <div data-business-title={showBack || undefined} className="flex items-center gap-3">
          {showBack ? <BusinessBackButton /> : null}
          <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#141210] md:text-[32px]">
            {title}
          </h1>
        </div>
        {description ? <p className="mt-1.5 text-[15px] leading-relaxed text-[#6F675F]">{description}</p> : null}
      </div>
      {actions ? <div className="w-full shrink-0 md:w-auto">{actions}</div> : null}
    </div>
  );
}
