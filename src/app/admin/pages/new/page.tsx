import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { PageForm } from "../PageForm";

export const dynamic = "force-dynamic";

export default async function NewPagePage() {
  const user = await getCurrentUser();

  if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) {
    redirect("/login");
  }

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="t-page text-gray-900">Создать страницу</h1>
      </div>

      <PageForm mode="create" />
    </div>
  );
}
