"use client";

import { useEffect, useRef } from "react";
import { Plus } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { EventScheduleCard } from "./EventScheduleCard";
import { randomId } from "@/lib/utils/randomId";
import type { EventScheduleItem, EventScheduleListProps, ScheduleSessionUpdates } from "./types";
import { groupScheduleItems, nextSessionTimes, updateScheduleGroup } from "./scheduleGroups";

function addMinutesToTime(time: string, durationMinutes?: number): string {
  if (!durationMinutes || durationMinutes < 1) return "18:00";
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return "18:00";
  const total = (Number(match[1]) * 60 + Number(match[2]) + durationMinutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function createNewScheduleItem(durationMinutes?: number): EventScheduleItem {
  return {
    id: `schedule-${randomId()}`,
    isMultiDay: false,
    date: null,
    allDay: false,
    startTime: "10:00",
    endTime: addMinutesToTime("10:00", durationMinutes),
    recurringEnabled: false,
    recurrenceInterval: 1,
    recurrenceUnit: "week",
    recurrenceUntil: null,
    isCollapsed: false,
  };
}

export function EventScheduleList({
  items,
  onChange,
  disabled = false,
  durationMinutes,
}: EventScheduleListProps) {
  const lastDurationInput = useRef<number | null | undefined>(null);

  useEffect(() => {
    if (disabled || lastDurationInput.current === durationMinutes) return;
    // The global duration is applied on mount/change. Adding or editing one
    // session already calculates its own end; do not overwrite its siblings.
    lastDurationInput.current = durationMinutes;
    if (!durationMinutes || durationMinutes < 1) return;

    let changed = false;
    const nextItems = items.map((item) => {
      if (item.allDay) return item;
      const endTime = addMinutesToTime(item.startTime, durationMinutes);
      if (endTime === item.endTime) return item;
      changed = true;
      return { ...item, endTime };
    });

    if (changed) onChange(nextItems);
  }, [disabled, durationMinutes, items, onChange]);

  const handleSessionChange = (id: string, updates: ScheduleSessionUpdates) => {
    onChange(items.map((item) => item.id === id ? { ...item, ...updates } : item));
  };

  const handleSessionRemove = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const handleGroupRemove = (group: EventScheduleItem[]) => {
    const ids = new Set(group.map((item) => item.id));
    onChange(items.filter((item) => !ids.has(item.id)));
  };

  const handleAddSession = (group: EventScheduleItem[]) => {
    const times = nextSessionTimes(items, group, durationMinutes);
    if (!times) return;
    const first = group[0];
    const newItem: EventScheduleItem = {
      ...first,
      ...times,
      id: `schedule-${randomId()}`,
      title: null,
      buyUrl: undefined,
      buyUrlOverrides: undefined,
      isCollapsed: false,
    };
    const lastId = group[group.length - 1].id;
    const lastIndex = items.findIndex((item) => item.id === lastId);
    onChange([...items.slice(0, lastIndex + 1), newItem, ...items.slice(lastIndex + 1)]);
  };

  const handleAddItem = () => {
    onChange([...items, createNewScheduleItem(durationMinutes)]);
  };

  // Build once per render rather than scanning the entire schedule per card.
  const occupiedByDate = new Map<string, Set<string>>();
  for (const item of items) {
    if (!item.date || item.allDay || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(item.startTime)) continue;
    const occupied = occupiedByDate.get(item.date) ?? new Set<string>();
    occupied.add(item.startTime);
    occupiedByDate.set(item.date, occupied);
  }

  return (
    <div className="space-y-4">
      {/* Schedule Cards */}
      {groupScheduleItems(items).map((group) => (
        <EventScheduleCard
          key={group[0].id}
          items={group}
          onChange={(updates) => onChange(updateScheduleGroup(items, group, updates, durationMinutes))}
          onSessionChange={handleSessionChange}
          onSessionRemove={handleSessionRemove}
          onAddSession={() => handleAddSession(group)}
          canAddSession={Boolean(group[0].date) && (occupiedByDate.get(group[0].date ?? "")?.size ?? 0) < 1440}
          onRemove={() => handleGroupRemove(group)}
          canRemove={items.length > group.length}
          disabled={disabled}
          durationMinutes={durationMinutes}
        />
      ))}

      {/* Add Button */}
      <Button
        type="button"
        variant="outline"
        onClick={handleAddItem}
        className="w-full border-dashed border-2 h-12 text-gray-600 hover:text-gray-900 hover:border-gray-400"
        disabled={disabled}
      >
        <Plus className="w-4 h-4 mr-2" />
        Добавить дату
      </Button>
    </div>
  );
}
