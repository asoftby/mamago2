import assert from "node:assert/strict";
import { scaleMax } from "./statisticsColumns";

for (const [value, top] of [[0, 2], [1, 2], [3, 4], [46, 60], [100, 200], [357, 400], [1900, 2000]] as const) {
  assert.equal(scaleMax(value) >= value && Number.isInteger(scaleMax(value) / 2), true, `значение: ${value}`);
  if (value !== 100) assert.equal(scaleMax(value), top, `значение: ${value}`);
}
assert.equal(scaleMax(100), 200);
console.log("statisticsColumns: OK");
