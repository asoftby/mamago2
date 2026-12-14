import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminAnalyticsPageContent } from "@/components/admin/analytics/AdminAnalyticsPageContent";
import { requireRole } from "@/lib/auth/server";
import { Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DEFAULT_COUNTRY_ISO } from "@/server/geo/geoConstants";
import { getAnalyticsProductKpis } from "@/server/services/analytics/analyticsProductKpis.service";

export default async function AdminAnalyticsPage() {
  await requireRole([Role.ADMIN, Role.MODERATOR]);
  const [cities, productKpis] = await Promise.all([
    prisma.city.findMany({
      where: { country: { isoCode: DEFAULT_COUNTRY_ISO }, isLegacyNonCity: false, isActive: true, isVisibleInCityFilter: true },
      select: { slug: true, name: true },
      orderBy: [{ priority: "desc" }, { name: "asc" }],
    }),
    getAnalyticsProductKpis(),
  ]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Аналитика"
        subtitle="Аудитория, поведение и эффективность публикаций"
        backHref="/admin"
      />
      <AdminAnalyticsPageContent cityOptions={cities.map(city => ({ value: city.slug, label: city.name }))} productKpis={productKpis} />
    </div>
  );
}
