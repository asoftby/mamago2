"use client";

import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";

const DEFAULT_TIME = "10:00";

/** Дата и время одним полем: общий календарь плюс время. Значение — «YYYY-MM-DDTHH:mm» или пустая строка. */
export function DateTimeField({ value, onChange, disabled, "aria-label": ariaLabel }: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  "aria-label": string;
}) {
  const [date = "", time = ""] = value.split("T");
  return (
    <div className="space-y-2">
      <DateField
        aria-label={ariaLabel}
        value={date}
        onChange={(next) => onChange(next ? `${next}T${time || DEFAULT_TIME}` : "")}
        disablePast={false}
        disabled={disabled}
        clearable
      />
      {date ? (
        <Input
          type="time"
          aria-label={`${ariaLabel}: время`}
          value={time}
          onChange={(e) => onChange(`${date}T${e.target.value || DEFAULT_TIME}`)}
          disabled={disabled}
          className="max-w-40"
        />
      ) : null}
    </div>
  );
}
