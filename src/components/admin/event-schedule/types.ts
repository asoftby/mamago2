/**
 * Event Schedule Types
 * UI model for admin event schedule module
 */

import type { SessionTicketOverride } from "@/lib/event/sessionTicketUrl";

export type RecurrenceUnit = "day" | "week" | "month" | "year";

export interface EventScheduleItem {
  id: string;
  isMultiDay: boolean;
  date: string | null;
  dateEnd?: string | null; // End date for multi-day events
  allDay: boolean;
  startTime: string;
  endTime: string;
  recurringEnabled: boolean;
  recurrenceInterval: number;
  recurrenceUnit: RecurrenceUnit;
  recurrenceUntil: string | null;
  /** Что показывают на сеансе (необязательно, до 120 символов) */
  title?: string | null;
  buyUrl?: string | null;
  buyUrlOverrides?: SessionTicketOverride[];
  isCollapsed?: boolean;
}

export type ScheduleGroupUpdates = Partial<Pick<EventScheduleItem,
  "date" | "dateEnd" | "isMultiDay" | "allDay" | "recurringEnabled" |
  "recurrenceInterval" | "recurrenceUnit" | "recurrenceUntil"
>>;

export type ScheduleSessionUpdates = Partial<Pick<EventScheduleItem, "startTime" | "endTime" | "title" | "buyUrl" | "buyUrlOverrides">>;

export interface EventScheduleCardProps {
  items: EventScheduleItem[];
  onChange: (updates: ScheduleGroupUpdates) => void;
  onSessionChange: (id: string, updates: ScheduleSessionUpdates) => void;
  onSessionRemove: (id: string) => void;
  onAddSession: () => void;
  canAddSession: boolean;
  onRemove: () => void;
  canRemove: boolean;
  disabled?: boolean;
  durationMinutes?: number;
}

export interface EventScheduleListProps {
  items: EventScheduleItem[];
  onChange: (items: EventScheduleItem[]) => void;
  disabled?: boolean;
  durationMinutes?: number;
}
