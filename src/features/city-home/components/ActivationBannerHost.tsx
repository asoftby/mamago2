"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { X } from "@/components/icons/solar";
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
    <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-[#F6F1E9] pl-5 pr-1.5 lg:max-w-md">
      <Link
        href="/me"
        className="inline-flex min-h-14 flex-1 items-center text-[15px] font-semibold text-[#141210]"
      >
        Настроить рекомендации
      </Link>
      <button
        type="button"
        aria-label="Скрыть настройку рекомендаций"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[#5C544B]"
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
