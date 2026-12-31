/** «youtu.be/x» → «https://youtu.be/x»; всё, что не похоже на адрес без протокола, не трогаем. */
export function withHttps(raw: string): string {
  const value = raw.trim();
  return /^[\w-]+(\.[\w-]+)+(\/|$)/.test(value) ? `https://${value}` : value;
}
