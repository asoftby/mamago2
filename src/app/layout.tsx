import type { Metadata, Viewport } from "next";
import { Suspense, type CSSProperties } from "react";
import "./globals.css";
import { googleSans, ptSerif } from "@/lib/fonts";
import { getBrandFontStack } from "@/lib/typography";
import { Sonner } from "@/components/ui/sonner";
import { AccountModeProvider } from "@/contexts/AccountModeContext";
import { SaveIntentProvider } from "@/lib/save/SaveIntentContext";
import { AnchorLinks } from "@/components/shell/AnchorLinks";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { getCurrentAuthState } from "@/lib/auth/getCurrentAuthState";
import { PendingActionProvider } from "@/contexts/PendingActionContext";
import { GateFlowController } from "@/components/auth/GateFlowController";
import { LogoutSuccessListener } from "@/components/auth/LogoutSuccessListener";
import { MobileTapDiagnostics } from "@/components/dev/MobileTapDiagnostics";
import { BrandingProvider } from "@/contexts/BrandingContext";
import { getBrandingConfig } from "@/lib/branding";
import {
  BRANDING_FAVICON_MIME_TYPE,
  getBrandingFaviconRouteHref,
} from "@/lib/brandingFavicon";
import { applyGlobalRobotsOverride } from "@/lib/seo/globalNoindex";
import { buildNoFlashCookieShellScript } from "@/lib/cookies/no-flash-cookie-shell-script";
import { InternalHistoryTracker } from "@/components/navigation/InternalHistoryTracker";

export const metadata: Metadata = applyGlobalRobotsOverride({
  title: "mamaGo — помощник для семейного отдыха и развития",
  description:
    "mamaGo — удобный помощник в организации семейного отдыха и развития: события, места, занятия, маршруты и идеи для времени с детьми.",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [initialAuthUser, branding] = await Promise.all([
    getCurrentAuthState(),
    getBrandingConfig(),
  ]);
  const faviconHref = getBrandingFaviconRouteHref(branding);
  return (
    <html
      lang="ru"
      data-scroll-behavior="smooth"
      className={`${googleSans.variable} ${ptSerif.variable}`}
      style={{
        "--font-sans":
          getBrandFontStack("Google Sans"),
      } as CSSProperties}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: buildNoFlashCookieShellScript() }}
        />
        <style>{`
          :root {
            --color-primary: ${branding.colorPrimary};
            --color-accent: ${branding.colorAccent};
            --color-background: ${branding.colorBackground};
            --color-surface: ${branding.colorSurface};
            --color-text: ${branding.colorText};
            --font-heading: var(--font-google-sans), ui-sans-serif, system-ui, sans-serif;
            --font-body: ${getBrandFontStack(branding.fontBody)};
          }
          html[data-cc-consent-known="1"] #mamago-cookie-shell {
            display: none !important;
          }
        `}</style>
        <link
          rel="icon"
          href={faviconHref}
          type={BRANDING_FAVICON_MIME_TYPE}
          sizes="any"
          data-branding-favicon="true"
        />
        <link
          rel="shortcut icon"
          href={faviconHref}
          type={BRANDING_FAVICON_MIME_TYPE}
          sizes="any"
          data-branding-favicon="true"
        />
      </head>
      <body
        className="antialiased min-h-screen text-foreground"
      >
        <BrandingProvider logoUrl={branding.logoUrl}>
          <SaveIntentProvider>
            <AuthProvider initialUser={initialAuthUser}>
              <PendingActionProvider>
                <AccountModeProvider>
                  <InternalHistoryTracker />
                  {children}
                  <AnchorLinks />
                  <GateFlowController />
                  <MobileTapDiagnostics />
                  <Suspense fallback={null}>
                    <LogoutSuccessListener />
                  </Suspense>
                </AccountModeProvider>
              </PendingActionProvider>
            </AuthProvider>
          </SaveIntentProvider>
        </BrandingProvider>
        <Sonner />
      </body>
    </html>
  );
}
