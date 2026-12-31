import type { Metadata } from "next";
import { NotificationCenter } from "@/components/business/notifications/NotificationCenter";

export const metadata: Metadata = {
  title: "Уведомления | Администратор",
};

export default function AdminNotificationsPage() {
  return (
    <div className="w-full max-w-4xl p-4 sm:p-6">
      <NotificationCenter stream="user" />
    </div>
  );
}
