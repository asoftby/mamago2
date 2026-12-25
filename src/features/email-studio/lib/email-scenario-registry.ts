/** Read-only inventory. Neither template selection nor delivery depends on this module. */
import { NotificationType } from "@prisma/client";
import {
  NOTIFICATION_REGISTRY,
  NOTIFICATION_SCENARIO_REGISTRY,
} from "@/lib/notifications/notificationRegistry";
import type { EmailTemplateType } from "./domain";

export type EmailScenario = {
  id: string;
  title: string;
  audience: "USER" | "BUSINESS" | "ADMIN" | "GUEST" | "MIXED" | "UNKNOWN";
  trigger: string;
  policy: string;
  template: string;
  scenarioKey: string | null;
  studioType: EmailTemplateType | null;
  source: string;
  kind: "DIRECT" | "NOTIFICATION" | "PLAN" | "UNREGISTERED";
};

const direct = (
  id: string, title: string, audience: EmailScenario["audience"],
  trigger: string, policy: string, template: string, source: string,
  scenarioKey: string | null = null, studioType: EmailTemplateType | null = null,
): EmailScenario => ({ id, title, audience, trigger, policy, template, source, scenarioKey, studioType, kind: "DIRECT" });

export const DIRECT_EMAIL_SCENARIOS: readonly EmailScenario[] = [
  direct("VERIFY_EMAIL", "Подтверждение email", "USER", "Регистрация / повторный запрос", "Транзакционное; настройки транспорта", "React + override сценария", "src/server/auth/email-verification.ts", "VERIFY_EMAIL", "VERIFY_EMAIL"),
  direct("RESET_PASSWORD", "Восстановление пароля", "USER", "Запрос смены пароля", "Транзакционное; настройки транспорта", "React + override сценария", "src/server/auth/password-reset.ts", "RESET_PASSWORD", "RESET_PASSWORD"),
  direct("WELCOME_EMAIL", "Приветственное письмо", "USER", "Завершение регистрации", "Транзакционное; настройки транспорта", "React + override сценария", "src/server/email/send-welcome-email.ts", "WELCOME_EMAIL", "WELCOME"),
  direct("BUSINESS_INVITE", "Приглашение в команду бизнеса", "BUSINESS", "Создание / повтор приглашения", "Адрес приглашённого; настройки транспорта", "Email Studio + React fallback: business-invite", "src/server/business/businessInvite.service.ts", null, "BUSINESS_INVITE"),
  direct("FAMILY_INVITE", "Приглашение в семью", "USER", "Отправка семейного приглашения", "Выбранный канал и адрес приглашённого", "Email Studio + React fallback: family-invite", "src/server/family/ (delivery service; см. отчёт аудита)", null, "FAMILY_INVITE"),
  direct("MIGRATED_ACCOUNT_ACTIVATION", "Активация перенесённого аккаунта", "USER", "Запрос активации / разрешённая пакетная отправка", "Только PROD; пакетная отправка требует двух флагов", "Текст из кода", "src/server/auth/activationEmailDelivery.ts"),
  direct("WISHLIST_RELEASED", "Изменение бронирования подарка", "GUEST", "Автор освободил бронь", "Контактный email отличается от email аккаунта", "Текст из кода", "src/server/wishlist/wishlistNotify.ts"),
  direct("WISHLIST_THANKS", "Благодарность за подарок", "GUEST", "Автор отправил благодарность", "Контактный email отличается от email аккаунта", "Текст из кода", "src/server/wishlist/wishlistNotify.ts"),
  direct("BROADCAST_EMAIL", "Рассылка администратора", "MIXED", "Запуск рассылки по email", "Адресат / согласие для маркетинга / дедупликация", "Текст рассылки из кода", "src/server/services/admin/broadcastDelivery.service.ts"),
];

const legacy = Object.values(NOTIFICATION_REGISTRY).map((entry): EmailScenario => ({
  id: `NOTIFICATION:${entry.type}`,
  title: entry.type === "PLAN_TOMORROW_DIGEST" ? `${entry.label} (legacy тип)` : entry.label,
  audience: entry.audience,
  trigger: entry.description,
  policy: (entry.defaultChannels.email ? "EMAIL по умолчанию включён" : "EMAIL по умолчанию выключен") +
    (entry.type === "RECOMMENDATION" ? "; дополнительно действует флаг рекомендаций" : "") +
    "; возможны персональные настройки" +
    (entry.type === "PLAN_TOMORROW_DIGEST" ? "; не путать с отдельным сценарием REMINDER" : ""),
  template: "Шаблон сценария + HTML-обёртка",
  scenarioKey: entry.type,
  studioType: null,
  source: "src/server/services/notificationDelivery.service.ts",
  kind: "NOTIFICATION",
}));

const plan = (["PLAN_EVENT_2H_BEFORE", "PLAN_TOMORROW_DIGEST"] as const).map((key): EmailScenario => ({
  id: `PLAN:${key}`,
  title: key === "PLAN_EVENT_2H_BEFORE" ? "Напоминание о событии в плане" : "План на завтра (сценарий)",
  audience: "USER",
  trigger: NOTIFICATION_SCENARIO_REGISTRY[key].description,
  policy: "Расписание и политика задания; настройки канала REMINDER",
  template: "Шаблон сценария + HTML-обёртка",
  scenarioKey: key,
  studioType: null,
  source: "src/server/notifications/email-delivery.ts",
  kind: "PLAN",
}));

const unregistered = Object.values(NotificationType)
  .filter((type) => !NOTIFICATION_REGISTRY[type])
  .map((type): EmailScenario => ({
    id: `NOTIFICATION:${type}`,
    title: type,
    audience: "UNKNOWN",
    trigger: "Тип сохранения уведомления; рабочий триггер требует отдельной проверки",
    policy: "EMAIL по умолчанию выключен; возможны персональные настройки",
    template: "Кодовый fallback; шаблон сценария не зарегистрирован",
    scenarioKey: null,
    studioType: null,
    source: "src/server/services/notificationDelivery.service.ts",
    kind: "UNREGISTERED",
  }));

export const EMAIL_SCENARIO_REGISTRY: readonly EmailScenario[] = [...DIRECT_EMAIL_SCENARIOS, ...plan, ...legacy, ...unregistered];
