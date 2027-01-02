"use client";

import { useActionState, useRef, useState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { createBusinessAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneVerificationField } from "@/components/phone/PhoneVerificationField";
import { UnpLookupField } from "@/components/business/UnpLookupField";
import { AccessRequestPanel } from "./AccessRequestPanel";
import { BIZ, ChoiceChips } from "@/components/business/onboardingStyles";
import {
  loadDraft,
  saveDraft,
  clearDraft,
  clearLegacyGlobalDraft,
} from "@/lib/draft/businessOnboardingDraft";
import {
  type BusinessContactOtpClientState,
  isVerifiedPhoneMatch,
  resolveOnboardingVerifiedPhone,
} from "@/lib/phone-verification/businessContactVerification.shared";
import "./onboarding-phone-input.css";

function SubmitButton({ disabled }: { disabled?: boolean }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="business" disabled={pending || disabled} className={BIZ.primary}>
      {pending ? "Отправка на проверку..." : "Отправить на проверку"}
    </Button>
  );
}

function defaultPhoneFromProps(
  initialData: { phone?: string | null } | undefined | null,
  accountPhoneE164: string | null | undefined
) {
  if (initialData?.phone) return initialData.phone;
  if (accountPhoneE164) return accountPhoneE164;
  return "";
}

function verifiedPhoneFromProps(
  phone: string,
  initialData: { phone?: string | null; contactPhoneVerifiedAt?: string | Date | null } | null | undefined,
  accountPhoneE164: string | null | undefined,
  accountPhoneVerifiedAt: string | null | undefined,
  businessContactVerifiedPhoneE164: string | null | undefined,
  businessContactPhoneVerifiedAt: string | null | undefined,
  recentlyOtpVerifiedPhoneE164: string | null = null
) {
  return resolveOnboardingVerifiedPhone({
    phoneE164: phone,
    existingBusinessPhoneE164: initialData?.phone,
    existingBusinessContactPhoneVerifiedAt: initialData?.contactPhoneVerifiedAt,
    accountPhoneE164,
    accountPhoneVerifiedAt,
    businessContactVerifiedPhoneE164,
    businessContactPhoneVerifiedAt,
    recentlyOtpVerifiedPhoneE164,
  });
}

export function OnboardingForm({
  registrationChangeMode = false,
  currentUserId,
  initialData,
  accountPhoneE164 = null,
  accountPhoneVerifiedAt = null,
  businessContactVerifiedPhoneE164 = null,
  businessContactPhoneVerifiedAt = null,
  initialBusinessContactOtpState,
  claimPlaceId = null,
}: {
  /** ID текущего авторизованного пользователя — используется для скоупинга localStorage draft */
  registrationChangeMode?: boolean;
  currentUserId: string;
  initialData?: { subjectType?: string; registrationFullName?: string | null; unp?: string; legalName?: string; phone?: string | null; contactPhoneVerifiedAt?: string | null } | null;
  /** Номер из аккаунта (как правило, подтверждённый при регистрации) — если в заявке ещё нет телефона */
  accountPhoneE164?: string | null;
  accountPhoneVerifiedAt?: string | null;
  businessContactVerifiedPhoneE164?: string | null;
  businessContactPhoneVerifiedAt?: string | null;
  /** Серверное состояние escalation OTP (business contact) */
  initialBusinessContactOtpState?: BusinessContactOtpClientState;
  /** Место, за которым пришёл владелец: после анкеты вернём его к заявке. */
  claimPlaceId?: string | null;
}) {
  const [state, formAction] = useActionState(createBusinessAction, null);
  
  // UNP lookup state
  const [subjectType, setSubjectType] = useState(initialData?.subjectType === "UNSPECIFIED" ? "" : initialData?.subjectType || "");
  const [fullName, setFullName] = useState(initialData?.registrationFullName || "");
  const [unp, setUnp] = useState(initialData?.unp || "");
  const [legalName, setLegalName] = useState(initialData?.legalName || "");
  const [isLegalNameTouched, setIsLegalNameTouched] = useState(!!initialData?.legalName);
  
  const [phoneE164, setPhoneE164] = useState(() =>
    defaultPhoneFromProps(initialData, accountPhoneE164)
  );
  const [verifiedPhoneE164, setVerifiedPhoneE164] = useState(() =>
    verifiedPhoneFromProps(
      defaultPhoneFromProps(initialData, accountPhoneE164),
      initialData,
      accountPhoneE164,
      accountPhoneVerifiedAt,
      businessContactVerifiedPhoneE164,
      businessContactPhoneVerifiedAt
    )
  );
  
  // Volatile UX hint from a successful OTP in this form; never stored as security evidence.
  const recentlyOtpVerifiedPhoneRef = useRef<string | null>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Load draft on mount (only if no initialData)
  useEffect(() => {
    clearLegacyGlobalDraft();

    if (initialData) {
      // Skip draft loading if we have initial data from database
      return;
    }

    const draft = loadDraft(currentUserId);
    if (!draft) return;

    queueMicrotask(() => {
      if (draft.subjectType) setSubjectType(draft.subjectType);
      if (draft.registrationFullName) setFullName(draft.registrationFullName);

      if (draft.unp) {
        setUnp(draft.unp);
      }

      if (draft.companyData?.legalName) {
        setLegalName(draft.companyData.legalName);
      }

      if (draft.phoneE164) {
        setPhoneE164(draft.phoneE164);
      } else if (accountPhoneE164) {
        setPhoneE164(accountPhoneE164);
      }

      // A local draft is never proof of OTP; recompute from server evidence.
      const draftPhone = draft.phoneE164 || accountPhoneE164 || "";
      setVerifiedPhoneE164(verifiedPhoneFromProps(
        draftPhone,
        initialData,
        accountPhoneE164,
        accountPhoneVerifiedAt,
        businessContactVerifiedPhoneE164,
        businessContactPhoneVerifiedAt
      ));
    });
  }, [initialData, accountPhoneE164, accountPhoneVerifiedAt, businessContactVerifiedPhoneE164, businessContactPhoneVerifiedAt, currentUserId]);

  useEffect(() => {
    const timer = setTimeout(() => saveDraft(currentUserId, { subjectType, registrationFullName: fullName, companyData: { legalName }, unp, phoneE164 }), 500);
    return () => clearTimeout(timer);
  }, [currentUserId, subjectType, fullName, legalName, unp, phoneE164]);

  // Debounced save helper
  const debouncedSave = (data: Parameters<typeof saveDraft>[1]) => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      saveDraft(currentUserId, data);
    }, 400); // 400ms debounce
  };

  const handleUnpChange = (value: string) => {
    setUnp(value);
    debouncedSave({ unp: value });
  };

  const handleLegalNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLegalName(e.target.value);
    setIsLegalNameTouched(true);
  };

  const handlePhoneChange = (value: string | undefined) => {
    const e164 = value ?? "";
    setPhoneE164(e164);

    const nextVerifiedPhone = verifiedPhoneFromProps(
      e164,
      initialData,
      accountPhoneE164,
      accountPhoneVerifiedAt,
      businessContactVerifiedPhoneE164,
      businessContactPhoneVerifiedAt,
      recentlyOtpVerifiedPhoneRef.current
    );
    setVerifiedPhoneE164(nextVerifiedPhone);
    debouncedSave({
      phoneE164: e164,
      verifiedPhoneE164: nextVerifiedPhone || undefined,
    });
  };

  const handleVerifiedPhoneChange = (verifiedPhone: string | null) => {
    if (verifiedPhone) {
      // OTP just succeeded. Re-selecting the same number must not require another SMS.
      recentlyOtpVerifiedPhoneRef.current = verifiedPhone;
    }
    const nextVerifiedPhone = verifiedPhone ?? "";
    setVerifiedPhoneE164(nextVerifiedPhone);
    debouncedSave({
      phoneE164,
      verifiedPhoneE164: nextVerifiedPhone || undefined,
    });
  };

  // Clear draft on successful submission
  useEffect(() => {
    if (state?.ok) {
      // Form was submitted successfully (will redirect)
      clearDraft(currentUserId);
      console.log("Draft cleared after successful submission");
    }
  }, [state, currentUserId]);

  const isPhoneVerified = isVerifiedPhoneMatch({
    currentPhoneE164: phoneE164,
    verifiedPhoneE164,
  });

  // Only show field errors after form submission attempt
  const showFieldErrors = state !== null && !state.ok;

  return (
    <form action={formAction} className="space-y-6">
      {registrationChangeMode && <input type="hidden" name="requestIdentityChange" value="true" />}
      {claimPlaceId ? <input type="hidden" name="claimPlaceId" value={claimPlaceId} /> : null}
      <ChoiceChips legend="Как вы работаете?" name="subjectType" required value={subjectType} onChange={setSubjectType}
        options={[["COMPANY", "Юрлицо"], ["SOLE_PROPRIETOR", "ИП"], ["SELF_EMPLOYED_NPD", "Самозанятый"]]} />
      <div>
        {subjectType === "SELF_EMPLOYED_NPD" ? <>
          <label htmlFor="unp" className={BIZ.label}>УНП физического лица</label>
          <Input id="unp" name="unp" className={BIZ.field} inputMode="numeric" value={unp} onChange={e => handleUnpChange(e.target.value)} required pattern="[0-9]{9}" maxLength={9} placeholder="9 цифр" />
          <p className={BIZ.hint}>Регистрацию НПД проверит администратор в официальном сервисе МНС. Допустимость деятельности проверяется отдельно.</p>
        </> : <UnpLookupField
          id="unp"
          name="unp"
          label="УНП (учётный номер плательщика)"
          labelClassName={BIZ.label}
          inputClassName={BIZ.field}
          value={unp}
          required
          onValueChange={handleUnpChange}
          fieldError={
            showFieldErrors
              ? state.fieldErrors?.unp?.[0] ??
                (state.field === "unp" ? state.message : undefined)
              : undefined
          }
          onResolved={(result) => {
            if (result.legalName && !isLegalNameTouched) {
              setLegalName(result.legalName);
            }
            if (result.legalName) {
              saveDraft(currentUserId, {
                companyData: {
                  legalName: result.legalName,
                  source: result.source ?? undefined,
                },
              });
            }
          }}
        />}
        {showFieldErrors && state.code === "BUSINESS_UNP_ALREADY_EXISTS" && (
          <AccessRequestPanel unp={unp} />
        )}
      </div>

      <div>
        <label htmlFor="legalName" className={BIZ.label}>
          {subjectType === "SELF_EMPLOYED_NPD" ? "ФИО" : subjectType === "SOLE_PROPRIETOR" ? "ФИО / наименование ИП" : "Юридическое название"}
        </label>
        <Input
          type="text"
          id="legalName"
          name={subjectType === "SELF_EMPLOYED_NPD" ? "registrationFullName" : "legalName"}
          required
          value={subjectType === "SELF_EMPLOYED_NPD" ? fullName : legalName}
          onChange={e => subjectType === "SELF_EMPLOYED_NPD" ? setFullName(e.target.value) : handleLegalNameChange(e)}
          minLength={2}
          maxLength={200}
          placeholder={subjectType === "SELF_EMPLOYED_NPD" ? "Фамилия Имя Отчество" : "Наименование по реестру"}
          className={BIZ.field}
        />
        {showFieldErrors && state.fieldErrors?.legalName && (
          <p className={BIZ.error}>
            {state.fieldErrors.legalName[0]}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="phone" className={BIZ.label}>
          Телефон (для связи)
        </label>

        <p className="mb-2 text-sm leading-[1.4] text-[#5C544B]">
          Если этот номер уже подтверждён в аккаунте, повторное SMS не требуется.
          Подтверждение контактного номера также позволяет оставлять комментарии.
        </p>
        <PhoneVerificationField
          sendButtonClassName={BIZ.confirm}
          phoneE164={phoneE164}
          verifiedPhoneE164={verifiedPhoneE164}
          fieldError={showFieldErrors ? state.fieldErrors?.phone?.[0] : undefined}
          onPhoneChange={handlePhoneChange}
          onVerifiedPhoneChange={handleVerifiedPhoneChange}
          initialOtpState={initialBusinessContactOtpState}
        />
      </div>

      {showFieldErrors && state.message && !state.fieldErrors && state.field !== "unp" && (
        <p role="alert" className={`${BIZ.card} ${BIZ.tone.danger}`}>{state.message}</p>
      )}

      <p className={`${BIZ.card} ${BIZ.tone.neutral}`}>
        После отправки заявку проверит модератор. Мы пришлём уведомление о результате.
      </p>

      {showFieldErrors && state.fieldErrors && <div role="alert">{Object.entries(state.fieldErrors).filter(([key]) => key !== "phone" && key !== "unp" && key !== "legalName").flatMap(([key, errors]) => (errors || []).map(error => <p key={`${key}-${error}`} className={BIZ.error}>{error}</p>))}</div>}
      <SubmitButton disabled={!isPhoneVerified || !subjectType} />
    </form>
  );
}
