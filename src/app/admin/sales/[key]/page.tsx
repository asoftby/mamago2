import { notFound, redirect } from "next/navigation";
import { CrumbTitle } from "@/components/backoffice/CabinetCrumbs";
import { clientPath, parseClientKey } from "@/features/sales/model";
import { loadSalesOffer } from "@/server/services/sales/salesOffer";
import { loadSalesClient } from "@/server/services/sales/salesQueries";
import { requireSalesAdmin } from "../_components/requireSalesAdmin";
import { ClientCard } from "./ClientCard";

export const dynamic = "force-dynamic";
// The client's name stays out of the tab title, like out of the address.
export const metadata = { title: "Клиент" };

export default async function SalesClientPage({ params }: { params: Promise<{ key: string }> }) {
  await requireSalesAdmin();
  const ref = parseClientKey((await params).key);
  if (!ref) notFound();
  const client = await loadSalesClient(ref);
  if (!client) notFound();
  if (client.movedTo) redirect(clientPath(client.movedTo));
  return (
    <>
      <CrumbTitle title={client.name} />
      <ClientCard client={client} offer={await loadSalesOffer(ref, client)} />
    </>
  );
}
