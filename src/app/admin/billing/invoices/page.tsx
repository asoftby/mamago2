import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { invoiceStamp, readInvoice } from "@/lib/billing/invoice";
import { getCurrentUser } from "@/lib/auth/server";
import { adminPath } from "@/lib/routing/surface";
import { cn } from "@/lib/utils";
import { listInvoices } from "@/server/billing/loadInvoice";

export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage({ searchParams }: { searchParams: Promise<{ closed?: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");
  const closed = (await searchParams).closed === "1";
  const rows = await listInvoices(closed);
  const tabs = [
    { label: "Ждут оплаты", href: adminPath("/billing/invoices"), active: !closed },
    { label: "Закрытые", href: adminPath("/billing/invoices?closed=1"), active: closed },
  ];

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <AdminPageHeader title="Счета" subtitle="Откройте счёт, когда деньги пришли на расчётный счёт." />
      <nav className="flex gap-2" aria-label="Статус счетов">
        {tabs.map((tab) => (
          <Link key={tab.label} href={tab.href} aria-current={tab.active ? "page" : undefined}
            className={cn("rounded-full px-4 py-2 text-sm font-semibold", tab.active ? "bg-[#141210] text-white" : "bg-[#F6F1E9] text-[#141210]")}>
            {tab.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-sm text-[#6F675F]">{closed ? "Закрытых счетов нет." : "Все счета оплачены."}</p>
      ) : (
        <ul className="divide-y divide-[#ECE6DD] rounded-2xl border border-[#ECE6DD] bg-white">
          {rows.map((row) => {
            const invoice = readInvoice(row.messages[0]?.body ?? "");
            const { number, date } = invoiceStamp(row.id, row.createdAt);
            return (
              <li key={row.id}>
                <Link href={adminPath(`/billing/invoices/${row.id}`)} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#FBF8F4]">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold text-[#141210]">{row.business.name}</span>
                    <span className="block truncate text-[13px] text-[#6F675F]">№ {number} от {date}{invoice ? ` · ${invoice.service}` : ""}</span>
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold text-[#141210]">{invoice ? `${invoice.amount} BYN` : "—"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
