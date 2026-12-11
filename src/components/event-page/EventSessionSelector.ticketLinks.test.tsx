import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { EventSessionSelector } from "./EventSessionSelector";

test("session cards show their own purchase URLs, inherit the common URL, and hide closed sales", () => {
  const html = renderToStaticMarkup(<EventSessionSelector
    sessions={[
      { id: "one", startsAt: "2027-01-01T10:00:00Z", purchaseUrl: "https://tickets.example/one" },
      { id: "two", startsAt: "2027-01-01T12:00:00Z" },
      { id: "three", startsAt: "2027-01-01T14:00:00Z", purchaseUrl: "https://tickets.example/closed", purchaseClosed: true },
    ]}
    selectedId="one"
    onSelect={() => {}}
    purchaseUrl="https://tickets.example/general"
  />);
  assert.deepEqual([...html.matchAll(/href="(https:\/\/tickets\.example\/[^"]+)"/g)].map((m) => m[1]), [
    "https://tickets.example/one", "https://tickets.example/general",
  ]);
});

test("session rows without a bookable slot retain plan actions but do not offer booking", () => {
  const html = renderToStaticMarkup(<EventSessionSelector
    sessions={[
      { id: "available", startsAt: "2027-01-01T08:00:00Z", title: "Available session" },
      { id: "unavailable", startsAt: "2027-01-01T10:30:00Z", title: "Unavailable session" },
    ]}
    selectedId="available"
    onSelect={() => {}}
    onBook={() => {}}
    getBookableSlotId={(session) => session.id === "available" ? session.id : undefined}
  />);
  assert.match(html, /Available session[\s\S]*Записаться[\s\S]*Unavailable session/);
  assert.equal((html.match(/Записаться/g) ?? []).length, 1);
  assert.equal((html.match(/Добавить в план/g) ?? []).length, 2);
});
