import Link from "next/link";
import type { BookedState } from "@/lib/event/ownEventBooking";

/** Вместо кнопки записи, когда заявка уже отправлена: статус и путь к ней. */
export function BookedStateLink({ state, testId, className = "" }: { state: BookedState; testId?: string; className?: string }) {
  return (
    <Link href={state.href} data-testid={testId}
      className={`flex min-h-14 items-center justify-center rounded-full border border-primary bg-[#FFE8DC] px-5 py-2 text-center text-[15px] font-semibold leading-snug text-[#141210] ${className}`}>
      {state.text}
    </Link>
  );
}

/** Записаться можно и повторно: другое время, другой ребёнок. */
export function BookAgain({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="mt-3 self-start text-[14px] font-medium text-[rgba(20,18,16,0.65)] underline underline-offset-4 hover:text-[#141210]">
      {label}
    </button>
  );
}
