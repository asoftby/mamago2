import assert from "node:assert/strict";
import { storyNextLabel, storySeenLabel } from "./storyTransitionLabel";

assert.equal(storySeenLabel({ intent: "free", title: "Бесплатно" }), "бесплатные события");
assert.equal(storyNextLabel({ intent: "free", title: "Бесплатно" }), "Бесплатные события на неделю");
assert.equal(storySeenLabel({ intent: "today", title: "Сегодня" }), "события на сегодня");
assert.equal(storyNextLabel({ intent: "today", title: "Сегодня" }), "События на сегодня");
assert.equal(storyNextLabel({ intent: "running", title: "Идёт сейчас" }), "События на сегодня");
assert.equal(storySeenLabel({ intent: "breaking_news", title: "breaking news" }), "новости");
// Unknown intent: ring title (headline as is, lower case inside the sentence).
assert.equal(storyNextLabel({ intent: "custom", title: "Ёлки" }), "Ёлки");
assert.equal(storySeenLabel({ intent: "custom", title: "Ёлки" }), "ёлки");
assert.equal(storySeenLabel(null), undefined);
assert.equal(storyNextLabel(undefined), undefined);

console.log("storyTransitionLabel test: OK");
