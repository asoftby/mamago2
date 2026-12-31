"use client";

/**
 * Shared "Отправить заявку" form for Offer/Event/Place pages; it looks like
 * the class sign-up windows.
 *
 * Unlike that booking form, Direct has no anonymous path: submitting
 * requires an authenticated customerUserId. If the user isn't logged in
 * when they hit submit, the typed draft is stashed (sessionStorage, see
 * directDraftStorage.ts) and they're sent to /login?redirectTo=<thisPage>;
 * on return the page reopens this modal pre-filled so they can finish
 * sending without retyping anything.
 */

import { PRIMARY } from "@/components/activity/sheetUi";
import { AREA, BookingWindow, FIELD, FIELD_ERROR, NOTE } from "@/components/request/bookingForm";
import { RequestSent } from "@/components/request/RequestSent";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { buildAuthUrl } from "@/lib/auth/redirectTo";
import { useCurrentPath } from "@/hooks/useCurrentPath";
import {
  saveDirectRequestDraft,
  type DirectRequestDraft,
} from "@/lib/direct/directDraftStorage";

const schema = z.object({
  comment: z.string().min(1, "Расскажите, что вас интересует").max(2000),
  date: z.string().max(60).optional(),
  childAge: z.string().max(20).optional(),
  guestsCount: z.string().max(10).optional(),
});
type FormValues = z.infer<typeof schema>;
type Phase = "form" | "submitting" | "success" | "error";

export type DirectPublicationRef = {
  publicationType: "OFFER" | "EVENT" | "PLACE";
  offerId?: string;
  activityId?: string;
  placeId?: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publicationRef: DirectPublicationRef;
  publicationTitle: string;
  brandName: string;
  /** Pre-fill on resume-after-login. */
  initialValues?: Partial<FormValues>;
  bookingIntent?: boolean;
  /** Write to the organizer about the customer's own booking request (links the thread to it). */
  bookingRequestId?: string;
};

export function DirectRequestModal({
  open, onOpenChange, publicationRef, publicationTitle, brandName, initialValues, bookingIntent = false, bookingRequestId,
}: Props) {
  const router = useRouter();
  const currentPath = useCurrentPath();
  const [phase, setPhase] = useState<Phase>("form");
  const [apiError, setApiError] = useState<string | null>(null);
  const [threadHref, setThreadHref] = useState<string | null>(null);

  const { register, handleSubmit, formState: { errors }, reset } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      comment: initialValues?.comment ?? (bookingIntent ? "Хочу записаться на занятие" : ""),
      date: initialValues?.date ?? "",
      childAge: initialValues?.childAge ?? "",
      guestsCount: initialValues?.guestsCount ?? "",
    },
  });

  // Restore the draft after the login redirect; react-hook-form only reads
  // defaultValues on first mount.
  useEffect(() => {
    if (initialValues) reset({
      comment: initialValues.comment ?? (bookingIntent ? "Хочу записаться на занятие" : ""),
      date: initialValues.date ?? "",
      childAge: initialValues.childAge ?? "",
      guestsCount: initialValues.guestsCount ?? "",
    });
  }, [initialValues, bookingIntent, reset]);

  async function onSubmit(values: FormValues) {
    setPhase("submitting");
    setApiError(null);
    try {
      const res = await fetch("/api/public/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...publicationRef, ...values, ...(bookingRequestId ? { bookingRequestId } : {}) }),
      });

      if (res.status === 401) {
        // Not logged in — stash the draft and resume on return, instead of
        // erroring out (Direct has no anonymous path, unlike booking).
        const draft: DirectRequestDraft = { ...publicationRef, ...values };
        saveDirectRequestDraft(draft);
        router.push(buildAuthUrl({ redirectTo: currentPath }));
        return;
      }

      const json = await res.json() as { threadId?: string; threadNumber?: number; error?: string };
      if (!res.ok || !json.threadId) {
        setApiError(json.error ?? "Не удалось отправить заявку.");
        setPhase("error");
        return;
      }
      setThreadHref(`/me/direct/${json.threadId}`);
      setPhase("success");
    } catch {
      setApiError("Ошибка соединения. Попробуйте ещё раз.");
      setPhase("error");
    }
  }

  function handleClose(val: boolean) {
    if (!val) {
      reset();
      setPhase("form");
      setApiError(null);
      setThreadHref(null);
    }
    onOpenChange(val);
  }

  const title = bookingIntent ? "Запись на занятие" : "Отправить заявку";

  return (
    <BookingWindow open={open} onOpenChange={handleClose} title={title} heading={phase === "success" ? null : title}
      ticket={{ title: publicationTitle, venue: brandName }}>
      {phase === "success" ? (
        <RequestSent requestNumber={null} authenticated onClose={() => handleClose(false)}
          text={`${brandName} ответит в личных сообщениях.`} link={threadHref ? { href: threadHref, label: "Открыть сообщения" } : null} />
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-2 pt-4">
          <textarea aria-label="Комментарий" rows={3} className={AREA}
            placeholder={bookingIntent ? "Уточните пожелания по записи" : "Что вас интересует?"} {...register("comment")} />
          {errors.comment?.message ? <p className={FIELD_ERROR}>{errors.comment.message}</p> : null}
          <input aria-label="Когда удобно" className={FIELD} placeholder="Когда удобно (необязательно)" {...register("date")} />
          {bookingIntent ? (
            <input aria-label="Возраст ребёнка" className={FIELD} inputMode="numeric" placeholder="Возраст ребёнка (необязательно)" {...register("childAge")} />
          ) : (
            <input aria-label="Сколько человек" className={FIELD} inputMode="numeric" placeholder="Сколько человек (необязательно)" {...register("guestsCount")} />
          )}
          {phase === "error" && apiError ? <p role="alert" className={FIELD_ERROR}>{apiError}</p> : null}
          <button type="submit" className={PRIMARY} disabled={phase === "submitting"}>
            {phase === "submitting" ? "Отправляем…" : "Отправить заявку"}
          </button>
          <p className={NOTE}>Ответ придёт в личные сообщения.</p>
        </form>
      )}
    </BookingWindow>
  );
}
