"use client";

interface BusinessSectionHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** Цвет eyebrow: 'default' (серый) или 'primary' */
  eyebrowVariant?: "default" | "primary";
  /** @deprecated Ignored: «назад» — это крошки в BusinessShell. */
  showBack?: boolean;
  /** @deprecated Ignored. */
  backFallbackHref?: string;
}

export function BusinessSectionHeader({
  eyebrow,
  title,
  description,
  actions,
  eyebrowVariant = "default",
}: BusinessSectionHeaderProps) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0 max-w-3xl">
        {eyebrow && eyebrowVariant === "primary" ? (
          <p className="mb-1 text-sm font-semibold text-[#0369A1]">{eyebrow}</p>
        ) : null}
        <h1 className="t-page text-[#141210]">{title}</h1>
        {description ? <p className="mt-1.5 text-sm leading-relaxed text-[#6F675F]">{description}</p> : null}
      </div>
      {actions ? <div className="w-full shrink-0 md:w-auto">{actions}</div> : null}
    </div>
  );
}
