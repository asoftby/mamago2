import type { LucideIcon } from "@/components/icons/solar";
import {
  BarChart3,
  CalendarDays,
  CalendarRange,
  CircleHelp,
  ClipboardList,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  Star,
  CreditCard,
} from "@/components/icons/solar";
import { buildBusinessPath } from "@/lib/routing/surface";
import { BUSINESS_OFFERS_ENABLED } from "@/lib/business/publicationAvailability";

export type BusinessNavLink = {
  label: string;
  href: string;
};

export type BusinessNavItem =
  | {
      type: "item";
      label: string;
      href: string;
      icon: LucideIcon;
      match?: string[];
      /** Перед пунктом — тонкая черта между группами меню. */
      sectionStart?: boolean;
    }
  | {
      type: "group";
      label: string;
      icon: LucideIcon;
      children: Array<BusinessNavLink>;
      match?: string[];
      /** Перед пунктом — тонкая черта между группами меню. */
      sectionStart?: boolean;
    };

export const businessRoute = (path: string) => buildBusinessPath(path);

export const BUSINESS_DASHBOARD_HREF = businessRoute("/dashboard");
export const BUSINESS_ROOT_HREF = businessRoute("/");
export const BUSINESS_ANALYTICS_HREF = businessRoute("/analytics");
export const BUSINESS_PUBLICATIONS_HREF = businessRoute("/publications");
export const BUSINESS_PUBLICATIONS_EVENTS_HREF = businessRoute("/publications/events");
export const BUSINESS_PUBLICATIONS_PLACES_HREF = businessRoute("/publications/places");
export const BUSINESS_PUBLICATIONS_OFFERS_HREF = businessRoute("/publications/offers");
export const BUSINESS_EVENTS_HREF = businessRoute("/events");
export const BUSINESS_BOOKINGS_HREF = businessRoute("/bookings");
export const BUSINESS_DIRECT_HREF = businessRoute("/direct");
export const BUSINESS_BOOKING_UNITS_HREF = businessRoute("/booking-units");
export const BUSINESS_NOTIFICATIONS_HREF = businessRoute("/notifications");
export const BUSINESS_REVIEWS_HREF = businessRoute("/reviews");
export const BUSINESS_TEAM_HREF = businessRoute("/team");
export const BUSINESS_PROMOTION_OVERVIEW_HREF = businessRoute("/promotion");
// Billing routes - new structure
export const BUSINESS_BILLING_HREF = businessRoute("/billing"); // Balance (default)
export const BUSINESS_BILLING_BALANCE_HREF = businessRoute("/billing");
export const BUSINESS_BILLING_PLAN_HREF = businessRoute("/billing/plan");
export const BUSINESS_BILLING_DOCUMENTS_HREF = businessRoute("/billing/documents");
export const BUSINESS_BILLING_REQUISITES_HREF = businessRoute("/settings/company");
export const BUSINESS_BILLING_HISTORY_HREF = businessRoute("/billing/history");
// Legacy routes (deprecated, keep for backwards compatibility)
export const BUSINESS_BILLING_TRANSACTIONS_HREF = businessRoute("/billing/history");
export const BUSINESS_SETTINGS_HREF = businessRoute("/settings");
export const BUSINESS_CONTRACTS_HREF = businessRoute("/documents/contracts");
export const BUSINESS_ACTS_HREF = businessRoute("/documents/acts");
export const BUSINESS_OFFERS_HREF = businessRoute("/offers");

export const businessNavigation: BusinessNavItem[] = [
  // Каждый день.
  { type: "item", label: "Главная", href: BUSINESS_DASHBOARD_HREF, icon: LayoutDashboard, match: [businessRoute("/dashboard")] },
  { type: "item", label: "Записи", href: BUSINESS_BOOKINGS_HREF, icon: CalendarDays, match: [businessRoute("/bookings")] },
  { type: "item", label: "Сообщения", href: BUSINESS_DIRECT_HREF, icon: MessageSquareText, match: [businessRoute("/direct")] },
  // Что вы предлагаете.
  {
    type: "group",
    sectionStart: true,
    label: "Публикации",
    icon: ClipboardList,
    children: [
      {
        label: "События",
        href: BUSINESS_PUBLICATIONS_EVENTS_HREF,
      },
      {
        label: "Места",
        href: BUSINESS_PUBLICATIONS_PLACES_HREF,
      },
      ...(BUSINESS_OFFERS_ENABLED
        ? [{ label: "Предложения", href: BUSINESS_PUBLICATIONS_OFFERS_HREF }]
        : []),
    ],
    match: [
      businessRoute("/publications"),
      businessRoute("/publications/events"),
      businessRoute("/publications/places"),
      ...(BUSINESS_OFFERS_ENABLED ? [businessRoute("/publications/offers")] : []),
    ],
  },
  { type: "item", label: "Расписание", href: BUSINESS_BOOKING_UNITS_HREF, icon: CalendarRange, match: [businessRoute("/booking-units")] },
  { type: "item", label: "Отзывы", href: BUSINESS_REVIEWS_HREF, icon: Star, match: [businessRoute("/reviews")] },
  { type: "item", label: "Аналитика", href: BUSINESS_ANALYTICS_HREF, icon: BarChart3, match: [businessRoute("/analytics")] },
  // Служебное. Уведомления — колокольчик в шапке, команда — в настройках.
  { type: "item", label: "Тариф и оплата", href: BUSINESS_BILLING_HREF, icon: CreditCard, match: [businessRoute("/billing")], sectionStart: true },
  { type: "item", label: "Настройки", href: BUSINESS_SETTINGS_HREF, icon: Settings, match: [businessRoute("/settings"), businessRoute("/team")] },
  { type: "item", label: "Поддержка", href: businessRoute("/support"), icon: CircleHelp, match: [businessRoute("/support")] },
];

export const businessQuickActions = {
  dashboard: BUSINESS_DASHBOARD_HREF,
  root: BUSINESS_ROOT_HREF,
  analytics: BUSINESS_ANALYTICS_HREF,
  publications: BUSINESS_PUBLICATIONS_HREF,
  publicationsEvents: BUSINESS_PUBLICATIONS_EVENTS_HREF,
  publicationsPlaces: BUSINESS_PUBLICATIONS_PLACES_HREF,
  publicationsOffers: BUSINESS_PUBLICATIONS_OFFERS_HREF,
  events: BUSINESS_EVENTS_HREF,
  bookings: BUSINESS_BOOKINGS_HREF,
  bookingUnits: BUSINESS_BOOKING_UNITS_HREF,
  reviews: BUSINESS_REVIEWS_HREF,
  notifications: BUSINESS_NOTIFICATIONS_HREF,
  promotion: BUSINESS_PROMOTION_OVERVIEW_HREF,
  team: BUSINESS_TEAM_HREF,
  billing: BUSINESS_BILLING_HREF,
  billingBalance: BUSINESS_BILLING_BALANCE_HREF,
  billingPlan: BUSINESS_BILLING_PLAN_HREF,
  billingDocuments: BUSINESS_BILLING_DOCUMENTS_HREF,
  billingRequisites: BUSINESS_BILLING_REQUISITES_HREF,
  billingHistory: BUSINESS_BILLING_HISTORY_HREF,
  settings: BUSINESS_SETTINGS_HREF,
};

/** На поддомене кабинета путь приходит без `/business`. */
export function toBusinessPathname(pathname: string) {
  if (pathname === "/business" || pathname.startsWith("/business/")) return pathname;
  return pathname === "/" ? "/business/" : `/business${pathname}`;
}

export function matchesBusinessPath(pathname: string, patterns: string[]) {
  const path = toBusinessPathname(pathname);
  return patterns.some((pattern) => path === pattern || path.startsWith(`${pattern}/`));
}

/** Аккаунт, а не работа: на телефоне эти разделы открываются из профиля, не из «Ещё». */
export const BUSINESS_PROFILE_HREFS = [BUSINESS_BILLING_HREF, BUSINESS_SETTINGS_HREF, businessRoute("/support")];

export const BUSINESS_TAB_HREFS = [BUSINESS_DASHBOARD_HREF, BUSINESS_BOOKINGS_HREF, BUSINESS_DIRECT_HREF];

/** В мастерах, редакторах и открытом диалоге внизу уже есть своя кнопка или поле ввода. */
export function hidesBusinessBottomBar(pathname: string) {
  return /\/(new|edit)$|\/direct\/[^/]+$/.test(pathname);
}
