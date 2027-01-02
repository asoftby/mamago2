"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BIZ } from "@/components/business/onboardingStyles";
import { Button } from "@/components/ui/button";
import { useRequireVerifiedEmail } from "@/features/email-verification/hooks/useRequireVerifiedEmail";

export function ClaimForm({ state, placeId, businessName, rejectedNote, pageHref, cabinetHref }: {
  state: "new" | "sent" | "owned" | "yours";
  placeId: string;
  businessName: string;
  rejectedNote: string | null;
  pageHref: string | null;
  cabinetHref: string;
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { run, VerificationGate } = useRequireVerifiedEmail({ onVerifiedAction: send });

  async function send() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/business/places/${placeId}/claim`, { method: "POST", credentials: "same-origin" });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({})) as { error?: string; code?: string };
        setError(failure.code || response.status === 429 ? failure.error ?? "" : "Не удалось отправить заявку. Попробуйте ещё раз.");
      }
      router.refresh();
    } catch {
      setError("Нет связи. Проверьте интернет и повторите.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const back = (
    <div className="mt-5 flex flex-wrap gap-3">
      {state === "yours" ? <Button asChild className={BIZ.primary}><a href={cabinetHref}>Открыть кабинет</a></Button> : null}
      {pageHref ? <Button asChild variant="ghost" className={BIZ.soft}><a href={pageHref}>Вернуться на страницу места</a></Button> : null}
    </div>
  );

  if (state === "yours") return <><p className={BIZ.lead}>Обновите фото, цены и часы работы в кабинете.</p>{back}</>;
  if (state === "sent") {
    return <><p role="status" className={BIZ.lead}>Проверим данные и пришлём ответ в уведомления. Пока страница работает как обычно.</p>{back}</>;
  }
  if (state === "owned") {
    return <><p className={BIZ.lead}>У этого места уже есть владелец. Если это ваше место, напишите в поддержку, разберёмся.</p>{back}</>;
  }
  return (
    <>
      <p className={BIZ.lead}>Заявку отправит «{businessName}». После проверки страница перейдёт под ваше управление. Это бесплатно.</p>
      {rejectedNote ? (
        <div className={`mt-5 ${BIZ.card} ${BIZ.tone.warning}`}>
          <p className="font-semibold">Прошлую заявку отклонили</p>
          <p className="mt-1 whitespace-pre-wrap break-words">{rejectedNote}</p>
        </div>
      ) : null}
      {error ? <p role="alert" className={`mt-5 ${BIZ.card} ${BIZ.tone.danger}`}>{error}</p> : null}
      <Button type="button" variant="business" className={`mt-5 ${BIZ.primary}`} disabled={pending} onClick={run}>{pending ? "Отправляем…" : "Отправить заявку"}</Button>
      {back}
      <VerificationGate />
    </>
  );
}
