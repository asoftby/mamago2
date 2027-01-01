"use client";

import { ChevronDown, Plus, Trash2 } from "@/components/icons/solar";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AGE_OPTIONS } from "@/lib/config/ages";
import { BYN_SYMBOL } from "@/lib/formatters/format-price";
import { formatClassAges, formatClassDays, tariffPriceNumber } from "@/lib/offers/classDisplay";
import { parseSeats, type ClassSessionGroup } from "@/lib/offers/offerClassSchedule";
import { copyClassGroup, groupName, groupProfile, patchGroupProfile, removeClassGroup, withClassGroups } from "../../classOfferForm";
import { GroupPeriodField, GroupScheduleFields } from "../../steps/StepClassSchedule";
import { ClassTariffsEditor } from "../ClassTariffsEditor";
import { BlockTitle, Disclosure, Field, MultiChoice, SingleChoice, Stepper, type ClassGroupBlockProps } from "./fields";

const AGES = AGE_OPTIONS.map((option) => ({ slug: option.key, label: option.label }));
const MAX_GROUPS = 30;

/** Строка свёрнутой группы: «5–7 лет · Пн, Ср 17:00 · 30». Незаполненное просто не показываем. */
export function groupSummary(ages: readonly string[], group: ClassSessionGroup): string {
  const prices = (group.tariffs ?? []).map((tariff) => tariffPriceNumber(tariff.price)).filter((price) => price !== null);
  const price = prices.length === 0 ? "" : Math.min(...prices) === 0 ? "бесплатно"
    : `${prices.length > 1 ? "от " : ""}${String(Math.min(...prices)).replace(".", ",")} ${BYN_SYMBOL}`;
  return [
    formatClassAges(ages),
    group.days.length > 0 ? `${formatClassDays(group.days)} ${group.time}` : "",
    price,
  ].filter(Boolean).join(" · ") || "Не заполнена";
}

/** Всё о группе — в одной карточке. У разового занятия групп нет: только возраст. */
export function ClassGroupsBlock(props: ClassGroupBlockProps) {
  const { data, onChange, isEditable, activeGroupId, onActiveGroupChange } = props;
  const content = data.classContent;

  if (data.productType !== "REGULAR_ACTIVITY") {
    return (
      <section className="space-y-4">
        <BlockTitle title="Для кого занятие" />
        <Field label="Возраст" required>
          <MultiChoice label="Возраст" options={AGES} values={content.ageGroups} disabled={!isEditable}
            onChange={(ageGroups) => onChange({ classContent: { ...content, ageGroups } })} />
        </Field>
      </section>
    );
  }

  const groups = data.schedule.classSchedule.groups;
  const addGroup = (sourceId: string | null) => {
    const { id, patch } = copyClassGroup(data, sourceId);
    onChange(patch);
    onActiveGroupChange(id);
  };

  return (
    <div className="space-y-3">
      {groups.map((group, index) => {
        const open = group.id === activeGroupId;
        const profile = groupProfile(content, group.id);
        const name = groupName(group, index);
        const patchGroup = (patch: Partial<ClassSessionGroup>) =>
          onChange(withClassGroups(data, groups.map((item) => (item.id === group.id ? { ...item, ...patch } : item))));
        return (
          <section key={group.id} aria-label={name} className="rounded-2xl border border-border/70">
            <button type="button" aria-expanded={open} onClick={() => onActiveGroupChange(open ? "" : group.id)}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl p-4 text-left">
              <span className="min-w-0">
                <span className="t-card block">{name}</span>
                <span className="block text-sm text-muted-foreground">
                  {renderCurrencyText(groupSummary(profile.ageGroups, group), { iconSize: "mono" })}
                </span>
              </span>
              <ChevronDown aria-hidden="true" className={open ? "size-4 shrink-0 rotate-180" : "size-4 shrink-0"} />
            </button>
            {open ? (
              <div className="space-y-5 px-4 pb-4">
                {content.format === "HYBRID" ? (
                  <Field label="Как занимается группа" required>
                    <SingleChoice label="Как занимается группа" disabled={!isEditable} value={profile.format}
                      options={[{ value: "OFFLINE", label: "Офлайн" }, { value: "ONLINE", label: "Онлайн" }]}
                      onChange={(format) => onChange({ classContent: patchGroupProfile(content, group.id, { format }) })} />
                  </Field>
                ) : null}
                <Field label="Возраст" required>
                  <MultiChoice label="Возраст" options={AGES} values={profile.ageGroups} disabled={!isEditable}
                    onChange={(ageGroups) => onChange({ classContent: patchGroupProfile(content, group.id, { ageGroups }) })} />
                </Field>
                <GroupScheduleFields data={data} group={group} onPatch={patchGroup} isEditable={isEditable} />
                <ClassTariffsEditor tariffs={group.tariffs ?? []} isEditable={isEditable}
                  onChange={(tariffs) => patchGroup({ tariffs })} />
                <Field label="Мест в группе">
                  <Stepper label="Мест в группе" min={1} max={1000} value={parseSeats(group.seats) ?? 1} disabled={!isEditable}
                    onChange={(seats) => patchGroup({ seats: String(seats) })} />
                </Field>
                <Disclosure title="Ещё: название и даты курса">
                  <Field label="Название группы">
                    <Input aria-label="Название группы" maxLength={120} placeholder="Например: младшая" value={group.title ?? ""}
                      disabled={!isEditable} onChange={(event) => patchGroup({ title: event.target.value })} />
                  </Field>
                  <GroupPeriodField data={data} group={group} onPatch={patchGroup} isEditable={isEditable} />
                </Disclosure>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={!isEditable || groups.length >= MAX_GROUPS}
                    onClick={() => addGroup(group.id)}>
                    Копировать группу
                  </Button>
                  {groups.length > 1 ? (
                    <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={!isEditable}
                      onClick={() => {
                        onChange(removeClassGroup(data, group.id));
                        onActiveGroupChange("");
                      }}>
                      <Trash2 className="mr-1 h-4 w-4" /> Удалить группу
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        );
      })}
      <Button type="button" variant="outline" className="w-full rounded-xl border-dashed"
        disabled={!isEditable || groups.length >= MAX_GROUPS} onClick={() => addGroup(null)}>
        <Plus className="mr-2 h-4 w-4" /> Добавить группу
      </Button>
    </div>
  );
}
