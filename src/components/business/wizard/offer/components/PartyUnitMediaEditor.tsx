"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MediaUploadField, type MediaUploadItem } from "@/components/media/MediaUploadField";
import { mergePrimaryWithGallery, splitPrimaryFromGallery } from "@/lib/media/publicationMediaOrder";
import { parseVideoUrl } from "@/lib/media/parseVideoUrl";
import {
  HALL_MAX_GALLERY_IMAGES,
  HALL_MAX_VIDEO_URLS,
  PARTY_VIDEO_URL_ERROR,
  getHallMediaInputError,
} from "@/lib/offers/partyOfferMedia";
import { loadBusinessMediaLibraryPage, uploadFilesToPublicMedia } from "../steps/Step3Media";

export type PartyUnitMedia = { coverImage: string | null; galleryImages: string[]; videoUrls: string[] };

/**
 * Photos and video links of one hall (BookingUnit), saved on their own:
 * the first photo is the hall cover. Required for venue offers at submit.
 */
export function PartyUnitMediaEditor({ unitId, unitName, initial, required, onSaved }: {
  unitId: string;
  unitName: string;
  initial: PartyUnitMedia;
  required: boolean;
  onSaved?: (media: PartyUnitMedia) => void;
}) {
  const [cover, setCover] = useState<string | null>(initial.coverImage);
  const [gallery, setGallery] = useState<string[]>(initial.galleryImages);
  const [videos, setVideos] = useState<string[]>(initial.videoUrls.length ? initial.videoUrls : [""]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const mediaValue: MediaUploadItem[] = mergePrimaryWithGallery(cover, gallery).map((url, index) => ({
    id: url, url, alt: null, title: index === 0 ? "Обложка зала" : "Фото зала",
  }));
  const filledVideos = videos.map((value) => value.trim()).filter(Boolean);
  const payload: PartyUnitMedia = { coverImage: cover, galleryImages: gallery, videoUrls: filledVideos };
  const inputError = getHallMediaInputError(payload);

  const save = async () => {
    if (busy) return;
    if (inputError) { setError(inputError); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const res = await fetch(`/api/business/booking-units/${encodeURIComponent(unitId)}/media`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const json = await res.json() as { error?: string; media?: PartyUnitMedia };
      if (!res.ok || !json.media) throw new Error(json.error || "Не удалось сохранить фото зала");
      setDirty(false); setMessage("Фото и видео зала сохранены");
      onSaved?.(json.media);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить фото зала");
    } finally { setBusy(false); }
  };

  return (
    <section className="space-y-3 rounded-xl border p-3" aria-label={`Фото и видео зала ${unitName}`}>
      <h4 className="font-medium">Фото и видео зала «{unitName}»</h4>
      <MediaUploadField
        label="Фото зала"
        description="Первое фото станет обложкой зала. Рекомендуем от 3 фото."
        required={required}
        mode="multiple"
        value={mediaValue}
        onChange={(value) => {
          const items = Array.isArray(value) ? value : value ? [value] : [];
          const { primary, gallery: rest } = splitPrimaryFromGallery(items.map((item) => item.url));
          setCover(primary ?? null); setGallery(rest); setDirty(true); setMessage("");
        }}
        maxFiles={HALL_MAX_GALLERY_IMAGES + 1}
        disabled={busy}
        allowMediaLibrary
        allowUpload
        allowReorder
        firstItemBadge="Обложка"
        onUploadFiles={uploadFilesToPublicMedia}
        loadMediaLibraryPage={loadBusinessMediaLibraryPage}
        mediaLibraryDescription="Выберите фото зала из медиатеки или загрузите новые."
      />
      {required && !cover && <p role="alert" className="text-sm text-destructive">Добавьте обложку зала: без неё предложение не отправить на модерацию</p>}
      <div className="space-y-2">
        <Label>Видео зала (необязательно)</Label>
        {videos.map((value, index) => {
          const invalid = value.trim() !== "" && !parseVideoUrl(value);
          return <div key={index} className="space-y-1">
            <div className="flex gap-2">
              <Input aria-label={`Ссылка на видео ${index + 1}`} value={value} disabled={busy}
                placeholder="Ссылка на YouTube или Instagram Reels"
                aria-invalid={invalid || undefined}
                onChange={(e) => { setVideos((list) => list.map((v, i) => i === index ? e.target.value : v)); setDirty(true); setMessage(""); }} />
              {videos.length > 1 && <Button type="button" variant="ghost" size="sm" disabled={busy}
                onClick={() => { setVideos((list) => list.filter((_, i) => i !== index)); setDirty(true); }}>Удалить</Button>}
            </div>
            {invalid && <p role="alert" className="text-sm text-destructive">{PARTY_VIDEO_URL_ERROR}</p>}
          </div>;
        })}
        {videos.length < HALL_MAX_VIDEO_URLS && <Button type="button" variant="outline" size="sm" disabled={busy}
          onClick={() => setVideos((list) => [...list, ""])}>+ Ссылка на видео</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <Button variant="business" type="button" disabled={busy || !dirty || Boolean(inputError)} onClick={() => void save()}>
        {busy ? "Сохранение…" : "Сохранить фото и видео зала"}
      </Button>
    </section>
  );
}
