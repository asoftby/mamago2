"use client";

import { useState } from "react";
import { ShareIcon } from "@/components/icons/solar";
import { ShareModal } from "@/components/shared/ShareModal";

/** Sends the no-login link of the invoice through the service's one share window. */
export function InvoiceShare({ path, title }: { path: string; title: string }) {
  const [url, setUrl] = useState("");
  return (
    <>
      <button type="button" aria-label="Поделиться счётом"
        // The link lives on the public site: the cabinet subdomain would ask to sign in.
        onClick={() => setUrl(window.location.origin.replace("//business.", "//") + path)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]">
        <ShareIcon className="h-5 w-5" />
      </button>
      <ShareModal open={Boolean(url)} onOpenChange={open => { if (!open) setUrl(""); }} url={url} title={title} entityNoun="счётом" />
    </>
  );
}
