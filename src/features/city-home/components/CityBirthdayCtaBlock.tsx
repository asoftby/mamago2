import Link from "next/link";
import { cn } from "@/lib/utils";
import { getBirthdayBuilderHref } from "@/lib/birthday/getBirthdayBuilderHref";

type CityBirthdayCtaBlockProps = {
  /** Целевой сценарий дня рождения (публичный конструктор) */
  href?: string;
  className?: string;
};

export function CityBirthdayCtaBlock({
  href = getBirthdayBuilderHref(),
  className,
}: CityBirthdayCtaBlockProps) {
  return (
    <div className={cn("rounded-[24px] bg-[#F6F1E9] p-5 sm:p-7", className)}>
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h2 className="text-[21px] font-semibold leading-[1.2] tracking-[-0.015em] text-[#141210] sm:text-[26px]">
            Организовать День Рождения за 10 минут
          </h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[#5C544B]">
            Площадка, анимация, торт, декор и другие штуковины — в одном конструкторе легко и просто
          </p>
        </div>
        <Link
          href={href}
          className="inline-flex h-[52px] shrink-0 items-center justify-center rounded-full bg-primary px-7 text-[15px] font-semibold text-white"
        >
          Собрать праздник
        </Link>
      </div>
    </div>
  );
}
