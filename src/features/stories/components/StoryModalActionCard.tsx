"use client";

import Image from "next/image";
import Link from "next/link";
import { ClockIcon, MapPointIcon, StarIcon, UsersIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { resolveStoryActions } from "../lib/story-actions";
import type { StoryItem } from "../types/story";

interface StoryModalActionCardProps {
  item: StoryItem;
  storyTitle: string;
  onClose: () => void;
  onPause: () => void;
}

export function StoryModalActionCard({
  item,
  storyTitle,
  onClose,
  onPause,
}: StoryModalActionCardProps) {
  const eyebrow = item.eyebrow ?? storyTitle;
  const actions = resolveStoryActions(item);
  const hasActionSlot = Boolean(item.price || actions.length > 0);

  return (
    <div className={cn("flex flex-col px-6 py-6 gap-0", "md:h-full", "max-md:flex-1 max-md:min-h-0")}>

      {/* ── Scrollable text content — mobile: fills the row above the actions slot ── */}
      <div
        className={cn("max-md:flex-1 max-md:min-h-0 max-md:overflow-y-auto max-md:overscroll-contain")}
        onScroll={onPause}
      >
        {/* ── Story context label ── */}
        <p className="mb-4 text-[14px] text-[#6F675F] first-letter:uppercase">
          {eyebrow}
        </p>

        {/* ── Business identity ── */}
        {item.businessName && (
          <div className="flex items-center gap-2.5 mb-5">
            {item.businessLogo ? (
              <Image
                src={item.businessLogo}
                alt={item.businessName}
                width={56}
                height={56}
                className="rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="h-14 w-14 rounded-full bg-[#EF8759]/12 flex items-center justify-center shrink-0">
                <span className="text-[18px] font-bold text-[#EF8759] leading-none">
                  {item.businessName[0]}
                </span>
              </div>
            )}
            <span className="text-[14px] font-medium leading-tight text-[#5C544B] truncate">
              {item.businessName}
            </span>
          </div>
        )}

        {/* ── Promoted badge ── */}
        {item.isPromoted && (
          <div className="mb-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF6F1] px-2.5 py-[5px] text-[11px] font-medium text-[#A84A22]">
              <StarIcon className="h-3 w-3 shrink-0" />
              Партнёрская рекомендация
            </span>
          </div>
        )}

        {/* ── Title ── */}
        <h3 className="text-[21px] font-semibold leading-snug tracking-[-0.015em] text-[#141210] mb-4 line-clamp-3">
          {item.title}
        </h3>

        {/* ── Meta ── */}
        <div className="space-y-2 mb-4">
          {item.age && (
            <div className="flex items-center gap-2">
              <UsersIcon className="h-5 w-5 shrink-0 text-[#EF8759]" />
              <span className="text-[15px] text-[#141210]">{item.age}</span>
            </div>
          )}
          {item.datetime && (
            <div className="flex items-center gap-2">
              <ClockIcon className="h-5 w-5 shrink-0 text-[#EF8759]" />
              <span className="text-[15px] text-[#141210]">{item.datetime}</span>
            </div>
          )}
          {item.location && (
            <div className="flex items-center gap-2">
              <MapPointIcon className="h-5 w-5 shrink-0 text-[#EF8759]" />
              <span className="text-[15px] text-[#141210]">{item.location}</span>
            </div>
          )}
        </div>

        {item.description ? (
          <p
            className="mt-2 mb-5 whitespace-pre-line text-[15px] leading-[1.6] text-[#5C544B]"
            style={
              item.type === "breaking-news"
                ? {
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: 10,
                    overflow: "hidden",
                  }
                : undefined
            }
          >
            {item.description}
          </p>
        ) : null}
      </div>

      {/* ── Desktop spacer — pushes price/CTA to the bottom of the fixed-height card.
          Mobile doesn't need it: the scroll wrapper above is already flex-1. ── */}
      <div className="max-md:hidden md:flex-1 md:min-h-[16px]" />

      {/* ── Actions slot — intrinsic height; the scrollable text region yields space to it. ── */}
      {hasActionSlot && (
        <div
          className={cn(
            "max-md:shrink-0 max-md:pt-3",
            "max-md:pb-[calc(env(safe-area-inset-bottom)+16px)]",
          )}
        >
          {item.price && (
            <div className="mb-3">
              <p className="mb-0.5 text-[14px] text-[#6F675F]">
                Стоимость
              </p>
              <p className="text-[17px] font-semibold text-[#141210]">
                {renderCurrencyText(item.price, { iconSize: "storyPrice" })}
              </p>
            </div>
          )}

          {actions.length > 0 && (
            <div className="flex flex-col gap-2">
              {actions.map((action) => (
                <Link
                  key={action.label}
                  href={action.href}
                  onClick={() => {
                    onPause();
                    onClose();
                  }}
                  className={cn(
                    "flex h-[54px] w-full items-center justify-center rounded-full text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#141210]",
                    action.variant === "primary"
                      ? "bg-[#EF8759] text-white"
                      : "bg-[#F6F1E9] text-[#141210]",
                  )}
                >
                  {action.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
