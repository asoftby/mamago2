// Тестовый подтверждённый бизнес для проверки кабинета. Только локальная база, не коммитить.
// Добавить: node scripts/add-test-business.mjs      Удалить: node scripts/add-test-business.mjs --remove
// Берёт пользователя из последнего входа на сайт.
// Одобрить последнюю заявку «На проверке»: node scripts/add-test-business.mjs --approve
// Сделать свой бизнес ИП с именем «ИП ФИО»: node scripts/add-test-business.mjs --make-ip
// Одна тестовая запись на демо-ёлку: node scripts/add-test-business.mjs --booking
// Показать дашборд с данными (4 события с цифрами, 4 записи, место с 3 отзывами): node scripts/add-test-business.mjs --demo
// Убрать эти данные: node scripts/add-test-business.mjs --remove-demo
import { PrismaClient } from "@prisma/client";

process.loadEnvFile(".env");
const host = new URL(process.env.DATABASE_URL).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) throw new Error(`База не локальная (${host}), ничего не сделано.`);

const unp = "999999999";
const prisma = new PrismaClient();

try {
  if (process.argv.includes("--approve")) {
    // То же, что одобрение в админке (businessVerification.service → approve), но без уведомления.
    const business = await prisma.business.findFirst({ where: { verificationStatus: "PENDING" }, orderBy: { updatedAt: "desc" } });
    if (!business) throw new Error("Нет заявок «На проверке».");
    const now = new Date();
    const { id: businessId, ownerUserId: userId } = business;
    await prisma.$transaction([
      prisma.business.update({
        where: { id: businessId },
        data: { verificationStatus: "APPROVED", status: "APPROVED", operationalStatus: "ACTIVE", isVerified: true, approvedAt: now, reviewedAt: now, rejectedAt: null },
      }),
      prisma.businessVerificationLog.create({
        data: { businessId, statusFrom: "PENDING", statusTo: "APPROVED", note: "Одобрено локальным скриптом", reviewedByUserId: userId },
      }),
      prisma.businessMember.upsert({
        where: { businessId_userId: { businessId, userId } },
        create: { businessId, userId, role: "OWNER" },
        update: { role: "OWNER", isActive: true },
      }),
    ]);
    console.log(`Одобрено: «${business.name}». Откройте http://localhost:3000/business/dashboard`);
  } else if (process.argv.includes("--make-ip")) {
    // Бизнес того, кто вошёл последним: форма «ИП» и имя «ИП ФИО».
    const session = await prisma.session.findFirst({ where: { expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { userId: true } });
    const business = session && await prisma.business.findUnique({ where: { ownerUserId: session.userId }, select: { id: true, legalName: true } });
    if (!business?.legalName) throw new Error("У вошедшего пользователя нет бизнеса с ФИО. Войдите на http://localhost:3000.");
    const name = `ИП ${business.legalName.replace(/^\s*(ИП|Индивидуальный предприниматель)\s+/i, "").trim()}`;
    await prisma.business.update({ where: { id: business.id }, data: { name, subjectType: "SOLE_PROPRIETOR" } });
    console.log(`Теперь: «${name}». Обновите страницу кабинета.`);
  } else if (process.argv.includes("--booking")) {
    // Одна запись на сеанс демо-ёлки, чтобы проверить окно участников. Остальные данные не трогаются.
    const session = await prisma.session.findFirst({ where: { expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { userId: true } });
    const business = session && await prisma.business.findUnique({ where: { ownerUserId: session.userId }, select: { id: true } });
    const event = business && await prisma.activity.findFirst({
      where: { businessId: business.id, slug: { startsWith: "demo-dash-0-" } },
      select: { id: true, title: true, sessions: { where: { withdrawnAt: null, startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, take: 1, select: { id: true, startsAt: true } } },
    });
    if (!event?.sessions[0]) throw new Error("Нет демо-ёлки с будущим сеансом. Сначала: node scripts/add-test-business.mjs --demo");
    const minsk = new Date(event.sessions[0].startsAt.getTime() + 3 * 3600000).toISOString();
    // Группа до 10 взрослых и 15 детей, чтобы было видно заполненность.
    await prisma.activity.update({ where: { id: event.id }, data: { bookingEnabled: true, bookingMode: "USE_PUBLICATION_SLOTS",
      // Сеанс в расписании нужен, чтобы заявку можно было подтвердить. Минск — UTC+3.
      scheduleJson: { eventSeatMode: "SEPARATE", adultSeatCapacity: 10, childSeatCapacity: 15, participationMode: "time-slots",
        timeSlots: { dates: [{ isoDate: minsk.slice(0, 10), slots: [{ startTime: minsk.slice(11, 16) }] }] } } } });
    const customerPhone = "+375290000100";
    await prisma.bookingRequest.deleteMany({ where: { activityId: event.id, customerPhone: { in: [customerPhone, "+375290000101"] } } });
    await prisma.bookingRequest.create({
      data: { businessId: business.id, publicationType: "EVENT", activityId: event.id, selectedSessionId: event.sessions[0].id,
        status: "CONFIRMED", customerName: "Анна Тестовая", customerPhone, adultsCount: 2, childrenCount: 1 },
    });
    // Вторая ждёт ответа: на ней проверяется подтверждение из окна участников.
    await prisma.bookingRequest.create({
      data: { businessId: business.id, publicationType: "EVENT", activityId: event.id, selectedSessionId: event.sessions[0].id,
        status: "NEW", customerName: "Ольга Тестовая", customerPhone: "+375290000101", adultsCount: 1, childrenCount: 2 },
    });
    console.log(`Добавлены две записи на «${event.title}», одна ждёт подтверждения. Обновите http://localhost:3000/business/events`);
  } else if (process.argv.includes("--demo") || process.argv.includes("--remove-demo")) {
    const session = await prisma.session.findFirst({ where: { expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { userId: true } });
    const business = session && await prisma.business.findUnique({ where: { ownerUserId: session.userId }, select: { id: true, name: true } });
    if (!business) throw new Error("У вошедшего пользователя нет бизнеса. Войдите на http://localhost:3000.");

    // Сначала убираем прошлые демо-данные, чтобы повторный запуск не плодил копии.
    const old = (await prisma.activity.findMany({ where: { businessId: business.id, slug: { startsWith: "demo-dash-" } }, select: { id: true } })).map((a) => a.id);
    await prisma.bookingRequest.deleteMany({ where: { businessId: business.id, activityId: { in: old } } });
    await prisma.userEvent.deleteMany({ where: { sessionId: "demo-dash", entityId: { in: old } } });
    await prisma.activity.deleteMany({ where: { id: { in: old } } });
    await prisma.place.deleteMany({ where: { ownerBusinessId: business.id, slug: { startsWith: "demo-dash-" } } });

    if (process.argv.includes("--remove-demo")) {
      console.log("Демо-данные убраны.");
    } else {
      const covers = (await prisma.activity.findMany({ where: { coverImageUrl: { not: null }, NOT: { coverImageUrl: "/placeholder.jpg" } }, select: { coverImageUrl: true }, take: 4 })).map((a) => a.coverImageUrl);
      const demo = [
        ["Новогодняя ёлка в лофте", "PUBLISHED", { CARD_VIEW: 1900, DETAIL_OPEN: 320, PLAN_ADD: 18, SAVE: 11, CTA_CLICK: 7 }],
        ["Мастер-класс по ёлочным игрушкам", "PUBLISHED", { CARD_VIEW: 900, DETAIL_OPEN: 145, PLAN_ADD: 9, SAVE: 6, CTA_CLICK: 4 }],
        ["Кукольный театр «Снежная сказка»", "PUBLISHED", { CARD_VIEW: 420, DETAIL_OPEN: 61, PLAN_ADD: 3, SAVE: 2, CTA_CLICK: 1 }],
        ["Зимний квест", "NEEDS_REVISION", {}],
      ];
      // Город нужен, чтобы в окне продвижения была отмечена область публикации.
      const city = await prisma.city.findFirst({ where: { slug: "minsk" }, select: { id: true } });
      const soon = (i) => new Date(Date.now() + (i + 3) * 86400000);
      const events = [];
      for (const [i, [title, status, counts]] of demo.entries()) {
        const event = await prisma.activity.create({
          data: { title, status, slug: `demo-dash-${i}-${Date.now()}`, type: "EVENT", scheduleMode: "ONE_TIME", shortDesc: title, businessId: business.id, ownerUserId: session.userId, coverImageUrl: covers[i] ?? null, cityId: city?.id ?? null, priceMode: "FROM", priceFrom: 15,
            // Будущий сеанс, чтобы опубликованное событие было в афише и его можно было продвигать.
            ...(status === "PUBLISHED" ? { nextOccurrenceAt: soon(i), sessions: { create: [{ startsAt: soon(i) }] } } : {}) },
        });
        events.push(event);
        const rows = Object.entries(counts).flatMap(([eventType, n]) =>
          Array.from({ length: n }, (_, k) => ({
            eventType, entityType: "EVENT", entityId: event.id, sessionId: "demo-dash",
            // Часть людей заходит повторно; открытия растянуты по неделе.
            anonymousId: `demo-${Math.floor(k * 0.7)}`,
            createdAt: new Date(Date.now() - (k % 7) * 86400000),
            ...(eventType === "CTA_CLICK" ? { meta: { targetAction: ["call", "buy", "website"][k % 3] } } : {}),
          })));
        // Прошлая неделя, чтобы было с чем сравнить.
        rows.push(...Array.from({ length: Math.round((counts.DETAIL_OPEN ?? 0) * 0.8) }, (_, k) => ({
          eventType: "DETAIL_OPEN", entityType: "EVENT", entityId: event.id, sessionId: "demo-dash",
          anonymousId: `demo-old-${k}`, createdAt: new Date(Date.now() - (7 + (k % 7)) * 86400000),
        })));
        if (rows.length) await prisma.userEvent.createMany({ data: rows });
      }
      const bookings = [["Анна", "NEW", 0], ["Ирина", "NEW", 1], ["Ольга", "CONFIRMED", 0], ["Дмитрий", "CONFIRMED", 2]];
      for (const [i, [customerName, status, event]] of bookings.entries()) {
        await prisma.bookingRequest.create({
          data: { businessId: business.id, publicationType: "EVENT", activityId: events[event].id, status, customerName, customerPhone: `+37529000000${i}`, childrenCount: 1, requestedDate: new Date(Date.now() + (i + 2) * 86400000), requestedTime: "11:00" },
        });
      }
      // Рекламный баланс для проверки платного продвижения.
      await prisma.billingAccount.upsert({
        where: { businessId: business.id },
        create: { businessId: business.id, depositBalance: 40 },
        update: { depositBalance: 40 },
      });
      const place = await prisma.place.create({
        data: { title: "Студия «Ёлка»", shortDesc: "Тестовое место", slug: `demo-dash-place-${Date.now()}`, status: "PUBLISHED", ownerBusinessId: business.id, createdByUserId: session.userId },
      });
      const reviews = [
        ["Марина", 5, "Дети в восторге! Тепло, уютно, ведущие внимательные. Обязательно придём ещё раз на масленицу."],
        ["Сергей", 4, "Всё понравилось, но начали на десять минут позже."],
        ["Екатерина", 5, "Отличный мастер-класс, игрушку забрали домой."],
      ];
      for (const [i, [authorName, rating, text]] of reviews.entries()) {
        const at = new Date(Date.now() - (i + 1) * 86400000);
        await prisma.placeReview.create({ data: { placeId: place.id, source: "MAMAGO", authorName, rating, text, publishedAt: at, createdAt: at } });
      }
      console.log(`Добавлено для «${business.name}»: 4 события, 4 записи, место и 3 отзыва. Обновите http://localhost:3000/business/dashboard`);
    }
  } else if (process.argv.includes("--remove")) {
    const { count } = await prisma.business.deleteMany({ where: { unp } });
    console.log(count ? "Тестовый бизнес удалён." : "Тестового бизнеса нет.");
  } else {
    const session = await prisma.session.findFirst({
      where: { expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { userId: true, user: { select: { email: true } } },
    });
    if (!session) throw new Error("Нет активного входа. Сначала войдите на http://localhost:3000.");
    const { userId } = session;
    const owned = await prisma.business.findUnique({ where: { ownerUserId: userId }, select: { unp: true, name: true } });
    if (owned && owned.unp !== unp) throw new Error(`У этого аккаунта уже есть бизнес «${owned.name}», ничего не изменено.`);
    const state = {
      verificationStatus: "APPROVED",
      status: "APPROVED",
      isVerified: true,
      approvedAt: new Date(),
    };
    const business = await prisma.business.upsert({
      where: { ownerUserId: userId },
      update: state,
      create: { ...state, ownerUserId: userId, unp, name: "Тест: студия для проверки", legalName: "Тестовый бизнес", subjectType: "COMPANY" },
    });
    await prisma.businessMember.upsert({
      where: { businessId_userId: { businessId: business.id, userId } },
      update: { role: "OWNER", isActive: true },
      create: { businessId: business.id, userId, role: "OWNER" },
    });
    console.log(`Готово для ${session.user.email}. Откройте http://localhost:3000/business/dashboard`);
  }
} finally {
  await prisma.$disconnect();
}
