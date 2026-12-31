import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

// Выбранный вариант должен объявляться скринридеру, а не только цветом рамки (UX-22).
const selectable: Array<[string, RegExp]> = [
  ["src/features/birthday/builder/components/steps/StepFormat.tsx", /aria-pressed=\{placeType === f\.key\}[\s\S]*aria-pressed=\{budgetGroup === b\.key\}/],
  ["src/features/birthday/builder/components/steps/StepWho.tsx", /aria-pressed=\{active\}/],
  ["src/features/birthday/components/cards/BirthdayOptionCard.tsx", /aria-pressed=\{selected\}/],
  ["src/features/birthday/builder/components/SavedProfileChildCard.tsx", /aria-pressed=\{selected\}/],
  ["src/features/birthday/builder/components/PartyForChildSection.tsx", /onPickRow\(c\)\}\s*aria-pressed=\{selected\}/],
];
for (const [file, pattern] of selectable) {
  assert.match(read(file), pattern, `${file} exposes the selected state via aria-pressed`);
}

// После «Назад» выбранный «другой человек» виден и редактируется с прежними данными.
const section = read("src/features/birthday/builder/components/PartyForChildSection.tsx");
assert.match(section, /recipientType === "guest"/, "guest recipient is detected from builder state");
assert.match(section, /guestRecipient \?[\s\S]*\{guestRecipient\.name\}/, "chosen guest recipient is rendered as a selected card");
assert.match(section, /setFreeAge\([\s\S]*statedAgeYears/, "editor is prefilled with the stated age");

console.log("builderSelectionA11y.contract.test.ts: OK");
