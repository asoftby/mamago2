import Link from "next/link";
import { ArrowUpRight, CreditCard, FileText, Headset, MapPin } from "@/components/icons/solar";
import { pastDueSubscription } from "@/features/work/client360Model";
import { formatAdminDate, formatAdminDateTime, formatAdminNumber } from "@/lib/admin/formatRu";
import { CONTRACT_STATUS_LABELS_RU, PLACEMENT_STATUS_LABELS_RU } from "@/lib/admin/labels.ru";
import prisma from "@/lib/prisma";
import { adminPath } from "@/lib/routing/surface";
import { getAdminProState } from "@/server/services/billing/adminPro.service";
import { ProButton } from "./ProButton";

const panel = "rounded-lg border border-gray-200 bg-white p-4 sm:p-5";
const muted = "text-xs font-medium uppercase tracking-wide text-gray-400";

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-4 text-sm text-gray-500">{children}</p>;
}

function Shortcut({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50">
      {children}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  );
}

/** Сводка по бизнесу: подписка, деньги, договоры, обращения, команда. Только администратору. */
export async function BusinessOverview({ id }: { id: string }) {
  const [client, offersCount, placesCount, eventsCount, supportThreads, supportTotal, openSupportCount, contracts, overdue, pro] = await Promise.all([
    prisma.business.findUniqueOrThrow({
      where: { id },
      select: {
        members: {
          where: { isActive: true },
          orderBy: { createdAt: "asc" },
          select: { id: true, role: true, title: true, user: { select: { email: true, displayName: true } } },
          take: 12,
        },
        commercialCounterparty: { select: { contactName: true, phoneE164: true } },
        billingAccount: {
          select: {
            status: true,
            currency: true,
            depositBalance: true,
          },
        },
        placements: {
          orderBy: { createdAt: "desc" },
          take: 3,
          select: { id: true, status: true, endsAt: true, plan: { select: { name: true } } },
        },
      },
    }),
    prisma.offer.count({ where: { place: { ownerBusinessId: id } } }),
    prisma.place.count({ where: { ownerBusinessId: id } }),
    // Те же события, что в таблице ниже: по владельцу бизнеса.
    prisma.activity.count({ where: { type: "EVENT", owner: { business: { id } } } }),
    prisma.supportThread.findMany({
      where: { businessId: id },
      orderBy: { lastMessageAt: "desc" },
      take: 5,
      select: { id: true, subject: true, status: true, lastMessageAt: true },
    }),
    prisma.supportThread.count({ where: { businessId: id } }),
    prisma.supportThread.count({ where: { businessId: id, status: { in: ["NEW", "IN_PROGRESS"] } } }),
    prisma.businessContract.findMany({
      where: { OR: [{ businessId: id }, { counterparty: { businessId: id } }] },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, contractNumber: true, status: true, startsAt: true, endsAt: true, totalAmount: true, currency: true },
    }),
    prisma.subscription.findFirst({
      where: { billingAccount: { businessId: id }, ...pastDueSubscription() },
      orderBy: [{ currentPeriodEnd: "desc" }, { id: "asc" }],
      select: { id: true },
    }),
    getAdminProState(id),
  ]);

  const account = client.billingAccount;
  const contact = client.commercialCounterparty;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        <section className={panel}>
          <div className="flex items-center justify-between text-gray-400"><span className={muted}>Подписка</span><CreditCard className="h-4 w-4" /></div>
          <div className="mt-2 font-semibold text-gray-900">{pro.term ? "Pro" : "Free"}</div>
          {pro.term ? (
            <p className="mt-1 text-xs text-gray-500">{pro.term.trial ? "Бесплатно" : "Оплачен"} до {formatAdminDate(pro.term.until)}</p>
          ) : overdue ? (
            <p className="mt-1 text-xs text-amber-700">Оплата просрочена</p>
          ) : null}
          <ProButton businessId={id} term={pro.term} plans={pro.plans} />
        </section>
        <section className={panel}>
          <div className="flex items-center justify-between text-gray-400"><span className={muted}>Баланс</span><CreditCard className="h-4 w-4" /></div>
          <div className="mt-2 font-semibold text-gray-900">{account ? formatAdminNumber(account.depositBalance.toNumber()) + " " + account.currency : "Нет счёта"}</div>
          <Link href={adminPath("/businesses/" + id + "/billing")} className="mt-1 inline-block text-xs text-gray-500 underline">
            {account?.status === "SUSPENDED" ? "Приостановлен · биллинг" : account?.status === "CLOSED" ? "Закрыт · биллинг" : "Биллинг"}
          </Link>
        </section>
        <section className={panel + " col-span-2 xl:col-span-1"}>
          <div className="flex items-center justify-between text-gray-400"><span className={muted}>Поддержка</span><Headset className="h-4 w-4" /></div>
          <div className="mt-2 font-semibold text-gray-900">Открытых: {openSupportCount}</div>
          <p className="mt-1 text-xs text-gray-500">всего {supportTotal}</p>
        </section>
        <section className={panel + " col-span-2 xl:col-span-3"}>
          <div className="flex items-center justify-between text-gray-400"><span className={muted}>Контент</span><MapPin className="h-4 w-4" /></div>
          <dl className="mt-1 divide-y divide-gray-100 text-sm">
            {[["Места", placesCount], ["Предложения", offersCount], ["События", eventsCount]].map(([label, count]) => (
              <div key={label} className="flex items-center justify-between gap-3 py-2">
                <dt className="text-gray-600">{label}</dt>
                <dd className="font-semibold text-gray-900">{count}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {client.members.length > 0 || contact ? (
        <section className={panel}>
          <h2 className="t-section text-gray-900">Команда и контакты</h2>
          <div className="mt-3 space-y-2 text-sm">
            {contact ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-gray-800">{[contact.contactName, contact.phoneE164].filter(Boolean).join(" · ") || "—"}</span>
                <span className="text-xs text-gray-500">Коммерческий контакт</span>
              </div>
            ) : null}
            {client.members.map((member) => (
              <div key={member.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="break-all text-gray-800">{member.user.displayName || member.user.email}</span>
                <span className="text-xs text-gray-500">{member.title || (member.role === "OWNER" ? "Владелец" : "Менеджер")}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className={panel}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="t-section flex items-center gap-2 text-gray-900"><FileText className="h-5 w-5 text-gray-500" /> Договоры и размещения</h2>
          <Shortcut href={adminPath("/businesses/" + id + "/commercial")}>Коммерция</Shortcut>
        </div>
        {contracts.length === 0 ? <Empty>Договоров, связанных с этим бизнесом, пока нет.</Empty> : (
          <div className="mt-3 divide-y divide-gray-100">
            {contracts.map((contract) => (
              <div key={contract.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div><p className="font-medium text-gray-900">{contract.contractNumber}</p>
                  <p className="mt-1 text-xs text-gray-500">{CONTRACT_STATUS_LABELS_RU[contract.status]} · {formatAdminDate(contract.startsAt)} — {formatAdminDate(contract.endsAt)}</p></div>
                <span className="text-gray-700">{formatAdminNumber(contract.totalAmount.toNumber())} {contract.currency}</span>
              </div>
            ))}
          </div>
        )}
        {client.placements.length > 0 && (
          <div className="mt-4 border-t border-gray-100 pt-4">
            <p className={muted}>Размещения</p>
            <div className="mt-2 space-y-2">
              {client.placements.map((placement) => (
                <div key={placement.id} className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="text-gray-800">{placement.plan?.name || "Отдельное размещение"} · {PLACEMENT_STATUS_LABELS_RU[placement.status]}</span>
                  <span className="text-xs text-gray-500">до {formatAdminDate(placement.endsAt)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className={panel}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="t-section flex items-center gap-2 text-gray-900"><Headset className="h-5 w-5 text-gray-500" /> Обращения</h2>
          <Shortcut href={adminPath("/support")}>Все обращения</Shortcut>
        </div>
        {supportThreads.length === 0 ? <Empty>Обращений пока не было.</Empty> : (
          <div className="mt-3 divide-y divide-gray-100">
            {supportThreads.map((thread) => (
              <Link key={thread.id} href={adminPath("/support") + "?thread=" + encodeURIComponent(thread.id)} className="block py-3 hover:text-emerald-700">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-gray-900">{thread.subject}</p>
                  <span className={thread.status === "CLOSED" ? "text-xs text-gray-400" : "text-xs text-amber-700"}>
                    {thread.status === "NEW" ? "Новое" : thread.status === "IN_PROGRESS" ? "В работе" : "Закрыто"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-500">{formatAdminDateTime(thread.lastMessageAt)}</p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
