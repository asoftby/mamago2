"use client";

import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";
import { RichContentRenderer } from "@/components/content/RichContentRenderer";
import { cn } from "@/lib/utils";

interface PlaceAboutSectionProps {
  description: string;
  yearFounded?: number;
  ageRange?: string;
  format?: string;
  categories?: string[];
}

export function PlaceAboutSection({
  description,
  yearFounded,
  ageRange,
  format,
  categories,
}: PlaceAboutSectionProps) {
  const chips = [
    ...(categories ?? []),
    ageRange ? `${ageRange}` : null,
    format ?? null,
    yearFounded ? `с ${yearFounded}` : null,
  ].filter(Boolean) as string[];

  const hasContent =
    description.trim().length > 0 || chips.length > 0;

  if (!hasContent) return null;

  return (
    <section className="bg-white py-5">
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-7">
        <h2 className={`mb-4 ${BLOCK_HEADING}`}>О месте</h2>
        <div className="max-w-[720px]">
          {description.trim().length > 0 && (
            <div className="place-about-desc">
              <RichContentRenderer
                html={description}
                className={cn(
                  "prose-gray max-w-none mb-0",
                  "text-[17px] leading-[1.55] tracking-[-0.005em] sm:text-[19px] sm:leading-[1.5]",
                  "prose-p:text-[17px] prose-p:leading-[1.55] prose-p:text-[#141210] sm:prose-p:text-[19px] sm:prose-p:leading-[1.5]",
                  "prose-headings:text-[#141210] prose-strong:text-[#141210]",
                )}
              />
              <style>{`.place-about-desc p { margin-top: 1.8rem !important; margin-bottom: 1.8rem !important; } .place-about-desc p:first-child { margin-top: 0 !important; } .place-about-desc p:last-child { margin-bottom: 0 !important; }`}</style>
            </div>
          )}

          {chips.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {chips.map((chip, i) => (
                <span key={i} className="inline-flex h-9 items-center rounded-full bg-[#F6F1E9] px-4 text-[14px] text-[#141210]">
                  {chip}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
