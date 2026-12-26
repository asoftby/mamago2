"use client";

import { CreatePublicationQuickMenu } from "@/components/shared/CreatePublicationQuickMenu";

/** Единственная кнопка добавления в кабинете: и для первой карточки, и дальше. */
export function AddPublicationButton() {
  return (
    <CreatePublicationQuickMenu
      publicationMode="business"
      trigger={(onClick) => (
        <button type="button" data-business-tour-target="create-button" onClick={onClick} className="h-14 w-full rounded-full bg-[#0369A1] px-5 text-[16px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2">
          Добавить публикацию
        </button>
      )}
    />
  );
}
