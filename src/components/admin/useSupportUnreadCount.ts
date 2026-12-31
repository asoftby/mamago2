"use client";

import { useEffect, useState } from "react";

/** Непрочитанные в поддержке: для бокового меню и нижней панели админки. */
export function useSupportUnreadCount() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/admin/support/unread-count", { cache: "no-store" });
        if (!response.ok) return;
        const data: { unreadCount?: number } = await response.json();
        if (active) setCount(Math.max(0, data.unreadCount ?? 0));
      } catch {
        // An unavailable badge must not block admin navigation.
      }
    };
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return count;
}
