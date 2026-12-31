import { computeWholeFamilyPresetIds, MAX_ACTIVE_FAMILY_PERSONAS } from "./wholeFamilyPreset";
import type { FamilyPersona } from "./familyPersonaTypes";

/**
 * Выбор «Для кого ищем» живёт в cookie: сервер сразу собирает главную под него.
 * Прежний ключ localStorage читается только пока cookie ещё нет.
 */
export const SELECTED_PERSONAS_COOKIE = "mamago_who";
const LEGACY_KEY = "mamago:selectedPersonaIds";
const YEAR_SECONDS = 60 * 60 * 24 * 365;

export function parseSelectedPersonas(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Пустой выбор — свободный поиск; чужие и удалённые участники отбрасываются. */
export function normalizeSelectedPersonas(ids: string[], personas: FamilyPersona[], primaryId: string | null): string[] {
  const allowed = new Set(personas.map((persona) => persona.id));
  const filtered = ids.filter((id) => allowed.has(id));
  return filtered.length > MAX_ACTIVE_FAMILY_PERSONAS ? computeWholeFamilyPresetIds(personas, primaryId) : filtered;
}

export function readSelectedPersonas(): string[] {
  if (typeof document === "undefined") return [];
  const cookie = document.cookie.split("; ").find((part) => part.startsWith(SELECTED_PERSONAS_COOKIE + "="));
  if (cookie) return parseSelectedPersonas(cookie.slice(SELECTED_PERSONAS_COOKIE.length + 1));
  try {
    return parseSelectedPersonas(localStorage.getItem(LEGACY_KEY));
  } catch {
    return [];
  }
}

export function writeSelectedPersonas(ids: string[]) {
  if (typeof document === "undefined") return;
  document.cookie = `${SELECTED_PERSONAS_COOKIE}=${encodeURIComponent(JSON.stringify(ids))}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax`;
}

export function clearSelectedPersonas() {
  if (typeof document === "undefined") return;
  document.cookie = `${SELECTED_PERSONAS_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch { /* хранилище может быть недоступно */ }
}
