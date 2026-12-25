"use client";
import { useState } from "react";
import { postPublicReview } from "./planExperienceApi";
import { ReviewSheet } from "./ReviewSheet";

export function PublicVisitReview({ experienceId, endpoint, heading = "Оцените посещение", onSubmitted, initialStatus, rejectionReason, privateComment }: { onSubmitted?: () => void; initialStatus?: "PENDING" | "PUBLISHED" | "REJECTED"; rejectionReason?: string | null; privateComment?: string | null; heading?: string } & ({ experienceId: string; endpoint?: never } | { experienceId?: never; endpoint: string })) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [status, setStatus] = useState<string | null>(initialStatus === "REJECTED" ? null : initialStatus ?? null);
  return <div className="mt-3 rounded-xl bg-white p-3 text-neutral-900">
    {initialStatus === "REJECTED" && !status ? <p className="text-sm">Отзыв отклонён{rejectionReason ? `: ${rejectionReason}` : ""}. Можно отправить новый.</p> : null}
    {status ? <p role="status" className="text-sm">{status === "PUBLISHED" ? "Ваш отзыв уже опубликован" : "Отзыв отправлен на модерацию"}</p> : <button type="button" className="min-h-11 text-sm font-semibold underline underline-offset-4" onClick={() => setOpen(true)}>Оставить публичный отзыв</button>}
    <ReviewSheet open={open} title={heading} onClose={() => setOpen(false)} rating={rating} onRate={setRating} canSend={rating > 0} draft={privateComment} send={(text) => postPublicReview(endpoint ? { endpoint } : { experienceId: experienceId! }, rating, text)} onSent={(next) => { setStatus(next); onSubmitted?.(); }} />
  </div>;
}
