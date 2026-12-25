import Link from "next/link";

export type DashboardBooking = {
  id: string;
  customerName: string | null;
  status: string;
  title: string | null;
  date: Date | null;
  time: string | null;
};

const STATUS: Record<string, string> = {
  NEW: "Новая",
  CONFIRMED: "Подтверждена",
  COMPLETED: "Завершена",
  REJECTED: "Отменена",
  CANCELLED: "Отменена",
  EXPIRED: "Истекла",
};
const day = (d: Date) => new Date(d).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Minsk" });

/** Три последние записи; нажатие открывает заявку на странице записей. */
export function DashboardBookings({ items, newCount, href }: { items: DashboardBooking[]; newCount: number; href: string }) {
  return (
    <section aria-labelledby="dashboard-bookings">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="dashboard-bookings" className="text-[21px] font-semibold text-[#141210]">
          Записи{" "}
          {newCount > 0 ? <small className="text-[13px] font-semibold text-[#0369A1]">новых: {newCount}</small> : null}
        </h2>
        <Link href={href} className="shrink-0 py-2 text-[15px] font-semibold text-[#0369A1]">Все</Link>
      </div>
      {items.length === 0 ? (
        <p className="py-2 text-[15px] text-[#6F675F]">Пока нет записей</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const isNew = item.status === "NEW";
            const query = new URLSearchParams({ tab: isNew ? "action" : "upcoming", kind: "standard", request: item.id });
            return (
              <li key={item.id}>
                <Link
                  href={`${href}?${query}`}
                  className={`block rounded-[20px] px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] ${isNew ? "bg-[#E0F2FE]" : "bg-[#F6F1E9]"}`}
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="truncate text-[16px] font-semibold text-[#141210]">{item.customerName || "Клиент"}</span>
                    <span className={`shrink-0 text-[13px] font-medium ${isNew ? "text-[#0369A1]" : "text-[#6F675F]"}`}>{STATUS[item.status] ?? item.status}</span>
                  </span>
                  {item.title ? <span className="block truncate text-[14px] text-[#141210]">{item.title}</span> : null}
                  {item.date ? <span className="block text-[13px] text-[#6F675F]">{day(item.date)}{item.time ? `, ${item.time}` : ""}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
