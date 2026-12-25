import { Metadata } from "next";
import { NotificationsPageClient } from "@/app/(public)/notifications/NotificationsPageClient";

export const metadata: Metadata = {
  title: "Уведомления | Business",
};

/** Тот же экран, что и в личном профиле, с лентой бизнеса. */
export default function BusinessNotificationsPage() {
  return (
    <div className="-mx-4 max-w-2xl pb-8 md:mx-auto md:w-full">
      <NotificationsPageClient stream="business" />
    </div>
  );
}
