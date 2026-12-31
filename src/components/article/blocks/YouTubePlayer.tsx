"use client";

import { useState } from "react";
import { Play } from "@/components/icons/solar";

/** Обложка вместо плеера: YouTube грузится только после нажатия. */
export function YouTubePlayer({ videoId, embedUrl, title }: { videoId: string; embedUrl: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#F6F1E9]">
      {playing ? (
        <iframe
          className="absolute inset-0 h-full w-full border-0"
          src={`${embedUrl}?autoplay=1`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Смотреть: ${title}`} className="group absolute inset-0 h-full w-full cursor-pointer">
          {/* eslint-disable-next-line @next/next/no-img-element -- внешняя обложка YouTube, без нагрузки на наш сервер */}
          <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt="" loading="lazy" className="!m-0 h-full w-full object-cover" />
          <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white transition-colors group-hover:bg-black/80">
            <Play className="h-7 w-7" />
          </span>
        </button>
      )}
    </div>
  );
}
