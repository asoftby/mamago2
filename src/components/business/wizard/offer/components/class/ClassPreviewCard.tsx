"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ClassOfferCard } from "@/components/offers/class-card/ClassOfferCard";
import { classCardFromForm } from "../../classCardPreview";
import type { OfferFormData } from "../../types";

/** Та же карточка, которую увидит родитель; кнопки записи здесь не работают. */
export function ClassPreviewCard({ data }: { data: OfferFormData }) {
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const card = classCardFromForm(data);
  return (
    <aside aria-label="Как увидят родители" className="space-y-3">
      <p className="text-sm font-medium text-muted-foreground">Как увидят родители</p>
      <ClassOfferCard
        card={card}
        openGroupId={card.groups.some((group) => group.id === openGroupId) ? openGroupId : null}
        onOpenGroup={setOpenGroupId}
        renderCta={(group) => card.action === "NONE" ? null : (
          <Button type="button" size="sm" className="rounded-full" disabled>
            {card.action === "EXTERNAL" ? "На сайт" : group ? "Отправить заявку" : "Записаться"}
          </Button>
        )}
        className="h-[min(680px,calc(100vh-10rem))] rounded-3xl border border-border bg-background shadow-sm"
      />
    </aside>
  );
}
