"use client";

import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { SETTINGS_DANGER, SETTINGS_HINT, SETTINGS_SECONDARY } from "@/components/settings/settingsUi";
import { DeleteAccountModal } from "@/components/account/DeleteAccountModal";
import { Switch } from "@/components/ui/switch";

type PrivacyPrefs = {
  personalization: boolean;
  analytics: boolean;
};

const PRIVACY_PREFS_STORAGE_KEY = "mamago.settings.privacy.prefs.v1";

function ToggleRow(props: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span className="min-w-0">
        <span className="block text-[17px] font-semibold text-[#141210]">{props.label}</span>
        <span className={`mt-0.5 block ${SETTINGS_HINT}`}>{props.description}</span>
      </span>
      <Switch className="mt-0.5" checked={props.checked} disabled={props.disabled} onCheckedChange={props.onCheckedChange} />
    </label>
  );
}

export function PrivacySettingsClient() {
  const [prefs, setPrefs] = useState<PrivacyPrefs>(() => {
    if (typeof window === "undefined") {
      return {
        personalization: true,
        analytics: true,
      };
    }

    try {
      const rawPrefs = window.localStorage.getItem(PRIVACY_PREFS_STORAGE_KEY);
      if (!rawPrefs) {
        return {
          personalization: true,
          analytics: true,
        };
      }
      return JSON.parse(rawPrefs) as PrivacyPrefs;
    } catch {
      return {
        personalization: true,
        analytics: true,
      };
    }
  });
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [publicSavesEnabled, setPublicSavesEnabled] = useState(false);
  const [publicSavesLoading, setPublicSavesLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void fetch("/api/me/public-save-avatar-consent", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("consent_unavailable");
        const state: { enabled: boolean } = await res.json();
        if (active) setPublicSavesEnabled(state.enabled);
      })
      .catch(() => {
        if (active) toast.error("Не удалось загрузить настройку публичных сохранений");
      })
      .finally(() => { if (active) setPublicSavesLoading(false); });
    return () => { active = false; };
  }, []);

  const changePublicSaves = async (enabled: boolean) => {
    setPublicSavesLoading(true);
    try {
      const res = await fetch("/api/me/public-save-avatar-consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error("consent_save_failed");
      setPublicSavesEnabled(enabled);
      toast.success(enabled ? "Показ аватарки разрешён" : "Показ аватарки отключён");
    } catch {
      toast.error("Не получилось изменить настройку");
    } finally {
      setPublicSavesLoading(false);
    }
  };

  useEffect(() => {
    window.localStorage.setItem(PRIVACY_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  }, [prefs]);

  const handleRequestData = () => {
    window.open("/api/me/export", "_blank", "noopener,noreferrer");
    toast.success("Файл с данными откроется в новой вкладке");
  };

  return (
    <div className="space-y-8">
      <div className="-mt-3">
        <ToggleRow
          label="Персонализация"
          description={prefs.personalization ? "Рекомендации с учётом ваших интересов" : "Вы видите общие рекомендации"}
          checked={prefs.personalization}
          onCheckedChange={(checked) => setPrefs((prev) => ({ ...prev, personalization: checked }))}
        />
        <ToggleRow
          label="Аналитика"
          description="Помогает улучшать сервис и рекомендации"
          checked={prefs.analytics}
          onCheckedChange={(checked) => setPrefs((prev) => ({ ...prev, analytics: checked }))}
        />
        <ToggleRow
          label="Показывать мою аватарку"
          description="Может появиться среди пяти последних сохранивших событие, предложение или место, когда сохранений не меньше трёх. Имя и профиль не показываются. Согласие можно отозвать."
          checked={publicSavesEnabled}
          disabled={publicSavesLoading}
          onCheckedChange={(checked) => { void changePublicSaves(checked); }}
        />
      </div>

      <div className="space-y-2">
        <button type="button" className={SETTINGS_SECONDARY} onClick={handleRequestData}>Скачать мои данные</button>
        <button type="button" className={SETTINGS_DANGER} onClick={() => setIsDeleteOpen(true)}>Удалить аккаунт</button>
      </div>

      <DeleteAccountModal open={isDeleteOpen} onOpenChange={setIsDeleteOpen} />
    </div>
  );
}
