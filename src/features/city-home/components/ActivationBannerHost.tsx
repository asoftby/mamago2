"use client";

import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";

const DISMISS_KEY = "mamago:homePersonalizationDismissed";

function PersonalizationLink({ userId }: { userId: string }) {
  const key = `${DISMISS_KEY}:${userId}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof window !== "undefined" && sessionStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  return (
    <div className="flex items-center justify-between gap-2">
      <Link
        href="/me"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-foreground underline-offset-4 hover:underline"
      >
        Настроить рекомендации
      </Link>
      <button
        type="button"
        aria-label="Скрыть настройку рекомендаций"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        onClick={() => {
          setDismissed(true);
          try { sessionStorage.setItem(key, "1"); } catch { /* state still dismisses */ }
        }}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/** One optional, account-only entry point. Guests never see personalization prompts. */
export function ActivationBannerHost() {
  const family = useFamilyPersona();
  const user = family?.menuUser;
  if (!family || family.loading || !user) return null;

  const adultComplete = Boolean(user.familyRole || user.preferenceSignalIds?.length);
  const childMissingBirth = family.childPersonasForFilter.some(child => !child.birthDate);
  if (adultComplete && !childMissingBirth) return null;

  return <PersonalizationLink key={user.id} userId={user.id} />;
}
