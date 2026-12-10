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
