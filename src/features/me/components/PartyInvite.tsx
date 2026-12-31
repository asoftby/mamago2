"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { partyInviteText } from "@/lib/birthday/inviteText";
import { toast } from "@/lib/toast";

/** «Позвать гостей»: готовый текст, который родитель правит и отправляет через «Поделиться». */
export function PartyInvite(props: Parameters<typeof partyInviteText>[0]) {
  const [text, setText] = useState<string | null>(null);

  async function share() {
    if (!text) return;
    try {
      if (typeof navigator.share === "function") await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast.success("Приглашение скопировано");
      }
      setText(null);
    } catch (cause) {
      // Закрытое окно «Поделиться» — не ошибка.
      if (!(cause instanceof Error && cause.name === "AbortError")) toast.error("Не получилось отправить. Скопируйте текст вручную.");
    }
  }

  return (
    <section className="space-y-2 border-t border-border pt-5">
      <h2 className="t-section text-[#141210]">Гости</h2>
      <Button type="button" onClick={() => setText(partyInviteText(props))}>Позвать гостей</Button>
      {text !== null && (
        <ResponsiveOverlay open onOpenChange={(open) => { if (!open) setText(null); }}
          variant="framed" heightMode="content" title="Приглашение" a11yTitle="Приглашение"
          footer={<Button type="button" className="w-full" onClick={share} disabled={!text.trim()}>Поделиться</Button>}>
          <div className="px-5 py-4">
            <textarea aria-label="Текст приглашения" rows={6} value={text} onChange={(event) => setText(event.target.value)}
              className="w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" />
          </div>
        </ResponsiveOverlay>
      )}
    </section>
  );
}
