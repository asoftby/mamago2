/** Russian plural form: [1 день, 2 дня, 5 дней]. */
export function pluralRu(n: number, forms: readonly [string, string, string]): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return forms[2];
  if (mod10 === 1) return forms[0];
  return mod10 >= 2 && mod10 <= 4 ? forms[1] : forms[2];
}
