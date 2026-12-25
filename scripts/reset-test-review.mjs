// Возвращает карточку «Как вам …?» для пробного визита. Только локальная база, не коммитить.
// Запуск: node scripts/reset-test-review.mjs
import { PrismaClient } from "@prisma/client";

process.loadEnvFile(".env");
const host = new URL(process.env.DATABASE_URL).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) throw new Error(`База не локальная (${host}), ничего не сделано.`);

const prisma = new PrismaClient();
try {
  const { count } = await prisma.experience.deleteMany({ where: { sourcePlanItemId: "cmy0d12ul004gwsg1xfyv53ge" } });
  console.log(count ? "Готово: обновите страницу «Мой план»." : "Оценки уже нет: просто обновите страницу «Мой план».");
} finally {
  await prisma.$disconnect();
}
