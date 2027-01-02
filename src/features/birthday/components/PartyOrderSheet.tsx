"use client";

import * as React from "react";
import { BirthdayScenarioSaveStep } from "./BirthdayScenarioSaveStep";
import { PartyRequestWindow } from "./PartyRequestWindow";
import { ActivityTicketCard, type ActivityTicketSource } from "@/components/activity/ActivityTicketCard";
import { BODY, HEADING, SheetDialog } from "@/components/activity/sheetUi";

type View = "choose" | "scenario" | "request";

const OPTION = "w-full rounded-[20px] bg-[#F6F1E9] p-[18px] text-left outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";

/** «Заказать» праздничное предложение: в сценарий ДР или отдельной заявкой исполнителю. */
export function PartyOrderSheet({ open, onOpenChange, offerId, title, ticket, direct, scenario }: {
  open: boolean; onOpenChange: (open: boolean) => void; offerId: string; title: string;
  ticket: ActivityTicketSource; direct: boolean; scenario: boolean;
}) {
  // Without the builder there is nothing to choose: the request form opens at once.
  const first: View = scenario ? "choose" : "request";
  const [view, setView] = React.useState<View>(first);
  const close = () => { onOpenChange(false); setView(first); };
  const change = (next: boolean) => { if (next) onOpenChange(true); else close(); };

  if (view === "request") {
    return <PartyRequestWindow open={open} onOpenChange={change} offerId={offerId} ticket={ticket} />;
  }
  return (
    <SheetDialog open={open} onOpenChange={change} title="Заказать">
      {view === "scenario" ? (
        <BirthdayScenarioSaveStep offerId={offerId} title={title} ticket={ticket}
          onBack={() => setView("choose")} onClose={close} />
      ) : (
        <div className={BODY}>
          <h2 className={HEADING}>Заказать</h2>
          <div className="mt-4"><ActivityTicketCard source={ticket} /></div>
          <div className="mt-4 space-y-2.5">
            <button type="button" className={OPTION} onClick={() => setView("scenario")}>
              <span className="block text-[17px] font-semibold text-[#141210]">Добавить в сценарий ДР</span>
              <span className="mt-1 block text-[15px] text-[#5C544B]">Соберите исполнителей заранее. Заявка пока не отправляется.</span>
            </button>
            {direct ? (
              <button type="button" className={OPTION} onClick={() => setView("request")}>
                <span className="block text-[17px] font-semibold text-[#141210]">Заказать отдельно</span>
                <span className="mt-1 block text-[15px] text-[#5C544B]">Заявка только этому исполнителю.</span>
              </button>
            ) : null}
          </div>
        </div>
      )}
    </SheetDialog>
  );
}
