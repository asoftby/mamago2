import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PARTY_HORIZON_OPTIONS, PARTY_LEAD_TIME_OPTIONS, PARTY_MIN_LEAD_TIME_HOURS, PARTY_SLOT_STEP_OPTIONS,
  isPartyHorizonDays, isPartyLeadTimeHours, partyOrderWindowProblem, resolvePartyOrderWindow,
} from "@/lib/offers/partyOrderWindow";

// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions[".css"] = () => {};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PartyOrderWindowFields } = require("./components/PartyOrderWindowFields") as typeof import("./components/PartyOrderWindowFields");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PartyResourceEditor } = require("./components/PartyResourceEditor") as typeof import("./components/PartyResourceEditor");

assert.deepEqual(PARTY_SLOT_STEP_OPTIONS, [15, 30, 60]);
assert.ok(isPartyLeadTimeHours(24) && isPartyLeadTimeHours(72) && !isPartyLeadTimeHours(0) && !isPartyLeadTimeHours(12));
assert.ok(isPartyHorizonDays(90) && !isPartyHorizonDays(45));
assert.equal(PARTY_LEAD_TIME_OPTIONS.length, 2);
assert.equal(PARTY_HORIZON_OPTIONS.length, 4);
assert.ok(PARTY_LEAD_TIME_OPTIONS.every((o) => o.hours >= PARTY_MIN_LEAD_TIME_HOURS), "no option below what submission accepts");
assert.deepEqual(resolvePartyOrderWindow(null), { leadTimeHours: 24, horizonDays: 60 });
assert.deepEqual(resolvePartyOrderWindow({ leadTimeHours: 2, horizonDays: 90 }), { leadTimeHours: 24, horizonDays: 90 });
const at = new Date("2026-11-01T00:00:00.000Z");
const after = (hours: number) => new Date(at.getTime() + hours * 3_600_000);
assert.equal(partyOrderWindowProblem(after(72), at, { leadTimeHours: 72, horizonDays: 30 }), "TOO_SOON");
assert.equal(partyOrderWindowProblem(after(73), at, { leadTimeHours: 72, horizonDays: 30 }), null);
assert.equal(partyOrderWindowProblem(after(30 * 24 + 1), at, { leadTimeHours: 72, horizonDays: 30 }), "TOO_FAR");

const window = renderToStaticMarkup(createElement(PartyOrderWindowFields, { offerId: "o1" }));
for (const text of ["Когда принимаются заявки", "Не позже чем за", "Не дальше чем на", "24 часа", "3 суток", "180 дней", "Сохранить срок заказа"]) {
  assert.ok(window.includes(text), text);
}
// The resource editor shows its settings after loading; the static shell carries the section only.
const editor = renderToStaticMarkup(createElement(PartyResourceEditor, { unitId: "u1", offerId: "o1", onSaved: () => undefined }));
assert.ok(editor.includes("Изменить ресурс"));
console.log("partyOrderWindow: ok");
