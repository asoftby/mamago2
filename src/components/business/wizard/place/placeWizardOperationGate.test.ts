import assert from "node:assert/strict";
import { createPlaceWizardOperationGate } from "./placeWizardOperationGate";

const states: boolean[] = [];
const gate = createPlaceWizardOperationGate(busy => states.push(busy));
assert.equal(gate.isBusy(), false);
assert.equal(gate.beginSave(), true);
assert.equal(gate.beginSave(), false, "same-tick duplicate save is blocked");
assert.equal(gate.beginMedia(), null, "stale media callback cannot start while saving");
gate.endSave();
const logo = gate.beginMedia();
const gallery = gate.beginMedia();
assert.ok(logo && gallery, "parallel restoration may hold separate tokens");
assert.equal(gate.beginSave(), false, "uploads block saving even before React re-renders");
logo();
logo(); // Cleanup and finally may both release.
assert.equal(gate.isBusy(), true);
assert.equal(gate.beginSave(), false, "another operation remains in progress");
gallery();
assert.equal(gate.isBusy(), false);
assert.deepEqual(states, [true, true, true, false]);
assert.equal(gate.beginSave(), true);
gate.endSave();
assert.equal(gate.isBusy(), false);
console.log("placeWizardOperationGate.test.ts: OK");
