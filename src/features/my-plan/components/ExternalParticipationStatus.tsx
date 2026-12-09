"use client";
import { useState } from "react";
import { ChevronDown, CheckCircle2 } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { toast } from "@/lib/toast";
import { externalPromptCopy, type ExternalParticipationState } from "../lib/externalParticipation";
import { postExternalParticipation } from "../lib/externalParticipationClient";

export function ExternalParticipationStatus({ state, planItemId, date, onChanged }: {
  state: ExternalParticipationState; planItemId: string; date: string; onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const copy = externalPromptCopy(state.kind);
  async function change() {
    setSaving(true);
    try {
      await postExternalParticipation({ planItemId, activityId: state.activityId, date, startsAt: state.startsAt, action: state.confirmed ? "undo" : "yes" });
      setOpen(false);
      onChanged?.();
    } catch { toast.error("Не удалось обновить статус"); }
    finally { setSaving(false); }
  }
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" className={`inline-flex items-center gap-1 text-left text-[13px] font-medium leading-snug ${state.confirmed ? "text-[var(--success-hover)]" : "text-[var(--mp-tx)]"}`} aria-label={`${state.confirmed ? copy.confirmed : copy.needed}. Изменить статус`}>
        {state.confirmed ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> : null}
        <span>{state.confirmed ? copy.confirmed : copy.needed}</span><ChevronDown className="h-3 w-3 shrink-0" aria-hidden />
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" className="z-[150] w-auto max-w-[240px] p-1.5">
      <button type="button" disabled={saving} onClick={() => void change()} className="min-h-11 rounded-lg px-3 text-left text-sm hover:bg-neutral-100 disabled:opacity-50">
        {state.confirmed ? "Отменить отметку" : state.kind === "ticket" ? "Отметить: билеты куплены" : "Отметить: записались"}
      </button>
    </PopoverContent>
  </Popover>;
}
