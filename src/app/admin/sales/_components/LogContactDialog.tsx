"use client";

import { useState } from "react";
import { toast } from "sonner";
import { DateTimeField } from "@/components/ui/date-time-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Chip } from "@/components/ui/Chip";
import {
  CHANNELS, CHANNEL_LABELS, CONTACT_TYPES, CONTACT_TYPE_LABELS, DIRECTIONS, DIRECTION_LABELS, LOST_REASONS,
  LOST_REASON_LABELS, OUTCOMES, OUTCOME_LABELS, toMinskInput, type ContactType,
} from "@/features/sales/model";
import { ChipChoice, NextStepFields } from "./fields";
import { SalesDialog } from "./SalesDialog";
import { salesRequest, useSalesAction } from "./useSalesAction";

/** Records one conversation. There is no way out without a next step, unless the client refused. */
export function LogContactDialog({ clientKey, clientName, people = [], initialType = "CALL", onClose }: {
  clientKey: string;
  clientName: string;
  people?: string[];
  initialType?: ContactType;
  onClose: () => void;
}) {
  const { pending, error, setError, run } = useSalesAction();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [type, setType] = useState<ContactType>(initialType);
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>("TELEGRAM");
  const [direction, setDirection] = useState<(typeof DIRECTIONS)[number]>("OUTBOUND");
  const [contactName, setContactName] = useState(people[0] ?? "");
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number] | null>(null);
  const [lostReason, setLostReason] = useState<(typeof LOST_REASONS)[number] | null>(null);
  const [text, setText] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => toMinskInput(new Date()));
  const [nextText, setNextText] = useState("");
  const [nextAt, setNextAt] = useState("");
  const note = type === "NOTE";
  const refused = !note && outcome === "REFUSED";

  function submit() {
    if (!note && !outcome) return setError("Выберите итог");
    if (!text.trim() && (note || outcome !== "NO_ANSWER")) return setError("Напишите пару слов о разговоре");
    if (!occurredAt) return setError("Укажите, когда это было");
    if (refused && !lostReason) return setError("Выберите причину отказа");
    const planned = Boolean(nextText.trim() || nextAt);
    if (planned || !(note || refused)) {
      if (!nextText.trim()) return setError("Напишите следующий шаг, чтобы клиент не потерялся");
      if (!nextAt) return setError("Выберите дату следующего шага");
    }
    void run(() => salesRequest(`/sales/clients/${clientKey}/log`, {
      type, text, occurredAt, requestKey,
      ...(note ? {} : { direction, outcome, contactName: contactName || null, channel: type === "MESSAGE" ? channel : null }),
      lostReason: refused ? lostReason : null,
      next: planned ? { text: nextText, at: nextAt } : null,
    }), { onDone: () => { toast.success("Записано"); onClose(); } });
  }

  return (
    <SalesDialog title="Записать контакт" subtitle={clientName} pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      <ChipChoice label="Что было" options={CONTACT_TYPES} labels={CONTACT_TYPE_LABELS} value={type} onChange={setType} />
      {type === "MESSAGE" ? <ChipChoice label="Где" options={CHANNELS} labels={CHANNEL_LABELS} value={channel} onChange={setChannel} /> : null}
      {note ? null : (
        <>
          <ChipChoice label="Кто начал" options={DIRECTIONS} labels={DIRECTION_LABELS} value={direction} onChange={setDirection} />
          {people.length > 1 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#141210]">С кем</p>
              <div className="flex flex-wrap gap-2">
                {people.map((name) => (
                  <Chip key={name} type="button" className="max-w-full" active={contactName === name} aria-pressed={contactName === name} onClick={() => setContactName(name)}>
                    <span className="truncate">{name}</span>
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
          <ChipChoice label="Итог" options={OUTCOMES} labels={OUTCOME_LABELS} value={outcome} onChange={setOutcome} />
        </>
      )}
      {refused ? <ChipChoice label="Причина отказа" options={LOST_REASONS} labels={LOST_REASON_LABELS} value={lostReason} onChange={setLostReason} /> : null}
      <div className="space-y-2">
        <Label htmlFor="sales-log-text">{note ? "Заметка" : "О чём говорили"}</Label>
        <Textarea id="sales-log-text" value={text} maxLength={4000} rows={3} onChange={(event) => setText(event.target.value)} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-[#141210]">Когда это было</p>
        <DateTimeField aria-label="Когда это было" value={occurredAt} onChange={setOccurredAt} />
      </div>
      <NextStepFields text={nextText} at={nextAt} onText={setNextText} onAt={setNextAt} optional={note || refused} />
    </SalesDialog>
  );
}
