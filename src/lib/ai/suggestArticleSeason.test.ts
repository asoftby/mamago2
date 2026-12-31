import assert from "node:assert/strict";
import test from "node:test";
import { suggestArticleSeason } from "./suggestArticleSeason";
import type { OpenRouterClient } from "./openrouterClient";

const input = { title: "Ёлки", text: "x".repeat(20_000), occasions: [{ id: "ny", name: "Новый год" }] };
let sent = "";
const client = (answer: unknown) => ({
  chat: async (request: { userParts: Array<{ text?: string }> }) => {
    sent = request.userParts[0].text ?? "";
    return { ok: true, content: typeof answer === "string" ? answer : JSON.stringify(answer) };
  },
}) as unknown as OpenRouterClient;
const base = { kind: "SEASONAL", occasionId: "ny", confidence: 0.9, reason: "Новогодние ёлки" };

test("accepts an occasion from the calendar and caps the text", async () => {
  const result = await suggestArticleSeason(input, client(base), "m");
  assert.equal(result.ok && result.suggestion.occasionId, "ny");
  assert.equal(JSON.parse(sent).text.length, 6_000);
});

test("drops invented occasions and occasions on non-seasonal answers", async () => {
  const invented = await suggestArticleSeason(input, client({ ...base, occasionId: "made-up" }), "m");
  assert.equal(invented.ok && invented.suggestion.occasionId, null);
  const evergreen = await suggestArticleSeason(input, client({ ...base, kind: "EVERGREEN" }), "m");
  assert.equal(evergreen.ok && evergreen.suggestion.occasionId, null);
});

test("malformed answers are an error, not a suggestion", async () => {
  for (const answer of ["not json", { ...base, confidence: 7 }, { ...base, kind: "OTHER" }]) {
    assert.deepEqual(await suggestArticleSeason(input, client(answer), "m"), { ok: false, code: "INVALID_RESPONSE" });
  }
});
