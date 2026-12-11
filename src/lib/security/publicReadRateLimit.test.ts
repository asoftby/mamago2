/**
 * LX-10: public availability endpoints derive rate-limit identity only from
 * the trusted client IP. Pure test + source contract, no DB.
 * Запуск: pnpm exec tsx src/lib/security/publicReadRateLimit.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { getTrustedClientIp } from "./clientIp";
import { PUBLIC_READ_PER_CLIENT_LIMIT, PUBLIC_READ_SHARED_LIMIT, publicReadRateLimit } from "./publicReadRateLimit";

function req(headers: Record<string, string>) {
  return new NextRequest("http://localhost/api/public/party-availability", { headers });
}

// Spoofed forwarding headers never create distinct identities.
for (const spoof of <Record<string, string>[]>[{ "x-forwarded-for": "1.1.1.1" }, { "x-forwarded-for": "2.2.2.2, 10.0.0.1" }, { "cf-connecting-ip": "3.3.3.3" }]) {
  const [key, limit] = publicReadRateLimit("party_preview", getTrustedClientIp(req(spoof), true));
  assert.equal(key, "party_preview:untrusted");
  assert.equal(limit, PUBLIC_READ_SHARED_LIMIT);
}
// Gate off: even X-Real-IP is ignored.
assert.equal(publicReadRateLimit("party_slots", getTrustedClientIp(req({ "x-real-ip": "203.0.113.5" }), false))[0], "party_slots:untrusted");
// Gate on + X-Real-IP: per-client bucket.
const [key, limit] = publicReadRateLimit("party_slots", getTrustedClientIp(req({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "9.9.9.9" }), true));
assert.equal(key, "party_slots:203.0.113.5");
assert.equal(limit, PUBLIC_READ_PER_CLIENT_LIMIT);

// Source contract: no API route reads raw forwarding headers.
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/route\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}
const offenders = walk(join(process.cwd(), "src/app/api")).filter((file) =>
  /headers\.get\(\s*["'](x-forwarded-for|cf-connecting-ip|forwarded)["']/i.test(readFileSync(file, "utf8")),
);
assert.deepEqual(offenders, [], "API routes must use getTrustedClientIp(), not raw forwarding headers");

console.log("publicReadRateLimit: OK");
