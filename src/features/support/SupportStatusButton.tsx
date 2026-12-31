"use client";

import { useState } from "react";
import { SUBMIT } from "@/components/business/shared/modalFields";
import { ChevronDownIcon } from "@/components/icons/solar";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { cn } from "@/lib/utils";
import type { SupportThreadItem } from "./SupportConversation";
import { SUPPORT_DOT, SUPPORT_TONE, supportStatus } from "./SupportThreadList";

type Status = SupportThreadItem["status"];

const HINTS: Record<Status, string> = {
  NEW: "Ещё не взяли в работу",
  IN_PROGRESS: "Разбираемся, переписка открыта",
  CLOSED: "Вопрос решён, писать сюда больше нельзя",
};

/** Статус меняется только через окно: выбрать и подтвердить. `onSave` отвечает, получилось ли. */
export function SupportStatusButton({ status, onSave }: { status: Status; onSave: (status: Status) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(status);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");

  async function save() {
    setState("saving");
    const saved = await onSave(choice);
    setState(saved ? "idle" : "failed");
    if (saved) setOpen(false);
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`Статус обращения: ${supportStatus(status, "STAFF")}. Изменить`}
        onClick={() => { setChoice(status); setState("idle"); setOpen(true); }}
        className={cn("flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-current", SUPPORT_TONE[status])}>
        {supportStatus(status, "STAFF")}
        <ChevronDownIcon aria-hidden className="h-4 w-4" />
      </button>
      <ResponsiveOverlay open={open} onOpenChange={setOpen} a11yTitle="Статус обращения" title="Статус обращения" heightMode="content"
        dialogContentClassName="sm:max-w-md bg-[#FBF8F4]" sheetContentClassName="bg-[#FBF8F4]" bodyClassName="px-4 pb-6 pt-4">
        <div className="space-y-4">
          <fieldset disabled={state === "saving"} className="space-y-2">
            <legend className="sr-only">Новый статус</legend>
            {(Object.keys(HINTS) as Status[]).map((value) => (
              <label key={value} className="flex cursor-pointer items-center gap-3 rounded-2xl bg-white p-4 ring-[var(--cabinet-accent,#0369A1)] has-[:checked]:ring-2 has-[:focus-visible]:ring-2">
                <input type="radio" name="support-status" checked={choice === value} onChange={() => setChoice(value)} className="h-4 w-4 accent-[var(--cabinet-accent,#0369A1)]" />
                <span className="min-w-0 flex-1">
                  <strong className="flex items-center gap-2 text-base text-[#141210]">
                    <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", SUPPORT_DOT[value])} />
                    {supportStatus(value, "STAFF")}
                  </strong>
                  <span className="block text-sm text-[#6F675F]">{HINTS[value]}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {state === "failed" ? <p role="alert" className="text-sm text-[#9B1C31]">Не удалось изменить статус. Повторите ещё раз.</p> : null}
          <button type="button" onClick={() => void save()} disabled={choice === status || state === "saving"}
            className={cn(SUBMIT, "bg-[var(--cabinet-accent,#0369A1)] focus-visible:ring-[var(--cabinet-accent,#0369A1)]")}>
            {state === "saving" ? "Сохраняем…" : "Подтвердить"}
          </button>
        </div>
      </ResponsiveOverlay>
    </>
  );
}
