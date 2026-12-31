"use client";

/**
 * Единственный набор деталей окон записи: на событие, на занятие и сообщение организатору.
 * Окно, карточка в шапке, поле, счётчик и контакты меняются только здесь.
 */
import { useState, type ComponentProps, type ReactNode } from "react";
import { ActivityTicketCard, type ActivityTicketSource } from "@/components/activity/ActivityTicketCard";
import { BODY, HEADING, SheetDialog } from "@/components/activity/sheetUi";
import { PhoneInputByMask } from "@/components/phone/PhoneInputByMask";
import { cn } from "@/lib/utils";

export const FIELD = "h-14 w-full min-w-0 rounded-2xl border-0 bg-[#F6F1E9] px-4 text-[16px] text-[#141210] outline-none placeholder:text-[#6F675F] focus-visible:ring-2 focus-visible:ring-[#EF8759] aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-500";
export const AREA = cn(FIELD, "h-auto resize-none py-3");
export const FIELD_ERROR = "text-[13px] font-semibold text-red-700";
export const NOTE = "mt-2 text-center text-[13px] text-[#6F675F]";

export const PHONE_ERROR = "Введите телефон";
export const isBookingPhone = (value: string) =>
  /^\+\d{7,15}$/.test(value) && (!value.startsWith("+375") || value.length === 13);

export function BookingWindow({ open, onOpenChange, title, heading, ticket, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string;
  heading?: ReactNode; ticket: ActivityTicketSource; children: ReactNode;
}) {
  return (
    <SheetDialog open={open} onOpenChange={onOpenChange} title={title}>
      {/* После отправки остаётся только экран «Заявка отправлена». */}
      <div className={cn(BODY, "[&:has([data-sent])>[data-head]]:hidden")}>
        <div data-head>
          {heading ? <h2 className={HEADING}>{heading}</h2> : null}
          <div className="mt-4"><ActivityTicketCard source={ticket} /></div>
        </div>
        {children}
      </div>
    </SheetDialog>
  );
}

const STEP = "flex size-11 items-center justify-center rounded-full bg-[#F6F1E9] text-[20px] outline-none focus-visible:ring-2 focus-visible:ring-[#141210] disabled:opacity-40";
export const STEP_BUTTON = STEP;

/** Счётчик «− N +». */
export function Stepper({ label, of, value, min = 0, max, onChange }: {
  label: string; of: string; value: number; min?: number; max: number; onChange: (next: number) => void;
}) {
  return (
    <div className="mt-3 flex items-center justify-between gap-3">
      <span className="text-[16px]">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`Меньше ${of}`} disabled={value <= min} className={STEP} onClick={() => onChange(value - 1)}>−</button>
        <span className="min-w-6 text-center text-[17px] font-semibold" aria-live="polite">{value}</span>
        <button type="button" aria-label={`Больше ${of}`} disabled={value >= max} className={STEP} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}

/** Комментарий спрятан, пока он не нужен. */
export function CommentField({ placeholder, ...props }: ComponentProps<"textarea">) {
  const [open, setOpen] = useState(false);
  return open ? (
    <textarea rows={3} autoFocus maxLength={500} placeholder={placeholder} aria-label="Комментарий" className={AREA} {...props} />
  ) : (
    <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-[16px] font-medium text-[#6F675F]">+ Комментарий</button>
  );
}

/** Телефон с маской и имя. */
export function ContactFields({ phone, onPhone, phoneError, name, nameError }: {
  phone: string; onPhone: (value: string) => void; phoneError?: string;
  name: ComponentProps<"input">; nameError?: string;
}) {
  return (
    <>
      <PhoneInputByMask valueE164={phone} onChangeE164={onPhone} aria-label="Телефон" className={FIELD} />
      {phoneError ? <p role="alert" className={FIELD_ERROR}>{phoneError}</p> : null}
      <input type="text" placeholder="Ваше имя" aria-label="Ваше имя" autoComplete="name" aria-invalid={Boolean(nameError)} className={FIELD} {...name} />
      {nameError ? <p role="alert" className={FIELD_ERROR}>{nameError}</p> : null}
    </>
  );
}
