"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";

const DISMISS_KEY = "mamago:homePersonalizationDismissed";
const dismissedInMemory = new Set<string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function isDismissed(key: string) {
  if (dismissedInMemory.has(key)) return true;
  try {
    return typeof window !== "undefined" && sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function needsHomePersonalization(
  user: { familyRole?: unknown; preferenceSignalIds?: readonly string[] | null } | null,
  children: readonly { birthDate?: string }[],
  loading: boolean,
) {
  return !loading && !!user &&
    (!Boolean(user.familyRole || user.preferenceSignalIds?.length) ||
      children.some(child => !child.birthDate));
}

function PersonalizationLink({ userId }: { userId: string }) {
  const key = `${DISMISS_KEY}:${userId}`;
  const dismissed = useSyncExternalStore(subscribe, () => isDismissed(key), () => false);

  if (dismissed) return null;

  return (
    // Inside the home `space-y-[53px]` stack: ~12px above and below, only when the link is shown.
    <div className="!mt-3 flex items-center justify-between gap-2 [&+*]:!mt-3">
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
          dismissedInMemory.add(key);
          try { sessionStorage.setItem(key, "1"); } catch { /* in-memory state still dismisses */ }
          listeners.forEach(listener => listener());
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
  if (!family || !user || !needsHomePersonalization(user, family.childPersonasForFilter, family.loading)) return null;

  return <PersonalizationLink key={user.id} userId={user.id} />;
}
