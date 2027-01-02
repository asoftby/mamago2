"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { adminPath } from "@/lib/routing/surface";
import type { PendingClaim } from "@/server/services/placeClaim.service";

const UNP_NOTES: Record<PendingClaim["business"]["unpStatus"], string> = {
  VERIFIED: "найден в реестре", NAME_MISMATCH: "в реестре другое название", INACTIVE: "в реестре не действует",
  NOT_FOUND: "не найден в реестре", PENDING: "ещё не проверен", LOOKUP_FAILED: "реестр не ответил, проверьте вручную",
};
const day = (value: string) => new Date(value).toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk", day: "numeric", month: "long", year: "numeric" });

/** One claim on a place: who asks, what matches, what goes along. The same block in «Проверка» and on the client card. */
export function ClaimReview({ claim }: { claim: PendingClaim }) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [reason, setReason] = useState<string | null>(null);
  const { business, place } = claim;

  async function send(action: "approve" | "reject", body: object, success: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/places/claims/${claim.id}/${action}`, {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({})) as { message?: string; issues?: { message: string }[] };
        throw new Error(failure.issues?.[0]?.message ?? failure.message ?? "Не получилось сохранить. Повторите.");
      }
      toast.success(success);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof TypeError ? "Нет связи. Проверьте интернет и повторите." : failure instanceof Error ? failure.message : "Не получилось сохранить. Повторите.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <section aria-label={`Заявка на место «${place.title}»`} aria-busy={pending} className="space-y-4 rounded-2xl border border-[#ECE6DD] bg-white p-4">
      <div>
        <h2 className="t-section break-words text-[#141210]">Просит доступ к месту «{place.title}»</h2>
        <p className="break-words text-sm text-[#6F675F]">{[place.address, day(claim.at)].filter(Boolean).join(" · ")}</p>
      </div>
      <dl className="divide-y divide-[#ECE6DD] text-sm">
        <Fact label="Бизнес">
          <Link href={adminPath(`/b2b/partners/${business.id}`)} className="underline">{business.name}</Link>{business.approved ? null : ", бизнес ещё не подтверждён"}
        </Fact>
        <Fact label="УНП">{business.unp ? `${business.unp}, ${UNP_NOTES[business.unpStatus]}${business.officialName && business.unpStatus !== "VERIFIED" ? `: ${business.officialName}` : ""}` : "Не указан"}</Fact>
        <Fact label="Кто подал">{claim.person}</Fact>
        <Fact label="Телефон">
          {business.phone ? `${business.phone}${business.phoneVerified ? ", подтверждён" : ", не подтверждён"}${claim.samePhone ? ". Совпадает с телефоном места" : ". С телефоном места не совпадает"}` : "Не указан"}
        </Fact>
      </dl>
      {claim.events.length > 0 && !place.owned ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-[#141210]">Какие события передать</legend>
          <p className="text-sm text-[#6F675F]">Они проходят в этом месте, но организатор может быть другой.</p>
          {claim.events.map((event) => (
            <Label key={event.id} className="flex min-h-11 items-center gap-3 text-sm font-normal">
              <Checkbox checked={events.includes(event.id)} disabled={pending}
                onCheckedChange={(checked) => setEvents((list) => checked === true ? [...list, event.id] : list.filter((id) => id !== event.id))} />
              <span className="min-w-0 break-words">{event.title}<span className="block text-xs text-[#6F675F]">{[event.at && day(event.at), event.organizer].filter(Boolean).join(" · ")}</span></span>
            </Label>
          ))}
        </fieldset>
      ) : null}
      <p className="text-sm text-[#6F675F]">{place.owned ? "У места уже есть владелец, заявку можно только отклонить." : "Предложения этого места перейдут вместе с ним."}</p>
      {business.approved || place.owned ? null : (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">
          Сначала подтвердите бизнес в <Link href={adminPath("/b2b/requests")} className="underline">«Заявках бизнеса»</Link>, потом передайте место.
        </p>
      )}
      {reason === null ? null : (
        <div className="space-y-2">
          <Label htmlFor={`reason-${claim.id}`}>Почему отклоняем</Label>
          <Textarea id={`reason-${claim.id}`} value={reason} maxLength={1000} autoFocus onChange={(event) => setReason(event.target.value)} />
          <p className="text-xs text-[#6F675F]">Причину увидит тот, кто подал заявку.</p>
        </div>
      )}
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {reason === null ? (
          <>
            {place.owned ? null : (
              <Button type="button" size="lg" className="rounded-full" disabled={pending || !business.approved}
                onClick={() => void send("approve", { eventIds: events }, "Страница передана владельцу")}>{pending ? "Передаём…" : "Одобрить"}</Button>
            )}
            <Button type="button" size="lg" variant="outline" className="rounded-full" disabled={pending} onClick={() => setReason("")}>Отклонить</Button>
          </>
        ) : (
          <>
            <Button type="button" size="lg" className="rounded-full" disabled={pending}
              onClick={() => reason.trim() ? void send("reject", { note: reason }, "Заявка отклонена") : setError("Укажите причину отказа")}>{pending ? "Сохраняем…" : "Отклонить заявку"}</Button>
            <Button type="button" size="lg" variant="ghost" className="rounded-full" disabled={pending} onClick={() => { setReason(null); setError(""); }}>Отмена</Button>
          </>
        )}
      </div>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="py-3"><dt className="text-xs text-[#6F675F]">{label}</dt><dd className="break-words text-[#141210]">{children}</dd></div>;
}
