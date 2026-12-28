import { requireRole } from "@/lib/auth/server";
import { Role } from "@prisma/client";
import { UsersListClient } from "./UsersListClient";

export default async function AdminUsersPage() {
  await requireRole([Role.ADMIN, Role.MODERATOR]);

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* AdminPageHeader */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="t-page">Пользователи</h1>
        </div>
      </div>

      {/* AdminPageContent */}
      <UsersListClient />
    </div>
  );
}
