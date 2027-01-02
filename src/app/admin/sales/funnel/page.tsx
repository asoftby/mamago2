import Link from "next/link";
import { salesDay, salesPath } from "@/features/sales/model";
import { formatAdminNumber } from "@/lib/admin/formatRu";
import { loadSalesFunnel } from "@/server/services/sales/salesQueries";
import { requireSalesAdmin } from "../_components/requireSalesAdmin";
import { SalesHeader } from "../_components/SalesHeader";
import { FunnelBoard } from "./FunnelBoard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Воронка" };

export default async function SalesFunnelPage() {
  await requireSalesAdmin();
  const { columns, stats } = await loadSalesFunnel();
  const lost = columns.find((column) => column.stage === "LOST")!;
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <SalesHeader tab="funnel" />
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[#ECE6DD] bg-[#ECE6DD] lg:grid-cols-4">
        {[
          ["контактов за 30 дней", formatAdminNumber(stats.contacts)],
          ["клиентов в работе", formatAdminNumber(stats.clients)],
          ["оплат PRO за 30 дней", formatAdminNumber(stats.payments)],
          ["ожидаем по открытым", `${formatAdminNumber(stats.expected)} BYN`],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end bg-white p-4">
            <dt className="text-xs text-[#6F675F]">{label}</dt>
            <dd className="t-page text-[#141210]">{value}</dd>
          </div>
        ))}
      </dl>
      <FunnelBoard columns={columns.filter((column) => column.stage !== "LOST")} />
      {lost.total > 0 ? (
        <section aria-labelledby="sales-lost">
          <h2 id="sales-lost" className="t-section mb-3 text-[#141210]">Отказы <span className="text-[#6F675F]">{lost.total}</span></h2>
          <ul className="divide-y divide-[#ECE6DD] rounded-2xl border border-[#ECE6DD] bg-white">
            {lost.cards.map((card) => (
              <li key={card.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4">
                <div className="min-w-0 flex-[1_1_240px]">
                  <Link href={salesPath(`/${card.key}`)} className="break-words text-sm font-semibold text-[#141210] hover:underline">{card.name}</Link>
                  <p className="text-sm text-[#6F675F]">{card.lostReason ?? "Причина не указана"}</p>
                </div>
                {card.next ? <span className="text-xs text-[#6F675F]">вернуться: {salesDay(card.next.at)}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
