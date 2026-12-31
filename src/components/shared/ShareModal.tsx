"use client";

import { useState } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { DESKTOP_MEDIA } from "@/components/ui/overlay-layout";
import { CheckIcon, CopyIcon, ShareIcon } from "@/components/icons/solar";

const TelegramIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M21.8 2.6 2.3 10.1c-1.3.5-1.3 1.3-.2 1.6l4.8 1.5 11.1-7c.5-.3 1 0 .6.4l-9 8.1-.3 5c.4 0 .9-.2 1.2-.5l2.8-2.7 5 3.7c.9.5 1.5.2 1.8-.8L23.2 4c.3-1.3-.5-1.9-1.4-1.4z" fill="currentColor" />
  </svg>
);

const WhatsAppIcon = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2C6.48 2 2 6.48 2 12c0 1.85.5 3.58 1.37 5.07L2 22l5.1-1.34A9.94 9.94 0 0012 22c5.52 0 10-4.48 10-10S17.52 2 12 2zm5.08 13.84c-.22.62-1.3 1.2-1.8 1.26-.47.06-1.07.08-1.72-.1a15.9 15.9 0 01-1.57-.58c-2.75-1.19-4.55-3.97-4.69-4.15-.14-.18-1.1-1.47-1.1-2.8 0-1.33.7-1.98.95-2.25.25-.27.55-.34.73-.34h.53c.17 0 .4-.07.63.47.24.56.8 1.95.87 2.1.07.14.12.32.02.52-.1.2-.15.33-.3.5-.14.18-.3.4-.43.53-.14.14-.29.3-.12.58.17.27.74 1.22 1.58 1.97.9.8 1.65 1.05 1.88 1.17.23.12.36.1.5-.06.13-.16.57-.66.72-.89.15-.23.3-.19.5-.11.2.07 1.28.6 1.5.71.22.11.37.17.43.27.06.1.06.56-.16 1.19z" />
  </svg>
);

export type ShareAnalyticsChannel = "telegram" | "whatsapp" | "copy" | "native";

const PLATFORMS = [
  {
    id: "tg",
    analyticsChannel: "telegram" as const,
    label: "Telegram",
    tile: "bg-[#229ED9]/15 text-[#1178A8]",
    icon: TelegramIcon,
    buildUrl: (url: string, text: string) =>
      `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
  },
  {
    id: "wa",
    analyticsChannel: "whatsapp" as const,
    label: "WhatsApp",
    tile: "bg-[#25D366]/15 text-[#1A9B52]",
    icon: WhatsAppIcon,
    buildUrl: (url: string, text: string) =>
      `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
  },
] as const;

export type ShareModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  url: string;
  title: string;
  subtitle?: string;
  entityNoun?: string;
  /** Fires only after a concrete share/copy action, never for opening the modal. */
  onShare?: (channel: ShareAnalyticsChannel) => void;
};

function ShareContent({
  url,
  title,
  subtitle,
  entityNoun = "событием",
  onShare,
}: Omit<ShareModalProps, "open" | "onOpenChange">) {
  const [copied, setCopied] = useState(false);
  const hasNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const shareText = subtitle ? `${title} — ${subtitle}` : title;

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const el = document.createElement("input");
        el.value = url;
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopied(true);
      onShare?.("copy");
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Share analytics is best-effort and never changes the UX path.
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({ title, text: shareText, url });
      onShare?.("native");
    } catch {
      // User cancelled or the platform rejected the native share.
    }
  };

  const row = "flex min-h-[68px] w-full items-center gap-4 rounded-2xl text-left text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";
  const tile = "flex size-12 shrink-0 items-center justify-center rounded-xl";

  return (
    <div className="px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 text-[#141210]">
      <h2 className="t-window flex min-h-10 items-center pr-12">
        Поделиться {entityNoun}
      </h2>

      <div className="mt-3">
        {PLATFORMS.map(({ id, label, tile: tone, icon: Icon, buildUrl, analyticsChannel }) => (
          <a key={id} href={buildUrl(url, shareText)} target="_blank" rel="noopener noreferrer"
            className={row} onClick={() => onShare?.(analyticsChannel)}>
            <span className={`${tile} ${tone}`}><Icon size={22} /></span>
            {label}
          </a>
        ))}
        {hasNativeShare && (
          <button type="button" onClick={handleNativeShare} className={row}>
            <span className={`${tile} bg-[#F6F1E9]`}><ShareIcon className="size-[22px]" /></span>
            Другие приложения
          </button>
        )}
      </div>

      <button type="button" onClick={handleCopy} aria-live="polite"
        className="mt-5 flex h-[60px] w-full items-center justify-center gap-2 rounded-full bg-[#EF8759] text-[17px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#141210]">
        {copied ? <CheckIcon className="size-5" /> : <CopyIcon className="size-5" />}
        {copied ? "Скопировано" : "Копировать ссылку"}
      </button>
    </div>
  );
}

export function ShareModal({
  open,
  onOpenChange,
  url,
  title,
  subtitle,
  entityNoun,
  onShare,
}: ShareModalProps) {
  const isDesktop = useMediaQuery(DESKTOP_MEDIA);
  const innerContent = (
    <ShareContent
      url={url}
      title={title}
      subtitle={subtitle}
      entityNoun={entityNoun}
      onShare={onShare}
    />
  );

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent aria-describedby={undefined} className="gap-0 overflow-hidden rounded-3xl bg-white p-0 sm:max-w-md">
          <DialogTitle className="sr-only">Поделиться</DialogTitle>
          {innerContent}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" aria-describedby={undefined}
        className="max-h-[90dvh] w-full gap-0 overflow-y-auto rounded-t-3xl border-0 bg-white p-0">
        <SheetTitle className="sr-only">Поделиться</SheetTitle>
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-[#141210]/15" />
        {innerContent}
      </SheetContent>
    </Sheet>
  );
}
