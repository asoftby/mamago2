"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { DiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { EventDateCalendar, hasCustomDates } from "./EventWhenFilter";

type Dates = Partial<DiscoveryFilters>;

/** Содержимое окна: выбор живёт здесь, пока не готов, поэтому список под окном не перестраивается. */
function DatesDraft({ applied, onApply }: { applied: DiscoveryFilters; onApply: (dates: Dates) => void }) {
  const [draft, setDraft] = useState(applied);
  const { whenPreset, dateFrom, dateTo } = draft;
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <EventDateCalendar months={2} applied={draft}
          onChange={(dates) => setDraft((current) => ({ ...current, ...dates }))} />
      </div>
      {/* Окно закрывается только по подтверждению: выбранное можно поменять. */}
      <div className="shrink-0 border-t border-[#141210]/10 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <Button className="h-12 w-full rounded-full text-[16px]" disabled={!hasCustomDates(draft)}
          onClick={() => onApply({ whenPreset, dateFrom, dateTo })}>
          Показать события
        </Button>
      </div>
    </>
  );
}

/** Окно выбора дат: выезжает снизу, видны два месяца. */
export function EventDatesSheet({ open, onOpenChange, applied, onApply }: {
  open: boolean; onOpenChange: (open: boolean) => void; applied: DiscoveryFilters; onApply: (dates: Dates) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined}
        className="flex max-h-[92dvh] flex-col gap-0 rounded-t-[32px] bg-white p-0">
        <div className="flex shrink-0 items-center border-b border-[#141210]/10 px-3.5 py-3">
          <ModalCloseButton type="button" size="touch" className="shrink-0" onClick={() => onOpenChange(false)} />
          <SheetTitle className="flex-1 text-center text-[17px] font-semibold text-[#141210]">Даты</SheetTitle>
          <span aria-hidden className="w-11" />
        </div>
        <DatesDraft applied={applied} onApply={(dates) => { onApply(dates); onOpenChange(false); }} />
      </SheetContent>
    </Sheet>
  );
}
