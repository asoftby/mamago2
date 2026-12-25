import Link from "next/link";
import { Button } from "@/components/ui/button";
import { adminPath } from "@/lib/routing/surface";
import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { PartnersTable } from "./PartnersTable";

export default async function PartnersPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  if (user.role !== "ADMIN" && user.role !== "MODERATOR") {
    redirect("/admin");
  }

  // Fetch approved businesses
  const businesses = await prisma.business.findMany({
    where: {
      verificationStatus: "APPROVED",
    },
    include: {
      owner: {
        select: {
          email: true,
          phoneE164: true,
        },
      },
    },
    orderBy: {
      updatedAt: "desc",
    },
  });

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-xl font-bold text-gray-900">Контрагенты</h1>
          {user.role === "ADMIN" && (
            <Link className="text-sm font-medium underline" href={adminPath("/work/clients")}>Карточки клиентов 360°</Link>
          )}
          <p className="mt-1 text-sm text-gray-600">Список верифицированных бизнесов</p>
        </div>
        {user.role === "ADMIN" && (
          <Button asChild>
            <Link href={adminPath("/b2b/partners/new")}>Создать бизнес-профиль</Link>
          </Button>
        )}
      </div>
      
      {/* AdminPageContent */}
      <PartnersTable businesses={businesses} />
    </div>
  );
}
