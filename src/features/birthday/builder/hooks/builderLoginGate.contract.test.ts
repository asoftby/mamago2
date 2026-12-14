import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { clearLogoutClientStorage } from "@/lib/auth/logoutClientCleanup";
import "../lib/guestReviewForm.test";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");
const hook = read("src/features/birthday/builder/hooks/useBirthdayBuilderWithGate.ts");

// UX-10: a guest assembles the party; login is asked only before submitting.
for (const action of ["selectBase", "replaceBase", "toggleAddon"]) {
  const start = hook.indexOf(`const ${action} = useCallback(`);
  assert.ok(start >= 0, `${action} wrapper exists`);
  const body = hook.slice(start, hook.indexOf("[builder, isLoading]", start));
  assert.doesNotMatch(body, /openAuthModal|isAuthenticated/, `${action} does not require login`);
}
assert.match(hook, /requestLoginToSubmit: openAuthModal/, "submit still asks for login");
assert.match(read("src/features/birthday/builder/components/steps/StepReview.tsx"),
  /if \(!authenticated\) \{\s+saveGuestReviewForm\([^\n]+\s+requestLogin\(\);\s+return;/, "review submit keeps the fields and requires login");

// UX-19: drafts survive closing the tab.
for (const file of [
  "src/features/birthday/builder/hooks/useBirthdayBuilderWithGate.ts",
  "src/features/birthday/builder/components/steps/StepReview.tsx",
  "src/features/birthday/builder/components/BirthdayBuilderShell.tsx",
]) {
  assert.doesNotMatch(read(file), /sessionStorage/, `${file} keeps drafts in localStorage`);
}

// Shared device: sign-out removes every builder draft, other keys stay.
const stored = new Map<string, string>([
  ["mamago.birthdayBuilder.v1", "guest"], ["mamago.birthdayBuilder.session:u1:minsk", "own"],
  ["mamago:party-review:[\"u1\"]", "draft-id"], ["unrelated", "keep"],
]);
const storage = {
  get length() { return stored.size; },
  key: (index: number) => [...stored.keys()][index] ?? null,
  removeItem: (key: string) => { stored.delete(key); },
};
(globalThis as { window?: unknown }).window = {
  localStorage: storage, sessionStorage: storage, dispatchEvent: () => true,
};
clearLogoutClientStorage();
assert.deepEqual([...stored.keys()], ["unrelated"]);

console.log("builderLoginGate.contract.test.ts: OK");
