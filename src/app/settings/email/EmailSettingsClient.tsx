"use client";

import { toast } from "@/lib/toast";
import { useAuthMe } from "@/lib/auth/useAuthMe";
import { useResendVerificationEmail } from "@/features/email-verification/hooks/useResendVerificationEmail";
import { SETTINGS_HINT, SETTINGS_PRIMARY } from "@/components/settings/settingsUi";
import { cn } from "@/lib/utils";

export function EmailSettingsClient() {
  const { user, isLoading, isEmailVerified, refetch } = useAuthMe();
  const { resend, loading, messages } = useResendVerificationEmail();

  const handleResend = async () => {
    const result = await resend();
    if (!result.ok) {
      if (result.code === "RATE_LIMIT") {
        toast.message(messages.rateLimit);
        return;
      }
      toast.error(messages.error);
      return;
    }

    if (result.alreadyVerified) {
      toast.success("Email уже подтверждён");
      void refetch();
      return;
    }

    toast.success(messages.success);
  };

  if (isLoading || !user) {
    return <div className="h-20 animate-pulse rounded-2xl bg-[#F6F1E9]" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="break-all text-[20px] font-semibold text-[#141210]">{user.email}</p>
        <p className={cn("mt-1", SETTINGS_HINT, !isEmailVerified && "font-medium text-[#A84A22]")}>
          {isEmailVerified ? "Подтверждён" : "Не подтверждён"}
        </p>
      </div>
      {!isEmailVerified ? (
        <button type="button" onClick={() => void handleResend()} disabled={loading} className={SETTINGS_PRIMARY}>
          {loading ? "Отправляем…" : "Отправить письмо"}
        </button>
      ) : null}
    </div>
  );
}
