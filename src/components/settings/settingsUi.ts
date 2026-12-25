/** Общий вид внутренних экранов настроек: без карточек и теней. */
const BUTTON = "flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] focus-visible:ring-offset-2 disabled:cursor-default disabled:opacity-60";

export const SETTINGS_PRIMARY = `${BUTTON} bg-[#EF8759] text-white`;
export const SETTINGS_SECONDARY = `${BUTTON} bg-[#F6F1E9] text-[#141210]`;
export const SETTINGS_DANGER = `${BUTTON} text-[#B42318]`;
export const SETTINGS_INPUT = "h-14 w-full rounded-2xl border-0 bg-[#F6F1E9] px-4 text-[17px] text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";
export const SETTINGS_LABEL = "text-[15px] font-semibold text-[#141210]";
export const SETTINGS_HINT = "text-[15px] text-[#6F675F]";
export const SETTINGS_ERROR = "text-[15px] text-[#B42318]";
