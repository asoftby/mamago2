import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PARTY_HORIZON_OPTIONS, PARTY_LEAD_TIME_OPTIONS, PARTY_SLOT_STEP_OPTIONS,
  isPartyHorizonDays, isPartyLeadTimeHours,
} from "@/lib/offers/partyOrderWindow";

// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions[".css"] = () => {};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PartyOrderWindowFields } = require("./components/PartyOrderWindowFields") as typeof import("./components/PartyOrderWindowFields");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PartyResourceEditor } = require("./components/PartyResourceEditor") as typeof import("./components/PartyResourceEditor");

assert.deepEqual(PARTY_SLOT_STEP_OPTIONS, [15, 30, 60]);
assert.ok(isPartyLeadTimeHours(24) && isPartyLeadTimeHours(0) && !isPartyLeadTimeHours(5));
assert.ok(isPartyHorizonDays(90) && !isPartyHorizonDays(45));
assert.equal(PARTY_LEAD_TIME_OPTIONS.length, 5);
assert.equal(PARTY_HORIZON_OPTIONS.length, 4);

const window = renderToStaticMarkup(createElement(PartyOrderWindowFields, { offerId: "o1" }));
for (const text of ["Когда принимаются заявки", "Не позже чем за", "Не дальше чем на", "Без ограничений", "3 суток", "180 дней", "Сохранить срок заказа"]) {
  assert.ok(window.includes(text), text);
}
// The resource editor shows its settings after loading; the static shell carries the section only.
const editor = renderToStaticMarkup(createElement(PartyResourceEditor, { unitId: "u1", offerId: "o1", onSaved: () => undefined }));
assert.ok(editor.includes("Изменить ресурс"));
console.log("partyOrderWindow: ok");
