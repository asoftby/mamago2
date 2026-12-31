import Link from "next/link";
import { PRIMARY, QUIET } from "@/components/activity/sheetUi";
import { Clock3 } from "@/components/icons/solar";
import { TelegramReminder } from "@/components/shared/TelegramReminder";
import { cn } from "@/lib/utils";

/** «Заявка отправлена»: один экран после любой записи и сообщения организатору. */
export function RequestSent({ requestNumber, authenticated, onClose, inPlan = false, title = "Заявка отправлена", text, link }: {
  requestNumber: number | null;
  authenticated: boolean;
  onClose: () => void;
  /** Запись появилась в «Моём плане» (события вошедшего). */
  inPlan?: boolean;
  title?: string;
  text?: string;
  link?: { href: string; label: string } | null;
}) {
  const target = link !== undefined ? link : !authenticated ? null
    : inPlan ? { href: "/me/plan", label: "Открыть мой план" } : { href: "/me/bookings", label: "Открыть мои записи" };
  const note = text ?? (!authenticated ? "Пока ждём подтверждения. Организатор позвонит по телефону, сохраните номер заявки."
    : inPlan ? "Пока ждём подтверждения. Она уже в вашем плане, и мы напишем, когда ответят."
      : "Пока ждём подтверждения. Мы напишем, когда ответят.");
  return (
    <div role="status" data-sent className="flex flex-col items-center pt-4 text-center">
      <span className="flex size-[72px] items-center justify-center rounded-full bg-[#FDF0D5] text-[#8A4B00]">
        <Clock3 className="size-[34px]" aria-hidden />
      </span>
      <h2 className="t-window mt-4 text-[#141210]">{title}</h2>
      <p className="mt-2 text-[16px] leading-[1.45] text-[#5C544B]">{note}</p>
      {requestNumber !== null ? <p className="mt-2 text-[14px] text-[#6F675F]">Заявка № {requestNumber}</p> : null}
      <TelegramReminder />
      {target ? <Link href={target.href} className={cn(PRIMARY, "flex items-center justify-center !text-white !no-underline")}>{target.label}</Link> : null}
      <button type="button" onClick={onClose} className={cn(QUIET, "mt-1", !target && "mt-6")}>Остаться здесь</button>
    </div>
  );
}
