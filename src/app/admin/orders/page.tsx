import { requireRole } from "@/lib/auth/server";
import { Role } from "@prisma/client";
import { AdminOrdersClient } from "./AdminOrdersClient";

export default async function AdminOrdersPage() {
  await requireRole([Role.ADMIN]);

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="t-page text-gray-900">Заказы</h1>
        </div>
      </div>

      <AdminOrdersClient />
    </div>
  );
}
