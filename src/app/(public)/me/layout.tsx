import type { Metadata } from "next";
import React from "react";
import { getCurrentUser } from "@/lib/auth/server";
import { getRequestCurrentPath, redirectToLogin } from "@/lib/auth/requireAuthRedirect";
import { PERMANENT_NOINDEX_ROBOTS } from "@/lib/seo/indexingPolicy";

export const metadata: Metadata = {
  robots: PERMANENT_NOINDEX_ROBOTS,
};

/**
 * Личный кабинет /me наследует primary sans от root layout.
 */
export default async function MeLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  // «Мой план» открыт и гостю: его записи хранятся в браузере. Остальной кабинет — после входа.
  if (!user && (await getRequestCurrentPath()).split("?")[0] !== "/me/plan") {
    await redirectToLogin();
  }

  return <div className="me-page min-w-0 antialiased">{children}</div>;
}
