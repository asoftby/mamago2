"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EventParticipantsDialog } from "@/components/business/events/EventParticipantsDialog";

/** Окно участников, открытое по ссылке: событие может быть и не в текущем списке. */
export function LinkedEventParticipants({ closeHref, ...event }: {
  activityId: string;
  title: string;
  sessionId?: string;
  date?: string;
  closeHref: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  return (
    <EventParticipantsDialog
      {...event}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Обновление страницы не должно снова открывать закрытое окно.
        if (!next) router.replace(closeHref, { scroll: false });
      }}
      onChanged={() => router.refresh()}
    />
  );
}
