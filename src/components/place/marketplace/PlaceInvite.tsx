"use client";

import { useEffect } from "react";
import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";

const BENEFITS = ["Меняйте фото, цены и часы работы", "Добавляйте события и предложения", "Смотрите, сколько родителей открыли страницу"];

/** Seen only by those who came by the personal link from our letter. */
export function PlaceInvite({ token, claimHref }: { token: string; claimHref: string }) {
  useEffect(() => {
    void fetch("/api/public/place-invites/opened", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), keepalive: true,
    }).catch(() => undefined);
  }, [token]);

  return (
    <section aria-label="Приглашение владельцу места" className="mx-auto w-full max-w-[1200px] px-4 pt-5 sm:px-6 lg:px-7">
      <div className="rounded-[24px] bg-[#F6F1E9] p-5">
        <h2 className={BLOCK_HEADING}>Это ваше место?</h2>
        <p className="mt-2 text-[17px] leading-relaxed text-[#5C544B]">Заберите страницу под управление. Это бесплатно.</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-[15px] text-[#141210]">{BENEFITS.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
        <a href={claimHref} rel="nofollow"
          className="mt-4 inline-flex h-14 w-full items-center justify-center rounded-full bg-[#EF8759] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#E86A3A] sm:w-auto">
          Это моё место
        </a>
      </div>
    </section>
  );
}
