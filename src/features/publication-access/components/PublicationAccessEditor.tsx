"use client";

import type { ReactNode } from "react";
import { InternationalPhoneInput } from "@/components/phone/InternationalPhoneInput";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ACCESS_METHOD_CONFIG } from "../config";
import { DEFAULT_ACCESS_METHODS_BY_ENTITY } from "../defaults";
import { PUBLICATION_ACCESS_LABELS } from "../labels";
import { AccessMethodCard } from "./AccessMethodCard";
import { AccessPublicPreview } from "./AccessPublicPreview";
import { TimeSlotEditor, type TimeSlotSuggestions } from "./TimeSlotEditor";
import type {
  PublicationAccess,
  PublicationAccessMethod,
  PublicationEntityType,
} from "../types";

export type PublicationAccessEditorProps = {
  entityType: PublicationEntityType;
  value: PublicationAccess;
  onChange: (value: PublicationAccess) => void;
  allowedMethods?: PublicationAccessMethod[];
  disabled?: boolean;
  showPreview?: boolean;
  /** Default dates/times for the time-slot editor (e.g. from the event schedule). */
  timeSlotSuggestions?: TimeSlotSuggestions;
  /** Event-only occupancy controls rendered within the selected timeslots card. */
  timeSlotSettings?: ReactNode;
  sessionTicketLinksComplete?: boolean;
};

export function PublicationAccessEditor({
  entityType,
  value,
  onChange,
  allowedMethods,
  disabled,
  showPreview = true,
  timeSlotSuggestions,
  timeSlotSettings,
  sessionTicketLinksComplete = false,
}: PublicationAccessEditorProps) {
  const labels = PUBLICATION_ACCESS_LABELS[entityType];
  const methods = allowedMethods ?? DEFAULT_ACCESS_METHODS_BY_ENTITY[entityType];

  const setMethod = (method: PublicationAccessMethod) => {
    // Newly selected event prebooking uses mamaGo; existing phone/link modes
    // are rehydrated explicitly by the event wizard and stay unchanged.
    onChange({
      ...value,
      method,
      ...(entityType === "event" && method === "prebooking" && value.method !== "prebooking"
        ? { prebookingChannel: "internal" as const }
        : {}),
    });
  };

  const update = (patch: Partial<PublicationAccess>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-semibold text-gray-900">{labels.sectionTitle}</h3>
        <p className="mt-1 text-[12px] text-muted-foreground">
          {labels.sectionDescription}
        </p>
      </div>

      <div className="space-y-3">
        {methods.map((method) => {
          const config = ACCESS_METHOD_CONFIG[method];
          const isSelected = value.method === method;
          const isEventDetails = entityType === "event" && method === "details";

          return (
            <AccessMethodCard
              key={method}
              title={isEventDetails ? "Без отдельного действия" : config.title}
              description={
                isEventDetails
                  ? "Пользователю не требуется билет или предварительная запись"
                  : config.description
              }
              icon={config.icon}
              selected={isSelected}
              disabled={disabled}
              onClick={() => setMethod(method)}
            >
              {showPreview ? (
                <AccessPublicPreview
                  title={labels.previewTitle}
                  value={value}
                  entityType={entityType}
                />
              ) : null}

              {config.requiresUrl && config.urlField === "ticketUrl" ? (
                <div className="space-y-2">
                  <Label htmlFor="publication-ticket-url">Ссылка на покупку билета</Label>
                  {entityType === "event" && sessionTicketLinksComplete && <p className="text-xs text-muted-foreground">Общая ссылка необязательна: ссылки на все сеансы указаны в расписании.</p>}
                  <Input
                    id="publication-ticket-url"
                    type="url"
                    value={value.ticketUrl ?? ""}
                    onChange={(event) => update({ ticketUrl: event.target.value })}
                    placeholder="https://..."
                    disabled={disabled}
                  />
                </div>
              ) : null}

              {config.requiresUrl && config.urlField === "externalUrl" ? (
                <div className="space-y-2">
                  <Label htmlFor="publication-external-url">Ссылка</Label>
                  <Input
                    id="publication-external-url"
                    type="url"
                    value={value.externalUrl ?? ""}
                    onChange={(event) => update({ externalUrl: event.target.value })}
                    placeholder="https://..."
                    disabled={disabled}
                  />
                </div>
              ) : null}

              {method === "contact" ? (
                <div className="space-y-2">
                  <Label htmlFor="publication-phone">Телефон</Label>
                  <InternationalPhoneInput
                    id="publication-phone"
                    value={value.phone ?? ""}
                    onChange={(phone) => update({ phone })}
                    placeholder="+375 29 123 45 67"
                    disabled={disabled}
                  />
                </div>
              ) : null}

              {method === "prebooking" ? (
                <div className="space-y-4">
                  {entityType === "event" && (
                    <fieldset className="space-y-2">
                      <legend className="text-sm font-medium text-gray-900">Где принимать предварительную запись</legend>
                      {([
                        ["internal", "В mamaGo — заявка со статусом и подтверждением бизнеса"],
                        ["phone", "По телефону — без отслеживания заявки в mamaGo"],
                        ["link", "На другом сайте — без отслеживания заявки в mamaGo"],
                      ] as const).map(([channel, label]) => (
                        <label key={channel} className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm text-gray-700">
                          <input
                            type="radio"
                            name="event-prebooking-channel"
                            value={channel}
                            checked={(value.prebookingChannel ?? "internal") === channel}
                            onChange={() => update({ prebookingChannel: channel })}
                            disabled={disabled}
                            className="mt-0.5"
                          />
                          {label}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {(entityType !== "event" || value.prebookingChannel === "phone") && <div className="space-y-2">
                    <Label htmlFor="publication-prebooking-phone">
                      Телефон для связи
                    </Label>
                    <InternationalPhoneInput
                      id="publication-prebooking-phone"
                      value={value.phone ?? ""}
                      onChange={(phone) => update({ phone })}
                      placeholder="+375 29 123 45 67"
                      disabled={disabled}
                    />
                  </div>}

                  {(entityType !== "event" || value.prebookingChannel === "link") && <div className="space-y-2">
                    <Label htmlFor="publication-prebooking-url">
                      Ссылка для записи
                    </Label>
                    <Input
                      id="publication-prebooking-url"
                      type="url"
                      value={value.externalUrl ?? ""}
                      onChange={(event) =>
                        update({ externalUrl: event.target.value })
                      }
                      placeholder="https://..."
                      disabled={disabled}
                    />
                  </div>}
                </div>
              ) : null}

              {config.supportsTimeSlots ? (
                <>
                  {method === "timeslots" ? timeSlotSettings : null}
                  <TimeSlotEditor
                    entityType={entityType}
                    value={value.timeSlots ?? []}
                    onChange={(timeSlots) => update({ timeSlots })}
                    suggestions={timeSlotSuggestions}
                    disabled={disabled}
                  />
                </>
              ) : null}

              {method !== "details" ? (
                <div className="space-y-2">
                  <Label htmlFor={`publication-instructions-${method}`}>
                    {labels.instructionsLabel}
                  </Label>
                  <Textarea
                    id={`publication-instructions-${method}`}
                    value={value.instructions ?? ""}
                    onChange={(event) =>
                      update({ instructions: event.target.value })
                    }
                    placeholder="Например: подтверждаем запись в течение дня, отправляем детали в сообщении..."
                    rows={3}
                    disabled={disabled}
                  />
                </div>
              ) : null}
            </AccessMethodCard>
          );
        })}
      </div>
    </div>
  );
}
