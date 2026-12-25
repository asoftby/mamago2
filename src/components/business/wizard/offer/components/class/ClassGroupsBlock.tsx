"use client";

import { Input } from "@/components/ui/input";
import { AGE_OPTIONS } from "@/lib/config/ages";
import { parseSeats } from "@/lib/offers/offerClassSchedule";
import { groupProfile, patchGroupProfile, withClassGroups } from "../../classOfferForm";
import { BlockTitle, Field, GroupBox, MultiChoice, SingleChoice, Stepper, type ClassGroupBlockProps } from "./fields";

const AGES = AGE_OPTIONS.map((option) => ({ slug: option.key, label: option.label }));

/** Настройки группы: название, формат, возраст и места. У разового занятия — только возраст. */
export function ClassGroupsBlock(props: ClassGroupBlockProps) {
  const { data, onChange, isEditable, activeGroupId } = props;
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
  const group = groups.find((item) => item.id === activeGroupId);
  const profile = group ? groupProfile(content, group.id) : null;
  const patchGroup = (patch: Partial<NonNullable<typeof group>>) =>
    onChange(withClassGroups(data, groups.map((item) => (item.id === group?.id ? { ...item, ...patch } : item))));

  return (
    <GroupBox {...props} title="Настройки группы" text="Всё внутри этой рамки относится только к открытой группе.">
      {group && profile ? (
        <>
          <Field label="Название группы">
            <Input aria-label="Название группы" maxLength={120} placeholder="Например: младшая" value={group.title ?? ""}
              disabled={!isEditable} onChange={(event) => patchGroup({ title: event.target.value })} />
          </Field>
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
          <Field label="Мест в группе">
            <Stepper label="Мест в группе" min={1} max={1000} value={parseSeats(group.seats) ?? 1} disabled={!isEditable}
              onChange={(seats) => patchGroup({ seats: String(seats) })} />
          </Field>
        </>
      ) : null}
    </GroupBox>
  );
}
