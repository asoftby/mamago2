"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { InternationalPhoneInput } from "@/components/phone/InternationalPhoneInput";
import { toast } from "@/lib/toast";
import { normalizePhoneToE164 } from "@/lib/phone/e164";
import type { EventFormData } from "../../types";
import { invalidateOrganizerFromBusinessCache, type OrganizerProfileRow } from "../../organizerPrefill";

type Fields = { phone: string; website: string; instagram: string };

const fromRow = (row: OrganizerProfileRow): Fields => ({
  phone: row.phone ?? "",
  website: row.website ?? "",
  instagram: row.instagram ?? "",
});

const same = (a: Fields, b: Fields) =>
  normalizePhoneToE164(a.phone) === normalizePhoneToE164(b.phone) &&
  a.website.trim() === b.website.trim() &&
  a.instagram.trim() === b.instagram.trim();

function instagramUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : `https://instagram.com/${value.replace(/^@/, "")}`;
}

interface Props {
  row: OrganizerProfileRow;
  isEditable: boolean;
  onChange: (updates: Partial<EventFormData>) => void;
  /** Карточка организатора обновлена на сервере. */
  onRowUpdated: (row: OrganizerProfileRow) => void;
}

/**
 * Правка телефона, сайта и Instagram организатора, привязанного к бизнесу
 * партнёра. Перед сохранением спрашиваем, менять карточку для всех событий
 * или только контакты этого события.
 */
export function OwnOrganizerContactsEditor({ row, isEditable, onChange, onRowUpdated }: Props) {
  const [fields, setFields] = useState<Fields>(() => fromRow(row));
  const [baseRowId, setBaseRowId] = useState(row.id);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Другой организатор выбран: начинаем с его данных.
  if (baseRowId !== row.id) {
    setBaseRowId(row.id);
    setFields(fromRow(row));
  }

  const dirty = !same(fields, fromRow(row));

  const updateForAllEvents = async () => {
    setSaving(true);
    try {
      const response = await fetch(`/api/business/organizers/${encodeURIComponent(row.id)}/contacts`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      const json = (await response.json().catch(() => null)) as
        | { organizer?: { phone: string | null; website: string | null; instagram: string | null }; error?: string }
        | null;
      if (!response.ok || !json?.organizer) {
        toast.error(json?.error ?? "Не удалось обновить организатора");
        return;
      }
      invalidateOrganizerFromBusinessCache();
      const next: OrganizerProfileRow = { ...row, ...json.organizer };
      onRowUpdated(next);
      onChange({
        organizerPhone: normalizePhoneToE164(next.phone ?? ""),
        organizerWebsite: next.website ?? "",
        organizerInstagram: next.instagram ?? "",
      });
      setFields(fromRow(next));
      setConfirmOpen(false);
      toast.success("Данные организатора обновлены для всех событий");
    } catch {
      toast.error("Не удалось обновить организатора");
    } finally {
      setSaving(false);
    }
  };

  const keepForThisEventOnly = () => {
    const instagram = instagramUrl(fields.instagram);
    onChange({
      contactSource: "custom",
      contactMode: "override",
      phone: normalizePhoneToE164(fields.phone),
      website: fields.website.trim(),
      socialLinks: [
        { id: `own-instagram-${Date.now()}`, network: "instagram", url: instagram },
      ],
    });
    setFields(fromRow(row));
    setConfirmOpen(false);
    toast.success("Контакты сохранены только для этого события, см. шаг «Контакты»");
  };

  return (
    <div className="space-y-4 rounded-xl border border-border p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Контакты организатора</h3>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Организатор привязан к вашей компании. Изменения можно сохранить в его карточку.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor="own-organizer-phone">Телефон</Label>
          <InternationalPhoneInput
            id="own-organizer-phone"
            value={fields.phone}
            onChange={(phone) => setFields((f) => ({ ...f, phone }))}
            disabled={!isEditable || saving}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="own-organizer-website">Сайт</Label>
          <Input
            id="own-organizer-website"
            type="url"
            value={fields.website}
            onChange={(e) => setFields((f) => ({ ...f, website: e.target.value }))}
            placeholder="https://example.com"
            disabled={!isEditable || saving}
            className="mt-1"
          />
        </div>
      </div>
      <div>
        <Label htmlFor="own-organizer-instagram">Instagram</Label>
        <Input
          id="own-organizer-instagram"
          value={fields.instagram}
          onChange={(e) => setFields((f) => ({ ...f, instagram: e.target.value }))}
          placeholder="@studio или https://instagram.com/studio"
          disabled={!isEditable || saving}
          className="mt-1"
        />
      </div>

      {dirty && isEditable ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="business" type="button" size="sm" onClick={() => setConfirmOpen(true)}>
            Сохранить изменения
          </Button>
          <Button variant="outline" type="button" size="sm" onClick={() => setFields(fromRow(row))}>
            Отменить
          </Button>
        </div>
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={(open) => !saving && setConfirmOpen(open)}>
        <AlertDialogContent mobileSheet={false}>
          <AlertDialogHeader>
            <AlertDialogTitle>Обновить данные организатора для всех событий?</AlertDialogTitle>
            <AlertDialogDescription>
              Новые телефон, сайт и Instagram сохранятся в карточку «{row.name}» и будут
              подставляться в следующие события. Уже опубликованные события сохраняют свои контакты,
              пока вы их не отредактируете.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
            <AlertDialogCancel disabled={saving}>Отмена</AlertDialogCancel>
            <Button variant="outline" type="button" disabled={saving} onClick={keepForThisEventOnly}>
              Только для этого события
            </Button>
            <Button variant="business" type="button" disabled={saving} onClick={() => void updateForAllEvents()}>
              {saving ? "Сохраняем…" : "Да, для всех событий"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
