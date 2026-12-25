"use client";

import { AccountRow } from "@/components/account/AccountRow";
import { AccountIcon, LockIcon, MailIcon, ShieldUserIcon, SmartphoneIcon } from "@/components/icons/solar";
import { buildSettingsHomeHref } from "@/lib/settings/registry";
import type { SettingsContext } from "@/lib/settings/types";

/** «Аккаунт и безопасность» в кабинете бизнеса: те же строки, что и в личных настройках. */
export function BusinessAccountHub({ context }: { context: SettingsContext }) {
  const base = buildSettingsHomeHref("BUSINESS");
  const { emailVerifiedAt, phoneE164, phoneVerifiedAt } = context.viewer;

  return (
    <nav aria-label="Аккаунт и безопасность">
      <AccountRow href={`${base}/profile`} label="Имя и аватар" Icon={AccountIcon} />
      <AccountRow href={`${base}/email`} label="Email" Icon={MailIcon}
        note={emailVerifiedAt ? "подтверждён" : "не подтверждён"} done={Boolean(emailVerifiedAt)} />
      <AccountRow href={`${base}/password`} label="Пароль" Icon={LockIcon} />
      <AccountRow href={`${base}/phone`} label="Телефон" Icon={SmartphoneIcon}
        note={!phoneE164 ? "не указан" : phoneVerifiedAt ? "подтверждён" : "не подтверждён"} done={Boolean(phoneE164 && phoneVerifiedAt)} />
      <AccountRow href={`${base}/privacy`} label="Конфиденциальность" Icon={ShieldUserIcon} />
    </nav>
  );
}
