"use client";

/**
 * «Написать клиенту» для заявки в кабинете бизнеса, встроенное в модалку деталей заявки.
 *
 * - `BookingChatButton`: кнопка. Гостевая заявка (нет аккаунта) → ничего; тред уже есть →
 *   «Открыть чат» (ссылка в /business/direct/{id}); политика платформы отключила Direct →
 *   для иконки ничего, для большой кнопки понятное состояние; иначе вызывает `onCompose`.
 * - `BookingChatComposer`: отдельный шаг внутри модалки (форма первого сообщения →
 *   POST /api/business/bookings/{id}/direct).
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Loader2, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { ChatIcon } from "@/components/icons/solar";

export type BookingChatTarget = {
  id: string;
  customerName: string;
  hasCustomerAccount: boolean;
  directThreadId: string | null;
  directAvailable: boolean | null;
};

const MAX_LEN = 2000;
const iconClass =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]";
const wideClass =
  "inline-flex h-12 w-full items-center justify-center rounded-[22px] border border-[#CFC8BF] bg-white px-6 text-[15px] font-semibold text-[#141210] transition hover:bg-[#FBF8F4]";

export function BookingChatButton({
  booking,
  onCompose,
  iconOnly,
}: {
  booking: BookingChatTarget;
  onCompose: () => void;
  /** Round icon-only button (next to the phone action). */
  iconOnly?: boolean;
}) {
  if (!booking.hasCustomerAccount) return null;
  const className = iconOnly ? iconClass : wideClass;
  const icon = iconOnly ? <ChatIcon className="h-5 w-5" /> : null;
  const label = iconOnly ? null : "Написать клиенту";

  if (booking.directThreadId) {
    return (
      <Link
        href={`/business/direct/${booking.directThreadId}`}
        className={className}
        aria-label={iconOnly ? "Открыть чат" : undefined}
      >
        {icon}
        {iconOnly ? null : "Открыть чат"}
      </Link>
    );
  }

  if (booking.directAvailable === false) {
    if (iconOnly) return null;
    return (
      <p className="text-center text-[13px] text-[#6F675F]">
        Сообщения клиентам для этого типа публикаций сейчас отключены платформой. Свяжитесь по телефону.
      </p>
    );
  }

  return (
    <button
      type="button"
      className={className}
      onClick={onCompose}
      aria-label={iconOnly ? "Написать клиенту" : undefined}
    >
      {icon}
      {label}
    </button>
  );
}

/** Chat step rendered inside the details drawer in place of the details view. */
export function BookingChatComposer({
  booking,
  subtitle,
  active,
  onBack,
  onClose,
}: {
  booking: BookingChatTarget;
  subtitle?: string;
  /** True while the step is visible; focuses the field when it becomes visible. */
  active: boolean;
  onBack: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => fieldRef.current?.focus({ preventScroll: true }), 320);
    return () => window.clearTimeout(timer);
  }, [active]);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const text = message.trim();
    if (!text) {
      setError("Введите сообщение");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/business/bookings/${booking.id}/direct`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const json = (await res.json().catch(() => ({}))) as { threadId?: string; error?: string };
      if (!res.ok || !json.threadId) {
        setError(json.error ?? "Не удалось отправить сообщение. Попробуйте ещё раз.");
        return;
      }
      toast.success("Сообщение отправлено");
      router.push(`/business/direct/${json.threadId}`);
    } catch {
      setError("Ошибка соединения. Попробуйте ещё раз.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-4 sm:px-6 sm:pt-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            disabled={submitting}
            className="inline-flex h-10 items-center gap-1 rounded-full pl-2 pr-4 text-[15px] font-semibold text-[#141210] transition hover:bg-[#F6F1E9] disabled:opacity-60"
          >
            <ChevronLeft className="h-5 w-5" />
            Заявка
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#141210] transition hover:bg-[#F6F1E9]"
            aria-label="Закрыть детали"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h3 className="mt-5 text-[1.6rem] font-bold leading-tight tracking-tight text-[#141210] sm:text-[1.75rem]">
          Написать клиенту
        </h3>
        <div className="mt-2 text-[15px] text-[#5C544B]">
          {booking.customerName ? `Заявка от ${booking.customerName}` : null}
          {subtitle ? <span className="block text-[13px] text-[#6F675F]">{subtitle}</span> : null}
        </div>

        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value.slice(0, MAX_LEN))}
          rows={7}
          ref={fieldRef}
          placeholder="Например: здравствуйте! Подтверждаем возможность записи, уточните, пожалуйста…"
          className="mt-5 w-full resize-none rounded-[22px] border border-[#ECE6DD] bg-[#FBF8F4] p-4 text-[15px] text-[#141210] outline-none focus:border-[#CFC8BF]"
        />
        <p className="mt-3 text-[13px] leading-5 text-[#6F675F]">
          Клиент получит уведомление и ответит в личных сообщениях. Не отправляйте телефоны и ссылки на внешние
          мессенджеры — такие сообщения отмечаются системой безопасности.
        </p>
        {error ? (
          <p role="alert" className="mt-3 rounded-[18px] bg-red-50 px-3 py-2 text-[13px] text-red-700">
            {error}
          </p>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-[#ECE6DD] bg-white px-5 pb-5 pt-4 sm:px-6">
        <button
          type="button"
          onClick={submit}
          disabled={submitting}
          className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-[22px] bg-[#0369A1] px-6 text-base font-semibold text-white transition hover:bg-[#075985] disabled:cursor-wait disabled:opacity-70"
        >
          {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : "Отправить"}
        </button>
      </div>
    </>
  );
}
