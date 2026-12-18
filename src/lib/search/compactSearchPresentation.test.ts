import { activityAddressLine } from "./metaLines";
import { formatMarketplaceHeroAddress } from "../placeLocationString";
import assert from "node:assert/strict";
import { formatSearchAddress, formatSearchAgeFromTags } from "./compactSearchPresentation";

assert.equal(formatSearchAddress("г. Минск, ул. Московская, 18а, Минск", "Минск"), "г.Минск, ул.Московская, 18а");
assert.equal(formatSearchAddress("г. Минск, ул. Петра Мстиславца 11, Минск, Беларусь", "Минск"), "г.Минск, ул.Петра Мстиславца, 11");
assert.equal(formatSearchAddress("ул. Неманская, 45", "Минск"), "г.Минск, ул.Неманская, 45");
assert.equal(formatSearchAddress("г. Минск, проспект Независимости, 3/2, Минск, Беларусь", "Минск"), "г.Минск, проспект Независимости, 3/2");
assert.equal(formatSearchAddress("пр. Независимости, 3/2, Беларусь", "Минск"), "г.Минск, пр. Независимости, 3/2");
assert.equal(formatSearchAgeFromTags(["0-1", "1-3", "3-5", "5-7"]), "0+");
assert.equal(formatSearchAgeFromTags(["9-12", "6-9"]), "6+");
assert.equal(formatSearchAgeFromTags([]), null);

assert.equal(formatSearchAddress("ул. г.Минск, ул. П.Мстиславца, 22 (ст.м.Восток)", null), "г.Минск, ул.П.Мстиславца, 22 (ст.м.Восток)");
assert.equal(formatSearchAddress("ул. Г. Маргелова, 1", null), "ул.Г. Маргелова, 1");
assert.equal(formatSearchAddress("Минск, ул. Мястровская 8, Минск, Минская область 220062", "Минск"), "г.Минск, ул.Мястровская, 8");
assert.equal(formatSearchAddress("г.Минск, ул.Мястровская, 8", "Минск"), "г.Минск, ул.Мястровская, 8");
assert.equal(formatSearchAddress("ул. Советская 15/1, Брест, Беларусь", null), "г.Брест, ул.Советская, 15/1");
assert.equal(formatSearchAddress("Кинотеатр 5", "Брест"), "г.Брест, Кинотеатр 5");

assert.equal(formatSearchAddress("Минск, ул. Г. Маргелова, 1", "Минск"), "г.Минск, ул.Г. Маргелова, 1");
assert.equal(formatSearchAddress("г. Минск, ул. г.Минск, ул. П.Мстиславца, 22", "Минск"), "г.Минск, ул.П.Мстиславца, 22");

const raw = "ул. Мястровская 8, Минск, Минская область 220062";
const expected = "г.Минск, ул.Мястровская, 8";
assert.equal(activityAddressLine({ cityName: "Минск", venueAddressLine: raw }), expected);
assert.equal(formatMarketplaceHeroAddress({ city: { name: "Минск" }, shortAddress: raw }), expected);
assert.equal(formatSearchAddress(raw, "Минск"), expected);
