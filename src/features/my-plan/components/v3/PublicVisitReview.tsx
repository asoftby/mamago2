"use client";
import { useState, useRef } from "react";
import { reviewConflictMessage } from "@/lib/feedback/reviewTarget";
import { Star } from "lucide-react";
import { PhoneVerificationModal } from "@/components/place/PhoneVerificationModal";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

export function PublicVisitReview({ experienceId, endpoint, heading = "Оцените посещение", onSubmitted, initialStatus, rejectionReason, privateComment }: { onSubmitted?: () => void; initialStatus?: "PENDING" | "PUBLISHED" | "REJECTED"; rejectionReason?: string | null; privateComment?: string | null; heading?: string } & ({ experienceId: string; endpoint?: never } | { experienceId?: never; endpoint: string })) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState(false);
  const [status, setStatus] = useState<string | null>(initialStatus === "REJECTED" ? null : initialStatus ?? null);
  const inFlight = useRef(false);
  async function submit() {
    if (!rating || inFlight.current) return;
    inFlight.current = true; setBusy(true);
    try {
      const res = await fetch(endpoint ?? `/api/plan/experiences/${encodeURIComponent(experienceId)}/public-review`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rating, text, consent: true }) });
      const body = await res.json();
      if (res.status === 403 && body.error === "PHONE_NOT_VERIFIED") { setPhone(true); return; }
      if (body.error === "REVIEW_CONFLICT") {
        toast.error(reviewConflictMessage(body.status));
        return;
      }
      if (body.error === "BOOKING_NOT_CONFIRMED") { toast.error("Отзыв можно оставить после подтверждения заявки организатором."); return; }
      if (body.error === "REVIEW_EXISTS") { toast.error("Отзыв об этом месте уже сохранён в прежней системе."); return; }
      if (!res.ok) throw new Error("submit");
      if (body.status !== "PENDING" && body.status !== "PUBLISHED") throw new Error("status");
      setStatus(body.status); setOpen(false); onSubmitted?.();
    } catch { toast.error("Не удалось отправить отзыв. Попробуйте ещё раз."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <div className="mt-3 rounded-xl bg-white p-3 text-neutral-900">
    {initialStatus === "REJECTED" && !status ? <p className="text-sm">Отзыв отклонён{rejectionReason ? `: ${rejectionReason}` : ""}. Можно отправить новый.</p> : null}
    {status ? <p role="status" className="text-sm">{status === "PUBLISHED" ? "Ваш отзыв уже опубликован" : "Отзыв отправлен на модерацию"}</p> : !open ? <button type="button" className="min-h-11 text-sm font-semibold underline underline-offset-4" onClick={() => setOpen(true)}>Оставить публичный отзыв</button> : <div className="space-y-2">
      <p className="text-sm font-semibold">{heading}</p>
      <div className="flex max-w-xs justify-between" role="group" aria-label="Оценка от 1 до 5">
        {[1,2,3,4,5].map(n => <button key={n} type="button" aria-label={`${n} из 5`} aria-pressed={rating === n} disabled={busy} onClick={() => setRating(n)} className="flex h-11 w-11 items-center justify-center"><Star aria-hidden className={cn("h-6 w-6", n <= rating ? "fill-amber-400 text-amber-500" : "text-neutral-400")} /></button>)}
      </div>
      {privateComment && !text ? <button type="button" className="text-xs underline underline-offset-2" onClick={() => setText(privateComment.slice(0, 2000))}>Использовать мой личный комментарий</button> : null}
      <textarea aria-label="Текст публичного отзыва" placeholder="Расскажите о впечатлениях (необязательно)" maxLength={2000} rows={3} disabled={busy} value={text} onChange={e => setText(e.target.value)} className="w-full rounded-lg border p-2 text-sm" />
      <p className="text-xs text-neutral-600">Отправляя отзыв, вы соглашаетесь на публикацию оценки и текста после модерации.</p>
      <button type="button" disabled={!rating || busy} onClick={() => void submit()} className="min-h-11 w-full rounded-xl bg-neutral-900 px-2 text-sm font-semibold !text-white disabled:opacity-40">Отправить публичный отзыв</button>
      <button type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-11 w-full text-sm">Отмена</button>
    </div>}
    {phone ? <PhoneVerificationModal open reason="plan-feedback" onClose={() => setPhone(false)} onVerified={() => { setPhone(false); void submit(); }} /> : null}
  </div>;
}
