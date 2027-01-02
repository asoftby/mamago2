import { adminPath } from "@/lib/routing/surface";
import type { AdminSidebarNavItem, AdminSidebarGroup } from "./adminSidebarTypes";
import {
  LayoutDashboard,
  Shield,
  Users,
  CreditCard,
  FileText,
  Image,
  Filter,
  Globe,
  ChartColumn,
  Megaphone,
  Phone,
  Download,
  Server,
  Settings,
  Sparkles,
} from "@/components/icons/solar";
import { DISCUSSIONS_ENABLED } from "@/features/discussions/enabled";

// Меню построено от ежедневной работы: сначала то, что ждёт решения, настройки в конце.
// Экраны, не влияющие на сайт (веса, синонимы, индекс поиска и т. п.), в меню не выводим.

export const NAV_MAIN: AdminSidebarNavItem = {
  id: "main",
  label: "Сегодня",
  href: adminPath(""),
  icon: LayoutDashboard,
};

export const GROUP_REVIEW: AdminSidebarGroup = {
  id: "review",
  label: "Проверка",
  icon: Shield,
  children: [
    { id: "moderation-queue", label: "Очередь", href: adminPath("/moderation/queue"), matchers: [{ type: "prefix", value: adminPath("/moderation/queue") }], badgeCountKey: "queueTotal" },
    { id: "moderation-reviews", label: "Отзывы", href: adminPath("/moderation/reviews"), matchers: [{ type: "prefix", value: adminPath("/moderation/reviews") }] },
    ...(DISCUSSIONS_ENABLED ? [{ id: "moderation-discussions", label: "Обсуждения", href: adminPath("/moderation/discussions"), matchers: [{ type: "prefix" as const, value: adminPath("/moderation/discussions") }] }] : []),
    { id: "b2b-requests", label: "Заявки бизнеса", href: adminPath("/b2b/requests"), matchers: [{ type: "prefix", value: adminPath("/b2b/requests") }], badgeCountKey: "b2bPendingVerificationCount" },
    { id: "moderation-claims", label: "Заявки на места", href: adminPath("/moderation/claims"), matchers: [{ type: "prefix", value: adminPath("/moderation/claims") }] },
    { id: "b2b-access-requests", label: "Запросы доступа", href: adminPath("/b2b/access-requests"), matchers: [{ type: "prefix", value: adminPath("/b2b/access-requests") }] },
  ],
};

export const NAV_SALES: AdminSidebarNavItem = {
  id: "sales",
  label: "Продажи",
  href: adminPath("/sales"),
  icon: Phone,
  matchers: [{ type: "prefix", value: adminPath("/sales") }],
  adminOnly: true,
};

export const GROUP_CLIENTS: AdminSidebarGroup = {
  id: "clients",
  label: "Клиенты",
  icon: Users,
  children: [
    { id: "b2b-partners", label: "Бизнесы", href: adminPath("/b2b/partners"), matchers: [{ type: "prefix", value: adminPath("/b2b/partners") }] },
    { id: "users-list", label: "Пользователи", href: adminPath("/users"), matchers: [{ type: "prefix", value: adminPath("/users") }] },
    { id: "b2b-orders", label: "Заказы", href: adminPath("/orders"), matchers: [{ type: "prefix", value: adminPath("/orders") }] },
    { id: "communications-support", label: "Поддержка", href: adminPath("/support"), matchers: [{ type: "prefix", value: adminPath("/support") }], badgeCountKey: "supportUnreadCount" },
    { id: "communications-direct", label: "Прямые сообщения", href: adminPath("/communications/direct"), matchers: [{ type: "prefix", value: adminPath("/communications/direct") }] },
  ],
};

export const GROUP_MONEY: AdminSidebarGroup = {
  id: "money",
  label: "Деньги",
  icon: CreditCard,
  children: [
    { id: "billing-invoices", label: "Счета", href: adminPath("/billing/invoices"), matchers: [{ type: "prefix", value: adminPath("/billing/invoices") }] },
    { id: "billing-overview", label: "Итоги", href: adminPath("/billing"), matchers: [{ type: "exact", value: adminPath("/billing") }] },
    { id: "billing-transactions", label: "Операции", href: adminPath("/billing/transactions"), matchers: [{ type: "prefix", value: adminPath("/billing/transactions") }] },
    { id: "billing-businesses", label: "Балансы", href: adminPath("/billing/businesses"), matchers: [{ type: "prefix", value: adminPath("/billing/businesses") }] },
    { id: "billing-plans", label: "Тарифы", href: adminPath("/billing/plans"), matchers: [{ type: "prefix", value: adminPath("/billing/plans") }] },
    { id: "commercial-boosts", label: "Продвижение", href: adminPath("/commercial/boosts"), matchers: [{ type: "prefix", value: adminPath("/commercial/boosts") }], adminOnly: true },
    {
      id: "commercial",
      label: "Коммерция",
      icon: FileText,
      href: adminPath("/commercial"),
      children: [
        { id: "commercial-overview", label: "Обзор", href: adminPath("/commercial"), matchers: [{ type: "exact", value: adminPath("/commercial") }] },
        { id: "commercial-contracts", label: "Договоры", href: adminPath("/commercial/contracts"), matchers: [{ type: "prefix", value: adminPath("/commercial/contracts") }] },
        { id: "commercial-placements", label: "Размещения", href: adminPath("/commercial/placements"), matchers: [{ type: "prefix", value: adminPath("/commercial/placements") }] },
        { id: "commercial-service-placements", label: "Услуги", href: adminPath("/commercial/service-placements"), matchers: [{ type: "prefix", value: adminPath("/commercial/service-placements") }] },
      ],
    },
  ],
};

export const GROUP_CONTENT: AdminSidebarGroup = {
  id: "content",
  label: "Контент",
  icon: Image,
  children: [
    { id: "content-events", label: "События", href: adminPath("/content/events"), matchers: [{ type: "prefix", value: adminPath("/content/events") }] },
    { id: "content-places", label: "Места", href: adminPath("/content/places"), matchers: [{ type: "prefix", value: adminPath("/content/places") }] },
    { id: "content-offers", label: "Предложения", href: adminPath("/content/offers"), matchers: [{ type: "prefix", value: adminPath("/content/offers") }] },
    { id: "content-publications", label: "Статьи и новости", href: adminPath("/content/publications"), matchers: [{ type: "prefix", value: adminPath("/content/publications") }] },
    { id: "communications-editorial-requests", label: "Редакционные запросы", href: adminPath("/content/editorial-requests"), matchers: [{ type: "prefix", value: adminPath("/content/editorial-requests") }] },
    { id: "content-pages", label: "Страницы", href: adminPath("/pages"), matchers: [{ type: "prefix", value: adminPath("/pages") }] },
    { id: "content-routes", label: "Маршруты", href: adminPath("/content/routes"), matchers: [{ type: "prefix", value: adminPath("/content/routes") }] },
    { id: "content-media", label: "Медиатека", href: adminPath("/media"), matchers: [{ type: "prefix", value: adminPath("/media") }] },
    {
      id: "import",
      label: "Импорт",
      icon: Download,
      href: adminPath("/import/review"),
      children: [
        { id: "import-queue", label: "Очередь", href: adminPath("/import/review"), matchers: [{ type: "prefix", value: adminPath("/import/review") }], badgeCountKey: "importPendingReviewCount" },
        { id: "import-overview", label: "Обзор", href: adminPath("/import"), matchers: [{ type: "exact", value: adminPath("/import") }] },
        { id: "import-sources", label: "Источники", href: adminPath("/import/sources"), matchers: [{ type: "prefix", value: adminPath("/import/sources") }] },
        { id: "import-runs", label: "Запуски", href: adminPath("/import/runs"), matchers: [{ type: "prefix", value: adminPath("/import/runs") }] },
      ],
    },
  ],
};

export const GROUP_SEO: AdminSidebarNavItem = {
  id: "seo",
  label: "SEO",
  icon: Globe,
  href: adminPath("/seo"),
  children: [
    { id: "seo-overview", label: "Обзор", href: adminPath("/seo"), matchers: [{ type: "exact", value: adminPath("/seo") }] },
    { id: "seo-pages", label: "Страницы", href: adminPath("/seo/pages"), matchers: [{ type: "prefix", value: adminPath("/seo/pages") }] },
    { id: "seo-plan", label: "План контента", href: adminPath("/seo/plan"), matchers: [{ type: "prefix", value: adminPath("/seo/plan") }] },
    { id: "seo-topics", label: "Темы и тренды", href: adminPath("/seo/topics"), matchers: [{ type: "prefix", value: adminPath("/seo/topics") }] },
    { id: "seo-settings", label: "Настройки SEO", href: adminPath("/seo/settings/indexation"), matchers: [{ type: "prefix", value: adminPath("/seo/settings") }] },
  ],
};

export const GROUP_GROWTH: AdminSidebarGroup = {
  id: "growth",
  label: "Рост",
  icon: ChartColumn,
  children: [
    { id: "analytics-detail", label: "Аналитика", href: adminPath("/analytics"), matchers: [{ type: "exact", value: adminPath("/analytics") }, { type: "prefix", value: adminPath("/analytics/segments") }] },
    { id: "performance", label: "Производительность", href: adminPath("/performance"), matchers: [{ type: "exact", value: adminPath("/performance") }] },
    { id: "analytics-telegram", label: "Telegram-бот", href: adminPath("/analytics/telegram"), matchers: [{ type: "prefix", value: adminPath("/analytics/telegram") }] },
    { id: "search-overview", label: "Поиск", href: adminPath("/search"), matchers: [{ type: "exact", value: adminPath("/search") }] },
    { id: "search-zero-results", label: "Чего не находят", href: adminPath("/search/zero-results"), matchers: [{ type: "prefix", value: adminPath("/search/zero-results") }] },
    GROUP_SEO,
    {
      id: "showcase",
      label: "Витрина",
      icon: Sparkles,
      // «Истории на главной» скрыты до решения в BACKLOG-261.
      href: adminPath("/ranking/telegram"),
      children: [
        { id: "ranking-telegram", label: "Telegram-подборка", href: adminPath("/ranking/telegram"), matchers: [{ type: "prefix", value: adminPath("/ranking/telegram") }] },
        { id: "discovery-occasions", label: "Поводы", href: adminPath("/discovery/occasions"), matchers: [{ type: "prefix", value: adminPath("/discovery/occasions") }] },
      ],
    },
  ],
};

export const GROUP_SETTINGS: AdminSidebarGroup = {
  id: "settings",
  label: "Настройки",
  icon: Settings,
  children: [
    {
      id: "dictionaries",
      label: "Справочники",
      icon: Filter,
      href: adminPath("/taxonomy/categories"),
      children: [
        { id: "discovery-categories", label: "Категории", href: adminPath("/taxonomy/categories"), matchers: [{ type: "prefix", value: adminPath("/taxonomy/categories") }] },
        { id: "discovery-tags", label: "Теги", href: adminPath("/taxonomy/discovery-tags"), matchers: [{ type: "prefix", value: adminPath("/taxonomy/discovery-tags") }, { type: "prefix", value: adminPath("/discovery/tags") }] },
        { id: "discovery-genres", label: "Жанры", href: adminPath("/taxonomy/genres"), matchers: [{ type: "prefix", value: adminPath("/taxonomy/genres") }] },
        { id: "discovery-signals", label: "Сигналы", href: adminPath("/taxonomy/signals"), matchers: [{ type: "prefix", value: adminPath("/taxonomy/signals") }] },
        { id: "discovery-filters", label: "Фильтры", href: adminPath("/discovery/filters"), matchers: [{ type: "prefix", value: adminPath("/discovery/filters") }] },
        { id: "geography-cities", label: "Города", href: adminPath("/taxonomy/cities"), matchers: [{ type: "prefix", value: adminPath("/taxonomy/cities") }] },
        { id: "geography-districts", label: "Районы", href: adminPath("/taxonomy/districts"), matchers: [{ type: "prefix", value: adminPath("/taxonomy/districts") }] },
        { id: "geography-metro", label: "Станции метро", href: adminPath("/taxonomy/metro-stations"), matchers: [{ type: "prefix", value: adminPath("/taxonomy/metro-stations") }] },
      ],
    },
    {
      id: "mailing",
      label: "Рассылки",
      icon: Megaphone,
      href: adminPath("/broadcasts"),
      children: [
        { id: "communications-broadcasts", label: "Сообщения", href: adminPath("/broadcasts"), matchers: [{ type: "prefix", value: adminPath("/broadcasts") }] },
        { id: "communications-scenarios", label: "Сценарии", href: adminPath("/communications/notifications"), matchers: [{ type: "exact", value: adminPath("/communications/notifications") }, { type: "prefix", value: adminPath("/communications/scenarios") }] },
        { id: "communications-channels", label: "Каналы", href: adminPath("/communications/channels/email"), matchers: [{ type: "prefix", value: adminPath("/communications/channels") }] },
        { id: "communications-notification-deliveries", label: "Журнал отправок", href: adminPath("/communications/notifications/deliveries"), matchers: [{ type: "prefix", value: adminPath("/communications/notifications/deliveries") }] },
      ],
    },
    { id: "billing-seller", label: "Наши реквизиты", href: adminPath("/billing/seller"), matchers: [{ type: "prefix", value: adminPath("/billing/seller") }] },
    {
      id: "system",
      label: "Система",
      icon: Server,
      href: adminPath("/system/build"),
      children: [
        { id: "system-build", label: "Сборка", href: adminPath("/system/build"), matchers: [{ type: "prefix", value: adminPath("/system/build") }] },
        { id: "system-branding", label: "Оформление", href: adminPath("/system/branding"), matchers: [{ type: "prefix", value: adminPath("/system/branding") }] },
        { id: "system-notifications", label: "Диагностика уведомлений", href: adminPath("/system/notifications"), matchers: [{ type: "prefix", value: adminPath("/system/notifications") }], adminOnly: true },
      ],
    },
    { id: "government-requests", label: "Запросы госорганов", href: adminPath("/security/government-requests"), matchers: [{ type: "prefix", value: adminPath("/security/government-requests") }], adminOnly: true },
  ],
};

/** Порядок в массиве — порядок в меню. */
export const ADMIN_SIDEBAR_CONFIG: readonly (AdminSidebarNavItem | AdminSidebarGroup)[] = [
  NAV_MAIN,
  GROUP_REVIEW,
  NAV_SALES,
  GROUP_CLIENTS,
  GROUP_MONEY,
  GROUP_CONTENT,
  GROUP_GROWTH,
  GROUP_SETTINGS,
];

export type { AdminSidebarNavItem, AdminSidebarGroup } from "./adminSidebarTypes";
