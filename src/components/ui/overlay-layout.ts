/**
 * Единые токены для мобильных bottom sheet и desktop dialog в рамках ResponsiveOverlay.
 * Подключайте эти классы при постепенной миграции legacy Sheet/Dialog.
 */

/** Backdrop: см. `DialogOverlay` / `SheetOverlay` — bg-black/50, z-50 (не дублировать кастомом). */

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
 * Только Dialog: DefaultAuthModal, SiteAuthModal, QuickAddChildModal,
 * AddParticipantModal, EventPageView, auth modals, и др.
 *
 * Кастом fixed overlay: MobileSearchSheet, MyPlanProvider preview, RefinementFiltersModal,
 * StoryModal, AddParticipantModal overlay, admin billing, и др.
 *
 * Стандарт дальше: новые экраны — через ResponsiveOverlay; миграция постепенная.
 */

/**
 * Телефон: любое центрированное окно становится листом снизу — выезжает снизу и уезжает вниз.
 * Всё под `max-sm:`, поэтому размеры из конкретных окон на компьютере не меняются.
 */
export const mobileBottomDialog =
  "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:translate-x-0 max-sm:translate-y-0 max-sm:w-full max-sm:max-w-none max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:data-[state=open]:zoom-in-100 max-sm:data-[state=open]:slide-in-from-left-0 max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=open]:duration-300 max-sm:data-[state=closed]:animate-out max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=closed]:duration-200";

export const mobileBottomDialogOverlay =
  "max-sm:data-[state=closed]:animate-out max-sm:data-[state=closed]:fade-out-0";
