import assert from "node:assert";
import { contactsSummary, hoursSummary, locationsSummary, priceSummary, socialKindFromUrl } from "./ArticleStructuredInfoBlockEditorHelpers";

assert.strictEqual(socialKindFromUrl("instagram.com/mamago"), "instagram");
assert.strictEqual(socialKindFromUrl("https://t.me/mamago"), "telegram");
assert.strictEqual(socialKindFromUrl("https://vk.com/mamago"), "vk");
assert.strictEqual(socialKindFromUrl("https://instagram.com.evil.example/x"), "other");
assert.strictEqual(socialKindFromUrl("inst"), "other");

assert.strictEqual(locationsSummary([]), "");
assert.strictEqual(locationsSummary([{ address: "Минск, Ленина 1" }]), "Минск, Ленина 1");
assert.strictEqual(locationsSummary([{}, {}]), "2 адреса");
assert.strictEqual(
  contactsSummary({ phones: [{ value: "+375291112233" }], website: "https://a.by", socials: [] }),
  "1 телефон, сайт",
);
assert.strictEqual(priceSummary(undefined), "");
assert.strictEqual(hoursSummary(undefined), "");
assert.strictEqual(hoursSummary({ mode: "ALWAYS_OPEN", timezone: "Europe/Minsk", rules: [], exceptions: [] }), "Круглосуточно");
console.log("article info summaries: OK");
