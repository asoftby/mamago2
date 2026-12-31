"use client";

import { useEffect, useState } from "react";
import { MapPin } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { PlaceSearchAutocomplete } from "@/components/business/wizard/event/steps/location/PlaceSearchAutocomplete";
import { QuickPlaceCreate } from "@/components/business/wizard/event/steps/location/QuickPlaceCreate";
import { CLASS_ONLINE_PLATFORMS } from "@/lib/offers/classCatalog";
import { toast } from "@/lib/toast";
import { Field, SingleChoice, type ClassBlockProps } from "./fields";

/** Место занятий (можно создать прямо здесь) и платформа для онлайн-занятий. */
export function ClassPlaceBlock({ data, onChange, isEditable }: ClassBlockProps) {
  const [picking, setPicking] = useState(false);
  const [newPlaceName, setNewPlaceName] = useState<string | null>(null);
  const content = data.classContent;
  const onlineOnly = content.format === "ONLINE";
  const selectPlace = (id: string, title: string) => {
    onChange({ placeId: id, placeTitle: title, contactSource: "place" });
    setPicking(false);
    setNewPlaceName(null);
  };

  const removePlace = () => {
    onChange({ placeId: null, placeTitle: "", ...(data.contactSource === "place" ? { contactSource: "manual" as const } : {}) });
    setPicking(false);
    setNewPlaceName(null);
  };

  // Место по умолчанию приходит только с ID.
  const needsTitle = Boolean(data.placeId) && !data.placeTitle;
  useEffect(() => {
    if (!needsTitle) return;
    let cancelled = false;
    fetch(`/api/business/places/${data.placeId}/contact-summary`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((place: { title?: string } | null) => {
        if (!cancelled && place?.title) onChange({ placeTitle: place.title });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [needsTitle, data.placeId, onChange]);

  return (
    <div className="space-y-6">
      <Field label={onlineOnly ? "Место организатора" : "Место занятий"} required={!onlineOnly}
        hint={onlineOnly
          ? "Необязательно. Без места занятие видно в каталоге каждого города с пометкой «Онлайн», после местных занятий."
          : "Адрес и контакты берутся из карточки места. Нет нужного места? Добавьте его прямо отсюда."}>
        {data.placeId && !picking ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/70 px-4 py-3">
            <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 text-sm font-medium">{data.placeTitle || "Место выбрано"}</span>
            <Button type="button" size="sm" variant="outline" disabled={!isEditable} onClick={() => setPicking(true)}>
              Другое место
            </Button>
            {onlineOnly ? (
              <Button type="button" size="sm" variant="ghost" disabled={!isEditable} onClick={removePlace}>
                Без места
              </Button>
            ) : null}
          </div>
        ) : (
          <PlaceSearchAutocomplete
            selectedPlaceId={data.placeId}
            ownPlacesOnly
            disabled={!isEditable}
            placeholder="Название вашего места"
            onCreatePlace={setNewPlaceName}
            onPlaceSelect={(place) => selectPlace(place.id, place.title)}
          />
        )}
        {newPlaceName !== null ? (
          <QuickPlaceCreate
            initialName={newPlaceName}
            placeCreateSource="offer_wizard"
            onCancel={() => setNewPlaceName(null)}
            onPlaceCreated={(place) => {
              if (place.id) selectPlace(place.id, place.title);
              else toast.error("Место не было создано");
            }}
          />
        ) : null}
      </Field>

      {content.format !== "OFFLINE" ? (
        <Field label="Платформа для онлайн-занятий" required hint="Ссылку на занятие родитель получит после подтверждения заявки.">
          <SingleChoice label="Платформа для онлайн-занятий" disabled={!isEditable}
            options={CLASS_ONLINE_PLATFORMS.map((platform) => ({ value: platform, label: platform }))}
            value={CLASS_ONLINE_PLATFORMS.find((platform) => platform === content.onlinePlatform) ?? null}
            onChange={(onlinePlatform) => onChange({ classContent: { ...content, onlinePlatform } })} />
        </Field>
      ) : null}
    </div>
  );
}
