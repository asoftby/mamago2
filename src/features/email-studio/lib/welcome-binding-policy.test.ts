import { test } from "node:test";
import assert from "node:assert/strict";
import { validateWelcomeBinding, type WelcomeBindingCandidate } from "./welcome-binding-policy";

const base = (): WelcomeBindingCandidate => ({
  publishedType: "WELCOME",
  subject: "Добро пожаловать, {{user.firstName}}!",
  preheader: null,
  template: { type: "WELCOME", status: "PUBLISHED" },
  blocksJson: { schemaVersion: 1, blocks: [{ id: "cta", type: "cta", title: "", text: "", buttonLabel: "Открыть mamaGo", buttonUrl: "{{links.homeUrl}}" }] },
});

test("accepts a published welcome snapshot; draft edits do not change the snapshot", () => {
  const candidate = base();
  assert.ok(validateWelcomeBinding(candidate));
  candidate.template.status = "DRAFT";
  assert.ok(validateWelcomeBinding(candidate));
});

test("rejects unknown publication type, archived or incompatible parent", () => {
  assert.equal(validateWelcomeBinding({ ...base(), publishedType: null }), null);
  assert.equal(validateWelcomeBinding({ ...base(), publishedType: "CUSTOM" }), null);
  assert.equal(validateWelcomeBinding({ ...base(), template: { type: "WELCOME", status: "ARCHIVED" } }), null);
  assert.equal(validateWelcomeBinding({ ...base(), template: { type: "CUSTOM", status: "PUBLISHED" } }), null);
});

test("rejects security tokens, unsafe CTA and missing CTA", () => {
  assert.equal(validateWelcomeBinding({ ...base(), subject: "{{links.resetPasswordUrl}}" }), null);
  assert.equal(validateWelcomeBinding({ ...base(), subject: "Hello\nBcc: other@example.com" }), null);
  for (const buttonUrl of ["javascript:alert(1)", "https://example.com", "{{user.fullName}}", ""]) {
    assert.equal(validateWelcomeBinding({ ...base(), blocksJson: { schemaVersion: 1, blocks: [{ id: "cta", type: "cta", title: "", text: "", buttonLabel: "Open", buttonUrl }] } }), null);
  }
  assert.equal(validateWelcomeBinding({ ...base(), blocksJson: { schemaVersion: 1, blocks: [] } }), null);
});
