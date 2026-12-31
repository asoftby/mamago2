"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { AuthWindow } from "./AuthWindow";
import { AuthForm } from "./AuthForm";
import { ProfileCompletionFlow } from "@/components/post-auth/ProfileCompletionFlow";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { DESKTOP_MEDIA } from "@/components/ui/overlay-layout";
import {
  savePostAuthContext,
  clearPostAuthContext,
  finishPostAuthOnboarding,
  type AuthEntryPoint,
} from "@/lib/post-auth";
import { runPostAuthPipeline } from "@/lib/post-auth/pipeline";
import { trackAuthCompleted } from "@/lib/post-auth/resolver";
import { getPostAuthRedirect } from "@/lib/auth/postAuthRedirect";
import { navigateToCompatibleHref } from "@/lib/routing/clientNavigation";
import { getSafeRedirectPath } from "@/lib/auth/redirectTo";

export type AuthModalPhase = "auth" | "completion";

export interface DefaultAuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nextHref: string;
  title: string;
  subtitle: string;
  dialogTitle?: string;
  onAuthSuccess?: () => void;
  authEntryPoint?: AuthEntryPoint;
  /** @deprecated не используется */
  isMobile?: boolean;
  /** @deprecated онбординг убран; оставлено для совместимости API */
  withOnboarding?: boolean;
}

export function DefaultAuthModal({
  open,
  onOpenChange,
  nextHref,
  title,
  subtitle,
  dialogTitle = "Вход или регистрация",
  onAuthSuccess,
  authEntryPoint = "profile",
}: DefaultAuthModalProps) {
  const router = useRouter();
  const isMobile = !useMediaQuery(DESKTOP_MEDIA);
  const [phase, setPhase] = useState<AuthModalPhase>("auth");

  const handleOpenChange = useCallback((newOpen: boolean) => {
    if (!newOpen) {
      setPhase("auth");
    }
    onOpenChange(newOpen);
  }, [onOpenChange]);

  useEffect(() => {
    if (open) {
      savePostAuthContext({
        source: authEntryPoint,
        pendingAction: null,
        returnTo: nextHref || getPostAuthRedirect(),
      });
    }
  }, [open, authEntryPoint, nextHref]);

  const handleCredentialsAuthSuccess = useCallback(async () => {
    trackAuthCompleted(authEntryPoint);
    const result = await runPostAuthPipeline({
      defaultSource: authEntryPoint,
      isMobile,
      router,
    });
    if (result.kind === "completion") {
      setPhase("completion");
      return;
    }
    clearPostAuthContext();
    onAuthSuccess?.();
    onOpenChange(false);
  }, [authEntryPoint, isMobile, router, onAuthSuccess, onOpenChange]);

  const handleCompletionFinished = useCallback(
    (opts?: { alreadyComplete?: boolean }) => {
      finishPostAuthOnboarding(authEntryPoint, {
        alreadyComplete: opts?.alreadyComplete,
        isMobile,
        router,
        returnTo: nextHref,
        toast,
      });
      if (opts?.alreadyComplete === true && authEntryPoint === "profile") {
        const target = getSafeRedirectPath(nextHref, "/me");
        navigateToCompatibleHref(router, target, { replace: true });
      }
      onAuthSuccess?.();
      onOpenChange(false);
    },
    [authEntryPoint, isMobile, nextHref, onAuthSuccess, onOpenChange, router],
  );

  return (
    <AuthWindow open={open} onOpenChange={handleOpenChange} title={dialogTitle}>
      {phase === "auth" ? (
        <AuthForm
          embedded
          bleedCover
          hideCloseButton
          open={open}
          onRequestClose={() => handleOpenChange(false)}
          nextHref={nextHref}
          postAuthSource={authEntryPoint}
          title={title}
          subtitle={subtitle}
          onAuthSuccess={handleCredentialsAuthSuccess}
          deferNavigation
        />
      ) : (
        <ProfileCompletionFlow
          entryPoint={authEntryPoint}
          returnTo={nextHref}
          onFinished={handleCompletionFinished}
        />
      )}
    </AuthWindow>
  );
}
