export type CommentStatus = "published" | "pending" | "rejected" | "hidden";

export interface Comment {
  id: string;
  name: string;
  /** Подпись времени: «8 дн.», «2 нед.», «сейчас». */
  time: string;
  text: string;
  hearts: number;
  status: CommentStatus;
  /** Представитель места. */
  rep?: boolean;
  /** Автор самой публикации: сервер ставит по владельцу материала. */
  owner?: boolean;
  replies: Comment[];
}

export type CommentSort = "useful" | "new";

/** Путь от первого вопроса до комментария включительно; null, если такого нет. */
export function findPath(list: Comment[], id: string): Comment[] | null {
  for (const item of list) {
    if (item.id === id) return [item];
    const rest = findPath(item.replies, id);
    if (rest) return [item, ...rest];
  }
  return null;
}

export function updateComment(list: Comment[], id: string, change: (item: Comment) => Comment): Comment[] {
  return list.map((item) =>
    item.id === id ? change(item) : { ...item, replies: updateComment(item.replies, id, change) },
  );
}

export function removeComment(list: Comment[], id: string): Comment[] {
  return list
    .filter((item) => item.id !== id)
    .map((item) => ({ ...item, replies: removeComment(item.replies, id) }));
}

export const publishedReplies = (item: Comment) => item.replies.filter((r) => r.status === "published");

function ageInDays(time: string): number {
  const n = Number.parseInt(time, 10) || 0;
  return time.includes("нед") ? n * 7 : n;
}

/** Свои ещё не опубликованные ответы всегда сверху, чтобы автор их видел. */
export function sortComments(list: Comment[], sort: CommentSort): Comment[] {
  const own = (c: Comment) => (c.status === "published" ? 0 : 1);
  return [...list].sort(
    (a, b) => own(b) - own(a) || (sort === "new" ? ageInDays(a.time) - ageInDays(b.time) : b.hearts - a.hearts),
  );
}

export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

export const initials = (name: string) =>
  name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();

const CONTACTS = /(\+?\d[\s\-()]*){7,}|https?:|www\.|\.(by|ru|com)\b|t\.me|@\w/i;
export const hasContacts = (text: string) => CONTACTS.test(text);

const LOOKALIKE: Record<string, string> = {
  a: "а", b: "в", c: "с", e: "е", h: "н", k: "к", m: "м", o: "о", p: "р", t: "т",
  x: "х", y: "у", i: "и", u: "и", "0": "о", "3": "з", ё: "е",
};

/** Слова фразы без уловок: латиница вместо кириллицы и пробелы между буквами. */
function words(text: string): string[] {
  const out: string[] = [];
  let spaced = "";
  for (const part of text.toLowerCase().split(/[\s.,!?*_-]+/)) {
    const word = [...part].map((ch) => LOOKALIKE[ch] ?? ch).join("").replace(/[^а-я]/g, "");
    if (word.length === 1) {
      spaced += word;
      continue;
    }
    if (spaced) out.push(spaced);
    spaced = "";
    if (word) out.push(word);
  }
  if (spaced) out.push(spaced);
  return out;
}

export function findStopWord(text: string, list: string[]): string | undefined {
  const parts = words(text);
  return list.find((stop) => {
    const [root] = words(stop);
    return root !== undefined && parts.some((part) => part.startsWith(root));
  });
}

/** Темы по словам из названия и рубрики; первая подходящая выигрывает. Свой пример добавляется одной строкой. */
const EXAMPLES: Array<[RegExp, string]> = [
  [/лагер|смен[аыу]/, "что взять ребёнку с собой на смену?"],
  [/(^| )дн[яеь]м? рождени|праздник|аниматор|квест/, "на какой возраст рассчитана программа?"],
  [/кружок|кружк|секци|заняти|школ|(^| )курс|урок/, "можно ли прийти на пробное занятие?"],
  [/кафе|ресторан|меню|рецепт|питани|завтрак|прикорм/, "есть ли детское меню и стульчики?"],
  [/спектакл|театр|концерт|шоу|кино|сеанс/, "с какого возраста будет интересно?"],
  [/здоров|врач|прививк|(^| )сна?( |$)|развити|воспитани|психолог/, "а как это было у вас?"],
  [/зим|мороз|холод|дожд/, "куда пойти, если на улице холодно?"],
  [/парк|прогул|зоопарк|ферм|усадьб|поездк|маршрут|выходн/, "удобно ли там с коляской?"],
];

/** Подсказка в новом сообщении: по контексту страницы, без запросов к серверу. */
export function questionExample(subject: "place" | "publication", context: string): string {
  const text = context.toLowerCase().replace(/ё/g, "е");
  const found = EXAMPLES.find(([topic]) => topic.test(text));
  return found?.[1] ?? (subject === "place" ? "где оставить коляску?" : "а вы уже пробовали?");
}
