import { redirect } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ClaimReview } from "@/components/admin/claims/ClaimReview";
import { getCurrentUser } from "@/lib/auth/server";
import { adminPath } from "@/lib/routing/surface";
import { listPendingClaims } from "@/server/services/placeClaim.service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Заявки на места" };

export default async function PlaceClaimsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN" && user.role !== "MODERATOR") redirect(adminPath(""));
  const claims = await listPendingClaims();
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <AdminPageHeader title="Заявки на места" />
      {claims.length === 0 ? <p className="rounded-2xl bg-[#F6F1E9] p-4 text-sm text-[#141210]">Новых заявок нет.</p>
        : <div className="max-w-3xl space-y-4">{claims.map((claim) => <ClaimReview key={claim.id} claim={claim} />)}</div>}
    </div>
  );
}
