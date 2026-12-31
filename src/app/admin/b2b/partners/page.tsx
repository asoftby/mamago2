import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { listCrmClients } from "@/features/work/client360Registry.server";
import { getCurrentUser } from "@/lib/auth/server";
import { adminPath } from "@/lib/routing/surface";
import { BusinessList } from "./BusinessList";

export const dynamic = "force-dynamic";

export default async function BusinessesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN" && user.role !== "MODERATOR") redirect("/admin");

  const initial = await listCrmClients({ search: "", filter: "all", page: 1 });

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="t-page text-gray-900">Бизнесы</h1>
        {user.role === "ADMIN" ? (
          <Button asChild size="icon" className="rounded-full">
            <Link href={adminPath("/b2b/partners/new")} aria-label="Создать бизнес-профиль">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </Link>
          </Button>
        ) : null}
      </div>
      <BusinessList initial={initial} />
    </div>
  );
}
