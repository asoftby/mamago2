import assert from "node:assert/strict";
import { storyTransitionLabel } from "./storyTransitionLabel";

assert.equal(storyTransitionLabel({ intent: "today", title: "Сегодня" }), "События на сегодня");
assert.equal(storyTransitionLabel({ intent: "free", title: "Бесплатно" }), "Бесплатно");
assert.equal(storyTransitionLabel({ intent: "running", title: "Идёт сейчас" }), "Идёт сейчас");
assert.equal(storyTransitionLabel(null), undefined);
assert.equal(storyTransitionLabel(undefined), undefined);

console.log("storyTransitionLabel test: OK");
