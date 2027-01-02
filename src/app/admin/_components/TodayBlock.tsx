import Link from "next/link";
import { ChevronRight } from "@/components/icons/solar";
import { getB2bPendingVerificationCount } from "@/lib/admin/getB2bPendingVerificationCount";
import { getImportPendingReviewCount } from "@/lib/admin/getImportPendingReviewCount";
import { getModerationNavCounts } from "@/lib/admin/getModerationNavCounts";
import { getSupportUnreadCount } from "@/lib/admin/getSupportUnreadCount";
import { adminPath } from "@/lib/routing/surface";
import { countOpenInvoices } from "@/server/billing/loadInvoice";
import { countSalesDue } from "@/server/services/sales/salesQueries";

/** Всё, что ждёт решения, одним списком. Пустые очереди не показываем. */
export async function TodayBlock({ userId, isAdmin, deliveryErrors, hasAlerts }: {
  userId: string;
  isAdmin: boolean;
  /** Из снимка мониторинга: отдельного запроса не делаем. */
  deliveryErrors: unknown;
  /** Есть аварии ниже — «Всё разобрано» не пишем. */
  hasAlerts: boolean;
}) {
  // Сбой одного счётчика не должен прятать остальные очереди.
  const safe = (count: Promise<number>) => count.catch(() => null);
  const [publications, businesses, invoices, support, imported, sales] = await Promise.all([
    safe(getModerationNavCounts().then((counts) => counts.queueTotal)),
    safe(getB2bPendingVerificationCount()),
    isAdmin ? safe(countOpenInvoices()) : 0,
    safe(getSupportUnreadCount(userId)),
    safe(getImportPendingReviewCount()),
    isAdmin ? safe(countSalesDue()) : 0,
  ]);
  const queues = [
    { label: "Дела по продажам", count: sales, href: "/sales" },
    { label: "Счета ждут оплаты", count: invoices, href: "/billing/invoices" },
    { label: "Заявки бизнеса", count: businesses, href: "/b2b/requests" },
    { label: "Ждут модерации", count: publications, href: "/moderation/queue" },
    { label: "Сообщения в поддержку", count: support, href: "/support" },
    { label: "Импорт ждёт разбора", count: imported, href: "/import/review" },
    { label: "Ошибки доставки за час", count: typeof deliveryErrors === "number" ? deliveryErrors : 0, href: "/communications/notifications/deliveries" },
  ].filter((queue) => queue.count !== 0);

  return (
    <section aria-labelledby="admin-today">
      <h2 id="admin-today" className="t-section mb-3 text-[#141210]">Сделать сегодня</h2>
      {queues.length === 0 ? hasAlerts ? null : (
        <p className="rounded-2xl bg-[#F6F1E9] p-4 text-sm font-semibold text-[#141210]">Всё разобрано.</p>
      ) : (
        <ul className="divide-y divide-[#ECE6DD] rounded-2xl border border-[#ECE6DD] bg-white">
          {queues.map((queue) => (
            <li key={queue.href}>
              <Link href={adminPath(queue.href)} className="flex min-h-[52px] items-center gap-3 px-4 text-sm text-[#141210] hover:bg-[#FBF8F4]">
                <span className="flex-1">{queue.label}</span>
                <span className="font-semibold">{queue.count ?? "не загрузилось"}</span>
                <ChevronRight className="h-4 w-4 text-[#6F675F]" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
