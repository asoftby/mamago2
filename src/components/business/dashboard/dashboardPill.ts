const PILL = "inline-flex h-9 items-center rounded-full px-4 text-[14px] font-semibold";

/** Кнопка-действие внутри карточки на главной кабинета. */
export const DASHBOARD_PILL = `${PILL} bg-[#F6F1E9] text-[var(--brand)]`;

/** Цвет кнопки «Продвигать»: один на весь кабинет. */
export const BOOST_TONE = "bg-[#FFE27A] text-[#141210] hover:bg-[#FFDA55]";

export const BOOST_PILL = `${PILL} ${BOOST_TONE}`;
