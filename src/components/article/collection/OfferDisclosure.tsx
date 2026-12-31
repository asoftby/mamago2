"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, Gift } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { useCollectionFitBadge } from "./CollectionFitBadgeContext";

/**
 * Предложение в публикации: строка с фото, по нажатию раскрывается.
 * Один вид для отдельного предложения и для списка под местом.
 */
export function OfferDisclosure({ title, meta, tag, imageUrl, open, onToggle, children }: {
  title: string;
  meta?: ReactNode;
  tag?: string | null;
  imageUrl?: string | null;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const bodyId = useId();
  const fitLabel = useCollectionFitBadge();
  // Содержимое появляется при первом раскрытии и остаётся: выбор и открытые окна не теряются.
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return (
    <div className={cn("rounded-[20px] p-2", open && "bg-white p-3")}>
      <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}
        className="flex w-full items-center gap-3 text-left text-[#141210]">
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#EFE1CE] text-[#E86A3A]">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- обложки предложений бывают с внешних адресов
            <img src={imageUrl} alt="" loading="lazy" decoding="async" className="!m-0 h-full w-full object-cover" />
          ) : <Gift className="size-7" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          {tag ? <span className="mb-1 inline-block rounded-full bg-[#FFE27A] px-2 py-0.5 text-xs font-semibold">{tag}</span> : null}
          <span className="block text-base font-semibold leading-snug">{title}</span>
          {meta ? <span className="mt-0.5 block text-sm text-[#6F675F]">{meta}</span> : null}
          {fitLabel ? (
            <span className="mt-1 inline-block max-w-full break-words rounded-full bg-[#E0EEE5] px-3 py-1 text-xs font-semibold text-[#24563F] [overflow-wrap:anywhere]">{fitLabel}</span>
          ) : null}
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-[#6F675F] transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      <div id={bodyId} hidden={!open}>{opened ? children : null}</div>
    </div>
  );
}
