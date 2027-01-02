"use client";

import { useId } from "react";
import { Chip } from "@/components/ui/Chip";
import { DateTimeField } from "@/components/ui/date-time-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDaysLocal, getLocalDateKey } from "@/lib/date/localDateKey";

export function ChipChoice<T extends string>({ label, options, labels, value, onChange }: {
  label: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T | null;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <p id={id} className="text-sm font-medium text-[#141210]">{label}</p>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Chip key={option} type="button" active={value === option} aria-pressed={value === option} onClick={() => onChange(option)}>
            {labels[option]}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function TextField({ label, value, onChange, ...props }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} {...props} />
    </div>
  );
}

const QUICK_DAYS = [["Завтра", 1], ["Через 3 дня", 3], ["Через неделю", 7], ["Через месяц", 30]] as const;

/** What to do next and when: the same pair of fields after a conversation and on the card. */
export function NextStepFields({ text, at, onText, onAt, optional = false }: {
  text: string;
  at: string;
  onText: (value: string) => void;
  onAt: (value: string) => void;
  optional?: boolean;
}) {
  return (
    <div className="space-y-3">
      <TextField label={optional ? "Следующий шаг, если нужен" : "Следующий шаг"} value={text} onChange={onText}
        maxLength={240} placeholder="Что сделать дальше" />
      <div className="flex flex-wrap gap-2">
        {QUICK_DAYS.map(([label, days]) => {
          const value = `${addDaysLocal(getLocalDateKey(new Date()), days)}T11:00`;
          return <Chip key={label} type="button" active={at === value} aria-pressed={at === value} onClick={() => onAt(value)}>{label}</Chip>;
        })}
      </div>
      <DateTimeField aria-label="Когда" value={at} onChange={onAt} />
    </div>
  );
}

export function FormError({ children }: { children: string }) {
  return children ? <p role="alert" className="text-sm text-red-600">{children}</p> : null;
}
