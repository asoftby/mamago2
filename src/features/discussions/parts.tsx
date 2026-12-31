"use client";

import { Avatar } from "./CommentItem";

export const PRIMARY_PILL =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-[#E86A3A] px-6 text-base font-semibold text-white";
export const GREY_PILL =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-[#F6F1E9] px-5 text-[15px] font-semibold text-[#141210]";

export function ComposerRow({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 text-left text-base text-[#6F675F]" onClick={onClick}>
      <Avatar name="Вы" />
      <span className="flex-1">Есть вопрос или совет?</span>
      <span className="inline-flex min-h-9 items-center rounded-full bg-[#F6F1E9] px-4 text-sm font-semibold text-[#141210]">
        Написать
      </span>
    </button>
  );
}

export function BanCard() {
  return (
    <div className="flex flex-col items-start gap-1.5 rounded-2xl bg-[#FAF7F1] p-4">
      <p className="text-base font-semibold">Писать нельзя до 2 января</p>
      <p className="text-sm leading-normal text-[#6F675F]">
        Причина: реклама в обсуждениях после предупреждения. Читать и сохранять места можно как раньше.
      </p>
      <a href="mailto:support@mamago.by" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
        Не согласны? Напишите в поддержку
      </a>
    </div>
  );
}
