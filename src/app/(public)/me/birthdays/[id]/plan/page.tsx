import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/server";
import { AccountPage } from "@/components/account/AccountPage";
import { loadPartyPlan } from "@/server/birthday/partyPlan.service";

type PageProps = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "План праздника — mamaGo", robots: { index: false, follow: false } };

/** «План праздника»: built from confirmed services on every request (wave 3.4). */
export default async function PartyPlanPage({ params }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const plan = await loadPartyPlan(user.id, id);
  if (!plan) notFound();
  const backHref = "/me/birthdays/" + encodeURIComponent(id);
  const date = plan.dateIso
    ? new Date(plan.dateIso + "T12:00:00Z").toLocaleDateString("ru-RU", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : "Дата уточняется";
  return (
    <AccountPage backHref={backHref} backLabel="← Праздник" title="План праздника"
      lead={<>{plan.childLine} · {date}{plan.time ? " · " + plan.time : ""}</>}>
      <div className="space-y-6">
        {plan.status === "ANCHOR_CONFIRMED" ? (
          <p role="status" className="rounded-xl border border-border bg-muted/50 p-3 text-sm">
            {plan.pendingCount > 0
              ? `Это предварительный план: ещё не все исполнители ответили (осталось: ${plan.pendingCount}).`
              : "Все исполнители подтвердили услуги. Подтвердите план на странице праздника."}
          </p>
        ) : null}
        <section className="grid gap-2 rounded-[var(--radius-card)] border border-border bg-card p-6 text-sm sm:grid-cols-2">
          <p><span className="font-medium">Формат:</span> {plan.format}</p>
          {plan.durationMinutes ? <p><span className="font-medium">Длительность:</span> {Math.floor(plan.durationMinutes / 60)} ч {plan.durationMinutes % 60 ? `${plan.durationMinutes % 60} мин` : ""}</p> : null}
          {plan.guests ? <p><span className="font-medium">Гости:</span> {plan.guests}</p> : null}
          {plan.wishes ? <p className="sm:col-span-2"><span className="font-medium">Пожелания:</span> {plan.wishes}</p> : null}
        </section>
        <section className="space-y-3" aria-label="Программа и исполнители">
          <h2 className="text-lg font-semibold">Программа и исполнители</h2>
          {plan.services.length === 0 ? <p className="text-sm text-muted-foreground">Подтверждённых услуг пока нет.</p> : (
            <ol className="space-y-3">
              {plan.services.map((service, index) => (
                <li key={index} className="rounded-[var(--radius-card)] border border-border bg-card p-4 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">{service.time ? service.time + " · " : ""}{service.title}</p>
                    {service.priceByn != null ? <p className="tabular-nums">{service.priceByn.toLocaleString("ru-RU")} BYN</p> : null}
                  </div>
                  {service.performer ? <p className="text-muted-foreground">{service.performer}</p> : null}
                  {service.phone ? <p><a className="underline" href={"tel:" + service.phone.replace(/[^+\d]/g, "")}>{service.phone}</a></p> : null}
                  <p className="text-muted-foreground">{service.prepaid ? "Предоплата получена" : "Оплата по условиям исполнителя"}</p>
                </li>
              ))}
            </ol>
          )}
          {plan.packageParts.length > 0 ? (
            <p className="text-sm"><span className="font-medium">Входит в пакет:</span> {plan.packageParts.join(", ")}</p>
          ) : null}
          {plan.totalByn > 0 ? <p className="font-semibold">Итого: {plan.totalByn.toLocaleString("ru-RU")} BYN</p> : null}
        </section>
      </div>
    </AccountPage>
  );
}
