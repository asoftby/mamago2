import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { adminPath } from "@/lib/routing/surface";
import { listCrmClients } from "@/features/work/client360Registry.server";
import { CrmClientRegistry } from "./CrmClientRegistry";

export const dynamic = "force-dynamic";

export default async function CrmClientsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect(adminPath(""));
  const initial = await listCrmClients({ search: "", filter: "all", page: 1 });
  return <CrmClientRegistry initial={initial} />;
}
