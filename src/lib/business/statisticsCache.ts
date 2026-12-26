/**
 * Ответы статистики на минуту в памяти вкладки: повторное открытие окна и переключение
 * периодов не нагружают сервер. Ошибки не запоминаются, перезагрузка страницы очищает всё.
 */
const TTL_MS = 60_000;
const cache = new Map<string, { until: number; body: unknown }>();

export async function fetchStatistics(url: string, { signal, reuse }: { signal?: AbortSignal; reuse: boolean }) {
  const hit = reuse ? cache.get(url) : undefined;
  if (hit && hit.until > Date.now()) return { ok: true, status: 200, body: hit.body };
  const response = await fetch(url, { credentials: "include", cache: "no-store", signal });
  const body: unknown = await response.json().catch(() => null);
  const ok = response.ok && body !== null;
  if (ok && reuse) cache.set(url, { until: Date.now() + TTL_MS, body });
  return { ok, status: response.status, body };
}

/** После действия, которое меняет цифры (запуск продвижения). */
export function clearStatisticsCache() {
  cache.clear();
}
