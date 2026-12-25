import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { adminPath } from "@/lib/routing/surface";
import { AssignEventBusinessForm } from "@/components/admin/AssignEventBusinessForm";

export default async function AssignEventBusinessPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ unp?: string; businessId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect(adminPath("/content/events"));
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const event = await prisma.activity.findFirst({
    where: { id, type: "EVENT", status: { not: "DELETED" } },
    select: { title: true, businessId: true, business: { select: { name: true } } },
  });
  if (!event) notFound();
  const unp = typeof query.unp === "string" ? query.unp.trim() : "";
  const businessId = typeof query.businessId === "string" ? query.businessId.trim().slice(0, 128) : "";
  const lookup = businessId ? { id: businessId } : /^\d{9}$/.test(unp) ? { unp } : null;
  const business = lookup ? await prisma.business.findFirst({
    where: { ...lookup, verificationStatus: "APPROVED", operationalStatus: "ACTIVE" },
    select: { id: true, name: true, unp: true },
  }) : null;
  const path = adminPath(`/content/events/${id}/assign-business`);
  return (
    <main className="max-w-xl space-y-5 p-6">
      <Link href={adminPath("/content/events")} className="text-sm underline">← К событиям</Link>
      <h1 className="text-2xl font-bold">Назначить событие бизнесу</h1>
      <p>{event.title}</p>
      <p className="text-sm text-muted-foreground">Текущий бизнес: {event.business?.name ?? "Не назначен"}</p>
      <form method="get" action={path} className="space-y-2">
        <label htmlFor="business-unp" className="block text-sm font-medium">УНП бизнеса</label>
        <input id="business-unp" name="unp" pattern="[0-9]{9}" maxLength={9}
          defaultValue={unp} className="w-full rounded-md border p-2" />
        <label htmlFor="business-id" className="block text-sm font-medium">Или ID бизнеса (если нет УНП)</label>
        <input id="business-id" name="businessId" maxLength={128}
          defaultValue={businessId} className="w-full rounded-md border p-2" />
        <button type="submit" className="rounded-md border px-4 py-2">Найти бизнес</button>
      </form>
      {(unp || businessId) && !business && <p role="status">Действующий подтверждённый бизнес не найден.</p>}
      {business && <AssignEventBusinessForm eventId={id} business={business}
        expectedBusinessId={event.businessId} />}
      <p className="text-sm text-muted-foreground">
        Назначение изменяет получателя новых заявок. Исторические заявки остаются у прежнего бизнеса.
      </p>
    </main>
  );
}
