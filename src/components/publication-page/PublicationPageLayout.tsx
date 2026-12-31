import type { ReactNode } from "react";

/** Место под нижнюю кнопку покупки резервирует подвал, здесь второй раз его не добавляем. */
export const PUBLICATION_PAGE_CLASS = "ep-surface min-h-screen";

/** Event's surface and mobile sticky-action clearance; feature composition stays with the caller. */
export function PublicationPageLayout({ children }: { children: ReactNode }) {
  return (
    <div className={PUBLICATION_PAGE_CLASS}>
      {children}
    </div>
  );
}
