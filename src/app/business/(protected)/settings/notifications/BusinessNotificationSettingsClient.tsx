"use client";

import { useState } from "react";
import { NotificationChannel, type NotificationType } from "@prisma/client";
import { BusinessTelegramStatusRow } from "@/components/business/notifications/BusinessTelegramStatusRow";
import { ChannelChips } from "@/components/settings/ChannelChips";
import { ChevronRightIcon } from "@/components/icons/solar";
import type { NotificationSettingsSurfaceData } from "@/lib/notifications/settingsDomain";
import { toast } from "@/lib/toast";

const CHANNELS = [
  { key: NotificationChannel.IN_APP, title: "Сайт" },
  { key: NotificationChannel.EMAIL, title: "Email" },
  { key: NotificationChannel.TELEGRAM, title: "Telegram" },
];

export function BusinessNotificationSettingsClient({ initialData }: { initialData: NotificationSettingsSurfaceData }) {
  const [groups, setGroups] = useState(initialData.groups);
  const [telegramConnected, setTelegramConnected] = useState(initialData.telegramConnected);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  // Меняем только один переключатель: соседние сохранения не должны откатываться вместе с ним.
  const apply = (type: NotificationType, channel: NotificationChannel, enabled: boolean) =>
    setGroups((current) => current.map((group) => ({
      ...group,
      rows: group.rows.map((row) => row.notificationType === type
        ? { ...row, channels: { ...row.channels, [channel]: enabled } }
        : row),
    })));

  const toggle = async (notificationType: NotificationType, channel: NotificationChannel, enabled: boolean) => {
    const key = `${notificationType}:${channel}`;
    apply(notificationType, channel, enabled);
    setPending((current) => new Set(current).add(key));
    try {
      const res = await fetch("/api/notifications/settings?surface=business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ notificationType, channel, enabled }),
      });
      if (!res.ok) throw new Error("save_failed");
    } catch {
      apply(notificationType, channel, !enabled);
      toast.error("Не удалось сохранить");
    } finally {
      setPending((current) => { const next = new Set(current); next.delete(key); return next; });
    }
  };

  // Пока Telegram не подключён, его чипы только мешают: подключение — строкой выше.
  const channels = CHANNELS.filter((channel) => channel.key !== NotificationChannel.TELEGRAM || telegramConnected);

  return (
    <div className="flex flex-col gap-4">
      <BusinessTelegramStatusRow onStatusChange={(status) => setTelegramConnected(status.linked)} />

      <div className="divide-y divide-[#EFE9DF]">
        {groups.map((group) => (
          <details key={group.id} className="group">
            <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-xl py-3 outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-semibold text-[#141210]">{group.title}</span>
                {group.description ? <span className="block text-[14px] leading-5 text-[#8a8179]">{group.description}</span> : null}
              </span>
              <ChevronRightIcon className="h-5 w-5 shrink-0 text-[#6F675F] rotate-90 transition-transform group-open:-rotate-90" />
            </summary>
            <div className="space-y-5 pb-5 pt-1">
              {group.rows.map((row) => (
                <div key={row.notificationType}>
                  <p className="text-[15px] font-medium text-[#141210]">{row.label}</p>
                  <ChannelChips
                    label={row.label}
                    accentClassName="bg-[#0369A1]"
                    channels={channels.map((channel) => ({ ...channel, on: row.channels[channel.key] }))}
                    isDisabled={(channel) => pending.has(`${row.notificationType}:${channel}`)}
                    onToggle={(channel, next) => void toggle(row.notificationType, channel, next)}
                  />
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>

      <p className="text-[13px] text-[#8a8179]">Изменения сохраняются автоматически</p>
    </div>
  );
}
