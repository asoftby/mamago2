"use client";

import * as React from "react";
import Link from "next/link";
import { CakeIcon, CheckIcon, PlusIcon } from "@/components/icons/solar";
import { BODY, HEADING, PRIMARY, QUIET } from "@/components/activity/sheetUi";
import { SETTINGS_ERROR, SETTINGS_HINT, SETTINGS_INPUT, SETTINGS_LABEL } from "@/components/settings/settingsUi";
import { AuthWindowBody } from "@/components/auth/AuthWindow";
import { CompactSaveAuthPanel } from "@/components/auth/CompactSaveAuthPanel";
import { ActivityTicketCard, type ActivityTicketSource } from "@/components/activity/ActivityTicketCard";
import { ModalBackButton } from "@/components/ui/modal-close-button";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

type Party = { id: string; childName: string | null; dateISO: string | null; status: string };

export function BirthdayScenarioSaveStep({ offerId, title, ticket, onBack, onClose }: {
  offerId: string; title: string; ticket?: ActivityTicketSource; onBack: () => void; onClose: () => void;
}) {
  const [parties, setParties] = React.useState<Party[]>([]);
  const [selected, setSelected] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [childName, setChildName] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loginRequired, setLoginRequired] = React.useState(false);
  const [savedPartyId, setSavedPartyId] = React.useState<string | null>(null);

  // The same loader runs on first open and after in-modal login/registration.
  // Keep this component mounted across authentication so the originating offer
  // and any chosen scenario are never lost to a page navigation.
  const loadParties = React.useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/parent/parties/saved-offers", {
        cache: "no-store", credentials: "same-origin", signal,
      });
      if (signal?.aborted) return;
      if (response.status === 401) {
        setLoginRequired(true);
        return;
      }
      if (!response.ok) throw new Error("Не удалось загрузить праздники");
      const data = await response.json() as { parties?: Party[] };
      if (signal?.aborted) return;
      const choices = Array.isArray(data.parties) ? data.parties : [];
      setParties(choices);
      setCreating(current => current || choices.length === 0);
      setLoginRequired(false);
    } catch {
      if (!signal?.aborted) setError("Не удалось загрузить праздники. Попробуйте ещё раз.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    void loadParties(controller.signal);
    return () => controller.abort();
  }, [loadParties]);

  const handleAuthSuccess = async () => {
    // CompactSaveAuthPanel has already updated the auth cookie and notified
    // AuthProvider. Stay on this slide; fetch the newly accessible scenarios.
    setLoginRequired(false);
    await loadParties();
  };

  async function save() {
    if (submitting || (!creating && !selected)) return;
    setSubmitting(true); setError(null);
    try {
      const response = await fetch("/api/parent/parties/saved-offers", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creating ? { offerId, childName: childName.trim() || undefined } : { offerId, partyId: selected }),
      });
      const data = await response.json().catch(() => ({})) as { partyId?: string; error?: string };
      if (response.status === 401) {
        setLoginRequired(true);
        return;
      }
      if (!response.ok || !data.partyId) {
        throw new Error(data.error || "Не удалось сохранить предложение");
      }
      setSavedPartyId(data.partyId); toast.success("Добавлено в сценарий ДР");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось сохранить"); }
    finally { setSubmitting(false); }
  }

  // Вход — то же окно, что и при добавлении в план.
  if (loginRequired) return (
    <AuthWindowBody className="pt-4">
      <CompactSaveAuthPanel
        embedded
        resetKey={offerId}
        title="Войдите, чтобы сохранить в сценарий ДР"
        subtitle="После входа вы продолжите выбор праздника для этого предложения"
        cover={<ActivityTicketCard source={ticket ?? { title }} />}
        onBack={onBack}
        skipRedirect
        onAuthSuccess={handleAuthSuccess}
      />
    </AuthWindowBody>
  );

  const creatingNew = creating || parties.length === 0;
  const row = "flex min-h-[68px] w-full items-center gap-4 rounded-2xl text-left";

  return (
    <div className="animate-in slide-in-from-right duration-300">
    <div className={cn(BODY, "max-h-[85dvh] overflow-y-auto text-[#141210]")} aria-label="Сохранить в сценарий дня рождения">
      {/* Тот же порядок, что в «Куда сохранить?»: стрелка и заголовок в строке крестика, билет под ними. */}
      <div className="flex items-center gap-3">
        {!savedPartyId && (
          <ModalBackButton onClick={onBack} />
        )}
        <h2 className={HEADING}>В сценарий ДР</h2>
      </div>
      <div className="mt-4">
        <ActivityTicketCard source={ticket ?? { title }} />
      </div>

      {savedPartyId ? (
        <div role="status">
          <p className="mt-4 flex items-center gap-2 text-[17px] font-semibold"><CheckIcon className="size-5 text-[#EF8759]" /> Предложение сохранено</p>
          <p className={cn(SETTINGS_HINT, "mt-1")}>Это идея для праздника, не бронирование. Заявка исполнителю не отправлена.</p>
          <Link className={cn(PRIMARY, "flex items-center justify-center")} href={"/me/birthdays/" + encodeURIComponent(savedPartyId)}>Открыть сценарий</Link>
          <button type="button" className={cn(QUIET, "mt-2")} onClick={onClose}>Продолжить просмотр</button>
        </div>
      ) : loading ? (
        <p role="status" className={cn(SETTINGS_HINT, "mt-4")}>Загружаем праздники…</p>
      ) : (
        <>
          <div className="mt-4">
            {parties.map((party) => {
              const checked = !creating && selected === party.id;
              return (
                <label key={party.id} className={cn(row, "cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#EF8759]")}>
                  <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#F6F1E9] text-[#EF8759]"><CakeIcon className="h-6 w-6" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-semibold">Праздник {party.childName || "ребёнка"}</span>
                    <span className="block text-[14px] text-[#6F675F]">
                      {party.dateISO ? new Date(party.dateISO + "T12:00:00Z").toLocaleDateString("ru-RU", {
                        day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
                      }) : "Дата не выбрана"}
                    </span>
                  </span>
                  <input type="radio" name="birthday-scenario" className="sr-only" checked={checked}
                    onChange={() => { setSelected(party.id); setCreating(false); }} />
                  <span aria-hidden className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", checked ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9]")}>
                    {checked ? <CheckIcon className="size-4" /> : null}
                  </span>
                </label>
              );
            })}
            {/* Без сценариев выбирать не из чего: сразу спрашиваем имя. */}
            {creatingNew ? (
              <div className="space-y-2 pt-2">
                <label htmlFor="birthday-scenario-child" className={cn("block", SETTINGS_LABEL)}>Для кого праздник? <span className="font-normal text-[#6F675F]">Необязательно</span></label>
                <input id="birthday-scenario-child" value={childName} maxLength={120} onChange={(event) => setChildName(event.target.value)}
                  placeholder="Имя ребёнка" className={SETTINGS_INPUT} />
              </div>
            ) : (
              <button type="button" className={cn(row, "text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]")}
                onClick={() => { setCreating(true); setSelected(""); }}>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-[#EF8759] bg-[#FFF6F1] text-[#EF8759]">
                  <PlusIcon className="h-6 w-6" />
                </span>
                Новый сценарий
              </button>
            )}
          </div>

          {error && (
            <div role="alert" className="mt-3">
              <p className={SETTINGS_ERROR}>{error}</p>
              <button type="button" className="min-h-11 text-[15px] font-medium underline" onClick={() => void loadParties()}>Повторить загрузку</button>
            </div>
          )}

          <button type="button" disabled={submitting || (!creating && !selected)} onClick={() => void save()} className={PRIMARY}>
            {submitting ? "Сохраняем…" : "Сохранить в сценарий"}
          </button>
          <p className="mt-2.5 text-center text-[14px] text-[#5C544B]">Это не заявка и не бронь</p>
        </>
      )}
    </div>
    </div>
  );
}
