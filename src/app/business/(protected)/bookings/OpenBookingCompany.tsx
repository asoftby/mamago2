"use client";

import { useEffect } from "react";

/**
 * Заявка из другой компании пользователя. Нужна полная загрузка страницы:
 * при мягком переходе шапка и счётчики кабинета остались бы от прежней компании.
 */
export function OpenBookingCompany({ href }: { href: string }) {
  useEffect(() => { window.location.replace(href); }, [href]);
  return <p role="status" className="text-sm text-muted-foreground">Открываем заявку…</p>;
}
