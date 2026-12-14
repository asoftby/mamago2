import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { adminPath } from "@/lib/routing/surface";
import { manuallyAssignPlaceOwner } from "@/server/services/placeClaim.service";

export default async function AssignPlaceOwnerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ unp?: string; error?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const placePath = adminPath(`/content/places/${id}`);
  const assignPath = `${placePath}/assign-owner`;
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") redirect(placePath);

  const place = await prisma.place.findUnique({
    where: { id },
    select: { title: true, ownerBusinessId: true },
  });
  if (!place) notFound();

  const unp = typeof query.unp === "string" ? query.unp.trim() : "";
  const validUnp = /^\d{9}$/.test(unp);
  const business = !place.ownerBusinessId && validUnp
    ? await prisma.business.findUnique({
        where: { unp, verificationStatus: "APPROVED", operationalStatus: "ACTIVE" },
        select: { id: true, name: true, unp: true },
      })
    : null;

  async function assignOwner() {
    "use server";
    const actor = await getCurrentUser();
    if (!actor || actor.role !== "ADMIN") redirect(placePath);
    if (!business) redirect(assignPath);

    const result = await manuallyAssignPlaceOwner(id, business.id, actor.id);
    if (!result.ok) redirect(`${assignPath}?error=assignment`);

    revalidatePath(placePath);
    redirect(placePath);
  }

  return (
    <div className="max-w-xl space-y-6 p-4 sm:p-6">
      <Link href={placePath} className="text-sm text-primary hover:underline">← К карточке места</Link>
      <h1 className="text-2xl font-bold md:text-xl">Назначить владельца</h1>
      <p className="text-sm text-muted-foreground">{place.title}</p>
      {place.ownerBusinessId ? (
        <p role="status">У места уже есть владелец.</p>
      ) : (
        <>
          {query.error === "assignment" && (
            <p role="alert" className="text-sm text-destructive">
              Назначение не выполнено. Проверьте владельца места и статус контрагента.
            </p>
          )}
          <form method="get" action={assignPath} className="space-y-3">
            <Label htmlFor="business-unp">УНП контрагента</Label>
            <Input id="business-unp" name="unp" inputMode="numeric" pattern="[0-9]{9}" maxLength={9}
              defaultValue={unp} required />
            <Button type="submit" variant="outline">Найти контрагента</Button>
          </form>
          {unp && !business && (
            <p role="status" className="text-sm text-muted-foreground">
              {validUnp ? "Действующий верифицированный контрагент с таким УНП не найден." : "Укажите девять цифр УНП."}
            </p>
          )}
          {business && (
            <form action={assignOwner} className="space-y-3 rounded-xl border bg-card p-4 text-card-foreground">
              <p className="font-semibold">{business.name}</p>
              <p className="text-sm text-muted-foreground">УНП {business.unp}</p>
              <Button type="submit">Назначить владельцем</Button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
