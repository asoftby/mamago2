// Тестовый диалог с клиентом для проверки «Сообщений». Только локальная база, не коммитить.
// Добавить: node scripts/add-test-dialog.mjs      Удалить: node scripts/add-test-dialog.mjs --remove
import { PrismaClient } from "@prisma/client";

process.loadEnvFile(".env");
const host = new URL(process.env.DATABASE_URL).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) throw new Error(`База не локальная (${host}), ничего не сделано.`);

const email = "demo-dialog@example.invalid";
const prisma = new PrismaClient();

try {
  // Удаление клиента убирает и его переписку (каскад), поэтому повторный запуск не плодит копии.
  await prisma.user.deleteMany({ where: { email } });
  if (process.argv.includes("--remove")) {
    console.log("Тестовый диалог удалён.");
  } else {
    const session = await prisma.session.findFirst({ where: { expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { userId: true } });
    const business = session && await prisma.business.findUnique({ where: { ownerUserId: session.userId }, select: { id: true } });
    if (!business) throw new Error("У вошедшего пользователя нет бизнеса. Войдите на http://localhost:3000.");
    const event = await prisma.activity.findFirst({ where: { businessId: business.id, status: "PUBLISHED" }, orderBy: { createdAt: "desc" }, select: { id: true, title: true } });
    if (!event) throw new Error("Нет опубликованного события. Сначала: node scripts/add-test-business.mjs --demo");

    const customer = await prisma.user.create({ data: { email, displayName: "Марина (тест)" } });
    const at = (minutesAgo) => new Date(Date.now() - minutesAgo * 60000);
    const messages = [
      ["CUSTOMER", "Здравствуйте! Подскажите, на ёлку можно прийти с малышом 2 лет?", 26 * 60],
      ["BUSINESS", "Здравствуйте! Конечно, для малышей есть отдельный уголок с подушками.", 25 * 60],
      ["CUSTOMER", "Отлично. А взрослому нужен отдельный билет?", 40],
      ["CUSTOMER", "Нас будет двое взрослых и двое детей.", 38],
    ];
    const thread = await prisma.directThread.create({
      data: { publicationType: "EVENT", activityId: event.id, businessId: business.id, customerUserId: customer.id,
        createdAt: at(26 * 60), lastMessageAt: at(38), lastMessageBy: "CUSTOMER" },
    });
    await prisma.directMessage.createMany({
      data: messages.map(([senderType, body, ago]) => ({
        threadId: thread.id, senderType, body, createdAt: at(ago),
        senderUserId: senderType === "CUSTOMER" ? customer.id : session.userId,
        readAt: ago > 60 ? at(ago - 30) : null,
      })),
    });
    console.log(`Готово: диалог по «${event.title}». Откройте http://localhost:3000/business/direct`);
  }
} finally {
  await prisma.$disconnect();
}
