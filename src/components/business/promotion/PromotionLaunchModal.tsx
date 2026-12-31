"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PromotionPublicationType } from "@prisma/client";
import { PromotionLaunchPanel } from "./PromotionLaunchPanel";

interface PromotionLaunchModalProps {
  publicationId: string;
  publicationType: PromotionPublicationType;
  publicationTitle: string;
  publicationTypeLabel: string;
  depositBalance: number;
  depositHref: string;
  dashboardHref: string;
  /** Button content — defaults to "Продвигать" */
  children?: React.ReactNode;
  buttonClassName?: string;
}

export function PromotionLaunchModal({
  publicationId,
  publicationType,
  publicationTitle,
  publicationTypeLabel,
  depositBalance,
  depositHref,
  dashboardHref,
  children,
  buttonClassName,
}: PromotionLaunchModalProps) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  function handleSuccess() {
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          buttonClassName ??
          "inline-flex items-center gap-1.5 rounded-[22px] bg-[#0369A1] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#075985]"
        }
      >
        {children ?? "Продвигать"}
      </button>

      {open && (
        <div
          className="biz-sheet fixed inset-0 z-50 flex items-end justify-center bg-black/40 lg:items-center lg:p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div className="w-full overflow-y-auto rounded-t-[28px] lg:max-w-md lg:rounded-[28px] bg-white shadow-2xl max-h-[90dvh]">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-[#ECE6DD] px-6 py-5">
              <div>
                <p className="text-base font-semibold text-[#141210]">Продвижение публикации</p>
                <p className="mt-0.5 text-sm text-[#6F675F]">
                  Получайте лиды — платите только за действия пользователей
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="ml-4 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#8B837A] transition hover:bg-[#F6F1E9] hover:text-[#5C544B]"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5">
              <PromotionLaunchPanel
                publicationId={publicationId}
                publicationType={publicationType}
                publicationTitle={publicationTitle}
                publicationTypeLabel={publicationTypeLabel}
                depositBalance={depositBalance}
                depositHref={depositHref}
                dashboardHref={dashboardHref}
                onSuccess={handleSuccess}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
