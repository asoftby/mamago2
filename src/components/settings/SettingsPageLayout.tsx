import type { ReactNode } from "react";
import { AccountPage } from "@/components/account/AccountPage";

/** Настройки пользователя: каркас кабинета (AccountPage); колонка по центру макета. */
export function SettingsPageLayout(props: {
  title: string;
  children: ReactNode;
  maxWidthClassName?: string;
  /** Куда ведёт ссылка назад (родительская страница настроек); null — без ссылки. */
  backHref?: string | null;
  backLabel?: string;
}) {
  return (
    <AccountPage
      title={props.title}
      backHref={props.backHref === null ? undefined : (props.backHref ?? "/me/settings")}
      backLabel={props.backLabel ?? "К настройкам"}
      className={props.maxWidthClassName ?? "max-w-xl px-6 py-3 sm:px-6 lg:px-6 lg:py-10"}
    >
      {props.children}
    </AccountPage>
  );
}
