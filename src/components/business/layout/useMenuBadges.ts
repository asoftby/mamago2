"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useNotificationStore } from "@/features/notifications/store";

interface MenuBadges {
  messages: number;
  reviews: number;
  /** Заявки, которые ждут ответа в других компаниях пользователя: id компании → число. */
  otherCompanies: Record<string, number>;
}
const NONE: MenuBadges = { messages: 0, reviews: 0, otherCompanies: {} };

/** Счётчики «ждут вас» у «Сообщений» и «Отзывов»: обновляются при переходе между разделами. */
export function useMenuBadges(hasOtherCompanies: boolean) {
  const pathname = usePathname();
  // Колокольчик общий на все компании: новое уведомление может быть о заявке в другой.
  const unread = useNotificationStore((state) => (hasOtherCompanies ? state.businessUnreadCount : 0));
  const [badges, setBadges] = useState(NONE);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/business/menu-badges${hasOtherCompanies ? "?companies=1" : ""}`, { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: MenuBadges | null) => { if (data) setBadges(data); })
      // Счётчик вспомогательный: при ошибке оставляем прошлое значение.
      .catch(() => {});
    return () => controller.abort();
  }, [pathname, hasOtherCompanies, unread]);

  return badges;
}
