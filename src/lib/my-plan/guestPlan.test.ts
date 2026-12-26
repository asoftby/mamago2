import assert from "node:assert/strict";

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  window: new EventTarget(),
});

async function main() {
  const { addToGuestPlan, readGuestPlan, removeFromGuestPlan, transferGuestPlan } = await import("./guestPlan");
  const entry = (activityId: string, date: string) => ({ activityId, date, timeSlotId: null });

  addToGuestPlan(entry("a", "2099-01-01"));
  addToGuestPlan(entry("a", "2099-02-01"));
  assert.deepEqual(readGuestPlan(), [entry("a", "2099-02-01")], "one event — one entry");
  addToGuestPlan(entry("old", "2000-01-01"));
  assert.equal(readGuestPlan().length, 1, "past entries are dropped");
  removeFromGuestPlan("a");
  assert.deepEqual(readGuestPlan(), []);

  addToGuestPlan(entry("a", "2099-01-01"));
  globalThis.fetch = (async () => new Response("{}", { status: 500 })) as typeof fetch;
  await transferGuestPlan();
  assert.equal(readGuestPlan().length, 1, "kept after a server error");
  addToGuestPlan(entry("b", "2099-01-02"));
  globalThis.fetch = (async (_url: string, init: RequestInit) =>
    new Response("{}", { status: String(init.body).includes('"a"') ? 500 : 200 })) as typeof fetch;
  await transferGuestPlan();
  assert.deepEqual(readGuestPlan(), [entry("a", "2099-01-01")], "one failing entry does not block the others");
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  await transferGuestPlan();
  assert.equal(readGuestPlan().length, 0, "removed after transfer");
  console.log("guestPlan: OK");
}
void main();
