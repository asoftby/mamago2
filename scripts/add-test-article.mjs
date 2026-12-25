// Тестовые статьи «Журнала» для проверки дизайна. Только локальная база, не коммитить.
// Добавить: node scripts/add-test-article.mjs      Удалить: node scripts/add-test-article.mjs --remove
import { PrismaClient } from "@prisma/client";

process.loadEnvFile(".env");
const host = new URL(process.env.DATABASE_URL).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) throw new Error(`База не локальная (${host}), ничего не сделано.`);

const slug = "test-statya-dlya-dizaina";
const slugs = [slug, `${slug}-2`, `${slug}-3`, `${slug}-4`];
// Заголовок и обложка; первая статья — «Главное», остальные — строки ленты.
const variants = [
  ["Тест: как провести зимние выходные с детьми", "/intent-routes.webp"],
  ["Тест: куда сходить с ребёнком на каникулах", "/intent-classes.webp"],
  ["Тест: пять коротких прогулок рядом с домом", "/paint.webp"],
  ["Тест: как отметить детский день рождения", "/intent-birthday.webp"],
];
// Breaking News для ленты «как истории»: живут 14 дней.
const news = [
  ["Тест: открыли новый каток у дома", "/intent-routes.webp"],
  ["Тест: в театре добавили утренний спектакль", "/intent-birthday.webp"],
  ["Тест: бассейн меняет расписание", "/intent-classes.webp"],
  ["Тест: ярмарка выходного дня в парке", "/paint.webp"],
  ["Тест: в библиотеке открыли игровую комнату", "/intent-routes.webp"],
];
const newsSlugs = news.map((_, index) => `test-novost-dlya-dizaina-${index + 1}`);
const prisma = new PrismaClient();
const block = (id, type, rest) => ({ id: `test-${id}`, type, ...rest });

try {
  if (process.argv.includes("--remove")) {
    const { count } = await prisma.article.deleteMany({ where: { slug: { in: [...slugs, ...newsSlugs] } } });
    console.log(count ? `Удалено тестовых статей: ${count}.` : "Тестовых статей нет.");
  } else {
    const categories = await prisma.eventCategory.findMany({
      where: { publicationType: "ARTICLE", isActive: true, archivedAt: null },
      orderBy: { nameRu: "asc" },
      take: 3,
      select: { id: true },
    });
    if (!categories.length) throw new Error("В локальной базе нет активных рубрик журнала, ничего не добавлено.");
    const data = {
      subtitle: "Пример материала для проверки вёрстки",
      excerpt: "Тестовый текст: прогулка, тёплый перерыв и одно спокойное занятие дома.",
      contentJson: { version: 1, blocks: [
        block(1, "intro", { text: "<p>Это тестовая статья. Она нужна, чтобы посмотреть, как выглядят заголовки, абзацы и цитата.</p>" }),
        block(2, "heading", { level: 2, text: "Прогулка" }),
        block(3, "text", { text: "<p>Выберите короткий маршрут рядом с домом и заранее договоритесь, где будете греться. Детям проще идти, когда есть понятная цель: найти самую большую ёлку или сосчитать гирлянды.</p>" }),
        block(4, "heading", { level: 2, text: "Тёплый перерыв" }),
        block(5, "text", { text: "<p>Возьмите термос и что-нибудь простое перекусить. Двадцать минут отдыха часто спасают весь день.</p>" }),
        block(6, "quote", { text: "Один хороший план лучше трёх, на которые не хватит сил." }),
        block(7, "heading", { level: 2, text: "Дома" }),
        block(8, "text", { text: "<p>Вечером оставьте одно спокойное занятие: настольную игру, рисование или книгу вслух.</p>" }),
      ] },
      authorLabel: "mamaGo (тест)",
      geoScope: "COUNTRY",
      status: "PUBLISHED",
      // false, чтобы появились чипы рубрик; база локальная.
      noindex: false,
    };
    for (const [index, [title, heroImage]] of variants.entries()) {
      const fields = { ...data, title, heroImage, featured: index === 0, categoryId: categories[index % categories.length].id };
      const found = await prisma.article.findFirst({ where: { slug: slugs[index] }, select: { id: true } });
      if (found) await prisma.article.update({ where: { id: found.id }, data: fields });
      else await prisma.article.create({ data: { ...fields, slug: slugs[index], publishedAt: new Date(Date.now() - index * 60_000) } });
    }
    for (const [index, [title, heroImage]] of news.entries()) {
      const publishedAt = new Date(Date.now() - index * 3_600_000);
      const fields = {
        ...data,
        title,
        heroImage,
        publicationType: "BREAKING_NEWS",
        subtitle: "__breaking_news__",
        excerpt: "Тестовая новость для проверки вёрстки.",
        contentJson: { version: 1, blocks: [block(1, "text", { text: "<p>Это тестовая новость. Она нужна, чтобы посмотреть ленту на главной и в Журнале.</p>" })] },
        publishedAt,
        expiresAt: new Date(publishedAt.getTime() + 14 * 24 * 3_600_000),
        featured: false,
      };
      const found = await prisma.article.findFirst({ where: { slug: newsSlugs[index] }, select: { id: true } });
      if (found) await prisma.article.update({ where: { id: found.id }, data: fields });
      else await prisma.article.create({ data: { ...fields, slug: newsSlugs[index] } });
    }
    console.log(`Готово: статей — ${variants.length}, новостей — ${news.length}. Откройте http://localhost:3000/blog/${slug}`);
  }
} finally {
  await prisma.$disconnect();
}
