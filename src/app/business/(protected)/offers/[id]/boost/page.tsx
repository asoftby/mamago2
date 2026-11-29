import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import prisma from "@/lib/prisma";
import { getConfiguredBoostOptions } from "@/server/services/billing/boostPurchase.service";
import { BoostPurchaseClient } from "./BoostPurchaseClient";
import { listBoostTargetRegions } from "@/server/geo/boostRegionTargeting";
import { isBoostableOfferProductType } from "@/lib/promotion/boostableOfferTypes";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { canPurchasePaidBoost } from "@/server/services/billing/paidBoostAuthorization";
import { isOfferBoostSurfacePublic, OFFER_BOOST_SURFACE_UNAVAILABLE_REASON } from "@/server/services/promotion/boostEligibility";

export default async function OfferBoostPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const business = await getMyBusiness(user.id);
  if (!business) redirect("/business/onboarding");

  const { id } = await params;
  const offer = await prisma.offer.findFirst({
    where: { id, place: { ownerBusinessId: business.id } },
    select: { id: true, title: true, status: true, archivedAt: true, kind: true, productType: true },
  });
  if (!offer) notFound();

  const [regions, isPaidBoostPurchaser] = await Promise.all([
    listBoostTargetRegions(),
    canPurchasePaidBoost(user.id, business.id),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <BusinessSectionHeader
        eyebrow="Explicit paid action"
        title={`Boost: ${offer.title}`}
        description="Boost — единственное платное действие first PROD. Лиды и контакты бесплатны."
      />
      {!isOfferBoostSurfacePublic() ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          {OFFER_BOOST_SURFACE_UNAVAILABLE_REASON}. Деньги не списываются.
        </div>
      ) : offer.status !== "PUBLISHED" || offer.archivedAt || !isBoostableOfferProductType(offer.kind, offer.productType) ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          Boost доступен только для опубликованной активной услуги, которая участвует в каталожной выдаче.
        </div>
      ) : (
        isPaidBoostPurchaser ? (
          <BoostPurchaseClient offerId={offer.id} options={getConfiguredBoostOptions()} regions={regions} />
        ) : (
        <div className="rounded-2xl border border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
          Платное продвижение доступно активным владельцам и менеджерам бизнеса. Бесплатный ежедневный Boost доступен в разделе «Boost публикаций».
        </div>
        )
      )}
    </div>
  );
}
