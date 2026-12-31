"use client";

import { useState } from "react";
import { Star } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { PhoneVerificationModal } from "@/components/place/PhoneVerificationModal";

interface Props {
  bookingId: string;
  onSubmitted: (rating: number, comment: string | null) => void;
}

type State = "idle" | "submitting" | "done" | "error";

export function FeedbackWidget({ bookingId, onSubmitted }: Props) {
  const [hovered, setHovered] = useState(0);
  const [selected, setSelected] = useState(0);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<State>("idle");
  const [expanded, setExpanded] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);

  const displayRating = hovered || selected;

  async function handleSubmit() {
    if (!selected) return;
    setState("submitting");
    try {
      const res = await fetch(`/api/bookings/${bookingId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ rating: selected, comment: comment.trim() || null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if ((data as { code?: string }).code === "PHONE_NOT_VERIFIED") {
          setState("idle");
          setVerifyOpen(true);
          return;
        }
        // 409 = already exists — treat as success
        if (res.status === 409) {
          setState("done");
          onSubmitted(selected, comment.trim() || null);
          return;
        }
        throw new Error((data as { error?: string }).error ?? "Ошибка");
      }
      setState("done");
      onSubmitted(selected, comment.trim() || null);
    } catch {
      setState("error");
    }
  }

  if (state === "done") {
    return (
      <p className="text-[13px] text-neutral-400">
        Спасибо за отзыв! 🙏
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-[13px] font-medium text-neutral-700">Как всё прошло?</p>

      {/* Stars */}
      <div
        className="flex items-center gap-1"
        onMouseLeave={() => setHovered(0)}
        role="group"
        aria-label="Оценка от 1 до 5"
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            aria-label={`${star} звезда`}
            onClick={() => {
              setSelected(star);
              setExpanded(true);
            }}
            onMouseEnter={() => setHovered(star)}
            className="p-0.5 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] focus-visible:ring-offset-1 rounded"
          >
            <Star
              className={cn(
                "h-7 w-7 transition-colors",
                star <= displayRating
                  ? "fill-amber-400 text-amber-400"
                  : "fill-neutral-100 text-neutral-300",
              )}
            />
          </button>
        ))}
      </div>

      {/* Comment + submit — shown after star selection */}
      {expanded && selected > 0 && (
        <div className="space-y-2">
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Расскажите подробнее (необязательно)"
            maxLength={1000}
            rows={3}
            className="w-full resize-none rounded-2xl bg-[#F6F1E9] px-4 py-3 text-[16px] text-[#141210] placeholder:text-[#857B71] focus:outline-none focus:ring-2 focus:ring-[#EF8759]"
          />
          <button
            type="button"
            onClick={handleSubmit}
            disabled={state === "submitting"}
            className="flex min-h-[52px] w-full items-center justify-center rounded-full bg-[#EF8759] text-[16px] font-semibold text-white disabled:opacity-60"
          >
            {state === "submitting" ? "Отправляем…" : "Отправить отзыв"}
          </button>
          {state === "error" && (
            <p className="text-[12px] text-red-500">
              Не удалось отправить. Попробуйте ещё раз.
            </p>
          )}
        </div>
      )}
      <PhoneVerificationModal
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        onVerified={() => void handleSubmit()}
        reason="booking-feedback"
      />
    </div>
  );
}
