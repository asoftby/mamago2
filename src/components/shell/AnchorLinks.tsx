"use client";

import { useEffect } from "react";

/**
 * Единое правило для ссылок «#раздел»: страница прокручивается, а новой записи в истории нет,
 * поэтому «Назад» ведёт туда, откуда на страницу пришли.
 */
export function AnchorLinks() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      const url = new URL(link.href);
      if (!url.hash || url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
      const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!target) return;
      // Перехватываем раньше next/link: увидев preventDefault, он не добавляет переход в историю.
      event.preventDefault();
      const oldURL = location.href;
      history.replaceState(history.state, "", url.hash);
      target.scrollIntoView({ block: "start" });
      window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL: location.href }));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
