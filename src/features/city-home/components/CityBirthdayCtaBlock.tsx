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
    <div className={cn("flex items-center overflow-hidden rounded-[24px] bg-[#FFE8DC]", className)}>
      {/* Торт, шары и конфетти; анимация замирает при «уменьшить движение». */}
      {/* eslint-disable-next-line @next/next/no-img-element -- an animated SVG must not be optimised. */}
      <img src="/home/birthday-cake.svg" alt="" width={320} height={360} loading="lazy" className="ml-2 h-28 w-[100px] shrink-0 object-contain md:ml-5" />
      <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-3 py-5 pl-3 pr-4 md:flex-row md:py-4 md:pl-5 md:items-center md:justify-between md:pr-6">
        <h2 className="text-balance text-[19px] font-semibold leading-[1.2] tracking-[-0.015em] text-[#141210] lg:text-[22px]">
          Организовать День Рождения за 10 минут
        </h2>
        <Link
          href={href}
          className="inline-flex h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-primary px-5 text-[15px] font-semibold text-white"
        >
          Собрать праздник
        </Link>
      </div>
    </div>
  );
}
