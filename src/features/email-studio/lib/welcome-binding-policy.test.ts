import { test } from "node:test";
import assert from "node:assert/strict";
import { validateWelcomeBinding, validateScenarioBinding, SCENARIO_TEMPLATE, type WelcomeBindingCandidate } from "./welcome-binding-policy";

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

test("auth scenarios only allow their own secret link in a CTA", () => {
  for (const scenario of ["VERIFY_EMAIL", "RESET_PASSWORD", "BUSINESS_INVITE", "FAMILY_INVITE"] as const) {
    const { type, cta } = SCENARIO_TEMPLATE[scenario];
    const secret = "{{" + cta + "}}";
    const button = { id: "cta", type: "cta", title: "", text: "", buttonLabel: "Open", buttonUrl: secret };
    const candidate = (blocks: unknown[], subject = "Access", preheader: string | null = null) => ({
      publishedType: type, template: { type, status: "PUBLISHED" }, subject, preheader,
      blocksJson: { schemaVersion: 1, blocks },
    });
    assert.ok(validateScenarioBinding(scenario, candidate([button])));
    assert.equal(validateWelcomeBinding(candidate([button])), null);
    assert.equal(validateScenarioBinding(scenario, candidate([button], secret)), null);
    assert.equal(validateScenarioBinding(scenario, candidate([button], "Access", secret)), null);
    assert.equal(validateScenarioBinding(scenario, candidate([button, { id: "text", type: "text", content: secret }])), null);
    for (const patch of [
      { title: secret }, { text: secret }, { buttonLabel: secret }, { buttonUrl: "https://evil.invalid/" + secret },
      { buttonUrl: "{{links.homeUrl}}" }, { buttonUrl: "" },
      { buttonUrl: scenario === "VERIFY_EMAIL" ? "{{links.resetPasswordUrl}}" : "{{links.verifyEmailUrl}}" },
      { buttonUrl: scenario === "BUSINESS_INVITE" ? "{{links.familyInviteUrl}}" : "{{links.businessInviteUrl}}" },
    ]) assert.equal(validateScenarioBinding(scenario, candidate([{ ...button, ...patch }])), null);
    assert.equal(validateScenarioBinding(scenario, candidate([button, { id: "image", type: "hero", title: "", text: "", buttonLabel: "", buttonUrl: "", align: "center", imageUrl: "https://evil.invalid/" + secret }])), null);
    assert.equal(validateScenarioBinding(scenario, candidate([button, { id: "header", type: "header", brandText: "mamaGo", brandHref: secret }])), null);
    assert.equal(validateScenarioBinding(scenario, candidate([button, { id: "footer", type: "footer", supportEmail: secret, showUnsubscribe: false }])), null);
  }
});

test("invite fields are scoped to their corresponding scenario", () => {
  for (const scenario of ["BUSINESS_INVITE", "FAMILY_INVITE", "VERIFY_EMAIL"] as const) {
    const { type, cta } = SCENARIO_TEMPLATE[scenario];
    const candidate = (subject: string) => ({
      publishedType: type, template: { type, status: "PUBLISHED" }, subject, preheader: null,
      blocksJson: { schemaVersion: 1, blocks: [{ id: "cta", type: "cta", title: "", text: "", buttonLabel: "Open", buttonUrl: "{{" + cta + "}}" }] },
    });
    assert.equal(Boolean(validateScenarioBinding(scenario, candidate("{{invite.inviterName}}"))), scenario !== "VERIFY_EMAIL");
    for (const field of ["businessName", "expiresInDays"]) {
      assert.equal(Boolean(validateScenarioBinding(scenario, candidate("{{invite." + field + "}}"))), scenario === "BUSINESS_INVITE");
    }
    assert.equal(validateScenarioBinding(scenario, candidate("{{user.fullName}}")), null);
  }
});
