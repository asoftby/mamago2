import assert from "node:assert/strict";
import { test } from "node:test";
import NodeModule from "node:module";
import { NextRequest, NextResponse } from "next/server";

// This test must never write to a non-disposable database or invoke real Resend.
assert.equal(process.env.WELCOME_BINDING_TEST_ISOLATED, "1");
const url = new URL(process.env.DATABASE_URL ?? "");
assert.equal(url.hostname, "127.0.0.1");
assert.ok(["/gate", "/push_gate_test"].includes(url.pathname));
process.env.RESEND_API_KEY = "re_test_only";
process.env.EMAIL_FROM = "sender@example.invalid";
process.env.EMAIL_REPLY_TO = "support@example.invalid";
process.env.EMAIL_DEBUG_REDIRECT_TO = "debug@example.invalid";
process.env.APP_PUBLIC_URL = "https://mamago.by";
process.env.EMAIL_ENABLED = "true";

const sends: Array<Record<string, unknown>> = [];
let rejectSend = false;
let authorized = false;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const loader = NodeModule as any;
const originalLoad = loader._load;
loader._load = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return {};
  if (request === "resend") throw new Error("Real Resend must not be loaded");
  if (request === "./resend-client") return { getResendClient: () => ({ emails: {
    send: async (payload: Record<string, unknown>) => {
      sends.push(payload);
      if (rejectSend) throw new Error("simulated uncertain transport outcome");
      return { data: { id: "synthetic" }, error: null };
    },
  } }) };
  if (request === "@/lib/auth/requireAdminApi") return {
    requireAdminApiUser: async () => authorized ? { id: "test-admin" } : NextResponse.json({ error: "Forbidden" }, { status: 403 }),
  };
  return originalLoad.apply(this, [request, ...rest]);
};

test("explicit transactional binding lifecycle, preview, admin guard and one transport attempt", async () => {
  const { prisma } = await import("@/lib/prisma");
  const { generateToken } = await import("@/lib/auth/crypto");
  const { generateInviteToken } = await import("@/server/family/familyInvitePure");
  const { getBusinessInvitePublicBaseUrl } = await import("@/features/email/lib/business-invite-url");
  const { shouldSendEmail } = await import("./email-sending-rules");
  const { createStarterTemplateDocument } = await import("@/features/email-studio/lib/domain");
  const { createTemplate, publishTemplate, updateTemplate, archiveTemplate, deleteTemplate } = await import("./email-template.service");
  const { getWelcomeBinding, setWelcomeBinding, getScenarioBinding } = await import("./welcome-binding.service");
  const { resolveWelcomeStudioEmail, resolveScenarioStudioEmail } = await import("./welcome-binding-render.service");
  const { emailService } = await import("@/features/email/server/email-service");
  const { GET, POST } = await import("@/app/api/admin/email-templates/welcome-binding/route");
  const ids: string[] = [];
  const input = { userName: "Аня <b>Тест</b>", ctaUrl: "https://mamago.by/me/plan" };
  const send = () => emailService.sendWelcomeEmail({ ...input, userId: "synthetic", to: "user@example.invalid" });
  const request = (versionId: string | null, expectedVersionId: string | null, headers: HeadersInit = {
    "content-type": "application/json", origin: "http://localhost", "sec-fetch-site": "same-origin",
  }) => new NextRequest(
    "http://localhost/api/admin/email-templates/welcome-binding",
    { method: "POST", headers, body: JSON.stringify({ versionId, expectedVersionId }) },
  );
  assert.equal(await getWelcomeBinding(), null, "scratch database must not contain a binding");
  try {
    assert.equal(await resolveWelcomeStudioEmail(input), null);
    await send();
    assert.equal(sends.length, 1);
    assert.ok(sends[0].react, "unbound delivery retains original renderer");
    const document = createStarterTemplateDocument("WELCOME");
    document.blocks = document.blocks.map((block) => block.type === "footer"
      ? { ...block, supportEmail: "{{brand.supportEmail}}" } : block);
    const template = await createTemplate({ type: "WELCOME", name: "Synthetic welcome", subject: "Привет, {{user.firstName}}", document });
    ids.push(template.id);
    const legacy = await prisma.emailTemplateVersion.create({ data: {
      templateId: template.id, version: 99, subject: "Legacy", blocksJson: { schemaVersion: 1, blocks: [] },
    } });
    assert.deepEqual(await setWelcomeBinding(legacy.id, null), { ok: false, reason: "invalid_version" });
    await publishTemplate(template.id);
    const v1 = await prisma.emailTemplateVersion.findUniqueOrThrow({ where: { templateId_version: { templateId: template.id, version: 1 } } });
    assert.equal(v1.publishedType, "WELCOME");
    assert.equal((await GET(new NextRequest("http://localhost/api/admin/email-templates/welcome-binding"))).status, 403);
    assert.equal((await POST(request(v1.id, null))).status, 403);
    authorized = true;
    const preview = await GET(new NextRequest(`http://localhost/api/admin/email-templates/welcome-binding?previewVersionId=${v1.id}`));
    assert.equal(preview.status, 200);
    const previewData = await preview.json();
    assert.equal(previewData.subject, "Привет, Аня");
    assert.ok(previewData.html.includes("mailto:support@example.invalid"));
    assert.ok(!previewData.html.includes("{{brand.supportEmail}}"));
    for (const headers of [
      { "content-type": "application/json" },
      { "content-type": "application/json", origin: "https://evil.example.invalid", "sec-fetch-site": "cross-site" },
      { "content-type": "application/json", origin: "http://localhost", "sec-fetch-site": "same-site" },
    ] as HeadersInit[]) {
      assert.equal((await POST(request(v1.id, null, headers))).status, 403);
    }
    assert.equal((await POST(request(v1.id, null, { "content-type": "text/plain", origin: "http://localhost", "sec-fetch-site": "same-origin" }))).status, 415);
    assert.equal(await getWelcomeBinding(), null, "rejected requests must not activate a version");
    assert.equal((await POST(request(v1.id, null))).status, 200);
    assert.equal((await POST(request(null, null))).status, 409);
    const rendered = await resolveWelcomeStudioEmail(input);
    assert.ok(rendered);
    assert.equal(rendered.subject, "Привет, Аня");
    assert.ok(rendered.html.includes(input.ctaUrl));
    assert.ok(rendered.text.includes("Build your first plan"));
    assert.ok(rendered.html.includes("mailto:support@example.invalid"));
    assert.ok(rendered.text.includes("support@example.invalid"));
    assert.ok(!rendered.html.includes("{{brand.supportEmail}}"));
    assert.ok(!rendered.text.includes("{{brand.supportEmail}}"));
    assert.equal(await resolveWelcomeStudioEmail({ ...input, ctaUrl: "https://evil.example.invalid" }), null);
    await updateTemplate(template.id, { subject: "Changed draft" });
    assert.equal((await resolveWelcomeStudioEmail(input))?.subject, rendered.subject);
    await publishTemplate(template.id);
    const v2 = await prisma.emailTemplateVersion.findUniqueOrThrow({ where: { templateId_version: { templateId: template.id, version: 2 } } });
    assert.equal((await resolveWelcomeStudioEmail(input))?.subject, rendered.subject);
    assert.equal((await POST(request(v2.id, v1.id))).status, 200);
    assert.equal((await resolveWelcomeStudioEmail(input))?.subject, "Changed draft");
    assert.equal((await POST(request(v1.id, v2.id))).status, 200);
    await send();
    assert.equal(sends.length, 2);
    assert.equal(sends[1].subject, rendered.subject);
    assert.deepEqual(sends[1].to, ["debug@example.invalid"]);
    assert.equal(sends[1].html, rendered.html);
    rejectSend = true;
    await assert.rejects(send);
    assert.equal(sends.length, 3, "uncertain delivery must never retry with fallback");
    rejectSend = false;
    process.env.EMAIL_ENABLED = "false";
    await send();
    assert.equal(sends.length, 3);
    process.env.EMAIL_ENABLED = "true";
    await assert.rejects(archiveTemplate(template.id), /отключите активную версию/);
    await assert.rejects(deleteTemplate(template.id), /отключите активную версию/);
    await assert.rejects(updateTemplate(template.id, { type: "CUSTOM" }), /отключите активную версию/);
    // Defensive runtime fallback if the database is changed independently.
    await prisma.emailTemplate.update({ where: { id: template.id }, data: { status: "ARCHIVED" } });
    assert.equal(await resolveWelcomeStudioEmail(input), null);
    assert.equal((await POST(request(null, v1.id))).status, 200);
    assert.equal(await getWelcomeBinding(), null);
    await archiveTemplate(template.id);
    for (const scenario of ["VERIFY_EMAIL", "RESET_PASSWORD", "BUSINESS_INVITE", "FAMILY_INVITE"] as const) {
      assert.equal(await getScenarioBinding(scenario), null);
      assert.equal(shouldSendEmail(scenario, false), true);
      const family = scenario === "FAMILY_INVITE";
      const business = scenario === "BUSINESS_INVITE";
      const token = family ? generateInviteToken() : business ? generateToken() : "a".repeat(64);
      const prefix = scenario === "VERIFY_EMAIL" ? "/api/auth/verify-email/" : scenario === "RESET_PASSWORD" ? "/reset-password/" :
        business ? "/invite/business?token=" : "/invite/family?token=";
      const ctaUrl = "https://mamago.by" + prefix + token;
      const inviteInput = { inviterName: "Synthetic inviter", businessName: "Synthetic business", expiresInDays: 7 };
      const authSend = () => scenario === "VERIFY_EMAIL"
        ? emailService.sendVerifyEmail({ to: "user@example.invalid", token })
        : scenario === "RESET_PASSWORD" ? emailService.sendPasswordResetEmail({ to: "user@example.invalid", token })
          : business ? emailService.sendBusinessInvite({ to: "user@example.invalid", acceptUrl: ctaUrl, ...inviteInput })
            : emailService.sendFamilyInvite({ to: "user@example.invalid", acceptUrl: ctaUrl, inviterName: inviteInput.inviterName });
      const endpoint = "http://localhost/api/admin/email-templates/welcome-binding?scenario=" + scenario;
      const mutation = (versionId: string | null, expectedVersionId: string | null, origin = "http://localhost") =>
        new NextRequest(endpoint, { method: "POST", headers: { "content-type": "application/json", origin, "sec-fetch-site": "same-origin" },
          body: JSON.stringify({ versionId, expectedVersionId }) });
      const before: number = sends.length;
      await authSend();
      assert.ok(sends[before].react);
      const authTemplate = await createTemplate({ type: scenario, name: "Synthetic " + scenario, subject: "Synthetic " + scenario, document: createStarterTemplateDocument(scenario) });
      ids.push(authTemplate.id);
      await publishTemplate(authTemplate.id);
      const version = await prisma.emailTemplateVersion.findUniqueOrThrow({ where: { templateId_version: { templateId: authTemplate.id, version: 1 } } });
      authorized = false;
      assert.equal((await POST(mutation(version.id, null))).status, 403);
      authorized = true;
      assert.equal((await POST(mutation(version.id, null, "https://evil.invalid"))).status, 403);
      assert.equal((await POST(request(version.id, null))).status, 400);
      assert.equal((await POST(mutation(v1.id, null))).status, 400);
      const preview = await GET(new NextRequest(endpoint + "&previewVersionId=" + version.id));
      assert.equal(preview.status, 200);
      const previewData = await preview.json();
      assert.ok(previewData.html.includes(prefix + "demo-token"));
      assert.ok(!previewData.html.includes(token));
      process.env.APP_PUBLIC_URL = "https://dev.mamago.by";
      try {
        const devPreview = await GET(new NextRequest(endpoint + "&previewVersionId=" + version.id));
        assert.equal(devPreview.status, 200);
        assert.ok((await devPreview.json()).html.includes("https://dev.mamago.by" + prefix + "demo-token"));
      } finally {
        process.env.APP_PUBLIC_URL = "https://mamago.by";
      }
      assert.equal((await POST(mutation(version.id, null))).status, 200);
      assert.equal((await POST(mutation(null, null))).status, 409);
      const rendered = await resolveScenarioStudioEmail(scenario, { ctaUrl, ...inviteInput });
      assert.ok(rendered);
      assert.ok(rendered.html.includes('href="' + ctaUrl + '"'));
      assert.ok(!rendered.html.split('href="' + ctaUrl + '"').join("").includes(token), "token must only appear as CTA href");
      assert.ok(rendered.text.includes(ctaUrl));
      assert.ok(!rendered.subject.includes(token));
      if (business) {
        assert.ok(rendered.html.includes(inviteInput.businessName));
        const oldNext = process.env.NEXT_PUBLIC_APP_URL;
        const oldVercel = process.env.VERCEL_URL;
        delete process.env.APP_PUBLIC_URL;
        delete process.env.NEXT_PUBLIC_APP_URL;
        process.env.VERCEL_URL = "synthetic.example.invalid";
        try {
          const alternateUrl = getBusinessInvitePublicBaseUrl() + prefix + token;
          assert.equal(alternateUrl, "https://synthetic.example.invalid" + prefix + token);
          assert.ok((await resolveScenarioStudioEmail(scenario, { ctaUrl: alternateUrl, ...inviteInput }))?.html.includes(alternateUrl));
          const alternatePreview = await GET(new NextRequest(endpoint + "&previewVersionId=" + version.id));
          assert.equal(alternatePreview.status, 200);
          assert.ok((await alternatePreview.json()).html.includes("https://synthetic.example.invalid" + prefix + "demo-token"));
        } finally {
          process.env.APP_PUBLIC_URL = "https://mamago.by";
          if (oldNext === undefined) delete process.env.NEXT_PUBLIC_APP_URL; else process.env.NEXT_PUBLIC_APP_URL = oldNext;
          if (oldVercel === undefined) delete process.env.VERCEL_URL; else process.env.VERCEL_URL = oldVercel;
        }
      }
      if (family) assert.ok(!rendered.html.includes(inviteInput.businessName));
      if (family || business) {
        for (const bad of [ctaUrl + "&token=" + token, ctaUrl + "&extra=1", ctaUrl.replace(prefix, business ? "/invite/family?token=" : "/invite/business?token=")]) {
          assert.equal(await resolveScenarioStudioEmail(scenario, { ctaUrl: bad, ...inviteInput }), null);
        }
      }
      for (const bad of [
        "https://evil.invalid" + prefix + token, ctaUrl + "?x=1", ctaUrl + "#x",
        "https://mamago.by/wrong/" + token, "https://mamago.by" + prefix + "demo-token",
        ctaUrl.replace("https:", "http:"), ctaUrl.replace("https://", "https://user@"),
        ctaUrl + "/extra", ...(family ? [] : [ctaUrl.replace(token, "A" + token.slice(1))]),
        "https://mamago.by" + (scenario === "VERIFY_EMAIL" ? "/reset-password/" : "/api/auth/verify-email/") + token,
      ]) {
        assert.equal(await resolveScenarioStudioEmail(scenario, { ctaUrl: bad, ...inviteInput }), null);
      }
      const sent = await authSend();
      if (family) assert.equal(sent, true);
      assert.equal(sends[before + 1].html, rendered.html);
      assert.deepEqual(sends[before + 1].to, ["debug@example.invalid"]);
      rejectSend = true;
      await assert.rejects(authSend, /transactional delivery failed/);
      assert.equal(sends.length, before + 3);
      rejectSend = false;
      process.env.EMAIL_ENABLED = "false";
      const skipped = await authSend();
      if (family) assert.equal(skipped, false);
      assert.equal(sends.length, before + 3);
      process.env.EMAIL_ENABLED = "true";
      await assert.rejects(archiveTemplate(authTemplate.id), /отключите активную версию/);
      assert.equal((await POST(mutation(null, version.id))).status, 200);
      assert.equal(await resolveScenarioStudioEmail(scenario, { ctaUrl, ...inviteInput }), null);
      await authSend();
      assert.ok(sends[before + 3].react);
    }
  } finally {
    await prisma.emailScenarioBinding.deleteMany({ where: { scenarioKey: { in: ["WELCOME_EMAIL", "VERIFY_EMAIL", "RESET_PASSWORD", "BUSINESS_INVITE", "FAMILY_INVITE"] } } });
    await prisma.emailTemplate.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
    loader._load = originalLoad;
  }
});
