import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { getServicePlacements } from "@/server/services/commercial/servicePlacements.service";
import { PlacementStatusBadge } from "@/components/admin/commercial/PlacementStatusBadge";
import Link from "next/link";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { Star, MapPin, Calendar, Gift, Megaphone, BookOpen } from "@/components/icons/solar";
import { TableContainer } from "@/components/ui/table";

export default async function AdminServicePlacementsPage() {
  const user = await getCurrentUser();
  
  if (!user || user.role !== "ADMIN") {
    redirect("/login");
  }

  let servicePlacements: Awaited<ReturnType<typeof getServicePlacements>> = [];
  let error: string | null = null;

  try {
    servicePlacements = await getServicePlacements();
  } catch (e: unknown) {
    error = e instanceof Error ? e.message : "Unknown error";
    console.error("Service placements fetch error:", e);
  }

  if (error) {
    return (
      <div className="p-4 sm:p-6 space-y-6">
        {/* AdminPageHeader */}
        <div>
          <h1 className="t-page text-gray-900">Коммерческие услуги</h1>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-sm text-red-800">Ошибка загрузки данных. Выполните: <code className="bg-red-100 px-2 py-1 rounded text-xs">npx prisma generate && npm run dev</code></p>
          <p className="text-xs text-red-700 mt-2">Error: {error}</p>
        </div>
      </div>
    );
  }

  const entityTypeLabels = {
    PLACE: "Место",
    EVENT: "Мероприятие",
    OFFER: "Предложение",
    STORY: "История",
    PROMO: "Промо",
  };

  const entityTypeIcons = {
    PLACE: MapPin,
    EVENT: Calendar,
    OFFER: Gift,
    STORY: BookOpen,
    PROMO: Megaphone,
  };

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* AdminPageHeader */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="t-page text-gray-900">Коммерческие услуги</h1>
        </div>
      </div>

      {/* AdminPageContent */}
      <div className="border border-gray-200 rounded-lg overflow-hidden">
        <TableContainer minWidthClassName="min-w-[840px]" scrollLabel="Таблица размещений услуг, прокручивается по горизонтали">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left py-3 px-4 font-medium text-gray-700">Бизнес</th>
                <th className="text-left py-3 px-4 font-medium text-gray-700">Тип услуги</th>
                <th className="text-left py-3 px-4 font-medium text-gray-700">Описание</th>
                <th className="text-center py-3 px-4 font-medium text-gray-700">Статус</th>
                <th className="text-left py-3 px-4 font-medium text-gray-700">Начало</th>
                <th className="text-left py-3 px-4 font-medium text-gray-700">Окончание</th>
                <th className="text-right py-3 px-4 font-medium text-gray-700">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {servicePlacements.map((service) => {
                const daysUntilEnd = Math.ceil(
                  (service.endsAt.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
                );
                const isExpiringSoon = daysUntilEnd <= 3 && daysUntilEnd > 0;
                const Icon = entityTypeIcons[service.entityType];

                return (
                  <tr
                    key={service.id}
                    className={`hover:bg-gray-50 ${
                      isExpiringSoon ? "bg-orange-50" : ""
                    }`}
                  >
                    <td className="py-3 px-4">
                      <Link
                        href={`/admin/businesses/${service.businessId}/commercial`}
                        className="font-medium text-blue-600 hover:text-blue-700"
                      >
                        {service.business.name}
                      </Link>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 text-purple-600" />
                        <span className="text-gray-900">
                          {entityTypeLabels[service.entityType]}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-gray-700">
                      {service.notes || "—"}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <PlacementStatusBadge status={service.status} />
                    </td>
                    <td className="py-3 px-4 text-gray-700">
                      {format(service.startsAt, "dd MMM yyyy", { locale: ru })}
                    </td>
                    <td className="py-3 px-4">
                      <div>
                        <p className="text-gray-900">
                          {format(service.endsAt, "dd MMM yyyy", { locale: ru })}
                        </p>
                        {isExpiringSoon && (
                          <p className="text-xs text-orange-600 font-medium mt-0.5">
                            Через {daysUntilEnd} дн.
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button className="text-blue-600 hover:text-blue-700">
                        Открыть
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableContainer>
      </div>

      {servicePlacements.length === 0 && (
        <div className="border border-gray-200 rounded-lg p-12 text-center">
          <Star className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <p className="text-sm text-gray-600">Коммерческие услуги не найдены</p>
        </div>
      )}
    </div>
  );
}
