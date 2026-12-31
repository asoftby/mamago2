/**
 * Единые токены для мобильных bottom sheet и desktop dialog в рамках ResponsiveOverlay.
 * Подключайте эти классы при постепенной миграции legacy Sheet/Dialog.
 */

/** Backdrop: см. `DialogOverlay` / `SheetOverlay` — bg-black/50, z-50 (не дублировать кастомом). */

/** Ширина, с которой начинается настольная вёрстка (lg: нижнее меню исчезает). Уже — окна открываются листом снизу. */
export const DESKTOP_MEDIA = "(min-width: 1024px)";

/** Нижний отступ с учётом safe area для футера sheet / sticky CTA */
export const overlaySafeFooterPadding =
  "pb-[max(1rem,env(safe-area-inset-bottom))]";

/** Высота мобильного sheet по умолчанию (верхний блок «Мой план», save flow и т.п.) */
export const mobileSheetHeightTall = "h-[min(88vh,100dvh)]";

/** Альтернатива — почти на весь экран */
export const mobileSheetHeightFull = "h-[min(92vh,100dvh)]";

/**
 * Content-sized bottom sheet: height follows header+body+footer.
 * Caps at ~80dvh so long lists scroll inside the body instead of growing forever.
 * `!h-auto` overrides SheetContent's default bottom `h-auto`/`h-*` conflicts cleanly.
 */
export const mobileSheetHeightContent =
  "!h-auto max-h-[min(80dvh,100dvh)]";

/** Скругление верха мобильного sheet */
export const mobileSheetTopRadius = "rounded-t-3xl";

/** Обводка верха */
export const mobileSheetTopBorder = "border-t border-neutral-200";

/** Базовая оболочка контента мобильного bottom sheet (без высоты — её задаёт heightMode) */
export const mobileSheetShellBase = [
  mobileSheetTopRadius,
  mobileSheetTopBorder,
  "bg-white p-0 gap-0 overflow-hidden flex flex-col shadow-lg",
].join(" ");

/** Desktop dialog shell для крупных модалок (контент с нулевым padding, как в My Plan) */
export const desktopDialogShellLarge = [
  "!w-[min(92vw,960px)] !max-w-[960px] !max-h-[92vh]",
  "gap-0 overflow-hidden rounded-3xl border border-neutral-200/80 bg-neutral-50 p-0 shadow-2xl flex flex-col",
].join(" ");

/*
 * === AUDIT: modal / sheet / overlay (кратко, 2026) ===
 *
 * Реализации Sheet (@/components/ui/sheet): MyPlanOverlay, AddRouteToPlanSheet,
 * AccountDropdownSurface, AdminHeader,
 * AddPersonaTypeModal, PlanSuggestionsSheet, SaveToPlanModal,
 * NotificationsDropdown, MobileSelectSheet, when-select, MobileFilterSheet, SeoTemplatesClient,
 * MobileDateSheet, StructuredDataCenterClient, BirthdayBuilderStickyBar, OfferQuickView,
 * PartyForChildSection, ShareSheet, FilterControl.
 *
 * Пары Dialog+Sheet по media: AddRouteToPlanSheet,
 * AddPersonaTypeModal, PlanSuggestionsSheet, SaveToPlanModal, ShareSheet,
 * OfferQuickView, PartyForChildSection (частично). Day Scenario (Task 7) is
 * now a standalone page, not a Dialog/Sheet — see
 * src/app/(public)/[city]/my-plan/[date]/scenario/page.tsx.
 *
 * Только Dialog: DefaultAuthModal, SiteAuthModal, FamilyMemberSheet,
 * AddParticipantModal, EventPageView, auth modals, и др.
 *
 * Кастом fixed overlay: MyPlanProvider preview, RefinementFiltersModal,
 * StoryModal, AddParticipantModal overlay, admin billing, и др.
 *
 * Стандарт дальше: новые экраны — через ResponsiveOverlay; миграция постепенная.
 */

/**
 * Мобильная вёрстка: любое центрированное окно становится листом снизу во всю ширину — выезжает и уезжает вниз.
 * Всё под `max-lg:`, поэтому размеры из конкретных окон на компьютере не меняются.
 * `!` перебивает ширины вида `sm:max-w-md`, заданные для настольного вида.
 */
export const mobileBottomDialog =
  "max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:translate-x-0 max-lg:translate-y-0 max-lg:!w-full max-lg:!max-w-none max-lg:max-h-[90dvh] max-lg:overflow-y-auto max-lg:!rounded-t-3xl max-lg:!rounded-b-none max-lg:data-[state=open]:zoom-in-100 max-lg:data-[state=open]:slide-in-from-left-0 max-lg:data-[state=open]:slide-in-from-bottom max-lg:data-[state=open]:duration-300 max-lg:data-[state=closed]:animate-out max-lg:data-[state=closed]:slide-out-to-bottom max-lg:data-[state=closed]:duration-200";

/**
 * Боковая панель: на компьютере выезжает справа, в мобильной вёрстке это лист снизу во всю ширину.
 * `!` перебивает высоту и ширину, заданные панели для настольного вида.
 */
export const sidePanelPlacement =
  "max-lg:!inset-x-0 max-lg:!top-auto max-lg:!bottom-0 max-lg:!h-[90dvh] max-lg:!w-full max-lg:!max-w-none max-lg:!rounded-t-3xl max-lg:!border-l-0 lg:data-[state=open]:slide-in-from-right lg:data-[state=closed]:slide-out-to-right max-lg:data-[state=open]:slide-in-from-bottom max-lg:data-[state=closed]:slide-out-to-bottom";

export const mobileBottomDialogOverlay =
  "max-lg:data-[state=closed]:animate-out max-lg:data-[state=closed]:fade-out-0";
