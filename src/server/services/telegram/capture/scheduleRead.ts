import type { PrismaClient } from "@prisma/client";
import { activePlanScopeFor, childScopeFor } from "@/server/family/familyAccess";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { escapeHtml } from "@/server/notifications/template-render-core";

const tz = "Europe/Minsk";
export function parseScheduleRead(text: string): { child: string | null; next: boolean } | null {
  const match = /^(?:покажи|показать)\s+(?:м[оё]й\s+план|расписание)(?:\s+([\p{L}-]+))?\s+на\s+(?:(эту|следующую)\s+)?неделю[.!?]?$/iu.exec(text.trim());
  return match ? { child: match[1] ?? null, next: match[2]?.toLowerCase() === "следующую" } : null;
}
export function scheduleWeek(now: Date, next: boolean) {
  const date = new Date(getLocalDateKey(now, tz) + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7 + (next ? 7 : 0));
  const from = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() + 6);
  return { from, to: date.toISOString().slice(0, 10) };
}
const clean = (s: string) => escapeHtml(s.replace(/\s+/gu, " ").trim());
const normalize = (s: string) => s.toLowerCase().replace(/ё/gu, "е");
const stem = (s: string) => normalize(s).replace(/[аяеьиуыю]$/u, "");
const alias = (s: string) => /^(степан|степа|степу|степы|степе|степана|степану|степане)$/u.test(normalize(s)) ? "степан" : stem(s);
export async function readPilotSchedule(db: PrismaClient, userId: string, text: string, now = new Date()): Promise<string | null> {
  const request = parseScheduleRead(text);
  if (!request) return null;
  let childId: string | undefined;
  let name = "Мой план";
  if (request.child) {
    const children = await db.child.findMany({ where: await childScopeFor(userId), select: { id: true, name: true } });
    const exact = children.filter(c => normalize(c.name ?? "") === normalize(request.child!));
    const matches = exact.length ? exact : children.filter(c => alias(c.name ?? "").length >= 3 && alias(c.name ?? "") === alias(request.child!));
    if (matches.length !== 1) return "Не удалось однозначно определить ребёнка. Повторите команду с именем из семейного профиля.";
    childId = matches[0]!.id;
    name = matches[0]!.name ?? "Расписание ребёнка";
  }
  const { from, to } = scheduleWeek(now, request.next);
  const items = await db.planItem.findMany({
    where: { AND: [await activePlanScopeFor(userId, db), { date: { gte: from, lte: to }, status: "CONFIRMED", cancelledAt: null, ...(childId ? { childId } : {}) }] },
    orderBy: [{ date: "asc" }, { startsAt: "asc" }, { id: "asc" }], take: 101,
    select: {
      date: true, startsAt: true, title: true, locationText: true, child: { select: { name: true } },
      activity: { select: { title: true } }, offer: { select: { title: true } },
      place: { select: { title: true } }, route: { select: { title: true } }, article: { select: { title: true } },
    },
  });
  const lines = ["<b>" + clean(name) + "</b>", from + " — " + to];
  if (!items.length) lines.push("", "На выбранную неделю записей нет.");
  let previous = "";
  const heading = new Intl.DateTimeFormat("ru-BY", { timeZone: tz, weekday: "long", day: "numeric", month: "long" });
  const clock = new Intl.DateTimeFormat("ru-BY", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  for (const item of items) {
    if (item.date !== previous) { previous = item.date ?? ""; lines.push("", "<b>" + clean(heading.format(new Date(previous + "T12:00:00Z"))) + "</b>"); }
    lines.push((item.startsAt ? "<b>" + clock.format(item.startsAt) + "</b>" : "Без времени") + " — " + clean(item.title?.trim() || item.activity?.title || item.offer?.title || item.place?.title || item.route?.title || item.article?.title || "Запись в плане") + (!childId && item.child?.name ? " · " + clean(item.child.name) : ""));
    if (item.locationText) lines.push(clean(item.locationText));
  }
  const result = lines.join("\n");
  return items.length > 100 || result.length > 3900 ? "Расписание слишком объёмное для одного сообщения. Уточните имя ребёнка или откройте «Мой план» на сайте." : result;
}
