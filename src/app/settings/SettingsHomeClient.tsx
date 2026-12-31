"use client";

import { BUSINESS_TEAM_HREF } from "@/lib/business/navigation";
import { useMemo, type ComponentProps } from "react";
import { Bell, Building2, Lock, Mail, Shield, Smartphone, User } from "@/components/icons/solar";
import { SettingsLinkRow } from "@/components/settings/SettingsLinkRow";
import { AccountRow } from "@/components/account/AccountRow";
import { BellIcon, ClipboardIcon, UsersIcon, LockIcon, MailIcon, ShieldUserIcon, SmartphoneIcon } from "@/components/icons/solar";
import { maskPhoneForDisplay } from "@/lib/phone/display";
import { buildSettingsHomeHref, buildSettingsSectionHref } from "@/lib/settings/registry";
import { getVisibleSettingsSectionsByGroup } from "@/lib/settings/visibility";
import type { SettingsContext, SettingsSectionId } from "@/lib/settings/types";

function usernameLabel(context: SettingsContext): string {
  const raw =
    context.viewer.displayName?.trim() ||
    context.viewer.email.split("@")[0] ||
    "user";
  return raw.startsWith("@") ? raw : `@${raw}`;
}

function CardSection(props: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <p className="mb-2 px-1 text-xs font-medium uppercase tracking-wider text-neutral-400">
        {props.title}
      </p>
      <div className="overflow-hidden rounded-2xl border border-neutral-100 bg-white shadow-sm divide-y divide-neutral-100">
        {props.children}
      </div>
    </section>
  );
}

const SECTION_ICONS: Record<SettingsSectionId, typeof User> = {
  profile: User,
  company: Building2,
  "user-notifications": Bell,
  "business-notifications": Bell,
  "admin-notifications": Bell,
  email: Mail,
  password: Lock,
  phone: Smartphone,
  privacy: Shield,
};

/** Личные настройки: один список, рядом с почтой и телефоном — их состояние. */
function UserSettings({ context }: { context: SettingsContext }) {
  const { emailVerifiedAt, phoneE164, phoneVerifiedAt } = context.viewer;
  const rows: Partial<Record<SettingsSectionId, Omit<ComponentProps<typeof AccountRow>, "href" | "label">>> = {
    "user-notifications": { Icon: BellIcon },
    email: { Icon: MailIcon, note: emailVerifiedAt ? "подтверждён" : "не подтверждён", done: Boolean(emailVerifiedAt) },
    password: { Icon: LockIcon },
    phone: {
      Icon: SmartphoneIcon,
      note: !phoneE164 ? "не указан" : phoneVerifiedAt ? "подтверждён" : "не подтверждён",
      done: Boolean(phoneE164 && phoneVerifiedAt),
    },
    privacy: { Icon: ShieldUserIcon },
  };

  return (
    <nav aria-label="Разделы настроек" className="-mt-4">
      {getVisibleSettingsSectionsByGroup(context).flatMap((group) => group.sections).map((section) => {
        const row = rows[section.id];
        return row ? (
          <AccountRow key={section.id} href={buildSettingsSectionHref("USER", section.id)} label={section.title} {...row} />
        ) : null;
      })}
    </nav>
  );
}

export function SettingsHomeClient({ context }: { context: SettingsContext }) {
  const maskedPhone = useMemo(
    () =>
      context.viewer.phoneE164
        ? maskPhoneForDisplay(context.viewer.phoneE164)
        : "Не указан",
    [context.viewer.phoneE164]
  );

  const visibleGroups = useMemo(
    () => getVisibleSettingsSectionsByGroup(context),
    [context]
  );

  const descriptions: Partial<Record<SettingsSectionId, string>> = {
    profile: usernameLabel(context),
    company: context.businessContext?.name ?? "Компания",
    "user-notifications": "Настройте уведомления, которые хотите получать",
    "business-notifications": "Статусы модерации и каналы бизнеса",
    "admin-notifications": "Напоминания, рекомендации и важные сообщения",
    email: context.viewer.email,
    password: "Сменить пароль",
    phone: maskedPhone,
    privacy: "Управляйте данными и удалением аккаунта",
  };

  if (context.surfaceScope === "USER") return <UserSettings context={context} />;

  // Кабинет бизнеса: тот же простой список строк, что и в личном профиле.
  if (context.surfaceScope === "BUSINESS") {
    return (
      <nav aria-label="Разделы настроек">
        <AccountRow href={buildSettingsSectionHref("BUSINESS", "company")} label="Реквизиты" Icon={ClipboardIcon} />
        <AccountRow href={BUSINESS_TEAM_HREF} label="Моя команда" Icon={UsersIcon} />
        <AccountRow href={buildSettingsSectionHref("BUSINESS", "business-notifications")} label="Уведомления" Icon={BellIcon} />
        <AccountRow href={`${buildSettingsHomeHref("BUSINESS")}/account`} label="Аккаунт и безопасность" Icon={ShieldUserIcon} />
      </nav>
    );
  }

  return (
    <div className="space-y-6">
      {visibleGroups.map((group) => (
        <CardSection key={group.group} title={group.title}>
          {group.sections.map((section) => {
            const icon = SECTION_ICONS[section.id];

            return (
              <SettingsLinkRow
                key={section.id}
                href={buildSettingsSectionHref(context.surfaceScope, section.id)}
                icon={icon}
                label={section.id === "profile" && context.surfaceScope === "USER" ? "Профиль" : section.title}
                description={descriptions[section.id] ?? section.description ?? ""}
                badge={
                  section.id === "email" && !context.viewer.emailVerifiedAt
                    ? "не подтверждён"
                    : undefined
                }
                iconTone="neutral"
              />
            );
          })}
        </CardSection>
      ))}
    </div>
  );
}
