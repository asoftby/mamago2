"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StableCardSelector } from "@/components/ui/stable-card-selector";
import { CLASS_AUDIENCES, CLASS_AUDIENCE_LABELS, TEACHERS_LIMIT, type ClassAudience, type Teacher } from "@/lib/offers/classDetailsFields";
import type { OfferFormData } from "../types";

/** Формат, «Кого записывать» и преподаватели занятия. */
export function ClassPeopleFields({ data, onChange, isEditable }: {
  data: OfferFormData;
  onChange: (updates: Partial<OfferFormData>) => void;
  isEditable: boolean;
}) {
  const teachers = data.classTeachers;
  const patch = (index: number, next: Partial<Teacher>) =>
    onChange({ classTeachers: teachers.map((t, i) => (i === index ? { ...t, ...next } : t)) });

  return (
    <>
      <div className="space-y-2">
        <Label>Формат</Label>
        <StableCardSelector
          value={data.activityFormat}
          onValueChange={(activityFormat: OfferFormData["activityFormat"]) => onChange({ activityFormat })}
          options={[{ value: "OFFLINE" as const, label: "Офлайн", description: "Занятия на месте" }, { value: "ONLINE" as const, label: "Онлайн", description: "По видеосвязи" }]}
          isEditable={isEditable}
          className="grid grid-cols-2 gap-3"
        />
      </div>

      <div className="space-y-2">
        <Label>Кого записывать</Label>
        <StableCardSelector
          value={data.classAudience}
          onValueChange={(classAudience: ClassAudience) => onChange({ classAudience })}
          options={CLASS_AUDIENCES.map((value) => ({ value, label: CLASS_AUDIENCE_LABELS[value], description: value === "ALL" ? "Записать можно и взрослого" : "Взрослый только сопровождает" }))}
          isEditable={isEditable}
          className="grid grid-cols-2 gap-3"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Преподаватели</legend>
        {teachers.map((teacher, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
            <Input aria-label="Имя преподавателя" placeholder="Имя и фамилия" maxLength={80} value={teacher.name}
              disabled={!isEditable} onChange={(e) => patch(index, { name: e.target.value })} />
            <Input aria-label="О преподавателе" placeholder="Например: рисование, стаж 8 лет" maxLength={160} value={teacher.about}
              disabled={!isEditable} onChange={(e) => patch(index, { about: e.target.value })} />
            <Button type="button" variant="ghost" disabled={!isEditable}
              onClick={() => onChange({ classTeachers: teachers.filter((_, i) => i !== index) })}>Убрать</Button>
          </div>
        ))}
        {teachers.length < TEACHERS_LIMIT ? (
          <Button type="button" variant="outline" disabled={!isEditable}
            onClick={() => onChange({ classTeachers: [...teachers, { name: "", about: "" }] })}>+ Преподаватель</Button>
        ) : null}
      </fieldset>
    </>
  );
}
