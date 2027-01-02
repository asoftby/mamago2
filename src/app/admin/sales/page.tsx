import Link from "next/link";
import { isLate, salesDay, salesPath, salesTime } from "@/features/sales/model";
import { listSalesClients, loadSalesToday } from "@/server/services/sales/salesQueries";
import { adminPath } from "@/lib/routing/surface";
import { LogButton } from "./_components/LogButton";
import { OfferRow } from "./_components/OfferRow";
import { requireSalesAdmin } from "./_components/requireSalesAdmin";
import { SalesHeader } from "./_components/SalesHeader";
import { StageTag } from "./_components/StageTag";

export const dynamic = "force-dynamic";
export const metadata = { title: "Продажи" };

const list = "divide-y divide-[#ECE6DD] rounded-2xl border border-[#ECE6DD] bg-white";
const row = "flex flex-wrap items-center gap-x-4 gap-y-2 p-4";

export default async function SalesTodayPage() {
  await requireSalesAdmin();
  const [{ sections, endingPro }, need] = await Promise.all([loadSalesToday(), listSalesClients({ search: "", filter: "need", page: 1 })]);
  const { claim: claims } = need.counts;
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <SalesHeader tab="today" />
      {sections.length + endingPro.length + need.total + claims === 0 ? (
        <p className="rounded-2xl bg-[#F6F1E9] p-4 text-sm text-[#141210]">Дел пока нет. Добавьте клиента или откройте карточку из вкладки «Клиенты».</p>
      ) : null}
      {claims > 0 ? (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          Владельцы просят доступ к своим местам: {claims}. <Link href={adminPath("/moderation/claims")} className="underline">Проверить заявки</Link>
        </p>
      ) : null}
      {endingPro.length > 0 ? (
        <section aria-labelledby="sales-pro">
          <h2 id="sales-pro" className="t-section mb-3 text-[#141210]">Заканчивается PRO</h2>
          <ul className={list}>
            {endingPro.map((client) => (
              <li key={client.key} className={row}>
                <div className="min-w-0 flex-[1_1_240px]">
                  <Link href={salesPath(`/${client.key}`)} className="break-words text-sm font-semibold text-[#141210] hover:underline">{client.name}</Link>
                  <p className="text-sm text-[#6F675F]">PRO заканчивается: {salesDay(client.until)}. Предложите продлить.</p>
                </div>
                <LogButton clientKey={client.key} clientName={client.name} planned={false} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {sections.map((section) => (
        <section key={section.title} aria-label={section.title}>
          <h2 className="t-section mb-3 text-[#141210]">{section.title} <span className="text-[#6F675F]">{section.total}</span></h2>
          <ul className={list}>
            {section.cards.map((card) => (
              <li key={card.key} className={row}>
                <div className="min-w-0 flex-[1_1_240px]">
                  <Link href={salesPath(`/${card.key}`)} className="break-words text-sm font-semibold text-[#141210] hover:underline">{card.name}</Link>
                  <p className="break-words text-sm text-[#141210]">{card.next?.text ?? "Следующий шаг не назначен"}</p>
                  <p className="break-words text-xs text-[#6F675F]">
                    {card.next ? <span className={isLate(card.next.at) ? "text-red-700" : undefined}>{salesDay(card.next.at)}, {salesTime(card.next.at)}</span> : null}
                    {card.next && card.contact ? " · " : null}{card.contact}
                  </p>
                </div>
                <StageTag stage={card.stage} />
                <LogButton clientKey={card.key} clientName={card.name} planned={card.next !== null} />
              </li>
            ))}
          </ul>
          {section.total > section.cards.length ? <p className="mt-2 text-sm text-[#6F675F]">Показаны ближайшие {section.cards.length}.</p> : null}
        </section>
      ))}
      {need.total > 0 ? (
        <section aria-labelledby="sales-need">
          <h2 id="sales-need" className="t-section mb-3 text-[#141210]">Нужно предложение <span className="text-[#6F675F]">{need.total}</span></h2>
          <ul className={list}>{need.clients.slice(0, 5).map((client) => <OfferRow key={client.key} client={client} showStatus={false} />)}</ul>
          {need.total > 5 ? <p className="mt-2 text-sm"><Link href={salesPath("/clients")} className="text-[#141210] underline">Показать всех</Link></p> : null}
        </section>
      ) : null}
    </div>
  );
}
