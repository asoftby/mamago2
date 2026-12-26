import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

// /me loads the family once via the shared loader and passes it down.
const mePage = read("src/app/(public)/me/page.tsx");
assert.match(mePage, /loadFamilyBlockData\(prisma, user, \{ includeChildren: false \}\)/, "/me loads family data once without re-reading children");
assert.match(mePage, /hasFamilyPage=\{familyBlock !== null\}/, "/me links to the family screen only when it exists");
const familyPage = read("src/app/(public)/me/family/page.tsx");
assert.match(familyPage, /loadFamilyBlockData/);
assert.match(familyPage, /<FamilyMembersCard/, "adults, invites and owner role live on /me/family");
assert.doesNotMatch(mePage, /manageFamilyHref/, "no more redirect to /me/profile");

// The loader is the single place that checks the flags; null when reads are off.
const loader = read("src/server/family/familyBlockData.ts");
assert.match(loader, /if \(!familyReadsEnabled\(\)\) return null/, "block hidden without FAMILY_CORE_READS");
assert.match(loader, /familyInvitesEnabled\(\)/);

// /me/profile uses the same loader (no duplicated flag logic).
const profile = read("src/app/(public)/me/profile/page.tsx");
assert.match(profile, /loadFamilyBlockData/);

// AccountDesign: inline edit/add in place and the invites block, no "Управлять".
const design = read("src/features/me/components/account/AccountDesign.tsx");
assert.doesNotMatch(design, /Управлять/);
assert.match(design, /<AddParticipantModal/, "the adult is edited in place");
assert.match(design, /<FamilyMemberSheet kind="kid"/, "a child uses the same form as everywhere else");
assert.match(design, /hasFamilyPage \? <AccountRow href="\/me\/family"/, "profile keeps one row for the family screen");
assert.doesNotMatch(design, /FamilyMembersCard/, "the family block is not duplicated in the profile");
assert.match(design, /<AccountPage/, "/me uses the shared account shell");
assert.doesNotMatch(design, /fetch\(["'`]\/api\/family/, "no extra client family requests");
console.log("accountFamilyInline.contract.test: ok");
