import assert from "node:assert/strict";
import { forgetGuestReviewForm, readGuestReviewForm, saveGuestReviewForm } from "./guestReviewForm";

const stored = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => { stored.set(key, value); },
  removeItem: (key: string) => { stored.delete(key); },
};

const form = {
  date: "2026-12-12", timeFrom: "15:00", timeTo: "18:00",
  children: "8", adults: "3", name: "Анна", phone: "+375291234567",
};
saveGuestReviewForm("minsk", form, 1000);
assert.deepEqual(readGuestReviewForm("minsk", 2000), form);
assert.equal(readGuestReviewForm("brest", 2000), null);
assert.ok([...stored.keys()].every((key) => key.startsWith("mamago:party-review:")), "swept on sign-out");
assert.equal(readGuestReviewForm("minsk", 1000 + 31 * 60 * 1000), null);
assert.equal(stored.size, 0, "an expired form is removed");
saveGuestReviewForm("minsk", form);
forgetGuestReviewForm("minsk");
assert.equal(readGuestReviewForm("minsk"), null);

console.log("guestReviewForm.test.ts: OK");
