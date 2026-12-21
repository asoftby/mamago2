"use client";

import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { classPriceFrom, formatClassAges, formatClassDays } from "@/lib/offers/classDisplay";
import { classSectionLabel, groupProfile, groupName } from "../../classOfferForm";
import type { OfferFormData } from "../../types";
import { TeacherAvatar } from "./ClassTeachersBlock";

const FORMAT_LABELS = { OFFLINE: "Офлайн", ONLINE: "Онлайн", HYBRID: "Офлайн и онлайн" } as const;

/** Черновой вид карточки: родитель увидит те же данные. */
export function ClassPreviewCard({ data }: { data: OfferFormData }) {
  const regular = data.productType === "REGULAR_ACTIVITY";
  const groups = regular ? data.schedule.classSchedule.groups : [];
  const teachers = data.classContent.teachers.filter((teacher) => teacher.name.trim());
  const price = regular
    ? classPriceFrom(groups.flatMap((group) => group.tariffs ?? []))
    : classPriceFrom(data.pricingMode === "single"
      ? [{ title: "", price: data.singlePrice }]
      : data.pricingOptions.map((option) => ({ title: option.title, price: option.price })));
  const tags = [classSectionLabel(data), FORMAT_LABELS[data.classContent.format]].filter(Boolean);
  const ages = regular ? [] : data.classContent.ageGroups;

  return (
    <aside aria-label="Как увидят родители" className="space-y-3">
      <p className="text-sm font-medium text-muted-foreground">Как увидят родители</p>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="aspect-[4/3] bg-muted">
          {data.coverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.coverImage} alt="" className="h-full w-full object-cover" />
          ) : (
            <p className="flex h-full items-center justify-center text-sm text-muted-foreground">Фото обложки</p>
          )}
        </div>
        <div className="space-y-3 p-4">
          <p className="text-xs text-muted-foreground">{tags.join(" · ")}</p>
          <p className="break-words text-base font-semibold">{data.title.trim() || "Название занятия"}</p>
          {data.placeTitle ? <p className="text-sm text-muted-foreground">{data.placeTitle}</p> : null}
          {ages.length > 0 ? <p className="text-sm">{formatClassAges(ages)}</p> : null}
          {groups.length > 0 ? (
            <ul className="space-y-2">
              {groups.map((group, index) => {
                const details = [
                  formatClassAges(groupProfile(data.classContent, group.id).ageGroups),
                  group.days.length ? `${formatClassDays(group.days)}, ${group.time}` : "",
                ].filter(Boolean).join(" · ");
                return (
                  <li key={group.id} className="rounded-xl bg-muted/40 px-3 py-2 text-sm">
                    <span className="font-medium">{groupName(group, index)}</span>
                    {details ? <span className="block text-xs text-muted-foreground">{details}</span> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {teachers.length > 0 ? (
            <div className="flex -space-x-2">
              {teachers.slice(0, 5).map((teacher) => (
                <TeacherAvatar key={teacher.id} name={teacher.name} photoUrl={teacher.photoUrl} className="h-8 w-8 border-2 border-card" />
              ))}
            </div>
          ) : null}
          <p className="text-base font-semibold">{price ? renderCurrencyText(price) : "Цена появится здесь"}</p>
        </div>
      </div>
    </aside>
  );
}
