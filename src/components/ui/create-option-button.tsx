"use client";

import { useState } from "react";
import { Plus } from "@/components/icons/solar";

/** «+ Создать «…»» под поиском в окне выбора: виден, пока точного совпадения нет. */
export function CreateOptionButton({ query, options, onCreate, onCreated }: {
  query: string;
  options: readonly { label: string }[];
  onCreate: (title: string) => Promise<boolean>;
  onCreated: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const title = query.trim();
  const lower = title.toLocaleLowerCase("ru");
  if (!title || options.some((option) => option.label.toLocaleLowerCase("ru") === lower)) return null;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const created = await onCreate(title);
        setBusy(false);
        if (created) onCreated();
      }}
      className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left text-base font-semibold text-primary hover:bg-muted/40 disabled:opacity-50"
    >
      <Plus className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{busy ? "Создаём…" : `Создать «${title}»`}</span>
    </button>
  );
}
