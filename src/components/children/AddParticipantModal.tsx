"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChipsRow, type ChipItem } from "@/components/ui/chips-row";
import { BodyMuted } from "@/components/ui/typography";
import { ArrowLeft, Camera } from "lucide-react";
import { cn } from "@/lib/utils";
import { notifyFamilyPersonasChanged } from "@/lib/family/familyPersonaEvents";
import { convertHeicFileToJpegIfNeeded } from "@/lib/uploads/heicConversion";
import { uploadMediaFile } from "@/lib/uploads/uploadClient";
import { FAMILY_ROLE_OPTIONS as FAMILY_ROLES } from "@/lib/family/adultPersonaOptions";
export type AddParticipantModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
};

const STEP_ANIMATION =
  "animate-in fade-in slide-in-from-right-2 duration-200 fill-mode-both";

const MAX_PREFERENCE_SIGNALS = 3;

type AdultPersonaSignalChip = {
  id: string;
  slug: string;
  title: string;
  order: number;
};

/** Чипы через ChipsRow masonry (как в ui-lab), без отдельной карточки-обёртки. */
function ParticipantChipField({
  label,
  hint,
  ariaLabel,
  items,
  emptyState,
}: {
  label: string;
  hint?: ReactNode;
  ariaLabel: string;
  items: ChipItem[];
  emptyState?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {hint ? (
        <BodyMuted className="text-xs md:text-xs">{hint}</BodyMuted>
      ) : null}
      {emptyState ? (
        emptyState
      ) : (
        <ChipsRow layout="masonry" aria-label={ariaLabel} items={items} />
      )}
    </div>
  );
}

function HighZIndexDialog({
  children,
  open,
  onOpenChange,
}: {
  children: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <>
      {open ? (
        <div
          className="fixed inset-0 bg-black/50 animate-in fade-in-0 duration-200"
          style={{ zIndex: 9998 }}
          onClick={() => onOpenChange(false)}
          aria-hidden
        />
      ) : null}
      <Dialog open={open} onOpenChange={onOpenChange}>
        {children}
      </Dialog>
    </>
  );
}

/** Профиль взрослого (текущего пользователя). Ребёнок — в FamilyMemberSheet. */
export function AddParticipantModal({ isOpen, onClose, onSaved }: AddParticipantModalProps) {
  return (
    <HighZIndexDialog open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn(
          "flex max-h-[min(92vh,720px)] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden p-0 sm:w-full",
          "max-sm:fixed max-sm:bottom-4 max-sm:left-1/2 max-sm:top-auto max-sm:translate-x-[-50%] max-sm:translate-y-0",
        )}
        style={{ zIndex: 9999 }}
      >
        <DialogTitle className="sr-only">Изменить мой профиль</DialogTitle>
        <ParticipantFlow isOpen={isOpen} onClose={onClose} onSaved={onSaved} />
      </DialogContent>
    </HighZIndexDialog>
  );
}

function ParticipantFlow({ isOpen, onClose, onSaved }: AddParticipantModalProps) {
  const router = useRouter();

  const [adultName, setAdultName] = useState("");
  const [familyRole, setFamilyRole] = useState<(typeof FAMILY_ROLES)[number]["value"] | "">("");
  const [preferenceSignals, setPreferenceSignals] = useState<AdultPersonaSignalChip[]>([]);
  const [formatSignals, setFormatSignals] = useState<AdultPersonaSignalChip[]>([]);
  const [selectedPreferenceIds, setSelectedPreferenceIds] = useState<string[]>([]);
  const [selectedFormatId, setSelectedFormatId] = useState<string | null>(null);
  // Photo is adult-only by product decision: children have no photo.
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetAll = useCallback(() => {
    setAdultName("");
    setFamilyRole("");
    setSelectedPreferenceIds([]);
    setSelectedFormatId(null);
    setAvatarPreview(null);
    setAvatarFile(null);
    setError(null);
    setIsLoading(false);
  }, []);

  const loadMeForAdult = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
      if (!res.ok) return;
      const me = await res.json();
      const trimmed =
        typeof me.displayName === "string" ? me.displayName.trim() : "";
      const fromEmail =
        typeof me.email === "string" ? me.email.split("@")[0] : "";
      setAdultName(trimmed || fromEmail || "");
      setAvatarPreview(typeof me.avatarUrl === "string" && me.avatarUrl ? me.avatarUrl : null);
      setFamilyRole(me.familyRole ?? "");
      const pids = me.preferenceSignalIds;
      setSelectedPreferenceIds(Array.isArray(pids) ? pids : []);
      setSelectedFormatId(
        typeof me.leisureFormatSignalId === "string" ? me.leisureFormatSignalId : null,
      );
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/public/signals/adult-persona", { cache: "no-store" });
        const data = (await res.json()) as {
          preferenceSignals?: AdultPersonaSignalChip[];
          formatSignals?: AdultPersonaSignalChip[];
        };
        if (cancelled) return;
        setPreferenceSignals(data.preferenceSignals ?? []);
        setFormatSignals(data.formatSignals ?? []);
      } catch {
        if (!cancelled) {
          setPreferenceSignals([]);
          setFormatSignals([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      resetAll();
      return;
    }
    void loadMeForAdult();
  }, [isOpen, resetAll, loadMeForAdult]);

  const togglePreferenceSignal = (id: string) => {
    setSelectedPreferenceIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_PREFERENCE_SIGNALS) return prev;
      return [...prev, id];
    });
  };

  const toggleFormatSignal = (id: string) => {
    setSelectedFormatId((cur) => (cur === id ? null : id));
  };

  const familyRoleChipItems = useMemo<ChipItem[]>(
    () =>
      FAMILY_ROLES.map((r) => ({
        id: r.value,
        label: r.label,
        active: familyRole === r.value,
        onClick: () => setFamilyRole((cur) => (cur === r.value ? "" : r.value)),
      })),
    [familyRole],
  );

  const preferenceSignalChipItems = useMemo<ChipItem[]>(
    () =>
      preferenceSignals.map((s) => {
        const active = selectedPreferenceIds.includes(s.id);
        const atLimit = selectedPreferenceIds.length >= MAX_PREFERENCE_SIGNALS;
        return {
          id: s.id,
          label: s.title,
          active,
          disabled: atLimit && !active,
          onClick: () => togglePreferenceSignal(s.id),
        };
      }),
    [preferenceSignals, selectedPreferenceIds],
  );

  const formatSignalChipItems = useMemo<ChipItem[]>(
    () =>
      formatSignals.map((s) => ({
        id: s.id,
        label: s.title,
        active: selectedFormatId === s.id,
        onClick: () => toggleFormatSignal(s.id),
      })),
    [formatSignals, selectedFormatId],
  );

  // Display name keeps the existing User identity rule. Every Family Core
  // signal (role, preferences and leisure format) is optional.
  const canSaveAdult = adultName.trim().length >= 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const saveAdult = async () => {
      if (!canSaveAdult) {
        setError("Укажите имя");
        return;
      }
      setIsLoading(true);
      setError(null);
      try {
        // Same upload path as the former settings profile page (useProfileSave):
        // HEIC → JPEG on the client, then the shared media upload.
        let avatarUrl: string | undefined;
        if (avatarFile) {
          const file = await convertHeicFileToJpegIfNeeded(avatarFile);
          avatarUrl = (await uploadMediaFile(file)).url;
        }
        const res = await fetch("/api/auth/me", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(avatarUrl !== undefined ? { avatarUrl } : {}),
            displayName: adultName.trim(),
            familyRole: familyRole || null,
            preferenceSignalIds: selectedPreferenceIds,
            leisureFormatSignalId: selectedFormatId,
            preferenceSummary: null,
            leisureFormatSummary: null,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const detail =
            data?.details && typeof data.details === "object"
              ? ` ${JSON.stringify(data.details)}`
              : "";
          throw new Error((data?.error || "Не удалось сохранить") + detail);
        }
        onClose();
        onSaved?.();
        notifyFamilyPersonasChanged();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ошибка");
      } finally {
        setIsLoading(false);
      }
    };

    await saveAdult();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
        <form
          id="participant-flow-form"
          onSubmit={handleSubmit}
          className={cn("flex min-h-0 flex-1 flex-col", STEP_ANIMATION)}
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-neutral-100 px-4 py-3">
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-neutral-600 hover:bg-neutral-100"
              aria-label="Назад"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-neutral-900 truncate">
                Изменить мой профиль
              </h2>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <div className="space-y-5 pb-4">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-primary/10"
                    aria-label="Изменить фото"
                  >
                    {avatarPreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={avatarPreview} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-2xl font-semibold text-primary">
                        {(adultName.trim().charAt(0) || "?").toUpperCase()}
                      </span>
                    )}
                    <span className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-neutral-200">
                      <Camera className="h-3.5 w-3.5 text-neutral-700" aria-hidden />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    {avatarPreview ? "Изменить фото" : "Добавить фото"}
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    data-testid="adult-avatar-input"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setAvatarFile(file);
                      setAvatarPreview(URL.createObjectURL(file));
                    }}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="adult-name">Имя</Label>
                  <Input
                    id="adult-name"
                    value={adultName}
                    onChange={(e) => setAdultName(e.target.value)}
                    placeholder="Как к вам обращаться"
                    className="h-11"
                    autoComplete="name"
                  />
                </div>
                <ParticipantChipField
                  label="Роль"
                  ariaLabel="Роль в семье"
                  items={familyRoleChipItems}
                />
                <ParticipantChipField
                  label="Предпочтения"
                  hint="Выберите до 3-х предпочтений"
                  ariaLabel="Предпочтения"
                  items={preferenceSignalChipItems}
                  emptyState={
                    preferenceSignals.length === 0 ? (
                      <BodyMuted className="text-sm">Загружаем варианты…</BodyMuted>
                    ) : undefined
                  }
                />
                <ParticipantChipField
                  label="Формат досуга"
                  ariaLabel="Формат досуга"
                  items={formatSignalChipItems}
                  emptyState={
                    formatSignals.length === 0 ? (
                      <BodyMuted className="text-sm">Загружаем варианты…</BodyMuted>
                    ) : undefined
                  }
                />
              </div>

            {error ? (
              <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {error}
              </div>
            ) : null}
          </div>

          <div className="shrink-0 border-t border-neutral-100 bg-background px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button type="submit" className="h-11 w-full" disabled={isLoading || !canSaveAdult}>
              {isLoading ? "Сохранение..." : "Сохранить"}
            </Button>
          </div>
        </form>
    </div>
  );
}
