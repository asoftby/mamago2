"use client";

import Link from "next/link";
import type { ContentStatus } from "@prisma/client";
import { ExternalLink } from "@/components/icons/solar";

const STATUS_LABEL: Record<ContentStatus, string> = {
  DRAFT: "DRAFT",
  PENDING: "PENDING",
  PUBLISHED: "PUBLISHED",
  NEEDS_REVISION: "NEEDS_REVISION",
  REJECTED: "REJECTED",
  DELETED: "DELETED",
  PENDING_UPDATE: "PENDING_UPDATE",
  SCHEDULED: "SCHEDULED",
  ARCHIVED: "ARCHIVED",
};

type ArticlePreviewBarProps = {
  status: ContentStatus;
  /** Показать ссылку на /blog/[slug] только для опубликованной статьи со slug */
  publicSlug: string | null;
};

export function ArticlePreviewBar({ status, publicSlug }: ArticlePreviewBarProps) {
  const slug = publicSlug?.trim();
  const blogHref =
    status === "PUBLISHED" && slug ? `/blog/${slug}` : null;

  return (
    <div
      // Телефон: в строке хедера между «Назад» и «Поделиться». Компьютер: под хедером.
      className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-50 flex h-14 items-center justify-center px-[68px] lg:sticky lg:top-16 lg:px-4"
      role="region"
      aria-label="Режим предпросмотра статьи"
    >
      <div className="pointer-events-auto flex min-h-11 max-w-full items-center gap-2 rounded-full border border-white/70 bg-white/60 py-1.5 pl-4 pr-2 shadow-[0_10px_32px_rgba(20,18,16,0.14),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-xl backdrop-saturate-150">
        <span className="truncate text-sm font-semibold leading-none text-[#141210]">Предпросмотр</span>
        <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-[#FFE27A] px-3 text-xs font-semibold leading-none text-[#141210]" title="Статус в системе">
          {STATUS_LABEL[status] ?? status}
        </span>
        {blogHref ? (
          <Link href={blogHref} target="_blank" rel="noopener noreferrer" aria-label="Открыть публичную версию" title="Открыть публичную версию"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-[#141210]">
            <ExternalLink className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
