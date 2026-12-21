"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChipsRow } from "@/components/ui/chips-row";
import { Input } from "@/components/ui/input";
import { TEACHER_DIRECTIONS } from "@/lib/offers/classCatalog";
import { formatExperience, teacherInitials } from "@/lib/offers/classDisplay";
import { UPLOAD_IMAGE_ACCEPT } from "@/lib/uploads/uploadConfig";
import { uploadMediaFile } from "@/lib/uploads/uploadClient";
import { toast } from "@/lib/toast";
import {
  classSection,
  emptyTeacher,
  experienceFromMonths,
  experienceToMonths,
  groupName,
  type ClassTeacherForm,
} from "../../classOfferForm";
import { BlockTitle, Field, SingleChoice, type ClassBlockProps } from "./fields";

type SavedTeacher = {
  id: string;
  name: string;
  role: string | null;
  experienceMonths: number | null;
  photoUrl: string | null;
  directions: string[];
};

const MAX_TEACHERS = 20;

export function TeacherAvatar({ name, photoUrl, className = "h-10 w-10" }: { name: string; photoUrl: string | null; className?: string }) {
  const base = `${className} flex shrink-0 items-center justify-center rounded-full bg-[#EF8759]/10 text-xs font-semibold text-foreground`;
  // Фото из хранилища или по https: домен заранее неизвестен, поэтому обычный img.
  // eslint-disable-next-line @next/next/no-img-element
  return photoUrl ? <img src={photoUrl} alt={name} className={`${base} object-cover`} /> : <span aria-hidden className={base}>{teacherInitials(name) || "+"}</span>;
}

/** Педагоги: карточка каждого, стаж, фото, направления и группы. */
export function ClassTeachersBlock({ data, onChange, isEditable }: ClassBlockProps) {
  const [saved, setSaved] = useState<SavedTeacher[]>([]);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const photoFor = useRef<string | null>(null);
  // Загрузка фото идёт дольше ввода: после неё берём свежий список, а не снимок на момент клика.
  const latest = useRef(data.classContent);
  useEffect(() => {
    latest.current = data.classContent;
  }, [data.classContent]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/business/teachers", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : { teachers: [] }))
      .then((payload: { teachers?: SavedTeacher[] }) => {
        if (!cancelled) setSaved(payload.teachers ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const teachers = data.classContent.teachers;
  const groups = data.productType === "REGULAR_ACTIVITY" ? data.schedule.classSchedule.groups : [];
  const suggestions = TEACHER_DIRECTIONS[classSection(data) ?? ""] ?? [];
  const setTeachers = (next: ClassTeacherForm[]) => onChange({ classContent: { ...latest.current, teachers: next } });
  const patch = (id: string, change: Partial<ClassTeacherForm>) =>
    setTeachers(latest.current.teachers.map((teacher) => (teacher.id === id ? { ...teacher, ...change } : teacher)));
  const available = saved.filter((item) => !teachers.some((teacher) => teacher.teacherId === item.id));

  const uploadPhoto = async (file: File | undefined) => {
    const id = photoFor.current;
    if (!file || !id) return;
    setUploadingId(id);
    try {
      const media = await uploadMediaFile(file);
      patch(id, { photoUrl: media.url });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Не удалось загрузить фото");
    } finally {
      setUploadingId(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <section className="space-y-4" aria-label="Педагоги">
      <BlockTitle title="Педагоги"
        text="Необязательно. Заполните педагога и отметьте, какие группы он ведёт. Он сохранится и для других ваших занятий." />
      <input ref={fileInput} type="file" accept={UPLOAD_IMAGE_ACCEPT} className="hidden" aria-label="Файл с фото педагога"
        onChange={(event) => void uploadPhoto(event.target.files?.[0])} />

      {teachers.map((teacher, index) => {
        const seen = formatExperience(experienceToMonths(teacher.experience, teacher.experienceUnit));
        const ownDirections = teacher.directions.filter((item) => !suggestions.includes(item));
        return (
          <div key={teacher.id} className="space-y-4 rounded-2xl border border-border/70 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <TeacherAvatar name={teacher.name} photoUrl={teacher.photoUrl} />
              <Button type="button" size="sm" variant="outline" disabled={!isEditable || uploadingId !== null}
                onClick={() => {
                  if (teacher.photoUrl) return patch(teacher.id, { photoUrl: null });
                  photoFor.current = teacher.id;
                  fileInput.current?.click();
                }}>
                {uploadingId === teacher.id ? "Загружаем…" : teacher.photoUrl ? "Убрать фото" : "Добавить фото"}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive"
                disabled={!isEditable} onClick={() => setTeachers(teachers.filter((item) => item.id !== teacher.id))}>
                <Trash2 className="mr-1 h-4 w-4" /> Убрать
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Имя и фамилия">
                <Input aria-label={`Педагог ${index + 1}: имя и фамилия`} maxLength={120} placeholder="Анна Ковалёва"
                  value={teacher.name} disabled={!isEditable} onChange={(event) => patch(teacher.id, { name: event.target.value })} />
              </Field>
              <Field label="Роль">
                <Input aria-label={`Педагог ${index + 1}: роль`} maxLength={120} placeholder="Педагог по рисованию"
                  value={teacher.role} disabled={!isEditable} onChange={(event) => patch(teacher.id, { role: event.target.value })} />
              </Field>
            </div>
            <Field label="Стаж" hint={seen ? `Родители увидят: стаж ${seen}` : "Например: 8 или 2,5 (2 года 5 месяцев)"}>
              <div className="flex flex-wrap items-center gap-3">
                <Input aria-label={`Педагог ${index + 1}: стаж`} className="w-24" inputMode="decimal" value={teacher.experience}
                  disabled={!isEditable}
                  onChange={(event) => {
                    const [whole = "", rest] = event.target.value.replace(".", ",").replace(/[^\d,]/g, "").split(",");
                    patch(teacher.id, {
                      experience: teacher.experienceUnit === "months"
                        ? whole.slice(0, 3)
                        : whole.slice(0, 2) + (rest !== undefined ? `,${rest.slice(0, 2)}` : ""),
                    });
                  }} />
                <SingleChoice label="Единица стажа" disabled={!isEditable} value={teacher.experienceUnit}
                  options={[{ value: "years", label: "лет" }, { value: "months", label: "месяцев" }]}
                  onChange={(experienceUnit) => patch(teacher.id, {
                    experienceUnit,
                    experience: experienceUnit === "months" ? teacher.experience.split(",")[0] : teacher.experience.slice(0, 2),
                  })} />
              </div>
            </Field>
            {suggestions.length > 0 ? (
              <Field label="Что преподаёт">
                <ChipsRow layout="wrap" aria-label={`Педагог ${index + 1}: направления`} items={suggestions.map((item) => {
                  const active = teacher.directions.includes(item);
                  return {
                    id: item, label: item, active, disabled: !isEditable,
                    onClick: () => patch(teacher.id, {
                      directions: active ? teacher.directions.filter((value) => value !== item) : [...teacher.directions, item],
                    }),
                  };
                })} />
              </Field>
            ) : null}
            <Field label={suggestions.length > 0 ? "Свой вариант" : "Что преподаёт"}>
              <Input aria-label={`Педагог ${index + 1}: своё направление`} maxLength={80} placeholder="Напишите направление"
                value={ownDirections[0] ?? ""} disabled={!isEditable}
                onChange={(event) => patch(teacher.id, {
                  directions: [
                    ...teacher.directions.filter((item) => suggestions.includes(item)),
                    ...(event.target.value ? [event.target.value] : []),
                    ...ownDirections.slice(1),
                  ],
                })} />
            </Field>
            {groups.length > 0 ? (
              <Field label="Какие группы ведёт">
                <ChipsRow layout="wrap" aria-label={`Педагог ${index + 1}: группы`} items={groups.map((group, groupIndex) => {
                  const active = teacher.groupIds.includes(group.id);
                  return {
                    id: group.id, label: groupName(group, groupIndex), active, disabled: !isEditable,
                    onClick: () => patch(teacher.id, {
                      groupIds: active ? teacher.groupIds.filter((id) => id !== group.id) : [...teacher.groupIds, group.id],
                    }),
                  };
                })} />
              </Field>
            ) : null}
          </div>
        );
      })}

      {available.length > 0 ? (
        <Field label="Выбрать из ваших педагогов">
          <ChipsRow layout="wrap" aria-label="Ваши педагоги" items={available.map((item) => ({
            id: item.id,
            label: item.name,
            disabled: !isEditable || teachers.length >= MAX_TEACHERS,
            onClick: () => setTeachers([...teachers, {
              ...emptyTeacher(), teacherId: item.id, name: item.name, role: item.role ?? "", photoUrl: item.photoUrl,
              directions: item.directions, ...experienceFromMonths(item.experienceMonths),
            }]),
          }))} />
        </Field>
      ) : null}
      <Button type="button" variant="outline" className="w-full rounded-xl border-dashed"
        disabled={!isEditable || teachers.length >= MAX_TEACHERS} onClick={() => setTeachers([...teachers, emptyTeacher()])}>
        <Plus className="mr-2 h-4 w-4" /> Добавить педагога
      </Button>
    </section>
  );
}
