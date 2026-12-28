import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { formatPrice } from "@/lib/formatters/format-price";
import Link from "next/link";

export type DashboardBilling = {
  plan: { name: string; validity: string | null; action: string };
  balance: number;
};

const LABEL = "text-[13px] text-[#6F675F]";
const VALUE = "text-[22px] font-semibold tabular-nums text-[#141210]";

/** Тариф и рекламный бюджет — разные деньги, поэтому две отдельные части. */
export function DashboardBillingBlock({ billing, planHref, balanceHref }: { billing: DashboardBilling; planHref: string; balanceHref: string }) {
  const { plan, balance } = billing;
  const free = plan.name === "FREE";

  return (
    <section aria-label="Тариф и рекламный бюджет" className="divide-y divide-[#ECE6DD] rounded-[20px] bg-[#F6F1E9] px-5">
      <div className="py-4">
        <h2 className={LABEL}>Тариф</h2>
        <p className={VALUE}>{free ? "Free" : plan.name}</p>
        {plan.validity ? <p className={LABEL}>{plan.validity}</p> : null}
        <Link
          href={planHref}
          className="mt-3 flex h-12 items-center justify-center rounded-full bg-white text-[16px] font-semibold text-[#0369A1] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
        >
          {free ? "Перейти на PRO" : plan.action}
        </Link>
      </div>
      <div className="flex items-center justify-between gap-3 py-4">
        <div>
          <h2 className={LABEL}>Рекламный бюджет</h2>
          <p className={VALUE}>{renderCurrencyText(formatPrice(balance, { hideZero: true }), { iconSize: "digit" })}</p>
        </div>
        <Link href={balanceHref} className="shrink-0 py-2 text-[16px] font-semibold text-[#0369A1]">Пополнить</Link>
      </div>
    </section>
  );
}
