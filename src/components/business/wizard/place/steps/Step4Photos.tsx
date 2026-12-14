"use client";

import { useCallback, useMemo } from "react";
import { PlaceLogoUploadTemp } from "@/components/business/place/PlaceLogoUploadTemp";
import { PlaceGalleryUploadTemp, type GalleryItem } from "@/components/business/place/PlaceGalleryUploadTemp";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidVideoUrl } from "@/components/business/wizard/offer/mappers";
import type { PlaceFormData, PlaceImage } from "../types";
import type { BeginPlaceMediaOperation } from "../placeWizardOperationGate";
import { PlacePhotosInstagramField } from "./placePhotosInstagramField";

interface Step4PhotosProps {
  data: PlaceFormData;
  wizardSessionId?: string;
  onChange: (updates: Partial<PlaceFormData> | ((prev: PlaceFormData) => Partial<PlaceFormData>)) => void;
  isEditable?: boolean;
  mediaBusy?: boolean;
  beginMediaOperation?: BeginPlaceMediaOperation;
}

export function Step4Photos({ 
  data, 
  wizardSessionId,
  onChange, 
  isEditable = true,
  mediaBusy = false,
  beginMediaOperation,
}: Step4PhotosProps) {
  const logoImage = data.images.find((img) => img.kind === "LOGO");
  const hasLogo = !!(logoImage?.url || data.logoUrl);
  const isMediaEditable = isEditable && !mediaBusy;

  // Convert PlaceImage[] to GalleryItem[]
  const initialGalleryItems: GalleryItem[] = useMemo(() =>
    data.images
      .filter((img) => img.kind === "GALLERY")
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((img) => ({
      id: img.id,
      url: img.url,
      width: img.width ?? undefined,
      height: img.height ?? undefined,
      blurhash: img.blurhash || undefined,
      status: "done" as const,
      // A wizard may mix persisted PlaceImages with new TempMedia even in edit mode.
      source: (!data.id || data.tempGalleryMediaIds?.includes(img.id))
        ? "temp" as const : "place" as const,
    })), [data.images, data.id, data.tempGalleryMediaIds]
  );

  const handleLogoUploadComplete = useCallback((mediaId: string, url: string) => {
    console.log("[Step4Photos] Logo upload complete:", { mediaId, url });
    const newLogo: PlaceImage = {
      id: mediaId,
      url,
      width: null,
      height: null,
      blurhash: null,
      kind: "LOGO",
      sortOrder: 0,
    };
    onChange(prev => ({
      logoImageId: mediaId,
      logoUrl: url,
      tempLogoMediaId: mediaId,
      images: [...prev.images.filter(img => img.kind !== "LOGO"), newLogo],
    }));
  }, [onChange]);

  const handleLogoRemove = useCallback(() => {
    onChange(prev => ({
      logoImageId: null,
      logoUrl: null,
      tempLogoMediaId: null,
      images: prev.images.filter((img) => img.kind !== "LOGO"),
    }));
  }, [onChange]);

  const handleReelsUrlChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      onChange({ reelsUrl: event.target.value || null });
    },
    [onChange],
  );

  const reelsUrl = data.reelsUrl || "";
  const reelsUrlError = reelsUrl && !isValidVideoUrl(reelsUrl) ? "Некорректная ссылка на видео" : null;

  const handleGalleryImagesChange = useCallback((galleryItems: GalleryItem[]) => {
    console.log("[Step4Photos] Gallery changed:", galleryItems.length, "images");
    
    // Update images array in form data
    const newImages = galleryItems.map((item, index) => ({
      id: item.id,
      url: item.url,
      width: item.width ?? null,
      height: item.height ?? null,
      blurhash: item.blurhash || null,
      kind: "GALLERY",
      sortOrder: index,
    }));
    
    onChange(prev => ({
      images: [
        ...prev.images.filter(img => img.kind !== "GALLERY"),
        ...newImages,
      ],
      tempGalleryMediaIds: galleryItems
        .filter((item) => item.source !== "place")
        .map((item) => item.id),
    }));
  }, [onChange]);

  return (
    <div className="space-y-8">
      {data.status === "PUBLISHED" && isMediaEditable ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          Изменения фотографий вступят в силу после сохранения и, если требуется, модерации.
        </p>
      ) : null}
      {/* Logo */}
      <div>
        <h3 className="font-medium mb-2">Логотип *</h3>
        <p className="text-sm text-muted-foreground mb-3">
          Добавьте логотип места. Главное фото выбирается первым в блоке «Фото места» ниже.
        </p>

        <PlacePhotosInstagramField
          data={data}
          onChange={onChange}
          wizardSessionId={wizardSessionId}
          hasLogo={hasLogo}
          onImportComplete={handleLogoUploadComplete}
          isEditable={isMediaEditable}
          beginMediaOperation={beginMediaOperation}
        />

        <PlaceLogoUploadTemp
          wizardSessionId={wizardSessionId || ""}
          currentLogoUrl={logoImage?.url || data.logoUrl || undefined}
          currentLogoMediaId={logoImage?.id || data.logoImageId}
          placeId={data.id}
          published={data.status === "PUBLISHED"}
          onUploadComplete={handleLogoUploadComplete}
          onRemove={handleLogoRemove}
          isExistingPlaceImage={Boolean(data.id && logoImage?.id && !data.tempLogoMediaId)}
          disabled={!isMediaEditable}
          beginMediaOperation={beginMediaOperation}
        />
      </div>

      {/* Gallery */}
      <div>
        <h3 className="font-medium mb-2">Фото места</h3>
        <p className="text-sm text-muted-foreground mb-4">
          Первое фото используется как главное на странице места. Измените порядок фотографий, чтобы сменить главное.
        </p>
        <PlaceGalleryUploadTemp
          wizardSessionId={wizardSessionId || ""}
          placeId={data.id}
          initialImages={initialGalleryItems}
          onImagesChange={handleGalleryImagesChange}
          published={data.status === "PUBLISHED"}
          disabled={!isMediaEditable}
          beginMediaOperation={beginMediaOperation}
        />
      </div>

      {/* Reels */}
      <div className="space-y-2">
        <Label htmlFor="reelsUrl">Reels (необязательно)</Label>
        <Input
          id="reelsUrl"
          placeholder="Ссылка на Instagram Reels, YouTube или Shorts"
          value={reelsUrl}
          onChange={handleReelsUrlChange}
          disabled={!isMediaEditable}
          className={reelsUrlError ? "border-red-500" : ""}
        />
        {reelsUrlError ? <p className="text-xs text-red-500">{reelsUrlError}</p> : null}
        <p className="text-sm text-muted-foreground">
          Покажем как первый маленький блок медиа-сетки на странице места
        </p>
      </div>
    </div>
  );
}
