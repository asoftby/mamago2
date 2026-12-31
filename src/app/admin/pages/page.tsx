import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { FileText } from "@/components/icons/solar";
import { AdminPagesClient } from "./AdminPagesClient";

// Force dynamic rendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminPagesPage() {
  const user = await getCurrentUser();

  if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) {
    redirect("/login");
  }

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="t-page text-gray-900">Страницы</h1>
        </div>
      </div>

      <Suspense fallback={<div>Загрузка...</div>}>
        <AdminPagesClient />
      </Suspense>
    </div>
  );
}
