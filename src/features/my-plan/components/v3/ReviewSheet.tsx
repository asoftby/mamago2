"use client";

import { useState } from "react";
import { PhoneVerificationModal } from "@/components/place/PhoneVerificationModal";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { MAX_FEEDBACK_REVIEW_LENGTH } from "@/lib/feedback/model";
import { toast } from "@/lib/toast";
import { postPublicReview } from "./planExperienceApi";
import { StarRating } from "@/components/ui/stars";

type ReviewResult = Awaited<ReturnType<typeof postPublicReview>>;

/**
 * The only public-review form: bottom sheet with stars, text and, when the
 * server asks for it, phone verification followed by the same submit.
 */
export function ReviewSheet({ open, onClose, title, rating, onRate, busy, canSend, send, onSent, draft, isPrivate }: {
  /** Оценка записи не публикуется: другие подписи в окне. */
  isPrivate?: boolean;
  open: boolean;
  onClose: () => void;
  title?: string;
  rating: number;
  onRate: (rating: number) => void;
  busy?: boolean;
  canSend: boolean;
  send: (text: string) => Promise<ReviewResult>;
  onSent: (status: "PENDING" | "PUBLISHED") => void;
  /** The private comment the user may reuse as a review. */
  draft?: string | null;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);

  async function submit() {
    if (!canSend || sending) return;
    setSending(true);
    const result = await send(text.trim());
    setSending(false);
    if (result.kind === "phone") {
      setPhoneOpen(true);
      return;
    }
    if (result.kind === "error") {
      toast.error(result.message);
      return;
    }
    onClose();
    onSent(result.status);
  }

  return (
    <>
      <BottomSheet
        open={open && !phoneOpen}
        onOpenChange={(next) => { if (!next) onClose(); }}
        title={isPrivate ? "Ваша оценка" : "Ваш отзыв"}
        height="auto"
        overlayClassName="bg-[#2A1D16]/40"
        className="max-h-[90dvh]"
      >
        <div className="flex flex-col gap-3 px-5 pb-5 pt-1 text-[#141210]">
          {title ? <p className="text-[15px] text-[#6F675F]">{title}</p> : null}
          <StarRating value={rating} onChange={onRate} disabled={sending} />
          {draft && !text ? (
            <button type="button" className="min-h-11 self-start text-[13px] underline underline-offset-2" onClick={() => setText(draft.slice(0, MAX_FEEDBACK_REVIEW_LENGTH))}>
              Использовать мой личный комментарий
            </button>
          ) : null}
          <textarea
            aria-label={isPrivate ? "Комментарий" : "Текст отзыва"}
            placeholder={isPrivate ? "Что понравилось, а что нет? Необязательно" : "Что понравилось, что стоит знать другим родителям?"}
            maxLength={MAX_FEEDBACK_REVIEW_LENGTH}
            rows={6}
            disabled={sending}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="w-full resize-none rounded-2xl bg-[#F6F1E9] p-3.5 text-[16px] leading-snug outline-none placeholder:text-[#6F675F] focus-visible:ring-2 focus-visible:ring-[#EF8759]"
          />
          <p className="text-[13px] leading-snug text-[#6F675F]">{isPrivate ? "Комментарий не публикуется, оценка учитывается в статистике организатора." : "Отзыв и оценку увидят все после проверки."}</p>
          <button
            type="button"
            disabled={!canSend || sending || busy}
            onClick={() => void submit()}
            className="min-h-12 w-full rounded-2xl bg-[#EF8759] text-[16px] font-semibold text-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141210]"
          >
            Отправить
          </button>
        </div>
      </BottomSheet>
      {phoneOpen ? (
        <PhoneVerificationModal
          open
          reason="plan-feedback"
          onClose={() => setPhoneOpen(false)}
          onVerified={() => {
            setPhoneOpen(false);
            void submit();
          }}
        />
      ) : null}
    </>
  );
}
