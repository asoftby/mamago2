"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const NONE = { messages: 0, reviews: 0 };

/** Счётчики «ждут вас» у «Сообщений» и «Отзывов»: обновляются при переходе между разделами. */
export function useMenuBadges() {
  const pathname = usePathname();
  const [badges, setBadges] = useState(NONE);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/business/menu-badges", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: typeof NONE | null) => { if (data) setBadges(data); })
      // Счётчик вспомогательный: при ошибке оставляем прошлое значение.
      .catch(() => {});
    return () => controller.abort();
  }, [pathname]);

  return badges;
}
