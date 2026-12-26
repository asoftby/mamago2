"use client";

import { useState, useEffect, useCallback, useMemo, createRef, useRef } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { InternationalPhoneInput } from "@/components/phone/InternationalPhoneInput";
import { sameOriginUrl } from "@/lib/client/sameOriginUrl";
import { formatPhoneForDisplay } from "@/lib/phone/display";
import { isValidE164Phone } from "@/lib/phone/e164";
import { resolvePhoneOtpSendOutcome, type PhoneOtpSendPayload } from "@/lib/phone-verification/phoneOtpSendOutcome";

interface PhoneVerificationModalProps {
  open: boolean;
  onClose: () => void;
  onVerified: () => void;
  reason?: "place-review" | "plan-feedback" | "booking-feedback";
}

type Step = "entry" | "confirm";

function emptyDigits() {
  return ["", "", "", ""];
}

export function PhoneVerificationModal({
  open,
  onClose,
  onVerified,
  reason = "place-review",
}: PhoneVerificationModalProps) {
  const [step, setStep] = useState<Step>("entry");
  const [phoneE164, setPhoneE164] = useState("");
  const [sentPhoneE164, setSentPhoneE164] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [otpDigits, setOtpDigits] = useState<string[]>(emptyDigits);
  const [otpError, setOtpError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [deliveryWarning, setDeliveryWarning] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const autoSubmitLockRef = useRef(false);

  const otpInputRefs = useMemo(
    () => [
      createRef<HTMLInputElement>(),
      createRef<HTMLInputElement>(),
      createRef<HTMLInputElement>(),
      createRef<HTMLInputElement>(),
    ],
    []
  );

  const isBusy = isSending || isVerifying;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleSendOtp = useCallback(async () => {
    if (!isValidE164Phone(phoneE164)) {
      setPhoneError("Введите номер в формате +375 XX XXX-XX-XX");
      return;
    }

    setIsSending(true);
    setOtpError("");
    setPhoneError("");

    try {
      const response = await fetch(sameOriginUrl("/api/settings/phone/send-otp"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone: phoneE164 }),
      });

      const data = (await response.json().catch(() => null)) as PhoneOtpSendPayload | null;
      const result = resolvePhoneOtpSendOutcome(response.ok, data, phoneE164);
      if (result.step === "entry") {
        setPhoneError(result.error);
        return;
      }

      // Enter the retained OTP even when the provider response is ambiguous.
      setSentPhoneE164(result.phoneE164);
      setCooldown(result.cooldownSec);
      setDeliveryWarning(result.warning);
      setOtpDigits(emptyDigits());
      setStep("confirm");
      requestAnimationFrame(() => otpInputRefs[0].current?.focus());
    } finally {
      setIsSending(false);
    }
  }, [otpInputRefs, phoneE164]);

  const handleVerifyCode = useCallback(
    async (code: string) => {
      if (!sentPhoneE164 || code.length !== 4) return;

      setIsVerifying(true);
      setOtpError("");

      try {
        const response = await fetch(sameOriginUrl("/api/settings/phone/verify"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            phone: sentPhoneE164,
            code,
          }),
        });

        const data = (await response.json().catch(() => null)) as
          | { error?: string; phoneE164?: string }
          | null;

        if (!response.ok) {
          setOtpError(data?.error || "Не удалось подтвердить код");
          setOtpDigits(emptyDigits());
          requestAnimationFrame(() => otpInputRefs[0].current?.focus());
          return;
        }

        // Успешно подтверждено
        onVerified();
        onClose();
      } finally {
        setIsVerifying(false);
      }
    },
    [onClose, onVerified, otpInputRefs, sentPhoneE164]
  );

  useEffect(() => {
    if (step !== "confirm") return;
    if (otpDigits.some((digit) => digit === "")) {
      autoSubmitLockRef.current = false;
      return;
    }
    if (autoSubmitLockRef.current || isVerifying || isSending) {
      return;
    }

    autoSubmitLockRef.current = true;
    void handleVerifyCode(otpDigits.join(""));
  }, [handleVerifyCode, isSending, isVerifying, otpDigits, step]);

  async function handleResend() {
    if (cooldown > 0) return;
    await handleSendOtp();
  }

  function handleOtpChange(index: number, rawValue: string) {
    const digit = rawValue.replace(/\D/g, "").slice(0, 1);
    const next = [...otpDigits];
    next[index] = digit;
    setOtpDigits(next);
    setOtpError("");

    if (digit && index < otpInputRefs.length - 1) {
      otpInputRefs[index + 1].current?.focus();
    }
  }

  function handleOtpKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpInputRefs[index - 1].current?.focus();
    }
  }

  function restartFlow() {
    setDeliveryWarning(null);
    setStep("entry");
    setOtpDigits(emptyDigits());
    setOtpError("");
    setCooldown(0);
    setSentPhoneE164(null);
  }

  const main = "flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#EF8759] text-[17px] font-semibold text-white disabled:opacity-60";
  const quiet = "min-h-11 text-[15px] font-medium text-[#5C544B] disabled:text-[#B5ABA0]";
  const error = step === "confirm" ? otpError : phoneError;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-w-md bg-white px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6">
        <DialogTitle className="pr-12 text-left text-[26px] font-semibold leading-tight tracking-tight text-[#141210]">
          {step === "confirm" ? "Введите код от mamaGo" : "Подтвердите номер"}
        </DialogTitle>
        <DialogDescription className="mt-2 text-left text-[16px] text-[#5C544B]">
          {step === "confirm" && sentPhoneE164
            ? `${deliveryWarning ? "Код мог быть отправлен на" : "Отправили SMS на"} ${formatPhoneForDisplay(sentPhoneE164)}`
            : `${reason === "plan-feedback" ? "Чтобы поделиться впечатлениями о событии" : reason === "booking-feedback" ? "Чтобы оставить отзыв" : "Чтобы оставлять отзывы о местах"}, пришлём код по SMS. Только один раз.`}
        </DialogDescription>

        {step === "confirm" && sentPhoneE164 ? (
          <div className="mt-5 min-w-0">
            {deliveryWarning ? <p role="status" className="mb-3 text-[15px] text-[#8a4b00]">{deliveryWarning}</p> : null}
            <div className="flex justify-center gap-3">
              {otpDigits.map((digit, index) => (
                <input
                  key={index}
                  ref={otpInputRefs[index]}
                  type="text"
                  inputMode="numeric"
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  maxLength={1}
                  value={digit}
                  onChange={(event) => handleOtpChange(index, event.target.value)}
                  onKeyDown={(event) => handleOtpKeyDown(index, event)}
                  className="h-16 w-14 rounded-2xl bg-[#F6F1E9] text-center text-[22px] font-semibold text-[#141210] outline-none focus:ring-2 focus:ring-[#EF8759]"
                  aria-label={`Цифра ${index + 1}`}
                  disabled={isVerifying}
                />
              ))}
            </div>
            <p role="status" className="mt-3 min-h-6 text-center text-[15px] text-[#b42318]">
              {isVerifying ? <span className="text-[#5C544B]">Проверяем код…</span> : error}
            </p>
            <div className="mt-2 flex justify-between gap-3">
              <button type="button" onClick={restartFlow} disabled={isBusy} className={quiet}>Изменить номер</button>
              <button type="button" onClick={handleResend} disabled={cooldown > 0 || isBusy} className={quiet}>
                {cooldown > 0 ? `Повторить через ${cooldown} сек.` : "Отправить ещё раз"}
              </button>
            </div>
          </div>
        ) : (
          <form className="mt-5 min-w-0 space-y-3" onSubmit={(event) => { event.preventDefault(); void handleSendOtp(); }}>
            <InternationalPhoneInput
              id="phone"
              value={phoneE164}
              onChange={(value) => { setPhoneE164(value); if (phoneError) setPhoneError(""); }}
              aria-invalid={Boolean(phoneError)}
              aria-label="Номер телефона"
            />
            {error ? <p className="text-[15px] text-[#b42318]">{error}</p> : null}
            <button type="submit" disabled={isSending || !phoneE164} className={main}>
              {isSending ? <><Loader2 className="h-4 w-4 animate-spin" />Отправляем код…</> : "Получить код"}
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
