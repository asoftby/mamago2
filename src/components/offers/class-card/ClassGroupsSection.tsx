"use client";

import { useState, type ReactNode } from "react";
import { PublicationSection } from "@/components/publication-page/PublicationSection";
import { PublicationSectionHeading } from "@/components/publication-page/PublicationSectionHeading";
import type { ClassCard, ClassCardGroup } from "@/lib/offers/classCard";
import { ClassGroupRow, ClassGroupSlide } from "./ClassGroups";

/** Группы на странице предложения: та же панель, что в карточке каталога. */
export function ClassGroupsSection({ card, renderCta }: { card: ClassCard; renderCta: (group: ClassCardGroup | null) => ReactNode }) {
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  if (card.groups.length === 0) return null;
  const regular = card.groups.some((group) => group.id !== "");
  return (
    <PublicationSection className="py-14 md:py-16">
      <PublicationSectionHeading kicker="Расписание" title={regular ? "Выберите подходящую группу" : "О занятии"} />
      <ClassGroupSlide
        groups={card.groups}
        openId={openGroupId}
        onOpenChange={setOpenGroupId}
        subtitle={[card.title, card.place?.name].filter(Boolean).join(" · ")}
        renderCta={renderCta}
        className={`max-w-2xl rounded-3xl border border-border/60 ${openGroupId !== null ? "min-h-[520px]" : ""}`}
      >
        <div className="space-y-2.5 p-4 sm:p-5">
          {card.groups.map((group) => <ClassGroupRow key={group.id} group={group} onOpen={() => setOpenGroupId(group.id)} />)}
        </div>
      </ClassGroupSlide>
    </PublicationSection>
  );
}
