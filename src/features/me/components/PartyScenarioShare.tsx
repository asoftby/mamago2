"use client";

import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";

/** Отправляет ссылку на сценарий через «Поделиться», а без него копирует. */
export function PartyScenarioShare({ path }: { path: string }) {
  async function share() {
    const url = window.location.origin + path;
    try {
      if (typeof navigator.share === "function") await navigator.share({ title: "Сценарий праздника", url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Ссылка скопирована");
      }
    } catch (cause) {
      if (!(cause instanceof Error && cause.name === "AbortError")) toast.error("Не получилось поделиться ссылкой.");
    }
  }
  return <Button type="button" className="h-[52px] w-full rounded-full text-[15px] font-semibold" onClick={() => void share()}>Переслать сценарий</Button>;
}
