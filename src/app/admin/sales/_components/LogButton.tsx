"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LogContactDialog } from "./LogContactDialog";
import { NextStepDialog } from "./NextStepDialog";

/** The one action of a row in «Сегодня»: write down the talk, or plan the first step. */
export function LogButton({ clientKey, clientName, planned }: { clientKey: string; clientName: string; planned: boolean }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button type="button" variant="outline" size="lg" className="rounded-full" onClick={() => setOpen(true)}
        aria-label={`${planned ? "Записать контакт" : "Назначить следующий шаг"}: ${clientName}`}>
        {planned ? "Записать" : "Назначить"}
      </Button>
      {open ? planned ? <LogContactDialog clientKey={clientKey} clientName={clientName} onClose={close} />
        : <NextStepDialog clientKey={clientKey} clientName={clientName} next={null} onClose={close} /> : null}
    </>
  );
}
