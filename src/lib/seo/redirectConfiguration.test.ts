import assert from "node:assert/strict";
import config from "../../../next.config";

async function main() {
  assert.equal(config.skipTrailingSlashRedirect, true, "automatic slash redirect must not run before exact legacy mappings");
  assert.equal(config.trailingSlash, false, "generated canonical URLs remain without slash");
  const rules = await config.redirects?.();
  assert.ok(rules && rules.length >= 850, "keep the reviewed manifest enabled");
  const top18 = rules.find((rule) => rule.source === "/top-18-kafe-i-restoranov-s-detskoj-ploshhadkoj-ili-komnatoj");
  assert.ok(top18);
  assert.equal(top18.destination, "/minsk/blog/top-18-kafe-i-restoranov-s-detskoy-ploshchadkoy-ili-komnatoy");
  // Yearly article with a year-less address: every old edition goes there in one hop.
  const kupala = "/blog/ivan-kupala-gde-otmetit-kupale-v-minske-i-za-gorodom";
  const editions = [
    "ivan-kupala-2025-ili-gde-otmetit-kupale-v-minske",
    "ivan-kupala-2026-ili-gde-otmetit-kupale-v-minske-i-za-gorodom",
  ];
  for (const source of [`/${editions[0]}`, `/minsk/blog/${editions[0]}`, `/blog/${editions[0]}`, `/${editions[1]}`, `/minsk/blog/${editions[1]}`]) {
    assert.equal(rules.find((rule) => rule.source === source)?.destination, kupala, source);
  }
  assert.ok(!rules.some((rule) => rule.source === kupala), "the permanent address must not redirect");
  assert.ok(!rules.some((rule) => rule.source === "/:path*"), "no blanket fallback masking missing URLs");
  console.log("Redirect configuration/manifest integration: OK");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
