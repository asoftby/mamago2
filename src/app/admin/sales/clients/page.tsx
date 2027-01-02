import { listSalesClients } from "@/server/services/sales/salesQueries";
import { requireSalesAdmin } from "../_components/requireSalesAdmin";
import { SalesHeader } from "../_components/SalesHeader";
import { ClientList } from "./ClientList";

export const dynamic = "force-dynamic";
export const metadata = { title: "Клиенты" };

export default async function SalesClientsPage() {
  await requireSalesAdmin();
  const initial = await listSalesClients({ search: "", filter: "need", page: 1 });
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <SalesHeader tab="clients" />
      <ClientList initial={initial} />
    </div>
  );
}
