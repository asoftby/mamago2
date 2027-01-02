import { notFound, redirect } from "next/navigation";
import { BIZ } from "@/components/business/onboardingStyles";
import { redirectToLogin } from "@/lib/auth/requireAuthRedirect";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { buildCityPublicPath } from "@/lib/routing/cityPaths";
import { getCurrentRequestRoutingContext } from "@/lib/routing/requestContext";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { getPublicPublishedPlaceWhere } from "@/server/public/publicContentVisibility";
import { findApplicantBusiness } from "@/server/services/placeClaim.service";
import { ClaimForm } from "./ClaimForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Это моё место" };

/** «Это моё место»: login, then the company if there is none yet, then one button. The place changes hands only after a check. */
export default async function ClaimPlacePage({ params }: { params: Promise<{ placeId: string }> }) {
  const { placeId } = await params;
  const user = await getCurrentUser();
  if (!user) return redirectToLogin();
  const place = await prisma.place.findFirst({
    where: { id: placeId, ...getPublicPublishedPlaceWhere() },
    select: { id: true, title: true, slug: true, formattedAddr: true, ownerBusinessId: true, city: { select: { name: true, slug: true } } },
  });
  if (!place) notFound();

  const routing = await getCurrentRequestRoutingContext();
  const business = await getMyBusiness(user.id) ?? await findApplicantBusiness(user.id);
  if (!business) redirect(buildSurfaceRedirectDestination({ targetSurface: "business", targetPath: `/onboarding?claim=${place.id}`, ...routing }));

  const last = await prisma.placeClaimRequest.findFirst({
    where: { placeId, businessId: business.id }, orderBy: { createdAt: "desc" }, select: { status: true, note: true },
  });
  const state = place.ownerBusinessId === business.id ? "yours" : place.ownerBusinessId ? "owned" : last?.status === "PENDING" ? "sent" : "new";
  const pageHref = place.city ? buildSurfaceRedirectDestination({
    targetSurface: "public", targetPath: buildCityPublicPath({ citySlug: place.city.slug, type: "place", slug: place.slug ?? place.id }), ...routing,
  }) : null;

  return (
    <div className="min-h-screen bg-white px-6 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[560px]">
        <p className="mb-6 text-sm font-semibold text-[#004A70]">mamaGo Business</p>
        <h1 className={BIZ.title}>{state === "sent" ? "Заявка отправлена" : state === "yours" ? "Место уже под вашим управлением" : "Это моё место"}</h1>
        <div className={`mt-5 ${BIZ.card} ${BIZ.tone.neutral}`}>
          <p className="break-words text-base font-semibold">{place.title}</p>
          <p className="mt-1 break-words">{[place.city?.name, place.formattedAddr].filter(Boolean).join(", ")}</p>
        </div>
        <ClaimForm
          state={state}
          placeId={place.id}
          businessName={business.legalName || business.name}
          rejectedNote={state === "new" && last?.status === "REJECTED" ? last.note : null}
          pageHref={pageHref}
          cabinetHref={buildSurfaceRedirectDestination({ targetSurface: "business", targetPath: "/dashboard", ...routing })}
        />
      </div>
    </div>
  );
}
