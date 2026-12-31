"use client";

import { useState } from "react";
import { Trash2 } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeSessionTicketUrl, SESSION_TICKET_URL_MAX_LENGTH } from "@/lib/event/sessionTicketUrl";
import type { EventScheduleItem, ScheduleSessionUpdates } from "./types";

export function SessionTicketLinkFields({ item, onChange, disabled }: {
  item: EventScheduleItem;
  onChange: (updates: ScheduleSessionUpdates) => void;
  disabled: boolean;
}) {
  const value = typeof item.buyUrl === "string" ? item.buyUrl : "";
  const overrides = Array.isArray(item.buyUrlOverrides)
    ? item.buyUrlOverrides.filter((o) => o && typeof o.date === "string").map((o) => ({
      date: o.date, buyUrl: typeof o.buyUrl === "string" ? o.buyUrl : null,
    })) : [];
  const [open, setOpen] = useState(Boolean(value || overrides.length));
  const invalid = Boolean(value.trim() && !normalizeSessionTicketUrl(value));
  const isSeries = item.recurringEnabled || Boolean(item.dateEnd && item.dateEnd !== item.date);
  if (!open && !value && !overrides.length) {
    return disabled ? null : (
      <Button type="button" variant="ghost" className="min-h-11 px-0 text-primary"
        onClick={() => setOpen(true)}>
        + Ссылка на билет
      </Button>
    );
  }
  return (
    <div className="min-w-0 space-y-3">
      <div className="space-y-1">
        <Label htmlFor={`buy-url-${item.id}`}>Ссылка на билет{isSeries ? " для всех повторений" : ""}</Label>
        <Input id={`buy-url-${item.id}`} type="text" inputMode="url"
          className="min-w-0 text-base" value={value} disabled={disabled}
          maxLength={SESSION_TICKET_URL_MAX_LENGTH} placeholder="https://..."
          aria-invalid={invalid || undefined}
          aria-describedby={`buy-url-hint-${item.id}`}
          onChange={(e) => onChange({ buyUrl: e.target.value || null })} />
        <p id={`buy-url-hint-${item.id}`} className={invalid ? "text-xs text-danger" : "text-xs text-muted-foreground"}>
          {invalid ? "Укажите корректную ссылку http:// или https://" : "Необязательно. Если пусто, используется общая ссылка события."}
        </p>
      </div>
      {(isSeries || overrides.length > 0) && (
        <div className="space-y-3">
          {overrides.map((override, index) => {
            const invalidUrl = Boolean(override.buyUrl?.trim() && !normalizeSessionTicketUrl(override.buyUrl));
            const duplicate = Boolean(override.date && overrides.some((other, i) => i !== index && other.date === override.date));
            return (
              <div key={index} className="min-w-0 space-y-2 border-t border-border pt-3">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <Label htmlFor={`buy-date-${item.id}-${index}`}>Дата исключения</Label>
                    <Input id={`buy-date-${item.id}-${index}`} type="date" disabled={disabled}
                      className="block w-full min-w-0 max-w-full text-base"
                      value={override.date} aria-invalid={duplicate || undefined}
                      onChange={(e) => onChange({ buyUrlOverrides: overrides.map((o, i) => i === index ? { ...o, date: e.target.value } : o) })} />
                  </div>
                  <Button type="button" variant="ghost" size="icon-lg" disabled={disabled}
                    aria-label="Удалить исключение" onClick={() => onChange({ buyUrlOverrides: overrides.filter((_, i) => i !== index) })}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                {duplicate && <p className="text-xs text-danger">Для этой даты уже есть исключение.</p>}
                <Label htmlFor={`buy-override-${item.id}-${index}`}>Ссылка для этой даты</Label>
                <Input id={`buy-override-${item.id}-${index}`} type="text" inputMode="url"
                  className="min-w-0 text-base" disabled={disabled} maxLength={SESSION_TICKET_URL_MAX_LENGTH}
                  placeholder="https://..." value={override.buyUrl ?? ""} aria-invalid={invalidUrl || undefined}
                  onChange={(e) => onChange({ buyUrlOverrides: overrides.map((o, i) => i === index ? { ...o, buyUrl: e.target.value || null } : o) })} />
                <p className={invalidUrl ? "text-xs text-danger" : "text-xs text-muted-foreground"}>
                  {invalidUrl ? "Укажите корректную ссылку http:// или https://" : "Пустая ссылка наследует общую ссылку события, а не ссылку повторений."}
                </p>
              </div>
            );
          })}
          {!disabled && isSeries && (
            <Button type="button" variant="ghost" className="min-h-11 px-0 text-primary"
              onClick={() => onChange({ buyUrl: value || null, buyUrlOverrides: [...overrides, { date: "", buyUrl: null }] })}>
              + Ссылка для отдельной даты
            </Button>
          )}
        </div>
      )}
      {!disabled && (
        <Button type="button" variant="ghost" className="min-h-11 px-0 text-muted-foreground"
          onClick={() => { onChange({ buyUrl: null, buyUrlOverrides: [] }); setOpen(false); }}>
          Использовать общую ссылку
        </Button>
      )}
    </div>
  );
}
