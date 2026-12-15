# Business bookings inbox — UI (second PR)

UI поверх серверной части из `bookings-inbox-server-pr.md`. Страница `/business/bookings`.

## Что в интерфейсе

- Переключатель «Входящие / Календарь». По умолчанию — входящие; календарь (старый вид) открывается
  по `?view=calendar`, а также по любым старым параметрам `?status=`, `?date=`, `?id=`, `?sort=`.
- Входящие читают `?tab=action|upcoming|customer|archive` и `?kind=all|standard|party`
  (нативные значения bucket тоже принимаются). Ссылка уведомления
  `/business/bookings?tab=action&kind=party` открывает «Требуют действий» → «Праздники».
- «Требуют действий»: сначала «Клиент ждёт», ниже «Закройте прошедшие». Пусто → «Всё обработано» + ближайшие.
- Действия:
  - PARTY SENT: reply with the quote via /respond.
  - PARTY AWAITING_RECONFIRM: choose available BookingUnit from GET /units and confirm it
    via POST /confirm (depends on PR #660), or send revised terms via /respond.
  - The confirmation operation rechecks availability inside a DB transaction.
    No eligible unit means NO confirmed booking.
  - PARTY истёкшее предложение → продлить (≤24 ч, не позже чем за час до праздника) или закрыть
    (`POST .../resolve`);
  - STANDARD прошедший визит → «Состоялся / Не состоялся» (`POST /api/business/bookings/{id}/outcome`);
  - STANDARD NEW и остальные → отдельная карточка по `GET /api/business/bookings/[id]`
    с проверкой `businessId` и `kind=STANDARD`, без ограничения в 200 записей календаря.

  Important: /respond creates a new QUOTED proposal; it does not confirm a booking.
  The real confirmation UI invokes the separate /confirm endpoint from PR #660.
- PARTY: контакты родителя нигде не показываются (в API инбокса их нет).
- Бейдж пункта меню «Записи и заказы» = `menuBadge` (только «Клиент ждёт»), обновляется при заходе,
  раз в минуту и после действий.

## Уведомления бизнесу

Раньше события бизнеса удерживались до переменной `BUSINESS_BOOKINGS_INBOX_UI=true`. Инбокс выпущен,
поэтому переменная больше не используется: события уходят сразу, а устаревшие (заявка уже закрыта или
отвечена) закрываются без уведомления. См. `docs/birthday/party-outbox-scheduler.md`.

## Проверки и ограничения

- Запустить `pnpm test:business-inbox-ui`, который входит в `pnpm test:responsive-business` (CI).
- Провести проверку на DEV с реальными и 200+ STANDARD заявками, пустыми фильтрами,
  сменой вкладок при медленном соединении и кросс-бизнес изоляцией.
- Demo/seed из старого PR #561 **не переносился**, никакие тестовые учётные данные или DB seed
  не попадают в эту ветку.
- Названия вкладок соответствуют серверным buckets, но перед активацией релиза
  требуют сверки с утверждённым UX.


## Release prerequisites

- PR #660 is required before this client can call /units and /confirm.
- Parent acceptance, business confirmation (site and Telegram) and the fixed-price auto-confirmation
  additionally require PARTY_CONFIRMATION_ENABLED=true, enforced server-side in
  `src/server/birthday/partyConfirmationFlag.ts` (503 when off; a fixed-price reply then stays QUOTED).
- The flag defaults to false and must be enabled only after DEV smoke.
- Do not deploy the client with active confirmation buttons before its server endpoints.
