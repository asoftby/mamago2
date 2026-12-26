"use client";

import { createRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "@/lib/toast";
import { SETTINGS_DANGER, SETTINGS_ERROR, SETTINGS_HINT, SETTINGS_LABEL, SETTINGS_PRIMARY, SETTINGS_SECONDARY } from "@/components/settings/settingsUi";
import { InternationalPhoneInput } from "@/components/phone/InternationalPhoneInput";
import { sameOriginUrl } from "@/lib/client/sameOriginUrl";
import { formatPhoneForDisplay, maskPhoneForDisplay } from "@/lib/phone/display";
import { isValidE164Phone } from "@/lib/phone/e164";
import { resolvePhoneOtpSendOutcome, type PhoneOtpSendPayload } from "@/lib/phone-verification/phoneOtpSendOutcome";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const phoneFormSchema = z.object({
  phone: z
    .string()
    .min(1, "Введите номер телефона")
    .refine((value) => isValidE164Phone(value), "Введите номер в формате +375 XX XXX-XX-XX"),
});

type PhoneFormValues = z.infer<typeof phoneFormSchema>;
type Step = "entry" | "confirm" | "linked";

function emptyDigits() {
  return ["", "", "", ""];
}

export function PhoneSettingsClient(props: {
  initialPhoneE164: string | null;
  initialPhoneVerifiedAt: string | null;
  homeHref?: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(
    props.initialPhoneE164 && props.initialPhoneVerifiedAt ? "linked" : "entry"
  );
  const [sentPhoneE164, setSentPhoneE164] = useState<string | null>(
    props.initialPhoneE164 && props.initialPhoneVerifiedAt
      ? props.initialPhoneE164
      : null
  );
  const [cooldown, setCooldown] = useState(0);
  const [otpDigits, setOtpDigits] = useState<string[]>(emptyDigits);
  const [otpError, setOtpError] = useState("");
  const [deliveryWarning, setDeliveryWarning] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isUnlinking, setIsUnlinking] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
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

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm<PhoneFormValues>({
    resolver: zodResolver(phoneFormSchema),
    defaultValues: {
      phone: props.initialPhoneE164 ?? "",
    },
  });

  const currentPhone = watch("phone");
  const linkedMaskedPhone = useMemo(
    () => (props.initialPhoneE164 ? maskPhoneForDisplay(props.initialPhoneE164) : null),
    [props.initialPhoneE164]
  );
  const isBusy = isSending || isVerifying;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleSendOtp = useCallback(async (values: PhoneFormValues) => {
    setIsSending(true);
    setOtpError("");
    clearErrors("phone");

    try {
      const response = await fetch(sameOriginUrl("/api/settings/phone/send-otp"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone: values.phone }),
      });

      const data = (await response.json().catch(() => null)) as PhoneOtpSendPayload | null;
      const result = resolvePhoneOtpSendOutcome(response.ok, data, values.phone);
      if (result.step === "entry") {
        setError("phone", { type: "server", message: result.error });
        return;
      }

      // Delivery may be unconfirmed yet the persisted OTP remains valid.
      setSentPhoneE164(result.phoneE164);
      setCooldown(result.cooldownSec);
      setDeliveryWarning(result.warning);
      setOtpDigits(emptyDigits());
      setStep("confirm");
      requestAnimationFrame(() => otpInputRefs[0].current?.focus());
    } finally {
      setIsSending(false);
    }
  }, [clearErrors, otpInputRefs, setError]);

  const handleVerifyCode = useCallback(async (code: string) => {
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

      toast.success("Номер привязан");
      router.push(props.homeHref ?? "/me/settings");
      router.refresh();
    } finally {
      setIsVerifying(false);
    }
  }, [otpInputRefs, props.homeHref, router, sentPhoneE164]);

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
    await handleSendOtp({ phone: currentPhone });
  }

  async function handleUnlink() {
    setIsUnlinking(true);

    try {
      const response = await fetch(sameOriginUrl("/api/settings/phone"), {
        method: "DELETE",
        credentials: "include",
      });

      const data = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;

      if (!response.ok) {
        toast.error(data?.error || "Не удалось отвязать номер");
        return;
      }

      toast.success("Номер отвязан");
      setConfirmOpen(false);
      setStep("entry");
      setSentPhoneE164(null);
      setValue("phone", "");
      setOtpDigits(emptyDigits());
      setOtpError("");
      setDeliveryWarning(null);
      router.refresh();
    } finally {
      setIsUnlinking(false);
    }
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
    setStep("entry");
    setOtpDigits(emptyDigits());
    setOtpError("");
    setDeliveryWarning(null);
    setCooldown(0);
    setSentPhoneE164(null);
    setValue("phone", props.initialPhoneE164 ?? "");
  }

  const link = "min-h-11 cursor-pointer text-left text-[15px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] disabled:cursor-default disabled:text-[#8A8179]";

  return (
    <div className="space-y-6">
      <p className={SETTINGS_HINT}>Нужен для отзывов и чтобы не вводить его в каждой заявке.</p>

      {step === "linked" && linkedMaskedPhone ? (
        <div className="space-y-3">
          <p className="pb-3 text-[20px] font-semibold text-[#141210]">{linkedMaskedPhone}</p>
          <button type="button" className={SETTINGS_SECONDARY} onClick={restartFlow}>Изменить номер</button>
          <button type="button" className={SETTINGS_DANGER} onClick={() => setConfirmOpen(true)}>Отвязать</button>
        </div>
      ) : step === "confirm" && sentPhoneE164 ? (
        <div className="space-y-5">
          <p className={SETTINGS_HINT}>
            {deliveryWarning ? "Код мог быть отправлен на " : "Код отправлен на "}
            {formatPhoneForDisplay(sentPhoneE164)}
          </p>

          {deliveryWarning ? (
            <p role="status" className="text-[15px] text-[#A84A22]">{deliveryWarning}</p>
          ) : null}

          <div className="flex gap-3">
            {otpDigits.map((digit, index) => (
              <input
                key={index}
                ref={otpInputRefs[index]}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                onChange={(event) => handleOtpChange(index, event.target.value)}
                onKeyDown={(event) => handleOtpKeyDown(index, event)}
                className="h-16 w-14 rounded-2xl bg-[#F6F1E9] text-center text-[22px] font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]"
                aria-label={`Цифра ${index + 1}`}
                disabled={isVerifying}
              />
            ))}
          </div>

          {otpError ? (
            <p className={SETTINGS_ERROR}>{otpError}</p>
          ) : (
            <p role="status" className={SETTINGS_HINT}>
              {isVerifying ? "Проверяем код…" : "Введите 4-значный код из SMS."}
            </p>
          )}

          <div className="flex flex-wrap justify-between gap-x-4">
            <button type="button" onClick={restartFlow} disabled={isBusy} className={`${link} text-[#6F675F]`}>
              Изменить номер
            </button>
            <button type="button" onClick={handleResend} disabled={cooldown > 0 || isBusy} className={`${link} text-[#A84A22]`}>
              {cooldown > 0
                ? `Отправить код повторно через ${cooldown} сек.`
                : isSending
                  ? "Отправляем…"
                  : "Отправить код повторно"}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(handleSendOtp)} className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="phone" className={SETTINGS_LABEL}>Номер телефона</label>
            <Controller
              control={control}
              name="phone"
              render={({ field }) => (
                <InternationalPhoneInput
                  id="phone"
                  className="international-phone-field--soft"
                  value={field.value}
                  onChange={(value) => {
                    field.onChange(value);
                    if (errors.phone) {
                      clearErrors("phone");
                    }
                  }}
                  aria-invalid={Boolean(errors.phone)}
                />
              )}
            />
            {errors.phone?.message ? <p className={SETTINGS_ERROR}>{errors.phone.message}</p> : null}
          </div>

          <button type="submit" disabled={isSending} className={SETTINGS_PRIMARY}>
            {isSending ? "Отправляем код…" : "Привязать номер"}
          </button>
        </form>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="rounded-3xl border-0">
          <AlertDialogHeader>
            <AlertDialogTitle>Отвязать номер?</AlertDialogTitle>
            <AlertDialogDescription className={SETTINGS_HINT}>
              Он перестанет подтверждать отзывы и подставляться в заявки. Новый можно привязать здесь же.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12 rounded-full border-0 bg-[#F6F1E9]">Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-12 rounded-full bg-[#B42318] hover:bg-[#912018]"
              onClick={handleUnlink}
              disabled={isUnlinking}
            >
              {isUnlinking ? "Отвязываем…" : "Отвязать"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
