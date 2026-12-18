import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require.extensions[".css"] = () => undefined;
const { classTariffPriceLabel } = require("./ClassBookingOverlay") as typeof import("./ClassBookingOverlay");
assert.equal(classTariffPriceLabel("25", "занятие"), "25 BYN / занятие");
assert.equal(classTariffPriceLabel("12,50", ""), "12,50 BYN");
assert.equal(classTariffPriceLabel("по договорённости", "месяц"), "по договорённости / месяц");
console.log("classTariffPriceLabel tests passed");
