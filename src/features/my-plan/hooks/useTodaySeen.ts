"use client";

import { useSyncExternalStore } from "react";
import { getLocalDateKey } from "@/lib/date/localDateKey";

/**
 * Какие сегодняшние дела человек уже прочитал в уведомлениях. Это не уведомления из базы,
 * поэтому отметка живёт в этом браузере и только до конца дня.
 */
const KEY = "mg:today-seen";
const EMPTY: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
let cache: { raw: string; ids: ReadonlySet<string> } = { raw: "", ids: EMPTY };
/** Если хранилище недоступно, отметка держится до перезагрузки. */
let memory = "";

function read(): string {
  try {
    return window.localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

function snapshot(): ReadonlySet<string> {
  const today = getLocalDateKey();
  const raw = `${today}|${read()}`;
  if (raw === cache.raw) return cache.ids;
  const [date, ...ids] = read().split("|");
  cache = { raw, ids: date === today ? new Set(ids) : EMPTY };
  return cache.ids;
}

export function markTodaySeen(ids: string[]) {
  memory = [getLocalDateKey(), ...new Set([...snapshot(), ...ids])].join("|");
  try {
    window.localStorage.setItem(KEY, memory);
  } catch {
    // Приватный режим: хватит памяти.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useTodaySeen() {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}
