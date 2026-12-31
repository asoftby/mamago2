/** Ближайший день рождения: сколько исполнится и в каком месяце. Даты — календарные, без часовых поясов. */
export function upcomingBirthday(birthDate: string, now = new Date()): { turns: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(birthDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  if (month < 0 || month > 11) return null;
  const day = Number(match[3] ?? 1);
  const passed = now.getMonth() > month || (now.getMonth() === month && match[3] !== undefined && now.getDate() > day);
  const turns = now.getFullYear() + (passed ? 1 : 0) - year;
  return turns > 0 ? { turns, month } : null;
}
