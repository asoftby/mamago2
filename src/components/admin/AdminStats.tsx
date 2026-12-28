import Link from "next/link";
import { cn } from "@/lib/utils";

export type AdminStat = {
  label: string;
  value: React.ReactNode;
  href?: string;
  /** Цвет только для того, что требует действия. */
  alert?: boolean;
};

/** Цифры раздела одной плотной карточкой вместо сетки из отдельных. */
export function AdminStats({ items, className }: { items: AdminStat[]; className?: string }) {
  return (
    <dl className={cn("flex flex-wrap gap-px overflow-hidden rounded-2xl border border-[#ECE6DD] bg-[#ECE6DD]", className)}>
      {items.map((item) => {
        const body = (
          <>
            <dt className="text-[13px] leading-4 text-[#6F675F]">{item.label}</dt>
            <dd className={cn("mt-1 text-lg font-semibold", item.alert ? "text-red-700" : "text-[#141210]")}>{item.value}</dd>
          </>
        );
        return (
          <div key={item.label} className="grow basis-[calc(50%-1px)] bg-white sm:basis-40">
            {item.href ? <Link href={item.href} className="block h-full px-4 py-3 hover:bg-[#FBF8F4]">{body}</Link> : <div className="px-4 py-3">{body}</div>}
          </div>
        );
      })}
    </dl>
  );
}
