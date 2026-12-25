"use client";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FaqStep } from "@/components/business/wizard/shared/FaqStep";
import { CLASS_FEATURES, CLASS_PARENT_PRESENCE, CLASS_PARENT_PRESENCE_LABELS } from "@/lib/offers/classCatalog";
import { BlockTitle, Field, MultiChoice, SingleChoice, type ClassBlockProps } from "./fields";

/** Условия для родителя. Все поля необязательные. */
export function ClassTermsBlock({ data, onChange, isEditable }: ClassBlockProps) {
  const conditions = data.classConditions;
  const patch = (change: Partial<typeof conditions>) => onChange({ classConditions: { ...conditions, ...change } });
  return (
    <div className="space-y-6">
      <BlockTitle title="Условия для родителя" text="Необязательно. Видны в карточке занятия." />
      <Field label="Родитель на занятии">
        <SingleChoice label="Родитель на занятии" disabled={!isEditable} value={conditions.parentPresence}
          options={CLASS_PARENT_PRESENCE.map((value) => ({ value, label: CLASS_PARENT_PRESENCE_LABELS[value] }))}
          onChange={(parentPresence) => patch({ parentPresence })} />
      </Field>
      <Field label="Что взять с собой">
        <Textarea aria-label="Что взять с собой" rows={2} maxLength={500} placeholder="Сменная обувь, фартук"
          value={conditions.whatToBring} disabled={!isEditable} onChange={(event) => patch({ whatToBring: event.target.value })} />
      </Field>
      <Field label="Учтите" hint={`Ограничение или условие, о котором лучше знать заранее. ${160 - data.visitorNote.length} симв.`}>
        <Input aria-label="Учтите" maxLength={160} placeholder="Противопоказания, правила пропусков и переносов"
          value={data.visitorNote} disabled={!isEditable} onChange={(event) => onChange({ visitorNote: event.target.value })} />
      </Field>
      <Field label="Особенности">
        <MultiChoice label="Особенности" options={CLASS_FEATURES} values={conditions.features} disabled={!isEditable}
          onChange={(features) => patch({ features })} />
      </Field>
      <FaqStep kind="offer" value={data.faqItems} onChange={(faqItems) => onChange({ faqItems })} />
    </div>
  );
}
