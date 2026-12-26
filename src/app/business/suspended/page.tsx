import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { getCurrentRequestRoutingContext } from "@/lib/routing/requestContext";

/**
 * Показ владельцу при operationalStatus ≠ ACTIVE (DISABLED / ARCHIVED; без удаления данных).
 */
export default async function BusinessSuspendedPage() {
  const routing = await getCurrentRequestRoutingContext();
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role === "USER") {
    redirect("/me");
  }
  if (user.role === "ADMIN" || user.role === "MODERATOR") {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "admin",
        targetPath: "/",
        ...routing,
      }),
    );
  }

  const business = await getMyBusiness(user.id);
  if (!business) {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/onboarding",
        ...routing,
      }),
    );
  }

  if (business.operationalStatus === "ACTIVE") {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/dashboard",
        ...routing,
      }),
    );
  }

  const isArchived = business.operationalStatus === "ARCHIVED";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-white px-4 py-12">
      <div className="w-full max-w-md rounded-[24px] bg-[#FFF4E0] p-8 text-center">
        <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#141210]">
          {isArchived ? "Бизнес в архиве" : "Бизнес временно отключён"}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#5C544B]">
          {isArchived
            ? "Бизнес выведен из активной работы и не отображается пользователям. Данные сохранены; после восстановления доступа кабинет снова откроется."
            : "Администратор отключил отображение вашего бизнеса для пользователей сайта. Данные сохранены; после восстановления доступа кабинет снова станет доступен."}
        </p>
        <p className="mt-2 text-[13px] text-[#6F675F]">
          Если это ошибка, обратитесь в поддержку.
        </p>
        <form action="/api/auth/logout" method="POST" className="mt-6">
          <button
            type="submit"
            className="inline-flex h-[52px] w-full items-center justify-center rounded-full bg-white text-[15px] font-semibold text-[#141210]"
          >
            Выйти из аккаунта
          </button>
        </form>
      </div>
    </div>
  );
}
