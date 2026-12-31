"use client";

import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { LABEL, PILL, PRIMARY, choice } from "@/components/activity/sheetUi";
import { BookingWindow, CommentField, ContactFields, FIELD, FIELD_ERROR, NOTE, PHONE_ERROR, isBookingPhone } from "@/components/request/bookingForm";
import { RequestSent } from "@/components/request/RequestSent";
import type { ShiftCtaContext } from "@/lib/offer/offerPageTypes";
import { cn } from "@/lib/utils";
import {
  useCampShiftBooking,
  type BookingFormValues,
} from "./hooks/useCampShiftBooking";

const schema = z.object({
  selectedChildId: z.string().optional(),
  customerName: z.string().min(2, "Введите имя (минимум 2 символа)").max(120),
  customerPhone: z.string().refine(isBookingPhone, PHONE_ERROR),
  customerEmail: z.string().max(200).refine(
    (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
    "Некорректный email",
  ),
  childName: z.string().min(2, "Укажите имя ребёнка").max(120),
  childAge: z.string().refine(
    (v) => !!v && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 18,
    "Выберите возраст ребёнка",
  ),
  comment: z.string().max(1000),
});

type BookingPrefillResponse = {
  authenticated: boolean;
  user: {
    id: string;
    displayName: string | null;
    email: string | null;
    phone: string | null;
    phoneVerified: boolean;
  } | null;
  children: Array<{
    id: string;
    name: string;
    birthDate: string | null;
    age: number | null;
  }>;
};

interface CampShiftBookingOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offerId: string;
  offerTitle: string;
  shift: ShiftCtaContext | null;
  shifts?: ShiftCtaContext[];
}

export function CampShiftBookingOverlay({
  open,
  onOpenChange,
  offerId,
  offerTitle,
  shift,
  shifts = [],
}: CampShiftBookingOverlayProps) {
  const { phase, apiError, submit, reset } = useCampShiftBooking();
  const [prefill, setPrefill] = useState<BookingPrefillResponse | null>(null);
  const [prefillLoading, setPrefillLoading] = useState(false);
  const [prefillLoadedForSession, setPrefillLoadedForSession] = useState(false);
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(shift?.shiftId ?? null);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    reset: resetForm,
    formState: { errors },
  } = useForm<BookingFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      selectedChildId: "",
      customerName: "",
      customerPhone: "",
      customerEmail: "",
      childName: "",
      childAge: "",
      comment: "",
    },
  });

  const selectedChildId = useWatch({
    control,
    name: "selectedChildId",
  });

  const shiftOptions = useMemo(() => {
    if (shifts.length > 0) return shifts;
    return shift ? [shift] : [];
  }, [shift, shifts]);

  const defaultShiftId = shift?.shiftId ?? shiftOptions[0]?.shiftId ?? null;

  const selectedShift = useMemo(() => {
    const effectiveShiftId = selectedShiftId ?? defaultShiftId;
    if (!effectiveShiftId) return shiftOptions[0] ?? null;
    return shiftOptions.find((item) => item.shiftId === effectiveShiftId) ?? shiftOptions[0] ?? null;
  }, [defaultShiftId, selectedShiftId, shiftOptions]);

  useEffect(() => {
    if (!open) {
      const timer = setTimeout(() => {
        reset();
        resetForm();
        setPrefillLoadedForSession(false);
        setPrefill(null);
        setSelectedShiftId(null);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [open, reset, resetForm]);

  useEffect(() => {
    if (!open || prefillLoadedForSession) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setPrefillLoading(true);
      }
    });

    fetch("/api/public/bookings/camp-shift/prefill", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("prefill_failed");
        return (await res.json()) as BookingPrefillResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setPrefill(data);

        if (data.user?.displayName) {
          setValue("customerName", data.user.displayName, { shouldDirty: false });
        }
        if (data.user?.email) {
          setValue("customerEmail", data.user.email, { shouldDirty: false });
        }
        if (data.user?.phoneVerified && data.user.phone) {
          setValue("customerPhone", data.user.phone, { shouldDirty: false });
        }
        if (data.children.length === 1) {
          const child = data.children[0];
          setValue("selectedChildId", child.id, { shouldDirty: false });
          setValue("childName", child.name, { shouldDirty: false });
          setValue("childAge", child.age != null ? String(child.age) : "", {
            shouldDirty: false,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPrefill({ authenticated: false, user: null, children: [] });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPrefillLoading(false);
          setPrefillLoadedForSession(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, prefillLoadedForSession, setValue]);

  useEffect(() => {
    if (phase === "error" && apiError && apiError.toLowerCase().includes("телефон")) {
      setError("customerPhone", { type: "server", message: apiError });
    }
  }, [phase, apiError, setError]);

  useEffect(() => {
    if (!selectedChildId || !prefill?.children?.length) return;
    const child = prefill.children.find((item) => item.id === selectedChildId);
    if (!child) return;
    setValue("childName", child.name, { shouldDirty: true });
    setValue("childAge", child.age != null ? String(child.age) : "", {
      shouldDirty: true,
    });
  }, [prefill?.children, selectedChildId, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    if (!selectedShift) return;
    await submit(offerId, selectedShift, values);
  });

  const busy = phase === "submitting" || prefillLoading;
  const children = prefill?.children ?? [];
  const shiftDates = (item: ShiftCtaContext) => [item.dateFrom, item.dateTo].filter(Boolean).join(" — ");
  const pickChild = (id: string) => {
    setValue("selectedChildId", id, { shouldDirty: true });
    if (!id) {
      setValue("childName", "", { shouldDirty: true });
      setValue("childAge", "", { shouldDirty: true });
    }
  };

  return (
    <BookingWindow open={open} onOpenChange={onOpenChange} title="Запись на смену лагеря" heading="Когда идём?"
      ticket={{ title: offerTitle, priceLabel: selectedShift?.price ?? undefined }}>
      {phase === "success" ? (
        <RequestSent requestNumber={null} authenticated={Boolean(prefill?.authenticated)} onClose={() => onOpenChange(false)} />
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-1 space-y-3">
          {shiftOptions.length > 0 ? (
            <div role="group" aria-label="Смена">
              <h3 className={LABEL}>Смена</h3>
              <div className="space-y-2">
                {shiftOptions.map((option) => {
                  const on = option.shiftId === selectedShift?.shiftId;
                  return (
                    <button key={option.shiftId} type="button" aria-pressed={on} onClick={() => setSelectedShiftId(option.shiftId)}
                      className={cn(choice(on), "flex w-full items-center justify-between gap-3 rounded-[18px] px-4 py-3 text-left")}>
                      <span className="min-w-0">
                        <span className="block text-[16px] font-semibold">{option.title || "Смена"}</span>
                        <span className="block text-[14px]">{[shiftDates(option), option.ageRange].filter(Boolean).join(" · ")}</span>
                        {on && option.promotionDetails ? <span className="block text-[13px] font-semibold text-[#A84A22]">{option.promotionDetails}</span> : null}
                      </span>
                      {option.price ? <span className="shrink-0 text-[15px] font-semibold">{option.price}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {children.length > 0 ? (
            <div role="group" aria-label="Кто идёт">
              <h3 className={LABEL}>Кто идёт?</h3>
              <div className="flex flex-wrap gap-2">
                {children.map((child) => (
                  <button key={child.id} type="button" aria-pressed={selectedChildId === child.id} onClick={() => pickChild(child.id)}
                    className={cn(PILL, choice(selectedChildId === child.id))}>{child.name || "Ребёнок"}</button>
                ))}
                <button type="button" aria-pressed={!selectedChildId} onClick={() => pickChild("")} className={cn(PILL, choice(!selectedChildId))}>Другой</button>
              </div>
            </div>
          ) : null}

          <input type="text" placeholder="Имя ребёнка" aria-label="Имя ребёнка" aria-invalid={Boolean(errors.childName)} className={FIELD} {...register("childName")} />
          {errors.childName ? <p role="alert" className={FIELD_ERROR}>{errors.childName.message}</p> : null}
          <input type="number" inputMode="numeric" min={0} max={18} placeholder="Возраст ребёнка" aria-label="Возраст ребёнка" aria-invalid={Boolean(errors.childAge)} className={FIELD} {...register("childAge")} />
          {errors.childAge ? <p role="alert" className={FIELD_ERROR}>{errors.childAge.message}</p> : null}

          <Controller name="customerPhone" control={control} render={({ field }) => (
            <ContactFields phone={field.value} onPhone={field.onChange} phoneError={errors.customerPhone?.message}
              name={{ ...register("customerName") }} nameError={errors.customerName?.message} />
          )} />
          <input type="email" placeholder="Email (необязательно)" aria-label="Email" autoComplete="email" aria-invalid={Boolean(errors.customerEmail)} className={FIELD} {...register("customerEmail")} />
          {errors.customerEmail ? <p role="alert" className={FIELD_ERROR}>{errors.customerEmail.message}</p> : null}
          <CommentField {...register("comment")} />

          {phase === "error" && apiError && !apiError.toLowerCase().includes("телефон") ? <p role="alert" className={FIELD_ERROR}>{apiError}</p> : null}
          <button type="submit" disabled={busy} className={PRIMARY}>{phase === "submitting" ? "Отправляем…" : "Отправить заявку"}</button>
          <p className={NOTE}>Нажимая кнопку, вы соглашаетесь на обработку персональных данных.</p>
        </form>
      )}
    </BookingWindow>
  );
}
