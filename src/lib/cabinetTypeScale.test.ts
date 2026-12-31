import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// Cabinet and admin use five sizes: text-xs, text-sm, text-base, text-lg (t-section, t-card) and t-page.
const ROOTS = ["app/admin", "app/business", "components/admin", "components/business"];
// Also shown on the public site, which keeps its own sizes.
const PUBLIC = [
  "components/business/notifications/NotificationsPanel.tsx",
  "components/business/billing/InvoiceSheet.tsx",
  "components/business/team/BusinessInviteStatusCard.tsx",
  "app/business/(protected)/direct/BusinessDirectInbox.tsx",
];
const OFF_SCALE = /(?<![\w-])text-(\[\d+(\.\d+)?(px|rem)\]|xl|[2-9]xl)(?![\w-])|fontSize[:=]\s*\{?(?!(12|14|16|18|22|24)\b)\d/;

test("cabinet and admin keep the five-size type scale", () => {
  const src = join(process.cwd(), "src");
  const offenders = ROOTS.flatMap((root) =>
    (readdirSync(join(src, root), { recursive: true }) as string[])
      .map((file) => `${root}/${file}`)
      .filter((file) => file.endsWith(".tsx") && !file.includes(".test.") && !PUBLIC.includes(file))
      .filter((file) => OFF_SCALE.test(readFileSync(join(src, file), "utf8"))),
  );
  assert.deepEqual(offenders, []);
});
