"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipsRow } from "@/components/ui/chips-row";
import {
  PARTY_DEFAULT_HORIZON_DAYS,
  PARTY_DEFAULT_LEAD_TIME_HOURS,
  PARTY_HORIZON_OPTIONS,
  PARTY_LEAD_TIME_OPTIONS,
} from "@/lib/offers/partyOrderWindow";

/** «Принимать заявки не позже чем за» and horizon of one party offer; saved on its own. */
export function PartyOrderWindowFields({ offerId }: { offerId: string }) {
  const [lead, setLead] = useState<number>(PARTY_DEFAULT_LEAD_TIME_HOURS);
  const [horizon, setHorizon] = useState<number>(PARTY_DEFAULT_HORIZON_DAYS);
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/business/offers/${encodeURIComponent(offerId)}/booking-window`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load"))))
      .then((json: { leadTimeHours: number; horizonDays: number }) => {
        if (cancelled) return;
        setLead(json.leadTimeHours); setHorizon(json.horizonDays); setLoaded(true);
      })
      .catch(() => { if (!cancelled) setError("Не удалось загрузить срок заказа"); });
    return () => { cancelled = true; };
  }, [offerId]);

  const save = async () => {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const res = await fetch(`/api/business/offers/${encodeURIComponent(offerId)}/booking-window`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadTimeHours: lead, horizonDays: horizon }),
      });
      const json = await res.json() as { error?: string };
      if (!res.ok) throw new Error(json.error || "Не удалось сохранить");
      setDirty(false); setMessage("Срок и горизонт заказа сохранены");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally { setBusy(false); }
  };

  return (
    <section className="space-y-3 rounded-xl border p-3" aria-label="Срок и горизонт заказа">
      <h4 className="font-medium">Когда принимаются заявки</h4>
      <div className="space-y-2">
        <p className="text-sm font-medium">Не позже чем за</p>
        <ChipsRow layout="wrap" aria-label="Не позже чем за" items={PARTY_LEAD_TIME_OPTIONS.map((o) => ({
          id: `lead-${o.hours}`, label: o.label, active: lead === o.hours, disabled: busy || !loaded,
          onClick: () => { setLead(o.hours); setDirty(true); setMessage(""); },
        }))} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Не дальше чем на</p>
        <ChipsRow layout="wrap" aria-label="Не дальше чем на" items={PARTY_HORIZON_OPTIONS.map((o) => ({
          id: `horizon-${o.days}`, label: o.label, active: horizon === o.days, disabled: busy || !loaded,
          onClick: () => { setHorizon(o.days); setDirty(true); setMessage(""); },
        }))} />
      </div>
      <p className="text-xs text-muted-foreground">Родитель увидит только время, которое попадает в это окно.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <Button variant="business" type="button" disabled={busy || !dirty || !loaded} onClick={() => void save()}>
        {busy ? "Сохранение…" : "Сохранить срок заказа"}
      </Button>
    </section>
  );
}
