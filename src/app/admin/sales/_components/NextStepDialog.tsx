"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toMinskInput } from "@/features/sales/model";
import { NextStepFields } from "./fields";
import { SalesDialog } from "./SalesDialog";
import { salesRequest, useSalesAction } from "./useSalesAction";

export function NextStepDialog({ clientKey, clientName, next, onClose }: {
  clientKey: string;
  clientName: string;
  next: { text: string; at: string } | null;
  onClose: () => void;
}) {
  const { pending, error, setError, run } = useSalesAction();
  const [text, setText] = useState(next?.text ?? "");
  const [at, setAt] = useState(next ? toMinskInput(next.at) : "");
  const save = (value: { text: string; at: string } | null) => void run(
    () => salesRequest(`/sales/clients/${clientKey}`, { action: "next", next: value }, "PATCH"),
    { success: value ? "Следующий шаг назначен" : "Следующий шаг убран", onDone: onClose },
  );
  return (
    <SalesDialog title="Следующий шаг" subtitle={clientName} pending={pending} error={error} onClose={onClose} onSubmit={() => {
      if (!text.trim()) return setError("Напишите, что сделать дальше");
      if (!at) return setError("Выберите дату");
      save({ text, at });
    }}>
      <NextStepFields text={text} at={at} onText={setText} onAt={setAt} />
      {next ? <Button type="button" variant="ghost" disabled={pending} onClick={() => save(null)}>Убрать следующий шаг</Button> : null}
    </SalesDialog>
  );
}
