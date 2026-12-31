import assert from "node:assert/strict";
import test from "node:test";
import { programSteps } from "./realCatalog";

test("программа превращается в шаги по строкам", () => {
  assert.deepEqual(programSteps({ program: "15:00 Встреча\n\n  15:30 Квест  \r\n" }), ["15:00 Встреча", "15:30 Квест"]);
  assert.deepEqual(programSteps({ program: 5 }), []);
  assert.deepEqual(programSteps(null), []);
});
