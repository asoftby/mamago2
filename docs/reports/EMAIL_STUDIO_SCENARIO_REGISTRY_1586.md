# Email Studio — реестр сценариев (этап A, #1586)

Аудит кода: transport EmailService/Resend, прямые вызовы, raw email, сценарии уведомлений, Prisma NotificationType и модель EmailTemplate. Реестр read-only, не участвует в отправке, не содержит PII.

## Прямые отправители (9)

| Код | Механизм шаблона | Источник |
| --- | --- | --- |
| VERIFY_EMAIL | NotificationTemplate override → React fallback | auth/email-verification.ts |
| RESET_PASSWORD | NotificationTemplate override → React fallback | auth/password-reset.ts |
| WELCOME_EMAIL | NotificationTemplate override → React fallback | email/send-welcome-email.ts |
| BUSINESS_INVITE | React business-invite | business/businessInvite.service.ts |
| FAMILY_INVITE | React family-invite | family/familyInviteDelivery.service.ts |
| MIGRATED_ACCOUNT_ACTIVATION | Кодовый текст, только PROD; self-service и ограниченный batch | auth/activationEmailDelivery.ts |
| WISHLIST_RELEASED | Кодовый текст, внешний контакт | wishlist/wishlistNotify.ts |
| WISHLIST_THANKS | Кодовый текст, внешний контакт | wishlist/wishlistNotify.ts |
| BROADCAST_EMAIL | Содержимое рассылки; маркетинг с согласием, отписка, учёт доставки | services/admin/broadcastDelivery.service.ts |

Источники относительно src/server. Тестовые отправки редактора и редактора сценариев — административная диагностика, не автоматические продуктовые письма.

## Уведомления и отдельная доставка плана

- 40 типов зарегистрированы в NOTIFICATION_REGISTRY: название, назначение, аудитория, каналы по умолчанию берутся из канонического реестра. Доставка использует настройки пользователя, для рекомендаций — дополнительную политику. Шаблон берётся из NotificationTemplate или NOTIFICATION_SCENARIO_REGISTRY и оборачивается в HTML.
- 17 значений NotificationType без определения в реестре отображаются отдельно: канал EMAIL выключен по умолчанию, возможна персональная настройка, штатный триггер и аудитория не подтверждены. Не считать их отправляемыми письмами.
- PLAN_EVENT_2H_BEFORE и PLAN_TOMORROW_DIGEST — отдельные плановые сценарии; используют политику задач и предпочтения REMINDER, собственные ключи шаблонов. Не смешивать с legacy типами.
- Legacy WELCOME и прямое WELCOME_EMAIL также не одно и то же.

Источники: src/lib/notifications/notificationRegistry.ts, src/server/services/notificationDelivery.service.ts, src/server/services/notification.service.ts, src/server/notifications/email-delivery.ts, prisma/schema.prisma.

## Сопоставление Email Studio

| Тип EmailTemplate | Действующий сценарий | Связь |
| --- | --- | --- |
| WELCOME | WELCOME_EMAIL | Семантическая, не runtime |
| VERIFY_EMAIL | VERIFY_EMAIL | Семантическая, не runtime |
| RESET_PASSWORD | RESET_PASSWORD | Семантическая, не runtime |
| PLAN_REMINDER | Нет однозначной связи | Тип редактора не равен политике REMINDER |
| WEEKLY_DIGEST | Не подтверждён | Нет однозначной связи по коду |
| PROMO_CAMPAIGN | Не подтверждён | Не подменяет broadcast delivery |
| CUSTOM | Нет фиксированного сценария | Произвольный тип |

EmailTemplate хранит редакторские шаблоны, версии и preview/test-send. Публикация в нём сейчас не меняет живой шаблон. NotificationTemplate — другая модель и действующий override. Реестр явно показывает это различие.

## Ограничения и следующий этап

Статический аудит не подтверждает наличие активных записей шаблонов или фактическую отправку в PROD. Для полного источника истины нужны снимки конфигурации/версий, журнал доставки без PII, верификация отдельных триггеров с владельцем и постепенная миграция на управляемые шаблоны с fallback. В plan email-delivery также следует отдельно проверить маркировку результата FAILED: не менять поведение в read-only PR.

PROD и PR #566 не изменяются.
