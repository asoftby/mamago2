"use client";

import { useState } from "react";
import { SlidersHorizontal } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Фильтры списка: на телефоне спрятаны за одной кнопкой, чтобы первым был виден сам список.
 * Поля не размонтируются, поэтому введённые значения и отправка формы не меняются.
 */
export function AdminFilters({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" className="w-fit lg:hidden" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <SlidersHorizontal className="h-4 w-4" aria-hidden />
        {open ? "Скрыть фильтры" : "Фильтры"}
      </Button>
      <div className={cn(open ? "contents" : "hidden lg:contents")}>{children}</div>
    </>
  );
}
