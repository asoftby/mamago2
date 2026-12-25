"use client";

import { useEffect, useState } from "react";
import { ChipsRow, type ChipItem } from "@/components/ui/chips-row";
import { Input } from "@/components/ui/input";
import { CLASS_DIRECTIONS, CLASS_LANGUAGES, CLASS_SECTIONS } from "@/lib/offers/classCatalog";
import { classSection, type ClassLessonFormat } from "../../classOfferForm";
import { Field, MultiChoice, type ClassBlockProps } from "./fields";

type CategoryOption = { id: string; nameRu: string; slug: string };

/** Раздел, язык или направление и формат занятий на первом шаге. */
export function ClassSectionFields({ data, onChange, isEditable }: ClassBlockProps) {
  const [categories, setCategories] = useState<CategoryOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/business/offer-categories?productType=REGULAR_ACTIVITY", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("load_failed"))))
      .then((payload: { categories?: CategoryOption[] }) => {
        if (!cancelled) setCategories(payload.categories ?? []);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const content = data.classContent;
  const own = data.classConditions.ownSection;
  const section = classSection(data);
  const patchContent = (patch: Partial<typeof content>) => onChange({ classContent: { ...content, ...patch } });
  const setOwn = (ownSection: string | null) => ({ classConditions: { ...data.classConditions, ownSection } });

  // Старая категория вне нового списка (кружки, музыка…) остаётся видимой, пока автор не выберет раздел.
  const legacy = (categories ?? []).filter((category) =>
    data.categoryIds.includes(category.id) && !CLASS_SECTIONS.some((item) => category.slug === `class-${item.slug}`));
  const items: ChipItem[] = [
    ...CLASS_SECTIONS.flatMap((item): ChipItem[] => {
      const category = categories?.find((candidate) => candidate.slug === `class-${item.slug}`);
      if (!category) return [];
      return [{
        id: item.slug,
        label: item.label,
        active: own === null && data.categoryIds.includes(category.id),
        disabled: !isEditable,
        onClick: () => onChange({
          categoryIds: [category.id],
          classChipSlugs: [item.slug],
          ...setOwn(null),
          // Направления раздела не переносим в другой раздел.
          ...(section === item.slug ? {} : { classContent: { ...content, directions: [], languages: [] } }),
        }),
      }];
    }),
    ...legacy.map((category): ChipItem => ({ id: category.id, label: category.nameRu, active: true, disabled: true })),
    {
      id: "own",
      label: "Свой вариант",
      active: own !== null,
      disabled: !isEditable,
      onClick: () => {
        if (own === null) onChange({ categoryIds: [], classChipSlugs: [], ...setOwn("") });
      },
    },
  ];

  const offline = content.format !== "ONLINE";
  const online = content.format !== "OFFLINE";
  const toggleFormat = (target: "OFFLINE" | "ONLINE") => {
    const nextOffline = target === "OFFLINE" ? !offline : offline;
    const nextOnline = target === "ONLINE" ? !online : online;
    if (!nextOffline && !nextOnline) return;
    const format: ClassLessonFormat = nextOffline && nextOnline ? "HYBRID" : nextOnline ? "ONLINE" : "OFFLINE";
    patchContent({ format });
  };

  return (
    <div className="space-y-6">
      <Field label="Раздел занятий" required
        hint={own !== null
          ? "Свой раздел проверит модератор, до этого занятие не попадёт в фильтр по разделам."
          : "Один раздел. По нему родители находят занятие в каталоге."}>
        {failed ? (
          <p className="text-sm text-destructive">Не удалось загрузить разделы. Обновите страницу.</p>
        ) : categories === null ? (
          <p className="text-sm text-muted-foreground">Загружаем разделы…</p>
        ) : (
          <ChipsRow layout="wrap" aria-label="Раздел занятий" items={items} />
        )}
        {own !== null ? (
          <Input aria-label="Свой раздел" placeholder="Напишите свой раздел" maxLength={80} value={own} disabled={!isEditable}
            onChange={(event) => onChange(setOwn(event.target.value))} />
        ) : null}
      </Field>

      {section === "languages" ? (
        <Field label="Язык" required hint="Можно выбрать несколько. По этому списку родители будут фильтровать занятия.">
          <MultiChoice label="Язык" options={CLASS_LANGUAGES} values={content.languages} disabled={!isEditable}
            ownPlaceholder="Например: японский" onChange={(languages) => patchContent({ languages })} />
        </Field>
      ) : null}

      {section && CLASS_DIRECTIONS[section] ? (
        <Field label="Направление" required hint="Хотя бы одно. По направлениям родители будут фильтровать занятия.">
          <MultiChoice label="Направление" options={CLASS_DIRECTIONS[section]} values={content.directions} disabled={!isEditable}
            ownPlaceholder="Напишите своё направление" onChange={(directions) => patchContent({ directions })} />
        </Field>
      ) : null}

      <Field label="Где проходят занятия" required
        hint={data.productType === "REGULAR_ACTIVITY" ? "Можно выбрать оба варианта, тогда у каждой группы будет свой." : "Можно выбрать оба варианта."}>
        <ChipsRow layout="wrap" aria-label="Где проходят занятия" items={[
          { id: "OFFLINE", label: "Офлайн", active: offline, disabled: !isEditable, onClick: () => toggleFormat("OFFLINE") },
          { id: "ONLINE", label: "Онлайн", active: online, disabled: !isEditable, onClick: () => toggleFormat("ONLINE") },
        ]} />
      </Field>
    </div>
  );
}
