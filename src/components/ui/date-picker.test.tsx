import assert from "node:assert/strict";
import { datePickerYears } from "./date-picker";

// In December the next January must be selectable for a class date or a plan entry.
assert.deepEqual(datePickerYears(2026, true), [2026, 2027, 2028]);
// An already saved date outside the range stays visible while editing.
assert.deepEqual(datePickerYears(2026, true, 2025), [2025, 2026, 2027, 2028]);
assert.deepEqual(datePickerYears(2026, true, 2027), [2026, 2027, 2028]);
// Birth dates keep looking back and never offer the future.
const birth = datePickerYears(2026, false);
assert.equal(birth.length, 26);
assert.equal(birth[0], 2026);
assert.equal(birth.at(-1), 2001);
console.log("DatePicker year range: OK");
