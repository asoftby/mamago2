import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MONEY_FORMAT_ERROR,
  moneyFieldError,
  moneyNumberToKopecks,
  parseMoney,
} from "./parseMoney";

test("accepts the three supported spellings", () => {
  assert.deepEqual(parseMoney("120"), { ok: true, kopecks: 12000, decimal: "120.00" });
  assert.deepEqual(parseMoney("120,50"), { ok: true, kopecks: 12050, decimal: "120.50" });
  assert.deepEqual(parseMoney("120.5"), { ok: true, kopecks: 12050, decimal: "120.50" });
  assert.deepEqual(parseMoney("  0,50 "), { ok: true, kopecks: 50, decimal: "0.50" });
});

test("boundary values from the acceptance list", () => {
  assert.deepEqual(parseMoney("0"), { ok: false, reason: "zero" });
  assert.deepEqual(parseMoney("0,00"), { ok: false, reason: "zero" });
  assert.deepEqual(parseMoney("0,001"), { ok: false, reason: "format" });
  assert.deepEqual(parseMoney("1 000"), { ok: false, reason: "format" });
  assert.deepEqual(parseMoney("1\u00a0000"), { ok: false, reason: "format" });
  assert.deepEqual(parseMoney("9999999,99"), { ok: true, kopecks: 999_999_999, decimal: "9999999.99" });
  assert.deepEqual(parseMoney("10000000"), { ok: false, reason: "overflow" });
  assert.deepEqual(parseMoney("99999999999999999999"), { ok: false, reason: "overflow" });
  assert.deepEqual(parseMoney("120abc"), { ok: false, reason: "format" });
  assert.deepEqual(parseMoney(""), { ok: false, reason: "empty" });
  assert.deepEqual(parseMoney("   "), { ok: false, reason: "empty" });
  assert.deepEqual(parseMoney(null), { ok: false, reason: "empty" });
});

test("rejects signs, exponent, extra digits and odd separators", () => {
  for (const raw of ["-1", "+1", "1e3", "1E2", "120.505", "12,3,4", "1.000,50", ",5", "5,", "0120", "Infinity", "NaN", "0x10", "١٢٠"]) {
    assert.equal(parseMoney(raw).ok, false, raw);
  }
});

test("zero only with explicit allowZero", () => {
  assert.deepEqual(parseMoney("0", { allowZero: true }), { ok: true, kopecks: 0, decimal: "0.00" });
  assert.equal(parseMoney("0,001", { allowZero: true }).ok, false);
  assert.deepEqual(parseMoney("", { allowZero: true }), { ok: false, reason: "empty" });
});

test("server number check uses exact kopecks", () => {
  assert.equal(moneyNumberToKopecks(120.5).ok, true);
  assert.deepEqual(moneyNumberToKopecks(120.505), { ok: false, reason: "format" });
  assert.deepEqual(moneyNumberToKopecks(19.99), { ok: true, kopecks: 1999, decimal: "19.99" });
  assert.deepEqual(moneyNumberToKopecks(0), { ok: false, reason: "zero" });
  assert.deepEqual(moneyNumberToKopecks(0.001), { ok: false, reason: "format" });
  assert.deepEqual(moneyNumberToKopecks(-5), { ok: false, reason: "format" });
  assert.deepEqual(moneyNumberToKopecks(9_999_999.99), { ok: true, kopecks: 999_999_999, decimal: "9999999.99" });
  assert.deepEqual(moneyNumberToKopecks(10_000_000), { ok: false, reason: "overflow" });
  assert.equal(moneyNumberToKopecks(Number.NaN).ok, false);
  assert.equal(moneyNumberToKopecks(Number.POSITIVE_INFINITY).ok, false);
});

test("field error text", () => {
  assert.equal(moneyFieldError("120,50"), null);
  assert.equal(moneyFieldError(""), null);
  assert.equal(moneyFieldError("", { required: true }), MONEY_FORMAT_ERROR);
  assert.equal(moneyFieldError("0"), MONEY_FORMAT_ERROR);
  assert.equal(MONEY_FORMAT_ERROR, "Сумма в формате 120 или 120,50: до двух знаков после запятой, больше нуля");
});
