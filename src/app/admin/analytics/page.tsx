import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { deriveDataQuality } from "@/lib/admin/dashboardViewModels";
import { deriveGrowthOverview } from "@/lib/admin/growthDashboardViewModel";
import { getSnapshotKpis } from "@/server/ops/read/getSnapshotKpis";
import { DataQualityBlock } from "../_components/blocks/DataQualityBlock";
import { GrowthKpiTiles } from "../_components/growth/GrowthKpiTiles";
import { SupplyPartnersBlock } from "../_components/growth/SupplyPartnersBlock";
import { ValuePathBlock } from "../_components/growth/ValuePathBlock";
import { AdminAnalyticsPageContent } from "@/components/admin/analytics/AdminAnalyticsPageContent";
import { requireRole } from "@/lib/auth/server";
import { Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DEFAULT_COUNTRY_ISO } from "@/server/geo/geoConstants";
import { getAnalyticsProductKpis } from "@/server/services/analytics/analyticsProductKpis.service";

export default async function AdminAnalyticsPage() {
  await requireRole([Role.ADMIN, Role.MODERATOR]);
  const [cities, productKpis, kpis] = await Promise.all([
    prisma.city.findMany({
      where: { country: { isoCode: DEFAULT_COUNTRY_ISO }, isLegacyNonCity: false, isActive: true, isVisibleInCityFilter: true },
      select: { slug: true, name: true },
      orderBy: [{ priority: "desc" }, { name: "asc" }],
    }),
    getAnalyticsProductKpis(),
    getSnapshotKpis(),
  ]);
  const growth = deriveGrowthOverview(kpis);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Аналитика"
        backHref="/admin"
      />
      <AdminAnalyticsPageContent cityOptions={cities.map(city => ({ value: city.slug, label: city.name }))} productKpis={productKpis} />
      <GrowthKpiTiles model={growth} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ValuePathBlock model={growth} />
        <SupplyPartnersBlock model={growth} />
      </div>
      <DataQualityBlock model={deriveDataQuality(Object.keys(kpis).length === 0, kpis)} />
    </div>
  );
}
