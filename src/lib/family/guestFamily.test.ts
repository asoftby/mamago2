import assert from "node:assert/strict";
import { test } from "node:test";
import { birthYearFor, guestPersonas, isSameChild, readGuestFamily, transferGuestFamily, writeGuestFamily } from "./guestFamily";

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

const kid = { id: "guest-1", name: "Соня", birthYear: 2019, birthMonth: 5 };

test("birth year follows full years and the birth month", () => {
  const now = new Date(2026, 4, 15);
  assert.equal(birthYearFor(7, 5, now), 2019);
  assert.equal(birthYearFor(7, 6, now), 2018);
  assert.equal(birthYearFor(0, 12, now), 2025);
});

test("guest personas: adult first, children carry the birth month", () => {
  const personas = guestPersonas({ kids: [kid], me: { name: "", preferenceSignalIds: [] } });
  assert.deepEqual(personas.map((p) => [p.kind, p.displayName, p.birthDate ?? null]), [["adult", "Вы", null], ["child", "Соня", "2019-05-01"]]);
});

test("same child is recognised by name and birth month", () => {
  assert.ok(isSameChild(kid, { name: " соня ", birthDate: "2019-05-20T00:00:00.000Z" }));
  assert.ok(!isSameChild(kid, { name: "Соня", birthDate: "2018-05-01" }));
});

test("transfer skips duplicates, keeps what the server rejected, never overwrites the profile", async () => {
  const calls: Array<[string, Record<string, unknown>]> = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push([url, body]);
    return { ok: body.name !== "Сбой" } as Response;
  }) as typeof fetch;

  writeGuestFamily({
    kids: [kid, { ...kid, id: "guest-2", name: "Степан" }, { ...kid, id: "guest-3", name: "Сбой" }],
    me: { name: "Алекс", preferenceSignalIds: ["p1"] },
  });
  await Promise.all([
    transferGuestFamily([{ name: "Соня", birthDate: "2019-05-01" }], { displayName: "Мама" }),
    transferGuestFamily([], {}),
  ]);

  assert.deepEqual(calls.map(([url, body]) => [url, body.name ?? body.preferenceSignalIds]), [
    ["/api/children", "Степан"],
    ["/api/children", "Сбой"],
    ["/api/auth/me", ["p1"]],
  ]);
  assert.equal(calls[2]![1].displayName, undefined);
  assert.deepEqual(readGuestFamily(), { kids: [{ ...kid, id: "guest-3", name: "Сбой" }], me: null });
});
