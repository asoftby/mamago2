"use client";

import Link from "next/link";
import { useEffect, useState, useMemo } from "react";
import { ExternalLink } from "@/components/icons/solar";
import {
  PUBLIC_SITE_DEFAULT_ENTRY_PATH,
  buildPublicSiteEntryUrl,
} from "@/lib/routing/surface";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/hooks/use-hydrated";

type SidebarPublicSiteEntryProps = {
  onNavigate?: () => void;
  /** Разделитель под первым пунктом */
  separatorClassName?: string;
  /** Витрина бизнеса: как аватар в выпадающем меню (sky) */
  chromeTone?: "default" | "business";
};

/**
 * Первый пункт сайдбара админки/бизнеса: переход на публичную витрину (учёт поддоменов).
 */
export function SidebarPublicSiteEntry({
  onNavigate,
  separatorClassName = "border-gray-100",
  chromeTone = "default",
}: SidebarPublicSiteEntryProps) {
  const isHydrated = useHydrated();

  const href = useMemo(() => {
    if (!isHydrated) {
      return `${getCanonicalPublicAppUrl().replace(/\/+$/u, "")}${PUBLIC_SITE_DEFAULT_ENTRY_PATH}`;
    }
    return buildPublicSiteEntryUrl({
      currentHost: window.location.host,
      currentProtocol: window.location.protocol.replace(/:$/u, ""),
    });
  }, [isHydrated]);

  const handleClick = () => {
    onNavigate?.();
  };

  return (
    <div className={cn("mb-1 border-b pb-2", separatorClassName)}>
      <Link
        href={href}
        onClick={handleClick}
        className={cn(
          "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium transition-all duration-150",
          "text-gray-600 hover:bg-gray-50 hover:text-gray-900",
        )}
      >
        {chromeTone === "business" ? (
          <ExternalLink className="h-5 w-5 shrink-0" aria-hidden />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-gray-100 text-gray-700" aria-hidden>
            <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={2} />
          </span>
        )}
        <span>Перейти на сайт</span>
      </Link>
    </div>
  );
}
