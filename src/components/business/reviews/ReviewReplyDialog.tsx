"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { ReviewStars } from "@/components/ui/stars";

export type ReplyableReview = {
  id: string;
  authorName: string;
  rating: number;
  text: string | null;
  ownerReplyText?: string | null;
};

/** Единственное окно ответа на отзыв: главная кабинета и страница отзывов. */
export function ReviewReplyDialog({ review, onClose, onSaved }: { review: ReplyableReview; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(review.ownerReplyText ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/business/reviews/place-reviews/${encodeURIComponent(review.id)}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (response.ok) return onSaved();
    } catch {
      // Сообщение ниже; набранный текст остаётся в поле.
    }
    setError("Не удалось отправить ответ. Попробуйте ещё раз.");
    setSaving(false);
  }

  return (
    <ResponsiveOverlay
      open
      onOpenChange={(open) => { if (!open && !saving) onClose(); }}
      heightMode="content"
      a11yTitle="Ответить на отзыв"
      title="Ответить на отзыв"
      // Случайный тап мимо окна не должен стирать набранный ответ.
      onInteractOutside={(event) => event.preventDefault()}
      footer={
        <div className="px-5 pt-3">
          <Button variant="business" className="h-12 w-full rounded-full text-[16px]" onClick={save} disabled={saving || !text.trim()}>
            {saving ? "Отправляем…" : review.ownerReplyText ? "Сохранить ответ" : "Отправить ответ"}
          </Button>
        </div>
      }
    >
      <div className="space-y-3 p-5">
        <div className="rounded-[20px] bg-[#F6F1E9] p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate text-[15px] font-semibold text-[#141210]">{review.authorName}</span>
            <ReviewStars rating={review.rating} />
          </div>
          {review.text ? <p className="mt-1 whitespace-pre-line text-[15px] leading-snug text-[#141210]">{review.text}</p> : null}
        </div>
        <textarea
          aria-label="Ответ от бизнеса"
          autoFocus
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ответ от имени вашего бизнеса"
          className="w-full rounded-[20px] border border-[#CFC8BF] p-4 text-[16px] outline-none focus:border-[#0369A1]"
        />
        {error ? <p role="alert" className="text-[14px] text-[#9B1C31]">{error}</p> : null}
      </div>
    </ResponsiveOverlay>
  );
}
