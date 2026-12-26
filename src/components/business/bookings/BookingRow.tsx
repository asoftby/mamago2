import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONE = { alert: "text-[#C2410C]", success: "text-[#1E7A46]", muted: "text-[#6F675F]" };

/** Строка записи — одна и та же во «Входящих» и в календаре: плашка, название, состав, что происходит. */
export function BookingRow({
  tile, title, details, hint, tone = "muted", onOpen, children, ...rest
}: {
  /** Крупное и мелкое в плашке слева: число и месяц или время. */
  tile: { main: ReactNode; sub?: ReactNode };
  title: string;
  details?: ReactNode;
  hint: ReactNode;
  tone?: keyof typeof TONE;
  /** Нажатие по всей строке. */
  onOpen?: () => void;
  /** Действия и дополнения под строкой. */
  children?: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, "title">) {
  return (
    <article className="relative py-3" {...rest}>
      {onOpen ? (
        <button type="button" onClick={onOpen} aria-label={`Открыть: ${title}`}
          className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]" />
      ) : null}
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#F6F1E9] leading-none">
          <span className={cn("font-semibold text-[#141210]", tile.sub ? "text-[22px]" : "text-[17px]")}>{tile.main}</span>
          {tile.sub ? <span className="mt-1 text-[12px] text-[#6F675F]">{tile.sub}</span> : null}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[16px] font-semibold text-[#141210]">{title}</h3>
          {details ? <p className="text-[13px] text-[#6F675F]">{details}</p> : null}
          <p className={cn("text-[13px] font-medium", TONE[tone])}>{hint}</p>
        </div>
      </div>
      {children}
    </article>
  );
}
